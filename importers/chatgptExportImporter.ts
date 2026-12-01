import { z } from 'zod';
import {
  buildBaseMessage,
  buildCompletenessReport,
  createCaptureId,
  normalizeRole,
  normalizeTimestamp,
} from '../core/capture/captureHelpers';
import { normalizeLineEndings } from '../core/normalization/markdownUtils';
import { CapturedConversationSchema } from '../schemas/capture';
import type {
  AttachmentReference,
  BranchSummary,
  CapturedMessage,
  CaptureInput,
  CaptureResult,
  CaptureWarning,
  CitationRecord,
  CompatibilityResult,
  ContentAvailability,
} from '../types/capture';

const ChatGptPartObjectSchema = z.record(z.string(), z.unknown());

const ChatGptMessageSchema = z.looseObject({
  id: z.string().optional(),
  author: z
    .looseObject({
      role: z.string(),
      name: z.string().nullable().optional(),
    })
    .optional(),
  create_time: z.unknown().optional(),
  update_time: z.unknown().optional(),
  content: z
    .looseObject({
      content_type: z.string(),
      parts: z.array(z.union([z.string(), ChatGptPartObjectSchema])).optional(),
      text: z.string().optional(),
      language: z.string().optional(),
    })
    .optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

const ChatGptMappingNodeSchema = z.looseObject({
  id: z.string(),
  parent: z.string().nullable().optional(),
  children: z.array(z.string()).optional(),
  message: ChatGptMessageSchema.nullable().optional(),
});

const ChatGptConversationSchema = z.looseObject({
  id: z.string().optional(),
  conversation_id: z.string().optional(),
  title: z.string().nullable().optional(),
  create_time: z.unknown().optional(),
  update_time: z.unknown().optional(),
  current_node: z.string().nullable().optional(),
  mapping: z.record(z.string(), ChatGptMappingNodeSchema),
});

type ChatGptConversation = z.infer<typeof ChatGptConversationSchema>;
type ChatGptMappingNode = z.infer<typeof ChatGptMappingNodeSchema>;
type ChatGptMessage = z.infer<typeof ChatGptMessageSchema>;

export function detectChatGptExportCompatibility(input: CaptureInput): CompatibilityResult {
  const trimmed = input.rawContent.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
    return { compatible: false, confidence: 0, reason: 'Input is not JSON.' };
  }

  try {
    const parsed: unknown = JSON.parse(trimmed);
    const candidate: unknown = Array.isArray(parsed) ? parsed[0] : parsed;
    if (
      typeof candidate === 'object' &&
      candidate !== null &&
      'mapping' in candidate &&
      typeof candidate.mapping === 'object'
    ) {
      const check = ChatGptConversationSchema.safeParse(candidate);
      if (check.success) {
        return {
          compatible: true,
          confidence: 0.98,
          reason: 'Detected official ChatGPT conversations.json mapping tree structure.',
        };
      }
    }
  } catch {
    return { compatible: false, confidence: 0, reason: 'Input is malformed JSON.' };
  }

  return {
    compatible: false,
    confidence: 0,
    reason: 'JSON does not match ChatGPT official mapping export format.',
  };
}

function extractAttachmentsFromMetadata(metadata: Record<string, unknown>): AttachmentReference[] {
  const rawAttachments = metadata['attachments'];
  if (!Array.isArray(rawAttachments)) {
    return [];
  }

  const results: AttachmentReference[] = [];
  for (const item of rawAttachments) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }
    const rec = item as Record<string, unknown>;
    const id = typeof rec['id'] === 'string' ? rec['id'] : null;
    const name = typeof rec['name'] === 'string' ? rec['name'] : null;
    const mimeType =
      typeof rec['mimeType'] === 'string'
        ? rec['mimeType']
        : typeof rec['mime_type'] === 'string'
          ? rec['mime_type']
          : null;
    const sizeBytes = typeof rec['size'] === 'number' ? rec['size'] : null;

    results.push({
      id,
      name,
      mimeType,
      sizeBytes,
      availability: 'unavailable',
      sourceRef: id,
      unavailableReason: 'Attachment file bytes are not included in ChatGPT JSON export.',
    });
  }
  return results;
}

