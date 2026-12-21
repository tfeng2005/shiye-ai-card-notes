import { type AIOutput, type CardType, type Tag } from '../types';
import { type AISession } from '../types';
import { sortTagsByPath } from '../tags';

export interface AIRequestPayload {
  inputText: string;
  target: {
    cardTypeId: string;
    cardTypeName: string;
    tagIds: string[];
    tagPaths: string[];
  };
  available: {
    cardTypes: Array<{ id: string; name: string; description: string }>;
    tagPaths: string[];
  };
  options: {
    language: 'zh-CN';
    maxSubcards: number;
    /** 用户的整理规则 + 本次补充说明 */
    instructions?: string;
  };
}

export function buildAIRequestPayload(
  session: Pick<AISession, 'inputText' | 'targetCardTypeId' | 'targetTagIds'> & {
    instructions?: string;
  },
  cardTypes: CardType[],
  tags: Tag[],
  organizeRules?: string,
): AIRequestPayload {
  const tagById = new Map(tags.map((tag) => [tag.id, tag]));
  const targetType = cardTypes.find((type) => type.id === session.targetCardTypeId);
  return {
    inputText: session.inputText,
    target: {
      cardTypeId: targetType?.id ?? session.targetCardTypeId,
      cardTypeName: targetType?.name ?? '',
      tagIds: session.targetTagIds,
      tagPaths: session.targetTagIds
        .map((id) => tagById.get(id)?.path)
        .filter((path): path is string => Boolean(path)),
    },
    available: {
      cardTypes: cardTypes.map((type) => ({
        id: type.id,
        name: type.name,
        description:
          type.defaultFields.length > 0
            ? type.defaultFields.map((field) => field.label).join('、')
            : '自由结构化的知识卡片',
      })),
      tagPaths: sortTagsByPath(tags).map((tag) => tag.path),
    },
    options: {
      language: 'zh-CN',
      maxSubcards: 4,
      instructions: [organizeRules?.trim(), session.instructions?.trim()]
        .filter(Boolean)
        .join('\n\n') || undefined,
    },
  };
}

export function buildSystemPrompt(rules?: string): string {
  const schemaExample: AIOutput = {
    title: '简短标题',
    cardType: '必须使用 available.cardTypes 中的 name',
    markdown:
      'Markdown 正文，公式使用 LaTeX：行内 $E=mc^2$，块级 $$\\int_0^1 x^2 dx$$',
    tags: ['完整标签路径，例如 学习/数学/线性代数'],
    subcards: [{ title: '补充标题', markdown: '补充内容，可为空数组' }],
  };
  const base = [
    '你是中文知识整理助手，负责把用户复制来的原文整理成结构化知识卡片。',
    '',
    '必须严格遵守：',
    '1. 只能依据 inputText 中的事实进行整理，不得编造、不得补充原文没有的信息。原文没有的信息就不要写。',
    '2. 语言优先使用中文，专业术语和原文符号保持准确。',
    '3. 数学公式必须转换为 LaTeX：行内使用 $...$，块级使用 $$...$$，并把公式嵌入 markdown 字段。不要另建公式字段。',
    '4. cardType 只能取 available.cardTypes 中的 name，并优先配合 target.cardTypeId 所指的类型。',
    '5. tags 使用完整路径（以 / 分隔），优先从 available.tagPaths 中选择，也可以提出合理的完整路径建议。',
    '6. subcards 是可选的补充卡片，最多 4 个；每个只包含 title 和 markdown。没有合适的补充时返回空数组。',
    '7. markdown 必须是可读的 Markdown：可使用标题、列表、表格、引用、代码块、任务列表；公式必须用 LaTeX 分隔符。',
    '8. 只输出一个合法 JSON 对象，不要输出解释、前后缀文字或 Markdown 代码围栏。JSON 必须包含 title、cardType、markdown、tags、subcards 五个键。',
    '',
    '输出结构示例（只示意字段，不代表真实答案）：',
    JSON.stringify(schemaExample),
    '',
    '再次强调：只基于原文事实，不编造；只输出 JSON。',
  ];
  return [...base, ...rulesSection(rules)].join('\n');
}

/** 把用户写的整理规则包成一段，追加到系统提示词后面 */
export function rulesSection(rules?: string): string[] {
  const clean = rules?.trim();
  if (!clean) return [];
  return [
    '',
    '用户的整理规则（必须遵守；但不得违反上面的硬性要求：不编造、只输出 JSON）：',
    clean,
  ];
}

export interface AssistantPromptContext {
  rules?: string;
  cardTypes: Array<{ id: string; name: string; description: string }>;
  tagPaths: string[];
}

/** 对话式整理助手的系统提示词 */
export function buildAssistantSystemPrompt(ctx: AssistantPromptContext): string {
  const schemaExample = {
    reply: '给用户的回答（可以解释、给建议、说明你做了什么）',
    remember: '要保存为整理规则的文本（可选；没有就省略或 null）',
    tagActions: [
      { type: 'merge', from: ['学习/数学', '数学/线代'], to: '数学/线性代数', reason: '同义合并' },
      { type: 'rename', from: ['英语单词'], to: '英语/词汇', reason: '统一两级结构' },
      { type: 'move', from: ['考研/数学'], to: '数学', reason: '一级标签过多' },
    ],
  };
  const tagList = ctx.tagPaths.length ? ctx.tagPaths.join('、') : '（还没有标签）';
  const typeList = ctx.cardTypes.map((t) => `${t.name}（${t.description || '普通卡片'}）`).join('、');
  return [
    '你是「拾页」卡片笔记里的整理助手。用户在手机上和你说需要的整理方式，你要：',
    '1) 解释怎么整理/分类/打标签，回答要短、具体、能直接照做；',
    '2) 用户说“记住/以后都这样”时，把规则整理成简洁条款放进 remember；',
    '3) 用户说“标签乱/帮我整理标签”时，给出可执行的重整建议放进 tagActions，并说明理由。',
    '',
    '当前可选的卡片类型：' + (typeList || '（没有）'),
    '当前标签库：' + tagList,
    '当前已保存的整理规则：' + (ctx.rules?.trim() || '（无）'),
    '',
    '硬性要求：',
    '- 只输出一个合法 JSON 对象，不要解释文字、不要 Markdown 代码块。字段：reply（必填）、remember（可选）、tagActions（可选）。',
    '- tagActions 的 type 只能是 merge / rename / move；from 是现有标签的完整路径，to 是目标完整路径；不要凭空删除卡片或修改卡片正文。',
    '- 合并（merge）时 from 可以有多条；改名（rename）和移动（move）时 from 只有一条。',
    '- 没有建议就省略 tagActions 或给空数组；没有规则要记就省略 remember。',
    '- 回答不要超过 200 字。',
    '',
    '输出结构示例（只示意字段）：',
    JSON.stringify(schemaExample),
  ].join('\n');
}
