import { db, getSettings, updateSettings } from '../db';
import { getApiKey } from '../secrets';
import {
  type AssistantMessage,
  type CardType,
  type Tag,
  type TagReorgAction,
} from '../types';
import { newId, nowIso } from '../utils';
import { sortTagsByPath, applyTagReorg, type TagReorgResult } from '../tags';
import { callAssistantChat } from './client';
import { AIError, friendlyAIErrorMessage, toAIError } from './errors';
import { buildAssistantSystemPrompt } from './prompt';
import { parseAssistantResponse } from './schema';

const HISTORY_LIMIT = 16;

function describeType(type: CardType): string {
  return type.defaultFields.length > 0
    ? type.defaultFields.map((field) => field.label).join('、')
    : '自由结构化的知识卡片';
}

export async function listAssistantMessages(): Promise<AssistantMessage[]> {
  const rows = await db.assistantMessages.orderBy('createdAt').toArray();
  return rows;
}

export async function clearAssistantMessages(): Promise<void> {
  await db.assistantMessages.clear();
}

export interface AssistantReply {
  reply: string;
  remember?: string;
  tagActions: TagReorgAction[];
}

/** 发送一条用户消息，调用 AI，把回复与建议写入本地 */
export async function sendAssistantMessage(text: string): Promise<AssistantReply> {
  const content = text.trim();
  if (!content) throw new Error('请输入内容');
  const [settings, types, tags] = await Promise.all([
    getSettings(),
    db.cardTypes.toArray(),
    db.tags.toArray(),
  ]);
  const apiKey = await getApiKey();
  if (!apiKey) throw new AIError('AI_NO_KEY', friendlyAIErrorMessage('AI_NO_KEY'), false);

  await db.assistantMessages.add({
    id: newId(),
    role: 'user',
    content,
    createdAt: nowIso(),
  });

  const history = (await db.assistantMessages.orderBy('createdAt').toArray())
    .slice(-HISTORY_LIMIT)
    .map((message) => ({ role: message.role, content: message.content }));

  const systemPrompt = buildAssistantSystemPrompt({
    rules: settings.organizeRules,
    cardTypes: types.map((type) => ({ id: type.id, name: type.name, description: describeType(type) })),
    tagPaths: sortTagsByPath(tags).map((tag) => tag.path),
  });

  try {
    const raw = await callAssistantChat({
      apiKey,
      model: settings.model,
      temperature: settings.temperature,
      stream: false,
      systemPrompt,
      history,
    });
    const parsed = parseAssistantResponse(raw);
    await db.assistantMessages.add({
      id: newId(),
      role: 'assistant',
      content: parsed.reply,
      remember: parsed.remember,
      tagActions: parsed.tagActions.length ? parsed.tagActions : undefined,
      createdAt: nowIso(),
      status: 'ok',
    });
    return parsed;
  } catch (error) {
    const aiError = toAIError(error);
    await db.assistantMessages.add({
      id: newId(),
      role: 'assistant',
      content: aiError.message,
      createdAt: nowIso(),
      status: 'error',
    });
    throw aiError;
  }
}

/** 把 AI 建议的规则保存为全局整理规则 */
export async function saveOrganizeRules(rules: string): Promise<void> {
  await updateSettings({ organizeRules: rules.trim() || undefined });
}

/** 执行 AI 建议的标签重整 */
export async function runTagReorg(actions: TagReorgAction[]): Promise<TagReorgResult[]> {
  return applyTagReorg(actions);
}

/** 给标签打上卡片数量，供助手提示词和预览使用 */
export async function tagCounts(): Promise<Map<string, number>> {
  const [tags, cards, subCards] = await Promise.all([
    db.tags.toArray(),
    db.cards.toArray(),
    db.subCards.toArray(),
  ]);
  const counts = new Map<string, number>();
  for (const tag of tags) counts.set(tag.path, 0);
  for (const card of cards) {
    for (const tagId of card.tagIds) {
      const tag = tags.find((t) => t.id === tagId);
      if (tag) counts.set(tag.path, (counts.get(tag.path) ?? 0) + 1);
    }
  }
  for (const sub of subCards) {
    for (const tagId of sub.tagIds) {
      const tag = tags.find((t) => t.id === tagId);
      if (tag) counts.set(tag.path, (counts.get(tag.path) ?? 0) + 1);
    }
  }
  return counts;
}
