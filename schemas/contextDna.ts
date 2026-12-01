import { z } from 'zod';
import { CONTEXT_DNA_VERSION } from '../types/contextDna';
import {
  assertionStatusSchema,
  captureMetadataSchema,
  contextDnaSchema,
  contextEvidenceSchema,
} from './cir';
import { MessageRoleSchema } from './capture';

export const contextCandidateSchema = z.object({
  id: z.string().min(1),
  dimension: z.enum([
    'fact',
    'instruction',
    'preference',
    'requirement',
    'constraint',
    'objective',
    'decision',
    'task',
    'question',
  ]),
  statement: z.string().min(1),
  confidence: z.number().min(0).max(1),
  assertionStatus: assertionStatusSchema,
  evidence: z.array(contextEvidenceSchema).min(1),
});

export const decisionLedgerEntrySchema = z.object({
  id: z.string().min(1),
  subject: z.string().min(1),
  proposedOption: z.string().min(1),
  selectedOption: z.string().nullable(),
  alternativeOptions: z.array(z.string()),
  rationale: z.string().nullable(),
  status: z.enum(['proposed', 'confirmed', 'superseded', 'rejected', 'conflicted']),
  supportingMessageIds: z.array(z.string().min(1)).min(1),
  supersededDecisionIds: z.array(z.string()),
  associatedConstraints: z.array(z.string()),
  evidence: z.array(contextEvidenceSchema).min(1),
});

export const conflictRecordSchema = z.object({
  id: z.string().min(1),
  subject: z.string().min(1),
  recordIds: z.array(z.string()),
  descriptions: z.array(z.string()),
  resolutionStatus: z.enum(['unresolved', 'resolved']),
  evidence: z.array(contextEvidenceSchema).min(1),
});

export const technicalArtifactItemSchema = z.object({
  id: z.string().min(1),
  category: z.enum([
    'language',
    'framework',
    'library',
    'file-path',
    'function-name',
    'api-endpoint',
    'command',
    'config-snippet',
    'code-block',
    'error-message',
    'troubleshooting-attempt',
  ]),
  value: z.string().min(1),
  language: z.string().nullable(),
  sourceMessageId: z.string().min(1),
  evidence: contextEvidenceSchema,
});

export const technicalArtifactIndexSchema = z.object({
  languages: z.array(z.string()),
  frameworks: z.array(z.string()),
  libraries: z.array(z.string()),
  filePaths: z.array(z.string()),
  functionNames: z.array(z.string()),
  apiEndpoints: z.array(z.string()),
  commands: z.array(z.string()),
  items: z.array(technicalArtifactItemSchema),
});

export const chronologicalEventSchema = z.object({
  id: z.string().min(1),
  orderIndex: z.number().int().nonnegative(),
  timestamp: z.iso.datetime().nullable(),
  eventType: z.enum([
    'decision-proposed',
    'decision-confirmed',
    'decision-superseded',
    'correction',
    'requirement-added',
    'constraint-added',
    'error-reported',
  ]),
  summary: z.string().min(1),
  sourceMessageId: z.string().min(1),
  evidence: contextEvidenceSchema,
});

export const unresolvedQuestionSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
  askedByRole: MessageRoleSchema,
  status: z.enum(['open', 'answered', 'unverified']),
  evidence: z.array(contextEvidenceSchema).min(1),
});

export const extractionWarningSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  sourceMessageId: z.string().nullable(),
});

export const contextDnaExtractionResultSchema = z.object({
  schemaVersion: z.literal(CONTEXT_DNA_VERSION),
  conversationId: z.string().min(1),
  sourceConversationId: z.string().nullable(),
  extractedAt: z.iso.datetime(),
  sourceMetadata: captureMetadataSchema,
  contextDna: contextDnaSchema,
  instructions: z.array(contextCandidateSchema),
  requirements: z.array(contextCandidateSchema),
  constraints: z.array(contextCandidateSchema),
  objectives: z.array(contextCandidateSchema),
  candidates: z.array(contextCandidateSchema),
  decisionLedger: z.array(decisionLedgerEntrySchema),
  conflicts: z.array(conflictRecordSchema),
  technicalIndex: technicalArtifactIndexSchema,
  chronologicalEvents: z.array(chronologicalEventSchema),
  unresolvedQuestions: z.array(unresolvedQuestionSchema),
  warnings: z.array(extractionWarningSchema),
});
