import { computeContentHash } from '../integrity/contentHash';
import { retainPreviousSnapshot } from './sessionSnapshots';
import type { Conversation } from '../../types/cir';
import type { CompilerFormat } from '../../types/compiler';
import type {
  LogicalSession,
  SessionDelta,
  SessionMergePreview,
  TransferMode,
  TransferResult,
} from '../../types/session';
import { projectActiveConversation } from '../conversation/activeProjection';
import { buildSessionCir } from './sessionConversation';
import { sessionDeltaSchema } from '../../schemas/session';
import { analyzeBehaviorAndNegativeMemory } from '../behavior/behaviorEngine';
import { compileContextPrompt, finalizeCompiledOutput } from '../compiler/contextCompiler';
import { extractContextDNA } from '../context-dna/contextDnaEngine';
import { computeTokenSimilarity } from '../context-dna/textAnalysis';
import { collectSessionTasks, computeSessionDelta, deduplicateMessagesForSession, getCanonicalMessageKey } from '../delta/deltaEngine';
import {
  exportRedactedCIRJson,
  PRIVACY_DETECTION_DISCLAIMER,
} from '../privacy/privacyEngine';
import { getSession, saveSession, sessionDb } from '../storage/sessionStore';
import { validateConversationIntegrity, validateMessageIntegrity } from '../integrity/integrityValidator';
import { resolveTokenBudget } from '../tokenization/tokenManager';
import { buildSessionStateAndCheckpoint } from './sessionStateEngine';

export async function importConversationIntoSession(
  sessionId: string,
  incomingCir: Conversation,
  branchId = 'main',
  suppressKnownTransfers = false,
): Promise<LogicalSession> {
  const snapshot = structuredClone(incomingCir);
  const integrity = await validateConversationIntegrity(snapshot);
  if (!integrity.report.valid) throw new Error('Conversation failed integrity validation. No session was changed.');
  const candidateHashes = new Map<string, string>();
  if (suppressKnownTransfers) {
    for (const message of snapshot.messages) {
      if (message.role !== 'user') continue;
      const revision = message.versions.find((version) => version.versionId === message.activeVersionId);
      if (revision) candidateHashes.set(message.id, await computeContentHash(revision.normalizedText));
    }
  }
  return sessionDb.transaction('rw', sessionDb.sessions, sessionDb.knownTransfers, () => importConversationRecord(sessionId, snapshot, branchId, candidateHashes));
}

