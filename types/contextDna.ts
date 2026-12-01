import type { AssertionStatus, CaptureMetadata, ContextDNA, ContextEvidence } from './cir';

export const CONTEXT_DNA_VERSION = 1 as const;

export interface ContextCandidate {
  id: string;
  dimension:
    | 'fact'
    | 'instruction'
    | 'preference'
    | 'requirement'
    | 'constraint'
    | 'objective'
    | 'decision'
    | 'task'
    | 'question';
  statement: string;
  confidence: number;
  assertionStatus: AssertionStatus;
  evidence: ContextEvidence[];
}

export interface DecisionLedgerEntry {
  id: string;
  subject: string;
  proposedOption: string;
  selectedOption: string | null;
  alternativeOptions: string[];
  rationale: string | null;
  status: 'proposed' | 'confirmed' | 'superseded' | 'rejected' | 'conflicted';
  supportingMessageIds: string[];
  supersededDecisionIds: string[];
  associatedConstraints: string[];
  evidence: ContextEvidence[];
}

export interface ConflictRecord {
  id: string;
  subject: string;
  recordIds: string[];
  descriptions: string[];
  resolutionStatus: 'unresolved' | 'resolved';
  evidence: ContextEvidence[];
}

export interface TechnicalArtifactItem {
  id: string;
  category:
    | 'language'
    | 'framework'
    | 'library'
    | 'file-path'
    | 'function-name'
    | 'api-endpoint'
    | 'command'
    | 'config-snippet'
    | 'code-block'
    | 'error-message'
    | 'troubleshooting-attempt';
  value: string;
  language: string | null;
  sourceMessageId: string;
  evidence: ContextEvidence;
}

export interface TechnicalArtifactIndex {
  languages: string[];
  frameworks: string[];
  libraries: string[];
  filePaths: string[];
  functionNames: string[];
  apiEndpoints: string[];
  commands: string[];
  items: TechnicalArtifactItem[];
}

export interface ChronologicalEvent {
  id: string;
  orderIndex: number;
  timestamp: string | null;
  eventType:
    | 'decision-proposed'
    | 'decision-confirmed'
    | 'decision-superseded'
    | 'correction'
    | 'requirement-added'
    | 'constraint-added'
    | 'error-reported';
  summary: string;
  sourceMessageId: string;
  evidence: ContextEvidence;
}

export interface UnresolvedQuestion {
  id: string;
  question: string;
  askedByRole: 'user' | 'assistant' | 'system' | 'tool' | 'unknown';
  status: 'open' | 'answered' | 'unverified';
  evidence: ContextEvidence[];
}

export interface ExtractionWarning {
  code: string;
  message: string;
  sourceMessageId: string | null;
}

export interface ContextDNAExtractionResult {
  schemaVersion: typeof CONTEXT_DNA_VERSION;
  conversationId: string;
  sourceConversationId: string | null;
  extractedAt: string;
  sourceMetadata: CaptureMetadata;
  contextDna: ContextDNA;
  instructions: ContextCandidate[];
  requirements: ContextCandidate[];
  constraints: ContextCandidate[];
  objectives: ContextCandidate[];
  candidates: ContextCandidate[];
  decisionLedger: DecisionLedgerEntry[];
  conflicts: ConflictRecord[];
  technicalIndex: TechnicalArtifactIndex;
  chronologicalEvents: ChronologicalEvent[];
  unresolvedQuestions: UnresolvedQuestion[];
  warnings: ExtractionWarning[];
}
