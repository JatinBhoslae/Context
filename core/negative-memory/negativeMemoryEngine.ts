import { explicitTaskEvents, sameNamedTask } from '../session-state/explicitTaskEvents';
import type { Conversation } from '../../types/cir';
import type { NegativeMemoryCollection, NegativeMemoryRecord } from '../../types/behavior';
import { acceptedReplacement, createEvidence, isExplicitRejection, segmentSentences } from '../context-dna/textAnalysis';
import { deriveLogicalIdSync } from '../identity/deterministicId';

const POSTPONE_PATTERN =
  /\b(postpone|defer|later|skip\s+.+\s+for now|skip for now|hold off|not right now|next phase)\b/i;
const FAILED_FIX_PATTERN =
  /\b(didn't work|did not work|still failing|failed to|unsuccessful|broke)\b/i;
const PROHIBITED_PATTERN = /\b(must not|never change|do not modify|don't touch|prohibited)\b/i;

export function extractNegativeMemory(conversation: Conversation): NegativeMemoryCollection {
  const generatedAt = new Date().toISOString();
  const records: NegativeMemoryRecord[] = [];

  for (const message of conversation.messages) {
    if (message.role !== 'user' && message.role !== 'assistant') continue;
    const activeVersion =
      message.versions.find((v) => v.versionId === message.activeVersionId) ?? message.versions[0];
    if (!activeVersion) {
      continue;
    }

    for (const sentence of new Set(segmentSentences(activeVersion.normalizedText))) {
      if (sentence.endsWith('?')) continue;
      if (message.role === 'user') {
        const replacement = acceptedReplacement(sentence);
        if (replacement) {
          records.push({ id: deriveLogicalIdSync('neg', { conversationId: conversation.id, messageId: message.id, category: 'rejected-idea', sentence }),
            category: 'rejected-idea', originalApproach: replacement.previous, replacementApproach: replacement.replacement,
            reason: 'Explicit replacement by user', status: 'superseded', supportingMessageIds: [message.id], scope: 'conversation',
            evidence: [createEvidence({ conversationId: conversation.id, message, supportingText: sentence, extractionMethod: 'pattern-match', assertionStatus: 'superseded' })] });
          continue;
        }
        const events = explicitTaskEvents(sentence);
        for (const event of events) {
          for (const record of records) {
            if (record.status === 'postponed' && sameNamedTask(record.originalApproach, event.title) && event.status !== 'deferred') {
              record.status = 'superseded';
              record.replacementApproach = event.title;
              record.supportingMessageIds.push(message.id);
              record.evidence.push(createEvidence({ conversationId: conversation.id, message, supportingText: sentence, extractionMethod: 'pattern-match', assertionStatus: 'superseded' }));
            }
          }
          if (event.status === 'deferred') {
            if (records.some((record) => record.status === 'postponed' && sameNamedTask(record.originalApproach, event.title))) continue;
            records.push({ id: deriveLogicalIdSync('neg', { conversationId: conversation.id, messageId: message.id, category: 'unwanted-feature', title: event.title }),
              category: 'unwanted-feature', originalApproach: event.title, reason: 'Temporarily postponed by user', status: 'postponed',
              supportingMessageIds: [message.id], scope: 'conversation', replacementApproach: null,
              evidence: [createEvidence({ conversationId: conversation.id, message, supportingText: sentence, extractionMethod: 'pattern-match', assertionStatus: 'explicitly-stated' })] });
          }
        }
        if (events.length > 0) continue;
      }
      if (POSTPONE_PATTERN.test(sentence) && message.role === 'user') {
        records.push({
          id: deriveLogicalIdSync('neg', {
            conversationId: conversation.id,
            messageId: message.id,
            category: 'unwanted-feature',
            sentence,
          }),
          category: 'unwanted-feature',
          originalApproach: sentence,
          reason: 'Temporarily postponed by user',
          status: 'postponed',
          supportingMessageIds: [message.id],
          scope: 'conversation',
          replacementApproach: null,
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
        continue;
      }

      if (PROHIBITED_PATTERN.test(sentence) && message.role === 'user') {
        records.push({
          id: deriveLogicalIdSync('neg', {
            conversationId: conversation.id,
            messageId: message.id,
            category: 'prohibited-change',
            sentence,
          }),
          category: 'prohibited-change',
          originalApproach: sentence,
          reason: null,
          status: 'prohibited',
          supportingMessageIds: [message.id],
          scope: 'project',
          replacementApproach: null,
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
        continue;
      }

      if (FAILED_FIX_PATTERN.test(sentence)) {
        records.push({
          id: deriveLogicalIdSync('neg', {
            conversationId: conversation.id,
            messageId: message.id,
            category: 'unsuccessful-fix',
            sentence,
          }),
          category: 'unsuccessful-fix',
          originalApproach: sentence,
          reason: 'Reported as unsuccessful',
          status: 'failed',
          supportingMessageIds: [message.id],
          scope: 'conversation',
          replacementApproach: null,
          evidence: [
            createEvidence({
              conversationId: conversation.id,
              message,
              supportingText: sentence,
              extractionMethod: 'pattern-match',
              assertionStatus:
                message.role === 'user' ? 'explicitly-stated' : 'suggested-by-assistant',
            }),
          ],
        });
        continue;
      }

      if (isExplicitRejection(sentence) && message.role === 'user') {
        records.push({
          id: deriveLogicalIdSync('neg', {
            conversationId: conversation.id,
            messageId: message.id,
            category: 'rejected-idea',
            sentence,
          }),
          category: 'rejected-idea',
          originalApproach: sentence,
          reason: null,
          status: 'rejected',
          supportingMessageIds: [message.id],
          scope: 'conversation',
          replacementApproach: null,
          evidence: [
            createEvidence({
              conversationId: conversation.id,
              message,
              supportingText: sentence,
              extractionMethod: 'pattern-match',
              assertionStatus: 'rejected',
            }),
          ],
        });
      }
    }
  }

  return {
    conversationId: conversation.id,
    generatedAt,
    records,
  };
}
