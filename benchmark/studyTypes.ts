import type { CCBDimension } from './types';

export const STUDY_METHODS = ['fresh', 'summary', 'transcript', 'contextos-full', 'contextos-focused', 'checkpoint'] as const;
export type StudyMethod = (typeof STUDY_METHODS)[number];
export const STUDY_DIMENSIONS = ['factual-recall', 'decision-retention', 'superseded-decisions', 'negative-memory', 'preference-retention', 'style-consistency', 'task-continuity', 'reference-resolution', 'technical-continuity', 'temporal-reasoning', 'missing-information', 'unsupported-assumptions'] as const satisfies readonly CCBDimension[];

export interface StudyConfig {
  destinationLimitTokens: number;
  reservedOutputTokens: number;
  overheadAllowanceTokens: number;
  models: string[];
  trials: number;
  seed: number;
}
export interface StudyPrompt {
  id: string;
  fixtureId: string;
  testId: string;
  dimension: CCBDimension;
  method: StudyMethod;
  promptSha256: string;
  promptTokens: number;
  oversized: boolean;
  generationMs: number;
}
export interface StudyManifest {
  version: 'ccb-study-v1';
  createdAt: string;
  sourceRevision: string;
  datasetSha256: string;
  config: StudyConfig;
  encoding: 'cl100k_base';
  prompts: StudyPrompt[];
}
export interface StudyResponse {
  promptId: string;
  promptSha256: string;
  model: string;
  trial: number;
  responseText: string;
  humanScore: 0 | 0.5 | 1 | null;
  notes: string;
}
