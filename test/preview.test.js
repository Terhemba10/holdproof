// Address previews, wallet detection, plain reasons and the monthly figure written once.
// Everything is mocked. No live calls.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resetStore } from '../lib/store.js';
import { resetLimits } from '../lib/ratelimit.js';
import { sign } from '../lib/tokens.js';
import previewApi from '../api/preview.js';
import readinessApi from '../api/readiness.js';
import verifyApi from '../api/verify.js';
import { exchangeList } from '../api/exchange.js';
import { watchWallets, walletProblem } from '../public/js/wallets.js';
import { noResultReason } from '../public/js/reason.js';

for (const name of ['VERCEL', 'PREVIEW_DAILY_CAP', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) delete process.env[name];
Object.assign(process.env, { REPORT_SECRET: 'test-secret-that-is-long-enough-for-hmac-use-0123', IP_SALT: 'test-salt-long-enough-0123456789', COINSTATS_API_KEY: 'fake-cs' });

const UNVERIFIED = `0x${'d'.repeat(40)}`;
const realFetch = globalThis.fetch;
const realError = console.error;
let balanceCalls = 0;
before(() => {
  console.error = () => {};
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    if (url.pathname.endsWith('/currencies')) return Response.json({ result: { GBP: 0.8 } });
    if (url.pathname.endsWith('/exchange/support')) {
      return Response.json([
        { connectionId: 'a', name: 'A', connectionFields: [{ key: 'apiKey', name: 'Key' }, { key: 'apiSecret', name: 'Private Key' }] },
        { connectionId: 'b', name: 'B', connectionFields: [{ key: 'privateKey', name: 'API Wallet Private Key' }] },
      ]);
    }
    balanceCalls += 1;
    const address = url.searchParams.get('wallets')?.split(',')[0].split(':')[1];
    return Response.json([{ connectionId: 'ethereum', address, balances: [{ coinId: 'ethereum', symbol: 'ETH', name: 'Ethereum', amount: 2, price: 3000, rank: 2, volume: 1e9 }] }]);
  };
});
after(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
});
beforeEach(() => {
  resetStore();
  resetLimits();
});

async function call(handler, body, { ip = '203.0.113.30', cookie } = {}) {
  let data;
  const headers = {};
  const res = { setHeader(k, v) { headers[k.toLowerCase()] = v; }, getHeader: (k) => headers[k.toLowerCase()], end(d) { if (d) data = JSON.parse(d); } };
  await handler({ method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': ip, ...(cookie ? { cookie } : {}) }, body, socket: {} }, res);
  return { status: res.statusCode, data, cookie: String(headers['set-cookie'] || '').split(';')[0] };
}

const CASE = { nationality: 'NG', residence: 'QA', destination: 'GB', purpose: 'study', applicationDate: '2027-09-01' };
const RULE = { found: true, amount: 14130, currency: 'GBP', components: [], crypto: { stance: 'accepted' }, holding: { days: 0 }, checkedAt: new Date().toISOString() };
const ruleToken = () => sign('rule', { case: CASE, rule: { purpose: CASE.purpose, ...RULE } }, 3600);

test('a preview carries no token, so it cannot be counted', async () => {
  const seen = await call(previewApi, { kind: 'evm', address: UNVERIFIED });
  assert.equal(seen.status, 200);
  assert.equal(seen.data.preview.totalUsd, 6000);
  assert.ok(!JSON.stringify(seen.data).includes('HP1.'), 'nothing signed');
  for (const forged of [JSON.stringify(seen.data.preview), sign('rule', seen.data.preview, 3600), UNVERIFIED]) {
    assert.equal((await call(readinessApi, { ruleToken: ruleToken(), balanceTokens: [forged] })).status, 401);
  }
});

test('an unverified address never appears in the report or on the verify page', async () => {
  await call(previewApi, { kind: 'evm', address: UNVERIFIED });
  const verified = sign('balance', { type: 'wallet', kind: 'evm', label: '0xaaaa…aaaa', id: 'wallet:0xaaaa', checkedAt: new Date().toISOString(), totalUsd: 100, ignored: 0, assets: [] }, 3600);
  const made = await call(readinessApi, { ruleToken: ruleToken(), balanceTokens: [verified], preview: UNVERIFIED, address: UNVERIFIED });
  assert.equal(made.status, 200);
  const shown = await call(verifyApi, { token: made.data.report.token });
  for (const text of [JSON.stringify(made.data), JSON.stringify(shown.data)]) {
    assert.ok(!text.toLowerCase().includes('dddd'), 'no trace of the previewed address');
  }
  assert.equal(made.data.report.result.crypto, 80, 'only the signed wallet is counted');
});

test('address previews stop at the daily limit before any balance is read', async () => {
  let cookie;
  for (let i = 0; i < 5; i += 1) {
    const seen = await call(previewApi, { kind: 'evm', address: `0x${String(i).repeat(40)}` }, { cookie });
    assert.equal(seen.status, 200, String(i));
    cookie ||= seen.cookie;
  }
  const calls = balanceCalls;
  const refused = await call(previewApi, { kind: 'evm', address: `0x${'9'.repeat(40)}` }, { cookie });
  assert.equal(refused.status, 429);
  assert.match(refused.data.error, /today's address previews/);
  assert.equal(balanceCalls, calls);
});

test('an exchange that asks for a private key is not offered', async () => {
  assert.deepEqual((await exchangeList()).map((e) => e.name), ['A']);
});

test('every installed wallet is found, and window.ethereum only when none announces itself', () => {
  const win = new EventTarget();
  const provider = { request: async () => [], isMetaMask: true };
  win.ethereum = provider;
  assert.deepEqual(watchWallets(win).list('evm').map((w) => w.name), ['MetaMask']);
  win.addEventListener('eip6963:requestProvider', () => {
    for (const name of ['One', 'Two']) {
      win.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: { info: { uuid: name, rdns: name, name, icon: name === 'One' ? 'data:image/png;base64,AA' : 'https://x.example/i.png' }, provider } }));
    }
  });
  const solana = { name: 'Three', icon: 'data:image/svg+xml,x', features: { 'standard:connect': {}, 'solana:signMessage': {} } };
  win.addEventListener('wallet-standard:app-ready', (e) => e.detail.register(solana));
  win.phantom = { solana: { connect() {}, signMessage() {} } };
  win.solana = win.phantom.solana;
  const wallets = watchWallets(win);
  assert.deepEqual(wallets.list('evm').map((w) => [w.name, w.icon]), [['One', 'data:image/png;base64,AA'], ['Two', null]]);
  assert.deepEqual(wallets.list('solana').map((w) => w.name), ['Three', 'Phantom']);
});

