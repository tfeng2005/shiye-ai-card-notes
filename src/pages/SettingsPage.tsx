import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Cloud,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  HardDrive,
  Info,
  KeyRound,
  LockKeyhole,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  Button,
  Callout,
  ConfirmDialog,
  FieldLabel,
  Input,
  PageLoading,
  Segmented,
  Switch,
  cn,
} from '@/components/ui';
import { useAllAISessions, useApiKeyPresent, useCards, useCardTypes, useSettings, useSubCards, useTags } from '@/hooks/data';
import { updateSettings } from '@/core/db';
import {
  clearApiKey,
  getApiKey,
  saveApiKey,
} from '@/core/secrets';
import { testDeepSeekConnection } from '@/core/ai/client';
import {
  exportData,
  importDataReplacing,
  parseImportText,
  summarizeImport,
} from '@/core/exportImport';
import { clearAISessions } from '@/core/sessions';
import { activeGenerationIds } from '@/core/ai/runtime';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type ExportPayload,
} from '@/core/types';
import {
  clamp,
  downloadTextFile,
  exportFileName,
  safeJsonStringify,
} from '@/core/utils';
import { toast } from '@/store';

type SettingsTab = 'ai' | 'data' | 'privacy';

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function ModelSettingsForm({ initial }: { initial: AppSettings }) {
  const [model, setModel] = useState(initial.model);
  const [temperature, setTemperature] = useState(initial.temperature);
  const [stream, setStream] = useState(initial.stream);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const nextModel = model.trim() || DEFAULT_SETTINGS.model;
    if (!nextModel) {
      setError('模型名不能为空。');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateSettings({
        model: nextModel,
        temperature: clamp(Number.isFinite(temperature) ? temperature : 0.2, 0, 2),
        stream,
      });
      toast('AI 设置已保存', 'success');
    } catch (err) {
      setError(errorText(err, '保存设置失败，请重试。'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {error ? (
        <div className="rounded-xl border border-[#f5cbd3] bg-[#fff5f6] px-3 py-2 text-[12.5px] text-[#9f1239]">
          {error}
        </div>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <FieldLabel htmlFor="ai-model" hint="默认 deepseek-chat">
            模型名
          </FieldLabel>
          <Input
            id="ai-model"
            value={model}
            onChange={(event) => setModel(event.target.value)}
            placeholder="deepseek-chat"
            spellCheck={false}
            autoComplete="off"
            className="text-sm"
          />
        </div>
        <div>
          <FieldLabel htmlFor="ai-temperature" hint={`${temperature.toFixed(1)} / 2.0`}>
            温度
          </FieldLabel>
          <div className="flex h-[42px] items-center gap-3 rounded-xl border border-[#dcd6ca] bg-[#fffdfa] px-3">
            <input
              id="ai-temperature"
              type="range"
              min={0}
              max={2}
              step={0.1}
              value={temperature}
              onChange={(event) => setTemperature(Number(event.target.value))}
              className="h-1.5 w-full accent-[#4f46e5]"
            />
            <span className="w-8 shrink-0 text-right text-[12px] tabular-nums text-[#666d78]">
              {temperature.toFixed(1)}
            </span>
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#e8e2d7] bg-[#fbfaf6] px-3.5 py-3">
        <div>
          <div className="text-[13px] font-medium text-[#364151]">流式输出</div>
          <div className="mt-0.5 text-[11.5px] leading-5 text-[#8a857b]">
            开启后，生成过程中会显示模型返回的内容；完整 JSON 校验通过前仍不能保存。
          </div>
        </div>
        <Switch checked={stream} onChange={setStream} label="流式输出" />
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] leading-5 text-[#989184]">
          修改后对新开始的 AI 整理生效，不会修改已有会话的配置快照或已有卡片。
        </p>
        <Button onClick={() => void save()} loading={saving}>
          <Save size={14} />
          保存 AI 设置
        </Button>
      </div>
    </div>
  );
}

function OrganizeRulesForm({ initial }: { initial: AppSettings }) {
  const [rules, setRules] = useState(initial.organizeRules ?? '');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await updateSettings({ organizeRules: rules.trim() || undefined });
      toast(rules.trim() ? '整理规则已保存' : '整理规则已清空', 'success');
    } catch (error) {
      toast(errorText(error, '保存整理规则失败，请重试。'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      <textarea
        value={rules}
        onChange={(event) => setRules(event.target.value)}
        rows={6}
        spellCheck={false}
        placeholder={'例如：\n分类：概念/定义用「知识卡」，操作步骤用「步骤卡」\n标签：最多两级；一级只用 数学 / 英语 / 专业课\n整理：标题不超过 12 字；英文术语保留原文'}
        className="form-input w-full resize-y text-[13px] leading-6"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] leading-5 text-[#989184]">
          这段规则会同时用于「AI 整理」和「整理助手」；清空则恢复默认行为。
        </p>
        <Button onClick={() => void save()} loading={saving}>
          <Save size={14} />
          保存整理规则
        </Button>
      </div>
    </div>
  );
}

function AISettingsPanel() {
  const settings = useSettings();
  const { present: keyPresent, refresh: refreshKeyPresent } = useApiKeyPresent();
  const [keyInput, setKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const saveKey = async () => {
    if (!keyInput.trim()) {
      setKeyError('请输入 DeepSeek API Key。');
      return;
    }
    setSavingKey(true);
    setKeyError(null);
    try {
      const mode = await saveApiKey(keyInput);
      setKeyInput('');
      setShowKey(false);
      refreshKeyPresent();
      if (mode === 'persisted') {
        toast('API Key 已加密保存在本机', 'success');
      } else {
        toast('当前环境无法加密持久化，Key 只在本次会话有效。', 'info');
      }
    } catch (err) {
      setKeyError(errorText(err, '保存 API Key 失败，请重试。'));
    } finally {
      setSavingKey(false);
    }
  };

  const testConnection = async () => {
    setTesting(true);
    setKeyError(null);
    try {
      const key = keyInput.trim() || (await getApiKey());
      if (!key) {
        setKeyError('还没有可用的 API Key，请先输入并保存。');
        return;
      }
      await testDeepSeekConnection(key);
      toast('DeepSeek 连接成功', 'success');
    } catch (err) {
      setKeyError(errorText(err, '连接测试失败，请检查 Key 或网络。'));
    } finally {
      setTesting(false);
    }
  };

  const confirmClearKey = async () => {
    setClearing(true);
    try {
      await clearApiKey();
      refreshKeyPresent();
      setKeyInput('');
      setShowKey(false);
      setClearOpen(false);
      toast('API Key 已清除', 'success');
    } catch (err) {
      toast(errorText(err, '清除 API Key 失败，请重试。'), 'error');
    } finally {
      setClearing(false);
    }
  };

  if (!settings) return <PageLoading label="正在读取 AI 设置…" />;

  return (
    <div className="space-y-4">
      <section className="rounded-[24px] border border-[#e7e1d6] bg-[#fffdf9] p-4 shadow-[0_12px_34px_rgba(40,35,25,0.04)] sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#fff3d9] text-[#b26a08]">
              <KeyRound size={19} />
            </span>
            <div>
              <h2 className="font-serif text-[18px] font-semibold text-[#283343]">DeepSeek API Key</h2>
              <p className="mt-1 text-[12px] leading-6 text-[#838780]">
                只保存在这台设备并加密存储。保存后不会回显，也不会出现在日志、导出文件和请求体里。
              </p>
            </div>
          </div>
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-medium',
              keyPresent
                ? 'bg-[#e8f6f1] text-[#0f806f]'
                : 'bg-[#f3efe7] text-[#8b8376]',
            )}
          >
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                keyPresent ? 'bg-[#0f9388]' : 'bg-[#ada698]',
              )}
            />
            {keyPresent === null ? '检测中' : keyPresent ? '已配置' : '未配置'}
          </span>
        </div>

        {keyError ? (
          <div className="mt-4 rounded-xl border border-[#f5cbd3] bg-[#fff5f6] px-3 py-2 text-[12.5px] text-[#9f1239]">
            {keyError}
          </div>
        ) : null}

        <div className="mt-4">
          <FieldLabel htmlFor="deepseek-key">
            {keyPresent ? '输入新的 Key 以替换' : '输入 API Key'}
          </FieldLabel>
          <div className="relative max-w-xl">
            <Input
              id="deepseek-key"
              type={showKey ? 'text' : 'password'}
              value={keyInput}
              onChange={(event) => setKeyInput(event.target.value)}
              placeholder={keyPresent ? '密钥已保存，不回显；输入新 Key 可替换' : 'sk-…'}
              autoComplete="new-password"
              spellCheck={false}
              className="pr-11 text-sm"
            />
            <button
              type="button"
              aria-label={showKey ? '隐藏 Key' : '显示 Key'}
              onClick={() => setShowKey((value) => !value)}
              className="absolute right-2.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[#8e887c] hover:bg-[#f3efe7] hover:text-[#4f5968]"
            >
              {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button onClick={() => void saveKey()} loading={savingKey}>
            <Save size={14} />
            保存 Key
          </Button>
          <Button variant="secondary" onClick={() => void testConnection()} loading={testing}>
            <RefreshCw size={14} />
            测试连接
          </Button>
          <Button
            variant="ghost"
            className="text-[#a51a3b]"
            onClick={() => setClearOpen(true)}
            disabled={!keyPresent}
          >
            <Trash2 size={14} />
            清除 Key
          </Button>
        </div>

        <div className="mt-4 rounded-2xl border border-[#e1e5f2] bg-[#f6f8fc] px-3.5 py-2.5 text-[11.5px] leading-6 text-[#5f6d84]">
          <span className="inline-flex items-start gap-2">
            <LockKeyhole size={14} className="mt-0.5 shrink-0 text-[#3f7f77]" />
            Web 端使用 WebCrypto AES-GCM 加密，加密密钥不可导出并单独保存在浏览器本地；
            如果当前环境不支持或无法持久化，Key 只保存在本次会话内存中。
          </span>
        </div>
      </section>

      <section className="rounded-[24px] border border-[#e7e1d6] bg-[#fffdf9] p-4 shadow-[0_12px_34px_rgba(40,35,25,0.04)] sm:p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eeeaff] text-[#5a4fce]">
            <Sparkles size={19} />
          </span>
          <div>
            <h2 className="font-serif text-[18px] font-semibold text-[#283343]">模型与生成参数</h2>
            <p className="mt-1 text-[12px] leading-6 text-[#838780]">
              默认使用 DeepSeek 的 JSON 模式；也可以填写 DeepSeek 支持的其他模型名。
            </p>
          </div>
        </div>
        <div className="mt-5">
          <ModelSettingsForm key={`${settings.model}-${settings.temperature}-${settings.stream}`} initial={settings} />
        </div>
        <div className="mt-5 border-t border-[#f0ebe1] pt-4">
          <div className="mb-2 flex items-center gap-2">
            <h3 className="font-serif text-[15px] font-semibold text-[#2b3545]">AI 整理规则</h3>
            <span className="text-[11px] text-[#9a9386]">告诉 AI 怎么分类、怎么打标签、怎么排版</span>
          </div>
          <OrganizeRulesForm key={settings.organizeRules ?? ''} initial={settings} />
        </div>
        <div className="mt-4 border-t border-[#f0ebe1] pt-3 text-[10.5px] leading-5 text-[#a29b8e]">
          接口地址固定为 <span className="font-mono">https://api.deepseek.com</span>，
          浏览器会直接携带你的 Key 发起请求，不经过本应用服务器。
        </div>
      </section>

      <ConfirmDialog
        open={clearOpen}
        title="清除 API Key？"
        description="清除后，AI 整理无法继续使用，直到你重新填写 Key。已有卡片和 AI 会话不会受影响。"
        confirmLabel="清除 Key"
        danger
        loading={clearing}
        onCancel={() => setClearOpen(false)}
        onConfirm={() => void confirmClearKey()}
      />
    </div>
  );
}

function DataSettingsPanel() {
  const cards = useCards();
  const subCards = useSubCards();
  const cardTypes = useCardTypes();
  const tags = useTags();
  const sessions = useAllAISessions();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [exporting, setExporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<ExportPayload | null>(null);
  const [pendingFileName, setPendingFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const [clearSessionsOpen, setClearSessionsOpen] = useState(false);
  const [clearingSessions, setClearingSessions] = useState(false);

  const handleExport = async () => {
    setExporting(true);
    try {
      const payload = await exportData();
      downloadTextFile(exportFileName(), safeJsonStringify(payload), 'application/json;charset=utf-8');
      toast('JSON 备份已导出', 'success');
    } catch (err) {
      toast(errorText(err, '导出失败，请重试。'), 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleFilePicked = async (file: File | undefined) => {
    setImportError(null);
    if (!file) return;
    try {
      const text = await file.text();
      const payload = parseImportText(text);
      setPendingImport(payload);
      setPendingFileName(file.name);
    } catch (err) {
      setPendingImport(null);
      setPendingFileName('');
      setImportError(errorText(err, '无法读取或验证这个备份文件。'));
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const confirmImport = async () => {
    if (!pendingImport) return;
    setImporting(true);
    try {
      const summary = await importDataReplacing(pendingImport);
      toast(
        `恢复完成：${summary.cards} 张卡片、${summary.subCards} 张子卡片、${summary.tags} 个标签、${summary.cardTypes} 个类型`,
        'success',
      );
      setPendingImport(null);
      setPendingFileName('');
    } catch (err) {
      setImportError(errorText(err, '导入失败，现有数据保持不变。'));
      setPendingImport(null);
    } finally {
      setImporting(false);
    }
  };

  const confirmClearSessions = async () => {
    setClearingSessions(true);
    try {
      await clearAISessions();
      setClearSessionsOpen(false);
      toast('AI 会话记录已清除', 'success');
    } catch (err) {
      toast(errorText(err, '清除 AI 会话记录失败，请重试。'), 'error');
    } finally {
      setClearingSessions(false);
    }
  };

  const importSummary = pendingImport ? summarizeImport(pendingImport) : null;
  const activeGenerations = activeGenerationIds().length;
  const liveCardIds = new Set((cards ?? []).filter((card) => !card.deletedAt).map((card) => card.id));
  const liveSubCardCount = (subCards ?? []).filter((sub) => liveCardIds.has(sub.parentCardId)).length;

  return (
    <div className="space-y-4">
      <section className="rounded-[24px] border border-[#e7e1d6] bg-[#fffdf9] p-4 shadow-[0_12px_34px_rgba(40,35,25,0.04)] sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e8f3f0] text-[#0f806f]">
              <HardDrive size={19} />
            </span>
            <div>
              <h2 className="font-serif text-[18px] font-semibold text-[#283343]">本地数据</h2>
              <p className="mt-1 text-[12px] leading-6 text-[#838780]">
                卡片、子卡片、标签、卡片类型与 AI 会话都保存在当前浏览器的 IndexedDB 中。
              </p>
            </div>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ['卡片', cards ? cards.filter((card) => !card.deletedAt).length : null],
            ['子卡片', subCards ? liveSubCardCount : null],
            ['标签', tags?.length ?? null],
            ['卡片类型', cardTypes?.length ?? null],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-xl border border-[#eee8dd] bg-white/70 px-3 py-2.5">
              <div className="text-[10px] uppercase tracking-[0.12em] text-[#a0988b]">{label}</div>
              <div className="mt-1 font-serif text-xl font-semibold tabular-nums text-[#2d3848]">
                {value ?? '—'}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 text-[10.5px] leading-5 text-[#a29b8e]">
          浏览器清空站点数据会删除这些内容，建议定期导出 JSON。
        </div>
      </section>

      <section className="rounded-[24px] border border-[#e7e1d6] bg-[#fffdf9] p-4 shadow-[0_12px_34px_rgba(40,35,25,0.04)] sm:p-5">
        <h2 className="font-serif text-[18px] font-semibold text-[#283343]">导出与恢复</h2>
        <p className="mt-1 text-[12px] leading-6 text-[#838780]">
          JSON 备份包含卡片、子卡片、标签和卡片类型，不包含 API Key、AI 设置和 AI 会话记录。
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-[#e8e2d7] bg-white/65 p-3.5">
            <div className="flex items-center gap-2 text-[13px] font-medium text-[#354050]">
              <Download size={15} className="text-[#5e58c8]" />
              导出 JSON 备份
            </div>
            <p className="mt-1.5 text-[11.5px] leading-5 text-[#8b877e]">
              适合手动备份，或迁移到另一台浏览器/设备。
            </p>
            <Button
              variant="secondary"
              className="mt-3"
              onClick={() => void handleExport()}
              loading={exporting}
            >
              导出 JSON
            </Button>
          </div>
          <div className="rounded-2xl border border-[#e8e2d7] bg-white/65 p-3.5">
            <div className="flex items-center gap-2 text-[13px] font-medium text-[#354050]">
              <Upload size={15} className="text-[#5e58c8]" />
              从 JSON 备份恢复
            </div>
            <p className="mt-1.5 text-[11.5px] leading-5 text-[#8b877e]">
              会替换当前全部卡片、标签、类型和 AI 会话；API Key 与 AI 设置保留。
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(event) => void handleFilePicked(event.target.files?.[0])}
            />
            <Button
              variant="secondary"
              className="mt-3"
              onClick={() => fileInputRef.current?.click()}
            >
              选择 JSON 文件
            </Button>
          </div>
        </div>
        {importError ? (
          <div className="mt-3 rounded-xl border border-[#f5cbd3] bg-[#fff5f6] px-3 py-2 text-[12.5px] text-[#9f1239]">
            {importError}
          </div>
        ) : null}
        {pendingFileName ? (
          <div className="mt-3 text-[11.5px] text-[#8a8478]">已选择：{pendingFileName}</div>
        ) : null}
        {activeGenerations > 0 ? (
          <div className="mt-3 rounded-xl border border-[#f5dfb3] bg-[#fff9ec] px-3 py-2 text-[11.5px] leading-5 text-[#8a5a12]">
            当前有 {activeGenerations} 个 AI 生成正在进行。恢复备份会替换 AI 会话，可能导致这些生成中断。
          </div>
        ) : null}
      </section>

      <section className="rounded-[24px] border border-[#e7e1d6] bg-[#fffdf9] p-4 shadow-[0_12px_34px_rgba(40,35,25,0.04)] sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-[18px] font-semibold text-[#283343]">AI 会话记录</h2>
            <p className="mt-1 max-w-xl text-[12px] leading-6 text-[#838780]">
              失败的请求会保留原文，便于重试或降级保存。会话记录只保存在本机，不进入 JSON 导出。
              当前共 {sessions?.length ?? 0} 条。
            </p>
          </div>
          <Button
            variant="ghost"
            className="text-[#a51a3b]"
            onClick={() => setClearSessionsOpen(true)}
            disabled={!sessions || sessions.length === 0}
          >
            <Trash2 size={14} />
            清除记录
          </Button>
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(pendingImport)}
        title="用备份替换当前数据？"
        description={
          <div className="space-y-2">
            <p>即将导入 {pendingFileName || '所选备份'}：</p>
            {importSummary ? (
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#ece6db] bg-[#fbfaf6] px-3 py-2.5 text-[12.5px]">
                <span>{importSummary.cards} 张卡片</span>
                <span>{importSummary.subCards} 张子卡片</span>
                <span>{importSummary.tags} 个标签</span>
                <span>{importSummary.cardTypes} 个卡片类型</span>
              </div>
            ) : null}
            <p className="text-[#9f1239]">
              当前全部卡片、子卡片、标签、卡片类型和 AI 会话会被替换，且无法撤销。
              API Key 与 AI 设置会保留。请先确认已导出现有数据。
            </p>
          </div>
        }
        confirmLabel="替换并恢复"
        confirmLabelBusy="正在恢复…"
        danger
        loading={importing}
        onCancel={() => setPendingImport(null)}
        onConfirm={() => void confirmImport()}
      />

      <ConfirmDialog
        open={clearSessionsOpen}
        title="清除全部 AI 会话记录？"
        description="这会删除所有 AI 草稿、失败记录和原始输入，且无法恢复。已经保存的卡片不受影响。"
        confirmLabel="清除记录"
        danger
        loading={clearingSessions}
        onCancel={() => setClearSessionsOpen(false)}
        onConfirm={() => void confirmClearSessions()}
      />
    </div>
  );
}

function PrivacyPanel() {
  return (
    <div className="space-y-4">
      <Callout tone="ai">
        <ShieldCheck size={16} className="mt-1 shrink-0" />
        <div>
          <div className="font-medium">本地优先，但不等于绝对安全</div>
          <div className="mt-0.5">
            卡片和设置默认保存在当前浏览器；AI 请求会把原文发送给 DeepSeek API 处理。
            请不要粘贴你不希望交给 DeepSeek 处理的敏感信息。
          </div>
        </div>
      </Callout>

      <section className="rounded-[24px] border border-[#e7e1d6] bg-[#fffdf9] p-4 shadow-[0_12px_34px_rgba(40,35,25,0.04)] sm:p-5">
        <h2 className="relative flex items-start gap-3 font-serif text-[18px] font-semibold text-[#283343]">
          <HardDrive size={20} className="mt-0.5 shrink-0 text-[#0f806f]" />
          <span>
            数据存在哪里
            <span className="mt-1 block font-sans text-[12px] font-normal leading-6 text-[#838780]">
              当前浏览器的 IndexedDB 中只有这台设备、这个浏览器来源可读。数据不会自动同步到其他设备或云端。
            </span>
          </span>
        </h2>
        <ul className="mt-4 space-y-2 pl-7 text-[12px] leading-6 text-[#666f7d]">
          <li>• 应用申请浏览器持久化存储，但浏览器仍可能因清理站点数据、隐私模式、存储压力或卸载而删除本地数据。</li>
          <li>• 清除浏览器站点数据会删除卡片、标签、类型、会话和本地密钥；请在设置 → 数据中定期导出 JSON。</li>
          <li>• 当前版本不提供自动备份与云同步，JSON 导出是手动备份方式。</li>
        </ul>
      </section>

      <section className="rounded-[24px] border border-[#e7e1d6] bg-[#fffdf9] p-4 shadow-[0_12px_34px_rgba(40,35,25,0.04)] sm:p-5">
        <h2 className="relative flex items-start gap-3 font-serif text-[18px] font-semibold text-[#283343]">
          <Cloud size={20} className="mt-0.5 shrink-0 text-[#5e58c8]" />
          <span>
            发送给 DeepSeek 的内容
            <span className="mt-1 block font-sans text-[12px] font-normal leading-6 text-[#838780]">
              只在你点击“生成卡片草稿”“重试整理”或“重新生成”时发起请求。
            </span>
          </span>
        </h2>
        <ul className="mt-4 space-y-2 pl-7 text-[12px] leading-6 text-[#666f7d]">
          <li>• 发送内容：原始文本、目标卡片类型 ID/名称、目标标签、可用类型与标签路径、模型名、温度、流式开关。</li>
          <li>• API 请求直接从浏览器发往 <span className="font-mono">api.deepseek.com</span>，不经过本应用服务器。</li>
          <li>• DeepSeek 如何处理请求受其服务条款和隐私政策约束；本应用无法控制第三方日志与保留策略。</li>
          <li>• 离线时 AI 不可用，已有卡片、编辑、标签、搜索和导出仍可使用。</li>
        </ul>
        <a
          href="https://api-docs.deepseek.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-flex items-center gap-1.5 pl-7 text-[12px] font-medium text-[#4f46c4] underline decoration-[#c7c3ff] underline-offset-2"
        >
          DeepSeek 开放平台文档
          <ExternalLink size={12} />
        </a>
      </section>

      <section className="rounded-[24px] border border-[#e7e1d6] bg-[#fffdf9] p-4 shadow-[0_12px_34px_rgba(40,35,25,0.04)] sm:p-5">
        <h2 className="relative flex items-start gap-3 font-serif text-[18px] font-semibold text-[#283343]">
          <KeyRound size={20} className="mt-0.5 shrink-0 text-[#b26a08]" />
          <span>
            API Key 的保存方式
            <span className="mt-1 block font-sans text-[12px] font-normal leading-6 text-[#838780]">
              Key 只保存在本机，不会随卡片导出，也不会写入日志。
            </span>
          </span>
        </h2>
        <ul className="mt-4 space-y-2 pl-7 text-[12px] leading-6 text-[#666f7d]">
          <li>• Web 端使用 WebCrypto AES-GCM 加密；用于加密的 CryptoKey 不可导出，保存在独立的本地数据库中。</li>
          <li>• 设置页保存后不会回显 Key；导出 JSON 仅包含卡片、子卡片、标签和卡片类型。</li>
          <li>• 如果当前浏览器环境不支持 WebCrypto 或无法加密持久化，Key 只保留在本次会话内存中。</li>
          <li>• 本地加密不能抵御已经控制浏览器的恶意扩展、脚本或物理设备访问；请在可信设备上使用。</li>
        </ul>
      </section>

      <section className="rounded-[24px] border border-[#e7e1d6] bg-[#fffdf9] p-4 shadow-[0_12px_34px_rgba(40,35,25,0.04)] sm:p-5">
        <h2 className="relative flex items-start gap-3 font-serif text-[18px] font-semibold text-[#283343]">
          <Info size={20} className="mt-0.5 shrink-0 text-[#8c857a]" />
          <span>
            其他说明
            <span className="mt-1 block font-sans text-[12px] font-normal leading-6 text-[#838780]">
              这个版本不做账号、不做遥测，也不接入第三方统计或外部字体服务。
            </span>
          </span>
        </h2>
        <ul className="mt-4 space-y-2 pl-7 text-[12px] leading-6 text-[#666f7d]">
          <li>• AI 会话记录包含你的原始输入，可随时在“数据与备份”中清除。</li>
          <li>• 卡片中的远程图片或链接会在渲染时被浏览器直接访问相应网站；远程图片不受本应用控制。</li>
          <li>• 当前版本不提供云同步、多端同步、自动分类或关联图谱，这些属于后续阶段。</li>
        </ul>
      </section>
    </div>
  );
}

export function SettingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const tab: SettingsTab =
    rawTab === 'data' || rawTab === 'privacy' ? rawTab : 'ai';
  const setTab = (next: SettingsTab) => {
    setSearchParams(next === 'ai' ? {} : { tab: next }, { replace: true });
  };

  return (
    <div className="paper-texture h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl px-4 py-6 pb-16 sm:px-7 lg:px-10 lg:py-9">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#e2dcd0] bg-white/60 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#898070]">
            <ShieldCheck size={12} />
            本机设置
          </div>
          <h1 className="mt-3 font-serif text-[30px] font-semibold tracking-[-0.02em] text-[#1f2938]">
            设置
          </h1>
          <p className="mt-1.5 max-w-xl text-[13px] leading-6 text-[#7b8290]">
            配置 DeepSeek、管理本地备份，并了解数据与 Key 的保存方式。
          </p>
        </div>

        <div className="mt-6">
          <Segmented<SettingsTab>
            options={[
              { value: 'ai', label: 'AI 配置', icon: <Sparkles size={13} /> },
              { value: 'data', label: '数据与备份', icon: <Database size={13} /> },
              { value: 'privacy', label: '隐私说明', icon: <ShieldCheck size={13} /> },
            ]}
            value={tab}
            onChange={setTab}
            ariaLabel="设置分区"
          />
        </div>

        <div className="mt-5">
          {tab === 'ai' ? <AISettingsPanel /> : null}
          {tab === 'data' ? <DataSettingsPanel /> : null}
          {tab === 'privacy' ? <PrivacyPanel /> : null}
        </div>
      </div>
    </div>
  );
}
