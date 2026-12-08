// Turns the Google Maps links in the workbook into the exact coordinate of the
// pin they open. Results are cached on disk and committed, so regenerating the
// data only goes online for links that have not been seen before.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const WORKERS = 3;
const PAUSE_MS = 250;
const MAX_REDIRECTS = 6;
const SAVE_EVERY = 50;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function isGoogleMapsLink(link) {
  return /^https:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|share\.google|maps\.google\.com|(?:www\.)?google\.com\/maps)\b/.test(link);
}

/**
 * The pin coordinate in a full Google Maps URL, or null when there is none.
 * The "@lat,lng" part is normally ignored: it is the centre of the screen when
 * the link was copied, which can be kilometres from the pin. Street View links
 * ("!1e1") are the exception, because there it is where the camera stands.
 */
export function parsePin(url) {
  let text = url;
  try {
    text = decodeURIComponent(url);
  } catch {
    // Malformed escape: match against the raw URL.
  }
  const match =
    [...text.matchAll(/!3d(-?[\d.]+)!4d(-?[\d.]+)/g)].pop() ??
    text.match(/\/maps\/(?:search|place)\/(-?\d+\.\d+),[+\s]*(-?\d+\.\d+)/) ??
    text.match(/[?&](?:q|daddr)=(-?\d+\.\d+),[+\s]*(-?\d+\.\d+)/) ??
    text.match(/\/maps\/@(-?\d+\.\d+),(-?\d+\.\d+),[\d.]+a,[^/]*\/data=[^?]*!1e1!/);
  return match ? { lat: Number(match[1]), lng: Number(match[2]) } : null;
}

const PLUS_DIGITS = '23456789CFGHJMPQRVWX';

/** The short Plus Code ("73VQ+XFV") that starts a place name in a URL, if any. */
function parsePlusCode(url) {
  const digit = `[${PLUS_DIGITS}]`;
  const match = decodeURIComponent(url).match(
    new RegExp(`(?:/place/|[?&]q=)(${digit}{4})[+ ](${digit}{2,3})(?=[+, ])`),
  );
  return match ? { plusCode: `${match[1]}+${match[2]}` } : null;
}

/**
 * Coordinate of a resolved link. A short Plus Code only fixes the position
 * within one degree (about 110 km), so `near` picks which degree it is in.
 */
export function locate(pin, near) {
  if (!pin?.plusCode) return pin;
  const digits = pin.plusCode.replace('+', '');
  let lat = 0;
  let lng = 0;
  let height = 1;
  let width = 1;
  for (let i = 0; i < 6; i += 2) {
    height /= 20;
    width /= 20;
    lat += PLUS_DIGITS.indexOf(digits[i]) * height;
    lng += PLUS_DIGITS.indexOf(digits[i + 1]) * width;
  }
  if (digits.length > 6) {
    // The seventh digit splits the cell into 5 rows of 4.
    const cell = PLUS_DIGITS.indexOf(digits[6]);
    height /= 5;
    width /= 4;
    lat += Math.floor(cell / 4) * height;
    lng += (cell % 4) * width;
  }
  lat += height / 2;
  lng += width / 2;
  const round = (value) => Number(value.toFixed(6));
  return {
    lat: round(Math.round(near.lat - lat) + lat),
    lng: round(Math.round(near.lng - lng) + lng),
  };
}

async function resolvePin(link) {
  let url = link;
  for (let i = 0; i < MAX_REDIRECTS; i += 1) {
    const pin = parsePin(url);
    if (pin) return pin;
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
    if (res.status >= 400) throw new Error(`HTTP ${res.status}`);
    const next = res.headers.get('location');
    if (!next) return parsePlusCode(url);
    url = new URL(next, url).href;
    if (new URL(url).hostname === 'consent.google.com') {
      url = new URL(url).searchParams.get('continue') ?? url;
    }
  }
  return parsePin(url);
}

/** Map of link to `{lat, lng}`, `{plusCode}`, or null when it has no exact location. */
export async function resolvePins(links, cacheFile) {
  const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf-8')) : {};
  const queue = [...new Set(links)].filter((link) => !(link in cache));
  if (queue.length === 0) return cache;

  console.log(`Resolving ${queue.length} Google Maps links`);
  // Saved along the way, so an interrupted run resumes where it stopped.
  mkdirSync(path.dirname(cacheFile), { recursive: true });
  const save = () => {
    const sorted = Object.fromEntries(Object.entries(cache).sort(([a], [b]) => (a < b ? -1 : 1)));
    writeFileSync(cacheFile, `${JSON.stringify(sorted, null, 2)}
`, 'utf-8');
  };

  const failed = [];
  const worker = async () => {
    while (queue.length > 0) {
      const link = queue.pop();
      try {
        cache[link] = await resolvePin(link);
      } catch (err) {
        failed.push(`${link} (${err.message})`);
      }
      if (queue.length % SAVE_EVERY === 0) save();
      await sleep(PAUSE_MS);
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));

  save();

  // A network error must not silently downgrade a pin to the workbook coordinate.
  if (failed.length > 0) {
    throw new Error(`Could not open ${failed.length} links, run again:\n${failed.join('\n')}`);
  }
  return cache;
}
