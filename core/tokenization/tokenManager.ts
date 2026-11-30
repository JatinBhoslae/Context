
import { encode } from 'gpt-tokenizer/encoding/cl100k_base';

export interface TokenBudgetConfig {
  destinationLimitTokens: number;
  reservedOutputTokens: number;
  overheadAllowanceTokens?: number | undefined;
}

export interface TokenBudgetInput {
  destinationLimitTokens?: number | undefined;
  reservedOutputTokens?: number | undefined;
  overheadAllowanceTokens?: number | undefined;
}

export interface ResolvedTokenBudget {
  destinationLimitTokens: number;
  reservedOutputTokens: number;
  overheadAllowanceTokens: number;
  availablePromptBudgetTokens: number;
  encoding: string;
  estimationMethod: 'local-bpe-tokenizer';
}

export interface TokenEstimationReport {
  characterCount: number;
  wordCount: number;
  estimatedTokenCount: number;
  estimationMethod: 'local-bpe-tokenizer';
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
 * Resolves and validates the token budget.
 * Rejects invalid, fractional, negative and impossible budgets.
 */
export function resolveTokenBudget(
  config: TokenBudgetInput = {},
): ResolvedTokenBudget {
  const destinationLimitTokens =
    config.destinationLimitTokens ??
    DEFAULT_TOKEN_BUDGET.destinationLimitTokens;

  const overheadAllowanceTokens =
    config.overheadAllowanceTokens ??
    DEFAULT_TOKEN_BUDGET.overheadAllowanceTokens ??
    0;

  if (
    !Number.isSafeInteger(destinationLimitTokens) ||
    destinationLimitTokens <= 0
  ) {
    throw new Error(
      `Invalid destinationLimitTokens: ${String(
        destinationLimitTokens,
      )}. Must be a positive safe integer.`,
    );
  }

  if (
    !Number.isSafeInteger(overheadAllowanceTokens) ||
    overheadAllowanceTokens < 0
  ) {
    throw new Error(
      `Invalid overheadAllowanceTokens: ${String(
        overheadAllowanceTokens,
      )}. Must be a non-negative safe integer.`,
    );
  }

  const reservedOutputTokens =
    config.reservedOutputTokens ??
    Math.min(
      DEFAULT_TOKEN_BUDGET.reservedOutputTokens,
      Math.floor(destinationLimitTokens * 0.25),
    );

  if (
    !Number.isSafeInteger(reservedOutputTokens) ||
    reservedOutputTokens < 0
  ) {
    throw new Error(
      `Invalid reservedOutputTokens: ${String(
        reservedOutputTokens,
      )}. Must be a non-negative safe integer.`,
    );
  }

  const availablePromptBudgetTokens =
    destinationLimitTokens -
    reservedOutputTokens -
    overheadAllowanceTokens;

  if (availablePromptBudgetTokens <= 0) {
    throw new Error(
      `Impossible token budget: destinationLimitTokens (${String(
        destinationLimitTokens,
      )}) must exceed reservedOutputTokens (${String(
        reservedOutputTokens,
      )}) + overheadAllowanceTokens (${String(
        overheadAllowanceTokens,
      )}).`,
    );
  }

  return {
    destinationLimitTokens,
    reservedOutputTokens,
    overheadAllowanceTokens,
    availablePromptBudgetTokens,
    encoding: 'cl100k_base',
    estimationMethod: 'local-bpe-tokenizer',
  };
}

/**
 * Counts text tokens locally using the cl100k_base
 * BPE vocabulary.
 *
 * Special-token spellings in imported conversations
 * are treated as ordinary text.
 *
 * Counts are exact for this text encoding, but may
 * differ from destination models using other tokenizers.
 */
export function countLocalTokens(text: string): number {
  if (text.length === 0) {
    return 0;
  }

  return encode(text, {
    allowedSpecial: new Set<string>(),
    disallowedSpecial: new Set<string>(),
  }).length;
}

/**
 * Measures text and generates a complete token budget report.
 */
export function estimateTokens(
  text: string,
  config: TokenBudgetInput = {},
): TokenEstimationReport {
  const budget = resolveTokenBudget(config);

  const characterCount = text.length;

  const trimmed = text.trim();

  const wordCount =
    trimmed.length === 0
      ? 0
      : trimmed.split(/\s+/).length;

  const estimatedTokenCount = countLocalTokens(text);

  const utilizationRatio =
    estimatedTokenCount /
    budget.availablePromptBudgetTokens;

  const oversized =
    estimatedTokenCount >
    budget.availablePromptBudgetTokens;

  const warnings: string[] = [];

  if (oversized) {
    warnings.push(
      `Estimated prompt (${String(
        estimatedTokenCount,
      )} tokens) exceeds available budget (${String(
        budget.availablePromptBudgetTokens,
      )} tokens).`,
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
    availablePromptBudgetTokens:
      budget.availablePromptBudgetTokens,
    utilizationRatio,
    oversized,
    warnings,
    budgetGuidance: oversized
      ? 'Consider increasing the destination budget, using Focused Continuity, or explicitly reducing the selected context. Uploading files or splitting messages does not bypass the destination model context limits.'
      : null,
  };
}

/**
 * Splits a prompt into ordered character-based parts.
 *
 * This is an export utility, not a token-budget bypass.
 */
export function splitPromptIntoParts(
  prompt: string,
  maxCharsPerPart: number,
): string[] {
  if (
    !Number.isSafeInteger(maxCharsPerPart) ||
    maxCharsPerPart <= 0
  ) {
    throw new Error(
      'maxCharsPerPart must be a positive safe integer.',
    );
  }

  if (prompt.length <= maxCharsPerPart) {
    return [prompt];
  }

  const parts: string[] = [];
  let offset = 0;

  while (offset < prompt.length) {
    let end = Math.min(
      offset + maxCharsPerPart,
      prompt.length,
    );

    // Avoid splitting a UTF-16 surrogate pair.
    if (end < prompt.length) {
      const previousChar = prompt.charCodeAt(end - 1);
      const nextChar = prompt.charCodeAt(end);

      const splitsSurrogatePair =
        previousChar >= 0xd800 &&
        previousChar <= 0xdbff &&
        nextChar >= 0xdc00 &&
        nextChar <= 0xdfff;

      if (splitsSurrogatePair) {
        end -= 1;

        if (end === offset) {
          end = Math.min(offset + 2, prompt.length);
        }
      }
    }

    parts.push(prompt.slice(offset, end));
    offset = end;
  }

  return parts.map(
    (part, index) =>
      `[Part ${String(index + 1)} of ${String(
        parts.length,
      )}]\n${part}`,
  );
}
