import { useMemo } from 'react';
import { cn } from '@/components/ui';
import { renderMarkdown } from '@/core/markdown';

export function MarkdownPreview({
  markdown,
  className,
  emptyText = '还没有内容，开始写点什么吧。',
}: {
  markdown: string;
  className?: string;
  emptyText?: string;
}) {
  const html = useMemo(() => renderMarkdown(markdown), [markdown]);
  if (!markdown.trim()) {
    return (
      <div
        className={cn(
          'rounded-xl border border-dashed border-[#ded8cc] bg-[#fcfbf8] px-5 py-8 text-center text-sm leading-7 text-[#9c978c]',
          className,
        )}
      >
        {emptyText}
      </div>
    );
  }
  return (
    <div
      className={cn('prose-note', className)}
      // 原始 HTML 已在 markdown-it 中关闭；KaTeX 公式错误也会降级为转义文本。
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
