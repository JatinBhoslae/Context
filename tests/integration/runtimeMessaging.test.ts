
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { browser } from 'wxt/browser';

import {
  fakeBrowser,
} from 'wxt/testing/fake-browser';

import {
  isTrustedRuntimeSender,
  registerRuntimeMessageListener,
} from '../../utils/backgroundHandler';

import {
  sendRuntimeMessage,
} from '../../utils/messaging';

import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
} from '../../utils/storage';

import * as storage from '../../utils/storage';

import {
  RuntimeResponseSchema,
} from '../../schemas/extension';

import {
  CORRUPTED_SETTINGS_RECORD,
} from '../fixtures/settingsFixture';

type RuntimeListener = Parameters<
  typeof browser.runtime.onMessage.addListener
>[0];

type RuntimeSender = Parameters<
  RuntimeListener
>[1];

const EXTENSION_ID =
  'abcdefghijklmnopabcdefghijklmnop';

const EXTENSION_ORIGIN =
  `chrome-extension://${EXTENSION_ID}`;

const UNAUTHORIZED_RESPONSE = {
  ok: false,

  error: {
    code: 'INVALID_REQUEST',

    message:
      'Runtime request rejected: unauthorized sender.',
  },
};

const INVALID_REQUEST_RESPONSE = {
  ok: false,

  error: {
    code: 'INVALID_REQUEST',

    message:
      'Incoming runtime request failed schema validation.',
  },
};

const SYNTHETIC_SECRET =
  'synthetic-private-detail-demo12345';

let registeredListener:
  RuntimeListener | undefined;

const restoreProperties:
  Array<() => void> = [];

/**
 * Replaces browser properties even when
 * the test environment does not provide
 * the corresponding API.
 *
 * Original descriptors are restored after
 * every test.
 */
function replaceBrowserProperty(
  target: object,
  property: string,
  value: unknown,
): void {
  const originalDescriptor =
    Object.getOwnPropertyDescriptor(
      target,
      property,
    );

  Object.defineProperty(
    target,
    property,
    {
      configurable: true,
      writable: true,
      value,
    },
  );

  restoreProperties.push(() => {
    if (originalDescriptor) {
      Object.defineProperty(
        target,
        property,
        originalDescriptor,
      );
    } else {
      Reflect.deleteProperty(
        target,
        property,
      );
    }
  });
}

/**
 * Simulates browser-provided metadata
 * for a legitimate extension page.
 */
function trustedSender(
  path = '/options.html',
): RuntimeSender {
  return {
    id: EXTENSION_ID,

    url:
      `${EXTENSION_ORIGIN}${path}`,

    origin: EXTENSION_ORIGIN,
  };
}

/**
 * Dispatches a message through the actual
 * registered production runtime listener.
 *
 * Supports both synchronous rejection
 * and asynchronous authorized responses.
 */
function dispatchRuntimeMessage(
  message: unknown,
  sender: RuntimeSender,
): Promise<unknown> {
  return new Promise<unknown>(
    (resolve, reject) => {
      const listener = registeredListener;

      if (!listener) {
        reject(
          new Error(
            'Runtime listener was not registered.',
          ),
        );

        return;
      }

      const invokeListener: (
        ...args: Parameters<RuntimeListener>
      ) => unknown = listener;

      const respond = vi.fn(
        (response: unknown) => {
          resolve(response);
        },
      );

      const keepChannelOpen = invokeListener(
        message,
        sender,
        respond,
      );

      if (
        keepChannelOpen !== true &&
        respond.mock.calls.length === 0
      ) {
        reject(
          new Error(
            'Runtime listener closed the channel without responding.',
          ),
        );
      }
    },
  );
}

/**
 * Installs a deterministic runtime transport.
 *
 * Only browser sender metadata and message
 * delivery are simulated.
 *
 * Authorization, request validation,
 * response validation and settings storage
 * use the real application implementations.
 */
