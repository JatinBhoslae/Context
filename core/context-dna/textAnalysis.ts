import type {
  AssertionStatus,
  ConflictStatus,
  ContextEvidence,
  ExtractionMethod,
  Message,
} from '../../types/cir';
import { deriveLogicalIdSync } from '../identity/deterministicId';

const STOPWORDS = new Set([
  'a',
  'an',
  'the',
  'and',
  'or',
  'but',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'in',
  'on',
  'at',
  'to',
  'for',
  'of',
  'with',
  'by',
  'from',
  'as',
  'it',
  'this',
  'that',
  'we',
  'you',
  'i',
]);

/**
 * Strips fenced code blocks from prose before sentence segmentation
 * so code comments or statements are not misclassified as user decisions.
 */
export function stripFencedCodeBlocks(text: string): string {
  // Preserve prose outside CommonMark-style fences, including unclosed fences.
  let fence: { char: string; length: number } | null = null;
  const prose: string[] = [];
  for (const line of text.split(/\r\n|\r|\n/)) {
    const match = /^[ \t]*(`{3,}|~{3,})(.*)$/.exec(line);
    const run = match?.[1];
    const suffix = match?.[2] ?? '';
    if (fence) {
      if (run && run[0] === fence.char && run.length >= fence.length && !suffix.trim()) {
        fence = null;
      }
      continue;
    }
    if (run && !(run.startsWith('`') && suffix.includes('`'))) {
      fence = { char: run.charAt(0), length: run.length };
      prose.push('');
    } else {
      prose.push(line);
    }
  }
  return prose.join('\n');
}

/**
 * Segments prose text into trimmed non-empty sentences.
 */
export function segmentSentences(text: string): string[] {
  const prose = stripFencedCodeBlocks(text);
  const raw = prose
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return raw;
}

/**
 * Tokenizes text into lowercase alphanumeric words, excluding common stopwords.
 */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_./-]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

/**
 * Computes Jaccard similarity between two strings based on their filtered tokens.
 */
export function computeTokenSimilarity(a: string, b: string): number {
  const setA = new Set(tokenize(a));
  const setB = new Set(tokenize(b));
  if (setA.size === 0 || setB.size === 0) {
    return 0;
  }

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) {
      intersection++;
    }
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

const CONFIRMATION_PATTERN =
  /^(yes|yep|yeah|correct|confirmed|agreed|sounds good|let'?s do (that|it)|go with|approved|ok(ay)?,?\s*(let'?s|we'?ll|use|go))\b/i;

const REJECTION_PATTERN =
  /\b(do not use|don't use|never use|avoid|reject|rejected|will not use|won't use|no longer use|instead of|stop using|drop)\b/i;

export function isExplicitConfirmation(sentence: string): boolean {
  return CONFIRMATION_PATTERN.test(sentence.trim());
}

/** Only a direct affirmative replacement, not a negated or hypothetical switch. */
export function acceptedReplacement(sentence: string): { replacement: string; previous: string } | null {
  const match = /^(?:(?:we will|we'll|we|i will|let's)\s+)?(?:switch(?:ed)? to|use)\s+(.+?)\s+instead of\s+(.+?)(?:\s+because\s+.+)?[.!]?$/i.exec(sentence.trim());
  if (!match?.[1] || !match[2] || /\b(?:not|never|maybe|might|could|if|unless|should)\b/i.test(sentence) || sentence.endsWith('?')) return null;
  return { replacement: match[1].trim(), previous: match[2].trim().replace(/[.!]+$/, '') };
}

export function isExplicitRejection(sentence: string): boolean {
  return REJECTION_PATTERN.test(sentence.trim()) && !acceptedReplacement(sentence);
}

export function createEvidence(params: {
  conversationId: string;
  message: Message;
  supportingText: string;
  extractionMethod: ExtractionMethod;
  assertionStatus: AssertionStatus;
  conflictStatus?: ConflictStatus;
}): ContextEvidence {
  return {
    evidenceId: deriveLogicalIdSync('evi', {
      conversationId: params.conversationId,
      sourceMessageId: params.message.id,
      sourceVersionId: params.message.activeVersionId,
      supportingText: params.supportingText,
      extractionMethod: params.extractionMethod,
      assertionStatus: params.assertionStatus,
      conflictStatus: params.conflictStatus ?? 'none',
    }),
    conversationId: params.conversationId,
    sourceMessageId: params.message.id,
    sourceVersionId: params.message.activeVersionId,
    supportingText: params.supportingText,
    sourceRole: params.message.role,
    evidenceLocation: null,
    extractionMethod: params.extractionMethod,
    assertionStatus: params.assertionStatus,
    conflictStatus: params.conflictStatus ?? 'none',
    timestamp: params.message.timestamp,
  };
}
