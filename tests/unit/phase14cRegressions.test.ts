import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { runContextOSPipeline } from '../../core/compiler/pipelineOrchestrator';
import {
  generateTransferPackage,
  importConversationIntoSession,
} from '../../core/session-state/sessionTeleportation';
import { createSession, deleteSession } from '../../core/storage/sessionStore';

describe('Phase 14C — Session Teleportation & Delta Regression Tests', () => {
  it('produces real CRP v1.0 payloads for full-session, incremental-delta, and checkpoint transfers', async () => {
    const session = await createSession('Teleport Test Session');
    const conv1 = await runContextOSPipeline({
      rawContent: 'User: We will use TypeScript.\nAssistant: Confirmed.',
    });
    const s1 = await importConversationIntoSession(session.sessionId, conv1.cir);

    const fullTransfer = await generateTransferPackage(s1, 'full-session');
    expect(fullTransfer.prompt).toContain('CRP v1.0');
    expect(fullTransfer.prompt).toContain('We will use TypeScript.');

    const checkpointTransfer = await generateTransferPackage(s1, 'checkpoint');
    expect(checkpointTransfer.prompt).toContain('CRP v1.0');
    expect(checkpointTransfer.prompt).toContain('Decision Ledger');
    expect(checkpointTransfer.compilation?.includedSections).toEqual([
      'A',
      'B',
      'C',
      'F',
      'G',
      'H',
      'I',
      'M',
      'N',
    ]);
    expect(checkpointTransfer.prompt).not.toContain('## [L]');
    expect(fullTransfer.compilation?.contentIntegrityHash).toMatch(/^[a-f0-9]{64}$/);
    expect(fullTransfer.compilation?.tokenEstimate).toBeGreaterThan(0);

    const deltaTransfer = await generateTransferPackage(s1, 'incremental-delta', 1);
    expect(deltaTransfer.prompt).toContain('CRP v1.0');
    expect(deltaTransfer.prompt).toContain('We will use TypeScript.');

    await deleteSession(session.sessionId);
  });

  it('is idempotent on repeated import of the exact same conversation', async () => {
    const session = await createSession('Idempotent Session');
    const conv = await runContextOSPipeline({
      rawContent: 'User: Hello world.\nAssistant: Hi there.',
    });

    const s1 = await importConversationIntoSession(session.sessionId, conv.cir);
    const s2 = await importConversationIntoSession(session.sessionId, conv.cir);

    expect(s2.version).toBe(s1.version);
    expect(s2.messages).toHaveLength(s1.messages.length);
    await deleteSession(session.sessionId);
  });

  it('does not mark an unrelated task complete when completion statement has no matching task', async () => {
    const result = await runContextOSPipeline({
      rawContent: [
        'User: Here is our plan:\n1. Setup database\n2. Build API',
        'User: I completed the deployment pipeline.',
      ].join('\n'),
    });

    expect(result.sessionState.state.completedTasks).toHaveLength(0);
    expect(result.sessionState.state.pendingTasks).toHaveLength(2);
  });
});
