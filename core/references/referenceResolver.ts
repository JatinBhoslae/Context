import { explicitTaskEvents } from '../session-state/explicitTaskEvents';
import { projectActiveConversation } from '../conversation/activeProjection';
import type { Conversation } from '../../types/cir';
import type { ContextDNAExtractionResult } from '../../types/contextDna';
import type {
  ConversationalReferenceIndex,
  ConversationState,
  ReferenceCandidateTarget,
  ReferenceResolutionEntry,
} from '../../types/sessionState';
import { createEvidence, stripFencedCodeBlocks } from '../context-dna/textAnalysis';
import { getHistoricalStateBeforeMessage } from '../session-state/conversationStateEngine';
import { deriveLogicalIdSync } from '../identity/deterministicId';

const REFERENCE_PHRASES: RegExp[] = [
  /\b(next|continue|the previous one|the second option|our project|the same approach|this function|that file|the previous error|don't change the rest)\b/gi,
];

export function resolveConversationalReferences(
  conversation: Conversation,
  dna: ContextDNAExtractionResult,
  _state: ConversationState,
): ConversationalReferenceIndex {
  conversation = projectActiveConversation(conversation);
  const entries: ReferenceResolutionEntry[] = [];
  // Prefix replay is conservative but can be expensive on long source histories.
  // Exhausted replay leaves references unresolved, never falls back to future state.
  let replayCharacters = 32 * 1024 * 1024;
  let replayMessages = 100_000;
  let prefixCharacters = 0;
  let prefixMessages = 0;
  const messageOrderById = new Map(conversation.messages.map((m) => [m.id, m.orderIndex]));

  for (const message of conversation.messages) {
    const activeVersion =
      message.versions.find((v) => v.versionId === message.activeVersionId) ?? message.versions[0];
    if (!activeVersion) {
      continue;
    }

    const previousCharacters = prefixCharacters;
    const previousMessages = prefixMessages;
    prefixCharacters += activeVersion.normalizedText.length;
    prefixMessages += 1;
    if (message.role !== 'user') continue;
    const prose = stripFencedCodeBlocks(activeVersion.normalizedText);
    const matches = REFERENCE_PHRASES.flatMap((regex) => [...prose.matchAll(regex)]).filter((match) => {
      if (match[1]?.toLowerCase() !== 'next') return true;
      const line = prose.slice(prose.lastIndexOf('\n', match.index - 1) + 1, prose.indexOf('\n', match.index) === -1 ? prose.length : prose.indexOf('\n', match.index));
      // A named next-task declaration is not a reference to an earlier task.
      return !line.split(/(?<=[.!?])\s+/).some((sentence) => explicitTaskEvents(sentence).some((event) => event.status === 'active'));
    });
    if (matches.length === 0) continue;
    const historicalPhrases = new Set(['next', 'continue', 'the same approach']);
    const needsHistory = matches.some((match) => historicalPhrases.has((match[1] ?? '').toLowerCase()));
    const canReplay = needsHistory && previousCharacters <= replayCharacters && previousMessages <= replayMessages;
    const history = canReplay ? getHistoricalStateBeforeMessage(conversation, message.id) : null;
    if (canReplay) { replayCharacters -= previousCharacters; replayMessages -= previousMessages; }
    for (const match of matches) {
        const phrase = match[1];
        if (!phrase) {
          continue;
        }

        const historyUnavailable = historicalPhrases.has(phrase.toLowerCase()) && history === null;
        const candidates = historyUnavailable ? [] : findCandidatesForPhrase(
          phrase.toLowerCase(),
          message.id,
          message.orderIndex,
          conversation,
          messageOrderById,
          history?.dna ?? dna,
          history?.state ?? _state,
        );
        entries.push({
          id: deriveLogicalIdSync('ref', {
            conversationId: conversation.id,
            messageId: message.id,
            phrase,
            offset: match.index,
          }),
          phrase,
          sourceMessageId: message.id,
          ambiguous: candidates.length > 1 || candidates.length === 0,
          ...(historyUnavailable ? { resolutionReason: 'Historical replay limit reached; reference left unresolved.' } : {}),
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
  } else if (phrase === 'that file' || phrase === 'this function') {
    const category = phrase === 'that file' ? 'file-path' : 'function-name';
    const distinct = new Map<string, ContextDNAExtractionResult['technicalIndex']['items'][number]>();
    for (const item of dna.technicalIndex.items) {
      if (item.category === category && isBeforeCurrent(item.sourceMessageId)) {
        distinct.delete(item.value);
        distinct.set(item.value, item);
      }
    }
    for (const item of [...distinct.values()].slice(-3)) {
      candidates.push({ targetId: item.id, targetType: 'artifact', label: item.value,
        confidence: 0.7, sourceMessageId: item.sourceMessageId });
    }
  } else if (phrase === 'the previous error') {
    const errors = dna.technicalIndex.items.filter((i) => i.category === 'error-message' && isBeforeCurrent(i.sourceMessageId));
    for (const err of errors.slice(-2)) {
      candidates.push({
        targetId: err.id,
        targetType: 'error',
        label: err.value,
        confidence: 0.8,
        sourceMessageId: err.sourceMessageId,
      });
    }
  } else if (phrase === 'the same approach') {
    for (const dec of dna.decisionLedger.filter((decision) => decision.status === 'confirmed' || decision.status === 'proposed' || decision.status === 'conflicted').slice(-3)) {
      candidates.push({
        targetId: dec.id,
        targetType: 'decision',
        label: dec.selectedOption ?? dec.proposedOption,
        confidence: 0.65,
        sourceMessageId: dec.supportingMessageIds[0] ?? sourceMessageId,
      });
    }
  }

  if (phrase === 'the previous one' || phrase === "don't change the rest") {
    const previous = [...conversation.messages].reverse().find((message) => message.orderIndex < currentOrderIndex && message.role === 'assistant');
    const version = previous?.versions.find((candidate) => candidate.versionId === previous.activeVersionId);
    if (previous && version) candidates.push({ targetId: previous.id, targetType: 'message', label: version.normalizedText,
      confidence: 0.6, sourceMessageId: previous.id });
  }
  return candidates;
}
