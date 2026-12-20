import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  LibraryBig,
  Plus,
  Search,
  Sparkles,
  Tags as TagsIcon,
  X,
} from 'lucide-react';
import {
  Button,
  EmptyState,
  Input,
  Modal,
  PageLoading,
  Segmented,
  cn,
} from '@/components/ui';
import { CardList } from '@/components/cards/CardList';
import { CardEditor } from '@/components/cards/CardEditor';
import { MarkdownPreview } from '@/components/MarkdownPreview';
import { useLibraryData } from '@/hooks/data';
import { useIsDesktop } from '@/hooks/useMediaQuery';
import { createCard, setCardFavorite, reorderCards } from '@/core/cards';
import { buildSearchDocs, normalizeSearchQuery, searchDocs } from '@/core/search';
import { getTagAndDescendantIds, sortTagsByPath } from '@/core/tags';
import { type CardType } from '@/core/types';
import { toast } from '@/store';

type ViewMode = 'all' | 'favorite' | 'archive';
type SortMode = 'recent' | 'created' | 'manual';

function NewCardDialog({
  open,
  cardTypes,
  onClose,
  onCreated,
}: {
  open: boolean;
  cardTypes: CardType[];
  onClose: () => void;
  onCreated: (cardId: string) => void;
}) {
  const navigate = useNavigate();
  const [creatingTypeId, setCreatingTypeId] = useState<string | null>(null);

  const createFromType = async (typeId: string) => {
    setCreatingTypeId(typeId);
    try {
      const card = await createCard({ cardTypeId: typeId });
      onClose();
      onCreated(card.id);
    } catch (error) {
      toast(error instanceof Error ? error.message : '新建卡片失败，请重试。', 'error');
    } finally {
      setCreatingTypeId(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="新建卡片"
      description="选择一种卡片类型。类型自带的默认标签与字段会自动应用到新卡片。"
      size="md"
      footer={
        <Button variant="secondary" onClick={onClose} disabled={Boolean(creatingTypeId)}>
          取消
        </Button>
      }
    >
      {cardTypes.length === 0 ? (
        <EmptyState
          icon={<TagsIcon size={22} />}
          title="先创建一个卡片类型"
          description="卡片类型决定了卡片的默认标签和自己字段。"
          action={
            <Button onClick={() => navigate('/types')}>
              去创建卡片类型
            </Button>
          }
        />
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {cardTypes.map((type) => (
            <button
              key={type.id}
              type="button"
              disabled={Boolean(creatingTypeId)}
              onClick={() => void createFromType(type.id)}
              className={cn(
                'focus-ring group flex items-start gap-3 rounded-2xl border border-[#e8e2d7] bg-white px-3.5 py-3.5 text-left transition-all hover:border-[#c9c2ff] hover:shadow-[0_8px_24px_rgba(79,70,229,0.08)] disabled:opacity-60',
                creatingTypeId === type.id && 'border-[#b9b2ff] opacity-70',
              )}
            >
              <span
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[21px]"
                style={{ backgroundColor: `${type.color}18` }}
              >
                {type.icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="font-serif text-[16px] font-semibold text-[#263040]">
                    {type.name}
                  </span>
                  {type.allowSubCards ? (
                    <span className="rounded-full bg-[#f1eee7] px-1.5 py-0.5 text-[9.5px] text-[#8b8478]">
                      可加子卡片
                    </span>
                  ) : null}
                </span>
                <span className="mt-1.5 block text-[11.5px] leading-5 text-[#8a8a8a]">
                  {type.defaultFields.length > 0
                    ? `字段：${type.defaultFields.map((field) => field.label).join('、')}`
                    : '自由 Markdown 正文'}
                </span>
                {type.defaultTagIds.length > 0 ? (
                  <span className="mt-1.5 inline-flex items-center gap-1 text-[10.5px] text-[#7d78c9]">
                    <TagsIcon size={10} />
                    含 {type.defaultTagIds.length} 个默认标签
                  </span>
                ) : null}
              </span>
              <Plus
                size={17}
                className="mt-1 shrink-0 text-[#bdb6a8] transition-colors group-hover:text-[#5e58c8]"
              />
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
}

function DetailPlaceholder({
  totalCards,
  totalTags,
  totalTypes,
  onNew,
  onGoAI,
}: {
  totalCards: number;
  totalTags: number;
  totalTypes: number;
  onNew: () => void;
  onGoAI: () => void;
}) {
  return (
    <div className="paper-texture h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl px-8 py-12 lg:px-12 lg:py-16">
        <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#e2dcd0] bg-white/60 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.17em] text-[#8b8171]">
              <Sparkles size={11} className="text-[#6d5ae6]" />
              Local-first knowledge cards
            </div>
            <h1 className="mt-5 font-serif text-[38px] font-semibold leading-[1.24] tracking-[-0.025em] text-[#202a39] lg:text-[46px]">
              把散落的内容，
              <br />
              收进卡片里。
            </h1>
            <p className="mt-5 max-w-lg text-[14.5px] leading-7 text-[#707684]">
              复制来的 AI 回答、课堂笔记、公式与灵感，都可以整理成一张结构清晰的卡片。
              支持 Markdown、LaTeX、子卡片与标签树；数据只保存在这台设备。
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-2.5">
              <Button size="lg" onClick={onNew}>
                <Plus size={17} />
                新建卡片
              </Button>
              <Button size="lg" variant="secondary" onClick={onGoAI}>
                <Sparkles size={16} className="text-[#6d5ae6]" />
                用 AI 整理一段内容
              </Button>
            </div>
            <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-3 text-sm">
              <div>
                <span className="font-serif text-2xl font-semibold text-[#263242]">
                  {totalCards}
                </span>
                <span className="ml-1.5 text-[11.5px] text-[#8d8e8e]">张卡片</span>
              </div>
              <div className="h-7 w-px bg-[#e1dbcf]" />
              <div>
                <span className="font-serif text-2xl font-semibold text-[#263242]">
                  {totalTags}
                </span>
                <span className="ml-1.5 text-[11.5px] text-[#8d8e8e]">个标签</span>
              </div>
              <div className="h-7 w-px bg-[#e1dbcf]" />
              <div>
                <span className="font-serif text-2xl font-semibold text-[#263242]">
                  {totalTypes}
                </span>
                <span className="ml-1.5 text-[11.5px] text-[#8d8e8e]">种类型</span>
              </div>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[390px]">
            <div className="absolute -left-5 top-10 hidden h-44 w-64 rotate-[-7deg] rounded-[26px] border border-[#e5dfd3] bg-[#f2eee6] shadow-[0_24px_50px_rgba(40,35,25,0.08)] lg:block" />
            <div className="absolute -right-4 top-16 hidden h-48 w-60 rotate-[6deg] rounded-[26px] border border-[#e2dccf] bg-[#f9f6ef] shadow-[0_22px_46px_rgba(40,35,25,0.08)] lg:block" />
            <div className="grain-shadow relative rotate-[1.8deg] rounded-[26px] border border-[#e6e0d3] bg-[#fffdf8] p-6 transition-transform duration-300 hover:rotate-0">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eef0ff] px-2.5 py-1 text-[10.5px] font-medium text-[#4f46e5]">
                  <span>📐</span>
                  公式卡
                </span>
                <span className="text-[10px] text-[#a59e91]">示例</span>
              </div>
              <h3 className="mt-4 font-serif text-xl font-semibold text-[#202b3a]">
                洛伦兹力
              </h3>
              <p className="mt-2 text-[12.5px] leading-6 text-[#747b87]">
                运动电荷在电磁场中受到的力：
              </p>
              <div className="mt-3 rounded-2xl border border-[#eee9df] bg-[#fbfaf6] px-3 py-3">
                <MarkdownPreview
                  markdown={
                    '$$\\vec{F}=q(\\vec{E}+\\vec{v}\\times\\vec{B})$$\n\n只考虑磁场时，$\\vec{F}=q\\vec{v}\\times\\vec{B}$。'
                  }
                  className="text-[13px] leading-[1.7]"
                />
              </div>
              <div className="mt-4 flex flex-wrap gap-1.5">
                <span className="tag-chip bg-[#e9f6f2] text-[#0f8076]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#0f9388]" />
                  学习/物理/电磁学
                </span>
              </div>
            </div>
            <div className="absolute -bottom-5 right-1 rounded-2xl border border-[#e2dbcd] bg-white px-4 py-3 shadow-[0_16px_38px_rgba(40,35,25,0.1)]">
              <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#aaa293]">
                一键入库
              </div>
              <div className="mt-1 inline-flex items-center gap-1.5 text-[12px] font-medium text-[#3d4654]">
                <Sparkles size={12} className="text-[#6d5ae6]" />
                AI 整理 · 确认后保存
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CardsPage() {
  const { cardId } = useParams();
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const data = useLibraryData();

  const [query, setQuery] = useState('');
  const [view, setView] = useState<ViewMode>('all');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [typeFilter, setTypeFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [newCardOpen, setNewCardOpen] = useState(false);

  const cards = data?.cards ?? [];
  const cardTypes = data?.cardTypes ?? [];
  const tags = data?.tags ?? [];
  const subCards = data?.subCards ?? [];

  const typeMap = useMemo(() => new Map(cardTypes.map((type) => [type.id, type])), [cardTypes]);
  const tagMap = useMemo(() => new Map(tags.map((tag) => [tag.id, tag])), [tags]);
  const subCardsByCard = useMemo(() => {
    const map = new Map<string, typeof subCards>();
    for (const sub of subCards) {
      const list = map.get(sub.parentCardId) ?? [];
      list.push(sub);
      map.set(sub.parentCardId, list);
    }
    for (const list of map.values()) list.sort((a, b) => a.sortOrder - b.sortOrder);
    return map;
  }, [subCards]);

  const searchDocsList = useMemo(
    () => buildSearchDocs(cards, subCards, tags),
    [cards, subCards, tags],
  );
  const terms = useMemo(() => normalizeSearchQuery(query), [query]);
  const matchIds = useMemo(() => {
    if (terms.length === 0) return null;
    return new Set(searchDocs(searchDocsList, query).map((doc) => doc.cardId));
  }, [searchDocsList, query, terms.length]);

  const tagMatchIds = useMemo(
    () => (tagFilter ? getTagAndDescendantIds(tags, tagFilter) : null),
    [tags, tagFilter],
  );

  const activeCards = useMemo(() => cards.filter((card) => !card.deletedAt), [cards]);
  const counts = useMemo(
    () => ({
      all: activeCards.filter((card) => !card.archivedAt).length,
      favorite: activeCards.filter((card) => !card.archivedAt && card.isFavorite).length,
      archive: activeCards.filter((card) => Boolean(card.archivedAt)).length,
    }),
    [activeCards],
  );

  const filteredCards = useMemo(() => {
    let list = activeCards.filter((card) => {
      if (view === 'favorite') return !card.archivedAt && card.isFavorite;
      if (view === 'archive') return Boolean(card.archivedAt);
      return !card.archivedAt;
    });
    if (typeFilter) list = list.filter((card) => card.cardTypeId === typeFilter);
    if (matchIds) list = list.filter((card) => matchIds.has(card.id));
    if (tagMatchIds) {
      list = list.filter((card) => {
        if (card.tagIds.some((id) => tagMatchIds.has(id))) return true;
        const subs = subCardsByCard.get(card.id) ?? [];
        return subs.some(
          (sub) => sub.tagMode === 'custom' && sub.tagIds.some((id) => tagMatchIds.has(id)),
        );
      });
    }
    const sorted = [...list];
    if (sortMode === 'recent') {
      sorted.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    } else if (sortMode === 'created') {
      sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } else {
      sorted.sort((a, b) => a.sortOrder - b.sortOrder);
    }
    return sorted;
  }, [
    activeCards,
    view,
    typeFilter,
    matchIds,
    tagMatchIds,
    subCardsByCard,
    sortMode,
  ]);

  const canReorder =
    sortMode === 'manual' &&
    view === 'all' &&
    !query.trim() &&
    !typeFilter &&
    !tagFilter;

  const hasFilters =
    Boolean(query.trim()) || Boolean(typeFilter) || Boolean(tagFilter) || view !== 'all';

  const clearFilters = () => {
    setQuery('');
    setTypeFilter('');
    setTagFilter('');
    setView('all');
  };

  const handleToggleFavorite = async (id: string) => {
    const card = cards.find((item) => item.id === id);
    if (!card) return;
    try {
      await setCardFavorite(id, !card.isFavorite);
    } catch (error) {
      toast(error instanceof Error ? error.message : '操作失败，请重试。', 'error');
    }
  };

  const handleReorder = async (ids: string[]) => {
    try {
      await reorderCards(ids);
      toast('卡片顺序已更新', 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : '排序保存失败，请重试。', 'error');
    }
  };

  if (!data) return <PageLoading label="正在打开卡片库…" />;

  const showList = !cardId || isDesktop;
  const showDetail = Boolean(cardId) || isDesktop;
  const sortedFilterTags = sortTagsByPath(tags);

  return (
    <div className="flex h-full min-h-0">
      {showList ? (
        <section
          className={cn(
            'flex min-h-0 w-full shrink-0 flex-col border-r border-[#e9e4da] bg-[#f8f6f1]/70 lg:w-[402px] xl:w-[438px]',
          )}
          aria-label="卡片列表"
        >
          <div className="px-4 pb-3 pt-4 sm:px-5 sm:pt-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h1 className="font-serif text-[26px] font-semibold leading-tight tracking-[-0.02em] text-[#1e2836]">
                  卡片库
                </h1>
                <p className="mt-1 text-[11.5px] text-[#908a7e]">
                  {activeCards.length} 张卡片 · {tags.length} 个标签
                </p>
              </div>
              <Button size="sm" onClick={() => setNewCardOpen(true)} className="mt-0.5">
                <Plus size={14} />
                新建
              </Button>
            </div>

            <div className="relative mt-4">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#9c978b]"
              />
              <Input
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索标题、正文、标签、子卡片…"
                aria-label="搜索卡片"
                className="h-10 rounded-xl border-[#e2dcd0] bg-white/75 py-0 pl-9 pr-9 text-[13px]"
              />
              {query ? (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-lg text-[#9d978b] hover:bg-[#f1ede4] hover:text-[#596270]"
                >
                  <X size={14} />
                </button>
              ) : null}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
              <Segmented<ViewMode>
                options={[
                  { value: 'all', label: '全部' },
                  { value: 'favorite', label: '收藏' },
                  { value: 'archive', label: '归档' },
                ]}
                value={view}
                onChange={setView}
                ariaLabel="卡片视图"
              />
              <select
                value={sortMode}
                onChange={(event) => setSortMode(event.target.value as SortMode)}
                aria-label="排序方式"
                className="h-9 rounded-xl border border-[#e1dbd0] bg-white/80 px-2 text-[11.5px] text-[#59616f] outline-none focus:border-[#b7afff]"
              >
                <option value="recent">最近编辑</option>
                <option value="created">最新创建</option>
                <option value="manual">手动排序</option>
              </select>
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <select
                value={typeFilter}
                onChange={(event) => setTypeFilter(event.target.value)}
                aria-label="按类型筛选"
                className="h-9 min-w-0 rounded-xl border border-[#e1dbd0] bg-white/70 px-2.5 text-[11.5px] text-[#5e6674] outline-none focus:border-[#b7afff]"
              >
                <option value="">全部类型</option>
                {cardTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.icon} {type.name}
                  </option>
                ))}
              </select>
              <select
                value={tagFilter}
                onChange={(event) => setTagFilter(event.target.value)}
                aria-label="按标签筛选"
                className="h-9 min-w-0 rounded-xl border border-[#e1dbd0] bg-white/70 px-2.5 text-[11.5px] text-[#5e6674] outline-none focus:border-[#b7afff]"
              >
                <option value="">全部标签</option>
                {sortedFilterTags.map((tag) => (
                  <option key={tag.id} value={tag.id}>
                    {tag.path}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-3 flex items-center justify-between gap-3 text-[11px] text-[#948d80]">
              <span>
                {hasFilters ? `筛选结果 ${filteredCards.length} 张` : `共 ${filteredCards.length} 张卡片`}
                {view === 'favorite' ? ` · 收藏 ${counts.favorite}` : ''}
                {view === 'archive' ? ` · 归档 ${counts.archive}` : ''}
              </span>
              {hasFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="font-medium text-[#5e58c8] hover:underline"
                >
                  清除筛选
                </button>
              ) : null}
            </div>
          </div>

          <div className="min-h-0 flex-1">
            {filteredCards.length === 0 ? (
              activeCards.length === 0 ? (
                <EmptyState
                  icon={<LibraryBig size={24} />}
                  title="还没有卡片"
                  description="新建一张卡片，或者让 AI 帮你整理第一段内容。"
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button size="sm" onClick={() => setNewCardOpen(true)}>
                        <Plus size={14} />
                        新建卡片
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => navigate('/ai')}>
                        <Sparkles size={14} className="text-[#6d5ae6]" />
                        AI 整理
                      </Button>
                    </div>
                  }
                  className="h-full"
                />
              ) : (
                <EmptyState
                  icon={<Search size={23} />}
                  title="没有找到匹配的卡片"
                  description="换一个关键词，或者清除筛选条件再试试。"
                  action={
                    <Button size="sm" variant="secondary" onClick={clearFilters}>
                      清除筛选
                    </Button>
                  }
                  className="h-full"
                />
              )
            ) : (
              <>
                {sortMode === 'manual' && !canReorder ? (
                  <div className="px-4 pb-1 text-[11px] leading-5 text-[#9a8a6a]">
                    清空搜索和筛选并切到“全部”后，可拖动卡片排序。
                  </div>
                ) : null}
                <CardList
                  cards={filteredCards}
                  typeMap={typeMap}
                  tagMap={tagMap}
                  subCardsByCard={subCardsByCard}
                  selectedCardId={cardId}
                  terms={terms}
                  canReorder={canReorder}
                  onReorder={(ids) => void handleReorder(ids)}
                  onToggleFavorite={(id) => void handleToggleFavorite(id)}
                />
              </>
            )}
          </div>
        </section>
      ) : null}

      {showDetail ? (
        <section className="flex min-h-0 min-w-0 flex-1 flex-col" aria-label="卡片详情">
          {cardId ? (
            <CardEditor key={cardId} cardId={cardId} />
          ) : (
            <DetailPlaceholder
              totalCards={counts.all}
              totalTags={tags.length}
              totalTypes={cardTypes.length}
              onNew={() => setNewCardOpen(true)}
              onGoAI={() => navigate('/ai')}
            />
          )}
        </section>
      ) : null}

      <NewCardDialog
        open={newCardOpen}
        cardTypes={cardTypes}
        onClose={() => setNewCardOpen(false)}
        onCreated={(newId) => navigate(`/cards/${newId}`)}
      />
    </div>
  );
}
