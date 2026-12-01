import { findExplicitErrorResolutions } from '../context-dna/errorResolution';
import type { Conversation, Message, MessageVersion } from '../../types/cir';
import type { NegativeMemoryCollection } from '../../types/behavior';
import type { ContextDNAExtractionResult } from '../../types/contextDna';
import type { SessionStateResult } from '../../types/sessionState';
import type { LogicalSession, SessionDelta } from '../../types/session';
import { canonicalStringify } from '../integrity/contentHash';

/**
 * Only exact locally known complete prompts can be suppressed. A header,
 * checksum-looking string or prompt prefix is not proof of package origin.
 * Appended user instructions are always retained.
 */
export function isVerifiedCRPPromptMessage(text: string, knownPrompts: readonly string[] = []): boolean {
  return text.length > 0 && knownPrompts.includes(text);
}

export function getCanonicalMessageKey(msg: Message): string {
  return canonicalStringify(msg.sourceRef.conversationId && msg.sourceRef.messageId
    ? ['source', msg.sourceRef.platform, msg.sourceRef.conversationId, msg.sourceRef.messageId]
    : ['cir', msg.id]);
}

/** Compare revision payloads independently of source-local derived IDs. */
function revisionPayload(version: MessageVersion): string {
  return canonicalStringify({
    contentHash: version.contentHash,
    normalizedText: version.normalizedText,
    rawContent: version.rawContent,
    rawContentFormat: version.rawContentFormat,
    availability: version.contentAvailability,
    isEdited: version.isEdited,
    isRegenerated: version.isRegenerated,
    modelSlug: version.modelSlug,
    blocks: version.blocks.map(({ id: _id, ...block }) => block),
    attachments: version.attachments.map(({ id: _id, ...attachment }) => attachment),
    citations: version.citations.map(({ id: _id, ...citation }) => citation),
  });
}

function mergeMessageRevisions(existing: Message, incoming: Message): Message {
  if (existing.role !== incoming.role) throw new Error('Conflicting role for the same source message.');
  const versions = existing.versions.map((version) => ({ ...version }));
  const incomingToCanonical = new Map<string, string>();
  const newlyAdded: Array<{ version: MessageVersion; source: MessageVersion }> = [];
  for (const incomingVersion of incoming.versions) {
    const byId = versions.find((version) => version.versionId === incomingVersion.versionId);
    const payload = revisionPayload(incomingVersion);
    if (byId && revisionPayload(byId) !== payload) {
      throw new Error('Conflicting revision payload for the same version identifier.');
    }
    const prior = byId ?? versions.find((version) => revisionPayload(version) === payload);
    if (prior) {
      incomingToCanonical.set(incomingVersion.versionId, prior.versionId);
      continue;
    }
    const version = { ...incomingVersion, versionIndex: versions.length };
    versions.push(version);
    newlyAdded.push({ version, source: incomingVersion });
    incomingToCanonical.set(incomingVersion.versionId, version.versionId);
  }
  const activeVersionId = incomingToCanonical.get(incoming.activeVersionId);
  if (!activeVersionId) throw new Error('Incoming active revision is missing.');
  for (const { version, source } of newlyAdded) {
    const parent = source.supersedesVersionId;
    version.supersedesVersionId = parent !== null
      ? incomingToCanonical.get(parent) ?? (versions.some((candidate) => candidate.versionId === parent) ? parent : null)
      : existing.activeVersionId;
  }
  return { ...existing, activeVersionId, versions,
    roleLabel: incoming.roleLabel, timestamp: incoming.timestamp,
    branchId: incoming.branchId, isActiveBranch: incoming.isActiveBranch,
    parentMessageId: incoming.parentMessageId, sourceRef: incoming.sourceRef,
    metadata: { ...existing.metadata, ...incoming.metadata,
      ...(typeof existing.metadata['sourceLocalOrderIndex'] === 'number' ? { sourceLocalOrderIndex: incoming.orderIndex } : {}),
    },
  };
}

