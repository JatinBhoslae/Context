import { projectActiveConversation } from '../conversation/activeProjection';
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
  conversation = projectActiveConversation(conversation);
  const extractedAt = new Date().toISOString();
  const dimensions = extractDimensions(conversation);
  const { decisions, decisionLedger, conflicts } = extractDecisionsAndConflicts(conversation);
  const technicalIndex = extractTechnicalContext(conversation);

  const chronologicalEvents: ChronologicalEvent[] = [];
  const messageOrder = new Map(conversation.messages.map((message) => [message.id, message.orderIndex]));
  function addEvent(eventType: ChronologicalEvent['eventType'], summary: string, evidence: ChronologicalEvent['evidence'], recordId: string): void {
    chronologicalEvents.push({
      id: deriveLogicalIdSync('evt', { conversationId: conversation.id, recordId, eventType, evidenceId: evidence.evidenceId }),
      orderIndex: messageOrder.get(evidence.sourceMessageId) ?? 0,
      timestamp: evidence.timestamp, eventType, summary, sourceMessageId: evidence.sourceMessageId, evidence,
    });
  }
  for (const entry of decisionLedger) {
    const firstEvidence = entry.evidence[0];
    if (!firstEvidence) continue;
    const summary = `${entry.subject}: ${entry.selectedOption ?? entry.proposedOption}`;
    const confirmed = entry.evidence.find((evidence) => evidence.assertionStatus === 'confirmed-by-user');
    const directDecision = firstEvidence.sourceRole === 'user' && entry.status !== 'proposed' && entry.status !== 'rejected';
    addEvent(directDecision ? 'decision-confirmed' : 'decision-proposed', summary, firstEvidence, entry.id);
    if (!directDecision && confirmed) addEvent('decision-confirmed', summary, confirmed, entry.id);
    const superseded = entry.evidence.find((evidence) => evidence.assertionStatus === 'superseded');
    if (superseded) addEvent('decision-superseded', summary, superseded, entry.id);
  }
  for (const correction of dimensions.corrections) {
    const evidence = correction.evidence[0];
    if (evidence) addEvent('correction', correction.correctedClaim, evidence, correction.id);
  }
  for (const requirement of dimensions.requirements) {
    const evidence = requirement.evidence[0];
    if (evidence) addEvent('requirement-added', requirement.statement, evidence, requirement.id);
  }
  for (const constraint of dimensions.constraints) {
    const evidence = constraint.evidence[0];
    if (evidence) addEvent('constraint-added', constraint.statement, evidence, constraint.id);
  }
  for (const item of technicalIndex.items) {
    if (item.category === 'error-message') addEvent('error-reported', item.value, item.evidence, item.id);
  }
  chronologicalEvents.sort((a, b) => a.orderIndex - b.orderIndex);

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
    warnings: conversation.messages.some((message) => message.role === 'unknown') ? [{ code: 'UNATTRIBUTED_TEXT', message: 'Speaker-dependent extraction skipped for unattributed text. Consult original transcript evidence.', sourceMessageId: null }] : [],
  };
}
