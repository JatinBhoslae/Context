import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { parseStructuredClipboard } from '../../core/capture/structuredClipboard';
import { readConversationFile } from '../../utils/fileImport';
import { captureConversation } from '../../core/capture/captureEngine';
import { runContextOSPipeline, type PipelineStage } from '../../core/compiler/pipelineOrchestrator';
import { computeContentHash } from '../../core/integrity/contentHash';
import { countLocalTokens } from '../../core/tokenization/tokenManager';
import { createSession, rememberCopiedTransfer, sessionDb } from '../../core/storage/sessionStore';
import { generateTransferPackage, importConversationIntoSession } from '../../core/session-state/sessionTeleportation';
import { applyPortableEnvelope, portableFingerprint, preparePortableTransfer } from '../../core/protocol/crp2';
import type { PlatformId } from '../../types/capture';

const roleHtml = '<section data-contextos-role="user"><p>Use Vue.</p></section><section data-message-author-role="assistant"><p>Confirmed.</p><pre><code class="language-ts">const x = 1;\n  console.log(x);</code></pre></section>';

async function importSynthetic(platform: PlatformId, conversationId: string, turns: Array<{ role: 'user' | 'assistant'; content: string }>) {
  return runContextOSPipeline({ rawContent: JSON.stringify({ platform, conversationId, messages: turns.map((turn, index) => ({
    id: `turn-${String(index)}`, parentMessageId: index === 0 ? null : `turn-${String(index - 1)}`, ...turn,
  })) }) });
}

describe('Reviewed rich clipboard', () => {
  it('preserves explicit speaker boundaries and code, never claims provider provenance or completeness', async () => {
    const parsed = parseStructuredClipboard(roleHtml);
    expect(parsed.turns.map((turn) => turn.role)).toEqual(['user', 'assistant']);
    expect(parsed.turns[1]?.content).toContain('```ts\nconst x = 1;\n  console.log(x);\n```');
    const compiled = await runContextOSPipeline(parsed.source);
    expect(compiled.captured.platform).toBe('generic-json');
    expect(compiled.captured.completeness.captureMethod).toBe('html-conversion');
    expect(compiled.captured.completeness.sourceType).toBe('html-fragment');
    expect(compiled.captured.completeness.completenessVerified).toBe(false);
    expect(compiled.cir.messages.map((message) => message.role)).toEqual(['user', 'assistant']);
    expect(compiled.finalPrompt).toContain('const x = 1;');
  });

  it('omits recognized hidden/internal nodes, executable elements, media and link targets', () => {
    const draft = parseStructuredClipboard('<div hidden data-contextos-role="system">HIDDEN_TEST</div><div data-contextos-role="user"><script>INTERNAL_TEST</script><p>Visible question</p><img src="https://invalid.example/private.png"><span style="display:none">HIDDEN_STYLE</span><a href="https://invalid.example/private">Visible link</a></div><div data-contextos-role="assistant">Visible answer</div>');
    expect(draft.source.rawContent).toContain('Visible question');
    expect(draft.source.rawContent).toContain('Visible link');
    for (const value of ['HIDDEN_TEST', 'INTERNAL_TEST', 'HIDDEN_STYLE', 'invalid.example']) expect(draft.source.rawContent).not.toContain(value);
    expect(draft.notices.join(' ')).toContain('Media elements were omitted');
  });

  it('rejects unattributed surroundings, nested markers, unsupported roles and conflicting markers', () => {
    for (const html of [
      'Unmarked conversation', `${roleHtml}<p>Outside message</p>`,
      '<div data-contextos-role="user">A<div data-contextos-role="assistant">B</div></div>',
      `${roleHtml}<div data-contextos-role="system">Internal</div>`,
      '<div data-contextos-role="user" data-message-author-role="assistant">A</div><div data-contextos-role="assistant">B</div>',
    ]) expect(() => parseStructuredClipboard(html)).toThrow();
  });

  it('imports an explicitly role-marked local HTML file without attaching its contents to a page', async () => {
    const source = await readConversationFile(new File([roleHtml], 'conversation.html', { type: 'text/html' }));
    const captured = captureConversation(source);
    if (!captured.ok) throw new Error(captured.error.message);
    expect(captured.conversation.sourceFilename).toBe('conversation.html');
    expect(captured.conversation.messages.map((message) => message.role)).toEqual(['user', 'assistant']);
    expect(captured.conversation.completeness.completenessVerified).toBe(false);
  });

  it('rejects edited rich fragments that claim provider identity or include executable HTML payloads', () => {
    const draft = parseStructuredClipboard(roleHtml);
    const spoofed = { ...draft.source, rawContent: JSON.stringify({ title: 'Reviewed rich clipboard fragment', platform: 'chatgpt', messages: draft.turns }) };
    expect(captureConversation(spoofed).ok).toBe(false);
    const unsafe = { ...draft.source, rawContent: JSON.stringify({ title: 'Reviewed rich clipboard fragment', messages: [{ role: 'user', html: '<img src="https://invalid.example">' }, { role: 'assistant', content: 'Reply' }] }) };
    expect(captureConversation(unsafe).ok).toBe(false);
  });
});

