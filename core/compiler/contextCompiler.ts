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
    const includedIds = new Set(includedMessages.map((message) => message.id));
    const omittedMessages = messages.filter((message) => !includedIds.has(message.id));
    const omittedSections = ALL_SECTIONS.filter((section) => !sectionSet.has(section));
    const prompt = renderContextPrompt(
      input, sections, includedMessages, omittedMessages, omittedSections,
      sectionCache, transcriptCache,
    );
    const measuredPrompt = input.privacyOptions?.redactSecrets
      ? redactSensitiveText(prompt).redactedText : prompt;
    const measuredTokens = countLocalTokens(measuredPrompt);
    return {
      prompt, sections, includedMessages, omittedMessages, omittedSections,
      measuredTokens,
      fits: measuredTokens <= maxTokens &&
        (maxCharacters === undefined || measuredPrompt.length <= maxCharacters),
    };
  };

  let candidate = buildCandidate(selectedIds, selectedSections);

  // Avoid repeated serialization for conversations whose complete context fits.
  let completeContextFits = false;
  if (focused && candidate.fits) {
    const allIds = new Set(messages.map((message) => message.id));
    const allSections = new Set(requestedSections);
    const completeCandidate = buildCandidate(allIds, allSections);
    if (completeCandidate.fits) {
      selectedIds = allIds;
      selectedSections = allSections;
      candidate = completeCandidate;
      completeContextFits = true;
    }
  }

  if (focused && candidate.fits && !completeContextFits) {
    const ranked = messages.map((message, index) => ({
      message, index,
      score: scoreMessageRelevance(message, index, messages.length, importantIds, queryTerms),
    })).sort((a, b) => b.score - a.score || b.index - a.index);

    const tryMessage = (item: (typeof ranked)[number]) => {
      if (!selectedSections.has('L') || selectedIds.has(item.message.id)) return;
      const trialIds = new Set(selectedIds);
      trialIds.add(item.message.id);
      const neighbor = messages[item.index + (item.message.role === 'assistant' ? -1 : 1)];
      if (neighbor && ((item.message.role === 'assistant' && neighbor.role === 'user') ||
        (item.message.role === 'user' && neighbor.role === 'assistant'))) {
        trialIds.add(neighbor.id);
      }
      const trial = buildCandidate(trialIds, selectedSections);
      if (trial.fits) {
        selectedIds = trialIds;
        candidate = trial;
        return;
      }
      // A standalone user statement may carry an explicit decision even
      // when its adjacent assistant reply is too large to include.
      if (item.message.role === 'user' && importantIds.has(item.message.id)) {
        const evidenceIds = new Set(selectedIds);
        evidenceIds.add(item.message.id);
        const evidenceTrial = buildCandidate(evidenceIds, selectedSections);
        if (evidenceTrial.fits) {
          selectedIds = evidenceIds;
          candidate = evidenceTrial;
        }
      }
    };
    const trySection = (section: CRPSectionId) => {
      if (!requestedSections.includes(section) || selectedSections.has(section)) return;
      const trialSections = new Set(selectedSections);
      trialSections.add(section);
      const trial = buildCandidate(selectedIds, trialSections);
      if (trial.fits) {
        selectedSections = trialSections;
        candidate = trial;
      }
    };

    // Prioritize evidence over unrelated history and large style examples.
    for (const item of ranked) {
      if (importantIds.has(item.message.id)) tryMessage(item);
    }
    for (const section of ['I', 'K', 'D'] as const) trySection(section);
    for (const item of ranked) {
      if (!importantIds.has(item.message.id)) tryMessage(item);
    }
    for (const section of ['J', 'E'] as const) trySection(section);
  }

  const warnings: string[] = [];
  if (candidate.omittedMessages.length > 0) {
    warnings.push(`${String(candidate.omittedMessages.length)} transcript message(s) intentionally excluded.`);
  }
  if (candidate.omittedSections.length > 0) {
    warnings.push(`Sections not included: ${candidate.omittedSections.join(', ')}.`);
  }
  if (!candidate.fits) {
    warnings.push(focused
      ? 'Mandatory context exceeds the configured budget.'
      : 'Complete context exceeds the configured budget.');
  }

  return {
    protocolVersion: CRP_PROTOCOL_VERSION,
    mode,
    format,
    prompt: candidate.prompt,
    characterCount: candidate.prompt.length,
    estimatedTokenCount: countLocalTokens(candidate.prompt),
    includedSections: candidate.sections,
    omittedSections: candidate.omittedSections,
    includedMessageIds: candidate.includedMessages.map((message) => message.id),
    omittedMessageIds: candidate.omittedMessages.map((message) => message.id),
    mandatoryMessageIds: [...mandatoryIds],
    availablePromptBudgetTokens: maxTokens,
    oversized: !candidate.fits,
    warnings,
    contentIntegrityHash: await computeContentHash(candidate.prompt),
  };
}

