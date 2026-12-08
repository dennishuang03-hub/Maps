import ExcelJS from 'exceljs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isGoogleMapsLink, locate, resolvePins } from './google-pins.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Read-only input: this script never writes to the workbook.
const SOURCE_XLSX = path.join(
  __dirname, '..', 'src', 'Excel', 'Data Maps DP All National_Data DP All Agent_SUMBAGUT.xlsx',
);
const OUT_JSON = path.join(__dirname, '..', 'src', 'data', 'dropPoints.json');
const PIN_CACHE = path.join(__dirname, 'data', 'google-pins.json');

const DATA_SHEET = 'Data DP All Agent';

const COL = {
  kodeDp: 1,
  agent: 2,
  namaDp: 3,
  modelBisnis: 4,
  fungsiDp: 5,
  alamat: 6,
  longitude: 7,
  latitude: 8,
  mapsLink: 9,
  jamOperasional: 10,
};

// Agents to publish. Rows for any agent not listed here are skipped, so a new
// agent added to the workbook only appears once it is added here too.
const AGENTS = {
  AGENT01: { hub: 'Aceh', province: 'Aceh' },
  AGENT02: { hub: 'Medan', province: 'Sumatera Utara' },
  AGENT03: { hub: 'Rantau', province: 'Sumatera Utara' },
  AGENT14: { hub: 'Bogor', province: 'Jawa Barat' },
  AGENT17: { hub: 'Semarang', province: 'Jawa Tengah' },
  AGENT19: { hub: 'Surabaya', province: 'Jawa Timur' },
  AGENT21: { hub: 'Bali', province: baliNusaProvince },
};

/** AGENT21 spans three provinces, which its coordinates separate cleanly. */
function baliNusaProvince({ lat, lng }) {
  if (lng < 115.8) return 'Bali';
  // Sumba lies south of Sumbawa at the same longitude.
  if (lng < 119.4 && lat > -9.2) return 'Nusa Tenggara Barat';
  return 'Nusa Tenggara Timur';
}

// The workbook spells the same function several ways; map onto the filter values.
const FUNGSI = {
  'Pickup + Delivery': 'Pickup Delivery',
  'Pickup & Delivery': 'Pickup Delivery',
  'Drop Off + Pickup + Delivery': 'Pickup Delivery',
  'Pickup Only': 'Pickup',
  'Drop Off + Pickup': 'Pickup',
  'Delive Only': 'Delivery',
  'PU & DELIV': 'Pickup Delivery',
  'PU ONLY': 'Pickup',
  'DP INCOMING': 'Pickup Delivery',
  'DP OUTGOING': 'Pickup',
  'Drop Off': 'Pickup',
};

const MODEL = {
  FRANCHISE: 'Franchise',
  AGENT: 'Agent',
  MITRA: 'Mitra',
  // Some Aceh rows carry the agent code in the business model column.
  AGENT01: 'Agent',
};

// Rows whose Google link is wrong or disputed: the workbook coordinate is used
// instead. Keyed by code AND link, so correcting the link in the workbook makes
// the row follow Google again.
const USE_EXCEL_COORDINATE = new Set([
  'KOE06 https://maps.app.goo.gl/jbYmZwDaxSJa9tTb7',
  'KOE11 https://maps.app.goo.gl/pZvwcAXss2EkbtAq9',
  'OEL01 https://maps.app.goo.gl/GjBYBFgnP97vBRm36',
  'TLA01 https://maps.app.goo.gl/dzda1rJwuV1SPCiH9',
  'DPS01O https://maps.app.goo.gl/YahEUo6LBeSTtoJh6',
  'AEK03A https://maps.app.goo.gl/tEyA3rE94bt8U2w67',
  'GNT04 https://maps.app.goo.gl/7xBzt9vYNAwaqSJJ9',
  'DOS02A https://maps.app.goo.gl/cT6S4cCaf5NiDSoV8',
  'SBH07 https://maps.app.goo.gl/GzavJTXr2jfZrC8W7',
  'ED_DESA_KOLAM https://maps.app.goo.gl/t9fft1XGL9ED61Zb8',
  'BTJ06 https://maps.app.goo.gl/pp5y2zBp1hz8WwFC9',
  'BTJ06 https://maps.app.goo.gl/yShDAjNEH6jsAUxd8',
  'LSN03 https://maps.app.goo.gl/hf2qE3nrCaNvVkB48',
  'BTJ02 https://maps.app.goo.gl/3DVcBucUGbZvQ6eR6',
  'BTJ02 https://maps.app.goo.gl/hf2qE3nrCaNvVkB48',
  'BRW01A https://maps.app.goo.gl/ytquTH3fta8FySCA9?g_st=aw',
]);

// Links that were lost when the workbook was re-saved: the cell now holds only
// the page title. Used while the cell has no link of its own.
const LOST_LINKS = {
  MEH01:
    "https://www.google.com/maps/place/4%C2%B009'58.7%22N+96%C2%B007'08.4%22E/@4.165936,96.1182077,18.75z/data=!4m4!3m3!8m2!3d4.1663098!4d96.1190109?hl=id&entry=ttu&g_ep=EgoyMDI2MTIwMi4wIKXMDSoASAFQAw%3D%3D",
  SGL03:
    "https://www.google.com/maps/place/Kantor+J%26T+express+DP+Tangse/@4.9786669,95.7679503,11z/data=!4m10!1m2!2m1!1sJNT!3m6!1s0x303f63fa73afee31:0x5a9a525ca16c8a9c!8m2!3d5.015411!4d95.9163688!15sCgNKTlSSARBjb3Jwb3JhdGVfb2ZmaWNl4AEA!16s%2Fg%2F11sz96r_w9?entry=ttu&g_ep=EgoyMDI2MTIwMi4wIKXMDSoASAFQAw%3D%3D",
};

