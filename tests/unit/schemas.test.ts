import { describe, expect, it } from 'vitest';
import {
  ExtensionSettingsSchema,
  PartialExtensionSettingsSchema,
  RuntimeRequestSchema,
  RuntimeResponseSchema,
} from '../../schemas/extension';
import { CORRUPTED_SETTINGS_RECORD, VALID_CUSTOM_SETTINGS } from '../fixtures/settingsFixture';

describe('Extension Zod schemas', () => {
  it('accepts valid settings', () => {
    const parsed = ExtensionSettingsSchema.safeParse(VALID_CUSTOM_SETTINGS);
    expect(parsed.success).toBe(true);
  });

  it('rejects corrupted settings', () => {
    const parsed = ExtensionSettingsSchema.safeParse(CORRUPTED_SETTINGS_RECORD);
    expect(parsed.success).toBe(false);
  });

  it('rejects unknown keys on partial settings updates', () => {
    const parsed = PartialExtensionSettingsSchema.safeParse({
      outputFormat: 'markdown',
      unexpectedFlag: true,
    });
    expect(parsed.success).toBe(false);
  });

  it('validates discriminated runtime requests and responses', () => {
    expect(
      RuntimeRequestSchema.safeParse({
        type: 'UPDATE_SETTINGS',
        payload: { strictPrivacyMode: true },
      }).success,
    ).toBe(true);

    expect(RuntimeRequestSchema.safeParse({ type: 'UNKNOWN_COMMAND' }).success).toBe(false);

    expect(
      RuntimeResponseSchema.safeParse({
        ok: true,
        type: 'SETTINGS',
        data: VALID_CUSTOM_SETTINGS,
      }).success,
    ).toBe(true);

    expect(
      RuntimeResponseSchema.safeParse({
        ok: false,
        error: { code: 'INVALID_REQUEST', message: 'Bad request' },
      }).success,
    ).toBe(true);
  });
});
