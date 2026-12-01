import type {
  CaptureErrorCode,
  CaptureMethod,
  CaptureSourceType,
  CaptureWarningCode,
  ContentAvailability,
  MessageRole,
  PlatformId,
} from './capture';

export const CIR_SCHEMA_VERSION = 1 as const;

export type CIRSchemaVersion = typeof CIR_SCHEMA_VERSION;

export type AssertionStatus =
  | 'explicitly-stated'
  | 'suggested-by-assistant'
  | 'confirmed-by-user'
  | 'heuristically-inferred'
  | 'superseded'
  | 'rejected'
  | 'unknown';

export type ConflictStatus = 'none' | 'conflicted' | 'resolved';

export type ExtractionMethod =
  'direct-capture' | 'pattern-match' | 'heuristic' | 'user-confirmation' | 'manual-annotation';

export interface EvidenceLocation {
  blockId: string | null;
  startOffset: number | null;
  endOffset: number | null;
  lineStart: number | null;
  lineEnd: number | null;
}

export interface ContextEvidence {
  evidenceId: string;
  conversationId: string;
  sourceMessageId: string;
  sourceVersionId?: string | undefined;
  supportingText: string;
  sourceRole: MessageRole;
  evidenceLocation: EvidenceLocation | null;
  extractionMethod: ExtractionMethod;
  assertionStatus: AssertionStatus;
  conflictStatus: ConflictStatus;
  timestamp: string | null;
}

export interface SourceReference {
  platform: PlatformId;
  conversationId: string | null;
  messageId: string | null;
  parentMessageId: string | null;
  nodeId: string | null;
  url: string | null;
}

export interface Attachment {
  id: string;
  sourceId: string | null;
  name: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  availability: ContentAvailability;
  sourceRef: string | null;
  unavailableReason: string | null;
}

export interface Citation {
  id: string;
  title: string | null;
  url: string | null;
  snippet: string | null;
}

interface BaseContentBlock {
  id: string;
  contentHash: string;
  rawPayload: string | null;
}

export interface PlainTextContentBlock extends BaseContentBlock {
  type: 'plain-text';
  text: string;
}

export interface MarkdownContentBlock extends BaseContentBlock {
  type: 'markdown';
  markdown: string;
}

export interface CodeContentBlock extends BaseContentBlock {
  type: 'code';
  language: string | null;
  code: string;
  fenceLength: number;
}

export interface TableContentBlock extends BaseContentBlock {
  type: 'table';
  headers: string[];
  rows: string[][];
  markdown: string;
}

export interface MathContentBlock extends BaseContentBlock {
  type: 'math';
  expression: string;
  displayMode: 'inline' | 'block';
  notation: 'latex' | 'mathml' | 'unknown';
}

export interface ImageRefContentBlock extends BaseContentBlock {
  type: 'image-ref';
  altText: string | null;
  url: string | null;
  assetPointer: string | null;
  mimeType: string | null;
}

export interface DocumentRefContentBlock extends BaseContentBlock {
  type: 'doc-ref';
  title: string | null;
  url: string | null;
  mimeType: string | null;
  attachmentId: string | null;
}

export interface HyperlinkContentBlock extends BaseContentBlock {
  type: 'hyperlink';
  text: string | null;
  url: string;
}

export interface ArtifactContentBlock extends BaseContentBlock {
  type: 'artifact';
  sourceId: string | null;
  title: string | null;
  contentType: string | null;
  language: string | null;
  availability: ContentAvailability;
  content: string | null;
}

export interface UnknownContentBlock extends BaseContentBlock {
  type: 'unknown';
  originalType: string | null;
  reason: string;
}

export type ContentBlock =
  | PlainTextContentBlock
  | MarkdownContentBlock
  | CodeContentBlock
  | TableContentBlock
  | MathContentBlock
  | ImageRefContentBlock
  | DocumentRefContentBlock
  | HyperlinkContentBlock
  | ArtifactContentBlock
  | UnknownContentBlock;

export interface MessageVersion {
  versionId: string;
  versionIndex: number;
  createdAt: string | null;
  contentAvailability: ContentAvailability;
  normalizedText: string;
  rawContent: string | null;
  rawContentFormat: 'text' | 'markdown' | 'html' | 'json-part' | null;
  contentHash: string;
  blocks: ContentBlock[];
  attachments: Attachment[];
  citations: Citation[];
  isEdited: boolean;
  isRegenerated: boolean;
  modelSlug: string | null;
  supersedesVersionId: string | null;
}

