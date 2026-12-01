import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { runContextOSPipeline } from '../../core/compiler/pipelineOrchestrator';
import { computeContentHash } from '../../core/integrity/contentHash';
import { validateConversationIntegrity } from '../../core/integrity/integrityValidator';
import { generateTransferPackage, importConversationIntoSession } from '../../core/session-state/sessionTeleportation';
import { createSession, deleteSession, exportSessionPackage, getSession, importSessionPackage, resetSession, sessionDb } from '../../core/storage/sessionStore';
import { countLocalTokens } from '../../core/tokenization/tokenManager';
import type { LogicalSession } from '../../types/session';
import { CHATGPT_BRANCHED_AND_ATTACHMENTS_EXPORT } from '../fixtures/conversationsFixture';

const PASSWORD = 'demo12345';
const NEXT_REQUEST = 'Continue with the remaining authentication work.';

async function buildSession() {
  const empty = await createSession('Acceptance project');
  const source = await runContextOSPipeline({ rawContent: [
    'User: We will use React and PostgreSQL.',
    'Assistant: React and PostgreSQL are selected.',
    'User: Here is our plan:\n1. Setup database\n2. Build authentication\n3. Deploy to production',
    'User: Please always use concise answers. Never change unrelated code.',
  ].join('\n'), conversationId: 'acceptance-source-1' });
  const first = await importConversationIntoSession(empty.sessionId, source.cir);
  const followUp = await runContextOSPipeline({ rawContent: [
    'User: I completed step 1. Skip deployment for now.',
    'User: Switch to Vue instead of React because the project uses Vue.',
    'User: The previous authentication fix did not work.',
    `User: DB_PASSWORD="${PASSWORD}"`,
    'Assistant: Keep credentials private.',
    'User: Continue.',
  ].join('\n'), conversationId: 'acceptance-source-2' });
  const second = await importConversationIntoSession(empty.sessionId, followUp.cir);
  return { first, second, followUp };
}

function firstMessage(session: LogicalSession) {
  const message = session.messages[0];
  if (!message) throw new Error('Missing fixture message.');
  return message;
}

function firstRevision(session: LogicalSession) {
  const revision = firstMessage(session).versions[0];
  if (!revision) throw new Error('Missing fixture revision.');
  return revision;
}

