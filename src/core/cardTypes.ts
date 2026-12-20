import { db } from './db';
import { type CardType, type FieldDef } from './types';
import { DEFAULT_TYPE_COLOR, type FieldKind } from './types';
import { newId, nowIso, uniq } from './utils';

const FIELD_KINDS: FieldKind[] = ['text', 'markdown', 'latex', 'number', 'select'];

export interface CardTypeInput {
  name: string;
  icon: string;
  color: string;
  defaultFields: FieldDef[];
  defaultTagIds: string[];
  allowSubCards: boolean;
}

function normalizeFields(fields: FieldDef[]): FieldDef[] {
  const result: FieldDef[] = [];
  const keys = new Set<string>();
  for (const raw of fields) {
    const label = raw.label.trim();
    if (!label) throw new Error('默认字段的名称不能为空');
    let key = (raw.key ?? '').trim();
    if (!key) key = `field_${newId().replace(/-/g, '').slice(-10)}`;
    if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(key)) throw new Error(`字段键名不合法：${key}`);
    if (keys.has(key)) throw new Error(`字段键名重复：${key}`);
    keys.add(key);
    const kind = FIELD_KINDS.includes(raw.kind) ? raw.kind : 'text';
    let options: string[] | undefined;
    if (kind === 'select') {
      options = uniq((raw.options ?? []).map((item) => item.trim()).filter(Boolean));
      if (options.length === 0) throw new Error(`字段“${label}”是下拉选择，至少需要一个选项`);
    }
    const defaultValue = raw.defaultValue?.trim();
    if (kind === 'select' && defaultValue && !options?.includes(defaultValue)) {
      throw new Error(`字段“${label}”的默认值不在选项中`);
    }
    result.push({
      key,
      label,
      kind,
      required: Boolean(raw.required),
      ...(options ? { options } : {}),
      ...(defaultValue ? { defaultValue } : {}),
    });
  }
  return result;
}

function normalizeColor(color: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : DEFAULT_TYPE_COLOR;
}

function normalizeIcon(icon: string): string {
  const trimmed = icon.trim();
  return trimmed ? Array.from(trimmed).slice(0, 4).join('') : '📝';
}

async function assertNameAvailable(name: string, exceptId?: string): Promise<void> {
  const normalized = name.trim().toLocaleLowerCase();
  if (!normalized) throw new Error('卡片类型名称不能为空');
  const all = await db.cardTypes.toArray();
  const duplicate = all.find(
    (type) =>
      type.id !== exceptId && type.name.trim().toLocaleLowerCase() === normalized,
  );
  if (duplicate) throw new Error('已存在同名卡片类型');
}

async function validateDefaultTags(tagIds: string[]): Promise<string[]> {
  const unique = uniq(tagIds);
  if (unique.length === 0) return [];
  const tags = await db.tags.bulkGet(unique);
  if (tags.some((tag) => !tag)) throw new Error('默认标签中包含不存在的标签');
  return unique;
}

export async function createCardType(input: CardTypeInput): Promise<CardType> {
  const name = input.name.trim();
  await assertNameAvailable(name);
  return db.transaction('rw', db.cardTypes, db.tags, async () => {
    const defaultFields = normalizeFields(input.defaultFields);
    const defaultTagIds = await validateDefaultTags(input.defaultTagIds);
    const all = await db.cardTypes.toArray();
    const maxSort = all.reduce((max, type) => Math.max(max, type.sortOrder), -1024);
    const now = nowIso();
    const cardType: CardType = {
      id: newId(),
      name,
      icon: normalizeIcon(input.icon),
      color: normalizeColor(input.color),
      defaultFields,
      defaultTagIds,
      allowSubCards: input.allowSubCards,
      allowNestedSubCards: false,
      sortOrder: maxSort + 1024,
      isBuiltin: false,
      createdAt: now,
      updatedAt: now,
    };
    await db.cardTypes.add(cardType);
    return cardType;
  });
}

export async function updateCardType(
  typeId: string,
  patch: Partial<CardTypeInput>,
): Promise<CardType> {
  return db.transaction('rw', db.cardTypes, db.tags, async () => {
    const current = await db.cardTypes.get(typeId);
    if (!current) throw new Error('卡片类型不存在');
    const name = patch.name !== undefined ? patch.name.trim() : current.name;
    await assertNameAvailable(name, typeId);
    const next: CardType = {
      ...current,
      name,
      icon: patch.icon !== undefined ? normalizeIcon(patch.icon) : current.icon,
      color: patch.color !== undefined ? normalizeColor(patch.color) : current.color,
      defaultFields:
        patch.defaultFields !== undefined ? normalizeFields(patch.defaultFields) : current.defaultFields,
      defaultTagIds:
        patch.defaultTagIds !== undefined
          ? await validateDefaultTags(patch.defaultTagIds)
          : current.defaultTagIds,
      allowSubCards:
        patch.allowSubCards !== undefined ? patch.allowSubCards : current.allowSubCards,
      updatedAt: nowIso(),
    };
    await db.cardTypes.put(next);
    return next;
  });
}

export async function deleteCardType(typeId: string, replacementId?: string): Promise<void> {
  await db.transaction(
    'rw',
    db.cardTypes,
    db.cards,
    db.aiSessions,
    async () => {
      const allTypes = await db.cardTypes.toArray();
      const current = allTypes.find((type) => type.id === typeId);
      if (!current) throw new Error('卡片类型不存在');
      if (allTypes.length <= 1) throw new Error('至少需要保留一个卡片类型');
      if (replacementId === typeId) throw new Error('迁移目标不能是被删除的类型');
      const replacement = replacementId
        ? allTypes.find((type) => type.id === replacementId)
        : undefined;
      if (replacementId && !replacement) throw new Error('迁移目标类型不存在');

      const cards = await db.cards.where('cardTypeId').equals(typeId).toArray();
      if (cards.length > 0 && !replacement) {
        throw new Error('还有卡片正在使用这个类型，请先选择迁移到哪个类型');
      }
      const now = nowIso();
      if (replacement && cards.length > 0) {
        await db.cards.bulkPut(
          cards.map((card) => ({
            ...card,
            cardTypeId: replacement.id,
            updatedAt: now,
          })),
        );
      }

      const sessions = await db.aiSessions.toArray();
      const fallbackType = replacement ?? allTypes.find((type) => type.id !== typeId);
      const patchedSessions = sessions
        .map((session) => {
          let changed = false;
          let targetCardTypeId = session.targetCardTypeId;
          let resolvedCardTypeId = session.resolvedCardTypeId;
          if (targetCardTypeId === typeId && fallbackType) {
            targetCardTypeId = fallbackType.id;
            changed = true;
          }
          if (resolvedCardTypeId === typeId && fallbackType) {
            resolvedCardTypeId = fallbackType.id;
            changed = true;
          }
          return changed
            ? { ...session, targetCardTypeId, resolvedCardTypeId, updatedAt: now }
            : session;
        })
        .filter((session, index) => session !== sessions[index]);
      if (patchedSessions.length > 0) await db.aiSessions.bulkPut(patchedSessions);

      await db.cardTypes.delete(typeId);
    },
  );
}

export async function ensureCardTypeDefaultsForFields(cardType: CardType): Promise<Record<string, string>> {
  return fieldValuesFromType(cardType);
}

export function fieldValuesFromType(cardType: CardType): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of cardType.defaultFields) {
    values[field.key] = field.defaultValue ?? '';
  }
  return values;
}
