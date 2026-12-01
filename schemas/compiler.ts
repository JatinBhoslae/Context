
import { z } from 'zod';
import { CRP_PROTOCOL_VERSION } from '../types/compiler';

export const compilationModeSchema = z.enum([
  'full-continuity',
  'raw',
  'focused-continuity',
  'custom',
]);

export const compilerFormatSchema = z.enum([
  'markdown',
  'plain-text',
]);

export const crpSectionIdSchema = z.enum([
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
]);

export const compiledContextOutputSchema = z.object({
  protocolVersion: z.literal(CRP_PROTOCOL_VERSION),

  mode: compilationModeSchema,
  format: compilerFormatSchema,

  prompt: z.string().min(1),

  characterCount: z.number().int().nonnegative(),
  estimatedTokenCount: z.number().int().nonnegative(),

  includedSections: z.array(crpSectionIdSchema),
  omittedSections: z.array(crpSectionIdSchema).optional(),

  includedMessageIds: z.array(z.string()),
  omittedMessageIds: z.array(z.string()),
  mandatoryMessageIds: z.array(z.string()).optional(),
  partialMessageIds: z.array(z.string()).optional(),

  availablePromptBudgetTokens: z.number().int().positive().optional(),
  oversized: z.boolean().optional(),

  warnings: z.array(z.string()),

  contentIntegrityHash: z.string().min(1),
});
