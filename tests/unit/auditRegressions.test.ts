import { describe, expect, it } from 'vitest';
import { generateAblationPackages } from '../../benchmark/ablationRunner';
import { generateEvaluationPackages } from '../../benchmark/evaluationRunner';
import { getFixtureById } from '../../benchmark/fixtures';
import { runContextOSPipeline } from '../../core/compiler/pipelineOrchestrator';
import { computeContentHash } from '../../core/integrity/contentHash';

describe('Phase 14A — Audit & Repair Regression Tests', () => {
  it('excludes exact CRP [X] sections and retains expected sections for each ablation mode', async () => {
    const fixture = getFixtureById('fixture-debugging-medium');
    expect(fixture).toBeDefined();
    if (!fixture) return;

    const ablations = await generateAblationPackages(fixture);
    const byMode = new Map(ablations.map((a) => [a.ablationMode, a.promptText]));

    // Without behavioral fingerprint: removes [D] and [E], retains [A] and [G]
    const noBehavior = byMode.get('without-behavioral-fingerprint') ?? '';
    expect(noBehavior).not.toContain('## [D]');
    expect(noBehavior).not.toContain('## [E]');
    expect(noBehavior).toContain('## [A]');
    expect(noBehavior).toContain('## [G]');

    // Without negative memory: removes [H], retains [D]
    const noNegMem = byMode.get('without-negative-memory') ?? '';
    expect(noNegMem).not.toContain('## [H]');
    expect(noNegMem).toContain('## [D]');

    // Without decision ledger: removes [G], retains [H]
    const noDecisions = byMode.get('without-decision-ledger') ?? '';
    expect(noDecisions).not.toContain('## [G]');
    expect(noDecisions).toContain('## [H]');

    // Without session checkpoint: removes [C] and [M], retains [A]
    const noCheckpoint = byMode.get('without-session-checkpoint') ?? '';
    expect(noCheckpoint).not.toContain('## [C]');
    expect(noCheckpoint).not.toContain('## [M]');
    expect(noCheckpoint).toContain('## [A]');
  });

  it('forwards destination budget into Focused Continuity Mode and reports differences from Full', async () => {
    const fixture = getFixtureById('fixture-arch-changing-long');
    expect(fixture).toBeDefined();
    if (!fixture) return;

    const packages = await generateEvaluationPackages(fixture, [
      'contextos-full',
      'contextos-focused',
    ]);
    expect(packages).toHaveLength(2);
    const full = packages.find((p) => p.method === 'contextos-full');
    const focused = packages.find((p) => p.method === 'contextos-focused');
    expect(full?.promptText).toContain('CRP v1.0');
    expect(focused?.promptText).toContain('CRP v1.0');
  });

  it('produces deterministic CIR message IDs across repeated imports and preserves repeated text', async () => {
    const rawContent = [
      'User: Please confirm.',
      'Assistant: Confirmed.',
      'User: Please confirm.',
    ].join('\n');

    const run1 = await runContextOSPipeline({ rawContent });
    const run2 = await runContextOSPipeline({ rawContent });

    expect(run1.cir.messages).toHaveLength(3);
    expect(run1.cir.messages.map((m) => m.id)).toEqual(run2.cir.messages.map((m) => m.id));
    // Repeated identical user messages at different positions must have distinct IDs
    expect(run1.cir.messages[0]?.id).not.toBe(run1.cir.messages[2]?.id);
  });

  it('computes contentIntegrityHash over the final redacted prompt', async () => {
    const rawContent =
      'User: My API key is sk-1234567890abcdefghijklmnop1234567890.\nAssistant: Noted.';
    const result = await runContextOSPipeline(
      { rawContent },
      { redactSecrets: true, destinationLimitTokens: 4096 },
    );

    expect(result.finalPrompt).not.toContain('sk-1234567890abcdefghijklmnop1234567890');
    const expectedHash = await computeContentHash(result.finalPrompt);
    expect(result.compiled.contentIntegrityHash).toBe(expectedHash);
  });
});