async function importConversationRecord(sessionId: string, incomingCir: Conversation, branchId: string, candidateHashes: ReadonlyMap<string, string>): Promise<LogicalSession> {
  const session = await getSession(sessionId);
  if (!session) {
    throw new Error(`Session ${sessionId} not found.`);
  }

  // Same source in another logical branch must not mutate that branch's history.
  const sourceKeys = new Set(incomingCir.messages.map(getCanonicalMessageKey));
  if (session.messages.some((message) => typeof message.metadata['sessionBranchId'] === 'string' &&
      message.metadata['sessionBranchId'] !== branchId && sourceKeys.has(getCanonicalMessageKey(message)))) {
    throw new Error('Source is already associated with another logical branch. Import to that branch instead.');
  }
  if (incomingCir.sourceConversationId !== null && (incomingCir.captureMetadata.platform === 'pasted-text' || incomingCir.captureMetadata.platform === 'markdown')) {
    const existingSource = session.messages.filter((message) => message.sourceRef.platform === incomingCir.captureMetadata.platform &&
      message.sourceRef.conversationId === incomingCir.sourceConversationId);
    if (existingSource.length > 0 && incomingCir.messages.length !== existingSource.length) {
      const incomingByKey = new Map(incomingCir.messages.map((message) => [getCanonicalMessageKey(message), message]));
      if (incomingCir.messages.length < existingSource.length || existingSource.some((message) => {
        const next = incomingByKey.get(getCanonicalMessageKey(message));
        return !next || next.activeVersionId !== message.activeVersionId;
      })) throw new Error('Linked transcript is shorter or has changed turn positions. Use a separate association ID or review the complete source.');
    }
  }
  const knownPrompts: string[] = [];
  if (candidateHashes.size > 0) {
    const known = await sessionDb.knownTransfers.where('sessionId').equals(sessionId).toArray();
    const hashes = new Set(known.filter((record) => record.branchId === branchId && record.sessionVersion <= session.version).map((record) => record.hash));
    const existingKeys = new Set(session.messages.map(getCanonicalMessageKey));
    for (const message of incomingCir.messages) {
      const hash = candidateHashes.get(message.id);
      if (hash !== undefined && hashes.has(hash) && !existingKeys.has(getCanonicalMessageKey(message))) {
        const revision = message.versions.find((version) => version.versionId === message.activeVersionId);
        if (revision) knownPrompts.push(revision.normalizedText);
      }
    }
  }
  const { added, updated, skippedRecursivePrompts } = deduplicateMessagesForSession(session.messages, incomingCir.messages, knownPrompts);
  if (added.length === 0 && updated.length === 0 && session.activeBranchId === branchId) {
    return session;
  }

  const updatedMap = new Map(updated.map((m) => [m.id, m]));
  const mergedMessages = session.messages.map((existing) => updatedMap.get(existing.id) ?? existing);
  const addedIds = new Set(added.map((message) => message.id));
  const allMessages = [...mergedMessages, ...added].map((msg, idx) => ({
    ...msg,
    orderIndex: idx,
    metadata: {
      ...msg.metadata,
      ...(addedIds.has(msg.id) ? { sessionBranchId: branchId } : {}),
      sourceLocalOrderIndex:
        typeof msg.metadata['sourceLocalOrderIndex'] === 'number'
          ? msg.metadata['sourceLocalOrderIndex']
          : msg.orderIndex,
    },
  }));
  const mergedCir = buildSessionCir({ ...session, activeBranchId: branchId }, allMessages);
  if (session.sourceConnections.length === 0) {
    mergedCir.captureMetadata.platform = incomingCir.captureMetadata.platform;
  }

  const dna = extractContextDNA(mergedCir);
  const behavior = analyzeBehaviorAndNegativeMemory(mergedCir);
  const sessionState = buildSessionStateAndCheckpoint(mergedCir, dna, behavior.negativeMemory);
  const previousCir = buildSessionCir(session, session.messages);
  const previousDna = extractContextDNA(previousCir);
  const previousBehavior = analyzeBehaviorAndNegativeMemory(previousCir);
  const previousState = buildSessionStateAndCheckpoint(previousCir, previousDna, previousBehavior.negativeMemory);
  const delta = computeSessionDelta({
    session: { ...session, contextDna: previousDna, decisions: previousDna.decisionLedger,
      negativeMemory: previousBehavior.negativeMemory.records, tasks: collectSessionTasks(previousState.state) },
    incomingCir: mergedCir,
    previousCir,
    incomingDna: dna,
    incomingNegativeMemory: behavior.negativeMemory,
    incomingSessionState: sessionState,
    addedMessages: added,
    updatedMessages: updated,
  });

  const now = new Date().toISOString();
  const sourceConnection = session.sourceConnections.find((connection) =>
    incomingCir.sourceConversationId !== null &&
    connection.platform === incomingCir.captureMetadata.platform &&
    connection.sourceConversationId === incomingCir.sourceConversationId &&
    connection.branchId === branchId,
  );
  const nextVersion = session.version + 1;

  const updatedSession: LogicalSession = {
    ...session,
    retainedSnapshots: retainPreviousSnapshot(session),
    version: nextVersion,
    updatedAt: now,
    activeBranchId: branchId,
    sourceConnections: sourceConnection
      ? session.sourceConnections.map((connection) => connection.connectionId === sourceConnection.connectionId
        ? { ...connection, importedAt: now, messageCount: connection.messageCount + added.length }
        : connection)
      : [...session.sourceConnections, {
          connectionId: crypto.randomUUID(),
          platform: incomingCir.captureMetadata.platform,
          sourceConversationId: incomingCir.sourceConversationId,
          branchId,
          importedAt: now,
          messageCount: added.length,
        }],
    messages: allMessages,
    checkpoints: [...session.checkpoints, sessionState.checkpoint],
    versionHistory: [
      ...session.versionHistory,
      {
        version: nextVersion,
        createdAt: now,
        summary: `Imported ${String(added.length)} added, ${String(updated.length)} updated message(s) from ${incomingCir.captureMetadata.platform}; ${String(skippedRecursivePrompts)} exact copied package(s) omitted by request`,
        branchId,
        messageCount: allMessages.length,
      },
    ],
    contextDna: dna,
    decisions: dna.decisionLedger,
    negativeMemory: behavior.negativeMemory.records,
    tasks: collectSessionTasks(sessionState.state),
    deltas: [...session.deltas, delta],
  };

  await saveSession(updatedSession);
  return updatedSession;
}

