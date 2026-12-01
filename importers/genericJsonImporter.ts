import { z } from 'zod';
import {
  buildBaseMessage,
  buildCompletenessReport,
  createCaptureId,
  normalizeRole,
  normalizeTimestamp,
} from '../core/capture/captureHelpers';
import { convertHtmlToMarkdown, HtmlConversionError } from '../core/normalization/htmlToMarkdown';
import { normalizeLineEndings } from '../core/normalization/markdownUtils';
import { CapturedConversationSchema, PlatformIdSchema } from '../schemas/capture';
import type {
  ArtifactRecord,
  AttachmentReference,
  BranchSummary,
  CapturedMessage,
  CaptureInput,
  CaptureResult,
  CaptureWarning,
  CitationRecord,
  CompatibilityResult,
  ContentAvailability,
  PlatformId,
} from '../types/capture';

const GenericAttachmentSchema = z.looseObject({
  id: z.string().nullable().optional(),
  name: z.string().nullable().optional(),
  mimeType: z.string().nullable().optional(),
  mime_type: z.string().nullable().optional(),
  sizeBytes: z.number().nonnegative().nullable().optional(),
  size: z.number().nonnegative().nullable().optional(),
  url: z.string().nullable().optional(),
  content: z.string().nullable().optional(),
  available: z.boolean().optional(),
  unavailableReason: z.string().nullable().optional(),
});

const GenericArtifactSchema = z.looseObject({
  id: z.string().nullable().optional(),
  title: z.string().nullable().optional(),
  contentType: z.string().nullable().optional(),
  language: z.string().nullable().optional(),
  content: z.string().nullable().optional(),
});

const GenericCitationSchema = z.looseObject({
  title: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  snippet: z.string().nullable().optional(),
});

const GenericMessageSchema = z.looseObject({
  id: z.string().optional(),
  role: z.string().optional(),
  author: z.string().optional(),
  sender: z.string().optional(),
  content: z.union([z.string(), z.null()]).optional(),
  html: z.string().optional(),
  timestamp: z.unknown().optional(),
  createdAt: z.unknown().optional(),
  created_at: z.unknown().optional(),
  parentMessageId: z.string().nullable().optional(),
  branchId: z.string().nullable().optional(),
  isActiveBranch: z.boolean().optional(),
  isEdited: z.boolean().optional(),
  isRegenerated: z.boolean().optional(),
  model: z.string().nullable().optional(),
  modelSlug: z.string().nullable().optional(),
  attachments: z.array(GenericAttachmentSchema).optional(),
  artifacts: z.array(GenericArtifactSchema).optional(),
  citations: z.array(GenericCitationSchema).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

const GenericEnvelopeSchema = z.looseObject({
  id: z.string().optional(),
  conversationId: z.string().optional(),
  title: z.string().nullable().optional(),
  platform: z.string().optional(),
  createdAt: z.unknown().optional(),
  updatedAt: z.unknown().optional(),
  sourceUrl: z.string().nullable().optional(),
  messages: z.array(GenericMessageSchema),
});

export function detectGenericJsonCompatibility(input: CaptureInput): CompatibilityResult {
  const trimmed = input.rawContent.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
    return { compatible: false, confidence: 0, reason: 'Input is not JSON.' };
  }

  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (GenericEnvelopeSchema.safeParse(parsed).success) {
      return {
        compatible: true,
        confidence: 0.9,
        reason: 'Detected structured JSON conversation envelope with messages array.',
      };
    }
    if (
      Array.isArray(parsed) &&
      parsed.length > 0 &&
      GenericMessageSchema.safeParse(parsed[0]).success
    ) {
      const first = parsed[0] as Record<string, unknown>;
      if ('role' in first || 'content' in first || 'html' in first || 'sender' in first) {
        return {
          compatible: true,
          confidence: 0.85,
          reason: 'Detected structured JSON array of conversation messages.',
        };
      }
    }
  } catch {
    return { compatible: false, confidence: 0, reason: 'Input is malformed JSON.' };
  }

  return {
    compatible: false,
    confidence: 0,
    reason: 'JSON does not match generic conversation schema.',
  };
}

function resolvePlatform(rawPlatform: string | undefined): PlatformId {
  if (!rawPlatform) {
    return 'generic-json';
  }
  const parsed = PlatformIdSchema.safeParse(rawPlatform.trim().toLowerCase());
  return parsed.success ? parsed.data : 'generic-json';
}

