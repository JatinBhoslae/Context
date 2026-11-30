import { useEffect, useState, type ReactElement } from 'react';
import { browser } from 'wxt/browser';
import { CaptureImporter } from '../../components/CaptureImporter';
import { ErrorBanner } from '../../components/ErrorBanner';
import { StatusBadge } from '../../components/StatusBadge';
import type { ExtensionSettings, ExtensionStatus } from '../../types/extension';
import { sendRuntimeMessage } from '../../utils/messaging';

export default function App(): ReactElement {
  const [status, setStatus] = useState<ExtensionStatus | null>(null);
  const [settings, setSettings] = useState<ExtensionSettings | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    let cancelled = false;

    async function loadInitialState(): Promise<void> {
      setIsLoading(true);
      setErrorMessage(null);

      const [statusResponse, settingsResponse] = await Promise.all([
        sendRuntimeMessage({ type: 'GET_STATUS' }),
        sendRuntimeMessage({ type: 'GET_SETTINGS' }),
      ]);

      if (cancelled) {
        return;
      }

      if (!statusResponse.ok) {
        setErrorMessage(statusResponse.error.message);
        setIsLoading(false);
        return;
      }

      if (!settingsResponse.ok) {
        setErrorMessage(settingsResponse.error.message);
        setIsLoading(false);
        return;
      }

      if (statusResponse.type === 'STATUS') {
        setStatus(statusResponse.data);
      }
      if (settingsResponse.type === 'SETTINGS') {
        setSettings(settingsResponse.data);
      }

      setIsLoading(false);
    }

    void loadInitialState();

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleOpenOptions(): Promise<void> {
    try {
      await browser.runtime.openOptionsPage();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to open ContextOS options page.',
      );
    }
  }

  return (
    <main className="w-[420px] bg-slate-950 p-4 text-slate-100">
      <header className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
        <div>
          <h1 className="text-base font-semibold tracking-tight text-white">ContextOS</h1>
          <p className="text-xs text-slate-400">Universal AI Conversation Continuity Engine</p>
        </div>
        <div className="flex items-center gap-1.5">
          <StatusBadge label="Local-First" tone="emerald" />
          <StatusBadge label={status ? `v${status.version}` : 'MV3'} tone="slate" />
        </div>
      </header>

      <section className="mt-3 space-y-3" aria-label="Extension Status">
        {errorMessage ? <ErrorBanner message={errorMessage} /> : null}

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">Runtime Environment</span>
            <StatusBadge
              label={isLoading ? 'Checking…' : status?.offlineReady ? 'Offline Ready' : 'Unknown'}
              tone={status?.offlineReady ? 'indigo' : 'slate'}
            />
          </div>
          <dl className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-slate-950/70 p-2">
              <dt className="text-slate-400">Output Format</dt>
              <dd className="mt-0.5 font-medium text-slate-100">
                {settings?.outputFormat === 'plain-text' ? 'Plain Text' : 'Markdown'}
              </dd>
            </div>
            <div className="rounded-lg bg-slate-950/70 p-2">
              <dt className="text-slate-400">Privacy Mode</dt>
              <dd className="mt-0.5 font-medium text-slate-100">
                {settings?.strictPrivacyMode ? 'Strict Local' : 'Standard'}
              </dd>
            </div>
          </dl>
        </div>

        <CaptureImporter />

        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
          <button
            type="button"
            disabled
            aria-describedby="phase-status-note"
            className="w-full cursor-not-allowed rounded-lg bg-indigo-600/40 px-3 py-2 text-sm font-medium text-indigo-100/70 transition disabled:opacity-70"
          >
            Generate Context
          </button>
          <p id="phase-status-note" className="mt-2 text-xs leading-relaxed text-slate-400">
            Conversation Capture Engine ready. Context DNA and prompt compilation are scheduled for
            upcoming phases.
          </p>
        </div>
      </section>

      <footer className="mt-3 flex items-center justify-between border-t border-slate-800 pt-3">
        <span className="text-[11px] text-slate-500">Zero network permissions · MV3</span>
        <button
          type="button"
          onClick={() => {
            void handleOpenOptions();
          }}
          className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
        >
          Settings
        </button>
      </footer>
    </main>
  );
}
