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
