import { z } from 'zod';
import { CIR_SCHEMA_VERSION } from '../types/cir';
import {
  CaptureMethodSchema,
  CaptureSourceTypeSchema,
  CaptureWarningCodeSchema,
  ContentAvailabilitySchema,
  MessageRoleSchema,
  PlatformIdSchema,
} from './capture';

export const assertionStatusSchema = z.enum([
  'explicitly-stated',
  'suggested-by-assistant',
  'confirmed-by-user',
  'heuristically-inferred',
  'superseded',
  'rejected',
  'unknown',
]);

export const conflictStatusSchema = z.enum(['none', 'conflicted', 'resolved']);

export const extractionMethodSchema = z.enum([
  'direct-capture',
  'pattern-match',
  'heuristic',
  'user-confirmation',
  'manual-annotation',
]);

export const evidenceLocationSchema = z.object({
  blockId: z.string().nullable(),
  startOffset: z.number().int().nonnegative().nullable(),
  endOffset: z.number().int().nonnegative().nullable(),
  lineStart: z.number().int().positive().nullable(),
  lineEnd: z.number().int().positive().nullable(),
});

export const contextEvidenceSchema = z.object({
  evidenceId: z.string().min(1),
  conversationId: z.string().min(1),
  sourceMessageId: z.string().min(1),
  sourceVersionId: z.string().min(1).optional(),
  supportingText: z.string(),
  sourceRole: MessageRoleSchema,
  evidenceLocation: evidenceLocationSchema.nullable(),
  extractionMethod: extractionMethodSchema,
  assertionStatus: assertionStatusSchema,
  conflictStatus: conflictStatusSchema,
  timestamp: z.iso.datetime().nullable(),
});

export const sourceReferenceSchema = z.object({
  platform: PlatformIdSchema,
  conversationId: z.string().nullable(),
  messageId: z.string().nullable(),
  parentMessageId: z.string().nullable(),
  nodeId: z.string().nullable(),
  url: z.string().nullable(),
});

export const attachmentSchema = z.object({
  id: z.string().min(1),
  sourceId: z.string().nullable(),
  name: z.string().nullable(),
  mimeType: z.string().nullable(),
  sizeBytes: z.number().nonnegative().nullable(),
  availability: ContentAvailabilitySchema,
  sourceRef: z.string().nullable(),
  unavailableReason: z.string().nullable(),
});

export const citationSchema = z.object({
  id: z.string().min(1),
  title: z.string().nullable(),
  url: z.string().nullable(),
  snippet: z.string().nullable(),
});

const baseContentBlockFields = {
  id: z.string().min(1),
  contentHash: z.string().min(1),
  rawPayload: z.string().nullable(),
};

export const plainTextContentBlockSchema = z.object({
  ...baseContentBlockFields,
  type: z.literal('plain-text'),
  text: z.string(),
});

export const markdownContentBlockSchema = z.object({
  ...baseContentBlockFields,
  type: z.literal('markdown'),
  markdown: z.string(),
});

export const codeContentBlockSchema = z.object({
  ...baseContentBlockFields,
  type: z.literal('code'),
  language: z.string().nullable(),
  code: z.string(),
  fenceLength: z.number().int().min(3),
});

export const tableContentBlockSchema = z.object({
  ...baseContentBlockFields,
  type: z.literal('table'),
  headers: z.array(z.string()),
  rows: z.array(z.array(z.string())),
  markdown: z.string(),
});

export const mathContentBlockSchema = z.object({
  ...baseContentBlockFields,
  type: z.literal('math'),
  expression: z.string(),
  displayMode: z.enum(['inline', 'block']),
  notation: z.enum(['latex', 'mathml', 'unknown']),
});

export const imageRefContentBlockSchema = z.object({
  ...baseContentBlockFields,
  type: z.literal('image-ref'),
  altText: z.string().nullable(),
  url: z.string().nullable(),
  assetPointer: z.string().nullable(),
  mimeType: z.string().nullable(),
});

export const documentRefContentBlockSchema = z.object({
  ...baseContentBlockFields,
  type: z.literal('doc-ref'),
  title: z.string().nullable(),
  url: z.string().nullable(),
  mimeType: z.string().nullable(),
  attachmentId: z.string().nullable(),
});

