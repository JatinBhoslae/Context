import type { ReactElement } from 'react';
import type { CompilerFormat } from '../types/compiler';
import type { ResolvedExtensionSettings } from '../types/extension';

export type BudgetDraft = Record<'destinationLimitTokens' | 'reservedOutputTokens' | 'overheadAllowanceTokens', string>;
export type BudgetValues = Record<keyof BudgetDraft, number>;

export function createBudgetDraft(settings: ResolvedExtensionSettings): BudgetDraft {
  return {
    destinationLimitTokens: String(settings.destinationLimitTokens),
    reservedOutputTokens: String(settings.reservedOutputTokens),
    overheadAllowanceTokens: String(settings.overheadAllowanceTokens),
  };
}

export function validateBudgetDraft(draft: BudgetDraft): BudgetValues | null {
  if (Object.values(draft).some((value) => !value.trim())) return null;
  const destinationLimitTokens = Number(draft.destinationLimitTokens);
  const reservedOutputTokens = Number(draft.reservedOutputTokens);
  const overheadAllowanceTokens = Number(draft.overheadAllowanceTokens);
  if (![destinationLimitTokens, reservedOutputTokens, overheadAllowanceTokens].every(Number.isSafeInteger) ||
    destinationLimitTokens <= 0 || reservedOutputTokens < 0 || overheadAllowanceTokens < 0 ||
    destinationLimitTokens - reservedOutputTokens - overheadAllowanceTokens <= 0) return null;
  return { destinationLimitTokens, reservedOutputTokens, overheadAllowanceTokens };
}

const FIELDS: Array<{ key: keyof BudgetDraft; label: string; min: number }> = [
  { key: 'destinationLimitTokens', label: 'Destination token limit', min: 1 },
  { key: 'reservedOutputTokens', label: 'Reserved output tokens', min: 0 },
  { key: 'overheadAllowanceTokens', label: 'Overhead allowance', min: 0 },
];

export function CompilationControls({ settings, format, onFormat, disabled, budgetDraft, onBudget }: {
  settings: ResolvedExtensionSettings; format: CompilerFormat;
  onFormat: (format: CompilerFormat) => void; disabled: boolean;
  budgetDraft: BudgetDraft | null; onBudget: (draft: BudgetDraft | null) => void;
}): ReactElement {
  const draft = budgetDraft ?? createBudgetDraft(settings);
  const budget = validateBudgetDraft(draft);
  const available = budget ? budget.destinationLimitTokens - budget.reservedOutputTokens - budget.overheadAllowanceTokens : null;
  return <div className="space-y-2 rounded border border-zinc-800 p-2 text-xs">
    <label className="block">Output format
      <select aria-label="Output format" value={format} disabled={disabled}
        className="block w-full rounded bg-zinc-900 border border-zinc-800 p-1.5"
        onChange={(event) => { onFormat(event.target.value === 'plain-text' ? 'plain-text' : 'markdown'); }}>
        <option value="markdown">Markdown</option><option value="plain-text">Plain Text</option>
      </select>
    </label>
    <p aria-live="polite">Available prompt budget: {available === null ? 'Invalid budget' : `${available.toLocaleString()} tokens`}</p>
    <details>
      <summary className="cursor-pointer">Adjust budget for this generation</summary>
      <div className="grid gap-2 pt-2">
        {FIELDS.map((field) => <label key={field.key} className="block">{field.label}
          <input type="number" aria-label={field.label} aria-invalid={budget === null} min={field.min} max={Number.MAX_SAFE_INTEGER} step={1} disabled={disabled}
            className="block w-full rounded border border-zinc-700 bg-zinc-900 p-1.5" value={draft[field.key]}
            onChange={(event) => { onBudget({ ...draft, [field.key]: event.target.value }); }} />
        </label>)}
        <button type="button" disabled={disabled || budgetDraft === null} onClick={() => { onBudget(null); }} className="rounded border border-zinc-700 p-1.5">Use saved budget</button>
      </div>
    </details>
    <p className="text-zinc-400">Overrides apply only to this page; saved defaults are unchanged.</p>
  </div>;
}
