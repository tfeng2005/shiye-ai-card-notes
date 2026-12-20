# 拾页 · 产品与技术设计

> 本文件记录当前 Web/PWA MVP 的实际设计，用于后续迭代和桌面壳迁移时对照。

## 1. 产品信息架构

- **卡片库（首页）**：全部 / 收藏 / 归档视图；全文搜索、类型/单标签筛选、排序；卡片行展开预览、收藏、归档、复制、删除、拖拽排序；卡片详情与 Markdown 编辑器。
- **AI 整理**：粘贴原文、选择目标类型/标签、生成草稿；草稿预览与编辑；重新生成、只保留正文、合并为一张、拆成多张；会话历史；失败重试与原文降级保存。
- **标签**：层级树、最近使用、自动补全；创建、重命名、移动、合并、删除。
- **卡片类型**：图标、颜色、默认字段、默认标签、子卡片开关。
- **设置**：AI 配置、数据导出/恢复、隐私说明。

核心对象关系：

- CardType 1—N Card
- Card 1—N SubCard
- Card N—M Tag；SubCard 在 `custom` 模式 N—M Tag
- CardType N—M Tag（默认标签）
- AISession 保存后关联 0—N Card

AI 的直接产物永远是草稿会话，不是卡片；只有用户确认才写入卡片库。

## 2. 页面

| 页面 | 路由 | 说明 |
| --- | --- | --- |
| 卡片库 | `/cards` | 桌面双栏；窄屏列表/详情切换；虚拟滚动；行展开 |
| 卡片详情 | `/cards/:id` | 编辑/分栏/预览；自动保存；子卡片；收藏/归档/复制/删除 |
| AI 整理 | `/ai` | 原文、目标类型/标签、生成、历史会话 |
| AI 草稿预览 | `/ai/sessions/:sessionId` | 生成进度、草稿编辑、动作、确认保存、失败重试 |
| 标签 | `/tags` | 标签树与所有标签操作 |
| 卡片类型 | `/types` | 类型配置与删除迁移 |
| 设置 | `/settings?tab=ai|data|privacy` | AI、数据、隐私 |

## 3. 数据模型（IndexedDB / Dexie）

ID 使用 UUIDv7；时间为 UTC ISO 8601 字符串。多标签以 ID 数组保存；未来 SQLite 适配器可映射为关联表。

- **Card**：`id`、`title`、`markdown`、`cardTypeId`、`fields: Record<string,string>`、`tagIds`、`parentId?`（预留，不用于子卡片）、`sortOrder`、`source { kind: manual|ai|import, ref?, label? }`、`isFavorite`、`archivedAt`、`deletedAt`、`createdAt`、`updatedAt`。
- **SubCard**：`id`、`parentCardId`、`title`、`markdown`、`tagMode: inherit|custom`、`tagIds`、`sortOrder`、`createdAt`、`updatedAt`。
- **CardType**：`id`、`name`（唯一）、`icon`、`color`、`defaultFields[]`、`defaultTagIds`、`allowSubCards`、`allowNestedSubCards`（预留，MVP 只开放一层）、`sortOrder`、`isBuiltin`、时间戳。
  - `defaultFields` 项：`{ key, label, kind: text|markdown|latex|number|select, required, options?, defaultValue? }`。
- **Tag**：`id`、`name`、`parentId`、`path`（如 `学习/数学/线性代数`）、`color`、`sortOrder`、时间戳。
- **AISession**：`id`、`inputText`、`outputJson`、`draftJson`、`status: generating|ready|failed|saved|discarded`、`targetCardTypeId`、`targetTagIds`、`model`、`temperature`、`stream`、`errorCode`、`errorMessage`、`savedCardIds`、`resolvedCardTypeId`、`warnings`、时间戳。不包含 API Key。
- **settings**：只有 `model`、`temperature`、`stream` 等非敏感值。

规则：

- 重命名/移动标签时，在一个事务内重算整棵子树的 `path`。
- 合并标签时重指向卡片、子卡片、类型默认标签和 AI 目标标签；子标签移动到目标下，同名冲突递归合并。
- 删除标签只解除引用，不删除卡片。默认“子标签上移一级”，也可选择删除整棵子树。
- 删除卡片写 `deletedAt` 并从列表、搜索、导出隐藏；归档写 `archivedAt`，与删除分开。
- 删除卡片类型时，若有卡片使用则必须先选择迁移目标；卡片正文、标签、字段值保留。
- AI 保存单次事务内创建卡片、子卡片、新标签并更新会话状态；会话已保存后不可再次保存。
- 编辑器保存内容时，以数据库当前的收藏/归档/来源等元数据为准，避免旧编辑状态覆盖这些操作。

## 4. AI 整理接口

上游：`POST https://api.deepseek.com/chat/completions`。浏览器直连，无中间服务器；Key 只放在 `Authorization` 头。

### 逻辑请求（作为 user message 的 JSON 内容）