export const hyperlinkContentBlockSchema = z.object({
  ...baseContentBlockFields,
  type: z.literal('hyperlink'),
  text: z.string().nullable(),
  url: z.string(),
});

export const artifactContentBlockSchema = z.object({
  ...baseContentBlockFields,
  type: z.literal('artifact'),
  sourceId: z.string().nullable(),
  title: z.string().nullable(),
  contentType: z.string().nullable(),
  language: z.string().nullable(),
  availability: ContentAvailabilitySchema,
  content: z.string().nullable(),
});

export const unknownContentBlockSchema = z.object({
  ...baseContentBlockFields,
  type: z.literal('unknown'),
  originalType: z.string().nullable(),
  reason: z.string(),
});

export const contentBlockSchema = z.discriminatedUnion('type', [
  plainTextContentBlockSchema,
  markdownContentBlockSchema,
  codeContentBlockSchema,
  tableContentBlockSchema,
  mathContentBlockSchema,
  imageRefContentBlockSchema,
  documentRefContentBlockSchema,
  hyperlinkContentBlockSchema,
  artifactContentBlockSchema,
  unknownContentBlockSchema,
]);

export const messageVersionSchema = z.object({
  versionId: z.string().min(1),
  versionIndex: z.number().int().nonnegative(),
  createdAt: z.iso.datetime().nullable(),
  contentAvailability: ContentAvailabilitySchema,
  normalizedText: z.string(),
  rawContent: z.string().nullable(),
  rawContentFormat: z.enum(['text', 'markdown', 'html', 'json-part']).nullable(),
  contentHash: z.string().min(1),
  blocks: z.array(contentBlockSchema),
  attachments: z.array(attachmentSchema),
  citations: z.array(citationSchema),
  isEdited: z.boolean(),
  isRegenerated: z.boolean(),
  modelSlug: z.string().nullable(),
  supersedesVersionId: z.string().nullable(),
});

export const messageSchema = z.object({
  id: z.string().min(1),
  orderIndex: z.number().int().nonnegative(),
  role: MessageRoleSchema,
  roleLabel: z.string().nullable(),
  timestamp: z.iso.datetime().nullable(),
  branchId: z.string().nullable(),
  isActiveBranch: z.boolean(),
  parentMessageId: z.string().nullable(),
  activeVersionId: z.string().min(1),
  versions: z.array(messageVersionSchema).min(1),
  sourceRef: sourceReferenceSchema,
  metadata: z.record(z.string(), z.unknown()),
});

export const conversationBranchSchema = z.object({
  branchId: z.string().min(1),
  parentMessageId: z.string().nullable(),
  messageIds: z.array(z.string()),
  messageCount: z.number().int().nonnegative(),
  isActive: z.boolean(),
});

export const captureWarningSchema = z.object({
  code: CaptureWarningCodeSchema,
  severity: z.enum(['info', 'warning', 'error']),
  message: z.string(),
  messageId: z.string().nullable(),
});

export const captureMetadataSchema = z.object({
  captureId: z.string().min(1),
  capturedAt: z.iso.datetime(),
  platform: PlatformIdSchema,
  sourceType: CaptureSourceTypeSchema,
  captureMethod: CaptureMethodSchema,
  sourceUrl: z.string().nullable(),
  sourceFilename: z.string().nullable(),
  capturedMessageCount: z.number().int().nonnegative(),
  completenessVerified: z.boolean(),
  verificationReason: z.string(),
  missingOrUnsupportedContent: z.array(z.string()),
  duplicateRecords: z.array(z.string()),
  warnings: z.array(captureWarningSchema),
});

export const userPreferenceSchema = z.object({
  id: z.string().min(1),
  category: z.string().min(1),
  key: z.string().min(1),
  value: z.string(),
  confidence: z.number().min(0).max(1),
  evidence: z.array(contextEvidenceSchema).min(1),
});

export const contextFactSchema = z.object({
  id: z.string().min(1),
  subject: z.string(),
  predicate: z.string(),
  object: z.string(),
  statement: z.string().min(1),
  confidence: z.number().min(0).max(1),
  evidence: z.array(contextEvidenceSchema).min(1),
});