function extractCitationsFromMetadata(metadata: Record<string, unknown>): CitationRecord[] {
  const citations: CitationRecord[] = [];
  const rawCitations = metadata['citations'];
  if (Array.isArray(rawCitations)) {
    for (const item of rawCitations) {
      if (typeof item !== 'object' || item === null) {
        continue;
      }
      const rec = item as Record<string, unknown>;
      const nestedMeta =
        typeof rec['metadata'] === 'object' && rec['metadata'] !== null
          ? (rec['metadata'] as Record<string, unknown>)
          : rec;
      const title = typeof nestedMeta['title'] === 'string' ? nestedMeta['title'] : null;
      const url = typeof nestedMeta['url'] === 'string' ? nestedMeta['url'] : null;
      const snippet = typeof nestedMeta['text'] === 'string' ? nestedMeta['text'] : null;
      if (title !== null || url !== null || snippet !== null) {
        citations.push({ title, url, snippet });
      }
    }
  }

  const contentRefs = metadata['content_references'];
  if (Array.isArray(contentRefs)) {
    for (const item of contentRefs) {
      if (typeof item !== 'object' || item === null) {
        continue;
      }
      const rec = item as Record<string, unknown>;
      const items = Array.isArray(rec['items']) ? rec['items'] : [rec];
      for (const refItem of items) {
        if (typeof refItem !== 'object' || refItem === null) {
          continue;
        }
        const r = refItem as Record<string, unknown>;
        const title = typeof r['title'] === 'string' ? r['title'] : null;
        const url = typeof r['url'] === 'string' ? r['url'] : null;
        const snippet = typeof r['snippet'] === 'string' ? r['snippet'] : null;
        if (title !== null || url !== null || snippet !== null) {
          citations.push({ title, url, snippet });
        }
      }
    }
  }

  return citations;
}

function extractChatGptContent(
  message: ChatGptMessage,
  messageId: string,
  warnings: CaptureWarning[],
  missingOrUnsupported: string[],
): {
  content: string;
  availability: ContentAvailability;
  rawContent: string | null;
  rawContentFormat: 'text' | 'markdown' | 'json-part' | null;
  partAttachments: AttachmentReference[];
} {
  const contentObj = message.content;
  if (!contentObj) {
    return {
      content: '',
      availability: 'unavailable',
      rawContent: null,
      rawContentFormat: null,
      partAttachments: [],
    };
  }

  const contentType = contentObj.content_type;
  const partAttachments: AttachmentReference[] = [];

  if (contentType === 'code' || contentType === 'execution_output') {
    const rawCode = normalizeLineEndings(contentObj.text ?? '');
    if (rawCode.length === 0) {
      return {
        content: '',
        availability: 'empty',
        rawContent: null,
        rawContentFormat: 'text',
        partAttachments,
      };
    }
    const lang =
      typeof contentObj.language === 'string' && contentObj.language.trim().length > 0
        ? contentObj.language.trim()
        : '';
    const formatted = contentType === 'code' ? `\`\`\`${lang}\n${rawCode}\n\`\`\`` : rawCode;
    return {
      content: formatted,
      availability: 'available',
      rawContent: rawCode,
      rawContentFormat: 'text',
      partAttachments,
    };
  }

  if (Array.isArray(contentObj.parts)) {
    const textChunks: string[] = [];
    for (const part of contentObj.parts) {
      if (typeof part === 'string') {
        textChunks.push(normalizeLineEndings(part));
      } else {
        const partText =
          typeof part['text'] === 'string' ? normalizeLineEndings(part['text']) : null;
        if (partText !== null) {
          textChunks.push(partText);
        } else if (typeof part['asset_pointer'] === 'string') {
          const pointer = part['asset_pointer'];
          const sizeBytes = typeof part['size_bytes'] === 'number' ? part['size_bytes'] : null;
          const partType = typeof part['content_type'] === 'string' ? part['content_type'] : null;
          partAttachments.push({
            id: pointer,
            name: null,
            mimeType: partType,
            sizeBytes,
            availability: 'unavailable',
            sourceRef: pointer,
            unavailableReason: 'Multimodal asset pointer is not embedded in JSON export.',
          });
        } else {
          const serialized = JSON.stringify(part);
          const partTypeLabel =
            typeof part['content_type'] === 'string' ? part['content_type'] : 'unknown';
          missingOrUnsupported.push(
            `Message "${messageId}" contains unsupported structured part (${partTypeLabel}).`,
          );
          warnings.push({
            code: 'UNSUPPORTED_CONTENT_TYPE',
            severity: 'warning',
            message: `Preserved raw JSON for structured content part in message "${messageId}".`,
            messageId,
          });
          textChunks.push(serialized);
        }
      }
    }

    const joined = textChunks.join('\n');
    if (joined.length === 0) {
      if (partAttachments.length > 0) {
        return {
          content: '',
          availability: 'unavailable',
          rawContent: JSON.stringify(contentObj),
          rawContentFormat: 'json-part',
          partAttachments,
        };
      }
      return {
        content: '',
        availability: 'empty',
        rawContent: null,
        rawContentFormat: 'markdown',
        partAttachments,
      };
    }

    return {
      content: joined,
      availability: 'available',
      rawContent: null,
      rawContentFormat: 'markdown',
      partAttachments,
    };
  }

  if (typeof contentObj.text === 'string') {
    const normalized = normalizeLineEndings(contentObj.text);
    return {
      content: normalized,
      availability: normalized.length > 0 ? 'available' : 'empty',
      rawContent: null,
      rawContentFormat: 'text',
      partAttachments,
    };
  }

  missingOrUnsupported.push(
    `Message "${messageId}" has unsupported content_type "${contentType}".`,
  );
  warnings.push({
    code: 'UNSUPPORTED_CONTENT_TYPE',
    severity: 'warning',
    message: `Unsupported content_type "${contentType}" in message "${messageId}".`,
    messageId,
  });

  return {
    content: '',
    availability: 'unavailable',
    rawContent: JSON.stringify(contentObj),
    rawContentFormat: 'json-part',
    partAttachments,
  };
}

