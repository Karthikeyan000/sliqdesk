import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './passwords.js';
import { generateSessionToken, hashSessionToken } from './tokens.js';

describe('passwords', () => {
  it('hashes with argon2id and verifies matching password', async () => {
    const hash = await hashPassword('super-secret-password');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(hash, 'super-secret-password')).toBe(true);
    expect(await verifyPassword(hash, 'wrong-password')).toBe(false);
  });

  it('returns false for malformed password hashes', async () => {
    expect(await verifyPassword('not-a-valid-hash', 'anything')).toBe(false);
  });
});

describe('session tokens', () => {
  it('generates 32-byte base64url tokens', () => {
    const tokenA = generateSessionToken();
    const tokenB = generateSessionToken();
    expect(tokenA).not.toBe(tokenB);
    expect(Buffer.from(tokenA, 'base64url').length).toBe(32);
  });

  it('hashes tokens deterministically with SHA-256 hex', () => {
    const hash1 = hashSessionToken('sample-token');
    const hash2 = hashSessionToken('sample-token');
    const hash3 = hashSessionToken('other-token');
    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(hash3);
    expect(hash1).toMatch(/^[0-9a-f]{64}$/);
  });
});
