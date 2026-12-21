import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  ChevronDown,
  CircleAlert,
  Clock3,
  CloudOff,
  Copy,
  Loader2,
  Plus,
  RotateCw,
  Star,
  Trash2,
} from 'lucide-react';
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
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import {
  AutoTextarea,
  Button,
  Callout,
  ConfirmDialog,
  FieldLabel,
  IconButton,
  PageLoading,
  Segmented,
  cn,
} from '@/components/ui';
import { MarkdownPreview } from '@/components/MarkdownPreview';
import { MarkdownWorkspace, type MarkdownView } from '@/components/MarkdownWorkspace';
import { TagSelector } from '@/components/TagSelector';
import { SubCardEditor } from './SubCardEditor';
import { db } from '@/core/db';
import {
  deleteCard,
  duplicateCard,
  saveCardWithSubcards,
  setCardArchived,
  setCardFavorite,
  sourceText,
} from '@/core/cards';
import { useCardTypes, useRecentTagIds, useTags } from '@/hooks/data';
import { renderMath } from '@/core/markdown';
import {
  type Card,
  type CardType,
  type FieldDef,
  type SubCard,
  type Tag,
} from '@/core/types';
import {
  formatDateTime,
  newId,
  nowIso,
  uniq,
} from '@/core/utils';
import { toast } from '@/store';

type SaveState = 'saved' | 'pending' | 'saving' | 'error';

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function SaveStatus({ state }: { state: SaveState }) {
  if (state === 'saving') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] text-[#7a8391]">
        <Loader2 size={12} className="animate-spin" />
        <span className="hidden sm:inline">保存中…</span>
      </span>
    );
  }
  if (state === 'pending') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] text-[#8a8477]">
        <Clock3 size={12} />
        <span className="hidden sm:inline">即将保存</span>
      </span>
    );
  }
  if (state === 'error') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#be123c]">
        <CloudOff size={12} />
        <span className="hidden sm:inline">保存失败</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-[#6d8a82]">
      <Check size={12} />
      <span className="hidden sm:inline">已保存</span>
    </span>
  );
}

