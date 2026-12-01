import type { ReviewedTurnRange } from '../../types/capture';

export interface ReviewedTextSegment {
  role: 'user' | 'assistant' | 'unknown';
  content: string;
  startOffset: number;
  endOffset: number;
}

function splitsSurrogate(text: string, offset: number): boolean {
  return offset > 0 && offset < text.length &&
    /[\uD800-\uDBFF]/u.test(text.charAt(offset - 1)) && /[\uDC00-\uDFFF]/u.test(text.charAt(offset));
}

/** Exact partition; unlabeled gaps stay unknown. Never infer a missing role. */
export function partitionReviewedText(text: string, ranges: readonly ReviewedTurnRange[]): ReviewedTextSegment[] {
  if (ranges.length > 5000) throw new Error('Too many reviewed ranges.');
  const ordered = [...ranges].sort((a, b) => a.startOffset - b.startOffset);
  const result: ReviewedTextSegment[] = [];
  let cursor = 0;
  function add(startOffset: number, endOffset: number, role: ReviewedTextSegment['role']): void {
    if (endOffset > startOffset) result.push({ role, startOffset, endOffset, content: text.slice(startOffset, endOffset) });
  }
  for (const range of ordered) {
    if (!Number.isSafeInteger(range.startOffset) || !Number.isSafeInteger(range.endOffset) ||
        range.startOffset < cursor || range.endOffset <= range.startOffset || range.endOffset > text.length ||
        splitsSurrogate(text, range.startOffset) || splitsSurrogate(text, range.endOffset) ||
        !['user', 'assistant'].includes(range.role) || !text.slice(range.startOffset, range.endOffset).trim()) {
      throw new Error('Speaker ranges must be valid, non-overlapping, nonempty selections.');
    }
    add(cursor, range.startOffset, 'unknown');
    add(range.startOffset, range.endOffset, range.role);
    cursor = range.endOffset;
  }
  add(cursor, text.length, 'unknown');
  return result;
}
