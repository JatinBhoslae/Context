import { claimHandoff } from './handoffStore';

import { browser } from 'wxt/browser';

import {
  RuntimeRequestSchema,
} from '../schemas/extension';

import type {
  ExtensionStatus,
  RuntimeResponse,
} from '../types/extension';

import {
  loadSettings,
  resetSettings,
  saveSettings,
  SettingsStorageError,
} from './storage';

/**
 * Only these internal extension pages
 * may access the runtime settings API.
 *
 * Ordinary webpages and content scripts
 * are not authorized.
 */
const TRUSTED_EXTENSION_PATHS =
  new Set([
    '/popup.html',
    '/options.html',
    '/workspace.html',
  ]);

/**
 * Only known, safe storage error messages
 * may be returned to the calling UI.
 *
 * Arbitrary exception details and nested
 * storage causes must remain private.
 */
const SAFE_STORAGE_ERROR_MESSAGES =
  new Set([
    'Failed to read ContextOS settings from local storage.',
    'Stored ContextOS settings failed schema validation.',
    'Invalid settings update payload.',
    'Merged settings failed schema validation.',
    'Failed to write ContextOS settings to local storage.',
    'Failed to reset ContextOS settings in local storage.',
  ]);

function readManifestVersion(): string {
  try {
    if (
      typeof browser.runtime.getManifest ===
      'function'
    ) {
      return browser.runtime
        .getManifest().version;
    }
  } catch {
    // Graceful fallback for test environments.
  }

  return '0.1.0';
}

/**
 * Verifies browser-provided sender metadata.
 *
 * Never use sender identity supplied inside
 * the request payload for authorization.
 *
 * Missing or malformed metadata fails closed.
 */
export function isTrustedRuntimeSender(
  sender: unknown,
): boolean {
  if (
    sender === null ||
    typeof sender !== 'object'
  ) {
    return false;
  }

  if (
    !('id' in sender) ||
    typeof sender.id !== 'string' ||
    sender.id.length === 0
  ) {
    return false;
  }

  if (
    !('url' in sender) ||
    typeof sender.url !== 'string' ||
    sender.url.length === 0
  ) {
    return false;
  }

  try {
    const extensionId =
      browser.runtime.id;

    if (
      typeof extensionId !== 'string' ||
      extensionId.length === 0 ||
      sender.id !== extensionId
    ) {
      return false;
    }

    const extensionUrl = new URL(
      browser.runtime.getURL(
        '/options.html',
      ),
    );

    const senderUrl =
      new URL(sender.url);

    // Reject ordinary web origins and
    // unsupported URL schemes.
    if (
      extensionUrl.protocol !==
      'chrome-extension:' &&
      extensionUrl.protocol !==
      'moz-extension:'
    ) {
      return false;
    }

    // Compare parsed URL components instead
    // of using insecure string-prefix checks.
    if (
      senderUrl.protocol !==
      extensionUrl.protocol ||
      senderUrl.host !==
      extensionUrl.host
    ) {
      return false;
    }

    if (
      senderUrl.username !== '' ||
      senderUrl.password !== ''
    ) {
      return false;
    }

    if (
      !TRUSTED_EXTENSION_PATHS.has(
        senderUrl.pathname,
      )
    ) {
      return false;
    }

    // When the browser provides an origin,
    // it must agree with the extension URL.
    // Explicit opaque origins are rejected.
    if (
      'origin' in sender &&
      sender.origin !== undefined
    ) {
      const expectedOrigin =
        `${extensionUrl.protocol}//${extensionUrl.host}`;

      if (
        typeof sender.origin !== 'string' ||
        sender.origin !== expectedOrigin
      ) {
        return false;
      }
    }

    return true;
  } catch {
    // Invalid URLs or unavailable runtime
    // identity must never authorize a request.
    return false;
  }
}

/**
 * Uses the existing runtime error schema.
 *
 * Do not include sender identifiers, URLs
 * or request contents in denial responses.
 */
