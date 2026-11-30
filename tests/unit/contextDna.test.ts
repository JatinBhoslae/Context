import { describe, expect, it } from 'vitest';
import { captureConversation } from '../../core/capture/captureEngine';
import { extractContextDNA } from '../../core/context-dna/contextDnaEngine';
import { convertCapturedConversationToCIR } from '../../core/normalization/cirBuilder';
import { contextDnaExtractionResultSchema } from '../../schemas/contextDna';

async function buildCirFromTranscript(transcript: string) {
  const captured = captureConversation({ rawContent: transcript });
  if (!captured.ok) {
    throw new Error('Failed to capture test transcript');
  }
  return convertCapturedConversationToCIR(captured.conversation);
}

describe('Context DNA Extraction Engine', () => {
  it('extracts preferences, requirements, constraints, technical artifacts, and unresolved questions', async () => {
    const transcript = [
      'User: Our goal is to build a local-first Chrome extension. I prefer TypeScript and Zod. We must not use any external backend. Let us check src/index.ts and GET /api/health. How should we handle migrations?',
      'Assistant: You can run `npm test` to verify. TypeError: Cannot read properties of undefined.',
    ].join('\n');

    const cir = await buildCirFromTranscript(transcript);
    const result = extractContextDNA(cir);

    expect(contextDnaExtractionResultSchema.safeParse(result).success).toBe(true);
    expect(result.contextDna.preferences.length).toBeGreaterThan(0);
    expect(result.constraints.length).toBeGreaterThan(0);
    expect(result.objectives.length).toBeGreaterThan(0);
    expect(result.unresolvedQuestions.length).toBeGreaterThan(0);
    expect(result.technicalIndex.languages).toContain('TypeScript');
    expect(result.technicalIndex.libraries).toContain('Zod');
    expect(result.technicalIndex.filePaths).toContain('src/index.ts');
    expect(result.technicalIndex.apiEndpoints).toContain('/api/health');
    expect(result.technicalIndex.commands).toContain('npm test');
  });

  it('does not treat unapproved assistant suggestions as confirmed decisions or overwrite user decisions', async () => {
    const transcript = [
      'User: We will use Dexie for local storage.',
      'Assistant: I suggest using LocalStorage instead of Dexie.',
    ].join('\n');

    const cir = await buildCirFromTranscript(transcript);
    const result = extractContextDNA(cir);

    const confirmed = result.decisionLedger.filter((d) => d.status === 'confirmed');
    const proposed = result.decisionLedger.filter((d) => d.status === 'proposed');

    expect(confirmed).toHaveLength(1);
    expect(confirmed[0]?.selectedOption).toContain('Dexie');
    expect(proposed).toHaveLength(1);
    expect(proposed[0]?.evidence[0]?.assertionStatus).toBe('suggested-by-assistant');
  });

  it('marks contradictory user decisions as conflicted and preserves both', async () => {
    const transcript = [
      'User: We will use Zod for schema validation.',
      'User: We will use Yup for schema validation.',
    ].join('\n');

    const cir = await buildCirFromTranscript(transcript);
    const result = extractContextDNA(cir);

    expect(result.conflicts.length).toBeGreaterThan(0);
    expect(result.conflicts[0]?.descriptions).toHaveLength(2);
    expect(result.decisionLedger.some((d) => d.status === 'conflicted')).toBe(true);
  });

  it('marks earlier decision as superseded when user explicitly switches', async () => {
    const transcript = [
      'User: We will use Jest for testing.',
      'User: We switched to Vitest for testing.',
    ].join('\n');

    const cir = await buildCirFromTranscript(transcript);
    const result = extractContextDNA(cir);

    expect(result.decisionLedger.some((d) => d.status === 'superseded')).toBe(true);
    expect(result.decisionLedger.some((d) => d.status === 'confirmed')).toBe(true);
  });

  it('avoids false-positive decisions inside fenced code blocks or rejections', async () => {
    const transcript = [
      'User: Never use eval() in production.',
      'User: Here is a snippet:\n```ts\n// We will use mockDb\nconst x = 1;\n```',
    ].join('\n');

    const cir = await buildCirFromTranscript(transcript);
    const result = extractContextDNA(cir);

    expect(result.decisionLedger.filter((d) => d.status === 'confirmed')).toHaveLength(0);
    expect(result.contextDna.rejectedApproaches.length).toBeGreaterThan(0);
  });
});

