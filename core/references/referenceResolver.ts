import type { Conversation } from '../../types/cir';
import type { ContextDNAExtractionResult } from '../../types/contextDna';
import type {
  ConversationalReferenceIndex,
  ConversationState,
  ReferenceCandidateTarget,
  ReferenceResolutionEntry,
} from '../../types/sessionState';
import { createEvidence } from '../context-dna/textAnalysis';
import { deriveLogicalIdSync } from '../identity/deterministicId';

const REFERENCE_PHRASES: RegExp[] = [
  /\b(next|continue|the previous one|the second option|our project|the same approach|this function|that file|the previous error|don't change the rest)\b/gi,
];

export function resolveConversationalReferences(
  conversation: Conversation,
  dna: ContextDNAExtractionResult,
  state: ConversationState,
): ConversationalReferenceIndex {
  const entries: ReferenceResolutionEntry[] = [];
  const messageOrderById = new Map(conversation.messages.map((m) => [m.id, m.orderIndex]));

  for (const message of conversation.messages) {
    if (message.role !== 'user') {
      continue;
    }

    const activeVersion =
      message.versions.find((v) => v.versionId === message.activeVersionId) ?? message.versions[0];
    if (!activeVersion) {
      continue;
    }

    for (const regex of REFERENCE_PHRASES) {
      for (const match of activeVersion.normalizedText.matchAll(regex)) {
        const phrase = match[1];
        if (!phrase) {
          continue;
        }

        const candidates = findCandidatesForPhrase(
          phrase.toLowerCase(),
          message.id,
          message.orderIndex,
          conversation,
          messageOrderById,
          dna,
          state,
        );
        entries.push({
          id: deriveLogicalIdSync('ref', {
            conversationId: conversation.id,
            messageId: message.id,
            phrase,
          }),
          phrase,
          sourceMessageId: message.id,
          ambiguous: candidates.length > 1 || candidates.length === 0,
          candidates,
          evidence: createEvidence({
            conversationId: conversation.id,
            message,
            supportingText: activeVersion.normalizedText.slice(0, 200),
            extractionMethod: 'heuristic',
            assertionStatus: 'heuristically-inferred',
          }),
        });
      }
    }
  }

  return {
    conversationId: conversation.id,
    entries,
  };
}

function findCandidatesForPhrase(
  phrase: string,
  sourceMessageId: string,
  currentOrderIndex: number,
  conversation: Conversation,
  messageOrderById: Map<string, number>,
  dna: ContextDNAExtractionResult,
  state: ConversationState,
): ReferenceCandidateTarget[] {
  const candidates: ReferenceCandidateTarget[] = [];
  const isBeforeCurrent = (msgId: string | null): boolean => {
    if (!msgId) return false;
    const idx = messageOrderById.get(msgId);
    return idx !== undefined && idx < currentOrderIndex;
  };

  if (phrase === 'the second option') {
    for (let i = conversation.messages.length - 1; i >= 0; i -= 1) {
      const prev = conversation.messages[i];
      if (!prev || prev.orderIndex >= currentOrderIndex) continue;
      const ver =
        prev.versions.find((v) => v.versionId === prev.activeVersionId) ?? prev.versions[0];
      if (!ver) continue;
      const optionMatch = /(?:^|\n)\s*(?:2\.|Option 2[:\s])\s*([^\n]+)/i.exec(ver.normalizedText);
      if (optionMatch?.[1]) {
        candidates.push({
          targetId: `${prev.id}:option-2`,
          targetType: 'decision',
          label: optionMatch[1].trim(),
          confidence: 0.9,
          sourceMessageId: prev.id,
        });
        break;
      }
    }
    return candidates;
  }

  if (phrase === 'next' || phrase === 'continue') {
    if (state.activeTask && isBeforeCurrent(state.activeTask.sourceMessageId)) {
      candidates.push({
        targetId: state.activeTask.id,
        targetType: 'task',
        label: state.activeTask.title,
        confidence: 0.75,
        sourceMessageId: state.activeTask.sourceMessageId,
      });
    }
    for (const pending of state.pendingTasks
      .filter((t) => isBeforeCurrent(t.sourceMessageId))
      .slice(0, 2)) {
      if (pending.id !== state.activeTask?.id) {
        candidates.push({
          targetId: pending.id,
          targetType: 'task',
          label: pending.title,
          confidence: 0.55,
          sourceMessageId: pending.sourceMessageId,
        });
      }
    }
  } else if (phrase === 'that file') {
    for (const filePath of dna.technicalIndex.filePaths.slice(-3)) {
      candidates.push({
        targetId: filePath,
        targetType: 'artifact',
        label: filePath,
        confidence: 0.7,
        sourceMessageId,
      });
    }
  } else if (phrase === 'this function') {
    for (const fnName of dna.technicalIndex.functionNames.slice(-3)) {
      candidates.push({
        targetId: fnName,
        targetType: 'artifact',
        label: fnName,
        confidence: 0.7,
        sourceMessageId,
      });
    }
  } else if (phrase === 'the previous error') {
    const errors = dna.technicalIndex.items.filter((i) => i.category === 'error-message');
    for (const err of errors.slice(-2)) {
      candidates.push({
        targetId: err.id,
        targetType: 'error',
        label: err.value,
        confidence: 0.8,
        sourceMessageId: err.sourceMessageId,
      });
    }
  } else if (phrase === 'the same approach' || phrase === 'the second option') {
    for (const dec of dna.decisionLedger.slice(-3)) {
      candidates.push({
        targetId: dec.id,
        targetType: 'decision',
        label: dec.selectedOption ?? dec.proposedOption,
        confidence: 0.65,
        sourceMessageId: dec.supportingMessageIds[0] ?? sourceMessageId,
      });
    }
  }

  return candidates;
}
