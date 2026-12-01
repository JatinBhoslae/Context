
import { browser } from 'wxt/browser';

import {
  DEFAULT_COMPILATION_DEFAULTS,
  PartialExtensionSettingsSchema,
  ResolvedExtensionSettingsSchema,
} from '../schemas/extension';

import type {
  PartialExtensionSettings,
  ResolvedExtensionSettings,
} from '../types/extension';

/**
 * Preserve the existing storage key so
 * previous installations remain compatible.
 */
export const SETTINGS_STORAGE_KEY =
  'contextos.settings.v1';

/**
 * Complete application defaults.
 *
 * Newly introduced compilation settings
 * are sourced from the shared schema
 * configuration.
 */
export const DEFAULT_SETTINGS:
  ResolvedExtensionSettings = {
  ...DEFAULT_COMPILATION_DEFAULTS,

  schemaVersion: 1,

  outputFormat: 'markdown',

  includeEvidenceMarkers: true,

  strictPrivacyMode: true,

  confirmBeforeOverwrite: true,

  updatedAt: null,
};

/**
 * Storage-specific error.
 *
 * Internal diagnostic details remain
 * available locally but must not be
 * exposed directly through runtime responses.
 */
export class SettingsStorageError extends Error {
  public readonly causeDetail: unknown;

  constructor(
    message: string,
    causeDetail?: unknown,
  ) {
    super(message);

    this.name = 'SettingsStorageError';

    this.causeDetail = causeDetail;
  }
}

/**
 * Serialize settings mutations within
 * this runtime context.
 *
 * Prevent overlapping read-modify-write
 * operations from losing unrelated updates.
 *
 * Failed operations must not prevent
 * subsequent settings operations.
 */
let pendingWrite: Promise<void> =
  Promise.resolve();

function enqueueSettingsWrite(
  operation: () => Promise<ResolvedExtensionSettings>,
): Promise<ResolvedExtensionSettings> {
  const result =
    pendingWrite.then(operation);

  pendingWrite = result.then(
    () => undefined,
    () => undefined,
  );

  return result;
}

/**
 * Loads and normalizes persisted settings.
 *
 * Legacy version 1 records are accepted.
 * Missing compilation fields are populated
 * through the resolved settings schema.
 *
 * Existing invalid values are rejected
 * instead of silently replacing them.
 *
 * Reading settings does not write to
 * storage or modify the original timestamp.
 */
export async function loadSettings():
  Promise<ResolvedExtensionSettings> {
  let rawRecord: Record<string, unknown>;

  try {
    rawRecord =
      await browser.storage.local.get(
        SETTINGS_STORAGE_KEY,
      );
  } catch (error) {
    throw new SettingsStorageError(
      'Failed to read ContextOS settings from local storage.',
      error,
    );
  }

  const rawSettings =
    rawRecord[SETTINGS_STORAGE_KEY];

  // Return detached defaults when no
  // settings have been stored yet.
  if (rawSettings === undefined) {
    return {
      ...DEFAULT_SETTINGS,
    };
  }

  // Normalize legacy records and validate
  // the complete effective configuration.
  const parsed =
    ResolvedExtensionSettingsSchema.safeParse(
      rawSettings,
    );

  if (!parsed.success) {
    throw new SettingsStorageError(
      'Stored ContextOS settings failed schema validation.',
      parsed.error,
    );
  }

  return parsed.data;
}

/**
 * Persists a validated partial update.
 *
 * Preserve unspecified settings and
 * correctly handle explicit false and
 * zero values.
 *
 * Validate the complete merged budget
 * before attempting any storage write.
 */
export function saveSettings(
  partial: PartialExtensionSettings,
): Promise<ResolvedExtensionSettings> {
  // Snapshot the caller payload immediately; queued writes must not observe
  // later mutations to the original object.
  const parsedPartial = PartialExtensionSettingsSchema.safeParse(partial);
  return enqueueSettingsWrite(
    async () => {
      if (!parsedPartial.success) {
        throw new SettingsStorageError(
          'Invalid settings update payload.',
          parsedPartial.error,
        );
      }

      const current =
        await loadSettings();

      const update =
        parsedPartial.data;

      const next:
        ResolvedExtensionSettings = {
        schemaVersion: 1,

        outputFormat:
          update.outputFormat ??
          current.outputFormat,

        includeEvidenceMarkers:
          update.includeEvidenceMarkers ??
          current.includeEvidenceMarkers,

        strictPrivacyMode:
          update.strictPrivacyMode ??
          current.strictPrivacyMode,

        confirmBeforeOverwrite:
          update.confirmBeforeOverwrite ??
          current.confirmBeforeOverwrite,

        defaultCompilationMode:
          update.defaultCompilationMode ??
          current.defaultCompilationMode,

        destinationLimitTokens:
          update.destinationLimitTokens ??
          current.destinationLimitTokens,

        reservedOutputTokens:
          update.reservedOutputTokens ??
          current.reservedOutputTokens,

        overheadAllowanceTokens:
          update.overheadAllowanceTokens ??
          current.overheadAllowanceTokens,

        redactSecrets:
          update.redactSecrets ??
          current.redactSecrets,

        excludeBehavioralContext:
          update.excludeBehavioralContext ??
          current.excludeBehavioralContext,

        theme:
          update.theme ??
          current.theme,

        updatedAt:
          new Date().toISOString(),
      };

      // Individual fields may be valid
      // while their combined budget is not.
      const validated =
        ResolvedExtensionSettingsSchema.safeParse(
          next,
        );

      if (!validated.success) {
        throw new SettingsStorageError(
          'Merged settings failed schema validation.',
          validated.error,
        );
      }

      try {
        await browser.storage.local.set({
          [SETTINGS_STORAGE_KEY]:
            validated.data,
        });
      } catch (error) {
        throw new SettingsStorageError(
          'Failed to write ContextOS settings to local storage.',
          error,
        );
      }

      return validated.data;
    },
  );
}

/**
 * Restores every application setting
 * to its original default value.
 *
 * Reset can recover corrupted settings
 * because it does not depend on reading
 * the previous record.
 *
 * The operation shares the same mutation
 * queue as ordinary settings updates.
 */
export function resetSettings():
  Promise<ResolvedExtensionSettings> {
  return enqueueSettingsWrite(
    async () => {
      const fresh:
        ResolvedExtensionSettings = {
        ...DEFAULT_SETTINGS,

        updatedAt:
          new Date().toISOString(),
      };

      try {
        await browser.storage.local.set({
          [SETTINGS_STORAGE_KEY]:
            fresh,
        });
      } catch (error) {
        throw new SettingsStorageError(
          'Failed to reset ContextOS settings in local storage.',
          error,
        );
      }

      return fresh;
    },
  );
}
