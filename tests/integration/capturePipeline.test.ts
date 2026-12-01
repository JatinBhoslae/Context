
import { describe, expect, it } from 'vitest';

import { captureConversation } from '../../core/capture/captureEngine';

import { CapturedConversationSchema } from '../../schemas/capture';

import {
  CHATGPT_BRANCHED_AND_ATTACHMENTS_EXPORT,
  MULTILINGUAL_MARKDOWN_CONVERSATION,
} from '../fixtures/conversationsFixture';

describe('Capture Engine integration pipeline', () => {
  it('validates captured conversation and preserves privacy-filtered source', () => {
    const result = captureConversation({
      rawContent: CHATGPT_BRANCHED_AND_ATTACHMENTS_EXPORT,
      filename: 'conversations.json',
      captureMethod: 'file-import',
    });

    expect(result.ok).toBe(true);

    if (!result.ok) {
      throw new Error('Expected successful conversation capture.');
    }

    const conversation = result.conversation;

    const schemaCheck =
      CapturedConversationSchema.safeParse(conversation);

    expect(schemaCheck.success).toBe(true);

    // ChatGPT imports retain a filtered source representation,
    // not the complete original export.
    expect(conversation.rawSource).not.toBe(
      CHATGPT_BRANCHED_AND_ATTACHMENTS_EXPORT,
    );

    const retainedSource: unknown = JSON.parse(
      conversation.rawSource,
    );

    expect(retainedSource).toEqual({
      kind: 'contextos-retained-chatgpt-source-v1',

      conversationId: conversation.conversationId,

      title: conversation.title,

      messages: conversation.messages,
    });

    // Ensure hidden system content is not retained.
    expect(conversation.rawSource).not.toContain(
      'SECRET_SYSTEM_PROMPT_DO_NOT_EXTRACT',
    );

    // Ensure legitimate conversation content survives.
    expect(conversation.rawSource).toContain(
      'Inspect this screenshot and architecture file.',
    );

    expect(conversation.rawSource).toContain(
      'Revised draft using event-driven messaging.',
    );

    expect(conversation.rawSource).toContain(
      'First draft using REST polling.',
    );

    // Preserve attachment and citation references.
    expect(conversation.rawSource).toContain(
      'architecture.pdf',
    );

    expect(conversation.rawSource).toContain(
      'Chrome MV3 Service Workers',
    );

    expect(conversation.completeness.sourceType).toBe(
      'chatgpt-export',
    );

    expect(conversation.completeness.captureMethod).toBe(
      'file-import',
    );
  });

  it('honors preferredAdapterId and reports explicit error for prepared-only platforms', () => {
    const preparedResult = captureConversation({
      rawContent: 'Hello world',
      preferredAdapterId: 'claude-prepared',
    });

    expect(preparedResult.ok).toBe(false);

    if (!preparedResult.ok) {
      expect(preparedResult.error.code).toBe(
        'UNSUPPORTED_FORMAT',
      );
    }

    const markdownResult = captureConversation({
      rawContent: MULTILINGUAL_MARKDOWN_CONVERSATION,
      preferredAdapterId: 'markdown-transcript',
    });

    expect(markdownResult.ok).toBe(true);
  });
});
