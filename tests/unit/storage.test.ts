
import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import {
  DEFAULT_COMPILATION_DEFAULTS,
  PartialExtensionSettingsSchema,
  ResolvedExtensionSettingsSchema,
  RuntimeRequestSchema,
} from '../../schemas/extension';

import type {
  PartialExtensionSettings,
} from '../../types/extension';

import {
  DEFAULT_SETTINGS,
  loadSettings,
  resetSettings,
  saveSettings,
  SETTINGS_STORAGE_KEY,
  SettingsStorageError,
} from '../../utils/storage';

import {
  CORRUPTED_SETTINGS_RECORD,
  VALID_CUSTOM_SETTINGS,
} from '../fixtures/settingsFixture';

const CUSTOM_CONFIGURATION = {
  outputFormat: 'plain-text',
  includeEvidenceMarkers: false,
  strictPrivacyMode: false,
  confirmBeforeOverwrite: false,
  defaultCompilationMode: 'focused-continuity',
  destinationLimitTokens: 32_000,
  reservedOutputTokens: 2_000,
  overheadAllowanceTokens: 500,
  redactSecrets: false,
  excludeBehavioralContext: true,
  theme: 'light',
} satisfies PartialExtensionSettings;

async function readStoredSettings(): Promise<unknown> {
  const stored = await fakeBrowser.storage.local.get(
    SETTINGS_STORAGE_KEY,
  );

  return stored[SETTINGS_STORAGE_KEY];
}

