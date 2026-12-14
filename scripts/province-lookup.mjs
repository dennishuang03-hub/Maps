// Province of a coordinate, from the geoBoundaries IDN ADM1 outlines
// (OpenStreetMap contributors, ODbL 1.0) stored in data/idn-provinces.geojson.
//
// That dataset predates the 2022 split of Papua, so points it places in Papua or
// Papua Barat are refined by the regency named in the address.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const NAME = {
  Aceh: 'Aceh',
  'North Sumatra': 'Sumatera Utara',
  'West Sumatra': 'Sumatera Barat',
  Riau: 'Riau',
  'Riau Islands': 'Kepulauan Riau',
  Jambi: 'Jambi',
  'South Sumatra': 'Sumatera Selatan',
  'Bangka-Belitung Islands': 'Kepulauan Bangka Belitung',
  Bengkulu: 'Bengkulu',
  Lampung: 'Lampung',
  'Jakarta Special Capital Region': 'DKI Jakarta',
  Banten: 'Banten',
  'West Java': 'Jawa Barat',
  'Central Java': 'Jawa Tengah',
  'Special Region of Yogyakarta': 'DI Yogyakarta',
  'East Java': 'Jawa Timur',
  Bali: 'Bali',
  'West Nusa Tenggara': 'Nusa Tenggara Barat',
  'East Nusa Tenggara': 'Nusa Tenggara Timur',
  'West Kalimantan': 'Kalimantan Barat',
  'Central Kalimantan': 'Kalimantan Tengah',
  'South Kalimantan': 'Kalimantan Selatan',
  'East Kalimantan': 'Kalimantan Timur',
  'North Kalimantan': 'Kalimantan Utara',
  'North Sulawesi': 'Sulawesi Utara',
  Gorontalo: 'Gorontalo',
  'Central Sulawesi': 'Sulawesi Tengah',
  'West Sulawesi': 'Sulawesi Barat',
  'South Sulawesi': 'Sulawesi Selatan',
  'Southeast Sulawesi': 'Sulawesi Tenggara',
  Maluku: 'Maluku',
  'North Maluku': 'Maluku Utara',
  Papua: 'Papua',
  'West Papua': 'Papua Barat',
};

// Regencies of the provinces created in 2022, as they appear in addresses.
const PAPUA_SPLIT = [
  ['Papua Selatan', /MERAUKE|BOVEN DIGOEL|MAPPI|ASMAT/],
  ['Papua Tengah', /MIMIKA|TIMIKA|NABIRE|PANIAI|DOGIYAI|DEIYAI|INTAN JAYA|PUNCAK/],
  ['Papua Pegunungan', /JAYAWIJAYA|WAMENA|LANNY JAYA|TOLIKARA|YAHUKIMO|NDUGA|MAMBERAMO TENGAH|YALIMO|PEGUNUNGAN BINTANG/],
  ['Papua Barat Daya', /SORONG|RAJA AMPAT|TAMBRAUW|MAYBRAT/],
];

const features = JSON.parse(readFileSync(path.join(__dirname, 'data', 'idn-provinces.geojson'), 'utf-8')).features;

const shapes = features.map((feature) => {
  const name = NAME[feature.properties.shapeName];
  if (!name) throw new Error(`Unknown province in boundary file: ${feature.properties.shapeName}`);
  const polygons = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const polygon of polygons) {
    for (const [x, y] of polygon[0]) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  return { name, polygons, box: [minX, minY, maxX, maxY] };
});

function inRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inPolygon(x, y, polygon) {
  return inRing(x, y, polygon[0]) && !polygon.slice(1).some((hole) => inRing(x, y, hole));
}

/** Squared distance in degrees from a point to the nearest edge of a shape. */
function edgeDistance(x, y, shape) {
  let best = Infinity;
  for (const polygon of shape.polygons) {
    for (const ring of polygon) {
      for (let i = 1; i < ring.length; i++) {
        const [ax, ay] = ring[i - 1];
        const [bx, by] = ring[i];
        const dx = bx - ax;
        const dy = by - ay;
        const t = dx || dy ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))) : 0;
        const ex = ax + t * dx - x;
        const ey = ay + t * dy - y;
        best = Math.min(best, ex * ex + ey * ey);
      }
    }
  }
  return best;
}

// Coastal points can fall just outside the simplified outline (a jetty, a reclaimed
// shore). Up to about 25 km out they take the nearest province.
const COAST_TOLERANCE = 0.23 ** 2;

const PAPUA_OUTLINES = new Set(['Papua', 'Papua Barat']);

/**
 * Province for a point; `null` when it is nowhere near Indonesian land.
 * With `among`, only those provinces are considered and the nearest one is
 * returned even when the point lies outside all of them.
 */
export function provinceAt({ lat, lng }, address = '', among = null) {
  const newPapua = among?.some((name) => PAPUA_SPLIT.some(([split]) => split === name));
  const candidates = among
    ? shapes.filter((s) => among.includes(s.name) || (newPapua && PAPUA_OUTLINES.has(s.name)))
    : shapes;
  let found = candidates.find(
    (s) => lng >= s.box[0] && lng <= s.box[2] && lat >= s.box[1] && lat <= s.box[3] && s.polygons.some((p) => inPolygon(lng, lat, p)),
  );
  if (!found) {
    let best = among ? Infinity : COAST_TOLERANCE;
    for (const shape of candidates) {
      const d = edgeDistance(lng, lat, shape);
      if (d < best) {
        best = d;
        found = shape;
      }
    }
  }
  if (!found) return null;

  if (PAPUA_OUTLINES.has(found.name)) {
    const text = String(address).toUpperCase();
    for (const [name, pattern] of PAPUA_SPLIT) if (pattern.test(text)) return name;
  }
  return found.name;
}

/** Rough distance in km from a point to a province's outline (0 when inside it). */
export function distanceToProvinceKm({ lat, lng }, name) {
  const outlines = shapes.filter((s) => s.name === name || (name.startsWith('Papua') && PAPUA_OUTLINES.has(s.name)));
  if (outlines.some((s) => s.polygons.some((p) => inPolygon(lng, lat, p)))) return 0;
  const km = Math.cos((lat * Math.PI) / 180) * 111;
  return Math.min(...outlines.map((s) => Math.sqrt(edgeDistance(lng, lat, s)) * km));
}
