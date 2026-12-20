import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Merge,
  Pencil,
  Plus,
  Tags as TagsIcon,
  Trash2,
} from 'lucide-react';
import {
  Button,
  EmptyState,
  FieldLabel,
  IconButton,
  Input,
  Modal,
  PageLoading,
  cn,
} from '@/components/ui';
import { TagChip } from '@/components/TagChip';
import { useCards, useRecentTagIds, useSubCards, useTags } from '@/hooks/data';
import {
  buildTagTree,
  createTag,
  deleteTag,
  getTagAndDescendantIds,
  mergeTags,
  type DeleteTagMode,
  type TagTreeNode,
  updateTag,
} from '@/core/tags';
import { COLOR_PRESETS, type Tag } from '@/core/types';
import { sortTagsByPath } from '@/core/tags';
import { toast } from '@/store';

type TagModal =
  | { type: 'create'; parentId: string | null }
  | { type: 'edit'; tagId: string }
  | { type: 'merge'; tagId: string }
  | { type: 'delete'; tagId: string }
  | null;

function TagFormModal({
  tags,
  tag,
  initialParentId,
  onClose,
  onMerge,
  onDelete,
}: {
  tags: Tag[];
  tag?: Tag;
  initialParentId?: string | null;
  onClose: () => void;
  onMerge?: () => void;
  onDelete?: () => void;
}) {
  const [name, setName] = useState(tag?.name ?? '');
  const [parentId, setParentId] = useState<string | null>(
    tag ? tag.parentId : initialParentId ?? null,
  );
  const [color, setColor] = useState<string | null>(tag?.color ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const excluded = useMemo(
    () => (tag ? getTagAndDescendantIds(tags, tag.id) : new Set<string>()),
    [tags, tag],
  );
  const parentOptions = sortTagsByPath(tags).filter((item) => !excluded.has(item.id));
  const isEditing = Boolean(tag);

  const save = async () => {
    if (!name.trim()) {
      setError('标签名称不能为空。');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (tag) {
        await updateTag(tag.id, { name, parentId, color });
        toast('标签已更新', 'success');
      } else {
        await createTag({ name, parentId, color });
        toast('标签已创建', 'success');
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败，请重试。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={isEditing ? '编辑标签' : initialParentId ? '添加子标签' : '新建标签'}
      description={
        isEditing
          ? '可以改名、移动位置或调整颜色。父标签变化时，所有子标签路径会一并更新。'
          : '完整路径会自动根据父标签生成，例如 学习/数学/线性代数。'
      }
      size="md"
      footer={
        <>
          {isEditing ? (
            <div className="mr-auto flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={onMerge}>
                <Merge size={13} />
                合并…
              </Button>
              <Button variant="ghost" size="sm" className="text-[#be123c]" onClick={onDelete}>
                <Trash2 size={13} />
                删除…
              </Button>
            </div>
          ) : null}
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            取消
          </Button>
          <Button onClick={() => void save()} loading={saving}>
            保存
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? (
          <div className="rounded-xl border border-[#f5cbd3] bg-[#fff5f6] px-3 py-2 text-[12.5px] text-[#9f1239]">
            {error}
          </div>
        ) : null}
        <div>
          <FieldLabel htmlFor="tag-name">标签名称</FieldLabel>
          <Input
            id="tag-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如：线性代数"
            autoFocus
            className="text-sm"
          />
          <p className="mt-1.5 text-[11px] text-[#999286]">
            名称里不能包含 “/”；层级请用父标签设置。
          </p>
        </div>
        <div>
          <FieldLabel htmlFor="tag-parent">父标签</FieldLabel>
          <select
            id="tag-parent"
            value={parentId ?? ''}
            onChange={(event) => setParentId(event.target.value || null)}
            className="form-input text-sm"
          >
            <option value="">作为顶级标签</option>
            {parentOptions.map((item) => (
              <option key={item.id} value={item.id}>
                {item.path}
              </option>
            ))}
          </select>
        </div>
        <div>
          <FieldLabel>颜色</FieldLabel>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-label="使用默认颜色"
              aria-pressed={color === null}
              onClick={() => setColor(null)}
              className={cn(
                'focus-ring flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px]',
                color === null
                  ? 'border-[#b7afff] bg-[#f1efff] text-[#4338ca]'
                  : 'border-[#e2dcd0] bg-white text-[#7d7a72]',
              )}
            >
              <span className="h-2.5 w-2.5 rounded-full bg-[#9ca3af]" />
              默认
            </button>
            {COLOR_PRESETS.map((swatch) => (
              <button
                key={swatch}
                type="button"
                aria-label={`颜色 ${swatch}`}
                aria-pressed={color === swatch}
                onClick={() => setColor(swatch)}
                className={cn(
                  'focus-ring h-7 w-7 rounded-full border-2 transition-transform',
                  color === swatch
                    ? 'scale-110 border-[#1f2937] shadow-[0_0_0_2px_#fff inset]'
                    : 'border-white shadow-[0_0_0_1px_#e2dcd0]',
                )}
                style={{ backgroundColor: swatch }}
              />
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}

function MergeTagModal({
  tags,
  source,
  onClose,
}: {
  tags: Tag[];
  source: Tag;
  onClose: () => void;
}) {
  const excluded = useMemo(
    () => getTagAndDescendantIds(tags, source.id),
    [tags, source.id],
  );
  const targets = sortTagsByPath(tags).filter((tag) => !excluded.has(tag.id));
  const [targetId, setTargetId] = useState(targets[0]?.id ?? '');
  const [merging, setMerging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = targets.find((tag) => tag.id === targetId);

  const merge = async () => {
    if (!targetId) {
      setError('请选择要合并到的目标标签。');
      return;
    }
    setMerging(true);
    setError(null);
    try {
      await mergeTags(source.id, targetId);
      toast(`“${source.path}”已合并到“${target?.path ?? '目标标签'}”`, 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '合并失败，请重试。');
    } finally {
      setMerging(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="合并标签"
      description="卡片、子卡片和卡片类型会改指向目标标签；子标签会移到目标下，同名子标签会递归合并。不会删除卡片。"
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={merging}>
            取消
          </Button>
          <Button onClick={() => void merge()} loading={merging} disabled={targets.length === 0}>
            合并
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? (
          <div className="rounded-xl border border-[#f5cbd3] bg-[#fff5f6] px-3 py-2 text-[12.5px] text-[#9f1239]">
            {error}
          </div>
        ) : null}
        <div className="flex items-center gap-2 rounded-2xl border border-[#e8e2d7] bg-[#fbfaf6] px-3.5 py-3 text-sm">
          <TagChip tag={source} fullPath />
          <span className="text-[#b2ac9f]">→</span>
          <span className="text-[12px] text-[#87857b]">选择目标</span>
        </div>
        {targets.length === 0 ? (
          <div className="text-sm leading-6 text-[#88857d]">没有可合并的其他标签。</div>
        ) : (
          <div>
            <FieldLabel htmlFor="merge-target">合并到</FieldLabel>
            <select
              id="merge-target"
              value={targetId}
              onChange={(event) => setTargetId(event.target.value)}
              className="form-input text-sm"
            >
              {targets.map((tag) => (
                <option key={tag.id} value={tag.id}>
                  {tag.path}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </Modal>
  );
}

function DeleteTagModal({
  tags,
  tag,
  onClose,
}: {
  tags: Tag[];
  tag: Tag;
  onClose: () => void;
}) {
  const descendants = useMemo(() => getTagAndDescendantIds(tags, tag.id), [tags, tag.id]);
  const childCount = Math.max(0, descendants.size - 1);
  const [mode, setMode] = useState<DeleteTagMode>('promote');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setDeleting(true);
    setError(null);
    try {
      await deleteTag(tag.id, childCount > 0 ? mode : 'promote');
      toast('标签已删除，卡片本身不受影响', 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除标签失败，请重试。');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="删除标签"
      description="删除标签只解除卡片、子卡片和卡片类型上的引用，不会删除任何卡片。"
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={deleting}>
            取消
          </Button>
          <Button variant="danger" onClick={() => void remove()} loading={deleting}>
            删除标签
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? (
          <div className="rounded-xl border border-[#f5cbd3] bg-[#fff5f6] px-3 py-2 text-[12.5px] text-[#9f1239]">
            {error}
          </div>
        ) : null}
        <div className="flex items-center gap-2 text-sm">
          即将删除
          <TagChip tag={tag} fullPath />
        </div>
        {childCount > 0 ? (
          <div className="space-y-2.5">
            <div className="text-[12.5px] text-[#6f7682]">
              它有 {childCount} 个后代标签，请选择处理方式：
            </div>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#e6e0d5] bg-white px-3.5 py-3 text-[12.5px] leading-6 text-[#525c6b]">
              <input
                type="radio"
                name="delete-tag-mode"
                checked={mode === 'promote'}
                onChange={() => setMode('promote')}
                className="mt-1 accent-[#4f46e5]"
              />
              <span>
                <span className="font-medium text-[#2e3847]">保留子标签，上移一级</span>
                <span className="mt-0.5 block text-[11.5px] text-[#8a877f]">
                  子标签会移动到当前标签的父级下，路径随之更新。如遇同名标签会提示冲突。
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#e6e0d5] bg-white px-3.5 py-3 text-[12.5px] leading-6 text-[#525c6b]">
              <input
                type="radio"
                name="delete-tag-mode"
                checked={mode === 'cascade'}
                onChange={() => setMode('cascade')}
                className="mt-1 accent-[#be123c]"
              />
              <span>
                <span className="font-medium text-[#2e3847]">删除整个子标签树</span>
                <span className="mt-0.5 block text-[11.5px] text-[#8a877f]">
                  当前标签和全部 {childCount} 个后代标签都会被删除，相关引用一并解除。
                </span>
              </span>
            </label>
          </div>
        ) : (
          <div className="rounded-xl bg-[#f8f6f0] px-3.5 py-3 text-[12px] leading-6 text-[#817d73]">
            这个标签没有子标签，也没有其他需要确认的处理方式。
          </div>
        )}
      </div>
    </Modal>
  );
}

function TagTreeNodeView({
  node,
  depth,
  usage,
  onAddChild,
  onEdit,
}: {
  node: TagTreeNode;
  depth: number;
  usage: Map<string, number>;
  onAddChild: (parentId: string) => void;
  onEdit: (tagId: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const hasChildren = node.children.length > 0;
  const count = usage.get(node.id) ?? 0;
  return (
    <div>
      <div
        className="group flex items-center gap-1 rounded-xl px-1.5 py-1.5 transition-colors hover:bg-white/70"
        style={{ paddingLeft: 4 + depth * 18 }}
      >
        {hasChildren ? (
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-label={open ? '收起子标签' : '展开子标签'}
            className="inline-flex h-7 w-6 shrink-0 items-center justify-center rounded-lg text-[#9f988c] hover:bg-[#efebe2] hover:text-[#566071]"
          >
            {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        ) : (
          <span className="inline-flex h-7 w-6 shrink-0 items-center justify-center">
            <span className="h-1.5 w-1.5 rounded-full bg-[#d0c9bc]" />
          </span>
        )}
        <button
          type="button"
          onClick={() => onEdit(node.id)}
          className="focus-ring flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1 py-0.5 text-left outline-none"
          title={node.path}
        >
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: node.color ?? '#8b93a1' }}
          />
          <span className="truncate text-[13.5px] font-medium text-[#344052]">{node.name}</span>
          {depth === 0 && node.path !== node.name ? (
            <span className="hidden truncate text-[10.5px] text-[#b0aa9e] sm:inline">{node.path}</span>
          ) : null}
          <span className="ml-auto inline-flex shrink-0 items-center rounded-full bg-[#f0ede5] px-1.5 py-0.5 text-[10px] tabular-nums text-[#8c8477]">
            {count}
          </span>
        </button>
        <IconButton
          label="添加子标签"
          size="sm"
          onClick={() => onAddChild(node.id)}
          className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100"
        >
          <Plus size={14} />
        </IconButton>
        <IconButton
          label="编辑标签"
          size="sm"
          onClick={() => onEdit(node.id)}
          className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100"
        >
          <Pencil size={13} />
        </IconButton>
      </div>
      {hasChildren && open ? (
        <div className="ml-[17px] border-l border-[#e9e3d8] pl-1">
          {node.children.map((child) => (
            <TagTreeNodeView
              key={child.id}
              node={child}
              depth={depth + 1}
              usage={usage}
              onAddChild={onAddChild}
              onEdit={onEdit}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function TagsPage() {
  const tags = useTags();
  const cards = useCards();
  const subCards = useSubCards();
  const recentIds = useRecentTagIds(10);
  const [modal, setModal] = useState<TagModal>(null);

  const tree = useMemo(() => (tags ? buildTagTree(tags) : []), [tags]);
  const usage = useMemo(() => {
    const map = new Map<string, number>();
    if (!cards || !subCards) return map;
    const add = (id: string) => map.set(id, (map.get(id) ?? 0) + 1);
    for (const card of cards) {
      if (card.deletedAt) continue;
      for (const id of card.tagIds) add(id);
    }
    const activeCards = new Set(cards.filter((card) => !card.deletedAt).map((card) => card.id));
    for (const sub of subCards) {
      if (!activeCards.has(sub.parentCardId)) continue;
      if (sub.tagMode !== 'custom') continue;
      for (const id of sub.tagIds) add(id);
    }
    return map;
  }, [cards, subCards]);

  if (!tags || !cards || !subCards) return <PageLoading label="正在读取标签…" />;

  const tagById = new Map(tags.map((tag) => [tag.id, tag]));
  const recentTags = recentIds.map((id) => tagById.get(id)).filter((tag): tag is Tag => Boolean(tag));
  const editingTag = modal?.type === 'edit' || modal?.type === 'merge' || modal?.type === 'delete'
    ? tagById.get(modal.tagId)
    : undefined;

  return (
    <div className="paper-texture h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl px-4 py-6 pb-16 sm:px-7 lg:px-10 lg:py-9">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#e2dcd0] bg-white/60 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#898070]">
              <TagsIcon size={12} />
              标签树
            </div>
            <h1 className="mt-3 font-serif text-[30px] font-semibold tracking-[-0.02em] text-[#1f2938]">
              标签
            </h1>
            <p className="mt-1.5 max-w-xl text-[13px] leading-6 text-[#7b8290]">
              用层级路径组织知识。拖动路径、合并或移动标签时，卡片内容不会丢失；一张卡片可以绑定多个标签。
            </p>
          </div>
          <Button size="sm" onClick={() => setModal({ type: 'create', parentId: null })}>
            <Plus size={14} />
            新建标签
          </Button>
        </div>

        {recentTags.length > 0 ? (
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <span className="text-[10.5px] font-medium uppercase tracking-[0.12em] text-[#9d9689]">
              最近使用
            </span>
            {recentTags.map((tag) => (
              <button
                key={tag.id}
                type="button"
                onClick={() => setModal({ type: 'edit', tagId: tag.id })}
                className="focus-ring rounded-full"
                title={`编辑 ${tag.path}`}
              >
                <TagChip tag={tag} fullPath />
              </button>
            ))}
          </div>
        ) : null}

        <div className="mt-5 rounded-[24px] border border-[#e7e1d6] bg-[#fffdf9] p-3 shadow-[0_16px_42px_rgba(40,35,25,0.045)] sm:p-4">
          {tree.length === 0 ? (
            <EmptyState
              icon={<TagsIcon size={23} />}
              title="还没有标签"
              description="创建第一个标签，然后用 “学习 / 数学 / 线性代数” 这样的路径搭出层级。"
              action={
                <Button size="sm" onClick={() => setModal({ type: 'create', parentId: null })}>
                  <Plus size={14} />
                  新建标签
                </Button>
              }
            />
          ) : (
            <div className="space-y-0.5">
              {tree.map((node) => (
                <TagTreeNodeView
                  key={node.id}
                  node={node}
                  depth={0}
                  usage={usage}
                  onAddChild={(parentId) => setModal({ type: 'create', parentId })}
                  onEdit={(tagId) => setModal({ type: 'edit', tagId })}
                />
              ))}
            </div>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9a9386]">
          <span>共 {tags.length} 个标签 · 数字表示绑定在卡片或独立子卡片上的次数</span>
          <span>标签自动补全在卡片、类型与 AI 设置中使用“最近使用”排序</span>
        </div>
      </div>

      {modal?.type === 'create' ? (
        <TagFormModal
          key={`create-${modal.parentId ?? 'root'}`}
          tags={tags}
          initialParentId={modal.parentId}
          onClose={() => setModal(null)}
        />
      ) : null}
      {modal?.type === 'edit' && editingTag ? (
        <TagFormModal
          key={`edit-${editingTag.id}-${editingTag.updatedAt}`}
          tags={tags}
          tag={editingTag}
          onClose={() => setModal(null)}
          onMerge={() => setModal({ type: 'merge', tagId: editingTag.id })}
          onDelete={() => setModal({ type: 'delete', tagId: editingTag.id })}
        />
      ) : null}
      {modal?.type === 'merge' && editingTag ? (
        <MergeTagModal
          tags={tags}
          source={editingTag}
          onClose={() => setModal(null)}
        />
      ) : null}
      {modal?.type === 'delete' && editingTag ? (
        <DeleteTagModal
          tags={tags}
          tag={editingTag}
          onClose={() => setModal(null)}
        />
      ) : null}
    </div>
  );
}
