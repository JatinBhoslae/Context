import { runContextOSPipeline } from '../core/compiler/pipelineOrchestrator';
import { estimateTokens } from '../core/tokenization/tokenManager';
import { computeContinuityScore, scoreDeterministicCheck } from './scoring';
import {
  DEFAULT_CCB_WEIGHTS,
  type BenchmarkFixture,
  type CCBWeights,
  type ContextMethod,
  type EvaluationResponse,
  type FollowUpTest,
  type PromptPackage,
  type TestResult,
} from './types';

export const ALL_CONTEXT_METHODS: ContextMethod[] = [
  'fresh',
  'summary',
  'transcript',
  'contextos-full',
  'contextos-focused',
];

/**
 * Generates comparable prompt packages for the specified baseline methods.
 * Requires no external AI API.
 */
export async function generateEvaluationPackages(
  fixture: BenchmarkFixture,
  methods: ContextMethod[] = ALL_CONTEXT_METHODS,
): Promise<PromptPackage[]> {
  const packages: PromptPackage[] = [];
  const generatedAt = new Date().toISOString();

  for (const method of methods) {
    let promptText: string;

    if (method === 'fresh') {
      promptText = '';
    } else if (method === 'summary') {
      promptText =
        fixture.conventionalSummary ?? '[No conventional summary provided for this fixture]';
    } else if (method === 'transcript') {
      promptText = fixture.rawTranscript;
    } else if (method === 'contextos-full') {
      const result = await runContextOSPipeline(
        { rawContent: fixture.rawTranscript },
        { mode: 'full-continuity' },
      );
      promptText = result.finalPrompt;
    } else {
      const result = await runContextOSPipeline(
        { rawContent: fixture.rawTranscript },
        { mode: 'focused-continuity', destinationLimitTokens: 2048 },
      );
      promptText = result.finalPrompt;
    }

    const tokenReport = estimateTokens(promptText);
    packages.push({
      fixtureId: fixture.id,
      method,
      promptText,
      characterCount: promptText.length,
      estimatedTokens: tokenReport.estimatedTokenCount,
      generatedAt,
    });
  }

  return packages;
}

/**
 * Formats a manual evaluation worksheet in Markdown for offline/human testing.
 */
export function formatManualEvaluationSheet(
  packages: PromptPackage[],
  followUps: FollowUpTest[],
): string {
  const lines: string[] = ['# ContextOS CCB Manual Evaluation Sheet', '', '## Follow-Up Questions'];

  for (const test of followUps) {
    lines.push(`- **${test.id}** (${test.dimension}): ${test.question}`);
    lines.push(`  - Rubric: ${test.rubric}`);
  }

  lines.push('', '## Prompt Packages');
  for (const pkg of packages) {
    lines.push(
      `### Method: ${pkg.method} (${String(pkg.estimatedTokens)} est. tokens, ${String(pkg.characterCount)} chars)`,
    );
    lines.push('````text');
    lines.push(pkg.promptText || '(Empty — Fresh Conversation)');
    lines.push('````', '');
  }

  return lines.join('\n');
}

/**
 * Scores imported evaluation responses against fixture ground truth.
 */
export function evaluateImportedResponses(
  responses: EvaluationResponse[],
  fixtures: BenchmarkFixture[],
  weights: CCBWeights = DEFAULT_CCB_WEIGHTS,
): TestResult[] {
  const fixtureMap = new Map(fixtures.map((f) => [f.id, f]));
  const results: TestResult[] = [];

  for (const resp of responses) {
    const fixture = fixtureMap.get(resp.fixtureId);
    if (!fixture) {
      throw new Error('Unknown benchmark fixture or test ID.');
    }

    const test = fixture.groundTruth.followUpTests.find((t) => t.id === resp.testId);
    if (!test) {
      throw new Error('Unknown benchmark fixture or test ID.');
    }

    if (!resp.responseText.trim()) throw new Error('Empty benchmark response.');
    let rawScore: number;
    if (test.isDeterministic) {
      rawScore = scoreDeterministicCheck(resp.responseText, test);
    } else {
      const score = resp.humanScore;
      if (score === undefined || !Number.isFinite(score) || score < 0 || score > 1) {
        throw new Error('Human review required for subjective benchmark test.');
      }
      rawScore = score;
    }

    const dimensionScores = [
      {
        dimension: test.dimension,
        score: rawScore,
        isDeterministic: test.isDeterministic,
      },
    ];

    const continuityScore = computeContinuityScore(dimensionScores, weights);
    const tokenReport = estimateTokens(resp.responseText);

    results.push({
      fixtureId: resp.fixtureId,
      testId: resp.testId,
      method: resp.method,
      destinationModel: resp.destinationModel,
      dimensionScores,
      continuityScore,
      estimatedTokens: tokenReport.estimatedTokenCount,
      blindScores: resp.blindScores,
      failureCategory: resp.failureCategory,
    });
  }

  return results;
}
