import type { Conversation } from '../../types/cir';
import type { CompilerFormat } from '../../types/compiler';
import type {
  LogicalSession,
  SessionDelta,
  SessionMergePreview,
  TransferMode,
  TransferResult,
} from '../../types/session';
import { sessionDeltaSchema } from '../../schemas/session';
import { analyzeBehaviorAndNegativeMemory } from '../behavior/behaviorEngine';
import { compileContextPrompt, finalizeCompiledOutput } from '../compiler/contextCompiler';
import { extractContextDNA } from '../context-dna/contextDnaEngine';
import { computeTokenSimilarity } from '../context-dna/textAnalysis';
import { computeSessionDelta, deduplicateMessagesForSession } from '../delta/deltaEngine';
import {
  exportRedactedCIRJson,
  PRIVACY_DETECTION_DISCLAIMER,
} from '../privacy/privacyEngine';
import { getSession, saveSession, sessionDb } from '../storage/sessionStore';
import { resolveTokenBudget } from '../tokenization/tokenManager';
import { buildSessionStateAndCheckpoint } from './sessionStateEngine';

export async function importConversationIntoSession(
  sessionId: string,
  incomingCir: Conversation,
  branchId = 'main',
): Promise<LogicalSession> {
  return sessionDb.transaction('rw', sessionDb.sessions, () => importConversationRecord(sessionId, incomingCir, branchId));
}

async function importConversationRecord(sessionId: string, incomingCir: Conversation, branchId: string): Promise<LogicalSession> {
  const session = await getSession(sessionId);
  if (!session) {
    throw new Error(`Session ${sessionId} not found.`);
  }

  const { added, updated } = deduplicateMessagesForSession(session.messages, incomingCir.messages);
  if (added.length === 0 && updated.length === 0) {
    return session;
  }

  const updatedMap = new Map(updated.map((m) => [m.id, m]));
  const mergedMessages = session.messages.map((existing) => {
    const incoming = updatedMap.get(existing.id);
    if (!incoming) return existing;
    const newVersion = incoming.versions[0];
    if (!newVersion) return existing;
    return {
      ...existing,
      activeVersionId: newVersion.versionId,
      versions: [...existing.versions, { ...newVersion, versionIndex: existing.versions.length }],
    };
  });
  const allMessages = [...mergedMessages, ...added].map((msg, idx) => ({
    ...msg,
    orderIndex: idx,
    metadata: {
      ...msg.metadata,
      sourceLocalOrderIndex:
        typeof msg.metadata['sourceLocalOrderIndex'] === 'number'
          ? msg.metadata['sourceLocalOrderIndex']
          : msg.orderIndex,
    },
  }));
  const mergedCir: Conversation = {
    ...incomingCir,
    id: session.sessionId,
    messages: allMessages,
  };

  const dna = extractContextDNA(mergedCir);
  const behavior = analyzeBehaviorAndNegativeMemory(mergedCir);
  const sessionState = buildSessionStateAndCheckpoint(mergedCir, dna, behavior.negativeMemory);
  const delta = computeSessionDelta({
    session,
    incomingCir,
    incomingDna: dna,
    incomingNegativeMemory: behavior.negativeMemory,
    incomingSessionState: sessionState,
    addedMessages: added,
    updatedMessages: updated,
  });

  const now = new Date().toISOString();
  const nextVersion = session.version + 1;

  const updatedSession: LogicalSession = {
    ...session,
    version: nextVersion,
    updatedAt: now,
    activeBranchId: branchId,
    sourceConnections: [
      ...session.sourceConnections,
      {
        connectionId: crypto.randomUUID(),
        platform: incomingCir.captureMetadata.platform,
        sourceConversationId: incomingCir.sourceConversationId,
        branchId,
        importedAt: now,
        messageCount: added.length,
      },
    ],
    messages: allMessages,
    checkpoints: [...session.checkpoints, sessionState.checkpoint],
    versionHistory: [
      ...session.versionHistory,
      {
        version: nextVersion,
        createdAt: now,
        summary: `Imported ${String(added.length)} added, ${String(updated.length)} updated message(s) from ${incomingCir.captureMetadata.platform}`,
        branchId,
        messageCount: allMessages.length,
      },
    ],
    contextDna: dna,
    decisions: dna.decisionLedger,
    negativeMemory: behavior.negativeMemory.records,
    tasks: [
      ...(sessionState.state.activeTask ? [sessionState.state.activeTask] : []),
      ...sessionState.state.pendingTasks,
      ...sessionState.state.completedTasks,
      ...sessionState.state.deferredTasks,
      ...sessionState.state.blockedTasks,
    ],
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

  for (let i = 0; i < session.decisions.length; i++) {
    const d1 = session.decisions[i];
    if (!d1 || (d1.status !== 'confirmed' && d1.status !== 'conflicted')) {
      continue;
    }
    for (let j = i + 1; j < session.decisions.length; j++) {
      const d2 = session.decisions[j];
      if (!d2 || (d2.status !== 'confirmed' && d2.status !== 'conflicted')) {
        continue;
      }
      if (
        computeTokenSimilarity(d1.subject, d2.subject) >= 0.3 &&
        (d1.selectedOption ?? d1.proposedOption).toLowerCase() !==
        (d2.selectedOption ?? d2.proposedOption).toLowerCase()
      ) {
        conflictingDecisions.push({
          subject: d1.subject,
          sourceDecision: d1,
          targetDecision: d2,
        });
      }
    }
  }

  return {
    sessionId: session.sessionId,
    sourceBranchId,
    targetBranchId,
    conflictingDecisions,
    conflictingTasks,
    requiresUserReview: conflictingDecisions.length > 0 || conflictingTasks.length > 0,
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

/** Builds a synthetic conversation from stored session messages.
 * Reconstruction is not proof of the original source's completeness.
 */
function buildSessionCir(
  session: LogicalSession,
  messages: LogicalSession['messages'],
): Conversation {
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
    branches: [],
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
  const dna = session.contextDna ?? extractContextDNA(fullCir);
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
  const transferCir = isDelta
    ? buildSessionCir(session, session.messages.filter((message) => changedIds.has(message.id)))
    : fullCir;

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
    checkpoint: session.checkpoints[session.checkpoints.length - 1] ?? sessionState.checkpoint,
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
      includedSections: compiled.includedSections,
      omittedSections: compiled.omittedSections ?? [],
      availablePromptBudgetTokens: compiled.availablePromptBudgetTokens ?? resolvedBudget.availablePromptBudgetTokens,
      oversized: compiled.oversized ?? finalized.tokenReport.oversized,
      privacyApplied: finalized.privacyApplied,
      redactionCount: finalized.redactionCount,
    },
  };
}
