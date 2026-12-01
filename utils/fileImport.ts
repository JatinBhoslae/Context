import { MAX_SOURCE_BYTES, validateSourceText } from '../core/capture/conversationSelection';
import type { CaptureInput } from '../types/capture';

/** Explicit local files only; no network requests, HTML execution or archive extraction. */
export async function readConversationFile(file: File): Promise<CaptureInput> {
  if (!/\.(json|md|markdown|txt|html|htm)$/i.test(file.name)) {
    throw new Error('Unsupported file extension.');
  }
  if (file.size === 0 || file.size > MAX_SOURCE_BYTES) {
    throw new Error('File must contain data and be at most 8 MiB.');
  }
  const rawContent = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  validateSourceText(rawContent);
  if (!rawContent.trim()) throw new Error('File is empty.');
  if (/\.html?$/i.test(file.name)) {
    const { parseStructuredClipboard } = await import('../core/capture/structuredClipboard');
    return { ...parseStructuredClipboard(rawContent).source, filename: file.name };
  }
  return { rawContent, filename: file.name, mimeType: file.type || undefined, captureMethod: 'file-import' };
}
