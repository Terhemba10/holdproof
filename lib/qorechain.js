// QoreChain: addresses, proof of ownership and the spendable QOR balance.
// From https://docs.qorechain.io. QoreChain's three interfaces (qor1, 0x, Solana-style) show one
// balance, so it is read in one place only: the Cosmos REST service, for the qor1 address.
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { ripemd160 } from '@noble/hashes/legacy.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { bech32 } from '@scure/base';
import { UserError } from './http.js';
import { coinsByIds } from './coinstats.js';

/** Fixed. Never taken from a wallet or a visitor. */
export const QORE_API = 'https://api.qore.host';
export const QORE_CHAIN_ID = 'qorechain-vladi';
export const QORE_EVM_ID = 9801;
const PRICE_CACHE_MS = 3600e3;

const encode = (bytes) => bech32.encode('qor', bech32.toWords(bytes));

export function qorAddress(value) {
  try {
    const { prefix, words } = bech32.decode(String(value).trim().toLowerCase());
    const bytes = bech32.fromWords(words);
    if (prefix === 'qor' && bytes.length === 20) return encode(bytes);
  } catch {
    // Reported below.
  }
  throw new UserError('That is not a valid QoreChain address.');
}

/** An Ethereum-style key has the same 20 bytes behind its 0x and qor1 addresses. */
export const qorFromEvm = (address) => encode(hexToBytes(address.slice(2).toLowerCase()));

/** The text a Keplr-style wallet signs for a message (ADR-36), with sorted keys and no spaces. */
export function adr36SignBytes(address, message) {
  const data = Buffer.from(message, 'utf8').toString('base64');
  return utf8ToBytes(
    `{"account_number":"0","chain_id":"","fee":{"amount":[],"gas":"0"},"memo":"","msgs":[{"type":"sign/MsgSignData","value":{"data":"${data}","signer":"${address}"}}],"sequence":"0"}`,
  );
}

/**
 * Checks the classical half of a QoreX signature, which proves control of the account's key.
 * `signature` is JSON: { keyType, publicKey, signature } with base64 values.
 */
export function verifyQore(address, message, signature) {
  const { keyType = 'secp256k1', publicKey, signature: signed } = JSON.parse(signature);
  const key = new Uint8Array(Buffer.from(publicKey, 'base64'));
  const bytes = new Uint8Array(Buffer.from(signed, 'base64'));
  if (key.length !== 33 || bytes.length !== 64) return false;
  const evmStyle = keyType === 'eth_secp256k1' || keyType === 'ethsecp256k1';
  const owner = evmStyle
    ? encode(keccak_256(secp256k1.Point.fromHex(bytesToHex(key)).toBytes(false).slice(1)).slice(-20))
    : encode(ripemd160(sha256(key)));
  if (owner !== address) return false;
  const doc = adr36SignBytes(address, message);
  return secp256k1.verify(bytes, evmStyle ? keccak_256(doc) : sha256(doc), key, { prehash: false });
}

/** Spendable QOR: staked, vesting and locked amounts are left out by the chain itself. */
export async function spendableQor(address) {
  const url = `${QORE_API}/cosmos/bank/v1beta1/spendable_balances/${qorAddress(address)}/by_denom?denom=uqor`;
  let data;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: 'error' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    data = await response.json();
  } catch {
    throw new UserError('QoreChain did not answer. Please try again.', 502);
  }
  const balance = data?.balance;
  if (balance?.denom !== 'uqor' || !/^\d+$/.test(balance.amount)) throw new UserError('QoreChain sent an answer we could not read. Please try again.', 502);
  return Number(BigInt(balance.amount)) / 1e6;
}

let priceCache = { at: 0, coin: null };
export const resetQorePrice = () => (priceCache = { at: 0, coin: null });

async function qorCoin() {
  if (priceCache.coin && Date.now() - priceCache.at < PRICE_CACHE_MS) return priceCache.coin;
  const coin = (await coinsByIds(['qorechain'])).find((c) => c.id === 'qorechain') || {};
  priceCache = { at: Date.now(), coin };
  return coin;
}

/** The balance as a row like CoinStats gives, so it is filtered like every other token. */
export async function qorRows(address) {
  const amount = await spendableQor(address);
  if (!(amount > 0)) return [];
  const { price, volume, rank } = await qorCoin();
  return [{ coinId: 'qorechain', symbol: 'QOR', name: 'QoreChain', chain: 'QoreChain', amount, price, volume, rank }];
}
