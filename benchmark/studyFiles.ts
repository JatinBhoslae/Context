import { computeCanonicalHash, computeContentHash } from '../core/integrity/contentHash';
import { countLocalTokens, resolveTokenBudget } from '../core/tokenization/tokenManager';
import { validateStudyConfig } from './studyRunner';
import { STUDY_METHODS, type StudyManifest } from './studyTypes';
import type { BenchmarkFixture } from './types';

/** Checks the manifest's structure against the exact dataset and on-disk prompt text. */
export async function verifyStudyFiles(manifest: StudyManifest, fixtures: BenchmarkFixture[], readPrompt: (id: string) => Promise<string>): Promise<void> {
  validateStudyConfig(manifest.config);
  if (manifest.datasetSha256 !== await computeCanonicalHash(fixtures)) throw new Error('Dataset differs from the original study.');
  const budget = resolveTokenBudget(manifest.config);
  const expected = new Map(fixtures.flatMap((fixture) => fixture.groundTruth.followUpTests.flatMap((test) => STUDY_METHODS.map((method) => [JSON.stringify([fixture.id, test.id, method]), test.dimension] as const))));
  const ids = new Set<string>();
  for (const prompt of manifest.prompts) {
    if (!/^job-[0-9]{4,6}$/u.test(prompt.id) || ids.has(prompt.id)) throw new Error('Invalid or repeated prompt ID.');
    ids.add(prompt.id);
    const key = JSON.stringify([prompt.fixtureId, prompt.testId, prompt.method]);
    if (expected.get(key) !== prompt.dimension) throw new Error('Unknown or repeated fixture/test/method.');
    expected.delete(key);
    const text = await readPrompt(prompt.id);
    const tokens = countLocalTokens(text);
    if (await computeContentHash(text) !== prompt.promptSha256 || tokens !== prompt.promptTokens || (tokens > budget.availablePromptBudgetTokens) !== prompt.oversized) throw new Error(`Prompt content or budget mismatch: ${prompt.id}`);
  }
  if (expected.size !== 0) throw new Error('Incomplete study manifest.');
}
