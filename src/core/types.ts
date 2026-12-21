export const APP_NAME = '拾页';
export const APP_TAGLINE = 'AI 对话记录';
export const DB_NAME = 'shiye-notes';
export const SECRET_DB_NAME = 'shiye-secrets';
export const EXPORT_FORMAT = 'ai-card-notes';
export const EXPORT_VERSION = 1;

export type ISODate = string;

export type SourceKind = 'manual' | 'ai' | 'import';

export interface SourceInfo {
  kind: SourceKind;
  ref?: string;
  label?: string;
}

export type FieldKind = 'text' | 'markdown' | 'latex' | 'number' | 'select';

export interface FieldDef {
  key: string;
  label: string;
  kind: FieldKind;
  required: boolean;
  options?: string[];
  defaultValue?: string;
}

export interface Card {
  id: string;
  title: string;
  markdown: string;
  cardTypeId: string;
  fields: Record<string, string>;
  tagIds: string[];
  /** 预留给未来的卡片集，不用于子卡片。 */
  parentId?: string | null;
  sortOrder: number;
  source: SourceInfo;
  isFavorite: boolean;
  archivedAt: ISODate | null;
  deletedAt: ISODate | null;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export type SubCardTagMode = 'inherit' | 'custom';

export interface SubCard {
  id: string;
  parentCardId: string;
  title: string;
  markdown: string;
  tagMode: SubCardTagMode;
  tagIds: string[];
  sortOrder: number;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface CardType {
  id: string;
  name: string;
  icon: string;
  color: string;
  defaultFields: FieldDef[];
  defaultTagIds: string[];
  allowSubCards: boolean;
  allowNestedSubCards: boolean;
  sortOrder: number;
  isBuiltin: boolean;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface Tag {
  id: string;
  name: string;
  parentId: string | null;
  path: string;
  color: string | null;
  sortOrder: number;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export type AISessionStatus = 'generating' | 'ready' | 'failed' | 'saved' | 'discarded';

export interface AIOutput {
  title: string;
  cardType: string;
  markdown: string;
  tags: string[];
  subcards: Array<{ title: string; markdown: string }>;
}

export interface AISession {
  id: string;
  inputText: string;
  outputJson: AIOutput | null;
  draftJson: AIOutput | null;
  status: AISessionStatus;
  targetCardTypeId: string;
  targetTagIds: string[];
  /** 本次整理的补充说明（用户在 AI 整理页临时填写） */
  instructions?: string;
  model: string;
  temperature: number;
  stream: boolean;
  errorCode: string | null;
  errorMessage: string | null;
  savedCardIds: string[];
  resolvedCardTypeId: string | null;
  warnings: string[];
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface AppSettings {
  model: string;
  temperature: number;
  stream: boolean;
  /** 用户给 AI 的整理规则：怎么分类、怎么打标签、怎么排版 */
  organizeRules?: string;
}

/** AI 对标签库的重整建议 */
export interface TagReorgAction {
  type: 'merge' | 'rename' | 'move';
  from: string[];
  to: string;
  reason?: string;
}

/** 助手对话的一条消息 */
export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  remember?: string;
  rememberSaved?: boolean;
  tagActions?: TagReorgAction[];
  reorgDone?: boolean;
  createdAt: ISODate;
  status?: 'ok' | 'error';
}

export interface SearchDoc {
  cardId: string;
  title: string;
  titleLower: string;
  markdown: string;
  markdownLower: string;
  subcards: string;
  subcardsLower: string;
  tagPaths: string[];
  tagText: string;
  tagTextLower: string;
  subcardTagText: string;
  subcardTagTextLower: string;
  allLower: string;
  archived: boolean;
  isFavorite: boolean;
}

export interface ExportPayload {
  format: typeof EXPORT_FORMAT;
  version: typeof EXPORT_VERSION;
  exportedAt: ISODate;
  data: {
    cardTypes: CardType[];
    tags: Tag[];
    cards: Card[];
    subCards: SubCard[];
  };
}

export const DEFAULT_SETTINGS: AppSettings = {
  model: 'deepseek-chat',
  temperature: 0.2,
  stream: true,
};

export const DEFAULT_TYPE_COLOR = '#4f46e5';

export const ICON_PRESETS = ['📚', '📐', '💡', '📝', '🧪', '🧩', '🗂️', '🎯', '🪄', '🔭'];

export const COLOR_PRESETS = [
  '#4f46e5',
  '#0d9488',
  '#2563eb',
  '#db2777',
  '#ea580c',
  '#ca8a04',
  '#7c3aed',
  '#475569',
];
