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

async function buildContentBlocks(msg: CapturedMessage): Promise<ContentBlock[]> {
  const blocks: ContentBlock[] = [];

  if (msg.content.length > 0) {
    if (msg.rawContentFormat === 'text') {
      blocks.push({
        id: crypto.randomUUID(),
        type: 'plain-text',
        text: msg.content,
        contentHash: await computeContentHash(msg.content),
        rawPayload: msg.rawContent,
      });
    } else {
      blocks.push({
        id: crypto.randomUUID(),
        type: 'markdown',
        markdown: msg.content,
        contentHash: await computeContentHash(msg.content),
        rawPayload: msg.rawContent,
      });
    }
  }

  for (const codeBlock of msg.codeBlocks) {
    blocks.push({
      id: crypto.randomUUID(),
      type: 'code',
      language: codeBlock.language,
      code: codeBlock.code,
      fenceLength: Math.max(3, codeBlock.fenceLength),
      contentHash: await computeContentHash(codeBlock.code),
      rawPayload: null,
    });
  }

  for (const artifact of msg.artifacts) {
    blocks.push({
      id: crypto.randomUUID(),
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

function mapAttachments(msg: CapturedMessage): Attachment[] {
  return msg.attachments.map((att) => ({
    id: crypto.randomUUID(),
    sourceId: att.id,
    name: att.name,
    mimeType: att.mimeType,
    sizeBytes: att.sizeBytes,
    availability: att.availability,
    sourceRef: att.sourceRef,
    unavailableReason: att.unavailableReason,
  }));
}

function mapCitations(msg: CapturedMessage): Citation[] {
  return msg.citations.map((cit) => ({
    id: crypto.randomUUID(),
    title: cit.title,
    url: cit.url,
    snippet: cit.snippet,
  }));
}

async function convertMessage(msg: CapturedMessage): Promise<Message> {
  const versionId = crypto.randomUUID();
  const blocks = await buildContentBlocks(msg);
  const contentHash = await computeCanonicalHash({
    role: msg.role,
    content: msg.content,
    rawContent: msg.rawContent,
  });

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
    attachments: mapAttachments(msg),
    citations: mapCitations(msg),
    isEdited: msg.isEdited,
    isRegenerated: msg.isRegenerated,
    modelSlug: msg.modelSlug,
    supersedesVersionId: null,
  };

  return {
    id: crypto.randomUUID(),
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

function buildBranches(captured: CapturedConversation, messages: Message[]): ConversationBranch[] {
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
    parentMessageId: branch.parentMessageId,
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
  const conversationId = crypto.randomUUID();
  const messages = await Promise.all(captured.messages.map((msg) => convertMessage(msg)));
  const branches = buildBranches(captured, messages);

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
