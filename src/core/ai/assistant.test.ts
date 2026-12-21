import { describe, expect, it } from 'vitest';
import { buildAssistantSystemPrompt, buildSystemPrompt } from './prompt';
import { parseAssistantResponse } from './schema';

describe('用户整理规则', () => {
  it('把规则拼进系统提示词，没写规则则不加', () => {
    const withRules = buildSystemPrompt('标签最多两级，一级只用 数学 / 英语');
    expect(withRules).toContain('用户的整理规则');
    expect(withRules).toContain('标签最多两级，一级只用 数学 / 英语');
    expect(buildSystemPrompt('  ')).not.toContain('用户的整理规则');
  });

  it('对话助手提示词带当前规则、标签和卡片类型', () => {
    const prompt = buildAssistantSystemPrompt({
      rules: '标题不超过 12 字',
      cardTypes: [{ id: 't1', name: '知识卡', description: '自由结构化的知识卡片' }],
      tagPaths: ['数学/线性代数', '英语/词汇'],
    });
    expect(prompt).toContain('标题不超过 12 字');
    expect(prompt).toContain('数学/线性代数');
    expect(prompt).toContain('知识卡');
    expect(prompt).toContain('只输出一个合法 JSON 对象');
  });
});

describe('助手回复解析', () => {
  it('解析回复、规则和标签建议', () => {
    const parsed = parseAssistantResponse(
      JSON.stringify({
        reply: '我看了一下，有两个标签可以合并。',
        remember: '标签最多两级',
        tagActions: [
          { type: 'merge', from: ['学习/数学', '数学/线代'], to: '数学/线性代数', reason: '同义' },
        ],
      }),
    );
    expect(parsed.reply).toBe('我看了一下，有两个标签可以合并。');
    expect(parsed.remember).toBe('标签最多两级');
    expect(parsed.tagActions).toHaveLength(1);
    expect(parsed.tagActions[0].type).toBe('merge');
  });

  it('没有动作时返回空数组，非法类型被丢弃', () => {
    const plain = parseAssistantResponse('{"reply":"好的"}');
    expect(plain.tagActions).toEqual([]);
    expect(plain.remember).toBeUndefined();
    const bad = parseAssistantResponse(
      JSON.stringify({ reply: 'x', tagActions: [{ type: 'delete', from: ['a'], to: 'b' }] }),
    ).tagActions;
    expect(bad).toEqual([]);
  });

  it('不是 JSON 就报错', () => {
    expect(() => parseAssistantResponse('我觉得可以整理一下')).toThrow();
  });
});