export const contextDecisionSchema = z.object({
  id: z.string().min(1),
  topic: z.string().min(1),
  decision: z.string().min(1),
  rationale: z.string().nullable(),
  alternatives: z.array(z.string()),
  status: z.enum(['active', 'superseded', 'reverted']),
  evidence: z.array(contextEvidenceSchema).min(1),
});

export const contextCorrectionSchema = z.object({
  id: z.string().min(1),
  targetDescription: z.string().min(1),
  previousClaim: z.string(),
  correctedClaim: z.string(),
  evidence: z.array(contextEvidenceSchema).min(1),
});

export const rejectedApproachSchema = z.object({
  id: z.string().min(1),
  approach: z.string().min(1),
  reason: z.string().nullable(),
  evidence: z.array(contextEvidenceSchema).min(1),
});

export const taskStateSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  status: z.enum(['pending', 'in-progress', 'completed', 'blocked', 'cancelled']),
  details: z.string().nullable(),
  dependencies: z.array(z.string()),
  evidence: z.array(contextEvidenceSchema),
});

export const sessionCheckpointSchema = z.object({
  id: z.string().min(1),
  createdAt: z.iso.datetime(),
  activeBranchId: z.string().nullable(),
  lastMessageId: z.string().nullable(),
  continuationPoint: z.string().nullable(),
  pendingTaskIds: z.array(z.string()),
  evidence: z.array(contextEvidenceSchema),
});

export const referenceMappingSchema = z.object({
  id: z.string().min(1),
  phrase: z.string().min(1),
  resolvedTargetId: z.string().nullable(),
  resolvedTargetType: z.enum(['message', 'artifact', 'decision', 'task', 'file', 'unknown']),
  resolvedSummary: z.string().nullable(),
  evidence: z.array(contextEvidenceSchema),
});

export const contextDnaSchema = z.object({
  conversationId: z.string().min(1),
  generatedAt: z.iso.datetime().nullable(),
  preferences: z.array(userPreferenceSchema),
  facts: z.array(contextFactSchema),
  decisions: z.array(contextDecisionSchema),
  corrections: z.array(contextCorrectionSchema),
  rejectedApproaches: z.array(rejectedApproachSchema),
  tasks: z.array(taskStateSchema),
  checkpoints: z.array(sessionCheckpointSchema),
  references: z.array(referenceMappingSchema),
});

export const contextDeltaSchema = z.object({
  deltaId: z.string().min(1),
  baseConversationId: z.string().min(1),
  fromCheckpointId: z.string().nullable(),
  toCheckpointId: z.string().nullable(),
  createdAt: z.iso.datetime(),
  addedMessageIds: z.array(z.string()),
  updatedMessageIds: z.array(z.string()),
  addedFactIds: z.array(z.string()),
  addedDecisionIds: z.array(z.string()),
  supersededDecisionIds: z.array(z.string()),
  updatedTaskIds: z.array(z.string()),
});

export const integrityIssueSchema = z.object({
  code: z.string().min(1),
  severity: z.enum(['info', 'warning', 'error']),
  message: z.string(),
  targetId: z.string().nullable(),
});

export const integrityReportSchema = z.object({
  conversationId: z.string().min(1),
  checkedAt: z.iso.datetime(),
  valid: z.boolean(),
  totalMessages: z.number().int().nonnegative(),
  verifiedHashes: z.number().int().nonnegative(),
  issues: z.array(integrityIssueSchema),
});

export const conversationSchema = z.object({
  schemaVersion: z.literal(CIR_SCHEMA_VERSION),
  id: z.string().min(1),
  sourceConversationId: z.string().nullable(),
  title: z.string().nullable(),
  createdAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
  rawSource: z.string(),
  captureMetadata: captureMetadataSchema,
  branches: z.array(conversationBranchSchema),
  messages: z.array(messageSchema),
  contextDna: contextDnaSchema,
  deltas: z.array(contextDeltaSchema),
  integrityReport: integrityReportSchema.nullable(),
});
