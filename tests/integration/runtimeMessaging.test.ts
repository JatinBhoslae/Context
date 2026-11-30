import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { registerRuntimeMessageListener } from '../../utils/backgroundHandler';
import { sendRuntimeMessage } from '../../utils/messaging';
import { SETTINGS_STORAGE_KEY } from '../../utils/storage';
import { CORRUPTED_SETTINGS_RECORD } from '../fixtures/settingsFixture';

describe('Runtime messaging integration', () => {
  beforeEach(() => {
    registerRuntimeMessageListener();
  });

  it('returns honest Phase 1 status over typed runtime messaging', async () => {
    const response = await sendRuntimeMessage({ type: 'GET_STATUS' });

    expect(response.ok).toBe(true);
    if (response.ok && response.type === 'STATUS') {
      expect(response.data).toEqual({
        extensionName: 'ContextOS',
        version: '0.1.0',
        manifestVersion: 3,
        storageBackend: 'chrome.storage.local',
        offlineReady: true,
        capturePipelineReady: true,
      });
    }
  });

  it('round-trips settings updates and resets through storage', async () => {
    const updateResponse = await sendRuntimeMessage({
      type: 'UPDATE_SETTINGS',
      payload: {
        outputFormat: 'plain-text',
        includeEvidenceMarkers: false,
      },
    });

    expect(updateResponse.ok).toBe(true);
    if (updateResponse.ok && updateResponse.type === 'SETTINGS') {
      expect(updateResponse.data.outputFormat).toBe('plain-text');
      expect(updateResponse.data.includeEvidenceMarkers).toBe(false);
    }

    const fetchResponse = await sendRuntimeMessage({ type: 'GET_SETTINGS' });
    expect(fetchResponse.ok).toBe(true);
    if (fetchResponse.ok && fetchResponse.type === 'SETTINGS') {
      expect(fetchResponse.data.outputFormat).toBe('plain-text');
    }

    const resetResponse = await sendRuntimeMessage({ type: 'RESET_SETTINGS' });
    expect(resetResponse.ok).toBe(true);
    if (resetResponse.ok && resetResponse.type === 'SETTINGS') {
      expect(resetResponse.data.outputFormat).toBe('markdown');
      expect(resetResponse.data.includeEvidenceMarkers).toBe(true);
    }
  });

  it('returns explicit STORAGE_ERROR when persisted storage is corrupted', async () => {
    await fakeBrowser.storage.local.set({
      [SETTINGS_STORAGE_KEY]: CORRUPTED_SETTINGS_RECORD,
    });

    const response = await sendRuntimeMessage({ type: 'GET_SETTINGS' });
    expect(response).toEqual({
      ok: false,
      error: {
        code: 'STORAGE_ERROR',
        message: 'Stored ContextOS settings failed schema validation.',
      },
    });
  });
});