// One link on several rows can only be right for some of them. Where it lands
// further than this from the row's own coordinate, it belongs to another row.
const SHARED_LINK_TOLERANCE_KM = 1;

function distanceKm(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const h =
    Math.sin(toRad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(toRad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Plain value of a cell, whether it is typed in, a formula or rich text. */
function cellValue(cell) {
  const value = cell.value;
  if (value === null || typeof value !== 'object') return value;
  if ('result' in value) return value.result;
  if (value.richText) return value.richText.map((part) => part.text).join('');
  return value.text ?? null;
}

function cellText(cell) {
  return String(cellValue(cell) ?? '').trim();
}

/** The URL a link cell opens, which is not always the text it displays. */
function cellLink(cell) {
  const formula = cell.value?.formula?.match(/HYPERLINK\("([^"]+)"/i)?.[1];
  return (formula ?? cell.hyperlink ?? cellText(cell)).trim();
}

function cleanName(value) {
  return value.replace(/_/g, ' ').trim();
}

/** Every spelling in the workbook ("08.00-20.00 WIB", "07:30:00--19:00:00") to "08:00 – 20:00". */
function formatHours(value) {
  const time = String.raw`(\d{2})[.:,](\d{2})(?::\d{2})?`;
  const ranges = [...value.matchAll(new RegExp(String.raw`${time}\s*--?\s*${time}`, 'g'))];
  if (ranges.length === 0) return 'Tidak tersedia';
  return ranges.map(([, h1, m1, h2, m2]) => `${h1}:${m1} – ${h2}:${m2}`).join(', ');
}

function lookup(table, value, label, rowNumber) {
  const mapped = table[value];
  if (!mapped) throw new Error(`Row ${rowNumber}: unknown ${label} "${value}"`);
  return mapped;
}

async function main() {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(SOURCE_XLSX);
  const sheet = workbook.getWorksheet(DATA_SHEET);
  if (!sheet) {
    throw new Error(`Sheet "${DATA_SHEET}" not found in ${path.basename(SOURCE_XLSX)}`);
  }

  const rows = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber < 2) return;
    const id = cellText(row.getCell(COL.kodeDp));
    if (!id) return;

    const agent = cellText(row.getCell(COL.agent));
    if (!AGENTS[agent]) {
      console.log(`Skipped row ${rowNumber} ${id}: agent "${agent}" is not enabled`);
      return;
    }

    const lat = parseFloat(cellValue(row.getCell(COL.latitude)));
    const lng = parseFloat(cellValue(row.getCell(COL.longitude)));
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      console.log(`Skipped row ${rowNumber} ${id}: no coordinate`);
      return;
    }

    rows.push({
      row,
      rowNumber,
      id,
      agent,
      lat,
      lng,
      link: cellLink(row.getCell(COL.mapsLink)),
    });
  });

  for (const r of rows) {
    if (!isGoogleMapsLink(r.link) && LOST_LINKS[r.id]) r.link = LOST_LINKS[r.id];
  }
  const linkUses = new Map();
  for (const r of rows) linkUses.set(r.link, (linkUses.get(r.link) ?? 0) + 1);

  const followsGoogle = (r) =>
    isGoogleMapsLink(r.link) && !USE_EXCEL_COORDINATE.has(`${r.id} ${r.link}`);
  const pins = await resolvePins(rows.filter(followsGoogle).map((r) => r.link), PIN_CACHE);

  const usedKeys = new Set();
  let fromGoogle = 0;
  let wrongSharedLinks = 0;
  const points = rows.map(({ row, rowNumber, id, agent, lat, lng, link }) => {
    const excel = { lat, lng };
    let pin = followsGoogle({ id, link }) ? locate(pins[link], excel) : null;
    if (pin && linkUses.get(link) > 1 && distanceKm(pin, excel) > SHARED_LINK_TOLERANCE_KM) {
      pin = null;
      wrongSharedLinks += 1;
    }
    if (pin) fromGoogle += 1;
    const position = pin ?? excel;

    const name = cleanName(cellText(row.getCell(COL.namaDp)));
    // A few codes appear on more than one row, so the code alone cannot identify
    // a marker. The first row keeps the bare code, which keeps shared links short.
    const key = usedKeys.has(id) ? `${id}-${rowNumber}` : id;
    usedKeys.add(key);

    const { hub, province } = AGENTS[agent];
    return {
      key,
      id,
      name,
      hub,
      province: typeof province === 'function' ? province(position) : province,
      model: lookup(MODEL, cellText(row.getCell(COL.modelBisnis)).toUpperCase(), 'model', rowNumber),
      fungsi: lookup(FUNGSI, cellText(row.getCell(COL.fungsiDp)), 'fungsi', rowNumber),
      agent,
      address: cellText(row.getCell(COL.alamat)),
      lat: position.lat,
      lng: position.lng,
      hours: formatHours(cellText(row.getCell(COL.jamOperasional))),
    };
  });

  await writeFile(OUT_JSON, JSON.stringify(points), 'utf-8');
  console.log(
    `Wrote ${points.length} drop points to ${path.relative(process.cwd(), OUT_JSON)} ` +
      `(${fromGoogle} from Google Maps, ${points.length - fromGoogle} from the workbook coordinate, ` +
      `of which ${wrongSharedLinks} because their link belongs to another row)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
