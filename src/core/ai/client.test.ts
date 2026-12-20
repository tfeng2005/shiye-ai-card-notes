import { afterEach, describe, expect, it, vi } from 'vitest';
import { AIError } from './errors';
import { buildAIRequestPayload } from './prompt';
import { callDeepSeek } from './client';
import { type AISession, type CardType, type Tag } from '../types';

const now = '2026-01-01T00:00:00.000Z';
const tags: Tag[] = [
  {
    id: 'tag-1',
    name: '物理',
    parentId: null,
    path: '学习/物理',
    color: null,
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
  },
];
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
    createdAt: now,
    updatedAt: now,
  },
];
const session: AISession = {
  id: 'ais-1',
  inputText: '洛伦兹力 F = qv × B',
  outputJson: null,
  draftJson: null,
  status: 'generating',
  targetCardTypeId: 'ct_formula',
  targetTagIds: ['tag-1'],
  model: 'deepseek-chat',
  temperature: 0.2,
  stream: true,
  errorCode: null,
  errorMessage: null,
  savedCardIds: [],
  resolvedCardTypeId: null,
  warnings: [],
  createdAt: now,
  updatedAt: now,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('DeepSeek client', () => {
  it('parses an SSE stream, sends the key only in the Authorization header, and surfaces deltas', async () => {
    const encoder = new TextEncoder();
    const first = JSON.stringify({ title: '洛伦兹力', cardType: '公式卡' }).slice(0, 20);
    const second = JSON.stringify({ title: '洛伦兹力', cardType: '公式卡' }).slice(20);
    const sse =
      `data: ${JSON.stringify({ choices: [{ delta: { content: first } }] })}\n\n` +
      `data: ${JSON.stringify({ choices: [{ delta: { content: second } }] })}\n\n` +
      'data: [DONE]\n\n';
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(sse));
            controller.close();
          },
        }),
        { status: 200, headers: { 'content-type': 'text/event-stream' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const request = buildAIRequestPayload(session, types, tags);
    const deltas: string[] = [];
    const raw = await callDeepSeek({
      apiKey: 'sk-test-key',
      model: 'deepseek-chat',
      temperature: 0.2,
      stream: true,
      request,
      onDelta: (value) => deltas.push(value),
    });
    expect(JSON.parse(raw)).toEqual({ title: '洛伦兹力', cardType: '公式卡' });
    expect(deltas.length).toBeGreaterThan(0);
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sk-test-key');
    expect(String(init.body)).not.toContain('sk-test-key');
    expect(String(init.body)).toContain('response_format');
  });

  it('maps an invalid API key response to AI_AUTH without echoing the key', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ error: { message: 'invalid api key sk-test-key' } }), {
          status: 401,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );
    const request = buildAIRequestPayload(session, types, tags);
    let caught: AIError | undefined;
    try {
      await callDeepSeek({
        apiKey: 'sk-test-key',
        model: 'deepseek-chat',
        temperature: 0.2,
        stream: false,
        request,
      });
    } catch (error) {
      caught = error as AIError;
    }
    expect(caught?.code).toBe('AI_AUTH');
    expect(caught?.message).not.toContain('sk-test-key');
  });
});
