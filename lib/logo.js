// Finds a website's own icon. Official government sites, or a public website that an estimate
// listed as a source. Never an address inside a private network.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { isOfficialUrl } from './official.js';
import { COUNTRIES } from '../public/js/countries.js';

const MAX_BYTES = 200_000;
const TIMEOUT_MS = 4000;
const AGENT = 'Mozilla/5.0 (compatible; HoldProof)';

export const officialSite = (host) => /^[a-z0-9.-]{4,100}$/.test(host) && COUNTRIES.some((c) => isOfficialUrl(`https://${host}/`, c.code));
const PRIVATE_V4 = /^(0|10|127)\.|^169\.254\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|^(22[4-9]|2[3-5]\d)\./;
const publicAddress = (ip) => (isIP(ip) === 4 ? !PRIVATE_V4.test(ip) : /^[23]/.test(ip));

export async function publicSite(host, resolve = lookup) {
  if (!/^(?=.{4,100}$)([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/.test(host) || /\.(local|localhost|internal|lan|home|test)$/.test(host)) return false;
  const found = await resolve(host, { all: true }).catch(() => []);
  return found.length > 0 && found.every((a) => publicAddress(a.address));
}

/** No more than the limit is ever read. */
async function bytes(response, max) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body || []) {
    chunks.push(chunk);
    size += chunk.length;
    if (size > max) break;
  }
  return Buffer.concat(chunks);
}

/** Follows redirects itself, so none can lead away from government sites. */
async function get(address, signal, allowed) {
  let url = new URL(address);
  for (let hop = 0; hop < 4; hop += 1) {
    if (url.protocol !== 'https:' || url.port || !(await allowed(url.hostname))) return null;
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

async function image(address, signal, allowed) {
  const found = await get(address, signal, allowed).catch(() => null);
  if (!found || Number(found.response.headers.get('content-length')) > MAX_BYTES) return null;
  const body = await bytes(found.response, MAX_BYTES);
  const type = body.length > 0 && body.length <= MAX_BYTES && imageType(body);
  return type ? { type, body } : null;
}

export async function logoFor(site, allowed = officialSite) {
  const host = String(site).toLowerCase();
  if (!(await allowed(host))) return null;
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const plain = await image(`https://${host}/favicon.ico`, signal, allowed);
  if (plain) return plain;
  // Otherwise the icon the home page names.
  const home = await get(`https://${host}/`, signal, allowed).catch(() => null);
  if (!home) return null;
  const html = (await bytes(home.response, 200_000)).toString('utf8');
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    if (!/rel=["'][^"']*icon[^"']*["']/i.test(tag)) continue;
    const href = /href=["']([^"']+)["']/i.exec(tag)?.[1];
    const icon = href && (await image(new URL(href, home.url), signal, allowed));
    if (icon) return icon;
  }
  return null;
}