function renderContextPrompt(
  input: ContextCompilerInput,
  sections: CRPSectionId[],
  includedMessages: Message[],
  omittedMessages: Message[],
  omittedSections: CRPSectionId[],
  sectionCache: Map<CRPSectionId, string>,
  transcriptCache: Map<string, string>,
): string {
  const format = input.format ?? 'markdown';
  const parts: string[] = [];

  for (const sec of sections) {
    const cacheable = sec !== 'B' && sec !== 'L';
    const cached = cacheable ? sectionCache.get(sec) : undefined;
    if (cached !== undefined) {
      parts.push(cached);
      continue;
    }
    switch (sec) {
      case 'A':
        parts.push(
          `${formatSectionHeader('A', 'Initialization Instructions', format)}\n${CRP_INITIALIZATION_INSTRUCTIONS}`,
        );
        break;
      case 'B': {
        const meta = input.conversation.captureMetadata;
        parts.push(
          [
            formatSectionHeader('B', 'Source Metadata', format),
            `- Protocol: ${CRP_PROTOCOL_VERSION}`,
            `- Platform: ${meta.platform}`,
            `- Title: ${input.conversation.title ?? 'Untitled'}`,
            `- Capture Method: ${meta.captureMethod}`,
            `- Captured Message Count: ${String(meta.capturedMessageCount)}`,
            `- Included Transcript Messages: ${String(includedMessages.length)}`,
            `- Omitted Transcript Messages: ${String(omittedMessages.length)}`,
            `- Sections Not Included: ${omittedSections.join(', ') || 'None'}`,
            `- Completeness Verified: ${String(meta.completenessVerified)}`,
          ].join('\n'),
        );
        break;
      }
      case 'C':
        parts.push(
          [
            formatSectionHeader('C', 'Immediate Working State', format),
            `- Current Objective: ${input.checkpoint.currentObjective ?? 'Not specified'}`,
            `- Active Task Status: ${input.checkpoint.currentTaskStatus}`,
            `- Continuation Point: ${input.checkpoint.suggestedContinuationPoint ?? 'Await user instruction'}`,
          ].join('\n'),
        );
        break;
      case 'D': {
        const prefs = input.behavioralFingerprint.preferences
          .map((p) => `- ${p.dimension}: ${p.value} (${p.scope})`)
          .join('\n');
        parts.push(
          `${formatSectionHeader('D', 'User Interaction Profile', format)}\n${prefs || '- No explicit preferences detected.'}`,
        );
        break;
      }
      case 'E': {
        const sourceExamples =
          input.styleBlueprint.acceptedExamples.length > 0
            ? input.styleBlueprint.acceptedExamples
            : input.styleBlueprint.representativePairs;
        const examples = sourceExamples
          .map((ex) => `- User: ${ex.userText}\n  Assistant: ${ex.assistantText}`)
          .join('\n');
        parts.push(
          `${formatSectionHeader('E', 'Response Style Examples', format)}\n${examples || '- No explicitly accepted examples.'}`,
        );
        break;
      }
      case 'F': {
        const reqs = input.contextDna.requirements.map((r) => `- Requirement: ${r.statement}`);
        const cons = input.contextDna.constraints.map((c) => `- Constraint: ${c.statement}`);
        const combined = [...reqs, ...cons].join('\n');
        parts.push(
          `${formatSectionHeader('F', 'Project & Knowledge Context', format)}\n${combined || '- None recorded.'}`,
        );
        break;
      }
      case 'G': {
        const decs = input.decisionLedger
          .map(
            (d) =>
              `- [${d.status.toUpperCase()}] ${d.subject}: ${d.selectedOption ?? d.proposedOption}`,
          )
          .join('\n');
        parts.push(
          `${formatSectionHeader('G', 'Decision Ledger', format)}\n${decs || '- No decisions recorded.'}`,
        );
        break;
      }
      case 'H': {
        const negs = input.negativeMemory.records
          .map((n) => `- [${n.status.toUpperCase()}] ${n.originalApproach}`)
          .join('\n');
        parts.push(
          `${formatSectionHeader('H', 'Negative Memory', format)}\n${negs || '- None recorded.'}`,
        );
        break;
      }
      case 'I': {
        const tech = [
          input.technicalIndex.languages.length > 0
            ? `- Languages: ${input.technicalIndex.languages.join(', ')}`
            : '',
          input.technicalIndex.filePaths.length > 0
            ? `- Files: ${input.technicalIndex.filePaths.join(', ')}`
            : '',
          input.technicalIndex.commands.length > 0
            ? `- Commands: ${input.technicalIndex.commands.join(', ')}`
            : '',
        ]
          .filter(Boolean)
          .join('\n');
        parts.push(
          `${formatSectionHeader('I', 'Technical Artifacts', format)}\n${tech || '- None indexed.'}`,
        );
        break;
      }
      case 'J': {
        const events = input.timeline.entries
          .map((e) => `- [${e.eventType}] ${e.summary}`)
          .join('\n');
        parts.push(
          `${formatSectionHeader('J', 'Historical Timeline', format)}\n${events || '- No timeline events.'}`,
        );
        break;
      }
      case 'K': {
        const refs = input.referenceIndex.entries
          .map(
            (r) =>
              `- "${r.phrase}" -> ${r.candidates.map((c) => c.label).join(' | ') || 'unresolved'}${r.ambiguous ? ' (ambiguous)' : ''}`,
          )
          .join('\n');
        parts.push(
          `${formatSectionHeader('K', 'Conversational Reference Index', format)}\n${refs || '- No ambiguous follow-up references.'}`,
        );
        break;
      }
      case 'L': {
        const transcript = includedMessages
          .map((msg) => {
            const cached = transcriptCache.get(msg.id);
            if (cached !== undefined) return cached;
            const body = wrapImportedContentSafely(activeText(msg), format);
            const entry = `[${msg.role.toUpperCase()} | ${msg.id}]\n${body}`;
            transcriptCache.set(msg.id, entry);
            return entry;
          })
          .join('\n\n');
        parts.push(
          `${formatSectionHeader('L', 'Original Conversation Transcript', format)}\n${transcript}`,
        );
        break;
      }
      case 'M': {
        const questions = input.checkpoint.openQuestions
          .map((q) => `- Open Question: ${q}`)
          .join('\n');
        parts.push(
          [
            formatSectionHeader('M', 'Continuation Checkpoint', format),
            `- Suggested Continuation: ${input.checkpoint.suggestedContinuationPoint ?? 'Await user instruction'}`,
            questions || '- No open questions.',
          ].join('\n'),
        );
        break;
      }
      case 'N': {
        const nextReq = input.nextUserRequest?.trim();
        parts.push(
          `${formatSectionHeader('N', 'Next User Request', format)}\n${nextReq && nextReq.length > 0
            ? nextReq
            : 'No new request provided yet. Acknowledge readiness briefly and wait for the next instruction.'
          }`,
        );
        break;
      }
    }
    const rendered = parts[parts.length - 1];
    if (cacheable && rendered !== undefined) sectionCache.set(sec, rendered);
  }
  return parts.join('\n\n');
}