describe('Local settings storage', () => {
  /**
   * Preserve the original four
   * settings storage tests.
   */
  describe('Existing settings functionality', () => {
    it('returns default settings when storage is empty', async () => {
      const settings = await loadSettings();

      expect(settings).toEqual(DEFAULT_SETTINGS);
    });

    it('persists partial updates and stamps updatedAt', async () => {
      const updated = await saveSettings({
        outputFormat: 'plain-text',
        includeEvidenceMarkers: false,
      });

      expect(updated.outputFormat).toBe('plain-text');
      expect(updated.includeEvidenceMarkers).toBe(false);
      expect(updated.strictPrivacyMode).toBe(true);
      expect(updated.updatedAt).not.toBeNull();

      const reloaded = await loadSettings();

      expect(reloaded).toEqual(updated);
    });

    it('resets settings back to defaults', async () => {
      await saveSettings({
        outputFormat: 'plain-text',
        strictPrivacyMode: false,
      });

      const reset = await resetSettings();

      expect(reset.outputFormat).toBe('markdown');
      expect(reset.strictPrivacyMode).toBe(true);
      expect(reset.updatedAt).not.toBeNull();
    });

    it('throws SettingsStorageError if persisted settings fail schema validation', async () => {
      await fakeBrowser.storage.local.set({
        [SETTINGS_STORAGE_KEY]:
          CORRUPTED_SETTINGS_RECORD,
      });

      await expect(
        loadSettings(),
      ).rejects.toBeInstanceOf(
        SettingsStorageError,
      );
    });
  });

  describe('Legacy compatibility and normalization', () => {
    it('normalizes legacy settings without modifying the stored record or timestamp', async () => {
      await fakeBrowser.storage.local.set({
        [SETTINGS_STORAGE_KEY]:
          VALID_CUSTOM_SETTINGS,
      });

      const loaded = await loadSettings();

      expect(loaded).toEqual({
        ...DEFAULT_COMPILATION_DEFAULTS,
        ...VALID_CUSTOM_SETTINGS,
      });

      expect(
        ResolvedExtensionSettingsSchema.safeParse(
          loaded,
        ).success,
      ).toBe(true);

      expect(
        await readStoredSettings(),
      ).toEqual(VALID_CUSTOM_SETTINGS);

      expect(loaded.updatedAt).toBe(
        VALID_CUSTOM_SETTINGS.updatedAt,
      );
    });

    it('preserves existing expanded settings while supplying missing compilation defaults', async () => {
      const partiallyExpanded = {
        ...VALID_CUSTOM_SETTINGS,

        defaultCompilationMode: 'raw',

        destinationLimitTokens: 16_000,

        reservedOutputTokens: 1_000,

        theme: 'system',

        redactSecrets: false,
      };

      await fakeBrowser.storage.local.set({
        [SETTINGS_STORAGE_KEY]:
          partiallyExpanded,
      });

      const loaded = await loadSettings();

      expect(loaded).toEqual({
        ...DEFAULT_COMPILATION_DEFAULTS,
        ...partiallyExpanded,
      });

      expect(
        await readStoredSettings(),
      ).toEqual(partiallyExpanded);

      // A successful update persists the
      // complete normalized representation.
      const updated = await saveSettings({
        includeEvidenceMarkers: true,
      });

      expect(updated).toEqual({
        ...loaded,

        includeEvidenceMarkers: true,

        updatedAt: updated.updatedAt,
      });

      expect(
        await readStoredSettings(),
      ).toEqual(updated);
    });

    it('returns detached default settings without creating a storage record', async () => {
      const first = await loadSettings();

      first.theme = 'light';
      first.redactSecrets = false;
      first.destinationLimitTokens = 8_000;

      const second = await loadSettings();

      expect(second).toEqual(DEFAULT_SETTINGS);

      expect(second).not.toBe(first);

      expect(second.theme).toBe('dark');

      expect(second.redactSecrets).toBe(true);

      expect(
        await readStoredSettings(),
      ).toBeUndefined();
    });
  });

  describe('Expanded configuration persistence', () => {
    it('persists and reloads every configurable application setting', async () => {
      const updated = await saveSettings(
        CUSTOM_CONFIGURATION,
      );

      expect(updated).toEqual({
        ...DEFAULT_SETTINGS,
        ...CUSTOM_CONFIGURATION,
        updatedAt: updated.updatedAt,
      });

      expect(updated.updatedAt).not.toBeNull();

      expect(
        ResolvedExtensionSettingsSchema.safeParse(
          updated,
        ).success,
      ).toBe(true);

      expect(
        await readStoredSettings(),
      ).toEqual(updated);

      expect(
        await loadSettings(),
      ).toEqual(updated);
    });

    it('preserves unspecified settings and treats undefined updates as omitted', async () => {
      const original = await saveSettings(
        CUSTOM_CONFIGURATION,
      );

      const updated = await saveSettings({
        theme: 'system',

        outputFormat: undefined,

        destinationLimitTokens: undefined,

        redactSecrets: undefined,
      });

      expect(updated).toEqual({
        ...original,

        theme: 'system',

        updatedAt: updated.updatedAt,
      });

      expect(
        await loadSettings(),
      ).toEqual(updated);
    });

    it('preserves explicit false values and zero token allowances', async () => {
      const updated = await saveSettings({
        destinationLimitTokens: 1,

        reservedOutputTokens: 0,

        overheadAllowanceTokens: 0,

        includeEvidenceMarkers: false,

        strictPrivacyMode: false,

        confirmBeforeOverwrite: false,

        redactSecrets: false,

        excludeBehavioralContext: false,
      });

      expect(updated).toMatchObject({
        destinationLimitTokens: 1,

        reservedOutputTokens: 0,

        overheadAllowanceTokens: 0,

        includeEvidenceMarkers: false,

        strictPrivacyMode: false,

        confirmBeforeOverwrite: false,

        redactSecrets: false,

        excludeBehavioralContext: false,
      });

      expect(
        await loadSettings(),
      ).toEqual(updated);
    });

    it('keeps strict privacy mode and secret redaction settings independent in storage', async () => {
      const first = await saveSettings({
        strictPrivacyMode: false,
      });

      expect(first.strictPrivacyMode).toBe(false);
      expect(first.redactSecrets).toBe(true);

      const second = await saveSettings({
        redactSecrets: false,
      });

      expect(second.strictPrivacyMode).toBe(false);
      expect(second.redactSecrets).toBe(false);

      const third = await saveSettings({
        strictPrivacyMode: true,
      });

      expect(third.strictPrivacyMode).toBe(true);
      expect(third.redactSecrets).toBe(false);

      expect(
        await loadSettings(),
      ).toEqual(third);
    });
  });

  describe('Settings validation and write protection', () => {
    it('rejects invalid numeric token settings without changing persisted data', async () => {
      const original = await saveSettings(
        CUSTOM_CONFIGURATION,
      );

      const invalidUpdates: PartialExtensionSettings[] = [
        { destinationLimitTokens: 0 },

        { destinationLimitTokens: -1 },

        { destinationLimitTokens: 1.5 },

        { destinationLimitTokens: Number.NaN },

        { destinationLimitTokens: Number.POSITIVE_INFINITY },

        { destinationLimitTokens: Number.MAX_SAFE_INTEGER + 1 },

        { reservedOutputTokens: -1 },

        { reservedOutputTokens: 0.5 },

        { reservedOutputTokens: Number.NaN },

        { reservedOutputTokens: Number.POSITIVE_INFINITY },

        { reservedOutputTokens: Number.MAX_SAFE_INTEGER + 1 },

        { overheadAllowanceTokens: -1 },

        { overheadAllowanceTokens: 1.5 },

        { overheadAllowanceTokens: Number.NaN },

        { overheadAllowanceTokens: Number.POSITIVE_INFINITY },

        { overheadAllowanceTokens: Number.MAX_SAFE_INTEGER + 1 },
      ];

      const writeSpy = vi.spyOn(
        browser.storage.local,
        'set',
      );

      for (const update of invalidUpdates) {
        await expect(
          saveSettings(update),
        ).rejects.toThrow(
          'Invalid settings update payload.',
        );
      }

      expect(writeSpy).not.toHaveBeenCalled();

      expect(
        await readStoredSettings(),
      ).toEqual(original);
    });

    it('rejects unsupported configuration values and protected runtime update fields', () => {
      const invalidPayloads: unknown[] = [
        { outputFormat: 'xml' },

        { defaultCompilationMode: 'custom' },

        { defaultCompilationMode: 'unknown' },

        { theme: 'unsupported' },

        { redactSecrets: 'false' },

        { excludeBehavioralContext: 1 },

        { destinationLimitTokens: '32000' },

        { reservedOutputTokens: null },

        { schemaVersion: 2 },

        { updatedAt: '2026-12-01T00:00:00.000Z' },

        { unsupportedField: true },
      ];

      for (const payload of invalidPayloads) {
        expect(
          PartialExtensionSettingsSchema.safeParse(
            payload,
          ).success,
        ).toBe(false);

        expect(
          RuntimeRequestSchema.safeParse({
            type: 'UPDATE_SETTINGS',
            payload,
          }).success,
        ).toBe(false);
      }
    });

    it('rejects an impossible complete token budget before storage access', async () => {
      const original = await saveSettings(
        CUSTOM_CONFIGURATION,
      );

      const readSpy = vi.spyOn(
        browser.storage.local,
        'get',
      );

      const writeSpy = vi.spyOn(
        browser.storage.local,
        'set',
      );

      await expect(
        saveSettings({
          destinationLimitTokens: 1_000,

          reservedOutputTokens: 800,

          overheadAllowanceTokens: 200,
        }),
      ).rejects.toThrow(
        'Invalid settings update payload.',
      );

      expect(readSpy).not.toHaveBeenCalled();
      expect(writeSpy).not.toHaveBeenCalled();

      readSpy.mockRestore();

      expect(
        await readStoredSettings(),
      ).toEqual(original);
    });

    it('validates partial budget updates against the complete persisted configuration', async () => {
      const original = await saveSettings({
        destinationLimitTokens: 10_000,

        reservedOutputTokens: 2_000,

        overheadAllowanceTokens: 500,
      });

      const writeSpy = vi.spyOn(
        browser.storage.local,
        'set',
      );

      const invalidUpdates: PartialExtensionSettings[] = [
        { destinationLimitTokens: 2_500 },

        { reservedOutputTokens: 9_500 },

        { overheadAllowanceTokens: 8_000 },
      ];

      for (const update of invalidUpdates) {
        // Individual partial fields are valid,
        // but their merged budget is impossible.
        expect(
          PartialExtensionSettingsSchema.safeParse(
            update,
          ).success,
        ).toBe(true);

        await expect(
          saveSettings(update),
        ).rejects.toThrow(
          'Merged settings failed schema validation.',
        );
      }

      expect(writeSpy).not.toHaveBeenCalled();

      expect(
        await readStoredSettings(),
      ).toEqual(original);

      // A coordinated update can change
      // all three budget fields safely.
      const valid = await saveSettings({
        destinationLimitTokens: 1_000,

        reservedOutputTokens: 100,

        overheadAllowanceTokens: 50,
      });

      expect(valid).toMatchObject({
        destinationLimitTokens: 1_000,

        reservedOutputTokens: 100,

        overheadAllowanceTokens: 50,
      });

      expect(
        await readStoredSettings(),
      ).toEqual(valid);
    });

    it('rejects corrupted expanded settings instead of silently substituting defaults', async () => {
      const invalidRecords = [
        {
          ...DEFAULT_SETTINGS,
          destinationLimitTokens: -1,
        },
        {
          ...DEFAULT_SETTINGS,
          reservedOutputTokens: 0.5,
        },
        {
          ...DEFAULT_SETTINGS,
          destinationLimitTokens: 100,
          reservedOutputTokens: 90,
          overheadAllowanceTokens: 10,
        },
        {
          ...DEFAULT_SETTINGS,
          theme: 'invalid-theme',
        },
        {
          ...DEFAULT_SETTINGS,
          defaultCompilationMode: 'custom',
        },
        {
          ...DEFAULT_SETTINGS,
          redactSecrets: null,
        },
      ];

      for (const record of invalidRecords) {
        await fakeBrowser.storage.local.set({
          [SETTINGS_STORAGE_KEY]: record,
        });

        await expect(
          loadSettings(),
        ).rejects.toThrow(
          'Stored ContextOS settings failed schema validation.',
        );

        expect(
          await readStoredSettings(),
        ).toEqual(record);
      }
    });
  });

  describe('Complete reset behavior', () => {
    it('restores all original and expanded configuration defaults', async () => {
      await saveSettings(CUSTOM_CONFIGURATION);

      const reset = await resetSettings();

      expect(reset).toEqual({
        ...DEFAULT_SETTINGS,
        updatedAt: reset.updatedAt,
      });

      expect(reset.updatedAt).not.toBeNull();

      expect(
        await loadSettings(),
      ).toEqual(reset);

      expect(
        await readStoredSettings(),
      ).toEqual(reset);
    });

    it('recovers corrupted settings through reset without reading the previous record', async () => {
      await fakeBrowser.storage.local.set({
        [SETTINGS_STORAGE_KEY]:
          CORRUPTED_SETTINGS_RECORD,
      });

      const readSpy = vi.spyOn(
        browser.storage.local,
        'get',
      );

      const reset = await resetSettings();

      expect(readSpy).not.toHaveBeenCalled();

      expect(reset).toEqual({
        ...DEFAULT_SETTINGS,
        updatedAt: reset.updatedAt,
      });

      readSpy.mockRestore();

      expect(
        await loadSettings(),
      ).toEqual(reset);
    });
  });

  describe('Concurrent settings mutations', () => {
    it('serializes concurrent updates without losing unrelated settings changes', async () => {
      const first = saveSettings({
        outputFormat: 'plain-text',
      });

      const second = saveSettings({
        theme: 'light',
      });

      const third = saveSettings({
        redactSecrets: false,
      });

      const [firstResult, secondResult, thirdResult] =
        await Promise.all([
          first,
          second,
          third,
        ]);

      expect(firstResult).toMatchObject({
        outputFormat: 'plain-text',
        theme: 'dark',
        redactSecrets: true,
      });

      expect(secondResult).toMatchObject({
        outputFormat: 'plain-text',
        theme: 'light',
        redactSecrets: true,
      });

      expect(thirdResult).toMatchObject({
        outputFormat: 'plain-text',
        theme: 'light',
        redactSecrets: false,
      });

      expect(
        await loadSettings(),
      ).toEqual(thirdResult);
    });

    it('preserves invocation order when updates and reset operations overlap', async () => {
      const first = saveSettings({
        outputFormat: 'plain-text',
        redactSecrets: false,
      });

      const reset = resetSettings();

      const last = saveSettings({
        theme: 'light',
      });

      const [
        firstResult,
        resetResult,
        lastResult,
      ] = await Promise.all([
        first,
        reset,
        last,
      ]);

      expect(firstResult).toMatchObject({
        outputFormat: 'plain-text',
        redactSecrets: false,
      });

      expect(resetResult).toEqual({
        ...DEFAULT_SETTINGS,
        updatedAt: resetResult.updatedAt,
      });

      expect(lastResult).toEqual({
        ...DEFAULT_SETTINGS,

        theme: 'light',

        updatedAt: lastResult.updatedAt,
      });

      expect(
        await readStoredSettings(),
      ).toEqual(lastResult);
    });
  });

  describe('Storage failures and mutation queue recovery', () => {
    it('recovers the mutation queue after a failed storage write', async () => {
      const original = await saveSettings({
        outputFormat: 'plain-text',
      });

      const privateError = new Error(
        'synthetic-private-storage-detail',
      );

      const writeSpy = vi.spyOn(
        browser.storage.local,
        'set',
      ).mockRejectedValueOnce(
        privateError,
      );

      await expect(
        saveSettings({
          redactSecrets: false,
        }),
      ).rejects.toMatchObject({
        name: 'SettingsStorageError',

        message:
          'Failed to write ContextOS settings to local storage.',

        causeDetail: privateError,
      });

      expect(
        await readStoredSettings(),
      ).toEqual(original);

      const recovered = await saveSettings({
        theme: 'light',
      });

      expect(recovered).toMatchObject({
        outputFormat: 'plain-text',
        redactSecrets: true,
        theme: 'light',
      });

      expect(writeSpy).toHaveBeenCalledTimes(2);

      expect(
        await readStoredSettings(),
      ).toEqual(recovered);
    });

    it('reports a safe storage read failure and allows subsequent reads', async () => {
      const original = await saveSettings(
        CUSTOM_CONFIGURATION,
      );

      const privateError = new Error(
        'synthetic-private-read-detail',
      );

      vi.spyOn(
        browser.storage.local,
        'get',
      ).mockRejectedValueOnce(
        privateError,
      );

      await expect(
        loadSettings(),
      ).rejects.toMatchObject({
        name: 'SettingsStorageError',

        message:
          'Failed to read ContextOS settings from local storage.',

        causeDetail: privateError,
      });

      expect(
        await loadSettings(),
      ).toEqual(original);
    });

    it('recovers the mutation queue after a failed reset without losing stored settings', async () => {
      const original = await saveSettings(
        CUSTOM_CONFIGURATION,
      );

      const privateError = new Error(
        'synthetic-private-reset-detail',
      );

      vi.spyOn(
        browser.storage.local,
        'set',
      ).mockRejectedValueOnce(
        privateError,
      );

      await expect(
        resetSettings(),
      ).rejects.toMatchObject({
        name: 'SettingsStorageError',

        message:
          'Failed to reset ContextOS settings in local storage.',

        causeDetail: privateError,
      });

      expect(
        await readStoredSettings(),
      ).toEqual(original);

      const reset = await resetSettings();

      expect(reset).toEqual({
        ...DEFAULT_SETTINGS,
        updatedAt: reset.updatedAt,
      });

      expect(
        await loadSettings(),
      ).toEqual(reset);
    });
  });
});
