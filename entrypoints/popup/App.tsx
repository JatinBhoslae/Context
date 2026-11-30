import { useState } from 'react';
import { ErrorBanner } from '../../components/ErrorBanner';
import { StatusBadge } from '../../components/StatusBadge';
import {
  runContextOSPipeline,
  type PipelineExecutionResult,
} from '../../core/compiler/pipelineOrchestrator';
import type { CompilationMode } from '../../types/compiler';

type PopupPhase = 'initial' | 'compiling' | 'completed' | 'error' | 'clipboard-failure';

export function App() {
  const [rawInput, setRawInput] = useState('');
  const [mode, setMode] = useState<CompilationMode>('full-continuity');
  const [redactSecrets, setRedactSecrets] = useState(true);
  const [excludeBehavior, setExcludeBehavior] = useState(false);
  const [phase, setPhase] = useState<PopupPhase>('initial');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<PipelineExecutionResult | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleGenerate() {
    if (!rawInput.trim()) {
      setPhase('error');
      setErrorMessage('Paste a conversation or import a file first.');
      return;
    }
    setPhase('compiling');
    setErrorMessage(null);
    setCopied(false);

    try {
      const pipelineResult = await runContextOSPipeline(
        { rawContent: rawInput },
        {
          mode,
          redactSecrets,
          excludeBehavioralContext: excludeBehavior,
        },
      );
      setResult(pipelineResult);
      setPhase('completed');
    } catch (err) {
      setPhase('error');
      setErrorMessage(err instanceof Error ? err.message : 'Failed to generate context.');
    }
  }

  async function handleCopy() {
    if (!result) {
      return;
    }
    try {
      await navigator.clipboard.writeText(result.finalPrompt);
      setCopied(true);
    } catch {
      setPhase('clipboard-failure');
      setErrorMessage('Clipboard write failed. Use the Workspace view to copy manually.');
    }
  }

  function handleOpenWorkspace() {
    const url = browser.runtime.getURL('/workspace.html');
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  function handleOpenOptions() {
    void browser.runtime.openOptionsPage();
  }

  return (
    <main className="w-[400px] min-h-[460px] bg-zinc-950 text-zinc-100 p-4 font-sans flex flex-col gap-3">
      <header className="flex items-center justify-between border-b border-zinc-800 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
          <h1 className="text-sm font-semibold tracking-tight">ContextOS</h1>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge
            tone={
              phase === 'error' || phase === 'clipboard-failure'
                ? 'amber'
                : phase === 'completed'
                  ? 'emerald'
                  : 'slate'
            }
            label={
              phase === 'compiling'
                ? 'Compiling...'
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
            className="text-xs text-zinc-400 hover:text-zinc-200 px-1.5 py-0.5 rounded border border-zinc-800"
          >
            Settings
          </button>
        </div>
      </header>

      {errorMessage ? <ErrorBanner message={errorMessage} /> : null}

      <section className="flex flex-col gap-1.5">
        <label htmlFor="conversation-input" className="text-xs font-medium text-zinc-400">
          Import Conversation (Text, Markdown, or JSON)
        </label>
        <textarea
          id="conversation-input"
          value={rawInput}
          onChange={(e) => {
            setRawInput(e.target.value);
          }}
          placeholder="Paste conversation transcript or JSON export..."
          rows={5}
          className="w-full rounded-md bg-zinc-900 border border-zinc-800 p-2.5 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
      </section>

      <section className="grid grid-cols-2 gap-2 text-xs">
        <div className="flex flex-col gap-1">
          <label htmlFor="transfer-mode" className="text-zinc-400">
            Transfer Mode
          </label>
          <select
            id="transfer-mode"
            value={mode}
            onChange={(e) => {
              setMode(e.target.value as CompilationMode);
            }}
            className="rounded bg-zinc-900 border border-zinc-800 px-2 py-1.5 text-zinc-100"
          >
            <option value="full-continuity">Full Continuity</option>
            <option value="focused-continuity">Focused Continuity</option>
            <option value="raw">Raw Transcript</option>
          </select>
        </div>
        <div className="flex flex-col justify-end gap-1">
          <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={redactSecrets}
              onChange={(e) => {
                setRedactSecrets(e.target.checked);
              }}
              className="rounded border-zinc-700 bg-zinc-900"
            />
            Redact secrets
          </label>
          <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={excludeBehavior}
              onChange={(e) => {
                setExcludeBehavior(e.target.checked);
              }}
              className="rounded border-zinc-700 bg-zinc-900"
            />
            Exclude behavior
          </label>
        </div>
      </section>

      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={() => void handleGenerate()}
          disabled={phase === 'compiling'}
          className="flex-1 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-3 py-2 text-xs font-semibold text-white transition-colors"
        >
          {phase === 'compiling' ? 'Generating...' : 'Generate Context'}
        </button>
        <button
          type="button"
          onClick={() => void handleCopy()}
          disabled={!result}
          className="rounded-md bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 px-3 py-2 text-xs font-medium text-zinc-100 transition-colors"
        >
          {copied ? 'Copied!' : 'Copy Context'}
        </button>
      </div>

      {result ? (
        <section
          aria-label="Capture Result"
          className="rounded-md bg-zinc-900 border border-zinc-800 p-2.5 text-xs flex flex-col gap-1"
        >
          <div className="flex justify-between text-zinc-300 font-medium">
            <span>Platform: {result.captured.platform}</span>
            <span>{result.captured.messages.length} messages</span>
          </div>
          <div className="flex justify-between text-zinc-400">
            <span>~{result.tokenReport.estimatedTokenCount} tokens</span>
            <span>{result.compiled.protocolVersion}</span>
          </div>
          {result.tokenReport.oversized ? (
            <p className="text-amber-400 mt-1">{result.tokenReport.warnings[0]}</p>
          ) : null}
        </section>
      ) : null}

      <footer className="mt-auto pt-2 border-t border-zinc-800 flex justify-between items-center text-[11px] text-zinc-500">
        <span>Local-first · Zero external APIs</span>
        <button
          type="button"
          onClick={handleOpenWorkspace}
          className="text-indigo-400 hover:text-indigo-300 font-medium"
        >
          Open Workspace →
        </button>
      </footer>
    </main>
  );
}

export default App;
