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
import { estimateTokens, type TokenEstimationReport } from '../tokenization/tokenManager';
import { compileContextPrompt } from './contextCompiler';

export interface PipelineOptions {
  mode?: CompilationMode | undefined;
  excludeBehavioralContext?: boolean | undefined;
  redactSecrets?: boolean | undefined;
  nextUserRequest?: string | undefined;
  destinationLimitTokens?: number | undefined;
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

  const reservedOutputTokens =
    options.destinationLimitTokens !== undefined
      ? Math.min(1024, Math.floor(options.destinationLimitTokens * 0.25))
      : undefined;
  const maxPromptTokens =
    options.destinationLimitTokens !== undefined && reservedOutputTokens !== undefined
      ? Math.max(256, options.destinationLimitTokens - reservedOutputTokens)
      : undefined;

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
    budget: maxPromptTokens !== undefined ? { maxEstimatedTokens: maxPromptTokens } : undefined,
    nextUserRequest: options.nextUserRequest,
    mode: options.mode ?? 'full-continuity',
  });

  const redaction = options.redactSecrets ? redactSensitiveText(compiled.prompt) : null;
  const finalPrompt = redaction ? redaction.redactedText : compiled.prompt;
  const finalIntegrityHash = await computeContentHash(finalPrompt);
  const compiledWithFinalHash: CompiledContextOutput = {
    ...compiled,
    prompt: finalPrompt,
    contentIntegrityHash: finalIntegrityHash,
  };
  const tokenReport = estimateTokens(
    finalPrompt,
    options.destinationLimitTokens !== undefined
      ? { destinationLimitTokens: options.destinationLimitTokens }
      : {},
  );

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
