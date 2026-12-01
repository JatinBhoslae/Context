import { z } from 'zod';
import { STUDY_DIMENSIONS, STUDY_METHODS } from './studyTypes';

const hash = z.string().regex(/^[a-f0-9]{64}$/u);
const nonnegative = z.number().int().nonnegative();
export const studyConfigSchema = z.strictObject({
  destinationLimitTokens: z.number().int().positive(), reservedOutputTokens: nonnegative,
  overheadAllowanceTokens: nonnegative, models: z.array(z.string().min(1).max(200)).min(1).max(10),
  trials: z.number().int().min(1).max(5), seed: nonnegative.max(0xffffffff),
});
export const studyManifestSchema = z.strictObject({
  version: z.literal('ccb-study-v1'), createdAt: z.string(), sourceRevision: z.string().min(1).max(200), datasetSha256: hash,
  config: studyConfigSchema, encoding: z.literal('cl100k_base'),
  prompts: z.array(z.strictObject({ id: z.string().regex(/^job-[0-9]{4,6}$/u), fixtureId: z.string().min(1), testId: z.string().min(1),
    dimension: z.enum(STUDY_DIMENSIONS), method: z.enum(STUDY_METHODS), promptSha256: hash, promptTokens: nonnegative,
    oversized: z.boolean(), generationMs: z.number().nonnegative(), })).min(1).max(10000),
});
export const studyResponsesSchema = z.array(z.strictObject({
  promptId: z.string().regex(/^job-[0-9]{4,6}$/u), promptSha256: hash, model: z.string().min(1).max(200), trial: z.number().int().min(1).max(5),
  responseText: z.string().max(500000), humanScore: z.union([z.literal(0), z.literal(0.5), z.literal(1), z.null()]), notes: z.string().max(20000),
})).max(50000);
