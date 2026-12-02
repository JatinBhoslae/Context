import { useState, type ReactElement } from 'react';
import { parseStructuredClipboard, type StructuredClipboardDraft } from '../core/capture/structuredClipboard';
import type { CaptureInput } from '../types/capture';

export default function StructuredPaste({ disabled, onChange }: { disabled: boolean; onChange: (source: CaptureInput) => void }): ReactElement {
  const [draft, setDraft] = useState<StructuredClipboardDraft | null>(null);
  const [status, setStatus] = useState('');
  return <div className="space-y-2">
    <p>Copy permitted conversation content with explicit user/assistant markup. Paste here to preview detected turns. Ordinary unmarked copies belong in the main transcript box.</p>
    <textarea aria-label="Paste rich conversation" disabled={disabled} value="" rows={2} className="w-full rounded border border-zinc-700 bg-zinc-900 p-2" placeholder="Paste here (Cmd+V / Ctrl+V)" onChange={() => { setStatus('Use Paste to supply rich clipboard data.'); }} onPaste={(event) => {
      event.preventDefault();
      if (disabled) return;
      setDraft(null);
      try {
        const parsed = parseStructuredClipboard(event.clipboardData.getData('text/html'));
        setDraft(parsed);
        setStatus(`${String(parsed.turns.length)} marked turns detected. Review before replacing the current source.`);
      } catch {
        setStatus('Unable to identify unambiguous marked turns. Current source is unchanged. Use the normal transcript input or an official export.');
      }
    }} />
    {status ? <p role="status">{status}</p> : null}
    {draft ? <>
      {draft.notices.map((notice) => <p key={notice} className="text-amber-300">{notice}</p>)}
      <ol tabIndex={0} className="max-h-56 overflow-auto space-y-2" aria-label="Detected turns">{draft.turns.map((turn, index) => <li key={index} className="border rounded p-2 break-words"><strong>{turn.role}</strong><pre className="whitespace-pre-wrap">{turn.content}</pre></li>)}</ol>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={disabled} className="rounded bg-indigo-600 text-white px-2 py-1" onClick={() => { onChange(draft.source); setDraft(null); setStatus('Structured fragment imported. Compile to inspect.'); }}>Use structured turns</button>
        <button type="button" disabled={disabled} className="rounded border px-2 py-1" onClick={() => { setDraft(null); setStatus('Preview discarded.'); }}>Discard preview</button>
      </div>
    </> : null}
  </div>;
}
