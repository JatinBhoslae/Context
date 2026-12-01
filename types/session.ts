
import type { NegativeMemoryRecord } from './behavior';
import type { ContextEvidence, Message } from './cir';

import type {
  CompiledContextOutput,
  CRPSectionId,
} from './compiler';

import type {
  ContextDNAExtractionResult,
  DecisionLedgerEntry,
} from './contextDna';

import type {
  DetailedSessionCheckpoint,
  StateTaskItem,
} from './sessionState';

import type {
  TokenEstimationReport,
} from '../core/tokenization/tokenManager';

export const SESSION_PACKAGE_VERSION = 1 as const;

export type TransferMode =
  | 'full-session'
  | 'incremental-delta'
  | 'checkpoint';

export interface SourceConversationConnection {
  connectionId: string;
  platform: string;
  sourceConversationId: string | null;
  branchId: string;
  importedAt: string;
  messageCount: number;
}

export interface SessionVersionRecord {
  version: number;
  createdAt: string;
  summary: string;
  branchId: string;
  messageCount: number;
}

export interface CompilationRecord {
  compilationId: string;
  compiledAt: string;
  sessionVersion: number;
  protocolVersion: string;
  mode: CompiledContextOutput['mode'];
  contentIntegrityHash: string;
}

export interface SessionDelta {
  deltaId: string;
  sessionId: string;
  baseSessionVersion: number;
  targetSessionVersion: number;
  createdAt: string;

  addedMessageIds: string[];
  updatedMessageIds: string[];

  newDecisionIds: string[];
  supersededDecisionIds: string[];

  rejectedApproachIds: string[];
  newCorrectionIds: string[];
  updatedPreferenceIds: string[];

  newTechnicalArtifacts: string[];
  resolvedErrorIds: string[];

  changedTaskIds: string[];
  updatedCheckpointId: string | null;

  evidence: ContextEvidence[];
}

/** Observed local session state, not a claim about unseen provider edit history. */
export interface SessionRevisionSnapshot {
  version: number;
  createdAt: string;
  title: string;
  activeBranchId: string;
  messages: Message[];
  sourceConnections: SourceConversationConnection[];
}

export interface LogicalSession {
  schemaVersion: typeof SESSION_PACKAGE_VERSION;

  sessionId: string;
  title: string;
  version: number;

  createdAt: string;
  updatedAt: string;

  activeBranchId: string;

  sourceConnections: SourceConversationConnection[];
  messages: Message[];

  checkpoints: DetailedSessionCheckpoint[];
  versionHistory: SessionVersionRecord[];

  contextDna: ContextDNAExtractionResult | null;
  decisions: DecisionLedgerEntry[];
  negativeMemory: NegativeMemoryRecord[];
  tasks: StateTaskItem[];

  retainedSnapshots?: SessionRevisionSnapshot[] | undefined;
  compilationRecords: CompilationRecord[];
  deltas: SessionDelta[];
}

export interface SessionMergePreview {
  sessionId: string;
  sourceBranchId: string;
  targetBranchId: string;

  conflictingDecisions: Array<{
    subject: string;
    sourceDecision: DecisionLedgerEntry;
    targetDecision: DecisionLedgerEntry;
  }>;

  conflictingTasks: Array<{
    title: string;
    sourceTask: StateTaskItem;
    targetTask: StateTaskItem;
  }>;

  requiresUserReview: boolean;
  warnings?: string[] | undefined;
}

/**
 * Metadata describing a generated session transfer.
 */
export interface TransferCompilationMetadata {
  tokenEstimate: number;
  characterCount: number;
  contentIntegrityHash: string;

  tokenReport?: TokenEstimationReport | undefined;

  includedMessageIds: string[];
  omittedMessageIds: string[];
  mandatoryMessageIds?: string[] | undefined;
  partialMessageIds?: string[] | undefined;

  includedSections: CRPSectionId[];
  omittedSections?: CRPSectionId[] | undefined;

  availablePromptBudgetTokens?: number | undefined;
  oversized?: boolean | undefined;

  privacyApplied: boolean;
  redactionCount: number;
}

export interface TransferResult {
  mode: TransferMode;

  recommendedFallback: TransferMode | null;
  requiredBaseVersion: number | null;

  sessionVersion: number;

  prompt: string;
  delta: SessionDelta | null;

  warnings: string[];

  compilation?: TransferCompilationMetadata | undefined;
}
