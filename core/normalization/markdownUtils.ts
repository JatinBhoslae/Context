import type { CodeBlockRecord } from '../../types/capture';

export function normalizeLineEndings(input: string): string {
  return input.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

/**
 * Extracts fenced code blocks from Markdown while preserving exact indentation,
 * Unicode characters, and language tags. Handles nested backticks when fences
 * use 4+ characters or tildes.
 */
export function extractCodeBlocksFromMarkdown(markdown: string): CodeBlockRecord[] {
  const normalized = normalizeLineEndings(markdown);
  const lines = normalized.split('\n');
  const blocks: CodeBlockRecord[] = [];

  let activeFenceChar: '`' | '~' | null = null;
  let activeFenceLength = 0;
  let activeLanguage: string | null = null;
  let buffer: string[] = [];

  for (const line of lines) {
    if (activeFenceChar === null) {
      const openMatch = /^[ \t]*(`{3,}|~{3,})(.*)$/.exec(line);
      if (openMatch) {
        const fence = openMatch[1];
        const info = openMatch[2];
        if (fence) {
          const fenceChar = fence[0] === '~' ? '~' : '`';
          const infoTrimmed = (info ?? '').trim();
          // CommonMark: backtick info strings cannot contain backticks (that would be inline code).
          if (fenceChar === '`' && infoTrimmed.includes('`')) {
            continue;
          }
          activeFenceChar = fenceChar;
          activeFenceLength = fence.length;
          const languageToken = infoTrimmed.split(/\s+/)[0] ?? '';
          activeLanguage = languageToken.length > 0 ? languageToken : null;
          buffer = [];
        }
      }
      continue;
    }

    const closePattern = new RegExp(
      `^[ \\t]*${activeFenceChar}{${String(activeFenceLength)},}[ \\t]*$`,
    );
    if (closePattern.test(line)) {
      blocks.push({
        language: activeLanguage,
        code: buffer.join('\n'),
        fenceLength: activeFenceLength,
      });
      activeFenceChar = null;
      activeFenceLength = 0;
      activeLanguage = null;
      buffer = [];
      continue;
    }

    buffer.push(line);
  }

  // Handle unclosed fenced code block without silently dropping captured code.
  if (activeFenceChar !== null) {
    blocks.push({
      language: activeLanguage,
      code: buffer.join('\n'),
      fenceLength: activeFenceLength,
    });
  }

  return blocks;
}

export function computeSafeFence(code: string): string {
  const matches = code.match(/`+/g);
  let maxRun = 2;
  if (matches) {
    for (const run of matches) {
      if (run.length > maxRun) {
        maxRun = run.length;
      }
    }
  }
  return '`'.repeat(Math.max(3, maxRun + 1));
}
