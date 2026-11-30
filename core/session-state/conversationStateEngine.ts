import type { Conversation } from '../../types/cir';
import type { ContextDNAExtractionResult } from '../../types/contextDna';
import type {
  ContextTimeline,
  ContextTimelineEntry,
  ConversationState,
  StateTaskItem,
} from '../../types/sessionState';
import { deriveLogicalIdSync } from '../identity/deterministicId';
import {
  computeTokenSimilarity,
  createEvidence,
  segmentSentences,
} from '../context-dna/textAnalysis';

const NEGATED_COMPLETION_PATTERN =
  /\b(not|haven't|have not|hasn't|has not|didn't|did not|never|incomplete|unfinished)\b/i;
const PLAN_CONTEXT_PATTERN =
  /\b(plan|steps|tasks|todo|roadmap|phases|implement|build|complete|let's|we will)\b/i;

const ORDERED_ITEM_REGEX = /^\s*(\d+)\.\s+(.+)$/gm;
const USER_DONE_PATTERN = /\b(completed|done with|finished|verified|works now|passed)\b/i;
const ASSISTANT_DONE_PATTERN =
  /\b(i have completed|i've completed|is now complete|done!|all set)\b/i;
const DEFERRED_PATTERN =
  /\b(defer|postpone|skip(?:\s+\w+){0,3}\s+for now|later|next phase)\b/i;
const BLOCKED_PATTERN = /\b(blocked|waiting on|cannot proceed|stuck on)\b/i;

/**
 * Finds the best matching task for a given sentence text, considering step numbers and similarity.
 */
function findBestMatchingTask(
  sentence: string,
  candidates: StateTaskItem[],
): StateTaskItem | undefined {
  // Try step-number match first
  const stepMatch = /\bstep\s+(\d+)\b/i.exec(sentence);
  if (stepMatch?.[1]) {
    const stepNum = Number(stepMatch[1]);
    const target = candidates.find((c) => c.orderInPlan === stepNum);
    if (target) return target;
  }

  // Try keyword match for specific task references
  const taskKeywords = sentence.toLowerCase();
  const sentenceWords = taskKeywords.split(/\W+/).filter((w) => w.length >= 4);
  let bestSim = 0;
  let bestTarget: StateTaskItem | undefined;
  for (const candidate of candidates) {
    let sim = computeTokenSimilarity(candidate.title, taskKeywords);
    if (sim === 0) {
      const titleWords = candidate.title.toLowerCase().split(/\W+/).filter((w) => w.length >= 4);
      const hasStemOverlap = titleWords.some((tw) =>
        sentenceWords.some((sw) => sw.startsWith(tw) || tw.startsWith(sw)),
      );
      if (hasStemOverlap) {
        sim = 0.25;
      }
    }
    if (sim >= 0.2 && sim > bestSim) {
      bestSim = sim;
      bestTarget = candidate;
    }
  }
  return bestTarget;
}

export function buildConversationStateAndTimeline(
  conversation: Conversation,
  dna: ContextDNAExtractionResult,
): { state: ConversationState; timeline: ContextTimeline } {
  const allTasks: StateTaskItem[] = [];
  const timelineEntries: ContextTimelineEntry[] = [];
  let timelineOrder = 0;

  let mostRecentUserInstruction: string | null = null;
  let currentTopic: string | null = null;

  for (const message of conversation.messages) {
    const activeVersion =
      message.versions.find((v) => v.versionId === message.activeVersionId) ?? message.versions[0];
    if (!activeVersion) {
      continue;
    }

    const text = activeVersion.normalizedText;

    if (message.role === 'user') {
      mostRecentUserInstruction = text;
      const firstSentence = segmentSentences(text)[0];
      if (firstSentence) {
        currentTopic = firstSentence.slice(0, 120);
      }
    }

    // Parse ordered lists only when the message indicates a task plan
    if (PLAN_CONTEXT_PATTERN.test(text)) {
      for (const match of text.matchAll(ORDERED_ITEM_REGEX)) {
        const orderNum = Number(match[1]);
        const title = match[2]?.trim();
        if (title && !Number.isNaN(orderNum)) {
          allTasks.push({
            id: deriveLogicalIdSync('task', {
              conversationId: conversation.id,
              sourceMessageId: message.id,
              orderInPlan: orderNum,
              title,
            }),
            title,
            status: 'pending',
            orderInPlan: orderNum,
            sourceMessageId: message.id,
            assertionStatus:
              message.role === 'user' ? 'explicitly-stated' : 'suggested-by-assistant',
            evidence: [
              createEvidence({
                conversationId: conversation.id,
                message,
                supportingText: match[0].trim(),
                extractionMethod: 'pattern-match',
                assertionStatus:
                  message.role === 'user' ? 'explicitly-stated' : 'suggested-by-assistant',
              }),
            ],
          });
        }
      }
    }

    for (const sentence of segmentSentences(text)) {
      if (DEFERRED_PATTERN.test(sentence)) {
        const activeCandidates = allTasks.filter(
          (t) => t.status === 'active' || t.status === 'pending',
        );
        const target = findBestMatchingTask(sentence, activeCandidates);
        if (target) {
          target.status = 'deferred';
        }
      } else if (BLOCKED_PATTERN.test(sentence)) {
        const activeCandidates = allTasks.filter(
          (t) => t.status === 'active' || t.status === 'pending',
        );
        const target = findBestMatchingTask(sentence, activeCandidates);
        if (target) {
          target.status = 'blocked';
        }
      } else if (
        message.role === 'user' &&
        USER_DONE_PATTERN.test(sentence) &&
        !NEGATED_COMPLETION_PATTERN.test(sentence)
      ) {
        const candidates = allTasks.filter((t) => t.status === 'active' || t.status === 'pending');
        const target = findBestMatchingTask(sentence, candidates);
        if (target) {
          target.status = 'completed';
        }
        timelineEntries.push({
          id: deriveLogicalIdSync('tl', {
            conversationId: conversation.id,
            messageId: message.id,
            eventType: 'task-completed',
            summary: sentence,
          }),
          orderIndex: timelineOrder++,
          messageOrderIndex: message.orderIndex,
          timestamp: message.timestamp,
          eventType: 'task-completed',
          summary: sentence,
          sourceMessageId: message.id,
          evidence: createEvidence({
            conversationId: conversation.id,
            message,
            supportingText: sentence,
            extractionMethod: 'pattern-match',
            assertionStatus: 'confirmed-by-user',
          }),
        });
      } else if (message.role === 'assistant' && ASSISTANT_DONE_PATTERN.test(sentence)) {
        const target = allTasks.find((t) => t.status === 'active' || t.status === 'pending');
        if (target) {
          target.status = 'claimed-complete-by-assistant';
        }
      }
    }
  }

  // Merge chronological events from ContextDNA into timeline preserving message order
  for (const ev of dna.chronologicalEvents) {
    timelineEntries.push({
      id: deriveLogicalIdSync('tl', {
        conversationId: conversation.id,
        sourceMessageId: ev.sourceMessageId,
        eventType: ev.eventType,
        summary: ev.summary,
      }),
      orderIndex: timelineOrder++,
      messageOrderIndex: ev.orderIndex,
      timestamp: ev.timestamp,
      eventType:
        ev.eventType === 'decision-confirmed'
          ? 'decision-confirmed'
          : ev.eventType === 'decision-superseded'
            ? 'decision-superseded'
            : ev.eventType === 'correction'
              ? 'correction-made'
              : 'decision-proposed',
      summary: ev.summary,
      sourceMessageId: ev.sourceMessageId,
      evidence: ev.evidence,
    });
  }

  const completedTasks = allTasks.filter((t) => t.status === 'completed');
  const deferredTasks = allTasks.filter((t) => t.status === 'deferred');
  const blockedTasks = allTasks.filter((t) => t.status === 'blocked');
  const pendingTasks = allTasks.filter(
    (t) => t.status === 'pending' || t.status === 'claimed-complete-by-assistant',
  );
  const activeTask = pendingTasks[0] ?? null;
  if (activeTask && activeTask.status === 'pending') {
    activeTask.status = 'active';
  }

  const primaryObjective = dna.objectives[0]?.statement ?? null;
  const currentObjective = dna.objectives[dna.objectives.length - 1]?.statement ?? primaryObjective;

  const state: ConversationState = {
    conversationId: conversation.id,
    primaryObjective,
    currentObjective,
    currentProject: conversation.title,
    currentTopic,
    currentPhase: null,
    activeTask,
    completedTasks,
    pendingTasks,
    deferredTasks,
    blockedTasks,
    unresolvedDecisionIds: dna.decisionLedger
      .filter((d) => d.status === 'proposed' || d.status === 'conflicted')
      .map((d) => d.id),
    latestConfirmedConstraints: dna.constraints
      .filter(
        (c) =>
          c.assertionStatus === 'explicitly-stated' || c.assertionStatus === 'confirmed-by-user',
      )
      .map((c) => c.statement),
    suggestedNextActions: pendingTasks.slice(0, 3).map((t) => t.title),
    mostRecentUserInstruction,
  };

  return {
    state,
    timeline: {
      conversationId: conversation.id,
      entries: timelineEntries,
    },
  };
}
