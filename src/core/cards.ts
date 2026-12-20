import { db } from './db';
import { fieldValuesFromType } from './cardTypes';
import {
  type Card,
  type CardType,
  type SourceInfo,
  type SubCard,
} from './types';
import { newId, nowIso, uniq } from './utils';

export interface CreateCardInput {
  cardTypeId?: string;
  title?: string;
  markdown?: string;
  tagIds?: string[];
  fields?: Record<string, string>;
  source?: SourceInfo;
  subCards?: SubCard[];
}

async function pickType(cardTypeId?: string): Promise<CardType> {
  if (cardTypeId) {
    const type = await db.cardTypes.get(cardTypeId);
    if (!type) throw new Error('卡片类型不存在');
    return type;
  }
  const types = await db.cardTypes.orderBy('sortOrder').toArray();
  if (types.length === 0) throw new Error('还没有可用的卡片类型');
  return types[0];
}

async function nextCardSortOrder(): Promise<number> {
  const cards = await db.cards.toArray();
  return cards.reduce((max, card) => Math.max(max, card.sortOrder), -1024) + 1024;
}

export async function createCard(input: CreateCardInput = {}): Promise<Card> {
  return db.transaction('rw', db.cards, db.cardTypes, db.tags, async () => {
    const type = await pickType(input.cardTypeId);
    const now = nowIso();
    const card: Card = {
      id: newId(),
      title: input.title ?? '',
      markdown: input.markdown ?? '',
      cardTypeId: type.id,
      fields: { ...fieldValuesFromType(type), ...(input.fields ?? {}) },
      tagIds: uniq([...type.defaultTagIds, ...(input.tagIds ?? [])]),
      parentId: null,
      sortOrder: await nextCardSortOrder(),
      source: input.source ?? { kind: 'manual' },
      isFavorite: false,
      archivedAt: null,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    await db.cards.add(card);
    return card;
  });
}

export type CardPatch = Partial<
  Pick<Card, 'title' | 'markdown' | 'cardTypeId' | 'fields' | 'tagIds' | 'source'>
>;

export async function updateCard(cardId: string, patch: CardPatch): Promise<Card> {
  return db.transaction('rw', db.cards, async () => {
    const current = await db.cards.get(cardId);
    if (!current) throw new Error('卡片不存在');
    const next: Card = {
      ...current,
      ...patch,
      fields: patch.fields ? { ...patch.fields } : current.fields,
      tagIds: patch.tagIds ? uniq(patch.tagIds) : current.tagIds,
      updatedAt: nowIso(),
    };
    await db.cards.put(next);
    return next;
  });
}

export async function saveCardWithSubcards(
  card: Card,
  subCards: SubCard[],
  deletedSubcardIds: string[] = [],
): Promise<Card> {
  return db.transaction('rw', db.cards, db.subCards, async () => {
    const current = await db.cards.get(card.id);
    if (!current || current.deletedAt) throw new Error('卡片不存在或已被删除');
    const now = nowIso();
    const nextCard: Card = {
      // 正文类字段由编辑器负责；收藏、归档、来源等元数据以数据库最新值为准，
      // 避免编辑器的一段旧状态覆盖卡片列表里的收藏/归档操作。
      ...current,
      title: card.title,
      markdown: card.markdown,
      cardTypeId: card.cardTypeId,
      tagIds: uniq(card.tagIds),
      fields: { ...card.fields },
      updatedAt: now,
    };
    await db.cards.put(nextCard);
    if (deletedSubcardIds.length > 0) await db.subCards.bulkDelete(uniq(deletedSubcardIds));
    if (subCards.length > 0) {
      await db.subCards.bulkPut(
        subCards.map((sub, index) => ({
          ...sub,
          parentCardId: card.id,
          tagIds: uniq(sub.tagIds),
          sortOrder: index * 1024,
          updatedAt: sub.updatedAt || now,
        })),
      );
    }
    return nextCard;
  });
}

export async function duplicateCard(cardId: string): Promise<Card> {
  return db.transaction('rw', db.cards, db.subCards, async () => {
    const source = await db.cards.get(cardId);
    if (!source) throw new Error('卡片不存在');
    const now = nowIso();
    const newCardId = newId();
    const titleBase = source.title.trim() || '未命名卡片';
    const copy: Card = {
      ...source,
      id: newCardId,
      title: `${titleBase}（副本）`,
      fields: { ...source.fields },
      tagIds: [...source.tagIds],
      parentId: null,
      sortOrder: await nextCardSortOrder(),
      source: { kind: 'manual', label: '复制自已有卡片', ref: source.id },
      isFavorite: false,
      archivedAt: null,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    const subs = await db.subCards.where('parentCardId').equals(cardId).toArray();
    await db.cards.add(copy);
    if (subs.length > 0) {
      await db.subCards.bulkAdd(
        subs
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((sub, index) => ({
            ...sub,
            id: newId(),
            parentCardId: newCardId,
            tagIds: [...sub.tagIds],
            sortOrder: index * 1024,
            createdAt: now,
            updatedAt: now,
          })),
      );
    }
    return copy;
  });
}

export async function deleteCard(cardId: string): Promise<void> {
  await db.transaction('rw', db.cards, async () => {
    const card = await db.cards.get(cardId);
    if (!card) throw new Error('卡片不存在');
    await db.cards.put({ ...card, deletedAt: nowIso(), updatedAt: nowIso() });
  });
}

export async function setCardArchived(cardId: string, archived: boolean): Promise<void> {
  await db.transaction('rw', db.cards, async () => {
    const card = await db.cards.get(cardId);
    if (!card) throw new Error('卡片不存在');
    const now = nowIso();
    await db.cards.put({ ...card, archivedAt: archived ? now : null, updatedAt: now });
  });
}

export async function setCardFavorite(cardId: string, favorite: boolean): Promise<void> {
  await db.transaction('rw', db.cards, async () => {
    const card = await db.cards.get(cardId);
    if (!card) throw new Error('卡片不存在');
    await db.cards.put({ ...card, isFavorite: favorite, updatedAt: nowIso() });
  });
}

export async function reorderCards(orderedIds: string[]): Promise<void> {
  await db.transaction('rw', db.cards, async () => {
    const ids = uniq(orderedIds);
    const cards = await db.cards.bulkGet(ids);
    const updated: Card[] = [];
    cards.forEach((card, index) => {
      if (!card) return;
      updated.push({ ...card, sortOrder: index * 1024 });
    });
    if (updated.length > 0) await db.cards.bulkPut(updated);
  });
}

export function sourceText(source: SourceInfo): string {
  if (source.label) return source.label;
  if (source.kind === 'ai') return 'AI 整理';
  if (source.kind === 'import') return '导入';
  return '手动创建';
}

export function ensureSubCardShape(
  values: Partial<SubCard> & { id?: string; parentCardId: string; index: number },
): SubCard {
  const now = nowIso();
  return {
    id: values.id ?? newId(),
    parentCardId: values.parentCardId,
    title: values.title ?? '',
    markdown: values.markdown ?? '',
    tagMode: values.tagMode ?? 'inherit',
    tagIds: values.tagIds ?? [],
    sortOrder: values.sortOrder ?? values.index * 1024,
    createdAt: values.createdAt ?? now,
    updatedAt: values.updatedAt ?? now,
  };
}
