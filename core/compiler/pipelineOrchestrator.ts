import type { BehavioralAnalysisResult } from '../../types/behavior';
import type { CaptureInput, CapturedConversation } from '../../types/capture';
import type { Conversation } from '../../types/cir';
import type { CompilationMode, CompiledContextOutput } from '../../types/compiler';
import type { ContextDNAExtractionResult } from '../../types/contextDna';
import type { SessionStateResult } from '../../types/sessionState';
import { analyzeBehaviorAndNegativeMemory } from '../behavior/behaviorEngine';
import { captureConversation } from '../capture/captureEngine';
import { extractContextDNA } from '../context-dna/contextDnaEngine';
import { computeContentHash } from '../integrity/contentHash';
import {
  validateConversationIntegrity,
  type DetailedIntegrityValidation,
} from '../integrity/integrityValidator';
import { convertCapturedConversationToCIR } from '../normalization/cirBuilder';
import { redactSensitiveText, type RedactionResult } from '../privacy/privacyEngine';
import { buildSessionStateAndCheckpoint } from '../session-state/sessionStateEngine';
import {
  DEFAULT_TOKEN_BUDGET,
  estimateTokens,
  type TokenEstimationReport,
} from '../tokenization/tokenManager';
import { compileContextPrompt } from './contextCompiler';

export interface PipelineOptions {
  mode?: CompilationMode | undefined;
  excludeBehavioralContext?: boolean | undefined;
  redactSecrets?: boolean | undefined;
  nextUserRequest?: string | undefined;
  destinationLimitTokens?: number | undefined;
  reservedOutputTokens?: number | undefined;
}

export interface PipelineExecutionResult {
  captured: CapturedConversation;
  cir: Conversation;
  dna: ContextDNAExtractionResult;
  behavior: BehavioralAnalysisResult;
  sessionState: SessionStateResult;
  integrity: DetailedIntegrityValidation;
  compiled: CompiledContextOutput;
  tokenReport: TokenEstimationReport;
  redaction: RedactionResult | null;
  finalPrompt: string;
}

/**
 * Executes the complete local ContextOS pipeline from raw input to compiled CRP v1.0 prompt.
 */
export async function runContextOSPipeline(
  input: CaptureInput,
  options: PipelineOptions = {},
): Promise<PipelineExecutionResult> {
  const captureResult = captureConversation(input);
  if (!captureResult.ok) {
    throw new Error(captureResult.error.message);
  }

  const captured = captureResult.conversation;
  const cir = await convertCapturedConversationToCIR(captured);
  const dna = extractContextDNA(cir);
  const behavior = analyzeBehaviorAndNegativeMemory(cir, {
    excludeBehavioralContext: options.excludeBehavioralContext,
  });
  const sessionState = buildSessionStateAndCheckpoint(cir, dna, behavior.negativeMemory);
  const integrity = await validateConversationIntegrity(cir);

  const destinationLimitTokens =
    options.destinationLimitTokens ?? DEFAULT_TOKEN_BUDGET.destinationLimitTokens;
  const reservedOutputTokens =
    options.reservedOutputTokens ??
    (options.destinationLimitTokens !== undefined
      ? Math.min(
          DEFAULT_TOKEN_BUDGET.reservedOutputTokens,
          Math.floor(destinationLimitTokens * 0.25),
        )
      : DEFAULT_TOKEN_BUDGET.reservedOutputTokens);
  const availablePromptBudgetTokens = Math.max(1, destinationLimitTokens - reservedOutputTokens);
  const hasExplicitBudget =
    options.destinationLimitTokens !== undefined || options.reservedOutputTokens !== undefined;

  const compiled = await compileContextPrompt({
    conversation: cir,
    contextDna: dna,
    behavioralFingerprint: behavior.fingerprint,
    styleBlueprint: behavior.styleBlueprint,
    negativeMemory: behavior.negativeMemory,
    decisionLedger: dna.decisionLedger,
    technicalIndex: dna.technicalIndex,
    timeline: sessionState.timeline,
    referenceIndex: sessionState.referenceIndex,
    checkpoint: sessionState.checkpoint,
    integrityReport: integrity.report,
    privacyOptions: {
      excludeBehavioralContext: options.excludeBehavioralContext,
    },
    budget: hasExplicitBudget ? { maxEstimatedTokens: availablePromptBudgetTokens } : undefined,
    nextUserRequest: options.nextUserRequest,
    mode: options.mode ?? 'full-continuity',
  });

  const redaction = options.redactSecrets ? redactSensitiveText(compiled.prompt) : null;
  const finalPrompt = redaction ? redaction.redactedText : compiled.prompt;
  const finalIntegrityHash = await computeContentHash(finalPrompt);
  const tokenReport = estimateTokens(finalPrompt, {
    destinationLimitTokens,
    reservedOutputTokens,
  });
  const compiledWithFinalHash: CompiledContextOutput = {
    ...compiled,
    prompt: finalPrompt,
    characterCount: finalPrompt.length,
    estimatedTokenCount: tokenReport.estimatedTokenCount,
    contentIntegrityHash: finalIntegrityHash,
  };

  return {
    captured,
    cir,
    dna,
    behavior,
    sessionState,
    integrity,
    compiled: compiledWithFinalHash,
    tokenReport,
    redaction,
    finalPrompt,
  };
}
