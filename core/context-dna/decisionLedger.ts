import { projectActiveConversation } from '../conversation/activeProjection';
import type { ContextDecision, Conversation, Message } from '../../types/cir';
import type { ConflictRecord, DecisionLedgerEntry } from '../../types/contextDna';
import { deriveLogicalIdSync } from '../identity/deterministicId';
import {
  computeTokenSimilarity,
  createEvidence,
  isExplicitConfirmation,
  isExplicitRejection,
  segmentSentences,
} from './textAnalysis';

const USER_DECISION_PATTERN =
  /\b(we will use|we'll use|let's use|use|decided to|going with|go with|choose|chose|switched to|switch to)\s+([^.!?\n]+)/i;

const ASSISTANT_PROPOSAL_PATTERN =
  /\b(i recommend|i suggest|you could use|we could use|consider using|try using|how about)\s+([^.!?\n]+)/i;

/**
 * Pattern to split compound decisions: "X and Y", "X, Y, and Z"
 */
const COMPOUND_SPLIT_PATTERN = /\s*(?:,\s*)?(?:and|&)\s+/i;

export interface DecisionExtractionOutput {
  decisions: ContextDecision[];
  decisionLedger: DecisionLedgerEntry[];
  conflicts: ConflictRecord[];
}

/**
 * Splits compound options like "React and PostgreSQL" into individual options.
 * Only splits when each part maps to a different subject domain.
 */
function splitCompoundOptions(option: string): Array<{ option: string; subject: string }> {
  const parts = option.split(COMPOUND_SPLIT_PATTERN).map((p) => p.trim()).filter((p) => p.length > 0);

  if (parts.length <= 1) {
    return [{ option, subject: inferSubject(option) }];
  }

  const withSubjects = parts.map((p) => ({ option: p, subject: inferSubject(p) }));

  // Only split if the parts have different subjects (meaning they're genuinely independent decisions)
  const subjects = new Set(withSubjects.map((w) => w.subject));
  if (subjects.size <= 1) {
    // Same subject domain — keep as single compound decision
    return [{ option, subject: withSubjects[0]?.subject ?? inferSubject(option) }];
  }

  return withSubjects;
}

