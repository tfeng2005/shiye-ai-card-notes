import { z } from 'zod';
import { db } from './db';
import { recomputePathsInPlace, tagNameKey } from './tags';
import {
  EXPORT_FORMAT,
  EXPORT_VERSION,
  type Card,
  type CardType,
  type ExportPayload,
  type SubCard,
} from './types';
import { nowIso } from './utils';

const fieldDefSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  kind: z.enum(['text', 'markdown', 'latex', 'number', 'select']),
  required: z.boolean(),
  options: z.array(z.string()).optional(),
  defaultValue: z.string().optional(),
});

const cardTypeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  icon: z.string(),
  color: z.string(),
  defaultFields: z.array(fieldDefSchema),
  defaultTagIds: z.array(z.string()),
  allowSubCards: z.boolean(),
  allowNestedSubCards: z.boolean(),
  sortOrder: z.number(),
  isBuiltin: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const tagSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  parentId: z.string().nullable(),
  path: z.string(),
  color: z.string().nullable(),
  sortOrder: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const cardSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  markdown: z.string(),
  cardTypeId: z.string().min(1),
  fields: z.record(z.string(), z.string()),
  tagIds: z.array(z.string()),
  parentId: z.string().nullable().optional(),
  sortOrder: z.number(),
  source: z.object({
    kind: z.enum(['manual', 'ai', 'import']),
    ref: z.string().optional(),
    label: z.string().optional(),
  }),
  isFavorite: z.boolean(),
  archivedAt: z.string().nullable(),
  deletedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const subCardSchema = z.object({
  id: z.string().min(1),
  parentCardId: z.string().min(1),
  title: z.string(),
  markdown: z.string(),
  tagMode: z.enum(['inherit', 'custom']),
  tagIds: z.array(z.string()),
  sortOrder: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const exportPayloadSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  version: z.literal(EXPORT_VERSION),
  exportedAt: z.string(),
  data: z.object({
    cardTypes: z.array(cardTypeSchema),
    tags: z.array(tagSchema),
    cards: z.array(cardSchema),
    subCards: z.array(subCardSchema),
  }),
});

function assertUniqueIds(label: string, items: Array<{ id: string }>): void {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) throw new Error(`${label}中存在重复的 ID`);
    seen.add(item.id);
  }
}

export async function exportData(): Promise<ExportPayload> {
  const [cardTypes, allTags, cards, subCards] = await Promise.all([
    db.cardTypes.toArray(),
    db.tags.toArray(),
    db.cards.toArray(),
    db.subCards.toArray(),
  ]);
  const liveCards = cards.filter((card) => !card.deletedAt);
  const liveCardIds = new Set(liveCards.map((card) => card.id));
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: nowIso(),
    data: {
      cardTypes: cardTypes.sort((a, b) => a.sortOrder - b.sortOrder),
      tags: allTags.sort((a, b) => a.path.localeCompare(b.path, 'zh-CN')),
      cards: liveCards.sort((a, b) => a.sortOrder - b.sortOrder),
      subCards: subCards
        .filter((sub) => liveCardIds.has(sub.parentCardId))
        .sort((a, b) => a.parentCardId.localeCompare(b.parentCardId) || a.sortOrder - b.sortOrder),
    },
  };
}

