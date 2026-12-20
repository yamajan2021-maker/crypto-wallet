import { HDKey } from '@scure/bip32';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { createHash } from 'node:crypto';

function base58Check(payload) {
  const sha = x => createHash('sha256').update(x).digest();
  const checksum = sha(sha(payload)).subarray(0, 4);
  const bytes = Buffer.concat([Buffer.from(payload), checksum]);
  let n = BigInt('0x' + bytes.toString('hex'));
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let result = '';
  while (n > 0n) {
    result = alphabet[Number(n % 58n)] + result;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    result = '1' + result;
  }
  return result;
}

export function deriveTronAddress(xpub, index) {
  if (!Number.isSafeInteger(index) || index < 0 || index > 0x7fffffff) {
    throw new Error('Invalid address index');
  }

  const account = HDKey.fromExtendedKey(xpub);

  if (!account.publicKey || account.privateKey) {
    throw new Error('Public-only xpub required');
  }

  if (account.depth !== 4 || account.index !== 0) {
    throw new Error('XPUB must match the expected TRON account branch');
  }

  if (!account.chainCode || account.chainCode.length !== 32) {
    throw new Error('Invalid XPUB chain code');
  }

  const child = account.deriveChild(index);
  const publicKey = secp256k1.Point.fromBytes(child.publicKey).toBytes(false);
  const hash = keccak_256(publicKey.slice(1));
  const payload = Buffer.concat([Buffer.from([0x41]), Buffer.from(hash.slice(-20))]);

  return base58Check(payload);
}

export function deriveEvmAddress(xpub, index) {
  if (!Number.isSafeInteger(index) || index < 0 || index > 0x7fffffff) {
    throw new Error('Invalid address index');
  }

  const account = HDKey.fromExtendedKey(xpub);

  if (!account.publicKey || account.privateKey) {
    throw new Error('Public-only xpub required');
  }

  if (account.depth !== 4 || account.index !== 0) {
    throw new Error('XPUB must match the expected EVM account branch');
  }

  if (!account.chainCode || account.chainCode.length !== 32) {
    throw new Error('Invalid XPUB chain code');
  }

  const child = account.deriveChild(index);
  const publicKey = secp256k1.Point.fromBytes(child.publicKey).toBytes(false);
  const hash = keccak_256(publicKey.slice(1));
  return '0x' + Buffer.from(hash.slice(-20)).toString('hex');
}
