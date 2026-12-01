export type PlatformId =
  | 'chatgpt'
  | 'claude'
  | 'gemini'
  | 'perplexity'
  | 'deepseek'
  | 'generic-json'
  | 'markdown'
  | 'pasted-text'
  | 'unknown';

export type CaptureSourceType =
  | 'chatgpt-export'
  | 'generic-json'
  | 'markdown-transcript'
  | 'pasted-text'
  | 'html-fragment'
  | 'live-dom';

export type CaptureMethod = 'file-import' | 'text-paste' | 'html-conversion' | 'user-selection' | 'authorized-dom';

export type MessageRole = 'user' | 'assistant' | 'system' | 'tool' | 'unknown';

export type ContentAvailability = 'available' | 'empty' | 'unavailable';

export interface CodeBlockRecord {
  language: string | null;
  code: string;
  fenceLength: number;
}

export interface AttachmentReference {
  id: string | null;
  name: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  availability: ContentAvailability;
  sourceRef: string | null;
  unavailableReason: string | null;
}

export interface ArtifactRecord {
  id: string | null;
  title: string | null;
  contentType: string | null;
  language: string | null;
  availability: ContentAvailability;
  content: string | null;
}

export interface CitationRecord {
  title: string | null;
  url: string | null;
  snippet: string | null;
}

export interface SourceReference {
  platform: PlatformId;
  conversationId: string | null;
  messageId: string | null;
  parentMessageId: string | null;
  nodeId: string | null;
  url: string | null;
}

export interface CapturedMessage {
  id: string;
  orderIndex: number;
  role: MessageRole;
  roleLabel: string | null;
  timestamp: string | null;
  contentAvailability: ContentAvailability;
  content: string;
  rawContent: string | null;
  rawContentFormat: 'text' | 'markdown' | 'html' | 'json-part' | null;
  codeBlocks: CodeBlockRecord[];
  attachments: AttachmentReference[];
  artifacts: ArtifactRecord[];
  citations: CitationRecord[];
  isEdited: boolean;
  isRegenerated: boolean;
  branchId: string | null;
  isActiveBranch: boolean;
  modelSlug: string | null;
  sourceRef: SourceReference;
  metadata: Record<string, unknown>;
}

export interface BranchSummary {
  branchId: string;
  parentMessageId: string | null;
  messageCount: number;
  isActive: boolean;
}

export type CaptureWarningCode =
  | 'MALFORMED_TIMESTAMP'
  | 'UNAVAILABLE_ATTACHMENT'
  | 'UNAVAILABLE_CONTENT'
  | 'DUPLICATE_MESSAGE'
  | 'BRANCHED_CONVERSATION'
  | 'HIDDEN_SYSTEM_NODE_SKIPPED'
  | 'UNATTRIBUTED_SPEAKER_TURNS'
  | 'PARTIAL_PARSE'
  | 'LOSSY_CONVERSION_RISK'
  | 'MULTI_CONVERSATION_SELECTION'
  | 'UNVERIFIABLE_COMPLETENESS'
  | 'UNSUPPORTED_CONTENT_TYPE';

export interface CaptureWarning {
  code: CaptureWarningCode;
  severity: 'info' | 'warning' | 'error';
  message: string;
  messageId: string | null;
}

export interface CompletenessReport {
  sourceType: CaptureSourceType;
  captureMethod: CaptureMethod;
  capturedMessageCount: number;
  missingOrUnsupportedContent: string[];
  duplicateRecords: string[];
  unavailableAttachments: AttachmentReference[];
  detectedBranches: BranchSummary[];
  warnings: CaptureWarning[];
  completenessVerified: boolean;
  verificationReason: string;
}

export interface CapturedConversation {
  schemaVersion: 1;
  captureId: string;
  capturedAt: string;
  platform: PlatformId;
  conversationId: string | null;
  title: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  sourceUrl: string | null;
  sourceFilename: string | null;
  rawSource: string;
  messages: CapturedMessage[];
  completeness: CompletenessReport;
}

export interface PlatformCapabilities {
  platform: PlatformId;
  displayName: string;
  supportsImport: boolean;
  supportsLiveDomExtraction: boolean;
  authorizedDomOnly: boolean;
  canExtractTimestamps: boolean;
  canExtractBranches: boolean;
  canExtractAttachments: boolean;
  canExtractArtifacts: boolean;
  canExtractCitations: boolean;
  canVerifyCompleteness: boolean;
  notes: string;
}

/** UTF-16 offsets into the exact raw selected text, explicitly labeled by the user. */
export interface ReviewedTurnRange {
  startOffset: number;
  endOffset: number;
  role: 'user' | 'assistant';
}

export interface CaptureInput {
  reviewedTurns?: ReviewedTurnRange[] | undefined;
  rawContent: string;
  filename?: string | undefined;
  mimeType?: string | undefined;
  sourceUrl?: string | undefined;
  preferredAdapterId?: string | undefined;
  conversationIndex?: number | undefined;
  conversationId?: string | undefined;
  captureMethod?: CaptureMethod | undefined;
}

export interface CompatibilityResult {
  compatible: boolean;
  confidence: number;
  reason: string;
}

export type CaptureErrorCode =
  'EMPTY_INPUT' | 'MALFORMED_JSON' | 'UNSUPPORTED_FORMAT' | 'VALIDATION_ERROR' | 'ADAPTER_ERROR';

export interface CaptureError {
  code: CaptureErrorCode;
  message: string;
  details?: string[] | undefined;
}

export type CaptureResult =
  { ok: true; conversation: CapturedConversation } | { ok: false; error: CaptureError };