describe('Release acceptance: independent imports, transfers and restoration', () => {
  beforeEach(async () => { await sessionDb.sessions.clear(); });

  it('preserves the combined working state, idempotence and original local source across transfers', async () => {
    const { first, second, followUp } = await buildSession();
    expect(second.version).toBe(first.version + 1);
    expect(second.messages).toHaveLength(10);
    expect(second.messages.map((message) => message.orderIndex)).toEqual(Array.from({ length: 10 }, (_, index) => index));
    expect(second.sourceConnections).toHaveLength(2);
    expect(second.decisions.find((decision) => decision.proposedOption === 'React')?.status).toBe('superseded');
    expect(second.decisions.find((decision) => decision.proposedOption === 'Vue')?.status).toBe('confirmed');
    expect(second.decisions.find((decision) => decision.proposedOption === 'PostgreSQL')?.status).toBe('confirmed');
    expect(second.tasks.find((task) => task.title === 'Setup database')?.status).toBe('completed');
    expect(second.tasks.find((task) => task.title === 'Deploy to production')?.status).toBe('deferred');
    expect(second.negativeMemory.some((record) => record.status === 'failed')).toBe(true);
    expect(second.negativeMemory.some((record) => record.status === 'prohibited')).toBe(true);
    expect(second.contextDna?.contextDna.preferences.some((record) => record.value.includes('concise'))).toBe(true);
    expect(await importConversationIntoSession(second.sessionId, followUp.cir)).toEqual(second);

    for (const mode of ['full-session', 'incremental-delta', 'checkpoint'] as const) {
      const transfer = await generateTransferPackage(second, mode, mode === 'incremental-delta' ? first.version : undefined, {
        redactSecrets: true, format: 'plain-text', nextUserRequest: NEXT_REQUEST,
        destinationLimitTokens: 32_000, reservedOutputTokens: 2_000, overheadAllowanceTokens: 500,
      });
      expect(transfer.recommendedFallback).toBeNull();
      expect(transfer.prompt).toContain(NEXT_REQUEST);
      expect(transfer.prompt).not.toContain(PASSWORD);
      expect(transfer.compilation?.contentIntegrityHash).toBe(await computeContentHash(transfer.prompt));
      expect(transfer.compilation?.tokenEstimate).toBe(countLocalTokens(transfer.prompt));
      expect(transfer.compilation?.availablePromptBudgetTokens).toBe(29_500);
      expect(transfer.compilation?.privacyApplied).toBe(true);
      if (mode === 'checkpoint') expect(transfer.compilation?.includedSections).not.toContain('L');
      if (mode === 'incremental-delta') expect(transfer.delta?.addedMessageIds).toEqual(second.messages.slice(4).map((message) => message.id));
    }
    expect(await getSession(second.sessionId)).toEqual(second);
    expect(JSON.stringify(second)).toContain(PASSWORD);
  });

  it('round-trips an edited session backup and preserves a valid inactive revision', async () => {
    const session = await createSession('Revisions');
    const first = await runContextOSPipeline({ rawContent: 'User: Original content.', conversationId: 'same-source' });
    const edited = await runContextOSPipeline({ rawContent: 'User: Revised content.', conversationId: 'same-source' });
    await importConversationIntoSession(session.sessionId, first.cir);
    const updated = await importConversationIntoSession(session.sessionId, edited.cir);
    const backup = await exportSessionPackage(session.sessionId);
    await deleteSession(session.sessionId);
    const restored = await importSessionPackage(backup);
    expect(restored).toEqual(updated);
    expect(firstMessage(restored).versions).toHaveLength(2);
    expect((await generateTransferPackage(restored, 'full-session')).prompt).toContain('Revised content.');
  });

  it('rejects a tampered backup before replacing the original local session', async () => {
    const { second } = await buildSession();
    const tampered = structuredClone(second);
    firstRevision(tampered).normalizedText = 'Changed without updating hash.';
    await expect(importSessionPackage(JSON.stringify(tampered), {
      replaceExisting: true, expectedExistingVersion: second.version, expectedExistingUpdatedAt: second.updatedAt,
    })).rejects.toThrow('Session backup failed integrity validation');
    expect(await getSession(second.sessionId)).toEqual(second);
  });

  it('rejects a modified content block even when the revision text hash remains unchanged', async () => {
    const { second } = await buildSession();
    const tampered = structuredClone(second);
    const block = firstRevision(tampered).blocks[0];
    if (!block) throw new Error('Missing fixture content block.');
    block.contentHash = 'invalid-block-hash';
    await expect(generateTransferPackage(tampered, 'full-session')).rejects.toThrow('Stored session failed message integrity validation');
    expect(await getSession(second.sessionId)).toEqual(second);
  });

  it('rejects parent cycles and a foreign delta when restoring backups', async () => {
    const { second } = await buildSession();
    const cyclic = structuredClone(second);
    const one = firstMessage(cyclic);
    const two = cyclic.messages[1];
    if (!two) throw new Error('Missing second message.');
    one.parentMessageId = two.id;
    two.parentMessageId = one.id;
    await deleteSession(second.sessionId);
    await expect(importSessionPackage(JSON.stringify(cyclic))).rejects.toThrow('Session backup failed integrity validation');
    const foreign = structuredClone(second);
    const delta = foreign.deltas[0];
    if (!delta) throw new Error('Missing fixture delta.');
    delta.sessionId = 'different-session';
    await expect(importSessionPackage(JSON.stringify(foreign))).rejects.toThrow('Session backup failed integrity validation');
    expect(await getSession(second.sessionId)).toBeUndefined();
  });

  it('rejects a cyclic revision chain without replacing a valid edited session', async () => {
    const session = await createSession('Revision cycle');
    const original = await runContextOSPipeline({ rawContent: 'User: Original revision.', conversationId: 'cycle-source' });
    const edited = await runContextOSPipeline({ rawContent: 'User: Edited revision.', conversationId: 'cycle-source' });
    await importConversationIntoSession(session.sessionId, original.cir);
    const updated = await importConversationIntoSession(session.sessionId, edited.cir);
    const tampered = structuredClone(updated);
    const revisions = firstMessage(tampered).versions;
    const one = revisions[0];
    const two = revisions[1];
    if (!one || !two) throw new Error('Expected two revisions.');
    one.supersedesVersionId = two.versionId;
    two.supersedesVersionId = one.versionId;
    await expect(importSessionPackage(JSON.stringify(tampered), {
      replaceExisting: true, expectedExistingVersion: updated.version, expectedExistingUpdatedAt: updated.updatedAt,
    })).rejects.toThrow('Session backup failed integrity validation');
    expect(await getSession(session.sessionId)).toEqual(updated);
  });

  it('refuses an invalid incoming CIR without mutating a session', async () => {
    const session = await createSession('Invalid input');
    const result = await runContextOSPipeline({ rawContent: 'User: Original content.' });
    const message = result.cir.messages[0];
    if (!message) throw new Error('Missing fixture message.');
    message.activeVersionId = 'unknown-revision';
    await expect(importConversationIntoSession(session.sessionId, result.cir)).rejects.toThrow('Conversation failed integrity validation');
    expect(await getSession(session.sessionId)).toEqual(session);
  });

  it('does not expose a stale incremental package after reset', async () => {
    const { first, second } = await buildSession();
    const reset = await resetSession(second.sessionId);
    const transfer = await generateTransferPackage(reset, 'incremental-delta', first.version, { redactSecrets: false });
    expect(transfer.recommendedFallback).toBe('full-session');
    expect(transfer.prompt).toBe('');
    expect(transfer.delta).toBeNull();
    expect(reset.messages).toEqual([]);
  });

  it('preserves missing attachment references without importing hidden source content', async () => {
    const result = await runContextOSPipeline({ rawContent: CHATGPT_BRANCHED_AND_ATTACHMENTS_EXPORT, filename: 'conversations.json' }, { redactSecrets: true });
    const validation = await validateConversationIntegrity(result.cir);
    expect(validation.report.valid).toBe(true);
    expect(validation.report.issues.some((issue) => issue.code === 'UNAVAILABLE_ATTACHMENT')).toBe(true);
    expect(result.finalPrompt).toContain('architecture.pdf');
    expect(JSON.stringify(result.cir)).not.toContain('SECRET_SYSTEM_PROMPT_DO_NOT_EXTRACT');
    const session = await createSession('Imported export');
    const imported = await importConversationIntoSession(session.sessionId, result.cir);
    expect(imported.messages).toHaveLength(result.cir.messages.length);
  });
});
