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
    ids.add(artifact.sourceMessageId);
  }
  if (!input.privacyOptions?.excludeBehavioralContext) {
    for (const preference of input.behavioralFingerprint.preferences) {
      for (const evidence of preference.evidence) ids.add(evidence.sourceMessageId);
    }
  }
  for (const reference of input.referenceIndex.entries) {
    for (const candidate of reference.candidates) ids.add(candidate.sourceMessageId);
  }
  for (const evidence of input.checkpoint.evidence) ids.add(evidence.sourceMessageId);
  for (const id of input.checkpoint.latestRelevantMessageIds) ids.add(id);
  return ids;
}

function scoreMessageRelevance(
  message: Message,
  index: number,
  total: number,
  importantIds: ReadonlySet<string>,
  queryTerms: ReadonlySet<string>,
): number {
  const messageTerms = terms(activeText(message));
  let matches = 0;
  for (const term of queryTerms) {
    if (messageTerms.has(term)) matches += 1;
  }
  return (importantIds.has(message.id) ? 12 : 0) +
    Math.min(6, matches * 1.5) +
    (index / Math.max(1, total - 1)) * 3;
}

function formatSectionHeader(id: CRPSectionId, title: string, format: CompilerFormat): string {
  return format === 'markdown' ? `## [${id}] ${title}` : `=== [${id}] ${title} ===`;
}

/**
 * Selects complete messages and sections against the actual serialized prompt.
 * Full, raw and custom modes never silently discard requested content.
 * The compiler keeps the pre-redaction text for the shared finalizer, but
 * measures the redacted candidate when the requested privacy option is enabled.
 */
export async function compileContextPrompt(
  input: ContextCompilerInput,
): Promise<CompiledContextOutput> {
  const mode = input.mode ?? 'full-continuity';
  const format = input.format ?? 'markdown';
  const requestedSections = resolveSections(input, mode);
  const messages = input.conversation.messages;
  const focused = mode === 'focused-continuity';
  const maxTokens = input.budget?.maxEstimatedTokens ??
    resolveTokenBudget().availablePromptBudgetTokens;
  const maxCharacters = input.budget?.maxCharacters;

  if (!Number.isSafeInteger(maxTokens) || maxTokens <= 0) {
    throw new Error('Invalid prompt token budget: expected a positive safe integer.');
  }
  if (maxCharacters !== undefined &&
    (!Number.isSafeInteger(maxCharacters) || maxCharacters <= 0)) {
    throw new Error('Invalid prompt character budget: expected a positive safe integer.');
  }

  const importantIds = getImportantMessageIds(input);
  const latestUserMessage = [...messages].reverse().find((message) => message.role === 'user');
  const queryTerms = terms([
    input.nextUserRequest ?? '',
    latestUserMessage ? activeText(latestUserMessage) : '',
    input.checkpoint.currentObjective ?? '',
    input.checkpoint.suggestedContinuationPoint ?? '',
  ].join(' '));

  const mandatoryIds = new Set<string>();
  if (requestedSections.includes('L')) {
    if (latestUserMessage) mandatoryIds.add(latestUserMessage.id);
    const latestMessage = messages[messages.length - 1];
    if (latestMessage) mandatoryIds.add(latestMessage.id);
  }

  let selectedIds = new Set<string>(
    focused ? mandatoryIds :
      requestedSections.includes('L') ? messages.map((message) => message.id) : [],
  );
  let selectedSections = new Set<CRPSectionId>(
    focused
      ? requestedSections.filter((section) => REQUIRED_FOCUSED_SECTIONS.has(section))
      : requestedSections,
  );

  // Cache unchanged section text and complete transcript entries. Only metadata
  // and the selected transcript need to be rebuilt for each trial selection.
  const sectionCache = new Map<CRPSectionId, string>();
  const transcriptCache = new Map<string, string>();
  const buildCandidate = (ids: ReadonlySet<string>, sectionSet: ReadonlySet<CRPSectionId>) => {
    const sections = requestedSections.filter((section) => sectionSet.has(section));
    const includedMessages = sections.includes('L')
      ? messages.filter((message) => ids.has(message.id)) : [];