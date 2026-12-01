import { projectActiveConversation } from '../conversation/activeProjection';
import type { NegativeMemoryCollection } from '../../types/behavior';
import type { Conversation } from '../../types/cir';
import type { ContextDNAExtractionResult } from '../../types/contextDna';
import {
  SESSION_STATE_VERSION,
  type DetailedSessionCheckpoint,
  type SessionStateResult,
} from '../../types/sessionState';
import { deriveLogicalIdSync } from '../identity/deterministicId';
import { resolveConversationalReferences } from '../references/referenceResolver';
import { buildConversationStateAndTimeline } from './conversationStateEngine';

export function buildSessionStateAndCheckpoint(
  conversation: Conversation,
  dna: ContextDNAExtractionResult,
  negativeMemory?: NegativeMemoryCollection,
): SessionStateResult {
  conversation = projectActiveConversation(conversation);
  const { state, timeline } = buildConversationStateAndTimeline(conversation, dna);
  const referenceIndex = resolveConversationalReferences(conversation, dna, state);

  const lastMessage = conversation.messages.at(-1);
  const activeBranch = conversation.branches.find((branch) => branch.isActive && lastMessage && branch.messageIds.includes(lastMessage.id)) ?? conversation.branches.find((branch) => branch.isActive);
  const latestRelevantMessageIds = conversation.messages.slice(-5).map((m) => m.id);

  const checkpoint: DetailedSessionCheckpoint = {
    id: deriveLogicalIdSync('chk', {
      conversationId: conversation.id,
      activeBranchId: activeBranch?.branchId ?? null,
      latestRelevantMessageIds,
      currentObjective: state.currentObjective,
      activeTaskStatus: state.activeTask?.status ?? 'none',
    }),
    createdAt: new Date().toISOString(),
    currentObjective: state.currentObjective,
    activeBranchId: activeBranch?.branchId ?? null,
    latestRelevantMessageIds,
    currentTaskStatus: state.activeTask?.status ?? 'none',
    openQuestions: dna.unresolvedQuestions
      .filter((q) => q.status === 'open' && lastMessage?.role === 'user' && q.evidence.some((entry) => entry.sourceMessageId === lastMessage.id))
      .map((q) => q.question),
    importantConfirmedDecisionIds: dna.decisionLedger
      .filter((d) => d.status === 'confirmed')
      .map((d) => d.id),
    relevantNegativeMemoryIds: negativeMemory ? negativeMemory.records.map((r) => r.id) : [],
    recentChanges: timeline.entries.slice(-5).map((e) => e.summary),
    referenceCandidates: referenceIndex.entries,
    suggestedContinuationPoint: lastMessage?.role === 'unknown'
      ? 'Speaker attribution unavailable. Inspect the latest retained transcript evidence and ask the user if the continuation is ambiguous.'
      : state.activeTask?.title ?? state.mostRecentUserInstruction,
    evidence: state.activeTask?.evidence ?? [],
  };

  return {
    schemaVersion: SESSION_STATE_VERSION,
    conversationId: conversation.id,
    state,
    timeline,
    referenceIndex,
    checkpoint,
  };
}
