import { endpoint, UserError } from '../lib/http.js';
import { validateCase } from '../lib/validate.js';
import { findRule } from '../lib/rules.js';
import { generateJson } from '../lib/gemini.js';
import { visitorKeys, ensureAllowed, reserve, refund } from '../lib/quota.js';
import { ruleKeys, readRule, writeRule, REFRESH_AFTER_MS } from '../lib/cache.js';
import { timed } from '../lib/timing.js';
import { sign } from '../lib/tokens.js';

const clock = (ms) => new Date(ms).toISOString().slice(11, 16);

export default endpoint({
  name: 'rule',
  limit: { max: 8, windowMs: 600000, globalMax: 60 },
  async handler(body, req, res) {
    const input = validateCase(body);
    const refresh = body.refresh === true;
    const keys = ruleKeys(input);
    const hit = await readRule(keys);
    const answer = (rule, cached) => ({ case: input, rule, cached, ruleToken: sign('rule', { case: input, rule }, 6 * 3600) });

    if (hit.rule && !refresh) return answer(hit.rule, true);
    // Lets a check of the live site look at stored answers without ever starting a search.
    if (body.cachedOnly === true) throw new UserError('No recent answer is stored for this case.', 404);
    if (hit.rule) {
      const open = Date.parse(hit.rule.checkedAt) + REFRESH_AFTER_MS;
      if (Date.now() < open) {
        throw new UserError(`This was checked less than an hour ago, at ${clock(Date.parse(hit.rule.checkedAt))} UTC. You can check again after ${clock(open)} UTC.`, 429);
      }
    }

    const visitor = visitorKeys(req, res);
    await ensureAllowed(visitor);
    const started = Date.now();
    const rule = await findRule(input, {
      generate: async (args) => {
        await reserve(visitor);
        try {
          return await generateJson(args);
        } catch (error) {
          await refund(visitor);
          throw error;
        }
      },
    });
    timed('rule search total', started);
    // A proven monthly figure is worth keeping too. A result with no figure is not stored.
    if (rule.found || rule.partial) await writeRule(keys, rule, hit.key);
    return answer(rule, false);
  },
});
