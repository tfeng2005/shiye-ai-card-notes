import { db } from './db';
import { fieldValuesFromType } from './cardTypes';
import { ensureTagPaths } from './tags';
import {
  type AIOutput,
  type AISession,
  type Card,
  type SubCard,
} from './types';
import {
  deriveTitleFromInput,
  fallbackCardTitle,
  newId,
  normalizeTagPath,
  nowIso,
  uniq,
} from './utils';

export interface CreateSessionInput {
  inputText: string;
  targetCardTypeId: string;
  targetTagIds: string[];
  model: string;
  temperature: number;
  stream: boolean;
  instructions?: string;
}

export async function createSession(input: CreateSessionInput): Promise<AISession> {
  if (!input.inputText.trim()) throw new Error('请先粘贴需要整理的原文');
  return db.transaction('rw', db.aiSessions, db.cardTypes, db.tags, async () => {
    const type = await db.cardTypes.get(input.targetCardTypeId);
    if (!type) throw new Error('目标卡片类型不存在');
    const tags = await db.tags.toArray();
    const validTagIds = new Set(tags.map((tag) => tag.id));
    const targetTagIds = uniq([
      ...type.defaultTagIds,
      ...input.targetTagIds.filter((id) => validTagIds.has(id)),
    ]);
    const now = nowIso();
    const session: AISession = {
      id: newId(),
      inputText: input.inputText,
      outputJson: null,
      draftJson: null,
      status: 'generating',
      targetCardTypeId: type.id,
      targetTagIds,
      model: input.model,
      temperature: input.temperature,
      stream: input.stream,
      instructions: input.instructions?.trim() || undefined,
      errorCode: null,
      errorMessage: null,
      savedCardIds: [],
      resolvedCardTypeId: null,
      warnings: [],
      createdAt: now,
      updatedAt: now,
    };
    await db.aiSessions.add(session);
    return session;
  });
}

export async function prepareSessionForRetry(sessionId: string): Promise<AISession> {
  return db.transaction('rw', db.aiSessions, db.cardTypes, db.tags, async () => {
    const session = await db.aiSessions.get(sessionId);
    if (!session) throw new Error('会话不存在');
    if (session.status === 'saved') throw new Error('这个会话已经保存为卡片');
    if (session.status === 'discarded') throw new Error('这个会话已丢弃');
    const types = await db.cardTypes.orderBy('sortOrder').toArray();
    if (types.length === 0) throw new Error('还没有可用的卡片类型');
    let targetCardTypeId = session.targetCardTypeId;
    let targetTagIds = [...session.targetTagIds];
    if (!types.some((type) => type.id === targetCardTypeId)) {
      const fallback = types[0];
      targetCardTypeId = fallback.id;
      targetTagIds = uniq([...fallback.defaultTagIds, ...targetTagIds]);
    }
    const tags = await db.tags.toArray();
    const validTagIds = new Set(tags.map((tag) => tag.id));
    targetTagIds = targetTagIds.filter((id) => validTagIds.has(id));
    const now = nowIso();
    const next: AISession = {
      ...session,
      targetCardTypeId,
      targetTagIds,
      status: 'generating',
      outputJson: null,
      draftJson: null,
      resolvedCardTypeId: null,
      warnings: [],
      savedCardIds: [],
      errorCode: null,
      errorMessage: null,
      updatedAt: now,
    };
    await db.aiSessions.put(next);
    return next;
  });
}

export async function updateSessionDraft(
  sessionId: string,
  draft: AIOutput,
  resolvedCardTypeId: string | null,
): Promise<void> {
  await db.transaction('rw', db.aiSessions, async () => {
    const session = await db.aiSessions.get(sessionId);
    if (!session) throw new Error('会话不存在');
    if (session.status !== 'ready') return;
    await db.aiSessions.put({
      ...session,
      draftJson: draft,
      resolvedCardTypeId,
      updatedAt: nowIso(),
    });
  });
}

export async function updateAISession(
  sessionId: string,
  patch: Partial<Pick<AISession, 'status' | 'outputJson' | 'draftJson' | 'errorCode' | 'errorMessage' | 'resolvedCardTypeId' | 'warnings' | 'targetCardTypeId' | 'targetTagIds' | 'savedCardIds'>>,
): Promise<void> {
  await db.transaction('rw', db.aiSessions, async () => {
    const session = await db.aiSessions.get(sessionId);
    if (!session) return;
    await db.aiSessions.put({ ...session, ...patch, updatedAt: nowIso() });
  });
}

export interface SaveSessionDraftOptions {
  draft: AIOutput;
  cardTypeId: string;
  selectedTagPaths: string[];
  mode: 'single' | 'split';
}

function cleanSubcardTitle(title: string, index: number): string {
  return title.trim() || `补充 ${index + 1}`;
}

function isUsableSubcard(sub: { title: string; markdown: string }): boolean {
  return Boolean(sub.title.trim() || sub.markdown.trim());
}

