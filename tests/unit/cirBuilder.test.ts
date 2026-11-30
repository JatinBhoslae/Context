import { describe, expect, it } from 'vitest';
import { captureConversation } from '../../core/capture/captureEngine';
import { convertCapturedConversationToCIR } from '../../core/normalization/cirBuilder';
import { validateCIRRoundTrip } from '../../core/normalization/cirSerializer';
import { conversationSchema } from '../../schemas/cir';
import {
  CHATGPT_BRANCHED_AND_ATTACHMENTS_EXPORT,
  CODE_HEAVY_MARKDOWN_CONVERSATION,
  GENERIC_JSON_EDGE_CASES,
  MULTILINGUAL_MARKDOWN_CONVERSATION,
} from '../fixtures/conversationsFixture';

describe('convertCapturedConversationToCIR', () => {
  it('converts ChatGPT export, generic JSON, markdown, and pasted text into valid CIR', async () => {
    const inputs = [
      { rawContent: CHATGPT_BRANCHED_AND_ATTACHMENTS_EXPORT, filename: 'conversations.json' },
      { rawContent: GENERIC_JSON_EDGE_CASES, filename: 'export.json' },
      { rawContent: MULTILINGUAL_MARKDOWN_CONVERSATION, filename: 'chat.md' },
      { rawContent: CODE_HEAVY_MARKDOWN_CONVERSATION, filename: 'code.md' },
      { rawContent: 'User: Hello\nAssistant: Hi there!' },
    ];

    for (const input of inputs) {
      const result = captureConversation(input);
      expect(result.ok).toBe(true);
      if (!result.ok) {
        continue;
      }

      const cir = await convertCapturedConversationToCIR(result.conversation);

      expect(conversationSchema.safeParse(cir).success).toBe(true);
      expect(validateCIRRoundTrip(cir)).toBe(true);
      expect(cir.messages).toHaveLength(result.conversation.messages.length);
      expect(cir.captureMetadata.platform).toBe(result.conversation.platform);
    }
  });

  it('does not auto-merge identical repeated messages', async () => {
    const repeatedText = 'User: continue\nAssistant: Step 1\nUser: continue\nAssistant: Step 2';
    const result = captureConversation({ rawContent: repeatedText });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    const cir = await convertCapturedConversationToCIR(result.conversation);

    expect(cir.messages).toHaveLength(4);
    expect(cir.messages[0]?.id).not.toBe(cir.messages[2]?.id);
    expect(cir.messages[0]?.versions[0]?.contentHash).toBe(
      cir.messages[2]?.versions[0]?.contentHash,
    );
  });
});
