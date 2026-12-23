import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '@noble/curves/ed25519.js';
import { base58 } from '@scure/base';
import { readiness } from '../lib/calc.js';
import { numbersIn, quoteOnPage, containsAmount, currencyMatches } from '../lib/quotes.js';
import { isOfficialUrl } from '../lib/official.js';
import { sign, verify } from '../lib/tokens.js';
import { verifySignature, normaliseAddress } from '../lib/signatures.js';
import { cleanHoldings } from '../lib/holdings.js';
import { withMissingRates } from '../lib/coinstats.js';
import { checkExtraction, findRule, excerpt } from '../lib/rules.js';
import { quoteOnPage as onPage } from '../lib/quotes.js';
import { validateCase } from '../lib/validate.js';
import { parseInteraction, generateJson } from '../lib/gemini.js';
import { allow, resetLimits } from '../lib/ratelimit.js';

process.env.REPORT_SECRET = 'test-secret-that-is-long-enough-for-hmac-use-0123';

const rule = (extra = {}) => ({ found: true, amount: 10000, currency: 'GBP', crypto: { stance: 'not_stated' }, holding: { days: 28 }, ...extra });
const base = { rates: { GBP: 0.8 }, applicationDate: '2027-06-30', today: '2026-12-22' };

test('crypto that is not accepted must be converted, with margin and buffer', () => {
  const r = readiness({ ...base, rule: rule(), cryptoUsd: 20000, bank: 2000 });
  assert.equal(r.verdict, 'convert');
  assert.equal(r.crypto, 16000);
  assert.equal(r.gap, 8000);
  assert.equal(r.toSell, 8400);
  assert.equal(r.shortfall, 0);
  assert.equal(r.convertBy, '2027-05-30'); // 28 days held + 3 day buffer
});

test('not enough crypto shows the missing amount', () => {
  const r = readiness({ ...base, rule: rule(), cryptoUsd: 5000 });
  assert.equal(r.verdict, 'short');
  assert.equal(r.shortfall, 6500); // 10000 * 1.05 - 4000
});

test('accepted crypto counts, bank money alone can be enough, late dates are flagged', () => {
  assert.equal(readiness({ ...base, rule: rule({ crypto: { stance: 'accepted' } }), cryptoUsd: 20000 }).verdict, 'ready');
  assert.equal(readiness({ ...base, rule: rule(), cryptoUsd: 0, bank: 10000 }).verdict, 'ready');
  const late = readiness({ ...base, rule: rule(), cryptoUsd: 90000, applicationDate: '2027-01-10' });
  assert.equal(late.verdict, 'too_late');
  assert.equal(late.earliestApplication, '2027-01-22');
  assert.equal(late.convertBy, null);
});

test('no rule or no exchange rate gives no verdict', () => {
  assert.equal(readiness({ ...base, rule: { found: false }, cryptoUsd: 1 }).verdict, 'no_rule');
  assert.equal(readiness({ ...base, rule: rule({ currency: 'XXX' }), cryptoUsd: 1 }).verdict, 'no_rate');
});

test('numbers are read in common national formats', () => {
  assert.deepEqual(numbersIn('£1,334'), [1334]);
  assert.deepEqual(numbersIn('11.208,00 €'), [11208]);
  assert.deepEqual(numbersIn('CAD 22 895'), [22895]);
  assert.deepEqual(numbersIn('AUD $29,710.'), [29710]);
  assert.ok(!containsAmount('you need 12,000 pounds', 1200));
});

test('quotes must really be on the page', () => {
  const page = 'You must show **£1,334** a month for [living costs](https://x.gov.uk) — for up to 9 months.';
  assert.ok(quoteOnPage('You must show £1,334 a month for living costs - for up to 9 months.', page));
  assert.ok(!quoteOnPage('You must show £1,500 a month for living costs', page));
});

test('only official pages of the destination are accepted', () => {
  for (const [url, country] of [
    ['https://www.gov.uk/student-visa/money', 'GB'],
    ['https://www.canada.ca/en/immigration.html', 'CA'],
    ['https://www.uscis.gov/x', 'US'],
    ['https://immi.homeaffairs.gov.au/x', 'AU'],
    ['https://www.mofa.go.jp/x', 'JP'],
    ['https://www.auswaertiges-amt.de/x', 'DE'],
    ['https://www.gov.br/x', 'BR'],
    ['https://home-affairs.ec.europa.eu/x', 'DE'],
  ]) assert.ok(isOfficialUrl(url, country), url);

  for (const [url, country] of [
    ['https://gov.uk.visa-help.com/', 'GB'],
    ['https://notgov.uk/', 'GB'],
    ['http://www.gov.uk/x', 'GB'],
    ['https://www.gov.uk@evil.com/x', 'GB'],
    ['https://www.uscis.gov/x', 'GB'],
    ['https://www.gov.uk/x', 'CA'],
    ['https://go.com/x', 'US'],
    ['https://home-affairs.ec.europa.eu/x', 'US'],
    ['javascript:alert(1)', 'GB'],
  ]) assert.ok(!isOfficialUrl(url, country), url);
});

