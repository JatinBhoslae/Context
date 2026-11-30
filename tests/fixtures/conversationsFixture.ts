export const SHORT_PASTED_CONVERSATION = [
  'You: How do I reverse an array in TypeScript without mutating the original?',
  'Assistant: Use `toReversed()` or spread syntax `[...items].reverse()`.',
].join('\n');

export const UNATTRIBUTED_PASTED_TEXT = [
  'We decided to keep Zod schemas at the storage boundary.',
  'Next step: implement the Capture Engine.',
].join('\n');

export const MULTILINGUAL_MARKDOWN_CONVERSATION = `---
title: "Multilingual & Formatting Audit — 日本語 / العربية"
conversationId: "conv-multi-001"
createdAt: "2026-11-28T10:00:00Z"
---

## User (2026-11-28T10:01:00Z)
こんにちは！Can you review this comparison table and Arabic greeting مرحبا بكم 🚀?

| Feature | Status | Notes |
| :--- | :---: | ---: |
| Unicode preservation | ✅ | UTF-8 café naïve |
| Nested lists | ✅ | See below |

- Top level item
  - Nested child item
    - Deep item with \`inline_code()\`

## Assistant (2026-11-28T10:02:00Z)
Here is the exact proof and code block:

$$
\\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}
$$

And inline math $E = mc^2$ with a [reference link](https://example.com/spec).

\`\`\`python
def greet(name: str) -> str:
    if name:
        return f"こんにちは, {name}!"
    return "Hello"
\`\`\`
`;

export const CODE_HEAVY_MARKDOWN_CONVERSATION = `# Code Indentation & Nested Fences

**User:**
Here is a Markdown file inside a fenced block. Do not split on \`## Assistant\` inside the fence:

\`\`\`\`markdown
## Assistant
This heading is inside a 4-backtick code block!
\`\`\`ts
export function indentTest(): void {
    const nested = [
        "    four spaces",
        "\t\ttwo tabs",
    ];
    console.log(nested);
}
\`\`\`
\`\`\`\`

**Assistant:**
Preserved verbatim! Also note inline \`\` \`backtick\` \`\` syntax.
`;

export function buildLongGenericJsonConversation(turnCount: number): string {
  const messages = Array.from({ length: turnCount }, (_, idx) => ({
    id: `turn-${String(idx + 1)}`,
    role: idx % 2 === 0 ? 'user' : 'assistant',
    content: `Turn ${String(idx + 1)}: deterministic state payload #${String(idx + 1)}`,
    timestamp: new Date(1_764_300_000_000 + idx * 1000).toISOString(),
  }));

  return JSON.stringify({
    id: 'long-conv-001',
    title: `Long Conversation (${String(turnCount)} turns)`,
    platform: 'claude',
    createdAt: '2026-11-28T03:20:00.000Z',
    messages,
  });
}

export const CHATGPT_BRANCHED_AND_ATTACHMENTS_EXPORT = JSON.stringify([
  {
    id: 'chatgpt-conv-1',
    title: 'Branched Architecture Review',
    create_time: 1764300000,
    update_time: 1764300500,
    current_node: 'node-assistant-b',
    mapping: {
      'node-root': {
        id: 'node-root',
        parent: null,
        children: ['node-hidden-sys'],
        message: null,
      },
      'node-hidden-sys': {
        id: 'node-hidden-sys',
        parent: 'node-root',
        children: ['node-user-1'],
        message: {
          id: 'msg-hidden-sys',
          author: { role: 'system' },
          content: { content_type: 'text', parts: ['SECRET_SYSTEM_PROMPT_DO_NOT_EXTRACT'] },
          metadata: { is_visually_hidden_from_conversation: true },
        },
      },
      'node-user-1': {
        id: 'node-user-1',
        parent: 'node-hidden-sys',
        children: ['node-assistant-b', 'node-assistant-a'],
        message: {
          id: 'msg-user-1',
          author: { role: 'user' },
          create_time: 1764300100,
          content: {
            content_type: 'multimodal_text',
            parts: [
              'Inspect this screenshot and architecture file.',
              {
                content_type: 'image_asset_pointer',
                asset_pointer: 'file-service://file-img123',
                size_bytes: 4096,
              },
            ],
          },
          metadata: {
            attachments: [
              {
                id: 'att-1',
                name: 'architecture.pdf',
                mimeType: 'application/pdf',
                size: 20480,
              },
            ],
          },
        },
      },
      'node-assistant-a': {
        id: 'node-assistant-a',
        parent: 'node-user-1',
        children: [],
        message: {
          id: 'msg-assistant-a',
          author: { role: 'assistant' },
          create_time: 1764300200,
          content: {
            content_type: 'text',
            parts: ['First draft using REST polling.'],
          },
          metadata: {
            model_slug: 'gpt-4o',
          },
        },
      },
      'node-assistant-b': {
        id: 'node-assistant-b',
        parent: 'node-user-1',
        children: ['node-user-2'],
        message: {
          id: 'msg-assistant-b',
          author: { role: 'assistant' },
          create_time: 1764300300,
          content: {
            content_type: 'text',
            parts: ['Revised draft using event-driven messaging.'],
          },
          metadata: {
            model_slug: 'gpt-4o',
            citations: [
              {
                metadata: {
                  title: 'Chrome MV3 Service Workers',
                  url: 'https://developer.chrome.com/docs/extensions/develop/concepts/service-workers',
                },
              },
            ],
          },
        },
      },
      'node-user-2': {
        id: 'node-user-2',
        parent: 'node-assistant-b',
        children: [],
        message: {
          id: 'msg-user-2',
          author: { role: 'user' },
          create_time: 1764300400,
          content: {
            content_type: 'code',
            language: 'typescript',
            text: 'const mode = "local-first";\n  console.log(mode);',
          },
          metadata: {},
        },
      },
    },
  },
]);

export const GENERIC_JSON_EDGE_CASES = JSON.stringify({
  title: 'HTML, Empty, Unavailable & Repeated Messages',
  platform: 'gemini',
  messages: [
    {
      id: 'm1',
      role: 'user',
      content: '',
      timestamp: '2026-11-28T12:00:00Z',
    },
    {
      id: 'm2',
      role: 'assistant',
      content: null,
      timestamp: 'not-a-timestamp',
      attachments: [
        {
          id: 'att-missing',
          name: 'diagram.png',
          mimeType: 'image/png',
        },
      ],
    },
    {
      id: 'm3',
      role: 'assistant',
      html: '<p>Check $x_1 + x_2$ and:</p><pre><code class="language-rust">fn main() {\n    println!("    indented");\n}</code></pre><table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>',
      timestamp: '2026-11-28T12:02:00Z',
    },
    {
      id: 'm4',
      role: 'user',
      content: 'Repeated prompt',
    },
    {
      id: 'm5',
      role: 'user',
      content: 'Repeated prompt',
    },
  ],
});

export const MALFORMED_JSON_INPUT = '{"title": "Broken", "messages": [ { "role": "user" ';

export const UNSUPPORTED_JSON_SHAPE = JSON.stringify({
  hello: 'world',
  count: 42,
});

export const BINARY_PDF_HEADER_INPUT = '%PDF-1.7\n%\u0000binary-stream';
