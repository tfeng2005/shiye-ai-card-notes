import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Plus,
  Shapes,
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
  Switch,
  cn,
} from '@/components/ui';
import { TagSelector } from '@/components/TagSelector';
import { TagChip } from '@/components/TagChip';
import { useCards, useCardTypes, useRecentTagIds, useTags } from '@/hooks/data';
import {
  createCardType,
  deleteCardType,
  updateCardType,
} from '@/core/cardTypes';
import {
  COLOR_PRESETS,
  ICON_PRESETS,
  type Card,
  type CardType,
  type FieldDef,
  type FieldKind,
  type Tag,
} from '@/core/types';
import { hexToRgba, newId } from '@/core/utils';
import { toast } from '@/store';

function newFieldKey(existing: FieldDef[]): string {
  // UUIDv7 的时间戳前缀相同，不能截前 8 位，否则同一毫秒内添加多个字段会重复。
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const key = `field_${newId().replace(/-/g, '').slice(-10)}`;
    if (!existing.some((field) => field.key === key)) return key;
  }
  return `field_${Date.now().toString(36)}_${existing.length}`;
}

function TypeFormModal({
  cardType,
  allTags,
  recentTagIds,
  onClose,
  onRequestDelete,
}: {
  cardType?: CardType;
  allTags: Tag[];
  recentTagIds: string[];
  onClose: () => void;
  onRequestDelete: () => void;
}) {
  const [name, setName] = useState(cardType?.name ?? '');
  const [icon, setIcon] = useState(cardType?.icon ?? '📝');
  const [color, setColor] = useState(cardType?.color ?? COLOR_PRESETS[0]);
  const [defaultTagIds, setDefaultTagIds] = useState<string[]>(cardType?.defaultTagIds ?? []);
  const [allowSubCards, setAllowSubCards] = useState(cardType?.allowSubCards ?? true);
  const [fields, setFields] = useState<FieldDef[]>(
    cardType?.defaultFields.map((field) => ({ ...field, options: field.options ? [...field.options] : undefined })) ?? [],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isEditing = Boolean(cardType);

  const updateField = (index: number, patch: Partial<FieldDef>) => {
    setFields((previous) =>
      previous.map((field, fieldIndex) =>
        fieldIndex === index ? { ...field, ...patch } : field,
      ),
    );
  };

  const addField = () => {
    setFields((previous) => [
      ...previous,
      { key: newFieldKey(previous), label: '', kind: 'text', required: false },
    ]);
  };

  const moveField = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= fields.length) return;
    setFields((previous) => {
      const next = [...previous];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const save = async () => {
    if (!name.trim()) {
      setError('卡片类型名称不能为空。');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const input = {
        name,
        icon,
        color,
        defaultFields: fields,
        defaultTagIds,
        allowSubCards,
      };
      if (cardType) await updateCardType(cardType.id, input);
      else await createCardType(input);
      toast(cardType ? '卡片类型已更新' : '卡片类型已创建', 'success');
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
      title={isEditing ? '编辑卡片类型' : '新建卡片类型'}
      description="配置类型的外观、默认字段、默认标签以及是否允许子卡片。默认标签只应用于新建的卡片。"
      size="lg"
      footer={
        <>
          {isEditing ? (
            <Button
              variant="ghost"
              size="sm"
              className="mr-auto text-[#be123c]"
              onClick={onRequestDelete}
            >
              <Trash2 size={13} />
              删除类型…
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            取消
          </Button>
          <Button onClick={() => void save()} loading={saving}>
            {isEditing ? '保存修改' : '创建类型'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {error ? (
          <div className="rounded-xl border border-[#f5cbd3] bg-[#fff5f6] px-3 py-2 text-[12.5px] text-[#9f1239]">
            {error}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,180px)]">
          <div>
            <FieldLabel htmlFor="type-name">名称</FieldLabel>
            <Input
              id="type-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="例如：公式卡"
              autoFocus
              className="text-sm"
            />
          </div>
          <div>
            <FieldLabel>颜色</FieldLabel>
            <div className="flex flex-wrap items-center gap-2 pt-1.5">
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
                      ? 'scale-110 border-[#1f2937] shadow-[0_0_0_2px_#fff_inset]'
                      : 'border-white shadow-[0_0_0_1px_#e2dcd0]',
                  )}
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
          </div>
        </div>

        <div>
          <FieldLabel>图标</FieldLabel>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={icon}
              onChange={(event) => setIcon(event.target.value)}
              aria-label="卡片类型图标"
              className="form-input h-10 w-14 px-0 text-center text-xl"
              maxLength={8}
            />
            {ICON_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                aria-label={`图标 ${preset}`}
                aria-pressed={icon === preset}
                onClick={() => setIcon(preset)}
                className={cn(
                  'focus-ring flex h-9 w-9 items-center justify-center rounded-xl border text-[18px] transition-colors',
                  icon === preset
                    ? 'border-[#b7afff] bg-[#f1efff]'
                    : 'border-[#e3ddd1] bg-white hover:bg-[#fbfaf6]',
                )}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div>
          <FieldLabel hint="新建卡片时自动带上">默认标签</FieldLabel>
          <TagSelector
            tags={allTags}
            selectedIds={defaultTagIds}
            onChange={setDefaultTagIds}
            recentTagIds={recentTagIds}
            placeholder="选择默认标签（可留空）"
          />
        </div>

        <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#e8e2d7] bg-[#fbfaf6] px-3.5 py-3">
          <div>
            <div className="text-[13px] font-medium text-[#364151]">允许子卡片</div>
            <div className="mt-0.5 text-[11.5px] leading-5 text-[#8a857b]">
              为卡片添加补充说明、例子或推导。MVP 只启用一层子卡片。
            </div>
          </div>
          <Switch
            checked={allowSubCards}
            onChange={setAllowSubCards}
            label="允许子卡片"
          />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <FieldLabel>默认字段</FieldLabel>
            <Button size="sm" variant="secondary" onClick={addField}>
              <Plus size={13} />
              添加字段
            </Button>
          </div>
          {fields.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#dcd5c9] bg-[#fcfbf8] px-4 py-5 text-center text-[12px] leading-6 text-[#918b80]">
              还没有默认字段。字段可以用来保存“核心公式”、“适用条件”等结构化信息。
            </div>
          ) : (
            <div className="space-y-2">
              {fields.map((field, index) => (
                <div
                  key={field.key}
                  className="rounded-2xl border border-[#e8e2d7] bg-white px-3 py-3"
                >
                  <div className="flex flex-wrap items-start gap-2">
                    <div className="min-w-[150px] flex-1">
                      <Input
                        value={field.label}
                        onChange={(event) => updateField(index, { label: event.target.value })}
                        placeholder="字段名称，例如：核心公式"
                        aria-label={`字段 ${index + 1} 名称`}
                        className="h-9 py-0 text-[13px]"
                      />
                    </div>
                    <select
                      value={field.kind}
                      onChange={(event) =>
                        updateField(index, { kind: event.target.value as FieldKind })
                      }
                      aria-label={`字段 ${index + 1} 类型`}
                      className="h-9 rounded-xl border border-[#e2dcd0] bg-[#fffdfa] px-2.5 text-[12px] text-[#525d6c] outline-none focus:border-[#b7afff]"
                    >
                      <option value="text">文本</option>
                      <option value="markdown">Markdown</option>
                      <option value="latex">LaTeX 公式</option>
                      <option value="number">数字</option>
                      <option value="select">单选</option>
                    </select>
                    <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[#e2dcd0] bg-[#fffdfa] px-2.5 text-[11.5px] text-[#5e6877]">
                      <input
                        type="checkbox"
                        checked={field.required}
                        onChange={(event) => updateField(index, { required: event.target.checked })}
                        className="accent-[#4f46e5]"
                      />
                      必填
                    </label>
                    <div className="flex items-center gap-0.5">
                      <IconButton
                        label="上移字段"
                        size="sm"
                        disabled={index === 0}
                        onClick={() => moveField(index, -1)}
                      >
                        <ArrowUp size={14} />
                      </IconButton>
                      <IconButton
                        label="下移字段"
                        size="sm"
                        disabled={index === fields.length - 1}
                        onClick={() => moveField(index, 1)}
                      >
                        <ArrowDown size={14} />
                      </IconButton>
                      <IconButton
                        label="删除字段"
                        variant="danger"
                        size="sm"
                        onClick={() =>
                          setFields((previous) => previous.filter((_, i) => i !== index))
                        }
                      >
                        <Trash2 size={13} />
                      </IconButton>
                    </div>
                  </div>
                  {field.kind === 'select' ? (
                    <div className="mt-2">
                      <Input
                        value={(field.options ?? []).join(', ')}
                        onChange={(event) =>
                          updateField(index, {
                            options: event.target.value
                              .split(/[,，]/)
                              .map((item) => item.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder="选项用逗号分隔，例如：概念, 公式, 例子"
                        aria-label={`字段 ${index + 1} 选项`}
                        className="h-9 py-0 text-[12.5px]"
                      />
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

function TypeDeleteModal({
  cardType,
  cardTypes,
  cards,
  onClose,
}: {
  cardType: CardType;
  cardTypes: CardType[];
  cards: Card[];
  onClose: () => void;
}) {
  const others = cardTypes.filter((type) => type.id !== cardType.id);
  const usageCount = cards.filter((card) => !card.deletedAt && card.cardTypeId === cardType.id).length;
  const [replacementId, setReplacementId] = useState(others[0]?.id ?? '');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const impossible = cardTypes.length <= 1;
  const needsMigration = usageCount > 0;

  const remove = async () => {
    if (impossible) return;
    if (needsMigration && !replacementId) {
      setError('还有卡片使用这个类型，请选择迁移目标。');
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await deleteCardType(cardType.id, needsMigration ? replacementId : undefined);
      toast('卡片类型已删除', 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败，请重试。');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="删除卡片类型"
      description="卡片本身不会被删除；如果还有卡片使用这个类型，需要先为它们选择一个新类型。"
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={deleting}>
            取消
          </Button>
          <Button
            variant="danger"
            onClick={() => void remove()}
            loading={deleting}
            disabled={impossible}
          >
            删除类型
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
        {impossible ? (
          <div className="rounded-xl border border-[#f5dfb3] bg-[#fff9ec] px-3.5 py-3 text-[12.5px] leading-6 text-[#8a5a12]">
            至少需要保留一个卡片类型，所以这个类型不能删除。可以继续编辑它。
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3 rounded-2xl border border-[#e8e2d7] bg-[#fbfaf6] px-3.5 py-3">
              <span
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[19px]"
                style={{ backgroundColor: hexToRgba(cardType.color, 0.12) }}
              >
                {cardType.icon}
              </span>
              <div>
                <div className="font-serif text-base font-semibold text-[#2d3746]">
                  {cardType.name}
                </div>
                <div className="text-[11px] text-[#8a857b]">
                  当前有 {usageCount} 张卡片使用此类型
                </div>
              </div>
            </div>
            {needsMigration ? (
              <div>
                <FieldLabel htmlFor="replacement-type">把这些卡片迁移到</FieldLabel>
                <select
                  id="replacement-type"
                  value={replacementId}
                  onChange={(event) => setReplacementId(event.target.value)}
                  className="form-input text-sm"
                >
                  {others.map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.icon} {type.name}
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-[11px] leading-5 text-[#969084]">
                  卡片的标题、正文、标签和字段值都会保留；卡片类型改成新类型。
                </p>
              </div>
            ) : (
              <div className="rounded-xl bg-[#f8f6f0] px-3.5 py-3 text-[12px] leading-6 text-[#817d73]">
                没有卡片使用这个类型。删除后，引用它的 AI 会话目标会自动切到其他可用类型。
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

function TypeCard({
  cardType,
  cardCount,
  tags,
  onEdit,
}: {
  cardType: CardType;
  cardCount: number;
  tags: Tag[];
  onEdit: () => void;
}) {
  const tagList = cardType.defaultTagIds
    .map((id) => tags.find((tag) => tag.id === id))
    .filter((tag): tag is Tag => Boolean(tag));
  return (
    <button
      type="button"
      onClick={onEdit}
      className="focus-ring group flex h-full flex-col rounded-[22px] border border-[#e7e1d6] bg-[#fffdf9] p-4 text-left shadow-[0_1px_2px_rgba(30,35,45,0.025)] transition-all hover:-translate-y-0.5 hover:border-[#d1cabd] hover:shadow-[0_16px_36px_rgba(30,35,45,0.08)] sm:p-5"
    >
      <div className="flex items-start gap-3">
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] text-[21px]"
          style={{ backgroundColor: hexToRgba(cardType.color, 0.12) }}
        >
          {cardType.icon}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-serif text-[18px] font-semibold text-[#263140]">{cardType.name}</h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10.5px] text-[#989184]">
            <span>{cardCount} 张卡片</span>
            <span>·</span>
            <span>{cardType.allowSubCards ? '允许子卡片' : '仅单卡'}</span>
          </div>
        </div>
        <span
          className="mt-0.5 hidden h-7 items-center rounded-full px-2 text-[10px] font-medium sm:inline-flex"
          style={{ backgroundColor: hexToRgba(cardType.color, 0.1), color: cardType.color }}
        >
          {cardType.isBuiltin ? '内置' : '自定义'}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {tagList.length > 0 ? (
          tagList.map((tag) => <TagChip key={tag.id} tag={tag} fullPath />)
        ) : (
          <span className="text-[11px] text-[#a39c8f]">没有默认标签</span>
        )}
      </div>

      <div className="mt-3 space-y-1 text-[11px] leading-5 text-[#8d8a82]">
        <div>
          字段：
          {cardType.defaultFields.length > 0
            ? cardType.defaultFields.map((field) => field.label).join('、')
            : '自由 Markdown'}
        </div>
        {cardType.defaultFields.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {cardType.defaultFields.slice(0, 4).map((field) => (
              <span
                key={field.key}
                className="rounded-md border border-[#ebe5da] bg-white px-1.5 py-0.5 text-[10px] text-[#7c7a74]"
              >
                {field.label}
                {field.required ? ' *' : ''}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </button>
  );
}

export function TypesPage() {
  const cardTypes = useCardTypes();
  const tags = useTags();
  const cards = useCards();
  const recentTagIds = useRecentTagIds();
  const [modal, setModal] = useState<
    | { kind: 'edit'; typeId?: string }
    | { kind: 'delete'; typeId: string }
    | null
  >(null);

  if (!cardTypes || !tags || !cards) return <PageLoading label="正在读取卡片类型…" />;

  const typeMap = new Map(cardTypes.map((type) => [type.id, type]));
  const editingType = modal?.kind === 'edit' && modal.typeId ? typeMap.get(modal.typeId) : undefined;
  const deletingType = modal?.kind === 'delete' ? typeMap.get(modal.typeId) : undefined;
  const cardsByType = new Map<string, number>();
  for (const card of cards) {
    if (card.deletedAt) continue;
    cardsByType.set(card.cardTypeId, (cardsByType.get(card.cardTypeId) ?? 0) + 1);
  }

  return (
    <div className="paper-texture h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl px-4 py-6 pb-16 sm:px-7 lg:px-10 lg:py-9">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#e2dcd0] bg-white/60 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#898070]">
              <Shapes size={12} />
              结构化
            </div>
            <h1 className="mt-3 font-serif text-[30px] font-semibold tracking-[-0.02em] text-[#1f2938]">
              卡片类型
            </h1>
            <p className="mt-1.5 max-w-xl text-[13px] leading-6 text-[#7b8290]">
              用不同结构承载不同类型的知识：知识卡、摘录卡、公式卡、项目卡或灵感卡。
              可以自定义图标、颜色、默认字段与默认标签。
            </p>
          </div>
          <Button size="sm" onClick={() => setModal({ kind: 'edit' })}>
            <Plus size={14} />
            新建类型
          </Button>
        </div>

        {cardTypes.length === 0 ? (
          <EmptyState
            icon={<Shapes size={23} />}
            title="还没有卡片类型"
            description="至少创建一个类型后，才能创建卡片。"
            action={
              <Button size="sm" onClick={() => setModal({ kind: 'edit' })}>
                <Plus size={14} />
                新建类型
              </Button>
            }
            className="mt-6 rounded-[24px] border border-dashed border-[#dcd5c9] bg-white/50"
          />
        ) : (
          <div className="mt-6 grid gap-3.5 sm:grid-cols-2">
            {cardTypes.map((cardType) => (
              <TypeCard
                key={cardType.id}
                cardType={cardType}
                cardCount={cardsByType.get(cardType.id) ?? 0}
                tags={tags}
                onEdit={() => setModal({ kind: 'edit', typeId: cardType.id })}
              />
            ))}
          </div>
        )}

        <div className="mt-5 text-[11px] leading-5 text-[#9a9386]">
          提示：修改默认标签或字段不会自动覆盖已有卡片。新建卡片或 AI 确认保存时会使用当前配置。
        </div>
      </div>

      {modal?.kind === 'edit' ? (
        <TypeFormModal
          key={modal.typeId ?? 'new-type'}
          cardType={editingType}
          allTags={tags}
          recentTagIds={recentTagIds}
          onClose={() => setModal(null)}
          onRequestDelete={() => {
            if (editingType) setModal({ kind: 'delete', typeId: editingType.id });
          }}
        />
      ) : null}
      {modal?.kind === 'delete' && deletingType ? (
        <TypeDeleteModal
          cardType={deletingType}
          cardTypes={cardTypes}
          cards={cards}
          onClose={() => setModal(null)}
        />
      ) : null}
    </div>
  );
}
