import { browser } from 'wxt/browser';
import { MAX_HANDOFF_BYTES, prepareHandoffSource } from './handoffStore';
import { openWorkspaceWithSource } from './workspaceHandoff';
import type { CaptureInput } from '../types/capture';

export const SELECTION_MENU_ID = 'contextos-send-selected-text';

/** Browser-supplied, manually selected text only. Never inspect DOM, cookies,
 * page storage, URL query parameters, background tabs or network responses. */
export function sourceFromSelection(info: {
  menuItemId: string | number;
  selectionText?: string | undefined;
  editable?: boolean | undefined;
  frameId?: number | undefined;
  pageUrl?: string | undefined;
}, incognito: boolean): CaptureInput {
  if (info.menuItemId !== SELECTION_MENU_ID || incognito || info.editable === true ||
    (info.frameId !== undefined && info.frameId !== 0) ||
    typeof info.selectionText !== 'string' || !info.selectionText.trim() ||
    info.selectionText.length > MAX_HANDOFF_BYTES || !info.pageUrl) {
    throw new Error('No supported user selection.');
  }
  const page = new URL(info.pageUrl);
  if ((page.protocol !== 'https:' && page.protocol !== 'http:') || page.username || page.password) {
    throw new Error('No supported user selection.');
  }
  // Deliberately do not retain the page URL, title, tab ID or provider identity.
  return prepareHandoffSource({ rawContent: info.selectionText, captureMethod: 'user-selection' });
}

export function registerSelectionMenu(): void {
  browser.runtime.onInstalled.addListener(() => {
    void browser.contextMenus.removeAll().then(() => {
      browser.contextMenus.create({
        id: SELECTION_MENU_ID,
        title: 'Send selected text to ContextOS',
        contexts: ['selection'],
        documentUrlPatterns: ['http://*/*', 'https://*/*'],
      }, () => {
        // Read lastError to avoid an unchecked callback error; no private details logged.
        if (browser.runtime.lastError) return;
      });
    }).catch(() => undefined);
  });
  browser.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId !== SELECTION_MENU_ID) return;
    void (async () => {
      try {
        await openWorkspaceWithSource(sourceFromSelection(info, tab?.incognito === true));
      } catch {
        // No raw selection or page identity appears in error URLs or logs.
        try {
          await browser.tabs.create({ url: browser.runtime.getURL('/workspace.html') + '#selection-error' });
        } catch { /* No secondary recovery if opening an extension page fails. */ }
      }
    })();
  });
}
