import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkExtraction } from '../lib/rules.js';
import { readiness } from '../lib/calc.js';
import { isIncomeRule, markIncome, noResultReason, INCOME_NOTE } from '../public/js/reason.js';

const URL_ = 'https://www.gov.uk/uk-family-visa/proof-income';
const INCOME_LINE = 'You and your partner must have a combined income of at least £29,000 a year.';
const SAVINGS_LINE = 'You can also use savings of at least £88,500 instead of income.';

const answer = (quote, amount, extra = {}) => ({
  found: true, currency: 'GBP', cryptoStance: 'not_stated', holdingPeriodDays: 0, appliesToEveryone: true,
  components: [{ label: 'Required funds', amount, period: 'year', sourceIndex: 0, quote }], ...extra,
});
const read = (text, raw, purpose = 'sponsorship') => checkExtraction(raw, [{ url: URL_, title: 'Family visa', text }], 'GB', '2027-03-01', purpose);
const verdict = (rule) => readiness({ rule, cryptoUsd: 100000, rates: { GBP: 0.8 }, bank: 0, applicationDate: '2027-03-01', today: '2026-12-25' });

test('a searched income rule is flagged and gets no verdict', () => {
  const rule = read(INCOME_LINE, answer(INCOME_LINE, 29000));
  assert.equal(rule.income, true);
  assert.equal(rule.found, false);
  assert.equal(rule.amount, null);
  assert.equal(rule.components[0].amount, 29000);
  const result = verdict(rule);
  assert.equal(result.verdict, 'no_rule');
  assert.equal(result.shortfall, undefined);
  assert.equal(noResultReason({ rule, result, totalUsd: 100000 }), INCOME_NOTE);
  assert.equal(rule.savingsRoute, undefined, 'no savings route is invented');
});

test('a savings route on the same official page is quoted with its source', () => {
  const rule = read(`${INCOME_LINE}\n\n${SAVINGS_LINE}`, answer(INCOME_LINE, 29000));
  assert.equal(rule.savingsRoute.quote, SAVINGS_LINE);
  assert.equal(rule.savingsRoute.url, URL_);
  assert.equal(rule.amount, null);
});

test('salary and per-year thresholds are income; study costs and savings are not', () => {
  const rule = (purpose, quote, period = 'year') => ({ purpose, found: true, amount: 1, components: [{ label: 'Required funds', quote, period }] });
  assert.ok(isIncomeRule(rule('work', 'You need a salary of at least £41,700.', 'year')));
  assert.ok(isIncomeRule(rule('sponsorship', 'You must show at least £29,000 per year.')));
  assert.ok(!isIncomeRule(rule('study', 'You need living costs of €11,904 per year.')));
  assert.ok(!isIncomeRule(rule('work', 'You must have at least £1,270 in savings.', 'total')));
  assert.ok(!isIncomeRule({ ...rule('study', 'Annual income of £20,000.'), saved: { income: false } }), 'saved rules keep their own flag');
});

test('a result stored before the fix is still not compared with balances', () => {
  const old = { purpose: 'sponsorship', found: true, amount: 29000, currency: 'GBP', crypto: { stance: 'not_stated' }, holding: { days: 0 }, components: [{ label: 'Required funds', amount: 29000, period: 'year', quote: INCOME_LINE, url: URL_ }] };
  assert.equal(verdict(old).verdict, 'no_rule');
  assert.equal(markIncome(old).income, true);
});
