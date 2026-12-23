// Tron addresses and TronLink's signMessageV2 (TIP-191).
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { hexToBytes, utf8ToBytes, concatBytes } from '@noble/hashes/utils.js';
import { createBase58check } from '@scure/base';

const base58check = createBase58check(sha256);

export function isTronAddress(value) {
  try {
    const bytes = base58check.decode(value);
    return bytes.length === 21 && bytes[0] === 0x41;
  } catch {
    return false;
  }
}

export const tronAddressOf = (uncompressed) => base58check.encode(concatBytes(Uint8Array.of(0x41), keccak_256(uncompressed.slice(1)).slice(-20)));

export function tronMessageHash(message) {
  const body = utf8ToBytes(message);
  return keccak_256(concatBytes(utf8ToBytes(`\x19TRON Signed Message:\n${body.length}`), body));
}

export function verifyTron(address, message, signature) {
  const hex = String(signature).trim().replace(/^0x/, '');
  if (!/^[0-9a-fA-F]{130}$/.test(hex)) return false;
  const bytes = hexToBytes(hex);
  const v = bytes[64] >= 27 ? bytes[64] - 27 : bytes[64];
  if (v !== 0 && v !== 1) return false;
  const point = secp256k1.Signature.fromBytes(bytes.slice(0, 64), 'compact').addRecoveryBit(v).recoverPublicKey(tronMessageHash(message));
  return tronAddressOf(point.toBytes(false)) === address;
}
