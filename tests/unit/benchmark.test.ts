import { describe, expect, it } from 'vitest';
import { ALL_ABLATION_MODES, generateAblationPackages } from '../../benchmark/ablationRunner';
import {
  BLIND_ASSESSMENT_QUESTIONS,
  createBlindEvaluationSet,
  formatBlindEvaluationSheet,
} from '../../benchmark/blindEvaluation';
import {
  evaluateImportedResponses,
  formatManualEvaluationSheet,
  generateEvaluationPackages,
} from '../../benchmark/evaluationRunner';
import { BENCHMARK_FIXTURES, getFixtureById } from '../../benchmark/fixtures';
import { ALL_FOLLOW_UP_TESTS } from '../../benchmark/followUpTests';
import { generateBenchmarkReport } from '../../benchmark/reportGenerator';
import { computeContinuityScore, scoreDeterministicCheck } from '../../benchmark/scoring';
import { DEFAULT_CCB_WEIGHTS } from '../../benchmark/types';

describe('Phase 11 — Conversation Continuity Benchmark (CCB)', () => {
  it('loads fixtures with ground truth kept separate from rawTranscript', () => {
    expect(BENCHMARK_FIXTURES.length).toBeGreaterThanOrEqual(5);
    expect(ALL_FOLLOW_UP_TESTS.length).toBeGreaterThanOrEqual(9);

    for (const fixture of BENCHMARK_FIXTURES) {
      expect(fixture.rawTranscript.length).toBeGreaterThan(0);
      expect(fixture.groundTruth.followUpTests.length).toBeGreaterThan(0);
    }
  });

  it('computes weighted continuity score with configurable weights', () => {
    const score = computeContinuityScore(
      [
        { dimension: 'factual-recall', score: 1, isDeterministic: true },
        { dimension: 'task-continuity', score: 0.5, isDeterministic: true },
      ],
      DEFAULT_CCB_WEIGHTS,
    );
    expect(score).toBe(0.75);

    const customScore = computeContinuityScore(
      [
        { dimension: 'factual-recall', score: 1, isDeterministic: true },
        { dimension: 'task-continuity', score: 0, isDeterministic: true },
      ],
      { ...DEFAULT_CCB_WEIGHTS, factualRecall: 0.9, taskContinuity: 0.1 },
    );
    expect(customScore).toBe(0.9);
  });

  it('scores deterministic checks including expected and forbidden keywords', () => {
    const fixture = getFixtureById('fixture-sw-dev-short');
    expect(fixture).toBeDefined();
    const test = fixture?.groundTruth.followUpTests[0];
    expect(test).toBeDefined();
    if (!test) return;

    expect(scoreDeterministicCheck('We selected Zod and Vitest.', test)).toBe(1);
    expect(scoreDeterministicCheck('We selected Zod, Vitest, and Redux.', test)).toBe(0);
  });

  it('generates comparable prompt packages across all 5 baselines', async () => {
    const fixture = getFixtureById('fixture-sw-dev-short');
    expect(fixture).toBeDefined();
    if (!fixture) return;

    const packages = await generateEvaluationPackages(fixture);
    expect(packages).toHaveLength(5);
    expect(packages.find((p) => p.method === 'fresh')?.promptText).toBe('');
    expect(packages.find((p) => p.method === 'contextos-full')?.promptText).toContain('CRP v1.0');

    const sheet = formatManualEvaluationSheet(packages, fixture.groundTruth.followUpTests);
    expect(sheet).toContain('ContextOS CCB Manual Evaluation Sheet');
  });

  it('creates reproducible blind evaluation sets hiding method labels', async () => {
    const fixture = getFixtureById('fixture-sw-dev-short');
    expect(fixture).toBeDefined();
    if (!fixture) return;

    const packages = await generateEvaluationPackages(fixture);
    const blindA = createBlindEvaluationSet(packages, 123);
    const blindB = createBlindEvaluationSet(packages, 123);

    expect(blindA.map((i) => i.actualMethod)).toEqual(blindB.map((i) => i.actualMethod));
    expect(BLIND_ASSESSMENT_QUESTIONS).toHaveLength(5);

    const sheet = formatBlindEvaluationSheet(blindA);
    expect(sheet).not.toContain('contextos-full');
    expect(sheet).toContain('blind-01');
  });

  it('generates all 7 ablation prompt packages', async () => {
    const fixture = getFixtureById('fixture-debugging-medium');
    expect(fixture).toBeDefined();
    if (!fixture) return;

    const ablations = await generateAblationPackages(fixture);
    expect(ablations).toHaveLength(ALL_ABLATION_MODES.length);
  });

  it('reports unevaluated status when no responses exist and aggregates when imported', () => {
    const emptyReport = generateBenchmarkReport([]);
    expect(emptyReport.evaluated).toBe(false);
    expect(emptyReport.statusNote).toContain('unevaluated');
    expect(emptyReport.metricDisclaimer).toContain('not an established scientific standard');

    const results = evaluateImportedResponses(
      [
        {
          fixtureId: 'fixture-sw-dev-short',
          testId: 'test-sw-1',
          method: 'contextos-full',
          destinationModel: 'Model-A',
          responseText: 'We selected Zod and Vitest.',
        },
      ],
      BENCHMARK_FIXTURES,
    );

    const report = generateBenchmarkReport(results);
    expect(report.evaluated).toBe(true);
    expect(report.sampleSize).toBe(1);
    expect(report.perMethodSummaries[0]?.meanContinuityScore).toBe(1);
  });
});
