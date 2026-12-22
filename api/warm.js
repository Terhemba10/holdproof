// Called by Vercel Cron, which sends "Authorization: Bearer <CRON_SECRET>".
import { timingSafeEqual } from 'node:crypto';
import { endpoint, UserError } from '../lib/http.js';
import { warmUp } from '../lib/warm.js';

function fromCron(req) {
  const secret = process.env.CRON_SECRET || '';
  const sent = Buffer.from(String(req.headers.authorization || ''));
  const expected = Buffer.from(`Bearer ${secret}`);
  return secret.length >= 16 && sent.length === expected.length && timingSafeEqual(sent, expected);
}

export default endpoint({
  method: 'GET',
  name: 'warm',
  async handler(_body, req) {
    if (!fromCron(req)) throw new UserError('Not allowed.', 401);
    return warmUp();
  },
});
