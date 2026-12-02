import type { ContextCompilerInput } from '../../types/compiler';
import { acceptedReplacement } from '../context-dna/textAnalysis';
import { sameNamedTask } from '../session-state/explicitTaskEvents';

/** Report demonstrable conflicts only; this is not a semantic validator. */
export function findContextContradictions(input: ContextCompilerInput): string[] {
  const warnings = new Set<string>();
  if (input.contextDna.conflicts.some((conflict) => conflict.resolutionStatus === 'unresolved')) warnings.add('Unresolved decision conflict; consult user evidence before continuing.');
  const confirmed = input.decisionLedger.filter((decision) => decision.status === 'confirmed');
  const rejected = input.decisionLedger.filter((decision) => decision.status === 'rejected');
  for (const decision of confirmed) {
    const value = (decision.selectedOption ?? decision.proposedOption).toLowerCase();
    if (rejected.some((other) => other.subject === decision.subject && other.proposedOption.toLowerCase() === value)) {
      warnings.add(`Conflicting confirmed and rejected decision for ${decision.subject}; consult latest user evidence.`);
    }
    if (input.negativeMemory.records.some((record) => record.status === 'rejected' && (record.originalApproach.toLowerCase() === value || acceptedReplacement(record.originalApproach)?.replacement.toLowerCase() === value))) {
      warnings.add(`Confirmed decision also appears as rejected negative memory for ${decision.subject}; consult latest user evidence.`);
    }
  }
  const active = input.workingState?.activeTask;
  if (active && input.negativeMemory.records.some((record) => record.status === 'postponed' && sameNamedTask(record.originalApproach, active.title))) {
    warnings.add('Active task is also marked postponed; consult latest user evidence.');
  }
  return [...warnings];
}