export function extractDecisionsAndConflicts(conversation: Conversation): DecisionExtractionOutput {
  conversation = projectActiveConversation(conversation);
  const ledger: DecisionLedgerEntry[] = [];
  const decisions: ContextDecision[] = [];
  const conflicts: ConflictRecord[] = [];

  let lastAssistantProposals: DecisionLedgerEntry[] = [];
  let lastProposalOrderIndex = -1;

  for (const message of conversation.messages) {
    const activeVersion =
      message.versions.find((v) => v.versionId === message.activeVersionId) ?? message.versions[0];
    if (!activeVersion) {
      continue;
    }

    const sentences = segmentSentences(activeVersion.normalizedText);

    for (const sentence of new Set(sentences)) {
      const trimmedSentence = sentence.trim();
      if (
        trimmedSentence.endsWith('?') ||
        /^(should|can|could|would|what|which|how)\b/i.test(trimmedSentence)
      ) {
        continue;
      }

      if (message.role === 'user') {
        const explicitSwitch = /\b(switched to|switch to|use .+ instead of)\b/i.test(sentence);
        const match = USER_DECISION_PATTERN.exec(sentence);
        const previousProposal = lastAssistantProposals.length === 1 && message.orderIndex === lastProposalOrderIndex + 1 && lastAssistantProposals[0]?.status === 'proposed'
          ? lastAssistantProposals[0] : undefined;
        if (isExplicitRejection(sentence) && !explicitSwitch) {
          if (previousProposal && computeTokenSimilarity(previousProposal.proposedOption, sentence) >= 0.3) {
            previousProposal.status = 'rejected';
            previousProposal.supportingMessageIds.push(message.id);
            previousProposal.evidence.push(createEvidence({ conversationId: conversation.id, message,
              supportingText: sentence, extractionMethod: 'user-confirmation', assertionStatus: 'rejected' }));
          }
          continue;
        }
        if (match?.[2]) {
          const rawOption = match[2].split(/\s+(?:instead of|because)\s+/i)[0]?.trim();
          if (!rawOption) continue;
          for (const part of splitCompoundOptions(rawOption)) {
            const entry = createUserConfirmedEntry(conversation.id, message, part.subject, part.option, sentence);
            handlePotentialSupersedeOrConflict(ledger, conflicts, entry, message, conversation.id);
            ledger.push(entry);
          }
          lastAssistantProposals = [];
        } else if (previousProposal && isExplicitConfirmation(sentence) &&
          !/\b(but|however|actually|instead|not|no|maybe|might|if)\b/i.test(sentence) &&
          !/\b(or|either)\b/i.test(previousProposal.proposedOption)) {
          previousProposal.status = 'confirmed';
          previousProposal.selectedOption = previousProposal.proposedOption;
          previousProposal.supportingMessageIds.push(message.id);
          previousProposal.evidence.push(createEvidence({ conversationId: conversation.id, message,
            supportingText: sentence, extractionMethod: 'user-confirmation', assertionStatus: 'confirmed-by-user' }));
          handlePotentialSupersedeOrConflict(ledger, conflicts, previousProposal, message, conversation.id);
          lastAssistantProposals = [];
        }
      } else if (message.role === 'assistant') {
        const match = ASSISTANT_PROPOSAL_PATTERN.exec(sentence);
        if (match?.[2]) {
          const option = match[2].trim();
          const subject = inferSubject(option);

          // A later assistant suggestion must NEVER overwrite an earlier user-confirmed decision.
          const existingConfirmed = ledger.find(
            (d) => d.status === 'confirmed' && computeTokenSimilarity(d.subject, subject) >= 0.5,
          );

          const proposal: DecisionLedgerEntry = {
            id: deriveLogicalIdSync('dec', {
              conversationId: conversation.id,
              subject,
              proposedOption: option,
              messageId: message.id,
              role: 'assistant',
            }),
            subject,
            proposedOption: option,
            selectedOption: null,
            alternativeOptions: [],
            rationale: null,
            status: 'proposed',
            supportingMessageIds: [message.id],
            supersededDecisionIds: [],
            associatedConstraints: [],
            evidence: [
              createEvidence({
                conversationId: conversation.id,
                message,
                supportingText: sentence,
                extractionMethod: 'pattern-match',
                assertionStatus: 'suggested-by-assistant',
              }),
            ],
          };

          if (existingConfirmed) {
            existingConfirmed.alternativeOptions.push(option);
          }

          ledger.push(proposal);
          if (lastProposalOrderIndex !== message.orderIndex) lastAssistantProposals = [];
          lastAssistantProposals.push(proposal);
          lastProposalOrderIndex = message.orderIndex;
        }
      }
    }
  }

  for (const entry of ledger) {
    if (
      entry.status === 'confirmed' ||
      entry.status === 'superseded' ||
      entry.status === 'conflicted'
    ) {
      decisions.push({
        id: entry.id,
        topic: entry.subject,
        decision: entry.selectedOption ?? entry.proposedOption,
        rationale: entry.rationale,
        alternatives: entry.alternativeOptions,
        status: entry.status === 'superseded' ? 'superseded' : 'active',
        evidence: entry.evidence,
      });
    }
  }

  return { decisions, decisionLedger: ledger, conflicts };
}

const HYPOTHETICAL_PATTERN = /\b(might|could|maybe|perhaps|possibly|considering|what if|if|unless|would|temporarily|for now)\b/i;
const NEGATIVE_CONSTRAINT_PATTERN =
  /\b(should not|must not|do not use|don't use|avoid|never use|not use|will not use|won't use)\b/i;

