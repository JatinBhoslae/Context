import { explicitTaskEvents, sameNamedTask } from './explicitTaskEvents';
import { projectActiveConversation } from '../conversation/activeProjection';
import type { Conversation } from '../../types/cir';
import type { ContextDNAExtractionResult } from '../../types/contextDna';
import type {
  ContextTimeline,
  ContextTimelineEntry,
  ConversationState,
  StateTaskItem,
} from '../../types/sessionState';
import { extractContextDNA } from '../context-dna/contextDnaEngine';
import { deriveLogicalIdSync } from '../identity/deterministicId';
import {
  computeTokenSimilarity,
  createEvidence,
  segmentSentences,
  stripFencedCodeBlocks,
} from '../context-dna/textAnalysis';

const NEGATED_COMPLETION_PATTERN =
  /\b(not|haven't|have not|hasn't|has not|didn't|did not|never|incomplete|unfinished)\b/i;
const PLAN_CONTEXT_PATTERN = /\b(plan|tasks|todo|roadmap|phases|implementation steps|next steps|steps to (?:implement|build|complete))\b/i;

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
    const targets = candidates.filter((c) => c.orderInPlan === stepNum);
    if (targets.length === 1) return targets[0];
    if (targets.length > 1) return undefined;
  }

  // Try keyword match for specific task references
  const taskKeywords = sentence.toLowerCase();
  const sentenceWords = taskKeywords.split(/\W+/).filter((w) => w.length >= 4);
  let bestSim = 0;
  let bestTarget: StateTaskItem | undefined;
  let tied = false;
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
      tied = false;
    } else if (sim >= 0.2 && Math.abs(sim - bestSim) < 0.000001) {
      tied = true;
    }
  }
  return tied ? undefined : bestTarget;
}

