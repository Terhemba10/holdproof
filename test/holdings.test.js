// Declared bank money without a verdict, what counts as spam, and keeping the previous result.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { cleanHoldings } from '../lib/holdings.js';
import { readiness } from '../lib/calc.js';
import { walletBalances } from '../lib/coinstats.js';
import { sign } from '../lib/tokens.js';
import readinessApi from '../api/readiness.js';
import verifyApi from '../api/verify.js';

Object.assign(process.env, { REPORT_SECRET: 'test-secret-that-is-long-enough-for-hmac-use-0123', COINSTATS_API_KEY: 'fake-cs' });
delete process.env.VERCEL;

// The shape CoinStats returned for brand new addresses on 22 December: held, but worth nothing.
const PHANTOM = [
  { coinId: 'spcx', symbol: 'SPCX', name: 'SPCX', chain: 'base-wallet', amount: 9, price: 0.0000013, rank: 22040, volume: 312103 },
  ...Array.from({ length: 58 }, (_, i) => ({ coinId: `bsc${i}`, symbol: 'SAM', name: 'SAM', chain: 'binancesmartchain', amount: 8, price: i < 7 ? 0.000007 : 0, rank: 21000 + i, volume: 200000 })),
];

test('every row with a balance is listed, counted or not', () => {
  const result = cleanHoldings(PHANTOM);
  assert.equal(result.assets.length + result.notCounted.length, PHANTOM.length);
  assert.ok(result.totalUsd < 1, 'tiny values add next to nothing');
  assert.ok(result.notCounted.every((t) => t.reason === 'No market price'));
});

test('a small token with real trading counts, a fake with a huge value does not', () => {
  const small = { coinId: 'meme', symbol: 'MEME', name: 'Meme', amount: 1000, price: 0.002, rank: 9000, volume: 24000 };
  const fake = { coinId: 'fake', symbol: 'FAKE', name: 'Fake', amount: 1e9, price: 5, rank: 20, volume: 300 };
  const result = cleanHoldings([small, fake]);
  assert.equal(result.totalUsd, 2);
  assert.deepEqual(result.assets.map((a) => [a.symbol, a.thin]), [['MEME', true]]);
  assert.deepEqual(result.notCounted.map((t) => [t.symbol, t.reason, t.usd]), [['FAKE', 'Too little trading', undefined]]);
});

test('10% of a day of trading is the line, across chains, and well-known coins are always counted', () => {
  const token = { coinId: 't', symbol: 'T', name: 'T', amount: 50, price: 1, volume: 1000 };
  assert.equal(cleanHoldings([token, { ...token, chain: 'base' }]).totalUsd, 100, 'exactly 10%');
  assert.equal(cleanHoldings([token, { ...token, chain: 'base', amount: 51 }]).totalUsd, 0);
  const btc = { coinId: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', amount: 1, price: 90000 };
  assert.equal(cleanHoldings([btc]).totalUsd, 90000);
  assert.equal(cleanHoldings([{ ...btc, coinId: 'btc-copy', volume: 5 }]).totalUsd, 0, 'the name alone is not enough');
  const reasons = cleanHoldings([{ ...token, name: 'Claim at x.com' }, { ...token, coinId: 'u', price: 0 }]).notCounted.map((t) => t.reason);
  assert.deepEqual(reasons, ['No market price', 'Looks like a scam']);
});

test('a very long reading survives signing, the readiness result and the report', async () => {
  const rows = Array.from({ length: 1500 }, (_, i) => ({ coinId: `c${i}`, symbol: `S${i}`, name: randomBytes(20).toString('hex'), amount: i + 0.123456789, price: i % 2 ? 1 : 0, volume: 1e9 }));
  const cleaned = cleanHoldings(rows);
  assert.equal(cleaned.assets.length, 750);
  assert.equal(cleaned.notCounted.length, 750);
  const token = sign('balance', { type: 'wallet', kind: 'evm', label: '0x1234…abcd', id: 'long', checkedAt: new Date().toISOString(), ...cleaned }, 3600);
  assert.ok(token.length > 24000);
  const made = await call(readinessApi, { ruleToken: sign('rule', { case: CASE, rule: { purpose: CASE.purpose, ...NO_AMOUNT } }, 3600), balanceTokens: [token] });
  assert.equal(made.status, 200);
  assert.equal(made.data.report.holdings[0].assets.length, 750);
  const seen = await call(verifyApi, { token: made.data.report.token });
  assert.deepEqual([seen.data.report.sources[0].n, seen.data.report.sources[0].x], [750, 750]);
});

test('rows reported for another address are dropped', async () => {
  const mine = `0x${'a'.repeat(40)}`;
  const row = { coinId: 'ethereum', amount: 1, price: 3000 };
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify([
    { blockchain: 'ethereum', connectionId: 'ethereum', address: mine.toUpperCase().replace('0X', '0x'), balances: [row] },
    { blockchain: 'base', connectionId: 'base-wallet', address: `0x${'b'.repeat(40)}`, balances: [row] },
  ]));
  try {
    assert.deepEqual((await walletBalances(mine, 'evm', ['ethereum', 'base-wallet'])).rows.map((r) => r.chain), ['Ethereum']);
  } finally {
    globalThis.fetch = real;
  }
});

