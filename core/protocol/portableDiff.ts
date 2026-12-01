import { canonicalStringify, computeCanonicalHash } from '../integrity/contentHash';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export interface PortableRecord { key: string; value: JsonValue }
export interface PortableIdentity { sessionId: string; branchId: string; version: number; redacted: boolean; behaviorExcluded: boolean }
export interface PortableState { identity: PortableIdentity; records: PortableRecord[] }
export interface CRP2Envelope {
  protocol: 'CRP v2.0'; kind: 'full' | 'delta'; target: PortableIdentity; targetFingerprint: string;
  baseFingerprint: string | null; baseVersion: number | null; upserts: PortableRecord[]; removedKeys: string[];
}

export function sortedRecords(records: readonly PortableRecord[]): PortableRecord[] {
  const ordered = [...records].sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  if (new Set(ordered.map((record) => record.key)).size !== ordered.length) throw new Error('Duplicate portable record identity.');
  return ordered;
}

export async function portableFingerprint(state: PortableState): Promise<string> {
  return computeCanonicalHash({ ...state, records: sortedRecords(state.records) });
}

function sameScope(one: PortableState['identity'], two: PortableState['identity']): boolean {
  return one.sessionId === two.sessionId && one.branchId === two.branchId && one.redacted === two.redacted && one.behaviorExcluded === two.behaviorExcluded;
}

export async function createPortableEnvelope(target: PortableState, base?: PortableState, expectedBaseFingerprint?: string): Promise<CRP2Envelope> {
  const valid = target;
  const records = sortedRecords(valid.records);
  const targetFingerprint = await portableFingerprint(valid);
  if (!base) return { protocol: 'CRP v2.0', kind: 'full', target: valid.identity, targetFingerprint,
    baseFingerprint: null, baseVersion: null, upserts: records, removedKeys: [] };
  const baseFingerprint = await portableFingerprint(base);
  if (!sameScope(base.identity, valid.identity) || base.identity.version >= valid.identity.version || baseFingerprint !== expectedBaseFingerprint) {
    throw new Error('Base fingerprint, privacy scope or version mismatch. Use a full CRP 2.0 transfer.');
  }
  const before = new Map(base.records.map((record) => [record.key, canonicalStringify(record.value)]));
  const targetKeys = new Set(records.map((record) => record.key));
  return { protocol: 'CRP v2.0', kind: 'delta', target: valid.identity, targetFingerprint,
    baseFingerprint, baseVersion: base.identity.version,
    upserts: records.filter((record) => before.get(record.key) !== canonicalStringify(record.value)),
    removedKeys: [...before.keys()].filter((key) => !targetKeys.has(key)).sort() };
}

/** Reference implementation for exact state reconstruction in software. An AI
 * consuming text is not guaranteed to implement this algorithm. */
export async function applyValidatedPortableEnvelope(envelope: CRP2Envelope, base?: PortableState): Promise<PortableState> {
  const upserts = sortedRecords(envelope.upserts);
  const removed = new Set(envelope.removedKeys);
  if (removed.size !== envelope.removedKeys.length || upserts.some((record) => removed.has(record.key))) throw new Error('Conflicting portable delta operations.');
  let records: PortableRecord[];
  if (envelope.kind === 'full') {
    if (envelope.baseFingerprint !== null || envelope.baseVersion !== null || removed.size > 0) throw new Error('Invalid full envelope.');
    records = upserts;
  } else {
    if (!base || !sameScope(base.identity, envelope.target) || base.identity.version !== envelope.baseVersion ||
      base.identity.version >= envelope.target.version || await portableFingerprint(base) !== envelope.baseFingerprint) throw new Error('Incompatible portable base.');
    const map = new Map(base.records.map((record) => [record.key, record]));
    for (const key of removed) if (!map.delete(key)) throw new Error('Unknown removed record.');
    for (const record of upserts) map.set(record.key, record);
    records = sortedRecords([...map.values()]);
  }
  const result = { identity: envelope.target, records };
  if (await portableFingerprint(result) !== envelope.targetFingerprint) throw new Error('Portable target fingerprint mismatch.');
  return result;
}

