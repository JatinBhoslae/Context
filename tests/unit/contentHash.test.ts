import { describe, expect, it } from 'vitest';
import {
  canonicalStringify,
  computeCanonicalHash,
  computeContentHash,
} from '../../core/integrity/contentHash';

describe('contentHash', () => {
  it('produces deterministic SHA-256 hex digests for identical strings', async () => {
    const hash1 = await computeContentHash('ContextOS CIR 🌍');
    const hash2 = await computeContentHash('ContextOS CIR 🌍');
    expect(hash1).toBe(hash2);
    expect(hash1).toMatch(/^[a-f0-9]{64}$/);
  });

  it('produces different hashes for different strings', async () => {
    const hash1 = await computeContentHash('hello');
    const hash2 = await computeContentHash('hello ');
    expect(hash1).not.toBe(hash2);
  });

  it('canonicalizes object keys regardless of insertion order', async () => {
    const objA = { b: 2, a: { y: 'yes', x: 'no' } };
    const objB = { a: { x: 'no', y: 'yes' }, b: 2 };

    expect(canonicalStringify(objA)).toBe(canonicalStringify(objB));
    expect(await computeCanonicalHash(objA)).toBe(await computeCanonicalHash(objB));
  });
});
