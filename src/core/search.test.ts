import { describe, expect, it } from 'vitest';
import { buildSearchDocs, normalizeSearchQuery, searchDocs } from './search';
import { type Card, type SubCard, type Tag } from './types';

const now = '2026-01-01T00:00:00.000Z';

function card(overrides: Partial<Card>): Card {
  return {
    id: 'card-1',
    title: '默认标题',
    markdown: '',
    cardTypeId: 'type-1',
    fields: {},
    tagIds: [],
    sortOrder: 0,
    source: { kind: 'manual' },
    isFavorite: false,
    archivedAt: null,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

const tags: Tag[] = [
  {
    id: 't1',
    name: '学习',
    parentId: null,
    path: '学习',
    color: null,
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 't2',
    name: '数学',
    parentId: 't1',
    path: '学习/数学',
    color: null,
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 't3',
    name: '线性代数',
    parentId: 't2',
    path: '学习/数学/线性代数',
    color: '#4f46e5',
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
  },
];

const cards: Card[] = [
  card({
    id: 'a',
    title: '矩阵的秩',
    markdown: '矩阵的秩是行空间维数。',
    tagIds: ['t3'],
  }),
  card({
    id: 'b',
    title: '光的折射',
    markdown: 'Snell 定律。',
  }),
];

const subs: SubCard[] = [
  {
    id: 's1',
    parentCardId: 'b',
    title: '全反射',
    markdown: '临界角满足 sinθc = n2/n1',
    tagMode: 'custom',
    tagIds: ['t3'],
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
  },
];

describe('search', () => {
  it('finds title, body, tag path, and subcards', () => {
    const docs = buildSearchDocs(cards, subs, tags);
    expect(searchDocs(docs, '矩阵').map((doc) => doc.cardId)).toEqual(['a']);
    expect(searchDocs(docs, '行空间').map((doc) => doc.cardId)).toEqual(['a']);
    expect(searchDocs(docs, '线性代数').map((doc) => doc.cardId)).toEqual(['a', 'b']);
    expect(searchDocs(docs, '临界角').map((doc) => doc.cardId)).toEqual(['b']);
  });

  it('supports multiple whitespace-separated terms as AND', () => {
    const docs = buildSearchDocs(cards, subs, tags);
    expect(searchDocs(docs, '矩阵 维数').map((doc) => doc.cardId)).toEqual(['a']);
    expect(searchDocs(docs, '矩阵 折射')).toEqual([]);
  });

  it('searches subcard inherited tags from their parent card', () => {
    const inherited = buildSearchDocs(cards, [{ ...subs[0], tagMode: 'inherit', tagIds: [] }], tags);
    const docB = inherited.find((doc) => doc.cardId === 'b')!;
    // 父卡片 b 没有标签，因此继承标签为空；卡片 a 仍会因自己的线性代数标签命中。
    expect(searchDocs([docB], '线性代数')).toEqual([]);
  });

  it('ignores deleted cards', () => {
    const docs = buildSearchDocs([{ ...cards[0], deletedAt: now }, cards[1]], subs, tags);
    expect(docs.map((doc) => doc.cardId)).toEqual(['b']);
  });

  it('normalizes query whitespace and case', () => {
    expect(normalizeSearchQuery('  Matrix   Rank ')).toEqual(['matrix', 'rank']);
  });
});
