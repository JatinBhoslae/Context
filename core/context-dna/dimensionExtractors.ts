import type {
  ContextCorrection,
  ContextFact,
  Conversation,
  RejectedApproach,
  TaskState,
  UserPreference,
} from '../../types/cir';
import type { ContextCandidate, UnresolvedQuestion } from '../../types/contextDna';
import { deriveLogicalIdSync } from '../identity/deterministicId';
import { createEvidence, isExplicitRejection, segmentSentences } from './textAnalysis';

const PREFERENCE_PATTERN =
  /\b(i prefer|my preference is|please always|always use|never use|i like)\b/i;
const REQUIREMENT_PATTERN = /\b(must|required|requirement|needs to|has to|shall)\b/i;
const CONSTRAINT_PATTERN =
  /\b(cannot|can't|must not|do not use|never use|never change|limit|restricted to|no external|offline|local-first|budget)\b/i;
const OBJECTIVE_PATTERN = /\b(goal is|objective is|we want to|trying to|aim to|purpose is|i am preparing for|i want to learn|i am learning|we are building)\b/i;
const CORRECTION_PATTERN = /\b(actually|correction|i meant|sorry, i meant|not\s+.+\s+but)\b/i;
const TASK_PATTERN = /\b(todo|need to|next step|task:|implement|create|add|fix|update)\b/i;

export interface DimensionExtractionOutput {
  facts: ContextFact[];
  preferences: UserPreference[];
  corrections: ContextCorrection[];
  rejectedApproaches: RejectedApproach[];
  tasks: TaskState[];
  instructions: ContextCandidate[];
  requirements: ContextCandidate[];
  constraints: ContextCandidate[];
  objectives: ContextCandidate[];
  candidates: ContextCandidate[];
  unresolvedQuestions: UnresolvedQuestion[];
}

export function extractDimensions(conversation: Conversation): DimensionExtractionOutput {
  const facts: ContextFact[] = [];
  const preferences: UserPreference[] = [];
  const corrections: ContextCorrection[] = [];
  const rejectedApproaches: RejectedApproach[] = [];
  const tasks: TaskState[] = [];
  const instructions: ContextCandidate[] = [];
  const requirements: ContextCandidate[] = [];
  const constraints: ContextCandidate[] = [];
  const objectives: ContextCandidate[] = [];
  const candidates: ContextCandidate[] = [];
  const unresolvedQuestions: UnresolvedQuestion[] = [];

  for (const message of conversation.messages) {
    if (message.role !== 'user' && message.role !== 'assistant') continue;
    const activeVersion =
      message.versions.find((v) => v.versionId === message.activeVersionId) ?? message.versions[0];
    if (!activeVersion) {
      continue;
    }

    const assertionStatus =
      message.role === 'user' ? 'explicitly-stated' : 'suggested-by-assistant';

    for (const sentence of new Set(segmentSentences(activeVersion.normalizedText))) {
      if (sentence.endsWith('?')) {
        if (message.role !== 'user') continue;
        unresolvedQuestions.push({
          id: deriveLogicalIdSync('dim', { conversationId: conversation.id, messageId: message.id, category: 'question', sentence }),
          question: sentence,
          askedByRole: message.role,
          status: conversation.messages.at(-1)?.id === message.id ? 'open' : 'unverified',
          evidence: [
            createEvidence({
              conversationId: conversation.id,
              message,
              supportingText: sentence,
              extractionMethod: 'pattern-match',
              assertionStatus,
            }),
          ],
        });
        continue;
      }

      // Deliberately narrow: declarative project facts explicitly stated by the user.
      // No factual inference from assistant guesses, questions or proposed future choices.
      if (message.role === 'user') {
        const fact = /^(?:our|my|the) (project name|database|repository|programming language|framework|operating system|version|deadline|team size) is (.{1,300})[.!]?$/iu.exec(sentence);
        if (fact?.[1] && fact[2] && !/\b(?:maybe|might|could|should|not|probably|if)\b/iu.test(sentence)) {
          facts.push({ id: deriveLogicalIdSync('dim', { conversationId: conversation.id, messageId: message.id, category: 'fact', sentence }),
            subject: fact[1], predicate: 'user-stated-is', object: fact[2], statement: sentence, confidence: 0.85,
            evidence: [createEvidence({ conversationId: conversation.id, message, supportingText: sentence, extractionMethod: 'pattern-match', assertionStatus: 'explicitly-stated' })] });
        }
      }

      if (isExplicitRejection(sentence)) {
        rejectedApproaches.push({
          id: deriveLogicalIdSync('dim', { conversationId: conversation.id, messageId: message.id, category: 'rejection', sentence }),
          approach: sentence,
          reason: null,
          evidence: [
            createEvidence({
              conversationId: conversation.id,
              message,
              supportingText: sentence,
              extractionMethod: 'pattern-match',
              assertionStatus: message.role === 'user' ? 'rejected' : 'suggested-by-assistant',
            }),
          ],
        });
      }

      if (message.role === 'user' && PREFERENCE_PATTERN.test(sentence)) {
        preferences.push({
          id: deriveLogicalIdSync('dim', { conversationId: conversation.id, messageId: message.id, category: 'preference', sentence }),
          category: 'user-preference',
          key: 'stated-preference',
          value: sentence,
          confidence: 0.85,
          evidence: [
            createEvidence({
              conversationId: conversation.id,
              message,
              supportingText: sentence,
              extractionMethod: 'pattern-match',
              assertionStatus: 'explicitly-stated',
            }),
          ],
        });
      }

      if (message.role === 'user' && CORRECTION_PATTERN.test(sentence)) {
        corrections.push({
          id: deriveLogicalIdSync('dim', { conversationId: conversation.id, messageId: message.id, category: 'correction', sentence }),
          targetDescription: 'User correction',
          previousClaim: '',
          correctedClaim: sentence,
          evidence: [
            createEvidence({
              conversationId: conversation.id,
              message,
              supportingText: sentence,
              extractionMethod: 'pattern-match',
              assertionStatus: 'explicitly-stated',
            }),
          ],
        });
      }

      const projectStatement = message.role === 'user' || /^(?:we (?:must|should|cannot|need to)|the (?:project|application|system|extension) (?:must|shall|needs to)|i (?:recommend|suggest))\b/iu.test(sentence);
      if (projectStatement && CONSTRAINT_PATTERN.test(sentence)) {
        constraints.push({
          id: deriveLogicalIdSync('dim', { conversationId: conversation.id, messageId: message.id, category: 'constraint', sentence }),
          dimension: 'constraint',
          statement: sentence,
          confidence: message.role === 'user' ? 0.85 : 0.6,
          assertionStatus,
          evidence: [
            createEvidence({
              conversationId: conversation.id,
              message,
              supportingText: sentence,
              extractionMethod: 'pattern-match',
              assertionStatus,
            }),
          ],
        });
      }

      if (projectStatement && REQUIREMENT_PATTERN.test(sentence)) {
        requirements.push({
          id: deriveLogicalIdSync('dim', { conversationId: conversation.id, messageId: message.id, category: 'requirement', sentence }),
          dimension: 'requirement',
          statement: sentence,
          confidence: message.role === 'user' ? 0.85 : 0.6,
          assertionStatus,
          evidence: [
            createEvidence({
              conversationId: conversation.id,
              message,
              supportingText: sentence,
              extractionMethod: 'pattern-match',
              assertionStatus,
            }),
          ],
        });
      }

      if (message.role === 'user' && OBJECTIVE_PATTERN.test(sentence)) {
        objectives.push({
          id: deriveLogicalIdSync('dim', { conversationId: conversation.id, messageId: message.id, category: 'objective', sentence }),
          dimension: 'objective',
          statement: sentence,
          confidence: 0.85,
          assertionStatus,
          evidence: [
            createEvidence({
              conversationId: conversation.id,
              message,
              supportingText: sentence,
              extractionMethod: 'pattern-match',
              assertionStatus,
            }),
          ],
        });
      }

      if (message.role === 'user' && /^(please|always|never|make sure|ensure)\b/i.test(sentence)) {
        instructions.push({
          id: deriveLogicalIdSync('dim', { conversationId: conversation.id, messageId: message.id, category: 'instruction', sentence }),
          dimension: 'instruction',
          statement: sentence,
          confidence: 0.85,
          assertionStatus: 'explicitly-stated',
          evidence: [
            createEvidence({
              conversationId: conversation.id,
              message,
              supportingText: sentence,
              extractionMethod: 'pattern-match',
              assertionStatus: 'explicitly-stated',
            }),
          ],
        });
      }

      if (!/\b(?:did not work|didn't work|failed|completed|finished|postponed|deferred)\b/i.test(sentence) && TASK_PATTERN.test(sentence) && (message.role === 'user' || /^(?:next steps?:|todo:|we should\b|i suggest\b|i recommend\b)/iu.test(sentence))) {
        tasks.push({
          id: deriveLogicalIdSync('dim', { conversationId: conversation.id, messageId: message.id, category: 'task', sentence }),
          title: sentence.slice(0, 120),
          status: 'pending',
          details: null,
          dependencies: [],
          evidence: [
            createEvidence({
              conversationId: conversation.id,
              message,
              supportingText: sentence,
              extractionMethod: 'pattern-match',
              assertionStatus,
            }),
          ],
        });
      }
    }
  }

  return {
    facts,
    preferences,
    corrections,
    rejectedApproaches,
    tasks,
    instructions,
    requirements,
    constraints,
    objectives,
    candidates,
    unresolvedQuestions,
  };
}
