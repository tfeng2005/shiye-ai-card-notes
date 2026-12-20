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
  };
}

export function buildAIRequestPayload(
  session: Pick<AISession, 'inputText' | 'targetCardTypeId' | 'targetTagIds'>,
  cardTypes: CardType[],
  tags: Tag[],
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
    },
  };
}

export function buildSystemPrompt(): string {
  const schemaExample: AIOutput = {
    title: '简短标题',
    cardType: '必须使用 available.cardTypes 中的 name',
    markdown:
      'Markdown 正文，公式使用 LaTeX：行内 $E=mc^2$，块级 $$\\int_0^1 x^2 dx$$',
    tags: ['完整标签路径，例如 学习/数学/线性代数'],
    subcards: [{ title: '补充标题', markdown: '补充内容，可为空数组' }],
  };
  return [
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
  ].join('\n');
}
