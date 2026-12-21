# 拾页 · AI 对话记录

> 把和 AI 的对话里值得留下的内容，整理成能检索的知识卡片。

一个本地优先的 **Web/PWA + Android** 应用：把 AI 对话（整段对话或其中有用的回答）粘贴进来，让 DeepSeek 整理成结构化卡片；先预览、编辑、确认，再写入卡片库。数据保存在本机 IndexedDB，离线也能查看、编辑、搜索和导出。

- **在线网页版（GitHub Pages）**：<https://tfeng2005.github.io/shiye-ai-card-notes/> — 手机浏览器直接打开，可「添加到主屏幕」当 App 用；首次打开会缓存资源，之后断网也能用。
- **Android APK**：见 [Releases](https://github.com/tfeng2005/shiye-ai-card-notes/releases)。

![卡片库与编辑器](docs/screenshots/cards.png)

![AI 草稿预览](docs/screenshots/ai-preview.png)

## 它解决什么

用 AI 久了，真正有用的回答散在一次次对话里，找不到、翻不回来。拾页把它们收下来：

- **记录**：粘贴 AI 对话 / 回答 → AI 整理成标题、正文、公式、标签的卡片
- **查得到**：标题、正文、标签、子卡片全文搜索
- **留得住**：本机存储，支持 JSON 导出与整库恢复
- **按你的规矩来**：告诉 AI 怎么分类、怎么打标签，它会记住；标签乱了可以让它给重整建议

## 功能

- **AI 整理**：粘贴原文 → 生成草稿 → 预览编辑 → 确认保存。支持流式/非流式、严格 JSON 校验、重新生成、只保留正文、合并为一张、拆成多张、失败重试、失败时原文降级保存。
- **AI 整理规则**：在设置里写“怎么分类、怎么打标签、标题多长”，AI 整理和助手都会照做；每次整理还能临时补一句“本次说明”。
- **整理助手（对话式）**：像聊天一样告诉它怎么整理；它给的建议（保存规则、合并/改名/移动标签）都要你点确认才执行。
- **卡片库**：虚拟滚动、搜索、类型/标签/收藏/归档视图、拖拽排序、展开预览。
- **编辑器**：自动保存、Markdown/LaTeX 分栏与预览、子卡片、收藏、归档、复制、软删除。
- **卡片类型**：自定义图标、颜色、默认字段、默认标签、子卡片开关。
- **标签树**：n 级创建、重命名、移动、合并（递归合并同名子标签）、删除；支持标签自动补全。
- **数据**：JSON 导出、整库恢复（确认后替换）；AI 会话记录；对话记录管理。
- **隐私**：API Key 本机 WebCrypto 加密，导出与日志不含 Key。

## 手机

- 浏览器里当 PWA 用（可安装到主屏）。
- **Android APK**：WebView 壳，把网页应用全部打进 APK 的内部资源，由内置 WebView 外壳在本地提供，**不需要电脑、服务器或同步，打开即用，断网也能看/编辑/搜索/导出**。
  - 只有「AI 整理 / 整理助手」需要联网调用 DeepSeek API（在「设置 → AI 配置」填入自己的 API Key，Key 只存在手机本机）。
  - 权限只有网络（`INTERNET`）；卡片数据保存在 App 自己的 WebView 本地存储里；**卸载 App 会清空本地数据**，换机或卸载前请在「设置 → 数据与备份」导出 JSON。
  - 本仓库的 `android-template/` 是用来生成该 APK 的 Android WebView 外壳（模板说明见其中 README，构建需要 Android SDK / Gradle）。

## 技术实现

| 层次 | 实现 |
| --- | --- |
| UI | React 19、React Router、Tailwind CSS、lucide-react |
| 状态 | Zustand（通知、AI 流式进度）+ Dexie liveQuery |
| 数据 | Dexie / IndexedDB，数据库 `shiye-notes` |
| 密钥 | 独立 IndexedDB 数据库 `shiye-secrets`；WebCrypto AES-GCM |
| 校验 | Zod |
| Markdown | markdown-it（GFM、任务列表）+ 自定义 KaTeX 规则 + highlight.js |
| 交互 | dnd-kit、TanStack Virtual |
| PWA | 手写 Service Worker（预缓存资源，离线回退） |
| 测试 | Vitest、Testing Library、fake-indexeddb、Playwright |
| Android | 原生 WebView 壳（assets 内置 `dist/`），`applicationId com.shiye.cardnotes` |

```text
src/
  core/         卡片、标签、类型、搜索、导入导出、AI 客户端与整理助手、Markdown 渲染
  components/   通用 UI、卡片列表/编辑器、子卡片、标签选择器、Markdown 工作区
  pages/        卡片库、AI 整理、AI 草稿预览、整理助手、标签、类型、设置
  hooks/        Dexie liveQuery 数据订阅
  e2e/          Playwright 验收测试
  test/         测试环境初始化
docs/           截图与设计说明
```

AI 请求由浏览器直接发往 `https://api.deepseek.com`，没有自己的后端。API Key 只在请求时放进 `Authorization` 请求头；不写入请求体、控制台日志、AI 会话或导出文件。

## 运行

要求 Node.js 22+、pnpm。

```bash
pnpm install
pnpm dev          # http://127.0.0.1:5173
pnpm build        # 类型检查 + 生产构建，输出 dist/
pnpm preview      # http://127.0.0.1:4173，启用 PWA/Service Worker
```

将 `dist/` 部署到任意静态站点根路径即可使用。首次在线打开后，Service Worker 会预缓存资源，之后断网仍可打开、查看和编辑本地卡片。

在浏览器中安装为 PWA 后，可作为桌面窗口或手机主屏应用使用。数据按“协议 + 域名 + 端口”隔离；清除站点数据会删除卡片和本地密钥。

**打 APK**：把 `dist/` 放进 `android-template/app/src/main/assets/`，用 Gradle 构建 debug APK：
`cd android-template && ANDROID_HOME=... gradle :app:assembleDebug`。

## 测试

```bash
pnpm test          # 单元测试
pnpm test:e2e      # 会先自动 build；再运行 Playwright 验收测试
```

第一次运行端到端测试前需要安装 Chromium（`pnpm exec playwright install chromium`）；已有 Chromium 可用 `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium` 指定。

端到端测试使用模拟 DeepSeek SSE 响应，覆盖：

| 验收项 | 覆盖 |
| --- | --- |
| 公式渲染 | 验收测试 + Markdown 单元测试 |
| AI 生成草稿、预览后保存 | 验收测试 + AI 动作测试 |
| 子卡片折叠/排序/删除 | 验收测试 |
| 三级标签与按标签筛选 | 验收测试 |
| 自定义公式卡与默认标签 | 验收测试 |
| 刷新/重开后数据仍在 | 验收测试、离线测试 |
| 导出 JSON 后恢复导入 | 验收测试 |
| 搜索标题、正文、标签、子卡片 | 验收测试 |
| 密钥不出现在日志与导出中 | 验收测试 + AI 客户端单元测试 |
| 整理规则注入 / 助手回复解析 / 标签重整 | 单元测试 |
| AI 失败保留原文、重试、降级保存、拆分合并、重新生成 | 验收测试 |

## 数据导出与恢复

设置 → 数据与备份：

- 手动备份：导出 JSON。内容为 `cardTypes`、`tags`、`cards`、`subCards` 和格式版本。
- 恢复：导入 JSON 前先展示数量，确认后整库替换卡片、子卡片、标签、类型和 AI 会话；API Key、AI 设置保留。当前版本不提供合并导入。
- 不进入导出：API Key、AI 设置、AI 会话记录、AI 输出、API 请求日志。
- 当前版本没有自动备份；请手动导出并妥善保存。

## 隐私边界

- 点击“生成卡片草稿”“重试整理”“重新生成”或发送助手消息时，原文、目标卡片类型、目标标签、可用类型与标签路径、整理规则、模型/温度/流式设置会发送给 DeepSeek。
- DeepSeek 如何处理请求受其服务条款与隐私政策约束，本应用无法控制第三方日志和保留策略。
- WebCrypto 不可用或无法持久化时，Key 只保存在本次会话内存中，并在界面提示。
- 本地加密不能抵御已经控制浏览器的恶意脚本、扩展或设备访问；请在可信设备上使用。
- 卡片里的远程图片和链接由浏览器直接访问第三方站点。

更多设计细节见 [docs/DESIGN.md](docs/DESIGN.md)。

## 更新记录

- **v0.1.1**：新增对话式「整理助手」、AI 整理规则、标签重整建议（确认后执行）；名称与定位改为「AI 对话记录」；修复 WebView 下资源找不到（Vite `base` 改为 `./`）、启动图标、点开已有卡片默认进入预览。
- **v0.1.0**：首个 Web/PWA 版本 + Android WebView 壳。

## 许可证

MIT
