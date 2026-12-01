import { describe, expect, it } from 'vitest';
import { sourceFromSelection, SELECTION_MENU_ID } from '../../utils/selectionCapture';
import { prepareHandoffSource, MAX_HANDOFF_BYTES } from '../../utils/handoffStore';
import { handoffToken } from '../../utils/workspaceHandoff';
import { captureConversation } from '../../core/capture/captureEngine';
import { runContextOSPipeline } from '../../core/compiler/pipelineOrchestrator';
import { buildPipelineOptions } from '../../utils/compilationSettings';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../../utils/storage';
import type { PartialExtensionSettings } from '../../types/extension';

const INFO = {
  menuItemId: SELECTION_MENU_ID,
  pageUrl: 'https://example.com/chat?private=do-not-retain',
  selectionText: 'User: We will use React.\nAssistant: Understood.\nUser: Continue.',
  editable: false,
  frameId: 0,
};

const TOKEN = '12345678-1234-4123-8123-123456789abc';

describe('Explicit selected-text import and privacy boundaries', () => {
  it('retains only the manually supplied text, not page identity or URL parameters', () => {
    expect(sourceFromSelection(INFO, false)).toEqual({
      rawContent: INFO.selectionText,
      captureMethod: 'user-selection',
    });
  });

  it('rejects unrelated menu events, editable inputs, subframes, incognito, unsupported URLs and empty selections', () => {
    for (const info of [
      { ...INFO, menuItemId: 'other-menu' },
      { ...INFO, editable: true },
      { ...INFO, frameId: 3 },
      { ...INFO, pageUrl: undefined },
      { ...INFO, pageUrl: 'chrome-extension://test/options.html' },
      { ...INFO, pageUrl: 'https://user:password@example.com/' },
      { ...INFO, pageUrl: 'not-a-url' },
      { ...INFO, selectionText: undefined },
      { ...INFO, selectionText: ' \n ' },
      { ...INFO, selectionText: 'abc\u0000def' },
      { ...INFO, selectionText: 'x'.repeat(MAX_HANDOFF_BYTES + 1) },
      { ...INFO, selectionText: '界'.repeat(MAX_HANDOFF_BYTES / 2) },
    ]) {
      expect(() => sourceFromSelection(info, false)).toThrow();
    }
    expect(() => sourceFromSelection(INFO, true)).toThrow();
  });

  it('retains original code and unknown speaker attribution without claiming completeness', () => {
    const text = 'An unlabeled fragment\n```ts\n  const x = 1;\n```';
    const result = captureConversation(sourceFromSelection({ ...INFO, selectionText: text }, false));
    if (!result.ok) throw new Error('Expected selected-text capture.');
    expect(result.conversation.rawSource).toBe(text);
    expect(result.conversation.messages[0]?.role).toBe('unknown');
    expect(result.conversation.messages[0]?.codeBlocks[0]?.code).toBe('  const x = 1;');
    expect(result.conversation.completeness.captureMethod).toBe('user-selection');
    expect(result.conversation.completeness.completenessVerified).toBe(false);
    expect(result.conversation.completeness.warnings.some((warning) => warning.code === 'PARTIAL_PARSE')).toBe(true);
  });

  it('treats JSON-shaped selections as text, not a full export or fabricated platform identity', () => {
    const text = '[{"title":"Other conversation","messages":[{"role":"user","content":"Example"}]}]';
    const result = captureConversation({ rawContent: text, captureMethod: 'user-selection', preferredAdapterId: 'chatgpt-export', conversationId: 'not-verified', sourceUrl: INFO.pageUrl });
    if (!result.ok) throw new Error('Expected literal selection capture.');
    expect(result.conversation.platform).toBe('pasted-text');
    expect(result.conversation.conversationId).toBeNull();
    expect(result.conversation.sourceUrl).toBeNull();
    expect(result.conversation.rawSource).toBe(text);
  });

  it('blocks a caller-supplied authorized-dom label rather than claiming live capture', () => {
    expect(captureConversation({ rawContent: INFO.selectionText, captureMethod: 'authorized-dom' })).toMatchObject({ ok: false, error: { code: 'UNSUPPORTED_FORMAT' } });
    expect(() => prepareHandoffSource({ rawContent: INFO.selectionText, captureMethod: 'authorized-dom' })).toThrow();
  });

  it('requires canonical opaque handoff tokens and rejects content in URL fragments', () => {
    expect(handoffToken('#handoff=' + TOKEN)).toBe(TOKEN);
    for (const hash of ['', '#selection-error', '#handoff=secret', '#handoff=' + TOKEN + '&raw=secret', '#handoff=' + 'a'.repeat(36)]) {
      expect(handoffToken(hash)).toBeNull();
    }
  });

  it('applies the existing production compiler and redaction to selected text', async () => {
    const source = sourceFromSelection({ ...INFO, selectionText: 'User: DB_PASSWORD="demo12345"\nAssistant: Keep credentials private.' }, false);
    const result = await runContextOSPipeline(source, buildPipelineOptions(DEFAULT_SETTINGS, { mode: 'raw' }));
    expect(result.captured.completeness.captureMethod).toBe('user-selection');
    expect(result.finalPrompt).not.toContain('demo12345');
    expect(result.redaction?.findings.length).toBeGreaterThan(0);
  });

  it('omits known hidden/system/analysis payloads and opaque provider metadata from retained ChatGPT source', async () => {
    const rawContent = JSON.stringify({ id: 'privacy-export', title: 'Visible conversation', current_node: 'visible', mapping: {
      system: { id: 'system', parent: null, children: ['analysis'], message: { id: 's', author: { role: 'system' }, content: { content_type: 'text', parts: ['INTERNAL_SYSTEM_MARKER'] } } },
      analysis: { id: 'analysis', parent: 'system', children: ['hidden'], message: { id: 'a', author: { role: 'assistant' }, channel: 'analysis', content: { content_type: 'text', parts: ['INTERNAL_ANALYSIS_MARKER'] } } },
      hidden: { id: 'hidden', parent: 'analysis', children: ['visible'], message: { id: 'h', author: { role: 'assistant' }, metadata: { is_visually_hidden_from_conversation: true }, content: { content_type: 'text', parts: ['HIDDEN_NODE_MARKER'] } } },
      visible: { id: 'visible', parent: 'hidden', children: [], message: { id: 'v', author: { role: 'user' }, metadata: { model_slug: 'example', arbitrary_private_field: 'OPAQUE_METADATA_MARKER' }, content: { content_type: 'text', parts: ['Visible user request'] } } },
    } });
    const result = await runContextOSPipeline({ rawContent, filename: 'conversations.json' }, { redactSecrets: false });
    expect(result.captured.messages.map((message) => message.content)).toEqual(['Visible user request']);
    for (const marker of ['INTERNAL_SYSTEM_MARKER', 'INTERNAL_ANALYSIS_MARKER', 'HIDDEN_NODE_MARKER', 'OPAQUE_METADATA_MARKER']) {
      expect(JSON.stringify(result.cir)).not.toContain(marker);
      expect(result.finalPrompt).not.toContain(marker);
    }
    expect(result.cir.rawSource).toContain('Visible user request');
    expect(result.captured.messages[0]?.modelSlug).toBe('example');
  });

  it('does not let a preferred importer echo malformed JSON parser details', () => {
    for (const adapter of ['chatgpt-export', 'generic-json']) {
      const result = captureConversation({ rawContent: '{"private":"SECRET_FIXTURE" BROKEN}', preferredAdapterId: adapter });
      expect(result).toEqual({ ok: false, error: { code: 'MALFORMED_JSON', message: 'Input is malformed JSON.' } });
    }
  });

  it('snapshots queued settings updates at invocation instead of reading later caller mutations', async () => {
    const payload: PartialExtensionSettings = { theme: 'light' };
    const pending = saveSettings(payload);
    payload.theme = 'dark';
    expect((await pending).theme).toBe('light');
    expect((await loadSettings()).theme).toBe('light');
  });
});