export function previewBranchMerge(
  session: LogicalSession,
  sourceBranchId: string,
  targetBranchId: string,
): SessionMergePreview {
  const conflictingDecisions: SessionMergePreview['conflictingDecisions'] = [];
  const conflictingTasks: SessionMergePreview['conflictingTasks'] = [];

  const warnings: string[] = [];
  function branchMessages(branchId: string): LogicalSession['messages'] {
    return session.messages.filter((message) => {
      if (typeof message.metadata['sessionBranchId'] === 'string') return message.metadata['sessionBranchId'] === branchId;
      // Infer legacy branch ownership only from a unique matching connection, never from position or title.
      if (message.sourceRef.conversationId === null) return false;
      const matching = new Set(session.sourceConnections.filter((connection) =>
        connection.platform === message.sourceRef.platform && connection.sourceConversationId === message.sourceRef.conversationId,
      ).map((connection) => connection.branchId));
      return matching.size === 1 && matching.has(branchId);
    });
  }
  const sourceMessages = branchMessages(sourceBranchId);
  const targetMessages = branchMessages(targetBranchId);
  if (sourceBranchId === targetBranchId || sourceMessages.length === 0 || targetMessages.length === 0) {
    warnings.push('Distinct branch histories could not be established. Review the source attribution.');
  } else {
    const sourceCir = buildSessionCir({ ...session, activeBranchId: sourceBranchId }, sourceMessages);
    const targetCir = buildSessionCir({ ...session, activeBranchId: targetBranchId }, targetMessages);
    const sourceDna = extractContextDNA(sourceCir);
    const targetDna = extractContextDNA(targetCir);
    const activeDecisions = (dna: ReturnType<typeof extractContextDNA>) => dna.decisionLedger.filter((decision) => decision.status === 'confirmed' || decision.status === 'conflicted');
    for (const source of activeDecisions(sourceDna)) {
      for (const target of activeDecisions(targetDna)) {
        if (computeTokenSimilarity(source.subject, target.subject) >= 0.3 &&
            (source.selectedOption ?? source.proposedOption).toLowerCase() !== (target.selectedOption ?? target.proposedOption).toLowerCase()) {
          conflictingDecisions.push({ subject: source.subject, sourceDecision: source, targetDecision: target });
        }
      }
    }
    const sourceTasks = collectSessionTasks(buildSessionStateAndCheckpoint(sourceCir, sourceDna).state);
    const targetTasks = collectSessionTasks(buildSessionStateAndCheckpoint(targetCir, targetDna).state);
    for (const source of sourceTasks) {
      for (const target of targetTasks) {
        if (source.title.trim().toLowerCase() === target.title.trim().toLowerCase() && source.status !== target.status) {
          conflictingTasks.push({ title: source.title, sourceTask: source, targetTask: target });
        }
      }
    }
  }
  if (session.messages.some((message) => typeof message.metadata['sessionBranchId'] !== 'string')) {
    warnings.push('Legacy records may have incomplete branch attribution; this preview is not a merge operation.');
  }

  return {
    sessionId: session.sessionId,
    sourceBranchId,
    targetBranchId,
    conflictingDecisions,
    conflictingTasks,
    requiresUserReview: warnings.length > 0 || conflictingDecisions.length > 0 || conflictingTasks.length > 0,
    warnings,
  };
}

/**
 * Shared compiler configuration for session transfers.
 * Transfer mode determines the transcript and section scope.
 */
export interface GenerateTransferOptions {
  includeEvidenceMarkers?: boolean | undefined;
  format?: CompilerFormat | undefined;
  nextUserRequest?: string | undefined;
  redactSecrets?: boolean | undefined;
  excludeBehavioralContext?: boolean | undefined;
  destinationLimitTokens?: number | undefined;
  reservedOutputTokens?: number | undefined;
  overheadAllowanceTokens?: number | undefined;
}

