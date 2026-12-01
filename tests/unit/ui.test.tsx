import * as settingsUtility from '../../utils/compilationSettings';
import { DEFAULT_SETTINGS } from '../../utils/storage';

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import OptionsApp from '../../entrypoints/options/App';

import {
  App as PopupApp,
} from '../../entrypoints/popup/App';

import * as pipeline from '../../core/compiler/pipelineOrchestrator';

import type {
  PipelineExecutionResult,
} from '../../core/compiler/pipelineOrchestrator';

beforeEach(() => {
  vi.spyOn(settingsUtility, 'loadCompilationSettings').mockResolvedValue({ ...DEFAULT_SETTINGS });
});

const SYNTHETIC_PASSWORD = 'demo12345';

const TEST_TRANSCRIPT = [
  'User: We will use React and PostgreSQL.',
  'Assistant: Understood.',
  `User: DB_PASSWORD="${SYNTHETIC_PASSWORD}"`,
  'Assistant: Keep credentials private.',
  'User: Continue with authentication.',
].join('\n');

/**
 * Browser property restoration callbacks.
 *
 * Directly defined browser mocks must be
 * restored explicitly after every test.
 */
const restoreBrowserProperties:
  Array<() => void> = [];

/**
 * Replaces a browser property while preserving
 * its original property descriptor.
 *
 * Works even when the property does not exist
 * in the happy-dom testing environment.
 */
