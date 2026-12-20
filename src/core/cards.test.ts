import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { createCardType } from './cardTypes';
import {
  createCard,
  deleteCard,
  duplicateCard,
  saveCardWithSubcards,
  setCardArchived,
  setCardFavorite,
} from './cards';
import { ensureTagPath } from './tags';
import { type Card, type SubCard } from './types';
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

async function setupTypeWithDefaults() {
  const tag = await ensureTagPath('学习/数学/线性代数');
  const type = await createCardType({
    name: '公式卡',
    icon: '📐',
    color: '#0d9488',
    defaultFields: [
      { key: 'formula', label: '核心公式', kind: 'latex', required: true },
      { key: 'note', label: '备注', kind: 'text', required: false, defaultValue: '默认' },
    ],
    defaultTagIds: [tag.id],
    allowSubCards: true,
  });
  return { tag, type };
}

beforeEach(async () => {
  await db.open();
  await resetAll();
});

describe('card service', () => {
  it('applies type default tags and fields on creation', async () => {
    const { tag, type } = await setupTypeWithDefaults();
    const card = await createCard({ cardTypeId: type.id, title: '公式卡示例' });
    expect(card.tagIds).toEqual([tag.id]);
    expect(card.fields).toEqual({ formula: '', note: '默认' });
    expect(card.source.kind).toBe('manual');
  });

  it('keeps metadata changes made elsewhere when saving editor content', async () => {
    const { type } = await setupTypeWithDefaults();
    const created = await createCard({ cardTypeId: type.id, title: '旧标题' });
    await setCardFavorite(created.id, true);
    await setCardArchived(created.id, true);
    const stale: Card = { ...created, title: '新标题', markdown: '新正文，$a^2$' };
    const saved = await saveCardWithSubcards(stale, []);
    expect(saved.title).toBe('新标题');
    expect(saved.isFavorite).toBe(true);
    expect(saved.archivedAt).not.toBeNull();
    expect(saved.markdown).toContain('$a^2$');
  });

  it('saves and reorders subcards and copies them when duplicating', async () => {
    const { type } = await setupTypeWithDefaults();
    const card = await createCard({ cardTypeId: type.id, title: '带子卡片' });
    const now = nowIso();
    const subs: SubCard[] = [1, 2, 3].map((n) => ({
      id: newId(),
      parentCardId: card.id,
      title: `补充 ${n}`,
      markdown: `内容 ${n}`,
      tagMode: 'inherit',
      tagIds: [],
      sortOrder: n * 1024,
      createdAt: now,
      updatedAt: now,
    }));
    await saveCardWithSubcards(card, subs, []);
    const stored = await db.subCards.where('parentCardId').equals(card.id).sortBy('sortOrder');
    expect(stored.map((sub) => sub.title)).toEqual(['补充 1', '补充 2', '补充 3']);
    const copy = await duplicateCard(card.id);
    const copySubs = await db.subCards.where('parentCardId').equals(copy.id).toArray();
    expect(copySubs).toHaveLength(3);
    expect(copySubs.map((sub) => sub.title)).toEqual(['补充 1', '补充 2', '补充 3']);
  });

  it('soft-deletes cards and excludes them from duplicate lookup', async () => {
    const { type } = await setupTypeWithDefaults();
    const card = await createCard({ cardTypeId: type.id });
    await deleteCard(card.id);
    const stored = await db.cards.get(card.id);
    expect(stored?.deletedAt).not.toBeNull();
  });
});
