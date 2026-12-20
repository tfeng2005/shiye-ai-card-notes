import { describe, expect, it } from 'vitest';
import { AIError } from './errors';
import { parseAIOutput, resolveDraftForSession, stripJsonCodeFence } from './schema';
import { type AIOutput, type CardType } from '../types';

const valid: AIOutput = {
  title: '洛伦兹力',
  cardType: '公式卡',
  markdown: '运动电荷受到的力：$\\vec F=q(\\vec E+\\vec v\\times\\vec B)$',
  tags: ['学习/物理/电磁学'],
  subcards: [{ title: '右手定则', markdown: '方向用右手定则判断。' }],
};

describe('AI output validation', () => {
  it('parses a valid JSON draft and strips accidental code fences', () => {
    const parsed = parseAIOutput(`\`\`\`json\n${JSON.stringify(valid)}\n\`\`\``);
    expect(parsed).toEqual(valid);
    expect(stripJsonCodeFence('```json\n{}\n```')).toBe('{}');
  });

  it('fails invalid JSON and missing fields with typed errors', () => {
    expect(() => parseAIOutput('not-json')).toThrowError(AIError);
    try {
      parseAIOutput('{"title":"only title"}');
    } catch (error) {
      expect((error as AIError).code).toBe('AI_SCHEMA_INVALID');
    }
  });

  it('normalizes tag paths and removes duplicates', () => {
    const parsed = parseAIOutput(
      JSON.stringify({
        ...valid,
        tags: [' 学习//物理/电磁学 ', '学习/物理/电磁学'],
      }),
    );
    expect(parsed.tags).toEqual(['学习/物理/电磁学']);
  });

  it('uses the user target type and reports a mismatch with AI suggestion', () => {
    const types: CardType[] = [
      {
        id: 'ct_formula',
        name: '公式卡',
        icon: '📐',
        color: '#4f46e5',
        defaultFields: [],
        defaultTagIds: [],
        allowSubCards: true,
        allowNestedSubCards: false,
        sortOrder: 0,
        isBuiltin: false,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'ct_knowledge',
        name: '知识卡',
        icon: '📚',
        color: '#4f46e5',
        defaultFields: [],
        defaultTagIds: [],
        allowSubCards: true,
        allowNestedSubCards: false,
        sortOrder: 1,
        isBuiltin: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];
    const resolved = resolveDraftForSession(
      { ...valid, cardType: '知识卡' },
      types,
      'ct_formula',
    );
    expect(resolved.cardTypeId).toBe('ct_formula');
    expect(resolved.draft.cardType).toBe('公式卡');
    expect(resolved.warnings.join('')).toContain('保留你选择的目标类型');
  });

  it('falls back to the target type when AI returns an unknown type', () => {
    const types: CardType[] = [
      {
        id: 'ct_knowledge',
        name: '知识卡',
        icon: '📚',
        color: '#4f46e5',
        defaultFields: [],
        defaultTagIds: [],
        allowSubCards: true,
        allowNestedSubCards: false,
        sortOrder: 0,
        isBuiltin: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];
    const resolved = resolveDraftForSession(
      { ...valid, cardType: '不存在的类型' },
      types,
      'ct_knowledge',
    );
    expect(resolved.cardTypeId).toBe('ct_knowledge');
    expect(resolved.warnings.join('')).toContain('不在可选类型中');
  });
});
