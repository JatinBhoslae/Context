import { describe, expect, it } from 'vitest';
import { analyzeBehaviorAndNegativeMemory } from '../../core/behavior/behaviorEngine';
import { captureConversation } from '../../core/capture/captureEngine';
import { convertCapturedConversationToCIR } from '../../core/normalization/cirBuilder';
import { behavioralAnalysisResultSchema } from '../../schemas/behavior';

async function buildCir(transcript: string) {
  const captured = captureConversation({ rawContent: transcript });
  if (!captured.ok) {
    throw new Error('Failed to capture transcript');
  }
  return convertCapturedConversationToCIR(captured.conversation);
}

describe('Behavioral Fingerprinting & Negative Memory Engine', () => {
  it('distinguishes one-time requests from repeated preferences', async () => {
    const transcript = [
      'User: Please put this in a table.',
      'Assistant: Here is the table.',
      'User: Be concise.',
      'Assistant: Short answer.',
      'User: Be concise again.',
    ].join('\n');

    const cir = await buildCir(transcript);
    const result = analyzeBehaviorAndNegativeMemory(cir);

    expect(behavioralAnalysisResultSchema.safeParse(result).success).toBe(true);
    const tablePref = result.fingerprint.preferences.find((p) => p.dimension === 'tables');
    const concisePref = result.fingerprint.preferences.find(
      (p) => p.dimension === 'response-length' && p.value === 'concise',
    );

    expect(tablePref?.scope).toBe('conversation-specific');
    expect(concisePref?.scope).toBe('reusable-candidate');
    expect(concisePref?.frequency).toBe(2);
  });

  it('detects reversed preferences and records preference conflicts', async () => {
    const transcript = [
      'User: Always use concise responses.',
      'Assistant: Got it.',
      'User: Actually, give me a detailed explanation.',
    ].join('\n');

    const cir = await buildCir(transcript);
    const result = analyzeBehaviorAndNegativeMemory(cir);

    expect(result.fingerprint.conflicts).toHaveLength(1);
    expect(result.fingerprint.conflicts[0]?.dimension).toBe('response-length');
    expect(result.fingerprint.conflicts[0]?.uncertain).toBe(true);
  });

  it('distinguishes rejected approaches from postponed items and unsuccessful fixes', async () => {
    const transcript = [
      'User: Avoid using Redux here.',
      'User: Let us skip dark mode for now.',
      'User: Restarting the worker did not work.',
    ].join('\n');

    const cir = await buildCir(transcript);
    const result = analyzeBehaviorAndNegativeMemory(cir);

    expect(result.negativeMemory.records.some((r) => r.status === 'rejected')).toBe(true);
    expect(result.negativeMemory.records.some((r) => r.status === 'postponed')).toBe(true);
    expect(result.negativeMemory.records.some((r) => r.status === 'failed')).toBe(true);
  });

  it('does not assume silence means approval in ResponseStyleBlueprint', async () => {
    const transcript = [
      'User: Explain closures.',
      'Assistant: A closure captures its lexical scope.',
      'User: Next, explain promises.',
      'Assistant: A promise represents an async value.',
      'User: Yes, that is great.',
    ].join('\n');

    const cir = await buildCir(transcript);
    const result = analyzeBehaviorAndNegativeMemory(cir);

    expect(result.styleBlueprint.representativePairs).toHaveLength(2);
    expect(result.styleBlueprint.acceptedExamples).toHaveLength(1);
    expect(result.styleBlueprint.acceptedExamples[0]?.assistantText).toContain('promise');
  });

  it('respects user privacy exclusion for behavioral context', async () => {
    const cir = await buildCir('User: Be concise.\nAssistant: Ok.');
    const result = analyzeBehaviorAndNegativeMemory(cir, { excludeBehavioralContext: true });

    expect(result.excludedByUser).toBe(true);
    expect(result.fingerprint.preferences).toHaveLength(0);
    expect(result.styleBlueprint.representativePairs).toHaveLength(0);
  });
});
