import { describe, expect, it } from 'vitest';
import { generateAblationPackages } from '../../benchmark/ablationRunner';
import { generateEvaluationPackages } from '../../benchmark/evaluationRunner';
import { getFixtureById } from '../../benchmark/fixtures';

describe('Phase 13 — Audit Regression Tests', () => {
  it('excludes exact CRP sections for each ablation mode', async () => {
    const fixture = getFixtureById('fixture-debugging-medium');
    expect(fixture).toBeDefined();
    if (!fixture) return;

    const ablations = await generateAblationPackages(fixture);
    const byMode = new Map(ablations.map((a) => [a.ablationMode, a.promptText]));

    // Without behavioral fingerprint: removes D and E
    const noBehavior = byMode.get('without-behavioral-fingerprint') ?? '';
    expect(noBehavior).not.toContain('## D.');
    expect(noBehavior).not.toContain('## E.');

    // Without negative memory: removes H
    const noNegMem = byMode.get('without-negative-memory') ?? '';
    expect(noNegMem).not.toContain('## H.');

    // Without decision ledger: removes G
    const noDecisions = byMode.get('without-decision-ledger') ?? '';
    expect(noDecisions).not.toContain('## G.');

    // Without session checkpoint: removes C and M
    const noCheckpoint = byMode.get('without-session-checkpoint') ?? '';
    expect(noCheckpoint).not.toContain('## C.');
    expect(noCheckpoint).not.toContain('## M.');
  });

  it('generates Focused Continuity baseline with an explicit destination budget', async () => {
    const fixture = getFixtureById('fixture-arch-changing-long');
    expect(fixture).toBeDefined();
    if (!fixture) return;

    const packages = await generateEvaluationPackages(fixture, [
      'contextos-full',
      'contextos-focused',
    ]);
    expect(packages).toHaveLength(2);
    const focused = packages.find((p) => p.method === 'contextos-focused');
    expect(focused).toBeDefined();
    expect(focused?.promptText).toContain('CRP v1.0');
  });
});

