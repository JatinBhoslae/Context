import { computeCanonicalHash } from '../integrity/contentHash';

/**
 * Synchronous deterministic ID derivation using a simple hash function.
 * Uses FNV-1a 64-bit (as two 32-bit halves) for speed in synchronous contexts.
 * NOT cryptographic — only for stable identity derivation.
 */
function fnv1aHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c >> 1;
    h2 = Math.imul(h2, 0x01000193);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

/**
 * Produces a deterministic canonical string from arbitrary data for hashing.
 */
function canonicalSeed(seed: unknown): string {
  if (seed === null || seed === undefined) return '';
  if (typeof seed === 'string') return seed;
  if (typeof seed === 'number' || typeof seed === 'boolean') return String(seed);
  if (Array.isArray(seed)) return seed.map((s) => canonicalSeed(s)).join('|');
  if (typeof seed === 'object') {
    const record = seed as Record<string, unknown>;
    return Object.keys(record)
      .sort()
      .map((k) => `${k}=${canonicalSeed(record[k])}`)
      .join('&');
  }
  return JSON.stringify(seed);
}

/**
 * Derives a stable logical identity synchronously for a conceptual record.
 * Same inputs always produce the same ID.
 */
export function deriveLogicalIdSync(prefix: string, seed: unknown): string {
  const hash = fnv1aHash(canonicalSeed(seed));
  return `${prefix}_${hash}`;
}

/**
 * Derives a distinct revision identity synchronously.
 */
export function deriveRevisionIdSync(logicalId: string, contentHash: string): string {
  const hash = fnv1aHash(`${logicalId}::${contentHash}`);
  return `rev_${hash}`;
}

/**
 * Derives a stable logical identity for a conceptual record across revisions (async, SHA-256).
 */
export async function deriveLogicalId(prefix: string, seed: unknown): Promise<string> {
  const hash = await computeCanonicalHash(seed);
  return `${prefix}_${hash.slice(0, 24)}`;
}

/**
 * Derives a distinct revision identity tied to a logical ID and content hash (async).
 */
export async function deriveRevisionId(
  logicalId: string,
  contentHash: string,
  qualifier?: string,
): Promise<string> {
  const hash = await computeCanonicalHash({ logicalId, contentHash, qualifier });
  return `rev_${hash.slice(0, 24)}`;
}

/**
 * Derives a canonical content fingerprint for comparison and integrity checks.
 */
export async function deriveContentFingerprint(payload: unknown): Promise<string> {
  return computeCanonicalHash(payload);
}