test('signed tokens reject edits, other kinds and old age', () => {
  const token = sign('report', { amount: 10 }, 100, 1000000);
  assert.equal(verify('report', token, 1050000).data.amount, 10);
  assert.equal(verify('report', token, 1200000).reason, 'expired');
  assert.equal(verify('rule', token, 1050000).reason, 'invalid');
  const parts = token.split('.');
  const forged = sign('report', { amount: 99 }, 100, 1000000).split('.')[2];
  assert.equal(verify('report', [parts[0], parts[1], forged, parts[3]].join('.'), 1050000).reason, 'invalid');
  for (const bad of ['', 'abc', 'HP1.report..', 5, null, 'x'.repeat(30000)]) assert.equal(verify('report', bad).ok, false);
});

test('an EVM signature made by Foundry cast is accepted, and only for its address and message', () => {
  const address = normaliseAddress('evm', '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266');
  const message = 'HoldProof test message\nline two';
  const signature = '0xd1a50454d270d63cbb1183336b3c72107e4cb12137ac2a5296c4e69e2fa06f9839d1031d65bc33b782d28d5bd6ef034335f113e7ae4d3c26e6df5ad515f4e8ec1c';
  assert.ok(verifySignature({ kind: 'evm', address, message, signature }));
  assert.ok(!verifySignature({ kind: 'evm', address, message: `${message}!`, signature }));
  assert.ok(!verifySignature({ kind: 'evm', address: `0x${'1'.repeat(40)}`, message, signature }));
  assert.ok(!verifySignature({ kind: 'evm', address, message, signature: '0x1234' }));
});

test('Solana signatures are accepted as base64 or base58', () => {
  const secret = ed25519.utils.randomSecretKey();
  const address = base58.encode(ed25519.getPublicKey(secret));
  const bytes = ed25519.sign(new TextEncoder().encode('hello'), secret);
  for (const signature of [Buffer.from(bytes).toString('base64'), base58.encode(bytes)]) {
    assert.ok(verifySignature({ kind: 'solana', address, message: 'hello', signature }));
    assert.ok(!verifySignature({ kind: 'solana', address, message: 'other', signature }));
  }
  assert.throws(() => normaliseAddress('solana', 'nope'));
});

test('spam and unsellable tokens are listed but not counted', () => {
  const good = { coinId: 'ethereum', symbol: 'ETH', name: 'Ethereum', chain: 'ethereum', amount: 2, price: 3000, rank: 2, volume: 1e9 };
  const result = cleanHoldings([
    good,
    { ...good, coinId: 'scam', name: 'Claim at evil.com', symbol: 'SCAM' },
    { ...good, coinId: 'thin', volume: 10 },
    { ...good, coinId: 'norank', rank: 0 },
    { ...good, coinId: 'dust', amount: 0.0000001 },
  ]);
  // Rank no longer matters, and tiny values count.
  assert.equal(result.assets.length, 3);
  assert.equal(result.totalUsd, 12000);
  assert.deepEqual(result.notCounted.map((t) => t.reason), ['Too little trading', 'Looks like a scam']);
});

const page = {
  url: 'https://www.gov.uk/student-visa/money',
  title: 'Money you need',
  text: 'You need £1,529 per month in London, for up to 9 months. You must have held the money for 28 consecutive days.',
};
const extraction = {
  found: true,
  currency: 'GBP',
  components: [{ label: 'Living costs', amount: 1529, period: 'month', months: 9, sourceIndex: 0, quote: 'You need £1,529 per month in London, for up to 9 months.' }],
  cryptoStance: 'not_stated',
  holdingPeriodDays: 28,
  holdingQuote: 'You must have held the money for 28 consecutive days.',
  holdingSourceIndex: 0,
};

test('the total is computed in code from proven quotes', () => {
  const r = checkExtraction(extraction, [page], 'GB');
  assert.equal(r.found, true);
  assert.equal(r.amount, 13761);
  assert.equal(r.holding.days, 28);
});

