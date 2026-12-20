import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  FileText,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  RotateCw,
  Scissors,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import {
  AutoTextarea,
  Button,
  Callout,
  ConfirmDialog,
  FieldLabel,
  IconButton,
  Modal,
  PageLoading,
  Segmented,
  cn,
} from '@/components/ui';
import { MarkdownWorkspace, type MarkdownView } from '@/components/MarkdownWorkspace';
import { TagChip } from '@/components/TagChip';
import { useAISession, useCardTypes, useTags } from '@/hooks/data';
import { db } from '@/core/db';
import {
  abortGeneration,
  failOrphanGeneratingSession,
  isGenerationActive,
  retrySessionGeneration,
  startGeneration,
  useAIGenerationStore,
} from '@/core/ai/runtime';
import {
  createSession,
  saveSessionAsRaw,
  saveSessionDraft,
  sessionStatusLabel,
  updateSessionDraft,
} from '@/core/sessions';
import { hasApiKey } from '@/core/secrets';
import { type AIOutput, type AISession, type Card } from '@/core/types';
import {
  deriveTitleFromMarkdown,
  fallbackCardTitle,
  formatDateTime,
  normalizeTagPath,
  uniq,
} from '@/core/utils';
import { toast } from '@/store';

type ConfirmKind = 'regenerate' | 'only-body' | 'merge';
type BusyKind = 'save' | 'retry' | 'fallback' | 'split' | 'regenerate';

function SessionStatusBadge({ session }: { session: AISession }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-medium',
        session.status === 'generating' && 'bg-[#eef0ff] text-[#4f46e5]',
        session.status === 'ready' && 'bg-[#f1edff] text-[#6d4bd8]',
        session.status === 'saved' && 'bg-[#e8f6f1] text-[#0f806f]',
        session.status === 'failed' && 'bg-[#fff1f2] text-[#be123c]',
        session.status === 'discarded' && 'bg-[#f1eee7] text-[#857e71]',
      )}
    >
      {session.status === 'generating' ? (
        <Loader2 size={11} className="animate-spin" />
      ) : session.status === 'saved' ? (
        <CheckCircle2 size={11} />
      ) : session.status === 'failed' ? (
        <AlertTriangle size={11} />
      ) : (
        <span className="h-1.5 w-1.5 rounded-full bg-current" />
      )}
      {sessionStatusLabel(session.status)}
    </span>
  );
}

