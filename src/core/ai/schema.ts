import { z } from 'zod';
import { type AIOutput, type CardType, type TagReorgAction } from '../types';
import { normalizeTagPath, uniq } from '../utils';
import { AIError, friendlyAIErrorMessage } from './errors';

const subcardSchema = z.object({
  title: z.string(),
  markdown: z.string(),
});

export const aiOutputSchema = z.object({
  title: z.string().trim().min(1),
  cardType: z.string().trim().min(1),
  markdown: z.string().trim().min(1),
  tags: z.array(z.string()),
  subcards: z.array(subcardSchema),
});

export function stripJsonCodeFence(raw: string): string {
  let text = raw.trim();
  if (text.startsWith('```')) {
    text = text.replace(/^```(?:json)?\s*/i, '').trim();
    text = text.replace(/```\s*$/i, '').trim();
  }
  return text;
}

export function parseAIOutput(raw: string): AIOutput {
  if (!raw.trim()) {
    throw new AIError('AI_EMPTY_RESPONSE', friendlyAIErrorMessage('AI_EMPTY_RESPONSE'));
  }
  let json: unknown;
  try {
    json = JSON.parse(stripJsonCodeFence(raw));
  } catch {
    throw new AIError('AI_INVALID_JSON', friendlyAIErrorMessage('AI_INVALID_JSON'));
  }
  const result = aiOutputSchema.safeParse(json);
  if (!result.success) {
    throw new AIError('AI_SCHEMA_INVALID', friendlyAIErrorMessage('AI_SCHEMA_INVALID'));
  }
  return normalizeAIOutput(result.data);
}

export function normalizeAIOutput(output: AIOutput): AIOutput {
  return {
    title: output.title.trim(),
    cardType: output.cardType.trim(),
    markdown: output.markdown.trim(),
    tags: uniq(
      output.tags
        .map((tag) => normalizeTagPath(tag))
        .filter(Boolean),
    ),
    subcards: output.subcards.map((sub) => ({
      title: sub.title.trim(),
      markdown: sub.markdown.trim(),
    })),
  };
}

export interface ResolveDraftResult {
  draft: AIOutput;
  cardTypeId: string;
  warnings: string[];
}

/**
 * 目标类型由用户选择，优先强制使用；AI 返回的 cardType 仍参与校验。
 * AI 建议的类型与目标不一致时保留目标类型并给出提示，用户可在预览里改。
 */
export function resolveDraftForSession(
  rawDraft: AIOutput,
  cardTypes: CardType[],
  targetCardTypeId: string,
): ResolveDraftResult {
  if (cardTypes.length === 0) throw new Error('还没有可用的卡片类型');
  const draft = normalizeAIOutput(rawDraft);
  const warnings: string[] = [];
  const target = cardTypes.find((type) => type.id === targetCardTypeId);
  const matched = cardTypes.find(
    (type) => type.name.trim().toLocaleLowerCase() === draft.cardType.trim().toLocaleLowerCase(),
  );
  const resolved = target ?? matched ?? cardTypes[0];
  if (!target) warnings.push('原先选择的卡片类型已不存在，已改用可用类型。');
  if (matched && target && matched.id !== target.id) {
    warnings.push(`AI 建议使用“${matched.name}”，已保留你选择的目标类型“${target.name}”，可在预览中修改。`);
  } else if (!matched && target) {
    warnings.push(`AI 返回的卡片类型“${draft.cardType}”不在可选类型中，已使用目标类型“${target.name}”。`);
  }
  return {
    draft: {
      ...draft,
      cardType: resolved.name,
    },
    cardTypeId: resolved.id,
    warnings,
  };
}

const tagActionSchema = z.object({
  type: z.string(),
  from: z.array(z.string()).default([]),
  to: z.string().default(''),
  reason: z.string().optional(),
});

const assistantResponseSchema = z.object({
  reply: z.string().trim().min(1),
  remember: z.string().nullish(),
  tagActions: z.array(tagActionSchema).optional(),
});

export interface AssistantResponse {
  reply: string;
  remember?: string;
  tagActions: TagReorgAction[];
}

/** 解析对话助手的回复：reply 必填，remember / tagActions 可选 */
export function parseAssistantResponse(raw: string): AssistantResponse {
  if (!raw.trim()) {
    throw new AIError('AI_EMPTY_RESPONSE', friendlyAIErrorMessage('AI_EMPTY_RESPONSE'));
  }
  let json: unknown;
  try {
    json = JSON.parse(stripJsonCodeFence(raw));
  } catch {
    throw new AIError('AI_INVALID_JSON', friendlyAIErrorMessage('AI_INVALID_JSON'));
  }
  const result = assistantResponseSchema.safeParse(json);
  if (!result.success) {
    throw new AIError('AI_SCHEMA_INVALID', friendlyAIErrorMessage('AI_SCHEMA_INVALID'));
  }
  const data = result.data;
  // 不合法的建议直接丢弃，不影响整条回复
  const actions = (data.tagActions ?? [])
    .map((action) => ({
      type: action.type,
      from: action.from.map((x) => x.trim()).filter(Boolean),
      to: action.to.trim(),
      reason: action.reason?.trim() || undefined,
    }))
    .filter((action) => {
      if (action.type !== 'merge' && action.type !== 'rename' && action.type !== 'move') return false;
      if (!action.to || action.from.length === 0) return false;
      if (action.type !== 'merge' && action.from.length !== 1) return false;
      return true;
    });
  return {
    reply: data.reply.trim(),
    remember: data.remember?.trim() || undefined,
    tagActions: actions.map((action) => ({
      type: action.type as TagReorgAction['type'],
      from: action.from,
      to: action.to,
      reason: action.reason,
    })),
  };
}
