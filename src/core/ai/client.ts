import { AIError, friendlyAIErrorMessage } from './errors';
import { buildSystemPrompt, type AIRequestPayload } from './prompt';

export const DEEPSEEK_CHAT_URL = 'https://api.deepseek.com/chat/completions';
export const DEEPSEEK_MODELS_URL = 'https://api.deepseek.com/models';

interface CallDeepSeekOptions {
  apiKey: string;
  model: string;
  temperature: number;
  stream: boolean;
  request: AIRequestPayload;
  onDelta?: (accumulated: string) => void;
  signal?: AbortSignal;
  timeoutMs?: number;
}

interface DeepSeekChatResponse {
  choices?: Array<{
    message?: { content?: string | null };
    delta?: { content?: string | null };
  }>;
}

async function readErrorBody(response: Response): Promise<string> {
  try {
    const text = await response.text();
    return text.slice(0, 2000);
  } catch {
    return '';
  }
}

function errorForHttp(status: number, body: string): AIError {
  const lower = body.toLowerCase();
  if (status === 401 || status === 403) {
    return new AIError('AI_AUTH', friendlyAIErrorMessage('AI_AUTH'), false);
  }
  if (status === 402) {
    return new AIError('AI_QUOTA', friendlyAIErrorMessage('AI_QUOTA'), false);
  }
  if (status === 429) {
    return new AIError('AI_RATE_LIMIT', friendlyAIErrorMessage('AI_RATE_LIMIT'), true);
  }
  if (status === 400 || status === 413) {
    if (
      lower.includes('context') ||
      lower.includes('maximum') ||
      lower.includes('too long') ||
      lower.includes('token')
    ) {
      return new AIError(
        'AI_CONTEXT_TOO_LONG',
        friendlyAIErrorMessage('AI_CONTEXT_TOO_LONG'),
        false,
      );
    }
    return new AIError('AI_UNKNOWN', '请求未能被 DeepSeek 接受，请检查输入或重试。', false);
  }
  if (status >= 500) {
    return new AIError('AI_SERVER', friendlyAIErrorMessage('AI_SERVER'), true);
  }
  return new AIError('AI_UNKNOWN', 'DeepSeek 请求失败，请稍后重试。', true);
}

function extractContentFromJson(data: unknown): string {
  const response = data as DeepSeekChatResponse;
  const content = response.choices?.[0]?.message?.content;
  if (typeof content !== 'string') return '';
  return content;
}

async function readStream(
  response: Response,
  onDelta?: (accumulated: string) => void,
): Promise<string> {
  const body = response.body;
  if (!body) throw new AIError('AI_EMPTY_RESPONSE', friendlyAIErrorMessage('AI_EMPTY_RESPONSE'));
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let accumulated = '';
  let done = false;

  const processLine = (rawLine: string): boolean => {
    const line = rawLine.replace(/\r$/, '');
    if (!line.startsWith('data:')) return false;
    const data = line.slice(5).trim();
    if (!data) return false;
    if (data === '[DONE]') return true;
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch {
      return false;
    }
    const errorField = (parsed as { error?: { message?: string } }).error;
    if (errorField) {
      throw new AIError('AI_SERVER', friendlyAIErrorMessage('AI_SERVER'), true);
    }
    const piece = (parsed as DeepSeekChatResponse).choices?.[0]?.delta?.content;
    if (typeof piece === 'string') {
      accumulated += piece;
      onDelta?.(accumulated);
    }
    return false;
  };

  try {
    while (!done) {
      const { value, done: readerDone } = await reader.read();
      if (readerDone) break;
      buffer += decoder.decode(value, { stream: true });
      let newlineIndex: number;
      while ((newlineIndex = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newlineIndex);
        buffer = buffer.slice(newlineIndex + 1);
        if (processLine(line)) {
          done = true;
          break;
        }
      }
    }
    if (!done) {
      buffer += decoder.decode();
      for (const line of buffer.split('\n')) {
        if (processLine(line)) break;
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // 流已经结束或被取消，无需处理。
    }
  }
  return accumulated;
}

export async function callDeepSeek(options: CallDeepSeekOptions): Promise<string> {
  const { apiKey, model, temperature, stream, request, onDelta, signal } = options;
  if (!apiKey) throw new AIError('AI_NO_KEY', friendlyAIErrorMessage('AI_NO_KEY'), false);

  const controller = new AbortController();
  let timedOut = false;
  let userAborted = false;
  const timeoutMs = options.timeoutMs ?? 120_000;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const abortFromCaller = () => {
    userAborted = true;
    controller.abort();
  };
  if (signal) {
    if (signal.aborted) abortFromCaller();
    else signal.addEventListener('abort', abortFromCaller, { once: true });
  }

  const payload = {
    model,
    temperature,
    stream,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: buildSystemPrompt(request.options?.instructions) },
      { role: 'user', content: JSON.stringify(request) },
    ],
  };

  try {
    const response = await fetch(DEEPSEEK_CHAT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
      redirect: 'error',
    });

    if (!response.ok) {
      const body = await readErrorBody(response);
      throw errorForHttp(response.status, body);
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (stream && contentType.includes('text/event-stream')) {
      return await readStream(response, onDelta);
    }
    const data: unknown = await response.json();
    const content = extractContentFromJson(data);
    if (!content.trim()) {
      throw new AIError('AI_EMPTY_RESPONSE', friendlyAIErrorMessage('AI_EMPTY_RESPONSE'), true);
    }
    return content;
  } catch (error) {
    if (error instanceof AIError) throw error;
    if (timedOut) {
      throw new AIError('AI_TIMEOUT', friendlyAIErrorMessage('AI_TIMEOUT'), true);
    }
    if (userAborted || (error instanceof DOMException && error.name === 'AbortError')) {
      throw new AIError('AI_ABORTED', friendlyAIErrorMessage('AI_ABORTED'), true);
    }
    if (error instanceof TypeError) {
      throw new AIError('AI_NETWORK', friendlyAIErrorMessage('AI_NETWORK'), true);
    }
    throw new AIError('AI_UNKNOWN', 'AI 整理失败，原文已保留。可以重试或直接保存为普通卡片。', true);
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', abortFromCaller);
  }
}

