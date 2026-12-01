import type { CapturedConversation, CapturedMessage } from '../../types/capture';
import {
  CIR_SCHEMA_VERSION,
  type Attachment,
  type Citation,
  type ContentBlock,
  type Conversation,
  type ConversationBranch,
  type Message,
  type MessageVersion,
} from '../../types/cir';
import { computeCanonicalHash, computeContentHash } from '../integrity/contentHash';
import {
  deriveContentFingerprint,
  deriveLogicalId,
  deriveRevisionId,
} from '../identity/deterministicId';

async function buildContentBlocks(
  msg: CapturedMessage,
  versionId: string,
): Promise<ContentBlock[]> {
  const blocks: ContentBlock[] = [];
  let blockIdx = 0;

  if (msg.content.length > 0) {
    const id = await deriveLogicalId('blk', { versionId, idx: blockIdx++ });
    if (msg.rawContentFormat === 'text') {
      blocks.push({
        id,
        type: 'plain-text',
        text: msg.content,
        contentHash: await computeContentHash(msg.content),
        rawPayload: msg.rawContent,
      });
    } else {
      blocks.push({
        id,
        type: 'markdown',
        markdown: msg.content,
        contentHash: await computeContentHash(msg.content),
        rawPayload: msg.rawContent,
      });
    }
  }

  for (const codeBlock of msg.codeBlocks) {
    const id = await deriveLogicalId('blk', { versionId, idx: blockIdx++ });
    blocks.push({
      id,
      type: 'code',
      language: codeBlock.language,
      code: codeBlock.code,
      fenceLength: Math.max(3, codeBlock.fenceLength),
      contentHash: await computeContentHash(codeBlock.code),
      rawPayload: null,
    });
  }

  for (const artifact of msg.artifacts) {
    const id = await deriveLogicalId('art', {
      versionId,
      idx: blockIdx++,
      sourceId: artifact.id,
      title: artifact.title,
    });
    blocks.push({
      id,
      type: 'artifact',
      sourceId: artifact.id,
      title: artifact.title,
      contentType: artifact.contentType,
      language: artifact.language,
      availability: artifact.availability,
      content: artifact.content,
      contentHash: await computeCanonicalHash({
        title: artifact.title,
        contentType: artifact.contentType,
        content: artifact.content,
      }),
      rawPayload: null,
    });
  }

  return blocks;
}

async function mapAttachments(msg: CapturedMessage, versionId: string): Promise<Attachment[]> {
  return Promise.all(
    msg.attachments.map(async (att, idx) => ({
      id: await deriveLogicalId('att', { versionId, idx, sourceId: att.id }),
      sourceId: att.id,
      name: att.name,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
      availability: att.availability,
      sourceRef: att.sourceRef,
      unavailableReason: att.unavailableReason,
    })),
  );
}

async function mapCitations(msg: CapturedMessage, versionId: string): Promise<Citation[]> {
  return Promise.all(
    msg.citations.map(async (cit, idx) => ({
      id: await deriveLogicalId('cit', { versionId, idx, url: cit.url }),
      title: cit.title,
      url: cit.url,
      snippet: cit.snippet,
    })),
  );
}

async function convertMessage(msg: CapturedMessage, conversationScope: string): Promise<Message> {
  const contentHash = await deriveContentFingerprint({
    role: msg.role,
    content: msg.content,
    rawContent: msg.rawContent,
  });

  const messageId = await deriveLogicalId(
    'msg',
    msg.sourceRef.messageId
      ? { conversationScope, sourceMessageId: msg.sourceRef.messageId }
      : {
          conversationScope,
          role: msg.role,
          orderIndex: msg.orderIndex,
          branchId: msg.branchId,
        },
  );

  const versionId = await deriveRevisionId(
    messageId,
    contentHash,
    await computeCanonicalHash({
      isEdited: msg.isEdited, isRegenerated: msg.isRegenerated,
      contentAvailability: msg.contentAvailability, rawContentFormat: msg.rawContentFormat,
      modelSlug: msg.modelSlug, codeBlocks: msg.codeBlocks, attachments: msg.attachments,
      artifacts: msg.artifacts, citations: msg.citations,
    }),
  );

  const blocks = await buildContentBlocks(msg, versionId);
  const attachments = await mapAttachments(msg, versionId);
  const citations = await mapCitations(msg, versionId);

  const version: MessageVersion = {
    versionId,
    versionIndex: 0,
    createdAt: msg.timestamp,
    contentAvailability: msg.contentAvailability,
    normalizedText: msg.content,
    rawContent: msg.rawContent,
    rawContentFormat: msg.rawContentFormat,
    contentHash,
    blocks,
    attachments,
    citations,
    isEdited: msg.isEdited,
    isRegenerated: msg.isRegenerated,
    modelSlug: msg.modelSlug,
    supersedesVersionId: null,
  };

  return {
    id: messageId,
    orderIndex: msg.orderIndex,
    role: msg.role,
    roleLabel: msg.roleLabel,
    timestamp: msg.timestamp,
    branchId: msg.branchId,
    isActiveBranch: msg.isActiveBranch,
    parentMessageId: msg.sourceRef.parentMessageId,
    activeVersionId: versionId,
    versions: [version],
    sourceRef: { ...msg.sourceRef },
    metadata: { ...msg.metadata },
  };
}

