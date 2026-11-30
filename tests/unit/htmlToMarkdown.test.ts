import { describe, expect, it } from 'vitest';
import { convertHtmlToMarkdown } from '../../core/normalization/htmlToMarkdown';

describe('HTML to Markdown lossless normalization', () => {
  it('preserves exact code indentation, language labels, and backticks', () => {
    const html = `
      <p>Inspect this function:</p>
      <pre><code class="language-python">def hello():
    if True:
        print("    four spaces &amp; unicode: 日本語")
</code></pre>
    `;

    const result = convertHtmlToMarkdown(html);
    expect(result.rawHtml).toBe(html);
    expect(result.lossyRiskReasons).toEqual([]);
    expect(result.markdown).toContain('```python');
    expect(result.markdown).toContain('    if True:');
    expect(result.markdown).toContain('        print("    four spaces & unicode: 日本語")');
  });

  it('uses longer fences when code contains triple backticks and preserves inline code backticks', () => {
    const html = `
      <p>Use <code>\`a\`</code> inline.</p>
      <pre data-language="markdown"><code>\`\`\`ts
const x = 1;
\`\`\`</code></pre>
    `;

    const result = convertHtmlToMarkdown(html);
    expect(result.markdown).toContain('`` `a` ``');
    expect(result.markdown).toContain('````markdown');
    expect(result.markdown).toContain('```ts\nconst x = 1;\n```');
  });

  it('converts GFM tables, nested lists, and TeX math annotations cleanly', () => {
    const html = `
      <h2>Metrics</h2>
      <ul>
        <li>Parent
          <ul><li>Child</li></ul>
        </li>
      </ul>
      <table>
        <thead><tr><th>Key</th><th>Value</th></tr></thead>
        <tbody><tr><td>α</td><td>100</td></tr></tbody>
      </table>
      <p>Inline <span class="katex"><math><semantics><annotation encoding="application/x-tex">x_1 + y_2</annotation></semantics></math></span> and text $a_b + c_d$.</p>
      <div class="katex-display"><math><semantics><annotation encoding="application/x-tex">\\sum_{i=1}^n i</annotation></semantics></math></div>
    `;

    const result = convertHtmlToMarkdown(html);
    expect(result.markdown).toContain('## Metrics');
    expect(result.markdown).toContain('| Key | Value |');
    expect(result.markdown).toContain('| α | 100 |');
    expect(result.markdown).toContain('$x_1 + y_2$');
    expect(result.markdown).toContain('$a_b + c_d$');
    expect(result.markdown).toContain('$$\n\\sum_{i=1}^n i\n$$');
  });

  it('flags lossy conversion risk when math lacks TeX annotation or contains canvas/svg', () => {
    const html = `
      <p>Rendered formula: <span class="katex"><span>x^2</span></span></p>
      <canvas id="chart"></canvas>
    `;

    const result = convertHtmlToMarkdown(html);
    expect(result.lossyRiskReasons.length).toBeGreaterThanOrEqual(2);
    expect(result.rawHtml).toBe(html);
  });
});
