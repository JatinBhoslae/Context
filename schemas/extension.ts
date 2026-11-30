import { z } from 'zod';

export const OutputFormatSchema = z.enum(['markdown', 'plain-text']);

export const ExtensionSettingsSchema = z.object({
  schemaVersion: z.literal(1),
  outputFormat: OutputFormatSchema,
  includeEvidenceMarkers: z.boolean(),
  strictPrivacyMode: z.boolean(),
  confirmBeforeOverwrite: z.boolean(),
  updatedAt: z.iso.datetime().nullable(),
});

export const PartialExtensionSettingsSchema = z
  .object({
    outputFormat: OutputFormatSchema.optional(),
    includeEvidenceMarkers: z.boolean().optional(),
    strictPrivacyMode: z.boolean().optional(),
    confirmBeforeOverwrite: z.boolean().optional(),
  })
  .strict();

export const ExtensionStatusSchema = z.object({
  extensionName: z.literal('ContextOS'),
  version: z.string().min(1),
  manifestVersion: z.literal(3),
  storageBackend: z.literal('chrome.storage.local'),
  offlineReady: z.literal(true),
  capturePipelineReady: z.boolean(),
});

export const RuntimeRequestSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('GET_STATUS') }),
  z.object({ type: z.literal('GET_SETTINGS') }),
  z.object({
    type: z.literal('UPDATE_SETTINGS'),
    payload: PartialExtensionSettingsSchema,
  }),
  z.object({ type: z.literal('RESET_SETTINGS') }),
]);

export const RuntimeErrorCodeSchema = z.enum([
  'INVALID_REQUEST',
  'STORAGE_ERROR',
  'UNAVAILABLE',
  'UNKNOWN_ERROR',
]);

export const RuntimeResponseSchema = z.union([
  z.object({
    ok: z.literal(true),
    type: z.literal('STATUS'),
    data: ExtensionStatusSchema,
  }),
  z.object({
    ok: z.literal(true),
    type: z.literal('SETTINGS'),
    data: ExtensionSettingsSchema,
  }),
  z.object({
    ok: z.literal(false),
    error: z.object({
      code: RuntimeErrorCodeSchema,
      message: z.string().min(1),
    }),
  }),
]);
