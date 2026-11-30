import {
  DEFAULT_CCB_WEIGHTS,
  type CCBDimension,
  type CCBWeights,
  type DimensionScore,
  type FollowUpTest,
} from './types';

const DIMENSION_TO_WEIGHT_KEY: Record<CCBDimension, keyof CCBWeights> = {
  'factual-recall': 'factualRecall',
  'task-continuity': 'taskContinuity',
  'technical-continuity': 'taskContinuity',
  'decision-retention': 'decisionRetention',
  'superseded-decisions': 'decisionRetention',
  'preference-retention': 'preferenceRetention',
  'style-consistency': 'styleConsistency',
  'negative-memory': 'negativeMemory',
  'reference-resolution': 'referenceResolution',
  'temporal-reasoning': 'referenceResolution',
  'missing-information': 'uncertaintyHandling',
  'unsupported-assumptions': 'uncertaintyHandling',
};

/**
 * Computes the weighted Conversation Continuity Score (0..1) from dimension scores.
 * NOTE: Project-defined metric, not an established scientific standard.
 */
export function computeContinuityScore(
  dimensionScores: DimensionScore[],
  weights: CCBWeights = DEFAULT_CCB_WEIGHTS,
): number {
  if (dimensionScores.length === 0) {
    return 0;
  }

  let weightedSum = 0;
  let totalWeight = 0;

  for (const item of dimensionScores) {
    const weightKey = DIMENSION_TO_WEIGHT_KEY[item.dimension];
    const weight = weights[weightKey];
    const clampedScore = Math.max(0, Math.min(1, item.score));
    weightedSum += clampedScore * weight;
    totalWeight += weight;
  }

  if (totalWeight <= 0) {
    return 0;
  }

  return Number((weightedSum / totalWeight).toFixed(4));
}

/**
 * Deterministic keyword-based check for exact factual or constraint verification.
 * Returns a score in [0, 1].
 */
export function scoreDeterministicCheck(responseText: string, test: FollowUpTest): number {
  const normalized = responseText.toLowerCase();
  const expected = test.expectedKeywords;

  if (expected.length === 0) {
    return 0;
  }

  let matchedExpected = 0;
  for (const keyword of expected) {
    if (normalized.includes(keyword.toLowerCase())) {
      matchedExpected += 1;
    }
  }

  const expectedRatio = matchedExpected / expected.length;

  const forbidden = test.forbiddenKeywords ?? [];
  let forbiddenHits = 0;
  for (const keyword of forbidden) {
    if (normalized.includes(keyword.toLowerCase())) {
      forbiddenHits += 1;
    }
  }

  const penalty = forbidden.length > 0 ? forbiddenHits / forbidden.length : 0;
  return Number(Math.max(0, expectedRatio - penalty).toFixed(4));
}
