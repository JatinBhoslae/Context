import { describe, expect, it } from 'vitest';
import { captureConversation } from '../../core/capture/captureEngine';
import { describeCaptureQuality } from '../../core/capture/captureQuality';
import { partitionReviewedText } from '../../core/capture/reviewedTurns';
import { runContextOSPipeline } from '../../core/compiler/pipelineOrchestrator';
import { planMessageExcerpts } from '../../core/compiler/messageExcerpts';
import { countLocalTokens } from '../../core/tokenization/tokenManager';
import { computeContentHash } from '../../core/integrity/contentHash';
import { compiledContextOutputSchema } from '../../schemas/compiler';
import type { CaptureInput } from '../../types/capture';

const budget = { destinationLimitTokens: 8192, reservedOutputTokens: 1024, overheadAllowanceTokens: 128 };
const first = 'I am preparing for a course examination. Prefer one topic at a time.';
const last = 'Final status: numerical practice completed. Next stage: complete the postponed topic named Quartz Trees.';
// Synthetic reconstruction of the real capture shape: one long line, mixed speakers,
// repeated educational material and a continuation cue near the end. No personal data.
const flattened = `${first} ${'Training Error and Generalization Error. Explain this example. Four students failed. Go to the next heading. '.repeat(2400)} ${last}`;
const selected: CaptureInput = { rawContent: flattened, captureMethod: 'user-selection' };

function captured(input: CaptureInput) {
  const result = captureConversation(input);
  if (!result.ok) throw new Error(result.error.message);
  return result.conversation;
}

