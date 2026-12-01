import { conversationSchema } from '../../schemas/cir';
import type { Conversation, IntegrityIssue, IntegrityReport, Message, ContentBlock } from '../../types/cir';
import { computeCanonicalHash, computeContentHash } from './contentHash';

export interface DetailedIntegrityValidation {
  report: IntegrityReport;
  structurallyValid: boolean;
  historicallyComplete: boolean;
}

/** Detect a cycle in a single-parent graph in linear time without recursion. */
function hasParentCycle(edges: ReadonlyArray<readonly [string, string | null]>): boolean {
  const parents = new Map(edges);
  const visited = new Set<string>();
  for (const id of parents.keys()) {
    if (visited.has(id)) continue;
    const path = new Set<string>();
    let current: string | null = id;
    while (current !== null && parents.has(current) && !visited.has(current)) {
      if (path.has(current)) return true;
      path.add(current);
      current = parents.get(current) ?? null;
    }
    for (const node of path) visited.add(node);
  }
  return false;
}

/** Only verify block encodings produced by the current CIR builder. */
async function knownBlockHash(block: ContentBlock): Promise<string | null> {
  switch (block.type) {
    case 'plain-text': return computeContentHash(block.text);
    case 'markdown': return computeContentHash(block.markdown);
    case 'code': return computeContentHash(block.code);
    case 'artifact': return computeCanonicalHash({ title: block.title, contentType: block.contentType, content: block.content });
    default: return null;
  }
}

/** Checks schema-validated message collections, including session backups. Hashes detect corruption, not authenticity. */
export async function validateMessageIntegrity(messages: readonly Message[]): Promise<{ issues: IntegrityIssue[]; verifiedHashes: number }> {
  const issues: IntegrityIssue[] = [];
  const seenIds = new Set<string>();
  const knownIds = new Set(messages.map((message) => message.id));
  let verifiedHashes = 0;
  let lastOrderIndex = -1;
  function error(code: string, message: string, targetId: string): void {
    issues.push({ code, severity: 'error', message, targetId });
  }

  for (const msg of messages) {
    if (seenIds.has(msg.id)) error('DUPLICATE_MESSAGE_ID', 'Duplicate message identifier.', msg.id);
    seenIds.add(msg.id);
    if (msg.orderIndex <= lastOrderIndex) {
      issues.push({ code: 'INVALID_MESSAGE_ORDER', severity: 'warning', message: 'Message order is not strictly increasing.', targetId: msg.id });
    }
    lastOrderIndex = msg.orderIndex;
    if (msg.parentMessageId !== null && (msg.parentMessageId === msg.id || !knownIds.has(msg.parentMessageId))) {
      error('INVALID_PARENT_REFERENCE', 'Message parent is missing or self-referential.', msg.id);
    }
    const versionIds = new Set(msg.versions.map((version) => version.versionId));
    const active = msg.versions.find((version) => version.versionId === msg.activeVersionId);
    if (!active) error('MISSING_MESSAGE_VERSION', 'Active message revision is missing.', msg.id);
    if (versionIds.size !== msg.versions.length) error('DUPLICATE_VERSION_ID', 'Duplicate message revision identifier.', msg.id);
    if (hasParentCycle(msg.versions.map((version) => [version.versionId, version.supersedesVersionId] as const))) {
      error('VERSION_CYCLE', 'Message revision ancestry contains a cycle.', msg.id);
    }
    const seenVersionIndices = new Set<number>();
    for (const version of msg.versions) {
      if (seenVersionIndices.has(version.versionIndex)) error('DUPLICATE_VERSION_INDEX', 'Duplicate message revision index.', msg.id);
      seenVersionIndices.add(version.versionIndex);
      if (version.supersedesVersionId !== null && (version.supersedesVersionId === version.versionId || !versionIds.has(version.supersedesVersionId))) {
        error('INVALID_VERSION_REFERENCE', 'Superseded revision is missing or self-referential.', msg.id);
      }
      const expectedHash = await computeCanonicalHash({ role: msg.role, content: version.normalizedText, rawContent: version.rawContent });
      if (expectedHash !== version.contentHash) {
        error('CONTENT_HASH_MISMATCH', 'Message revision content hash mismatch.', msg.id);
      } else if (version.versionId === msg.activeVersionId) {
        verifiedHashes += 1;
      }
      const blockIds = new Set<string>();
      for (const block of version.blocks) {
        if (blockIds.has(block.id)) error('DUPLICATE_BLOCK_ID', 'Duplicate content block identifier.', msg.id);
        blockIds.add(block.id);
        const hash = await knownBlockHash(block);
        if (hash !== null && hash !== block.contentHash) {
          error('BLOCK_HASH_MISMATCH', 'Content block hash mismatch.', msg.id);
        }
      }
      for (const att of version.attachments) {
        if (att.availability === 'unavailable') {
          issues.push({ code: 'UNAVAILABLE_ATTACHMENT', severity: 'info', message: 'Attachment is unavailable.', targetId: att.id });
        }
      }
    }
  }
  if (hasParentCycle(messages.map((message) => [message.id, message.parentMessageId] as const))) {
    issues.push({ code: 'MESSAGE_PARENT_CYCLE', severity: 'error', message: 'Message ancestry contains a cycle.', targetId: null });
  }
  return { issues, verifiedHashes };
}

export async function validateConversationIntegrity(
  conversation: Conversation,
): Promise<DetailedIntegrityValidation> {
  const issues: IntegrityIssue[] = [];
  const schemaResult = conversationSchema.safeParse(conversation);
  const structurallyValid = schemaResult.success;

  if (!schemaResult.success) {
    issues.push({
      code: 'SCHEMA_INVALID',
      severity: 'error',
      message: 'Conversation failed CIR schema validation.',
      targetId: conversation.id,
    });
  }

  const messageValidation = await validateMessageIntegrity(conversation.messages);
  issues.push(...messageValidation.issues);
  const knownIds = new Set(conversation.messages.map((message) => message.id));
  const { verifiedHashes } = messageValidation;
  for (const branch of conversation.branches) {
    if (branch.messageIds.some((id) => !knownIds.has(id))) {
      issues.push({ code: 'INVALID_BRANCH_REFERENCE', severity: 'error', message: 'Branch references an unknown message.', targetId: branch.branchId });
    }
  }

  const historicallyComplete =
    conversation.captureMetadata.completenessVerified &&
    !issues.some((i) => i.severity === 'error');

  const report: IntegrityReport = {
    conversationId: conversation.id,
    checkedAt: new Date().toISOString(),
    valid: structurallyValid && !issues.some((i) => i.severity === 'error'),
    totalMessages: conversation.messages.length,
    verifiedHashes,
    issues,
  };

  return {
    report,
    structurallyValid,
    historicallyComplete,
  };
}
