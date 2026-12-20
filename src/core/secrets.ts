import Dexie, { type Table } from 'dexie';
import { SECRET_DB_NAME } from './types';

interface KeyRecord {
  id: 'wrapping-key';
  key: CryptoKey;
}

interface CipherRecord {
  id: 'deepseek-api-key';
  alg: 'AES-GCM';
  iv: Uint8Array;
  ciphertext: Uint8Array;
}

type SecretRecord = KeyRecord | CipherRecord;

class SecretDatabase extends Dexie {
  secrets!: Table<SecretRecord, string>;

  constructor() {
    super(SECRET_DB_NAME);
    this.version(1).stores({
      secrets: 'id',
    });
  }
}

const secretDb = new SecretDatabase();

/** WebCrypto 不可用时仅本次会话保存，不会写进 IndexedDB。 */
let memoryKey: string | null = null;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function canUseWebCrypto(): boolean {
  return typeof crypto !== 'undefined' && Boolean(crypto.subtle);
}

async function getWrappingKey(): Promise<CryptoKey> {
  const existing = (await secretDb.secrets.get('wrapping-key')) as KeyRecord | undefined;
  if (existing?.key) return existing.key;
  const key = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
  await secretDb.secrets.put({ id: 'wrapping-key', key });
  return key;
}

export async function saveApiKey(rawKey: string): Promise<'persisted' | 'session'> {
  const key = rawKey.trim();
  if (!key) throw new Error('API Key 不能为空');
  memoryKey = key;

  if (!canUseWebCrypto()) return 'session';

  try {
    await secretDb.open();
    const wrappingKey = await getWrappingKey();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      wrappingKey,
      encoder.encode(key),
    );
    await secretDb.secrets.put({
      id: 'deepseek-api-key',
      alg: 'AES-GCM',
      iv,
      ciphertext: new Uint8Array(encrypted),
    });
    return 'persisted';
  } catch {
    // 密钥无法被 WebCrypto 持久化时，退回内存态；绝不落明文。
    return 'session';
  }
}

export async function getApiKey(): Promise<string | null> {
  if (memoryKey) return memoryKey;
  if (!canUseWebCrypto()) return null;
  try {
    await secretDb.open();
    const record = (await secretDb.secrets.get('deepseek-api-key')) as CipherRecord | undefined;
    const wrapping = (await secretDb.secrets.get('wrapping-key')) as KeyRecord | undefined;
    if (!record || !wrapping?.key) return null;
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: record.iv as unknown as BufferSource },
      wrapping.key,
      record.ciphertext as unknown as BufferSource,
    );
    memoryKey = decoder.decode(decrypted);
    return memoryKey;
  } catch {
    return null;
  }
}

export async function hasApiKey(): Promise<boolean> {
  if (memoryKey) return true;
  try {
    await secretDb.open();
    return Boolean(await secretDb.secrets.get('deepseek-api-key'));
  } catch {
    return false;
  }
}

export async function clearApiKey(): Promise<void> {
  memoryKey = null;
  try {
    await secretDb.open();
    await secretDb.secrets.delete('deepseek-api-key');
  } catch {
    // 清理失败时至少清掉内存密钥，不向用户暴露内部细节。
  }
}

/** 仅用于测试：把内存密钥清掉，避免用例之间串味。 */
export function resetMemoryApiKeyForTests(): void {
  memoryKey = null;
}
