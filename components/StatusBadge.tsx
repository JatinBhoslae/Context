import type { ReactElement } from 'react';

type BadgeTone = 'emerald' | 'indigo' | 'amber' | 'slate';

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  emerald: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  indigo: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-300',
  amber: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  slate: 'border-slate-700 bg-slate-800/80 text-slate-300',
};

export function StatusBadge({ label, tone = 'slate' }: StatusBadgeProps): ReactElement {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-tight ${TONE_CLASSES[tone]}`}
    >
      {label}
    </span>
  );
}
