import MarkdownIt from 'markdown-it';
import taskLists from 'markdown-it-task-lists';
import katex from 'katex';
import hljs from 'highlight.js/lib/common';
import { escapeHtml } from './utils';

interface MarkdownToken {
  type: string;
  content: string;
  markup: string;
  map?: [number, number] | null;
  block?: boolean;
  attrSet?: (name: string, value: string) => void;
}

interface MarkdownRuleState {
  src: string;
  pos: number;
  posMax: number;
  line: number;
  bMarks: number[];
  eMarks: number[];
  tShift: number[];
  sCount: number[];
  blkIndent: number;
  push: (type: string, tag: string, nesting: number) => MarkdownToken;
  pushPending?: () => void;
  md?: unknown;
}

function renderMath(tex: string, displayMode: boolean): string {
  try {
    // trust:false 防止 \href 等读写本地内容；throwOnError 让错误公式降级到可见错误块。
    return katex.renderToString(tex, {
      displayMode,
      throwOnError: true,
      strict: 'ignore',
      trust: false,
      output: 'htmlAndMathml',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '未知错误';
    return `<span class="math-error" role="alert"><span class="math-error-label">公式渲染失败</span><code class="math-error-source">${escapeHtml(
      tex,
    )}</code><span class="math-error-message">${escapeHtml(message)}</span></span>`;
  }
}

function mathInline(state: MarkdownRuleState, silent: boolean): boolean {
  const src = state.src;
  const pos = state.pos;
  const max = state.posMax;
  if (src.charCodeAt(pos) !== 0x24) return false;

  // 同一段落中的 $$...$$：作为块级样式公式处理。
  if (pos + 1 < max && src.charCodeAt(pos + 1) === 0x24) {
    const close = src.indexOf('$$', pos + 2);
    if (close < 0 || close + 2 > max) return false;
    const content = src.slice(pos + 2, close);
    if (!content.trim()) return false;
    if (!silent) {
      const token = state.push('math_inline_display', 'span', 0);
      token.content = content.trim();
      token.markup = '$$';
    }
    state.pos = close + 2;
    return true;
  }

  if (pos + 1 >= max) return false;
  if (/\s/.test(src[pos + 1])) return false;
  for (let end = pos + 1; end < max; end += 1) {
    const ch = src[end];
    if (ch === '\n') break;
    if (ch !== '$') continue;
    let backslashes = 0;
    for (let i = end - 1; i > pos && src[i] === '\\'; i -= 1) backslashes += 1;
    if (backslashes % 2 === 1) continue;
    if (/\s/.test(src[end - 1])) break;
    const after = src[end + 1];
    if (after && /[0-9]/.test(after)) continue;
    const content = src.slice(pos + 1, end);
    if (!content.trim()) break;
    if (!silent) {
      const token = state.push('math_inline', 'span', 0);
      token.content = content.trim();
      token.markup = '$';
    }
    state.pos = end + 1;
    return true;
  }
  return false;
}

function mathBlock(
  state: MarkdownRuleState,
  startLine: number,
  endLine: number,
  silent: boolean,
): boolean {
  if (state.sCount[startLine] - state.blkIndent >= 4) return false;
  const start = state.bMarks[startLine] + state.tShift[startLine];
  const lineEnd = state.eMarks[startLine];
  const firstLine = state.src.slice(start, lineEnd);
  if (!firstLine.startsWith('$$')) return false;

  let contentLines: string[] = [];
  let closeLine = startLine;
  let found = false;
  const rest = firstLine.slice(2);
  const closeOnFirst = rest.indexOf('$$');
  if (closeOnFirst >= 0) {
    if (rest.slice(closeOnFirst + 2).trim() !== '') return false;
    contentLines.push(rest.slice(0, closeOnFirst));
    found = true;
  } else {
    contentLines.push(rest);
    for (let line = startLine + 1; line < endLine; line += 1) {
      const lineStart = state.bMarks[line] + state.tShift[line];
      const lineEndPos = state.eMarks[line];
      const text = state.src.slice(lineStart, lineEndPos);
      const close = text.indexOf('$$');
      if (close >= 0) {
        if (text.slice(close + 2).trim() !== '') return false;
        contentLines.push(text.slice(0, close));
        closeLine = line;
        found = true;
        break;
      }
      contentLines.push(text);
    }
  }
  if (!found) return false;
  const content = contentLines.join('\n').trim();
  if (!content) return false;
  if (silent) return true;
  const token = state.push('math_block', 'div', 0);
  token.block = true;
  token.content = content;
  token.markup = '$$';
  token.map = [startLine, closeLine + 1];
  state.line = closeLine + 1;
  return true;
}

function createMarkdownRenderer() {
  const md = new MarkdownIt({
    html: false,
    linkify: true,
    breaks: true,
    typographer: false,
    highlight(str: string, lang: string): string {
      if (lang && hljs.getLanguage(lang)) {
        try {
          const highlighted = hljs.highlight(str, { language: lang, ignoreIllegals: true }).value;
          return `<pre class="hljs code-block"><code class="language-${escapeHtml(
            lang,
          )}">${highlighted}</code></pre>`;
        } catch {
          // 降级为纯文本代码块。
        }
      }
      return `<pre class="hljs code-block"><code>${escapeHtml(str)}</code></pre>`;
    },
  });

  md.use(taskLists as never, { enabled: false, label: true, labelAfter: true });
  md.block.ruler.before('fence', 'math_block', mathBlock as never, {
    alt: ['paragraph', 'reference', 'blockquote', 'list'],
  });
  md.inline.ruler.after('backticks', 'math_inline', mathInline as never);

  md.renderer.rules.math_inline = (tokens, idx) =>
    renderMath((tokens[idx] as MarkdownToken).content, false);
  md.renderer.rules.math_inline_display = (tokens, idx) =>
    `<span class="math-block-inline">${renderMath(
      (tokens[idx] as MarkdownToken).content,
      true,
    )}</span>`;
  md.renderer.rules.math_block = (tokens, idx) =>
    `<div class="math-block">${renderMath((tokens[idx] as MarkdownToken).content, true)}</div>`;

  md.renderer.rules.link_open = (tokens, idx, options, _env, self) => {
    tokens[idx].attrSet('target', '_blank');
    tokens[idx].attrSet('rel', 'noopener noreferrer nofollow');
    return self.renderToken(tokens, idx, options);
  };

  return md;
}

const md = createMarkdownRenderer();

export function renderMarkdown(markdown: string): string {
  if (!markdown.trim()) return '';
  return md.render(markdown);
}

export function renderMarkdownInline(markdown: string): string {
  if (!markdown.trim()) return '';
  return md.renderInline(markdown);
}

export { renderMath };
