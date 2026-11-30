import Dexie, { type Table } from 'dexie';
import { logicalSessionSchema } from '../../schemas/session';
import { SESSION_PACKAGE_VERSION, type LogicalSession } from '../../types/session';

class ContextOSSessionDatabase extends Dexie {
  sessions!: Table<LogicalSession, string>;

  constructor() {
    super('ContextOSSessions');
    this.version(1).stores({
      sessions: 'sessionId, updatedAt, title',
    });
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

export async function deleteSession(sessionId: string): Promise<void> {
  await sessionDb.sessions.delete(sessionId);
}

export async function resetSession(sessionId: string): Promise<LogicalSession> {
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
    deltas: [],
  };
  await saveSession(reset);
  return reset;
}

export async function exportSessionPackage(sessionId: string): Promise<string> {
  const session = await getSession(sessionId);
  if (!session) {
    throw new Error(`Session ${sessionId} not found.`);
  }
  return JSON.stringify(session, null, 2);
}

export async function importSessionPackage(json: string): Promise<LogicalSession> {
  const raw: unknown = JSON.parse(json);
  const parsed = logicalSessionSchema.parse(raw);
  await sessionDb.sessions.put(parsed);
  return parsed;
}
