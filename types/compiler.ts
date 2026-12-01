
import type {
  BehavioralFingerprint,
  NegativeMemoryCollection,
  ResponseStyleBlueprint,
} from './behavior';

import type {
  Conversation,
  IntegrityReport,
} from './cir';

import type {
  ContextDNAExtractionResult,
  DecisionLedgerEntry,
  TechnicalArtifactIndex,
} from './contextDna';

import type {
  ContextTimeline,
  ConversationState,
  ConversationalReferenceIndex,
  DetailedSessionCheckpoint,
} from './sessionState';

export const CRP_PROTOCOL_VERSION = 'CRP v1.0' as const;

export type CompilationMode =
  | 'full-continuity'
  | 'raw'
  | 'focused-continuity'
  | 'custom';

export type CompilerFormat =
  | 'markdown'
  | 'plain-text';

export type CRPSectionId =
  | 'A'
  | 'B'
  | 'C'
  | 'D'
  | 'E'
  | 'F'
  | 'G'
  | 'H'
  | 'I'
  | 'J'
  | 'K'
  | 'L'
  | 'M'
  | 'N';

export interface CompilerPrivacyOptions {
  excludeBehavioralContext?: boolean | undefined;
  redactSecrets?: boolean | undefined;
}

export interface ContextBudget {
  maxCharacters?: number | undefined;
  maxEstimatedTokens?: number | undefined;
}

export interface ContextCompilerInput {
  conversation: Conversation;
  contextDna: ContextDNAExtractionResult;

  behavioralFingerprint: BehavioralFingerprint;
  styleBlueprint: ResponseStyleBlueprint;
  negativeMemory: NegativeMemoryCollection;

  decisionLedger: DecisionLedgerEntry[];
  technicalIndex: TechnicalArtifactIndex;

  timeline: ContextTimeline;
  referenceIndex: ConversationalReferenceIndex;
  checkpoint: DetailedSessionCheckpoint;
  workingState?: ConversationState | undefined;

  integrityReport: IntegrityReport | null;

  privacyOptions?: CompilerPrivacyOptions | undefined;
  budget?: ContextBudget | undefined;

  nextUserRequest?: string | undefined;

  mode?: CompilationMode | undefined;
  format?: CompilerFormat | undefined;

  customSections?: CRPSectionId[] | undefined;
  includeEvidenceMarkers?: boolean | undefined;
}

export interface CompiledContextOutput {
  protocolVersion: typeof CRP_PROTOCOL_VERSION;

  mode: CompilationMode;
  format: CompilerFormat;

  prompt: string;

  characterCount: number;
  estimatedTokenCount: number;

  includedSections: CRPSectionId[];
  omittedSections?: CRPSectionId[] | undefined;

  includedMessageIds: string[];
  omittedMessageIds: string[];
  mandatoryMessageIds?: string[] | undefined;
  /** Subset of included IDs with only excerpts in the prompt. */
  partialMessageIds?: string[] | undefined;

  availablePromptBudgetTokens?: number | undefined;
  oversized?: boolean | undefined;

  warnings: string[];
  contentIntegrityHash: string;
}
