import * as nodeCrypto from 'node:crypto';
import { randomBytes, timingSafeEqual } from 'node:crypto';

const MEMORY_KIB = 65536;
const PASSES = 3;
const PARALLELISM = 4;
const TAG_LENGTH = 32;

type NativeArgon2Fn = (
  digest: 'argon2id',
  parameters: {
    message: string;
    nonce: Buffer;
    memory: number;
    passes: number;
    parallelism: number;
    tagLength: number;
  },
  callback: (err: Error | null, derivedKey: Buffer) => void,
) => void;

function getNativeArgon2(): NativeArgon2Fn {
  const maybe = (nodeCrypto as unknown as { argon2?: NativeArgon2Fn }).argon2;
  if (typeof maybe !== 'function') {
    throw new Error('Runtime Node.js harus mendukung node:crypto argon2id (Node >= 24)');
  }
  return maybe;
}

function deriveArgon2id(
  message: string,
  nonce: Buffer,
  memory: number,
  passes: number,
  parallelism: number,
  tagLength: number,
): Promise<Buffer> {
  const argon2Fn = getNativeArgon2();
  return new Promise((resolve, reject) => {
    argon2Fn(
      'argon2id',
      {
        message,
        nonce,
        memory,
        passes,
        parallelism,
        tagLength,
      },
      (err: Error | null, derivedKey: Buffer) => {
        if (err) reject(err);
        else resolve(derivedKey);
      },
    );
  });
}

export async function hashPassword(plainPassword: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await deriveArgon2id(plainPassword, salt, MEMORY_KIB, PASSES, PARALLELISM, TAG_LENGTH);
  const saltB64 = salt.toString('base64').replace(/=+$/, '');
  const hashB64 = hash.toString('base64').replace(/=+$/, '');
  return `$argon2id$v=19$m=${MEMORY_KIB},t=${PASSES},p=${PARALLELISM}$${saltB64}$${hashB64}`;
}

export async function verifyPassword(plainPassword: string, phcString: string): Promise<boolean> {
  const match = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/.exec(phcString);
  if (!match) {
    return false;
  }
  const memory = Number(match[1]);
  const passes = Number(match[2]);
  const parallelism = Number(match[3]);
  const salt = Buffer.from(match[4]!, 'base64');
  const expected = Buffer.from(match[5]!, 'base64');

  const actual = await deriveArgon2id(plainPassword, salt, memory, passes, parallelism, expected.length);
  if (actual.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(actual, expected);
}
