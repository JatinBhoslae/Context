import {
  buildBaseMessage,
  buildCompletenessReport,
  createCaptureId,
  normalizeRole,
} from '../core/capture/captureHelpers';
import { partitionReviewedText, type ReviewedTextSegment } from '../core/capture/reviewedTurns';
import { normalizeLineEndings } from '../core/normalization/markdownUtils';
import { CapturedConversationSchema } from '../schemas/capture';
import type {
  CapturedMessage,
  CaptureInput,
  CaptureResult,
  CaptureWarning,
  CompatibilityResult,
} from '../types/capture';

const PLAIN_SPEAKER_LINE =
  /^(You|User|Human|Assistant|AI|ChatGPT|Claude|Gemini|Perplexity|DeepSeek|System|Tool)(?:[ \t]+said)?[ \t]*:[ \t]*(.*)$/i;

function explicitSpeakerLine(line: string): RegExpExecArray | null {
  return PLAIN_SPEAKER_LINE.exec(line) ?? /^\*\*(You|User|Human|Assistant|AI|ChatGPT|Claude|Gemini|Perplexity|DeepSeek)(?:[ \t]+said)?[ \t]*:\*\*[ \t]*(.*)$/iu.exec(line);
}

function isJsonLike(trimmed: string): boolean {
  return (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  );
}

function looksBinaryOrUnsupported(raw: string): boolean {
  // Check for NUL bytes or PDF/ZIP binary headers.
  if (raw.includes('\u0000')) {
    return true;
  }
  const head = raw.slice(0, 16);
  return head.startsWith('%PDF-') || head.startsWith('PK\u0003\u0004');
}

export function detectPastedTextCompatibility(input: CaptureInput): CompatibilityResult {
  const trimmed = input.rawContent.trim();
  if (trimmed.length === 0) {
    return { compatible: false, confidence: 0, reason: 'Input text is empty.' };
  }
  if (looksBinaryOrUnsupported(input.rawContent)) {
    return { compatible: false, confidence: 0, reason: 'Input appears to be binary data.' };
  }
  if (isJsonLike(trimmed)) {
    return {
      compatible: false,
      confidence: 0,
      reason: 'JSON-shaped text should be handled by JSON importers.',
    };
  }

  const lines = normalizeLineEndings(input.rawContent).split('\n');
  const speakerMatches = lines.filter((line) => explicitSpeakerLine(line) !== null).length;
  if (speakerMatches >= 1) {
    return {
      compatible: true,
      confidence: 0.72,
      reason: `Detected ${String(speakerMatches)} plain-text speaker turn prefix(es).`,
    };
  }

  return {
    compatible: true,
    confidence: 0.35,
    reason: 'Fallback plain-text capture available for unformatted pasted text.',
  };
}