test('with no verdict the declared bank money is kept, only with a currency', () => {
  assert.deepEqual(readiness({ rule: { found: false }, bank: 500, bankCurrency: 'NGN' }), { verdict: 'no_rule', bank: 500, bankCurrency: 'NGN' });
  assert.deepEqual(readiness({ rule: { found: false }, bank: 0 }), { verdict: 'no_rule' });
});

async function call(handler, body) {
  let status;
  let data;
  const res = { setHeader() {}, getHeader() {}, writeHead(s) { status = s; }, status(s) { status = s; return this; }, json(d) { data = d; }, end(d) { if (d) data = JSON.parse(d); } };
  const req = { method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': '203.0.113.20' }, body, socket: {} };
  await handler(req, res);
  return { status: status ?? res.statusCode ?? 200, data };
}

const CASE = { nationality: 'NG', residence: 'QA', destination: 'NL', purpose: 'study', applicationDate: '2027-09-01' };
const NO_AMOUNT = { found: false, currency: null, amount: null, components: [], crypto: { stance: 'not_stated' }, holding: { days: 0 }, checkedAt: new Date().toISOString() };
const balance = () => sign('balance', { type: 'wallet', kind: 'evm', label: '0x1234…abcd', id: 'w1', checkedAt: new Date().toISOString(), totalUsd: 0, ignored: 0, assets: [] }, 3600);
const ask = (rule, extra) => call(readinessApi, { ruleToken: sign('rule', { case: CASE, rule: { purpose: CASE.purpose, ...rule } }, 3600), balanceTokens: [balance()], ...extra });

test('a declared balance reaches the report and the verify page without a confirmed total', async () => {
  const made = await ask(NO_AMOUNT, { bank: '500', bankCurrency: 'NGN' });
  assert.equal(made.status, 200);
  assert.deepEqual(made.data.report.result, { verdict: 'no_rule', bank: 500, bankCurrency: 'NGN' });
  const seen = await call(verifyApi, { token: made.data.report.token });
  assert.deepEqual([seen.data.report.result.bank, seen.data.report.result.bankCurrency], [500, 'NGN']);
});

test('a currency is never guessed, and the rule currency wins when there is one', async () => {
  assert.equal((await ask(NO_AMOUNT, { bank: '500' })).status, 400);
  assert.equal((await ask(NO_AMOUNT, { bank: '500', bankCurrency: 'ZZZ' })).status, 400);
  assert.equal((await ask(NO_AMOUNT, { bank: '' })).status, 200);
  const monthly = await ask({ ...NO_AMOUNT, partial: true, perMonth: 1130.77, currency: 'EUR' }, { bank: '500', bankCurrency: 'NGN' });
  assert.equal(monthly.data.report.result.bankCurrency, 'EUR');
});

// ---- the pages, on just enough of a browser
function fakeNode(tag = 'div') {
  return {
    tag, children: [], listeners: {}, attributes: {}, value: '',
    setAttribute(k, v) { this.attributes[k] = v; },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    append(...c) { this.children.push(...c); },
    replaceChildren(...c) { this.children = c; },
  };
}
const read = (n) => (typeof n === 'string' ? n : n.children.map(read).join(' '));

test('the report shows the declared balance beside "no confirmed total"', async () => {
  globalThis.document = { createElement: fakeNode, getElementById: () => null };
  try {
    const { resultFacts } = await import('../public/js/report.js');
    const shown = read(resultFacts({ verdict: 'no_rule', bank: 500, bankCurrency: 'NGN' }));
    assert.match(shown, /not verified.*NGN\s500\.00/);
  } finally {
    delete globalThis.document;
  }
});

test('a failed or refused search, or a changed form, keeps the previous result and names its case', async () => {
  const saved = { case: CASE, rule: { purpose: CASE.purpose, ...NO_AMOUNT }, ruleToken: 'token', report: { id: 'R1' } };
  const store = new Map([['holdproof', JSON.stringify(saved)]]);
  const fields = Object.fromEntries(Object.keys(CASE).map((k) => [k, fakeNode('select')]));
  const button = fakeNode('button');
  const form = Object.assign(fakeNode('form'), { elements: fields, querySelector: () => button });
  const output = fakeNode();
  const real = { fetch: globalThis.fetch, FormData: globalThis.FormData };
  globalThis.document = { createElement: fakeNode, getElementById: (id) => (id === 'case-form' ? form : output) };
  globalThis.sessionStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  globalThis.FormData = class { constructor() { return Object.entries(fields).map(([k, f]) => [k, f.value]); } };
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'You have used 5 of 5 free checks today.' }), { status: 429 });
  const kept = () => assert.deepEqual(JSON.parse(store.get('holdproof')), saved);
  try {
    await import('../public/js/check.js');
    fields.destination.value = 'FR';
    form.listeners.change();
    assert.match(read(output), /You changed the form.*previous result.*Study in Netherlands/s);
    kept();
    await form.listeners.submit({ preventDefault() {} });
    assert.match(read(output), /unavailable right now.*5 of 5 free checks.*still saved.*Study in Netherlands/s);
    assert.doesNotMatch(read(output), /The money rule\b(?! search)/, 'the result for another case is not shown');
    kept();
    fields.destination.value = '';
    await form.listeners.submit({ preventDefault() {} });
    assert.match(read(output), /Fill in all five fields.*still saved/s);
    kept();
  } finally {
    Object.assign(globalThis, real);
    delete globalThis.document;
    delete globalThis.sessionStorage;
  }
});
