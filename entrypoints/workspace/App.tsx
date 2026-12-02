import { handoffToken, takeWorkspaceSource } from '../../utils/workspaceHandoff';
import { describeCaptureQuality } from '../../core/capture/captureQuality';
import { CaptureImporter } from '../../components/CaptureImporter';
import { CompilationControls } from '../../components/CompilationControls';
import { createBudgetDraft, validateBudgetDraft, type BudgetDraft } from '../../utils/budgetDraft';
import { useCompilationPreferences } from '../../utils/useCompilationPreferences';
import { buildPipelineOptions } from '../../utils/compilationSettings';
import type { CaptureInput } from '../../types/capture';
import type { CompilerFormat } from '../../types/compiler';

import { useEffect, useRef, useState, lazy, Suspense } from 'react';

import {
  exportRawCIRJson,
  exportRedactedCIRJson,
  PRIVACY_DETECTION_DISCLAIMER,
} from '../../core/privacy/privacyEngine';

import type { PipelineExecutionResult } from '../../core/compiler/pipelineOrchestrator';

import { computeContentHash } from '../../core/integrity/contentHash';

import type { CompilationMode } from '../../types/compiler';

const SessionManager = lazy(() => import('../../components/SessionManager'));

type WorkspaceTab =
  | 'prompt'
  | 'transcript'
  | 'dna'
  | 'behavior'
  | 'state'
  | 'integrity'
  | 'artifacts'
  | 'timeline'
  | 'capture';

type JsonExportKind = 'raw' | 'redacted';

interface JsonExportMetadata {
  filename: string;
  privacyApplied: boolean;
  redactionCount: number;
  characterCount: number;
  contentIntegrityHash: string;
  notice: string;
}

