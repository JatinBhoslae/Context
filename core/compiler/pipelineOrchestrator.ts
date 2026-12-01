
import type {
  BehavioralAnalysisResult,
} from '../../types/behavior';

import type {
  CaptureInput,
  CapturedConversation,
} from '../../types/capture';

import type {
  Conversation,
} from '../../types/cir';

import type {
  CompilationMode,
  CompiledContextOutput,
  CompilerFormat,
  CRPSectionId,
} from '../../types/compiler';

import type {
  ContextDNAExtractionResult,
} from '../../types/contextDna';

import type {
  SessionStateResult,
} from '../../types/sessionState';

import {
  analyzeBehaviorAndNegativeMemory,
} from '../behavior/behaviorEngine';

import {
  captureConversation,
} from '../capture/captureEngine';

import {
  extractContextDNA,
} from '../context-dna/contextDnaEngine';

import {
  validateConversationIntegrity,
  type DetailedIntegrityValidation,
} from '../integrity/integrityValidator';

import {
  convertCapturedConversationToCIR,
} from '../normalization/cirBuilder';

import type {
  RedactionResult,
} from '../privacy/privacyEngine';

import {
  buildSessionStateAndCheckpoint,
} from '../session-state/sessionStateEngine';

import {
  resolveTokenBudget,
  type TokenEstimationReport,
} from '../tokenization/tokenManager';

import {
  compileContextPrompt,
  finalizeCompiledOutput,
} from './contextCompiler';

/**
 * Shared configuration contract for the
 * local ContextOS compilation pipeline.
 *
 * Options are intentionally independent
 * of the UI and storage implementation.
 *
 * Existing callers remain compatible
 * when new options are omitted.
 */
export interface PipelineOptions {
  mode?: CompilationMode | undefined;

  format?: CompilerFormat | undefined;

  customSections?: CRPSectionId[] | undefined;
  includeEvidenceMarkers?: boolean | undefined;

  excludeBehavioralContext?: boolean | undefined;

  redactSecrets?: boolean | undefined;

  nextUserRequest?: string | undefined;

  destinationLimitTokens?: number | undefined;

  reservedOutputTokens?: number | undefined;

  overheadAllowanceTokens?: number | undefined;
}

/**
 * Complete result of the local compilation
 * pipeline.
 *
 * Intermediate records remain available
 * for local Workspace inspection.
 *
 * Only finalPrompt represents the finalized
 * portable context output.
 */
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

export type PipelineStage = 'capture' | 'normalization' | 'integrity' | 'dna' | 'behavior' | 'state' | 'compilation' | 'finalization';
export interface PipelineObserver {
  onStage?: (stage: PipelineStage, elapsedMs: number) => void;
  onCandidateMeasured?: () => void;
}

/**
 * Executes the complete local ContextOS pipeline
 * from raw input to finalized CRP output.
 *
 * All compilation options are forwarded to
 * the canonical compiler before final privacy,
 * token estimation and integrity processing.
 *
 * No UI-specific settings or browser storage
 * dependencies are introduced into this engine.
 */
export async function runContextOSPipeline(
  input: CaptureInput,
  options: PipelineOptions = {},
  observer?: PipelineObserver,
): Promise<PipelineExecutionResult> {
  // Resolve and validate the token budget
  // before performing expensive processing.
  const resolvedBudget = resolveTokenBudget({
    destinationLimitTokens:
      options.destinationLimitTokens,

    reservedOutputTokens:
      options.reservedOutputTokens,

    overheadAllowanceTokens:
      options.overheadAllowanceTokens,
  });

  // Resolve backward-compatible compiler
  // configuration once for this execution.
  const mode =
    options.mode ?? 'full-continuity';

  const format =
    options.format ?? 'markdown';

  const customSections =
    options.customSections === undefined
      ? undefined
      : [...options.customSections];

  let stageStart = observer?.onStage ? performance.now() : 0;
  const markStage = (stage: PipelineStage): void => {
    if (!observer?.onStage) return;
    const now = performance.now();
    observer.onStage(stage, now - stageStart);
    stageStart = performance.now();
  };
  // Capture the supplied conversation.
  const captureResult =
    captureConversation(input);

  if (!captureResult.ok) {
    throw new Error(
      captureResult.error.message,
    );
  }

  const captured =
    captureResult.conversation;
  markStage('capture');

  // Normalize the captured conversation
  // into its canonical intermediate form.
  const cir =
    await convertCapturedConversationToCIR(
      captured,
    );
  markStage('normalization');

  // Validate the original normalized
  // conversation before compilation.
  const integrity =
    await validateConversationIntegrity(
      cir,
    );

  markStage('integrity');
  if (!integrity.report.valid) throw new Error('Conversation failed integrity validation. No context was generated.');

  // Extract structured contextual knowledge.
  const dna =
    extractContextDNA(cir);
  markStage('dna');

  // Reconstruct behavioral preferences
  // and rejected or failed approaches.
  const behavior =
    analyzeBehaviorAndNegativeMemory(
      cir,
      {
        excludeBehavioralContext:
          options.excludeBehavioralContext,
      },
    );

  markStage('behavior');

  // Reconstruct current conversational
  // state and continuation information.
  const sessionState =
    buildSessionStateAndCheckpoint(
      cir,
      dna,
      behavior.negativeMemory,
    );

  markStage('state');

  // Compile using the requested mode,
  // output format, privacy and token budget.
  const compiled =
    await compileContextPrompt({
      conversation: cir,

      contextDna: dna,

      behavioralFingerprint:
        behavior.fingerprint,

      styleBlueprint:
        behavior.styleBlueprint,

      negativeMemory:
        behavior.negativeMemory,

      decisionLedger:
        dna.decisionLedger,

      technicalIndex:
        dna.technicalIndex,

      timeline:
        sessionState.timeline,

      referenceIndex:
        sessionState.referenceIndex,

      checkpoint:
        sessionState.checkpoint,
      workingState: sessionState.state,

      integrityReport:
        integrity.report,

      privacyOptions: {
        excludeBehavioralContext:
          options.excludeBehavioralContext,

        redactSecrets:
          options.redactSecrets,
      },

      budget: {
        maxEstimatedTokens:
          resolvedBudget.availablePromptBudgetTokens,
      },

      nextUserRequest:
        options.nextUserRequest,

      mode,

      format,

      customSections,
      includeEvidenceMarkers: options.includeEvidenceMarkers,
    }, observer?.onCandidateMeasured);
  markStage('compilation');

  // Apply the canonical finalization process.
  //
  // Privacy filtering, actual local token
  // counting, character count and SHA-256
  // integrity describe the final output.
  const {
    compiled: compiledWithFinalHash,
    tokenReport,
    redaction,
  } = await finalizeCompiledOutput(
    compiled,
    {
      redactSecrets:
        options.redactSecrets,

      resolvedBudget,
    },
  );

  markStage('finalization');
  const finalPrompt =
    compiledWithFinalHash.prompt;

  return {
    captured,

    cir,

    dna,

    behavior,

    sessionState,

    integrity,

    compiled:
      compiledWithFinalHash,

    tokenReport,

    redaction,

    finalPrompt,
  };
}
