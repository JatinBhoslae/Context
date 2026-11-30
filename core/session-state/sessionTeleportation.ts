import type { Conversation } from '../../types/cir';
import type {
  LogicalSession,
  SessionMergePreview,
  TransferMode,
  TransferResult,
} from '../../types/session';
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

  const dna = extractContextDNA(incomingCir);
  const behavior = analyzeBehaviorAndNegativeMemory(incomingCir);
  const sessionState = buildSessionStateAndCheckpoint(incomingCir, dna, behavior.negativeMemory);

  const { added, updated } = deduplicateMessagesForSession(session.messages, incomingCir.messages);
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
    messages: [...session.messages, ...added],
    checkpoints: [...session.checkpoints, sessionState.checkpoint],
    versionHistory: [
      ...session.versionHistory,
      {
        version: nextVersion,
        createdAt: now,
        summary: `Imported ${String(added.length)} message(s) from ${incomingCir.captureMetadata.platform}`,
        branchId,
        messageCount: session.messages.length + added.length,
      },
    ],
    contextDna: dna,
    decisions: [...session.decisions, ...dna.decisionLedger],
    negativeMemory: [...session.negativeMemory, ...behavior.negativeMemory.records],
    tasks: [
      ...session.tasks,
      ...(sessionState.state.activeTask ? [sessionState.state.activeTask] : []),
      ...sessionState.state.pendingTasks,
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
    if (!d1 || d1.status !== 'confirmed') {
      continue;
    }
    for (let j = i + 1; j < session.decisions.length; j++) {
      const d2 = session.decisions[j];
      if (!d2 || d2.status !== 'confirmed') {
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

export function generateTransferPackage(
  session: LogicalSession,
  mode: TransferMode,
  knownDestinationBaseVersion?: number,
): TransferResult {
  const warnings: string[] = [];

  if (mode === 'incremental-delta') {
    const latestDelta = session.deltas[session.deltas.length - 1] ?? null;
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
        prompt: `ContextOS Delta (Base v${String(latestDelta?.baseSessionVersion ?? 0)} -> v${String(session.version)}): ${String(latestDelta?.addedMessageIds.length ?? 0)} new message(s).`,
        delta: latestDelta,
        warnings,
      };
    }

    return {
      mode: 'incremental-delta',
      recommendedFallback: null,
      requiredBaseVersion: latestDelta.baseSessionVersion,
      sessionVersion: session.version,
      prompt: `ContextOS Delta (Base v${String(latestDelta.baseSessionVersion)} -> v${String(session.version)}): ${String(latestDelta.addedMessageIds.length)} new message(s).`,
      delta: latestDelta,
      warnings,
    };
  }

  if (mode === 'checkpoint') {
    const latestCheckpoint = session.checkpoints[session.checkpoints.length - 1];
    return {
      mode: 'checkpoint',
      recommendedFallback: null,
      requiredBaseVersion: null,
      sessionVersion: session.version,
      prompt: `ContextOS Checkpoint v${String(session.version)}: ${latestCheckpoint?.suggestedContinuationPoint ?? 'No continuation point.'}`,
      delta: null,
      warnings,
    };
  }

  return {
    mode: 'full-session',
    recommendedFallback: null,
    requiredBaseVersion: null,
    sessionVersion: session.version,
    prompt: `ContextOS Full Session v${String(session.version)}: ${String(session.messages.length)} message(s).`,
    delta: null,
    warnings,
  };
}
