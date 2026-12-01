import { CaptureInputSchema } from './capture';

import { z } from 'zod';

import type {
  CompilationDefaults,
  OptionalCompilationDefaults,
} from '../types/extension';

/**
 * Shared application compilation defaults.
 *
 * These values match the current canonical
 * token manager defaults and existing UI
 * privacy behavior.
 */
export const DEFAULT_COMPILATION_DEFAULTS:
  CompilationDefaults = {
  defaultCompilationMode:
    'full-continuity',

  destinationLimitTokens: 128_000,

  reservedOutputTokens: 4_096,

  overheadAllowanceTokens: 0,

  redactSecrets: true,

  excludeBehavioralContext: false,

  theme: 'dark',
};

/**
 * Supported compiler output formats.
 */
export const OutputFormatSchema =
  z.enum([
    'markdown',
    'plain-text',
  ]);

/**
 * Custom compilation is excluded from
 * persisted defaults because it requires
 * explicit section selection.
 */
export const DefaultCompilationModeSchema =
  z.enum([
    'full-continuity',
    'focused-continuity',
    'raw',
  ]);

/**
 * Supported application themes.
 */
export const ExtensionThemeSchema =
  z.enum([
    'light',
    'dark',
    'system',
  ]);

/**
 * Token limits must be positive safe
 * integers.
 */
export const DestinationLimitTokensSchema =
  z.number()
    .int()
    .positive()
    .max(Number.MAX_SAFE_INTEGER);

/**
 * Reserved output and overhead tokens
 * may be zero, but cannot be negative,
 * fractional or unsafe integers.
 */
export const ReservedTokensSchema =
  z.number()
    .int()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER);

const BUDGET_VALIDATION_MESSAGE =
  'Destination token limit must exceed reserved output tokens and overhead allowance.';

/**
 * Shared token budget fields.
 */
type SettingsBudget = Pick<
  OptionalCompilationDefaults,
  | 'destinationLimitTokens'
  | 'reservedOutputTokens'
  | 'overheadAllowanceTokens'
>;

/**
 * Checks the effective application budget.
 *
 * Missing legacy fields use the application
 * defaults. Explicit invalid values are
 * rejected by their individual field schemas.
 *
 * This follows the canonical token manager's
 * requirement that at least one prompt token
 * must remain available.
 */
function hasAvailablePromptBudget(
  settings: SettingsBudget,
): boolean {
  const destination =
    settings.destinationLimitTokens ??
    DEFAULT_COMPILATION_DEFAULTS
      .destinationLimitTokens;

  const reserved =
    settings.reservedOutputTokens ??
    DEFAULT_COMPILATION_DEFAULTS
      .reservedOutputTokens;

  const overhead =
    settings.overheadAllowanceTokens ??
    DEFAULT_COMPILATION_DEFAULTS
      .overheadAllowanceTokens;

  return (
    destination - reserved - overhead > 0
  );
}

/**
 * Complete compilation settings schema.
 *
 * All newly introduced fields are defined
 * here and reused by the persisted,
 * resolved and partial-update schemas.
 */
export const CompilationDefaultsSchema =
  z.object({
    defaultCompilationMode:
      DefaultCompilationModeSchema,

    destinationLimitTokens:
      DestinationLimitTokensSchema,

    reservedOutputTokens:
      ReservedTokensSchema,

    overheadAllowanceTokens:
      ReservedTokensSchema,

    redactSecrets:
      z.boolean(),

    excludeBehavioralContext:
      z.boolean(),

    theme:
      ExtensionThemeSchema,
  });

/**
 * Original version 1 settings fields.
 *
 * Existing installations must retain
 * their original configuration.
 */
const BaseExtensionSettingsSchema =
  z.object({
    schemaVersion:
      z.literal(1),

    outputFormat:
      OutputFormatSchema,

    includeEvidenceMarkers:
      z.boolean(),

    strictPrivacyMode:
      z.boolean(),

    confirmBeforeOverwrite:
      z.boolean(),

    updatedAt:
      z.iso.datetime().nullable(),
  });

/**
 * Backward-compatible persisted settings.
 *
 * Older version 1 records may omit the
 * newly introduced compilation fields.
 *
 * Invalid existing fields must not be
 * silently replaced with defaults.
 */
export const ExtensionSettingsSchema =
  BaseExtensionSettingsSchema
    .extend(
      CompilationDefaultsSchema
        .partial().shape,
    )
    .refine(
      hasAvailablePromptBudget,
      {
        error:
          BUDGET_VALIDATION_MESSAGE,

        path: [
          'destinationLimitTokens',
        ],
      },
    );

/**
 * Fully resolved application settings.
 *
 * Missing compilation fields are populated
 * with defaults during normalization.
 *
 * Explicitly invalid values are rejected
 * rather than silently corrected.
 */
