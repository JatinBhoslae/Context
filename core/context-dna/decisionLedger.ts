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
  /\b(we will use|we'll use|let's use|use|decided to|going with|go with|choose|chose|switched to|switch to)\s+([^!?\n]+)/i;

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
function knownTechnicalOptions(option: string): Array<{ option: string; subject: string }> | null {
  const text = option.trim().replace(/^(?:the|a|an)\s+/i, '').replace(/[.!]+$/, '');
  if (/^node(?:\.js)? with express(?:\.js)?$/i.test(text)) return [
    { subject: 'runtime', option: 'Node.js' }, { subject: 'backend-framework', option: 'Express' },
  ];
  const patterns: ReadonlyArray<{ pattern: RegExp; subject: string; option: string }> = [
    { pattern: /^node(?:\.js)?$/i, subject: 'runtime', option: 'Node.js' },
    { pattern: /^express(?:\.js)?$/i, subject: 'backend-framework', option: 'Express' },
    { pattern: /^fastify$/i, subject: 'backend-framework', option: 'Fastify' },
    { pattern: /^http-only session cookies$/i, subject: 'authentication-mechanism', option: 'HTTP-only session cookies' },
    { pattern: /^jwt$/i, subject: 'authentication-mechanism', option: 'JWT' },
    { pattern: /^pg(?: database client)?$/i, subject: 'database-client', option: 'pg' },
    { pattern: /^prisma(?: database client)?$/i, subject: 'database-client', option: 'Prisma' },
    { pattern: /^drizzle(?: database client)?$/i, subject: 'database-client', option: 'Drizzle' },
    { pattern: /^react$/i, subject: 'frontend-framework', option: 'React' },
    { pattern: /^vue(?:\.js)?$/i, subject: 'frontend-framework', option: 'Vue' },
    { pattern: /^(?:postgres|postgresql)$/i, subject: 'database', option: 'PostgreSQL' },
  ];
  const match = patterns.find((entry) => entry.pattern.test(text));
  return match ? [{ subject: match.subject, option: match.option }] : null;
}

function splitCompoundOptions(option: string): Array<{ option: string; subject: string }> {
  const knownParts = option.split(/,\s*(?:and\s+)?|\s+and\s+/i).map(knownTechnicalOptions);
  if (knownParts.every((part) => part !== null)) return knownParts.flatMap((part) => part);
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
        const match = USER_DECISION_PATTERN.exec(sentence);
        const previousProposal = lastAssistantProposals.length === 1 && message.orderIndex === lastProposalOrderIndex + 1 && lastAssistantProposals[0]?.status === 'proposed'
          ? lastAssistantProposals[0] : undefined;
        if (isExplicitRejection(sentence)) {
          if (previousProposal && computeTokenSimilarity(previousProposal.proposedOption, sentence) >= 0.3) {
            previousProposal.status = 'rejected';
            previousProposal.supportingMessageIds.push(message.id);
            previousProposal.evidence.push(createEvidence({ conversationId: conversation.id, message,
              supportingText: sentence, extractionMethod: 'user-confirmation', assertionStatus: 'rejected' }));
          }
          const disallowed = /^(?:do not use|don't use|never use|we will not use|we won't use)\s+(.+?)[.!]?$/i.exec(sentence)?.[1];
          if (disallowed) {
            for (const term of disallowed.split(/\s+(?:or|and)\s+|,\s*/i)) {
              for (const part of knownTechnicalOptions(term) ?? []) {
                const existing = ledger.find((entry) => entry.subject === part.subject && entry.proposedOption.toLowerCase() === part.option.toLowerCase() && entry.status === 'confirmed');
                const evidence = createEvidence({ conversationId: conversation.id, message, supportingText: sentence,
                  extractionMethod: 'pattern-match', assertionStatus: 'rejected' });
                if (existing && !existing.supportingMessageIds.includes(message.id)) {
                  existing.status = 'rejected';
                  existing.supportingMessageIds.push(message.id);
                  existing.evidence.push(evidence);
                } else {
                  const entry = createUserConfirmedEntry(conversation.id, message, part.subject, part.option, sentence);
                  entry.id = deriveLogicalIdSync('dec', {
                    conversationId: conversation.id,
                    subject: part.subject,
                    proposedOption: part.option,
                    messageId: message.id,
                    assertionStatus: 'rejected',
                  });
                  entry.status = 'rejected';
                  entry.selectedOption = null;
                  entry.evidence = [evidence];
                  ledger.push(entry);
                }
              }
            }
          }
          continue;
        }
        if (match?.[2]) {
          const rawOption = match[2].split(/\s+(?:instead of|because)\s+/i)[0]?.trim().replace(/[.!]+$/, '');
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
  const known = knownTechnicalOptions(option);
  if (known?.length === 1 && known[0]) return known[0].subject;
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
