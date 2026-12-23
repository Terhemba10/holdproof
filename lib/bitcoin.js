// Bitcoin mainnet addresses and signed messages: the classic "signmessage" format (also used by
// Unisat and Xverse) and BIP-322 "simple" (Leather, and Taproot addresses).
import { secp256k1, schnorr } from '@noble/curves/secp256k1.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { ripemd160 } from '@noble/hashes/legacy.js';
import { bytesToHex, utf8ToBytes, concatBytes } from '@noble/hashes/utils.js';
import { bech32, bech32m, createBase58check } from '@scure/base';

const base58check = createBase58check(sha256);
const hash256 = (bytes) => sha256(sha256(bytes));
const hash160 = (bytes) => ripemd160(sha256(bytes));
const same = (a, b) => bytesToHex(a) === bytesToHex(b);

/** { type, hash, script, address } for a mainnet address, or null. */
export function parseBitcoinAddress(value) {
  const text = String(value || '').trim();
  try {
    if (/^bc1/i.test(text)) {
      const coder = text.toLowerCase().startsWith('bc1p') ? bech32m : bech32;
      const { prefix, words } = coder.decode(text.toLowerCase());
      const program = coder.fromWords(words.slice(1));
      if (prefix !== 'bc') return null;
      const address = text.toLowerCase();
      if (words[0] === 0 && coder === bech32 && program.length === 20) return { type: 'p2wpkh', hash: program, script: concatBytes(Uint8Array.of(0, 20), program), address };
      if (words[0] === 1 && coder === bech32m && program.length === 32) return { type: 'p2tr', hash: program, script: concatBytes(Uint8Array.of(0x51, 32), program), address };
      return null;
    }
    const bytes = base58check.decode(text);
    if (bytes.length !== 21) return null;
    if (bytes[0] === 0) return { type: 'p2pkh', hash: bytes.slice(1), address: text };
    if (bytes[0] === 5) return { type: 'p2sh', hash: bytes.slice(1), address: text };
  } catch {
    // Not an address.
  }
  return null;
}

const varint = (n) => (n < 0xfd ? Uint8Array.of(n) : Uint8Array.of(0xfd, n & 0xff, n >> 8));
const withLength = (bytes) => concatBytes(varint(bytes.length), bytes);
const uint32 = (n) => Uint8Array.of(n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff);
const zero8 = new Uint8Array(8);

function tagged(tag, ...parts) {
  const prefix = sha256(utf8ToBytes(tag));
  return sha256(concatBytes(prefix, prefix, ...parts));
}

/** The key a single-key Taproot address (BIP-86) has for a given internal key. */
function taprootOutput(publicKey) {
  const x = publicKey.slice(1, 33);
  const tweak = BigInt(`0x${bytesToHex(tagged('TapTweak', x))}`);
  const internal = secp256k1.Point.fromHex(`02${bytesToHex(x)}`);
  return internal.add(secp256k1.Point.BASE.multiply(tweak)).toBytes(true).slice(1);
}

/** The classic 65-byte signature: recover the key and see whether it makes this address. */
function verifyClassic(target, message, bytes) {
  const header = bytes[0];
  if (header < 27 || header > 42) return false;
  const body = utf8ToBytes(message);
  const hash = hash256(concatBytes(utf8ToBytes('\x18Bitcoin Signed Message:\n'), varint(body.length), body));
  const point = secp256k1.Signature.fromBytes(bytes.slice(1), 'compact').addRecoveryBit((header - 27) & 3).recoverPublicKey(hash);
  const key = point.toBytes(true);
  if (target.type === 'p2pkh') return same(hash160(header < 31 ? point.toBytes(false) : key), target.hash);
  if (target.type === 'p2wpkh') return same(hash160(key), target.hash);
  if (target.type === 'p2sh') return same(hash160(concatBytes(Uint8Array.of(0, 20), hash160(key))), target.hash);
  return same(taprootOutput(key), target.hash);
}

function witnessItems(bytes) {
  let at = 0;
  const read = (n) => {
    if (at + n > bytes.length) throw new Error('short');
    at += n;
    return bytes.slice(at - n, at);
  };
  const count = read(1)[0];
  const items = [];
  for (let i = 0; i < count; i++) {
    const first = read(1)[0];
    if (first > 0xfd) throw new Error('too long');
    const size = first === 0xfd ? read(1)[0] | (read(1)[0] << 8) : first;
    items.push(read(size));
  }
  if (at !== bytes.length) throw new Error('extra bytes');
  return items;
}

/** BIP-322: the signature spends a made-up output that carries the message. */
export function bip322Transaction(target, message) {
  const messageHash = tagged('BIP0322-signed-message', utf8ToBytes(message));
  const scriptSig = concatBytes(Uint8Array.of(0, 32), messageHash);
  const toSpend = concatBytes(
    uint32(0), Uint8Array.of(1), new Uint8Array(32), uint32(0xffffffff), withLength(scriptSig), uint32(0),
    Uint8Array.of(1), zero8, withLength(target.script), uint32(0),
  );
  const outpoint = concatBytes(hash256(toSpend), uint32(0));
  const output = concatBytes(zero8, Uint8Array.of(1, 0x6a));
  return { messageHash, toSpend, outpoint, output };
}

function verifySimple(target, message, bytes) {
  const { outpoint, output } = bip322Transaction(target, message);
  const witness = witnessItems(bytes);
  const sequence = uint32(0);
  if (target.type === 'p2wpkh') {
    const [signature, key] = witness;
    if (witness.length !== 2 || key.length !== 33 || !same(hash160(key), target.hash) || signature.at(-1) !== 1) return false;
    const scriptCode = concatBytes(Uint8Array.of(0x19, 0x76, 0xa9, 0x14), target.hash, Uint8Array.of(0x88, 0xac));
    const digest = hash256(concatBytes(uint32(0), hash256(outpoint), hash256(sequence), outpoint, scriptCode, zero8, sequence, hash256(output), uint32(0), uint32(1)));
    return secp256k1.verify(signature.slice(0, -1), digest, key, { prehash: false, format: 'der', lowS: false });
  }
  if (target.type === 'p2tr') {
    const [signature] = witness;
    if (witness.length !== 1 || (signature.length !== 64 && !(signature.length === 65 && signature[64] === 1))) return false;
    const hashType = signature.length === 65 ? 1 : 0;
    const digest = tagged(
      'TapSighash', Uint8Array.of(0, hashType), uint32(0), uint32(0), sha256(outpoint), sha256(zero8), sha256(withLength(target.script)),
      sha256(sequence), sha256(output), Uint8Array.of(0), uint32(0),
    );
    return schnorr.verify(signature.slice(0, 64), digest, target.hash);
  }
  return false;
}

export function verifyBitcoin(address, message, signature) {
  const target = parseBitcoinAddress(address);
  if (!target) return false;
  // BIP-322 marks a simple signature with "smp"; older wallets leave it off.
  const text = String(signature).trim().replace(/^smp/, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return false;
  const bytes = new Uint8Array(Buffer.from(text, 'base64'));
  if (bytes.length === 65 && bytes[0] >= 27) return verifyClassic(target, message, bytes);
  return bytes.length > 0 && verifySimple(target, message, bytes);
}
