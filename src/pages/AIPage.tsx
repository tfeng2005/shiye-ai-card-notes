import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  KeyRound,
  Loader2,
  Settings2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AutoTextarea,
  Button,
  Callout,
  FieldLabel,
  PageLoading,
  cn,
} from '@/components/ui';
import { TagSelector } from '@/components/TagSelector';
import { useAllAISessions, useApiKeyPresent, useCardTypes, useRecentTagIds, useSettings, useTags } from '@/hooks/data';
import { hasApiKey } from '@/core/secrets';
import { createSession, sessionInputTitle, sessionStatusLabel } from '@/core/sessions';
import { startGeneration } from '@/core/ai/runtime';
import { DEFAULT_SETTINGS, type AISession, type AISessionStatus } from '@/core/types';
import { formatDateShort, stripMarkdown } from '@/core/utils';
import { toast } from '@/store';

export function StatusPill({ status }: { status: AISessionStatus }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-medium',
        status === 'generating' && 'bg-[#eef0ff] text-[#4f46e5]',
        status === 'ready' && 'bg-[#f1edff] text-[#6d4bd8]',
        status === 'saved' && 'bg-[#e8f6f1] text-[#0f806f]',
        status === 'failed' && 'bg-[#fff1f2] text-[#be123c]',
        status === 'discarded' && 'bg-[#f1eee7] text-[#857e71]',
      )}
    >
      {status === 'generating' ? (
        <Loader2 size={10} className="animate-spin" />
      ) : status === 'saved' ? (
        <CheckCircle2 size={10} />
      ) : status === 'failed' ? (
        <AlertTriangle size={10} />
      ) : (
        <span className="h-1.5 w-1.5 rounded-full bg-current" />
      )}
      {sessionStatusLabel(status)}
    </span>
  );
}

function SessionHistoryCard({ session }: { session: AISession }) {
  const title = sessionInputTitle(session);
  const excerpt = stripMarkdown(session.inputText, 110);
  return (
    <Link
      to={`/ai/sessions/${session.id}`}
      className="focus-ring group block rounded-2xl border border-[#e8e2d7] bg-[#fffdf9] p-3.5 transition-all hover:border-[#cec8bc] hover:shadow-[0_8px_24px_rgba(30,35,45,0.06)]"
    >
      <div className="flex items-center justify-between gap-2">
        <StatusPill status={session.status} />
        <span className="text-[10.5px] tabular-nums text-[#a19a8d]">
          {formatDateShort(session.createdAt)}
        </span>
      </div>
      <div className="mt-2 line-clamp-1 font-serif text-[14.5px] font-semibold text-[#283242] group-hover:text-[#3f3a8f]">
        {title}
      </div>
      <p className="mt-1 line-clamp-2 text-[11.5px] leading-5 text-[#85857f]">
        {excerpt || '（无内容）'}
      </p>
    </Link>
  );
}

