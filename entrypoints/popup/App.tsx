import { openWorkspaceWithSource } from '../../utils/workspaceHandoff';
import { CaptureImporter } from '../../components/CaptureImporter';
import { CompilationControls } from '../../components/CompilationControls';
import { createBudgetDraft, validateBudgetDraft, type BudgetDraft } from '../../utils/budgetDraft';
import { useCompilationPreferences } from '../../utils/useCompilationPreferences';
import { buildPipelineOptions } from '../../utils/compilationSettings';
import type { CaptureInput } from '../../types/capture';
import type { CompilerFormat } from '../../types/compiler';

import { lazy, Suspense, useRef, useState } from 'react';
import { browser } from 'wxt/browser';

import { ErrorBanner } from '../../components/ErrorBanner';
import { StatusBadge } from '../../components/StatusBadge';

import type { PipelineExecutionResult } from '../../core/compiler/pipelineOrchestrator';

import {
  PRIVACY_DETECTION_DISCLAIMER,
} from '../../core/privacy/privacyEngine';

import type {
  CompilationMode,
} from '../../types/compiler';

const SessionManager = lazy(() => import('../../components/SessionManager'));

type PopupPhase =
  | 'initial'
  | 'compiling'
  | 'completed'
  | 'error'
  | 'clipboard-failure';

