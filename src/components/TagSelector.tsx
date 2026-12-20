import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, Search, Tag as TagIcon, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Input, cn } from '@/components/ui';
import { sortTagsByPath } from '@/core/tags';
import { type Tag } from '@/core/types';
import { hexToRgba } from '@/core/utils';

function TagOption({
  tag,
  selected,
  onToggle,
}: {
  tag: Tag;
  selected: boolean;
  onToggle: () => void;
}) {
  const color = tag.color ?? '#6b7280';
  return (
    <button
      type="button"
      onClick={onToggle}
      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[13px] text-[#3f4959] transition-colors hover:bg-[#f6f3ec]"
    >
      <span
        className="flex h-4 w-4 shrink-0 items-center justify-center rounded-md border"
        style={{
          borderColor: selected ? color : '#d5cfc2',
          backgroundColor: selected ? hexToRgba(color, 0.16) : '#fff',
        }}
      >
        {selected ? <Check size={11} style={{ color }} strokeWidth={3} /> : null}
      </span>
      <span className="min-w-0 flex-1 truncate">{tag.path}</span>
      {selected ? <span className="text-[10px] text-[#8d8798]">已选</span> : null}
    </button>
  );
}

export function TagSelector({
  tags,
  selectedIds,
  onChange,
  recentTagIds = [],
  placeholder = '选择标签',
  disabled = false,
  className,
}: {
  tags: Tag[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  recentTagIds?: string[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const byId = useMemo(() => new Map(tags.map((tag) => [tag.id, tag])), [tags]);
  const selected = selectedIds.map((id) => byId.get(id)).filter((tag): tag is Tag => Boolean(tag));
  const sorted = useMemo(() => sortTagsByPath(tags), [tags]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // 选择器经常出现在 Modal 里：只关闭下拉层，不关闭外层弹窗。
        event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filtered = sorted.filter((tag) =>
    normalizedQuery ? tag.path.toLocaleLowerCase().includes(normalizedQuery) : true,
  );
  const recent = recentTagIds
    .map((id) => byId.get(id))
    .filter((tag): tag is Tag => Boolean(tag));
  const recentFiltered = normalizedQuery
    ? recent.filter((tag) => tag.path.toLocaleLowerCase().includes(normalizedQuery))
    : recent;
  const recentIds = new Set(recentFiltered.map((tag) => tag.id));
  const restFiltered = filtered.filter((tag) => !recentIds.has(tag.id));

  const toggle = (tagId: string) => {
    if (selectedIds.includes(tagId)) onChange(selectedIds.filter((id) => id !== tagId));
    else onChange([...selectedIds, tagId]);
  };
  const remove = (tagId: string) => onChange(selectedIds.filter((id) => id !== tagId));

  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <div
        className={cn(
          'flex min-h-[42px] flex-wrap items-center gap-1.5 rounded-xl border border-[#dcd6ca] bg-[#fffdfa] px-2 py-1.5 transition-colors',
          open && 'border-[#aaa2ff] bg-white ring-2 ring-[#4f46e5]/10',
          disabled && 'opacity-55',
        )}
      >
        {selected.length === 0 ? (
          <span className="px-1 text-[13px] text-[#a4a094]">{placeholder}</span>
        ) : (
          selected.map((tag) => {
            const color = tag.color ?? '#6b7280';
            return (
              <span
                key={tag.id}
                title={tag.path}
                className="inline-flex max-w-full items-center gap-1 rounded-full px-2 py-1 text-[11.5px] font-medium"
                style={{ backgroundColor: hexToRgba(color, 0.12), color }}
              >
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: color }}
                />
                <span className="max-w-[200px] truncate">{tag.path}</span>
                {!disabled ? (
                  <button
                    type="button"
                    aria-label={`移除标签 ${tag.path}`}
                    onClick={() => remove(tag.id)}
                    className="-mr-0.5 ml-0.5 rounded-full p-0.5 opacity-60 hover:bg-black/[0.06] hover:opacity-100"
                  >
                    <X size={11} />
                  </button>
                ) : null}
              </span>
            );
          })
        )}
        {!disabled ? (
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-label={placeholder}
            className="ml-auto inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-2 text-[12px] font-medium text-[#5e58cc] transition-colors hover:bg-[#f0eeff]"
            aria-haspopup="listbox"
            aria-expanded={open}
          >
            <Plus size={13} />
            标签
            <ChevronDown size={13} className={cn('transition-transform', open && 'rotate-180')} />
          </button>
        ) : null}
      </div>

      {open ? (
        <div className="animate-pop-in absolute left-0 right-0 z-50 mt-2 overflow-hidden rounded-2xl border border-[#e4ded2] bg-[#fffdf9] shadow-[0_18px_48px_rgba(30,35,45,0.16)]">
          <div className="border-b border-[#eee9df] p-2.5">
            <div className="relative">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#9e998c]"
              />
              <Input
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索标签路径…"
                className="h-9 rounded-xl border-[#e6e0d5] bg-[#fbfaf7] py-0 pl-8 text-[13px]"
                aria-label="搜索标签"
              />
            </div>
          </div>
          <div className="max-h-[300px] overflow-y-auto p-1.5">
            {tags.length === 0 ? (
              <div className="px-3 py-6 text-center text-[13px] leading-6 text-[#8b8b8b]">
                还没有标签。
                <Link
                  to="/tags"
                  className="ml-1 font-medium text-[#4f46e5] underline underline-offset-2"
                  onClick={() => setOpen(false)}
                >
                  去标签页创建
                </Link>
              </div>
            ) : filtered.length === 0 ? (
              <div className="px-3 py-6 text-center text-[13px] text-[#8b8b8b]">
                没有匹配“{query}”的标签
              </div>
            ) : (
              <>
                {recentFiltered.length > 0 ? (
                  <div className="mb-1">
                    <div className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#9a9488]">
                      最近使用
                    </div>
                    {recentFiltered.map((tag) => (
                      <TagOption
                        key={`recent-${tag.id}`}
                        tag={tag}
                        selected={selectedIds.includes(tag.id)}
                        onToggle={() => toggle(tag.id)}
                      />
                    ))}
                  </div>
                ) : null}
                {recentFiltered.length > 0 && restFiltered.length > 0 ? (
                  <div className="mx-2.5 my-1 h-px bg-[#f0ece2]" />
                ) : null}
                {restFiltered.length > 0 ? (
                  <div>
                    <div className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#9a9488]">
                      全部标签
                    </div>
                    {restFiltered.map((tag) => (
                      <TagOption
                        key={tag.id}
                        tag={tag}
                        selected={selectedIds.includes(tag.id)}
                        onToggle={() => toggle(tag.id)}
                      />
                    ))}
                  </div>
                ) : null}
              </>
            )}
          </div>
          <div className="flex items-center justify-between border-t border-[#f0ece2] bg-[#fbf9f4] px-3 py-2 text-[11px] text-[#9b958a]">
            <span className="inline-flex items-center gap-1.5">
              <TagIcon size={12} />
              已选 {selected.length} 个标签
            </span>
            <Link
              to="/tags"
              onClick={() => setOpen(false)}
              className="font-medium text-[#5e58cc] hover:underline"
            >
              管理标签
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
