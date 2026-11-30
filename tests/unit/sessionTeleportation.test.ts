import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { captureConversation } from '../../core/capture/captureEngine';
import { deduplicateMessagesForSession } from '../../core/delta/deltaEngine';
import { convertCapturedConversationToCIR } from '../../core/normalization/cirBuilder';
import {
  generateTransferPackage,
  importConversationIntoSession,
  previewBranchMerge,
} from '../../core/session-state/sessionTeleportation';
import {
  createSession,
  deleteSession,
  exportSessionPackage,
  getSession,
  importSessionPackage,
  resetSession,
  sessionDb,
} from '../../core/storage/sessionStore';

async function buildCir(transcript: string, sourceConversationId = 'conv-src-1') {
  const captured = captureConversation({
    rawContent: transcript,
    conversationId: sourceConversationId,
  });
  if (!captured.ok) {
    throw new Error('Failed to capture transcript');
  }
  const cir = await convertCapturedConversationToCIR(captured.conversation);
  cir.sourceConversationId = sourceConversationId;
  cir.messages.forEach((m, idx) => {
    m.sourceRef.conversationId = sourceConversationId;
    m.sourceRef.messageId = `${sourceConversationId}-msg-${String(idx)}`;
  });
  return cir;
}

describe('Session Teleportation & Context Delta Engine', () => {
  beforeEach(async () => {
    await sessionDb.sessions.clear();
  });

  it('creates, exports, imports, resets, and deletes a logical session', async () => {
    const session = await createSession('My Project');
    expect(session.version).toBe(1);

    const exported = await exportSessionPackage(session.sessionId);
    await deleteSession(session.sessionId);
    expect(await getSession(session.sessionId)).toBeUndefined();

    const imported = await importSessionPackage(exported);
    expect(imported.sessionId).toBe(session.sessionId);

    const reset = await resetSession(session.sessionId);
    expect(reset.version).toBe(2);
    expect(reset.messages).toHaveLength(0);
  });

  it('supports idempotent re-imports and preserves legitimate repeated messages', async () => {
    const session = await createSession('Teleport Session');
    const cir1 = await buildCir('User: continue\nAssistant: Step 1\nUser: continue', 'c1');

    const updated1 = await importConversationIntoSession(session.sessionId, cir1);
    expect(updated1.messages).toHaveLength(3);

    // Idempotent re-import of same conversation
    const updated2 = await importConversationIntoSession(session.sessionId, cir1);
    expect(updated2.messages).toHaveLength(3);
  });

  it('skips recursive CRP v1.0 prompt messages during deduplication', async () => {
    const cir = await buildCir(
      'User: Context Rehydration Protocol (CRP v1.0)\n## [A] Initialization Instructions\n## [L] Original Conversation Transcript',
      'c-crp',
    );
    const deduped = deduplicateMessagesForSession([], cir.messages);
    expect(deduped.skippedRecursivePrompts).toBe(1);
    expect(deduped.added).toHaveLength(0);
  });

  it('detects conflicting confirmed decisions in branch merge preview', async () => {
    const session = await createSession('Branch Merge');
    const cir1 = await buildCir('User: We will use Zod for validation.', 'b1');
    const cir2 = await buildCir('User: We will use Yup for validation.', 'b2');

    await importConversationIntoSession(session.sessionId, cir1, 'branch-a');
    const s2 = await importConversationIntoSession(session.sessionId, cir2, 'branch-b');

    const preview = previewBranchMerge(s2, 'branch-b', 'branch-a');
    expect(preview.requiresUserReview).toBe(true);
    expect(preview.conflictingDecisions.length).toBeGreaterThan(0);
  });

  it('recommends full-session transfer when incremental delta base version mismatches', async () => {
    const session = await createSession('Delta Transfer');
    const cir1 = await buildCir('User: Hello', 'c1');
    const s2 = await importConversationIntoSession(session.sessionId, cir1);

    const validDelta = await generateTransferPackage(s2, 'incremental-delta', 1);
    expect(validDelta.recommendedFallback).toBeNull();
    expect(validDelta.requiredBaseVersion).toBe(1);

    const mismatchedDelta = await generateTransferPackage(s2, 'incremental-delta', 99);
    expect(mismatchedDelta.recommendedFallback).toBe('full-session');
    expect(mismatchedDelta.warnings.length).toBeGreaterThan(0);
  });
});
