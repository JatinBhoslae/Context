import { z } from 'zod';
import { SESSION_STATE_VERSION } from '../types/sessionState';
import { assertionStatusSchema, contextEvidenceSchema } from './cir';

export const detailedTaskStatusSchema = z.enum([
  'active',
  'completed',
  'claimed-complete-by-assistant',
  'pending',
  'deferred',
  'blocked',
]);

export const stateTaskItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  status: detailedTaskStatusSchema,
  orderInPlan: z.number().int().positive().nullable(),
  sourceMessageId: z.string().min(1),
  assertionStatus: assertionStatusSchema,
  evidence: z.array(contextEvidenceSchema).min(1),
});

export const conversationStateSchema = z.object({
  conversationId: z.string().min(1),
  primaryObjective: z.string().nullable(),
  currentObjective: z.string().nullable(),
  currentProject: z.string().nullable(),
  currentTopic: z.string().nullable(),
  currentPhase: z.string().nullable(),
  activeTask: stateTaskItemSchema.nullable(),
  completedTasks: z.array(stateTaskItemSchema),
  pendingTasks: z.array(stateTaskItemSchema),
  deferredTasks: z.array(stateTaskItemSchema),
  blockedTasks: z.array(stateTaskItemSchema),
  unresolvedDecisionIds: z.array(z.string()),
  latestConfirmedConstraints: z.array(z.string()),
  suggestedNextActions: z.array(z.string()),
  mostRecentUserInstruction: z.string().nullable(),
});

export const contextTimelineEntrySchema = z.object({
  id: z.string().min(1),
  orderIndex: z.number().int().nonnegative(),
  messageOrderIndex: z.number().int().nonnegative(),
  timestamp: z.iso.datetime().nullable(),
  eventType: z.enum([
    'requirement-introduced',
    'decision-proposed',
    'decision-confirmed',
    'decision-superseded',
    'task-started',
    'task-completed',
    'correction-made',
    'error-encountered',
    'solution-attempted',
    'constraint-added',
    'scope-changed',
  ]),
  summary: z.string().min(1),
  sourceMessageId: z.string().min(1),
  evidence: contextEvidenceSchema,
});

export const contextTimelineSchema = z.object({
  conversationId: z.string().min(1),
  entries: z.array(contextTimelineEntrySchema),
});

export const referenceCandidateTargetSchema = z.object({
  targetId: z.string().min(1),
  targetType: z.enum(['message', 'task', 'option', 'artifact', 'error', 'decision']),
  label: z.string().min(1),
  confidence: z.number().min(0).max(1),
  sourceMessageId: z.string().min(1),
});

export const referenceResolutionEntrySchema = z.object({
  id: z.string().min(1),
  phrase: z.string().min(1),
  sourceMessageId: z.string().min(1),
  ambiguous: z.boolean(),
  resolutionReason: z.string().optional(),
  candidates: z.array(referenceCandidateTargetSchema),
  evidence: contextEvidenceSchema,
});

export const conversationalReferenceIndexSchema = z.object({
  conversationId: z.string().min(1),
  entries: z.array(referenceResolutionEntrySchema),
});

export const detailedSessionCheckpointSchema = z.object({
  id: z.string().min(1),
  createdAt: z.iso.datetime(),
  currentObjective: z.string().nullable(),
  activeBranchId: z.string().nullable(),
  latestRelevantMessageIds: z.array(z.string()),
  currentTaskStatus: z.union([detailedTaskStatusSchema, z.literal('none')]),
  openQuestions: z.array(z.string()),
  importantConfirmedDecisionIds: z.array(z.string()),
  relevantNegativeMemoryIds: z.array(z.string()),
  recentChanges: z.array(z.string()),
  referenceCandidates: z.array(referenceResolutionEntrySchema),
  suggestedContinuationPoint: z.string().nullable(),
  evidence: z.array(contextEvidenceSchema),
});

export const sessionStateResultSchema = z.object({
  schemaVersion: z.literal(SESSION_STATE_VERSION),
  conversationId: z.string().min(1),
  state: conversationStateSchema,
  timeline: contextTimelineSchema,
  referenceIndex: conversationalReferenceIndexSchema,
  checkpoint: detailedSessionCheckpointSchema,
});
