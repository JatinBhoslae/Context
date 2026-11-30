import { browser } from 'wxt/browser';
import { ExtensionSettingsSchema, PartialExtensionSettingsSchema } from '../schemas/extension';
import type { ExtensionSettings, PartialExtensionSettings } from '../types/extension';

export const SETTINGS_STORAGE_KEY = 'contextos.settings.v1';

export const DEFAULT_SETTINGS: ExtensionSettings = {
  schemaVersion: 1,
  outputFormat: 'markdown',
  includeEvidenceMarkers: true,
  strictPrivacyMode: true,
  confirmBeforeOverwrite: true,
  updatedAt: null,
};

export class SettingsStorageError extends Error {
  public readonly causeDetail: unknown;

  constructor(message: string, causeDetail?: unknown) {
    super(message);
    this.name = 'SettingsStorageError';
    this.causeDetail = causeDetail;
  }
}

export async function loadSettings(): Promise<ExtensionSettings> {
  let rawRecord: Record<string, unknown>;
  try {
    rawRecord = await browser.storage.local.get(SETTINGS_STORAGE_KEY);
  } catch (error) {
    throw new SettingsStorageError('Failed to read ContextOS settings from local storage.', error);
  }

  const rawSettings = rawRecord[SETTINGS_STORAGE_KEY];
  if (rawSettings === undefined) {
    return { ...DEFAULT_SETTINGS };
  }

  const parsed = ExtensionSettingsSchema.safeParse(rawSettings);
  if (!parsed.success) {
    throw new SettingsStorageError(
      'Stored ContextOS settings failed schema validation.',
      parsed.error,
    );
  }

  return parsed.data;
}

export async function saveSettings(partial: PartialExtensionSettings): Promise<ExtensionSettings> {
  const parsedPartial = PartialExtensionSettingsSchema.safeParse(partial);
  if (!parsedPartial.success) {
    throw new SettingsStorageError('Invalid settings update payload.', parsedPartial.error);
  }

  const current = await loadSettings();
  const next: ExtensionSettings = {
    schemaVersion: 1,
    outputFormat: parsedPartial.data.outputFormat ?? current.outputFormat,
    includeEvidenceMarkers:
      parsedPartial.data.includeEvidenceMarkers ?? current.includeEvidenceMarkers,
    strictPrivacyMode: parsedPartial.data.strictPrivacyMode ?? current.strictPrivacyMode,
    confirmBeforeOverwrite:
      parsedPartial.data.confirmBeforeOverwrite ?? current.confirmBeforeOverwrite,
    updatedAt: new Date().toISOString(),
  };

  const validated = ExtensionSettingsSchema.safeParse(next);
  if (!validated.success) {
    throw new SettingsStorageError('Merged settings failed schema validation.', validated.error);
  }

  try {
    await browser.storage.local.set({ [SETTINGS_STORAGE_KEY]: validated.data });
  } catch (error) {
    throw new SettingsStorageError('Failed to write ContextOS settings to local storage.', error);
  }

  return validated.data;
}

export async function resetSettings(): Promise<ExtensionSettings> {
  const fresh: ExtensionSettings = {
    ...DEFAULT_SETTINGS,
    updatedAt: new Date().toISOString(),
  };

  try {
    await browser.storage.local.set({ [SETTINGS_STORAGE_KEY]: fresh });
  } catch (error) {
    throw new SettingsStorageError('Failed to reset ContextOS settings in local storage.', error);
  }

  return fresh;
}