function selectConversation(
  parsed: unknown,
  input: CaptureInput,
  warnings: CaptureWarning[],
): { ok: true; conversation: ChatGptConversation } | { ok: false; message: string } {
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      return { ok: false, message: 'ChatGPT export array contains zero conversations.' };
    }

    if (parsed.length > 1 && input.conversationIndex === undefined && input.conversationId === undefined) {
      return { ok: false, message: 'Select one conversation from the export.' };
    }
    let selectedIndex = input.conversationIndex ?? 0;
    if (input.conversationId) {
      const idx = parsed.findIndex(
        (item) =>
          typeof item === 'object' &&
          item !== null &&
          ((item as Record<string, unknown>)['id'] === input.conversationId ||
            (item as Record<string, unknown>)['conversation_id'] === input.conversationId),
      );
      if (idx === -1) {
        return {
          ok: false,
          message: 'Requested conversation was not found in ChatGPT export.',
        };
      }
      selectedIndex = idx;
    }

    const items: unknown[] = parsed;
    const candidate: unknown = items[selectedIndex];
    if (candidate === undefined) {
      return {
        ok: false,
        message: `Conversation index ${String(selectedIndex)} is out of bounds (total: ${String(parsed.length)}).`,
      };
    }

    if (parsed.length > 1) {
      warnings.push({
        code: 'MULTI_CONVERSATION_SELECTION',
        severity: 'info',
        message: `Export contains ${String(parsed.length)} conversations; imported conversation at index ${String(selectedIndex)}.`,
        messageId: null,
      });
    }

    const validated = ChatGptConversationSchema.safeParse(candidate);
    if (!validated.success) {
      return {
        ok: false,
        message: 'Selected ChatGPT conversation entry failed structural validation.',
      };
    }
    return { ok: true, conversation: validated.data };
  }

  const validated = ChatGptConversationSchema.safeParse(parsed);
  if (!validated.success) {
    return {
      ok: false,
      message: 'Input JSON does not conform to official ChatGPT conversation export schema.',
    };
  }
  return { ok: true, conversation: validated.data };
}

