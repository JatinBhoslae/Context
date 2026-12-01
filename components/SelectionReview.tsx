import { useRef, useState, type ReactElement } from 'react';
import { partitionReviewedText } from '../core/capture/reviewedTurns';
import type { CaptureInput, ReviewedTurnRange } from '../types/capture';

/** Operates on the local textarea only, never on provider pages. */
export function SelectionReview({ source, onChange, disabled }: {
  source: CaptureInput; onChange: (value: CaptureInput) => void; disabled: boolean;
}): ReactElement {
  const area = useRef<HTMLTextAreaElement>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ranges = source.reviewedTurns ?? [];
  function mark(role: ReviewedTurnRange['role']): void {
    if (!area.current || disabled) return;
    const text = area.current.value;
    const next = [...ranges, { startOffset: area.current.selectionStart, endOffset: area.current.selectionEnd, role }];
    try {
      partitionReviewedText(text, next);
      onChange({ ...source, rawContent: text, reviewedTurns: next.sort((a, b) => a.startOffset - b.startOffset) });
      setError(null);
    } catch { setError('Highlight a nonempty, non-overlapping part of the text first.'); }
  }
  return <div className="rounded border border-zinc-700 p-2 space-y-2">
    <button type="button" disabled={disabled} aria-expanded={open} onClick={() => { setOpen((value) => !value); }}>Review selected-text speakers ({ranges.length} labeled)</button>
    {open ? <>
      <p>Highlight one original turn below, then mark its actual speaker. Unmarked text stays unknown; no role is guessed. For long conversations prefer a ChatGPT JSON export.</p>
      <textarea ref={area} aria-label="Review selected transcript" value={source.rawContent} readOnly rows={8} className="w-full rounded border border-zinc-700 bg-zinc-900 p-2 font-mono" />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={disabled} className="rounded border px-2 py-1" onClick={() => { mark('user'); }}>Mark selection as User</button>
        <button type="button" disabled={disabled} className="rounded border px-2 py-1" onClick={() => { mark('assistant'); }}>Mark selection as Assistant</button>
        <button type="button" disabled={disabled || ranges.length === 0} className="rounded border px-2 py-1" onClick={() => { onChange({ ...source, reviewedTurns: undefined }); setError(null); }}>Clear labels</button>
      </div>
      {ranges.length > 0 ? <ol className="space-y-1">{ranges.map((range, index) => <li key={range.startOffset} className="break-words">{range.role}: {source.rawContent.slice(range.startOffset, range.endOffset).slice(0, 90)} <button type="button" disabled={disabled} aria-label={`Remove label ${String(index + 1)}`} onClick={() => { const remaining = ranges.filter((_, i) => i !== index); onChange({ ...source, reviewedTurns: remaining.length > 0 ? remaining : undefined }); }}>Remove</button></li>)}</ol> : null}
      {error ? <p role="alert" className="text-amber-300">{error}</p> : null}
    </> : null}
  </div>;
}
