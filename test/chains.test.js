// Signature checks for Bitcoin, Tron and Solana, the wallet lists, networks and the credit budget.
// Everything is mocked. No live calls.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { ed25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { ripemd160 } from '@noble/hashes/legacy.js';
import { bytesToHex, utf8ToBytes, concatBytes } from '@noble/hashes/utils.js';
import { base58, bech32, bech32m, createBase58check } from '@scure/base';
import { verifySignature, normaliseAddress } from '../lib/signatures.js';
import { bip322Transaction, parseBitcoinAddress } from '../lib/bitcoin.js';
import { tronAddressOf, tronMessageHash } from '../lib/tron.js';
import { walletBalances, resetWalletCache } from '../lib/coinstats.js';
import { spendCredits } from '../lib/credits.js';
import { resetStore } from '../lib/store.js';
import { watchWallets, walletProblem } from '../public/js/wallets.js';

for (const name of ['VERCEL', 'WALLET_DAILY_CREDITS', 'WALLET_MONTHLY_CREDITS', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) delete process.env[name];
process.env.COINSTATS_API_KEY = 'fake-cs';
const vectors = JSON.parse(readFileSync(new URL('./bip322-vectors.json', import.meta.url), 'utf8'));
const check = (kind, address, message, signature) => verifySignature({ kind, address, message, signature });
const hash160 = (b) => ripemd160(sha256(b));
const b58 = createBase58check(sha256);

test('the published BIP-322 signatures verify, SegWit and Taproot', () => {
  for (const c of vectors.simple) {
    for (const signature of c.signatures) {
      assert.ok(check('bitcoin', c.address, c.message, signature), `${c.type} ${c.message}`);
      assert.ok(!check('bitcoin', c.address, `${c.message}?`, signature), 'another message');
    }
  }
  assert.deepEqual([...new Set(vectors.simple.map((c) => c.type))], ['p2wpkh', 'p2tr']);
  for (const h of vectors.hashes.slice(0, 2)) {
    const made = bip322Transaction(parseBitcoinAddress(h.address), h.message);
    assert.equal(bytesToHex(made.messageHash), h.message_hash);
    assert.equal(bytesToHex(sha256(sha256(made.toSpend)).reverse()), h.to_spend_tx_hash);
  }
});

test('the published signatures that must be rejected are rejected', () => {
  assert.ok(vectors.error.length >= 10);
  for (const c of vectors.error) assert.ok(!check('bitcoin', c.address, c.message, c.signature), c.description);
});

/** The BIP-86 output key, worked out here so the test does not lean on the code it checks. */
function taproot(pub) {
  const x = pub.slice(1);
  const tag = sha256(utf8ToBytes('TapTweak'));
  const tweak = BigInt(`0x${bytesToHex(sha256(concatBytes(tag, tag, x)))}`);
  return secp256k1.Point.fromHex(`02${bytesToHex(x)}`).add(secp256k1.Point.BASE.multiply(tweak)).toBytes(true).slice(1);
}

test('classic signed messages work for all four address types, only for their own key', () => {
  const key = new Uint8Array(32).fill(5);
  const pub = secp256k1.getPublicKey(key, true);
  const addresses = {
    p2pkh: b58.encode(concatBytes(Uint8Array.of(0), hash160(pub))),
    p2sh: b58.encode(concatBytes(Uint8Array.of(5), hash160(concatBytes(Uint8Array.of(0, 20), hash160(pub))))),
    p2wpkh: bech32.encode('bc', [0, ...bech32.toWords(hash160(pub))]),
    p2tr: bech32m.encode('bc', [1, ...bech32m.toWords(taproot(pub))]),
  };
  const message = 'hello';
  const body = concatBytes(utf8ToBytes('\x18Bitcoin Signed Message:\n'), Uint8Array.of(message.length), utf8ToBytes(message));
  const out = secp256k1.sign(sha256(sha256(body)), key, { prehash: false, format: 'recovered' });
  const signature = Buffer.from([31 + out[0], ...out.slice(1)]).toString('base64');
  for (const type of ['p2pkh', 'p2sh', 'p2wpkh', 'p2tr']) assert.ok(check('bitcoin', addresses[type], message, signature), type);
  assert.ok(!check('bitcoin', vectors.simple[0].address, message, signature));
  assert.throws(() => normaliseAddress('bitcoin', 'bc1qnope'));
});

test('a TronLink signature verifies only for its own address and message', () => {
  const key = new Uint8Array(32).fill(9);
  const address = tronAddressOf(secp256k1.getPublicKey(key, false));
  assert.match(address, /^T/);
  const out = secp256k1.sign(tronMessageHash('hello'), key, { prehash: false, format: 'recovered' });
  const signature = `0x${bytesToHex(out.slice(1))}${(27 + out[0]).toString(16)}`;
  assert.ok(check('tron', normaliseAddress('tron', address), 'hello', signature));
  assert.ok(!check('tron', address, 'hello!', signature));
  assert.ok(!check('evm', `0x${'1'.repeat(40)}`, 'hello', signature));
  assert.throws(() => normaliseAddress('tron', 'T123'));
});

test('a Solana signature verifies only for its own address and message', () => {
  const key = new Uint8Array(32).fill(3);
  const address = base58.encode(ed25519.getPublicKey(key));
  const signature = Buffer.from(ed25519.sign(utf8ToBytes('hello'), key)).toString('base64');
  assert.ok(check('solana', address, 'hello', signature));
  assert.ok(!check('solana', address, 'hello!', signature));
});

test('Bitcoin and Tron wallets are found and sign through their own providers', async () => {
  const win = new EventTarget();
  assert.deepEqual([watchWallets(win).list('bitcoin'), watchWallets(win).list('tron')], [[], []]);
  win.unisat = { requestAccounts: async () => ['bc1qunisat'], signMessage: async (m, type) => `${type}:${m}` };
  win.XverseProviders = { BitcoinProvider: { request: async (method) => (method === 'signMessage' ? { result: { signature: 'xv' } } : { result: [{ address: '3pay', purpose: 'payment' }] }) } };
  win.LeatherProvider = { request: async (method) => (method === 'signMessage' ? Promise.reject({ error: { code: 4001, message: 'User rejected' } }) : { result: { addresses: [{ type: 'p2wpkh', address: 'bc1qleather' }] } }) };
  win.tronLink = { request: async () => ({ code: 200 }), tronWeb: { defaultAddress: { base58: 'Tme' }, trx: { signMessageV2: async () => 'tronsig' } } };
  const wallets = watchWallets(win);
  const [unisat, xverse, leather] = wallets.list('bitcoin');
  assert.deepEqual([unisat.name, xverse.name, leather.name], ['Unisat', 'Xverse', 'Leather']);
  assert.equal(await (await unisat.connect()).sign('m', 'bc1qunisat'), 'ecdsa:m');
  const x = await xverse.connect();
  assert.deepEqual([x.addresses, await x.sign('m', '3pay')], [['3pay'], 'xv']);
  const l = await leather.connect();
  await assert.rejects(l.sign('m', 'bc1qleather'), (e) => /You rejected/.test(walletProblem(e, 'Leather')));
  const t = await wallets.list('tron')[0].connect();
  assert.deepEqual([t.addresses, await t.sign('m')], [['Tme'], 'tronsig']);
  win.tronLink.request = async () => ({ code: 4000 });
  await assert.rejects(wallets.list('tron')[0].connect(), (e) => /already waiting/.test(walletProblem(e, 'TronLink')));
});

// ---- networks and the credit budget
const realFetch = globalThis.fetch;
const realError = console.error;
let asked = [];
let broken = [];
before(() => {
  console.error = () => {};
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    const [net, address] = (url.searchParams.get('wallets') || '').split(':');
    asked.push([net, address]);
    if (broken.includes(net)) return new Response('', { status: 500 });
    // A token that shows a balance on every address, and a real one on the wallet's own.
    const row = (coinId) => ({ coinId, symbol: coinId, amount: 8, price: 1, volume: 1e9 });
    const balances = [row('phantom'), ...(address === `0x${'a'.repeat(40)}` ? [row('real')] : [])];
    return Response.json([{ connectionId: net, address, balances: net === 'binancesmartchain' ? balances : [] }]);
  };
});
after(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
});
beforeEach(() => {
  asked = [];
  broken = [];
  resetStore();
  resetWalletCache();
  delete process.env.WALLET_DAILY_CREDITS;
});
const WALLET = `0x${'a'.repeat(40)}`;

