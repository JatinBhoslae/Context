import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { computeContentHash } from '../../core/integrity/contentHash';
import { countLocalTokens } from '../../core/tokenization/tokenManager';
import { getFixtureById, BENCHMARK_FIXTURES } from '../../benchmark/fixtures';
import { verifyStudyFiles } from '../../benchmark/studyFiles';
import { createResponseTemplate, formatStudyReport, scoreStudy } from '../../benchmark/studyReport';
import { prepareIncrementalProbe, prepareStudy, seededOrder, validateStudyConfig } from '../../benchmark/studyRunner';
import { studyManifestSchema, studyResponsesSchema } from '../../benchmark/studySchemas';
import { STUDY_METHODS, type StudyConfig, type StudyManifest, type StudyResponse } from '../../benchmark/studyTypes';

const config: StudyConfig = { destinationLimitTokens: 32_000, reservedOutputTokens: 2_000, overheadAllowanceTokens: 500, models: ['Synthetic test model'], trials: 1, seed: 42 };
const HASH = 'a'.repeat(64);
function manifest(): StudyManifest {
  return { version: 'ccb-study-v1', sourceRevision: 'synthetic-unit-test', createdAt: '2026-01-01T00:00:00Z', datasetSha256: HASH,
    encoding: 'cl100k_base', config: { ...config }, prompts: STUDY_METHODS.map((method, index) => ({ id: `job-${String(index + 1).padStart(4, '0')}`,
      method, fixtureId: 'fixture', testId: 'question', dimension: 'decision-retention', promptSha256: HASH, promptTokens: index + 10, generationMs: 0, oversized: false })) };
}
function sampleRows(study: StudyManifest): StudyResponse[] {
  return createResponseTemplate(study).map((row) => ({ ...row, responseText: 'Synthetic reviewed answer', humanScore: 1 }));
}
function fixture(id: string) {
  const result = getFixtureById(id);
  if (!result) throw new Error('Fixture missing.');
  return result;
}