function installRuntimeTransport() {
  replaceBrowserProperty(
    browser.runtime,
    'id',
    EXTENSION_ID,
  );

  replaceBrowserProperty(
    browser.runtime,
    'getURL',
    (path: string) =>
      new URL(
        path,
        `${EXTENSION_ORIGIN}/`,
      ).href,
  );

  replaceBrowserProperty(
    browser.runtime.onMessage,
    'addListener',
    (listener: RuntimeListener) => {
      registeredListener = listener;
    },
  );

  replaceBrowserProperty(
    browser.runtime,
    'sendMessage',
    vi.fn(
      (message: unknown) =>
        dispatchRuntimeMessage(
          message,
          trustedSender(),
        ),
    ),
  );

  registerRuntimeMessageListener();
}

/**
 * Asserts that unauthorized messages are
 * rejected without disclosing their contents.
 */
async function expectUnauthorized(
  message: unknown,
  sender: RuntimeSender,
) {
  const response =
    await dispatchRuntimeMessage(
      message,
      sender,
    );

  expect(response).toEqual(
    UNAUTHORIZED_RESPONSE,
  );

  expect(
    RuntimeResponseSchema.safeParse(
      response,
    ).success,
  ).toBe(true);

  expect(
    JSON.stringify(response),
  ).not.toContain(
    SYNTHETIC_SECRET,
  );
}

beforeEach(() => {
  registeredListener = undefined;

  installRuntimeTransport();
});

afterEach(() => {
  registeredListener = undefined;

  for (const restore of
    restoreProperties
      .splice(0)
      .reverse()) {
    restore();
  }

  vi.restoreAllMocks();
});

