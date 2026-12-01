import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import { computeSafeFence, normalizeLineEndings } from './markdownUtils';

export interface HtmlToMarkdownResult {
  markdown: string;
  rawHtml: string;
  lossyRiskReasons: string[];
}

export class HtmlConversionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HtmlConversionError';
  }
}

function extractLanguageFromElement(element: HTMLElement): string | null {
  const dataLang =
    element.getAttribute('data-language') ??
    element.getAttribute('data-lang') ??
    element.getAttribute('data-code-language');
  if (dataLang && dataLang.trim().length > 0) {
    return dataLang.trim();
  }

  const classAttr = element.getAttribute('class') ?? '';
  const langMatch = /(?:language|lang|highlight-source|highlight-text)-([a-zA-Z0-9_+#.-]+)/.exec(
    classAttr,
  );
  if (langMatch?.[1]) {
    return langMatch[1];
  }

  return null;
}

function extractCodeLanguage(preNode: HTMLElement): string | null {
  const codeChild = preNode.querySelector('code');
  if (codeChild instanceof HTMLElement) {
    const childLang = extractLanguageFromElement(codeChild);
    if (childLang) {
      return childLang;
    }
  }
  return extractLanguageFromElement(preNode);
}

function extractTexFromMathNode(node: HTMLElement): { tex: string | null; isDisplay: boolean } {
  const isDisplay =
    node.classList.contains('katex-display') ||
    node.getAttribute('display') === 'block' ||
    node.getAttribute('type')?.includes('mode=display') === true;

  const dataMath = node.getAttribute('data-math') ?? node.getAttribute('alttext');
  if (dataMath && dataMath.trim().length > 0) {
    return { tex: dataMath.trim(), isDisplay };
  }

  const annotation = node.querySelector('annotation[encoding="application/x-tex"]');
  if (annotation?.textContent && annotation.textContent.trim().length > 0) {
    return { tex: annotation.textContent.trim(), isDisplay };
  }

  if (node.tagName === 'SCRIPT' && node.getAttribute('type')?.startsWith('math/tex')) {
    const scriptText = node.textContent.trim();
    return { tex: scriptText.length > 0 ? scriptText : null, isDisplay };
  }

  return { tex: null, isDisplay };
}

function createConfiguredTurndown(lossyRiskReasons: string[]): TurndownService {
  const service = new TurndownService({
    headingStyle: 'atx',
    hr: '---',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    fence: '```',
    emDelimiter: '*',
    strongDelimiter: '**',
    linkStyle: 'inlined',
  });

  service.use(gfm);

  // Preserve math delimiters in plain text nodes without escaping underscores/backslashes inside TeX.
  const originalEscape = service.escape.bind(service);
  service.escape = (text: string): string => {
    const mathSegmentPattern = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\))/g;
    if (!mathSegmentPattern.test(text)) {
      return originalEscape(text);
    }
    mathSegmentPattern.lastIndex = 0;

    let result = '';
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = mathSegmentPattern.exec(text)) !== null) {
      if (match.index > lastIndex) {
        result += originalEscape(text.slice(lastIndex, match.index));
      }
      result += match[0];
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < text.length) {
      result += originalEscape(text.slice(lastIndex));
    }
    return result;
  };

  service.addRule('preserveMathNotation', {
    filter: (node): boolean => {
      if (node.nodeType !== 1) {
        return false;
      }
      const tag = node.nodeName.toUpperCase();
      if (tag === 'MATH') {
        return !node.closest('.katex, .MathJax');
      }
      if (tag === 'SCRIPT' && node.getAttribute('type')?.startsWith('math/tex')) {
        return true;
      }
      return (
        node.hasAttribute('data-math') ||
        node.classList.contains('katex-display') ||
        (node.classList.contains('katex') && !node.closest('.katex-display')) ||
        node.classList.contains('MathJax')
      );
    },
    replacement: (_content, node): string => {
      const { tex, isDisplay } = extractTexFromMathNode(node);
      if (tex) {
        return isDisplay ? `\n\n$$\n${tex}\n$$\n\n` : `$${tex}$`;
      }
      lossyRiskReasons.push(
        'Encountered rendered math element without TeX annotation; raw HTML preserved.',
      );
      return node.textContent;
    },
  });

  service.addRule('preserveFencedCodeBlock', {
    filter: (node): boolean => {
      return node.nodeName === 'PRE';
    },
    replacement: (_content, node): string => {
      const codeEl = node.querySelector('code');
      const rawText = normalizeLineEndings((codeEl ?? node).textContent);
      // Strip at most one trailing newline produced by HTML formatting inside <pre>.
      const code = rawText.endsWith('\n') ? rawText.slice(0, -1) : rawText;
      const language = extractCodeLanguage(node) ?? '';
      const fence = computeSafeFence(code);
      return `\n\n${fence}${language}\n${code}\n${fence}\n\n`;
    },
  });

  service.addRule('preserveInlineCode', {
    filter: (node): boolean => {
      return node.nodeName === 'CODE' && node.parentNode?.nodeName !== 'PRE';
    },
    replacement: (_content, node): string => {
      const code = normalizeLineEndings(node.textContent);
      if (code.length === 0) {
        return '';
      }
      if (!code.includes('`')) {
        return `\`${code}\``;
      }
      const matches = code.match(/`+/g) ?? [];
      let maxRun = 1;
      for (const run of matches) {
        if (run.length > maxRun) {
          maxRun = run.length;
        }
      }
      const delimiter = '`'.repeat(maxRun + 1);
      const needsPadding = code.startsWith('`') || code.endsWith('`');
      return needsPadding ? `${delimiter} ${code} ${delimiter}` : `${delimiter}${code}${delimiter}`;
    },
  });

  return service;
}

/** Convert a detached, explicitly supplied root without reparsing its HTML. */
export function convertHtmlRootToMarkdown(root: HTMLElement): HtmlToMarkdownResult {
  const lossyRiskReasons: string[] = [];
  if (root.querySelector('svg:not(.katex svg), canvas, iframe, video, audio')) {
    lossyRiskReasons.push('HTML contains embedded media or graphics; Markdown may be incomplete.');
  }
  const service = createConfiguredTurndown(lossyRiskReasons);
  return { markdown: normalizeLineEndings(service.turndown(root)), rawHtml: root.innerHTML,
    lossyRiskReasons: Array.from(new Set(lossyRiskReasons)) };
}

/**
 * Converts HTML fragments to Markdown using Turndown + GFM with custom rules that
 * preserve exact code indentation, language tags, math notation, tables, and Unicode.
 */
export function convertHtmlToMarkdown(rawHtml: string): HtmlToMarkdownResult {
  if (typeof DOMParser === 'undefined') {
    throw new HtmlConversionError(
      'DOMParser is not available in the current runtime environment to convert HTML.',
    );
  }

  const normalizedHtml = normalizeLineEndings(rawHtml);
  const lossyRiskReasons: string[] = [];
  const doc = new DOMParser().parseFromString(normalizedHtml, 'text/html');

  // Detect embedded non-text media or complex widgets that cannot be represented losslessly in Markdown.
  if (doc.body.querySelector('svg:not(.katex svg), canvas, iframe, video, audio')) {
    lossyRiskReasons.push(
      'HTML contains embedded media/graphics (svg/canvas/iframe/audio/video); raw HTML retained.',
    );
  }

  const service = createConfiguredTurndown(lossyRiskReasons);
  const markdown = normalizeLineEndings(service.turndown(doc.body));

  return {
    markdown,
    rawHtml,
    lossyRiskReasons: Array.from(new Set(lossyRiskReasons)),
  };
}
