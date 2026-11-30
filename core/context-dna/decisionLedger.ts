import type { ContextDecision, Conversation, Message } from '../../types/cir';
import type { ConflictRecord, DecisionLedgerEntry } from '../../types/contextDna';
import {
  computeTokenSimilarity,
  createEvidence,
  isExplicitConfirmation,
  isExplicitRejection,
  segmentSentences,
} from './textAnalysis';

const USER_DECISION_PATTERN =
  /\b(we will use|we'll use|let's use|use|decided to|going with|choose|chose|switched to|switch to)\s+([^.!?\n]+)/i;

const ASSISTANT_PROPOSAL_PATTERN =
  /\b(i recommend|i suggest|you could use|we could use|consider using|try using|how about)\s+([^.!?\n]+)/i;

export interface DecisionExtractionOutput {
  decisions: ContextDecision[];
  decisionLedger: DecisionLedgerEntry[];
  conflicts: ConflictRecord[];
}

export function extractDecisionsAndConflicts(conversation: Conversation): DecisionExtractionOutput {
  const ledger: DecisionLedgerEntry[] = [];
  const decisions: ContextDecision[] = [];
  const conflicts: ConflictRecord[] = [];

  let lastAssistantProposal: DecisionLedgerEntry | null = null;
  let lastProposalOrderIndex = -1;

  for (const message of conversation.messages) {
    const activeVersion =
      message.versions.find((v) => v.versionId === message.activeVersionId) ?? message.versions[0];
    if (!activeVersion) {
      continue;
    }

    const sentences = segmentSentences(activeVersion.normalizedText);

    for (const sentence of sentences) {
      const trimmedSentence = sentence.trim();
      if (
        trimmedSentence.endsWith('?') ||
        /^(should|can|could|would|what|which|how)\b/i.test(trimmedSentence)
      ) {
        continue;
      }

      if (message.role === 'user') {
        if (isExplicitRejection(sentence)) {
          continue;
        }
        if (
          isExplicitConfirmation(sentence) &&
          lastAssistantProposal &&
          message.orderIndex <= lastProposalOrderIndex + 1
        ) {
          lastAssistantProposal.status = 'confirmed';
          lastAssistantProposal.selectedOption = lastAssistantProposal.proposedOption;
          lastAssistantProposal.supportingMessageIds.push(message.id);
          lastAssistantProposal.evidence.push(
            createEvidence({
              conversationId: conversation.id,
              message,
              supportingText: sentence,
              extractionMethod: 'user-confirmation',
              assertionStatus: 'confirmed-by-user',
            }),
          );
          lastAssistantProposal = null;
          continue;
        }

        const match = USER_DECISION_PATTERN.exec(sentence);
        if (match?.[2]) {
          const option = match[2].trim();
          const subject = inferSubject(option);
          const entry = createUserConfirmedEntry(
            conversation.id,
            message,
            subject,
            option,
            sentence,
          );
          handlePotentialSupersedeOrConflict(ledger, conflicts, entry, message, conversation.id);
          ledger.push(entry);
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
            id: crypto.randomUUID(),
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
          lastAssistantProposal = proposal;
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

function createUserConfirmedEntry(
  conversationId: string,
  message: Message,
  subject: string,
  option: string,
  sentence: string,
): DecisionLedgerEntry {
  return {
    id: crypto.randomUUID(),
    subject,
    proposedOption: option,
    selectedOption: option,
    alternativeOptions: [],
    rationale: null,
    status: 'confirmed',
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
  const isExplicitSwitch = /\b(switched to|switch to|instead of|replace)\b/i.test(
    incoming.evidence[0]?.supportingText ?? '',
  );

  for (const existing of ledger) {
    if (existing.status !== 'confirmed') {
      continue;
    }
    const similarity = computeTokenSimilarity(existing.proposedOption, incoming.proposedOption);
    const sameSubject =
      computeTokenSimilarity(existing.subject, incoming.subject) >= 0.4 || similarity >= 0.3;

    if (!sameSubject) {
      continue;
    }

    if (isExplicitSwitch) {
      existing.status = 'superseded';
      incoming.supersededDecisionIds.push(existing.id);
    } else if (existing.proposedOption.toLowerCase() !== incoming.proposedOption.toLowerCase()) {
      existing.status = 'conflicted';
      incoming.status = 'conflicted';
      conflicts.push({
        id: crypto.randomUUID(),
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
  if (/\b(vitest|jest|playwright|cypress)\b/.test(lower)) {
    return 'testing-framework';
  }
  return lower.split(/\s+/).slice(0, 3).join(' ');
}