test('invented amounts, quotes, months and crypto claims are rejected', () => {
  const change = (part) => ({ ...extraction, components: [{ ...extraction.components[0], ...part }] });
  for (const bad of [
    change({ amount: 1000 }),
    change({ quote: 'You need £2,000 per month in London.', amount: 2000 }),
    change({ months: 12 }),
    change({ sourceIndex: 3 }),
  ]) {
    const r = checkExtraction(bad, [page], 'GB');
    assert.equal(r.found, false);
    assert.equal(r.amount, null);
    assert.ok(r.problems.length);
  }
  const crypto = checkExtraction({ ...extraction, cryptoStance: 'accepted', cryptoQuote: 'You need £1,529 per month in London', cryptoSourceIndex: 0 }, [page], 'GB');
  assert.equal(crypto.crypto.stance, 'not_stated');
  assert.equal(checkExtraction(extraction, [{ ...page, url: 'https://blog.example.com' }], 'GB').found, false);
});

test('with no official page nothing is asked of the AI and no amount is given', async () => {
  const input = { nationality: 'NG', residence: 'QA', destination: 'GB', purpose: 'study', applicationDate: '2027-06-30' };
  const r = await findRule(input, {
    search: async () => [{ url: 'https://visa-blog.example.com', title: 'Blog', text: '£9,999' }],
    generate: async () => assert.fail('must not be called'),
  });
  assert.equal(r.found, false);
  assert.equal(r.amount, null);
});

test('input is validated', () => {
  const now = new Date('2026-12-22T00:00:00Z');
  const ok = { nationality: 'NG', residence: 'QA', destination: 'GB', purpose: 'study', applicationDate: '2027-06-30' };
  assert.deepEqual(validateCase(ok, now), ok);
  for (const bad of [
    { destination: 'ZZ' },
    { purpose: '__proto__' },
    { applicationDate: '2026-01-01' },
    { applicationDate: '2027-02-30' },
    { applicationDate: '2040-01-01' },
    { nationality: ['NG'] },
  ]) assert.throws(() => validateCase({ ...ok, ...bad }, now), JSON.stringify(bad));
});

test('the Gemini response is read from model_output steps', () => {
  const data = { status: 'completed', steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text: '{"a":1}' }] }] };
  assert.deepEqual(parseInteraction(data), { a: 1 });
  assert.throws(() => parseInteraction({ status: 'incomplete', steps: data.steps }));
});

test('rate limit blocks after the maximum and frees up later', () => {
  resetLimits();
  const limit = { max: 2, windowMs: 1000 };
  assert.ok(allow('a', 'ip', limit, 0));
  assert.ok(allow('a', 'ip', limit, 1));
  assert.ok(!allow('a', 'ip', limit, 2));
  assert.ok(allow('a', 'ip', limit, 2000));
});

test('free text from the AI never reaches the result', () => {
  const result = checkExtraction({ ...extraction, notes: ['You do not need to send evidence'] }, [page], 'GB');
  assert.equal(result.notes, undefined);
  assert.ok(!JSON.stringify(result).includes('do not need to send'));
});

test('the currency must be supported by the page', () => {
  assert.ok(currencyMatches('GBP', 'You need £1,529', '', 'GB'));
  assert.ok(!currencyMatches('USD', 'You need £1,529', '', 'GB'));
  assert.ok(currencyMatches('AUD', 'at least $29,710', '', 'AU'));
  assert.ok(!currencyMatches('USD', 'at least $29,710', '', 'AU'));
  assert.ok(currencyMatches('USD', 'at least US$5,000', '', 'AU'));
  assert.ok(currencyMatches('CAD', 'CAD 22,895', '', 'CA'));
  assert.ok(currencyMatches('AED', 'a balance of 4,000 dirhams', '', 'AE'));
  assert.ok(currencyMatches('SEK', 'SEK 10,584 per month', '', 'SE'));
  assert.ok(!currencyMatches('CHF', 'you need 21,000 in savings', 'Amounts for students.', 'CH'));
});

test('a refusal cannot be read as crypto being accepted', () => {
  const refusal = 'We do not accept cryptocurrency as evidence of funds.';
  const source = { ...page, text: `${page.text} ${refusal}` };
  const raw = { ...extraction, cryptoStance: 'accepted', cryptoQuote: refusal, cryptoSourceIndex: 0 };
  assert.equal(checkExtraction(raw, [source], 'GB').crypto.stance, 'not_stated');
  assert.equal(checkExtraction({ ...raw, cryptoStance: 'not_accepted' }, [source], 'GB').crypto.stance, 'not_accepted');
});

