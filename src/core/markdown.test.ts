import { describe, expect, it } from 'vitest';
import { renderMarkdown, renderMath } from './markdown';

describe('Markdown + KaTeX renderer', () => {
  it('renders inline and block formulas with KaTeX', () => {
    const html = renderMarkdown(
      '质能方程 $E=mc^2$ 与积分：\n\n$$\n\\int_0^1 x^2 dx\n$$\n',
    );
    expect(html).toContain('class="katex"');
    expect(html).toContain('katex-display');
    expect(html).not.toContain('$E=mc^2$');
  });

  it('shows an error block with raw source when a formula cannot render', () => {
    const html = renderMarkdown('坏公式：$\\notARealCommand{x}$');
    expect(html).toContain('math-error');
    expect(html).toContain('公式渲染失败');
    expect(html).toContain('\\notARealCommand{x}');
  });

  it('does not parse formulas inside fenced code blocks', () => {
    const html = renderMarkdown('```latex\n$E=mc^2$\n```');
    expect(html).toContain('$E=mc^2$');
    expect(html).not.toContain('class="katex"');
  });

  it('renders GFM tables, task lists, and code highlighting', () => {
    const html = renderMarkdown(
      '| 名称 | 值 |\n| --- | --- |\n| a | 1 |\n\n- [x] 已读\n\n```js\nconst a = 1;\n```',
    );
    expect(html).toContain('<table>');
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('hljs-keyword');
  });

  it('escapes raw HTML by default', () => {
    const html = renderMarkdown('<script>alert(1)</script>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('keeps LaTeX trusted commands disabled in renderMath', () => {
    const html = renderMath('\\href{javascript:alert(1)}{x}', true);
    expect(html).not.toContain('href="javascript');
  });

  it('renders single-line block formulas and inline display style', () => {
    expect(renderMarkdown('$$E=mc^2$$')).toContain('katex-display');
    expect(renderMarkdown('文字中间 $$a^2+b^2=c^2$$ 结束')).toContain('math-block-inline');
  });
});
