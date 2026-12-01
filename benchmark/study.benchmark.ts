import 'fake-indexeddb/auto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, it } from 'vitest';
import { countLocalTokens } from '../core/tokenization/tokenManager';
import { BENCHMARK_FIXTURES, getFixtureById } from './fixtures';
import { verifyStudyFiles } from './studyFiles';
import { createResponseTemplate, formatStudyReport, scoreStudy } from './studyReport';
import { formatStudyRubrics, prepareIncrementalProbe, prepareStudy, seededOrder } from './studyRunner';
import { STUDY_METHODS } from './studyTypes';
import { studyConfigSchema, studyManifestSchema, studyResponsesSchema } from './studySchemas';

const root = path.resolve('benchmark-results');
const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;
const writeJson = (filename: string, value: unknown): Promise<void> => writeFile(path.join(root, filename), json(value), { flag: 'wx' });
const readJson = async (filename: string): Promise<unknown> => JSON.parse(await readFile(path.join(root, filename), 'utf8')) as unknown;
const readPrompt = (id: string): Promise<string> => readFile(path.join(root, 'prompts', `${id}.txt`), 'utf8');

it('prepare study', async () => {
  const config = studyConfigSchema.parse({
    models: (process.env['CCB_MODELS'] ?? '').split(',').map((name) => name.trim()),
    trials: Number(process.env['CCB_TRIALS'] ?? '1'), seed: Number(process.env['CCB_SEED'] ?? '42'),
    destinationLimitTokens: Number(process.env['CCB_LIMIT'] ?? '8192'), reservedOutputTokens: Number(process.env['CCB_RESERVE'] ?? '1024'),
    overheadAllowanceTokens: Number(process.env['CCB_OVERHEAD'] ?? '128'),
  });
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const dirty = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim();
  const prepared = await prepareStudy(BENCHMARK_FIXTURES, config, `${revision}${dirty ? '-dirty' : ''}`);
  const fixture = getFixtureById('fixture-multi-session');
  if (!fixture) throw new Error('Missing multi-session fixture.');
  const probe = await prepareIncrementalProbe(fixture, config);
  // Never overwrite an existing run or its responses.
  await mkdir(root);
  await mkdir(path.join(root, 'prompts'));
  for (const prompt of prepared.manifest.prompts) {
    const text = prepared.promptTexts[prompt.id];
    if (text === undefined) throw new Error('Missing generated prompt.');
    await writeFile(path.join(root, 'prompts', `${prompt.id}.txt`), text, { flag: 'wx' });
  }
  await verifyStudyFiles(prepared.manifest, BENCHMARK_FIXTURES, readPrompt);
  await writeJson('manifest.json', prepared.manifest);
  await writeJson('responses.json', seededOrder(createResponseTemplate(prepared.manifest), config.seed));
  await writeFile(path.join(root, 'rubrics.md'), formatStudyRubrics(BENCHMARK_FIXTURES), { flag: 'wx' });
  await writeJson('incremental-probe.json', probe);
  const measurement = prepared.manifest.prompts.map(({ id, method, fixtureId, testId, promptTokens, oversized, generationMs }) => ({ id, method, fixtureId, testId, promptTokens, oversized, generationMs }));
  const perMethod = STUDY_METHODS.map((method) => {
    const jobs = measurement.filter((job) => job.method === method);
    return { method, promptCount: jobs.length, oversizedCount: jobs.filter((job) => job.oversized).length,
      meanPromptTokens: jobs.length === 0 ? null : Number((jobs.reduce((sum, job) => sum + job.promptTokens, 0) / jobs.length).toFixed(2)) };
  });
  await writeJson('local-measurements.json', { evaluated: false, encoding: 'cl100k_base', measurementScope: 'Local generation only; no AI responses', perMethod, prompts: measurement });
  expect(measurement.length).toBeGreaterThan(0);
  console.log(`Prepared ${String(measurement.length)} prompts in benchmark-results. No destination evaluation performed.`);
});

it('score study', async () => {
  const manifest = studyManifestSchema.parse(await readJson('manifest.json'));
  await verifyStudyFiles(manifest, BENCHMARK_FIXTURES, readPrompt);
  const responses = studyResponsesSchema.parse(await readJson('responses.json'));
  const report = scoreStudy(manifest, responses, countLocalTokens);
  // Reports can be regenerated without replacing the recorded responses.
  const result = { generatedAt: new Date().toISOString(), study: manifest, ...report };
  await writeFile(path.join(root, 'report.json'), json(result));
  await writeFile(path.join(root, 'report.md'), formatStudyReport(report));
  console.log(`Study ${report.status}: ${String(report.scoredJobs)}/${String(report.expectedEligibleJobs)} eligible jobs scored; ${String(report.completeMatchedGroups)} complete matched groups.`);
  expect(report.scoredJobs).toBeLessThanOrEqual(report.expectedEligibleJobs);
});
