import type { Conversation, Message } from '../../types/cir';
import type { NegativeMemoryCollection } from '../../types/behavior';
import type { ContextDNAExtractionResult } from '../../types/contextDna';
import type { SessionStateResult } from '../../types/sessionState';
import type { LogicalSession, SessionDelta } from '../../types/session';

/**
 * Checks whether a message is a previously generated ContextOS CRP v1.0 prompt
 * to avoid recursively expanding previously imported history.
 */
export function isVerifiedCRPPromptMessage(text: string): boolean {
  return (
    text.includes('Context Rehydration Protocol (CRP v1.0)') &&
    text.includes('## [A] Initialization Instructions') &&
    text.includes('## [L] Original Conversation Transcript')
  );
}

function getCanonicalMessageKey(msg: Message): string {
  if (msg.sourceRef.conversationId && msg.sourceRef.messageId) {
    return `${msg.sourceRef.platform}::${msg.sourceRef.conversationId}::${msg.sourceRef.messageId}`;
  }
  return msg.id;
}

/**
 * Deduplicates incoming messages against existing session messages.
 * Uses canonical message identity (platform + source conversation + source message ID,
 * or deterministic CIR message ID for pasted transcripts) so unrelated conversations never collide.
 */
export function deduplicateMessagesForSession(
  existingMessages: Message[],
  incomingMessages: Message[],
): { added: Message[]; updated: Message[]; skippedRecursivePrompts: number } {
  const existingBySourceKey = new Map<string, Message>();
  for (const msg of existingMessages) {
    existingBySourceKey.set(getCanonicalMessageKey(msg), msg);
  }

  const added: Message[] = [];
  const updated: Message[] = [];
  let skippedRecursivePrompts = 0;

  for (const msg of incomingMessages) {
    const activeVersion =
      msg.versions.find((v) => v.versionId === msg.activeVersionId) ?? msg.versions[0];
    const text = activeVersion?.normalizedText ?? '';

    if (isVerifiedCRPPromptMessage(text)) {
      skippedRecursivePrompts += 1;
      continue;
    }

    const key = getCanonicalMessageKey(msg);
    const existing = existingBySourceKey.get(key);
    if (existing) {
      const existingHash = existing.versions[existing.versions.length - 1]?.contentHash;
      const incomingHash = activeVersion?.contentHash;
      if (existingHash !== incomingHash) {
        updated.push(msg);
      }
      continue;
    }

    added.push(msg);
  }

  return { added, updated, skippedRecursivePrompts };
}

export function computeSessionDelta(params: {
  session: LogicalSession;
  incomingCir: Conversation;
  incomingDna: ContextDNAExtractionResult;
  incomingNegativeMemory: NegativeMemoryCollection;
  incomingSessionState: SessionStateResult;
  addedMessages: Message[];
  updatedMessages: Message[];
}): SessionDelta {
  const { session, incomingDna, incomingNegativeMemory, incomingSessionState } = params;
  const existingDecisionIds = new Set(session.decisions.map((d) => d.id));
  const existingNegIds = new Set(session.negativeMemory.map((n) => n.id));
  const existingTaskIds = new Set(session.tasks.map((t) => t.id));

  const newDecisionIds = incomingDna.decisionLedger
    .filter((d) => !existingDecisionIds.has(d.id))
    .map((d) => d.id);
  const supersededDecisionIds = incomingDna.decisionLedger
    .filter((d) => d.status === 'superseded')
    .map((d) => d.id);

  return {
    deltaId: crypto.randomUUID(),
    sessionId: session.sessionId,
    baseSessionVersion: session.version,
    targetSessionVersion: session.version + 1,
    createdAt: new Date().toISOString(),
    addedMessageIds: params.addedMessages.map((m) => m.id),
    updatedMessageIds: params.updatedMessages.map((m) => m.id),
    newDecisionIds,
    supersededDecisionIds,
    rejectedApproachIds: incomingNegativeMemory.records
      .filter((n) => !existingNegIds.has(n.id))
      .map((n) => n.id),
    newCorrectionIds: incomingDna.contextDna.corrections.map((c) => c.id),
    updatedPreferenceIds: incomingDna.contextDna.preferences.map((p) => p.id),
    newTechnicalArtifacts: incomingDna.technicalIndex.items.map((i) => i.id),
    resolvedErrorIds: [],
    changedTaskIds: incomingSessionState.state.pendingTasks
      .filter((t) => !existingTaskIds.has(t.id))
      .map((t) => t.id),
    updatedCheckpointId: incomingSessionState.checkpoint.id,
    evidence: incomingSessionState.checkpoint.evidence,
  };
}
