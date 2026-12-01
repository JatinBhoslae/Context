import { z } from 'zod';

export const PlatformIdSchema = z.enum([
  'chatgpt',
  'claude',
  'gemini',
  'perplexity',
  'deepseek',
  'generic-json',
  'markdown',
  'pasted-text',
  'unknown',
]);

export const CaptureSourceTypeSchema = z.enum([
  'chatgpt-export',
  'generic-json',
  'markdown-transcript',
  'pasted-text',
  'html-fragment',
  'live-dom',
]);

export const CaptureMethodSchema = z.enum([
  'file-import',
  'text-paste',
  'html-conversion',
  'user-selection',
  'authorized-dom',
]);

export const MessageRoleSchema = z.enum(['user', 'assistant', 'system', 'tool', 'unknown']);

export const ContentAvailabilitySchema = z.enum(['available', 'empty', 'unavailable']);

export const CodeBlockRecordSchema = z.object({
  language: z.string().nullable(),
  code: z.string(),
  fenceLength: z.number().int().min(3),
});

export const AttachmentReferenceSchema = z.object({
  id: z.string().nullable(),
  name: z.string().nullable(),
  mimeType: z.string().nullable(),
  sizeBytes: z.number().nonnegative().nullable(),
  availability: ContentAvailabilitySchema,
  sourceRef: z.string().nullable(),
  unavailableReason: z.string().nullable(),
});

export const ArtifactRecordSchema = z.object({
  id: z.string().nullable(),
  title: z.string().nullable(),
  contentType: z.string().nullable(),
  language: z.string().nullable(),
  availability: ContentAvailabilitySchema,
  content: z.string().nullable(),
});

export const CitationRecordSchema = z.object({
  title: z.string().nullable(),
  url: z.string().nullable(),
  snippet: z.string().nullable(),
});

export const SourceReferenceSchema = z.object({
  platform: PlatformIdSchema,
  conversationId: z.string().nullable(),
  messageId: z.string().nullable(),
  parentMessageId: z.string().nullable(),
  nodeId: z.string().nullable(),
  url: z.string().nullable(),
});

export const CapturedMessageSchema = z.object({
  id: z.string().min(1),
  orderIndex: z.number().int().nonnegative(),
  role: MessageRoleSchema,
  roleLabel: z.string().nullable(),
  timestamp: z.string().nullable(),
  contentAvailability: ContentAvailabilitySchema,
  content: z.string(),
  rawContent: z.string().nullable(),
  rawContentFormat: z.enum(['text', 'markdown', 'html', 'json-part']).nullable(),
  codeBlocks: z.array(CodeBlockRecordSchema),
  attachments: z.array(AttachmentReferenceSchema),
  artifacts: z.array(ArtifactRecordSchema),
  citations: z.array(CitationRecordSchema),
  isEdited: z.boolean(),
  isRegenerated: z.boolean(),
  branchId: z.string().nullable(),
  isActiveBranch: z.boolean(),
  modelSlug: z.string().nullable(),
  sourceRef: SourceReferenceSchema,
  metadata: z.record(z.string(), z.unknown()),
});

export const BranchSummarySchema = z.object({
  branchId: z.string().min(1),
  parentMessageId: z.string().nullable(),
  messageCount: z.number().int().nonnegative(),
  isActive: z.boolean(),
});

export const CaptureWarningCodeSchema = z.enum([
  'MALFORMED_TIMESTAMP',
  'UNAVAILABLE_ATTACHMENT',
  'UNAVAILABLE_CONTENT',
  'DUPLICATE_MESSAGE',
  'BRANCHED_CONVERSATION',
  'HIDDEN_SYSTEM_NODE_SKIPPED',
  'UNATTRIBUTED_SPEAKER_TURNS',
  'PARTIAL_PARSE',
  'LOSSY_CONVERSION_RISK',
  'MULTI_CONVERSATION_SELECTION',
  'UNVERIFIABLE_COMPLETENESS',
  'UNSUPPORTED_CONTENT_TYPE',
]);

export const CaptureWarningSchema = z.object({
  code: CaptureWarningCodeSchema,
  severity: z.enum(['info', 'warning', 'error']),
  message: z.string().min(1),
  messageId: z.string().nullable(),
});

export const CompletenessReportSchema = z.object({
  sourceType: CaptureSourceTypeSchema,
  captureMethod: CaptureMethodSchema,
  capturedMessageCount: z.number().int().nonnegative(),
  missingOrUnsupportedContent: z.array(z.string()),
  duplicateRecords: z.array(z.string()),
  unavailableAttachments: z.array(AttachmentReferenceSchema),
  detectedBranches: z.array(BranchSummarySchema),
  warnings: z.array(CaptureWarningSchema),
  completenessVerified: z.boolean(),
  verificationReason: z.string().min(1),
});

export const CapturedConversationSchema = z.object({
  schemaVersion: z.literal(1),
  captureId: z.string().min(1),
  capturedAt: z.iso.datetime(),
  platform: PlatformIdSchema,
  conversationId: z.string().nullable(),
  title: z.string().nullable(),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
  sourceUrl: z.string().nullable(),
  sourceFilename: z.string().nullable(),
  rawSource: z.string(),
  messages: z.array(CapturedMessageSchema),
  completeness: CompletenessReportSchema,
});

export const CaptureInputSchema = z.object({
  reviewedTurns: z.array(z.object({
    startOffset: z.number().int().nonnegative(),
    endOffset: z.number().int().positive(),
    role: z.enum(['user', 'assistant']),
  })).max(5000).optional(),
  rawContent: z.string(),
  filename: z.string().optional(),
  mimeType: z.string().optional(),
  sourceUrl: z.string().optional(),
  preferredAdapterId: z.string().optional(),
  conversationIndex: z.number().int().nonnegative().optional(),
  conversationId: z.string().optional(),
  captureMethod: CaptureMethodSchema.optional(),
});

/** User-reviewed, local rich clipboard fragment, deliberately unable to claim provider identity. */
export const StructuredClipboardEnvelopeSchema = z.strictObject({
  title: z.literal('Reviewed rich clipboard fragment'),
  messages: z.array(z.strictObject({ role: z.enum(['user', 'assistant']), content: z.string().min(1) })).min(2).max(2000),
});
