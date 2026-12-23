// The sums behind the budget estimate. No pass or fail: nothing here sees a balance.
import { STATE_RULES, VISA_FEES } from './au-figures.js';

/** An estimate is offered only where no official money rule was found. */
export function offersEstimate(input, rule) {
  return input?.destination === 'AU' && input.purpose !== 'study' && Object.hasOwn({ rent: 1, ...VISA_FEES }, input.purpose) && !rule.found && !rule.partial;
}

export const monthly = (weekly) => (weekly * 52) / 12;

const bondFor = (state, weekly) => {
  if (state === 'vic') return monthly(weekly);
  if (state === 'sa') return weekly * (weekly > 800 ? 6 : 4);
  return weekly * 4;
};
const advanceFor = (weeks, weekly) => (weeks === 'month' ? monthly(weekly) : weekly * weeks);

/** Upfront costs for a low and a high weekly rent, plus any months of rent asked for. */
export function rentBudget(state, [lowRent, highRent], months = 0) {
  const rule = STATE_RULES[state];
  const side = (weekly, end) => {
    const bond = Math.round(bondFor(state, weekly));
    const advance = rule.advance ? Math.round(advanceFor(rule.advance[end], weekly)) : 0;
    const later = Math.round(monthly(weekly) * months);
    return { weekly, bond, advance, later, total: bond + advance + later };
  };
  return { low: side(lowRent, 0), high: side(highRent, 1), overLimit: Boolean(rule.noLimitAbove && highRent > rule.noLimitAbove) };
}

export function feeRange(purpose) {
  const amounts = VISA_FEES[purpose].map((f) => f.amount);
  return [Math.min(...amounts), Math.max(...amounts)];
}
