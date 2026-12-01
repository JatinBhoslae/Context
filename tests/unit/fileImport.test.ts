import { describe, expect, it } from 'vitest';
import { captureConversation } from '../../core/capture/captureEngine';
import { getConversationChoices, MAX_SOURCE_BYTES } from '../../core/capture/conversationSelection';
import { readConversationFile } from '../../utils/fileImport';

const envelope = (title: string, content: string) => ({ title, messages: [{ role: 'user', content }] });
const collection = JSON.stringify([envelope('First', 'UNSELECTED_PRIVATE_TEXT'), envelope('Second', 'Selected conversation')]);

describe('Local conversation import', () => {
  it('reads a UTF-8 file with source metadata', async () => {
    const file = new File(['User: नमस्कार 🚀'], 'conversation.txt', { type: 'text/plain' });
    expect(await readConversationFile(file)).toEqual({ rawContent: 'User: नमस्कार 🚀', filename: 'conversation.txt', mimeType: 'text/plain', captureMethod: 'file-import' });
  });
  it('rejects unsupported, empty, oversized and malformed UTF-8 inputs', async () => {
    for (const file of [new File(['text'], 'file.pdf'), new File([], 'empty.txt'), new File(['x'.repeat(MAX_SOURCE_BYTES + 1)], 'large.txt'), new File([new Uint8Array([255, 254])], 'bad.txt')]) {
      await expect(readConversationFile(file)).rejects.toThrow();
    }
  });
  it('lists conversation envelopes but not individual message arrays', () => {
    expect(getConversationChoices(collection)).toEqual([{ index: 0, title: 'First' }, { index: 1, title: 'Second' }]);
    expect(getConversationChoices(JSON.stringify([{ role: 'user', content: 'hello' }, { role: 'assistant', content: 'hi' }]))).toEqual([]);
  });
  it('requires a valid explicit multi-conversation choice', () => {
    expect(captureConversation({ rawContent: collection }).ok).toBe(false);
    expect(captureConversation({ rawContent: collection, conversationIndex: 9 }).ok).toBe(false);
  });
  it('retains only the selected conversation in raw source and normalized messages', () => {
    const result = captureConversation({ rawContent: collection, filename: 'export.json', conversationIndex: 1, captureMethod: 'file-import' });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('Capture failed.');
    expect(result.conversation.title).toBe('Second');
    expect(result.conversation.rawSource).not.toContain('UNSELECTED_PRIVATE_TEXT');
    expect(result.conversation.messages.map((message) => message.content)).toEqual(['Selected conversation']);
    expect(result.conversation.sourceFilename).toBe('export.json');
  });
  it('rejects malformed JSON without echoing source secrets', () => {
    const result = captureConversation({ rawContent: '{"password":"synthetic-private-value" BROKEN' });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Malformed JSON accepted.');
    expect(result.error.message).not.toContain('synthetic-private-value');
    expect(result.error.code).toBe('MALFORMED_JSON');
  });
});
