import { create } from 'zustand';
import { db, getSettings } from '../db';
import { getApiKey } from '../secrets';
import { prepareSessionForRetry } from '../sessions';
import { type AIOutput, type AISession, type CardType, type Tag } from '../types';
import { uniq } from '../utils';
import { callDeepSeek } from './client';
import { AIError, friendlyAIErrorMessage, toAIError } from './errors';
import { buildAIRequestPayload } from './prompt';
import { parseAIOutput, resolveDraftForSession } from './schema';

interface GenerationProgressState {
  progress: Record<string, string>;
  setProgress: (sessionId: string, text: string) => void;
  clearProgress: (sessionId: string) => void;
  clearAllProgress: () => void;
}

export const useAIGenerationStore = create<GenerationProgressState>((set) => ({
  progress: {},
  setProgress: (sessionId, text) =>
    set((state) => ({
      progress: { ...state.progress, [sessionId]: text },
    })),
  clearProgress: (sessionId) =>
    set((state) => {
      if (!(sessionId in state.progress)) return state;
      const next = { ...state.progress };
      delete next[sessionId];
      return { progress: next };
    }),
  clearAllProgress: () => set({ progress: {} }),
}));

interface ActiveGeneration {
  controller: AbortController;
  promise: Promise<void>;
}

const activeGenerations = new Map<string, ActiveGeneration>();

function pickTargetType(
  session: AISession,
  types: CardType[],
  tags: Tag[],
): { targetCardTypeId: string; targetTagIds: string[] } {
  if (types.length === 0) throw new AIError('AI_UNKNOWN', '还没有可用的卡片类型，请先创建卡片类型。', false);
  const tagIds = new Set(tags.map((tag) => tag.id));
  let targetCardTypeId = session.targetCardTypeId;
  let targetTagIds = session.targetTagIds.filter((id) => tagIds.has(id));
  if (!types.some((type) => type.id === targetCardTypeId)) {
    const fallback = types[0];
    targetCardTypeId = fallback.id;
    targetTagIds = uniq([
      ...fallback.defaultTagIds.filter((id) => tagIds.has(id)),
      ...targetTagIds,
    ]);
  }
  return { targetCardTypeId, targetTagIds };
}

async function runGeneration(sessionId: string, controller: AbortController): Promise<void> {
  const store = useAIGenerationStore.getState();
  store.setProgress(sessionId, '');
  let failureTarget: { targetCardTypeId: string; targetTagIds: string[] } | null = null;
  try {
    const initial = await db.aiSessions.get(sessionId);
    if (!initial) return;
    if (initial.status === 'saved' || initial.status === 'discarded' || initial.status === 'ready') return;
    if (initial.status !== 'generating') {
      throw new AIError('AI_UNKNOWN', '会话状态异常，请重新开始整理。', true);
    }
    const [types, tags] = await Promise.all([db.cardTypes.toArray(), db.tags.toArray()]);
    if (types.length === 0) {
      throw new AIError('AI_UNKNOWN', '还没有可用的卡片类型，请先创建卡片类型。', false);
    }
    failureTarget = pickTargetType(initial, types, tags);
    const requestSession: AISession = {
      ...initial,
      targetCardTypeId: failureTarget.targetCardTypeId,
      targetTagIds: failureTarget.targetTagIds,
    };
    const appSettings = await getSettings();
    const request = buildAIRequestPayload(requestSession, types, tags, appSettings.organizeRules);
    const apiKey = await getApiKey();
    if (!apiKey) {
      throw new AIError('AI_NO_KEY', friendlyAIErrorMessage('AI_NO_KEY'), false);
    }
    const raw = await callDeepSeek({
      apiKey,
      model: initial.model,
      temperature: initial.temperature,
      stream: initial.stream,
      request,
      signal: controller.signal,
      onDelta: (accumulated) => {
        useAIGenerationStore.getState().setProgress(sessionId, accumulated);
      },
    });
    const parsed = parseAIOutput(raw);
    const resolved = resolveDraftForSession(parsed, types, failureTarget.targetCardTypeId);
    const latest = await db.aiSessions.get(sessionId);
    if (!latest) return;
    if (latest.status !== 'generating') return;
    await db.aiSessions.put({
      ...latest,
      status: 'ready',
      outputJson: parsed,
      draftJson: resolved.draft,
      resolvedCardTypeId: resolved.cardTypeId,
      warnings: resolved.warnings,
      targetCardTypeId: failureTarget.targetCardTypeId,
      targetTagIds: failureTarget.targetTagIds,
      errorCode: null,
      errorMessage: null,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    const aiError = toAIError(error);
    try {
      const latest = await db.aiSessions.get(sessionId);
      if (latest && latest.status === 'generating') {
        await db.aiSessions.put({
          ...latest,
          ...(failureTarget ?? {}),
          status: 'failed',
          errorCode: aiError.code,
          errorMessage: aiError.message,
          updatedAt: new Date().toISOString(),
        });
      }
    } catch {
      // 数据库错误不覆盖原始失败信息，也不向界面泄漏底层内容。
    }
  } finally {
    activeGenerations.delete(sessionId);
    useAIGenerationStore.getState().clearProgress(sessionId);
  }
}

export function startGeneration(sessionId: string): Promise<void> {
  if (activeGenerations.has(sessionId)) {
    return activeGenerations.get(sessionId)!.promise;
  }
  const controller = new AbortController();
  const promise = runGeneration(sessionId, controller)
    .catch(() => undefined)
    .finally(() => {
      const current = activeGenerations.get(sessionId);
      if (current?.controller === controller) activeGenerations.delete(sessionId);
      useAIGenerationStore.getState().clearProgress(sessionId);
    });
  activeGenerations.set(sessionId, { controller, promise });
  return promise;
}

export async function retrySessionGeneration(sessionId: string): Promise<void> {
  await prepareSessionForRetry(sessionId);
  void startGeneration(sessionId);
}

export function abortGeneration(sessionId: string): void {
  activeGenerations.get(sessionId)?.controller.abort();
}

export function isGenerationActive(sessionId: string): boolean {
  return activeGenerations.has(sessionId);
}

export function activeGenerationIds(): string[] {
  return [...activeGenerations.keys()];
}

export function clearGenerationProgress(): void {
  useAIGenerationStore.getState().clearAllProgress();
}

/** 没有运行器却处于 generating 的会话（例如在另一个页面被中断）恢复为失败态。 */
export async function failOrphanGeneratingSession(sessionId: string): Promise<boolean> {
  if (activeGenerations.has(sessionId)) return false;
  const session = await db.aiSessions.get(sessionId);
  if (!session || session.status !== 'generating') return false;
  await db.aiSessions.put({
    ...session,
    status: 'failed',
    errorCode: 'AI_INTERRUPTED',
    errorMessage: friendlyAIErrorMessage('AI_INTERRUPTED'),
    updatedAt: new Date().toISOString(),
  });
  return true;
}

export type { AIOutput };
