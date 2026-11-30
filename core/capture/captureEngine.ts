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

  const input = parsedInput.data;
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
          message: `Unknown adapter "${input.preferredAdapterId}".`,
        },
      };
    }
    return adapter.capture(input);
  }

  // Reject malformed JSON explicitly rather than falling back to plain-text parsing.
  if (looksLikeJsonInput(input)) {
    try {
      JSON.parse(input.rawContent.trim());
    } catch (error) {
      return {
        ok: false,
        error: {
          code: 'MALFORMED_JSON',
          message:
            error instanceof Error
              ? `Malformed JSON input: ${error.message}`
              : 'Input is malformed JSON.',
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
