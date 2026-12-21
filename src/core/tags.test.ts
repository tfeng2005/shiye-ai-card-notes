import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import {
  applyTagReorg,
  createTag,
  deleteTag,
  ensureTagPaths,
  mergeTags,
  updateTag,
} from './tags';
import { type Card, type SubCard } from './types';

const now = '2026-01-01T00:00:00.000Z';

async function resetTables() {
  await Promise.all([
    db.tags.clear(),
    db.cards.clear(),
    db.subCards.clear(),
    db.cardTypes.clear(),
    db.aiSessions.clear(),
    db.settings.clear(),
  ]);
}

function makeCard(id: string, tagIds: string[]): Card {
  return {
    id,
    title: id,
    markdown: '',
    cardTypeId: 'type',
    fields: {},
    tagIds,
    sortOrder: 0,
    source: { kind: 'manual' },
    isFavorite: false,
    archivedAt: null,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

function makeSubCard(id: string, tagIds: string[]): SubCard {
  return {
    id,
    parentCardId: 'card',
    title: id,
    markdown: '',
    tagMode: 'custom',
    tagIds,
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
  };
}

async function tree() {
  await db.open();
  await resetTables();
  const study = await createTag({ name: '学习' });
  const math = await createTag({ name: '数学', parentId: study.id });
  const algebra = await createTag({ name: '线性代数', parentId: math.id });
  return { study, math, algebra };
}

beforeEach(async () => {
  await db.open();
  await resetTables();
});

describe('tag service', () => {
  it('creates nested paths and rejects duplicate siblings', async () => {
    const { study, algebra } = await tree();
    expect(algebra.path).toBe('学习/数学/线性代数');
    await expect(createTag({ name: '数学', parentId: study.id })).rejects.toThrow(
      /同名标签/,
    );
  });

  it('recomputes descendant paths when renaming or moving', async () => {
    const { study, algebra } = await tree();
    await updateTag(study.id, { name: '知识' });
    let tags = await db.tags.toArray();
    expect(tags.find((tag) => tag.id === algebra.id)?.path).toBe('知识/数学/线性代数');
    await updateTag(algebra.id, { parentId: null });
    tags = await db.tags.toArray();
    expect(tags.find((tag) => tag.id === algebra.id)?.path).toBe('线性代数');
  });

  it('rejects moving a tag under itself/descendant', async () => {
    const { algebra } = await tree();
    const math = (await db.tags.toArray()).find((tag) => tag.name === '数学')!;
    await expect(updateTag(math.id, { parentId: algebra.id })).rejects.toThrow(/子标签|自己/);
  });

  it('reuses an existing path and creates missing parents', async () => {
    await tree();
    const existing = await db.tags.toArray();
    const { newTags, leafIds } = ensureTagPaths(existing, ['学习/物理/电磁学', '学习/物理']);
    expect(newTags.map((tag) => tag.path).sort()).toEqual(['学习/物理', '学习/物理/电磁学']);
    expect(leafIds).toHaveLength(2);
    await db.tags.bulkPut(newTags);
    expect(await db.tags.where('path').equals('学习/物理/电磁学').count()).toBe(1);
  });

  it('merges nested tags and resolves same-name descendants recursively', async () => {
    const physics = await createTag({ name: '物理' });
    const mechanics = await createTag({ name: '力学', parentId: physics.id });
    const newton = await createTag({ name: '牛顿定律', parentId: mechanics.id });
    const target = await createTag({ name: '学习' });
    const targetMechanics = await createTag({ name: '力学', parentId: target.id });
    const card: Card = { ...makeCard('card', [physics.id, mechanics.id, newton.id]), tagIds: [physics.id, mechanics.id, newton.id] };
    const sub: SubCard = { ...makeSubCard('sub', [physics.id]), id: 'sub' };
    await db.cards.put(card);
    await db.subCards.put(sub);

    await mergeTags(physics.id, target.id);
    const tags = await db.tags.toArray();
    const byId = new Map(tags.map((tag) => [tag.id, tag]));
    expect(byId.has(physics.id)).toBe(false);
    expect(byId.has(mechanics.id)).toBe(false);
    expect(byId.get(newton.id)?.path).toBe('学习/力学/牛顿定律');
    expect(byId.get(targetMechanics.id)?.path).toBe('学习/力学');
    const savedCard = await db.cards.get('card');
    expect(savedCard?.tagIds).toEqual([target.id, targetMechanics.id, newton.id]);
    const savedSub = await db.subCards.get('sub');
    expect(savedSub?.tagIds).toEqual([target.id]);
  });

  it('deletes a parent tag by promoting or cascading children without deleting cards', async () => {
    const { study, math, algebra } = await tree();
    const geometry = await createTag({ name: '几何', parentId: math.id });
    await db.cards.put(makeCard('card', [study.id, math.id, algebra.id, geometry.id]));
    await deleteTag(math.id, 'promote');
    let tags = await db.tags.toArray();
    expect(tags.find((tag) => tag.id === algebra.id)?.path).toBe('学习/线性代数');
    expect(tags.find((tag) => tag.id === geometry.id)?.path).toBe('学习/几何');
    expect((await db.cards.get('card'))?.tagIds).toEqual([study.id, algebra.id, geometry.id]);
    await deleteTag(algebra.id, 'cascade');
    tags = await db.tags.toArray();
    expect(tags.some((tag) => tag.id === algebra.id)).toBe(false);
    expect((await db.cards.get('card'))?.tagIds).not.toContain(algebra.id);
  });

  it('blocks merge into own descendant', async () => {
    const { study, math } = await tree();
    await expect(mergeTags(study.id, math.id)).rejects.toThrow(/子标签/);
  });
});

describe('applyTagReorg（AI 标签重整）', () => {
  beforeEach(async () => {
    await resetTables();
  });

  it('合并：把来源标签的卡片引用并到目标，来源消失', async () => {
    const a = await createTag({ name: '数学', parentId: null });
    const b = await createTag({ name: '线代', parentId: null });
    await db.cards.bulkPut([makeCard('c1', [a.id]), makeCard('c2', [a.id, b.id])]);
    const results = await applyTagReorg([
      { type: 'merge', from: [a.path], to: b.path },
    ]);
    expect(results[0].ok).toBe(true);
    const tags = await db.tags.toArray();
    expect(tags.some((t) => t.id === a.id)).toBe(false);
    const c1 = await db.cards.get('c1');
    expect(c1?.tagIds).toEqual([b.id]);
  });

  it('改名/移动：把标签挂到新路径下，卡片不变', async () => {
    const t = await createTag({ name: '单词', parentId: null });
    await db.cards.put(makeCard('c1', [t.id]));
    const results = await applyTagReorg([
      { type: 'rename', from: [t.path], to: '英语/词汇' },
    ]);
    expect(results[0].ok).toBe(true);
    const updated = await db.tags.get(t.id);
    expect(updated?.path).toBe('英语/词汇');
    const c1 = await db.cards.get('c1');
    expect(c1?.tagIds).toEqual([t.id]);
    expect(c1?.markdown).toBe('');
  });

  it('找不到标签时该条失败，不中断后面的条目', async () => {
    const t = await createTag({ name: '英语', parentId: null });
    const results = await applyTagReorg([
      { type: 'rename', from: ['不存在的标签'], to: 'x' },
      { type: 'rename', from: [t.path], to: '语言/英语' },
    ]);
    expect(results[0].ok).toBe(false);
    expect(results[1].ok).toBe(true);
  });
});
