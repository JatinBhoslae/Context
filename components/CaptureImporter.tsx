import { useState, type ChangeEvent, type ReactElement } from 'react';
import { defaultAdapterRegistry } from '../adapters/registry';
import { captureConversation } from '../core/capture/captureEngine';
import type { CapturedConversation } from '../types/capture';
import { ErrorBanner } from './ErrorBanner';
import { StatusBadge } from './StatusBadge';

export function CaptureImporter(): ReactElement {
  const [rawInput, setRawInput] = useState<string>('');
  const [filename, setFilename] = useState<string | undefined>(undefined);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [captured, setCaptured] = useState<CapturedConversation | null>(null);
  const [showCapabilities, setShowCapabilities] = useState<boolean>(false);

  const capabilities = defaultAdapterRegistry.listCapabilities();

  function runCapture(content: string, sourceFilename?: string): void {
    setCaptureError(null);
    const result = captureConversation({
      rawContent: content,
      filename: sourceFilename,
      captureMethod: sourceFilename ? 'file-import' : 'text-paste',
    });

    if (!result.ok) {
      setCaptured(null);
      setCaptureError(result.error.message);
      return;
    }

    setCaptured(result.conversation);
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    try {
      const text = await file.text();
      setRawInput(text);
      setFilename(file.name);
      runCapture(text, file.name);
    } catch (error) {
      setCaptured(null);
      setCaptureError(
        error instanceof Error ? error.message : 'Unable to read selected local file.',
      );
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-semibold text-white">Capture Conversation</h2>
          <p className="text-[11px] text-slate-400">
            Import ChatGPT JSON, structured JSON, Markdown, or pasted text offline.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowCapabilities((prev) => !prev);
          }}
          className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-[11px] text-slate-300 hover:border-slate-600"
        >
          {showCapabilities ? 'Hide Adapters' : 'Adapters'}
        </button>
      </div>

      {showCapabilities ? (
        <ul
          aria-label="Adapter Capabilities"
          className="max-h-36 space-y-1.5 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/70 p-2 text-[11px]"
        >
          {capabilities.map((cap) => (
            <li key={cap.displayName} className="flex items-center justify-between gap-2">
              <span className="truncate text-slate-200">{cap.displayName}</span>
              <StatusBadge
                label={cap.supportsImport ? 'Import Ready' : 'Prepared'}
                tone={cap.supportsImport ? 'emerald' : 'slate'}
              />
            </li>
          ))}
        </ul>
      ) : null}

      <div className="space-y-2">
        <label className="block">
          <span className="sr-only">Paste conversation data</span>
          <textarea
            value={rawInput}
            onChange={(event) => {
              setRawInput(event.target.value);
              setFilename(undefined);
            }}
            rows={4}
            placeholder="Paste conversation text, Markdown, or JSON here…"
            className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </label>

        <div className="flex items-center justify-between gap-2">
          <label className="cursor-pointer rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800">
            Import File
            <input
              type="file"
              accept=".json,.md,.markdown,.txt,application/json,text/markdown,text/plain"
              onChange={(event) => {
                void handleFileChange(event);
              }}
              className="sr-only"
            />
          </label>

          <button
            type="button"
            onClick={() => {
              runCapture(rawInput, filename);
            }}
            className="rounded-md bg-indigo-600 px-3 py-1 text-xs font-medium text-white transition hover:bg-indigo-500"
          >
            Capture Input
          </button>
        </div>
      </div>

      {captureError ? <ErrorBanner message={captureError} /> : null}

      {captured ? (
        <div
          role="region"
          aria-label="Capture Result"
          className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/80 p-2.5 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="font-medium text-slate-100">
              {captured.title ?? 'Untitled Conversation'}
            </span>
            <div className="flex items-center gap-1">
              <StatusBadge label={captured.platform} tone="indigo" />
              <StatusBadge
                label={captured.completeness.completenessVerified ? 'Verified' : 'Unverified'}
                tone={captured.completeness.completenessVerified ? 'emerald' : 'amber'}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-[11px]">
            <div className="rounded bg-slate-900 px-2 py-1">
              <span className="block text-slate-400">Messages</span>
              <span className="font-semibold text-slate-100">
                {captured.completeness.capturedMessageCount}
              </span>
            </div>
            <div className="rounded bg-slate-900 px-2 py-1">
              <span className="block text-slate-400">Branches</span>
              <span className="font-semibold text-slate-100">
                {captured.completeness.detectedBranches.length}
              </span>
            </div>
            <div className="rounded bg-slate-900 px-2 py-1">
              <span className="block text-slate-400">Warnings</span>
              <span className="font-semibold text-slate-100">
                {captured.completeness.warnings.length}
              </span>
            </div>
          </div>

          {captured.completeness.warnings.length > 0 ? (
            <ul aria-label="Capture Warnings" className="space-y-1 text-[11px] text-amber-200">
              {captured.completeness.warnings.slice(0, 4).map((warn, idx) => (
                <li
                  key={`${warn.code}-${String(idx)}`}
                  className="rounded bg-amber-950/40 px-2 py-1"
                >
                  [{warn.code}] {warn.message}
                </li>
              ))}
            </ul>
          ) : null}

          <ul
            aria-label="Captured Messages Preview"
            className="max-h-36 space-y-1.5 overflow-y-auto pt-1"
          >
            {captured.messages.slice(0, 8).map((msg) => (
              <li
                key={msg.id}
                className="rounded border border-slate-800/80 bg-slate-900/60 px-2 py-1.5"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-indigo-300">{msg.role}</span>
                  <span className="text-slate-500">
                    #{msg.orderIndex + 1} · {msg.contentAvailability}
                  </span>
                </div>
                <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap text-[11px] text-slate-300">
                  {msg.contentAvailability === 'available'
                    ? msg.content
                    : `[${msg.contentAvailability}]`}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
