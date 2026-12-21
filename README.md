# 拾页 · AI 卡片笔记

> 把复制来的内容，整理成能用的知识卡片。

一个本地优先的 **Web/PWA** 卡片笔记应用：粘贴任意文本，让 DeepSeek 整理成结构化草稿；先预览、编辑、确认，再写入卡片库。数据保存在浏览器 IndexedDB 中，离线仍可查看、编辑、搜索和导出。

- **在线网页版（GitHub Pages）**：<https://tfeng2005.github.io/shiye-ai-card-notes/> — 手机浏览器直接打开，可「添加到主屏幕」当 App 用；首次打开会缓存资源，之后断网也能用。
- **Android APK**：见 [Releases v0.1.0](https://github.com/tfeng2005/shiye-ai-card-notes/releases/tag/v0.1.0)。

![卡片库与编辑器](docs/screenshots/cards.png)

![AI 草稿预览](docs/screenshots/ai-preview.png)

## Android APK（离线可用）

GitHub Releases 页面提供打包好的 **拾页 Android APK**（`com.shiye.cardnotes`，版本 1.0，Android 8.0 / API 26 及以上），下载后直接安装即可：

- 网页应用全部打进 APK 的 `assets/www`，由内置 WebView 外壳在本地提供，**不需要电脑、服务器或同步，打开即用，断网也能看/编辑/搜索/导出**。
- 只有「AI 整理 / AI 分类」需要联网调用 DeepSeek API（在「设置 → AI 配置」填入自己的 API Key，Key 只存在手机本机）。
- 权限只有网络（`INTERNET`）；卡片数据保存在 App 自己的 WebView 本地存储里；**卸载 App 会清空本地数据**，换机或卸载前请在「设置 → 数据与备份」导出 JSON。
- 本仓库的 `android-template/` 是用来生成该 APK 的 Android WebView 外壳（模板说明见其中 README，构建需要 Android SDK / Gradle）。

从网页版变成 APK 的改动：点开已有卡片默认进入预览模式；修复 WebView 下的资源路径与启动图标。

## 本轮交付

按已确认的 MVP 范围，交付完整的 **Web/PWA 版本**：

- React + TypeScript + Vite + Tailwind CSS，响应式布局，桌面与手机可用。
- IndexedDB（Dexie）本地存储；PWA 静态资源离线缓存。
- 卡片库：虚拟滚动、搜索、类型/标签/收藏/归档视图、拖拽排序、展开预览。
- 卡片编辑器：自动增高编辑区、自动保存、Markdown/LaTeX 分栏预览、子卡片、收藏、归档、复制、软删除。
- 自定义卡片类型：图标、颜色、默认字段、默认标签、子卡片开关。
- n 级标签树：创建、重命名、移动、合并（递归合并同名子标签）、删除；卡片/子卡片多标签；标签自动补全与最近使用。
- 搜索：标题、正文、标签路径、子卡片内容与子卡片标签。
- AI 整理：流式/非流式、严格 JSON 校验、草稿预览编辑、重新生成、只保留正文、合并为一张、拆成多张、失败重试、失败时原文降级保存。
- 数据：JSON 导出与整库恢复导入、整库替换确认、AI 会话记录管理。
- 隐私与密钥：API Key 本机 WebCrypto 加密；导出与日志不包含 Key；设置页提供完整隐私说明。

### 本轮不包含

- Tauri / Electron 桌面壳与原生 SQLite（当前手机环境缺少 Rust 与 WebKitGTK，无法编译验证桌面端）。
- Markdown 导入/导出、自动备份、回收站恢复界面、深色模式、快捷键、撤销/重做、标签 AND/OR 组合、递归子卡片、云同步。
- 真实 DeepSeek API 的自动化调用：测试使用模拟的 DeepSeek SSE 响应；真实联调需要在设置页填入你自己的 API Key。

删除卡片目前是软删除并从列表、搜索、导出中隐藏，没有恢复入口；这与已确认的 MVP 范围一致。

## 技术实现

| 层次 | 实现 |
| --- | --- |
| UI | React 19、React Router、Tailwind CSS、lucide-react |
| 状态 | Zustand（通知、AI 流式进度）+ Dexie liveQuery |
| 数据 | Dexie / IndexedDB，数据库 `shiye-notes` |
| 密钥 | 独立 IndexedDB 数据库 `shiye-secrets`；WebCrypto AES-GCM，加密 KEY 不可导出 |
| 校验 | Zod |
| Markdown | markdown-it（GFM、任务列表）+ 自定义 KaTeX 规则 + highlight.js |
| 交互 | dnd-kit、TanStack Virtual |
| PWA | 手写 Service Worker（预缓存应用资源，导航离线回退） |
| 测试 | Vitest、Testing Library、fake-indexeddb、Playwright |

所有写操作经过 `src/core` 的领域服务；AI 确认保存、标签移动/合并、整库恢复都在事务中执行。`src/core` 不依赖 DOM 存储实现，后续接入 SQLite / Tauri 时主要替换存储适配层。

```text
src/
  core/         卡片、标签、类型、搜索、导入导出、AI 客户端与运行器、Markdown 渲染
  components/   通用 UI、卡片列表/编辑器、子卡片、标签选择器、Markdown 工作区
  pages/        卡片库、AI 整理、AI 草稿预览、标签、类型、设置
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

## 测试

```bash
pnpm test          # 42 个单元测试
pnpm test:e2e      # 会先自动 build；再运行 8 个 Playwright 验收测试
```

第一次运行端到端测试前需要安装 Chromium：

```bash
pnpm exec playwright install chromium
```

如果本机已经有一份 Chromium/Chrome 可执行文件，可以用环境变量指定：

```bash
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium pnpm test:e2e
```

当前结果：**42 个单元测试、8 个端到端测试全部通过**。生产构建约 1.3 MB JavaScript（gzip 约 405 KB）。在 1200 张卡片的本地基准中，虚拟列表只渲染约 11 个卡片节点，搜索“关键词→结果”约 110 ms（当前测试机与 Chromium 版本）。

端到端测试使用模拟 DeepSeek SSE 响应，覆盖验收标准 1–9：

| 验收项 | 覆盖 |
| --- | --- |
| 1. 公式渲染 | 验收测试 1；Markdown 单元测试 |
| 2. AI 生成草稿、预览后保存 | 验收测试 4；AI 动作测试 |
| 3. 至少 3 张子卡片，折叠/排序/删除 | 验收测试 3 |
| 4. 创建三级标签并按标签筛选 | 验收测试 2 |
| 5. 自定义公式卡与默认标签 | 验收测试 2 |
| 6. 刷新/重开后数据仍在 | 验收测试 1、离线测试 |
| 7. 导出 JSON 后恢复导入 | 验收测试 6 |
| 8. 搜索标题、正文、标签、子卡片 | 验收测试 2 |
| 9. 密钥不出现在日志与导出中 | 验收测试 4；AI 客户端单元测试 |
| 额外 | AI 失败保留原文/重试/降级保存、拆分/合并/只保留正文、重新生成、PWA 离线编辑 |

## 数据导出与恢复

设置 → 数据与备份：

- 手动备份：导出 JSON。内容为 `cardTypes`、`tags`、`cards`、`subCards` 和格式版本。
- 恢复：导入 JSON 前先展示数量，确认后**整库替换**卡片、子卡片、标签、类型和 AI 会话；API Key、AI 设置保留。当前版本不提供合并导入。
- 不进入导出：API Key、AI 设置、AI 会话记录、AI 输出、API 请求日志。
- 当前版本没有自动备份；请手动导出并妥善保存。

## 隐私边界

- 点击“生成卡片草稿”“重试整理”或“重新生成”时，原文、目标卡片类型、目标标签、可用类型与标签路径、模型/温度/流式设置会发送给 DeepSeek。
- DeepSeek 如何处理请求受其服务条款与隐私政策约束，本应用无法控制第三方日志和保留策略。
- WebCrypto 不可用或无法持久化时，Key 只保存在本次会话内存中，并在界面提示。
- 本地加密不能抵御已经控制浏览器的恶意脚本、扩展或设备访问；请在可信设备上使用。
- 卡片里的远程图片和链接由浏览器直接访问第三方站点。

更多设计细节见 [docs/DESIGN.md](docs/DESIGN.md)。

## 下一阶段

1. Tauri 2 + 原生 SQLite / 系统钥匙串桌面壳。
2. 回收站恢复、Markdown 导入/导出、自动备份、版本历史。
3. 全局快捷键、撤销/重做、深色模式、标签 AND/OR 组合、递归子卡片、JSON 合并导入。
4. 云同步、多端、AI 自动分类、卡片关联图谱、模板市场（原第三阶段规划）。
