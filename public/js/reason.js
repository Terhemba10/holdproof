// Why there is no readiness result, in plain words. The server and the pages share this.

import { noRuleShort } from './purposes.js';

export const INCOME_NOTE = 'This is an income requirement, not a savings amount';

const INCOME = /\b(income|salary|salaries|wages?|earn(s|ed|ing|ings)?|remuneration)\b/i;
const YEARLY = /\bper (year|annum)\b|\ba year\b|\beach year\b|\bannual(ly)?\b|\byearly\b/i;
const SAVINGS = /\bsavings\b|\bdeposit\b|blocked account|bank (statement|account|balance)|\bfunds\b|living (costs?|expenses)/i;

/** Money a person must earn, not money they must hold. It is never compared with balances. */
export function isIncomeRule(rule) {
  // Saved rules were checked by hand, so their own flag decides.
  if (rule?.saved) return rule.saved.income === true;
  if (rule?.income) return true;
  return (rule?.components || []).some((c) => {
    const text = `${c.label} ${c.quote}`;
    // Students are asked for living costs a year, which is money to hold.
    if (rule.purpose === 'study') return /\b(annual|yearly) (income|salary)\b/i.test(text) && !SAVINGS.test(text);
    const periodic = c.period === 'year' || c.period === 'month' || YEARLY.test(text);
    if (INCOME.test(text)) return periodic || /\b(income|salary) (of|threshold|requirement)\b/i.test(text);
    // A bare yearly figure is read as income only where an income test is the usual kind. The label is
    // not looked at for savings words: it is "Required funds" when the reader gave none.
    return ['work', 'sponsorship'].includes(rule.purpose) && (c.period === 'year' || YEARLY.test(c.quote)) && !SAVINGS.test(c.quote);
  });
}

/** An income rule carries its flag and no total, so no page or sum can treat it as savings. */
export function markIncome(rule) {
  if (rule?.saved || !isIncomeRule(rule)) return rule;
  const { perMonth, places, lowerAmount, ...rest } = rule;
  return { ...rest, income: true, found: false, partial: false, amount: null };
}

/** Only for a verdict that gives no answer. `totalUsd` is all the verified crypto. */
export function noResultReason({ rule, result, totalUsd }) {
  if (result.verdict !== 'no_rule' && result.verdict !== 'no_rate') return null;
  if (result.verdict === 'no_rule') {
    if (isIncomeRule(rule)) return INCOME_NOTE;
    if (rule?.noFixedAmount) return 'The official page sets no fixed amount';
    if (rule?.partial) return 'The official page does not say how many months to show';
    if (rule?.purpose && !rule.candidates?.length) return noRuleShort(rule.purpose, rule.destination);
    return 'No official amount could be confirmed';
  }
  if (!(totalUsd > 0) && !(result.bank > 0)) return 'No balances added';
  return `No exchange rate for ${result.currency || rule?.currency || 'this currency'}`;
}
