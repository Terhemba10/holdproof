import { endpoint, UserError } from '../lib/http.js';
import { verify } from '../lib/tokens.js';
import { isoDate } from '../lib/validate.js';
import { currencyRates } from '../lib/coinstats.js';
import { readiness } from '../lib/calc.js';
import { buildReport } from '../lib/report.js';

export default endpoint({
  name: 'readiness',
  limit: { max: 20, windowMs: 600000 },
  // Signed readings carry every token. Vercel itself stops at 4.5 MB.
  maxBody: 4 * 1024 * 1024,
  async handler(body) {
    const rule = verify('rule', body.ruleToken);
    if (!rule.ok) throw new UserError('The rule check is out of date. Run the readiness check again.', 401);
    const tokens = Array.isArray(body.balanceTokens) ? body.balanceTokens.slice(0, 10) : [];
    const sources = new Map();
    for (const token of tokens) {
      const checked = verify('balance', token);
      if (!checked.ok) throw new UserError('A balance is out of date. Remove it and connect again.', 401);
      // The same wallet or account is only counted once: the newest reading wins.
      const previous = sources.get(checked.data.id);
      if (!previous || previous.iat <= checked.data.iat) sources.set(checked.data.id, checked.data);
    }
    if (!sources.size) throw new UserError('Connect a wallet or exchange first.');
    const bank = body.bank === undefined || body.bank === '' ? 0 : Number(body.bank);
    if (!Number.isFinite(bank) || bank < 0 || bank > 1e12) throw new UserError('Enter the bank balance as a positive number, or leave it empty.');

    const { case: input, rule: found } = rule.data;
    // A rule checked before purposes were kept apart is not used.
    if (found.purpose !== input.purpose) throw new UserError('The rule check is out of date. Run the readiness check again.', 401);
    // The rule's currency when it has one. Otherwise the user says which: we never guess.
    const given = body.bank !== undefined && body.bank !== '';
    let bankCurrency;
    if (given) {
      bankCurrency = found.currency || String(body.bankCurrency || '');
      if (!Intl.supportedValuesOf('currency').includes(bankCurrency)) throw new UserError('Choose the currency of your bank balance.');
    }
    const list = [...sources.values()];
    const cryptoUsd = list.reduce((sum, s) => sum + s.totalUsd, 0);
    const rates = found.found ? await currencyRates() : {};
    const result = readiness({ rule: found, cryptoUsd, rates, bank, bankCurrency, applicationDate: input.applicationDate, today: isoDate(new Date()) });
    return { report: await buildReport({ input, rule: found, sources: list, result }) };
  },
});
