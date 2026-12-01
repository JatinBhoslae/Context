import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { runContextOSPipeline } from '../../core/compiler/pipelineOrchestrator';
import {
  generateTransferPackage,
  importConversationIntoSession,
} from '../../core/session-state/sessionTeleportation';
import { computeContentHash } from '../../core/integrity/contentHash';
import { countLocalTokens } from '../../core/tokenization/tokenManager';
import { createSession, deleteSession, getSession } from '../../core/storage/sessionStore';

describe('Section 35 — End-to-End Multi-Session Acceptance Scenario', () => {
  it('preserves all 7 messages, decisions, switches, preferences, deferred tasks, and working state across 3 source conversations', async () => {
    const session = await createSession('Web App Project');

    // 1. Initial conversation (3 messages)
    const conv1 = await runContextOSPipeline({
      rawContent: [
        'User: We are building a web application. We will use React and PostgreSQL.',
        'Assistant: Understood. React and PostgreSQL.',
        'User: Always explain step by step and do not change unrelated code. Here is our plan:\n1. Setup database\n2. Build authentication\n3. Deploy to production',
      ].join('\n'),
    });
    const s1 = await importConversationIntoSession(session.sessionId, conv1.cir, 'main');
    expect(s1.messages).toHaveLength(3);

    // 2. Subsequent conversation (3 messages): switch React -> Vue, complete database, defer deployment
    const conv2 = await runContextOSPipeline({
      rawContent: [
        'User: Actually, we switched to Vue.',
        'Assistant: Switched frontend framework to Vue.',
        'User: I completed the database task. Skip deployment for now.',
      ].join('\n'),
    });
    const s2 = await importConversationIntoSession(session.sessionId, conv2.cir, 'main');
    expect(s2.messages).toHaveLength(6);

    // 3. Third conversation (1 message): fix auth & generate full-session transfer
    const conv3 = await runContextOSPipeline({
      rawContent: 'User: Authentication is fixed and verified.',
    });
    const s3 = await importConversationIntoSession(session.sessionId, conv3.cir, 'main');

    expect(s3.version).toBeGreaterThan(s1.version);
    expect(s3.messages).toHaveLength(7);
    expect(s3.messages.map((m) => m.orderIndex)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(s3.sourceConnections).toHaveLength(3);

    const vueDecision = s3.decisions.find(
      (d) =>
        d.status === 'confirmed' &&
        (d.selectedOption ?? d.proposedOption).toLowerCase().includes('vue'),
    );
    expect(vueDecision).toBeDefined();

    const pgDecision = s3.decisions.find(
      (d) =>
        d.status === 'confirmed' &&
        (d.selectedOption ?? d.proposedOption).toLowerCase().includes('postgresql'),
    );
    expect(pgDecision).toBeDefined();

    const reactDecision = s3.decisions.find((d) =>
      (d.selectedOption ?? d.proposedOption).toLowerCase().includes('react'),
    );
    expect(reactDecision?.status).toBe('superseded');

    const dbTask = s3.tasks.find(
      (t) => t.status === 'completed' && t.title.toLowerCase().includes('database'),
    );
    expect(dbTask).toBeDefined();

    const deployTask = s3.tasks.find(
      (t) => t.status === 'deferred' && t.title.toLowerCase().includes('deploy'),
    );
    expect(deployTask).toBeDefined();

    expect(s3.checkpoints).toHaveLength(3);
    expect(s3.versionHistory).toHaveLength(4);
    expect(s3.version).toBe(s2.version + 1);
    expect(new Set(s3.messages.map((message) => message.id)).size).toBe(7);
    expect(await getSession(s3.sessionId)).toEqual(s3);

    const transfer = await generateTransferPackage(s3, 'full-session');
    expect(transfer.prompt).toContain('CRP v1.0');
    expect(transfer.prompt).toContain('Vue');
    expect(transfer.prompt).toContain('PostgreSQL');
    expect(transfer.prompt).toContain('Authentication is fixed and verified.');

    expect(transfer.compilation?.contentIntegrityHash).toBe(await computeContentHash(transfer.prompt));
    expect(transfer.compilation?.tokenEstimate).toBe(countLocalTokens(transfer.prompt));
    expect(transfer.compilation?.includedMessageIds).toEqual(s3.messages.map((message) => message.id));
    expect(await importConversationIntoSession(s3.sessionId, conv3.cir)).toEqual(s3);

    await deleteSession(s3.sessionId);
  });
});
