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

export function generateTransferPackage(
  session: LogicalSession,
  mode: TransferMode,
  knownDestinationBaseVersion?: number,
): TransferResult {
  const warnings: string[] = [];

  if (mode === 'incremental-delta') {
    const latestDelta = session.deltas[session.deltas.length - 1] ?? null;
    const addedSet = new Set(latestDelta?.addedMessageIds ?? []);
    const addedMessagesText = session.messages
      .filter((m) => addedSet.has(m.id))
      .map((m) => {
        const v = m.versions.find((ver) => ver.versionId === m.activeVersionId) ?? m.versions[0];
        return `[${m.role.toUpperCase()}]: ${v?.normalizedText ?? ''}`;
      })
      .join('\n');

    const deltaPrompt = [
      `## [A] ContextOS Incremental Delta (CRP v1.0)`,
      `- Session: ${session.title} (${session.sessionId})`,
      `- Base Version: v${String(latestDelta?.baseSessionVersion ?? 0)} -> v${String(session.version)}`,
      `## [B] Added Messages (${String(latestDelta?.addedMessageIds.length ?? 0)})`,
      addedMessagesText || '- None',
    ].join('\n');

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
        prompt: deltaPrompt,
        delta: latestDelta,
        warnings,
      };
    }

    return {
      mode: 'incremental-delta',
      recommendedFallback: null,
      requiredBaseVersion: latestDelta.baseSessionVersion,
      sessionVersion: session.version,
      prompt: deltaPrompt,
      delta: latestDelta,
      warnings,
    };
  }

  if (mode === 'checkpoint') {
    const latestCheckpoint = session.checkpoints[session.checkpoints.length - 1];
    const confirmedDecisions = session.decisions
      .filter((d) => d.status === 'confirmed')
      .map((d) => `- ${d.subject}: ${d.selectedOption ?? d.proposedOption}`)
      .join('\n');
    const checkpointPrompt = [
      `## [A] ContextOS Continuation Checkpoint (CRP v1.0)`,
      `- Session: ${session.title} (v${String(session.version)})`,
      `- Objective: ${latestCheckpoint?.currentObjective ?? 'Not specified'}`,
      `- Continuation Point: ${latestCheckpoint?.suggestedContinuationPoint ?? 'No continuation point.'}`,
      `## [G] Confirmed Decisions`,
      confirmedDecisions || '- None',
    ].join('\n');
    return {
      mode: 'checkpoint',
      recommendedFallback: null,
      requiredBaseVersion: null,
      sessionVersion: session.version,
      prompt: checkpointPrompt,
      delta: null,
      warnings,
    };
  }

  const transcript = session.messages
    .map((m) => {
      const v = m.versions.find((ver) => ver.versionId === m.activeVersionId) ?? m.versions[0];
      return `[${m.role.toUpperCase()} | ${m.id}]\n${v?.normalizedText ?? ''}`;
    })
    .join('\n\n');
  const confirmedDecisions = session.decisions
    .filter((d) => d.status === 'confirmed')
    .map((d) => `- ${d.subject}: ${d.selectedOption ?? d.proposedOption}`)
    .join('\n');
  const fullPrompt = [
    `## [A] ContextOS Full Session Transfer (CRP v1.0)`,
    `- Session: ${session.title} (v${String(session.version)}, ${String(session.messages.length)} messages)`,
    `## [G] Confirmed Decisions`,
    confirmedDecisions || '- None',
    `## [L] Accumulated Conversation Transcript`,
    transcript || '- Empty',
  ].join('\n\n');

  return {
    mode: 'full-session',
    recommendedFallback: null,
    requiredBaseVersion: null,
    sessionVersion: session.version,
    prompt: fullPrompt,
    delta: null,
    warnings,
  };
}
