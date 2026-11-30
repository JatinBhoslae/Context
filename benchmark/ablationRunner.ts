import { compileContextPrompt } from '../core/compiler/contextCompiler';
import { runContextOSPipeline } from '../core/compiler/pipelineOrchestrator';
import { estimateTokens } from '../core/tokenization/tokenManager';
import type { CRPSectionId } from '../types/compiler';
import type { AblationMode, AblationPackage, BenchmarkFixture } from './types';

export const ALL_ABLATION_MODES: AblationMode[] = [
  'transcript-only',
  'transcript-plus-protocol',
  'without-behavioral-fingerprint',
  'without-negative-memory',
  'without-decision-ledger',
  'without-session-checkpoint',
  'complete-context-dna',
];

const ALL_SECTIONS: CRPSectionId[] = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
];

function getSectionsForAblation(mode: AblationMode): CRPSectionId[] {
  switch (mode) {
    case 'transcript-plus-protocol':
      return ['A', 'L'];
    case 'without-behavioral-fingerprint':
      return ALL_SECTIONS.filter((s) => s !== 'D' && s !== 'E');
    case 'without-negative-memory':
      return ALL_SECTIONS.filter((s) => s !== 'H');
    case 'without-decision-ledger':
      return ALL_SECTIONS.filter((s) => s !== 'G');
    case 'without-session-checkpoint':
      return ALL_SECTIONS.filter((s) => s !== 'C' && s !== 'M');
    case 'complete-context-dna':
    case 'transcript-only':
      return ALL_SECTIONS;
  }
}

/**
 * Generates ablation prompt packages for all 7 component configurations.
 */
export async function generateAblationPackages(
  fixture: BenchmarkFixture,
): Promise<AblationPackage[]> {
  const base = await runContextOSPipeline(
    { rawContent: fixture.rawTranscript },
    { mode: 'full-continuity' },
  );

  const packages: AblationPackage[] = [];

  for (const ablationMode of ALL_ABLATION_MODES) {
    let promptText: string;

    if (ablationMode === 'transcript-only') {
      promptText = fixture.rawTranscript;
    } else {
      const compiled = await compileContextPrompt({
        conversation: base.cir,
        contextDna: base.dna,
        behavioralFingerprint: base.behavior.fingerprint,
        styleBlueprint: base.behavior.styleBlueprint,
        negativeMemory: base.behavior.negativeMemory,
        decisionLedger: base.dna.decisionLedger,
        technicalIndex: base.dna.technicalIndex,
        timeline: base.sessionState.timeline,
        referenceIndex: base.sessionState.referenceIndex,
        checkpoint: base.sessionState.checkpoint,
        integrityReport: base.integrity.report,
        mode: 'custom',
        customSections: getSectionsForAblation(ablationMode),
      });
      promptText = compiled.prompt;
    }

    const tokenReport = estimateTokens(promptText);
    packages.push({
      fixtureId: fixture.id,
      ablationMode,
      promptText,
      characterCount: promptText.length,
      estimatedTokens: tokenReport.estimatedTokenCount,
    });
  }

  return packages;
}
