// All money and date calculations. No AI is involved here.
import { isIncomeRule } from '../public/js/reason.js';

export const BUFFER_DAYS = 3;
export const MARGIN = 0.05;

const round = (n) => Math.round(n * 100) / 100;

export function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Convert US dollars with CoinStats rates (units per 1 USD). */
export function fromUsd(usd, currency, rates) {
  const rate = currency === 'USD' ? 1 : Number(rates?.[currency]);
  return rate > 0 ? round(usd * rate) : null;
}

export function readiness({ rule, cryptoUsd, rates, bank = 0, bankCurrency, applicationDate, today }) {
  // With no verdict, what the user told us about their bank is still kept, in its own currency.
  const declared = bankCurrency ? { bank: round(bank), bankCurrency } : {};
  if (!rule?.found || !(rule.amount > 0) || isIncomeRule(rule)) return { verdict: 'no_rule', ...declared };
  const crypto = fromUsd(cryptoUsd, rule.currency, rates);
  if (crypto === null) return { verdict: 'no_rate', currency: rule.currency, ...declared };

  const cryptoCounts = rule.crypto.stance === 'accepted';
  const required = rule.amount;
  const counted = round(bank + (cryptoCounts ? crypto : 0));
  const gap = round(Math.max(0, required - counted));
  const result = {
    currency: rule.currency,
    required,
    bank: round(bank),
    bankCurrency: rule.currency,
    crypto,
    cryptoCounts,
    // Money that has to sit in a bank account.
    bankNeeded: cryptoCounts ? 0 : required,
    gap,
    toSell: 0,
    shortfall: 0,
    convertBy: null,
    earliestApplication: null,
  };

  if (gap === 0) return { ...result, verdict: 'ready' };
  if (cryptoCounts) return { ...result, verdict: 'short', shortfall: gap };

  const needed = round(gap * (1 + MARGIN));
  result.toSell = Math.min(needed, crypto);
  result.shortfall = round(Math.max(0, needed - crypto));

  const lead = (rule.holding?.days || 0) + BUFFER_DAYS;
  const convertBy = addDays(applicationDate, -lead);
  if (convertBy < today) {
    return { ...result, verdict: result.shortfall ? 'short' : 'too_late', earliestApplication: addDays(today, lead) };
  }
  result.convertBy = convertBy;
  return { ...result, verdict: result.shortfall ? 'short' : 'convert' };
}