test('false entries are removed by comparing with an address nobody owns', async () => {
  const read = await walletBalances(WALLET, 'evm', ['binancesmartchain', 'ethereum']);
  assert.deepEqual(read.rows.map((r) => [r.coinId, r.chain]), [['real', 'BNB Smart Chain']]);
  assert.equal(read.removed, 1);
  assert.equal(asked.filter(([, a]) => a !== WALLET).length, 1, 'one probe, then remembered');
  const calls = asked.length;
  await walletBalances(WALLET, 'evm', ['binancesmartchain', 'ethereum']);
  assert.equal(asked.length, calls, 'cached');
});

test('a network that fails is named, and nothing read at all is an error', async () => {
  broken = ['base-wallet'];
  const read = await walletBalances(WALLET, 'evm', ['ethereum', 'base-wallet']);
  assert.deepEqual([read.checked, read.failed], [['Ethereum'], ['Base']]);
  resetWalletCache();
  broken = ['ethereum', 'base-wallet'];
  await assert.rejects(walletBalances(WALLET, 'evm', ['ethereum', 'base-wallet']));
});

test('the daily credit limit stops reads before CoinStats is asked', async () => {
  process.env.WALLET_DAILY_CREDITS = '100';
  await walletBalances(WALLET, 'evm', ['ethereum', 'base-wallet']);
  const calls = asked.length;
  await assert.rejects(walletBalances(WALLET, 'evm', ['polygon-wallet']), /used up/);
  assert.equal(asked.length, calls);
  await spendCredits(20);
  await assert.rejects(spendCredits(1), /00:00 UTC/);
});