test('wallet problems are named plainly', async () => {
  assert.match(walletProblem({ code: 4001 }, 'X'), /You rejected the request in X/);
  assert.match(walletProblem({ code: -32002 }, 'X'), /already waiting in X/);
  assert.match(walletProblem(new Error('Wallet is locked'), 'X'), /X is locked/);
  const win = new EventTarget();
  win.ethereum = { request: async () => [] };
  await assert.rejects(watchWallets(win).list('evm')[0].connect(), (e) => /is locked/.test(walletProblem(e, 'X')));
});

test('the reason says what actually happened', () => {
  const reason = (rule, verdict, totalUsd = 10, bank = 0) => noResultReason({ rule, result: { verdict, bank, currency: 'GBP' }, totalUsd });
  assert.equal(reason({ partial: true }, 'no_rule'), 'The official page does not say how many months to show');
  assert.equal(reason({ noFixedAmount: {} }, 'no_rule'), 'The official page sets no fixed amount');
  assert.equal(reason({ saved: { income: true } }, 'no_rule'), 'This is an income requirement, not a savings amount');
  assert.equal(reason({}, 'no_rate', 0), 'No balances added');
  assert.equal(reason({}, 'no_rate'), 'No exchange rate for GBP');
  assert.equal(reason({}, 'ready'), null);
  assert.ok(!['report', 'verify'].some((f) => readFileSync(new URL(`../public/js/${f}.js`, import.meta.url), 'utf8').includes('No result')));
});

test('a monthly figure with no total is written once, outside the quotes', async () => {
  const node = (tag) => ({ tag, children: [], setAttribute() {}, addEventListener() {}, append(...c) { this.children.push(...c); }, replaceWith() {} });
  const read = (n) => (typeof n === 'string' ? n : n.tag === 'blockquote' ? '' : n.children.map(read).join(' '));
  globalThis.document = { createElement: node, createElementNS: (_ns, tag) => node(tag) };
  try {
    const { ruleDetails } = await import('../public/js/common.js');
    const figure = { amount: 891.8, quote: '891,8 € par mois', url: 'https://www.service-public.gouv.fr/x', status: 'used' };
    const base = { found: false, partial: true, currency: 'EUR', perMonth: 891.8, crypto: { stance: 'not_stated' }, holding: { days: 0 }, checkedAt: new Date().toISOString() };
    for (const extra of [{}, { figures: [figure, { ...figure, amount: 877.5, status: 'superseded' }] }]) {
      const rule = { ...base, components: [{ label: 'Living', period: 'month', ...figure, ...extra }] };
      assert.equal(ruleDetails(rule).map(read).join(' ').match(/891\.80/g).length, 1);
    }
  } finally {
    delete globalThis.document;
  }
});