export interface FinalizeCompiledOptions {
  redactSecrets?: boolean | undefined;
  destinationLimitTokens?: number | undefined;
  reservedOutputTokens?: number | undefined;
  overheadAllowanceTokens?: number | undefined;
  resolvedBudget?: ResolvedTokenBudget | undefined;
}

export interface FinalizedCompiledOutput {
  compiled: CompiledContextOutput;
  privacyApplied: boolean;
  redactionCount: number;
  redaction: RedactionResult | null;
  tokenReport: ReturnType<typeof estimateTokens>;
}

/**
 * Shared final-output processing for both normal generation and session transfers:
 * applies secret redaction, recomputes SHA-256 integrity hash, and estimates final tokens.
 */
export async function finalizeCompiledOutput(
  compiled: CompiledContextOutput,
  options: FinalizeCompiledOptions = {},
): Promise<FinalizedCompiledOutput> {
  const redactSecrets = options.redactSecrets ?? false;
  const redaction = redactSecrets ? redactSensitiveText(compiled.prompt) : null;
  const finalPrompt = redaction ? redaction.redactedText : compiled.prompt;
  const finalIntegrityHash = await computeContentHash(finalPrompt);
  const resolvedBudget = options.resolvedBudget ?? resolveTokenBudget({
    destinationLimitTokens: options.destinationLimitTokens,
    reservedOutputTokens: options.reservedOutputTokens,
    overheadAllowanceTokens: options.overheadAllowanceTokens,
  });
  const tokenReport = estimateTokens(finalPrompt, resolvedBudget);
  // Preserve an explicit compiler cap, which may be stricter than the
  // destination budget (for example a direct custom compiler caller).
  const availablePromptBudgetTokens = Math.min(
    compiled.availablePromptBudgetTokens ?? resolvedBudget.availablePromptBudgetTokens,
    resolvedBudget.availablePromptBudgetTokens,
  );
  const exceedsCompilerCap = tokenReport.estimatedTokenCount > availablePromptBudgetTokens;
  const warnings = [...new Set([
    ...compiled.warnings,
    ...tokenReport.warnings,
    ...(exceedsCompilerCap && !tokenReport.oversized
      ? ['Final prompt exceeds the compiler token budget.'] : []),
  ])];

  return {
    compiled: {
      ...compiled,
      prompt: finalPrompt,
      characterCount: finalPrompt.length,
      estimatedTokenCount: tokenReport.estimatedTokenCount,
      availablePromptBudgetTokens,
      oversized: compiled.oversized === true || tokenReport.oversized || exceedsCompilerCap,
      warnings,
      contentIntegrityHash: finalIntegrityHash,
    },
    privacyApplied: redactSecrets,
    redactionCount: redaction ? redaction.findings.length : 0,
    redaction,
    tokenReport,
  };
}
