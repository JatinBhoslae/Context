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
  DEFAULT_TOKEN_BUDGET,
  estimateTokens,
  resolveTokenBudget,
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
  return sections;
}

function scoreMessageRelevance(
  msg: Message,
  index: number,
  total: number,
  importantMessageIds: Set<string>,
  queryTerms: Set<string>,
): number {
  let score = 0;
  if (index === total - 1) score += 8; // Latest message
  score += (index / Math.max(1, total - 1)) * 3; // Recency weight 0..3
  if (importantMessageIds.has(msg.id)) score += 10; // Confirmed decision, correction, negative memory, or task evidence

  const activeVersion =
    msg.versions.find((v) => v.versionId === msg.activeVersionId) ?? msg.versions[0];
  const text = (activeVersion?.normalizedText ?? '').toLowerCase();
  if (queryTerms.size > 0 && text.length > 0) {
    let matches = 0;
    for (const term of queryTerms) {
      if (text.includes(term)) matches += 1;
    }
    score += Math.min(6, matches * 1.5);
  }
  return score;
}

function selectMessagesForBudget(
  messages: Message[],
  mode: CompilationMode,
  maxTokens?: number,
  importantMessageIds: Set<string> = new Set(),
  queryTerms: Set<string> = new Set(),
): { included: Message[]; omitted: Message[] } {
  if (mode !== 'focused-continuity' || maxTokens === undefined) {
    return { included: messages, omitted: [] };
  }

  const transcriptBudget = Math.max(50, Math.floor(maxTokens * 0.6));
  const scored = messages.map((msg, idx) => {
    const activeVersion =
      msg.versions.find((v) => v.versionId === msg.activeVersionId) ?? msg.versions[0];
    const tokens = countLocalTokens(activeVersion?.normalizedText ?? '') + 10;
    return {
      msg,
      idx,
      tokens,
      score: scoreMessageRelevance(msg, idx, messages.length, importantMessageIds, queryTerms),
    };
  });

  // Sort by relevance score descending (tie-break by recency)
  const ranked = [...scored].sort((a, b) => b.score - a.score || b.idx - a.idx);
  const selectedIds = new Set<string>();
  let used = 0;

  for (const item of ranked) {
    if (used + item.tokens <= transcriptBudget || selectedIds.size === 0) {
      selectedIds.add(item.msg.id);
      used += item.tokens;
    }
  }

  const included = messages.filter((m) => selectedIds.has(m.id));
  const omitted = messages.filter((m) => !selectedIds.has(m.id));
  return { included, omitted };
}

function formatSectionHeader(id: CRPSectionId, title: string, format: CompilerFormat): string {
  return format === 'markdown' ? `## [${id}] ${title}` : `=== [${id}] ${title} ===`;
}

export async function compileContextPrompt(
  input: ContextCompilerInput,
): Promise<CompiledContextOutput> {
  const mode: CompilationMode = input.mode ?? 'full-continuity';
  const format: CompilerFormat = input.format ?? 'markdown';
  const sections = resolveSections(input, mode);
  const warnings: string[] = [];

  const maxTokens =
    input.budget?.maxEstimatedTokens ??
    (input.budget?.maxCharacters !== undefined
      ? Math.max(1, Math.floor(input.budget.maxCharacters / 4))
      : mode === 'focused-continuity'
        ? resolveTokenBudget().availablePromptBudgetTokens
        : undefined);

  const importantMessageIds = new Set<string>();
  for (const d of input.decisionLedger) {
    if (d.status === 'confirmed' || d.status === 'conflicted') {
      for (const id of d.supportingMessageIds) importantMessageIds.add(id);
    }
  }
  for (const c of input.contextDna.contextDna.corrections) {
    for (const ev of c.evidence) importantMessageIds.add(ev.sourceMessageId);
  }
  for (const n of input.negativeMemory.records) {
    for (const id of n.supportingMessageIds) importantMessageIds.add(id);
  }
  const queryText = [
    input.checkpoint.currentObjective ?? '',
    input.checkpoint.suggestedContinuationPoint ?? '',
    input.nextUserRequest ?? '',
  ]
    .join(' ')
    .toLowerCase();
  const queryTerms = new Set(queryText.split(/\W+/).filter((w) => w.length >= 4));

  const { included: includedMessages, omitted: omittedMessages } = selectMessagesForBudget(
    input.conversation.messages,
    mode,
    maxTokens,
    importantMessageIds,
    queryTerms,
  );

  if (omittedMessages.length > 0) {
    warnings.push(
      `${String(omittedMessages.length)} earlier message(s) omitted to fit destination context budget.`,
    );
  }

  const parts: string[] = [];

  for (const sec of sections) {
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
            `- Message Count: ${String(meta.capturedMessageCount)} (Included: ${String(includedMessages.length)}, Omitted: ${String(omittedMessages.length)})`,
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
            const activeVersion =
              msg.versions.find((v) => v.versionId === msg.activeVersionId) ?? msg.versions[0];
            const roleLabel = msg.role.toUpperCase();
            const body = wrapImportedContentSafely(activeVersion?.normalizedText ?? '', format);
            return `[${roleLabel} | ${msg.id}]\n${body}`;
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
          `${formatSectionHeader('N', 'Next User Request', format)}\n${
            nextReq && nextReq.length > 0
              ? nextReq
              : 'No new request provided yet. Acknowledge readiness briefly and wait for the next instruction.'
          }`,
        );
        break;
      }
    }
  }

  const prompt = parts.join('\n\n');
  const contentIntegrityHash = await computeContentHash(prompt);

  return {
    protocolVersion: CRP_PROTOCOL_VERSION,
    mode,
    format,
    prompt,
    characterCount: prompt.length,
    estimatedTokenCount: countLocalTokens(prompt),
    includedSections: sections,
    includedMessageIds: includedMessages.map((m) => m.id),
    omittedMessageIds: omittedMessages.map((m) => m.id),
    warnings,
    contentIntegrityHash,
  };
}

export interface FinalizeCompiledOptions {
  redactSecrets?: boolean | undefined;
  destinationLimitTokens?: number | undefined;
  reservedOutputTokens?: number | undefined;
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
  const destinationLimitTokens =
    options.destinationLimitTokens ?? DEFAULT_TOKEN_BUDGET.destinationLimitTokens;
  const reservedOutputTokens =
    options.reservedOutputTokens ?? DEFAULT_TOKEN_BUDGET.reservedOutputTokens;
  const tokenReport = estimateTokens(finalPrompt, {
    destinationLimitTokens,
    reservedOutputTokens,
  });

  return {
    compiled: {
      ...compiled,
      prompt: finalPrompt,
      characterCount: finalPrompt.length,
      estimatedTokenCount: tokenReport.estimatedTokenCount,
      contentIntegrityHash: finalIntegrityHash,
    },
    privacyApplied: redactSecrets,
    redactionCount: redaction ? redaction.findings.length : 0,
    redaction,
    tokenReport,
  };
}