export function importChatGptExport(input: CaptureInput): CaptureResult {
  const trimmed = input.rawContent.trim();
  if (trimmed.length === 0) {
    return {
      ok: false,
      error: { code: 'EMPTY_INPUT', message: 'Cannot import empty ChatGPT export data.' },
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

  const warnings: CaptureWarning[] = [];
  const selection = selectConversation(parsedJson, input, warnings);
  if (!selection.ok) {
    return {
      ok: false,
      error: { code: 'UNSUPPORTED_FORMAT', message: selection.message },
    };
  }

  const conv = selection.conversation;
  const mapping = conv.mapping;
  const conversationId = conv.conversation_id ?? conv.id ?? null;
  const missingOrUnsupportedContent: string[] = [];

  // Identify active path from current_node up to root.
  const activeNodeIds = new Set<string>();
  const visitedActive = new Set<string>();
  let cursor: string | null | undefined = conv.current_node;
  let integrityIssue = false;

  if (conv.current_node && !mapping[conv.current_node]) {
    integrityIssue = true;
    missingOrUnsupportedContent.push(
      `current_node "${conv.current_node}" is missing from mapping table.`,
    );
  }

  while (cursor && !visitedActive.has(cursor)) {
    visitedActive.add(cursor);
    const node: ChatGptMappingNode | undefined = mapping[cursor];
    if (!node) {
      integrityIssue = true;
      missingOrUnsupportedContent.push(`Referenced ancestor node "${cursor}" is missing.`);
      break;
    }
    activeNodeIds.add(cursor);
    cursor = node.parent;
  }

  const roots = Object.values(mapping).filter(
    (node) => !node.parent || mapping[node.parent] === undefined,
  );

  const hasSourceFork = roots.length > 1 || Object.values(mapping).some((entry) => (entry.children?.length ?? 0) > 1);
  const messages: CapturedMessage[] = [];
  const branchCounts = new Map<
    string,
    { parentMessageId: string | null; count: number; isActive: boolean }
  >();
  const visitedNodes = new Set<string>();


  function traverse(
    nodeId: string,
    branchId: string,
    parentBranchPointMessageId: string | null,
    isEditedSibling: boolean,
    isRegeneratedSibling: boolean,
    visibleParentId: string | null,
  ): void {
    if (visitedNodes.has(nodeId)) {
      return;
    }
    visitedNodes.add(nodeId);

    const node = mapping[nodeId];
    if (!node) {
      integrityIssue = true;
      missingOrUnsupportedContent.push(
        `Referenced child node "${nodeId}" is missing from mapping.`,
      );
      return;
    }

    const msg = node.message;
    const isActiveNode = !cursor && (activeNodeIds.has(nodeId) || (activeNodeIds.size === 0 && !hasSourceFork));
    let nextVisibleParentId = visibleParentId;
    let currentMessageId: string | null = parentBranchPointMessageId;

    if (msg) {
      const metadata = msg.metadata ?? {};
      const sourceRole = msg.author?.role.toLowerCase();
      const isHiddenSystem = metadata['is_visually_hidden_from_conversation'] === true ||
        sourceRole === 'system' || sourceRole === 'developer' || msg['channel'] === 'analysis' ||
        msg.content?.content_type === 'thoughts';

      if (isHiddenSystem) {
        warnings.push({
          code: 'HIDDEN_SYSTEM_NODE_SKIPPED',
          severity: 'info',
          message: 'Skipped an internal or explicitly hidden export node.',
          messageId: msg.id ?? node.id,
        });
      } else {
        const messageId = msg.id ?? node.id;
        currentMessageId = messageId;
        nextVisibleParentId = messageId;
        const role = normalizeRole(msg.author?.role);
        const timestamp = normalizeTimestamp(
          msg.create_time ?? msg.update_time,
          messageId,
          warnings,
        );
        const extracted = extractChatGptContent(
          msg,
          messageId,
          warnings,
          missingOrUnsupportedContent,
        );
        const metaAttachments = extractAttachmentsFromMetadata(metadata);
        const allAttachments = [...metaAttachments, ...extracted.partAttachments];
        const citations = extractCitationsFromMetadata(metadata);
        const modelSlug =
          typeof metadata['model_slug'] === 'string' ? metadata['model_slug'] : null;

        const capturedMsg = buildBaseMessage({
          id: messageId,
          orderIndex: messages.length,
          role,
          roleLabel: msg.author?.name ?? msg.author?.role ?? null,
          timestamp,
          content: extracted.content,
          contentAvailability: extracted.availability,
          rawContent: extracted.rawContent,
          rawContentFormat: extracted.rawContentFormat,
          platform: 'chatgpt',
          conversationId,
          parentMessageId: visibleParentId,
          nodeId: node.id,
          sourceUrl: input.sourceUrl ?? null,
          attachments: allAttachments,
          isEdited: isEditedSibling,
          isRegenerated: isRegeneratedSibling,
          branchId,
          isActiveBranch: isActiveNode,
          modelSlug,
          // Attachments/citations and model label are already projected above.
          // Do not carry arbitrary provider metadata into retained records.
          metadata: modelSlug === null ? {} : { model_slug: modelSlug },
        });
        capturedMsg.citations = citations;

        messages.push(capturedMsg);

        const tracker = branchCounts.get(branchId) ?? {
          parentMessageId: parentBranchPointMessageId,
          count: 0,
          isActive: isActiveNode,
        };
        tracker.count += 1;
        tracker.isActive = tracker.isActive || isActiveNode;
        branchCounts.set(branchId, tracker);
      }
    }

    const children = node.children ?? [];
    if (children.length === 0) {
      return;
    }

    // Order active child first, then preserve sibling branch order.
    const orderedChildren = [...children].sort((a, b) => {
      const aActive = activeNodeIds.has(a) ? 0 : 1;
      const bActive = activeNodeIds.has(b) ? 0 : 1;
      return aActive - bActive;
    });

    const hasFork = orderedChildren.length > 1;
    for (const childId of orderedChildren) {
      const childNode = mapping[childId];
      const childRole = normalizeRole(childNode?.message?.author?.role);
      const childBranchId = hasFork ? `branch-${childId}` : branchId;
      const childEdited = hasFork && childRole === 'user';
      const childRegenerated = hasFork && childRole === 'assistant';
      traverse(
        childId,
        childBranchId,
        hasFork ? currentMessageId : parentBranchPointMessageId,
        childEdited,
        childRegenerated,
        nextVisibleParentId,
      );
    }
  }

  for (const root of roots) {
    traverse(root.id, 'main', null, false, false, null);
  }

  const detectedBranches: BranchSummary[] = [];
  if (branchCounts.size > 1) {
    for (const [branchId, info] of branchCounts.entries()) {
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
      message: `Detected ${String(detectedBranches.length)} conversation branches in mapping tree.`,
      messageId: null,
    });
  }

  if (cursor || (hasSourceFork && activeNodeIds.size === 0)) {
    integrityIssue = true;
    missingOrUnsupportedContent.push('The current branch could not be established from the source.');
  }
  const completenessVerified = !integrityIssue && missingOrUnsupportedContent.length === 0;
  const verificationReason = completenessVerified
    ? 'All reachable nodes in the ChatGPT mapping tree were traversed without missing node pointers or unsupported content types.'
    : 'Mapping tree had missing node references or unsupported content types; inspect missingOrUnsupportedContent and warnings.';

  const conversation = {
    schemaVersion: 1 as const,
    captureId: createCaptureId(),
    capturedAt: new Date().toISOString(),
    platform: 'chatgpt' as const,
    conversationId,
    title: conv.title ?? null,
    createdAt: normalizeTimestamp(conv.create_time, null, warnings),
    updatedAt: normalizeTimestamp(conv.update_time, null, warnings),
    sourceUrl: input.sourceUrl ?? null,
    sourceFilename: input.filename ?? null,
    // Retain a visible-source projection rather than the original export bytes.
    // Hidden node payloads and arbitrary provider metadata must not survive in
    // CIR JSON simply because the normalized transcript excluded them.
    rawSource: JSON.stringify({
      kind: 'contextos-retained-chatgpt-source-v1',
      conversationId,
      title: conv.title ?? null,
      messages,
    }),
    messages,
    completeness: buildCompletenessReport({
      sourceType: 'chatgpt-export',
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
        message: 'Captured ChatGPT conversation failed output schema validation.',
        details: validated.error.issues.map((i) => i.message),
      },
    };
  }

  return { ok: true, conversation: validated.data };
}