export interface AssistantChatOptions {
  apiKey: string;
  model: string;
  temperature: number;
  stream: boolean;
  systemPrompt: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  onDelta?: (accumulated: string) => void;
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** 对话式整理助手：直接发 messages（system + 历史 + 用户），返回模型文本 */
export async function callAssistantChat(options: AssistantChatOptions): Promise<string> {
  const { apiKey, model, temperature, stream, systemPrompt, history, onDelta, signal } = options;
  if (!apiKey) throw new AIError('AI_NO_KEY', friendlyAIErrorMessage('AI_NO_KEY'), false);
  const controller = new AbortController();
  let timedOut = false;
  let userAborted = false;
  const timeoutMs = options.timeoutMs ?? 120_000;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const abortFromCaller = () => {
    userAborted = true;
    controller.abort();
  };
  if (signal) {
    if (signal.aborted) abortFromCaller();
    else signal.addEventListener('abort', abortFromCaller, { once: true });
  }
  const payload = {
    model,
    temperature,
    stream,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: systemPrompt },
      ...history.map((m) => ({ role: m.role, content: m.content })),
    ],
  };
  try {
    const response = await fetch(DEEPSEEK_CHAT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
      redirect: 'error',
    });
    if (!response.ok) {
      const body = await readErrorBody(response);
      throw errorForHttp(response.status, body);
    }
    const contentType = response.headers.get('content-type') ?? '';
    if (stream && contentType.includes('text/event-stream')) {
      return await readStream(response, onDelta);
    }
    const data: unknown = await response.json();
    const content = extractContentFromJson(data);
    if (!content.trim()) {
      throw new AIError('AI_EMPTY_RESPONSE', friendlyAIErrorMessage('AI_EMPTY_RESPONSE'), true);
    }
    return content;
  } catch (error) {
    if (error instanceof AIError) throw error;
    if (timedOut) throw new AIError('AI_TIMEOUT', friendlyAIErrorMessage('AI_TIMEOUT'), true);
    if (userAborted || (error instanceof DOMException && error.name === 'AbortError')) {
      throw new AIError('AI_ABORTED', friendlyAIErrorMessage('AI_ABORTED'), true);
    }
    if (error instanceof TypeError) {
      throw new AIError('AI_NETWORK', friendlyAIErrorMessage('AI_NETWORK'), true);
    }
    throw new AIError('AI_UNKNOWN', '对话失败，请稍后重试。', true);
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', abortFromCaller);
  }
}

export async function testDeepSeekConnection(apiKey: string): Promise<void> {
  if (!apiKey) throw new AIError('AI_NO_KEY', friendlyAIErrorMessage('AI_NO_KEY'), false);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(DEEPSEEK_MODELS_URL, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
      redirect: 'error',
    });
    if (!response.ok) {
      const body = await readErrorBody(response);
      throw errorForHttp(response.status, body);
    }
  } catch (error) {
    if (error instanceof AIError) throw error;
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new AIError('AI_TIMEOUT', friendlyAIErrorMessage('AI_TIMEOUT'), true);
    }
    throw new AIError('AI_NETWORK', friendlyAIErrorMessage('AI_NETWORK'), true);
  } finally {
    window.clearTimeout(timer);
  }
}
