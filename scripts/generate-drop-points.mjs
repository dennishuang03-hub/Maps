import ExcelJS from 'exceljs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isGoogleMapsLink, locate, resolvePins } from './google-pins.mjs';
import { distanceToProvinceKm, provinceAt } from './province-lookup.mjs';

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
//
// `provinces` lists every province the agent serves. With one, every row gets it.
// With several, each row takes the province its map position falls in, limited to
// that list, so a point on a border can never land in an unrelated province.
const AGENTS = {
  AGENT01: { hub: 'Aceh', provinces: ['Aceh'] },
  AGENT02: { hub: 'Medan', provinces: ['Sumatera Utara'] },
  AGENT03: { hub: 'Rantau', provinces: ['Sumatera Utara'] },
  AGENT04: { hub: 'Pekanbaru', provinces: ['Riau'] },
  AGENT05: { hub: 'Batam', provinces: ['Kepulauan Riau'] },
  AGENT06: { hub: 'Padang', provinces: ['Sumatera Barat'] },
  AGENT07: { hub: 'Jambi', provinces: ['Jambi'] },
  AGENT08: { hub: 'Palembang', provinces: ['Sumatera Selatan', 'Kepulauan Bangka Belitung'] },
  AGENT09: { hub: 'Bengkulu', provinces: ['Bengkulu', 'Sumatera Selatan'] },
  AGENT10: { hub: 'Lampung', provinces: ['Lampung'] },
  AGENT12: { hub: 'Tangerang', provinces: ['Banten'] },
  AGENT13: { hub: 'Bekasi', provinces: ['Jawa Barat'] },
  AGENT14: { hub: 'Bogor', provinces: ['Jawa Barat'] },
  AGENT15: { hub: 'Depok', provinces: ['Jawa Barat'] },
  AGENT16: { hub: 'Bandung', provinces: ['Jawa Barat'] },
  AGENT17: { hub: 'Semarang', provinces: ['Jawa Tengah'] },
  AGENT18: { hub: 'Yogyakarta', provinces: ['Jawa Tengah', 'DI Yogyakarta'] },
  AGENT19: { hub: 'Surabaya', provinces: ['Jawa Timur'] },
  AGENT21: { hub: 'Bali', provinces: ['Bali', 'Nusa Tenggara Barat', 'Nusa Tenggara Timur'] },
  AGENT22: { hub: 'Makassar', provinces: ['Sulawesi Selatan', 'Sulawesi Tenggara', 'Sulawesi Barat'] },
  AGENT23: {
    hub: 'Manado',
    provinces: ['Sulawesi Utara', 'Sulawesi Tengah', 'Gorontalo', 'Maluku', 'Maluku Utara'],
  },
  AGENT25: { hub: 'Palangka Raya', provinces: ['Kalimantan Tengah'] },
  AGENT26: { hub: 'Pontianak', provinces: ['Kalimantan Barat'] },
  AGENT27: { hub: 'Balikpapan', provinces: ['Kalimantan Timur', 'Kalimantan Selatan', 'Kalimantan Utara'] },
  AGENT40: { hub: 'Jakarta', provinces: ['DKI Jakarta'] },
  AGENT28: {
    hub: 'Jayapura',
    provinces: ['Papua', 'Papua Barat', 'Papua Barat Daya', 'Papua Tengah', 'Papua Selatan', 'Papua Pegunungan'],
  },
};

// The boundary file is coarse along some borders. A point this close to a
// province that its address names is taken to be in that province.
const BORDER_KM = 15;

/**
 * The province a row belongs to: the agent's province that contains, or is
 * nearest to, the map position. Near a border the address decides, because the
 * outline there is not exact; elsewhere the position wins, as addresses
 * sometimes name the wrong province.
 */