function unauthorizedSenderResponse():
  RuntimeResponse {
  return {
    ok: false,

    error: {
      code: 'INVALID_REQUEST',

      message:
        'Runtime request rejected: unauthorized sender.',
    },
  };
}

/**
 * Sanitized fallback for unexpected errors.
 */
function unexpectedRuntimeError():
  RuntimeResponse {
  return {
    ok: false,

    error: {
      code: 'UNKNOWN_ERROR',

      message:
        'Unexpected background error.',
    },
  };
}

export function getExtensionStatus():
  ExtensionStatus {
  return {
    extensionName: 'ContextOS',

    version: readManifestVersion(),

    manifestVersion: 3,

    storageBackend:
      'chrome.storage.local',

    offlineReady: true,

    capturePipelineReady: true,
  };
}

/**
 * Internal request processor.
 *
 * Browser sender authorization is enforced
 * by registerRuntimeMessageListener before
 * invoking this function.
 */
export async function handleRuntimeMessage(
  rawMessage: unknown,
): Promise<RuntimeResponse> {
  try {
    const parsed =
      RuntimeRequestSchema.safeParse(
        rawMessage,
      );

    if (!parsed.success) {
      return {
        ok: false,

        error: {
          code: 'INVALID_REQUEST',

          message:
            'Incoming runtime request failed schema validation.',
        },
      };
    }

    const request = parsed.data;

    switch (request.type) {
      case 'GET_STATUS': {
        return {
          ok: true,

          type: 'STATUS',

          data: getExtensionStatus(),
        };
      }

      case 'GET_SETTINGS': {
        const settings =
          await loadSettings();

        return {
          ok: true,

          type: 'SETTINGS',

          data: settings,
        };
      }

      case 'UPDATE_SETTINGS': {
        const updated =
          await saveSettings(
            request.payload,
          );

        return {
          ok: true,

          type: 'SETTINGS',

          data: updated,
        };
      }

      case 'TAKE_WORKSPACE_SOURCE': {
        try {
          const source = await claimHandoff(request.token);
          return { ok: true, type: 'WORKSPACE_SOURCE', data: source };
        } catch {
          return { ok: false, error: { code: 'UNAVAILABLE', message: 'Workspace handoff unavailable.' } };
        }
      }
      case 'RESET_SETTINGS': {
        const reset =
          await resetSettings();

        return {
          ok: true,

          type: 'SETTINGS',

          data: reset,
        };
      }
    }
  } catch (error) {
    if (
      error instanceof SettingsStorageError
    ) {
      return {
        ok: false,

        error: {
          code: 'STORAGE_ERROR',

          message:
            SAFE_STORAGE_ERROR_MESSAGES.has(
              error.message,
            )
              ? error.message
              : 'ContextOS storage operation failed.',
        },
      };
    }

    // Never return arbitrary exception
    // messages or stack traces.
    return unexpectedRuntimeError();
  }
}

/**
 * Registers the runtime security boundary.
 *
 * Sender authorization runs before request
 * parsing or any access to local settings.
 */
export function registerRuntimeMessageListener():
  void {
  browser.runtime.onMessage.addListener(
    (
      message: unknown,
      sender,
      sendResponse,
    ) => {
      if (
        !isTrustedRuntimeSender(sender)
      ) {
        sendResponse(
          unauthorizedSenderResponse(),
        );

        // Response was sent synchronously.
        return false;
      }

      // A handoff token is not a general-purpose settings credential.
      // Only the top-level trusted Workspace page may redeem one.
      if (typeof message === 'object' && message !== null &&
        'type' in message && message.type === 'TAKE_WORKSPACE_SOURCE' &&
        (sender.url === undefined || new URL(sender.url).pathname !== '/workspace.html' ||
          (sender.frameId !== undefined && sender.frameId !== 0))) {
        sendResponse(unauthorizedSenderResponse());
        return false;
      }

      void handleRuntimeMessage(message)
        .then(
          (response) => {
            sendResponse(response);
          },

          () => {
            sendResponse(
              unexpectedRuntimeError(),
            );
          },
        );

      // Keep the message channel open
      // for asynchronous settings operations.
      return true;
    },
  );
}