describe('Real-world continuity corrections', () => {
  it('recognizes explicit copied speaker labels and preserves fenced content', () => {
    const result = captured({ rawContent: 'You said:\nExplain a concept.\nChatGPT said:\n```text\nUser: literal sample\n```\nDone.', captureMethod: 'user-selection' });
    expect(result.messages.map((message) => message.role)).toEqual(['user', 'assistant']);
    expect(result.messages[1]?.content).toContain('User: literal sample');
    expect(result.completeness.completenessVerified).toBe(false);
  });

  it('recognizes bold copied speaker labels without guessing roles', () => {
    const result = captured({ rawContent: '**You said:** Hello.\n**ChatGPT said:** Hello back.', captureMethod: 'user-selection' });
    expect(result.messages.map((message) => message.role)).toEqual(['user', 'assistant']);
  });

  it('retains exact unattributed gaps and source text for explicit speaker review', () => {
    const rawContent = 'ask 😀 answer unknown';
    const reviewedTurns = [{ startOffset: 0, endOffset: 6, role: 'user' as const }, { startOffset: 7, endOffset: 13, role: 'assistant' as const }];
    expect(partitionReviewedText(rawContent, reviewedTurns).map((segment) => segment.content).join('')).toBe(rawContent);
    const result = captured({ rawContent, reviewedTurns, captureMethod: 'user-selection' });
    expect(result.messages.map((message) => message.role)).toEqual(['user', 'assistant', 'unknown']);
    expect(result.messages[0]?.content).toBe('ask 😀');
    expect(result.rawSource).toBe(rawContent);
    expect(result.completeness.completenessVerified).toBe(false);
    expect(describeCaptureQuality(result).join(' ')).toContain('1 unattributed');
  });

  it('rejects overlapping, out-of-range and split-surrogate labels', () => {
    const rawContent = 'ab😀cd';
    const role = 'user' as const;
    for (const reviewedTurns of [
      [{ startOffset: 0, endOffset: 4, role }, { startOffset: 2, endOffset: 6, role }],
      [{ startOffset: 0, endOffset: 7, role }],
      [{ startOffset: 0, endOffset: 3, role }],
    ]) {
      expect(captureConversation({ rawContent, reviewedTurns, captureMethod: 'user-selection' }).ok).toBe(false);
    }
  });

  it('never turns reviewed selection into a verified provider export', () => {
    const rawContent = 'An explicitly labeled excerpt.';
    const reviewedTurns = [{ startOffset: 0, endOffset: rawContent.length, role: 'assistant' as const }];
    const result = captured({ rawContent, reviewedTurns, captureMethod: 'user-selection', conversationId: 'unverified', preferredAdapterId: 'chatgpt-export' });
    expect(result.platform).toBe('pasted-text');
    expect(result.conversationId).toBeNull();
    expect(result.completeness.completenessVerified).toBe(false);
    expect(captureConversation({ rawContent, reviewedTurns, captureMethod: 'text-paste' }).ok).toBe(false);
  });

  it('does not manufacture decisions, constraints, tasks or errors from flattened unknown text', async () => {
    const result = await runContextOSPipeline({ rawContent: 'I prefer tables. We must use React. The goal is a course. Training error. Restarting did not work. What is a tree?', captureMethod: 'user-selection' });
    expect(result.cir.messages[0]?.role).toBe('unknown');
    expect(result.dna.requirements).toEqual([]);
    expect(result.dna.objectives).toEqual([]);
    expect(result.dna.unresolvedQuestions).toEqual([]);
    expect(result.dna.decisionLedger).toEqual([]);
    expect(result.dna.technicalIndex.items).toEqual([]);
    expect(result.behavior.negativeMemory.records).toEqual([]);
    expect(result.sessionState.checkpoint.suggestedContinuationPoint).toContain('Speaker attribution unavailable');
  });

  it('distinguishes academic error terms from actual runtime failures and Go commands', async () => {
    const result = await runContextOSPipeline({ rawContent: 'User: Explain training error and prediction error. Four students failed. Go to the next heading.\nAssistant: These errors measure model performance.\nUser: TypeError: Cannot read properties of undefined.\nUser: Build failed.\nUser: The command is `go test ./...`.' });
    const errors = result.dna.technicalIndex.items.filter((item) => item.category === 'error-message').map((item) => item.value);
    expect(errors).toEqual(['TypeError: Cannot read properties of undefined.', 'Build failed.']);
    expect(result.dna.technicalIndex.languages).toContain('Go');
    const study = await runContextOSPipeline({ rawContent: 'User: Go to the next heading. Explain generalization error.' });
    expect(study.dna.technicalIndex.languages).not.toContain('Go');
    expect(study.dna.technicalIndex.commands).toEqual([]);
  });

  it('keeps historical questions unverified instead of treating them as pending tasks', async () => {
    const result = await runContextOSPipeline({ rawContent: 'User: I am preparing for an exam. What is a tree?\nAssistant: A tree is a graph. What is a leaf?\nUser: What should we study next?' });
    expect(result.dna.objectives[0]?.statement).toContain('preparing for an exam');
    expect(result.dna.unresolvedQuestions.map((question) => question.status)).toEqual(['unverified', 'open']);
    expect(result.sessionState.checkpoint.openQuestions).toEqual(['What should we study next?']);
  });

  it('fits an oversized unattributed selection into the actual 7,040-token budget with marked excerpts', async () => {
    const result = await runContextOSPipeline(selected, { ...budget, mode: 'focused-continuity', redactSecrets: true });
    expect(result.cir.messages).toHaveLength(1);
    expect(result.captured.rawSource).toBe(flattened);
    expect(result.cir.messages[0]?.versions[0]?.normalizedText).toBe(flattened);
    expect(result.compiled.partialMessageIds).toEqual(result.cir.messages.map((message) => message.id));
    expect(result.compiled.omittedMessageIds).toEqual([]);
    expect(result.finalPrompt).toContain('INCOMPLETE MESSAGE');
    expect(result.finalPrompt).toContain('Quartz Trees');
    expect(result.finalPrompt).toContain(first);
    expect(result.tokenReport.availablePromptBudgetTokens).toBe(7040);
    expect(result.tokenReport.oversized).toBe(false);
    expect(countLocalTokens(result.finalPrompt)).toBeLessThanOrEqual(7040);
    expect(result.compiled.contentIntegrityHash).toBe(await computeContentHash(result.finalPrompt));
    expect(compiledContextOutputSchema.safeParse(result.compiled).success).toBe(true);
  });

  it('does not silently truncate Full Continuity for the same selection', async () => {
    const result = await runContextOSPipeline(selected, { ...budget, mode: 'full-continuity' });
    expect(result.compiled.partialMessageIds).toEqual([]);
    expect(result.finalPrompt).toContain(flattened);
    expect(result.tokenReport.oversized).toBe(true);
  });

  it('uses incomplete excerpts for a huge assistant turn but keeps the latest user request', async () => {
    const request = 'Explain the final recommendation.';
    const result = await runContextOSPipeline({ rawContent: `User: ${request}\nAssistant: ${'explanatory material '.repeat(15000)}${last}` }, { ...budget, mode: 'focused-continuity' });
    const user = result.cir.messages[0];
    const assistant = result.cir.messages[1];
    expect(result.compiled.partialMessageIds).toEqual([assistant?.id]);
    expect(result.compiled.mandatoryMessageIds).toContain(user?.id);
    expect(result.finalPrompt).toContain(request);
    expect(result.finalPrompt).toContain(last);
    expect(result.tokenReport.oversized).toBe(false);
  });

  it('keeps an oversized latest user request intact and gives relevant overflow guidance', async () => {
    const rawContent = 'User: ' + 'important request '.repeat(15000);
    const result = await runContextOSPipeline({ rawContent }, { ...budget, mode: 'focused-continuity' });
    expect(result.compiled.partialMessageIds).toEqual([]);
    expect(result.tokenReport.oversized).toBe(true);
    expect(result.tokenReport.budgetGuidance).toContain('Focused Continuity is already active');
  });

  it('partitions Unicode and prefilters recognized credentials before excerpt slicing', async () => {
    const secret = ['sk', '1234567890abcdef123456'].join('-');
    const text = `${'α😀 '.repeat(100)}API key: ${secret} ${'end '.repeat(100)}`;
    const result = await runContextOSPipeline({ rawContent: text, captureMethod: 'user-selection' });
    const message = result.cir.messages[0];
    if (!message) throw new Error('Fixture message missing');
    const full = planMessageExcerpts(message, false, 17);
    expect(full.chunks.map((chunk) => chunk.text).join('')).toBe(text);
    expect(full.chunks.every((chunk) => !/[\uD800-\uDBFF]$/u.test(chunk.text))).toBe(true);
    const filtered = planMessageExcerpts(message, true, 17);
    const combined = filtered.chunks.map((chunk) => chunk.text).join('');
    expect(combined).not.toContain(secret);
    expect(combined).toContain('[REDACTED_API_KEY]');
  });

  it('merges exact repeated requirement statements while retaining evidence references', async () => {
    const result = await runContextOSPipeline({ rawContent: 'User: We must keep data local.\nAssistant: Understood.\nUser: We must keep data local.' }, { includeEvidenceMarkers: true });
    expect(result.finalPrompt.match(/- Requirement: We must keep data local\./gu)).toHaveLength(1);
    for (const message of result.cir.messages.filter((item) => item.role === 'user')) {
      expect(result.finalPrompt).toContain(message.id);
    }
  });
});
