// Weekly Vercel Cron: are the quotes of the saved rules still on their official pages?
import { endpoint, UserError } from '../lib/http.js';
import { fromCron } from '../lib/cron.js';
import { recheckSaved } from '../lib/saved.js';
import { extractMany } from '../lib/tavily.js';

export default endpoint({
  method: 'GET',
  name: 'recheck',
  async handler(_body, req) {
    if (!fromCron(req)) throw new UserError('Not allowed.', 401);
    const rules = await recheckSaved(extractMany);
    for (const r of rules.filter((x) => x.flagged || x.outcome !== 'same')) console.log(`[recheck] ${r.id} ${r.outcome}${r.flagged ? ' FLAGGED for review' : ''}`);
    return { rules };
  },
});
