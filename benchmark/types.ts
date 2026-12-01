export type ContextMethod =
  'fresh' | 'summary' | 'transcript' | 'contextos-full' | 'contextos-focused';

export type CCBDimension =
  | 'factual-recall'
  | 'decision-retention'
  | 'superseded-decisions'
  | 'negative-memory'
  | 'preference-retention'
  | 'style-consistency'
  | 'task-continuity'
  | 'reference-resolution'
  | 'technical-continuity'
  | 'temporal-reasoning'
  | 'missing-information'
  | 'unsupported-assumptions';

export type ConversationCategory =
  | 'software-development'
  | 'debugging'
  | 'technical-architecture'
  | 'exam-preparation'
  | 'sequential-learning'
  | 'product-planning'
  | 'long-research'
  | 'changing-requirements'
  | 'multi-session'
  | 'contradictory-preferences'
  | 'ambiguous-references';

export type ConversationLengthClass = 'short' | 'medium' | 'long';

/**
 * Configurable weights for the proposed Conversation Continuity Score.
 * NOTE: This is a project-defined metric, not an established scientific standard.
 */
export interface CCBWeights {
  factualRecall: number;
  taskContinuity: number;
  decisionRetention: number;
  preferenceRetention: number;
  styleConsistency: number;
  negativeMemory: number;
  referenceResolution: number;
  uncertaintyHandling: number;
}

export const DEFAULT_CCB_WEIGHTS: CCBWeights = {
  factualRecall: 0.2,
  taskContinuity: 0.2,
  decisionRetention: 0.15,
  preferenceRetention: 0.1,
  styleConsistency: 0.1,
  negativeMemory: 0.1,
  referenceResolution: 0.1,
  uncertaintyHandling: 0.05,
};

export interface FollowUpTest {
  id: string;
  fixtureId: string;
  question: string;
  dimension: CCBDimension;
  expectedKeywords: string[];
  forbiddenKeywords?: string[] | undefined;
  rubric: string;
  isDeterministic: boolean;
}

export interface BenchmarkFixture {
  id: string;
  title: string;
  category: ConversationCategory;
  lengthClass: ConversationLengthClass;
  /** Raw source transcript only; kept strictly separate from benchmark answers. */
  rawTranscript: string;
  /** Optional conventional AI summary for Baseline B comparison. */
  conventionalSummary?: string | undefined;
  /** Ground-truth expectations kept separate from context generation inputs. */
  groundTruth: {
    expectedFacts: string[];
    expectedDecisions: string[];
    expectedPreferences: string[];
    followUpTests: FollowUpTest[];
  };
}

export interface PromptPackage {
  fixtureId: string;
  method: ContextMethod;
  promptText: string;
  characterCount: number;
  estimatedTokens: number;
  generatedAt: string;
}

export interface BlindAssessmentScores {
  feelsLikeContinuation: number;
  understandsWorkingState: number;
  respectsEarlierCorrections: number;
  requiresUnnecessaryReexplanation: number;
  usesEstablishedStyle: number;
}

export interface BlindEvaluationItem {
  blindId: string;
  fixtureId: string;
  /** Hidden from evaluator during blind review; used only when unblinding. */
  actualMethod: ContextMethod;
  promptText: string;
  estimatedTokens: number;
  presentationOrder: number;
}

export type AblationMode =
  | 'transcript-only'
  | 'transcript-plus-protocol'
  | 'without-behavioral-fingerprint'
  | 'without-negative-memory'
  | 'without-decision-ledger'
  | 'without-session-checkpoint'
  | 'complete-context-dna';

export interface AblationPackage {
  fixtureId: string;
  ablationMode: AblationMode;
  promptText: string;
  characterCount: number;
  estimatedTokens: number;
}

export interface EvaluationResponse {
  fixtureId: string;
  testId: string;
  method: ContextMethod;
  destinationModel: string;
  responseText: string;
  humanScore?: number | undefined;
  blindScores?: BlindAssessmentScores | undefined;
  failureCategory?: string | undefined;
  notes?: string | undefined;
}

export interface DimensionScore {
  dimension: CCBDimension;
  score: number;
  isDeterministic: boolean;
}

export interface TestResult {
  fixtureId: string;
  testId: string;
  method: ContextMethod;
  destinationModel: string;
  dimensionScores: DimensionScore[];
  continuityScore: number;
  /** Legacy response token count, not the input prompt cost. */
  estimatedTokens: number;
  blindScores?: BlindAssessmentScores | undefined;
  failureCategory?: string | undefined;
}

export interface MethodSummary {
  method: ContextMethod;
  sampleSize: number;
  meanContinuityScore: number;
  /** Legacy mean response token count. */
  meanEstimatedTokens: number;
}

export interface ModelSummary {
  destinationModel: string;
  sampleSize: number;
  meanContinuityScore: number;
}

export interface BenchmarkReport {
  generatedAt: string;
  evaluated: boolean;
  statusNote: string;
  metricDisclaimer: string;
  weightsUsed: CCBWeights;
  sampleSize: number;
  perTestResults: TestResult[];
  perMethodSummaries: MethodSummary[];
  perModelSummaries: ModelSummary[];
  failureCategories: Record<string, number>;
  humanEvaluationCount: number;
  experimentalLimitations: string[];
}
