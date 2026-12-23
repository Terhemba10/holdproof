// Vercel Cron sends "Authorization: Bearer <CRON_SECRET>".
import { timingSafeEqual } from 'node:crypto';

export function fromCron(req) {
  const secret = process.env.CRON_SECRET || '';
  const sent = Buffer.from(String(req.headers.authorization || ''));
  const expected = Buffer.from(`Bearer ${secret}`);
  return secret.length >= 16 && sent.length === expected.length && timingSafeEqual(sent, expected);
}
