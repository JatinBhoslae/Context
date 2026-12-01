import { z } from 'zod';
import { SESSION_PACKAGE_VERSION } from '../types/session';
import { negativeMemoryRecordSchema } from './behavior';
import { contextEvidenceSchema, messageSchema } from './cir';
import { compilationModeSchema } from './compiler';
import { contextDnaExtractionResultSchema, decisionLedgerEntrySchema } from './contextDna';
import { detailedSessionCheckpointSchema, stateTaskItemSchema } from './sessionState';

export const sourceConversationConnectionSchema = z.object({
  connectionId: z.string().min(1),
  platform: z.string().min(1),
  sourceConversationId: z.string().nullable(),
  branchId: z.string().min(1),
  importedAt: z.iso.datetime(),
  messageCount: z.number().int().nonnegative(),
});

export const sessionVersionRecordSchema = z.object({
  version: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  summary: z.string().min(1),
  branchId: z.string().min(1),
  messageCount: z.number().int().nonnegative(),
});

export const compilationRecordSchema = z.object({
  compilationId: z.string().min(1),
  compiledAt: z.iso.datetime(),
  sessionVersion: z.number().int().positive(),
  protocolVersion: z.string().min(1),
  mode: compilationModeSchema,
  contentIntegrityHash: z.string().min(1),
});

export const sessionDeltaSchema = z.object({
  deltaId: z.string().min(1),
  sessionId: z.string().min(1),
  baseSessionVersion: z.number().int().nonnegative(),
  targetSessionVersion: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  addedMessageIds: z.array(z.string()),
  updatedMessageIds: z.array(z.string()),
  newDecisionIds: z.array(z.string()),
  supersededDecisionIds: z.array(z.string()),
  rejectedApproachIds: z.array(z.string()),
  newCorrectionIds: z.array(z.string()),
  updatedPreferenceIds: z.array(z.string()),
  newTechnicalArtifacts: z.array(z.string()),
  resolvedErrorIds: z.array(z.string()),
  changedTaskIds: z.array(z.string()),
  updatedCheckpointId: z.string().nullable(),
  evidence: z.array(contextEvidenceSchema),
});

export const sessionRevisionSnapshotSchema = z.object({
  version: z.number().int().positive(), createdAt: z.iso.datetime(), title: z.string(),
  activeBranchId: z.string().min(1), messages: z.array(messageSchema),
  sourceConnections: z.array(sourceConversationConnectionSchema),
});

export const logicalSessionSchema = z.object({
  schemaVersion: z.literal(SESSION_PACKAGE_VERSION),
  sessionId: z.string().min(1),
  title: z.string().min(1),
  version: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  activeBranchId: z.string().min(1),
  sourceConnections: z.array(sourceConversationConnectionSchema),
  messages: z.array(messageSchema),
  checkpoints: z.array(detailedSessionCheckpointSchema),
  versionHistory: z.array(sessionVersionRecordSchema),
  contextDna: contextDnaExtractionResultSchema.nullable(),
  decisions: z.array(decisionLedgerEntrySchema),
  negativeMemory: z.array(negativeMemoryRecordSchema),
  tasks: z.array(stateTaskItemSchema),
  retainedSnapshots: z.array(sessionRevisionSnapshotSchema).max(12).optional(),
  compilationRecords: z.array(compilationRecordSchema),
  deltas: z.array(sessionDeltaSchema),
});
