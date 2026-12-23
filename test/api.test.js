// The whole journey through the real HTTP handlers, with outside services faked.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { utf8ToBytes, concatBytes, bytesToHex } from '@noble/hashes/utils.js';
import { createApp } from '../scripts/dev-server.js';
import { evmAddressOf } from '../lib/signatures.js';
import { resetLimits } from '../lib/ratelimit.js';

Object.assign(process.env, {
  REPORT_SECRET: 'test-secret-that-is-long-enough-for-hmac-use-0123',
  COINSTATS_API_KEY: 'fake-cs',
  TAVILY_API_KEY: 'fake-tv',
  GEMINI_API_KEY: 'fake-gm',
  PUBLIC_URL: 'http://localhost:3200',
});

const PAGE = 'You need £1,529 per month in London, for up to 9 months. You must have held the money for 28 consecutive days.';
const realFetch = globalThis.fetch;
const sent = [];
const logged = [];

const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

async function fakeFetch(input, init = {}) {
  const url = new URL(input);
  if (url.hostname === '127.0.0.1') return realFetch(input, init);
  sent.push({ url: url.href, ...init });
  if (url.hostname === 'api.tavily.com') return reply({ results: [{ url: 'https://www.gov.uk/student-visa/money', title: 'Money you need', raw_content: PAGE }] });
  if (url.hostname === 'generativelanguage.googleapis.com') {
    const answer = {
      found: true, currency: 'GBP', cryptoStance: 'not_stated', holdingPeriodDays: 28, holdingSourceIndex: 0,
      holdingQuote: 'You must have held the money for 28 consecutive days.',
      components: [{ label: 'Living costs', amount: 1529, period: 'month', months: 9, sourceIndex: 0, quote: 'You need £1,529 per month in London, for up to 9 months.' }],
    };
    return reply({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(answer) }] }] });
  }
  const path = url.pathname.replace('/v1', '');
  if (path === '/wallet/balance/many') {
    const balances = [{ coinId: 'ethereum', symbol: 'ETH', name: 'Ethereum', chain: 'ethereum', amount: 10, price: 3000, rank: 2, volume: 1e9 }];
    const own = url.searchParams.get('wallets').split(',')[0].split(':')[1];
    return reply([{ blockchain: 'ethereum', address: own, connectionId: 'ethereum', balances }, { blockchain: 'base', address: own, connectionId: 'base-wallet', balances: [] }]);
  }
  if (path === '/currencies') return reply({ result: { USD: 1, GBP: 0.8 } });
  if (path === '/exchange/support') return reply([{ connectionId: 'binance', name: 'Binance', connectionFields: [{ key: 'apiKey', name: 'API Key' }, { key: 'apiSecret', name: 'API Secret' }] }]);
  if (path === '/exchange/balance') {
    if (init.body.includes('bad-key')) return reply({ message: 'bad-key-value rejected' }, 401);
    return reply({ balances: [{ coinId: 'bitcoin', amount: 1, price: 90000 }], portfolio: { id: 'p1', status: 'synced' } });
  }
  if (path === '/coins') return reply({ result: [{ id: 'bitcoin', name: 'Bitcoin', symbol: 'BTC', rank: 1, volume: 1e10 }] });
  return reply({}, 404);
}

let server;
let base;
const originalError = console.error;

before(async () => {
  globalThis.fetch = fakeFetch;
  console.error = (...args) => logged.push(args.join(' '));
  resetLimits();
  server = createApp();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  globalThis.fetch = realFetch;
  console.error = originalError;
});