describe('Matched conversation continuity study', () => {
  it('covers all twelve dimensions and supplies a curated summary for every fixture', () => {
    expect(BENCHMARK_FIXTURES).toHaveLength(11);
    expect(new Set(BENCHMARK_FIXTURES.flatMap((f) => f.groundTruth.followUpTests.map((q) => q.dimension))).size).toBe(12);
    expect(BENCHMARK_FIXTURES.every((f) => Boolean(f.conventionalSummary))).toBe(true);
    expect(countLocalTokens(fixture('fixture-research-long').rawTranscript)).toBeGreaterThan(4096);
  });

  it('uses seeded ordering without mutating the source and rejects invalid study settings', () => {
    expect(seededOrder(STUDY_METHODS, 42)).toEqual(seededOrder(STUDY_METHODS, 42));
    expect(new Set(seededOrder(STUDY_METHODS, 42))).toEqual(new Set(STUDY_METHODS));
    expect(() => { validateStudyConfig({ ...config, models: ['x', 'x'] }); }).toThrow();
    expect(() => { validateStudyConfig({ ...config, trials: 0 }); }).toThrow();
    expect(() => { validateStudyConfig({ ...config, destinationLimitTokens: 100 }); }).toThrow();
  });

  it('does not manufacture scores for empty or unreviewed responses', () => {
    const study = manifest();
    const rows = createResponseTemplate(study);
    const first = rows[0];
    if (!first) throw new Error('Missing row.');
    first.responseText = 'Awaiting review';
    const result = scoreStudy(study, rows, countLocalTokens);
    expect(result.evaluated).toBe(false);
    expect(result.scoredJobs).toBe(0);
    expect(result.unreviewedJobs).toBe(1);
    expect(result.missingJobs).toBe(5);
    expect(result.perModel[0]?.methods[0]?.matchedOnly.weightedDimensionScore).toBeNull();
    expect(formatStudyReport(result)).toContain('N/A');
  });

  it('counts genuine zero scores and separates prompt and response tokens for matched comparisons', () => {
    const study = manifest();
    const rows = sampleRows(study);
    const first = rows[0];
    if (!first) throw new Error('Missing row.');
    first.humanScore = 0;
    const result = scoreStudy(study, rows, () => 99);
    expect(result.scoredJobs).toBe(6);
    expect(result.completeMatchedGroups).toBe(1);
    expect(result.perModel[0]?.methods[0]?.matchedOnly.weightedDimensionScore).toBe(0);
    expect(result.perModel[0]?.methods[0]?.matchedOnly.meanPromptTokens).toBe(10);
    expect(result.perModel[0]?.methods[0]?.matchedOnly.meanResponseTokens).toBe(99);
    expect(result.perModel[0]?.methods[1]?.matchedOnly.weightedDimensionScore).toBe(1);
  });

  it('does not compare unmatched model/trial groups or excluded oversized prompts', () => {
    const study = manifest();
    const first = study.prompts[0];
    if (!first) throw new Error('Missing prompt.');
    first.oversized = true;
    const rows = sampleRows(study);
    const result = scoreStudy(study, rows, countLocalTokens);
    expect(result.scoredJobs).toBe(5);
    expect(result.oversizedPrompts).toBe(1);
    expect(result.completeMatchedGroups).toBe(0);
    expect(result.perModel[0]?.methods[1]?.allReviewed.sampleSize).toBe(1);
    expect(result.perModel[0]?.methods[1]?.matchedOnly.sampleSize).toBe(0);
  });

  it('rejects duplicate, mismatched, unknown and scored-empty response jobs', () => {
    const study = manifest();
    const row = sampleRows(study)[0];
    if (!row) throw new Error('Missing row.');
    expect(() => scoreStudy(study, [row, row], countLocalTokens)).toThrow('Duplicate');
    expect(() => scoreStudy(study, [{ ...row, promptSha256: 'b'.repeat(64) }], countLocalTokens)).toThrow('hash mismatch');
    expect(() => scoreStudy(study, [{ ...row, model: 'unknown' }], countLocalTokens)).toThrow('eligible');
    expect(() => scoreStudy(study, [{ ...row, responseText: '' }], countLocalTokens)).toThrow('empty');
    expect(studyResponsesSchema.safeParse([{ ...row, humanScore: 0.8 }]).success).toBe(false);
  });

  it('generates six production-backed methods using the exact same question and measures their full input', async () => {
    const source = fixture('fixture-sw-dev-short');
    const study = await prepareStudy([source], config, 'test-source');
    expect(studyManifestSchema.safeParse(study.manifest).success).toBe(true);
    expect(study.manifest.prompts).toHaveLength(source.groundTruth.followUpTests.length * STUDY_METHODS.length);
    const promptText = (id: string): string => {
      const text = study.promptTexts[id];
      if (text === undefined) throw new Error('Missing prompt text.');
      return text;
    };
    for (const prompt of study.manifest.prompts) {
      const text = promptText(prompt.id);
      const question = source.groundTruth.followUpTests.find((test) => test.id === prompt.testId)?.question;
      if (!question) throw new Error('Missing question.');
      expect(text).toContain(question);
      expect(prompt.promptTokens).toBe(countLocalTokens(text));
      expect(prompt.promptSha256).toBe(await computeContentHash(text));
      if (prompt.method === 'fresh') expect(text).toBe(question);
      if (prompt.method.startsWith('contextos') || prompt.method === 'checkpoint') expect(text).toContain('CRP v1.0');
      expect(text).not.toContain('Must identify Zod and Vitest and not recommend Redux.');
    }
    await verifyStudyFiles(study.manifest, [source], (id) => Promise.resolve(promptText(id)));
    await expect(verifyStudyFiles(study.manifest, [source], (id) => Promise.resolve(`${promptText(id)}tampered`))).rejects.toThrow('mismatch');
    await expect(verifyStudyFiles({ ...study.manifest, prompts: study.manifest.prompts.slice(1) }, [source], (id) => Promise.resolve(promptText(id)))).rejects.toThrow('Incomplete');
  }, 30_000);

  it('measures base plus incremental prompt cost separately using real session transfers', async () => {
    const probe = await prepareIncrementalProbe(fixture('fixture-multi-session'), config);
    expect(probe.baseVersion).toBeLessThan(probe.targetVersion);
    expect(probe.deltaPrompt).toContain(probe.question);
    expect(probe.fullPrompt).toContain(probe.question);
    expect(probe.baseTokens).toBe(countLocalTokens(probe.basePrompt));
    expect(probe.deltaTokens).toBe(countLocalTokens(probe.deltaPrompt));
    expect(probe.cumulativeUserInputTokens).toBe(probe.baseTokens + probe.deltaTokens);
    expect(probe.fullTokens).toBe(countLocalTokens(probe.fullPrompt));
  }, 30_000);
});
