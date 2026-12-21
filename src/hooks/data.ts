import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, getSettings } from '@/core/db';
import { hasApiKey } from '@/core/secrets';
import {
  type AISession,
  type AppSettings,
  type AssistantMessage,
  type Card,
  type CardType,
  type SubCard,
  type Tag,
} from '@/core/types';
import { uniq } from '@/core/utils';

export interface LibraryData {
  cards: Card[];
  cardTypes: CardType[];
  tags: Tag[];
  subCards: SubCard[];
}

export function useLibraryData(): LibraryData | undefined {
  return useLiveQuery(async () => {
    const [cards, cardTypes, tags, subCards] = await Promise.all([
      db.cards.toArray(),
      db.cardTypes.toArray(),
      db.tags.toArray(),
      db.subCards.toArray(),
    ]);
    return { cards, cardTypes, tags, subCards };
  }, []);
}

export function useCardTypes(): CardType[] | undefined {
  return useLiveQuery(
    () => db.cardTypes.orderBy('sortOrder').toArray(),
    [],
  );
}

export function useTags(): Tag[] | undefined {
  return useLiveQuery(() => db.tags.toArray(), []);
}

export function useCards(): Card[] | undefined {
  return useLiveQuery(() => db.cards.toArray(), []);
}

export function useSubCards(): SubCard[] | undefined {
  return useLiveQuery(() => db.subCards.toArray(), []);
}

export function useAllAISessions(): AISession[] | undefined {
  return useLiveQuery(() => db.aiSessions.orderBy('createdAt').reverse().toArray(), []);
}

export function useAISession(sessionId: string | undefined): AISession | undefined {
  return useLiveQuery(
    async () => (sessionId ? await db.aiSessions.get(sessionId) : undefined),
    [sessionId],
  );
}

export function useAssistantMessages(): AssistantMessage[] | undefined {
  return useLiveQuery(() => db.assistantMessages.orderBy('createdAt').toArray(), []);
}

export function useSettings(): AppSettings | undefined {
  return useLiveQuery(() => getSettings(), []);
}

export function useApiKeyPresent(): { present: boolean | null; refresh: () => void } {
  const [present, setPresent] = useState<boolean | null>(null);
  const refresh = useCallback(() => {
    void hasApiKey().then(setPresent);
  }, []);
  useEffect(() => {
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refresh]);
  return { present, refresh };
}

export function useDebouncedValue<T>(value: T, delay = 150): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function useRecentTagIds(limit = 8): string[] {
  return (
    useLiveQuery(async () => {
      const recentCards = await db.cards.orderBy('updatedAt').reverse().limit(80).toArray();
      const ids = uniq(
        recentCards
          .filter((card) => !card.deletedAt)
          .flatMap((card) => card.tagIds),
      );
      return ids.slice(0, limit);
    }, [limit]) ?? []
  );
}
