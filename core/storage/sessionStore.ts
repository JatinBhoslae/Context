import { computeContentHash } from '../integrity/contentHash';
import { MAX_SNAPSHOT_BYTES, retainPreviousSnapshot } from '../session-state/sessionSnapshots';
import Dexie, { type Table } from 'dexie';
import { validateMessageIntegrity } from '../integrity/integrityValidator';
import { logicalSessionSchema } from '../../schemas/session';
import { SESSION_PACKAGE_VERSION, type LogicalSession } from '../../types/session';

interface KnownTransferRecord {
  key: string;
  sessionId: string;
  branchId: string;
  sessionVersion: number;
  hash: string;
  copiedAt: string;
}

class ContextOSSessionDatabase extends Dexie {
  sessions!: Table<LogicalSession, string>;
  knownTransfers!: Table<KnownTransferRecord, string>;

  constructor() {
    super('ContextOSSessions');
    this.version(1).stores({
      sessions: 'sessionId, updatedAt, title',
    });
    this.version(2).stores({ sessions: 'sessionId, updatedAt, title', knownTransfers: 'key, sessionId' });
  }
}

export const sessionDb = new ContextOSSessionDatabase();

export async function createSession(title: string): Promise<LogicalSession> {
  const now = new Date().toISOString();
  const sessionId = crypto.randomUUID();
  const session: LogicalSession = {
    schemaVersion: SESSION_PACKAGE_VERSION,
    sessionId,
    title: title.trim() || 'Untitled Session',
    version: 1,
    createdAt: now,
    updatedAt: now,
    activeBranchId: 'main',
    sourceConnections: [],
    messages: [],
    checkpoints: [],
    versionHistory: [
      {
        version: 1,
        createdAt: now,
        summary: 'Session created',
        branchId: 'main',
        messageCount: 0,
      },
    ],
    contextDna: null,
    decisions: [],
    negativeMemory: [],
    tasks: [],
    compilationRecords: [],
    deltas: [],
  };

  await sessionDb.sessions.put(session);
  return session;
}

export async function getSession(sessionId: string): Promise<LogicalSession | undefined> {
  return sessionDb.sessions.get(sessionId);
}

export async function listSessions(): Promise<LogicalSession[]> {
  return sessionDb.sessions.orderBy('updatedAt').reverse().toArray();
}

export async function saveSession(session: LogicalSession): Promise<void> {
  const parsed = logicalSessionSchema.parse(session);
  await sessionDb.sessions.put(parsed);
}

/** Record only an explicitly copied, request-free prompt. Registry is not part of backups. */
export async function rememberCopiedTransfer(session: LogicalSession, prompt: string): Promise<void> {
  if (!prompt) return;
  const hash = await computeContentHash(prompt);
  await sessionDb.transaction('rw', sessionDb.sessions, sessionDb.knownTransfers, async () => {
    const current = await getSession(session.sessionId);
    if (!current || current.version !== session.version || current.updatedAt !== session.updatedAt || current.activeBranchId !== session.activeBranchId) return;
    const key = JSON.stringify([session.sessionId, session.activeBranchId, hash]);
    await sessionDb.knownTransfers.put({ key, sessionId: session.sessionId, branchId: session.activeBranchId,
      sessionVersion: session.version, hash, copiedAt: new Date().toISOString() });
    const entries = await sessionDb.knownTransfers.where('sessionId').equals(session.sessionId).toArray();
    const obsolete = entries.sort((a, b) => b.copiedAt.localeCompare(a.copiedAt)).slice(100);
    await sessionDb.knownTransfers.bulkDelete(obsolete.map((entry) => entry.key));
  });
}

export async function deleteSession(sessionId: string): Promise<void> {
  await sessionDb.transaction('rw', sessionDb.sessions, sessionDb.knownTransfers, async () => {
    await sessionDb.sessions.delete(sessionId);
    await sessionDb.knownTransfers.where('sessionId').equals(sessionId).delete();
  });
}

export async function renameSession(sessionId: string, title: string): Promise<LogicalSession> {
  if (!title.trim()) throw new Error('Session title is required.');
  return sessionDb.transaction('rw', sessionDb.sessions, async () => {
    const existing = await getSession(sessionId);
    if (!existing) throw new Error('Session not found.');
    if (existing.title === title.trim()) return existing;
    const now = new Date().toISOString();
    const version = existing.version + 1;
    const renamed: LogicalSession = { ...existing, retainedSnapshots: retainPreviousSnapshot(existing), title: title.trim(), version, updatedAt: now,
      versionHistory: [...existing.versionHistory, { version, createdAt: now, summary: 'Session renamed', branchId: existing.activeBranchId, messageCount: existing.messages.length }] };
    await saveSession(renamed);
    return renamed;
  });
}