/**
 * Evidence text may change during privacy filtering, but identifiers,
 * versions, references and source locations must remain intact.
 * Source locations continue to describe the original local evidence.
 */
function deltaIdentitySnapshot(delta: SessionDelta) {
  return {
    ...delta,
    evidence: delta.evidence.map((item) => ({
      ...item,
      supportingText: '',
    })),
  };
}

/**
 * Prepare a detached, schema-validated structured delta for transfer.
 * Use the same recursive privacy engine as the redacted JSON export.
 * Never fall back to returning the original delta when filtering fails.
 */
function prepareTransferDelta(
  delta: SessionDelta,
  redactSecrets: boolean,
): { delta: SessionDelta; redactionCount: number } {
  const validated = sessionDeltaSchema.safeParse(delta);

  if (!validated.success) {
    throw new Error('Session delta failed transfer schema validation.');
  }

  if (!redactSecrets) {
    return { delta: validated.data, redactionCount: 0 };
  }

  try {
    const exported = exportRedactedCIRJson(validated.data);
    const jsonValue: unknown = JSON.parse(exported.json);
    const redacted = sessionDeltaSchema.safeParse(jsonValue);

    if (!redacted.success) {
      throw new Error('Invalid redacted delta.');
    }

    // A detected secret in an identity/reference field cannot be
    // replaced safely without potentially breaking delta application.
    // Refuse the transfer instead of returning corrupted identifiers.
    if (
      JSON.stringify(deltaIdentitySnapshot(validated.data)) !==
      JSON.stringify(deltaIdentitySnapshot(redacted.data))
    ) {
      throw new Error('Redaction changed delta identity metadata.');
    }

    return {
      delta: redacted.data,
      redactionCount: exported.redactionCount,
    };
  } catch {
    // Do not disclose validation or serialization details that could
    // contain credentials. Fail closed rather than return raw data.
    throw new Error('Structured delta privacy filtering failed. No transfer was generated.');
  }
}

/**
 * Compiles all session transfer modes through one canonical budget and
 * privacy-aware output pipeline. Full and delta transfers retain all
 * requested transcript messages, reporting oversized output rather than
 * silently truncating it. Checkpoint mode intentionally omits the transcript.
 * The compilation hash, token budget and redaction count describe only
 * the final prompt, not the separate structured delta payload.
 */