export function App() {
  const [source, setSource] = useState<CaptureInput>({ rawContent: '', captureMethod: 'text-paste' });
  const rawInput = source.rawContent;
  const [sourceReading, setSourceReading] = useState(false);
  const [handoff] = useState(() => handoffToken(window.location.hash));
  const [handoffLoading, setHandoffLoading] = useState(handoff !== null);
  const handoffPromise = useRef<Promise<CaptureInput> | null>(null);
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

  const [activeTab, setActiveTab] =
    useState<WorkspaceTab>('prompt');

  const [searchQuery, setSearchQuery] =
    useState('');

  const [result, setResult] =
    useState<PipelineExecutionResult | null>(null);

  const [error, setError] =
    useState<string | null>(() => window.location.hash === '#selection-error' ? 'Unable to import selected text. Select nonempty text on a permitted page, or paste or import it manually.' : null);

  const [isCompiling, setIsCompiling] =
    useState(false);

  const [copyStatus, setCopyStatus] = useState('');
  const [isExporting, setIsExporting] =
    useState(false);

  const [jsonExports, setJsonExports] =
    useState<
      Partial<Record<JsonExportKind, JsonExportMetadata>>
    >({});

  const operationInProgress = useRef(false);
  const busy = isCompiling || isExporting || sourceReading || preferences.loading || handoffLoading;
  const [showSessions, setShowSessions] = useState(false);
  useEffect(() => {
    if (!handoff) return;
    let cancelled = false;
    handoffPromise.current ??= takeWorkspaceSource(handoff);
    void handoffPromise.current.then((incoming) => {
      if (!cancelled) setSource(incoming);
    }).catch(() => {
      if (!cancelled) setError('Workspace handoff expired or could not be opened. Import the source again.');
    }).finally(() => {
      if (!cancelled) { setHandoffLoading(false); window.history.replaceState(null, '', window.location.pathname + window.location.search); }
    });
    return () => { cancelled = true; };
  }, [handoff]);

  /**
   * Previously generated output must not remain
   * exportable after compilation inputs change.
   */
  function invalidateResult() {
    setResult(null);
    setError(null);
    setJsonExports({});
    setSearchQuery('');
    setCopyStatus('');
  }

  async function handleRun() {
    if (busy || operationInProgress.current || !settings || !budget) return;
    operationInProgress.current = true;

    invalidateResult();
    setIsCompiling(true);

    try {
      const { runContextOSPipeline } = await import('../../core/compiler/pipelineOrchestrator');
      const res = await runContextOSPipeline(
        source,
        buildPipelineOptions(settings, {
          ...budget, mode, format, redactSecrets,
          excludeBehavioralContext: excludeBehavior,
          nextUserRequest: nextRequest || undefined,
        }),
      );

      setResult(res);
      setActiveTab('prompt');
    } catch {
      setError('Failed to compile context. Check the conversation and selected import.');
    } finally {
      operationInProgress.current = false;
      setIsCompiling(false);
    }
  }

  /**
   * Initiates a local browser download.
   *
   * The object URL is released after the
   * browser has had time to consume it.
   */
  function handleDownload(
    content: string,
    filename: string,
    mimeType: string,
  ) {
    const blob = new Blob(
      [content],
      { type: mimeType },
    );

    const url = URL.createObjectURL(blob);

    const anchor =
      document.createElement('a');

    try {
      anchor.href = url;
      anchor.download = filename;
      anchor.style.display = 'none';

      document.body.appendChild(anchor);

      anchor.click();
    } finally {
      anchor.remove();

      window.setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 1000);
    }
  }

  /**
   * Exports the exact compiled prompt.
   *
   * Unredacted prompts require explicit
   * user confirmation before downloading.
   */
  function handlePromptExport(
    format: 'md' | 'txt',
  ) {
    if (!result || busy || operationInProgress.current) return;

    setError(null);

    try {
      if (result.compiled.oversized === true || result.tokenReport.oversized) {
        if (!window.confirm('This prompt exceeds the configured budget and is not ready for transfer. Download for inspection only?')) return;
      } else if ((result.compiled.partialMessageIds?.length ?? 0) > 0) {
        if (!window.confirm('This prompt contains incomplete message excerpts. Review omitted context before transferring. Download anyway?')) return;
      }
      if (result.redaction === null) {
        const confirmed = window.confirm(
          [
            'Unredacted prompt export.',
            '',
            'This prompt may contain sensitive credentials or private conversation data.',
            '',
            'Do you want to download it anyway?',
          ].join('\n'),
        );

        if (!confirmed) return;
      }

      handleDownload(
        result.finalPrompt,
        `contextos-prompt.${format}`,

        format === 'md'
          ? 'text/markdown;charset=utf-8'
          : 'text/plain;charset=utf-8',
      );
    } catch {
      setError(
        'Prompt export failed. No successful download could be confirmed.',
      );
    }
  }

  /** Copy the exact finalized prompt, never filtered preview lines or raw CIR. */
  async function handleCopyPrompt(): Promise<void> {
    if (!result || busy || operationInProgress.current) return;
    if (result.compiled.oversized === true || result.tokenReport.oversized) return;
    if ((result.compiled.partialMessageIds?.length ?? 0) > 0 && !window.confirm('This prompt contains incomplete message excerpts. Review omissions before copying. Copy anyway?')) return;
    if (result.redaction === null && !window.confirm('Copy unredacted context? Clipboard history and other applications may retain sensitive data.')) return;
    operationInProgress.current = true;
    setIsExporting(true);
    setError(null);
    setCopyStatus('');
    try {
      await navigator.clipboard.writeText(result.finalPrompt);
      setCopyStatus('Context copied. Paste into a fresh destination chat when ready.');
    } catch {
      setError('Clipboard write failed. Use Export .md or .txt instead.');
    } finally {
      operationInProgress.current = false;
      setIsExporting(false);
    }
  }

  /**
   * Raw and redacted JSON use the same
   * export integrity workflow.
   *
   * Hashes describe the exact serialized
   * JSON being downloaded, not the original
   * CIR or the compiled CRP prompt.
   */
  async function handleJsonExport(
    kind: JsonExportKind,
  ) {
    if (!result || busy || operationInProgress.current) return;

    operationInProgress.current = true;
    setError(null);
    setIsExporting(true);

    try {
      let json: string;
      let notice: string;
      let redactionCount: number;

      const privacyApplied =
        kind === 'redacted';

      const filename = privacyApplied
        ? 'contextos-cir-redacted.json'
        : 'contextos-cir-raw.json';

      if (privacyApplied) {
        const exported =
          exportRedactedCIRJson(result.cir);

        json = exported.json;

        notice = exported.disclaimer;

        redactionCount =
          exported.redactionCount;
      } else {
        const exported =
          exportRawCIRJson(result.cir);

        const confirmed = window.confirm(
          [
            exported.warning,
            '',
            'The original CIR may contain private messages, API keys, passwords, tokens, and other sensitive information.',
            '',
            'Prompt privacy settings do not apply to raw CIR exports.',
            '',
            'Do you want to download the unredacted JSON?',
          ].join('\n'),
        );

        if (!confirmed) return;

        json = exported.json;

        notice = exported.warning;

        redactionCount = 0;
      }

      const contentIntegrityHash =
        await computeContentHash(json);

      const metadata: JsonExportMetadata = {
        filename,
        privacyApplied,
        redactionCount,
        characterCount: json.length,
        contentIntegrityHash,
        notice,
      };

      handleDownload(
        json,
        filename,
        'application/json;charset=utf-8',
      );

      // Only publish metadata after the
      // browser download has been initiated.
      setJsonExports((previous) => ({
        ...previous,
        [kind]: metadata,
      }));
    } catch {
      // Avoid displaying arbitrary exception
      // messages that might contain private data.
      setError(
        'JSON export failed. No successful download could be confirmed.',
      );
    } finally {
      operationInProgress.current = false;
      setIsExporting(false);
    }
  }

  return (
    <main
      aria-busy={busy}
      data-context-theme={settings?.theme ?? 'dark'}
      className="min-h-screen bg-zinc-950 text-zinc-100 p-6 font-sans max-w-6xl mx-auto flex flex-col gap-6"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">
            ContextOS Workspace
          </h1>

          <p className="text-xs text-zinc-400">
            Review and transfer context between AI conversations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Compilation mode"
            value={mode}
            disabled={busy}
            onChange={(e) => {
              if (operationInProgress.current) return;
              setMode(
                e.target.value as CompilationMode,
              );

              invalidateResult();
            }}
            className="rounded bg-zinc-900 border border-zinc-800 px-3 py-1.5 text-xs disabled:opacity-50"
          >
            <option value="full-continuity">
              Full Continuity
            </option>

            <option value="focused-continuity">
              Focused Continuity
            </option>

            <option value="raw">
              Raw Mode
            </option>
          </select>

          <button
            type="button"
            disabled={busy || !settings || !budget}
            onClick={() => void handleRun()}
            className="rounded-md bg-indigo-600 hover:bg-indigo-500 px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {isCompiling
              ? 'Compiling...'
              : 'Compile Context'}
          </button>
        </div>
      </header>

      {preferences.error ? <div role="alert">{preferences.error} <button type="button" disabled={busy} onClick={preferences.retry}>Retry settings</button></div> : null}
      {preferences.loading ? <p role="status">Loading settings…</p> : null}
      {error ? (
        <div
          role="alert"
          className="rounded-md bg-red-950/60 border border-red-800 p-3 text-xs text-red-200"
        >
          {error}
        </div>
      ) : null}

      <section aria-label="Transfer workflow" className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
        <div className="rounded border border-zinc-700 p-3"><strong>1. Import</strong><p className="mt-1 text-zinc-400">Paste labeled turns, import an export, or review selected text.</p></div>
        <div className="rounded border border-zinc-700 p-3"><strong>2. Compile</strong><p className="mt-1 text-zinc-400">Full retains history; Focused selects evidence to fit a budget; Raw omits derived context.</p></div>
        <div className="rounded border border-zinc-700 p-3"><strong>3. Review &amp; transfer</strong><p className="mt-1 text-zinc-400">Check attribution, privacy and omissions. Copy or download the compiled prompt.</p></div>
      </section>
      <section className="rounded border border-zinc-800 p-3">
        <button type="button" disabled={busy || !settings || !budget} aria-expanded={showSessions} onClick={() => { setShowSessions((value) => !value); }}>
          {showSessions ? 'Hide saved sessions' : 'Manage saved sessions'}
        </button>
        {showSessions && settings && budget ? <Suspense fallback={<p role="status">Loading session manager…</p>}><SessionManager settings={{ ...settings, ...budget, outputFormat: format, redactSecrets, excludeBehavioralContext: excludeBehavior }} conversation={result?.cir ?? null} disabled={busy} nextRequest={nextRequest} /></Suspense> : null}
      </section>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="min-w-0 flex flex-col gap-3">
          <label
            htmlFor="workspace-source"
            className="text-xs font-medium text-zinc-400"
          >
            Source Transcript / JSON
          </label>

          <textarea
            id="workspace-source"
            value={rawInput}
            disabled={busy}
            onChange={(e) => {
              if (operationInProgress.current) return;
              setSource({ rawContent: e.target.value, captureMethod: source.captureMethod === 'user-selection' ? 'user-selection' : source.captureMethod === 'html-conversion' ? 'html-conversion' : 'text-paste', conversationId: source.captureMethod === 'text-paste' ? source.conversationId : undefined });
              invalidateResult();
            }}
            rows={10}
            placeholder="Paste conversation..."
            className="w-full rounded-md bg-zinc-900 border border-zinc-800 p-3 text-xs font-mono disabled:opacity-50"
          />
          <CaptureImporter source={source} disabled={busy} onReadingChange={(reading) => {
            operationInProgress.current = reading; setSourceReading(reading); if (reading) invalidateResult();
          }} onChange={(value) => { setSource(value); invalidateResult(); }} />
          {settings ? <CompilationControls settings={settings} format={format} disabled={busy} budgetDraft={budgetDraft} onBudget={(draft) => { if (operationInProgress.current) return; setBudgetDraft(draft); invalidateResult(); }} onFormat={(value) => { if (operationInProgress.current) return; setFormat(value); invalidateResult(); }} /> : null}

          <label
            htmlFor="workspace-next-request"
            className="text-xs font-medium text-zinc-400"
          >
            Optional Next User Request
          </label>

          <input
            id="workspace-next-request"
            type="text"
            value={nextRequest}
            disabled={busy}
            onChange={(e) => {
              if (operationInProgress.current) return;
              setNextRequest(e.target.value);
              invalidateResult();
            }}
            placeholder="e.g., Continue with step 2..."
            className="w-full rounded-md bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs disabled:opacity-50"
          />

          <div className="flex flex-wrap gap-4 text-xs text-zinc-300">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={redactSecrets}
                disabled={busy}
                onChange={(e) => {
                  if (operationInProgress.current) return;
                  setRedactSecrets(
                    e.target.checked,
                  );

                  invalidateResult();
                }}
              />

              Redact secrets
            </label>

            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={excludeBehavior}
                disabled={busy}
                onChange={(e) => {
                  if (operationInProgress.current) return;
                  setExcludeBehavior(
                    e.target.checked,
                  );

                  invalidateResult();
                }}
              />

              Exclude behavior
            </label>
          </div>

          <p className="text-[11px] leading-relaxed text-zinc-500">
            These settings control the compiled
            prompt. The original local CIR and
            inspection views may contain sensitive
            information.
          </p>

          <div className="rounded-md border border-zinc-800 bg-zinc-900 p-3 text-[11px] leading-relaxed text-zinc-400">
            <p className="font-semibold text-zinc-300 mb-1">
              Privacy notice
            </p>

            {PRIVACY_DETECTION_DISCLAIMER}
          </div>
        </section>

        <section className="min-w-0 lg:col-span-2 flex flex-col gap-3">
          <nav aria-label="Context inspection" className="flex flex-wrap gap-2 border-b border-zinc-800 pb-2 text-xs">
            {(
              [
                ['prompt', 'Prompt Preview'],
                ['transcript', 'Transcript'],
                ['dna', 'Context DNA & Decisions'],
                ['behavior', 'Behavior & Negative Memory'],
                ['state', 'State & References'],
                ['integrity', 'Integrity & Tokens'],
                ['artifacts', 'Artifacts'],
                ['timeline', 'Timeline'],
                ['capture', 'Capture & Branches'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={activeTab === id}
                onClick={() => {
                  setActiveTab(id);
                }}
                className={`px-3 py-1.5 rounded ${activeTab === id
                    ? 'bg-zinc-800 text-white font-medium'
                    : 'text-zinc-400 hover:text-zinc-200'
                  }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {result ? <section aria-label="Capture quality and budget" className="rounded border border-zinc-700 p-3 text-xs space-y-1">
            {describeCaptureQuality(result.captured).map((note) => <p key={note}>{note}</p>)}
            <p className="font-medium">Prompt budget: {result.tokenReport.estimatedTokenCount.toLocaleString()} / {result.tokenReport.availablePromptBudgetTokens.toLocaleString()} tokens</p>
            <progress aria-label="Estimated prompt budget utilization" className="block w-full h-2 accent-indigo-500" max={result.tokenReport.availablePromptBudgetTokens} value={Math.min(result.tokenReport.estimatedTokenCount, result.tokenReport.availablePromptBudgetTokens)} />
            <p className="text-zinc-400">Local tokenizer estimate only; destination model overhead may differ.</p>
            {result.compiled.oversized === true || result.tokenReport.oversized ? <p role="alert" className="text-amber-300">Over budget — not ready for transfer. Review source or budget.</p> : null}
            {(result.compiled.partialMessageIds?.length ?? 0) > 0 ? <p role="status" className="text-amber-300">Incomplete excerpts from {result.compiled.partialMessageIds?.length} message(s). Full source remains local. Review omissions.</p> : null}
          </section> : null}
          {result ? (
            <div role="region" aria-label="Context inspection preview" tabIndex={0} className="rounded-md bg-zinc-900 border border-zinc-800 p-4 text-xs overflow-auto max-h-[540px]">
              {activeTab === 'prompt' ? (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      type="text"
                      aria-label="Filter prompt lines"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(
                          e.target.value,
                        );
                      }}
                      placeholder="Filter prompt lines..."
                      className="rounded bg-zinc-950 border border-zinc-800 px-2.5 py-1 text-xs w-64"
                    />

                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={busy || result.tokenReport.oversized || result.compiled.oversized === true} onClick={() => { void handleCopyPrompt(); }} className="px-3 py-1 rounded bg-indigo-600 text-white font-semibold disabled:opacity-50">Copy compiled context</button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          handlePromptExport('md');
                        }}
                        className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50"
                      >
                        Export .md
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          handlePromptExport('txt');
                        }}
                        className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50"
                      >
                        Export .txt
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          void handleJsonExport(
                            'redacted',
                          );
                        }}
                        className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-emerald-300 disabled:opacity-50"
                      >
                        Export Redacted .json
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          void handleJsonExport(
                            'raw',
                          );
                        }}
                        className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-amber-300 disabled:opacity-50"
                      >
                        Export Raw .json
                      </button>
                    </div>
                  </div>

                  {copyStatus ? <p role="status" className="text-emerald-300">{copyStatus}</p> : null}
                  <p className="text-[11px] leading-relaxed text-zinc-400">
                    Prompt downloads preserve the exact compiled format; the file extension does not convert it.
                    JSON exports contain the CIR, not just the compiled prompt.
                    Redacted JSON applies secret
                    detection independently of the
                    prompt settings.
                  </p>

                  {result.redaction === null ? (
                    <div className="rounded-md border border-amber-800/60 bg-amber-950/30 p-3 text-[11px] text-amber-200">
                      Secret redaction is disabled
                      for this prompt. Review it
                      carefully before sharing.
                    </div>
                  ) : null}

                  {isExporting ? (
                    <p
                      role="status"
                      className="text-xs text-zinc-400"
                    >
                      Preparing JSON export...
                    </p>
                  ) : null}

                  <div aria-live="polite">
                    {(
                      ['redacted', 'raw'] as const
                    ).map((kind) => {
                      const metadata =
                        jsonExports[kind];

                      if (!metadata) return null;

                      return (
                        <section
                          key={kind}
                          aria-label={`${kind} JSON export metadata`}
                          className={`rounded-md border p-3 mb-2 ${kind === 'redacted'
                              ? 'border-emerald-800/60 bg-emerald-950/20'
                              : 'border-amber-800/60 bg-amber-950/20'
                            }`}
                        >
                          <h2 className="font-semibold text-xs mb-2">
                            {kind === 'redacted'
                              ? 'Redacted JSON Export'
                              : 'Raw JSON Export'}
                          </h2>

                          <p className="text-[11px] text-zinc-400 mb-2">
                            Download initiated
                          </p>

                          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                            <dt className="text-zinc-400">
                              Filename
                            </dt>

                            <dd className="break-all">
                              {metadata.filename}
                            </dd>

                            <dt className="text-zinc-400">
                              Privacy applied
                            </dt>

                            <dd>
                              {metadata.privacyApplied
                                ? 'Yes'
                                : 'No'}
                            </dd>

                            <dt className="text-zinc-400">
                              Redactions
                            </dt>

                            <dd>
                              {metadata.redactionCount}
                            </dd>

                            <dt className="text-zinc-400">
                              Characters
                            </dt>

                            <dd>
                              {metadata.characterCount}
                            </dd>
                          </dl>

                          <p className="mt-2 text-zinc-400 text-[11px]">
                            SHA-256 (exported JSON)
                          </p>

                          <code className="block break-all text-[10px] font-mono mt-1">
                            {metadata.contentIntegrityHash}
                          </code>

                          <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">
                            {metadata.notice}
                          </p>
                        </section>
                      );
                    })}
                  </div>

                  <pre className="whitespace-pre-wrap font-mono text-[11px] text-zinc-200">
                    {searchQuery
                      ? result.finalPrompt
                        .split('\n')
                        .filter((line) =>
                          line
                            .toLowerCase()
                            .includes(
                              searchQuery.toLowerCase(),
                            ),
                        )
                        .join('\n')
                      : result.finalPrompt}
                  </pre>
                </div>
              ) : null}

              {activeTab === 'capture' ? <pre className="whitespace-pre-wrap break-words">{JSON.stringify({ metadata: result.cir.captureMetadata, completeness: result.captured.completeness }, null, 2)}</pre> : null}
              {activeTab === 'timeline' ? <pre className="whitespace-pre-wrap break-words">{JSON.stringify(result.sessionState.timeline, null, 2)}</pre> : null}
              {activeTab === 'artifacts' ? <pre className="whitespace-pre-wrap break-words">{JSON.stringify(result.dna.technicalIndex, null, 2)}</pre> : null}
              {activeTab === 'transcript' ? (
                <pre className="whitespace-pre-wrap font-mono text-[11px]">
                  {JSON.stringify(
                    result.cir.messages,
                    null,
                    2,
                  )}
                </pre>
              ) : null}

              {activeTab === 'dna' ? (
                <pre className="whitespace-pre-wrap font-mono text-[11px]">
                  {JSON.stringify(
                    {
                      decisions:
                        result.dna.decisionLedger,

                      conflicts:
                        result.dna.conflicts,

                      technicalIndex:
                        result.dna.technicalIndex,
                      requirements: result.dna.requirements,
                      constraints: result.dna.constraints,
                      objectives: result.dna.objectives,
                      candidates: result.dna.candidates,
                      instructions: result.dna.instructions,
                      unresolvedQuestions: result.dna.unresolvedQuestions,
                      contextDna: result.dna.contextDna,
                    },
                    null,
                    2,
                  )}
                </pre>
              ) : null}

              {activeTab === 'behavior' ? (
                <pre className="whitespace-pre-wrap font-mono text-[11px]">
                  {JSON.stringify(
                    result.behavior,
                    null,
                    2,
                  )}
                </pre>
              ) : null}

              {activeTab === 'state' ? (
                <pre className="whitespace-pre-wrap font-mono text-[11px]">
                  {JSON.stringify(
                    result.sessionState,
                    null,
                    2,
                  )}
                </pre>
              ) : null}

              {activeTab === 'integrity' ? (
                <pre className="whitespace-pre-wrap font-mono text-[11px]">
                  {JSON.stringify(
                    {
                      integrity: result.integrity,

                      tokenReport:
                        result.tokenReport,

                      compiledPrompt: {
                        characterCount:
                          result.compiled.characterCount,

                        estimatedTokenCount:
                          result.compiled.estimatedTokenCount,

                        contentIntegrityHash:
                          result.compiled.contentIntegrityHash,

                        includedSections:
                          result.compiled.includedSections,

                        omittedSections:
                          result.compiled.omittedSections,

                        partialMessageIds: result.compiled.partialMessageIds ?? [],
                        oversized:
                          result.compiled.oversized,

                        warnings:
                          result.compiled.warnings,
                      },

                      redaction:
                        result.redaction,

                      jsonExports,
                    },
                    null,
                    2,
                  )}
                </pre>
              ) : null}
            </div>
          ) : (
            <div className="rounded-md bg-zinc-900 border border-zinc-800 p-8 text-center text-xs text-zinc-500">
              {isCompiling
                ? 'Compiling conversation locally...'
                : 'Paste a conversation and click Compile Context to inspect all ContextOS engines.'}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

export default App;
