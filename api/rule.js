import { endpoint } from '../lib/http.js';
import { validateCase } from '../lib/validate.js';
import { findRule } from '../lib/rules.js';
import { generateJson } from '../lib/gemini.js';
import { visitorKeys, ensureAllowed, reserve, refund } from '../lib/quota.js';
import { getStore, PREFIX } from '../lib/store.js';
import { sign } from '../lib/tokens.js';

const CACHE_SECONDS = 24 * 3600;

// Cached rules are public page quotes, shared by everyone asking about the same route.
const routeKey = (c) => `${PREFIX}cache:v1:${c.nationality}:${c.residence}:${c.destination}:${c.purpose}`;

async function cached(key) {
  try {
    const value = await getStore()?.get(key);
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}

export default endpoint({
  name: 'rule',
  limit: { max: 8, windowMs: 600000, globalMax: 60 },
  async handler(body, req, res) {
    const input = validateCase(body);
    const key = routeKey(input);
    let rule = await cached(key);
    if (!rule) {
      const visitor = visitorKeys(req, res);
      await ensureAllowed(visitor);
      rule = await findRule(input, {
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
      if (rule.found) await getStore()?.set(key, JSON.stringify(rule), CACHE_SECONDS).catch(() => {});
    }
    return { case: input, rule, ruleToken: sign('rule', { case: input, rule }, 6 * 3600) };
  },
});
