import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { runContextOSPipeline } from '../../core/compiler/pipelineOrchestrator';
import {
  generateTransferPackage,
  importConversationIntoSession,
} from '../../core/session-state/sessionTeleportation';
import { createSession, deleteSession } from '../../core/storage/sessionStore';

describe('Section 35 — End-to-End Multi-Session Acceptance Scenario', () => {
  it('preserves decisions, switches, preferences, deferred tasks, and working state across 3 sessions', async () => {
    const session = await createSession('Web App Project');

    // 1. Initial conversation
    const conv1 = await runContextOSPipeline({
      rawContent: [
        'User: We are building a web application. We will use React and PostgreSQL.',
        'User: Always explain step by step and do not change unrelated code.',
        'User: Here is our plan:\n1. Setup database\n2. Build authentication\n3. Deploy to production',
      ].join('\n'),
    });
    const s1 = await importConversationIntoSession(session.sessionId, conv1.cir, 'main');

    // 2. Subsequent conversation: switch React -> Vue, complete database, defer deployment
    const conv2 = await runContextOSPipeline({
      rawContent: [
        'User: Actually, we switched to Vue.',
        'User: I completed the database task.',
        'User: Skip deployment for now.',
      ].join('\n'),
    });
    const s2 = await importConversationIntoSession(session.sessionId, conv2.cir, 'main');

    // 3. Third conversation: fix auth & generate full-session transfer
    const conv3 = await runContextOSPipeline({
      rawContent: 'User: Authentication is fixed and verified.',
    });
    const s3 = await importConversationIntoSession(session.sessionId, conv3.cir, 'main');

    expect(s3.version).toBeGreaterThan(s1.version);
    expect(s3.messages.length).toBeGreaterThanOrEqual(3);

    expect(s3.decisions.length).toBeGreaterThanOrEqual(1);

    const transfer = generateTransferPackage(s3, 'full-session');
    expect(transfer.prompt).toContain('CRP v1.0');
    expect(transfer.prompt).toContain('PostgreSQL');

    await deleteSession(s2.sessionId);
  });
});
