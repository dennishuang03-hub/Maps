// Turns the Google Maps links in the workbook into the exact coordinate of the
// pin they open. Results are cached on disk and committed, so regenerating the
// data only goes online for links that have not been seen before.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const WORKERS = 3;
const PAUSE_MS = 250;
const MAX_REDIRECTS = 6;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function isGoogleMapsLink(link) {
  return /^https:\/\/(?:maps\.app\.goo\.gl|share\.google|(?:www\.)?google\.com\/maps)\b/.test(link);
}

/**
 * The pin coordinate in a full Google Maps URL, or null when there is none.
 * The "@lat,lng" part is deliberately ignored: it is the centre of the screen
 * when the link was copied, which can be kilometres from the pin.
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
    text.match(/[?&](?:q|daddr)=(-?\d+\.\d+),[+\s]*(-?\d+\.\d+)/);
  return match ? { lat: Number(match[1]), lng: Number(match[2]) } : null;
}

async function resolvePin(link) {
  let url = link;
  for (let i = 0; i < MAX_REDIRECTS; i += 1) {
    const pin = parsePin(url);
    if (pin) return pin;
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
    if (res.status >= 400) throw new Error(`HTTP ${res.status}`);
    const next = res.headers.get('location');
    if (!next) return null;
    url = new URL(next, url).href;
    if (new URL(url).hostname === 'consent.google.com') {
      url = new URL(url).searchParams.get('continue') ?? url;
    }
  }
  return parsePin(url);
}

/** Map of link to `{lat, lng}`, or to null when the link has no exact pin. */
export async function resolvePins(links, cacheFile) {
  const cache = existsSync(cacheFile) ? JSON.parse(await readFile(cacheFile, 'utf-8')) : {};
  const queue = [...new Set(links)].filter((link) => !(link in cache));
  if (queue.length === 0) return cache;

  console.log(`Resolving ${queue.length} Google Maps links`);
  const failed = [];
  const worker = async () => {
    while (queue.length > 0) {
      const link = queue.pop();
      try {
        cache[link] = await resolvePin(link);
      } catch (err) {
        failed.push(`${link} (${err.message})`);
      }
      await sleep(PAUSE_MS);
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));

  const sorted = Object.fromEntries(Object.entries(cache).sort(([a], [b]) => (a < b ? -1 : 1)));
  await mkdir(path.dirname(cacheFile), { recursive: true });
  await writeFile(cacheFile, `${JSON.stringify(sorted, null, 2)}\n`, 'utf-8');

  // A network error must not silently downgrade a pin to the workbook coordinate.
  if (failed.length > 0) {
    throw new Error(`Could not open ${failed.length} links, run again:\n${failed.join('\n')}`);
  }
  return cache;
}
