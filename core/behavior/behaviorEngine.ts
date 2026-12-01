import { projectActiveConversation } from '../conversation/activeProjection';
import type { Conversation } from '../../types/cir';
import { BEHAVIOR_ENGINE_VERSION, type BehavioralAnalysisResult } from '../../types/behavior';
import { extractNegativeMemory } from '../negative-memory/negativeMemoryEngine';
import { extractBehavioralFingerprint } from './behavioralFingerprint';
import { buildResponseStyleBlueprint } from './styleBlueprint';

export interface BehaviorAnalysisOptions {
  excludeBehavioralContext?: boolean | undefined;
}

/**
 * Runs Behavioral Fingerprinting, Response Style Blueprinting, and Negative Memory extraction.
 * Respects user privacy preference to exclude behavioral context.
 */
export function analyzeBehaviorAndNegativeMemory(
  conversation: Conversation,
  options: BehaviorAnalysisOptions = {},
): BehavioralAnalysisResult {
  conversation = projectActiveConversation(conversation);
  const now = new Date().toISOString();
  const excludedByUser = options.excludeBehavioralContext === true;

  const fingerprint = excludedByUser
    ? {
        conversationId: conversation.id,
        generatedAt: now,
        preferences: [],
        interactionPatterns: [],
        conflicts: [],
      }
    : extractBehavioralFingerprint(conversation);

  const styleBlueprint = excludedByUser
    ? {
        conversationId: conversation.id,
        generatedAt: now,
        observedFormatting: [],
        requestedPatterns: [],
        representativePairs: [],
        acceptedExamples: [],
        correctedExamples: [],
        improvementInstructions: [],
      }
    : buildResponseStyleBlueprint(conversation);

  const negativeMemory = extractNegativeMemory(conversation);

  return {
    schemaVersion: BEHAVIOR_ENGINE_VERSION,
    conversationId: conversation.id,
    excludedByUser,
    fingerprint,
    styleBlueprint,
    negativeMemory,
  };
}
