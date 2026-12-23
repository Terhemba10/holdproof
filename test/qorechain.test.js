// QoreChain: the published QoreX signature vector, address conversion and the spendable balance.
// Everything is mocked. No live calls.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { adr36SignBytes, qorAddress, qorFromEvm, resetQorePrice, QORE_API } from '../lib/qorechain.js';
import { verifySignature, evmAddressOf, normaliseAddress } from '../lib/signatures.js';
import { resetLimits } from '../lib/ratelimit.js';
import { resetStore } from '../lib/store.js';
import challengeApi from '../api/challenge.js';
import walletApi from '../api/wallet.js';
import { watchWallets } from '../public/js/wallets.js';

delete process.env.VERCEL;
Object.assign(process.env, { REPORT_SECRET: 'test-secret-that-is-long-enough-for-hmac-use-0123', COINSTATS_API_KEY: 'fake-cs' });

const vector = JSON.parse(readFileSync(new URL('./qorex-vector.json', import.meta.url), 'utf8'));
const signed = JSON.stringify(vector.classical);

test('a signature published by QoreChain verifies, and only for its own message and address', () => {
  assert.equal(bytesToHex(adr36SignBytes(vector.signer, vector.text)), vector.adr36SignBytes);
  const check = (over) => verifySignature({ kind: 'qorechain', address: vector.signer, message: vector.text, signature: signed, ...over });
  assert.equal(check(), true);
  assert.equal(check({ message: `${vector.text}!` }), false);
  assert.equal(check({ address: qorFromEvm(`0x${'1'.repeat(40)}`) }), false);
  assert.equal(check({ signature: '{}' }), false);
});

test('0x and qor1 are the same twenty bytes', () => {
  const qor = qorFromEvm(`0x${'ab'.repeat(20)}`);
  assert.match(qor, /^qor1/);
  assert.equal(normaliseAddress('qorechain', qor.toUpperCase()), qor);
  assert.throws(() => qorAddress('qor1notreal'));
});

// ---- the whole path, with the balance service and CoinStats pretended
let asked = [];
let qorStatus = 200;
const realFetch = globalThis.fetch;
before(() => {
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    asked.push(url.href);
    if (url.origin === QORE_API) return qorStatus === 200 ? Response.json({ balance: { denom: 'uqor', amount: '593560000' } }) : new Response('', { status: qorStatus });
    if (url.pathname.endsWith('/currencies')) return Response.json({ result: {} });
    if (url.pathname.endsWith('/coins')) return Response.json({ result: [{ id: 'qorechain', price: 0.0036, volume: 24163, rank: 3753 }] });
    return Response.json([]);
  };
});
after(() => (globalThis.fetch = realFetch));
beforeEach(() => {
  asked = [];
  qorStatus = 200;
  resetQorePrice();
  resetLimits();
  resetStore();
});

async function call(handler, body) {
  let data;
  const res = { setHeader() {}, getHeader() {}, end(d) { data = JSON.parse(d); } };
  await handler({ method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': '203.0.113.40' }, body, socket: {} }, res);
  return { status: res.statusCode, data };
}

function evmSigner(seed) {
  const key = new Uint8Array(32).fill(seed);
  const address = evmAddressOf(secp256k1.getPublicKey(key, false));
  const sign = (message) => {
    const body = utf8ToBytes(message);
    const hash = keccak_256(new Uint8Array([...utf8ToBytes(`\x19Ethereum Signed Message:\n${body.length}`), ...body]));
    const out = secp256k1.sign(hash, key, { prehash: false, format: 'recovered' });
    return `0x${bytesToHex(out.slice(1))}${(27 + out[0]).toString(16)}`;
  };
  return { address, sign };
}

test('after an EVM signature the matching qor1 address is read once, spendable only', async () => {
  const { address, sign } = evmSigner(7);
  const made = await call(challengeApi, { kind: 'evm', address });
  const seen = await call(walletApi, { challenge: made.data.challenge, signature: sign(made.data.message) });
  assert.equal(seen.status, 200);
  const qor = seen.data.readings.find((r) => r.source.kind === 'qorechain').source;
  assert.equal(qor.id, `wallet:${qorFromEvm(address)}`);
  assert.deepEqual(qor.assets.map((a) => [a.symbol, a.amount, a.thin]), [['QOR', 593.56, true]]);
  assert.equal(qor.totalUsd, 2.14);
  const reads = asked.filter((u) => u.startsWith(QORE_API));
  assert.deepEqual(reads, [`${QORE_API}/cosmos/bank/v1beta1/spendable_balances/${qorFromEvm(address)}/by_denom?denom=uqor`]);
});

test('when QoreChain fails it is listed as failed, never as zero', async () => {
  const { address, sign } = evmSigner(8);
  qorStatus = 503;
  const made = await call(challengeApi, { kind: 'evm', address });
  const seen = await call(walletApi, { challenge: made.data.challenge, signature: sign(made.data.message) });
  assert.equal(seen.data.readings.length, 1);
  assert.deepEqual(seen.data.readings[0].source.failed, ['QoreChain']);
});

test('QoreX is found, signs with its qor1 key and sends only the classical half', async () => {
  const win = new EventTarget();
  assert.deepEqual(watchWallets(win).list('qorechain'), []);
  const provider = { request: async () => [] };
  win.addEventListener('eip6963:requestProvider', () => win.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: { info: { name: 'QoreX', rdns: 'network.qore.qorex' }, provider } })));
  win.qorex = {
    native: {
      enable: async () => {},
      getKey: async () => ({ bech32Address: vector.signer, algo: 'secp256k1' }),
      signArbitrary: async () => ({ classical: vector.classical, pq: { signature: 'x'.repeat(6000) } }),
    },
  };
  const wallets = watchWallets(win);
  assert.deepEqual(wallets.list('evm').map((w) => w.name), ['QoreX']);
  const { addresses, sign } = await wallets.list('qorechain')[0].connect();
  const sent = await sign(vector.text, addresses[0]);
  assert.ok(sent.length < 400);
  assert.ok(verifySignature({ kind: 'qorechain', address: addresses[0], message: vector.text, signature: sent }));
});
