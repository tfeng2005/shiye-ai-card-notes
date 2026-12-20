import { type Card, type SearchDoc, type SubCard, type Tag } from './types';

function norm(text: string): string {
  return text.normalize('NFC').toLocaleLowerCase();
}

export function buildSearchDocs(cards: Card[], subCards: SubCard[], tags: Tag[]): SearchDoc[] {
  const tagById = new Map(tags.map((tag) => [tag.id, tag]));
  const subsByCard = new Map<string, SubCard[]>();
  for (const sub of subCards) {
    const list = subsByCard.get(sub.parentCardId) ?? [];
    list.push(sub);
    subsByCard.set(sub.parentCardId, list);
  }

  return cards
    .filter((card) => !card.deletedAt)
    .map((card) => {
      const cardPaths = card.tagIds
        .map((id) => tagById.get(id)?.path)
        .filter((path): path is string => Boolean(path));
      const subs = (subsByCard.get(card.id) ?? []).sort((a, b) => a.sortOrder - b.sortOrder);
      const subcardContent = subs
        .map((sub) => `${sub.title}\n${sub.markdown}`)
        .join('\n');
      const subcardTags: string[] = [];
      for (const sub of subs) {
        const effectiveIds = sub.tagMode === 'custom' ? sub.tagIds : card.tagIds;
        for (const id of effectiveIds) {
          const path = tagById.get(id)?.path;
          if (path) subcardTags.push(path);
        }
      }
      const uniqueSubTags = Array.from(new Set(subcardTags));
      const tagText = cardPaths.join(' ');
      const subcardTagText = uniqueSubTags.join(' ');
      const allText = [
        card.title,
        card.markdown,
        tagText,
        subcardContent,
        subcardTagText,
      ].join('\n');
      return {
        cardId: card.id,
        title: card.title,
        titleLower: norm(card.title),
        markdown: card.markdown,
        markdownLower: norm(card.markdown),
        subcards: subcardContent,
        subcardsLower: norm(subcardContent),
        tagPaths: cardPaths,
        tagText,
        tagTextLower: norm(tagText),
        subcardTagText,
        subcardTagTextLower: norm(subcardTagText),
        allLower: norm(allText),
        archived: Boolean(card.archivedAt),
        isFavorite: card.isFavorite,
      };
    });
}

export function normalizeSearchQuery(query: string): string[] {
  return query
    .trim()
    .normalize('NFC')
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

export function searchDocs(docs: SearchDoc[], query: string): SearchDoc[] {
  const terms = normalizeSearchQuery(query);
  if (terms.length === 0) return docs;
  return docs.filter((doc) => terms.every((term) => doc.allLower.includes(term)));
}

export function searchCards(
  cards: Card[],
  subCards: SubCard[],
  tags: Tag[],
  query: string,
): SearchDoc[] {
  return searchDocs(buildSearchDocs(cards, subCards, tags), query);
}
