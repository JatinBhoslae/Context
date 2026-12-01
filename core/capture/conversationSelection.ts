import type { CaptureInput } from '../../types/capture';

export const MAX_SOURCE_BYTES = 8 * 1024 * 1024;

export interface ConversationChoice {
  index: number;
  title: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isConversation(value: unknown): boolean {
  return isRecord(value) && (isRecord(value['mapping']) || Array.isArray(value['messages']));
}

/** Recognize an array of conversation envelopes, not an array of individual turns. */
function getEntries(raw: string): unknown[] | null {
  if (!raw.trimStart().startsWith('[')) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return null; }
  if (!Array.isArray(parsed)) return null;
  const entries: unknown[] = parsed;
  return entries.some(isConversation) ? entries : null;
}

export function getConversationChoices(raw: string): ConversationChoice[] {
  if (raw.length > MAX_SOURCE_BYTES) return [];
  const entries = getEntries(raw);
  if (!entries || entries.length < 2) return [];
  return entries.flatMap((entry, index) => {
    if (!isRecord(entry) || !isConversation(entry)) return [];
    const title = entry['title'];
    return [{ index, title: typeof title === 'string' && title.trim() ? title : `Conversation ${String(index + 1)}` }];
  });
}

/** Isolate the chosen envelope before adapter detection or raw-source retention. */
export function isolateConversation(input: CaptureInput): CaptureInput {
  if (input.captureMethod === 'user-selection') return input;
  const entries = getEntries(input.rawContent);
  if (!entries || entries.length < 2) return input;
  const index = input.conversationId !== undefined
    ? entries.findIndex((entry) => isRecord(entry) && (
      entry['id'] === input.conversationId || entry['conversation_id'] === input.conversationId ||
      entry['conversationId'] === input.conversationId
    ))
    : input.conversationIndex;
  if (index === undefined || !Number.isSafeInteger(index) || index < 0 || !isConversation(entries[index])) {
    throw new Error('Select one conversation from the export before compiling.');
  }
  return { ...input, rawContent: JSON.stringify(entries[index]), conversationIndex: undefined };
}

export function validateSourceText(raw: string): void {
  if (raw.length > MAX_SOURCE_BYTES || new TextEncoder().encode(raw).byteLength > MAX_SOURCE_BYTES) {
    throw new Error('Conversation input exceeds the 8 MiB local import limit.');
  }
  if (raw.includes('\u0000') || raw.startsWith('%PDF-') || raw.startsWith('PK\u0003\u0004')) {
    throw new Error('Unsupported binary file. Import a JSON, Markdown or text file.');
  }
}
