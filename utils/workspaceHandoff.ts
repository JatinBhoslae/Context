import { browser } from 'wxt/browser';
import { CaptureInputSchema } from '../schemas/capture';
import { isolateConversation, validateSourceText } from '../core/capture/conversationSelection';
import type { CaptureInput } from '../types/capture';

const PREFIX = 'contextos.handoff.';
const MAX_HANDOFF_BYTES = 1024 * 1024;
const TTL = 5 * 60 * 1000;

/** Raw source is transferred only after an explicit user request. No content enters the URL. */
export async function openWorkspaceWithSource(source: CaptureInput): Promise<void> {
  validateSourceText(source.rawContent);
  const isolated = isolateConversation(source);
  const parsed = CaptureInputSchema.parse(isolated);
  if (new TextEncoder().encode(JSON.stringify(parsed)).length > MAX_HANDOFF_BYTES) {
    throw new Error('Source exceeds the 1 MiB handoff limit.');
  }
  const token = crypto.randomUUID();
  const key = PREFIX + token;
  await browser.storage.session.set({ [key]: { expiresAt: Date.now() + TTL, source: parsed } });
  try {
    await browser.tabs.create({ url: browser.runtime.getURL('/workspace.html') + '#handoff=' + token });
  } catch {
    await browser.storage.session.remove(key);
    throw new Error('Unable to open Workspace.');
  }
}

export function handoffToken(hash: string): string | null {
  const match = /^#handoff=([a-f0-9-]{36})$/i.exec(hash);
  return match?.[1] ?? null;
}

/** Remove the record before exposing its validated source to the page. */
export async function takeWorkspaceSource(token: string): Promise<CaptureInput> {
  if (!/^[a-f0-9-]{36}$/i.test(token)) throw new Error('Invalid handoff.');
  const key = PREFIX + token;
  const records = await browser.storage.session.get(key);
  const record: unknown = records[key];
  await browser.storage.session.remove(key);
  if (typeof record !== 'object' || record === null || !('expiresAt' in record) ||
    typeof record.expiresAt !== 'number' || !Number.isFinite(record.expiresAt) ||
    record.expiresAt < Date.now() || !('source' in record)) throw new Error('Handoff expired.');
  const source = CaptureInputSchema.parse(record.source);
  validateSourceText(source.rawContent);
  return source;
}