export function importGenericJson(input: CaptureInput): CaptureResult {
  const trimmed = input.rawContent.trim();
  if (trimmed.length === 0) {
    return {
      ok: false,
      error: { code: 'EMPTY_INPUT', message: 'Cannot import empty JSON conversation data.' },
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(trimmed);
  } catch {
    return {
      ok: false,
      error: { code: 'MALFORMED_JSON', message: 'Input is malformed JSON.' },
    };
  }

  let envelopeTitle: string | null = null;
  let conversationId: string | null = null;
  let platform: PlatformId = 'generic-json';
  let rawCreatedAt: unknown = null;
  let rawUpdatedAt: unknown = null;
  let sourceUrl: string | null = input.sourceUrl ?? null;
  let rawMessages: z.infer<typeof GenericMessageSchema>[];

  const envCheck = GenericEnvelopeSchema.safeParse(parsedJson);
  if (envCheck.success) {
    envelopeTitle = envCheck.data.title ?? null;
    conversationId = envCheck.data.conversationId ?? envCheck.data.id ?? null;
    platform = resolvePlatform(envCheck.data.platform);
    rawCreatedAt = envCheck.data.createdAt ?? null;
    rawUpdatedAt = envCheck.data.updatedAt ?? null;
    sourceUrl = envCheck.data.sourceUrl ?? sourceUrl;
    rawMessages = envCheck.data.messages;
  } else if (Array.isArray(parsedJson)) {
    const arrCheck = z.array(GenericMessageSchema).safeParse(parsedJson);
    if (!arrCheck.success) {
      return {
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'JSON array does not match generic message structure.',
          details: arrCheck.error.issues.map((i) => i.message),
        },
      };
    }
    rawMessages = arrCheck.data;
  } else {
    return {
      ok: false,
      error: {
        code: 'UNSUPPORTED_FORMAT',
        message: 'JSON object must contain a "messages" array or be an array of message objects.',
      },
    };
  }

  const warnings: CaptureWarning[] = [];
  const missingOrUnsupportedContent: string[] = [];
  const messages: CapturedMessage[] = [];
  const branchTrackers = new Map<
    string,
    { parentMessageId: string | null; count: number; isActive: boolean }
  >();

  for (const [index, rawMsg] of rawMessages.entries()) {
    const msgId = rawMsg.id ?? `json-msg-${String(index + 1)}`;
    const rawRole = rawMsg.role ?? rawMsg.author ?? rawMsg.sender ?? 'unknown';
    const role = normalizeRole(rawRole);
    const timestamp = normalizeTimestamp(
      rawMsg.timestamp ?? rawMsg.createdAt ?? rawMsg.created_at,
      msgId,
      warnings,
    );

    let content = '';
    let contentAvailability: ContentAvailability;
    let rawContent: string | null = null;
    let rawContentFormat: 'text' | 'markdown' | 'html' | 'json-part' | null = null;

    if (
      typeof rawMsg.html === 'string' &&
      rawMsg.html.length > 0 &&
      typeof rawMsg.content !== 'string'
    ) {
      try {
        const converted = convertHtmlToMarkdown(rawMsg.html);
        content = converted.markdown;
        rawContent = converted.rawHtml;
        rawContentFormat = 'html';
        contentAvailability = content.length > 0 ? 'available' : 'empty';
        for (const reason of converted.lossyRiskReasons) {
          warnings.push({
            code: 'LOSSY_CONVERSION_RISK',
            severity: 'warning',
            message: reason,
            messageId: msgId,
          });
        }
      } catch (error) {
        const msg =
          error instanceof HtmlConversionError
            ? error.message
            : 'Failed to convert HTML message content.';
        missingOrUnsupportedContent.push(`Message "${msgId}": ${msg}`);
        warnings.push({
          code: 'UNAVAILABLE_CONTENT',
          severity: 'warning',
          message: msg,
          messageId: msgId,
        });
        rawContent = rawMsg.html;
        rawContentFormat = 'html';
        contentAvailability = 'unavailable';
      }
    } else if (typeof rawMsg.content === 'string') {
      content = normalizeLineEndings(rawMsg.content);
      contentAvailability = content.length > 0 ? 'available' : 'empty';
      rawContent = typeof rawMsg.html === 'string' ? rawMsg.html : null;
      rawContentFormat = typeof rawMsg.html === 'string' ? 'html' : 'markdown';
    } else {
      contentAvailability = 'unavailable';
      missingOrUnsupportedContent.push(`Message "${msgId}" has unavailable or null content.`);
      warnings.push({
        code: 'UNAVAILABLE_CONTENT',
        severity: 'warning',
        message: `Message "${msgId}" had null or missing content.`,
        messageId: msgId,
      });
    }

    const attachments: AttachmentReference[] = (rawMsg.attachments ?? []).map((att) => {
      const hasInline = typeof att.content === 'string' && att.content.length > 0;
      const isAvailable = att.available === true || hasInline;
      const availability: ContentAvailability = isAvailable ? 'available' : 'unavailable';
      return {
        id: att.id ?? null,
        name: att.name ?? null,
        mimeType: att.mimeType ?? att.mime_type ?? null,
        sizeBytes: att.sizeBytes ?? att.size ?? null,
        availability,
        sourceRef: att.url ?? att.id ?? null,
        unavailableReason:
          availability === 'unavailable'
            ? (att.unavailableReason ?? 'Attachment payload not included in JSON import.')
            : null,
      };
    });

    const artifacts: ArtifactRecord[] = (rawMsg.artifacts ?? []).map((art) => {
      const artContent = typeof art.content === 'string' ? normalizeLineEndings(art.content) : null;
      const availability: ContentAvailability =
        artContent === null ? 'unavailable' : artContent.length === 0 ? 'empty' : 'available';
      if (availability === 'unavailable') {
        missingOrUnsupportedContent.push(
          `Artifact "${art.title ?? art.id ?? 'unnamed'}" in message "${msgId}" has unavailable content.`,
        );
      }
      return {
        id: art.id ?? null,
        title: art.title ?? null,
        contentType: art.contentType ?? null,
        language: art.language ?? null,
        availability,
        content: artContent,
      };
    });

    const citations: CitationRecord[] = (rawMsg.citations ?? []).map((c) => ({
      title: c.title ?? null,
      url: c.url ?? null,
      snippet: c.snippet ?? null,
    }));

    const branchId = rawMsg.branchId ?? 'main';
    const isActiveBranch = rawMsg.isActiveBranch ?? true;
    const tracker = branchTrackers.get(branchId) ?? {
      parentMessageId: rawMsg.parentMessageId ?? null,
      count: 0,
      isActive: isActiveBranch,
    };
    tracker.count += 1;
    tracker.isActive = tracker.isActive || isActiveBranch;
    branchTrackers.set(branchId, tracker);

    const capturedMsg = buildBaseMessage({
      id: msgId,
      orderIndex: index,
      role,
      roleLabel: rawRole,
      timestamp,
      content,
      contentAvailability,
      rawContent,
      rawContentFormat,
      platform,
      conversationId,
      parentMessageId: rawMsg.parentMessageId ?? null,
      sourceUrl,
      attachments,
      isEdited: rawMsg.isEdited ?? false,
      isRegenerated: rawMsg.isRegenerated ?? false,
      branchId,
      isActiveBranch,
      modelSlug: rawMsg.modelSlug ?? rawMsg.model ?? null,
      metadata: rawMsg.metadata ?? {},
    });
    capturedMsg.artifacts = artifacts;
    capturedMsg.citations = citations;

    messages.push(capturedMsg);
  }

  const detectedBranches: BranchSummary[] = [];
  if (branchTrackers.size > 1) {
    for (const [branchId, info] of branchTrackers.entries()) {
      detectedBranches.push({
        branchId,
        parentMessageId: info.parentMessageId,
        messageCount: info.count,
        isActive: info.isActive,
      });
    }
    warnings.push({
      code: 'BRANCHED_CONVERSATION',
      severity: 'info',
      message: `Detected ${String(detectedBranches.length)} conversation branches in JSON data.`,
      messageId: null,
    });
  }

  const hasUnavailableAttachments = messages.some((m) =>
    m.attachments.some((a) => a.availability === 'unavailable'),
  );
  const isClipboardFragment = input.captureMethod === 'html-conversion';
  if (isClipboardFragment) warnings.push({ code: 'UNVERIFIABLE_COMPLETENESS', severity: 'warning', message: 'Supplied rich clipboard fragment; roles and source completeness are not independently verified. Attachment bytes are not included.', messageId: null });
  const completenessVerified =
    !isClipboardFragment && missingOrUnsupportedContent.length === 0 && !hasUnavailableAttachments && messages.length > 0;
  const verificationReason = isClipboardFragment ? 'Rich clipboard fragment is user-supplied and may be incomplete.' : completenessVerified
    ? 'All messages and referenced artifacts in structured JSON were captured without unavailable entries.'
    : 'Structured JSON contains missing/unavailable content, unavailable attachments, or zero messages.';

  const conversation = {
    schemaVersion: 1 as const,
    captureId: createCaptureId(),
    capturedAt: new Date().toISOString(),
    platform,
    conversationId,
    title: envelopeTitle,
    createdAt: normalizeTimestamp(rawCreatedAt, null, warnings),
    updatedAt: normalizeTimestamp(rawUpdatedAt, null, warnings),
    sourceUrl,
    sourceFilename: input.filename ?? null,
    rawSource: input.rawContent,
    messages,
    completeness: buildCompletenessReport({
      sourceType: isClipboardFragment ? 'html-fragment' : 'generic-json',
      captureMethod: input.captureMethod ?? 'file-import',
      messages,
      missingOrUnsupportedContent,
      detectedBranches,
      warnings,
      completenessVerified,
      verificationReason,
    }),
  };

  const validated = CapturedConversationSchema.safeParse(conversation);
  if (!validated.success) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Captured JSON conversation failed output schema validation.',
        details: validated.error.issues.map((i) => i.message),
      },
    };
  }

  return { ok: true, conversation: validated.data };
}