test('currencies CoinStats misses or renames are filled in', () => {
  const rates = withMissingRates({ USD: 1, EPG: 49.3, CFA: 623 });
  assert.equal(rates.QAR, 3.64);
  assert.equal(rates.EGP, 49.3);
  assert.equal(rates.XOF, 623);
});

test('an overloaded AI model is left after one try for a fallback model', async () => {
  const real = globalThis.fetch;
  const log = console.error;
  const models = [];
  process.env.GEMINI_API_KEY = 'fake';
  console.error = () => {};
  globalThis.fetch = async (url, init) => {
    models.push(JSON.parse(init.body).model);
    if (models.length < 2) return new Response('{}', { status: 503 });
    return new Response(JSON.stringify({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: '{"ok":true}' }] }] }));
  };
  try {
    assert.deepEqual(await generateJson({ system: 's', input: 'i', schema: {} }, { pause: 0 }), { ok: true });
    assert.deepEqual(models, ['gemini-3.8-flash', 'gemini-3.6-flash']);
  } finally {
    globalThis.fetch = real;
    console.error = log;
  }
});

test('long pages are cut down to the parts about money', () => {
  const text = `${'filler text. '.repeat(3000)}You need EUR 992 per month.${' more filler.'.repeat(3000)}`;
  const cut = excerpt(text);
  assert.ok(cut.length <= 9000);
  assert.ok(cut.includes('EUR 992 per month'));
});

test('a stated total for the same quote proves the number of months', () => {
  const quote = 'a minimum of 992 euros per month or 11,904 euros per year must be available';
  const source = { url: 'https://www.auswaertiges-amt.de/x', title: 't', text: quote };
  const raw = { found: true, currency: 'EUR', cryptoStance: 'not_stated', holdingPeriodDays: 0, components: [{ label: 'l', amount: 992, period: 'month', months: 12, sourceIndex: 0, quote }] };
  assert.equal(checkExtraction(raw, [source], 'DE').amount, 11904);
  // The sentence itself gives the yearly total, so a wrong number of months from the reader does not hide it.
  assert.equal(checkExtraction({ ...raw, components: [{ ...raw.components[0], months: 9 }] }, [source], 'DE').amount, 11904);
});

test('two official figures are both shown, the higher one marked and used', () => {
  const older = '£1,529 for each month of your course (up to a maximum of 9 months), if you are studying in London';
  const newer = '£1,570 per month (for up to 9 months) for courses in London';
  const other = '£1,203 per month (for up to 9 months) for courses outside London';
  const sources = [{ url: 'https://www.gov.uk/a', title: 'a', text: older }, { url: 'https://www.gov.uk/b', title: 'b', text: `${newer}\n${other}` }];
  const raw = { found: true, currency: 'GBP', cryptoStance: 'not_stated', holdingPeriodDays: 0, components: [{ label: 'l', amount: 1529, period: 'month', months: 9, sourceIndex: 0, quote: older }] };
  const result = checkExtraction(raw, sources, 'GB');
  assert.equal(result.amount, 14130);
  assert.equal(result.lowerAmount, 13761, 'undated pages: a real disagreement');
  const [part] = result.components;
  assert.equal(part.url, 'https://www.gov.uk/b', 'the headline quote is the figure used');
  assert.equal(part.monthsFrom.url, 'https://www.gov.uk/a');
  assert.deepEqual(part.figures.map((f) => [f.amount, f.url, f.higher]), [[1570, 'https://www.gov.uk/b', true], [1529, 'https://www.gov.uk/a', false]]);
});

test('a bare table cell is widened to include its heading', () => {
  const text = 'Amount required per year, all provinces except Quebec (in CAN$)\n\n1$23,448';
  const source = { url: 'https://www.canada.ca/x', title: 't', text };
  const raw = { found: true, currency: 'CAD', cryptoStance: 'not_stated', holdingPeriodDays: 0, components: [{ label: 'l', amount: 23448, period: 'year', sourceIndex: 0, quote: '1$23,448' }] };
  const result = checkExtraction(raw, [source], 'CA');
  assert.equal(result.amount, 23448);
  assert.match(result.components[0].quote, /Amount required per year/);
});

test('bold markers inside brackets do not break a real quote', () => {
  assert.ok(onPage('AUD29,710 (primary applicant annual living costs);', 'AUD29,710 (***primary applicant annual*** ***living costs***); and'));
  assert.ok(!onPage('AUD21,041 (primary applicant annual living costs)', 'AUD29,710 (***primary applicant annual*** ***living costs***)'));
});
