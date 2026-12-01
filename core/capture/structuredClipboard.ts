import { validateSourceText } from './conversationSelection';
import { convertHtmlRootToMarkdown } from '../normalization/htmlToMarkdown';
import type { CaptureInput } from '../../types/capture';

const ROLE_MARKERS = '[data-contextos-role], [data-message-author-role]';
const EXCLUDED = 'script, style, template, iframe, object, embed, link, meta, base, noscript, input, textarea, select, button, [hidden], [inert], [aria-hidden="true"]';

export interface StructuredClipboardDraft {
  source: CaptureInput;
  turns: Array<{ role: 'user' | 'assistant'; content: string }>;
  notices: string[];
}

/** Converts explicitly supplied HTML only. A detached template is inert: never
 * attach it, run its scripts, read provider pages, or retrieve its resources.
 * Roles are supplied markup assertions, not authenticated provider identities. */
export function parseStructuredClipboard(html: string): StructuredClipboardDraft {
  validateSourceText(html);
  if (!html.trim()) throw new Error('No rich clipboard data.');
  const template = document.createElement('template');
  template.innerHTML = html;
  const notices = ['Roles are taken from supplied markup, not verified provider identities. Review the turns.',
    'Clipboard fragments cannot establish completeness or include original attachment bytes.'];
  for (const node of template.content.querySelectorAll(EXCLUDED)) node.remove();
  for (const node of template.content.querySelectorAll('[style]')) {
    if (/(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse))/iu.test(node.getAttribute('style') ?? '')) node.remove();
  }
  const media = template.content.querySelectorAll('img, svg, canvas, audio, video, picture, source');
  if (media.length > 0) notices.push('Media elements were omitted; no resources were fetched.');
  for (const node of media) node.remove();
  // Retain only text-bearing formatting and known code/math hints. Do not
  // retain URLs, event handlers, style attributes, IDs or raw HTML in the draft.
  const keep = new Set(['data-contextos-role', 'data-message-author-role', 'data-language', 'data-lang', 'data-code-language', 'data-math', 'alttext', 'encoding', 'display', 'class', 'colspan', 'rowspan']);
  for (const element of template.content.querySelectorAll('*')) {
    for (const attribute of [...element.attributes]) {
      if (!keep.has(attribute.name.toLowerCase())) element.removeAttribute(attribute.name);
    }
  }
  const nodes = [...template.content.querySelectorAll(ROLE_MARKERS)];
  if (nodes.length < 2 || nodes.length > 2000) throw new Error('Need 2–2,000 explicitly marked conversation turns.');
  const turns: StructuredClipboardDraft['turns'] = [];
  for (const node of nodes) {
    if (node.parentElement?.closest(ROLE_MARKERS)) throw new Error('Nested speaker markers are ambiguous.');
    const explicit = node.getAttribute('data-contextos-role');
    const provider = node.getAttribute('data-message-author-role');
    if (explicit !== null && provider !== null && explicit !== provider) throw new Error('Conflicting speaker markers.');
    const role = explicit ?? provider;
    if (role !== 'user' && role !== 'assistant') throw new Error('Only explicit user and assistant turns are supported.');
    if (!(node instanceof HTMLElement)) throw new Error('Unsupported turn element.');
    const converted = convertHtmlRootToMarkdown(node);
    if (!converted.markdown.trim()) throw new Error('Empty or unsupported marked turn.');
    turns.push({ role, content: converted.markdown });
    if (converted.lossyRiskReasons.length > 0 && !notices.includes('Some formatting could not be preserved.')) notices.push('Some formatting could not be preserved.');
  }
  if (!turns.some((turn) => turn.role === 'user') || !turns.some((turn) => turn.role === 'assistant')) throw new Error('Both speakers must be explicitly represented.');
  // Do not silently discard surrounding unattributed text. Keep existing source
  // unchanged when the clipboard is ambiguous; plain-text review remains available.
  for (const node of nodes) node.remove();
  if (template.content.textContent.trim()) throw new Error('Unattributed surrounding text requires manual review.');
  const rawContent = JSON.stringify({ title: 'Reviewed rich clipboard fragment', messages: turns }, null, 2);
  validateSourceText(rawContent);
  return { source: { rawContent, mimeType: 'application/json', captureMethod: 'html-conversion', preferredAdapterId: 'generic-json' }, turns, notices };
}