export const ResolvedExtensionSettingsSchema =
  BaseExtensionSettingsSchema
    .extend({
      defaultCompilationMode:
        DefaultCompilationModeSchema
          .default(
            DEFAULT_COMPILATION_DEFAULTS
              .defaultCompilationMode,
          ),

      destinationLimitTokens:
        DestinationLimitTokensSchema
          .default(
            DEFAULT_COMPILATION_DEFAULTS
              .destinationLimitTokens,
          ),

      reservedOutputTokens:
        ReservedTokensSchema
          .default(
            DEFAULT_COMPILATION_DEFAULTS
              .reservedOutputTokens,
          ),

      overheadAllowanceTokens:
        ReservedTokensSchema
          .default(
            DEFAULT_COMPILATION_DEFAULTS
              .overheadAllowanceTokens,
          ),

      redactSecrets:
        z.boolean()
          .default(
            DEFAULT_COMPILATION_DEFAULTS
              .redactSecrets,
          ),

      excludeBehavioralContext:
        z.boolean()
          .default(
            DEFAULT_COMPILATION_DEFAULTS
              .excludeBehavioralContext,
          ),

      theme:
        ExtensionThemeSchema
          .default(
            DEFAULT_COMPILATION_DEFAULTS
              .theme,
          ),
    })
    .refine(
      hasAvailablePromptBudget,
      {
        error:
          BUDGET_VALIDATION_MESSAGE,

        path: [
          'destinationLimitTokens',
        ],
      },
    );

/**
 * Strict settings update payload.
 *
 * Unknown fields, schemaVersion and
 * updatedAt cannot be supplied by clients.
 *
 * Partial budget updates are fully
 * validated after merging them with
 * the existing settings in storage.
 */
export const PartialExtensionSettingsSchema =
  z.object({
    outputFormat:
      OutputFormatSchema.optional(),

    includeEvidenceMarkers:
      z.boolean().optional(),

    strictPrivacyMode:
      z.boolean().optional(),

    confirmBeforeOverwrite:
      z.boolean().optional(),

    ...CompilationDefaultsSchema
      .partial().shape,
  })
    .strict()
    .refine(
      (settings) => {
        // A partial update may depend
        // on existing persisted values.
        if (
          settings.destinationLimitTokens ===
          undefined ||

          settings.reservedOutputTokens ===
          undefined ||

          settings.overheadAllowanceTokens ===
          undefined
        ) {
          return true;
        }

        return hasAvailablePromptBudget(
          settings,
        );
      },
      {
        error:
          BUDGET_VALIDATION_MESSAGE,

        path: [
          'destinationLimitTokens',
        ],
      },
    );

/**
 * Runtime extension capability report.
 */
export const ExtensionStatusSchema =
  z.object({
    extensionName:
      z.literal('ContextOS'),

    version:
      z.string().min(1),

    manifestVersion:
      z.literal(3),

    storageBackend:
      z.literal(
        'chrome.storage.local',
      ),

    offlineReady:
      z.literal(true),

    capturePipelineReady:
      z.boolean(),
  });

/**
 * Supported internal runtime requests.
 *
 * Existing command names and request
 * structure remain unchanged.
 */
export const RuntimeRequestSchema =
  z.discriminatedUnion(
    'type',
    [
      z.object({
        type:
          z.literal('GET_STATUS'),
      }),

      z.object({
        type:
          z.literal('GET_SETTINGS'),
      }),

      z.object({
        type:
          z.literal('UPDATE_SETTINGS'),

        payload:
          PartialExtensionSettingsSchema,
      }),

      z.object({
        type:
          z.literal('RESET_SETTINGS'),
      }),
      z.object({
        type: z.literal('TAKE_WORKSPACE_SOURCE'),
        token: z.string().regex(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/),
      }).strict(),
    ],
  );

/**
 * Existing runtime error codes.
 */
export const RuntimeErrorCodeSchema =
  z.enum([
    'INVALID_REQUEST',
    'STORAGE_ERROR',
    'UNAVAILABLE',
    'UNKNOWN_ERROR',
  ]);

/**
 * Validated runtime response contract.
 *
 * Settings responses remain backward
 * compatible during storage migration.
 */
export const RuntimeResponseSchema =
  z.union([
    z.object({
      ok:
        z.literal(true),

      type:
        z.literal('STATUS'),

      data:
        ExtensionStatusSchema,
    }),

    z.object({
      ok:
        z.literal(true),

      type:
        z.literal('SETTINGS'),

      data:
        ExtensionSettingsSchema,
    }),

    z.object({
      ok: z.literal(true),
      type: z.literal('WORKSPACE_SOURCE'),
      data: CaptureInputSchema,
    }),
    z.object({
      ok:
        z.literal(false),

      error:
        z.object({
          code:
            RuntimeErrorCodeSchema,

          message:
            z.string().min(1),
        }),
    }),
  ]);
