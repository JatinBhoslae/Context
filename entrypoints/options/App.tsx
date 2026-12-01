
import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';

import { ErrorBanner } from '../../components/ErrorBanner';
import { StatusBadge } from '../../components/StatusBadge';

import {
  DefaultCompilationModeSchema,
  ExtensionThemeSchema,
} from '../../schemas/extension';

import type {
  DefaultCompilationMode,
  ExtensionTheme,
  OutputFormat,
  PartialExtensionSettings,
  ResolvedExtensionSettings,
  RuntimeRequest,
} from '../../types/extension';

import {
  loadCompilationSettings,
  resolveCompilationSettings,
} from '../../utils/compilationSettings';

import {
  sendRuntimeMessage,
} from '../../utils/messaging';

type BudgetDraft = {
  destinationLimitTokens: string;
  reservedOutputTokens: string;
  overheadAllowanceTokens: string;
};

type ValidatedBudget = {
  destinationLimitTokens: number;
  reservedOutputTokens: number;
  overheadAllowanceTokens: number;
  availablePromptBudgetTokens: number;
};

type SettingsMutationRequest = Extract<
  RuntimeRequest,
  {
    type: 'UPDATE_SETTINGS' | 'RESET_SETTINGS';
  }
>;

const COMPILATION_MODES: Array<{
  value: DefaultCompilationMode;
  label: string;
}> = [
    {
      value: 'full-continuity',
      label: 'Full Continuity',
    },
    {
      value: 'focused-continuity',
      label: 'Focused Continuity',
    },
    {
      value: 'raw',
      label: 'Raw Transcript',
    },
  ];

const THEMES: Array<{
  value: ExtensionTheme;
  label: string;
}> = [
    { value: 'dark', label: 'Dark' },
    { value: 'light', label: 'Light' },
    { value: 'system', label: 'System' },
  ];

const BUDGET_FIELDS: Array<{
  key: keyof BudgetDraft;
  label: string;
  description: string;
  minimum: number;
}> = [
    {
      key: 'destinationLimitTokens',
      label: 'Destination token limit',
      description:
        'Maximum context capacity of the destination model.',
      minimum: 1,
    },
    {
      key: 'reservedOutputTokens',
      label: 'Reserved output tokens',
      description:
        'Capacity reserved for the destination AI response.',
      minimum: 0,
    },
    {
      key: 'overheadAllowanceTokens',
      label: 'Overhead allowance',
      description:
        'Extra allowance for provider-specific framing.',
      minimum: 0,
    },
  ];

const EMPTY_BUDGET_DRAFT: BudgetDraft = {
  destinationLimitTokens: '',
  reservedOutputTokens: '',
  overheadAllowanceTokens: '',
};

const PANEL_CLASS =
  'rounded-xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6';

const INPUT_CLASS =
  'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50';

const BUTTON_CLASS =
  'rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50';

/**
 * Create editable string inputs from
 * validated numeric settings.
 */
function createBudgetDraft(
  settings: ResolvedExtensionSettings,
): BudgetDraft {
  return {
    destinationLimitTokens: String(
      settings.destinationLimitTokens,
    ),

    reservedOutputTokens: String(
      settings.reservedOutputTokens,
    ),

    overheadAllowanceTokens: String(
      settings.overheadAllowanceTokens,
    ),
  };
}

/**
 * Validate budget drafts without changing
 * the persisted settings.
 *
 * An empty input must not be interpreted
 * as zero by Number().
 */
function validateBudgetDraft(
  draft: BudgetDraft,
): ValidatedBudget | null {
  if (
    Object.values(draft).some(
      (value) => value.trim() === '',
    )
  ) {
    return null;
  }

  const destinationLimitTokens = Number(
    draft.destinationLimitTokens,
  );

  const reservedOutputTokens = Number(
    draft.reservedOutputTokens,
  );

  const overheadAllowanceTokens = Number(
    draft.overheadAllowanceTokens,
  );

  if (
    !Number.isSafeInteger(
      destinationLimitTokens,
    ) ||
    !Number.isSafeInteger(
      reservedOutputTokens,
    ) ||
    !Number.isSafeInteger(
      overheadAllowanceTokens,
    ) ||
    destinationLimitTokens <= 0 ||
    reservedOutputTokens < 0 ||
    overheadAllowanceTokens < 0
  ) {
    return null;
  }

  const availablePromptBudgetTokens =
    destinationLimitTokens -
    reservedOutputTokens -
    overheadAllowanceTokens;

  if (availablePromptBudgetTokens <= 0) {
    return null;
  }

  return {
    destinationLimitTokens,

    reservedOutputTokens,

    overheadAllowanceTokens,

    availablePromptBudgetTokens,
  };
}