function buildBranches(
  captured: CapturedConversation,
  messages: Message[],
  sourceMessageIdToCirId: Map<string, string>,
): ConversationBranch[] {
  const branchMessagesMap = new Map<string, string[]>();
  for (const msg of messages) {
    if (msg.branchId) {
      const list = branchMessagesMap.get(msg.branchId) ?? [];
      list.push(msg.id);
      branchMessagesMap.set(msg.branchId, list);
    }
  }

  return captured.completeness.detectedBranches.map((branch) => ({
    branchId: branch.branchId,
    parentMessageId:
      branch.parentMessageId !== null
        ? (sourceMessageIdToCirId.get(branch.parentMessageId) ?? branch.parentMessageId)
        : null,
    messageIds: branchMessagesMap.get(branch.branchId) ?? [],
    messageCount: branch.messageCount,
    isActive: branch.isActive,
  }));
}

/**
 * Converts a Phase 2 CapturedConversation into a platform-independent CIR Conversation.
 * Never merges identical messages automatically.
 */
export async function convertCapturedConversationToCIR(
  captured: CapturedConversation,
): Promise<Conversation> {
  const conversationScope = captured.conversationId
    ? await deriveLogicalId('scope', {
        platform: captured.platform,
        sourceConversationId: captured.conversationId,
      })
    : await deriveLogicalId('conv', {
        title: captured.title,
        messages: captured.messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
      });
  const conversationId = captured.conversationId
    ? await deriveLogicalId('conv', {
        platform: captured.platform,
        sourceConversationId: captured.conversationId,
      })
    : conversationScope;
  const rawMessages = await Promise.all(
    captured.messages.map((msg) => convertMessage(msg, conversationScope)),
  );
  const sourceMessageIdToCirId = new Map<string, string>();
  for (const msg of rawMessages) {
    if (msg.sourceRef.messageId) {
      sourceMessageIdToCirId.set(msg.sourceRef.messageId, msg.id);
    }
  }
  const messages = rawMessages.map((msg) => ({
    ...msg,
    parentMessageId:
      msg.parentMessageId !== null
        ? (sourceMessageIdToCirId.get(msg.parentMessageId) ?? null)
        : null,
  }));
  const branches = buildBranches(captured, messages, sourceMessageIdToCirId);

  return {
    schemaVersion: CIR_SCHEMA_VERSION,
    id: conversationId,
    sourceConversationId: captured.conversationId,
    title: captured.title,
    createdAt: captured.createdAt,
    updatedAt: captured.updatedAt,
    rawSource: captured.rawSource,
    captureMetadata: {
      captureId: captured.captureId,
      capturedAt: captured.capturedAt,
      platform: captured.platform,
      sourceType: captured.completeness.sourceType,
      captureMethod: captured.completeness.captureMethod,
      sourceUrl: captured.sourceUrl,
      sourceFilename: captured.sourceFilename,
      capturedMessageCount: captured.completeness.capturedMessageCount,
      completenessVerified: captured.completeness.completenessVerified,
      verificationReason: captured.completeness.verificationReason,
      missingOrUnsupportedContent: [...captured.completeness.missingOrUnsupportedContent],
      duplicateRecords: [...captured.completeness.duplicateRecords],
      warnings: captured.completeness.warnings.map((w) => ({ ...w })),
    },
    branches,
    messages,
    contextDna: {
      conversationId,
      generatedAt: null,
      preferences: [],
      facts: [],
      decisions: [],
      corrections: [],
      rejectedApproaches: [],
      tasks: [],
      checkpoints: [],
      references: [],
    },
    deltas: [],
    integrityReport: null,
  };
}
