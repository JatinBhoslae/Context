import type { Message } from '../../types/cir';
import {
  CRP_PROTOCOL_VERSION,
  type CompilationMode,
  type CompiledContextOutput,
  type CompilerFormat,
  type ContextCompilerInput,
  type CRPSectionId,
} from '../../types/compiler';
import { computeContentHash } from '../integrity/contentHash';
import { redactSensitiveText, type RedactionResult } from '../privacy/privacyEngine';
import {
  countLocalTokens,
  estimateTokens,
  resolveTokenBudget,
  type ResolvedTokenBudget,
} from '../tokenization/tokenManager';
import {
  CRP_INITIALIZATION_INSTRUCTIONS,
  wrapImportedContentSafely,
} from '../protocol/crpProtocol';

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

const RAW_SECTIONS: CRPSectionId[] = ['A', 'B', 'L', 'N'];

function resolveSections(input: ContextCompilerInput, mode: CompilationMode): CRPSectionId[] {
  const excludeBehavior = input.privacyOptions?.excludeBehavioralContext === true;
  let sections: CRPSectionId[];

  if (mode === 'raw') {
    sections = [...RAW_SECTIONS];
  } else if (mode === 'custom' && input.customSections && input.customSections.length > 0) {
    sections = [...input.customSections];
  } else {
    sections = [...ALL_SECTIONS];
  }

  if (excludeBehavior) {
    sections = sections.filter((s) => s !== 'D' && s !== 'E');
  }
  return [...new Set(sections)];
}

const REQUIRED_FOCUSED_SECTIONS = new Set<CRPSectionId>([
  'A', 'B', 'C', 'F', 'G', 'H', 'L', 'M', 'N',
]);

function activeText(message: Message): string {
  const version =
    message.versions.find((v) => v.versionId === message.activeVersionId) ??
    message.versions[0];
  return version?.normalizedText ?? '';
}

function terms(text: string): Set<string> {
  return new Set(
    (text.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? [])
      .filter((term) => term.length >= 3),
  );
}

function getImportantMessageIds(input: ContextCompilerInput): Set<string> {
  const ids = new Set<string>();
  for (const decision of input.decisionLedger) {
    if (decision.status === 'confirmed' || decision.status === 'conflicted') {
      for (const id of decision.supportingMessageIds) ids.add(id);
    }
  }
  for (const record of [
    ...input.contextDna.requirements,
    ...input.contextDna.constraints,
    ...input.contextDna.objectives,
    ...input.contextDna.contextDna.corrections,
  ]) {
    for (const evidence of record.evidence) ids.add(evidence.sourceMessageId);
  }
  for (const record of input.negativeMemory.records) {
    for (const id of record.supportingMessageIds) ids.add(id);
  }
  for (const artifact of input.technicalIndex.items) {