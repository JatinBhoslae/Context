import { z } from 'zod';
import { BEHAVIOR_ENGINE_VERSION } from '../types/behavior';
import { assertionStatusSchema, contextEvidenceSchema } from './cir';

export const behavioralDimensionSchema = z.enum([
  'preferred-language',
  'tone',
  'response-length',
  'explanation-depth',
  'technical-level',
  'step-by-step',
  'formatting',
  'tables',
  'code-first',
  'direct-answers',
  'comparative-explanations',
  'clarification-preferences',
  'learning-workflow',
  'development-workflow',
  'task-sequencing',
]);

export const behavioralPreferenceSchema = z.object({
  id: z.string().min(1),
  dimension: behavioralDimensionSchema,
  value: z.string().min(1),
  scope: z.enum(['conversation-specific', 'reusable-candidate']),
  frequency: z.number().int().positive(),
  assertionStatus: assertionStatusSchema,
  confidence: z.number().min(0).max(1),
  evidence: z.array(contextEvidenceSchema).min(1),
});

export const interactionPatternCandidateSchema = z.object({
  id: z.string().min(1),
  patternType: z.enum([
    'requests-next-topic',
    'targeted-modification',
    'implementation-over-theory',
    'corrects-complexity',
    'expects-structure',
    'confirms-or-rejects-options',
  ]),
  description: z.string().min(1),
  frequency: z.number().int().positive(),
  assertionStatus: z.literal('heuristically-inferred'),
  evidence: z.array(contextEvidenceSchema).min(1),
});

export const preferenceConflictSchema = z.object({
  id: z.string().min(1),
  dimension: behavioralDimensionSchema,
  conflictingPreferenceIds: z.array(z.string().min(1)).min(2),
  resolvedPreferenceId: z.string().nullable(),
  resolutionReason: z.string().min(1),
  uncertain: z.boolean(),
  evidence: z.array(contextEvidenceSchema).min(1),
});

export const behavioralFingerprintSchema = z.object({
  conversationId: z.string().min(1),
  generatedAt: z.iso.datetime(),
  preferences: z.array(behavioralPreferenceSchema),
  interactionPatterns: z.array(interactionPatternCandidateSchema),
  conflicts: z.array(preferenceConflictSchema),
});

export const verbatimExamplePairSchema = z.object({
  id: z.string().min(1),
  userMessageId: z.string().min(1),
  assistantMessageId: z.string().min(1),
  userText: z.string(),
  assistantText: z.string(),
  acceptanceEvidenced: z.boolean(),
  correctionInstruction: z.string().nullable(),
  evidence: z.array(contextEvidenceSchema).min(1),
});

export const responseStyleBlueprintSchema = z.object({
  conversationId: z.string().min(1),
  generatedAt: z.iso.datetime(),
  observedFormatting: z.array(z.string()),
  requestedPatterns: z.array(z.string()),
  representativePairs: z.array(verbatimExamplePairSchema),
  acceptedExamples: z.array(verbatimExamplePairSchema),
  correctedExamples: z.array(verbatimExamplePairSchema),
  improvementInstructions: z.array(z.string()),
});

export const negativeMemoryRecordSchema = z.object({
  id: z.string().min(1),
  category: z.enum([
    'rejected-idea',
    'failed-implementation',
    'unsuccessful-fix',
    'previous-mistake',
    'prohibited-change',
    'unwanted-feature',
    'outdated-decision',
    'corrected-misunderstanding',
    'rejected-communication-pattern',
  ]),
  originalApproach: z.string().min(1),
  reason: z.string().nullable(),
  status: z.enum(['rejected', 'postponed', 'failed', 'prohibited', 'superseded']),
  supportingMessageIds: z.array(z.string().min(1)).min(1),
  scope: z.enum(['conversation', 'project']),
  replacementApproach: z.string().nullable(),
  evidence: z.array(contextEvidenceSchema).min(1),
});

export const negativeMemoryCollectionSchema = z.object({
  conversationId: z.string().min(1),
  generatedAt: z.iso.datetime(),
  records: z.array(negativeMemoryRecordSchema),
});

export const behavioralAnalysisResultSchema = z.object({
  schemaVersion: z.literal(BEHAVIOR_ENGINE_VERSION),
  conversationId: z.string().min(1),
  excludedByUser: z.boolean(),
  fingerprint: behavioralFingerprintSchema,
  styleBlueprint: responseStyleBlueprintSchema,
  negativeMemory: negativeMemoryCollectionSchema,
});
