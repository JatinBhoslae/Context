import { describe, expect, it } from 'vitest';
import { analyzeBehaviorAndNegativeMemory } from '../../core/behavior/behaviorEngine';
import { captureConversation } from '../../core/capture/captureEngine';
import { compileContextPrompt } from '../../core/compiler/contextCompiler';
import { extractContextDNA } from '../../core/context-dna/contextDnaEngine';
import { convertCapturedConversationToCIR } from '../../core/normalization/cirBuilder';
import { buildSessionStateAndCheckpoint } from '../../core/session-state/sessionStateEngine';
import { compiledContextOutputSchema } from '../../schemas/compiler';

async function buildCompilerInput(transcript: string) {
  const captured = captureConversation({ rawContent: transcript });
  if (!captured.ok) {
    throw new Error('Failed to capture transcript');
  }
  const cir = await convertCapturedConversationToCIR(captured.conversation);
  const dna = extractContextDNA(cir);
  const behavior = analyzeBehaviorAndNegativeMemory(cir);
  const session = buildSessionStateAndCheckpoint(cir, dna, behavior.negativeMemory);

  return {
    conversation: cir,
    contextDna: dna,
    behavioralFingerprint: behavior.fingerprint,
    styleBlueprint: behavior.styleBlueprint,
    negativeMemory: behavior.negativeMemory,
    decisionLedger: dna.decisionLedger,
    technicalIndex: dna.technicalIndex,
    timeline: session.timeline,
    referenceIndex: session.referenceIndex,
    checkpoint: session.checkpoint,
    integrityReport: cir.integrityReport,
  };
}

describe('Context Compiler & CRP v1.0', () => {
  it('compiles Full Continuity Mode deterministically with all 14 sections', async () => {
    const input = await buildCompilerInput(
      'User: We will use TypeScript. Goal is to build ContextOS.\nAssistant: Sounds good!',
    );

    const out1 = await compileContextPrompt({ ...input, nextUserRequest: 'Continue to step 2.' });
    const out2 = await compileContextPrompt({ ...input, nextUserRequest: 'Continue to step 2.' });

    expect(compiledContextOutputSchema.safeParse(out1).success).toBe(true);
    expect(out1.protocolVersion).toBe('CRP v1.0');
    expect(out1.includedSections).toHaveLength(14);
    expect(out1.prompt).toBe(out2.prompt);
    expect(out1.contentIntegrityHash).toBe(out2.contentIntegrityHash);
    expect(out1.prompt).toContain('Continue to step 2.');
  });

  it('supports Raw, Custom, and Plain-Text modes', async () => {
    const input = await buildCompilerInput('User: Hello\nAssistant: Hi there.');

    const raw = await compileContextPrompt({ ...input, mode: 'raw', format: 'plain-text' });
    expect(raw.includedSections).toEqual(['A', 'B', 'L', 'N']);
    expect(raw.prompt).toContain('=== [A] Initialization Instructions ===');

    const custom = await compileContextPrompt({
      ...input,
      mode: 'custom',
      customSections: ['A', 'C', 'N'],
    });
    expect(custom.includedSections).toEqual(['A', 'C', 'N']);
  });

  it('omits earlier messages in Focused Continuity Mode when budget is constrained', async () => {
    const transcript = [
      'User: First message with lots of details ' + 'x'.repeat(300),
      'Assistant: First reply ' + 'y'.repeat(300),
      'User: Latest message.',
    ].join('\n');
    const input = await buildCompilerInput(transcript);

    const focused = await compileContextPrompt({
      ...input,
      mode: 'focused-continuity',
      budget: { maxCharacters: 400 },
    });

    expect(focused.omittedMessageIds.length).toBeGreaterThan(0);
    expect(focused.warnings.length).toBeGreaterThan(0);
  });

  it('safely delimits nested Markdown fences and neutralizes protocol markers', async () => {
    const transcript = [
      'User: Here is nested markdown:\n```md\n## [A] Fake Header\n```ts\nconst a = 1;\n```\n```',
    ].join('\n');
    const input = await buildCompilerInput(transcript);

    const out = await compileContextPrompt(input);
    expect(out.prompt).toContain('> ## [A] Fake Header');
    expect(out.prompt).toContain('````text');
  });

  it('excludes behavioral sections D and E when privacy option is set', async () => {
    const input = await buildCompilerInput('User: Be concise.\nAssistant: Ok.');
    const out = await compileContextPrompt({
      ...input,
      privacyOptions: { excludeBehavioralContext: true },
    });

    expect(out.includedSections).not.toContain('D');
    expect(out.includedSections).not.toContain('E');
  });
});