async function post(path, body, raw) {
  const res = await realFetch(`${base}/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw ?? JSON.stringify(body) });
  return { status: res.status, data: await res.json(), headers: res.headers };
}

const secretKey = secp256k1.utils.randomSecretKey();
const address = evmAddressOf(secp256k1.getPublicKey(secretKey, false));

function personalSign(message) {
  const body = utf8ToBytes(message);
  const hash = keccak_256(concatBytes(utf8ToBytes(`\x19Ethereum Signed Message:\n${body.length}`), body));
  const sig = secp256k1.sign(hash, secretKey, { prehash: false, format: 'recovered' });
  return `0x${bytesToHex(sig.slice(1))}${(27 + sig[0]).toString(16)}`;
}

const caseInput = { nationality: 'NG', residence: 'QA', destination: 'GB', purpose: 'study', applicationDate: '2027-09-01' };

test('rule, wallet, exchange, readiness report and verification', async () => {
  const rule = await post('rule', caseInput);
  assert.equal(rule.status, 200);
  assert.equal(rule.data.rule.amount, 13761);

  const challenge = await post('challenge', { kind: 'evm', address });
  assert.match(challenge.data.message, /Expires:/);
  const wallet = await post('wallet', { challenge: challenge.data.challenge, signature: personalSign(challenge.data.message) });
  assert.equal(wallet.status, 200);
  assert.equal(wallet.data.readings[0].source.totalUsd, 30000);

  const exchange = await post('exchange', { connectionId: 'binance', consent: true, fields: { apiKey: 'k-SECRET-1', apiSecret: 'k-SECRET-2' } });
  assert.equal(exchange.status, 200);
  assert.equal(exchange.data.source.totalUsd, 90000);
  assert.ok(!JSON.stringify(exchange.data).includes('k-SECRET'), 'keys must not come back');

  const made = await post('readiness', {
    ruleToken: rule.data.ruleToken,
    balanceTokens: [wallet.data.readings[0].token, wallet.data.readings[0].token, exchange.data.token],
    bank: '1000',
    cryptoUsd: 999999999, // ignored: balances only come from signed tokens
  });
  assert.equal(made.status, 200);
  const { report } = made.data;
  assert.equal(report.result.crypto, 96000, 'the repeated wallet is counted once');
  assert.equal(report.result.verdict, 'convert');
  assert.equal(report.holdings.length, 2);
  assert.match(report.qr, /^<svg/);
  assert.ok(report.verifyUrl.startsWith('http://localhost:3200/verify#t=HP1.report.'));

  const ok = await post('verify', { token: report.token });
  assert.equal(ok.data.status, 'valid');
  assert.equal(ok.data.report.id, report.id);

  const edited = report.token.slice(0, -3) + (report.token.endsWith('AAA') ? 'BBB' : 'AAA');
  assert.equal((await post('verify', { token: edited })).data.status, 'invalid');
});

test('forged and unsigned input is refused', async () => {
  const challenge = await post('challenge', { kind: 'evm', address: `0x${'2'.repeat(40)}` });
  const wrong = await post('wallet', { challenge: challenge.data.challenge, signature: personalSign(challenge.data.message) });
  assert.equal(wrong.status, 401);
  assert.equal((await post('wallet', { challenge: 'x', signature: 'y' })).status, 401);
  assert.equal((await post('readiness', { ruleToken: 'HP1.rule.a.b', balanceTokens: [] })).status, 401);
  assert.equal((await post('exchange', { connectionId: 'binance', fields: {} })).status, 400);
  assert.equal((await post('rule', null, '[1]')).status, 400);
  assert.equal((await post('rule', null, '{bad')).status, 400);
  assert.equal((await post('rule', null, JSON.stringify({ a: 'x'.repeat(40000) }))).status, 413);
});

test('exchange failures never log or echo the keys', async () => {
  const res = await post('exchange', { connectionId: 'binance', consent: true, fields: { apiKey: 'bad-key-value', apiSecret: 'sssh' } });
  assert.equal(res.status, 502);
  assert.ok(!JSON.stringify(res.data).includes('bad-key'));
  assert.ok(!logged.join('\n').includes('bad-key'));
  assert.ok(!logged.join('\n').includes('sssh'));
});

test('methods, content type, headers and rate limits', async () => {
  const get = await realFetch(`${base}/api/rule`);
  assert.equal(get.status, 405);
  const plain = await realFetch(`${base}/api/verify`, { method: 'POST', body: '{}' });
  assert.equal(plain.status, 415);
  const page = await realFetch(`${base}/check`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(page.headers.get('x-frame-options'), 'DENY');
  for (const path of ['/.env', '/..%2f.env', '/%2e%2e/package.json', '/api/../lib/env']) {
    assert.equal((await realFetch(base + path)).status, 404, path);
  }
  let status;
  for (let i = 0; i < 12; i++) status = (await post('rule', caseInput)).status;
  assert.equal(status, 429);
});

test('a missing setting is reported plainly, without details', async () => {
  resetLimits();
  const saved = process.env.TAVILY_API_KEY;
  delete process.env.TAVILY_API_KEY;
  const res = await post('rule', { ...caseInput, nationality: 'KE' }); // a route not yet cached
  process.env.TAVILY_API_KEY = saved;
  assert.equal(res.status, 503);
  assert.match(res.data.error, /TAVILY_API_KEY/);
});

test('keys sent to services go only in headers', () => {
  for (const call of sent) assert.ok(!call.url.includes('fake-'), call.url);
});
