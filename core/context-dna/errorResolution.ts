import type { Conversation, ContextEvidence } from '../../types/cir';
import type { TechnicalArtifactIndex } from '../../types/contextDna';
import { projectActiveConversation } from '../conversation/activeProjection';
import { createEvidence, segmentSentences } from './textAnalysis';
import { deriveLogicalIdSync } from '../identity/deterministicId';

export interface ExplicitErrorResolution {
  id: string;
  errorId: string;
  status: 'user-reported-resolved';
  evidence: ContextEvidence;
}

/** Only an explicit, uniquely matched prior error report can be marked resolved.
 * A disappeared error, assistant claim, ambiguous reference, or generic 'works now' is not proof. */
export function findExplicitErrorResolutions(conversation: Conversation, technical: TechnicalArtifactIndex): ExplicitErrorResolution[] {
  const active = projectActiveConversation(conversation);
  const order = new Map(active.messages.map((message) => [message.id, message.orderIndex]));
  const errors = technical.items.filter((item) => item.category === 'error-message');
  const resolved = new Map<string, ExplicitErrorResolution>();
  for (const message of active.messages) {
    if (message.role !== 'user') continue;
    const revision = message.versions.find((version) => version.versionId === message.activeVersionId);
    if (!revision) continue;
    for (const sentence of segmentSentences(revision.normalizedText)) {
      const match = /^(?:I (?:fixed|resolved)|(?:Fixed|Resolved) error):\s*["“](.+)["”][.!]?$/iu.exec(sentence);
      const text = match?.[1];
      if (!text) continue;
      const candidates = errors.filter((item) => item.value === text && (order.get(item.sourceMessageId) ?? Infinity) < message.orderIndex);
      if (candidates.length !== 1) continue;
      const error = candidates[0];
      if (!error) continue;
      resolved.set(error.id, { id: deriveLogicalIdSync('resolution', { errorId: error.id, messageId: message.id, versionId: message.activeVersionId }),
        errorId: error.id, status: 'user-reported-resolved', evidence: createEvidence({ conversationId: active.id, message, supportingText: sentence,
          extractionMethod: 'pattern-match', assertionStatus: 'confirmed-by-user' }) });
    }
  }
  return [...resolved.values()];
}