function createUserConfirmedEntry(
  conversationId: string,
  message: Message,
  subject: string,
  option: string,
  sentence: string,
): DecisionLedgerEntry {
  const isHypothetical = HYPOTHETICAL_PATTERN.test(sentence);
  const isNegative = NEGATIVE_CONSTRAINT_PATTERN.test(sentence);
  const status = isHypothetical || isNegative ? 'proposed' : 'confirmed';
  return {
    id: deriveLogicalIdSync('dec', {
      conversationId,
      subject,
      proposedOption: option,
      messageId: message.id,
    }),
    subject,
    proposedOption: option,
    selectedOption: status === 'confirmed' ? option : null,
    alternativeOptions: [],
    rationale: /\bbecause\s+(.+)$/i.exec(sentence)?.[1]?.trim() ?? null,
    status,
    supportingMessageIds: [message.id],
    supersededDecisionIds: [],
    associatedConstraints: [],
    evidence: [
      createEvidence({
        conversationId,
        message,
        supportingText: sentence,
        extractionMethod: 'pattern-match',
        assertionStatus: 'explicitly-stated',
      }),
    ],
  };
}

function handlePotentialSupersedeOrConflict(
  ledger: DecisionLedgerEntry[],
  conflicts: ConflictRecord[],
  incoming: DecisionLedgerEntry,
  message: Message,
  conversationId: string,
): void {
  if (incoming.status !== 'confirmed') {
    return;
  }

  const isExplicitSwitch = /\b(switched to|switch to|instead of|replace)\b/i.test(
    incoming.evidence[0]?.supportingText ?? '',
  );

  for (const existing of ledger) {
    if (existing.id === incoming.id || (existing.status !== 'confirmed' && existing.status !== 'conflicted')) {
      continue;
    }
    const similarity = computeTokenSimilarity(existing.proposedOption, incoming.proposedOption);
    const sameSubject =
      computeTokenSimilarity(existing.subject, incoming.subject) >= 0.4 || similarity >= 0.3;

    if (!sameSubject) {
      continue;
    }

    if (existing.proposedOption.toLowerCase() === incoming.proposedOption.toLowerCase()) continue;
    if (isExplicitSwitch) {
      existing.status = 'superseded';
      incoming.supersededDecisionIds.push(existing.id);
      existing.evidence.push(createEvidence({ conversationId, message, supportingText: incoming.evidence[0]?.supportingText ?? incoming.proposedOption, extractionMethod: 'pattern-match', assertionStatus: 'superseded' }));
    } else if (existing.proposedOption.toLowerCase() !== incoming.proposedOption.toLowerCase()) {
      existing.status = 'conflicted';
      incoming.status = 'conflicted';
      conflicts.push({
        id: deriveLogicalIdSync('cfl', {
          subject: incoming.subject,
          existingId: existing.id,
          incomingId: incoming.id,
        }),
        subject: incoming.subject,
        recordIds: [existing.id, incoming.id],
        descriptions: [existing.proposedOption, incoming.proposedOption],
        resolutionStatus: 'unresolved',
        evidence: [
          ...existing.evidence,
          createEvidence({
            conversationId,
            message,
            supportingText: incoming.evidence[0]?.supportingText ?? incoming.proposedOption,
            extractionMethod: 'heuristic',
            assertionStatus: 'explicitly-stated',
            conflictStatus: 'conflicted',
          }),
        ],
      });
    }
  }
}

function inferSubject(option: string): string {
  const lower = option.toLowerCase();
  if (/\b(react|vue|angular|svelte|next\.?js)\b/.test(lower)) {
    return 'frontend-framework';
  }
  if (/\b(postgres|postgresql|mysql|sqlite|mongodb|redis|indexeddb)\b/.test(lower)) {
    return 'database';
  }
  if (/\b(rest|graphql|grpc|trpc)\b/.test(lower)) {
    return 'api-protocol';
  }
  if (/\b(zod|yup|valibot|joi)\b/.test(lower)) return 'schema-validation';
  if (/\b(vitest|jest|playwright|cypress)\b/.test(lower)) {
    return 'testing-framework';
  }
  if (/\b(tailwind|bootstrap|material|chakra)\b/.test(lower)) {
    return 'css-framework';
  }
  if (/\b(docker|kubernetes|k8s|vercel|netlify|aws|gcp|azure)\b/.test(lower)) {
    return 'deployment-platform';
  }
  if (/\b(typescript|javascript|python|rust|go|java)\b/.test(lower)) {
    return 'programming-language';
  }
  return lower.split(/\s+/).slice(0, 3).join(' ');
}
