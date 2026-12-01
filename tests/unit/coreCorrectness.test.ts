import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { runContextOSPipeline } from '../../core/compiler/pipelineOrchestrator';
import { deduplicateMessagesForSession, getCanonicalMessageKey } from '../../core/delta/deltaEngine';
import { validateConversationIntegrity } from '../../core/integrity/integrityValidator';
import { getHistoricalStateBeforeMessage } from '../../core/session-state/conversationStateEngine';
import { generateTransferPackage, importConversationIntoSession, previewBranchMerge } from '../../core/session-state/sessionTeleportation';
import { createSession, sessionDb } from '../../core/storage/sessionStore';
import { computeContentHash } from '../../core/integrity/contentHash';
import { CHATGPT_BRANCHED_AND_ATTACHMENTS_EXPORT } from '../fixtures/conversationsFixture';
import type { Message } from '../../types/cir';

async function analyze(rawContent: string, conversationId?: string) {
  return runContextOSPipeline({ rawContent, conversationId });
}

function requireFirstMessage(messages: Message[]): Message {
  const message = messages[0];
  if (!message) throw new Error('Expected first message.');
  return message;
}

describe('Core correctness: identity, evidence and revisions', () => {
  beforeEach(async () => { await sessionDb.sessions.clear(); });

  it('associates explicitly identified transcripts and retains edits and reactivated revisions', async () => {
    const first = await analyze('User: We will use React.', 'explicit-source');
    const edited = await analyze('User: We will use Vue.', 'explicit-source');
    const original = requireFirstMessage(first.cir.messages);
    const changed = requireFirstMessage(edited.cir.messages);
    expect(original.id).toBe(changed.id);
    expect(original.activeVersionId).not.toBe(changed.activeVersionId);
    const session = await createSession('Revision fixture');
    const v1 = await importConversationIntoSession(session.sessionId, first.cir);
    const v2 = await importConversationIntoSession(session.sessionId, edited.cir);
    const updated = requireFirstMessage(v2.messages);
    expect(v2.messages).toHaveLength(1);
    expect(updated.id).toBe(original.id);
    expect(updated.activeVersionId).toBe(changed.activeVersionId);
    expect(updated.versions).toHaveLength(2);
    expect(v2.deltas.at(-1)?.updatedMessageIds).toEqual([original.id]);
    expect(v2.version).toBe(v1.version + 1);
    expect(v2.sourceConnections).toHaveLength(1);
    const reactivated = await importConversationIntoSession(session.sessionId, first.cir);
    expect(requireFirstMessage(reactivated.messages).activeVersionId).toBe(original.activeVersionId);
    expect(requireFirstMessage(reactivated.messages).versions).toHaveLength(2);
    expect(reactivated.version).toBe(v2.version + 1);
    const repeated = await importConversationIntoSession(session.sessionId, first.cir);
    expect(repeated).toEqual(reactivated);
  });

  it('uses canonical stored IDs even when a source revision has a different incoming CIR ID', async () => {
    const first = await analyze('User: Original payload.', 'stable-source');
    const edited = await analyze('User: Changed payload.', 'stable-source');
    const original = requireFirstMessage(first.cir.messages);
    const incoming = { ...requireFirstMessage(edited.cir.messages), id: 'different-import-id' };
    const result = deduplicateMessagesForSession([original], [incoming]);
    expect(result.added).toHaveLength(0);
    expect(result.updated).toHaveLength(1);
    expect(result.updated[0]?.id).toBe(original.id);
    expect(result.updated[0]?.activeVersionId).toBe(incoming.activeVersionId);
  });

  it('prevents delimiter-based source identity collisions', async () => {
    const result = await analyze('User: Hello.');
    const original = requireFirstMessage(result.cir.messages);
    const one = { ...original, sourceRef: { ...original.sourceRef, conversationId: 'a::b', messageId: 'c' } };
    const two = { ...original, sourceRef: { ...original.sourceRef, conversationId: 'a', messageId: 'b::c' } };
    expect(getCanonicalMessageKey(one)).not.toBe(getCanonicalMessageKey(two));
  });

  it('retains marker-like content and appended requests unless an exact trusted prompt was supplied', async () => {
    const text = 'Context Rehydration Protocol (CRP v1.0)\n## [A] Initialization Instructions\n## [L] Original Conversation Transcript';
    const result = await analyze(`User: ${text}`);
    const message = requireFirstMessage(result.cir.messages);
    const known = message.versions.find((version) => version.versionId === message.activeVersionId)?.normalizedText;
    if (!known) throw new Error('Expected prompt text.');
    expect(deduplicateMessagesForSession([], [message]).added).toHaveLength(1);
    expect(deduplicateMessagesForSession([], [message], [known]).skippedRecursivePrompts).toBe(1);
    const withRequest = await analyze(`User: ${text}\nContinue with a new task.`);
    expect(deduplicateMessagesForSession([], withRequest.cir.messages, [known]).added).toHaveLength(1);
  });

  it('gives distinct dimensions and source revisions distinct evidence identities', async () => {
    const result = await analyze('User: Please always use concise answers. We must not use a backend; offline is required.');
    const ids = [...result.dna.contextDna.preferences, ...result.dna.instructions, ...result.dna.requirements, ...result.dna.constraints, ...result.dna.contextDna.rejectedApproaches].map((record) => record.id);
    expect(ids.length).toBeGreaterThanOrEqual(4);
    expect(new Set(ids).size).toBe(ids.length);
    const version = requireFirstMessage(result.cir.messages).activeVersionId;
    expect(result.dna.requirements[0]?.evidence[0]?.sourceVersionId).toBe(version);
  });

  it('rejects missing active revisions and invalid parent references in integrity reports', async () => {
    const result = await analyze('User: Hello.\nAssistant: Hi.');
    const invalid = structuredClone(result.cir);
    const message = requireFirstMessage(invalid.messages);
    message.activeVersionId = 'nonexistent-version';
    message.parentMessageId = message.id;
    const report = await validateConversationIntegrity(invalid);
    expect(report.report.valid).toBe(false);
    expect(report.report.issues.map((issue) => issue.code)).toEqual(expect.arrayContaining(['MISSING_MESSAGE_VERSION', 'INVALID_PARENT_REFERENCE']));
  });

  it('keeps decision and task delta changes scoped to actual changes', async () => {
    const session = await createSession('Delta fixture');
    const first = await analyze('User: Here is our plan:\n1. Setup database\n2. Build API\nUser: We will use React.');
    const imported = await importConversationIntoSession(session.sessionId, first.cir);
    const next = await analyze('User: I completed step 1.\nUser: Switch to Vue.');
    const updated = await importConversationIntoSession(session.sessionId, next.cir);
    const task = imported.tasks.find((candidate) => candidate.title.includes('database'));
    if (!task) throw new Error('Expected original task.');
    expect(updated.tasks.find((candidate) => candidate.id === task.id)?.status).toBe('completed');
    expect(updated.deltas.at(-1)?.changedTaskIds).toContain(task.id);
    expect(new Set(updated.tasks.map((candidate) => candidate.id)).size).toBe(updated.tasks.length);
    const unrelated = await analyze('User: Thanks.');
    const after = await importConversationIntoSession(session.sessionId, unrelated.cir);
    expect(after.deltas.at(-1)?.supersededDecisionIds).toEqual([]);
    expect(after.deltas.at(-1)?.changedTaskIds).toEqual([]);
  });
});

