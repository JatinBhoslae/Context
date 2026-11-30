export interface TokenBudgetConfig {
  destinationLimitTokens: number;
  reservedOutputTokens: number;
}

export interface TokenEstimationReport {
  characterCount: number;
  wordCount: number;
  estimatedTokenCount: number;
  estimationMethod: 'heuristic-chars-per-token-4';
  destinationLimitTokens: number;
  reservedOutputTokens: number;
  availablePromptBudgetTokens: number;
  utilizationRatio: number;
  oversized: boolean;
  warnings: string[];
  budgetGuidance: string | null;
}

export const DEFAULT_TOKEN_BUDGET: TokenBudgetConfig = {
  destinationLimitTokens: 128_000,
  reservedOutputTokens: 4_096,
};

export function estimateTokens(
  text: string,
  config: Partial<TokenBudgetConfig> = {},
): TokenEstimationReport {
  const destinationLimitTokens =
    config.destinationLimitTokens ?? DEFAULT_TOKEN_BUDGET.destinationLimitTokens;
  const reservedOutputTokens =
    config.reservedOutputTokens ?? DEFAULT_TOKEN_BUDGET.reservedOutputTokens;

  const characterCount = text.length;
  const trimmed = text.trim();
  const wordCount = trimmed.length === 0 ? 0 : trimmed.split(/\s+/).length;
  const estimatedTokenCount = Math.ceil(characterCount / 4);
  const availablePromptBudgetTokens = Math.max(1, destinationLimitTokens - reservedOutputTokens);
  const utilizationRatio = estimatedTokenCount / availablePromptBudgetTokens;
  const oversized = estimatedTokenCount > availablePromptBudgetTokens;

  const warnings: string[] = [];
  if (oversized) {
    warnings.push(
      `Estimated prompt (${String(estimatedTokenCount)} tokens) exceeds available budget (${String(availablePromptBudgetTokens)} tokens).`,
    );
  }

  return {
    characterCount,
    wordCount,
    estimatedTokenCount,
    estimationMethod: 'heuristic-chars-per-token-4',
    destinationLimitTokens,
    reservedOutputTokens,
    availablePromptBudgetTokens,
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
