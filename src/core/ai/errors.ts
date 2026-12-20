export type AICode =
  | 'AI_NO_KEY'
  | 'AI_AUTH'
  | 'AI_QUOTA'
  | 'AI_RATE_LIMIT'
  | 'AI_NETWORK'
  | 'AI_TIMEOUT'
  | 'AI_ABORTED'
  | 'AI_SERVER'
  | 'AI_CONTEXT_TOO_LONG'
  | 'AI_EMPTY_RESPONSE'
  | 'AI_INVALID_JSON'
  | 'AI_SCHEMA_INVALID'
  | 'AI_INTERRUPTED'
  | 'AI_UNKNOWN';

export class AIError extends Error {
  code: AICode;
  retryable: boolean;

  constructor(code: AICode, message: string, retryable = true) {
    super(message);
    this.name = 'AIError';
    this.code = code;
    this.retryable = retryable;
  }
}

export function toAIError(error: unknown): AIError {
  if (error instanceof AIError) return error;
  return new AIError('AI_UNKNOWN', 'AI 整理失败，原文已保留。可以重试或直接保存为普通卡片。', true);
}

export function friendlyAIErrorMessage(code: AICode): string {
  switch (code) {
    case 'AI_NO_KEY':
      return '还没有配置 DeepSeek API Key，请先到设置中填写。';
    case 'AI_AUTH':
      return 'DeepSeek API Key 无效或已失效，请在设置中检查。';
    case 'AI_QUOTA':
      return 'DeepSeek 账户额度不足，请检查账户后重试。';
    case 'AI_RATE_LIMIT':
      return '请求过于频繁，请稍后重试。';
    case 'AI_NETWORK':
      return '无法连接 DeepSeek API，请检查网络后重试。';
    case 'AI_TIMEOUT':
      return 'DeepSeek 响应超时，请重试。';
    case 'AI_ABORTED':
      return '生成已取消，原文已保留。';
    case 'AI_SERVER':
      return 'DeepSeek 服务暂时不可用，请稍后重试。';
    case 'AI_CONTEXT_TOO_LONG':
      return '输入内容过长，超出了模型的上下文限制。原文已保留，请缩短内容或分段整理。';
    case 'AI_EMPTY_RESPONSE':
      return 'DeepSeek 没有返回内容，请重试。';
    case 'AI_INVALID_JSON':
      return '模型输出无法解析为合法 JSON；原文已保留，可重试或直接保存为普通卡片。';
    case 'AI_SCHEMA_INVALID':
      return '模型输出的 JSON 不符合卡片结构；原文已保留，可重试或直接保存为普通卡片。';
    case 'AI_INTERRUPTED':
      return '生成过程被中断，原文已保留。可以重试，或直接保存为普通卡片。';
    default:
      return 'AI 整理失败，原文已保留。可以重试或直接保存为普通卡片。';
  }
}
