import { browser } from 'wxt/browser';
import { RuntimeRequestSchema, RuntimeResponseSchema } from '../schemas/extension';
import type { RuntimeRequest, RuntimeResponse } from '../types/extension';

export async function sendRuntimeMessage(request: RuntimeRequest): Promise<RuntimeResponse> {
  const parsedRequest = RuntimeRequestSchema.safeParse(request);
  if (!parsedRequest.success) {
    return {
      ok: false,
      error: {
        code: 'INVALID_REQUEST',
        message: 'Outgoing runtime message failed schema validation.',
      },
    };
  }

  let rawResponse: unknown;
  try {
    rawResponse = await browser.runtime.sendMessage(parsedRequest.data);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Background service worker is unavailable or rejected the message.';
    return {
      ok: false,
      error: {
        code: 'UNAVAILABLE',
        message,
      },
    };
  }

  const parsedResponse = RuntimeResponseSchema.safeParse(rawResponse);
  if (!parsedResponse.success) {
    return {
      ok: false,
      error: {
        code: 'UNKNOWN_ERROR',
        message: 'Background service worker returned an invalid response shape.',
      },
    };
  }

  return parsedResponse.data;
}
