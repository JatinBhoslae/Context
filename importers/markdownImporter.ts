import {
  buildBaseMessage,
  buildCompletenessReport,
  createCaptureId,
  normalizeRole,
  normalizeTimestamp,
} from '../core/capture/captureHelpers';
import { normalizeLineEndings } from '../core/normalization/markdownUtils';
import { CapturedConversationSchema } from '../schemas/capture';
import type {
  CapturedMessage,
  CaptureInput,
  CaptureResult,
  CaptureWarning,
  CompatibilityResult,
} from '../types/capture';

const ROLE_HEADER_PATTERN =
  /^#{1,6}\s+(User|Human|You|Assistant|AI|ChatGPT|Claude|Gemini|Perplexity|DeepSeek|System|Tool)(?:\s*[·|(|-]\s*(.+?)\)?)?\s*$/i;

const BOLD_ROLE_PATTERN =
  /^\*\*(User|Human|You|Assistant|AI|ChatGPT|Claude|Gemini|Perplexity|DeepSeek|System|Tool)(?:\s*:\s*|\*\*:\s*)(?:\(([^)]+)\)\s*)?(.*)$/i;

function parseFrontmatter(lines: string[]): {
  bodyStartIndex: number;
  title: string | null;
  conversationId: string | null;
  createdAt: string | null;
} {
  if (lines[0]?.trim() !== '---') {
    return { bodyStartIndex: 0, title: null, conversationId: null, createdAt: null };
  }

  let endIndex = -1;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i]?.trim() === '---') {
      endIndex = i;
      break;
    }
  }

  if (endIndex === -1) {
    return { bodyStartIndex: 0, title: null, conversationId: null, createdAt: null };
  }

  let title: string | null = null;
  let conversationId: string | null = null;
  let createdAt: string | null = null;

  for (let i = 1; i < endIndex; i += 1) {
    const line = lines[i] ?? '';
    const sep = line.indexOf(':');
    if (sep === -1) {
      continue;
    }
    const key = line.slice(0, sep).trim().toLowerCase();
    const val = line
      .slice(sep + 1)
      .trim()
      .replace(/^['"]|['"]$/g, '');
    if (key === 'title' && val.length > 0) {
      title = val;
    } else if (
      (key === 'id' || key === 'conversationid' || key === 'conversation_id') &&
      val.length > 0
    ) {
      conversationId = val;
    } else if ((key === 'createdat' || key === 'created_at' || key === 'date') && val.length > 0) {
      createdAt = val;
    }
  }

  return { bodyStartIndex: endIndex + 1, title, conversationId, createdAt };
}

function updateFenceState(
  line: string,
  fenceState: { char: '`' | '~'; len: number } | null,
): { char: '`' | '~'; len: number } | null {
  if (fenceState === null) {
    const openMatch = /^[ \t]*(`{3,}|~{3,})(.*)$/.exec(line);
    if (openMatch?.[1]) {
      const char = openMatch[1][0] === '~' ? '~' : '`';
      const info = (openMatch[2] ?? '').trim();
      if (char === '`' && info.includes('`')) {
        return null;
      }
      return { char, len: openMatch[1].length };
    }
    return null;
  }

  const closePattern = new RegExp(`^[ \\t]*${fenceState.char}{${String(fenceState.len)},}[ \\t]*$`);
  return closePattern.test(line) ? null : fenceState;
}

export function detectMarkdownTranscriptCompatibility(input: CaptureInput): CompatibilityResult {
  const normalized = normalizeLineEndings(input.rawContent);
  const lines = normalized.split('\n');
  let fenceState: { char: '`' | '~'; len: number } | null = null;
  let markerCount = 0;

  for (const line of lines) {
    const nextFence = updateFenceState(line, fenceState);
    if (fenceState !== null || nextFence !== null) {
      fenceState = nextFence;
      continue;
    }
    if (ROLE_HEADER_PATTERN.test(line) || BOLD_ROLE_PATTERN.test(line)) {
      markerCount += 1;
    }
  }

  const isMarkdownFile =
    input.filename?.toLowerCase().endsWith('.md') === true || input.mimeType === 'text/markdown';

  if (markerCount >= 2) {
    return {
      compatible: true,
      confidence: 0.92,
      reason: `Detected ${String(markerCount)} Markdown speaker turn markers outside code blocks.`,
    };
  }

  if (markerCount === 1 && isMarkdownFile) {
    return {
      compatible: true,
      confidence: 0.78,
      reason: 'Detected Markdown file with speaker turn header.',
    };
  }

  return {
    compatible: false,
    confidence: 0,
    reason: 'No Markdown conversation speaker markers found.',
  };
}

export function importMarkdownConversation(input: CaptureInput): CaptureResult {
  const normalized = normalizeLineEndings(input.rawContent);
  if (normalized.trim().length === 0) {
    return {
      ok: false,
      error: { code: 'EMPTY_INPUT', message: 'Cannot import empty Markdown transcript.' },
    };
  }

  const lines = normalized.split('\n');
  const frontmatter = parseFrontmatter(lines);
  let title = frontmatter.title;
  const warnings: CaptureWarning[] = [];

  interface DraftTurn {
    roleLabel: string;
    timestampRaw: string | null;
    lines: string[];
  }

  const turns: DraftTurn[] = [];
  let currentTurn: DraftTurn | null = null;
  let fenceState: { char: '`' | '~'; len: number } | null = null;

  for (let i = frontmatter.bodyStartIndex; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const wasInFence = fenceState !== null;
    fenceState = updateFenceState(line, fenceState);

    if (!wasInFence && fenceState === null) {
      const headingMatch = ROLE_HEADER_PATTERN.exec(line);
      if (headingMatch?.[1]) {
        if (currentTurn) {
          turns.push(currentTurn);
        }
        currentTurn = {
          roleLabel: headingMatch[1],
          timestampRaw: headingMatch[2]?.trim() ?? null,
          lines: [],
        };
        continue;
      }

      const boldMatch = BOLD_ROLE_PATTERN.exec(line);
      if (boldMatch?.[1]) {
        if (currentTurn) {
          turns.push(currentTurn);
        }
        const trailing = boldMatch[3] ?? '';
        currentTurn = {
          roleLabel: boldMatch[1],
          timestampRaw: boldMatch[2]?.trim() ?? null,
          lines: trailing.length > 0 ? [trailing] : [],
        };
        continue;
      }

      // Capture top-level H1 title before the first turn if not already in frontmatter.
      if (currentTurn === null && title === null) {
        const h1Match = /^#\s+(.+)$/.exec(line);
        if (h1Match?.[1]) {
          title = h1Match[1].trim();
          continue;
        }
      }
    }

    if (currentTurn) {
      currentTurn.lines.push(line);
    }
  }

  if (currentTurn) {
    turns.push(currentTurn);
  }

  if (turns.length === 0) {
    return {
      ok: false,
      error: {
        code: 'UNSUPPORTED_FORMAT',
        message:
          'No Markdown speaker turn headers (e.g. "## User" or "**Assistant:**") were detected.',
      },
    };
  }

  const messages: CapturedMessage[] = turns.map((turn, index) => {
    const msgId = `md-msg-${String(index + 1)}`;
    // Trim only leading/trailing blank separator lines added around headers, preserving internal indentation.
    const rawTurnLines = [...turn.lines];
    while (rawTurnLines.length > 0 && rawTurnLines[0] === '') {
      rawTurnLines.shift();
    }
    while (rawTurnLines.length > 0 && rawTurnLines[rawTurnLines.length - 1] === '') {
      rawTurnLines.pop();
    }
    const content = rawTurnLines.join('\n');
    const timestamp = normalizeTimestamp(turn.timestampRaw, msgId, warnings);

    return buildBaseMessage({
      id: msgId,
      orderIndex: index,
      role: normalizeRole(turn.roleLabel),
      roleLabel: turn.roleLabel,
      timestamp,
      content,
      contentAvailability: content.length > 0 ? 'available' : 'empty',
      rawContent: null,
      rawContentFormat: 'markdown',
      platform: 'markdown',
      conversationId: frontmatter.conversationId ?? (input.conversationId?.trim() || null),
      sourceUrl: input.sourceUrl ?? null,
    });
  });

  warnings.push({
    code: 'UNVERIFIABLE_COMPLETENESS',
    severity: 'info',
    message:
      'Markdown transcripts do not include a structural manifest; completeness against the original session cannot be independently verified.',
    messageId: null,
  });

  const conversation = {
    schemaVersion: 1 as const,
    captureId: createCaptureId(),
    capturedAt: new Date().toISOString(),
    platform: 'markdown' as const,
    conversationId: frontmatter.conversationId ?? (input.conversationId?.trim() || null),
    title,
    createdAt: normalizeTimestamp(frontmatter.createdAt, null, warnings),
    updatedAt: null,
    sourceUrl: input.sourceUrl ?? null,
    sourceFilename: input.filename ?? null,
    rawSource: input.rawContent,
    messages,
    completeness: buildCompletenessReport({
      sourceType: 'markdown-transcript',
      captureMethod: input.captureMethod ?? 'file-import',
      messages,
      missingOrUnsupportedContent: [],
      detectedBranches: [],
      warnings,
      completenessVerified: false,
      verificationReason:
        'Markdown transcript lacks a structural node manifest or total-turn count to verify completeness.',
    }),
  };

  const validated = CapturedConversationSchema.safeParse(conversation);
  if (!validated.success) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Captured Markdown conversation failed output schema validation.',
        details: validated.error.issues.map((i) => i.message),
      },
    };
  }

  return { ok: true, conversation: validated.data };
}
