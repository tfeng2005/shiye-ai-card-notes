import { Eye, PenLine } from 'lucide-react';
import { AutoTextarea, cn } from '@/components/ui';
import { MarkdownPreview } from './MarkdownPreview';

export type MarkdownView = 'edit' | 'split' | 'preview';

export function MarkdownWorkspace({
  value,
  onChange,
  view,
  placeholder = '支持 Markdown 与 LaTeX。\n\n例如：行内公式 $E=mc^2$，块级公式：\n$$\n\\int_0^1 x^2 dx\n$$',
  minHeight = 280,
  className,
  textareaAriaLabel = 'Markdown 正文',
}: {
  value: string;
  onChange: (value: string) => void;
  view: MarkdownView;
  placeholder?: string;
  minHeight?: number;
  className?: string;
  textareaAriaLabel?: string;
}) {
  const showEditor = view === 'edit' || view === 'split';
  const showPreview = view === 'preview' || view === 'split';
  return (
    <div
      className={cn(
        'grid gap-3',
        view === 'split' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1',
        className,
      )}
    >
      {showEditor ? (
        <div className="overflow-hidden rounded-2xl border border-[#e2dcd0] bg-white shadow-[0_1px_2px_rgba(30,35,45,0.03)] transition-colors focus-within:border-[#b9b2ff] focus-within:ring-2 focus-within:ring-[#4f46e5]/10">
          {view === 'split' ? (
            <div className="flex items-center gap-1.5 border-b border-[#efeae0] px-4 py-2 text-[11px] font-medium uppercase tracking-[0.12em] text-[#999286]">
              <PenLine size={13} />
              Markdown 原文
            </div>
          ) : null}
          <AutoTextarea
            aria-label={textareaAriaLabel}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder={placeholder}
            spellCheck={false}
            style={{ minHeight }}
            className="markdown-textarea"
          />
        </div>
      ) : null}

      {showPreview ? (
        <div className="min-h-[220px] rounded-2xl border border-[#e8e3d9] bg-[#fffefb] px-5 py-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] sm:px-6">
          {view === 'split' ? (
            <div className="mb-3 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-[#999286]">
              <Eye size={13} />
              预览
            </div>
          ) : null}
          <MarkdownPreview markdown={value} emptyText="预览会显示在这里。" />
        </div>
      ) : null}
    </div>
  );
}
