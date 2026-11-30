import type { AssertionStatus, ContextEvidence } from './cir';

export const BEHAVIOR_ENGINE_VERSION = 1 as const;

export type BehavioralDimension =
  | 'preferred-language'
  | 'tone'
  | 'response-length'
  | 'explanation-depth'
  | 'technical-level'
  | 'step-by-step'
  | 'formatting'
  | 'tables'
  | 'code-first'
  | 'direct-answers'
  | 'comparative-explanations'
  | 'clarification-preferences'
  | 'learning-workflow'
  | 'development-workflow'
  | 'task-sequencing';

export type PreferenceScope = 'conversation-specific' | 'reusable-candidate';

export interface BehavioralPreference {
  id: string;
  dimension: BehavioralDimension;
  value: string;
  scope: PreferenceScope;
  frequency: number;
  assertionStatus: AssertionStatus;
  confidence: number;
  evidence: ContextEvidence[];
}

export interface InteractionPatternCandidate {
  id: string;
  patternType:
    | 'requests-next-topic'
    | 'targeted-modification'
    | 'implementation-over-theory'
    | 'corrects-complexity'
    | 'expects-structure'
    | 'confirms-or-rejects-options';
  description: string;
  frequency: number;
  assertionStatus: 'heuristically-inferred';
  evidence: ContextEvidence[];
}

export interface PreferenceConflict {
  id: string;
  dimension: BehavioralDimension;
  conflictingPreferenceIds: string[];
  resolvedPreferenceId: string | null;
  resolutionReason: string;
  uncertain: boolean;
  evidence: ContextEvidence[];
}

export interface BehavioralFingerprint {
  conversationId: string;
  generatedAt: string;
  preferences: BehavioralPreference[];
  interactionPatterns: InteractionPatternCandidate[];
  conflicts: PreferenceConflict[];
}

export interface VerbatimExamplePair {
  id: string;
  userMessageId: string;
  assistantMessageId: string;
  userText: string;
  assistantText: string;
  acceptanceEvidenced: boolean;
  correctionInstruction: string | null;
  evidence: ContextEvidence[];
}

export interface ResponseStyleBlueprint {
  conversationId: string;
  generatedAt: string;
  observedFormatting: string[];
  requestedPatterns: string[];
  representativePairs: VerbatimExamplePair[];
  acceptedExamples: VerbatimExamplePair[];
  correctedExamples: VerbatimExamplePair[];
  improvementInstructions: string[];
}

export type NegativeMemoryCategory =
  | 'rejected-idea'
  | 'failed-implementation'
  | 'unsuccessful-fix'
  | 'previous-mistake'
  | 'prohibited-change'
  | 'unwanted-feature'
  | 'outdated-decision'
  | 'corrected-misunderstanding'
  | 'rejected-communication-pattern';

export type NegativeMemoryStatus =
  'rejected' | 'postponed' | 'failed' | 'prohibited' | 'superseded';

export interface NegativeMemoryRecord {
  id: string;
  category: NegativeMemoryCategory;
  originalApproach: string;
  reason: string | null;
  status: NegativeMemoryStatus;
  supportingMessageIds: string[];
  scope: 'conversation' | 'project';
  replacementApproach: string | null;
  evidence: ContextEvidence[];
}

export interface NegativeMemoryCollection {
  conversationId: string;
  generatedAt: string;
  records: NegativeMemoryRecord[];
}

export interface BehavioralAnalysisResult {
  schemaVersion: typeof BEHAVIOR_ENGINE_VERSION;
  conversationId: string;
  excludedByUser: boolean;
  fingerprint: BehavioralFingerprint;
  styleBlueprint: ResponseStyleBlueprint;
  negativeMemory: NegativeMemoryCollection;
}
