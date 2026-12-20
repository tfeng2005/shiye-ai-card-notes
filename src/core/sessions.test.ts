import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { createCardType } from './cardTypes';
import { saveSessionAsRaw, saveSessionDraft } from './sessions';
import { type AIOutput, type AISession, type CardType } from './types';
import { nowIso } from './utils';

const draft: AIOutput = {
  title: '洛伦兹力',
  cardType: '公式卡',
  markdown: '## 定义\n\n$$\\vec F=q(\\vec E+\\vec v\\times\\vec B)$$',
  tags: ['学习/物理/电磁学'],
  subcards: [
    { title: '右手定则', markdown: '用右手定则判断方向。' },
    { title: '适用条件', markdown: '只考虑磁场时使用。' },
  ],
};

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

async function setup(): Promise<CardType> {
  return createCardType({
    name: '公式卡',
    icon: '📐',
    color: '#4d46e5',
    defaultFields: [{ key: 'formula', label: '核心公式', kind: 'latex', required: false }],
    defaultTagIds: [],
    allowSubCards: true,
  });
}

function makeSession(id: string, type: CardType, status: AISession['status'], inputText = '原文'): AISession {
  const now = nowIso();
  return {
    id,
    inputText,
    outputJson: status === 'ready' ? draft : null,
    draftJson: status === 'ready' ? draft : null,
    status,
    targetCardTypeId: type.id,
    targetTagIds: [],
    model: 'deepseek-chat',
    temperature: 0.2,
    stream: false,
    errorCode: status === 'failed' ? 'AI_INVALID_JSON' : null,
    errorMessage: status === 'failed' ? '模型输出无法解析为合法 JSON；原文已保留。' : null,
    savedCardIds: [],
    resolvedCardTypeId: null,
    warnings: [],
    createdAt: now,
    updatedAt: now,
  };
}

beforeEach(async () => {
  await db.open();
  await resetAll();
});

describe('AI session save actions', () => {
  it('saves a draft as one card with subcards and creates only confirmed new tags', async () => {
    const type = await setup();
    await db.aiSessions.put(makeSession('session-single', type, 'ready'));
    const cards = await saveSessionDraft('session-single', {
      draft,
      cardTypeId: type.id,
      selectedTagPaths: ['学习/物理/电磁学'],
      mode: 'single',
    });
    expect(cards).toHaveLength(1);
    expect(cards[0].title).toBe('洛伦兹力');
    expect(cards[0].source).toEqual({ kind: 'ai', ref: 'session-single', label: 'AI 整理' });
    const tags = await db.tags.toArray();
    expect(tags.map((tag) => tag.path)).toEqual(['学习', '学习/物理', '学习/物理/电磁学']);
    expect(cards[0].tagIds).toHaveLength(1);
    const subcards = await db.subCards.where('parentCardId').equals(cards[0].id).toArray();
    expect(subcards.map((sub) => sub.title)).toEqual(['右手定则', '适用条件']);
    expect(subcards.every((sub) => sub.tagMode === 'inherit')).toBe(true);
    const session = await db.aiSessions.get('session-single');
    expect(session?.status).toBe('saved');
    expect(session?.savedCardIds).toEqual([cards[0].id]);
  });

  it('splits a draft into top-level cards without subcards', async () => {
    const type = await setup();
    await db.aiSessions.put(makeSession('session-split', type, 'ready'));
    const cards = await saveSessionDraft('session-split', {
      draft,
      cardTypeId: type.id,
      selectedTagPaths: ['学习/物理/电磁学'],
      mode: 'split',
    });
    expect(cards).toHaveLength(3);
    expect(await db.subCards.count()).toBe(0);
    expect(cards.map((card) => card.title)).toEqual(['洛伦兹力', '右手定则', '适用条件']);
    expect(new Set(cards.map((card) => card.tagIds[0])).size).toBe(1);
  });

  it('refuses to save one session twice', async () => {
    const type = await setup();
    await db.aiSessions.put(makeSession('session-twice', type, 'ready'));
    await saveSessionDraft('session-twice', {
      draft,
      cardTypeId: type.id,
      selectedTagPaths: [],
      mode: 'single',
    });
    await expect(
      saveSessionDraft('session-twice', {
        draft,
        cardTypeId: type.id,
        selectedTagPaths: [],
        mode: 'single',
      }),
    ).rejects.toThrow(/已经保存过/);
    expect(await db.cards.count()).toBe(1);
  });

  it('saves the original text verbatim on failure', async () => {
    const type = await setup();
    const input = '  原文原样保存，$x$ 也不改。\n第二行  ';
    await db.aiSessions.put(makeSession('session-failed', type, 'failed', input));
    const card = await saveSessionAsRaw('session-failed');
    const stored = await db.cards.get(card.id);
    expect(stored?.markdown).toBe(input);
    expect(stored?.title).toContain('原文原样保存');
    expect(stored?.source.label).toContain('保存原文');
    expect((await db.aiSessions.get('session-failed'))?.status).toBe('saved');
  });

  it('does not allow the raw fallback for a non-failed session', async () => {
    const type = await setup();
    await db.aiSessions.put(makeSession('session-ready', type, 'ready'));
    await expect(saveSessionAsRaw('session-ready')).rejects.toThrow(/只有失败的/);
  });
});