export function AIPage() {
  const navigate = useNavigate();
  const settingsData = useSettings();
  const settings = settingsData ?? DEFAULT_SETTINGS;
  const cardTypes = useCardTypes();
  const tags = useTags();
  const sessions = useAllAISessions();
  const recentTagIds = useRecentTagIds();
  const { present: keyPresent, refresh: refreshKeyPresent } = useApiKeyPresent();

  const [inputText, setInputText] = useState('');
  const [targetTypeId, setTargetTypeId] = useState('');
  const [targetTagIds, setTargetTagIds] = useState<string[]>([]);
  const [extraInstructions, setExtraInstructions] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const typeList = cardTypes ?? [];
  const tagList = tags ?? [];

  useEffect(() => {
    if (cardTypes && cardTypes.length > 0 && !cardTypes.some((type) => type.id === targetTypeId)) {
      setTargetTypeId(cardTypes[0].id);
    }
  }, [cardTypes, targetTypeId]);

  const effectiveTargetTypeId = useMemo(() => {
    if (typeList.some((type) => type.id === targetTypeId)) return targetTypeId;
    return typeList[0]?.id ?? '';
  }, [typeList, targetTypeId]);

  const canGenerate =
    Boolean(inputText.trim()) &&
    Boolean(effectiveTargetTypeId) &&
    keyPresent === true &&
    settingsData !== undefined &&
    !submitting;

  const handleGenerate = async () => {
    if (!inputText.trim()) {
      toast('请先粘贴需要整理的原文。', 'info');
      return;
    }
    if (!effectiveTargetTypeId) {
      toast('请先选择一个卡片类型。', 'info');
      return;
    }
    const keyOk = await hasApiKey();
    refreshKeyPresent();
    if (!keyOk) {
      toast('还没有配置 DeepSeek API Key，请先到设置中填写。', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const session = await createSession({
        inputText,
        targetCardTypeId: effectiveTargetTypeId,
        targetTagIds,
        model: settings.model,
        temperature: settings.temperature,
        stream: settings.stream,
        instructions: extraInstructions,
      });
      void startGeneration(session.id);
      navigate(`/ai/sessions/${session.id}`);
    } catch (error) {
      toast(error instanceof Error ? error.message : '创建整理会话失败，请重试。', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (!cardTypes || !tags) return <PageLoading label="正在打开 AI 整理…" />;

  return (
    <div className="paper-texture h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 py-6 pb-16 sm:px-7 lg:px-10 lg:py-9">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#ded9ff] bg-[#f5f3ff] px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.13em] text-[#5b4ec9]">
              <Sparkles size={12} />
              AI 整理
            </div>
            <h1 className="mt-4 font-serif text-[30px] font-semibold leading-[1.25] tracking-[-0.025em] text-[#1f2938] sm:text-[36px]">
              把复制来的内容，
              <br className="hidden sm:block" />
              变成能用的卡片。
            </h1>
            <p className="mt-3 max-w-xl text-[13.5px] leading-7 text-[#717987]">
              粘贴一段回答、笔记或摘录，DeepSeek 会帮你整理成标题、正文、公式与标签。
              先生成草稿并预览，确认后才会写入卡片库。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('/ai/assistant')}
            >
              <Sparkles size={14} />
              整理助手
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('/settings?tab=ai')}
            >
              <Settings2 size={14} />
              AI 设置
            </Button>
          </div>
        </div>

        <div className="mt-7 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_336px]">
          <div className="min-w-0">
            {keyPresent === false ? (
              <Callout tone="warn" className="mb-4">
                <KeyRound size={16} className="mt-1 shrink-0" />
                <div className="flex-1">
                  <div className="font-medium">还没有配置 DeepSeek API Key</div>
                  <div className="mt-0.5">
                    Key 只保存在这台设备并加密存储。你可以先粘贴原文，配好 Key 后再生成。
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  className="shrink-0"
                  onClick={() => navigate('/settings?tab=ai')}
                >
                  去设置
                </Button>
              </Callout>
            ) : null}

            <section className="rounded-[26px] border border-[#e7e1d6] bg-[#fffdf9] p-4 shadow-[0_16px_42px_rgba(40,35,25,0.05)] sm:p-5">
              <div className="mb-2 flex items-center justify-between gap-3">
                <FieldLabel>粘贴原文</FieldLabel>
                <div className="flex items-center gap-2 text-[11px] text-[#9a9386]">
                  <span className="tabular-nums">{inputText.length.toLocaleString('zh-CN')} 字</span>
                  {inputText ? (
                    <button
                      type="button"
                      onClick={() => setInputText('')}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[#8c867a] hover:bg-[#f3efe7] hover:text-[#4d5664]"
                    >
                      <X size={11} />
                      清空
                    </button>
                  ) : null}
                </div>
              </div>
              <AutoTextarea
                value={inputText}
                onChange={(event) => setInputText(event.target.value)}
                placeholder="在这里粘贴任意文本，例如 AI 的回答、课程笔记、论文段落或公式推导……"
                aria-label="需要整理的原文"
                spellCheck={false}
                className="form-input"
                style={{ minHeight: 236, fontSize: 14, lineHeight: 1.78 }}
              />

              <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,190px)_minmax(0,1fr)]">
                <div>
                  <FieldLabel htmlFor="ai-target-type">目标卡片类型</FieldLabel>
                  <select
                    id="ai-target-type"
                    value={effectiveTargetTypeId}
                    onChange={(event) => setTargetTypeId(event.target.value)}
                    className="form-input h-[42px] py-0 text-sm"
                  >
                    {typeList.map((type) => (
                      <option key={type.id} value={type.id}>
                        {type.icon} {type.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <FieldLabel hint="可留空">目标标签</FieldLabel>
                  <TagSelector
                    tags={tagList}
                    selectedIds={targetTagIds}
                    onChange={setTargetTagIds}
                    recentTagIds={recentTagIds}
                    placeholder="不需要指定，或选择已有标签"
                  />
                </div>
              </div>

              <div className="mt-4">
                <FieldLabel hint="可选，只对这一次生效">本次补充说明</FieldLabel>
                <AutoTextarea
                  value={extraInstructions}
                  onChange={(event) => setExtraInstructions(event.target.value)}
                  placeholder="例如：这次只要两张子卡；标签别超过两个。"
                  aria-label="本次补充说明"
                  className="form-input"
                  style={{ minHeight: 54, fontSize: 13 }}
                />
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-[#8e877a]">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#f5f2eb] px-2.5 py-1">
                  <Sparkles size={11} className="text-[#6d5ae6]" />
                  {settings.model}
                </span>
                <span className="rounded-full bg-[#f5f2eb] px-2.5 py-1">
                  温度 {settings.temperature.toFixed(1)}
                </span>
                <span className="rounded-full bg-[#f5f2eb] px-2.5 py-1">
                  {settings.stream ? '流式输出 开' : '流式输出 关'}
                </span>
                <span className="rounded-full bg-[#f5f2eb] px-2.5 py-1">
                  {settings.organizeRules ? '整理规则 已设置' : '整理规则 未设置'}
                </span>
                <button
                  type="button"
                  onClick={() => navigate('/settings?tab=ai')}
                  className="font-medium text-[#5e58c8] hover:underline"
                >
                  调整配置
                </button>
              </div>

              <div className="mt-5 rounded-2xl border border-[#e1e5f2] bg-[#f6f8fc] px-3.5 py-3 text-[11.5px] leading-6 text-[#5b6880]">
                <div className="flex items-start gap-2">
                  <ShieldCheck size={15} className="mt-0.5 shrink-0 text-[#3f7f77]" />
                  <div>
                    点击生成后，原文、你选择的类型和可用标签路径会发送给 DeepSeek API 处理，
                    不经过本应用服务器。生成结果只进入预览；确认保存前不会写入或覆盖任何卡片。
                    <Link
                      to="/settings?tab=privacy"
                      className="ml-1 font-medium text-[#4e58b8] underline decoration-[#c9c6ff] underline-offset-2"
                    >
                      隐私说明
                    </Link>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-[11.5px] leading-5 text-[#989184]">
                  原文会保留在本次整理记录中，失败时也可以直接保存为普通卡片。
                </div>
                <Button
                  variant="ai"
                  size="lg"
                  onClick={() => void handleGenerate()}
                  disabled={!canGenerate}
                  loading={submitting}
                >
                  <Sparkles size={16} />
                  生成卡片草稿
                </Button>
              </div>
            </section>

            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              {[
                ['01', '粘贴', '原文和格式先原样保留'],
                ['02', '整理', 'AI 输出结构化 JSON 草稿'],
                ['03', '确认', '预览编辑后，由你决定是否保存'],
              ].map(([number, title, desc]) => (
                <div
                  key={number}
                  className="rounded-2xl border border-[#e9e3d8] bg-white/55 px-4 py-3.5"
                >
                  <div className="font-mono text-[10px] text-[#b1aa9d]">{number}</div>
                  <div className="mt-1.5 font-serif text-[15px] font-semibold text-[#303b4b]">
                    {title}
                  </div>
                  <div className="mt-0.5 text-[11px] leading-5 text-[#8a877f]">{desc}</div>
                </div>
              ))}
            </div>
          </div>

          <aside className="min-w-0">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-[18px] font-semibold text-[#293443]">整理记录</h2>
              <span className="text-[11px] text-[#9a9386]">{sessions?.length ?? 0} 条</span>
            </div>
            <div className="mt-3 space-y-2.5">
              {!sessions ? (
                <div className="flex items-center gap-2 rounded-2xl border border-[#e8e2d7] bg-white/60 px-4 py-5 text-xs text-[#918a7d]">
                  <Clock3 size={14} />
                  正在读取整理记录…
                </div>
              ) : sessions.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#dcd5c9] bg-white/35 px-4 py-8 text-center">
                  <div className="mx-auto mb-2 flex h-9 w-9 items-center justify-center rounded-xl border border-[#e9e3d8] bg-white text-[#948bd1]">
                    <Sparkles size={16} />
                  </div>
                  <div className="text-[12.5px] font-medium text-[#767b83]">还没有整理记录</div>
                  <div className="mt-1 text-[11px] leading-5 text-[#a19a8d]">
                    生成一份草稿后，会出现在这里。
                  </div>
                </div>
              ) : (
                sessions.map((session) => (
                  <SessionHistoryCard key={session.id} session={session} />
                ))
              )}
            </div>
            <Link
              to="/settings?tab=data"
              className="mt-3 inline-flex items-center gap-1.5 pl-1 text-[11px] text-[#989184] hover:text-[#5c55c8]"
            >
              <ArrowUpRight size={12} />
              在设置中管理 AI 会话记录
            </Link>
          </aside>
        </div>
      </div>
    </div>
  );
}
