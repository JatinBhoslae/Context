import { describe, expect, it } from 'vitest';
import { analyzeBehaviorAndNegativeMemory } from '../../core/behavior/behaviorEngine';
import { captureConversation } from '../../core/capture/captureEngine';
import { extractContextDNA } from '../../core/context-dna/contextDnaEngine';
import { convertCapturedConversationToCIR } from '../../core/normalization/cirBuilder';
import { buildSessionStateAndCheckpoint } from '../../core/session-state/sessionStateEngine';
import { sessionStateResultSchema } from '../../schemas/sessionState';

async function analyzeTranscript(transcript: string) {
  const captured = captureConversation({ rawContent: transcript });
  if (!captured.ok) {
    throw new Error('Failed to capture transcript');
  }
  const cir = await convertCapturedConversationToCIR(captured.conversation);
  const dna = extractContextDNA(cir);
  const behavior = analyzeBehaviorAndNegativeMemory(cir);
  return buildSessionStateAndCheckpoint(cir, dna, behavior.negativeMemory);
}

describe('Conversation State, Timeline & Reference Resolver', () => {
  it('tracks ordered study plans, completed tasks, and deferred tasks', async () => {
    const transcript = [
      'User: Our study plan:\n1. Learn TypeScript generics\n2. Learn Zod schemas\n3. Learn Playwright E2E',
      'User: I completed step 1.',
      'User: Let us defer step 3 for now.',
    ].join('\n');

    const result = await analyzeTranscript(transcript);

    expect(sessionStateResultSchema.safeParse(result).success).toBe(true);
    expect(result.state.completedTasks).toHaveLength(1);
    expect(result.state.deferredTasks).toHaveLength(1);
    expect(result.state.activeTask?.title).toContain('Zod schemas');
  });

  it('distinguishes assistant-claimed completion from user-verified completion', async () => {
    const transcript = [
      'User: Tasks:\n1. Fix auth bug',
      'Assistant: I have completed the auth bug fix!',
    ].join('\n');

    const result = await analyzeTranscript(transcript);

    expect(result.state.completedTasks).toHaveLength(0);
    expect(
      result.state.pendingTasks.some((t) => t.status === 'claimed-complete-by-assistant'),
    ).toBe(true);
  });

  it('preserves message order in timeline without inventing timestamps', async () => {
    const transcript = ['User: We will use Zod.', 'User: We switched to Valibot.'].join('\n');

    const result = await analyzeTranscript(transcript);

    expect(result.timeline.entries.length).toBeGreaterThanOrEqual(2);
    expect(result.timeline.entries[0]?.timestamp).toBeNull();
  });

  it('resolves conversational follow-up phrases and marks ambiguous references', async () => {
    const transcript = [
      'User: Check src/a.ts and src/b.ts.',
      'User: Update that file and continue.',
    ].join('\n');

    const result = await analyzeTranscript(transcript);
    const fileRef = result.referenceIndex.entries.find(
      (e) => e.phrase.toLowerCase() === 'that file',
    );

    expect(fileRef).toBeDefined();
    expect(fileRef?.candidates.length).toBe(2);
    expect(fileRef?.ambiguous).toBe(true);
  });
});
