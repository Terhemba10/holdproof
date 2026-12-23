// Finds a website's own icon. Only official government sites are ever contacted.
import { isOfficialUrl } from './official.js';
import { COUNTRIES } from '../public/js/countries.js';

const MAX_BYTES = 200_000;
const TIMEOUT_MS = 4000;
const AGENT = 'Mozilla/5.0 (compatible; HoldProof)';

export const officialSite = (host) => /^[a-z0-9.-]{4,100}$/.test(host) && COUNTRIES.some((c) => isOfficialUrl(`https://${host}/`, c.code));
const officialAddress = (url) => url.protocol === 'https:' && officialSite(url.hostname);

/** Follows redirects itself, so none can lead away from government sites. */
async function get(address, signal) {
  let url = new URL(address);
  for (let hop = 0; hop < 4; hop += 1) {
    if (!officialAddress(url)) return null;
    const response = await fetch(url, { redirect: 'manual', headers: { 'User-Agent': AGENT }, signal });
    const next = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && next) url = new URL(next, url);
    else return response.ok ? { response, url } : null;
  }
  return null;
}

/** Judged by its first bytes. SVG is refused: it can carry script. */
export function imageType(body) {
  const starts = (...bytes) => bytes.every((b, i) => body[i] === b);
  if (starts(0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (starts(0x00, 0x00, 0x01, 0x00)) return 'image/x-icon';
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  return null;
}

async function image(address, signal) {
  const found = await get(address, signal).catch(() => null);
  if (!found || Number(found.response.headers.get('content-length')) > MAX_BYTES) return null;
  const body = Buffer.from(await found.response.arrayBuffer());
  const type = body.length > 0 && body.length <= MAX_BYTES && imageType(body);
  return type ? { type, body } : null;
}

export async function logoFor(site) {
  const host = String(site).toLowerCase();
  if (!officialSite(host)) return null;
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const plain = await image(`https://${host}/favicon.ico`, signal);
  if (plain) return plain;
  // Otherwise the icon the home page names.
  const home = await get(`https://${host}/`, signal).catch(() => null);
  if (!home) return null;
  const html = (await home.response.text()).slice(0, 200_000);
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    if (!/rel=["'][^"']*icon[^"']*["']/i.test(tag)) continue;
    const href = /href=["']([^"']+)["']/i.exec(tag)?.[1];
    const icon = href && (await image(new URL(href, home.url), signal));
    if (icon) return icon;
  }
  return null;
}