export interface Message {
  id: string;
  orderIndex: number;
  role: MessageRole;
  roleLabel: string | null;
  timestamp: string | null;
  branchId: string | null;
  isActiveBranch: boolean;
  parentMessageId: string | null;
  activeVersionId: string;
  versions: MessageVersion[];
  sourceRef: SourceReference;
  metadata: Record<string, unknown>;
}

export interface ConversationBranch {
  branchId: string;
  parentMessageId: string | null;
  messageIds: string[];
  messageCount: number;
  isActive: boolean;
}

export interface CaptureWarning {
  code: CaptureWarningCode;
  severity: 'info' | 'warning' | 'error';
  message: string;
  messageId: string | null;
}

export interface CaptureMetadata {
  captureId: string;
  capturedAt: string;
  platform: PlatformId;
  sourceType: CaptureSourceType;
  captureMethod: CaptureMethod;
  sourceUrl: string | null;
  sourceFilename: string | null;
  capturedMessageCount: number;
  completenessVerified: boolean;
  verificationReason: string;
  missingOrUnsupportedContent: string[];
  duplicateRecords: string[];
  warnings: CaptureWarning[];
}

export interface UserPreference {
  id: string;
  category: string;
  key: string;
  value: string;
  confidence: number;
  evidence: ContextEvidence[];
}

export interface ContextFact {
  id: string;
  subject: string;
  predicate: string;
  object: string;
  statement: string;
  confidence: number;
  evidence: ContextEvidence[];
}

export interface ContextDecision {
  id: string;
  topic: string;
  decision: string;
  rationale: string | null;
  alternatives: string[];
  status: 'active' | 'superseded' | 'reverted';
  evidence: ContextEvidence[];
}

export interface ContextCorrection {
  id: string;
  targetDescription: string;
  previousClaim: string;
  correctedClaim: string;
  evidence: ContextEvidence[];
}

export interface RejectedApproach {
  id: string;
  approach: string;
  reason: string | null;
  evidence: ContextEvidence[];
}

export interface TaskState {
  id: string;
  title: string;
  status: 'pending' | 'in-progress' | 'completed' | 'blocked' | 'cancelled';
  details: string | null;
  dependencies: string[];
  evidence: ContextEvidence[];
}

export interface SessionCheckpoint {
  id: string;
  createdAt: string;
  activeBranchId: string | null;
  lastMessageId: string | null;
  continuationPoint: string | null;
  pendingTaskIds: string[];
  evidence: ContextEvidence[];
}

export interface ReferenceMapping {
  id: string;
  phrase: string;
  resolvedTargetId: string | null;
  resolvedTargetType: 'message' | 'artifact' | 'decision' | 'task' | 'file' | 'unknown';
  resolvedSummary: string | null;
  evidence: ContextEvidence[];
}

export interface ContextDNA {
  conversationId: string;
  generatedAt: string | null;
  preferences: UserPreference[];
  facts: ContextFact[];
  decisions: ContextDecision[];
  corrections: ContextCorrection[];
  rejectedApproaches: RejectedApproach[];
  tasks: TaskState[];
  checkpoints: SessionCheckpoint[];
  references: ReferenceMapping[];
}

export interface ContextDelta {
  deltaId: string;
  baseConversationId: string;
  fromCheckpointId: string | null;
  toCheckpointId: string | null;
  createdAt: string;
  addedMessageIds: string[];
  updatedMessageIds: string[];
  addedFactIds: string[];
  addedDecisionIds: string[];
  supersededDecisionIds: string[];
  updatedTaskIds: string[];
}

export interface IntegrityIssue {
  code: string;
  severity: 'info' | 'warning' | 'error';
  message: string;
  targetId: string | null;
}

export interface IntegrityReport {
  conversationId: string;
  checkedAt: string;
  valid: boolean;
  totalMessages: number;
  verifiedHashes: number;
  issues: IntegrityIssue[];
}

export interface Conversation {
  schemaVersion: CIRSchemaVersion;
  id: string;
  sourceConversationId: string | null;
  title: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  rawSource: string;
  captureMetadata: CaptureMetadata;
  branches: ConversationBranch[];
  messages: Message[];
  contextDna: ContextDNA;
  deltas: ContextDelta[];
  integrityReport: IntegrityReport | null;
}

export type CIRValidationErrorCode =
  | 'INVALID_JSON'
  | 'SCHEMA_VALIDATION_ERROR'
  | 'UNSUPPORTED_SCHEMA_VERSION'
  | 'MIGRATION_ERROR'
  | 'ROUND_TRIP_MISMATCH'
  | CaptureErrorCode;

export interface CIRValidationIssue {
  path: string;
  message: string;
}

export interface CIRValidationError {
  code: CIRValidationErrorCode;
  message: string;
  issues: CIRValidationIssue[];
}
