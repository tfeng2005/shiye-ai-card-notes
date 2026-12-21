import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Sparkles, Tag as TagIcon, Trash2, X, Send } from 'lucide-react';
import { AutoTextarea, Button, Callout, PageLoading } from '@/components/ui';
import { useApiKeyPresent, useAssistantMessages, useCardTypes, useSettings, useTags } from '@/hooks/data';
import { db } from '@/core/db';
import { hasApiKey } from '@/core/secrets';
import {
  clearAssistantMessages,
  runTagReorg,
  saveOrganizeRules,
  sendAssistantMessage,
} from '@/core/ai/assistant';
import { DEFAULT_SETTINGS, type AssistantMessage, type TagReorgAction } from '@/core/types';
import { toast } from '@/store';

const SUGGESTIONS = [
  '标签最多两级，一级只用 数学 / 英语 / 专业课',
  '帮我检查并整理一下我的标签',
  '卡片标题尽量短，正文先列要点再举例',
];

export function AssistantPage() {
  const navigate = useNavigate();
  const settingsData = useSettings();
  const settings = settingsData ?? DEFAULT_SETTINGS;
  const messages = useAssistantMessages();
  const { present: keyPresent, refresh: refreshKeyPresent } = useApiKeyPresent();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [selected, setSelected] = useState<Record<string, number[]>>({});
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages?.length, sending]);

  const rules = settings.organizeRules?.trim() || '';

  const send = async (raw?: string) => {
    const content = (raw ?? text).trim();
    if (!content || sending) return;
    const keyOk = await hasApiKey();
    refreshKeyPresent();
    if (!keyOk) {
      toast('还没有配置 DeepSeek API Key，请先到设置中填写。', 'error');
      return;
    }
    setSending(true);
    setText('');
    try {
      await sendAssistantMessage(content);
    } catch (error) {
      toast(error instanceof Error ? error.message : '发送失败，请稍后重试。', 'error');
    } finally {
      setSending(false);
    }
  };

  const toggleAction = (messageId: string, index: number) => {
    setSelected((prev) => {
      const current = prev[messageId] ?? [];
      const next = current.includes(index)
        ? current.filter((i) => i !== index)
        : [...current, index];
      return { ...prev, [messageId]: next };
    });
  };

  const applyRemember = async (message: AssistantMessage) => {
    if (!message.remember) return;
    await saveOrganizeRules(message.remember);
    await db.assistantMessages.update(message.id, { rememberSaved: true });
    toast('已保存为整理规则，以后 AI 整理和对话都会照这个来。', 'success');
  };

  const applyActions = async (message: AssistantMessage) => {
    const actions = message.tagActions ?? [];
    const picked = (selected[message.id] ?? []).map((i) => actions[i]).filter(Boolean);
    if (picked.length === 0) {
      toast('先勾选要执行的建议。', 'info');
      return;
    }
    const results = await runTagReorg(picked);
    const ok = results.filter((r) => r.ok).length;
    const bad = results.filter((r) => !r.ok);
    await db.assistantMessages.update(message.id, { reorgDone: true });
    setSelected((prev) => ({ ...prev, [message.id]: [] }));
    toast(
      bad.length
        ? `完成 ${ok} 条，失败 ${bad.length} 条：${bad[0].message}`
        : `已执行 ${ok} 条标签调整`,
      bad.length ? 'error' : 'success',
    );
  };

  const clearAll = async () => {
    if (!window.confirm('清空助手对话记录？这不影响卡片和标签本身。')) return;
    await clearAssistantMessages();
    setSelected({});
    toast('对话已清空', 'success');
  };

  if (!messages) return <PageLoading label="正在打开整理助手…" />;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#fbfaf7]">
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-[#eae5db] bg-[#fbfaf7]/95 px-3 backdrop-blur sm:px-5">
        <Button variant="secondary" size="sm" onClick={() => navigate('/ai')}>
          返回
        </Button>
        <div className="min-w-0 flex-1">
          <div className="truncate font-serif text-[16px] font-semibold text-[#283242]">整理助手</div>
          <div className="truncate text-[11px] text-[#8a857b]">
            {rules ? '已按你的整理规则回答' : '还没设置整理规则，可以直接告诉它'}
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={() => navigate('/settings?tab=ai')}>
          <Sparkles size={13} />
          整理规则
        </Button>
        {messages.length > 0 ? (
          <Button variant="secondary" size="sm" onClick={() => void clearAll()} aria-label="清空对话">
            <Trash2 size={13} />
          </Button>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-3xl flex-col gap-3 px-3 py-4 sm:px-5">
          {keyPresent === false ? (
            <Callout tone="warn">
              <div className="flex-1">
                还没有配置 DeepSeek API Key，配置好之后才能让助手回答。
              </div>
              <Button size="sm" variant="secondary" onClick={() => navigate('/settings?tab=ai')}>
                去设置
              </Button>
            </Callout>
          ) : null}

          {messages.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#dcd5c9] bg-white/40 px-4 py-6 text-center">
              <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl border border-[#e9e3d8] bg-white text-[#6d5ae6]">
                <Sparkles size={17} />
              </div>
              <div className="text-[13px] font-medium text-[#4a5362]">
                想怎么整理，直接说
              </div>
              <div className="mt-1 text-[11.5px] leading-5 text-[#8a857b]">
                比如“标签最多两级”“这类的卡都归到知识卡”…… 说“记住”它就会保存成规则；
                说“帮我整理标签”，它会给出建议，你确认后才会改。
              </div>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => void send(item)}
                    className="rounded-full border border-[#e3ded4] bg-white px-3 py-1.5 text-[11.5px] text-[#5b6470] hover:border-[#b9b2ff] hover:text-[#453eaa]"
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {messages.map((message) => (
            <div key={message.id} className="space-y-2">
              <div
                className={
                  message.role === 'user'
                    ? 'ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-[#4f46e5] px-3.5 py-2.5 text-[13px] leading-6 text-white shadow-sm'
                    : message.status === 'error'
                      ? 'max-w-[90%] rounded-2xl rounded-bl-md border border-[#f5cbd3] bg-[#fff5f6] px-3.5 py-2.5 text-[12.5px] leading-6 text-[#9f1239]'
                      : 'max-w-[90%] rounded-2xl rounded-bl-md border border-[#e7e1d6] bg-[#fffdf9] px-3.5 py-2.5 text-[13px] leading-6 text-[#2d3746] shadow-sm'
                }
              >
                {message.content}
              </div>

              {message.remember ? (
                <div className="max-w-[90%] rounded-2xl border border-[#d9d4ff] bg-[#f6f4ff] p-3">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5b4ec9]">
                    建议保存为整理规则
                  </div>
                  <div className="mt-1.5 whitespace-pre-wrap text-[12.5px] leading-6 text-[#434b5c]">
                    {message.remember}
                  </div>
                  <div className="mt-2 flex gap-2">
                    {message.rememberSaved ? (
                      <span className="inline-flex items-center gap-1 text-[12px] text-[#0f806f]">
                        <Check size={13} /> 已保存
                      </span>
                    ) : (
                      <Button size="sm" variant="ai" onClick={() => void applyRemember(message)}>
                        保存为规则
                      </Button>
                    )}
                  </div>
                </div>
              ) : null}

              {message.tagActions && message.tagActions.length > 0 ? (
                <div className="max-w-[95%] rounded-2xl border border-[#e2e6f3] bg-[#f7f9fd] p-3">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#465a8a]">
                    <TagIcon size={12} />
                    标签调整建议
                  </div>
                  <div className="mt-2 space-y-2">
                    {message.tagActions.map((action, index) => {
                      const checked = (selected[message.id] ?? []).includes(index);
                      return (
                        <label
                          key={`${action.type}-${index}`}
                          className="flex cursor-pointer items-start gap-2 rounded-xl border border-[#e6e9f2] bg-white px-2.5 py-2"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={message.reorgDone}
                            onChange={() => toggleAction(message.id, index)}
                            className="mt-1 accent-[#4f46e5]"
                          />
                          <span className="min-w-0 flex-1 text-[12px] leading-5 text-[#3c4656]">
                            <span className="font-medium">
                              {action.type === 'merge' ? '合并' : action.type === 'rename' ? '改名' : '移动'}
                            </span>
                            ：{action.from.join('、')} → {action.to}
                            {action.reason ? (
                              <span className="block text-[11px] text-[#8a857b]">理由：{action.reason}</span>
                            ) : null}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {message.reorgDone ? (
                      <span className="inline-flex items-center gap-1 text-[12px] text-[#0f806f]">
                        <Check size={13} /> 已执行
                      </span>
                    ) : (
                      <Button size="sm" variant="ai" onClick={() => void applyActions(message)}>
                        执行所选
                      </Button>
                    )}
                    <span className="text-[11px] text-[#8a857b]">只改标签，不会动卡片正文。</span>
                  </div>
                </div>
              ) : null}
            </div>
          ))}

          {sending ? (
            <div className="max-w-[80%] rounded-2xl rounded-bl-md border border-dashed border-[#ded8cc] bg-white/50 px-3.5 py-2.5 text-[12.5px] text-[#8a857b]">
              正在想…
            </div>
          ) : null}
          <div ref={bottomRef} />
        </div>
      </div>

      <div className="shrink-0 border-t border-[#eae5db] bg-[#fbfaf7]/95 px-3 py-3 backdrop-blur sm:px-5">
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <AutoTextarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
            placeholder="告诉助手怎么整理 / 怎么分类 / 标签怎么打，或让它帮你重整标签……"
            aria-label="给整理助手发消息"
            className="form-input max-h-32 min-h-[44px] flex-1 resize-none py-2.5 text-[13px]"
            style={{ minHeight: 44 }}
          />
          <Button
            variant="ai"
            onClick={() => void send()}
            loading={sending}
            disabled={!text.trim() || sending}
            aria-label="发送"
          >
            <Send size={14} />
            发送
          </Button>
        </div>
        <div className="mx-auto mt-1.5 max-w-3xl text-[11px] leading-5 text-[#9a9386]">
          对话会发送给 DeepSeek；规则和标签调整都由你确认后才保存。
        </div>
      </div>
    </div>
  );
}