describe(
  'Runtime Messaging Integration and Security',
  () => {
    /**
     * Preserve the three existing
     * integration tests.
     */
    describe(
      'Existing Runtime Messaging Functionality',
      () => {
        it('returns honest Phase 1 status over typed runtime messaging', async () => {
          const response =
            await sendRuntimeMessage({
              type: 'GET_STATUS',
            });

          expect(response).toEqual({
            ok: true,

            type: 'STATUS',

            data: {
              extensionName:
                'ContextOS',

              version: '0.1.0',

              manifestVersion: 3,

              storageBackend:
                'chrome.storage.local',

              offlineReady: true,

              capturePipelineReady:
                true,
            },
          });
        });

        it('round-trips settings updates and resets through storage', async () => {
          const updateResponse =
            await sendRuntimeMessage({
              type: 'UPDATE_SETTINGS',

              payload: {
                outputFormat:
                  'plain-text',

                includeEvidenceMarkers:
                  false,
              },
            });

          expect(
            updateResponse,
          ).toMatchObject({
            ok: true,

            type: 'SETTINGS',

            data: {
              outputFormat:
                'plain-text',

              includeEvidenceMarkers:
                false,
            },
          });

          const fetchResponse =
            await sendRuntimeMessage({
              type: 'GET_SETTINGS',
            });

          expect(
            fetchResponse,
          ).toMatchObject({
            ok: true,

            type: 'SETTINGS',

            data: {
              outputFormat:
                'plain-text',

              includeEvidenceMarkers:
                false,
            },
          });

          const resetResponse =
            await sendRuntimeMessage({
              type: 'RESET_SETTINGS',
            });

          expect(
            resetResponse,
          ).toMatchObject({
            ok: true,

            type: 'SETTINGS',

            data: {
              outputFormat:
                'markdown',

              includeEvidenceMarkers:
                true,
            },
          });
        });

        it('returns explicit STORAGE_ERROR when persisted storage is corrupted', async () => {
          await fakeBrowser.storage.local.set({
            [SETTINGS_STORAGE_KEY]:
              CORRUPTED_SETTINGS_RECORD,
          });

          const response =
            await sendRuntimeMessage({
              type: 'GET_SETTINGS',
            });

          expect(response).toEqual({
            ok: false,

            error: {
              code: 'STORAGE_ERROR',

              message:
                'Stored ContextOS settings failed schema validation.',
            },
          });
        });
      },
    );

    describe(
      'Trusted Extension Sender Authorization',
      () => {
        it.each([
          '/popup.html',
          '/options.html',
          '/workspace.html',
        ])(
          'authorizes requests from trusted extension page %s',
          async (path) => {
            const sender =
              trustedSender(path);

            expect(
              isTrustedRuntimeSender(
                sender,
              ),
            ).toBe(true);

            const response =
              await dispatchRuntimeMessage(
                {
                  type: 'GET_SETTINGS',
                },
                sender,
              );

            expect(response).toMatchObject({
              ok: true,

              type: 'SETTINGS',

              data: {
                outputFormat:
                  'markdown',

                strictPrivacyMode:
                  true,
              },
            });

            expect(
              RuntimeResponseSchema.safeParse(
                response,
              ).success,
            ).toBe(true);
          },
        );

        it('accepts trusted sender metadata when optional origin is unavailable', async () => {
          const sender: RuntimeSender = {
            id: EXTENSION_ID,

            url:
              `${EXTENSION_ORIGIN}/options.html`,
          };

          expect(
            isTrustedRuntimeSender(
              sender,
            ),
          ).toBe(true);

          const response =
            await dispatchRuntimeMessage(
              {
                type: 'GET_STATUS',
              },
              sender,
            );

          expect(response).toMatchObject({
            ok: true,

            type: 'STATUS',
          });
        });

        it('rejects malformed non-object sender metadata', () => {
          const malformedSenders:
            unknown[] = [
              null,
              undefined,
              123,
              true,
              'invalid-sender',
              [],
            ];

          for (const sender of
            malformedSenders) {
            expect(
              isTrustedRuntimeSender(
                sender,
              ),
            ).toBe(false);
          }
        });
      },
    );

    describe(
      'Unauthorized Sender Rejection',
      () => {
        const unauthorizedSenders:
          Array<
            [string, RuntimeSender]
          > = [
            [
              'missing extension ID',
              {
                url:
                  `${EXTENSION_ORIGIN}/options.html`,
              },
            ],

            [
              'missing sender URL',
              {
                id: EXTENSION_ID,
              },
            ],

            [
              'foreign extension ID',
              {
                ...trustedSender(),

                id: 'unrelated-extension',
              },
            ],

            [
              'foreign extension host',
              {
                ...trustedSender(),

                url:
                  'chrome-extension://unrelated-extension/options.html',
              },
            ],

            [
              'ordinary webpage context',
              {
                ...trustedSender(),

                url:
                  'https://example.com/options.html',

                origin:
                  'https://example.com',
              },
            ],

            [
              'deceptive extension host prefix',
              {
                ...trustedSender(),

                url:
                  `chrome-extension://${EXTENSION_ID}.example.com/options.html`,
              },
            ],

            [
              'malformed sender URL',
              {
                ...trustedSender(),

                url:
                  'not-a-valid-url',
              },
            ],

            [
              'unlisted extension page',
              {
                ...trustedSender(),

                url:
                  `${EXTENSION_ORIGIN}/untrusted.html`,
              },
            ],

            [
              'opaque sender origin',
              {
                ...trustedSender(),

                origin: 'null',
              },
            ],

            [
              'conflicting sender origin',
              {
                ...trustedSender(),

                origin:
                  'https://example.com',
              },
            ],

            [
              'credential-bearing sender URL',
              {
                ...trustedSender(),

                url:
                  `chrome-extension://user:password@${EXTENSION_ID}/options.html`,
              },
            ],

            [
              'empty sender metadata',
              {},
            ],
          ];

        it.each(
          unauthorizedSenders,
        )(
          'rejects %s',
          async (_description, sender) => {
            expect(
              isTrustedRuntimeSender(
                sender,
              ),
            ).toBe(false);

            await expectUnauthorized(
              {
                type: 'GET_SETTINGS',
              },
              sender,
            );
          },
        );

        it('rejects unauthorized settings reads, updates and resets without accessing storage', async () => {
          const originalSettings = {
            ...DEFAULT_SETTINGS,

            outputFormat:
              'plain-text' as const,
          };

          await fakeBrowser.storage.local.set({
            [SETTINGS_STORAGE_KEY]:
              originalSettings,
          });

          const readSettings =
            vi.spyOn(
              storage,
              'loadSettings',
            );

          const writeSettings =
            vi.spyOn(
              storage,
              'saveSettings',
            );

          const resetSettings =
            vi.spyOn(
              storage,
              'resetSettings',
            );

          const sender: RuntimeSender = {
            id: EXTENSION_ID,

            url:
              'https://example.com/',

            origin:
              'https://example.com',
          };

          const requests: unknown[] = [
            {
              type: 'GET_SETTINGS',
            },
            {
              type: 'UPDATE_SETTINGS',

              payload: {
                strictPrivacyMode:
                  false,
              },
            },
            {
              type: 'RESET_SETTINGS',
            },
          ];

          for (const request of
            requests) {
            await expectUnauthorized(
              request,
              sender,
            );
          }

          expect(readSettings)
            .not.toHaveBeenCalled();

          expect(writeSettings)
            .not.toHaveBeenCalled();

          expect(resetSettings)
            .not.toHaveBeenCalled();

          const stored =
            await fakeBrowser.storage.local.get(
              SETTINGS_STORAGE_KEY,
            );

          expect(
            stored[SETTINGS_STORAGE_KEY],
          ).toEqual(originalSettings);
        });

        it('does not authorize forged sender identity embedded inside the request payload', async () => {
          const untrustedSender:
            RuntimeSender = {
            id: 'foreign-extension',

            url:
              'https://example.com/',
          };

          await expectUnauthorized(
            {
              type: 'UPDATE_SETTINGS',

              sender:
                trustedSender(),

              privateDetail:
                SYNTHETIC_SECRET,

              payload: {
                strictPrivacyMode:
                  false,
              },
            },
            untrustedSender,
          );

          const stored =
            await fakeBrowser.storage.local.get(
              SETTINGS_STORAGE_KEY,
            );

          expect(
            stored[SETTINGS_STORAGE_KEY],
          ).toBeUndefined();
        });
      },
    );

    describe(
      'Authorized Request Validation',
      () => {
        it('rejects malformed or unsupported request payloads before changing settings', async () => {
          const originalSettings = {
            ...DEFAULT_SETTINGS,
          };

          await fakeBrowser.storage.local.set({
            [SETTINGS_STORAGE_KEY]:
              originalSettings,
          });

          const malformedRequests:
            unknown[] = [
              null,

              undefined,

              'GET_SETTINGS',

              {},

              {
                type:
                  'UNSUPPORTED_COMMAND',
              },

              {
                type:
                  'UPDATE_SETTINGS',
              },

              {
                type:
                  'UPDATE_SETTINGS',

                payload: {
                  strictPrivacyMode:
                    'false',
                },
              },

              {
                type:
                  'UPDATE_SETTINGS',

                payload: {
                  outputFormat:
                    'unsupported-format',
                },
              },

              {
                type:
                  'UPDATE_SETTINGS',

                payload: {
                  unsupportedField:
                    SYNTHETIC_SECRET,
                },
              },
            ];

          for (const request of
            malformedRequests) {
            const response =
              await dispatchRuntimeMessage(
                request,
                trustedSender(),
              );

            expect(response).toEqual(
              INVALID_REQUEST_RESPONSE,
            );

            expect(
              JSON.stringify(response),
            ).not.toContain(
              SYNTHETIC_SECRET,
            );
          }

          const stored =
            await fakeBrowser.storage.local.get(
              SETTINGS_STORAGE_KEY,
            );

          expect(
            stored[SETTINGS_STORAGE_KEY],
          ).toEqual(originalSettings);
        });
      },
    );

    describe(
      'Sanitized Runtime Error Responses',
      () => {
        it('sanitizes unexpected exceptions instead of returning private error details', async () => {
          vi.spyOn(
            storage,
            'loadSettings',
          ).mockRejectedValueOnce(
            new Error(
              SYNTHETIC_SECRET,
            ),
          );

          const response =
            await sendRuntimeMessage({
              type: 'GET_SETTINGS',
            });

          expect(response).toEqual({
            ok: false,

            error: {
              code: 'UNKNOWN_ERROR',

              message:
                'Unexpected background error.',
            },
          });

          expect(
            JSON.stringify(response),
          ).not.toContain(
            SYNTHETIC_SECRET,
          );
        });

        it('sanitizes unrecognized storage error messages and nested private causes', async () => {
          vi.spyOn(
            storage,
            'loadSettings',
          ).mockRejectedValueOnce(
            new storage.SettingsStorageError(
              SYNTHETIC_SECRET,
              {
                privateDetail:
                  SYNTHETIC_SECRET,
              },
            ),
          );

          const response =
            await sendRuntimeMessage({
              type: 'GET_SETTINGS',
            });

          expect(response).toEqual({
            ok: false,

            error: {
              code: 'STORAGE_ERROR',

              message:
                'ContextOS storage operation failed.',
            },
          });

          expect(
            JSON.stringify(response),
          ).not.toContain(
            SYNTHETIC_SECRET,
          );

          expect(
            RuntimeResponseSchema.safeParse(
              response,
            ).success,
          ).toBe(true);
        });
      },
    );
  },
);

