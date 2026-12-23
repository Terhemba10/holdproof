import { randomBytes } from 'node:crypto';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { ed25519 } from '@noble/curves/ed25519.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { bytesToHex, hexToBytes, utf8ToBytes, concatBytes } from '@noble/hashes/utils.js';
import { base58 } from '@scure/base';
import { UserError } from './http.js';
import { qorAddress, verifyQore } from './qorechain.js';
import { parseBitcoinAddress, verifyBitcoin } from './bitcoin.js';
import { isTronAddress, verifyTron } from './tron.js';

export const CHALLENGE_SECONDS = 600;

export function normaliseAddress(kind, address) {
  const value = String(address || '').trim();
  if (kind === 'evm') {
    if (!/^0x[0-9a-fA-F]{40}$/.test(value)) throw new UserError('That is not a valid EVM address.');
    return value.toLowerCase();
  }
  if (kind === 'solana') {
    let bytes;
    try {
      bytes = value.length <= 44 ? base58.decode(value) : null;
    } catch {
      bytes = null;
    }
    if (bytes?.length !== 32) throw new UserError('That is not a valid Solana address.');
    return value;
  }
  if (kind === 'qorechain') return qorAddress(value);
  if (kind === 'bitcoin') {
    const found = parseBitcoinAddress(value);
    if (!found) throw new UserError('That is not a valid Bitcoin address.');
    return found.address;
  }
  if (kind === 'tron') {
    if (!isTronAddress(value)) throw new UserError('That is not a valid Tron address.');
    return value;
  }
  throw new UserError('Choose a supported wallet type.');
}

export const KIND_NAMES = { evm: 'EVM', solana: 'Solana', bitcoin: 'Bitcoin', tron: 'Tron', qorechain: 'QoreChain' };

export function challengeMessage({ address, kind, host, nonce, issuedAt }) {
  const expires = new Date(issuedAt.getTime() + CHALLENGE_SECONDS * 1000);
  return [
    `${host} asks you to prove that you control this ${KIND_NAMES[kind]} wallet.`,
    '',
    `Address: ${address}`,
    `Code: ${nonce}`,
    `Issued: ${issuedAt.toISOString()}`,
    `Expires: ${expires.toISOString()}`,
    '',
    'Signing is free. It is not a transaction and gives no access to your money.',
  ].join('\n');
}

export function newNonce() {
  return randomBytes(12).toString('hex');
}

export function evmAddressOf(publicKey) {
  return `0x${bytesToHex(keccak_256(publicKey.slice(1)).slice(-20))}`;
}

function verifyEvm(message, signature, address) {
  const hex = String(signature).trim().replace(/^0x/, '');
  if (!/^[0-9a-fA-F]{130}$/.test(hex)) return false;
  const bytes = hexToBytes(hex);
  const v = bytes[64] >= 27 ? bytes[64] - 27 : bytes[64];
  if (v !== 0 && v !== 1) return false;
  const body = utf8ToBytes(message);
  const hash = keccak_256(concatBytes(utf8ToBytes(`\x19Ethereum Signed Message:\n${body.length}`), body));
  const point = secp256k1.Signature.fromBytes(bytes.slice(0, 64), 'compact').addRecoveryBit(v).recoverPublicKey(hash);
  return evmAddressOf(point.toBytes(false)) === address;
}

/** Solana signatures are accepted as base58, base64 or hex. */
function decodeSolanaSignature(signature) {
  const text = String(signature).trim();
  if (/^[0-9a-fA-F]{128}$/.test(text)) return hexToBytes(text);
  if (/^[A-Za-z0-9+/]{86}==$/.test(text)) return new Uint8Array(Buffer.from(text, 'base64'));
  return base58.decode(text);
}

export function verifySignature({ kind, address, message, signature }) {
  try {
    if (String(signature).length > 400) return false;
    if (kind === 'qorechain') return verifyQore(address, message, signature);
    if (kind === 'bitcoin') return verifyBitcoin(address, message, signature);
    if (kind === 'tron') return verifyTron(address, message, signature);
    if (kind === 'evm') return verifyEvm(message, signature, address);
    const bytes = decodeSolanaSignature(signature);
    return bytes.length === 64 && ed25519.verify(bytes, utf8ToBytes(message), base58.decode(address));
  } catch {
    return false;
  }
}
