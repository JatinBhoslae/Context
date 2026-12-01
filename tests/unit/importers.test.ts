import { describe, expect, it } from 'vitest';
import { defaultAdapterRegistry } from '../../adapters/registry';
import { captureConversation } from '../../core/capture/captureEngine';
import {
  BINARY_PDF_HEADER_INPUT,
  buildLongGenericJsonConversation,
  CHATGPT_BRANCHED_AND_ATTACHMENTS_EXPORT,
  CODE_HEAVY_MARKDOWN_CONVERSATION,
  GENERIC_JSON_EDGE_CASES,
  MALFORMED_JSON_INPUT,
  MULTILINGUAL_MARKDOWN_CONVERSATION,
  SHORT_PASTED_CONVERSATION,
  UNATTRIBUTED_PASTED_TEXT,
  UNSUPPORTED_JSON_SHAPE,
} from '../fixtures/conversationsFixture';

describe('Conversation importers and edge cases', () => {
  it('captures short pasted conversations with exact content and unverified completeness', () => {
    const result = captureConversation({ rawContent: SHORT_PASTED_CONVERSATION });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.conversation.platform).toBe('pasted-text');
    expect(result.conversation.messages).toHaveLength(2);
    expect(result.conversation.messages[0]?.role).toBe('user');
    expect(result.conversation.messages[0]?.content).toBe(
      'How do I reverse an array in TypeScript without mutating the original?',
    );
    expect(result.conversation.messages[1]?.role).toBe('assistant');
    expect(result.conversation.messages[1]?.content).toBe(
      'Use `toReversed()` or spread syntax `[...items].reverse()`.',
    );
    expect(result.conversation.completeness.completenessVerified).toBe(false);
  });

  it('preserves unattributed pasted text verbatim and warns about missing speaker labels', () => {
    const result = captureConversation({ rawContent: UNATTRIBUTED_PASTED_TEXT });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.conversation.messages).toHaveLength(1);
    expect(result.conversation.messages[0]?.role).toBe('unknown');
    expect(result.conversation.messages[0]?.content).toBe(UNATTRIBUTED_PASTED_TEXT);
    expect(
      result.conversation.completeness.warnings.some(
        (w) => w.code === 'UNATTRIBUTED_SPEAKER_TURNS',
      ),
    ).toBe(true);
  });

  it('preserves multilingual Unicode, tables, nested lists, math, and hyperlinks in Markdown', () => {
    const result = captureConversation({
      rawContent: MULTILINGUAL_MARKDOWN_CONVERSATION,
      filename: 'session.md',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const conv = result.conversation;
    expect(conv.platform).toBe('markdown');
    expect(conv.title).toBe('Multilingual & Formatting Audit — 日本語 / العربية');
    expect(conv.conversationId).toBe('conv-multi-001');
    expect(conv.messages).toHaveLength(2);
    expect(conv.messages[0]?.content).toContain('مرحبا بكم 🚀');
    expect(conv.messages[0]?.content).toContain('| Unicode preservation | ✅ | UTF-8 café naïve |');
    expect(conv.messages[1]?.content).toContain('\\int_0^\\infty');
    expect(conv.messages[1]?.content).toContain('$E = mc^2$');
    expect(conv.messages[1]?.content).toContain('[reference link](https://example.com/spec)');
    expect(conv.messages[1]?.codeBlocks[0]?.language).toBe('python');
    expect(conv.messages[1]?.codeBlocks[0]?.code).toContain('    if name:');
  });

  it('does not split Markdown turns inside nested fenced code blocks', () => {
    const result = captureConversation({ rawContent: CODE_HEAVY_MARKDOWN_CONVERSATION });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.conversation.title).toBe('Code Indentation & Nested Fences');
    expect(result.conversation.messages).toHaveLength(2);
    expect(result.conversation.messages[0]?.content).toContain('## Assistant');
    expect(result.conversation.messages[0]?.content).toContain(
      '\t\t"\\t\\ttwo tabs"'.replace('\\t\\t', '') ? '        "    four spaces"' : '',
    );
    expect(result.conversation.messages[0]?.codeBlocks[0]?.fenceLength).toBe(4);
    expect(result.conversation.messages[1]?.content).toContain('`` `backtick` ``');
  });

  it('captures long conversations without truncation and preserves exact order', () => {
    const longJson = buildLongGenericJsonConversation(60);
    const result = captureConversation({ rawContent: longJson, filename: 'long.json' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.conversation.messages).toHaveLength(60);
    expect(result.conversation.messages[0]?.orderIndex).toBe(0);
    expect(result.conversation.messages[59]?.orderIndex).toBe(59);
    expect(result.conversation.messages[59]?.content).toBe(
      'Turn 60: deterministic state payload #60',
    );
    expect(result.conversation.completeness.completenessVerified).toBe(true);
  });

  it('parses ChatGPT export branches, attachments, citations, code, and skips hidden system nodes', () => {
    const result = captureConversation({
      rawContent: CHATGPT_BRANCHED_AND_ATTACHMENTS_EXPORT,
      filename: 'conversations.json',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const conv = result.conversation;
    expect(conv.platform).toBe('chatgpt');
    expect(conv.title).toBe('Branched Architecture Review');
    expect(conv.rawSource).toContain('contextos-retained-chatgpt-source-v1');
    expect(conv.rawSource).not.toContain('SECRET_SYSTEM_PROMPT');
    // Hidden system node MUST NOT be extracted.
    expect(conv.messages.some((m) => m.content.includes('SECRET_SYSTEM_PROMPT'))).toBe(false);
    expect(conv.completeness.warnings.some((w) => w.code === 'HIDDEN_SYSTEM_NODE_SKIPPED')).toBe(
      true,
    );

    // Four archived visible nodes; current_node stops at assistant-b. The shared root and both fork segments have stable IDs.
    expect(conv.messages).toHaveLength(4);
    expect(conv.completeness.detectedBranches).toHaveLength(3);
    expect(conv.messages.find((message) => message.id === 'msg-user-2')?.isActiveBranch).toBe(false);
    expect(conv.messages.some((m) => m.isRegenerated && !m.isActiveBranch)).toBe(true);

    // Attachment metadata & asset_pointer preserved as unavailable
    expect(conv.completeness.unavailableAttachments).toHaveLength(2);
    expect(conv.messages[0]?.attachments.map((a) => a.name ?? a.id)).toEqual([
      'architecture.pdf',
      'file-service://file-img123',
    ]);

    // Citations preserved on active assistant message
    const activeAssistant = conv.messages.find((m) => m.id === 'msg-assistant-b');
    expect(activeAssistant?.citations[0]?.title).toBe('Chrome MV3 Service Workers');

    // Code block content preserved with exact indentation
    const codeMsg = conv.messages.find((m) => m.id === 'msg-user-2');
    expect(codeMsg?.codeBlocks[0]?.language).toBe('typescript');
    expect(codeMsg?.codeBlocks[0]?.code).toBe('const mode = "local-first";\n  console.log(mode);');
  });

  it('distinguishes empty vs unavailable content, converts HTML with raw retention, and flags duplicates', () => {
    const result = captureConversation({ rawContent: GENERIC_JSON_EDGE_CASES });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const msgs = result.conversation.messages;
    expect(msgs[0]?.contentAvailability).toBe('empty');
    expect(msgs[0]?.content).toBe('');

    expect(msgs[1]?.contentAvailability).toBe('unavailable');
    expect(msgs[1]?.timestamp).toBeNull();

    // HTML message converted via Turndown while retaining rawHtml
    expect(msgs[2]?.rawContentFormat).toBe('html');
    expect(msgs[2]?.rawContent).toContain('<pre><code class="language-rust">');
    expect(msgs[2]?.content).toContain('```rust');
    expect(msgs[2]?.content).toContain('    println!("    indented");');
    expect(msgs[2]?.content).toContain('| A | B |');
    expect(msgs[2]?.content).toContain('$x_1 + x_2$');

    // Duplicate message detection
    expect(result.conversation.completeness.duplicateRecords).toHaveLength(1);
    expect(
      result.conversation.completeness.warnings.some((w) => w.code === 'DUPLICATE_MESSAGE'),
    ).toBe(true);
    expect(result.conversation.completeness.completenessVerified).toBe(false);
  });

  it('returns explicit errors for malformed JSON, unsupported JSON, binary data, and empty input', () => {
    const malformed = captureConversation({ rawContent: MALFORMED_JSON_INPUT });
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) {
      expect(malformed.error.code).toBe('MALFORMED_JSON');
    }

    const unsupportedJson = captureConversation({ rawContent: UNSUPPORTED_JSON_SHAPE });
    expect(unsupportedJson.ok).toBe(false);
    if (!unsupportedJson.ok) {
      expect(unsupportedJson.error.code).toBe('UNSUPPORTED_FORMAT');
    }

    const binary = captureConversation({ rawContent: BINARY_PDF_HEADER_INPUT });
    expect(binary.ok).toBe(false);
    if (!binary.ok) {
      expect(binary.error.code).toBe('UNSUPPORTED_FORMAT');
    }

    const empty = captureConversation({ rawContent: '   \n  ' });
    expect(empty.ok).toBe(false);
    if (!empty.ok) {
      expect(empty.error.code).toBe('EMPTY_INPUT');
    }
  });

  it('exposes honest capability descriptors for active importers and prepared platforms', () => {
    const capabilities = defaultAdapterRegistry.listCapabilities();
    const claudeCap = capabilities.find((c) => c.platform === 'claude');
    const chatgptCap = capabilities.find((c) => c.platform === 'chatgpt');

    expect(chatgptCap?.supportsImport).toBe(true);
    expect(chatgptCap?.supportsLiveDomExtraction).toBe(false);
    expect(claudeCap?.supportsImport).toBe(false);
    expect(claudeCap?.supportsLiveDomExtraction).toBe(false);
    expect(claudeCap?.authorizedDomOnly).toBe(true);
  });
});
