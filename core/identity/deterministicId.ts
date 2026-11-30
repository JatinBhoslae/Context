import { computeCanonicalHash } from '../integrity/contentHash';

/**
 * Derives a stable logical identity for a conceptual record across revisions.
 */
export async function deriveLogicalId(prefix: string, seed: unknown): Promise<string> {
  const hash = await computeCanonicalHash(seed);
  return `${prefix}_${hash.slice(0, 24)}`;
}

/**
 * Derives a distinct revision identity tied to a logical ID and content hash.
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