describe('Core correctness: temporal evidence and conservative interpretation', () => {
  it('resolves earlier references using the historical state, not final task completion', async () => {
    const result = await analyze(['User: Our plan:\n1. Setup database\n2. Build API', 'User: Continue.', 'User: I completed step 1.', 'User: Next.'].join('\n'));
    const earlier = result.sessionState.referenceIndex.entries.find((entry) => entry.phrase.toLowerCase() === 'continue');
    expect(earlier?.candidates[0]?.label).toBe('Setup database');
    if (!earlier) throw new Error('Expected historical reference.');
    const history = getHistoricalStateBeforeMessage(result.cir, earlier.sourceMessageId);
    expect(history.state.activeTask?.title).toBe('Setup database');
    expect(result.sessionState.state.activeTask?.title).toBe('Build API');
  });

  it('does not leak future file and error references into earlier messages', async () => {
    const result = await analyze(['User: Update that file and fix the previous error.', 'Assistant: Check src/future.ts. TypeError: future failure.'].join('\n'));
    expect(result.sessionState.referenceIndex.entries.find((entry) => entry.phrase === 'that file')?.candidates).toEqual([]);
    expect(result.sessionState.referenceIndex.entries.find((entry) => entry.phrase === 'the previous error')?.candidates).toEqual([]);
  });

  it('attributes artifact references to the actual prior message', async () => {
    const result = await analyze('User: Check src/current.ts.\nUser: Update that file.');
    const reference = result.sessionState.referenceIndex.entries.find((entry) => entry.phrase === 'that file');
    expect(reference?.candidates[0]?.sourceMessageId).toBe(result.cir.messages[0]?.id);
    expect(reference?.candidates[0]?.label).toBe('src/current.ts');
  });

  it('does not confirm a previous proposal when the user explicitly picks a different option', async () => {
    const result = await analyze('Assistant: I recommend React.\nUser: Yes, use Vue.');
    expect(result.dna.decisionLedger.find((entry) => entry.proposedOption === 'React')?.status).toBe('proposed');
    expect(result.dna.decisionLedger.find((entry) => entry.proposedOption === 'Vue')?.status).toBe('confirmed');
  });

  it('preserves supersession timing and explicit switch rationale', async () => {
    const result = await analyze('User: We will use React.\nUser: Switch to Vue instead of React because the project uses Vue.');
    expect(result.dna.decisionLedger.find((entry) => entry.proposedOption === 'React')?.status).toBe('superseded');
    const vue = result.dna.decisionLedger.find((entry) => entry.proposedOption === 'Vue');
    expect(vue?.status).toBe('confirmed');
    expect(vue?.rationale).toContain('the project uses Vue');
    const superseded = result.sessionState.timeline.entries.find((entry) => entry.eventType === 'decision-superseded');
    expect(superseded?.messageOrderIndex).toBe(1);
  });

  it('does not invent task completion events or accept code as an instruction', async () => {
    const result = await analyze(['User: Our plan:\n1. Setup database\n2. Build API', 'Assistant: I have completed the deployment pipeline.', 'User: I completed the unrelated payment module.', 'User: ~~~text\nWe will use FakeFramework.\n~~~'].join('\n'));
    expect(result.sessionState.state.completedTasks).toHaveLength(0);
    expect(result.sessionState.state.pendingTasks.some((task) => task.status === 'claimed-complete-by-assistant')).toBe(false);
    expect(result.sessionState.timeline.entries.some((entry) => entry.eventType === 'task-completed')).toBe(false);
    expect(result.dna.decisionLedger.some((entry) => entry.proposedOption.includes('FakeFramework'))).toBe(false);
  });

  it('renders available attachments and branch metadata, preserving final integrity', async () => {
    const result = await runContextOSPipeline({ rawContent: CHATGPT_BRANCHED_AND_ATTACHMENTS_EXPORT, filename: 'conversations.json' });
    const attachment = result.cir.messages.flatMap((message) => message.versions.flatMap((version) => version.attachments))[0];
    if (!attachment) throw new Error('Expected fixture attachment.');
    expect(result.finalPrompt).toContain(attachment.id);
    expect(result.finalPrompt).toContain('Source metadata (captured references');
    expect(result.compiled.contentIntegrityHash).toBe(await computeContentHash(result.finalPrompt));
  });

  it('previews cross-branch differences without treating unrelated branch records as merge conflicts', async () => {
    const session = await createSession('Branch fixture');
    const first = await analyze('User: We will use React.', 'branch-source-a');
    const second = await analyze('User: We will use Vue.', 'branch-source-b');
    await importConversationIntoSession(session.sessionId, first.cir, 'a');
    const imported = await importConversationIntoSession(session.sessionId, second.cir, 'b');
    const preview = previewBranchMerge(imported, 'a', 'b');
    expect(preview.conflictingDecisions[0]?.sourceDecision.selectedOption).toBe('React');
    expect(preview.conflictingDecisions[0]?.targetDecision.selectedOption).toBe('Vue');
    expect(preview.requiresUserReview).toBe(true);
    const sameBranch = previewBranchMerge(imported, 'a', 'a');
    expect(sameBranch.conflictingDecisions).toEqual([]);
    expect(sameBranch.requiresUserReview).toBe(true);
  });

  it('includes real task status in checkpoint transfer while preserving transcript omission', async () => {
    const session = await createSession('Checkpoint fixture');
    const result = await analyze('User: Our plan:\n1. Setup database\n2. Build API\nUser: I completed step 1.');
    const updated = await importConversationIntoSession(session.sessionId, result.cir);
    const transfer = await generateTransferPackage(updated, 'checkpoint');
    expect(transfer.prompt).toContain('Task [completed]: Setup database');
    expect(transfer.prompt).toContain('Task [active]: Build API');
    expect(transfer.compilation?.includedSections).not.toContain('L');
  });
});
