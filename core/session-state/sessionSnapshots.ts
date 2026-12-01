import type { LogicalSession, SessionRevisionSnapshot } from '../../types/session';

export const MAX_RETAINED_SNAPSHOTS = 12;
export const MAX_SNAPSHOT_BYTES = 8 * 1024 * 1024;

/** Bounded snapshot retention. Never reconstruct a missing past from current revisions. */
export function retainPreviousSnapshot(session: LogicalSession): SessionRevisionSnapshot[] {
  const next: SessionRevisionSnapshot = structuredClone({
    version: session.version, createdAt: session.updatedAt, title: session.title,
    activeBranchId: session.activeBranchId, messages: session.messages, sourceConnections: session.sourceConnections,
  });
  const retained: SessionRevisionSnapshot[] = [];
  let bytes = 0;
  const encoder = new TextEncoder();
  const candidates = [...(session.retainedSnapshots ?? []).filter((snapshot) => snapshot.version !== next.version), next];
  for (const snapshot of candidates.reverse()) {
    const size = encoder.encode(JSON.stringify(snapshot)).length;
    if (size + bytes > MAX_SNAPSHOT_BYTES || retained.length >= MAX_RETAINED_SNAPSHOTS) break;
    retained.push(snapshot);
    bytes += size;
  }
  return retained.reverse();
}

/** Detached read-only replay view; no new session version or mutation occurs. */
export function readSessionAtVersion(session: LogicalSession, version: number): LogicalSession {
  if (version === session.version) return structuredClone(session);
  const snapshot = session.retainedSnapshots?.find((candidate) => candidate.version === version);
  if (!snapshot) throw new Error('Historical snapshot is unavailable; it cannot be reconstructed reliably.');
  return structuredClone({ ...session, version, title: snapshot.title, updatedAt: snapshot.createdAt,
    activeBranchId: snapshot.activeBranchId, messages: snapshot.messages, sourceConnections: snapshot.sourceConnections,
    retainedSnapshots: [], versionHistory: session.versionHistory.filter((entry) => entry.version <= version),
    contextDna: null, decisions: [], negativeMemory: [], tasks: [], checkpoints: [], compilationRecords: [], deltas: [],
  });
}
