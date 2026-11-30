import { browser } from 'wxt/browser';
import { RuntimeRequestSchema } from '../schemas/extension';
import type { ExtensionStatus, RuntimeResponse } from '../types/extension';
import { loadSettings, resetSettings, saveSettings, SettingsStorageError } from './storage';

function readManifestVersion(): string {
  try {
    if (typeof browser.runtime.getManifest === 'function') {
      return browser.runtime.getManifest().version;
    }
  } catch {
    // Graceful fallback when running under test doubles that do not implement getManifest.
  }
  return '0.1.0';
}

export function getExtensionStatus(): ExtensionStatus {
  return {
    extensionName: 'ContextOS',
    version: readManifestVersion(),
    manifestVersion: 3,
    storageBackend: 'chrome.storage.local',
    offlineReady: true,
    capturePipelineReady: true,
  };
}

export async function handleRuntimeMessage(rawMessage: unknown): Promise<RuntimeResponse> {
  const parsed = RuntimeRequestSchema.safeParse(rawMessage);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: 'INVALID_REQUEST',
        message: 'Incoming runtime request failed schema validation.',
      },
    };
  }

  const request = parsed.data;

  try {
    switch (request.type) {
      case 'GET_STATUS': {
        return {
          ok: true,
          type: 'STATUS',
          data: getExtensionStatus(),
        };
      }
      case 'GET_SETTINGS': {
        const settings = await loadSettings();
        return {
          ok: true,
          type: 'SETTINGS',
          data: settings,
        };
      }
      case 'UPDATE_SETTINGS': {
        const updated = await saveSettings(request.payload);
        return {
          ok: true,
          type: 'SETTINGS',
          data: updated,
        };
      }
      case 'RESET_SETTINGS': {
        const reset = await resetSettings();
        return {
          ok: true,
          type: 'SETTINGS',
          data: reset,
        };
      }
    }
  } catch (error) {
    if (error instanceof SettingsStorageError) {
      return {
        ok: false,
        error: {
          code: 'STORAGE_ERROR',
          message: error.message,
        },
      };
    }

    return {
      ok: false,
      error: {
        code: 'UNKNOWN_ERROR',
        message: error instanceof Error ? error.message : 'Unexpected background error.',
      },
    };
  }
}

export function registerRuntimeMessageListener(): void {
  browser.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
    void handleRuntimeMessage(message).then(sendResponse);
    return true;
  });
}
