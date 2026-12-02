import { lazy, Suspense, useMemo, useRef, useState, type ReactElement } from 'react';
import { getConversationChoices, isolateConversation, MAX_SOURCE_BYTES } from '../core/capture/conversationSelection';
import type { CaptureInput } from '../types/capture';
import { SelectionReview } from './SelectionReview';
import { readConversationFile } from '../utils/fileImport';

const StructuredPaste = lazy(() => import('./StructuredPaste'));

interface Props {
  source: CaptureInput;
  onChange: (source: CaptureInput) => void;
  disabled: boolean;
  onReadingChange: (reading: boolean) => void;
}

/** Shared input controls. The parent owns compilation invalidation and the raw textarea. */
export function CaptureImporter({ source, onChange, disabled, onReadingChange }: Props): ReactElement {
  const [showRichPaste, setShowRichPaste] = useState(false);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const reading = useRef(false);
  const choices = useMemo(() => source.captureMethod === 'user-selection' ? [] : getConversationChoices(source.rawContent), [source.rawContent, source.captureMethod]);
  async function importFile(file: File): Promise<void> {
    if (disabled || reading.current) return;
    reading.current = true;
    onReadingChange(true);
    setError(null);
    try {
      onChange(await readConversationFile(file));
      setQuery('');
    } catch {
      setError('Unable to import the file. Choose a nonempty UTF-8 JSON, Markdown, text or explicitly role-marked HTML file (up to 8 MiB).');
    } finally {
      reading.current = false;
      onReadingChange(false);
    }
  }
  return (
    <div className="space-y-2 text-xs">
      <label className="block rounded border border-zinc-700 p-2 space-y-1">
        <span className="block font-medium text-sm">Import File</span>
        <input aria-label="Import File" type="file" accept=".json,.md,.markdown,.txt,.html,.htm" disabled={disabled}
          className="block w-full mt-1 text-xs file:mr-2 file:rounded file:border file:border-zinc-600 file:bg-zinc-800 file:px-3 file:py-2 file:font-medium file:text-zinc-100 hover:file:bg-zinc-700 focus-visible:outline focus-visible:outline-2 disabled:opacity-50" onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void importFile(file);
          }} />
        <span className="block text-zinc-400">Choose a local JSON export, Markdown, text or role-marked HTML. For account ZIP exports, extract/select the conversation JSON locally first.</span>
      </label>
      <div className="rounded border border-zinc-700 p-2 space-y-2">
        <button type="button" disabled={disabled} aria-expanded={showRichPaste} onClick={() => { setShowRichPaste((value) => !value); }}>Import rich clipboard (optional)</button>
        {showRichPaste ? <Suspense fallback={<p role="status">Loading clipboard review…</p>}><StructuredPaste disabled={disabled} onChange={onChange} /></Suspense> : null}
      </div>
      {source.captureMethod === 'html-conversion' ? <p role="status" className="text-amber-300">Reviewed rich clipboard fragment. Roles are supplied, not authenticated; completeness is unverified. To start another format, import a new file or use a fresh Workspace.</p> : null}
      {source.captureMethod === 'user-selection' ? <p role="status" className="text-amber-300">Selected text only. Review speaker labels and missing content before compiling; full conversation completeness is not verified.</p> : null}
      {source.captureMethod === 'user-selection' && source.rawContent.trim() ? <SelectionReview source={source} onChange={onChange} disabled={disabled} /> : null}
      {source.captureMethod !== 'user-selection' && source.captureMethod !== 'html-conversion' && choices.length === 0 ? <label className="block space-y-1">Transcript association ID (optional)
        <input aria-label="Transcript association ID" className="block w-full rounded border border-zinc-700 bg-zinc-900 p-2" disabled={disabled}
          maxLength={128} value={source.conversationId ?? ''} onChange={(event) => { onChange({ ...source, conversationId: event.target.value || undefined }); }} />
        <span className="text-zinc-400">Use the same ID only for complete pasted or Markdown transcripts from the same conversation, with unchanged turn positions. Do not reuse for excerpts, inserted or deleted turns. Provider IDs take precedence.</span>
      </label> : null}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={disabled || !source.rawContent} className="rounded border border-zinc-600 px-3 py-2 disabled:opacity-50" onClick={() => {
          if (!window.confirm('Clear this imported source and generated preview? Saved sessions and downloaded files are unchanged.')) return;
          setQuery(''); setError(null); setShowRichPaste(false);
          onChange({ rawContent: '', captureMethod: 'text-paste' });
        }}>Clear imported source</button>
        <span className="text-zinc-400">Local processing · review before sharing</span>
      </div>
      {source.filename ? <p className="break-all">Local file: {source.filename}</p> : null}
      {source.rawContent.length > MAX_SOURCE_BYTES ? <p role="alert">Source exceeds the import limit.</p> : null}
      {choices.length > 0 ? (
        <div className="rounded border border-zinc-700 p-2 space-y-2">
          <p className="text-zinc-300">{choices.length.toLocaleString()} conversations detected. Choose one; the full export may contain private account history.</p>
          <label className="block space-y-1">Search conversation titles
            <input aria-label="Search conversation titles" type="search" disabled={disabled} value={query} onChange={(event) => { setQuery(event.target.value); }} className="block w-full rounded border border-zinc-700 bg-zinc-900 p-2" />
          </label>
          <label className="block space-y-1">Select conversation
          <select aria-label="Select conversation" disabled={disabled} value={source.conversationIndex ?? ''}
            className="block w-full rounded border border-zinc-700 bg-zinc-900 p-2"
            onChange={(event) => {
              const value = event.target.value;
              onChange({ ...source, conversationIndex: value === '' ? undefined : Number(value) });
            }}>
            <option value="">Choose a conversation</option>
            {choices.filter((choice) => choice.index === source.conversationIndex || choice.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).map((choice) => <option key={choice.index} value={choice.index}>{choice.title}</option>)}
          </select>
          <span className="text-zinc-400">Only the selected conversation is compiled or retained in the CIR.</span>
          </label>
          <button type="button" disabled={disabled || source.conversationIndex === undefined} className="rounded bg-indigo-600 px-3 py-2 font-medium text-white disabled:opacity-50" onClick={() => {
            try {
              onChange(isolateConversation({ ...source, conversationId: undefined }));
              setQuery(''); setError(null);
            } catch { setError('Choose a valid conversation from the export.'); }
          }}>Keep only selected conversation</button>
          <p className="text-zinc-400">Removes other conversations from this input, without modifying your original file. This is not secure memory erasure.</p>
        </div>
      ) : null}
      {error ? <p role="alert" className="text-amber-300">{error}</p> : null}
    </div>
  );
}
