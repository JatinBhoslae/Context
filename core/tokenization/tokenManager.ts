export interface TokenBudgetConfig {
  destinationLimitTokens: number;
  reservedOutputTokens: number;
  overheadAllowanceTokens?: number | undefined;
}

export interface ResolvedTokenBudget {
  destinationLimitTokens: number;
  reservedOutputTokens: number;
  overheadAllowanceTokens: number;
  availablePromptBudgetTokens: number;
  encoding: string;
  estimationMethod: 'local-subword-tokenizer';
}

export interface TokenEstimationReport {
  characterCount: number;
  wordCount: number;
  estimatedTokenCount: number;
  estimationMethod: 'local-subword-tokenizer';
  encoding: string;
  destinationLimitTokens: number;
  reservedOutputTokens: number;
  overheadAllowanceTokens: number;
  availablePromptBudgetTokens: number;
  utilizationRatio: number;
  oversized: boolean;
  warnings: string[];
  budgetGuidance: string | null;
}

export const DEFAULT_TOKEN_BUDGET: TokenBudgetConfig = {
  destinationLimitTokens: 128_000,
  reservedOutputTokens: 4_096,
  overheadAllowanceTokens: 0,
};

/**
 * Validates and resolves a canonical TokenBudgetConfig.
 * Throws on negative, non-finite, or impossible budgets instead of silently clamping.
 */
export function resolveTokenBudget(config: Partial<TokenBudgetConfig> = {}): ResolvedTokenBudget {
  const destinationLimitTokens =
    config.destinationLimitTokens ?? DEFAULT_TOKEN_BUDGET.destinationLimitTokens;
  const reservedOutputTokens =
    config.reservedOutputTokens ?? DEFAULT_TOKEN_BUDGET.reservedOutputTokens;
  const overheadAllowanceTokens =
    config.overheadAllowanceTokens ?? DEFAULT_TOKEN_BUDGET.overheadAllowanceTokens ?? 0;

  if (!Number.isFinite(destinationLimitTokens) || !Number.isInteger(destinationLimitTokens) || destinationLimitTokens <= 0) {
    throw new Error(
      `Invalid destinationLimitTokens: ${String(destinationLimitTokens)}. Must be a positive integer.`,
    );
  }
  if (!Number.isFinite(reservedOutputTokens) || !Number.isInteger(reservedOutputTokens) || reservedOutputTokens < 0) {
    throw new Error(
      `Invalid reservedOutputTokens: ${String(reservedOutputTokens)}. Must be a non-negative integer.`,
    );
  }
  if (!Number.isFinite(overheadAllowanceTokens) || !Number.isInteger(overheadAllowanceTokens) || overheadAllowanceTokens < 0) {
    throw new Error(
      `Invalid overheadAllowanceTokens: ${String(overheadAllowanceTokens)}. Must be a non-negative integer.`,
    );
  }

  const availablePromptBudgetTokens =
    destinationLimitTokens - reservedOutputTokens - overheadAllowanceTokens;
  if (availablePromptBudgetTokens <= 0) {
    throw new Error(
      `Impossible token budget: destinationLimitTokens (${String(destinationLimitTokens)}) must exceed reservedOutputTokens (${String(reservedOutputTokens)}) + overheadAllowanceTokens (${String(overheadAllowanceTokens)}).`,
    );
  }

  return {
    destinationLimitTokens,
    reservedOutputTokens,
    overheadAllowanceTokens,
    availablePromptBudgetTokens,
    encoding: 'cl100k_base-approx',
    estimationMethod: 'local-subword-tokenizer',
  };
}

/**
 * Browser-compatible local subword-aware token counter (no external APIs).
 * Handles plain English, code (camelCase/snake_case/operators), JSON, Markdown, and Unicode.
 */
export function countLocalTokens(text: string): number {
  if (text.length === 0) return 0;

  let tokens = 0;
  // Match: ASCII words, numbers, non-ASCII chars, or individual punctuation/whitespace runs
  const segmentPattern = /[A-Za-z]+|[0-9]+|[^\u0020-\u007E]|\s+|[^\sA-Za-z0-9\u0020-\u007E]+|./gu;
  const matches = text.match(segmentPattern);
  if (!matches) return 0;

  for (const seg of matches) {
    if (/^[A-Za-z]+$/.test(seg)) {
      // Common short words = 1 token; longer words split into ~4-5 char subwords
      tokens += seg.length <= 5 ? 1 : Math.ceil(seg.length / 4.5);
    } else if (/^[0-9]+$/.test(seg)) {
      tokens += Math.ceil(seg.length / 3);
    } else if (/^\s+$/.test(seg)) {
      // Newlines and indentation runs
      const newlines = (seg.match(/\n/g) ?? []).length;
      tokens += newlines > 0 ? newlines : 1;
    } else if (/^[^\u0020-\u007E]$/.test(seg)) {
      // CJK / emoji / non-ASCII typically 1-2 tokens
      tokens += (seg.codePointAt(0) ?? 0) > 0xffff ? 2 : 1;
    } else {
      tokens += 1;
    }
  }

  return Math.max(1, tokens);
}

export function estimateTokens(
  text: string,
  config: Partial<TokenBudgetConfig> = {},
): TokenEstimationReport {
  const budget = resolveTokenBudget(config);

  const characterCount = text.length;
  const trimmed = text.trim();
  const wordCount = trimmed.length === 0 ? 0 : trimmed.split(/\s+/).length;
  const estimatedTokenCount = countLocalTokens(text);
  const utilizationRatio = estimatedTokenCount / budget.availablePromptBudgetTokens;
  const oversized = estimatedTokenCount > budget.availablePromptBudgetTokens;

  const warnings: string[] = [];
  if (oversized) {
    warnings.push(
      `Estimated prompt (${String(estimatedTokenCount)} tokens) exceeds available budget (${String(budget.availablePromptBudgetTokens)} tokens).`,
    );
  }

  return {
    characterCount,
    wordCount,
    estimatedTokenCount,
    estimationMethod: budget.estimationMethod,
    encoding: budget.encoding,
    destinationLimitTokens: budget.destinationLimitTokens,
    reservedOutputTokens: budget.reservedOutputTokens,
    overheadAllowanceTokens: budget.overheadAllowanceTokens,
    availablePromptBudgetTokens: budget.availablePromptBudgetTokens,
    utilizationRatio,
    oversized,
    warnings,
    budgetGuidance: oversized
      ? 'Consider full file export, focused continuity mode, or ordered multi-part output. Note: uploading files or splitting messages does not bypass the destination model context limits.'
      : null,
  };
}

export function splitPromptIntoParts(prompt: string, maxCharsPerPart: number): string[] {
  if (maxCharsPerPart <= 0 || prompt.length <= maxCharsPerPart) {
    return [prompt];
  }

  const parts: string[] = [];
  let offset = 0;
  while (offset < prompt.length) {
    parts.push(prompt.slice(offset, offset + maxCharsPerPart));
    offset += maxCharsPerPart;
  }

  return parts.map((part, idx) => `[Part ${String(idx + 1)} of ${String(parts.length)}]\n${part}`);
}