/** Return canonical, merged messages rather than source-local replacements. */
export function deduplicateMessagesForSession(
  existingMessages: Message[],
  incomingMessages: Message[],
  knownPrompts: readonly string[] = [],
): { added: Message[]; updated: Message[]; skippedRecursivePrompts: number } {
  const bySourceKey = new Map(existingMessages.map((message) => [getCanonicalMessageKey(message), message]));
  const originalIds = new Set(existingMessages.map((message) => message.id));
  const idOwners = new Map(existingMessages.map((message) => [message.id, getCanonicalMessageKey(message)]));
  const incomingIds = new Map<string, string>();
  const originals = new Map(existingMessages.map((message) => [message.id, message]));
  const touched = new Map<string, Message>();
  let skippedRecursivePrompts = 0;
  const skippedParents = new Map<string, string | null>();

  for (const message of incomingMessages) {
    const active = message.versions.find((version) => version.versionId === message.activeVersionId);
    if (!active) throw new Error('Incoming active revision is missing.');
    if (message.role === 'user' && !bySourceKey.has(getCanonicalMessageKey(message)) && isVerifiedCRPPromptMessage(active.normalizedText, knownPrompts)) {
      skippedRecursivePrompts += 1;
      skippedParents.set(message.id, message.parentMessageId);
      continue;
    }
    const key = getCanonicalMessageKey(message);
    const existing = bySourceKey.get(key);
    const merged = existing ? mergeMessageRevisions(existing, message) : structuredClone(message);
    const owner = idOwners.get(merged.id);
    if (owner !== undefined && owner !== key) throw new Error('Conflicting canonical message identifier.');
    idOwners.set(merged.id, key);
    incomingIds.set(message.id, merged.id);
    bySourceKey.set(key, merged);
    touched.set(merged.id, merged);
  }

  const added: Message[] = [];
  const updated: Message[] = [];
  for (const message of touched.values()) {
    let parent = message.parentMessageId;
    const visited = new Set<string>();
    while (parent !== null && skippedParents.has(parent)) {
      if (visited.has(parent)) throw new Error('Skipped source ancestry contains a cycle.');
      visited.add(parent);
      parent = skippedParents.get(parent) ?? null;
    }
    const canonical = { ...message, parentMessageId: parent === null ? null : incomingIds.get(parent) ?? (originalIds.has(parent) ? parent : null) };
    const original = originals.get(message.id);
    if (!original) added.push(canonical);
    else if (canonicalStringify(original) !== canonicalStringify(canonical)) updated.push(canonical);
  }
  return { added, updated, skippedRecursivePrompts };
}

/** Include state changes to existing records, not just newly allocated IDs. */
function changedIds<T extends { id: string }>(previous: readonly T[], next: readonly T[]): string[] {
  const before = new Map(previous.map((record) => [record.id, canonicalStringify(record)]));
  return [...new Set(next.filter((record) => before.get(record.id) !== canonicalStringify(record)).map((record) => record.id))];
}

export function collectSessionTasks(state: SessionStateResult['state']): LogicalSession['tasks'] {
  const tasks = [
    ...(state.activeTask ? [state.activeTask] : []),
    ...state.pendingTasks, ...state.completedTasks, ...state.deferredTasks, ...state.blockedTasks,
  ];
  return [...new Map(tasks.map((task) => [task.id, task])).values()];
}

export function computeSessionDelta(params: {
  session: LogicalSession;
  incomingCir: Conversation;
  incomingDna: ContextDNAExtractionResult;
  incomingNegativeMemory: NegativeMemoryCollection;
  incomingSessionState: SessionStateResult;
  addedMessages: Message[];
  updatedMessages: Message[];
  previousCir?: Conversation;
}): SessionDelta {
  const { session, incomingDna, incomingNegativeMemory, incomingSessionState } = params;
  const existingDecisionIds = new Set(session.decisions.map((d) => d.id));
  const existingNegIds = new Set(session.negativeMemory.map((n) => n.id));
  const previousDna = session.contextDna;
  const priorResolved = new Set(params.previousCir && previousDna ? findExplicitErrorResolutions(params.previousCir, previousDna.technicalIndex).map((item) => item.errorId) : []);
  const resolvedErrorIds = findExplicitErrorResolutions(params.incomingCir, incomingDna.technicalIndex).filter((item) => !priorResolved.has(item.errorId)).map((item) => item.errorId);
  const priorDecisions = new Map(session.decisions.map((decision) => [decision.id, decision.status]));

  const newDecisionIds = incomingDna.decisionLedger
    .filter((d) => !existingDecisionIds.has(d.id))
    .map((d) => d.id);
  const supersededDecisionIds = incomingDna.decisionLedger
    .filter((d) => d.status === 'superseded' && priorDecisions.get(d.id) !== 'superseded')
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
    newCorrectionIds: changedIds(previousDna?.contextDna.corrections ?? [], incomingDna.contextDna.corrections),
    updatedPreferenceIds: changedIds(previousDna?.contextDna.preferences ?? [], incomingDna.contextDna.preferences),
    newTechnicalArtifacts: changedIds(previousDna?.technicalIndex.items ?? [], incomingDna.technicalIndex.items),
    resolvedErrorIds,
    changedTaskIds: changedIds(session.tasks, collectSessionTasks(incomingSessionState.state)),
    updatedCheckpointId: incomingSessionState.checkpoint.id,
    evidence: incomingSessionState.checkpoint.evidence,
  };
}
