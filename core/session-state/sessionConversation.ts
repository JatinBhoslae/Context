import type { Conversation } from '../../types/cir';
import type { LogicalSession } from '../../types/session';
import { canonicalStringify } from '../integrity/contentHash';
import { orderConversationMessages } from '../conversation/activeProjection';

/** Builds a synthetic conversation from stored session messages.
 * Reconstruction is not proof of the original source's completeness.
 */
export function buildSessionCir(
  session: LogicalSession,
  messages: LogicalSession['messages'],
): Conversation {
  const owned = messages.filter((message) => {
    const owner = message.metadata['sessionBranchId'];
    if (typeof owner === 'string') return owner === session.activeBranchId;
    const matches = new Set(session.sourceConnections.filter((connection) => connection.platform === message.sourceRef.platform &&
      connection.sourceConversationId === message.sourceRef.conversationId).map((connection) => connection.branchId));
    return matches.size === 1 ? matches.has(session.activeBranchId) : matches.size === 0 && session.activeBranchId === 'main' &&
      session.sourceConnections.every((connection) => connection.branchId === 'main');
  });
  const ownedIds = new Set(owned.map((message) => message.id));
  if (owned.some((message) => message.parentMessageId !== null && !ownedIds.has(message.parentMessageId))) throw new Error('Logical branch has an external or missing parent. Review its source association.');
  const groups = new Map<string, LogicalSession['messages']>();
  for (const message of owned) {
    const key = message.sourceRef.conversationId === null ? canonicalStringify(['local', message.id]) : canonicalStringify([message.sourceRef.platform, message.sourceRef.conversationId]);
    const group = groups.get(key) ?? [];
    group.push(message);
    groups.set(key, group);
  }
  const sourceOrder = (message: LogicalSession['messages'][number]): number => typeof message.metadata['sourceLocalOrderIndex'] === 'number' ? message.metadata['sourceLocalOrderIndex'] : message.orderIndex;
  messages = orderConversationMessages([...groups.values()].flatMap((group) => group.sort((a, b) => sourceOrder(a) - sourceOrder(b)))).map((message, orderIndex) => ({ ...message, orderIndex }));
  const byBranch = new Map<string, string[]>();
  for (const message of messages) {
    const branchId = message.metadata['sessionBranchId'];
    if (typeof branchId !== 'string' || branchId.length === 0) continue;
    const ids = byBranch.get(branchId) ?? [];
    ids.push(message.id);
    byBranch.set(branchId, ids);
  }
  return {
    schemaVersion: 1,
    id: session.sessionId,
    sourceConversationId: session.sourceConnections[0]?.sourceConversationId ?? null,
    title: session.title,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    rawSource: '',
    captureMetadata: {
      captureId: session.sessionId,
      capturedAt: session.updatedAt,
      platform: (session.sourceConnections[0]?.platform ?? 'pasted-text') as Conversation['captureMetadata']['platform'],
      sourceType: 'pasted-text',
      captureMethod: 'text-paste',
      sourceUrl: null,
      sourceFilename: null,
      capturedMessageCount: messages.length,
      completenessVerified: false,
      verificationReason:
        session.sourceConnections.length > 0
          ? 'Reconstructed session history. Original source completeness has not been independently verified.'
          : 'No imported source conversations.',
      missingOrUnsupportedContent: [],
      duplicateRecords: [],
      warnings: [],
    },
    branches: [...byBranch].map(([branchId, messageIds]) => ({
      branchId, parentMessageId: null, messageIds, messageCount: messageIds.length,
      isActive: branchId === session.activeBranchId,
    })),
    messages,
    contextDna: {
      conversationId: session.sessionId,
      generatedAt: session.updatedAt,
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

