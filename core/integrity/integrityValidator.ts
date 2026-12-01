import { conversationSchema } from '../../schemas/cir';
import type { Conversation, IntegrityIssue, IntegrityReport } from '../../types/cir';
import { computeCanonicalHash } from './contentHash';

export interface DetailedIntegrityValidation {
  report: IntegrityReport;
  structurallyValid: boolean;
  historicallyComplete: boolean;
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

  const seenIds = new Set<string>();
  const knownIds = new Set(conversation.messages.map((message) => message.id));
  let verifiedHashes = 0;
  let lastOrderIndex = -1;
  function error(code: string, message: string, targetId: string): void {
    issues.push({ code, severity: 'error', message, targetId });
  }

  for (const msg of conversation.messages) {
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
      for (const att of version.attachments) {
        if (att.availability === 'unavailable') {
          issues.push({ code: 'UNAVAILABLE_ATTACHMENT', severity: 'info', message: 'Attachment is unavailable.', targetId: att.id });
        }
      }
    }
  }
  for (const branch of conversation.branches) {
    if (branch.messageIds.some((id) => !knownIds.has(id))) error('INVALID_BRANCH_REFERENCE', 'Branch references an unknown message.', branch.branchId);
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
