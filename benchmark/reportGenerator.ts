import {
  DEFAULT_CCB_WEIGHTS,
  type BenchmarkReport,
  type CCBWeights,
  type ContextMethod,
  type MethodSummary,
  type ModelSummary,
  type TestResult,
} from './types';

const METRIC_DISCLAIMER =
  'CCB Continuity Score is a project-defined metric with configurable weights, not an established scientific standard.';

const DEFAULT_LIMITATIONS: string[] = [
  'Fixtures are synthetic and anonymized; they may not capture all real-world multi-turn ambiguity.',
  'Token counts are local estimates and may differ from proprietary destination model tokenizers.',
  'Subjective dimensions (style, naturalness) rely on human evaluation rubrics.',
  'Legacy meanEstimatedTokens measures response text only, not context input cost. Use the matched study runner for separate prompt and response accounting.',
  'Legacy keyword scores are lexical diagnostics, and unpaired averages are not controlled comparisons.',
];

/**
 * Generates a structured CCB benchmark report from actual evaluation results.
 * Never fabricates results: if results are empty, marks evaluated=false.
 */
export function generateBenchmarkReport(
  results: TestResult[],
  weights: CCBWeights = DEFAULT_CCB_WEIGHTS,
): BenchmarkReport {
  const evaluated = results.length > 0;
  const statusNote = evaluated
    ? `Evaluated ${String(results.length)} test response(s).`
    : 'CCB framework is implemented but unevaluated (no destination AI responses imported).';

  const methodBuckets = new Map<ContextMethod, TestResult[]>();
  const modelBuckets = new Map<string, TestResult[]>();
  const failureCategoryCounts = new Map<string, number>();
  let humanEvaluationCount = 0;

  for (const r of results) {
    const mList = methodBuckets.get(r.method) ?? [];
    mList.push(r);
    methodBuckets.set(r.method, mList);

    const modList = modelBuckets.get(r.destinationModel) ?? [];
    modList.push(r);
    modelBuckets.set(r.destinationModel, modList);

    if (r.failureCategory) {
      failureCategoryCounts.set(r.failureCategory, (failureCategoryCounts.get(r.failureCategory) ?? 0) + 1);
    }

    if (r.blindScores || r.dimensionScores.some((d) => !d.isDeterministic)) {
      humanEvaluationCount += 1;
    }
  }

  const perMethodSummaries: MethodSummary[] = Array.from(methodBuckets.entries()).map(
    ([method, items]) => ({
      method,
      sampleSize: items.length,
      meanContinuityScore: Number(
        (items.reduce((acc, i) => acc + i.continuityScore, 0) / items.length).toFixed(4),
      ),
      meanEstimatedTokens: Math.round(
        items.reduce((acc, i) => acc + i.estimatedTokens, 0) / items.length,
      ),
    }),
  );

  const perModelSummaries: ModelSummary[] = Array.from(modelBuckets.entries()).map(
    ([destinationModel, items]) => ({
      destinationModel,
      sampleSize: items.length,
      meanContinuityScore: Number(
        (items.reduce((acc, i) => acc + i.continuityScore, 0) / items.length).toFixed(4),
      ),
    }),
  );

  return {
    generatedAt: new Date().toISOString(),
    evaluated,
    statusNote,
    metricDisclaimer: METRIC_DISCLAIMER,
    weightsUsed: weights,
    sampleSize: results.length,
    perTestResults: results,
    perMethodSummaries,
    perModelSummaries,
    failureCategories: Object.fromEntries(failureCategoryCounts),
    humanEvaluationCount,
    experimentalLimitations: DEFAULT_LIMITATIONS,
  };
}
