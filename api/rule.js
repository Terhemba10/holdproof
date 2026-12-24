import { endpoint, UserError } from '../lib/http.js';
import { validateCase } from '../lib/validate.js';
import { findRule } from '../lib/rules.js';
import { generateJson } from '../lib/gemini.js';
import { visitorKeys, ensureAllowed, reserve, refund, refundVisitor, reserveSite, refundSite } from '../lib/quota.js';
import { ruleKeys, readRule, writeRule, dropRule, REFRESH_AFTER_MS } from '../lib/cache.js';
import { recheck } from '../lib/recheck.js';
import { savedRule } from '../lib/saved.js';
import { extractMany } from '../lib/tavily.js';
import { expiryOf, needsRecheck } from '../public/js/expiry.js';
import { markIncome } from '../public/js/reason.js';
import { timed } from '../lib/timing.js';
import { sign } from '../lib/tokens.js';

const clock = (ms) => new Date(ms).toISOString().slice(11, 16);

const TOKEN_SECONDS = 6 * 3600;
const hasAmount = (rule) => Boolean(rule.found || rule.partial || rule.income);
const worthKeeping = (rule) => hasAmount(rule) || Boolean(rule.noFixedAmount);

/** A new search. `count` and `uncount` say whose allowance the AI call comes out of. */
async function search(input, keys, previousKey, count, uncount) {
  const started = Date.now();
  const rule = await findRule(input, {
    generate: async (args) => {
      // The second read belongs to a check already counted.
      if (args.retry) return generateJson(args);
      await count();
      try {
        return await generateJson(args);
      } catch (error) {
        await uncount();
        throw error;
      }
    },
  });
  timed('rule search total', started);
  // A result with nothing proven is not stored.
  if (worthKeeping(rule)) await writeRule(keys, rule, previousKey);
  else if (previousKey) await dropRule(previousKey);
  return rule;
}

export default endpoint({
  name: 'rule',
  limit: { max: 8, windowMs: 600000, globalMax: 60 },
  async handler(body, req, res) {
    const input = validateCase(body);
    const refresh = body.refresh === true;
    const cachedOnly = body.cachedOnly === true;
    const keys = ruleKeys(input);
    const hit = await readRule(keys);
    const answer = (found, cached) => {
      // Answers stored before income rules were told apart are marked here.
      const rule = { ...markIncome(found), expiresAt: new Date(expiryOf(found)).toISOString() };
      const left = Math.max(1, Math.floor((expiryOf(found) - Date.now()) / 1000));
      return { case: input, rule, cached, ruleToken: sign('rule', { case: input, rule }, Math.min(TOKEN_SECONDS, left)) };
    };

    // A saved rule that was checked and approved needs no search and uses no allowance.
    const saved = await savedRule(input);
    if (saved) return answer(saved, true);

    if (hit.rule && !refresh) {
      const rule = hit.rule;
      if (!needsRecheck(rule)) return answer(rule, true);
      const outcome = await recheck(rule, extractMany);
      const now = new Date().toISOString();
      const { changed, recheckFailedAt, ...clean } = rule;
      if (outcome === 'same') {
        const confirmed = { ...clean, verifiedAt: now };
        await writeRule(keys, confirmed, hit.key);
        return answer(confirmed, true);
      }
      if (outcome === 'gone') {
        if (cachedOnly) {
          await dropRule(hit.key);
          throw new UserError('The official page has changed since this answer was stored. Search again.', 404);
        }
        try {
          return answer(await search(input, keys, hit.key, reserveSite, refundSite), false);
        } catch (error) {
          if (!(error instanceof UserError)) throw error;
        }
      }
      // Could not re-check, or could not search again: show what we have and say so.
      const stale = { ...clean, recheckFailedAt: now, ...(outcome === 'gone' ? { changed: true } : {}) };
      await writeRule(keys, stale, hit.key);
      return answer(stale, true);
    }
    // Lets a check of the live site look at stored answers without ever starting a search.
    if (cachedOnly) throw new UserError('No recent answer is stored for this case.', 404);
    // An answer with no amount can be searched again at once.
    if (hit.rule && hasAmount(hit.rule)) {
      const open = Date.parse(hit.rule.checkedAt) + REFRESH_AFTER_MS;
      if (Date.now() < open) {
        throw new UserError(`This was checked less than an hour ago, at ${clock(Date.parse(hit.rule.checkedAt))} UTC. You can check again after ${clock(open)} UTC.`, 429);
      }
    }

    const visitor = visitorKeys(req, res);
    await ensureAllowed(visitor);
    let counted = false;
    const count = async () => {
      await reserve(visitor);
      counted = true;
    };
    const rule = await search(input, keys, hit.key, count, () => refund(visitor));
    // No amount, no charge to the visitor. The site's daily count keeps it.
    if (counted && !hasAmount(rule)) await refundVisitor(visitor);
    return answer(rule, false);
  },
});