export function importPastedText(input: CaptureInput): CaptureResult {
  const normalized = normalizeLineEndings(input.rawContent);
  if (normalized.trim().length === 0) {
    return {
      ok: false,
      error: { code: 'EMPTY_INPUT', message: 'Cannot import empty conversation text.' },
    };
  }

  if (looksBinaryOrUnsupported(input.rawContent)) {
    return {
      ok: false,
      error: {
        code: 'UNSUPPORTED_FORMAT',
        message: 'Binary content cannot be imported as pasted conversation text.',
      },
    };
  }

  const lines = normalized.split('\n');
  const warnings: CaptureWarning[] = [];

  interface DraftTurn {
    roleLabel: string;
    lines: string[];
  }

  const turns: DraftTurn[] = [];
  let currentTurn: DraftTurn | null = null;
  let fenceChar: '`' | '~' | null = null;
  let fenceLen = 0;

  for (const line of lines) {
    if (fenceChar === null) {
      const openFence = /^[ \t]*(`{3,}|~{3,})(.*)$/.exec(line);
      if (openFence?.[1]) {
        const ch = openFence[1][0] === '~' ? '~' : '`';
        const info = (openFence[2] ?? '').trim();
        if (!(ch === '`' && info.includes('`'))) {
          fenceChar = ch;
          fenceLen = openFence[1].length;
        }
      } else {
        const speakerMatch = explicitSpeakerLine(line);
        if (speakerMatch?.[1]) {
          if (currentTurn) {
            turns.push(currentTurn);
          }
          const inlineBody = speakerMatch[2] ?? '';
          currentTurn = {
            roleLabel: speakerMatch[1],
            lines: inlineBody.length > 0 ? [inlineBody] : [],
          };
          continue;
        }
      }
    } else {
      const closePattern = new RegExp(`^[ \\t]*${fenceChar}{${String(fenceLen)},}[ \\t]*$`);
      if (closePattern.test(line)) {
        fenceChar = null;
        fenceLen = 0;
      }
    }

    if (currentTurn) {
      currentTurn.lines.push(line);
    } else {
      // Preserve preamble text before any speaker prefix instead of dropping it.
      currentTurn = {
        roleLabel: 'unknown',
        lines: [line],
      };
    }
  }

  if (currentTurn) {
    turns.push(currentTurn);
  }

  let reviewed: ReviewedTextSegment[] | undefined;
  if (input.reviewedTurns !== undefined) {
    try { reviewed = partitionReviewedText(input.rawContent, input.reviewedTurns); }
    catch { return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid reviewed speaker ranges. Review the selected text again.' } }; }
  }
  const hasUnknown = reviewed ? reviewed.some((segment) => segment.role === 'unknown' && segment.content.trim().length > 0)
    : turns.some((turn) => turn.roleLabel === 'unknown' && turn.lines.join('\n').trim().length > 0);
  if (hasUnknown) {
    warnings.push({
      code: 'UNATTRIBUTED_SPEAKER_TURNS',
      severity: 'warning',
      message:
        'Some selected or pasted text has no verified speaker label. Unattributed content is retained; use a structured export or review speaker ranges.',
      messageId: null,
    });
  }

  if (input.captureMethod === 'user-selection') {
    warnings.push({
      code: 'PARTIAL_PARSE',
      severity: 'warning',
      message: 'Only user-selected text was supplied. Verify speaker labels, formatting and missing turns against the original conversation.',
      messageId: null,
    });
  }

  warnings.push({
    code: 'UNVERIFIABLE_COMPLETENESS',
    severity: 'info',
    message:
      'Pasted text does not contain platform metadata or turn-count verification; completeness cannot be independently verified.',
    messageId: null,
  });

  const messages: CapturedMessage[] = reviewed ? reviewed.filter((segment) => segment.role !== 'unknown' || segment.content.trim().length > 0).map((segment, index) => buildBaseMessage({
    id: `text-msg-${String(index + 1)}`, orderIndex: index, role: segment.role,
    roleLabel: segment.role === 'unknown' ? null : segment.role, timestamp: null,
    content: normalizeLineEndings(segment.content), contentAvailability: segment.content.trim() ? 'available' : 'empty',
    rawContent: segment.content, rawContentFormat: 'text', platform: 'pasted-text', conversationId: null,
    metadata: { reviewedSpeaker: segment.role !== 'unknown', sourceStartOffset: segment.startOffset, sourceEndOffset: segment.endOffset },
  })) : turns.map((turn, index) => {
    const rawLines = [...turn.lines];
    while (rawLines.length > 0 && rawLines[0] === '') {
      rawLines.shift();
    }
    while (rawLines.length > 0 && rawLines[rawLines.length - 1] === '') {
      rawLines.pop();
    }
    const content = rawLines.join('\n');
    const role = turn.roleLabel === 'unknown' ? 'unknown' : normalizeRole(turn.roleLabel);

    return buildBaseMessage({
      id: `text-msg-${String(index + 1)}`,
      orderIndex: index,
      role,
      roleLabel: turn.roleLabel === 'unknown' ? null : turn.roleLabel,
      timestamp: null,
      content,
      contentAvailability: content.length > 0 ? 'available' : 'empty',
      rawContent: null,
      rawContentFormat: 'text',
      platform: 'pasted-text',
      conversationId: input.conversationId?.trim() || null,
      sourceUrl: input.sourceUrl ?? null,
    });
  });

  const conversation = {
    schemaVersion: 1 as const,
    captureId: createCaptureId(),
    capturedAt: new Date().toISOString(),
    platform: 'pasted-text' as const,
    conversationId: input.conversationId?.trim() || null,
    title: null,
    createdAt: null,
    updatedAt: null,
    sourceUrl: input.sourceUrl ?? null,
    sourceFilename: input.filename ?? null,
    rawSource: input.rawContent,
    messages,
    completeness: buildCompletenessReport({
      sourceType: 'pasted-text',
      captureMethod: input.captureMethod ?? 'text-paste',
      messages,
      missingOrUnsupportedContent: [],
      detectedBranches: [],
      warnings,
      completenessVerified: false,
      verificationReason:
        'Unstructured pasted text provides no structural manifest or metadata to verify completeness.',
    }),
  };

  const validated = CapturedConversationSchema.safeParse(conversation);
  if (!validated.success) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Captured pasted text failed output schema validation.',
        details: validated.error.issues.map((i) => i.message),
      },
    };
  }

  return { ok: true, conversation: validated.data };
}
