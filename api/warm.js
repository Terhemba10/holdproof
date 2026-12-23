// Called by Vercel Cron, which sends "Authorization: Bearer <CRON_SECRET>".
import { endpoint, UserError } from '../lib/http.js';
import { fromCron } from '../lib/cron.js';
import { warmUp } from '../lib/warm.js';

export default endpoint({
  method: 'GET',
  name: 'warm',
  async handler(_body, req) {
    if (!fromCron(req)) throw new UserError('Not allowed.', 401);
    return warmUp();
  },
});