describe('Synthetic development migration — not external model evaluation', () => {
  beforeEach(async () => { await sessionDb.sessions.clear(); await sessionDb.knownTransfers.clear(); });

  it('retains confirmed decisions, failed attempts, code and task progress through three source migrations without recursive packages', async () => {
    const created = await createSession('Synthetic developer validation');
    const first = await importSynthetic('chatgpt', 'source-dev', [
      { role: 'user', content: 'We will use React and PostgreSQL.' },
      { role: 'user', content: 'Here is our plan:\n1. Setup database\n2. Build authentication\n3. Deploy to production' },
      { role: 'user', content: 'Please always use concise answers. Never change unrelated code.' },
      { role: 'assistant', content: 'Use src/auth.ts:\n```ts\nexport function verifySession() { return true; }\n```' },
    ]);
    let session = await importConversationIntoSession(created.sessionId, first.cir);
    const copied: string[] = [];
    const changes = [
      { platform: 'gemini' as const, content: 'I completed step 1. Skip deployment for now.' },
      { platform: 'claude' as const, content: 'Switch to Vue instead of React because the project uses Vue. The previous authentication fix did not work.' },
      { platform: 'chatgpt' as const, content: 'Continue.' },
    ];
    for (const [index, change] of changes.entries()) {
      const transfer = await generateTransferPackage(session, 'full-session', undefined, { redactSecrets: true });
      expect(transfer.compilation?.oversized).toBe(false);
      await rememberCopiedTransfer(session, transfer.prompt);
      copied.push(transfer.prompt);
      const incoming = await importSynthetic(change.platform, `migration-${String(index)}`, [
        { role: 'user', content: transfer.prompt }, { role: 'assistant', content: 'Ready.' }, { role: 'user', content: change.content },
      ]);
      const updated = await importConversationIntoSession(session.sessionId, incoming.cir, 'main', true);
      expect(updated.messages).toHaveLength(session.messages.length + 2);
      expect(await importConversationIntoSession(session.sessionId, incoming.cir, 'main', true)).toEqual(updated);
      session = updated;
    }
    expect(session.messages).toHaveLength(10);
    expect(session.sourceConnections).toHaveLength(4);
    expect(session.decisions.find((decision) => decision.proposedOption === 'Vue')?.status).toBe('confirmed');
    expect(session.decisions.find((decision) => decision.proposedOption === 'React')?.status).toBe('superseded');
    expect(session.tasks.find((task) => task.title === 'Setup database')?.status).toBe('completed');
    expect(session.tasks.find((task) => task.title === 'Deploy to production')?.status).toBe('deferred');
    expect(session.negativeMemory.some((record) => record.status === 'failed')).toBe(true);
    expect(session.messages.every((message) => message.versions.every((version) => !copied.includes(version.normalizedText)))).toBe(true);
    const final = await generateTransferPackage(session, 'full-session');
    expect(final.prompt).toContain('verifySession');
    expect(final.prompt).toContain('src/auth.ts');
    expect(final.prompt).toContain('Vue');
    expect(final.compilation?.contentIntegrityHash).toBe(await computeContentHash(final.prompt));
  });

  it('reconstructs successive CRP2 deltas across two observed versions and rejects the stale base', async () => {
    const created = await createSession('Portable migration');
    let session = await importConversationIntoSession(created.sessionId, (await importSynthetic('chatgpt', 'p1', [{ role: 'user', content: 'We will use React.' }])).cir);
    const initial = await preparePortableTransfer(session);
    let portable = await applyPortableEnvelope(initial.envelope);
    const stale = portable;
    for (const [index, content] of ['Switch to Vue instead of React.', 'We must remain offline.'].entries()) {
      const previous = session;
      session = await importConversationIntoSession(session.sessionId, (await importSynthetic('gemini', `p${String(index + 2)}`, [{ role: 'user', content }])).cir);
      const delta = await preparePortableTransfer(session, { baseVersion: previous.version, baseFingerprint: await portableFingerprint(portable) });
      if (index > 0) await expect(applyPortableEnvelope(delta.envelope, stale)).rejects.toThrow('Incompatible portable base');
      portable = await applyPortableEnvelope(delta.envelope, portable);
      expect(await portableFingerprint(portable)).toBe(delta.envelope.targetFingerprint);
    }
    expect(await portableFingerprint(portable)).toBe((await preparePortableTransfer(session)).envelope.targetFingerprint);
  });
});

it('reports all local pipeline timings and exact candidate measurements without changing prompt output', async () => {
  const source = { rawContent: 'User: We must remain offline.\nAssistant: Understood.\nUser: Continue.' };
  const stages: PipelineStage[] = [];
  let candidateCount = 0;
  const options = { mode: 'focused-continuity' as const, redactSecrets: true };
  const observed = await runContextOSPipeline(source, options, { onStage: (stage, elapsed) => { stages.push(stage); expect(elapsed).toBeGreaterThanOrEqual(0); }, onCandidateMeasured: () => { candidateCount += 1; } });
  const ordinary = await runContextOSPipeline(source, options);
  expect(stages).toEqual(['capture', 'normalization', 'integrity', 'dna', 'behavior', 'state', 'compilation', 'finalization']);
  expect(candidateCount).toBeGreaterThan(0);
  expect(observed.finalPrompt).toBe(ordinary.finalPrompt);
  expect(countLocalTokens(observed.finalPrompt)).toBe(observed.tokenReport.estimatedTokenCount);
});
