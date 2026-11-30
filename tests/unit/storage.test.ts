import { describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  resetSettings,
  saveSettings,
  SETTINGS_STORAGE_KEY,
  SettingsStorageError,
} from '../../utils/storage';
import { CORRUPTED_SETTINGS_RECORD } from '../fixtures/settingsFixture';

describe('Local settings storage', () => {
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
    await saveSettings({ outputFormat: 'plain-text', strictPrivacyMode: false });
    const reset = await resetSettings();

    expect(reset.outputFormat).toBe('markdown');
    expect(reset.strictPrivacyMode).toBe(true);
    expect(reset.updatedAt).not.toBeNull();
  });

  it('throws SettingsStorageError if persisted settings fail schema validation', async () => {
    await fakeBrowser.storage.local.set({
      [SETTINGS_STORAGE_KEY]: CORRUPTED_SETTINGS_RECORD,
    });

    await expect(loadSettings()).rejects.toBeInstanceOf(SettingsStorageError);
  });
});
