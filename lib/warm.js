// Once a day, research popular study routes so visitors find them ready.
import { findRule } from './rules.js';
import { generateJson } from './gemini.js';
import { reserveWarm, refundWarm } from './quota.js';
import { ruleKeys, readRule, writeRule, lifetime } from './cache.js';
import { getStore, PREFIX } from './store.js';

export const POPULAR = ['GB', 'CA', 'DE', 'FR', 'AU', 'IE', 'NL', 'US'];
export const PER_RUN = 6;
const SLOW_MS = 60000;
const STOP_STARTING_MS = 150000;

export async function warmUp({ now = () => Date.now(), find = findRule, generate = generateJson } = {}) {
  const started = now();
  const today = new Date(started);
  const done = [];
  let limit = PER_RUN;
  let searches = 0;
  for (const destination of POPULAR) {
    if (searches >= limit || now() - started > STOP_STARTING_MS) break;
    // Applications a month from now; no particular nationality or residence.
    const input = { destination, purpose: 'study', nationality: '', residence: '', applicationDate: new Date(started + 30 * 864e5).toISOString().slice(0, 10) };
    const keys = ruleKeys(input);
    if ((await readRule(keys)).rule) continue;
    // Last time this destination's rule depended on who was asking, so it could not be shared.
    const skip = `${PREFIX}warm:skip:${destination}`;
    if (await getStore()?.get(skip)) continue;

    const before = now();
    let reserved = false;
    try {
      const rule = await find(input, {
        generate: async (args) => {
          if (args.retry) return generate(args);
          await reserveWarm(today);
          reserved = true;
          searches += 1;
          try {
            return await generate(args);
          } catch (error) {
            await refundWarm(today);
            throw error;
          }
        },
      });
      const usable = rule.found || rule.partial || rule.income || Boolean(rule.noFixedAmount);
      if (usable && rule.scope === 'shared') {
        await writeRule(keys, rule);
        done.push(`${destination} saved for ${Math.round(lifetime(rule) / 3600)}h`);
      } else {
        if (usable) await getStore()?.set(skip, '1', 7 * 24 * 3600);
        done.push(`${destination} ${usable ? 'depends on the person' : 'no supported amount'}`);
      }
    } catch (error) {
      done.push(`${destination} ${reserved ? 'search failed' : 'not started'}`);
      // The site cap, our own budget or Google's quota: stop rather than keep trying.
      if (!reserved || /allowance|budget/i.test(error.message)) break;
    }
    if (now() - before > SLOW_MS) limit = Math.min(limit, 2);
  }
  return { done, searches };
}