function FieldControl({
  field,
  value,
  onChange,
}: {
  field: FieldDef;
  value: string;
  onChange: (value: string) => void;
}) {
  if (field.kind === 'select') {
    return (
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="form-input text-sm"
        aria-label={field.label}
      >
        <option value="">请选择</option>
        {(field.options ?? []).map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  }
  if (field.kind === 'text') {
    return (
      <input
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="form-input text-sm"
        placeholder={field.label}
        aria-label={field.label}
      />
    );
  }
  if (field.kind === 'number') {
    return (
      <input
        type="number"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="form-input text-sm"
        placeholder="输入数字"
        aria-label={field.label}
      />
    );
  }
  return (
    <div>
      <AutoTextarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="form-input text-sm"
        style={{ minHeight: field.kind === 'latex' ? 74 : 90 }}
        placeholder={
          field.kind === 'latex' ? '输入 LaTeX，例如 E=mc^2 或 \\frac{a}{b}' : '支持 Markdown'
        }
        aria-label={field.label}
      />
      {value.trim() ? (
        <div className="mt-2 rounded-xl border border-[#ebe5da] bg-[#fcfbf8] px-3 py-2.5">
          {field.kind === 'latex' ? (
            <div
              className="prose-note text-sm"
              dangerouslySetInnerHTML={{ __html: renderMath(value, true) }}
            />
          ) : (
            <MarkdownPreview markdown={value} className="text-[13.5px] leading-[1.7]" />
          )}
        </div>
      ) : null}
    </div>
  );
}

function SectionTitle({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="font-serif text-[17px] font-semibold tracking-[-0.01em] text-[#273142]">
        {children}
      </h2>
      {action}
    </div>
  );
}

export function CardEditor({ cardId }: { cardId: string }) {
  const navigate = useNavigate();
  const cardTypes = useCardTypes();
  const tags = useTags();
  const recentTagIds = useRecentTagIds();

  const [draft, setDraft] = useState<Card | null>(null);
  const [subCards, setSubCards] = useState<SubCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [mdView, setMdView] = useState<MarkdownView>('edit');
  const [collapsedSubs, setCollapsedSubs] = useState<Set<string>>(new Set());
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [duplicating, setDuplicating] = useState(false);

  const draftRef = useRef<Card | null>(null);
  const subCardsRef = useRef<SubCard[]>([]);
  const deletedRef = useRef<string[]>([]);
  const timerRef = useRef<number | null>(null);
  const savingRef = useRef(false);
  const dirtyRef = useRef(false);
  const skipSaveRef = useRef(false);
  const saveNowRef = useRef<() => Promise<boolean>>(async () => false);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const scheduleSave = useCallback(() => {
    clearTimer();
    dirtyRef.current = true;
    setSaveState('pending');
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void saveNowRef.current();
    }, 700);
  }, []);

  const markDirty = useCallback(() => {
    scheduleSave();
  }, [scheduleSave]);

  const loadCard = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setNotFound(false);
    skipSaveRef.current = false;
    dirtyRef.current = false;
    savingRef.current = false;
    deletedRef.current = [];
    clearTimer();
    try {
      const [card, subs] = await Promise.all([
        db.cards.get(cardId),
        db.subCards.where('parentCardId').equals(cardId).sortBy('sortOrder'),
      ]);
      if (!card || card.deletedAt) {
        setDraft(null);
        draftRef.current = null;
        setSubCards([]);
        subCardsRef.current = [];
        setNotFound(true);
        return;
      }
      draftRef.current = card;
      subCardsRef.current = subs;
      // 已有内容的卡片，点开先看预览（渲染后的 Markdown/LaTeX）；空卡片仍从编辑开始
      setMdView(card.markdown && card.markdown.trim() ? 'preview' : 'edit');
      setDraft(card);
      setSubCards(subs);
      setCollapsedSubs(new Set());
      setSaveState('saved');
      setSaveError(null);
    } catch (error) {
      setLoadError(errorMessage(error, '无法读取卡片，请稍后重试。'));
    } finally {
      setLoading(false);
    }
  }, [cardId]);

  useEffect(() => {
    void loadCard();
    return () => {
      clearTimer();
      if (dirtyRef.current && draftRef.current && !skipSaveRef.current) {
        const cardSnapshot: Card = {
          ...draftRef.current,
          fields: { ...draftRef.current.fields },
          tagIds: [...draftRef.current.tagIds],
        };
        const subSnapshot = subCardsRef.current.map((sub) => ({
          ...sub,
          tagIds: [...sub.tagIds],
        }));
        void saveCardWithSubcards(cardSnapshot, subSnapshot, [...deletedRef.current]).catch(
          () => undefined,
        );
      }
    };
  }, [cardId, loadCard]);

  const liveCard = useLiveQuery(() => db.cards.get(cardId), [cardId]);

  useEffect(() => {
    if (!liveCard || !draftRef.current) return;
    const current = draftRef.current;
    if (liveCard.isFavorite === current.isFavorite && liveCard.archivedAt === current.archivedAt) {
      return;
    }
    const next = {
      ...current,
      isFavorite: liveCard.isFavorite,
      archivedAt: liveCard.archivedAt,
    };
    draftRef.current = next;
    setDraft(next);
  }, [liveCard?.isFavorite, liveCard?.archivedAt]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  const saveNow = useCallback(async (): Promise<boolean> => {
    if (!draftRef.current) return false;
    if (savingRef.current) return false;
    clearTimer();
    const cardSnapshot: Card = {
      ...draftRef.current,
      fields: { ...draftRef.current.fields },
      tagIds: [...draftRef.current.tagIds],
    };
    const subSnapshot = subCardsRef.current.map((sub) => ({
      ...sub,
      tagIds: [...sub.tagIds],
    }));
    const deletedSnapshot = [...deletedRef.current];
    dirtyRef.current = false;
    savingRef.current = true;
    setSaveState('saving');
    setSaveError(null);
    try {
      const saved = await saveCardWithSubcards(cardSnapshot, subSnapshot, deletedSnapshot);
      if (!draftRef.current) return true;
      const next = { ...draftRef.current, updatedAt: saved.updatedAt };
      draftRef.current = next;
      setDraft(next);
      deletedRef.current = deletedRef.current.filter((id) => !deletedSnapshot.includes(id));
      savingRef.current = false;
      if (dirtyRef.current) {
        scheduleSave();
      } else {
        setSaveState('saved');
      }
      return true;
    } catch (error) {
      savingRef.current = false;
      dirtyRef.current = true;
      setSaveState('error');
      setSaveError(errorMessage(error, '保存失败，请重试。'));
      return false;
    }
  }, [scheduleSave]);

  saveNowRef.current = saveNow;

  const patchDraft = (patch: Partial<Card>, shouldSave = true) => {
    if (!draftRef.current) return;
    const next = { ...draftRef.current, ...patch };
    draftRef.current = next;
    setDraft(next);
    if (shouldSave) markDirty();
  };

  const replaceSubCards = (next: SubCard[]) => {
    subCardsRef.current = next;
    setSubCards(next);
    markDirty();
  };

  const handleTypeChange = (typeId: string) => {
    if (!draftRef.current || !cardTypes) return;
    const nextType = cardTypes.find((type) => type.id === typeId);
    if (!nextType) return;
    const fields = { ...draftRef.current.fields };
    for (const field of nextType.defaultFields) {
      if (!(field.key in fields)) fields[field.key] = field.defaultValue ?? '';
    }
    patchDraft({ cardTypeId: typeId, fields });
    const current = draftRef.current;
    if (current && current.title.trim() && current.cardTypeId !== typeId) {
      // 类型变更不自动改标题或标签；用户可在卡片里继续编辑。
    }
  };

  const handleFieldChange = (key: string, value: string) => {
    if (!draftRef.current) return;
    patchDraft({ fields: { ...draftRef.current.fields, [key]: value } });
  };

  const toggleFavorite = async () => {
    if (!draftRef.current) return;
    const next = !draftRef.current.isFavorite;
    try {
      await setCardFavorite(cardId, next);
      if (draftRef.current) {
        const updated = { ...draftRef.current, isFavorite: next };
        draftRef.current = updated;
        setDraft(updated);
      }
    } catch (error) {
      toast(errorMessage(error, '操作失败，请重试。'), 'error');
    }
  };

  const toggleArchive = async () => {
    if (!draftRef.current) return;
    const next = !draftRef.current.archivedAt;
    try {
      await setCardArchived(cardId, next);
      if (draftRef.current) {
        const updated = {
          ...draftRef.current,
          archivedAt: next ? new Date().toISOString() : null,
        };
        draftRef.current = updated;
        setDraft(updated);
      }
      toast(next ? '已归档' : '已取消归档', 'success');
    } catch (error) {
      toast(errorMessage(error, '操作失败，请重试。'), 'error');
    }
  };

  const handleDuplicate = async () => {
    setDuplicating(true);
    try {
      const ok = await saveNow();
      if (!ok) {
        toast('当前修改未能保存，请先解决保存问题再复制。', 'error');
        return;
      }
      const copy = await duplicateCard(cardId);
      toast('已复制为新卡片', 'success');
      navigate(`/cards/${copy.id}`);
    } catch (error) {
      toast(errorMessage(error, '复制失败，请重试。'), 'error');
    } finally {
      setDuplicating(false);
    }
  };

  const confirmDelete = async () => {
    setDeleting(true);
    skipSaveRef.current = true;
    dirtyRef.current = false;
    clearTimer();
    try {
      await deleteCard(cardId);
      toast('卡片已移入回收站（MVP 暂不提供恢复入口）', 'success');
      navigate('/cards');
    } catch (error) {
      skipSaveRef.current = false;
      toast(errorMessage(error, '删除失败，请重试。'), 'error');
    } finally {
      setDeleting(false);
      setDeleteOpen(false);
    }
  };

  const addSubCard = () => {
    if (!draftRef.current) return;
    const id = newId();
    const now = nowIso();
    const sub: SubCard = {
      id,
      parentCardId: cardId,
      title: '',
      markdown: '',
      tagMode: 'inherit',
      tagIds: [],
      sortOrder: subCardsRef.current.length * 1024,
      createdAt: now,
      updatedAt: now,
    };
    replaceSubCards([...subCardsRef.current, sub]);
    setCollapsedSubs((previous) => {
      const next = new Set(previous);
      next.delete(id);
      return next;
    });
  };

  const updateSubCard = (subId: string, patch: Partial<SubCard>) => {
    const next = subCardsRef.current.map((sub) =>
      sub.id === subId ? { ...sub, ...patch } : sub,
    );
    replaceSubCards(next);
  };

  const removeSubCard = (subId: string) => {
    deletedRef.current = uniq([...deletedRef.current, subId]);
    replaceSubCards(subCardsRef.current.filter((sub) => sub.id !== subId));
    setCollapsedSubs((previous) => {
      if (!previous.has(subId)) return previous;
      const next = new Set(previous);
      next.delete(subId);
      return next;
    });
  };

  const reorderSubCards = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = subCardsRef.current.findIndex((sub) => sub.id === String(active.id));
    const newIndex = subCardsRef.current.findIndex((sub) => sub.id === String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    replaceSubCards(arrayMove(subCardsRef.current, oldIndex, newIndex));
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  if (loading) return <PageLoading label="正在打开卡片…" />;
  if (loadError) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <Callout tone="danger" className="max-w-md">
          <CircleAlert size={16} className="mt-1 shrink-0" />
          <div>
            <div className="font-medium">读取卡片失败</div>
            <div className="mt-1">{loadError}</div>
            <Button size="sm" variant="secondary" className="mt-3" onClick={() => void loadCard()}>
              重试
            </Button>
          </div>
        </Callout>
      </div>
    );
  }
  if (notFound || !draft) {
    return (
      <div className="flex h-full items-center justify-center px-6 text-center">
        <div>
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#e8e2d7] bg-white text-[#9b9588]">
            <CircleAlert size={22} />
          </div>
          <h2 className="font-serif text-xl font-semibold text-[#283241]">卡片不存在</h2>
          <p className="mt-2 text-sm text-[#7a8290]">它可能已经被删除。</p>
          <Button className="mt-4" variant="secondary" onClick={() => navigate('/cards')}>
            返回卡片库
          </Button>
        </div>
      </div>
    );
  }

  const typeList = cardTypes ?? [];
  const currentType: CardType | undefined =
    typeList.find((type) => type.id === draft.cardTypeId) ?? typeList[0];
  const tagList = tags ?? [];
  const tagById = new Map(tagList.map((tag) => [tag.id, tag]));
  const parentTags = draft.tagIds
    .map((id) => tagById.get(id))
    .filter((tag): tag is Tag => Boolean(tag));
  const canAddSubcards = currentType?.allowSubCards ?? true;
  const allCollapsed = subCards.length > 0 && collapsedSubs.size === subCards.length;

  const mdViewOptions = [
    { value: 'edit' as const, label: '编辑' },
    { value: 'split' as const, label: '分栏' },
    { value: 'preview' as const, label: '预览' },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#fbfaf7]">
      <div className="flex h-14 shrink-0 items-center gap-1 border-b border-[#eae5db] bg-[#fbfaf7]/95 px-2.5 backdrop-blur sm:gap-1.5 sm:px-4">
        <IconButton label="返回卡片库" onClick={() => navigate('/cards')}>
          <ArrowLeft size={18} />
        </IconButton>
        <div className="mr-auto flex min-w-0 items-center gap-2 pl-0.5">
          <SaveStatus state={saveState} />
          {saveState === 'error' && saveError ? (
            <span className="hidden max-w-[220px] truncate text-[11px] text-[#be123c] lg:inline">
              {saveError}
            </span>
          ) : null}
        </div>
        <IconButton
          label={draft.isFavorite ? '取消收藏' : '收藏卡片'}
          onClick={() => void toggleFavorite()}
          aria-pressed={draft.isFavorite}
          className={cn(draft.isFavorite && 'text-[#c68a12]')}
        >
          <Star size={17} fill={draft.isFavorite ? 'currentColor' : 'none'} />
        </IconButton>
        <IconButton
          label={draft.archivedAt ? '取消归档' : '归档卡片'}
          onClick={() => void toggleArchive()}
        >
          {draft.archivedAt ? <ArchiveRestore size={17} /> : <Archive size={17} />}
        </IconButton>
        <IconButton
          label="复制卡片"
          onClick={() => void handleDuplicate()}
          disabled={duplicating}
        >
          <Copy size={16} />
        </IconButton>
        <IconButton label="删除卡片" variant="danger" onClick={() => setDeleteOpen(true)}>
          <Trash2 size={16} />
        </IconButton>
        <Button
          size="sm"
          className="ml-0.5"
          onClick={() => void saveNow()}
          loading={saveState === 'saving'}
        >
          保存
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-4xl px-4 pb-24 pt-5 sm:px-7 sm:pt-7 lg:px-10 lg:pt-9">
          {saveState === 'error' ? (
            <Callout tone="danger" className="mb-5">
              <CloudOff size={16} className="mt-1 shrink-0" />
              <div className="flex-1">
                <div className="font-medium">保存失败</div>
                <div className="mt-0.5">{saveError}</div>
              </div>
              <button
                type="button"
                onClick={() => void saveNow()}
                className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#9f1239] hover:bg-[#fff1f2]"
              >
                <RotateCw size={13} />
                重试
              </button>
            </Callout>
          ) : null}

          <input
            type="text"
            value={draft.title}
            onChange={(event) => patchDraft({ title: event.target.value })}
            placeholder="未命名卡片"
            aria-label="卡片标题"
            className="w-full border-0 bg-transparent p-0 font-serif text-[25px] font-semibold leading-tight tracking-[-0.02em] text-[#1c2635] outline-none placeholder:text-[#b7b0a2] sm:text-[31px]"
          />

          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11.5px] text-[#929085]">
            <span>{sourceText(draft.source)}</span>
            <span className="text-[#c4beb3]">·</span>
            <span>创建于 {formatDateTime(draft.createdAt)}</span>
            <span className="text-[#c4beb3]">·</span>
            <span>更新于 {formatDateTime(draft.updatedAt)}</span>
            {draft.archivedAt ? (
              <span className="rounded-full bg-[#f1ede4] px-2 py-0.5 text-[#847b6d]">已归档</span>
            ) : null}
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)] sm:items-start">
            <div>
              <FieldLabel htmlFor="card-type-select">卡片类型</FieldLabel>
              <select
                id="card-type-select"
                value={draft.cardTypeId}
                onChange={(event) => handleTypeChange(event.target.value)}
                className="form-input h-[42px] py-0 text-sm"
                aria-label="卡片类型"
              >
                {typeList.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.icon} {type.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel>标签</FieldLabel>
              <TagSelector
                tags={tagList}
                selectedIds={draft.tagIds}
                onChange={(ids) => patchDraft({ tagIds: ids })}
                recentTagIds={recentTagIds}
              />
            </div>
          </div>

          {currentType && currentType.defaultFields.length > 0 ? (
            <div className="mt-6 rounded-2xl border border-[#e9e3d8] bg-[#fffdfa] px-4 py-4 sm:px-5">
              <SectionTitle>卡片字段</SectionTitle>
              <div className="grid gap-4 sm:grid-cols-2">
                {currentType.defaultFields.map((field) => (
                  <div key={field.key} className={cn(field.kind === 'markdown' || field.kind === 'latex' ? 'sm:col-span-2' : '')}>
                    <FieldLabel htmlFor={`field-${field.key}`} required={field.required}>
                      {field.label}
                    </FieldLabel>
                    <div id={`field-${field.key}`}>
                      <FieldControl
                        field={field}
                        value={draft.fields[field.key] ?? ''}
                        onChange={(value) => handleFieldChange(field.key, value)}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <section className="mt-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-serif text-[17px] font-semibold tracking-[-0.01em] text-[#273142]">
                正文
              </h2>
              <Segmented
                options={mdViewOptions}
                value={mdView}
                onChange={setMdView}
                ariaLabel="正文视图"
              />
            </div>
            <MarkdownWorkspace
              value={draft.markdown}
              onChange={(markdown) => patchDraft({ markdown })}
              view={mdView}
              textareaAriaLabel="卡片 Markdown 正文"
            />
          </section>

          <section className="mt-8" data-testid="subcards-section">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="font-serif text-[17px] font-semibold tracking-[-0.01em] text-[#273142]">
                  子卡片
                </h2>
                {subCards.length > 0 ? (
                  <span className="rounded-full bg-[#f0ede5] px-2 py-0.5 text-[10.5px] tabular-nums text-[#7e7669]">
                    {subCards.length}
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-1.5">
                {subCards.length > 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedSubs(
                        allCollapsed ? new Set() : new Set(subCards.map((sub) => sub.id)),
                      )
                    }
                    className="focus-ring rounded-lg px-2 py-1 text-[11.5px] font-medium text-[#6e6a61] hover:bg-[#f3efe7]"
                  >
                    {allCollapsed ? '全部展开' : '全部收起'}
                  </button>
                ) : null}
                {canAddSubcards ? (
                  <Button size="sm" variant="secondary" onClick={addSubCard}>
                    <Plus size={14} />
                    添加子卡片
                  </Button>
                ) : null}
              </div>
            </div>

            {subCards.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#dcd5c9] bg-[#fcfbf8] px-5 py-7 text-center">
                <div className="mx-auto mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl border border-[#e9e3d8] bg-white text-[#8f86cc]">
                  <Plus size={17} />
                </div>
                <p className="text-[13px] leading-6 text-[#7f7a70]">
                  {canAddSubcards
                    ? '没有子卡片。可以添加补充说明、例子、推导或引用。'
                    : '当前卡片类型不允许添加子卡片。'}
                </p>
              </div>
            ) : (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={reorderSubCards}
              >
                <SortableContext
                  items={subCards.map((sub) => sub.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-2.5">
                    {subCards.map((sub, index) => (
                      <SubCardEditor
                        key={sub.id}
                        subCard={sub}
                        index={index}
                        parentTags={parentTags}
                        tags={tagList}
                        recentTagIds={recentTagIds}
                        collapsed={collapsedSubs.has(sub.id)}
                        onToggleCollapse={() =>
                          setCollapsedSubs((previous) => {
                            const next = new Set(previous);
                            if (next.has(sub.id)) next.delete(sub.id);
                            else next.add(sub.id);
                            return next;
                          })
                        }
                        onChange={(patch) => updateSubCard(sub.id, patch)}
                        onDelete={() => removeSubCard(sub.id)}
                      />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            )}
            {!canAddSubcards && subCards.length > 0 ? (
              <p className="mt-2 text-[11px] text-[#9c9589]">
                当前卡片类型已关闭新增子卡片，但已有子卡片仍可编辑。
              </p>
            ) : null}
          </section>

          <div className="mt-10 flex items-center justify-center gap-2 text-[11px] text-[#b0a99d]">
            <ChevronDown size={12} />
            修改会自动保存
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        title="删除这张卡片？"
        description={
          <span>
            卡片会进入回收站并立即从卡片库、搜索和导出中隐藏。此 MVP 版本暂不提供恢复入口。
          </span>
        }
        confirmLabel={deleting ? '删除中…' : '删除卡片'}
        danger
        loading={deleting}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
