import { runContextOSPipeline } from '../core/compiler/pipelineOrchestrator';
import { computeCanonicalHash, computeContentHash } from '../core/integrity/contentHash';
import { generateTransferPackage, importConversationIntoSession } from '../core/session-state/sessionTeleportation';
import { createSession, deleteSession } from '../core/storage/sessionStore';
import { countLocalTokens, resolveTokenBudget } from '../core/tokenization/tokenManager';
import { STUDY_METHODS, type StudyConfig, type StudyManifest, type StudyPrompt } from './studyTypes';
import type { BenchmarkFixture } from './types';

export interface PreparedStudy {
  manifest: StudyManifest;
  promptTexts: Record<string, string>;
}

export function validateStudyConfig(config: StudyConfig): void {
  resolveTokenBudget(config);
  if (config.models.length === 0 || config.models.length > 10 || new Set(config.models).size !== config.models.length ||
    config.models.some((name) => !name.trim() || name !== name.trim() || name.length > 200)) throw new Error('Specify 1–10 distinct destination model labels.');
  if (!Number.isInteger(config.trials) || config.trials < 1 || config.trials > 5) throw new Error('Trials must be an integer from 1 to 5.');
  if (!Number.isSafeInteger(config.seed) || config.seed < 0 || config.seed > 0xffffffff) throw new Error('Seed must be an unsigned 32-bit integer.');
}

export function seededOrder<T>(items: readonly T[], seed: number): T[] {
  const result = [...items];
  let state = seed >>> 0;
  for (let i = result.length - 1; i > 0; i -= 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((state / 4294967296) * (i + 1));
    const a = result[i];
    const b = result[j];
    if (a === undefined || b === undefined) throw new Error('Invalid study order.');
    result[i] = b;
    result[j] = a;
  }
  return result;
}

/** Only the transcript and exact follow-up question reach production compilation. */
export async function prepareStudy(fixtures: BenchmarkFixture[], config: StudyConfig, sourceRevision: string): Promise<PreparedStudy> {
  validateStudyConfig(config);
  const budget = resolveTokenBudget(config);
  const prompts: StudyPrompt[] = [];
  const promptTexts: Record<string, string> = {};
  const cases = new Set<string>();
  for (const fixture of fixtures) {
    if (!fixture.conventionalSummary?.trim()) throw new Error(`Missing curated summary: ${fixture.id}`);
    const session = await createSession(`CCB ${fixture.id}`);
    try {
      const initial = await runContextOSPipeline({ rawContent: fixture.rawTranscript, conversationId: fixture.id }, { ...config, redactSecrets: true });
      const imported = await importConversationIntoSession(session.sessionId, initial.cir);
      for (const test of fixture.groundTruth.followUpTests) {
        const caseId = JSON.stringify([fixture.id, test.id]);
        if (cases.has(caseId) || test.fixtureId !== fixture.id) throw new Error('Duplicate or mismatched follow-up test.');
        cases.add(caseId);
        for (const method of STUDY_METHODS) {
          const start = performance.now();
          let text: string;
          if (method === 'fresh') text = test.question;
          else if (method === 'summary') text = `Previous conversation summary:\n${fixture.conventionalSummary}\n\nCurrent request:\n${test.question}`;
          else if (method === 'transcript') text = `Previous conversation transcript:\n${fixture.rawTranscript}\n\nCurrent request:\n${test.question}`;
          else if (method === 'checkpoint') {
            const transfer = await generateTransferPackage(imported, 'checkpoint', undefined, { ...config, redactSecrets: true, nextUserRequest: test.question });
            if (transfer.recommendedFallback !== null || !transfer.prompt) throw new Error('Checkpoint transfer failed.');
            text = transfer.prompt;
          } else {
            const result = await runContextOSPipeline({ rawContent: fixture.rawTranscript, conversationId: fixture.id }, {
              ...config, redactSecrets: true, mode: method === 'contextos-full' ? 'full-continuity' : 'focused-continuity', nextUserRequest: test.question,
            });
            text = result.finalPrompt;
          }
          const generationMs = Number((performance.now() - start).toFixed(3));
          const promptTokens = countLocalTokens(text);
          const id = `job-${String(prompts.length + 1).padStart(4, '0')}`;
          promptTexts[id] = text;
          prompts.push({ id, fixtureId: fixture.id, testId: test.id, dimension: test.dimension, method,
            promptSha256: await computeContentHash(text), promptTokens, oversized: promptTokens > budget.availablePromptBudgetTokens, generationMs });
        }
      }
    } finally { await deleteSession(session.sessionId); }
  }
  return { manifest: { version: 'ccb-study-v1', createdAt: new Date().toISOString(), sourceRevision,
    datasetSha256: await computeCanonicalHash(fixtures), config, encoding: 'cl100k_base', prompts: seededOrder(prompts, config.seed) }, promptTexts };
}

