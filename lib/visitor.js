// Tells visitors apart without keeping their address.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const processSalt = randomBytes(32).toString('hex');

/** The secret salt for the daily counters, or null if the live site has none. */
export function salt() {
  if ((process.env.IP_SALT || '').length >= 16) return process.env.IP_SALT;
  return process.env.VERCEL ? null : 'local-development-only';
}

/** One-way fingerprint. Without IP_SALT it is only stable while this server runs. */
export function fingerprint(value) {
  return createHmac('sha256', salt() || processSalt).update(String(value)).digest('hex').slice(0, 32);
}

/** One home or phone owns a whole IPv6 /64 block, so count the block. */
export function network(ip) {
  const text = String(ip);
  if (!text.includes(':') || text.includes('.')) return text;
  const [head, tail] = text.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return groups.slice(0, 4).map((g) => parseInt(g || '0', 16).toString(16)).join(':');
}

const COOKIE = 'hp_visitor';

/** The id in our signed cookie. A missing or edited cookie gets a new one. */
export function cookieId(req, res) {
  const found = new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{32})\\.([a-f0-9]{32})`).exec(req.headers.cookie || '');
  if (found && timingSafeEqual(Buffer.from(fingerprint(`cookie:${found[1]}`)), Buffer.from(found[2]))) return found[1];
  const id = randomBytes(16).toString('hex');
  const secure = process.env.VERCEL ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${id}.${fingerprint(`cookie:${id}`)}; Path=/api; Max-Age=172800; HttpOnly; SameSite=Lax${secure}`);
  return id;
}
