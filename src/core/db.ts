import Dexie, { type Table } from 'dexie';
import {
  APP_NAME,
  DB_NAME,
  DEFAULT_SETTINGS,
  DEFAULT_TYPE_COLOR,
  type AISession,
  type AppSettings,
  type AssistantMessage,
  type Card,
  type CardType,
  type SubCard,
  type Tag,
} from './types';
import { newId, nowIso } from './utils';

export interface SettingRow {
  key: string;
  value: AppSettings;
}

export class AppDatabase extends Dexie {
  cards!: Table<Card, string>;
  subCards!: Table<SubCard, string>;
  cardTypes!: Table<CardType, string>;
  tags!: Table<Tag, string>;
  aiSessions!: Table<AISession, string>;
  assistantMessages!: Table<AssistantMessage, string>;
  settings!: Table<SettingRow, string>;

  constructor() {
    super(DB_NAME);
    this.version(1).stores({
      cards: 'id, updatedAt, createdAt, cardTypeId, sortOrder, *tagIds',
      subCards: 'id, parentCardId, sortOrder',
      cardTypes: 'id, name, sortOrder',
      tags: 'id, parentId, path, sortOrder',
      aiSessions: 'id, createdAt, status',
      settings: 'key',
    });
    this.version(2).stores({
      cards: 'id, updatedAt, createdAt, cardTypeId, sortOrder, *tagIds',
      subCards: 'id, parentCardId, sortOrder',
      cardTypes: 'id, name, sortOrder',
      tags: 'id, parentId, path, sortOrder',
      aiSessions: 'id, createdAt, status',
      assistantMessages: 'id, createdAt',
      settings: 'key',
    });
  }
}

export const db = new AppDatabase();

export async function getSettings(): Promise<AppSettings> {
  const row = await db.settings.get('app');
  const stored = row?.value as Partial<AppSettings> | undefined;
  return {
    ...DEFAULT_SETTINGS,
    ...(stored ?? {}),
  };
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getSettings();
  const next: AppSettings = { ...current, ...patch };
  await db.settings.put({ key: 'app', value: next });
  return next;
}

export async function ensureInitialData(): Promise<void> {
  await db.transaction('rw', db.cardTypes, db.settings, async () => {
    if ((await db.cardTypes.count()) === 0) {
      const now = nowIso();
      const knowledge: CardType = {
        id: newId(),
        name: '知识卡',
        icon: '📚',
        color: DEFAULT_TYPE_COLOR,
        defaultFields: [],
        defaultTagIds: [],
        allowSubCards: true,
        allowNestedSubCards: false,
        sortOrder: 0,
        isBuiltin: true,
        createdAt: now,
        updatedAt: now,
      };
      await db.cardTypes.add(knowledge);
    }
    if (!(await db.settings.get('app'))) {
      await db.settings.put({ key: 'app', value: { ...DEFAULT_SETTINGS } });
    }
  });
}

/**
 * 生成过程中关闭页面会造成 generating 会话悬挂。
 * 应用启动时把它们放回失败态，原文仍保留，可重试。
 */
export async function recoverInterruptedSessions(): Promise<void> {
  const generating = await db.aiSessions.where('status').equals('generating').toArray();
  if (generating.length === 0) return;
  const now = nowIso();
  await db.aiSessions.bulkPut(
    generating.map((session) => ({
      ...session,
      status: 'failed' as const,
      errorCode: 'AI_INTERRUPTED',
      errorMessage: '生成过程被中断，原文已保留。可以重试，或直接保存为普通卡片。',
      updatedAt: now,
    })),
  );
}

let initPromise: Promise<void> | null = null;

export async function initializeApp(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      await db.open();
      await ensureInitialData();
      await recoverInterruptedSessions();
    })();
  }
  return initPromise;
}

export function resetInitForTests(): void {
  initPromise = null;
}

export async function clearAllContent(): Promise<void> {
  await db.transaction(
    'rw',
    [db.cards, db.subCards, db.cardTypes, db.tags, db.aiSessions, db.settings],
    async () => {
      await Promise.all([
        db.cards.clear(),
        db.subCards.clear(),
        db.cardTypes.clear(),
        db.tags.clear(),
        db.aiSessions.clear(),
        db.settings.clear(),
      ]);
    },
  );
  await ensureInitialData();
}

export function appLabel(): string {
  return APP_NAME;
}