function provinceFor(agent, position, address) {
  const { provinces } = AGENTS[agent];
  if (provinces.length === 1) return provinces[0];
  const found = provinceAt(position, address, provinces);
  const text = address.toUpperCase();
  const named = provinces.filter((name) => new RegExp(`(^|[^A-Z])${name.toUpperCase()}([^A-Z]|$)`).test(text));
  // "Papua Barat Daya" also contains "Papua Barat" and "Papua": take the longest.
  const best = named.sort((x, y) => y.length - x.length)[0];
  if (best && best !== found && !best.startsWith('Papua') && distanceToProvinceKm(position, best) < BORDER_KM) {
    return best;
  }
  return found;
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
  'Drop Off + Delivery': 'Pickup Delivery',
  'Delivery Only': 'Delivery',
  // Already in filter form.
  'Pickup Delivery': 'Pickup Delivery',
  Pickup: 'Pickup',
  'Transit Centre': 'Transit Centre',
};

// Rows marked closed are left off the map.
const CLOSED = new Set(['TUTUP']);

const MODEL = {
  FRANCHISE: 'Franchise',
  AGENT: 'Agent',
  FRENCHISE: 'Franchise',
  // Some rows carry the agent code in the business model column.
  AGENT01: 'Agent',
  AGENT22: 'Agent',
};

// Business model of rows whose cell was emptied by accident. Used only while the
// cell is blank, so filling it in the workbook takes over again.
const LOST_MODELS = {
  ASH06A: 'FRANCHISE',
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
  'MUG16 https://maps.app.goo.gl/NDwyMxhVPPAnpEpv6', // opens KRW18 Tempuran in Karawang, not Magelang
  "BTH05 https://www.google.com/maps/place/1%C2%B001'02.2%22N+103%C2%B022'46.7%22E/@1.0172645,103.3770488,755m/data=!3m2!1e3!4b1!4m4!3m3!8m2!3d1.0172645!4d103.3796237?hl=en&entry=ttu&g_ep=EgoyMDI2MTIwNy4wIKXMDSoASAFQAw%3D%3D", // opens Karimun, not Tiban in Batam
  'TJG01 https://maps.app.goo.gl/JyyGGWYrzgc1ViCX9', // 54 km from Mabu'un, Tabalong
  'MJA20B https://maps.app.goo.gl/ws2DUNyNXQmehKoc7', // 32 km from Cikijing
  'TBL14A https://maps.app.goo.gl/XJ1FnZf5ZUJoRT8k6', // opens Kuala Enok; the links of TBL14A and TBL16 are swapped
  'TBL16 https://maps.app.goo.gl/dfM25zCo4Cdr2tZz8', // opens Pulau Kijang
  'PDG12 https://maps.app.goo.gl/PEUovJtsWSGoz2Lx9', // opens DP Bungus
  'IDM28B https://maps.app.goo.gl/s7u32wt5KyzBFWNP9', // 7 km from Puntang, Losarang
]);

// Workbook coordinates that are broken in a way no rule can repair safely, checked
// by hand against the address. Each applies only while the workbook still holds
// the broken value, so correcting the cell takes over again.
const FIXED_COORDINATES = {
  // Latitude lost its minus sign, and 1.249 north is also land in the same province.
  PNJ01: { broken: '1.249153,116.774359', lat: -1.249153, lng: 116.774359 },
  // The same: 2.169 north lies in Kalimantan Utara, which this agent also serves.
  TJG01: { broken: '2.1686829,115.420201627', lat: -2.1686829, lng: 115.420201627 },
  // Longitude 109.67 was cut to "1.096". Only used to place the link's Plus Code.
  KBM02A: { broken: '-7.5859619,1.096', lat: -7.5859619, lng: 109.67 },
};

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

const MIRROR_TOLERANCE_KM = 0.5;

/**
 * Coordinate of a link's pin. A Plus Code is placed using the row's own coordinate;
 * when that latitude lost its minus sign, the code lands on the wrong side of the
 * equator. The southern reading replaces it only when it matches the workbook almost
 * exactly and lies where the agent works.
 */
function locatePin(pin, near, agent) {
  const asWritten = locate(pin, near);
  if (!pin?.plusCode) return asWritten;
  const south = { lat: -near.lat, lng: near.lng };
  const mirrored = locate(pin, south);
  const lostMinus =
    distanceKm(asWritten, near) > MIRROR_TOLERANCE_KM &&
    distanceKm(mirrored, south) <= MIRROR_TOLERANCE_KM &&
    AGENTS[agent].provinces.includes(provinceAt(mirrored));
  return lostMinus ? mirrored : asWritten;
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
  // A full stop typed after a pasted link is not part of it.
  return (formula ?? cell.hyperlink ?? cellText(cell)).trim().replace(/[.,;]+$/, '');
}

