import { useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ChevronDown,
  ChevronRight,
  GripVertical,
  MessageSquareText,
  Sparkles,
  Star,
} from 'lucide-react';
import { IconButton, cn } from '@/components/ui';
import { TagChip } from '@/components/TagChip';
import { TypeBadge } from '@/components/TypeBadge';
import { MarkdownPreview } from '@/components/MarkdownPreview';
import { type Card, type CardType, type SubCard, type Tag } from '@/core/types';
import {
  fallbackCardTitle,
  formatDateShort,
  stripMarkdown,
} from '@/core/utils';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function HighlightedText({
  text,
  terms,
}: {
  text: string;
  terms: string[];
}) {
  if (!text) return null;
  if (terms.length === 0) return <>{text}</>;
  const sorted = [...terms].sort((a, b) => b.length - a.length);
  const pattern = new RegExp(`(${sorted.map(escapeRegExp).join('|')})`, 'gi');
  const parts = text.split(pattern);
  const lowerTerms = new Set(terms.map((term) => term.toLocaleLowerCase()));
  return (
    <>
      {parts.map((part, index) =>
        lowerTerms.has(part.toLocaleLowerCase()) ? (
          <mark
            key={`${part}-${index}`}
            className="rounded-[3px] bg-[#fff0a8] px-0.5 text-inherit"
          >
            {part}
          </mark>
        ) : (
          <span key={`${part}-${index}`}>{part}</span>
        ),
      )}
    </>
  );
}

function SourceMark({ card }: { card: Card }) {
  if (card.source.kind !== 'ai') return null;
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#6d5ae6]">
      <Sparkles size={10} />
      AI
    </span>
  );
}