export async function resetSession(sessionId: string): Promise<LogicalSession> {
  return sessionDb.transaction('rw', sessionDb.sessions, sessionDb.knownTransfers, () => resetSessionRecord(sessionId));
}

async function resetSessionRecord(sessionId: string): Promise<LogicalSession> {
  const existing = await getSession(sessionId);
  if (!existing) {
    throw new Error(`Session ${sessionId} not found.`);
  }
  const now = new Date().toISOString();
  const reset: LogicalSession = {
    ...existing,
    version: existing.version + 1,
    updatedAt: now,
    activeBranchId: 'main',
    retainedSnapshots: [],
    sourceConnections: [],
    messages: [],
    checkpoints: [],
    versionHistory: [
      ...existing.versionHistory,
      {
        version: existing.version + 1,
        createdAt: now,
        summary: 'Session reset',
        branchId: 'main',
        messageCount: 0,
      },
    ],
    contextDna: null,
    decisions: [],
    negativeMemory: [],
    tasks: [],
    compilationRecords: [],
    deltas: [],
  };
  await saveSession(reset);
  await sessionDb.knownTransfers.where('sessionId').equals(sessionId).delete();
  return reset;
}

export async function exportSessionPackage(sessionId: string): Promise<string> {
  const session = await getSession(sessionId);
  if (!session) {
    throw new Error(`Session ${sessionId} not found.`);
  }
  return JSON.stringify(session, null, 2);
}

/** Inspect before deciding whether to replace an existing session. */
export function parseSessionPackage(json: string): LogicalSession {
  if (json.length > 32 * 1024 * 1024 || new TextEncoder().encode(json).length > 32 * 1024 * 1024) {
    throw new Error('Session backup exceeds the 32 MiB limit.');
  }
  const raw: unknown = JSON.parse(json);
  return logicalSessionSchema.parse(raw);
}

export async function importSessionPackage(
  json: string,
  options: { replaceExisting?: boolean; expectedExistingVersion?: number; expectedExistingUpdatedAt?: string } = {},
): Promise<LogicalSession> {
  const parsed = parseSessionPackage(json);
  // Verify before the transaction: WebCrypto awaits can close an IndexedDB transaction.
  const validation = await validateMessageIntegrity(parsed.messages);
  const snapshots = parsed.retainedSnapshots ?? [];
  const snapshotVersions = new Set<number>();
  if (new TextEncoder().encode(JSON.stringify(snapshots)).length > MAX_SNAPSHOT_BYTES + 32) {
    throw new Error('Session backup failed integrity validation: snapshot retention limit exceeded.');
  }
  for (const snapshot of snapshots) {
    const result = await validateMessageIntegrity(snapshot.messages);
    if (snapshot.version >= parsed.version || snapshotVersions.has(snapshot.version) ||
      snapshot.messages.some((message, index) => message.orderIndex !== index) ||
      result.issues.some((issue) => issue.severity === 'error')) {
      throw new Error('Session backup failed integrity validation: invalid historical snapshot.');
    }
    snapshotVersions.add(snapshot.version);
  }
  if (validation.issues.some((issue) => issue.severity === 'error') ||
      parsed.messages.some((message, index) => message.orderIndex !== index) ||
      parsed.deltas.some((delta) => delta.sessionId !== parsed.sessionId ||
        delta.baseSessionVersion >= delta.targetSessionVersion || delta.targetSessionVersion > parsed.version)) {
    throw new Error('Session backup failed integrity validation. No session was changed.');
  }
  return sessionDb.transaction('rw', sessionDb.sessions, sessionDb.knownTransfers, async () => {
    const existing = await getSession(parsed.sessionId);
    if (existing) {
      if (!options.replaceExisting || options.expectedExistingVersion !== existing.version ||
          options.expectedExistingUpdatedAt !== existing.updatedAt) {
        throw new Error('Session already exists or changed. Review replacement before importing.');
      }
    } else if (options.replaceExisting) {
      throw new Error('Session changed before replacement. Review again.');
    }
    await sessionDb.sessions.put(parsed);
    await sessionDb.knownTransfers.where('sessionId').equals(parsed.sessionId).delete();
    return parsed;
  });
}
