// Government median rents for one state. Vercel Cron also calls this once a day with
// no state, which refreshes whatever is a week old. It needs no secret: it can only
// read official files, at most once an hour per state, and returns public figures.
import { endpoint, UserError } from '../lib/http.js';
import { rentsFor, STATES } from '../lib/rents.js';

export default endpoint({
  method: 'GET',
  name: 'rents',
  limit: { max: 60, windowMs: 10 * 60 * 1000 },
  async handler(_body, req) {
    const state = new URL(req.url, 'http://localhost').searchParams.get('state');
    if (state === null) {
      // Side by side, so one slow government site does not hold up the others.
      const results = await Promise.all(Object.keys(STATES).map(async (id) => ({ state: id, status: (await rentsFor(id)).status })));
      return { results };
    }
    if (!Object.hasOwn(STATES, state)) throw new UserError('Unknown state.', 400);
    return rentsFor(state);
  },
});
