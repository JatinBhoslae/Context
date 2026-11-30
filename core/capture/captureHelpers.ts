import { extractCodeBlocksFromMarkdown } from '../normalization/markdownUtils';
import type {
  AttachmentReference,
  BranchSummary,
  CapturedMessage,
  CaptureWarning,
  CompletenessReport,
  CaptureMethod,
  CaptureSourceType,
  MessageRole,
  PlatformId,
} from '../../types/capture';

export function createCaptureId(): string {
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.randomUUID === 'function'
  ) {
    return globalThis.crypto.randomUUID();
  }
  return `capture-${String(Date.now())}-${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeRole(rawRole: string | null | undefined): MessageRole {
  const normalized = (rawRole ?? '').trim().toLowerCase();
  if (
    normalized === 'user' ||
    normalized === 'human' ||
    normalized === 'you' ||
    normalized === 'prompt'
  ) {
    return 'user';
  }
  if (
    normalized === 'assistant' ||
    normalized === 'ai' ||
    normalized === 'model' ||
    normalized === 'chatgpt' ||
    normalized === 'claude' ||
    normalized === 'gemini' ||
    normalized === 'perplexity' ||
    normalized === 'deepseek' ||
    normalized === 'bot'
  ) {
    return 'assistant';
  }
  if (normalized === 'system') {
    return 'system';
  }
  if (normalized === 'tool' || normalized === 'function') {
    return 'tool';
  }
  return 'unknown';
}

export function normalizeTimestamp(
  raw: unknown,
  messageId: string | null,
  warnings: CaptureWarning[],
): string | null {
  if (raw === null || raw === undefined || raw === '') {
    return null;
  }

  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) {
      warnings.push({
        code: 'MALFORMED_TIMESTAMP',
        severity: 'warning',
        message: `Ignored invalid numeric timestamp (${String(raw)}).`,
        messageId,
      });
      return null;
    }
    // Heuristic: ChatGPT exports use Unix seconds (~1.7e9); JS timestamps use ms (~1.7e12).
    const millis = raw < 1e11 ? raw * 1000 : raw;
    const date = new Date(millis);
    if (Number.isNaN(date.getTime())) {
      warnings.push({
        code: 'MALFORMED_TIMESTAMP',
        severity: 'warning',
        message: `Could not parse numeric timestamp (${String(raw)}).`,
        messageId,
      });
      return null;
    }
    return date.toISOString();
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      return null;
    }
    const parsed = Date.parse(trimmed);
    if (Number.isNaN(parsed)) {
      warnings.push({
        code: 'MALFORMED_TIMESTAMP',
        severity: 'warning',
        message: `Ignored unparseable timestamp string "${trimmed}".`,
        messageId,
      });
      return null;
    }
    return new Date(parsed).toISOString();
  }

  warnings.push({
    code: 'MALFORMED_TIMESTAMP',
    severity: 'warning',
    message: 'Ignored non-string/non-numeric timestamp value.',
    messageId,
  });
  return null;
}

export function detectDuplicateMessages(
  messages: readonly CapturedMessage[],
  warnings: CaptureWarning[],
): string[] {
  const seenIds = new Set<string>();
  const seenSignatures = new Map<string, string>();
  const duplicates: string[] = [];

  for (const msg of messages) {
    if (seenIds.has(msg.id)) {
      const label = `Duplicate message ID "${msg.id}" at index ${String(msg.orderIndex)}`;
      duplicates.push(label);
      warnings.push({
        code: 'DUPLICATE_MESSAGE',
        severity: 'warning',
        message: label,
        messageId: msg.id,
      });
    }
    seenIds.add(msg.id);

    if (msg.contentAvailability === 'available' && msg.content.length > 0) {
      const signature = `${msg.role}::${msg.content}`;
      const priorId = seenSignatures.get(signature);
      if (priorId !== undefined) {
        const label = `Repeated ${msg.role} message content at index ${String(msg.orderIndex)} (matches "${priorId}")`;
        duplicates.push(label);
        warnings.push({
          code: 'DUPLICATE_MESSAGE',
          severity: 'info',
          message: label,
          messageId: msg.id,
        });
      } else {
        seenSignatures.set(signature, msg.id);
      }
    }
  }

  return duplicates;
}

export function collectUnavailableAttachments(
  messages: readonly CapturedMessage[],
  warnings: CaptureWarning[],
): AttachmentReference[] {
  const unavailable: AttachmentReference[] = [];
  for (const msg of messages) {
    for (const attachment of msg.attachments) {
      if (attachment.availability === 'unavailable') {
        unavailable.push(attachment);
        warnings.push({
          code: 'UNAVAILABLE_ATTACHMENT',
          severity: 'warning',
          message: `Attachment "${attachment.name ?? attachment.id ?? 'unnamed'}" is unavailable in source (${attachment.unavailableReason ?? 'metadata only'}).`,
          messageId: msg.id,
        });
      }
    }
  }
  return unavailable;
}

export function buildBaseMessage(params: {
  id: string;
  orderIndex: number;
  role: MessageRole;
  roleLabel: string | null;
  timestamp: string | null;
  content: string;
  contentAvailability: 'available' | 'empty' | 'unavailable';
  rawContent: string | null;
  rawContentFormat: 'text' | 'markdown' | 'html' | 'json-part' | null;
  platform: PlatformId;
  conversationId: string | null;
  parentMessageId?: string | null;
  nodeId?: string | null;
  sourceUrl?: string | null;
  attachments?: AttachmentReference[];
  isEdited?: boolean;
  isRegenerated?: boolean;
  branchId?: string | null;
  isActiveBranch?: boolean;
  modelSlug?: string | null;
  metadata?: Record<string, unknown>;
}): CapturedMessage {
  return {
    id: params.id,
    orderIndex: params.orderIndex,
    role: params.role,
    roleLabel: params.roleLabel,
    timestamp: params.timestamp,
    contentAvailability: params.contentAvailability,
    content: params.content,
    rawContent: params.rawContent,
    rawContentFormat: params.rawContentFormat,
    codeBlocks:
      params.contentAvailability === 'available'
        ? extractCodeBlocksFromMarkdown(params.content)
        : [],
    attachments: params.attachments ?? [],
    artifacts: [],
    citations: [],
    isEdited: params.isEdited ?? false,
    isRegenerated: params.isRegenerated ?? false,
    branchId: params.branchId ?? null,
    isActiveBranch: params.isActiveBranch ?? true,
    modelSlug: params.modelSlug ?? null,
    sourceRef: {
      platform: params.platform,
      conversationId: params.conversationId,
      messageId: params.id,
      parentMessageId: params.parentMessageId ?? null,
      nodeId: params.nodeId ?? null,
      url: params.sourceUrl ?? null,
    },
    metadata: params.metadata ?? {},
  };
}

export function buildCompletenessReport(params: {
  sourceType: CaptureSourceType;
  captureMethod: CaptureMethod;
  messages: readonly CapturedMessage[];
  missingOrUnsupportedContent: string[];
  detectedBranches: BranchSummary[];
  warnings: CaptureWarning[];
  completenessVerified: boolean;
  verificationReason: string;
}): CompletenessReport {
  const warnings = [...params.warnings];
  const duplicateRecords = detectDuplicateMessages(params.messages, warnings);
  const unavailableAttachments = collectUnavailableAttachments(params.messages, warnings);

  return {
    sourceType: params.sourceType,
    captureMethod: params.captureMethod,
    capturedMessageCount: params.messages.length,
    missingOrUnsupportedContent: params.missingOrUnsupportedContent,
    duplicateRecords,
    unavailableAttachments,
    detectedBranches: params.detectedBranches,
    warnings,
    completenessVerified: params.completenessVerified,
    verificationReason: params.verificationReason,
  };
}
