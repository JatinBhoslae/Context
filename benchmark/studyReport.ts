import { computeContinuityScore } from './scoring';
import { STUDY_METHODS, type StudyManifest, type StudyResponse } from './studyTypes';
import type { CCBDimension, DimensionScore } from './types';

interface ScoredRow {
  promptId: string;
  model: string;
  trial: number;
  method: (typeof STUDY_METHODS)[number];
  dimension: CCBDimension;
  score: number;
  promptTokens: number;
  responseTokens: number;
}
const round = (value: number): number => Number(value.toFixed(4));
const mean = (values: number[]): number | null => values.length === 0 ? null : round(values.reduce((sum, value) => sum + value, 0) / values.length);
const key = (...parts: (string | number)[]): string => JSON.stringify(parts);

export function createResponseTemplate(manifest: StudyManifest): StudyResponse[] {
  const rows: StudyResponse[] = [];
  for (const model of manifest.config.models) {
    for (let trial = 1; trial <= manifest.config.trials; trial += 1) {
      for (const prompt of manifest.prompts) {
        if (!prompt.oversized) rows.push({ promptId: prompt.id, promptSha256: prompt.promptSha256, model, trial, responseText: '', humanScore: null, notes: '' });
      }
    }
  }
  return rows;
}

function summarize(rows: ScoredRow[]) {
  const dimensions = new Map<CCBDimension, number[]>();
  for (const row of rows) {
    const values = dimensions.get(row.dimension) ?? [];
    values.push(row.score);
    dimensions.set(row.dimension, values);
  }
  const scores: DimensionScore[] = [];
  for (const [dimension, values] of dimensions) {
    const score = mean(values);
    if (score !== null) scores.push({ dimension, score, isDeterministic: false });
  }
  return { sampleSize: rows.length, meanHumanScore: mean(rows.map((r) => r.score)),
    weightedDimensionScore: scores.length === 0 ? null : computeContinuityScore(scores),
    dimensionScores: scores, meanPromptTokens: mean(rows.map((r) => r.promptTokens)), meanResponseTokens: mean(rows.map((r) => r.responseTokens)) };
}

/** Validated response rows only. Never substitute zero for missing responses or reviews. */
export function scoreStudy(manifest: StudyManifest, responses: StudyResponse[], countTokens: (text: string) => number) {
  const prompts = new Map(manifest.prompts.map((prompt) => [prompt.id, prompt]));
  if (prompts.size !== manifest.prompts.length) throw new Error('Duplicate prompt ID.');
  const seen = new Set<string>();
  const rows: ScoredRow[] = [];
  let unreviewed = 0;
  for (const response of responses) {
    const prompt = prompts.get(response.promptId);
    if (!prompt || prompt.promptSha256 !== response.promptSha256) throw new Error('Unknown prompt or prompt hash mismatch.');
    if (prompt.oversized || !manifest.config.models.includes(response.model) || !Number.isInteger(response.trial) || response.trial < 1 || response.trial > manifest.config.trials) throw new Error('Response is not an eligible study job.');
    const id = key(response.promptId, response.model, response.trial);
    if (seen.has(id)) throw new Error('Duplicate response job.');
    seen.add(id);
    if (!response.responseText.trim()) {
      if (response.humanScore !== null) throw new Error('Cannot score an empty response.');
      continue;
    }
    if (response.humanScore === null) { unreviewed += 1; continue; }
    if (![0, 0.5, 1].includes(response.humanScore)) throw new Error('Invalid human score.');
    rows.push({ promptId: prompt.id, model: response.model, trial: response.trial, method: prompt.method, dimension: prompt.dimension,
      score: response.humanScore, promptTokens: prompt.promptTokens, responseTokens: countTokens(response.responseText) });
  }
  const grouped = new Map<string, ScoredRow[]>();
  for (const row of rows) {
    const prompt = prompts.get(row.promptId);
    if (!prompt) throw new Error('Missing prompt.');
    const groupId = key(prompt.fixtureId, prompt.testId, row.model, row.trial);
    const group = grouped.get(groupId) ?? [];
    group.push(row);
    grouped.set(groupId, group);
  }
  // Only compare methods answering the same question, model and trial.
  const matched = [...grouped.values()].filter((group) => group.length === STUDY_METHODS.length && STUDY_METHODS.every((method) => group.some((row) => row.method === method)));
  const pairedRows = matched.flat();
  const expected = createResponseTemplate(manifest).length;
  return {
    status: rows.length === 0 ? 'unevaluated' : rows.length < expected ? 'partial' : 'reviewed-eligible-jobs',
    evaluated: rows.length > 0, expectedEligibleJobs: expected, scoredJobs: rows.length, unreviewedJobs: unreviewed,
    missingJobs: expected - rows.length - unreviewed,
    oversizedPrompts: manifest.prompts.filter((p) => p.oversized).length,
    completeMatchedGroups: matched.length,
    perModel: manifest.config.models.map((model) => ({ model,
      methods: STUDY_METHODS.map((method) => ({ method,
        allReviewed: summarize(rows.filter((row) => row.model === model && row.method === method)),
        matchedOnly: summarize(pairedRows.filter((row) => row.model === model && row.method === method)),
      })) })),
    rows,
    limitations: ['Human rubric scores are user-supplied, not independently verified. Keyword matches are not proof of semantic correctness.',
      'Weighted score averages each observed dimension before applying project-defined CCB weights; missing dimensions are not imputed.',
      'Only matched groups support method comparisons; budget exclusions and missing reviews can bias the remaining sample.',
      'Token counts use local cl100k_base, excluding provider-specific framing and hidden prompts. No causal or statistical superiority claim.'],
  };
}

export function formatStudyReport(report: ReturnType<typeof scoreStudy>): string {
  const value = (n: number | null): string => n === null ? 'N/A' : String(n);
  const lines = ['# ContextOS CCB study report', '', `Status: ${report.status}`, '',
    `Scored jobs: ${String(report.scoredJobs)}/${String(report.expectedEligibleJobs)}`,
    `Unreviewed responses: ${String(report.unreviewedJobs)}; missing jobs: ${String(report.missingJobs)}`,
    `Over-budget prompts: ${String(report.oversizedPrompts)}; complete matched groups: ${String(report.completeMatchedGroups)}`, '',
    'Only matched groups (same question, model and trial, all six methods reviewed) are comparable.', ''];
  for (const model of report.perModel) {
    lines.push(`## ${model.model.replace(/[\r\n|]/gu, ' ')}`, '',
      '| Method | Reviewed (all) | Matched | Matched weighted score | Input tokens (matched mean) | Response tokens (matched mean) |',
      '| --- | ---: | ---: | ---: | ---: | ---: |');
    for (const method of model.methods) {
      const m = method.matchedOnly;
      lines.push(`| ${method.method} | ${String(method.allReviewed.sampleSize)} | ${String(m.sampleSize)} | ${value(m.weightedDimensionScore)} | ${value(m.meanPromptTokens)} | ${value(m.meanResponseTokens)} |`);
    }
    lines.push('');
  }
  lines.push('## Limitations', ...report.limitations.map((item) => `- ${item}`), '');
  return lines.join('\n');
}