// Handoff claims must use the same real, authorized runtime listener as settings.
describe('Workspace handoff authorization and single consumption', () => {
  const prefix = 'contextos.handoff.';
  const token = '12345678-1234-4123-8123-123456789abc';
  const key = prefix + token;
  const source = { rawContent: 'User: handoff fixture', captureMethod: 'text-paste' };
  const request = { type: 'TAKE_WORKSPACE_SOURCE', token };

  async function seed(expiresAt = Date.now() + 60_000): Promise<void> {
    await browser.storage.session.set({ [key]: { source, expiresAt } });
  }

  it('allows only Workspace to redeem the token, then rejects replay', async () => {
    await seed();
    await expectUnauthorized(request, trustedSender('/popup.html'));
    await expectUnauthorized(request, trustedSender('/options.html'));
    await expectUnauthorized(request, { ...trustedSender('/workspace.html'), frameId: 1 });
    expect(await dispatchRuntimeMessage(request, trustedSender('/workspace.html'))).toEqual({ ok: true, type: 'WORKSPACE_SOURCE', data: source });
    expect(await dispatchRuntimeMessage(request, trustedSender('/workspace.html'))).toMatchObject({ ok: false, error: { code: 'UNAVAILABLE' } });
    expect((await browser.storage.session.get(key))[key]).toBeUndefined();
  });

  it('serializes overlapping redemption attempts so exactly one receives source', async () => {
    await seed();
    const results = await Promise.all([
      dispatchRuntimeMessage(request, trustedSender('/workspace.html')),
      dispatchRuntimeMessage(request, trustedSender('/workspace.html')),
    ]);
    const parsed = results.map((result) => RuntimeResponseSchema.parse(result));
    expect(parsed.filter((result) => result.ok && result.type === 'WORKSPACE_SOURCE')).toHaveLength(1);
    expect(parsed.filter((result) => !result.ok && result.error.code === 'UNAVAILABLE')).toHaveLength(1);
  });

  it('deletes expired or malformed records without returning their source', async () => {
    for (const record of [
      { source, expiresAt: Date.now() - 1 },
      { source, expiresAt: Date.now() + 600_000 },
      { source: { rawContent: 'SECRET_FIXTURE', captureMethod: 'authorized-dom' }, expiresAt: Date.now() + 60_000 },
      { source, expiresAt: 'bad-expiry' },
    ]) {
      await browser.storage.session.set({ [key]: record });
      const result = await dispatchRuntimeMessage(request, trustedSender('/workspace.html'));
      expect(result).toEqual({ ok: false, error: { code: 'UNAVAILABLE', message: 'Workspace handoff unavailable.' } });
      expect((await browser.storage.session.get(key))[key]).toBeUndefined();
    }
  });

  it('rejects malformed tokens and forged extra request fields without consuming a valid handoff', async () => {
    await seed();
    for (const invalid of [{ ...request, token: 'not-a-token' }, { ...request, source: { rawContent: 'forged' } }]) {
      expect(await dispatchRuntimeMessage(invalid, trustedSender('/workspace.html'))).toEqual(INVALID_REQUEST_RESPONSE);
    }
    expect(await dispatchRuntimeMessage(request, trustedSender('/workspace.html'))).toMatchObject({ ok: true, type: 'WORKSPACE_SOURCE' });
  });
});
