import { importPastedText } from '../../importers/pastedTextImporter';
import { isolateConversation, validateSourceText } from './conversationSelection';
import { defaultAdapterRegistry, type AdapterRegistry } from '../../adapters/registry';
import { CaptureInputSchema } from '../../schemas/capture';
import type { CaptureInput, CaptureResult } from '../../types/capture';

function looksLikeJsonInput(input: CaptureInput): boolean {
  const trimmed = input.rawContent.trimStart();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return true;
  }
  if (input.filename?.toLowerCase().endsWith('.json') === true) {
    return true;
  }
  return input.mimeType === 'application/json';
}

export function captureConversation(
  rawInput: CaptureInput,
  registry: AdapterRegistry = defaultAdapterRegistry,
): CaptureResult {
  const parsedInput = CaptureInputSchema.safeParse(rawInput);
  if (!parsedInput.success) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Capture input failed schema validation.',
        details: parsedInput.error.issues.map((issue) => issue.message),
      },
    };
  }

  let input: CaptureInput = parsedInput.data;
  try { validateSourceText(input.rawContent); } catch {
    return { ok: false, error: { code: 'UNSUPPORTED_FORMAT', message: 'Unsupported binary data or source exceeds the local import limit.' } };
  }
  // No provider has an approved live DOM adapter in this release.
  if (input.captureMethod === 'authorized-dom') {
    return { ok: false, error: { code: 'UNSUPPORTED_FORMAT', message: 'Automatic live conversation extraction is disabled. Use an official export or user-selected text.' } };
  }
  // Explicitly selected text is text, even when it resembles a JSON export.
  // Do not infer a provider, conversation identity or hidden metadata.
  if (input.captureMethod === 'user-selection') {
    return importPastedText({ rawContent: input.rawContent, captureMethod: 'user-selection', reviewedTurns: input.reviewedTurns });
  }
  if (input.reviewedTurns !== undefined) return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Speaker range review is supported only for selected text.' } };
  try { input = isolateConversation(input); } catch {
    return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Select one conversation from the export before compiling.' } };
  }
  if (input.rawContent.trim().length === 0) {
    return {
      ok: false,
      error: {
        code: 'EMPTY_INPUT',
        message: 'Provided conversation input is empty.',
      },
    };
  }

  if (input.preferredAdapterId) {
    const adapter = registry.getAdapter(input.preferredAdapterId);
    if (!adapter) {
      return {
        ok: false,
        error: {
          code: 'ADAPTER_ERROR',
          message: 'Unknown capture adapter.',
        },
      };
    }
    return adapter.capture(input);
  }

  // Reject malformed JSON explicitly rather than falling back to plain-text parsing.
  if (looksLikeJsonInput(input)) {
    try {
      JSON.parse(input.rawContent.trim());
    } catch {
      return {
        ok: false,
        error: {
          code: 'MALFORMED_JSON',
          message: 'Input is malformed JSON.',
        },
      };
    }
  }

  const bestMatch = registry.detectBestAdapter(input);
  if (!bestMatch) {
    return {
      ok: false,
      error: {
        code: 'UNSUPPORTED_FORMAT',
        message:
          'Unable to detect a supported conversation format. Supported inputs: ChatGPT conversations.json, structured JSON, Markdown transcripts, or pasted text.',
      },
    };
  }

  return bestMatch.adapter.capture(input);
}
