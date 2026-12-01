import type { Conversation, Message } from '../../types/cir';

/** Parent-before-child ordering; stable source order breaks ties between roots.
 * Reject cycles instead of silently manufacturing a conversation path. */
export function orderConversationMessages(messages: readonly Message[]): Message[] {
  const byId = new Map(messages.map((message) => [message.id, message]));
  const emitted = new Set<string>();
  const visiting = new Set<string>();
  const result: Message[] = [];
  for (const message of messages) {
    let cursor: Message | undefined = message;
    const path: Message[] = [];
    while (cursor && !emitted.has(cursor.id)) {
      if (visiting.has(cursor.id)) throw new Error('Conversation ancestry contains a cycle.');
      visiting.add(cursor.id);
      path.push(cursor);
      cursor = cursor.parentMessageId === null ? undefined : byId.get(cursor.parentMessageId);
    }
    for (const entry of path.reverse()) {
      visiting.delete(entry.id);
      emitted.add(entry.id);
      result.push(entry);
    }
  }
  return result;
}

/** Preserve original CIR for archive/export; use only the selected path for inference.
 * Unknown paths are not guessed. Source adapters must explicitly mark active turns. */
export function projectActiveConversation(conversation: Conversation): Conversation {
  const selected = conversation.messages.filter((message) => message.isActiveBranch);
  if (conversation.messages.length > 0 && selected.length === 0) {
    throw new Error('No active conversation path is available. Review the source branch.');
  }
  const ids = new Set(selected.map((message) => message.id));
  const messages = orderConversationMessages(selected);
  if (messages.some((message) => message.parentMessageId !== null && !ids.has(message.parentMessageId))) {
    throw new Error('Active conversation path has an inactive or missing ancestor.');
  }
  if (messages.length === conversation.messages.length && messages.every((message, index) => message === conversation.messages[index])) return conversation;
  return {
    ...conversation,
    messages: messages.map((message, orderIndex) => ({ ...message, orderIndex })),
    rawSource: '',
    integrityReport: null,
    branches: conversation.branches.filter((branch) => branch.isActive).map((branch) => {
      const messageIds = branch.messageIds.filter((id) => ids.has(id));
      return { ...branch, messageIds, messageCount: messageIds.length };
    }),
    captureMetadata: {
      ...conversation.captureMetadata,
      completenessVerified: false,
      verificationReason: 'Active-path projection of the archived conversation; inactive history excluded.',
    },
    contextDna: { ...conversation.contextDna, preferences: [], facts: [], decisions: [], corrections: [], rejectedApproaches: [], tasks: [], checkpoints: [], references: [] },
    deltas: [],
  };
}
