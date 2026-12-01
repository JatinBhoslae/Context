import { partitionReviewedText } from '../core/capture/reviewedTurns';
import { browser } from 'wxt/browser';
import { CaptureInputSchema } from '../schemas/capture';
import { isolateConversation, validateSourceText } from '../core/capture/conversationSelection';
import type { CaptureInput } from '../types/capture';

export const HANDOFF_PREFIX = 'contextos.handoff.';
export const MAX_HANDOFF_BYTES = 1024 * 1024;
export const HANDOFF_TTL_MS = 5 * 60 * 1000;

export function isHandoffToken(token: string): boolean {
  return /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(token);
}

export function prepareHandoffSource(source: unknown): CaptureInput {
  const parsed = CaptureInputSchema.parse(source);
  validateSourceText(parsed.rawContent);
  if (!parsed.rawContent.trim() || parsed.captureMethod === 'authorized-dom') {
    throw new Error('Source cannot be transferred.');
  }
  if (parsed.reviewedTurns !== undefined) {
    if (parsed.captureMethod !== 'user-selection') throw new Error('Invalid reviewed source.');
    partitionReviewedText(parsed.rawContent, parsed.reviewedTurns);
  }
  const isolated = parsed.captureMethod === 'user-selection'
    ? { rawContent: parsed.rawContent, captureMethod: 'user-selection' as const, ...(parsed.reviewedTurns !== undefined ? { reviewedTurns: parsed.reviewedTurns } : {}) }
    : isolateConversation(parsed);
  if (new TextEncoder().encode(JSON.stringify(isolated)).byteLength > MAX_HANDOFF_BYTES) {
    throw new Error('Source exceeds the local handoff limit.');
  }
  return isolated;
}

function readExpiry(record: unknown): number | null {
  if (typeof record !== 'object' || record === null || !('expiresAt' in record) ||
    typeof record.expiresAt !== 'number' || !Number.isSafeInteger(record.expiresAt)) return null;
  return record.expiresAt;
}

/** Remove abandoned/invalid handoffs on the next user-initiated handoff. */
async function purgeExpiredHandoffs(): Promise<void> {
  const records = await browser.storage.session.get(null);
  const now = Date.now();
  const expired = Object.entries(records).flatMap(([key, record]) => {
    if (!key.startsWith(HANDOFF_PREFIX)) return [];
    const expiry = readExpiry(record);
    return expiry === null || expiry <= now || expiry > now + HANDOFF_TTL_MS ? [key] : [];
  });
  if (expired.length) await browser.storage.session.remove(expired);
}

/** Store only validated data in trusted extension session memory. */
export async function createHandoff(source: CaptureInput): Promise<string> {
  const prepared = prepareHandoffSource(source);
  await purgeExpiredHandoffs();
  const token = crypto.randomUUID();
  await browser.storage.session.set({
    [HANDOFF_PREFIX + token]: { expiresAt: Date.now() + HANDOFF_TTL_MS, source: prepared },
  });
  return token;
}

export async function discardHandoff(token: string): Promise<void> {
  if (isHandoffToken(token)) await browser.storage.session.remove(HANDOFF_PREFIX + token);
}

// The background service worker is the sole production consumer. Serialize
// claims there so two Workspace requests cannot both read an unclaimed record.
let pendingClaim: Promise<void> = Promise.resolve();

export function claimHandoff(token: string): Promise<CaptureInput> {
  const operation = pendingClaim.then(async () => {
    if (!isHandoffToken(token)) throw new Error('Invalid handoff.');
    const key = HANDOFF_PREFIX + token;
    const records = await browser.storage.session.get(key);
    const record: unknown = records[key];
    await browser.storage.session.remove(key);
    const expiry = readExpiry(record);
    const now = Date.now();
    if (expiry === null || expiry <= now || expiry > now + HANDOFF_TTL_MS ||
      typeof record !== 'object' || record === null || !('source' in record)) {
      throw new Error('Handoff unavailable.');
    }
    return prepareHandoffSource(record.source);
  });
  pendingClaim = operation.then(() => undefined, () => undefined);
  return operation;
}