export async function generateTransferPackage(
  session: LogicalSession,
  mode: TransferMode,
  knownDestinationBaseVersion?: number,
  options: GenerateTransferOptions = {},
): Promise<TransferResult> {
  const resolvedBudget = resolveTokenBudget({
    destinationLimitTokens: options.destinationLimitTokens,
    reservedOutputTokens: options.reservedOutputTokens,
    overheadAllowanceTokens: options.overheadAllowanceTokens,
  });
  const redactSecrets = options.redactSecrets ?? true;
  const warnings: string[] = [];
  warnings.push('Transfers use the selected logical branch and active source paths; archived alternatives remain local.');

  const isDelta = mode === 'incremental-delta';
  const isCheckpoint = mode === 'checkpoint';
  const latestDelta = isDelta ? session.deltas[session.deltas.length - 1] ?? null : null;
  const baseMismatch = isDelta && (
    knownDestinationBaseVersion === undefined ||
    latestDelta === null ||
    latestDelta.sessionId !== session.sessionId ||
    latestDelta.baseSessionVersion !== knownDestinationBaseVersion ||
    latestDelta.targetSessionVersion !== session.version
  );

  if (baseMismatch) {
    warnings.push(
      'Destination base session version is unknown or mismatched, or the delta is stale; use a full-session transfer instead.',
    );
    // An incompatible delta must not be exposed as a usable payload,
    // even if the caller explicitly disabled redaction.
    return {
      mode,
      recommendedFallback: 'full-session',
      requiredBaseVersion: latestDelta?.baseSessionVersion ?? null,
      sessionVersion: session.version,
      prompt: '',
      delta: null,
      warnings,
    };
  }

  const messageValidation = await validateMessageIntegrity(session.messages);
  if (messageValidation.issues.some((issue) => issue.severity === 'error')) {
    throw new Error('Stored session failed message integrity validation. No transfer was generated.');
  }

  const preparedDelta = latestDelta === null
    ? null
    : prepareTransferDelta(latestDelta, redactSecrets);

  if (redactSecrets) {
    warnings.push(PRIVACY_DETECTION_DISCLAIMER);

    if (preparedDelta !== null) {
      warnings.push(
        `Structured delta redactions: ${String(preparedDelta.redactionCount)}. Compilation integrity and token metadata describe the prompt only.`,
      );
    }
  } else {
    warnings.push(
      'Unredacted transfer: may contain sensitive credentials or private conversation data. Review before sharing.',
    );

    if (preparedDelta !== null) {
      warnings.push('Structured delta is unredacted. Compilation integrity and token metadata describe the prompt only.');
    }
  }

  const fullCir = buildSessionCir(session, session.messages);
  const dna = extractContextDNA(fullCir);
  const behavior = analyzeBehaviorAndNegativeMemory(fullCir, {
    excludeBehavioralContext: options.excludeBehavioralContext,
  });
  const sessionState = buildSessionStateAndCheckpoint(fullCir, dna, behavior.negativeMemory);

  // Use the original local identifiers for message selection. The
  // detached transfer delta is only used at the output boundary.
  const changedIds = new Set([
    ...(latestDelta?.addedMessageIds ?? []),
    ...(latestDelta?.updatedMessageIds ?? []),
  ]);
  const activeCir = projectActiveConversation(fullCir);
  const changedMessages = activeCir.messages.filter((message) => changedIds.has(message.id));
  const changedActiveIds = new Set(changedMessages.map((message) => message.id));
  const transferCir = isDelta ? { ...activeCir, messages: changedMessages.map((message) => ({ ...message,
    parentMessageId: message.parentMessageId !== null && changedActiveIds.has(message.parentMessageId) ? message.parentMessageId : null,
  })) } : activeCir;

  const compiledRaw = await compileContextPrompt({
    conversation: transferCir,
    contextDna: dna,
    decisionLedger: dna.decisionLedger,
    technicalIndex: dna.technicalIndex,
    behavioralFingerprint: behavior.fingerprint,
    styleBlueprint: behavior.styleBlueprint,
    negativeMemory: behavior.negativeMemory,
    timeline: sessionState.timeline,
    referenceIndex: sessionState.referenceIndex,
    checkpoint: sessionState.checkpoint,
    workingState: sessionState.state,
    integrityReport: null,
    privacyOptions: {
      excludeBehavioralContext: options.excludeBehavioralContext,
      redactSecrets,
    },
    budget: {
      maxEstimatedTokens: resolvedBudget.availablePromptBudgetTokens,
    },
    mode: isCheckpoint ? 'custom' : 'full-continuity',
    format: options.format ?? 'markdown',
    nextUserRequest: options.nextUserRequest,
    includeEvidenceMarkers: options.includeEvidenceMarkers,
    customSections: isCheckpoint
      ? ['A', 'B', 'C', 'F', 'G', 'H', 'I', 'M', 'N']
      : undefined,
  });

  const finalized = await finalizeCompiledOutput(compiledRaw, {
    redactSecrets,
    resolvedBudget,
  });
  const compiled = finalized.compiled;

  return {
    mode,
    recommendedFallback: null,
    requiredBaseVersion: latestDelta?.baseSessionVersion ?? null,
    sessionVersion: session.version,
    prompt: compiled.prompt,
    delta: preparedDelta?.delta ?? null,
    warnings: [...new Set([...warnings, ...compiled.warnings, ...finalized.tokenReport.warnings])],
    compilation: {
      tokenEstimate: compiled.estimatedTokenCount,
      characterCount: compiled.characterCount,
      contentIntegrityHash: compiled.contentIntegrityHash,
      tokenReport: finalized.tokenReport,
      includedMessageIds: compiled.includedMessageIds,
      omittedMessageIds: compiled.omittedMessageIds,
      mandatoryMessageIds: compiled.mandatoryMessageIds ?? [],
      partialMessageIds: compiled.partialMessageIds ?? [],
      includedSections: compiled.includedSections,
      omittedSections: compiled.omittedSections ?? [],
      availablePromptBudgetTokens: compiled.availablePromptBudgetTokens ?? resolvedBudget.availablePromptBudgetTokens,
      oversized: compiled.oversized ?? finalized.tokenReport.oversized,
      privacyApplied: finalized.privacyApplied,
      redactionCount: finalized.redactionCount,
    },
  };
}
