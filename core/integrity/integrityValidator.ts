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
  let verifiedHashes = 0;
  let lastOrderIndex = -1;

  for (const msg of conversation.messages) {
    if (seenIds.has(msg.id)) {
      issues.push({
        code: 'DUPLICATE_MESSAGE_ID',
        severity: 'error',
        message: `Duplicate message ID detected: ${msg.id}`,
        targetId: msg.id,
      });
    }
    seenIds.add(msg.id);

    if (msg.orderIndex <= lastOrderIndex) {
      issues.push({
        code: 'INVALID_MESSAGE_ORDER',
        severity: 'warning',
        message: `Message ${msg.id} orderIndex (${String(msg.orderIndex)}) is not strictly increasing.`,
        targetId: msg.id,
      });
    }
    lastOrderIndex = msg.orderIndex;

    const activeVersion =
      msg.versions.find((v) => v.versionId === msg.activeVersionId) ?? msg.versions[0];
    if (!activeVersion) {
      issues.push({
        code: 'MISSING_MESSAGE_VERSION',
        severity: 'error',
        message: `Message ${msg.id} has no versions.`,
        targetId: msg.id,
      });
      continue;
    }

    const expectedHash = await computeCanonicalHash({
      role: msg.role,
      content: activeVersion.normalizedText,
      rawContent: activeVersion.rawContent,
    });

    if (expectedHash === activeVersion.contentHash) {
      verifiedHashes += 1;
    } else {
      issues.push({
        code: 'CONTENT_HASH_MISMATCH',
        severity: 'error',
        message: `Content hash mismatch for message ${msg.id}.`,
        targetId: msg.id,
      });
    }

    for (const att of activeVersion.attachments) {
      if (att.availability === 'unavailable') {
        issues.push({
          code: 'UNAVAILABLE_ATTACHMENT',
          severity: 'info',
          message: `Attachment ${att.name ?? att.id} is unavailable.`,
          targetId: att.id,
        });
      }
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