function defineMockProperty(
  target: object,
  property: string,
  value: unknown,
) {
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

  restoreBrowserProperties.push(() => {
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
 * Does not depend on window.confirm
 * already existing in happy-dom.
 */
function mockConfirm(value: boolean) {
  const confirm = vi
    .fn<(message?: string) => boolean>()
    .mockReturnValue(value);

  defineMockProperty(
    window,
    'confirm',
    confirm,
  );

  return confirm;
}

/**
 * Intercepts only the final clipboard boundary.
 *
 * Compilation, redaction and hashing remain
 * real production implementations.
 */
function mockClipboard() {
  const writeText = vi
    .fn<(text: string) => Promise<void>>()
    .mockResolvedValue(undefined);

  defineMockProperty(
    navigator,
    'clipboard',
    {
      writeText,
    },
  );

  return writeText;
}

/**
 * Provides a controlled asynchronous operation.
 *
 * Used to verify that the popup prevents
 * overlapping compilation and copy actions.
 */
function createDeferred<T>() {
  let resolve: (value: T) => void =
    () => {
      throw new Error(
        'Deferred promise was not initialized.',
      );
    };

  const promise = new Promise<T>(
    (resolvePromise) => {
      resolve = resolvePromise;
    },
  );

  return {
    promise,
    resolve,
  };
}

afterEach(() => {
  for (const restore of
    restoreBrowserProperties
      .splice(0)
      .reverse()) {
    restore();
  }

  vi.restoreAllMocks();
});

function getSourceInput() {
  return screen.getByLabelText(
    /Import Conversation/i,
  );
}

function getGenerateButton() {
  return screen.getByRole(
    'button',
    {
      name: 'Generate Context',
    },
  );
}

function getCopyButton() {
  return screen.getByRole(
    'button',
    {
      name: 'Copy Context',
    },
  );
}

function getRedactionCheckbox() {
  return screen.getByRole(
    'checkbox',
    {
      name: 'Redact secrets',
    },
  );
}

function getBehaviorCheckbox() {
  return screen.getByRole(
    'checkbox',
    {
      name: 'Exclude behavior',
    },
  );
}

function getModeSelect() {
  return screen.getByLabelText(
    'Transfer Mode',
  );
}

/**
 * Renders the actual popup and compiles
 * a conversation using the real pipeline.
 */
async function compilePopup(
  redactSecrets = true,
) {
  render(<PopupApp />);
  await waitFor(() => { expect(screen.getByRole('button', { name: 'Generate Context' })).not.toBeDisabled(); });

  fireEvent.change(
    getSourceInput(),
    {
      target: {
        value: TEST_TRANSCRIPT,
      },
    },
  );

  if (!redactSecrets) {
    fireEvent.click(
      getRedactionCheckbox(),
    );
  }

  fireEvent.click(
    getGenerateButton(),
  );

  const result =
    await screen.findByRole(
      'region',
      {
        name: 'Capture Result',
      },
    );

  await waitFor(() => {
    expect(
      getCopyButton(),
    ).not.toBeDisabled();
  });

  return result;
}

/**
 * Asserts that previously compiled output
 * is no longer available for copying.
 */
function expectInvalidatedOutput() {
  expect(
    screen.queryByRole(
      'region',
      {
        name: 'Capture Result',
      },
    ),
  ).not.toBeInTheDocument();

  expect(
    getCopyButton(),
  ).toBeDisabled();

  expect(
    screen.queryByRole(
      'button',
      {
        name: 'Copied!',
      },
    ),
  ).not.toBeInTheDocument();

  expect(
    screen.queryByText(
      'Context copied to clipboard.',
    ),
  ).not.toBeInTheDocument();
}

/**
 * Ensures all relevant controls are disabled
 * while an asynchronous operation is active.
 */
function expectInputsDisabled() {
  expect(
    getSourceInput(),
  ).toBeDisabled();

  expect(
    getModeSelect(),
  ).toBeDisabled();

  expect(
    getRedactionCheckbox(),
  ).toBeDisabled();

  expect(
    getBehaviorCheckbox(),
  ).toBeDisabled();
}

function expectInputsEnabled() {
  expect(
    getSourceInput(),
  ).not.toBeDisabled();

  expect(
    getModeSelect(),
  ).not.toBeDisabled();

  expect(
    getRedactionCheckbox(),
  ).not.toBeDisabled();

  expect(
    getBehaviorCheckbox(),
  ).not.toBeDisabled();
}

describe('ContextOS Popup and Options UI', () => {
  /**
   * Preserve existing UI regression tests.
   */
  describe('Existing UI Functionality', () => {
    it('renders popup and generates context from pasted transcript', async () => {
      render(<PopupApp />);
  await waitFor(() => { expect(screen.getByRole('button', { name: 'Generate Context' })).not.toBeDisabled(); });

      expect(
        screen.getByText('ContextOS'),
      ).toBeInTheDocument();

      const textarea =
        screen.getByLabelText(
          /Import Conversation/i,
        );

      fireEvent.change(
        textarea,
        {
          target: {
            value:
              'User: We will use TypeScript.\nAssistant: Sounds good!',
          },
        },
      );

      fireEvent.click(
        getGenerateButton(),
      );

      await waitFor(() => {
        expect(
          screen.getByRole(
            'region',
            {
              name: 'Capture Result',
            },
          ),
        ).toBeInTheDocument();
      });

      expect(
        screen.getByText(/2 messages/i),
      ).toBeInTheDocument();

      expect(
        getCopyButton(),
      ).not.toBeDisabled();
    });

    it('renders options page', () => {
      render(<OptionsApp />);

      expect(
        screen.getByText(
          'ContextOS Settings',
        ),
      ).toBeInTheDocument();
    });
  });

  /**
   * Every compilation input change must
   * invalidate previously generated output.
   */
  describe('Popup Stale Context Invalidation', () => {
    it.each([
      'source',
      'mode',
      'redaction',
      'behavior',
    ] as const)(
      'invalidates previously copied context after changing %s',
      async (changedField) => {
        const writeText =
          mockClipboard();

        mockConfirm(true);

        // Start with unredacted context to
        // exercise the higher-risk stale path.
        await compilePopup(false);

        fireEvent.click(
          getCopyButton(),
        );

        await screen.findByText(
          'Context copied to clipboard.',
        );

        expect(writeText)
          .toHaveBeenCalledTimes(1);

        expect(writeText)
          .toHaveBeenCalledWith(
            expect.stringContaining(
              SYNTHETIC_PASSWORD,
            ),
          );

        switch (changedField) {
          case 'source':
            fireEvent.change(
              getSourceInput(),
              {
                target: {
                  value:
                    'User: Start a new project.',
                },
              },
            );
            break;

          case 'mode':
            fireEvent.change(
              getModeSelect(),
              {
                target: {
                  value:
                    'focused-continuity',
                },
              },
            );
            break;

          case 'redaction':
            fireEvent.click(
              getRedactionCheckbox(),
            );
            break;

          case 'behavior':
            fireEvent.click(
              getBehaviorCheckbox(),
            );
            break;
        }

        expectInvalidatedOutput();

        // Clicking a disabled copy button
        // must not write the stale prompt.
        fireEvent.click(
          getCopyButton(),
        );

        expect(writeText)
          .toHaveBeenCalledTimes(1);

        expect(
          getGenerateButton(),
        ).not.toBeDisabled();
      },
    );
  });

  describe('Popup Clipboard Privacy', () => {
    it('copies the redacted final prompt without unredacted confirmation', async () => {
      const writeText =
        mockClipboard();

      const confirm =
        mockConfirm(false);

      const result =
        await compilePopup();

      expect(
        within(result)
          .getByText('Privacy applied')
          .nextElementSibling,
      ).toHaveTextContent('Yes');

      expect(
        within(result)
          .getByText('Redactions')
          .nextElementSibling,
      ).toHaveTextContent(
        /^[1-9]\d*$/,
      );

      expect(
        within(result)
          .getByText(
            'Completeness verified',
          )
          .nextElementSibling,
      ).toHaveTextContent('No');

      fireEvent.click(
        getCopyButton(),
      );

      await screen.findByText(
        'Context copied to clipboard.',
      );

      expect(confirm)
        .not.toHaveBeenCalled();

      expect(writeText)
        .toHaveBeenCalledTimes(1);

      const copiedPrompt =
        writeText.mock.calls[0]?.[0];

      expect(copiedPrompt)
        .toBeDefined();

      expect(copiedPrompt)
        .not.toContain(
          SYNTHETIC_PASSWORD,
        );

      expect(copiedPrompt)
        .toContain(
          '[REDACTED_PASSWORD]',
        );

      expect(copiedPrompt)
        .toContain(
          'Original Conversation Transcript',
        );

      expect(
        getSourceInput(),
      ).toHaveValue(TEST_TRANSCRIPT);
    });

    it('requires confirmation and prevents clipboard writes when cancelled', async () => {
      const writeText =
        mockClipboard();

      const confirm =
        mockConfirm(false);

      const result =
        await compilePopup(false);

      expect(
        within(result)
          .getByText('Privacy applied')
          .nextElementSibling,
      ).toHaveTextContent('No');

      expect(
        within(result)
          .getByText('Redactions')
          .nextElementSibling,
      ).toHaveTextContent(/^0$/);

      fireEvent.click(
        getCopyButton(),
      );

      expect(confirm)
        .toHaveBeenCalledTimes(1);

      expect(confirm)
        .toHaveBeenCalledWith(
          expect.stringContaining(
            'Unredacted clipboard export.',
          ),
        );

      expect(confirm)
        .toHaveBeenCalledWith(
          expect.stringContaining(
            'Clipboard contents may be accessible',
          ),
        );

      expect(writeText)
        .not.toHaveBeenCalled();

      expect(
        screen.queryByText(
          'Context copied to clipboard.',
        ),
      ).not.toBeInTheDocument();

      expect(
        getCopyButton(),
      ).not.toBeDisabled();

      expectInputsEnabled();
    });

    it('copies unredacted context only after explicit approval', async () => {
      const writeText =
        mockClipboard();

      const confirm =
        mockConfirm(true);

      await compilePopup(false);

      fireEvent.click(
        getCopyButton(),
      );

      await screen.findByText(
        'Context copied to clipboard.',
      );

      expect(confirm)
        .toHaveBeenCalledTimes(1);

      expect(writeText)
        .toHaveBeenCalledTimes(1);

      const copiedPrompt =
        writeText.mock.calls[0]?.[0];

      expect(copiedPrompt)
        .toContain(
          SYNTHETIC_PASSWORD,
        );

      expect(copiedPrompt)
        .not.toContain(
          '[REDACTED_PASSWORD]',
        );

      expect(
        screen.getByRole(
          'button',
          {
            name: 'Copied!',
          },
        ),
      ).toBeInTheDocument();
    });

    it('fails closed when unredacted clipboard confirmation is unavailable', async () => {
      const writeText =
        mockClipboard();

      defineMockProperty(
        window,
        'confirm',
        undefined,
      );

      await compilePopup(false);

      fireEvent.click(
        getCopyButton(),
      );

      const alert =
        await screen.findByRole(
          'alert',
        );

      expect(alert)
        .toHaveTextContent(
          'Clipboard write failed.',
        );

      expect(writeText)
        .not.toHaveBeenCalled();

      expect(
        screen.queryByText(
          'Context copied to clipboard.',
        ),
      ).not.toBeInTheDocument();

      expectInputsEnabled();

      expect(
        getCopyButton(),
      ).not.toBeDisabled();
    });
  });

  describe('Safe Error Handling and Recovery', () => {
    it('handles clipboard failures without exposing private exception details and permits retry', async () => {
      const writeText =
        mockClipboard();

      const confirm =
        mockConfirm(true);

      writeText.mockRejectedValueOnce(
        new Error(
          `Synthetic private detail: ${SYNTHETIC_PASSWORD}`,
        ),
      );

      await compilePopup();

      fireEvent.click(
        getCopyButton(),
      );

      const alert =
        await screen.findByRole(
          'alert',
        );

      expect(alert)
        .toHaveTextContent(
          'Clipboard write failed.',
        );

      expect(alert)
        .not.toHaveTextContent(
          SYNTHETIC_PASSWORD,
        );

      expect(
        screen.queryByText(
          'Context copied to clipboard.',
        ),
      ).not.toBeInTheDocument();

      expectInputsEnabled();

      expect(
        getCopyButton(),
      ).not.toBeDisabled();

      // A successful retry must clear the
      // previous error and update copy status.
      fireEvent.click(
        getCopyButton(),
      );

      await screen.findByText(
        'Context copied to clipboard.',
      );

      expect(writeText)
        .toHaveBeenCalledTimes(2);

      expect(confirm)
        .not.toHaveBeenCalled();

      expect(
        screen.queryByRole(
          'alert',
        ),
      ).not.toBeInTheDocument();
    });

    it('rejects empty conversation input without exposing old output', async () => {
      const writeText =
        mockClipboard();

      await compilePopup();

      fireEvent.change(
        getSourceInput(),
        {
          target: {
            value: '   ',
          },
        },
      );

      fireEvent.click(
        getGenerateButton(),
      );

      expect(
        screen.getByRole(
          'alert',
        ),
      ).toHaveTextContent(
        'Paste a conversation or import a file first.',
      );

      expectInvalidatedOutput();

      expect(writeText)
        .not.toHaveBeenCalled();

      expectInputsEnabled();
    });

    it('clears previous output when recompilation fails and hides private error details', async () => {
      const writeText =
        mockClipboard();

      await compilePopup(false);

      const runPipeline =
        vi.spyOn(
          pipeline,
          'runContextOSPipeline',
        );

      runPipeline.mockRejectedValueOnce(
        new Error(
          `Synthetic compiler error: ${SYNTHETIC_PASSWORD}`,
        ),
      );

      // Recompile without editing inputs.
      // The previous result must still be
      // cleared before compilation begins.
      fireEvent.click(
        getGenerateButton(),
      );

      const alert =
        await screen.findByRole(
          'alert',
        );

      expect(alert)
        .toHaveTextContent(
          'Failed to generate context.',
        );

      expect(alert)
        .not.toHaveTextContent(
          SYNTHETIC_PASSWORD,
        );

      expectInvalidatedOutput();

      expectInputsEnabled();

      expect(writeText)
        .not.toHaveBeenCalled();

      expect(runPipeline)
        .toHaveBeenCalledTimes(1);

      // Verify that the popup can recover
      // using the real production pipeline.
      fireEvent.click(
        getGenerateButton(),
      );

      await screen.findByRole(
        'region',
        {
          name: 'Capture Result',
        },
      );

      expect(
        getCopyButton(),
      ).not.toBeDisabled();

      expect(
        screen.queryByRole(
          'alert',
        ),
      ).not.toBeInTheDocument();
    });
  });

  describe('Popup Concurrent Operation Safety', () => {
    it('disables compilation inputs and prevents duplicate generation while compiling', async () => {
      const writeText =
        mockClipboard();

      // Obtain a real valid pipeline result.
      const realResult =
        await pipeline.runContextOSPipeline(
          {
            rawContent:
              TEST_TRANSCRIPT,
          },
          {
            mode: 'full-continuity',
            redactSecrets: true,
            excludeBehavioralContext: false,
          },
        );

      const deferred =
        createDeferred<
          PipelineExecutionResult
        >();

      // Control the timing of the next
      // compilation without inventing data.
      const runPipeline =
        vi.spyOn(
          pipeline,
          'runContextOSPipeline',
        ).mockImplementationOnce(
          () => deferred.promise,
        );

      render(<PopupApp />);
  await waitFor(() => { expect(screen.getByRole('button', { name: 'Generate Context' })).not.toBeDisabled(); });

      fireEvent.change(
        getSourceInput(),
        {
          target: {
            value: TEST_TRANSCRIPT,
          },
        },
      );

      fireEvent.click(
        getGenerateButton(),
      );

      const generatingButton =
        screen.getByRole(
          'button',
          {
            name: 'Generating...',
          },
        );

      expect(
        generatingButton,
      ).toBeDisabled();

      expect(
        getCopyButton(),
      ).toBeDisabled();

      expect(
        screen.getByRole('main'),
      ).toHaveAttribute(
        'aria-busy',
        'true',
      );

      expectInputsDisabled();

      fireEvent.click(
        generatingButton,
      );

      fireEvent.click(
        getCopyButton(),
      );

      await waitFor(() => { expect(runPipeline).toHaveBeenCalledTimes(1); });

      expect(writeText)
        .not.toHaveBeenCalled();

      await act(async () => {
        deferred.resolve(
          realResult,
        );

        await deferred.promise;
      });

      await screen.findByRole(
        'region',
        {
          name: 'Capture Result',
        },
      );

      expectInputsEnabled();

      expect(
        getGenerateButton(),
      ).not.toBeDisabled();

      expect(
        getCopyButton(),
      ).not.toBeDisabled();

      expect(
        screen.getByRole('main'),
      ).toHaveAttribute(
        'aria-busy',
        'false',
      );
    });

    it('prevents duplicate clipboard writes and recompilation while a copy is pending', async () => {
      const writeText =
        mockClipboard();

      const confirm =
        mockConfirm(false);

      const deferred =
        createDeferred<undefined>();

      writeText.mockReturnValueOnce(
        deferred.promise,
      );

      await compilePopup();

      const runPipeline =
        vi.spyOn(
          pipeline,
          'runContextOSPipeline',
        );

      fireEvent.click(
        getCopyButton(),
      );

      const copyingButton =
        screen.getByRole(
          'button',
          {
            name: 'Copying...',
          },
        );

      expect(
        copyingButton,
      ).toBeDisabled();

      expect(
        getGenerateButton(),
      ).toBeDisabled();

      expectInputsDisabled();

      expect(
        screen.getByRole('main'),
      ).toHaveAttribute(
        'aria-busy',
        'true',
      );

      // Attempt overlapping operations.
      fireEvent.click(
        copyingButton,
      );

      fireEvent.click(
        getGenerateButton(),
      );

      expect(writeText)
        .toHaveBeenCalledTimes(1);

      expect(runPipeline)
        .not.toHaveBeenCalled();

      expect(confirm)
        .not.toHaveBeenCalled();

      expect(
        screen.queryByText(
          'Context copied to clipboard.',
        ),
      ).not.toBeInTheDocument();

      await act(async () => {
        deferred.resolve(
          undefined,
        );

        await deferred.promise;
      });

      await screen.findByText(
        'Context copied to clipboard.',
      );

      expectInputsEnabled();

      expect(
        getGenerateButton(),
      ).not.toBeDisabled();

      expect(
        screen.getByRole(
          'button',
          {
            name: 'Copied!',
          },
        ),
      ).not.toBeDisabled();

      expect(
        screen.getByRole('main'),
      ).toHaveAttribute(
        'aria-busy',
        'false',
      );

      expect(writeText)
        .toHaveBeenCalledTimes(1);
    });
  });
});