/**
 * Detect unsaved numeric budget changes.
 */
function isBudgetModified(
  draft: BudgetDraft,
  settings: ResolvedExtensionSettings,
): boolean {
  const saved = createBudgetDraft(settings);

  return (
    draft.destinationLimitTokens !==
    saved.destinationLimitTokens ||
    draft.reservedOutputTokens !==
    saved.reservedOutputTokens ||
    draft.overheadAllowanceTokens !==
    saved.overheadAllowanceTokens
  );
}

interface SettingToggleProps {
  label: string;
  description: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}

/**
 * Reusable accessible boolean setting.
 */
function SettingToggle({
  label,
  description,
  checked,
  disabled,
  onChange,
}: SettingToggleProps): ReactElement {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 border-b border-slate-800/80 py-3 last:border-b-0">
      <div>
        <span className="block text-sm font-medium text-slate-100">
          {label}
        </span>

        <span className="mt-1 block text-xs leading-relaxed text-slate-400">
          {description}
        </span>
      </div>

      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
        className="mt-1 h-4 w-4 shrink-0 accent-indigo-500"
      />
    </label>
  );
}

export default function App(): ReactElement {
  const [settings, setSettings] =
    useState<ResolvedExtensionSettings | null>(
      null,
    );

  const [budgetDraft, setBudgetDraft] =
    useState<BudgetDraft>({
      ...EMPTY_BUDGET_DRAFT,
    });

  const [isLoading, setIsLoading] =
    useState(true);

  const [isSaving, setIsSaving] =
    useState(false);

  const [errorMessage, setErrorMessage] =
    useState<string | null>(null);

  const [saveFeedback, setSaveFeedback] =
    useState<string | null>(null);

  const [loadAttempt, setLoadAttempt] =
    useState(0);

  /**
   * Prevent multiple save/reset operations
   * from starting before React rerenders.
   */
  const mutationInProgress =
    useRef(false);

  const busy = isLoading || isSaving;

  /**
   * Load complete settings using the shared
   * validated runtime configuration utility.
   */
  useEffect(() => {
    let cancelled = false;

    async function load(): Promise<void> {
      try {
        const loaded =
          await loadCompilationSettings();

        if (cancelled) return;

        setSettings(loaded);

        setBudgetDraft(
          createBudgetDraft(loaded),
        );
      } catch {
        if (cancelled) return;

        setSettings(null);

        setErrorMessage(
          'Unable to load ContextOS settings. Retry or reset the stored preferences.',
        );
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [loadAttempt]);

  /**
   * Retry an unsuccessful settings load.
   */
  function handleRetry(): void {
    if (
      busy ||
      mutationInProgress.current
    ) {
      return;
    }

    setErrorMessage(null);
    setSaveFeedback(null);
    setIsLoading(true);

    setLoadAttempt(
      (previous) => previous + 1,
    );
  }

  /**
   * Shared save/reset mutation handler.
   *
   * Raw transport exceptions and
   * arbitrary response messages must not
   * be displayed in the Options UI.
   */
  async function performMutation(
    request: SettingsMutationRequest,
    feedback: string,
    synchronizeBudget: boolean,
  ): Promise<void> {
    if (
      mutationInProgress.current ||
      isLoading
    ) {
      return;
    }

    mutationInProgress.current = true;

    setIsSaving(true);
    setErrorMessage(null);
    setSaveFeedback(null);

    try {
      const response =
        await sendRuntimeMessage(request);

      if (
        !response.ok ||
        response.type !== 'SETTINGS'
      ) {
        throw new Error(
          'Settings mutation failed.',
        );
      }

      const resolved =
        resolveCompilationSettings(
          response.data,
        );

      setSettings(resolved);

      // Unrelated settings changes must not
      // discard unsaved numeric budget edits.
      if (synchronizeBudget) {
        setBudgetDraft(
          createBudgetDraft(resolved),
        );
      }

      setSaveFeedback(feedback);
    } catch {
      setErrorMessage(
        request.type === 'RESET_SETTINGS'
          ? 'Unable to reset ContextOS settings. Please try again.'
          : 'Unable to save ContextOS settings. Check the configuration and try again.',
      );
    } finally {
      mutationInProgress.current = false;

      setIsSaving(false);
    }
  }

  /**
   * Save ordinary setting changes.
   */
  async function updateSettings(
    payload: PartialExtensionSettings,
  ): Promise<void> {
    await performMutation(
      {
        type: 'UPDATE_SETTINGS',
        payload,
      },
      'Settings saved locally.',
      false,
    );
  }

  /**
   * Save all budget fields together.
   *
   * Saving token values individually
   * could temporarily create an invalid
   * combined configuration.
   */
  async function handleSaveBudget():
    Promise<void> {
    if (
      busy ||
      mutationInProgress.current
    ) {
      return;
    }

    const validated =
      validateBudgetDraft(budgetDraft);

    if (!validated) {
      setErrorMessage(
        'Enter a valid token budget with at least one available prompt token.',
      );

      return;
    }

    await performMutation(
      {
        type: 'UPDATE_SETTINGS',

        payload: {
          destinationLimitTokens:
            validated.destinationLimitTokens,

          reservedOutputTokens:
            validated.reservedOutputTokens,

          overheadAllowanceTokens:
            validated.overheadAllowanceTokens,
        },
      },

      'Token budget saved locally.',

      true,
    );
  }

  /**
   * Discard unsaved budget edits without
   * modifying persisted configuration.
   */
  function handleDiscardBudget(): void {
    if (
      !settings ||
      busy ||
      mutationInProgress.current
    ) {
      return;
    }

    setBudgetDraft(
      createBudgetDraft(settings),
    );

    setErrorMessage(null);
    setSaveFeedback(null);
  }

  /**
   * Reset all settings, including recovery
   * from invalid persisted configuration.
   */
  async function handleReset():
    Promise<void> {
    await performMutation(
      {
        type: 'RESET_SETTINGS',
      },

      'Settings reset to defaults.',

      true,
    );
  }

  const validatedBudget =
    validateBudgetDraft(budgetDraft);

  const budgetModified =
    settings !== null &&
    isBudgetModified(
      budgetDraft,
      settings,
    );

  return (
    <main
      aria-busy={busy}
      className="mx-auto min-h-screen max-w-3xl px-4 py-8 text-slate-100 sm:px-6 sm:py-10"
    >
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            ContextOS Settings
          </h1>

          <p className="mt-1 text-sm text-slate-400">
            Configure local-first compilation defaults,
            token budgets and privacy preferences.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            label="Local Storage Only"
            tone="emerald"
          />

          <StatusBadge
            label="No Cloud Sync"
            tone="slate"
          />
        </div>
      </header>

      <section
        aria-label="Configuration Form"
        className="mt-6 space-y-6"
      >
        {errorMessage ? (
          <ErrorBanner message={errorMessage} />
        ) : null}

        {saveFeedback ? (
          <div
            role="status"
            className="rounded-lg border border-emerald-500/30 bg-emerald-950/50 px-4 py-2.5 text-sm text-emerald-200"
          >
            {saveFeedback}
          </div>
        ) : null}

        {isLoading ? (
          <div
            role="status"
            className={PANEL_CLASS}
          >
            <p className="text-sm text-slate-300">
              Loading ContextOS preferences…
            </p>
          </div>
        ) : !settings ? (
          <div className={`${PANEL_CLASS} space-y-4`}>
            <h2 className="font-medium text-white">
              Settings unavailable
            </h2>

            <p className="text-sm text-slate-400">
              Stored preferences could not be loaded.
              Retry the operation or restore defaults
              to recover invalid settings.
            </p>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleRetry}
                className={BUTTON_CLASS}
              >
                Retry
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  void handleReset();
                }}
                className={BUTTON_CLASS}
              >
                Reset to Defaults
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-6">

            {/* Compilation preferences */}

            <section className={PANEL_CLASS}>
              <h2 className="text-base font-medium text-white">
                Compilation Defaults
              </h2>

              <p className="mt-1 text-xs text-slate-400">
                Saved defaults for portable context generation.
                Application integration is being completed
                in Popup and Workspace.
              </p>

              <div className="mt-5 space-y-2">
                <label
                  htmlFor="default-compilation-mode"
                  className="text-sm font-medium text-slate-200"
                >
                  Default compilation mode
                </label>

                <select
                  id="default-compilation-mode"
                  value={settings.defaultCompilationMode}
                  disabled={busy}
                  className={INPUT_CLASS}
                  onChange={(event) => {
                    const parsed =
                      DefaultCompilationModeSchema.safeParse(
                        event.target.value,
                      );

                    if (parsed.success) {
                      void updateSettings({
                        defaultCompilationMode:
                          parsed.data,
                      });
                    }
                  }}
                >
                  {COMPILATION_MODES.map(
                    (mode) => (
                      <option
                        key={mode.value}
                        value={mode.value}
                      >
                        {mode.label}
                      </option>
                    ),
                  )}
                </select>
              </div>

              <fieldset className="mt-5">
                <legend className="text-sm font-medium text-slate-200">
                  Portable Output Format
                </legend>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {(
                    ['markdown', 'plain-text'] as const
                  ).map((format: OutputFormat) => {
                    const selected =
                      settings.outputFormat === format;

                    return (
                      <label
                        key={format}
                        className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${selected
                            ? 'border-indigo-500 bg-indigo-950/40'
                            : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                          }`}
                      >
                        <input
                          type="radio"
                          name="outputFormat"
                          value={format}
                          checked={selected}
                          disabled={busy}
                          onChange={() => {
                            void updateSettings({
                              outputFormat: format,
                            });
                          }}
                          className="mt-0.5 accent-indigo-500"
                        />

                        <div>
                          <div className="text-sm font-medium text-slate-100">
                            {format === 'markdown'
                              ? 'Markdown'
                              : 'Plain Text'}
                          </div>

                          <div className="mt-1 text-xs text-slate-400">
                            {format === 'markdown'
                              ? 'Structured Markdown section headings and code blocks.'
                              : 'Text-oriented section headings; original source formatting is preserved.'}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            </section>

            {/* Destination token budget */}

            <section className={PANEL_CLASS}>
              <h2 className="text-base font-medium text-white">
                Destination Token Budget
              </h2>

              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Configure the destination model capacity,
                reserved response tokens and extra overhead.
                All three fields are saved together.
              </p>

              <div className="mt-5 grid gap-4 sm:grid-cols-3">
                {BUDGET_FIELDS.map((field) => (
                  <div
                    key={field.key}
                    className="space-y-2"
                  >
                    <label
                      htmlFor={field.key}
                      className="block text-xs font-medium text-slate-200"
                    >
                      {field.label}
                    </label>

                    <input
                      id={field.key}
                      type="number"
                      inputMode="numeric"
                      min={field.minimum}
                      max={Number.MAX_SAFE_INTEGER}
                      step={1}
                      value={budgetDraft[field.key]}
                      disabled={busy}
                      aria-describedby={`${field.key}-description`}
                      className={INPUT_CLASS}
                      onChange={(event) => {
                        if (
                          mutationInProgress.current
                        ) {
                          return;
                        }

                        const value =
                          event.target.value;

                        setBudgetDraft(
                          (previous) => ({
                            ...previous,
                            [field.key]: value,
                          }),
                        );

                        setSaveFeedback(null);
                      }}
                    />

                    <p
                      id={`${field.key}-description`}
                      className="text-xs leading-relaxed text-slate-500"
                    >
                      {field.description}
                    </p>
                  </div>
                ))}
              </div>

              <div
                aria-live="polite"
                className="mt-5 rounded-lg border border-slate-800 bg-slate-950/60 p-4"
              >
                <p className="text-xs text-slate-400">
                  Available prompt budget
                </p>

                {validatedBudget ? (
                  <>
                    <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-400">
                      {validatedBudget.availablePromptBudgetTokens.toLocaleString()}
                      {' tokens'}
                    </p>

                    <div
                      aria-hidden="true"
                      className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-slate-800"
                    >
                      <div
                        className="bg-emerald-500"
                        style={{
                          width: `${String(validatedBudget.availablePromptBudgetTokens /
                            validatedBudget.destinationLimitTokens *
                            100)}%`,
                        }}
                      />

                      <div
                        className="bg-amber-500"
                        style={{
                          width: `${String(validatedBudget.reservedOutputTokens /
                            validatedBudget.destinationLimitTokens *
                            100)}%`,
                        }}
                      />

                      <div
                        className="bg-slate-500"
                        style={{
                          width: `${String(validatedBudget.overheadAllowanceTokens /
                            validatedBudget.destinationLimitTokens *
                            100)}%`,
                        }}
                      />
                    </div>

                    <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-400">
                      <span>
                        <span className="text-emerald-400">●</span>
                        {' Prompt'}
                      </span>

                      <span>
                        <span className="text-amber-400">●</span>
                        {' Reserved output'}
                      </span>

                      <span>
                        <span className="text-slate-500">●</span>
                        {' Overhead'}
                      </span>
                    </div>

                    <p className="mt-3 text-xs text-slate-500">
                      Local token estimates use the
                      configured tokenizer. Destination
                      models may count tokens differently.
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-rose-300">
                    Enter whole, non-negative token values.
                    The destination limit must exceed
                    reserved output plus overhead.
                  </p>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-400">
                  {budgetModified
                    ? 'Unsaved budget changes.'
                    : 'Budget configuration saved.'}
                </p>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy || !budgetModified}
                    onClick={handleDiscardBudget}
                    className={BUTTON_CLASS}
                  >
                    Discard Changes
                  </button>

                  <button
                    type="button"
                    disabled={
                      busy ||
                      !budgetModified ||
                      !validatedBudget
                    }
                    onClick={() => {
                      void handleSaveBudget();
                    }}
                    className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-400 disabled:opacity-50"
                  >
                    Save Token Budget
                  </button>
                </div>
              </div>
            </section>

            {/* Privacy and integrity preferences */}

            <section className={PANEL_CLASS}>
              <h2 className="text-base font-medium text-white">
                Privacy &amp; Integrity Controls
              </h2>

              <p className="mt-1 text-xs text-slate-400">
                Configure saved privacy preferences.
                Mandatory raw-export confirmations
                remain independent of these settings.
              </p>

              <div className="mt-3">
                <SettingToggle
                  label="Redact secrets by default"
                  description="Default preference for pattern-based credential filtering. Redaction cannot guarantee detection of every secret."
                  checked={settings.redactSecrets}
                  disabled={busy}
                  onChange={(checked) => {
                    void updateSettings({
                      redactSecrets: checked,
                    });
                  }}
                />

                <SettingToggle
                  label="Exclude behavioral context"
                  description="Default preference for excluding behavioral profiles and response style examples from generated prompts."
                  checked={
                    settings.excludeBehavioralContext
                  }
                  disabled={busy}
                  onChange={(checked) => {
                    void updateSettings({
                      excludeBehavioralContext:
                        checked,
                    });
                  }}
                />

                <SettingToggle
                  label="Include Evidence Markers"
                  description="Saved preference. Configurable evidence serialization is pending compiler integration."
                  checked={
                    settings.includeEvidenceMarkers
                  }
                  disabled={busy}
                  onChange={(checked) => {
                    void updateSettings({
                      includeEvidenceMarkers:
                        checked,
                    });
                  }}
                />

                <SettingToggle
                  label="Strict Privacy Mode"
                  description="Saved privacy preference. Local-only processing and credential collection restrictions remain enforced independently of this toggle."
                  checked={settings.strictPrivacyMode}
                  disabled={busy}
                  onChange={(checked) => {
                    void updateSettings({
                      strictPrivacyMode: checked,
                    });
                  }}
                />

                <SettingToggle
                  label="Confirm before overwriting"
                  description="Saved preference for future session overwrite workflows. Does not disable mandatory unredacted export warnings."
                  checked={
                    settings.confirmBeforeOverwrite
                  }
                  disabled={busy}
                  onChange={(checked) => {
                    void updateSettings({
                      confirmBeforeOverwrite:
                        checked,
                    });
                  }}
                />
              </div>
            </section>

            {/* Appearance */}

            <section className={PANEL_CLASS}>
              <h2 className="text-base font-medium text-white">
                Appearance
              </h2>

              <p className="mt-1 text-xs text-slate-400">
                Save your preferred appearance.
                Application-wide theme rendering
                is pending UI integration.
              </p>

              <div className="mt-4 space-y-2">
                <label
                  htmlFor="extension-theme"
                  className="block text-sm font-medium text-slate-200"
                >
                  Theme preference
                </label>

                <select
                  id="extension-theme"
                  value={settings.theme}
                  disabled={busy}
                  className={INPUT_CLASS}
                  onChange={(event) => {
                    const parsed =
                      ExtensionThemeSchema.safeParse(
                        event.target.value,
                      );

                    if (parsed.success) {
                      void updateSettings({
                        theme: parsed.data,
                      });
                    }
                  }}
                >
                  {THEMES.map((theme) => (
                    <option
                      key={theme.value}
                      value={theme.value}
                    >
                      {theme.label}
                    </option>
                  ))}
                </select>
              </div>
            </section>

            {/* Local configuration information */}

            <section
              className={`${PANEL_CLASS} flex flex-wrap items-center justify-between gap-4`}
            >
              <div className="space-y-1 text-xs text-slate-400">
                <p>
                  Manifest permissions: storage
                </p>

                <p>
                  No host permissions or cloud sync.
                </p>

                <p className="text-slate-500">
                  Last updated:{' '}
                  {settings.updatedAt ??
                    'Default configuration'}
                </p>

                {isSaving ? (
                  <p role="status" className="text-indigo-300">
                    Saving settings…
                  </p>
                ) : null}
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  void handleReset();
                }}
                className={BUTTON_CLASS}
              >
                Reset to Defaults
              </button>
            </section>
          </div>
        )}
      </section>
    </main>
  );
}