export function validateImportPayload(input: unknown): ExportPayload {
  const parsed = exportPayloadSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error('导入文件格式不正确：不是有效的拾页 JSON 备份，或版本不受支持。');
  }
  const payload = parsed.data as ExportPayload;
  const { cardTypes, tags, cards, subCards } = payload.data;
  if (cardTypes.length === 0) throw new Error('导入文件中没有卡片类型，无法恢复。');
  assertUniqueIds('卡片类型', cardTypes);
  assertUniqueIds('标签', tags);
  assertUniqueIds('卡片', cards);
  assertUniqueIds('子卡片', subCards);

  for (const type of cardTypes) {
    const fieldKeys = new Set<string>();
    for (const field of type.defaultFields) {
      if (fieldKeys.has(field.key)) throw new Error(`卡片类型“${type.name}”的字段键重复`);
      fieldKeys.add(field.key);
    }
  }
  const typeIds = new Set(cardTypes.map((type) => type.id));
  const tagIds = new Set(tags.map((tag) => tag.id));
  const cardIds = new Set(cards.map((card) => card.id));

  // 重新计算标签路径，防止导入文件中的路径与父子关系不一致。
  const tagCopies = tags.map((tag) => ({ ...tag }));
  for (const tag of tagCopies) {
    if (tag.name.includes('/') || !tag.name.trim()) {
      throw new Error('导入文件中有不合法的标签名称');
    }
    if (tag.parentId && !tagIds.has(tag.parentId)) throw new Error('导入的标签引用了不存在的父标签');
  }
  try {
    recomputePathsInPlace(tagCopies);
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : '标签层级不完整');
  }
  const pathSet = new Set<string>();
  const siblingNames = new Set<string>();
  for (const tag of tagCopies) {
    if (pathSet.has(tag.path)) throw new Error(`导入文件中存在重复的标签路径：${tag.path}`);
    pathSet.add(tag.path);
    const key = `${tag.parentId ?? 'root'}::${tagNameKey(tag.name)}`;
    if (siblingNames.has(key)) throw new Error('导入文件中同一层级下存在同名标签');
    siblingNames.add(key);
  }

  payload.data.tags = tagCopies;

  for (const type of cardTypes) {
    if (type.defaultTagIds.some((id) => !tagIds.has(id))) {
      throw new Error(`卡片类型“${type.name}”引用了不存在的默认标签`);
    }
  }
  for (const card of cards) {
    if (!typeIds.has(card.cardTypeId)) throw new Error('导入的卡片引用了不存在的卡片类型');
    if (card.tagIds.some((id) => !tagIds.has(id))) throw new Error('导入的卡片引用了不存在的标签');
  }
  for (const sub of subCards) {
    if (!cardIds.has(sub.parentCardId)) throw new Error('导入的子卡片引用了不存在的卡片');
    if (sub.tagIds.some((id) => !tagIds.has(id))) throw new Error('导入的子卡片引用了不存在的标签');
  }
  return payload;
}

export function parseImportText(text: string): ExportPayload {
  let input: unknown;
  try {
    input = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('无法解析这个 JSON 文件，请确认文件是否完整。');
  }
  return validateImportPayload(input);
}

export interface ImportSummary {
  cardTypes: number;
  tags: number;
  cards: number;
  subCards: number;
}

export function summarizeImport(payload: ExportPayload): ImportSummary {
  return {
    cardTypes: payload.data.cardTypes.length,
    tags: payload.data.tags.length,
    cards: payload.data.cards.length,
    subCards: payload.data.subCards.length,
  };
}

/**
 * 整库替换恢复：替换卡片、子卡片、标签、类型和 AI 会话。
 * AI 设置与 API Key 被保留；导入内容永远不包含这两者。
 */
export async function importDataReplacing(payload: ExportPayload): Promise<ImportSummary> {
  const validated = validateImportPayload(payload);
  const { cardTypes, tags, cards, subCards } = validated.data;
  const summary = summarizeImport(validated);
  await db.transaction(
    'rw',
    [db.cards, db.subCards, db.cardTypes, db.tags, db.aiSessions],
    async () => {
      await db.cards.clear();
      await db.subCards.clear();
      await db.cardTypes.clear();
      await db.tags.clear();
      await db.aiSessions.clear();
      await db.cardTypes.bulkAdd(cardTypes as CardType[]);
      await db.tags.bulkAdd(tags);
      await db.cards.bulkAdd(cards as Card[]);
      await db.subCards.bulkAdd(subCards as SubCard[]);
    },
  );
  return summary;
}

export { fieldDefSchema };
