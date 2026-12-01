import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createSession, deleteSession, exportSessionPackage, getSession, importSessionPackage, listSessions, renameSession, resetSession, sessionDb } from '../../core/storage/sessionStore';
import { runContextOSPipeline } from '../../core/compiler/pipelineOrchestrator';
import { importConversationIntoSession } from '../../core/session-state/sessionTeleportation';

describe('Local session lifecycle', () => {
  beforeEach(async () => { await sessionDb.sessions.clear(); });
  it('creates, lists, renames and deletes a session', async () => {
    const session = await createSession('Original');
    const renamed = await renameSession(session.sessionId, 'Renamed');
    expect(renamed.title).toBe('Renamed');
    expect(await listSessions()).toHaveLength(1);
    await deleteSession(session.sessionId);
    expect(await getSession(session.sessionId)).toBeUndefined();
  });
  it('rejects implicit backup overwrites and allows reviewed replacement', async () => {
    const session = await createSession('Original');
    const backup = await exportSessionPackage(session.sessionId);
    const renamed = await renameSession(session.sessionId, 'New title');
    await expect(importSessionPackage(backup)).rejects.toThrow();
    expect(await getSession(session.sessionId)).toEqual(renamed);
    await expect(importSessionPackage(backup, { replaceExisting: true, expectedExistingVersion: renamed.version + 1, expectedExistingUpdatedAt: renamed.updatedAt })).rejects.toThrow();
    const restored = await importSessionPackage(backup, { replaceExisting: true, expectedExistingVersion: renamed.version, expectedExistingUpdatedAt: renamed.updatedAt });
    expect(restored.title).toBe('Original');
  });
  it('serializes concurrent imports without losing unrelated source messages', async () => {
    const session = await createSession('Concurrent');
    const [first, second] = await Promise.all([
      runContextOSPipeline({ rawContent: 'User: First project', conversationId: 'first' }),
      runContextOSPipeline({ rawContent: 'User: Second project', conversationId: 'second' }),
    ]);
    await Promise.all([importConversationIntoSession(session.sessionId, first.cir), importConversationIntoSession(session.sessionId, second.cir)]);
    const stored = await getSession(session.sessionId);
    expect(stored?.messages).toHaveLength(2);
    expect(stored?.version).toBe(3);
    const reset = await resetSession(session.sessionId);
    expect(reset.messages).toHaveLength(0);
    expect(reset.deltas).toHaveLength(0);
    expect(reset.compilationRecords).toHaveLength(0);
  });
});