function cleanName(value) {
  return value.replace(/_/g, ' ').trim();
}

// One clock time: "08.00", "07:30:00", "20-00", "9.00 pm", "8 pagi", "17.00 PM".
const TIME = String.raw`(\d{1,2})(?:[.:,\s-](\d{2}))?(?::\d{2})?\s*(am|pm|pagi|siang|sore|malam)?`;
const RANGE = new RegExp(String.raw`${TIME}\s*(?:--?|–|—|s\/d|sampai)\s*${TIME}`, 'gi');

function clock(hours, minutes, suffix) {
  let h = Number(hours);
  const marker = suffix?.toLowerCase();
  if ((marker === 'pm' || marker === 'sore' || marker === 'malam') && h < 12) h += 12;
  if (marker === 'siang' && h < 11) h += 12;
  if (marker === 'am' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${minutes ?? '00'}`;
}

/**
 * Every spelling in the workbook to one form: "08.00-20.00 WIB" and
 * "08.00 AM - 17.00 PM" become "08:00 – 20:00" and "08:00 – 17:00"; "24 Jam" becomes
 * "24 jam"; "Pickup 08.00 am–9.00 pm / Delivery 24 Jam" keeps its labels.
 */
function formatHours(value) {
  const parts = [];
  for (const line of value.split(/\n|;/)) {
    const label = line.match(/^\s*([A-Za-z][A-Za-z ]*?)\s+(?=\d)/)?.[1];
    const prefix = label && !/^(jam|buka)$/i.test(label) ? `${label} ` : '';
    const ranges = [...line.matchAll(RANGE)].filter(([, h1, m1, s1, h2, m2, s2]) => (m1 || s1) && (m2 || s2));
    if (ranges.length) {
      for (const [, h1, m1, s1, h2, m2, s2] of ranges) parts.push(`${prefix}${clock(h1, m1, s1)} – ${clock(h2, m2, s2)}`);
    } else if (/24\s*jam/i.test(line)) {
      parts.push(`${prefix}24 jam`);
    }
  }
  return parts.length ? parts.join(', ') : 'Tidak tersedia';
}

const inIndonesia = ({ lat, lng }) => lat > -11.5 && lat < 6.5 && lng > 94 && lng < 141.5;

/**
 * The workbook coordinate, read as-is. Some rows have latitude and longitude in
 * each other's columns, or lost their decimal point ("-6392518"); those are put
 * right here without touching the workbook. Anything else unusable gives null.
 */
function excelCoordinate(row, rowNumber, id, agent) {
  const address = cellText(row.getCell(COL.alamat)).toUpperCase();
  const lat = parseFloat(cellValue(row.getCell(COL.latitude)));
  const lng = parseFloat(cellValue(row.getCell(COL.longitude)));
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
  const fixedByHand = FIXED_COORDINATES[id];
  if (fixedByHand?.broken === `${lat},${lng}`) return { lat: fixedByHand.lat, lng: fixedByHand.lng };
  // A repaired coordinate must land where the agent works, or it is only a guess.
  const plausible = (point) => AGENTS[agent].provinces.includes(provinceAt(point));
  // A latitude that lost its minus sign puts a southern point north of the equator.
  const unsigned = (point) => (plausible(point) ? point : plausible({ ...point, lat: -point.lat }) ? { ...point, lat: -point.lat } : null);
  // The same, when the address names the agent's province the negated latitude lands in.
  const named = AGENTS[agent].provinces.filter((name) => address.includes(name.toUpperCase()));
  const matchesAddress = (point) => named.includes(provinceAt(point));
  if (inIndonesia({ lat, lng })) {
    if (named.length && !matchesAddress({ lat, lng }) && matchesAddress({ lat: -lat, lng })) {
      console.log(`Row ${rowNumber} ${id}: latitude ${lat} read as ${-lat}, as the address says ${named.join('/')}`);
      return { lat: -lat, lng };
    }
    const flipped = !plausible({ lat, lng }) && unsigned({ lat, lng });
    if (flipped && flipped.lat !== lat) {
      console.log(`Row ${rowNumber} ${id}: latitude ${lat} read as ${flipped.lat}`);
      return flipped;
    }
    return { lat, lng };
  }
  const swapped = { lat: lng, lng: lat };
  if (inIndonesia(swapped) && plausible(swapped)) return swapped;
  // Shift a lost decimal point back until the value is a plausible coordinate.
  const rescale = (value, min, max) => {
    let v = value;
    while (!(v > min && v < max) && Math.abs(v) >= Math.max(-min, max)) v /= 10;
    return v > min && v < max ? Number(v.toFixed(7)) : null;
  };
  const fixed = { lat: rescale(lat, -11.5, 6.5), lng: rescale(lng, 94, 141.5) };
  if (fixed.lat !== null && fixed.lng !== null && unsigned(fixed)) return unsigned(fixed);
  console.log(`Row ${rowNumber} ${id}: workbook coordinate ${lat}, ${lng} is not in Indonesia`);
  return null;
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

    if (CLOSED.has(cellText(row.getCell(COL.fungsiDp)))) {
      console.log(`Skipped row ${rowNumber} ${id}: marked closed`);
      return;
    }

    rows.push({
      row,
      rowNumber,
      id,
      agent,
      excel: excelCoordinate(row, rowNumber, id, agent),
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

  // A Plus Code only pins a point within a one-degree square, so it is decoded near
  // the row's own coordinate, or near the middle of the agent's area without one.
  const median = (values) => values.sort((x, y) => x - y)[Math.floor(values.length / 2)];
  const agentCentre = {};
  for (const agent of new Set(rows.map((r) => r.agent))) {
    const known = rows.filter((r) => r.agent === agent && r.excel);
    agentCentre[agent] = {
      lat: median(known.map((r) => r.excel.lat)),
      lng: median(known.map((r) => r.excel.lng)),
    };
  }

  const usedKeys = new Set();
  let fromGoogle = 0;
  let wrongSharedLinks = 0;
  const points = [];
  for (const { row, rowNumber, id, agent, excel, link } of rows) {
    let pin = followsGoogle({ id, link }) ? locatePin(pins[link], excel ?? agentCentre[agent], agent) : null;
    // (A workbook latitude missing its minus sign still counts as agreeing.)
    const agrees = (p) =>
      distanceKm(p, excel) <= SHARED_LINK_TOLERANCE_KM ||
      distanceKm(p, { lat: -excel.lat, lng: excel.lng }) <= SHARED_LINK_TOLERANCE_KM;
    if (pin && excel && linkUses.get(link) > 1 && !agrees(pin)) {
      pin = null;
      wrongSharedLinks += 1;
    }
    if (pin) fromGoogle += 1;
    const position = pin ?? excel;
    if (!position) {
      console.log(`Skipped row ${rowNumber} ${id}: no usable coordinate or Google Maps link`);
      continue;
    }

    const name = cleanName(cellText(row.getCell(COL.namaDp)));
    // A few codes appear on more than one row, so the code alone cannot identify
    // a marker. The first row keeps the bare code, which keeps shared links short.
    const key = usedKeys.has(id) ? `${id}-${rowNumber}` : id;
    usedKeys.add(key);

    const address = cellText(row.getCell(COL.alamat));
    points.push({
      key,
      id,
      name,
      hub: AGENTS[agent].hub,
      province: provinceFor(agent, position, address),
      model: lookup(MODEL, (cellText(row.getCell(COL.modelBisnis)) || LOST_MODELS[id] || '').toUpperCase(), 'model', rowNumber),
      fungsi: lookup(FUNGSI, cellText(row.getCell(COL.fungsiDp)), 'fungsi', rowNumber),
      agent,
      address,
      lat: position.lat,
      lng: position.lng,
      hours: formatHours(cellText(row.getCell(COL.jamOperasional))),
    });
  }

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