/** Independent incremental experiment: includes the full base cost, not just delta bytes. */
export async function prepareIncrementalProbe(fixture: BenchmarkFixture, config: StudyConfig) {
  validateStudyConfig(config);
  const boundary = '\nUser: I completed step 1.';
  const index = fixture.rawTranscript.indexOf(boundary);
  const question = fixture.groundTruth.followUpTests[0]?.question;
  if (index < 0 || !question) throw new Error('Incremental fixture boundary or question missing.');
  const session = await createSession('CCB incremental probe');
  try {
    const baseSource = await runContextOSPipeline({ rawContent: fixture.rawTranscript.slice(0, index), conversationId: `${fixture.id}-base` }, config);
    const base = await importConversationIntoSession(session.sessionId, baseSource.cir);
    const baseTransfer = await generateTransferPackage(base, 'full-session', undefined, { ...config, redactSecrets: true });
    const nextSource = await runContextOSPipeline({ rawContent: fixture.rawTranscript.slice(index + 1), conversationId: `${fixture.id}-next` }, config);
    const updated = await importConversationIntoSession(session.sessionId, nextSource.cir);
    const options = { ...config, redactSecrets: true, nextUserRequest: question };
    const delta = await generateTransferPackage(updated, 'incremental-delta', base.version, options);
    const full = await generateTransferPackage(updated, 'full-session', undefined, options);
    if (delta.recommendedFallback !== null || !delta.delta || !delta.prompt || !baseTransfer.prompt || !full.prompt) throw new Error('Incremental probe failed.');
    const baseTokens = countLocalTokens(baseTransfer.prompt);
    const deltaTokens = countLocalTokens(delta.prompt);
    const fullTokens = countLocalTokens(full.prompt);
    const available = resolveTokenBudget(config).availablePromptBudgetTokens;
    return { fixtureId: fixture.id, question, baseVersion: base.version, targetVersion: updated.version,
      basePrompt: baseTransfer.prompt, deltaPrompt: delta.prompt, fullPrompt: full.prompt,
      baseTokens, deltaTokens, cumulativeUserInputTokens: baseTokens + deltaTokens, fullTokens,
      basePlusDeltaFitsLocalBudgetBeforeAck: baseTokens + deltaTokens <= available,
      fullFitsLocalBudget: fullTokens <= available,
      note: 'Local prompt-only measurement. The incremental condition requires the base in the same destination conversation. Acknowledgment, provider overhead and hidden context are not measured; no destination response has been evaluated.' };
  } finally { await deleteSession(session.sessionId); }
}

export function formatStudyRubrics(fixtures: BenchmarkFixture[]): string {
  return ['# Reviewer-only rubric sheet', 'Use 1 (correct), 0.5 (partial), 0 (incorrect). Do not send this sheet to destination models.', '',
    ...fixtures.flatMap((fixture) => fixture.groundTruth.followUpTests.flatMap((test) => [
      `## ${test.id} — ${fixture.title}`, test.question, `Dimension: ${test.dimension}`, test.rubric, '',
    ]))].join('\n');
}

