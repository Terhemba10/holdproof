// Why there is no readiness result, in plain words. The server and the pages share this.

import { noRuleShort } from './purposes.js';

/** Only for a verdict that gives no answer. `totalUsd` is all the verified crypto. */
export function noResultReason({ rule, result, totalUsd }) {
  if (result.verdict !== 'no_rule' && result.verdict !== 'no_rate') return null;
  if (result.verdict === 'no_rule') {
    if (rule?.saved?.income) return 'This rule is about yearly income, not savings';
    if (rule?.noFixedAmount) return 'The official page sets no fixed amount';
    if (rule?.partial) return 'The official page does not say how many months to show';
    if (rule?.purpose && !rule.candidates?.length) return noRuleShort(rule.purpose, rule.destination);
    return 'No official amount could be confirmed';
  }
  if (!(totalUsd > 0) && !(result.bank > 0)) return 'No balances added';
  return `No exchange rate for ${result.currency || rule?.currency || 'this currency'}`;
}