export function buildConversationStateAndTimeline(
  conversation: Conversation,
  dna: ContextDNAExtractionResult,
): { state: ConversationState; timeline: ContextTimeline } {
  conversation = projectActiveConversation(conversation);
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
    const prose = stripFencedCodeBlocks(text);
    function transition(task: StateTaskItem, status: StateTaskItem['status'], sentence: string): void {
      task.status = status;
      task.assertionStatus = message.role === 'user' ? 'confirmed-by-user' : 'suggested-by-assistant';
      task.evidence.push(createEvidence({ conversationId: conversation.id, message, supportingText: sentence,
        extractionMethod: 'pattern-match', assertionStatus: task.assertionStatus }));
    }

    if (message.role === 'user') {
      mostRecentUserInstruction = text;
      const firstSentence = segmentSentences(text)[0];
      if (firstSentence) {
        currentTopic = firstSentence.slice(0, 120);
      }
    }

    // Parse ordered lists only when the message indicates a task plan
    if ((message.role === 'user' || message.role === 'assistant') && PLAN_CONTEXT_PATTERN.test(prose)) {
      for (const match of prose.matchAll(ORDERED_ITEM_REGEX)) {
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
      if (sentence.endsWith('?')) continue;
      if (message.role === 'user') {
        const explicit = explicitTaskEvents(sentence);
        if (explicit.length > 0) {
          for (const event of explicit) {
            // An exact normalized name wins. Generic plan transitions remain
            // below; never infer a new subtask from a fuzzy partial match.
            const exact = allTasks.filter((task) => sameNamedTask(task.title, event.title));
            if (exact.length > 1) continue;
            let target = exact[0];
            if (!target && event.status === 'deferred' && /^deployment$/i.test(event.title)) {
              const matches = allTasks.filter((task) => /^deploy(?:ment|\s)/i.test(task.title));
              if (matches.length === 1) target = matches[0];
            }
            if (!target) {
              target = { id: deriveLogicalIdSync('task', { conversationId: conversation.id, sourceMessageId: message.id, title: event.title }),
                title: event.title, status: 'pending', orderInPlan: null, sourceMessageId: message.id,
                assertionStatus: 'explicitly-stated', evidence: [] };
              allTasks.push(target);
            }
            if (event.status === 'active') {
              for (const task of allTasks) if (task !== target && task.status === 'active') task.status = 'pending';
            }
            if (event.status === 'active' && target.orderInPlan === null) target.title = event.title;
            transition(target, event.status, sentence);
            if (event.status === 'completed' || event.status === 'active') {
              const eventType = event.status === 'completed' ? 'task-completed' : 'task-started';
              const evidence = createEvidence({ conversationId: conversation.id, message, supportingText: sentence,
                extractionMethod: 'pattern-match', assertionStatus: 'confirmed-by-user' });
              timelineEntries.push({ id: deriveLogicalIdSync('tl', { conversationId: conversation.id, messageId: message.id, eventType, title: target.title }),
                orderIndex: timelineOrder++, messageOrderIndex: message.orderIndex, timestamp: message.timestamp,
                eventType, summary: sentence, sourceMessageId: message.id, evidence });
            }
          }
          continue;
        }
      }
      if (message.role === 'user' && DEFERRED_PATTERN.test(sentence) && !NEGATED_COMPLETION_PATTERN.test(sentence)) {
        const activeCandidates = allTasks.filter(
          (t) => t.status === 'active' || t.status === 'pending',
        );
        const target = findBestMatchingTask(sentence, activeCandidates);
        if (target) {
          transition(target, 'deferred', sentence);
        }
      } else if (message.role === 'user' && BLOCKED_PATTERN.test(sentence) && !NEGATED_COMPLETION_PATTERN.test(sentence)) {
        const activeCandidates = allTasks.filter(
          (t) => t.status === 'active' || t.status === 'pending',
        );
        const target = findBestMatchingTask(sentence, activeCandidates);
        if (target) {
          transition(target, 'blocked', sentence);
        }
      } else if (
        message.role === 'user' &&
        USER_DONE_PATTERN.test(sentence) &&
        !NEGATED_COMPLETION_PATTERN.test(sentence)
      ) {
        const candidates = allTasks.filter((t) => t.status !== 'completed');
        const target = findBestMatchingTask(sentence, candidates);
        if (!target) continue;
        transition(target, 'completed', sentence);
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
      } else if (message.role === 'user' && /\b(resume|unblock|start working on|work on|begin)\b/i.test(sentence) && !NEGATED_COMPLETION_PATTERN.test(sentence)) {
        const target = findBestMatchingTask(sentence, allTasks.filter((task) => task.status !== 'completed'));
        if (target) {
          for (const task of allTasks) if (task !== target && task.status === 'active') task.status = 'pending';
          transition(target, 'active', sentence);
        }
      } else if (message.role === 'assistant' && ASSISTANT_DONE_PATTERN.test(sentence) && !NEGATED_COMPLETION_PATTERN.test(sentence)) {
        const target = findBestMatchingTask(sentence, allTasks.filter((t) => t.status === 'active' || t.status === 'pending'));
        if (target) transition(target, 'claimed-complete-by-assistant', sentence);
      }
    }
  }

  // Merge chronological events from ContextDNA into timeline preserving message order
  const orderByMessageId = new Map(conversation.messages.map((message) => [message.id, message.orderIndex]));
  for (const ev of dna.chronologicalEvents) {
    timelineEntries.push({
      id: deriveLogicalIdSync('tl', {
        conversationId: conversation.id,
        sourceMessageId: ev.sourceMessageId,
        eventType: ev.eventType,
        summary: ev.summary,
      }),
      orderIndex: timelineOrder++,
      messageOrderIndex: orderByMessageId.get(ev.sourceMessageId) ?? ev.orderIndex,
      timestamp: ev.timestamp,
      eventType:
        ev.eventType === 'decision-confirmed'
          ? 'decision-confirmed'
          : ev.eventType === 'decision-superseded'
            ? 'decision-superseded'
            : ev.eventType === 'correction'
              ? 'correction-made'
              : ev.eventType === 'requirement-added' ? 'requirement-introduced'
                : ev.eventType === 'constraint-added' ? 'constraint-added'
                  : ev.eventType === 'error-reported' ? 'error-encountered' : 'decision-proposed',
      summary: ev.summary,
      sourceMessageId: ev.sourceMessageId,
      evidence: ev.evidence,
    });
  }

  timelineEntries.sort((a, b) => a.messageOrderIndex - b.messageOrderIndex || a.orderIndex - b.orderIndex);
  timelineEntries.forEach((entry, index) => { entry.orderIndex = index; });

  const completedTasks = allTasks.filter((t) => t.status === 'completed');
  const deferredTasks = allTasks.filter((t) => t.status === 'deferred');
  const blockedTasks = allTasks.filter((t) => t.status === 'blocked');
  const pendingTasks = allTasks.filter(
    (t) => t.status === 'pending' || t.status === 'active' || t.status === 'claimed-complete-by-assistant',
  );
  const activeTask = pendingTasks.find((task) => task.status === 'active') ?? pendingTasks.find((task) => task.status === 'pending') ?? null;
  if (activeTask && activeTask.status === 'pending') {
    activeTask.status = 'active';
  }

  const statedObjectives = dna.objectives.filter((objective) => objective.assertionStatus === 'explicitly-stated' || objective.assertionStatus === 'confirmed-by-user');
  const primaryObjective = statedObjectives[0]?.statement ?? null;
  const currentObjective = statedObjectives[statedObjectives.length - 1]?.statement ?? primaryObjective;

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
    suggestedNextActions: [...new Set([...(activeTask ? [activeTask.title] : []), ...pendingTasks.map((t) => t.title)])].slice(0, 3),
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

/** Reconstruct the known state strictly before a specific message. This is a
 * replay of the captured active revisions, not a version-history snapshot. */
export function getHistoricalStateBeforeMessage(conversation: Conversation, messageId: string): {
  state: ConversationState;
  timeline: ContextTimeline;
  dna: ContextDNAExtractionResult;
} {
  conversation = projectActiveConversation(conversation);
  const target = conversation.messages.find((message) => message.id === messageId);
  if (!target) throw new Error('Historical state target message not found.');
  const messages = conversation.messages.filter((message) => message.orderIndex < target.orderIndex);
  const ids = new Set(messages.map((message) => message.id));
  const prefix: Conversation = {
    ...conversation, messages, rawSource: '', integrityReport: null,
    captureMetadata: { ...conversation.captureMetadata, capturedMessageCount: messages.length, completenessVerified: false },
    branches: conversation.branches.map((branch) => {
      const messageIds = branch.messageIds.filter((id) => ids.has(id));
      return { ...branch, messageIds, messageCount: messageIds.length };
    }),
    contextDna: { ...conversation.contextDna, checkpoints: [], references: [] },
    deltas: [],
  };
  const dna = extractContextDNA(prefix);
  return { ...buildConversationStateAndTimeline(prefix, dna), dna };
}
