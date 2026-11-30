import { useState } from 'react';
import { exportRawCIRJson, exportRedactedCIRJson } from '../../core/privacy/privacyEngine';
import {
  runContextOSPipeline,
  type PipelineExecutionResult,
} from '../../core/compiler/pipelineOrchestrator';
import type { CompilationMode } from '../../types/compiler';

type WorkspaceTab = 'prompt' | 'transcript' | 'dna' | 'behavior' | 'state' | 'integrity';

export function App() {
  const [rawInput, setRawInput] = useState('');
  const [nextRequest, setNextRequest] = useState('');
  const [mode, setMode] = useState<CompilationMode>('full-continuity');
  const [redactSecrets, setRedactSecrets] = useState(true);
  const [excludeBehavior, setExcludeBehavior] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('prompt');
  const [searchQuery, setSearchQuery] = useState('');
  const [result, setResult] = useState<PipelineExecutionResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleRun() {
    setError(null);
    try {
      const res = await runContextOSPipeline(
        { rawContent: rawInput },
        {
          mode,
          redactSecrets,
          excludeBehavioralContext: excludeBehavior,
          nextUserRequest: nextRequest || undefined,
        },
      );
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Pipeline execution failed.');
    }
  }

  function handleDownload(content: string, filename: string, mimeType: string) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 p-6 font-sans max-w-6xl mx-auto flex flex-col gap-6">
      <header className="flex items-center justify-between border-b border-zinc-800 pb-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">ContextOS Workspace</h1>
          <p className="text-xs text-zinc-400">
            Local-first Conversation Inspection, Context DNA, and CRP v1.0 Compiler
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={mode}
            onChange={(e) => {
              setMode(e.target.value as CompilationMode);
            }}
            className="rounded bg-zinc-900 border border-zinc-800 px-3 py-1.5 text-xs"
          >
            <option value="full-continuity">Full Continuity</option>
            <option value="focused-continuity">Focused Continuity</option>
            <option value="raw">Raw Mode</option>
          </select>
          <button
            type="button"
            onClick={() => void handleRun()}
            className="rounded-md bg-indigo-600 hover:bg-indigo-500 px-4 py-1.5 text-xs font-semibold text-white"
          >
            Compile Context
          </button>
        </div>
      </header>

      {error ? (
        <div className="rounded-md bg-red-950/60 border border-red-800 p-3 text-xs text-red-200">
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="flex flex-col gap-3">
          <label className="text-xs font-medium text-zinc-400">Source Transcript / JSON</label>
          <textarea
            value={rawInput}
            onChange={(e) => {
              setRawInput(e.target.value);
            }}
            rows={10}
            placeholder="Paste conversation..."
            className="w-full rounded-md bg-zinc-900 border border-zinc-800 p-3 text-xs font-mono"
          />
          <label className="text-xs font-medium text-zinc-400">Optional Next User Request</label>
          <input
            type="text"
            value={nextRequest}
            onChange={(e) => {
              setNextRequest(e.target.value);
            }}
            placeholder="e.g., Continue with step 2..."
            className="w-full rounded-md bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs"
          />
          <div className="flex gap-4 text-xs text-zinc-300">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={redactSecrets}
                onChange={(e) => {
                  setRedactSecrets(e.target.checked);
                }}
              />
              Redact secrets
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={excludeBehavior}
                onChange={(e) => {
                  setExcludeBehavior(e.target.checked);
                }}
              />
              Exclude behavior
            </label>
          </div>
        </section>

        <section className="lg:col-span-2 flex flex-col gap-3">
          <nav className="flex gap-2 border-b border-zinc-800 pb-2 text-xs">
            {(
              [
                ['prompt', 'Prompt Preview'],
                ['transcript', 'Transcript'],
                ['dna', 'Context DNA & Decisions'],
                ['behavior', 'Behavior & Negative Memory'],
                ['state', 'State & References'],
                ['integrity', 'Integrity & Tokens'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveTab(id);
                }}
                className={`px-3 py-1.5 rounded ${
                  activeTab === id
                    ? 'bg-zinc-800 text-white font-medium'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {result ? (
            <div className="rounded-md bg-zinc-900 border border-zinc-800 p-4 text-xs overflow-auto max-h-[540px]">
              {activeTab === 'prompt' ? (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                      }}
                      placeholder="Filter prompt lines..."
                      className="rounded bg-zinc-950 border border-zinc-800 px-2.5 py-1 text-xs w-64"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          handleDownload(
                            result.finalPrompt,
                            'contextos-prompt.md',
                            'text/markdown',
                          );
                        }}
                        className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700"
                      >
                        Export .md
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleDownload(result.finalPrompt, 'contextos-prompt.txt', 'text/plain');
                        }}
                        className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700"
                      >
                        Export .txt
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const { json } = exportRedactedCIRJson(result.cir);
                          handleDownload(json, 'contextos-cir-redacted.json', 'application/json');
                        }}
                        className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700"
                      >
                        Export Redacted .json
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const { json } = exportRawCIRJson(result.cir);
                          handleDownload(json, 'contextos-cir-raw.json', 'application/json');
                        }}
                        className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-amber-300"
                      >
                        Export Raw .json
                      </button>
                    </div>
                  </div>
                  <pre className="whitespace-pre-wrap font-mono text-[11px] text-zinc-200">
                    {searchQuery
                      ? result.finalPrompt
                          .split('\n')
                          .filter((line) => line.toLowerCase().includes(searchQuery.toLowerCase()))
                          .join('\n')
                      : result.finalPrompt}
                  </pre>
                </div>
              ) : null}

              {activeTab === 'transcript' ? (
                <pre className="whitespace-pre-wrap font-mono text-[11px]">
                  {JSON.stringify(result.cir.messages, null, 2)}
                </pre>
              ) : null}

              {activeTab === 'dna' ? (
                <pre className="whitespace-pre-wrap font-mono text-[11px]">
                  {JSON.stringify(
                    {
                      decisions: result.dna.decisionLedger,
                      conflicts: result.dna.conflicts,
                      technicalIndex: result.dna.technicalIndex,
                    },
                    null,
                    2,
                  )}
                </pre>
              ) : null}

              {activeTab === 'behavior' ? (
                <pre className="whitespace-pre-wrap font-mono text-[11px]">
                  {JSON.stringify(result.behavior, null, 2)}
                </pre>
              ) : null}

              {activeTab === 'state' ? (
                <pre className="whitespace-pre-wrap font-mono text-[11px]">
                  {JSON.stringify(result.sessionState, null, 2)}
                </pre>
              ) : null}

              {activeTab === 'integrity' ? (
                <pre className="whitespace-pre-wrap font-mono text-[11px]">
                  {JSON.stringify(
                    {
                      integrity: result.integrity,
                      tokenReport: result.tokenReport,
                      redaction: result.redaction,
                    },
                    null,
                    2,
                  )}
                </pre>
              ) : null}
            </div>
          ) : (
            <div className="rounded-md bg-zinc-900 border border-zinc-800 p-8 text-center text-xs text-zinc-500">
              Paste a conversation and click Compile Context to inspect all ContextOS engines.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default App;
