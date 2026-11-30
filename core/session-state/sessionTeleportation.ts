import type { Conversation } from '../../types/cir';
import type {
  LogicalSession,
  SessionMergePreview,
  TransferMode,
  TransferResult,
} from '../../types/session';
import { compileContextPrompt, finalizeCompiledOutput } from '../compiler/contextCompiler';
import { computeTokenSimilarity } from '../context-dna/textAnalysis';
import { analyzeBehaviorAndNegativeMemory } from '../behavior/behaviorEngine';
import { extractContextDNA } from '../context-dna/contextDnaEngine';
import { computeSessionDelta, deduplicateMessagesForSession } from '../delta/deltaEngine';
import { getSession, saveSession } from '../storage/sessionStore';
import { buildSessionStateAndCheckpoint } from './sessionStateEngine';

export async function importConversationIntoSession(
  sessionId: string,
  incomingCir: Conversation,
  branchId = 'main',
): Promise<LogicalSession> {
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

  if (added.length === 0 && updated.length === 0 && session.messages.length > 0) {
    return session;
  }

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

export interface GenerateTransferOptions {
  redactSecrets?: boolean | undefined;
  excludeBehavioralContext?: boolean | undefined;
  destinationLimitTokens?: number | undefined;
  reservedOutputTokens?: number | undefined;
}

export async function generateTransferPackage(
  session: LogicalSession,
  mode: TransferMode,
  knownDestinationBaseVersion?: number,
  options: GenerateTransferOptions = {},
): Promise<TransferResult> {
  const warnings: string[] = [];

  const buildSessionCir = (messages: typeof session.messages): Conversation => ({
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
      captureMethod: 'manual-paste' as Conversation['captureMetadata']['captureMethod'],
      sourceUrl: null,
      sourceFilename: null,
      capturedMessageCount: messages.length,
      completenessVerified: session.sourceConnections.length > 0 && messages.length > 0,
      verificationReason:
        session.sourceConnections.length > 0
          ? 'Reconstructed from imported session sources'
          : 'No imported source conversations',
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
  });

  if (mode === 'incremental-delta') {
    const latestDelta = session.deltas[session.deltas.length - 1] ?? null;
    const changedSet = new Set([
      ...(latestDelta?.addedMessageIds ?? []),
      ...(latestDelta?.updatedMessageIds ?? []),
    ]);
    const deltaMessages = session.messages.filter((m) => changedSet.has(m.id));
    const deltaCir = buildSessionCir(deltaMessages);
    const dna = session.contextDna ?? extractContextDNA(buildSessionCir(session.messages));
    const behavior = analyzeBehaviorAndNegativeMemory(buildSessionCir(session.messages));
    const sessionState = buildSessionStateAndCheckpoint(
      buildSessionCir(session.messages),
      dna,
      behavior.negativeMemory,
    );
    const compiledRaw = await compileContextPrompt({
      conversation: deltaCir,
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
      },
      mode: 'full-continuity',
      format: 'markdown',
    });
    const finalized = await finalizeCompiledOutput(compiledRaw, {
      redactSecrets: options.redactSecrets ?? true,
      destinationLimitTokens: options.destinationLimitTokens,
      reservedOutputTokens: options.reservedOutputTokens,
    });
    const compiled = finalized.compiled;

    if (
      knownDestinationBaseVersion === undefined ||
      !latestDelta ||
      latestDelta.baseSessionVersion !== knownDestinationBaseVersion
    ) {
      warnings.push(
        'Destination base session version is unknown or mismatched; recommend full-session transfer.',
      );
      return {
        mode: 'incremental-delta',
        recommendedFallback: 'full-session',
        requiredBaseVersion: latestDelta?.baseSessionVersion ?? null,
        sessionVersion: session.version,
        prompt: compiled.prompt,
        delta: latestDelta,
        warnings: [...warnings, ...compiled.warnings],
        compilation: {
          tokenEstimate: compiled.estimatedTokenCount,
          characterCount: compiled.prompt.length,
          contentIntegrityHash: compiled.contentIntegrityHash,
          includedMessageIds: compiled.includedMessageIds,
          omittedMessageIds: compiled.omittedMessageIds,
          includedSections: compiled.includedSections,
          privacyApplied: finalized.privacyApplied,
          redactionCount: finalized.redactionCount,
        },
      };
    }

    return {
      mode: 'incremental-delta',
      recommendedFallback: null,
      requiredBaseVersion: latestDelta.baseSessionVersion,
      sessionVersion: session.version,
      prompt: compiled.prompt,
      delta: latestDelta,
      warnings: [...warnings, ...compiled.warnings],
      compilation: {
        tokenEstimate: compiled.estimatedTokenCount,
        characterCount: compiled.prompt.length,
        contentIntegrityHash: compiled.contentIntegrityHash,
        includedMessageIds: compiled.includedMessageIds,
        omittedMessageIds: compiled.omittedMessageIds,
        includedSections: compiled.includedSections,
        privacyApplied: finalized.privacyApplied,
        redactionCount: finalized.redactionCount,
      },
    };
  }

  const fullCir = buildSessionCir(session.messages);
  const dna = session.contextDna ?? extractContextDNA(fullCir);
  const behavior = analyzeBehaviorAndNegativeMemory(fullCir);
  const sessionState = buildSessionStateAndCheckpoint(fullCir, dna, behavior.negativeMemory);
  const compiledRaw = await compileContextPrompt({
    conversation: mode === 'checkpoint' ? buildSessionCir([]) : fullCir,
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
    },
    mode: mode === 'checkpoint' ? 'custom' : 'full-continuity',
    format: 'markdown',
    ...(mode === 'checkpoint'
      ? { customSections: ['A', 'B', 'C', 'F', 'G', 'H', 'I', 'M', 'N'] as const }
      : {}),
  });
  const finalized = await finalizeCompiledOutput(compiledRaw, {
    redactSecrets: options.redactSecrets ?? true,
    destinationLimitTokens: options.destinationLimitTokens,
    reservedOutputTokens: options.reservedOutputTokens,
  });
  const compiled = finalized.compiled;

  return {
    mode,
    recommendedFallback: null,
    requiredBaseVersion: null,
    sessionVersion: session.version,
    prompt: compiled.prompt,
    delta: null,
    warnings: [...warnings, ...compiled.warnings],
    compilation: {
      tokenEstimate: compiled.estimatedTokenCount,
      characterCount: compiled.prompt.length,
      contentIntegrityHash: compiled.contentIntegrityHash,
      includedMessageIds: compiled.includedMessageIds,
      omittedMessageIds: compiled.omittedMessageIds,
      includedSections: compiled.includedSections,
      privacyApplied: finalized.privacyApplied,
      redactionCount: finalized.redactionCount,
    },
  };
}