export function App() {
  const [source, setSource] = useState<CaptureInput>({ rawContent: '', captureMethod: 'text-paste' });
  const rawInput = source.rawContent;
  const [sourceReading, setSourceReading] = useState(false);
  const preferences = useCompilationPreferences();
  const settings = preferences.settings;
  const [modeOverride, setMode] = useState<CompilationMode | undefined>(undefined);
  const [redactionOverride, setRedactSecrets] = useState<boolean | undefined>(undefined);
  const [behaviorOverride, setExcludeBehavior] = useState<boolean | undefined>(undefined);
  const [formatOverride, setFormat] = useState<CompilerFormat | undefined>(undefined);
  const mode = modeOverride ?? settings?.defaultCompilationMode ?? 'full-continuity';
  const redactSecrets = redactionOverride ?? settings?.redactSecrets ?? true;
  const excludeBehavior = behaviorOverride ?? settings?.excludeBehavioralContext ?? false;
  const format = formatOverride ?? settings?.outputFormat ?? 'markdown';
  const [budgetDraft, setBudgetDraft] = useState<BudgetDraft | null>(null);
  const budget = settings ? validateBudgetDraft(budgetDraft ?? createBudgetDraft(settings)) : null;

  const [nextRequest, setNextRequest] = useState('');
  const [showSessions, setShowSessions] = useState(false);

  const [phase, setPhase] =
    useState<PopupPhase>('initial');

  const [errorMessage, setErrorMessage] =
    useState<string | null>(null);

  const [result, setResult] =
    useState<PipelineExecutionResult | null>(null);

  const [copied, setCopied] =
    useState(false);

  const [isCopying, setIsCopying] =
    useState(false);

  /**
   * Synchronous operation lock.
   *
   * React state updates alone are not enough
   * to prevent overlapping operations before
   * the next render.
   */
  const operationInProgress =
    useRef(false);

  const busy =
    phase === 'compiling' || isCopying || sourceReading || preferences.loading;

  /**
   * Generated output must never remain
   * copyable after compilation inputs change.
   */
  function invalidateResult() {
    setResult(null);
    setCopied(false);
    setErrorMessage(null);
    setPhase('initial');
  }

  /**
   * Runs the real local ContextOS pipeline.
   *
   * Previous results are invalidated before
   * validation or compilation begins.
   */
  async function handleGenerate() {
    if (operationInProgress.current || busy || !settings || !budget) {
      return;
    }

    invalidateResult();

    if (!rawInput.trim()) {
      setPhase('error');

      setErrorMessage(
        'Paste a conversation or import a file first.',
      );

      return;
    }

    operationInProgress.current = true;

    setPhase('compiling');

    try {
      const { runContextOSPipeline } = await import('../../core/compiler/pipelineOrchestrator');
      const pipelineResult =
        await runContextOSPipeline(
          source,
          buildPipelineOptions(settings, {
            ...budget, mode, format, redactSecrets, excludeBehavioralContext: excludeBehavior,
            nextUserRequest: nextRequest || undefined,
          }),
        );

      setResult(pipelineResult);
      setPhase('completed');
    } catch {
      setResult(null);
      setCopied(false);
      setPhase('error');

      // Do not expose arbitrary exception
      // messages containing private data.
      setErrorMessage(
        'Failed to generate context. Check the conversation input and try again.',
      );
    } finally {
      operationInProgress.current = false;
    }
  }

  /**
   * Copies only the finalized compiled prompt.
   *
   * The privacy status of the actual compiled
   * result determines whether confirmation
   * is required, not the current checkbox value.
   */
  async function handleCopy() {
    if (
      !result ||
      operationInProgress.current
    ) {
      return;
    }

    if (result.compiled.oversized === true || result.tokenReport.oversized) {
      setErrorMessage('Prompt exceeds the configured budget. Review in Workspace before transferring.');
      return;
    }
    if ((result.compiled.partialMessageIds?.length ?? 0) > 0 && !window.confirm('This prompt contains incomplete message excerpts. Copy anyway?')) return;
    operationInProgress.current = true;

    setIsCopying(true);
    setCopied(false);
    setErrorMessage(null);
    setPhase('completed');

    try {
      if (result.redaction === null) {
        const confirmed = window.confirm(
          [
            'Unredacted clipboard export.',
            '',
            'This prompt may contain sensitive credentials, tokens, passwords, or private conversation data.',
            '',
            'Clipboard contents may be accessible to other applications or clipboard history services.',
            '',
            'Do you want to copy the unredacted context anyway?',
          ].join('\n'),
        );

        if (!confirmed) {
          return;
        }
      }

      await navigator.clipboard.writeText(
        result.finalPrompt,
      );

      setCopied(true);
    } catch {
      setPhase('clipboard-failure');

      setErrorMessage(
        'Clipboard write failed. Generate the context in Workspace to inspect or export it.',
      );
    } finally {
      operationInProgress.current = false;

      setIsCopying(false);
    }
  }

  function handleOpenWorkspace() {
    const url =
      browser.runtime.getURL(
        '/workspace.html',
      );

    window.open(
      url,
      '_blank',
      'noopener,noreferrer',
    );
  }

  async function handleSourceHandoff() {
    if (busy || operationInProgress.current || !rawInput.trim()) return;
    if (!window.confirm('Send the selected raw conversation to Workspace using temporary browser-session storage? It may contain private data. Unopened handoffs expire after five minutes and may remain in browser-session memory until consumed, a later handoff cleans up expired records, or browser restart.')) return;
    operationInProgress.current = true;
    setIsCopying(true);
    setErrorMessage(null);
    try { await openWorkspaceWithSource(source); }
    catch { setErrorMessage('Unable to send source to Workspace. Select one conversation or import the source directly there (handoff limit: 1 MiB).'); }
    finally { operationInProgress.current = false; setIsCopying(false); }
  }

  function handleOpenOptions() {
    void browser.runtime.openOptionsPage();
  }

  const oversized =
    result !== null &&
    (
      result.compiled.oversized === true ||
      result.tokenReport.oversized
    );

  return (
    <main
      aria-busy={busy}
      data-context-theme={settings?.theme ?? 'dark'}
      className="w-[400px] max-w-full min-h-[460px] bg-zinc-950 text-zinc-100 p-4 font-sans flex flex-col gap-3"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="h-2.5 w-2.5 rounded-full bg-emerald-400" />

          <h1 className="text-sm font-semibold tracking-tight">
            ContextOS
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <StatusBadge
            tone={
              phase === 'error' ||
                phase === 'clipboard-failure'
                ? 'amber'
                : phase === 'completed'
                  ? 'emerald'
                  : 'slate'
            }
            label={
              phase === 'compiling'
                ? 'Compiling...'
                : isCopying
                  ? 'Copying...'
                  : phase === 'clipboard-failure'
                    ? 'Copy failed'
                    : phase === 'completed'
                      ? 'Ready'
                      : phase === 'error'
                        ? 'Error'
                        : 'Local'
            }
          />

          <button
            type="button"
            onClick={handleOpenOptions}
            disabled={busy}
            className="text-xs text-zinc-400 hover:text-zinc-200 px-1.5 py-0.5 rounded border border-zinc-800 disabled:opacity-50"
          >
            Settings
          </button>
        </div>
      </header>

      {preferences.error ? <div><ErrorBanner message={preferences.error} /><button type="button" disabled={busy} onClick={preferences.retry}>Retry settings</button></div> : null}
      {preferences.loading ? <p role="status" className="text-xs">Loading settings…</p> : null}
      {errorMessage ? (
        <ErrorBanner
          message={errorMessage}
        />
      ) : null}

      <section className="flex flex-col gap-1.5">
        <label
          htmlFor="conversation-input"
          className="text-xs font-medium text-zinc-400"
        >
          Import Conversation (Text, Markdown, or JSON)
        </label>

        <textarea
          id="conversation-input"
          value={rawInput}
          disabled={busy}
          onChange={(e) => {
            if (operationInProgress.current) {
              return;
            }

            setSource({ rawContent: e.target.value, captureMethod: source.captureMethod === 'html-conversion' ? 'html-conversion' : 'text-paste', conversationId: source.captureMethod === 'text-paste' ? source.conversationId : undefined });

            invalidateResult();
          }}
          placeholder="Paste conversation transcript or JSON export..."
          rows={5}
          className="w-full rounded-md bg-zinc-900 border border-zinc-800 p-2.5 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
        />
        <p className="text-xs text-zinc-400">For a permitted conversation, select the text you want to transfer, right-click and choose Send selected text to ContextOS. Workspace opens for review. Official exports and paste are also supported.</p>
        <CaptureImporter source={source} disabled={busy} onReadingChange={(reading) => {
          operationInProgress.current = reading; setSourceReading(reading); if (reading) invalidateResult();
        }} onChange={(value) => { setSource(value); invalidateResult(); }} />
        {settings ? <CompilationControls settings={settings} format={format} disabled={busy} budgetDraft={budgetDraft} onBudget={(draft) => { if (operationInProgress.current) return; setBudgetDraft(draft); invalidateResult(); }} onFormat={(value) => { if (operationInProgress.current) return; setFormat(value); invalidateResult(); }} /> : null}
      </section>

      <label className="block text-xs">Optional Next User Request
        <input className="block w-full rounded border border-zinc-800 bg-zinc-900 p-2" value={nextRequest} disabled={busy} onChange={(event) => { if (operationInProgress.current) return; setNextRequest(event.target.value); invalidateResult(); }} />
      </label>
      <section className="grid grid-cols-2 gap-2 text-xs">
        <div className="flex flex-col gap-1">
          <label
            htmlFor="transfer-mode"
            className="text-zinc-400"
          >
            Transfer Mode
          </label>

          <select
            id="transfer-mode"
            value={mode}
            disabled={busy}
            onChange={(e) => {
              if (
                operationInProgress.current
              ) {
                return;
              }

              setMode(
                e.target.value as CompilationMode,
              );

              invalidateResult();
            }}
            className="rounded bg-zinc-900 border border-zinc-800 px-2 py-1.5 text-zinc-100 disabled:opacity-50"
          >
            <option value="full-continuity">
              Full Continuity
            </option>

            <option value="focused-continuity">
              Focused Continuity
            </option>

            <option value="raw">
              Raw Transcript
            </option>
          </select>
        </div>

        <div className="flex flex-col justify-end gap-1">
          <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={redactSecrets}
              disabled={busy}
              onChange={(e) => {
                if (
                  operationInProgress.current
                ) {
                  return;
                }

                setRedactSecrets(
                  e.target.checked,
                );

                invalidateResult();
              }}
              className="rounded border-zinc-700 bg-zinc-900 disabled:opacity-50"
            />

            Redact secrets
          </label>

          <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={excludeBehavior}
              disabled={busy}
              onChange={(e) => {
                if (
                  operationInProgress.current
                ) {
                  return;
                }

                setExcludeBehavior(
                  e.target.checked,
                );

                invalidateResult();
              }}
              className="rounded border-zinc-700 bg-zinc-900 disabled:opacity-50"
            />

            Exclude behavior
          </label>
        </div>
      </section>

      <section
        aria-label="Privacy information"
        className="flex flex-col gap-1"
      >
        <p className="text-[11px] leading-relaxed text-zinc-500">
          {PRIVACY_DETECTION_DISCLAIMER}
        </p>

        {!redactSecrets ? (
          <p className="text-[11px] leading-relaxed text-amber-400">
            Secret redaction is disabled.
            Generated context may contain private
            or sensitive information.
          </p>
        ) : null}

        {excludeBehavior ? (
          <p className="text-[11px] leading-relaxed text-zinc-500">
            Behavioral profile and style examples
            are excluded from the compiled prompt.
            Preferences may still appear in the
            original conversation transcript.
          </p>
        ) : null}
      </section>

      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={() => void handleGenerate()}
          disabled={busy || !settings || !budget}
          className="flex-1 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-3 py-2 text-xs font-semibold text-white transition-colors"
        >
          {phase === 'compiling'
            ? 'Generating...'
            : 'Generate Context'}
        </button>

        <button
          type="button"
          onClick={() => void handleCopy()}
          disabled={!result || busy}
          className="rounded-md bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 px-3 py-2 text-xs font-medium text-zinc-100 transition-colors"
        >
          {isCopying
            ? 'Copying...'
            : copied
              ? 'Copied!'
              : 'Copy Context'}
        </button>
      </div>

      {result ? (
        <section
          aria-label="Capture Result"
          aria-live="polite"
          className="rounded-md bg-zinc-900 border border-zinc-800 p-2.5 text-xs flex flex-col gap-1"
        >
          {result.captured.title ? <p className="break-words">Title: {result.captured.title}</p> : null}
          {result.captured.sourceFilename ? <p className="break-all">Source: {result.captured.sourceFilename}</p> : null}
          <div className="flex justify-between text-zinc-300 font-medium">
            <span>
              Platform: {result.captured.platform}
            </span>

            <span>
              {result.captured.messages.length} messages
            </span>
          </div>

          <div className="flex justify-between text-zinc-400">
            <span>
              ~{result.tokenReport.estimatedTokenCount} tokens
            </span>

            <span>
              {result.compiled.protocolVersion}
            </span>
          </div>

          <div className="flex justify-between text-zinc-400">
            <span>
              Completeness verified
            </span>

            <span>
              {result.cir.captureMetadata
                .completenessVerified
                ? 'Yes'
                : 'No'}
            </span>
          </div>

          <div className="flex justify-between text-zinc-400">
            <span>
              Privacy applied
            </span>

            <span
              className={
                result.redaction !== null
                  ? 'text-emerald-400'
                  : 'text-amber-400'
              }
            >
              {result.redaction !== null
                ? 'Yes'
                : 'No'}
            </span>
          </div>

          <div className="flex justify-between text-zinc-400">
            <span>
              Redactions
            </span>

            <span>
              {result.redaction?.findings.length ?? 0}
            </span>
          </div>

          {result.redaction === null ? (
            <p className="text-amber-400 mt-1">
              This context is unredacted.
              Copying requires confirmation.
            </p>
          ) : null}

          {result.captured.completeness.warnings.length > 0 ? <details><summary>Capture warnings ({result.captured.completeness.warnings.length})</summary><ul>{result.captured.completeness.warnings.map((warning, index) => <li key={index}>{warning.code}</li>)}</ul></details> : null}
          <p>Prompt budget: {result.tokenReport.estimatedTokenCount.toLocaleString()} / {result.tokenReport.availablePromptBudgetTokens.toLocaleString()} tokens</p>
          {oversized ? (
            <div
              role="alert"
              className="text-amber-400 mt-1"
            >
              <p className="font-medium">
                Context exceeds the configured token budget.
              </p>

              <p>
                {result.compiled.mode === 'focused-continuity' ? 'Focused mode is already active. Review speaker boundaries, source size or destination budget.' : 'Use Focused Continuity or reduce the source conversation before transferring it.'}
              </p>
            </div>
          ) : null}

          {copied ? (
            <p
              role="status"
              className="text-emerald-400 mt-1"
            >
              Context copied to clipboard.
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="rounded border border-zinc-800 p-2">
        <button type="button" className="text-xs" disabled={busy || !settings || !budget} aria-expanded={showSessions} onClick={() => { setShowSessions((value) => !value); }}>{showSessions ? 'Hide saved sessions' : 'Manage saved sessions'}</button>
        {showSessions && settings && budget ? <Suspense fallback={<p role="status">Loading session manager…</p>}><SessionManager settings={{ ...settings, ...budget, outputFormat: format, redactSecrets, excludeBehavioralContext: excludeBehavior }} conversation={result?.cir ?? null} disabled={busy} nextRequest={nextRequest} /></Suspense> : null}
      </section>
      <footer className="mt-auto pt-2 border-t border-zinc-800 flex flex-wrap gap-2 justify-between items-center text-[11px] text-zinc-500">
        <span>
          Local-first · Zero external APIs
        </span>

        <button type="button" disabled={busy || !rawInput.trim()} onClick={() => void handleSourceHandoff()} className="text-indigo-400 disabled:opacity-50">Send source to Workspace</button>
        <button
          type="button"
          onClick={handleOpenWorkspace}
          disabled={busy}
          className="text-indigo-400 hover:text-indigo-300 font-medium disabled:opacity-50"
        >
          Open Workspace →
        </button>
      </footer>
    </main>
  );
}

export default App;
