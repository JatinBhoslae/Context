import type { ExtensionSettings } from '../../types/extension';

export const VALID_CUSTOM_SETTINGS: ExtensionSettings = {
  schemaVersion: 1,
  outputFormat: 'plain-text',
  includeEvidenceMarkers: false,
  strictPrivacyMode: true,
  confirmBeforeOverwrite: false,
  updatedAt: '2026-11-29T00:00:00.000Z',
};

export const CORRUPTED_SETTINGS_RECORD = {
  schemaVersion: 99,
  outputFormat: 'xml',
  includeEvidenceMarkers: 'yes',
};
