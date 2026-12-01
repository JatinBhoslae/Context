import { browser } from 'wxt/browser';
import { createHandoff, discardHandoff, isHandoffToken } from './handoffStore';
import { sendRuntimeMessage } from './messaging';
import type { CaptureInput } from '../types/capture';

/** Raw source is transferred only after an explicit user request. No content enters the URL. */
export async function openWorkspaceWithSource(source: CaptureInput): Promise<void> {
  const token = await createHandoff(source);
  try {
    await browser.tabs.create({ url: browser.runtime.getURL('/workspace.html') + '#handoff=' + token });
  } catch {
    await discardHandoff(token);
    throw new Error('Unable to open Workspace.');
  }
}

export function handoffToken(hash: string): string | null {
  if (!hash.startsWith('#handoff=')) return null;
  const token = hash.slice('#handoff='.length);
  return isHandoffToken(token) ? token : null;
}

/** Workspace claims via the authorized, serialized background boundary. */
export async function takeWorkspaceSource(token: string): Promise<CaptureInput> {
  if (!isHandoffToken(token)) throw new Error('Invalid handoff.');
  const response = await sendRuntimeMessage({ type: 'TAKE_WORKSPACE_SOURCE', token });
  if (!response.ok || response.type !== 'WORKSPACE_SOURCE') throw new Error('Handoff unavailable.');
  return response.data;
}
