import { useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ChevronDown,
  ChevronRight,
  Eye,
  GripVertical,
  Lock,
  PenLine,
  Trash2,
  Unlock,
} from 'lucide-react';
import { AutoTextarea, IconButton, cn } from '@/components/ui';
import { TagChip } from '@/components/TagChip';
import { TagSelector } from '@/components/TagSelector';
import { MarkdownPreview } from '@/components/MarkdownPreview';
import { type SubCard, type Tag } from '@/core/types';
import { nowIso } from '@/core/utils';

export function SubCardEditor({
  subCard,
  index,
  parentTags,
  tags,
  recentTagIds,
  collapsed,
  onToggleCollapse,
  onChange,
  onDelete,
}: {
  subCard: SubCard;
  index: number;
  parentTags: Tag[];
  tags: Tag[];
  recentTagIds: string[];
  collapsed: boolean;
  onToggleCollapse: () => void;
  onChange: (patch: Partial<SubCard>) => void;
  onDelete: () => void;
}) {
  const [preview, setPreview] = useState(false);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: subCard.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-testid="subcard-editor"
      className={cn(
        'rounded-2xl border border-[#e8e2d7] bg-[#fffdf9] shadow-[0_1px_2px_rgba(30,35,45,0.025)] transition-shadow',
        isDragging && 'relative z-20 shadow-[0_18px_42px_rgba(30,35,45,0.16)]',
      )}
    >
      <div className="flex items-start gap-1.5 px-2 py-2.5 sm:gap-2 sm:px-3">
        <IconButton
          ref={setActivatorNodeRef}
          label="拖动子卡片排序"
          size="sm"
          {...attributes}
          {...listeners}
          className="mt-1.5 shrink-0 cursor-grab touch-none text-[#b1aa9d] hover:text-[#5e58c8] active:cursor-grabbing"
        >
          <GripVertical size={15} />
        </IconButton>
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? '展开子卡片' : '收起子卡片'}
          aria-expanded={!collapsed}
          className="focus-ring mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#9b9589] hover:bg-[#f3efe7] hover:text-[#566071]"
        >
          {collapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
        </button>
        <div className="min-w-0 flex-1">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.13em] text-[#a29b8e]">
            补充 {String(index + 1).padStart(2, '0')}
          </div>
          <input
            type="text"
            value={subCard.title}
            onChange={(event) => onChange({ title: event.target.value, updatedAt: nowIso() })}
            placeholder="子卡片标题"
            aria-label="子卡片标题"
            className="focus-ring w-full rounded-lg border-0 bg-transparent px-1 py-0.5 font-serif text-[16px] font-semibold text-[#273143] outline-none placeholder:font-sans placeholder:text-[13px] placeholder:font-normal placeholder:text-[#aba497]"
          />
        </div>
        <IconButton
          label="删除子卡片"
          variant="danger"
          size="sm"
          onClick={onDelete}
          className="mt-1 shrink-0"
        >
          <Trash2 size={14} />
        </IconButton>
      </div>

      {!collapsed ? (
        <div className="border-t border-[#f0ebe1] px-3 pb-4 pt-3.5 sm:pl-11 sm:pr-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#9a9387]">补充内容</span>
            <button
              type="button"
              onClick={() => setPreview((value) => !value)}
              className="focus-ring inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11.5px] font-medium text-[#5e58cc] hover:bg-[#f2f0ff]"
            >
              {preview ? <PenLine size={12} /> : <Eye size={12} />}
              {preview ? '编辑' : '预览'}
            </button>
          </div>
          {preview ? (
            <div className="min-h-[80px] rounded-xl border border-[#e9e3d8] bg-white px-4 py-3">
              <MarkdownPreview
                markdown={subCard.markdown}
                emptyText="还没有补充内容。"
                className="text-[13.5px] leading-[1.7]"
              />
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-[#e4ded3] bg-white transition-colors focus-within:border-[#b7afff] focus-within:ring-2 focus-within:ring-[#4f46e5]/10">
              <AutoTextarea
                value={subCard.markdown}
                onChange={(event) => onChange({ markdown: event.target.value, updatedAt: nowIso() })}
                aria-label="子卡片 Markdown 内容"
                placeholder="补充说明、例子、推导或引用…支持 Markdown 与 LaTeX 公式"
                spellCheck={false}
                className="markdown-textarea"
                style={{ minHeight: 104, fontSize: '13.5px', lineHeight: 1.72 }}
              />
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-start gap-2">
            <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#918a7d]">
              {subCard.tagMode === 'inherit' ? <Lock size={11} /> : <Unlock size={11} />}
              标签
            </span>
            <div className="min-w-0 flex-1">
              {subCard.tagMode === 'inherit' ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {parentTags.length > 0 ? (
                    parentTags.map((tag) => <TagChip key={tag.id} tag={tag} muted fullPath />)
                  ) : (
                    <span className="text-[12px] text-[#a39c8f]">继承父卡片标签（当前父卡片没有标签）</span>
                  )}
                  <span className="text-[11px] text-[#a39c8f]">· 继承自父卡片</span>
                </div>
              ) : (
                <TagSelector
                  tags={tags}
                  selectedIds={subCard.tagIds}
                  onChange={(ids) => onChange({ tagIds: ids, updatedAt: nowIso() })}
                  recentTagIds={recentTagIds}
                  placeholder="选择独立标签"
                />
              )}
              <button
                type="button"
                onClick={() =>
                  onChange(
                    subCard.tagMode === 'inherit'
                      ? {
                          tagMode: 'custom',
                          tagIds: parentTags.map((tag) => tag.id),
                          updatedAt: nowIso(),
                        }
                      : { tagMode: 'inherit', tagIds: [], updatedAt: nowIso() },
                  )
                }
                className="mt-1.5 text-[11px] font-medium text-[#625ccb] underline decoration-[#bdb7ff] underline-offset-[3px] hover:text-[#4338ca]"
              >
                {subCard.tagMode === 'inherit' ? '改为独立标签' : '恢复继承父卡片标签'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