function CardRow({
  card,
  type,
  tags,
  subCards,
  expanded,
  onToggleExpand,
  terms,
  selected,
  onToggleFavorite,
  dragHandle,
}: {
  card: Card;
  type?: CardType;
  tags: Tag[];
  subCards: SubCard[];
  expanded: boolean;
  onToggleExpand: () => void;
  terms: string[];
  selected: boolean;
  onToggleFavorite: () => void;
  dragHandle?: ReactNode;
}) {
  const title = fallbackCardTitle(card.title, card.markdown);
  const excerpt = stripMarkdown(card.markdown, 170);
  const shownTags = tags.slice(0, 3);
  const hiddenCount = tags.length - shownTags.length;

  return (
    <div
      data-testid="card-row"
      className={cn(
        'group relative rounded-2xl border bg-[#fffdf9] shadow-[0_1px_2px_rgba(30,35,45,0.025)] transition-all duration-150',
        selected
          ? 'border-[#b8b1ff] shadow-[0_10px_30px_rgba(79,70,229,0.1)] ring-2 ring-[#4f46e5]/[0.06]'
          : 'border-[#ebe6dc] hover:border-[#d8d2c6] hover:shadow-[0_8px_24px_rgba(30,35,45,0.06)]',
      )}
    >
      <div className="flex items-start gap-1.5 p-3 sm:gap-2">
        {dragHandle}
        <button
          type="button"
          onClick={onToggleExpand}
          aria-label={expanded ? '收起卡片预览' : '展开卡片预览'}
          aria-expanded={expanded}
          title={expanded ? '收起预览' : '展开预览'}
          className="focus-ring mt-0.5 inline-flex h-7 w-6 shrink-0 items-center justify-center rounded-lg text-[#9c968b] transition-colors hover:bg-[#f3efe7] hover:text-[#5c6677]"
        >
          {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
        </button>

        <Link
          to={`/cards/${card.id}`}
          className="focus-ring min-w-0 flex-1 rounded-lg outline-none"
          aria-current={selected ? 'page' : undefined}
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {type ? <TypeBadge type={type} compact /> : null}
            <span className="text-[10.5px] tabular-nums text-[#999387]">
              {formatDateShort(card.updatedAt)}
            </span>
            <SourceMark card={card} />
            {card.archivedAt ? (
              <span className="rounded-full bg-[#f2eee5] px-2 py-0.5 text-[10px] text-[#8a8172]">
                已归档
              </span>
            ) : null}
          </div>
          <h3 className="mt-2 font-serif text-[17px] font-semibold leading-snug tracking-[-0.005em] text-[#1e2836]">
            <HighlightedText text={title} terms={terms} />
          </h3>
          <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-[1.65] text-[#747b87]">
            {excerpt ? <HighlightedText text={excerpt} terms={terms} /> : '还没有正文'}
          </p>
          {tags.length > 0 ? (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {shownTags.map((tag) => (
                <TagChip key={tag.id} tag={tag} />
              ))}
              {hiddenCount > 0 ? (
                <span className="tag-chip bg-[#f2eee5] text-[#7f786c]">+{hiddenCount}</span>
              ) : null}
            </div>
          ) : null}
          <div className="mt-2.5 flex items-center gap-3 text-[10.5px] text-[#9b958a]">
            {subCards.length > 0 ? (
              <span className="inline-flex items-center gap-1">
                <MessageSquareText size={11} />
                {subCards.length} 张子卡片
              </span>
            ) : null}
            {card.markdown.trim() ? (
              <span>{card.markdown.trim().length.toLocaleString('zh-CN')} 字</span>
            ) : null}
          </div>
        </Link>

        <IconButton
          label={card.isFavorite ? '取消收藏' : '收藏卡片'}
          size="sm"
          aria-pressed={card.isFavorite}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onToggleFavorite();
          }}
          className={cn(
            'mt-0.5 shrink-0',
            card.isFavorite ? 'text-[#c68a12]' : 'text-[#b0aa9e]',
          )}
        >
          <Star size={15} fill={card.isFavorite ? 'currentColor' : 'none'} />
        </IconButton>
      </div>

      {expanded ? (
        <div className="border-t border-[#f0ebe1] px-4 pb-4 pt-3 sm:ml-8">
          <div className="rounded-xl bg-[#fbfaf6] px-3.5 py-3">
            <MarkdownPreview
              markdown={card.markdown}
              emptyText={subCards.length > 0 ? '正文为空，查看下方子卡片。' : '这张卡片还没有正文。'}
              className="text-[13.5px] leading-[1.7]"
            />
          </div>
          {subCards.length > 0 ? (
            <div className="mt-3">
              <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#a0988b]">
                子卡片 · {subCards.length}
              </div>
              <div className="space-y-1.5">
                {subCards.slice(0, 4).map((sub, index) => (
                  <div
                    key={sub.id}
                    className="flex items-start gap-2 rounded-lg border border-[#f0ebe1] bg-white/70 px-2.5 py-2 text-[12px] text-[#58616e]"
                  >
                    <span className="mt-0.5 text-[10px] tabular-nums text-[#b0a99c]">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-[#374252]">
                        {sub.title || `补充 ${index + 1}`}
                      </span>
                      <span className="mt-0.5 block line-clamp-1 text-[11px] text-[#8c8f96]">
                        {stripMarkdown(sub.markdown, 70) || '暂无内容'}
                      </span>
                    </span>
                  </div>
                ))}
                {subCards.length > 4 ? (
                  <div className="text-center text-[11px] text-[#a39c90]">
                    还有 {subCards.length - 4} 张子卡片，点开卡片查看全部
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

interface CardListProps {
  cards: Card[];
  typeMap: Map<string, CardType>;
  tagMap: Map<string, Tag>;
  subCardsByCard: Map<string, SubCard[]>;
  selectedCardId?: string;
  terms: string[];
  canReorder: boolean;
  onReorder: (ids: string[]) => void;
  onToggleFavorite: (cardId: string) => void;
}

function VirtualCardList({
  cards,
  renderRow,
}: {
  cards: Card[];
  renderRow: (card: Card) => ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: cards.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 148,
    overscan: 6,
    getItemKey: (index) => cards[index]?.id ?? index,
  });

  return (
    <div ref={scrollRef} className="h-full overflow-y-auto pb-4 pt-1" data-testid="virtual-card-list">
      <div className="relative w-full" style={{ height: `${virtualizer.getTotalSize()}px` }}>
        {virtualizer.getVirtualItems().map((item) => {
          const card = cards[item.index];
          if (!card) return null;
          return (
            <div
              key={card.id}
              data-index={item.index}
              ref={virtualizer.measureElement}
              className="absolute left-0 top-0 w-full px-2.5 pb-2"
              style={{ transform: `translateY(${item.start}px)` }}
            >
              {renderRow(card)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SortableCardItem({
  card,
  children,
}: {
  card: Card;
  children: (dragHandle: ReactNode) => ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: card.id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn('px-2.5 pb-2', isDragging && 'relative z-20 opacity-80')}
    >
      {children(
        <IconButton
          ref={setActivatorNodeRef}
          label="拖动排序"
          size="sm"
          {...attributes}
          {...listeners}
          className="mt-0.5 shrink-0 cursor-grab touch-none text-[#aaa497] hover:text-[#5f58c8] active:cursor-grabbing"
        >
          <GripVertical size={15} />
        </IconButton>,
      )}
    </div>
  );
}

export function CardList({
  cards,
  typeMap,
  tagMap,
  subCardsByCard,
  selectedCardId,
  terms,
  canReorder,
  onReorder,
  onToggleFavorite,
}: CardListProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const toggleExpanded = (cardId: string) => {
    setExpandedIds((previous) => {
      const next = new Set(previous);
      if (next.has(cardId)) next.delete(cardId);
      else next.add(cardId);
      return next;
    });
  };

  const rowFor = (card: Card, dragHandle?: ReactNode): ReactNode => {
    const tags = card.tagIds
      .map((id) => tagMap.get(id))
      .filter((tag): tag is Tag => Boolean(tag));
    return (
      <CardRow
        key={card.id}
        card={card}
        type={typeMap.get(card.cardTypeId)}
        tags={tags}
        subCards={subCardsByCard.get(card.id) ?? []}
        expanded={expandedIds.has(card.id)}
        onToggleExpand={() => toggleExpanded(card.id)}
        terms={terms}
        selected={selectedCardId === card.id}
        onToggleFavorite={() => onToggleFavorite(card.id)}
        dragHandle={dragHandle}
      />
    );
  };

  if (canReorder) {
    const handleDragEnd = (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const ids = cards.map((card) => card.id);
      const oldIndex = ids.indexOf(String(active.id));
      const newIndex = ids.indexOf(String(over.id));
      if (oldIndex < 0 || newIndex < 0) return;
      onReorder(arrayMove(ids, oldIndex, newIndex));
    };
    return (
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <div ref={scrollRef} className="h-full overflow-y-auto pb-4 pt-1">
          <div className="mb-2 px-4 text-[11px] leading-5 text-[#989184]">
            拖动左侧手柄调整卡片顺序
          </div>
          <SortableContext
            items={cards.map((card) => card.id)}
            strategy={verticalListSortingStrategy}
          >
            {cards.map((card) => (
              <SortableCardItem key={card.id} card={card}>
                {(dragHandle) => rowFor(card, dragHandle)}
              </SortableCardItem>
            ))}
          </SortableContext>
        </div>
      </DndContext>
    );
  }

  return <VirtualCardList cards={cards} renderRow={(card) => rowFor(card)} />;
}
