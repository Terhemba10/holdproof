import { createHmac, timingSafeEqual } from 'node:crypto';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { requireEnv, ConfigError } from './env.js';

// Token format: HP1.<kind>.<base64url(deflate(json))>.<base64url(hmac)>
// The kind is signed, so a token made for one purpose cannot be used for another.

function secret() {
  const value = requireEnv('REPORT_SECRET');
  if (value.length < 32) throw new ConfigError('REPORT_SECRET must be at least 32 characters.');
  return value;
}

function mac(text) {
  return createHmac('sha256', secret()).update(text).digest('base64url');
}

export function sign(kind, data, ttlSeconds, now = Date.now()) {
  const iat = Math.floor(now / 1000);
  const json = JSON.stringify({ ...data, iat, exp: iat + ttlSeconds });
  const head = `HP1.${kind}.${deflateRawSync(json).toString('base64url')}`;
  return `${head}.${mac(head)}`;
}

/** Returns { ok, data } or { ok:false, reason: 'invalid' | 'expired', data? } */
export function verify(kind, token, now = Date.now()) {
  // A balance reading lists every token a wallet holds, so it is allowed to be much longer.
  const [maxToken, maxData] = kind === 'balance' ? [2e6, 4 * 1024 * 1024] : [24000, 256 * 1024];
  if (typeof token !== 'string' || token.length > maxToken) return { ok: false, reason: 'invalid' };
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'HP1' || parts[1] !== kind) return { ok: false, reason: 'invalid' };
  const expected = Buffer.from(mac(parts.slice(0, 3).join('.')));
  const given = Buffer.from(parts[3]);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { ok: false, reason: 'invalid' };
  let data;
  try {
    data = JSON.parse(inflateRawSync(Buffer.from(parts[2], 'base64url'), { maxOutputLength: maxData }));
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (now / 1000 >= data.exp) return { ok: false, reason: 'expired', data };
  return { ok: true, data };
}
