import type { CapturedConversation } from '../../types/capture';

/** Distinguishes observed structure from semantic correctness or completeness. */
export function describeCaptureQuality(conversation: CapturedConversation): string[] {
  const roles = conversation.messages;
  const unknown = roles.filter((message) => message.role === 'unknown' && message.content.trim().length > 0).length;
  const notes = [`Captured ${String(roles.length)} message(s): ${String(roles.filter((message) => message.role === 'user').length)} user, ${String(roles.filter((message) => message.role === 'assistant').length)} assistant, ${String(unknown)} unattributed nonempty.`];
  if (unknown > 0) notes.push('Unattributed text cannot establish who said what. Review speaker ranges or import a structured export; inferred decisions and preferences are not reliable.');
  const large = roles.filter((message) => message.content.length > 24000).length;
  if (large > 0) notes.push(`${String(large)} large message(s) may require incomplete excerpts in Focused mode. Inspect the budget report.`);
  if (!conversation.completeness.completenessVerified) notes.push('Source completeness is not verified.');
  if (conversation.completeness.captureMethod === 'user-selection') notes.push('Text selection does not include original attachment bytes or reliably preserve rich formatting.');
  if (conversation.completeness.captureMethod === 'html-conversion') notes.push('Rich clipboard roles come from supplied markup; review them. Media, links and attachment payloads may be omitted.');
  const unavailable = conversation.completeness.unavailableAttachments.length;
  if (unavailable > 0) notes.push(`${String(unavailable)} attachment reference(s) lack available content.`);
  return notes;
}