```json
{
  "inputText": "洛伦兹力是运动电荷在电磁场中受到的力：F = q(E + v × B)。只考虑磁场时 F = qv × B，方向用右手定则判断。",
  "target": {
    "cardTypeId": "ct_formula",
    "cardTypeName": "公式卡",
    "tagIds": ["tag_em"],
    "tagPaths": ["学习/物理/电磁学"]
  },
  "available": {
    "cardTypes": [
      { "id": "ct_knowledge", "name": "知识卡", "description": "自由结构化的知识卡片" },
      { "id": "ct_formula", "name": "公式卡", "description": "公式、条件、推导与例子" }
    ],
    "tagPaths": ["学习/物理/电磁学", "学习/数学/微积分"]
  },
  "options": {
    "language": "zh-CN",
    "maxSubcards": 4
  }
}
```

### 上游请求体

```json
{
  "model": "deepseek-chat",
  "temperature": 0.2,
  "stream": true,
  "response_format": { "type": "json_object" },
  "messages": [
    { "role": "system", "content": "……中文知识整理系统提示词……" },
    { "role": "user", "content": "{\"inputText\":\"……\",\"target\":{},\"available\":{},\"options\":{}}" }
  ]
}
```

系统提示词要点：只能基于原文事实；不编造、不补充；中文优先；公式转 LaTeX（行内 `$...$`、块级 `$$...$$`）；`cardType` 必须来自可用类型并优先符合目标；标签为完整路径；最多 4 个子卡片；只输出一个合法 JSON 对象，不要代码围栏或解释。

### 模型输出（JSON 字符串）

```json
{
  "title": "洛伦兹力",
  "cardType": "公式卡",
  "markdown": "## 定义\n\n运动电荷在电磁场中受到的力：\n\n$$\n\\vec{F}=q(\\vec{E}+\\vec{v}\\times\\vec{B})\n$$\n\n## 磁场情形\n\n只考虑磁场时：\n\n$$\n\\vec{F}=q\\vec{v}\\times\\vec{B},\\qquad F=qvB\\sin\\theta\n$$\n\n方向用右手定则判断。",
  "tags": ["学习/物理/电磁学"],
  "subcards": [
    { "title": "右手定则", "markdown": "磁场情形下，$\\vec{v}\\times\\vec{B}$ 的方向用右手定则判断。" },
    { "title": "适用条件", "markdown": "只考虑磁场、不考虑电场时使用 $\\vec{F}=q\\vec{v}\\times\\vec{B}$。" }
  ]
}
```

解析规则：

- 支持剥掉意外的 ```json 代码围栏；否则严格 `JSON.parse` + Zod 校验，未知字段忽略。
- 校验失败、空返回、网络、鉴权、限流、超时、上下文超长分别进入失败态，错误码写入 `AISession`，原文保留。
- 流式输出只累计 `choices[0].delta.content`；收到 `[DONE]` 后解析完整 JSON。校验通过前不能保存。
- 目标卡片类型由用户选择：AI 返回的类型不匹配时保留目标并写入 warning；用户可在预览中改。标签建议中的新标签只在确认保存时创建。
- 事实错误无法被程序完全校验，因此所有 AI 结果必须经过预览确认；没有“自动保存”路径。

### 失败响应（本地会话状态）

```json
{
  "sessionId": "ais_...",
  "status": "failed",
  "error": {
    "code": "AI_INVALID_JSON",
    "message": "模型输出无法解析为合法 JSON；原文已保留，可重试或直接保存为普通卡片。",
    "retryable": true
  }
}
```

## 5. 存储、搜索与离线

- 搜索是派生的内存文档：卡片标题、正文、卡片标签路径、子卡片标题/正文、子卡片有效标签。每次数据变化后由页面重建，查询为大小写不敏感的子串匹配，多个空白分隔词按 AND。1200 张卡片实测可用。
- 本地密钥：WebCrypto AES-GCM 加密，CryptoKey 以不可导出方式单独保存在 `shiye-secrets`，密文同样在该数据库；主业务库没有 Key。
- PWA：构建后由 Vite 插件生成 `sw.js`，预缓存所有构建资源；导航请求网络优先、失败回退缓存的 `index.html`；同源静态资源缓存优先。DeepSeek 等跨域请求不经过缓存。`cache.match` 使用 `ignoreVary` 避免预览服务器的 `Vary: Origin` 导致离线资源不命中。
- WebCrypto 不可用时 Key 仅在内存；在界面中有明确说明，不会写明文。

## 6. 导出格式

```json
{
  "format": "ai-card-notes",
  "version": 1,
  "exportedAt": "2026-12-20T05:00:00.000Z",
  "data": {
    "cardTypes": [],
    "tags": [],
    "cards": [],
    "subCards": []
  }
}
```

- 排除软删除卡片、AI 会话、设置、API Key。
- 导入先做结构和引用完整性校验，再在事务中整库替换并清空 AI 会话；Key、AI 设置保留。
- 当前不支持合并导入。

## 7. 当前范围与后续

已实现的 MVP 覆盖验收 1–9，并额外实现 AI 失败重试/降级、重新生成、只保留正文、合并、拆分、PWA 离线。

后续见 README 的“下一阶段”，包括 Tauri + SQLite 桌面壳、回收站恢复、Markdown 导入导出、自动备份、深色模式、快捷键、撤销/重做、标签 AND/OR、递归子卡片等。