export async function saveSessionDraft(
  sessionId: string,
  options: SaveSessionDraftOptions,
): Promise<Card[]> {
  return db.transaction(
    'rw',
    db.aiSessions,
    db.cards,
    db.subCards,
    db.cardTypes,
    db.tags,
    async () => {
      const session = await db.aiSessions.get(sessionId);
      if (!session) throw new Error('AI 会话不存在');
      if (session.status === 'saved') throw new Error('这个草稿已经保存过了');
      if (session.status !== 'ready') throw new Error('草稿尚未准备好');
      const type = await db.cardTypes.get(options.cardTypeId);
      if (!type) throw new Error('所选卡片类型不存在');
      const draft = options.draft;
      const markdown = draft.markdown.trim();
      if (!markdown) throw new Error('正文不能为空');
      const paths = uniq(
        options.selectedTagPaths.map((path) => normalizeTagPath(path)).filter(Boolean),
      );
      const existingTags = await db.tags.toArray();
      const { newTags, leafIds } = ensureTagPaths(existingTags, paths);
      if (newTags.length > 0) await db.tags.bulkPut(newTags);

      const fields = fieldValuesFromType(type);
      const source = { kind: 'ai' as const, ref: session.id, label: 'AI 整理' };
      const now = nowIso();
      const cardsToCreate: Card[] = [];
      const subCardsToCreate: SubCard[] = [];
      const existingCards = await db.cards.toArray();
      let sortOrder = existingCards.reduce((max, card) => Math.max(max, card.sortOrder), -1024) + 1024;

      if (options.mode === 'single') {
        const cardId = newId();
        cardsToCreate.push({
          id: cardId,
          title: fallbackCardTitle(draft.title, markdown),
          markdown,
          cardTypeId: type.id,
          fields: { ...fields },
          tagIds: [...leafIds],
          parentId: null,
          sortOrder,
          source,
          isFavorite: false,
          archivedAt: null,
          deletedAt: null,
          createdAt: now,
          updatedAt: now,
        });
        const usableSubcards = draft.subcards.filter(isUsableSubcard);
        usableSubcards.forEach((sub, index) => {
          subCardsToCreate.push({
            id: newId(),
            parentCardId: cardId,
            title: cleanSubcardTitle(sub.title, index),
            markdown: sub.markdown,
            tagMode: 'inherit',
            tagIds: [],
            sortOrder: index * 1024,
            createdAt: now,
            updatedAt: now,
          });
        });
      } else {
        const items = [
          { title: fallbackCardTitle(draft.title, markdown), markdown, sortOrder },
          ...draft.subcards.filter(isUsableSubcard).map((sub, index) => ({
            title: fallbackCardTitle(sub.title, sub.markdown),
            markdown: sub.markdown,
            sortOrder: sortOrder + (index + 1) * 1024,
          })),
        ];
        for (const item of items) {
          cardsToCreate.push({
            id: newId(),
            title: item.title,
            markdown: item.markdown,
            cardTypeId: type.id,
            fields: { ...fields },
            tagIds: [...leafIds],
            parentId: null,
            sortOrder: item.sortOrder,
            source,
            isFavorite: false,
            archivedAt: null,
            deletedAt: null,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      if (cardsToCreate.length > 0) await db.cards.bulkAdd(cardsToCreate);
      if (subCardsToCreate.length > 0) await db.subCards.bulkAdd(subCardsToCreate);
      await db.aiSessions.put({
        ...session,
        status: 'saved',
        draftJson: {
          ...draft,
          title: fallbackCardTitle(draft.title, markdown),
          markdown,
          cardType: type.name,
          tags: paths,
        },
        resolvedCardTypeId: type.id,
        savedCardIds: cardsToCreate.map((card) => card.id),
        errorCode: null,
        errorMessage: null,
        updatedAt: now,
      });
      return cardsToCreate;
    },
  );
}

/**
 * 失败降级：按用户点击的按钮，把原文原样保存为普通卡片，不做任何 AI 改写。
 */
export async function saveSessionAsRaw(sessionId: string): Promise<Card> {
  return db.transaction('rw', db.aiSessions, db.cards, db.cardTypes, db.tags, async () => {
    const session = await db.aiSessions.get(sessionId);
    if (!session) throw new Error('AI 会话不存在');
    if (session.status === 'saved') throw new Error('这个会话已经保存过了');
    if (session.status !== 'failed') throw new Error('只有失败的 AI 请求才可以直接保存原文');
    const types = await db.cardTypes.orderBy('sortOrder').toArray();
    if (types.length === 0) throw new Error('还没有可用的卡片类型');
    const type = types.find((item) => item.id === session.targetCardTypeId) ?? types[0];
    const tags = await db.tags.toArray();
    const existingIds = new Set(tags.map((tag) => tag.id));
    const tagIds = uniq([
      ...type.defaultTagIds,
      ...session.targetTagIds.filter((id) => existingIds.has(id)),
    ]);
    const maxSort = (await db.cards.toArray()).reduce(
      (max, card) => Math.max(max, card.sortOrder),
      -1024,
    );
    const now = nowIso();
    const card: Card = {
      id: newId(),
      title: deriveTitleFromInput(session.inputText),
      markdown: session.inputText,
      cardTypeId: type.id,
      fields: fieldValuesFromType(type),
      tagIds,
      parentId: null,
      sortOrder: maxSort + 1024,
      source: { kind: 'manual', ref: session.id, label: 'AI 整理失败，保存原文' },
      isFavorite: false,
      archivedAt: null,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    await db.cards.add(card);
    await db.aiSessions.put({
      ...session,
      status: 'saved',
      savedCardIds: [card.id],
      updatedAt: now,
    });
    return card;
  });
}

export async function clearAISessions(): Promise<void> {
  await db.aiSessions.clear();
}

export function sessionInputTitle(session: AISession): string {
  const draft = session.draftJson;
  if (draft?.title.trim()) return draft.title.trim();
  return deriveTitleFromInput(session.inputText);
}

export function sessionStatusLabel(status: AISession['status']): string {
  switch (status) {
    case 'generating':
      return '生成中';
    case 'ready':
      return '待确认';
    case 'failed':
      return '失败';
    case 'saved':
      return '已保存';
    case 'discarded':
      return '已丢弃';
    default:
      return status;
  }
}

export function typeTitleFromDraft(draft: AIOutput): string {
  return draft.title.trim() || '未命名卡片';
}
