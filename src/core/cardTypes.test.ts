import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { createCardType, deleteCardType } from './cardTypes';
import { createCard } from './cards';
import { type FieldDef } from './types';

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

describe('card type service', () => {
  it('generates distinct keys for fields without explicit keys', async () => {
    const fields: FieldDef[] = [
      { key: '', label: '核心公式', kind: 'latex', required: true },
      { key: '', label: '适用条件', kind: 'text', required: false },
    ];
    const type = await createCardType({
      name: '公式卡',
      icon: '📐',
      color: '#0d9488',
      defaultFields: fields,
      defaultTagIds: [],
      allowSubCards: true,
    });
    expect(type.defaultFields).toHaveLength(2);
    expect(new Set(type.defaultFields.map((field) => field.key)).size).toBe(2);
  });

  it('rejects duplicate field keys and duplicate type names', async () => {
    await expect(
      createCardType({
        name: '重复字段',
        icon: '📐',
        color: '#0d9488',
        defaultFields: [
          { key: 'dup', label: '一', kind: 'text', required: false },
          { key: 'dup', label: '二', kind: 'text', required: false },
        ],
        defaultTagIds: [],
        allowSubCards: true,
      }),
    ).rejects.toThrow(/重复/);
    const first = await createCardType({
      name: '公式卡',
      icon: '📐',
      color: '#0d9488',
      defaultFields: [],
      defaultTagIds: [],
      allowSubCards: true,
    });
    expect(first.name).toBe('公式卡');
    await expect(
      createCardType({
        name: '公式卡',
        icon: '📐',
        color: '#0d9488',
        defaultFields: [],
        defaultTagIds: [],
        allowSubCards: true,
      }),
    ).rejects.toThrow(/同名/);
  });

  it('requires a migration target and moves cards when a type is deleted', async () => {
    const formula = await createCardType({
      name: '公式卡',
      icon: '📐',
      color: '#0d9488',
      defaultFields: [],
      defaultTagIds: [],
      allowSubCards: true,
    });
    const other = await createCardType({
      name: '知识卡',
      icon: '📚',
      color: '#4f46e5',
      defaultFields: [],
      defaultTagIds: [],
      allowSubCards: true,
    });
    const card = await createCard({ cardTypeId: formula.id, title: '待迁移' });
    await expect(deleteCardType(formula.id)).rejects.toThrow(/迁移/);
    await deleteCardType(formula.id, other.id);
    expect((await db.cards.get(card.id))?.cardTypeId).toBe(other.id);
    expect(await db.cardTypes.get(formula.id)).toBeUndefined();
    await expect(deleteCardType(other.id)).rejects.toThrow(/至少/);
  });
});