function OriginalInput({ inputText, defaultOpen = false }: { inputText: string; defaultOpen?: boolean }) {
  return (
    <details
      {...(defaultOpen ? { open: true } : {})}
      className="group rounded-2xl border border-[#e7e1d6] bg-[#fffdf9]"
    >
      <summary className="focus-ring flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3 text-[12.5px] font-medium text-[#606978] [&::-webkit-details-marker]:hidden">
        <span className="inline-flex items-center gap-2">
          <FileText size={14} className="text-[#948cd0]" />
          查看原始输入
        </span>
        <span className="text-[11px] font-normal text-[#9d9689]">
          {inputText.length.toLocaleString('zh-CN')} 字 · 点击展开
        </span>
      </summary>
      <div className="border-t border-[#f0ebe1] px-4 py-3">
        <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words font-sans text-[12.5px] leading-6 text-[#5c6674]">
          {inputText}
        </pre>
      </div>
    </details>
  );
}

function subcardTitle(sub: { title: string; markdown: string }, index: number): string {
  return fallbackCardTitle(sub.title, sub.markdown || `补充 ${index + 1}`);
}

function SessionScreen({ sessionId }: { sessionId?: string }) {
  const navigate = useNavigate();
  const session = useAISession(sessionId);
  const cardTypes = useCardTypes();
  const tags = useTags();

  const [checkDone, setCheckDone] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [draft, setDraft] = useState<AIOutput | null>(null);
  const [selectedTypeId, setSelectedTypeId] = useState('');
  const [mdView, setMdView] = useState<MarkdownView>('split');
  const [busy, setBusy] = useState<BusyKind | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmKind | null>(null);
  const [splitOpen, setSplitOpen] = useState(false);

  const initializedRef = useRef(false);
  const draftRef = useRef<AIOutput | null>(null);
  const typeRef = useRef('');
  const statusRef = useRef<AISession['status'] | undefined>(undefined);
  const streamRef = useRef<HTMLPreElement>(null);

  const streamText = useAIGenerationStore((state) =>
    sessionId ? state.progress[sessionId] ?? '' : '',
  );

  useEffect(() => {
    let cancelled = false;
    setCheckDone(false);
    setNotFound(false);
    if (!sessionId) {
      setNotFound(true);
      setCheckDone(true);
      return;
    }
    void db.aiSessions
      .get(sessionId)
      .then((value) => {
        if (cancelled) return;
        if (!value) setNotFound(true);
        setCheckDone(true);
      })
      .catch(() => {
        if (!cancelled) setCheckDone(true);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  const savedCards = useLiveQuery(async () => {
    if (!session || session.savedCardIds.length === 0) return [];
    const cards = await db.cards.bulkGet(session.savedCardIds);
    return cards.filter((card): card is Card => Boolean(card));
  }, [session?.id, session?.savedCardIds.join('|')]);

  useEffect(() => {
    if (!sessionId || !session || session.status !== 'generating') return;
    if (isGenerationActive(sessionId)) return;
    void failOrphanGeneratingSession(sessionId);
  }, [sessionId, session?.status]);

  const typeList = cardTypes ?? [];
  const tagList = tags ?? [];
  const tagsLoaded = tags !== undefined;

  useEffect(() => {
    if (!session) return;
    if (session.status !== 'ready') {
      initializedRef.current = false;
      return;
    }
    if (initializedRef.current) return;
    if (!cardTypes || typeList.length === 0 || !tagsLoaded) return;
    const source = session.draftJson ?? session.outputJson;
    if (!source) return;
    const cloned: AIOutput = {
      ...source,
      tags: [...source.tags],
      subcards: source.subcards.map((sub) => ({ ...sub })),
    };
    const resolved =
      typeList.find((type) => type.id === session.resolvedCardTypeId) ??
      typeList.find((type) => type.name === cloned.cardType) ??
      typeList.find((type) => type.id === session.targetCardTypeId) ??
      typeList[0];
    setDraft(cloned);
    setSelectedTypeId(resolved.id);
    initializedRef.current = true;
  }, [
    session,
    cardTypes,
    typeList,
    tagsLoaded,
  ]);

  useEffect(() => {
    draftRef.current = draft;
    typeRef.current = selectedTypeId;
    statusRef.current = session?.status;
  }, [draft, selectedTypeId, session?.status]);

  useEffect(() => {
    if (!draft || !sessionId || !initializedRef.current || session?.status !== 'ready') return;
    const timer = window.setTimeout(() => {
      void updateSessionDraft(sessionId, draft, selectedTypeId).catch(() => undefined);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [draft, selectedTypeId, sessionId, session?.status]);

  useEffect(() => {
    return () => {
      if (
        sessionId &&
        initializedRef.current &&
        draftRef.current &&
        statusRef.current === 'ready'
      ) {
        void updateSessionDraft(sessionId, draftRef.current, typeRef.current).catch(
          () => undefined,
        );
      }
    };
  }, [sessionId]);

  useEffect(() => {
    if (session?.status !== 'generating') return;
    const node = streamRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [streamText, session?.status]);

  const tagById = useMemo(() => new Map(tagList.map((tag) => [tag.id, tag])), [tagList]);
  const targetPaths = useMemo(() => {
    if (!session) return [];
    return uniq(
      session.targetTagIds
        .map((id) => tagById.get(id)?.path)
        .filter((path): path is string => Boolean(path)),
    );
  }, [session, tagById]);

  const effectiveTypeId = useMemo(() => {
    if (typeList.some((type) => type.id === selectedTypeId)) return selectedTypeId;
    return typeList[0]?.id ?? '';
  }, [selectedTypeId, typeList]);

  const suggestionPaths = useMemo(() => {
    const paths = [
      ...(session?.outputJson?.tags ?? []),
      ...(draft?.tags ?? []),
    ].map((path) => normalizeTagPath(path));
    return uniq(paths.filter(Boolean)).filter((path) => !targetPaths.includes(path));
  }, [session?.outputJson?.tags, draft?.tags, targetPaths]);

  const targetTagObjects = targetPaths
    .map((path) => tagList.find((tag) => tag.path === path))
    .filter((tag): tag is NonNullable<typeof tag> => Boolean(tag));
  const existingPaths = useMemo(() => new Set(tagList.map((tag) => tag.path)), [tagList]);

  const selectedTagPaths = useMemo(() => {
    if (!draft) return targetPaths;
    return uniq([
      ...targetPaths,
      ...draft.tags.map((path) => normalizeTagPath(path)).filter(Boolean),
    ]);
  }, [draft, targetPaths]);

  const selectedPathSet = new Set(
    (draft?.tags ?? []).map((path) => normalizeTagPath(path)),
  );

  const patchDraft = (patch: Partial<AIOutput>) => {
    setDraft((previous) => (previous ? { ...previous, ...patch } : previous));
  };

  const toggleSuggestionTag = (path: string) => {
    setDraft((previous) => {
      if (!previous) return previous;
      const exists = previous.tags.some((tag) => normalizeTagPath(tag) === path);
      return {
        ...previous,
        tags: exists
          ? previous.tags.filter((tag) => normalizeTagPath(tag) !== path)
          : [...previous.tags, path],
      };
    });
  };

  const patchSubcard = (index: number, patch: Partial<AIOutput['subcards'][number]>) => {
    setDraft((previous) => {
      if (!previous) return previous;
      return {
        ...previous,
        subcards: previous.subcards.map((sub, subIndex) =>
          subIndex === index ? { ...sub, ...patch } : sub,
        ),
      };
    });
  };

  const addSubcard = () => {
    setDraft((previous) =>
      previous ? { ...previous, subcards: [...previous.subcards, { title: '', markdown: '' }] } : previous,
    );
  };

  const removeSubcard = (index: number) => {
    setDraft((previous) =>
      previous
        ? { ...previous, subcards: previous.subcards.filter((_, subIndex) => subIndex !== index) }
        : previous,
    );
  };

  const applyOnlyBody = () => {
    setDraft((previous) => {
      if (!previous) return previous;
      return {
        ...previous,
        title: previous.title.trim() || deriveTitleFromMarkdown(previous.markdown),
        tags: [],
        subcards: [],
      };
    });
    setConfirmAction(null);
    toast('已只保留正文；目标类型与目标标签仍会应用，确认保存后生效。', 'info');
  };

  const applyMerge = () => {
    setDraft((previous) => {
      if (!previous) return previous;
      const parts = [previous.markdown.trim()];
      previous.subcards.forEach((sub, index) => {
        if (!sub.title.trim() && !sub.markdown.trim()) return;
        const title = sub.title.trim() || `补充 ${index + 1}`;
        parts.push(`## ${title}\n\n${sub.markdown.trim()}`.trim());
      });
      return {
        ...previous,
        markdown: parts.filter(Boolean).join('\n\n'),
        subcards: [],
      };
    });
    setConfirmAction(null);
    toast('子卡片内容已合并进正文，确认保存后生效。', 'info');
  };

  const validateBeforeSave = (): boolean => {
    if (!draft) return false;
    if (!draft.markdown.trim()) {
      toast('正文不能为空。', 'info');
      return false;
    }
    if (!effectiveTypeId) {
      toast('请先选择一个可用的卡片类型。', 'info');
      return false;
    }
    return true;
  };

  const handleSave = async () => {
    if (!session || !draft || !validateBeforeSave() || busy) return;
    setBusy('save');
    try {
      const cards = await saveSessionDraft(session.id, {
        draft,
        cardTypeId: effectiveTypeId,
        selectedTagPaths,
        mode: 'single',
      });
      toast('已保存到卡片库', 'success');
      if (cards[0]) navigate(`/cards/${cards[0].id}`);
      else navigate('/cards');
    } catch (error) {
      toast(error instanceof Error ? error.message : '保存失败，请重试。', 'error');
      setBusy(null);
    }
  };

  const handleSplitSave = async () => {
    if (!session || !draft || !validateBeforeSave() || busy) return;
    setBusy('split');
    try {
      const cards = await saveSessionDraft(session.id, {
        draft,
        cardTypeId: effectiveTypeId,
        selectedTagPaths,
        mode: 'split',
      });
      setSplitOpen(false);
      toast(`已保存为 ${cards.length} 张卡片`, 'success');
      navigate('/cards');
    } catch (error) {
      toast(error instanceof Error ? error.message : '拆分保存失败，请重试。', 'error');
      setBusy(null);
    }
  };

  const handleRetry = async () => {
    if (!session || busy) return;
    setBusy('retry');
    try {
      await retrySessionGeneration(session.id);
    } catch (error) {
      toast(error instanceof Error ? error.message : '重试失败，请稍后再试。', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleFallback = async () => {
    if (!session || busy) return;
    setBusy('fallback');
    try {
      const card = await saveSessionAsRaw(session.id);
      toast('原文已保存为普通卡片', 'success');
      navigate(`/cards/${card.id}`);
    } catch (error) {
      toast(error instanceof Error ? error.message : '保存原文失败，请重试。', 'error');
      setBusy(null);
    }
  };

  const handleRegenerate = async () => {
    if (!session || !draft || busy) return;
    setBusy('regenerate');
    try {
      const hasKey = await hasApiKey();
      if (!hasKey) {
        toast('还没有配置 DeepSeek API Key，请先到设置中填写。', 'error');
        setBusy(null);
        return;
      }
      await updateSessionDraft(session.id, draft, effectiveTypeId).catch(() => undefined);
      const nextSession = await createSession({
        inputText: session.inputText,
        targetCardTypeId: effectiveTypeId || session.targetCardTypeId,
        targetTagIds: session.targetTagIds,
        model: session.model,
        temperature: session.temperature,
        stream: session.stream,
      });
      setConfirmAction(null);
      void startGeneration(nextSession.id);
      navigate(`/ai/sessions/${nextSession.id}`);
    } catch (error) {
      toast(error instanceof Error ? error.message : '重新生成失败，请稍后再试。', 'error');
      setBusy(null);
    }
  };

  if (!checkDone && !session) return <PageLoading label="正在打开 AI 会话…" />;
  if (notFound || (!session && checkDone)) {
    return (
      <div className="flex h-full items-center justify-center px-6 text-center">
        <div>
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#e8e2d7] bg-white text-[#9b9588]">
            <AlertTriangle size={22} />
          </div>
          <h2 className="font-serif text-xl font-semibold text-[#283241]">会话不存在</h2>
          <p className="mt-2 text-sm text-[#7a8290]">这条整理记录可能已经被清理。</p>
          <Button className="mt-4" variant="secondary" onClick={() => navigate('/ai')}>
            返回 AI 整理
          </Button>
        </div>
      </div>
    );
  }
  if (!session) return <PageLoading label="正在打开 AI 会话…" />;

  const header = (
    <div className="flex h-14 shrink-0 items-center gap-1.5 border-b border-[#eae5db] bg-[#fbfaf7]/95 px-2.5 backdrop-blur sm:px-4">
      <IconButton label="返回 AI 整理" onClick={() => navigate('/ai')}>
        <ArrowLeft size={18} />
      </IconButton>
      <div className="mr-auto flex min-w-0 items-center gap-2.5">
        <h1 className="hidden font-serif text-[17px] font-semibold text-[#283241] sm:block">
          AI 草稿
        </h1>
        <SessionStatusBadge session={session} />
      </div>
      {session.status === 'ready' ? (
        <Button
          size="sm"
          onClick={() => void handleSave()}
          disabled={Boolean(busy) || !draft}
          loading={busy === 'save'}
        >
          <Check size={14} />
          保存卡片
        </Button>
      ) : null}
    </div>
  );

  if (session.status === 'generating') {
    return (
      <div className="flex h-full min-h-0 flex-col bg-[#fbfaf7]">
        {header}
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl px-4 py-10 sm:px-7 lg:py-16">
            <div className="rounded-[28px] border border-[#e6e0d5] bg-[#fffdf9] p-6 shadow-[0_18px_50px_rgba(40,35,25,0.06)] sm:p-8">
              <div className="flex items-center gap-3">
                <span className="ai-gradient animate-soft-pulse flex h-12 w-12 items-center justify-center rounded-2xl text-white shadow-[0_12px_28px_rgba(79,70,229,0.25)]">
                  <Sparkles size={22} />
                </span>
                <div>
                  <h2 className="font-serif text-[22px] font-semibold text-[#232e3e]">
                    AI 正在整理你的内容…
                  </h2>
                  <p className="mt-1 text-[12.5px] leading-6 text-[#7e8490]">
                    原文已保留。生成结果会先进入预览，不会直接写入卡片库。
                  </p>
                </div>
              </div>
              <div className="mt-6 rounded-2xl border border-[#e8e2d7] bg-[#fbfaf6] p-3.5">
                <div className="mb-2 flex items-center justify-between text-[10.5px] text-[#9c9588]">
                  <span>DeepSeek 正在生成结构化草稿</span>
                  <span className="inline-flex items-center gap-1">
                    <Loader2 size={11} className="animate-spin" />
                    {session.model}
                  </span>
                </div>
                {streamText ? (
                  <pre
                    ref={streamRef}
                    className="max-h-[300px] overflow-auto whitespace-pre-wrap break-words rounded-xl bg-white/75 p-3 font-mono text-[11.5px] leading-6 text-[#697386]"
                  >
                    {streamText}
                    <span className="caret-blink" />
                  </pre>
                ) : (
                  <div className="space-y-2 rounded-xl bg-white/75 p-4">
                    <div className="h-2.5 w-2/5 animate-pulse rounded-full bg-[#eee8dc]" />
                    <div className="h-2.5 w-4/5 animate-pulse rounded-full bg-[#f0ebe1]" />
                    <div className="h-2.5 w-3/5 animate-pulse rounded-full bg-[#eee8dc]" />
                    <div className="mt-4 h-16 w-full animate-pulse rounded-xl bg-[#f2eee5]" />
                    <div className="text-[11px] text-[#a49d90]">正在等待模型返回第一个字段…</div>
                  </div>
                )}
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <p className="text-[11.5px] leading-6 text-[#989184]">
                  {session.stream
                    ? '流式输出已开启；完整 JSON 校验通过后才能预览与保存。'
                    : '完整返回并校验通过后才能预览与保存。'}
                </p>
                <Button
                  variant="secondary"
                  onClick={() => sessionId && abortGeneration(sessionId)}
                >
                  <Square size={13} />
                  取消生成
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (session.status === 'failed' || session.status === 'discarded') {
    const errorCode = session.errorCode;
    const needsSettings = errorCode === 'AI_NO_KEY' || errorCode === 'AI_AUTH';
    return (
      <div className="flex h-full min-h-0 flex-col bg-[#fbfaf7]">
        {header}
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl px-4 py-8 pb-20 sm:px-7 lg:py-12">
            <div className="rounded-[26px] border border-[#f1d5da] bg-[#fffdfd] p-5 shadow-[0_14px_40px_rgba(120,40,50,0.05)] sm:p-7">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#fff0f2] text-[#be123c]">
                  <AlertTriangle size={21} />
                </span>
                <div className="min-w-0">
                  <h2 className="font-serif text-[21px] font-semibold text-[#2b3442]">
                    {session.status === 'discarded' ? '这次整理已被丢弃' : 'AI 整理没有完成'}
                  </h2>
                  <p className="mt-2 text-[13px] leading-7 text-[#747982]">
                    {session.errorMessage || '生成过程中遇到了问题。原文已经完整保留，你可以重试，或者直接保存原文。'}
                  </p>
                  {errorCode ? (
                    <div className="mt-2 font-mono text-[10.5px] text-[#b1a7a0]">
                      错误码：{errorCode}
                    </div>
                  ) : null}
                </div>
              </div>

              {session.status === 'failed' ? (
                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <Button onClick={() => void handleRetry()} loading={busy === 'retry'} disabled={Boolean(busy)}>
                    <RotateCw size={14} />
                    重试整理
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => void handleFallback()}
                    loading={busy === 'fallback'}
                    disabled={Boolean(busy)}
                  >
                    <FileText size={14} />
                    保存原文为普通卡片
                  </Button>
                  {needsSettings ? (
                    <Button
                      variant="ghost"
                      onClick={() => navigate('/settings?tab=ai')}
                    >
                      <KeyRound size={14} />
                      去 AI 设置
                    </Button>
                  ) : null}
                </div>
              ) : null}

              <div className="mt-4 rounded-2xl border border-[#e8e2d7] bg-[#fbfaf6] px-4 py-3 text-[11.5px] leading-6 text-[#85857f]">
                重试会复用原文和当前模型配置，并重新生成一份草稿；不会改动或覆盖已有卡片。
                选择“保存原文”时，正文会原样保存，不做任何 AI 改写。
              </div>
            </div>

            <div className="mt-5">
              <OriginalInput inputText={session.inputText} defaultOpen />
            </div>

            <div className="mt-6 text-center">
              <Button variant="ghost" size="sm" onClick={() => navigate('/ai')}>
                返回 AI 整理
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (session.status === 'saved') {
    return (
      <div className="flex h-full min-h-0 flex-col bg-[#fbfaf7]">
        {header}
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl px-4 py-10 sm:px-7 lg:py-16">
            <div className="rounded-[26px] border border-[#cfe8df] bg-[#fffdf9] p-6 text-center shadow-[0_16px_42px_rgba(30,100,80,0.06)] sm:p-10">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#e9f7f1] text-[#0f8b76]">
                <CheckCircle2 size={28} />
              </div>
              <h2 className="mt-4 font-serif text-[24px] font-semibold text-[#263140]">
                已保存到卡片库
              </h2>
              <p className="mt-2 text-[13px] leading-7 text-[#7a8290]">
                这份草稿已经被你确认并保存，不会自动覆盖任何已有卡片。
              </p>
              <div className="mx-auto mt-5 flex max-w-md flex-col gap-2">
                {(savedCards ?? []).map((card) => (
                  <Link
                    key={card.id}
                    to={`/cards/${card.id}`}
                    className="focus-ring group flex items-center justify-between gap-3 rounded-2xl border border-[#e6e0d5] bg-white px-4 py-3 text-left transition-colors hover:border-[#c9c2ff]"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-serif text-[15px] font-semibold text-[#2a3443]">
                        {fallbackCardTitle(card.title, card.markdown)}
                      </span>
                      <span className="mt-0.5 block text-[10.5px] text-[#9b9488]">
                        {formatDateTime(card.updatedAt)}
                      </span>
                    </span>
                    <ArrowRight size={15} className="shrink-0 text-[#a39c90] transition-transform group-hover:translate-x-0.5" />
                  </Link>
                ))}
                {!savedCards && (
                  <div className="flex items-center justify-center gap-2 py-3 text-xs text-[#898476]">
                    <Loader2 size={13} className="animate-spin" />
                    正在读取保存结果…
                  </div>
                )}
              </div>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                <Button onClick={() => navigate('/cards')} variant="secondary">
                  返回卡片库
                </Button>
                <Button onClick={() => navigate('/ai')} variant="ghost">
                  <Sparkles size={14} />
                  再整理一段
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!draft) return <PageLoading label="正在准备草稿预览…" />;

  const draftSubcards = draft.subcards;
  const mainTitle = fallbackCardTitle(draft.title, draft.markdown);
  const splitItems = [
    { title: mainTitle, markdown: draft.markdown },
    ...draftSubcards
      .filter((sub) => sub.title.trim() || sub.markdown.trim())
      .map((sub, index) => ({
        title: subcardTitle(sub, index),
        markdown: sub.markdown,
      })),
  ];

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#fbfaf7]">
      {header}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl px-4 pb-28 pt-5 sm:px-7 sm:pt-7 lg:px-10 lg:pt-9">
          <div className={cn('transition-opacity', busy && 'pointer-events-none opacity-75')}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[#9a9386]">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles size={12} className="text-[#6d5ae6]" />
                    AI 草稿
                  </span>
                  <span>·</span>
                  <span>{formatDateTime(session.updatedAt)}</span>
                  <span>·</span>
                  <span>{session.model}</span>
                </div>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(event) => patchDraft({ title: event.target.value })}
                  aria-label="草稿标题"
                  placeholder="未命名卡片"
                  className="w-full border-0 bg-transparent p-0 font-serif text-[27px] font-semibold leading-tight tracking-[-0.02em] text-[#1c2635] outline-none placeholder:text-[#b7b0a2] sm:text-[33px]"
                />
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setConfirmAction('regenerate')}
                  disabled={Boolean(busy)}
                >
                  <RefreshCw size={13} />
                  重新生成
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setConfirmAction('only-body')}
                  disabled={Boolean(busy)}
                >
                  <FileText size={13} />
                  只保留正文
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setConfirmAction('merge')}
                  disabled={Boolean(busy) || draftSubcards.length === 0}
                >
                  <Layers size={13} />
                  合并为一张
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setSplitOpen(true)}
                  disabled={Boolean(busy) || draftSubcards.length === 0}
                >
                  <Scissors size={13} />
                  拆成多张
                </Button>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11.5px] text-[#929085]">
              <span>模型 {session.model}</span>
              <span className="text-[#c4beb3]">·</span>
              <span>温度 {session.temperature.toFixed(1)}</span>
              <span className="text-[#c4beb3]">·</span>
              <span>{session.stream ? '流式输出' : '非流式'}</span>
            </div>

            {session.warnings.length > 0 ? (
              <div className="mt-4 space-y-2">
                {session.warnings.map((warning) => (
                  <Callout key={warning} tone="warn">
                    <AlertTriangle size={15} className="mt-1 shrink-0" />
                    <span>{warning}</span>
                  </Callout>
                ))}
              </div>
            ) : null}

            <div className="mt-6 grid gap-4 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)] sm:items-start">
              <div>
                <FieldLabel htmlFor="draft-type-select">保存为卡片类型</FieldLabel>
                <select
                  id="draft-type-select"
                  value={effectiveTypeId}
                  onChange={(event) => {
                    const type = typeList.find((item) => item.id === event.target.value);
                    if (!type) return;
                    setSelectedTypeId(type.id);
                    patchDraft({ cardType: type.name });
                  }}
                  className="form-input h-[42px] py-0 text-sm"
                  disabled={Boolean(busy)}
                >
                  {typeList.map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.icon} {type.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <FieldLabel>标签</FieldLabel>
                <div className="space-y-2 rounded-2xl border border-[#e5dfd4] bg-[#fffdfa] px-3.5 py-3">
                  {targetTagObjects.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-0.5 inline-flex items-center gap-1 text-[10.5px] font-medium text-[#948d80]">
                        <Lock size={11} />
                        目标标签
                      </span>
                      {targetTagObjects.map((tag) => (
                        <TagChip key={tag.id} tag={tag} fullPath />
                      ))}
                    </div>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-0.5 text-[10.5px] font-medium text-[#948d80]">
                      AI 建议
                    </span>
                    {suggestionPaths.length === 0 ? (
                      <span className="text-[11.5px] text-[#a39c8f]">没有额外建议</span>
                    ) : (
                      suggestionPaths.map((path) => {
                        const selected = selectedPathSet.has(path);
                        const isNew = !existingPaths.has(path);
                        return (
                          <button
                            key={path}
                            type="button"
                            onClick={() => toggleSuggestionTag(path)}
                            aria-pressed={selected}
                            className={cn(
                              'inline-flex max-w-full items-center gap-1.5 rounded-full border px-2 py-1 text-[11px] transition-colors',
                              selected
                                ? 'border-[#bdb6ff] bg-[#f0eeff] text-[#4338ca]'
                                : 'border-[#e5dfd4] bg-white text-[#8a8275] hover:border-[#cfc8bc]',
                            )}
                          >
                            <span
                              className={cn(
                                'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border',
                                selected
                                  ? 'border-[#6d5ae6] bg-[#6d5ae6] text-white'
                                  : 'border-[#d6d0c4] bg-white',
                              )}
                            >
                              {selected ? <Check size={9} strokeWidth={3} /> : null}
                            </span>
                            <span className="truncate">{path}</span>
                            {isNew ? (
                              <span className="rounded-full bg-white/70 px-1.5 py-0.5 text-[9px] font-medium text-[#7c6cd0]">
                                新建
                              </span>
                            ) : null}
                          </button>
                        );
                      })
                    )}
                  </div>
                  <div className="text-[10.5px] leading-5 text-[#aaa397]">
                    保存时只会创建已勾选的新标签；目标标签始终保留。
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 rounded-2xl border border-[#e1e5f2] bg-[#f6f8fc] px-3.5 py-2.5 text-[11px] leading-6 text-[#5f6d84]">
              <span className="inline-flex items-start gap-2">
                <ShieldCheck size={14} className="mt-0.5 shrink-0 text-[#3f7f77]" />
                预览中的修改只会更新草稿。点击右下角或顶部的“保存卡片”后，才会写入卡片库。
              </span>
            </div>

            <section className="mt-7">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-serif text-[17px] font-semibold tracking-[-0.01em] text-[#273142]">
                  正文预览与编辑
                </h2>
                <Segmented
                  options={[
                    { value: 'edit' as const, label: '编辑' },
                    { value: 'split' as const, label: '分栏' },
                    { value: 'preview' as const, label: '预览' },
                  ]}
                  value={mdView}
                  onChange={setMdView}
                  ariaLabel="AI 草稿正文视图"
                />
              </div>
              <MarkdownWorkspace
                value={draft.markdown}
                onChange={(markdown) => patchDraft({ markdown })}
                view={mdView}
                textareaAriaLabel="AI 草稿 Markdown 正文"
                placeholder="AI 会在这里生成 Markdown 正文。"
              />
            </section>

            <section className="mt-8">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="font-serif text-[17px] font-semibold tracking-[-0.01em] text-[#273142]">
                    子卡片建议
                  </h2>
                  <span className="rounded-full bg-[#f0ede5] px-2 py-0.5 text-[10.5px] tabular-nums text-[#7e7669]">
                    {draftSubcards.length}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={addSubcard}
                  disabled={Boolean(busy) || draftSubcards.length >= 8}
                >
                  <Plus size={13} />
                  添加子卡片
                </Button>
              </div>
              {draftSubcards.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#dcd5c9] bg-[#fcfbf8] px-5 py-7 text-center text-[12.5px] leading-6 text-[#8b8478]">
                  这份草稿没有子卡片。你可以继续添加补充说明，或者直接保存为单张卡片。
                </div>
              ) : (
                <div className="space-y-2.5">
                  {draftSubcards.map((sub, index) => (
                    <div
                      key={index}
                      className="rounded-2xl border border-[#e8e2d7] bg-[#fffdf9] px-3.5 py-3.5"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-[0.13em] text-[#a29b8e]">
                          补充 {String(index + 1).padStart(2, '0')}
                        </span>
                        <IconButton
                          label="删除子卡片"
                          variant="danger"
                          size="sm"
                          onClick={() => removeSubcard(index)}
                          disabled={Boolean(busy)}
                        >
                          <Trash2 size={14} />
                        </IconButton>
                      </div>
                      <input
                        type="text"
                        value={sub.title}
                        onChange={(event) => patchSubcard(index, { title: event.target.value })}
                        placeholder="子卡片标题"
                        aria-label={`子卡片 ${index + 1} 标题`}
                        className="focus-ring w-full rounded-lg border-0 bg-transparent px-0 py-0.5 font-serif text-[15.5px] font-semibold text-[#273143] outline-none placeholder:font-sans placeholder:text-[13px] placeholder:font-normal placeholder:text-[#aba497]"
                      />
                      <AutoTextarea
                        value={sub.markdown}
                        onChange={(event) => patchSubcard(index, { markdown: event.target.value })}
                        aria-label={`子卡片 ${index + 1} 内容`}
                        placeholder="补充说明、例子、推导或引用…"
                        spellCheck={false}
                        className="form-input mt-2.5 text-[13px] leading-6"
                        style={{ minHeight: 76 }}
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>

            <div className="mt-7">
              <OriginalInput inputText={session.inputText} />
            </div>

            <div className="mt-8 flex justify-end gap-2 border-t border-[#eee9df] pt-5">
              <Button variant="secondary" onClick={() => navigate('/ai')}>
                返回 AI 整理
              </Button>
              <Button onClick={() => void handleSave()} loading={busy === 'save'} disabled={Boolean(busy)}>
                <Check size={15} />
                保存卡片
              </Button>
            </div>
          </div>
        </div>

        <ConfirmDialog
          open={confirmAction !== null}
          title={
            confirmAction === 'regenerate'
              ? '重新生成一份草稿？'
              : confirmAction === 'only-body'
                ? '只保留正文？'
                : '合并为一张卡片？'
          }
          description={
            confirmAction === 'regenerate' ? (
              '会使用相同原文和模型配置生成一份新草稿，当前草稿会保留在会话历史中，不会被覆盖。'
            ) : confirmAction === 'only-body' ? (
              '将移除当前草稿中的全部子卡片和 AI 标签建议，只保留正文、目标类型与目标标签。该操作只修改草稿，确认保存后生效。'
            ) : (
              '子卡片会以二级标题的形式追加到主卡片正文中，然后清空子卡片列表。该操作只修改草稿，确认保存后生效。'
            )
          }
          confirmLabel={
            confirmAction === 'regenerate'
              ? '重新生成'
              : confirmAction === 'only-body'
                ? '只保留正文'
                : '合并为一张'
          }
          loading={busy === 'regenerate'}
          onCancel={() => setConfirmAction(null)}
          onConfirm={() => {
            if (confirmAction === 'regenerate') void handleRegenerate();
            else if (confirmAction === 'only-body') applyOnlyBody();
            else if (confirmAction === 'merge') applyMerge();
          }}
        />

        <Modal
          open={splitOpen}
          onClose={() => (busy === 'split' ? undefined : setSplitOpen(false))}
          title="拆成多张卡片"
          description="主卡片与每个子卡片会成为独立的顶层卡片，并继承当前类型与标签。"
          size="md"
          footer={
            <>
              <Button
                variant="secondary"
                onClick={() => setSplitOpen(false)}
                disabled={busy === 'split'}
              >
                取消
              </Button>
              <Button
                onClick={() => void handleSplitSave()}
                loading={busy === 'split'}
                disabled={Boolean(busy)}
              >
                保存为 {splitItems.length} 张卡片
              </Button>
            </>
          }
        >
          <div className="space-y-2">
            {splitItems.map((item, index) => (
              <div
                key={`${item.title}-${index}`}
                className="flex items-start gap-3 rounded-2xl border border-[#e8e2d7] bg-white px-3.5 py-3"
              >
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#f1eee7] text-[10px] font-medium text-[#8c8578]">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <div className="min-w-0">
                  <div className="truncate font-serif text-[15px] font-semibold text-[#2e3847]">
                    {item.title}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#999286]">
                    {item.markdown.trim() ? `${item.markdown.trim().length.toLocaleString('zh-CN')} 字` : '空正文'}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 rounded-2xl border border-[#e7edf8] bg-[#f7f9fd] px-3.5 py-2.5 text-[11.5px] leading-6 text-[#5f6d84]">
            <span className="inline-flex items-start gap-2">
              <Lock size={13} className="mt-0.5 shrink-0" />
              你选中的目标标签和 AI 建议标签会应用到每一张拆分后的卡片；确认后才会写入。
            </span>
          </div>
        </Modal>
      </div>
    </div>
  );
}

export function AISessionPage() {
  const { sessionId } = useParams();
  return <SessionScreen key={sessionId ?? 'missing'} sessionId={sessionId} />;
}
