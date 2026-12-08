import ExcelJS from 'exceljs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isGoogleMapsLink, resolvePins } from './google-pins.mjs';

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
};

// The workbook spells the same function several ways; map onto the filter values.
const FUNGSI = {
  'Pickup + Delivery': 'Pickup Delivery',
  'Pickup & Delivery': 'Pickup Delivery',
  'Drop Off + Pickup + Delivery': 'Pickup Delivery',
  'Pickup Only': 'Pickup',
  'Drop Off + Pickup': 'Pickup',
  'Delive Only': 'Delivery',
};

const MODEL = {
  FRANCHISE: 'Franchise',
  AGENT: 'Agent',
  // Some Aceh rows carry the agent code in the business model column.
  AGENT01: 'Agent',
};

// Rows whose Google link is wrong or disputed: the workbook coordinate is used
// instead. Keyed by code AND link, so correcting the link in the workbook makes
// the row follow Google again.
const USE_EXCEL_COORDINATE = new Set([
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

/** "08.00-20.00 WIB" and "09:00-18:00, 20:00-22:00" to "08:00 – 20:00" style. */
function formatHours(value) {
  const ranges = [...value.matchAll(/(\d{2})[.:](\d{2})\s*-\s*(\d{2})[.:](\d{2})/g)];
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

  const followsGoogle = (r) =>
    isGoogleMapsLink(r.link) && !USE_EXCEL_COORDINATE.has(`${r.id} ${r.link}`);
  const pins = await resolvePins(rows.filter(followsGoogle).map((r) => r.link), PIN_CACHE);

  const usedKeys = new Set();
  let fromGoogle = 0;
  const points = rows.map(({ row, rowNumber, id, agent, lat, lng, link }) => {
    const pin = followsGoogle({ id, link }) ? pins[link] : null;
    if (pin) fromGoogle += 1;

    const name = cleanName(cellText(row.getCell(COL.namaDp)));
    // A few codes appear on more than one row, so the code alone cannot identify
    // a marker. The first row keeps the bare code, which keeps shared links short.
    const key = usedKeys.has(id) ? `${id}-${rowNumber}` : id;
    usedKeys.add(key);

    return {
      key,
      id,
      name,
      hub: AGENTS[agent].hub,
      province: AGENTS[agent].province,
      model: lookup(MODEL, cellText(row.getCell(COL.modelBisnis)).toUpperCase(), 'model', rowNumber),
      fungsi: lookup(FUNGSI, cellText(row.getCell(COL.fungsiDp)), 'fungsi', rowNumber),
      agent,
      address: cellText(row.getCell(COL.alamat)),
      lat: pin?.lat ?? lat,
      lng: pin?.lng ?? lng,
      hours: formatHours(cellText(row.getCell(COL.jamOperasional))),
    };
  });

  await writeFile(OUT_JSON, JSON.stringify(points), 'utf-8');
  console.log(
    `Wrote ${points.length} drop points to ${path.relative(process.cwd(), OUT_JSON)} ` +
      `(${fromGoogle} from the Google Maps pin, ${points.length - fromGoogle} from the workbook coordinate)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
