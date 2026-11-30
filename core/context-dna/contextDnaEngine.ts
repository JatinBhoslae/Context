import type { Conversation } from '../../types/cir';
import {
  CONTEXT_DNA_VERSION,
  type ChronologicalEvent,
  type ContextDNAExtractionResult,
} from '../../types/contextDna';
import { deriveLogicalIdSync } from '../identity/deterministicId';
import { extractDecisionsAndConflicts } from './decisionLedger';
import { extractDimensions } from './dimensionExtractors';
import { extractTechnicalContext } from './technicalExtractor';

/**
 * Extracts a structured, evidence-backed ContextDNA representation from a CIR Conversation
 * using local rule-based analysis without any external AI model.
 */
export function extractContextDNA(conversation: Conversation): ContextDNAExtractionResult {
  const extractedAt = new Date().toISOString();
  const dimensions = extractDimensions(conversation);
  const { decisions, decisionLedger, conflicts } = extractDecisionsAndConflicts(conversation);
  const technicalIndex = extractTechnicalContext(conversation);

  const chronologicalEvents: ChronologicalEvent[] = [];
  let eventOrder = 0;

  for (const entry of decisionLedger) {
    const firstEvidence = entry.evidence[0];
    if (!firstEvidence) {
      continue;
    }
    chronologicalEvents.push({
      id: deriveLogicalIdSync('evt', {
        conversationId: conversation.id,
        entryId: entry.id,
        status: entry.status,
      }),
      orderIndex: eventOrder++,
      timestamp: firstEvidence.timestamp,
      eventType:
        entry.status === 'confirmed'
          ? 'decision-confirmed'
          : entry.status === 'superseded'
            ? 'decision-superseded'
            : 'decision-proposed',
      summary: `${entry.subject}: ${entry.selectedOption ?? entry.proposedOption}`,
      sourceMessageId: firstEvidence.sourceMessageId,
      evidence: firstEvidence,
    });
  }

  for (const correction of dimensions.corrections) {
    const firstEvidence = correction.evidence[0];
    if (!firstEvidence) {
      continue;
    }
    chronologicalEvents.push({
      id: deriveLogicalIdSync('evt', {
        conversationId: conversation.id,
        correctionId: correction.id,
      }),
      orderIndex: eventOrder++,
      timestamp: firstEvidence.timestamp,
      eventType: 'correction',
      summary: correction.correctedClaim,
      sourceMessageId: firstEvidence.sourceMessageId,
      evidence: firstEvidence,
    });
  }

  const contextDna = {
    conversationId: conversation.id,
    generatedAt: extractedAt,
    preferences: dimensions.preferences,
    facts: dimensions.facts,
    decisions,
    corrections: dimensions.corrections,
    rejectedApproaches: dimensions.rejectedApproaches,
    tasks: dimensions.tasks,
    checkpoints: conversation.contextDna.checkpoints,
    references: conversation.contextDna.references,
  };

  return {
    schemaVersion: CONTEXT_DNA_VERSION,
    conversationId: conversation.id,
    sourceConversationId: conversation.sourceConversationId,
    extractedAt,
    sourceMetadata: conversation.captureMetadata,
    contextDna,
    instructions: dimensions.instructions,
    requirements: dimensions.requirements,
    constraints: dimensions.constraints,
    objectives: dimensions.objectives,
    candidates: dimensions.candidates,
    decisionLedger,
    conflicts,
    technicalIndex,
    chronologicalEvents,
    unresolvedQuestions: dimensions.unresolvedQuestions,
    warnings: [],
  };
}
