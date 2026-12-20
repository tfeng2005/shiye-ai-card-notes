import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { exportData, importDataReplacing, parseImportText, validateImportPayload } from './exportImport';
import { createCardType } from './cardTypes';
import { createCard, saveCardWithSubcards } from './cards';
import { ensureTagPath } from './tags';
import { type SubCard } from './types';
import { newId, nowIso } from './utils';

async function resetAll() {
  await Promise.all([
    db.tags.clear(),
    db.cards.clear(),
    db.subCards.clear(),
    db.cardTypes.clear(),
    db.aiSessions.clear(),
    db.settings.clear(),
  ]);
}

beforeEach(async () => {
  await db.open();
  await resetAll();
});

describe('export / restore', () => {
  it('exports cards, subcards, tags and types without secrets or AI sessions', async () => {
    const tag = await ensureTagPath('学习/数学');
    const type = await createCardType({
      name: '知识卡',
      icon: '📚',
      color: '#4f46e5',
      defaultFields: [],
      defaultTagIds: [tag.id],
      allowSubCards: true,
    });
    const card = await createCard({
      cardTypeId: type.id,
      title: '导出测试',
      markdown: '正文',
      tagIds: [tag.id],
    });
    const now = nowIso();
    const sub: SubCard = {
      id: newId(),
      parentCardId: card.id,
      title: '补充',
      markdown: '补充正文',
      tagMode: 'inherit',
      tagIds: [],
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    };
    await saveCardWithSubcards(card, [sub], []);
    await db.settings.put({ key: 'app', value: { model: 'deepseek-chat', temperature: 0.2, stream: true } });
    await db.aiSessions.put({
      id: 'ai-1',
      inputText: '不要导出的原始输入',
      outputJson: null,
      draftJson: null,
      status: 'failed',
      targetCardTypeId: type.id,
      targetTagIds: [],
      model: 'deepseek-chat',
      temperature: 0.2,
      stream: true,
      errorCode: 'AI_NETWORK',
      errorMessage: '网络错误',
      savedCardIds: [],
      resolvedCardTypeId: null,
      warnings: [],
      createdAt: now,
      updatedAt: now,
    });

    const payload = await exportData();
    expect(payload.format).toBe('ai-card-notes');
    expect(payload.version).toBe(1);
    expect(payload.data.cards).toHaveLength(1);
    expect(payload.data.subCards).toHaveLength(1);
    expect(payload.data.cardTypes).toHaveLength(1);
    expect(payload.data.tags).toHaveLength(2);
    const text = JSON.stringify(payload);
    expect(text).not.toContain('不要导出的原始输入');
    expect(text).not.toContain('apiKey');
    expect(text).not.toContain('sk-');
    expect(text).not.toContain('deepseek-chat');
  });

  it('replaces current data and clears AI sessions on import', async () => {
    const tag = await ensureTagPath('标签/子标签');
    const type = await createCardType({
      name: '知识卡',
      icon: '📚',
      color: '#4f46e5',
      defaultFields: [],
      defaultTagIds: [],
      allowSubCards: true,
    });
    const card = await createCard({ cardTypeId: type.id, title: '备份里的卡片', tagIds: [tag.id] });
    const exported = await exportData();
    await createCard({ cardTypeId: type.id, title: '后来新增的卡片' });
    await db.aiSessions.put({
      id: 'session',
      inputText: '会话',
      outputJson: null,
      draftJson: null,
      status: 'failed',
      targetCardTypeId: type.id,
      targetTagIds: [],
      model: 'deepseek-chat',
      temperature: 0.2,
      stream: true,
      errorCode: null,
      errorMessage: null,
      savedCardIds: [],
      resolvedCardTypeId: null,
      warnings: [],
      createdAt: nowIso(),
      updatedAt: nowIso(),
    });

    await importDataReplacing(exported);
    const cards = await db.cards.toArray();
    expect(cards.map((item) => item.title)).toEqual(['备份里的卡片']);
    expect(cards[0].id).toBe(card.id);
    expect(await db.aiSessions.count()).toBe(0);
    expect((await db.tags.toArray()).map((item) => item.path)).toContain('标签/子标签');
  });

  it('rejects malformed and unsupported backups before replacing anything', async () => {
    const type = await createCardType({
      name: '知识卡',
      icon: '📚',
      color: '#4f46e5',
      defaultFields: [],
      defaultTagIds: [],
      allowSubCards: true,
    });
    await createCard({ cardTypeId: type.id, title: '保留' });
    expect(() => parseImportText('{not json')).toThrow(/JSON/);
    expect(() => validateImportPayload({ format: 'other', version: 1 })).toThrow(/格式不正确/);
    expect(await db.cards.count()).toBe(1);
  });

  it('rejects a backup with broken references', async () => {
    const payload = {
      format: 'ai-card-notes',
      version: 1,
      exportedAt: '2026-01-01T00:00:00.000Z',
      data: {
        cardTypes: [],
        tags: [],
        cards: [],
        subCards: [],
      },
    };
    expect(() => validateImportPayload(payload)).toThrow(/没有卡片类型/);
  });
});
