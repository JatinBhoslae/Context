import { useEffect, useState, type ReactElement } from 'react';
import { ErrorBanner } from '../../components/ErrorBanner';
import { StatusBadge } from '../../components/StatusBadge';
import type {
  ExtensionSettings,
  OutputFormat,
  PartialExtensionSettings,
} from '../../types/extension';
import { sendRuntimeMessage } from '../../utils/messaging';

export default function App(): ReactElement {
  const [settings, setSettings] = useState<ExtensionSettings | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load(): Promise<void> {
      setIsLoading(true);
      setErrorMessage(null);

      const response = await sendRuntimeMessage({ type: 'GET_SETTINGS' });
      if (cancelled) {
        return;
      }

      if (!response.ok) {
        setErrorMessage(response.error.message);
        setIsLoading(false);
        return;
      }

      if (response.type === 'SETTINGS') {
        setSettings(response.data);
      }
      setIsLoading(false);
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, []);

  async function updateSettings(payload: PartialExtensionSettings): Promise<void> {
    setIsSaving(true);
    setErrorMessage(null);
    setSaveFeedback(null);

    const response = await sendRuntimeMessage({
      type: 'UPDATE_SETTINGS',
      payload,
    });

    if (!response.ok) {
      setErrorMessage(response.error.message);
      setIsSaving(false);
      return;
    }

    if (response.type === 'SETTINGS') {
      setSettings(response.data);
      setSaveFeedback('Settings saved locally.');
    }
    setIsSaving(false);
  }

  async function handleReset(): Promise<void> {
    setIsSaving(true);
    setErrorMessage(null);
    setSaveFeedback(null);

    const response = await sendRuntimeMessage({ type: 'RESET_SETTINGS' });
    if (!response.ok) {
      setErrorMessage(response.error.message);
      setIsSaving(false);
      return;
    }

    if (response.type === 'SETTINGS') {
      setSettings(response.data);
      setSaveFeedback('Settings reset to defaults.');
    }
    setIsSaving(false);
  }

  return (
    <main className="mx-auto max-w-2xl px-6 py-10 text-slate-100">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">ContextOS Settings</h1>
          <p className="mt-1 text-sm text-slate-400">
            Configure local-first context compilation defaults and privacy guardrails.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge label="Local Storage Only" tone="emerald" />
          <StatusBadge label="No Cloud Sync" tone="slate" />
        </div>
      </header>

      <section className="mt-6 space-y-6" aria-label="Configuration Form">
        {errorMessage ? <ErrorBanner message={errorMessage} /> : null}

        {saveFeedback ? (
          <div
            role="status"
            className="rounded-lg border border-emerald-500/30 bg-emerald-950/50 px-4 py-2.5 text-sm text-emerald-200"
          >
            {saveFeedback}
          </div>
        ) : null}

        {isLoading || !settings ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-sm text-slate-300">
            Loading ContextOS preferences…
          </div>
        ) : (
          <div className="space-y-6">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6">
              <h2 className="text-base font-medium text-white">Portable Output Format</h2>
              <p className="mt-1 text-xs text-slate-400">
                Choose the default format for generated continuity prompts.
              </p>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {(['markdown', 'plain-text'] as const).map((format: OutputFormat) => {
                  const selected = settings.outputFormat === format;
                  return (
                    <label
                      key={format}
                      className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition ${
                        selected
                          ? 'border-indigo-500 bg-indigo-950/40'
                          : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                      }`}
                    >
                      <input
                        type="radio"
                        name="outputFormat"
                        value={format}
                        checked={selected}
                        disabled={isSaving}
                        onChange={() => {
                          void updateSettings({ outputFormat: format });
                        }}
                        className="mt-0.5 accent-indigo-500"
                      />
                      <div>
                        <div className="text-sm font-medium text-slate-100">
                          {format === 'markdown' ? 'Markdown' : 'Plain Text'}
                        </div>
                        <div className="text-xs text-slate-400">
                          {format === 'markdown'
                            ? 'Structured headings and fenced code blocks.'
                            : 'Universal plain-text prompt without Markdown syntax.'}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-6">
              <h2 className="text-base font-medium text-white">Integrity & Privacy Controls</h2>

              <label className="flex items-start justify-between gap-4 border-b border-slate-800/80 pb-4">
                <div>
                  <span className="block text-sm font-medium text-slate-100">
                    Include Evidence Markers
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-400">
                    Explicitly distinguish confirmed facts, inferred candidates, and unknown state.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.includeEvidenceMarkers}
                  disabled={isSaving}
                  onChange={(event) => {
                    void updateSettings({ includeEvidenceMarkers: event.target.checked });
                  }}
                  className="mt-1 h-4 w-4 accent-indigo-500"
                />
              </label>

              <label className="flex items-start justify-between gap-4 border-b border-slate-800/80 pb-4">
                <div>
                  <span className="block text-sm font-medium text-slate-100">
                    Strict Privacy Mode
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-400">
                    Keep all parsing offline and block credential/cookie or hidden-instruction
                    capture.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.strictPrivacyMode}
                  disabled={isSaving}
                  onChange={(event) => {
                    void updateSettings({ strictPrivacyMode: event.target.checked });
                  }}
                  className="mt-1 h-4 w-4 accent-indigo-500"
                />
              </label>

              <label className="flex items-start justify-between gap-4">
                <div>
                  <span className="block text-sm font-medium text-slate-100">
                    Confirm Before Overwriting Exports
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-400">
                    Ask for confirmation before replacing previously stored local snapshots.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.confirmBeforeOverwrite}
                  disabled={isSaving}
                  onChange={(event) => {
                    void updateSettings({ confirmBeforeOverwrite: event.target.checked });
                  }}
                  className="mt-1 h-4 w-4 accent-indigo-500"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/40 p-4">
              <div className="text-xs text-slate-400">
                <p>Manifest permissions: storage (zero host permissions)</p>
                <p className="mt-0.5 text-slate-500">
                  Last updated: {settings.updatedAt ?? 'Default configuration'}
                </p>
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  void handleReset();
                }}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 disabled:opacity-50"
              >
                Reset to Defaults
              </button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
