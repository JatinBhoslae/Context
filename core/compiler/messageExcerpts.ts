import type { Message } from '../../types/cir';
import { redactSensitiveText } from '../privacy/privacyEngine';
import { getActiveMessageText, tokenizeRetrievalText } from './focusedRetrieval';

export interface TextExcerpt {
  start: number;
  end: number;
  text: string;
}
export interface MessageExcerptPlan {
  sourceLength: number;
  privacyFiltered: boolean;
  chunks: TextExcerpt[];
}

/** Slice only the portable view, never the CIR. Redact the whole message first,
 * so a known credential cannot escape the detector by crossing an excerpt boundary.
 * Offsets are UTF-16 coordinates in the stated (possibly privacy-filtered) view. */
export function planMessageExcerpts(message: Message, redact: boolean, maxChars = 1800): MessageExcerptPlan {
  if (!Number.isSafeInteger(maxChars) || maxChars < 2) throw new Error('Invalid excerpt size.');
  const source = getActiveMessageText(message);
  const text = redact ? redactSensitiveText(source).redactedText : source;
  const chunks: TextExcerpt[] = [];
  let end = text.length;
  while (end > 0) {
    let start = Math.max(0, end - maxChars);
    if (start > 0) {
      // Prefer a nearby whitespace boundary but also handle long lines / code.
      const boundary = text.slice(start, Math.min(end, start + Math.floor(maxChars / 5))).search(/\s/u);
      if (boundary >= 0) start += boundary + 1;
      if (start >= end) start = Math.max(0, end - maxChars);
      if (/[\uDC00-\uDFFF]/u.test(text.charAt(start))) start -= 1;
    }
    chunks.push({ start, end, text: text.slice(start, end) });
    end = start;
  }
  return { sourceLength: text.length, privacyFiltered: redact, chunks: chunks.reverse() };
}

/** Rank exact slices by continuation evidence, explicit query and position.
 * This is lexical selection, not semantic reconstruction or role inference. */
export function rankExcerpts(plan: MessageExcerptPlan, query: string): TextExcerpt[] {
  const terms = new Set(tokenizeRetrievalText(query.slice(-8192)).slice(0, 128));
  const cue = /\b(?:next steps?|next stage|remaining|pending|postponed|deferred|completed|continue|must not|do not|confirmed|final (?:status|result|decision))\b/giu;
  return plan.chunks.map((chunk, index) => {
    const words = new Set(tokenizeRetrievalText(chunk.text));
    const matches = [...words].filter((term) => terms.has(term)).length;
    const signals = Math.min(5, [...chunk.text.matchAll(cue)].length);
    const recency = (index + 1) / plan.chunks.length;
    return { chunk, score: matches * 6 + signals * 2 + recency * 3 + (index === 0 ? 24 : 0) + (index === plan.chunks.length - 1 ? 30 : 0) + (index === plan.chunks.length - 2 ? 12 : 0) };
  }).sort((a, b) => b.score - a.score || b.chunk.start - a.chunk.start).map((item) => item.chunk);
}

export interface ExcerptSelection {
  plan: MessageExcerptPlan;
  selected: TextExcerpt[];
}
