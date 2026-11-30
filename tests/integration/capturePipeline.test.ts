import { describe, expect, it } from 'vitest';
import { captureConversation } from '../../core/capture/captureEngine';
import { CapturedConversationSchema } from '../../schemas/capture';
import {
  CHATGPT_BRANCHED_AND_ATTACHMENTS_EXPORT,
  MULTILINGUAL_MARKDOWN_CONVERSATION,
} from '../fixtures/conversationsFixture';

describe('Capture Engine integration pipeline', () => {
  it('validates output against CapturedConversationSchema and preserves immutable rawSource', () => {
    const result = captureConversation({
      rawContent: CHATGPT_BRANCHED_AND_ATTACHMENTS_EXPORT,
      filename: 'conversations.json',
      captureMethod: 'file-import',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const schemaCheck = CapturedConversationSchema.safeParse(result.conversation);
    expect(schemaCheck.success).toBe(true);
    expect(result.conversation.rawSource).toBe(CHATGPT_BRANCHED_AND_ATTACHMENTS_EXPORT);
    expect(result.conversation.completeness.sourceType).toBe('chatgpt-export');
    expect(result.conversation.completeness.captureMethod).toBe('file-import');
  });

  it('honors preferredAdapterId and reports explicit error for prepared-only platforms', () => {
    const preparedResult = captureConversation({
      rawContent: 'Hello world',
      preferredAdapterId: 'claude-prepared',
    });

    expect(preparedResult.ok).toBe(false);
    if (!preparedResult.ok) {
      expect(preparedResult.error.code).toBe('UNSUPPORTED_FORMAT');
    }

    const markdownResult = captureConversation({
      rawContent: MULTILINGUAL_MARKDOWN_CONVERSATION,
      preferredAdapterId: 'markdown-transcript',
    });
    expect(markdownResult.ok).toBe(true);
  });
});
