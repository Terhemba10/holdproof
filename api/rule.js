import { endpoint } from '../lib/http.js';
import { validateCase } from '../lib/validate.js';
import { findRule } from '../lib/rules.js';
import { sign } from '../lib/tokens.js';

const cache = new Map();

export default endpoint({
  name: 'rule',
  limit: { max: 8, windowMs: 600000, globalMax: 60 },
  async handler(body) {
    const input = validateCase(body);
    const key = JSON.stringify([input.nationality, input.residence, input.destination, input.purpose, input.applicationDate]);
    let rule = cache.get(key);
    if (!rule || Date.now() - Date.parse(rule.checkedAt) > 36e5) {
      rule = await findRule(input);
      if (cache.size > 200) cache.clear();
      if (rule.found) cache.set(key, rule);
    }
    return { case: input, rule, ruleToken: sign('rule', { case: input, rule }, 6 * 3600) };
  },
});
