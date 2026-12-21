import { db } from './db';
import { type Tag, type TagReorgAction } from './types';
import { isValidTagSegment, newId, normalizeTagPath, nowIso, uniq } from './utils';

export interface TagTreeNode extends Tag {
  children: TagTreeNode[];
}

export function tagNameKey(name: string): string {
  return name.trim().normalize('NFC').toLocaleLowerCase();
}

export function byTagOrder(a: Tag, b: Tag): number {
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  return a.name.localeCompare(b.name, 'zh-CN');
}

export function buildTagTree(tags: Tag[]): TagTreeNode[] {
  const nodes = new Map<string, TagTreeNode>();
  for (const tag of tags) nodes.set(tag.id, { ...tag, children: [] });
  const roots: TagTreeNode[] = [];
  for (const node of nodes.values()) {
    if (node.parentId && nodes.has(node.parentId)) {
      nodes.get(node.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  const sortRecursive = (items: TagTreeNode[]) => {
    items.sort(byTagOrder);
    for (const item of items) sortRecursive(item.children);
  };
  sortRecursive(roots);
  return roots;
}

export function getTagAndDescendantIds(tags: Tag[], tagId: string): Set<string> {
  const children = new Map<string, Tag[]>();
  for (const tag of tags) {
    if (!tag.parentId) continue;
    const list = children.get(tag.parentId) ?? [];
    list.push(tag);
    children.set(tag.parentId, list);
  }
  const result = new Set<string>();
  const visit = (id: string) => {
    if (result.has(id)) return;
    result.add(id);
    for (const child of children.get(id) ?? []) visit(child.id);
  };
  visit(tagId);
  return result;
}

export function sortTagsByPath(tags: Tag[]): Tag[] {
  return [...tags].sort((a, b) => a.path.localeCompare(b.path, 'zh-CN'));
}

export function recomputePathsInPlace(tags: Tag[]): void {
  const byParent = new Map<string | null, Tag[]>();
  const ids = new Set(tags.map((tag) => tag.id));
  for (const tag of tags) {
    const parentKey = tag.parentId && ids.has(tag.parentId) ? tag.parentId : null;
    const list = byParent.get(parentKey) ?? [];
    list.push(tag);
    byParent.set(parentKey, list);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (tag: Tag, prefix: string) => {
    if (visited.has(tag.id)) return;
    if (visiting.has(tag.id)) throw new Error('标签层级存在循环');
    visiting.add(tag.id);
    const path = prefix ? `${prefix}/${tag.name}` : tag.name;
    tag.path = path;
    for (const child of byParent.get(tag.id) ?? []) visit(child, path);
    visiting.delete(tag.id);
    visited.add(tag.id);
  };
  for (const root of byParent.get(null) ?? []) visit(root, '');
  if (visited.size !== tags.length) {
    throw new Error('标签层级不完整，无法计算路径');
  }
}

function childByName(tags: Tag[], parentId: string | null, name: string, exceptId?: string): Tag | undefined {
  const key = tagNameKey(name);
  return tags.find(
    (tag) =>
      (tag.parentId ?? null) === parentId &&
      tag.id !== exceptId &&
      tagNameKey(tag.name) === key,
  );
}

function nextSortOrder(tags: Tag[], parentId: string | null): number {
  let max = -1024;
  for (const tag of tags) {
    if ((tag.parentId ?? null) === parentId) max = Math.max(max, tag.sortOrder);
  }
  return max + 1024;
}

export interface EnsureTagPathsResult {
  newTags: Tag[];
  leafIds: string[];
}

/**
 * 在传入的现有标签基础上，补齐一组完整标签路径。
 * 不修改现有对象，不写数据库；调用方可放进自己的事务里批量写入。
 */
export function ensureTagPaths(existingTags: Tag[], rawPaths: string[]): EnsureTagPathsResult {
  const working = [...existingTags];
  const newTags: Tag[] = [];
  const leafIds: string[] = [];
  const now = nowIso();
  for (const rawPath of rawPaths) {
    const normalized = normalizeTagPath(rawPath);
    if (!normalized) continue;
    const segments = normalized.split('/');
    let parentId: string | null = null;
    let parentPath = '';
    let leafId: string | null = null;
    for (const segment of segments) {
      if (!isValidTagSegment(segment)) throw new Error('标签名称不合法');
      let current = childByName(working, parentId, segment);
      if (!current) {
        current = {
          id: newId(),
          name: segment,
          parentId,
          path: parentPath ? `${parentPath}/${segment}` : segment,
          color: null,
          sortOrder: nextSortOrder(working, parentId),
          createdAt: now,
          updatedAt: now,
        };
        working.push(current);
        newTags.push(current);
      }
      parentId = current.id;
      parentPath = current.path;
      leafId = current.id;
    }
    if (leafId) leafIds.push(leafId);
  }
  return { newTags, leafIds: uniq(leafIds) };
}

export async function ensureTagPath(rawPath: string): Promise<Tag> {
  return db.transaction('rw', db.tags, async () => {
    const all = await db.tags.toArray();
    const { newTags, leafIds } = ensureTagPaths(all, [rawPath]);
    if (newTags.length > 0) await db.tags.bulkPut(newTags);
    const leafId = leafIds[0];
    const leaf = newTags.find((tag) => tag.id === leafId) ?? all.find((tag) => tag.id === leafId);
    if (!leaf) throw new Error('无法创建标签');
    return leaf;
  });
}

export async function createTag(input: {
  name: string;
  parentId?: string | null;
  color?: string | null;
}): Promise<Tag> {
  const name = input.name.trim().replace(/\s+/g, ' ');
  if (!isValidTagSegment(name)) throw new Error('标签名称不能为空，且不能包含 “/”');
  return db.transaction('rw', db.tags, async () => {
    const tags = await db.tags.toArray();
    const parentId = input.parentId ?? null;
    const parent = parentId ? tags.find((tag) => tag.id === parentId) : null;
    if (parentId && !parent) throw new Error('父标签不存在');
    if (childByName(tags, parentId, name)) throw new Error('同一层级下已存在同名标签');
    const now = nowIso();
    const tag: Tag = {
      id: newId(),
      name,
      parentId,
      path: parent ? `${parent.path}/${name}` : name,
      color: input.color ?? null,
      sortOrder: nextSortOrder(tags, parentId),
      createdAt: now,
      updatedAt: now,
    };
    await db.tags.add(tag);
    return tag;
  });
}

export async function updateTag(
  tagId: string,
  patch: { name?: string; parentId?: string | null; color?: string | null },
): Promise<Tag> {
  return db.transaction('rw', db.tags, async () => {
    const tags = await db.tags.toArray();
    const target = tags.find((tag) => tag.id === tagId);
    if (!target) throw new Error('标签不存在');
    const nextTags = tags.map((tag) => ({ ...tag }));
    const self = nextTags.find((tag) => tag.id === tagId)!;
    const nextName = patch.name !== undefined ? patch.name.trim().replace(/\s+/g, ' ') : self.name;
    if (!isValidTagSegment(nextName)) throw new Error('标签名称不能为空，且不能包含 “/”');
    const nextParentId = patch.parentId !== undefined ? patch.parentId : self.parentId;
    const descendants = getTagAndDescendantIds(tags, tagId);
    if (nextParentId && descendants.has(nextParentId)) {
      throw new Error('不能把标签移动到它自己或它的子标签下');
    }
    if (nextParentId && !nextTags.some((tag) => tag.id === nextParentId)) {
      throw new Error('目标父标签不存在');
    }
    if (nextParentId === tagId) throw new Error('不能把标签移动到它自己下面');
    if (childByName(nextTags, nextParentId, nextName, tagId)) {
      throw new Error('目标层级下已存在同名标签');
    }
    self.name = nextName;
    self.parentId = nextParentId;
    if (patch.color !== undefined) self.color = patch.color;
    const now = nowIso();
    self.updatedAt = now;
    // 标签改名/移动会改变路径，但子标签自身名称和更新时间无需变化。
    recomputePathsInPlace(nextTags);
    await db.tags.bulkPut(nextTags);
    return self;
  });
}


function replaceIdInArray(ids: string[], from: string, to: string): string[] {
  if (!ids.includes(from)) return ids;
  return uniq(ids.map((id) => (id === from ? to : id)));
}

/**
 * 合并标签：把 source 的所有引用改到 target 上。
 * source 的子标签移动到 target 下；如果目标下已有同名子标签，则递归合并。
 * 卡片本身不会删除或修改正文，只调整标签引用。
 */
export async function mergeTags(sourceId: string, targetId: string): Promise<Tag> {
  if (sourceId === targetId) throw new Error('不能把标签合并到它自己');
  return db.transaction('rw', db.tags, db.cards, db.subCards, db.cardTypes, db.aiSessions, async () => {
    const tags = (await db.tags.toArray()).map((tag) => ({ ...tag }));
    const cards = (await db.cards.toArray()).map((card) => ({ ...card, tagIds: [...card.tagIds] }));
    const subCards = (await db.subCards.toArray()).map((sub) => ({ ...sub, tagIds: [...sub.tagIds] }));
    const types = (await db.cardTypes.toArray()).map((type) => ({
      ...type,
      defaultTagIds: [...type.defaultTagIds],
    }));
    const sessions = (await db.aiSessions.toArray()).map((session) => ({
      ...session,
      targetTagIds: [...session.targetTagIds],
    }));
    const byId = new Map(tags.map((tag) => [tag.id, tag]));
    if (!byId.has(sourceId) || !byId.has(targetId)) throw new Error('要合并的标签不存在');
    const sourceDescendants = getTagAndDescendantIds(tags, sourceId);
    if (sourceDescendants.has(targetId)) throw new Error('不能把标签合并到它自己的子标签上');

    const removed = new Set<string>();
    const dirtyCards = new Set<string>();
    const dirtySubCards = new Set<string>();
    const dirtyTypes = new Set<string>();
    const dirtySessions = new Set<string>();

    const replaceReferences = (from: string, to: string) => {
      for (const card of cards) {
        const next = replaceIdInArray(card.tagIds, from, to);
        if (next !== card.tagIds) {
          card.tagIds = next;
          dirtyCards.add(card.id);
        }
      }
      for (const sub of subCards) {
        const next = replaceIdInArray(sub.tagIds, from, to);
        if (next !== sub.tagIds) {
          sub.tagIds = next;
          dirtySubCards.add(sub.id);
        }
      }
      for (const type of types) {
        const next = replaceIdInArray(type.defaultTagIds, from, to);
        if (next !== type.defaultTagIds) {
          type.defaultTagIds = next;
          dirtyTypes.add(type.id);
        }
      }
      for (const session of sessions) {
        const next = replaceIdInArray(session.targetTagIds, from, to);
        if (next !== session.targetTagIds) {
          session.targetTagIds = next;
          dirtySessions.add(session.id);
        }
      }
    };

    const mergeRecursive = (src: string, tgt: string) => {
      if (src === tgt || removed.has(src)) return;
      if (!byId.has(src) || !byId.has(tgt)) throw new Error('子标签合并失败：标签不存在');
      replaceReferences(src, tgt);
      const children = tags.filter((tag) => tag.parentId === src && !removed.has(tag.id));
      for (const child of children) {
        if (removed.has(child.id)) continue;
        const conflict = tags.find(
          (tag) =>
            tag.parentId === tgt &&
            !removed.has(tag.id) &&
            tag.id !== child.id &&
            tagNameKey(tag.name) === tagNameKey(child.name),
        );
        if (conflict) {
          mergeRecursive(child.id, conflict.id);
        } else {
          child.parentId = tgt;
        }
      }
      removed.add(src);
    };

    mergeRecursive(sourceId, targetId);
    const remaining = tags.filter((tag) => !removed.has(tag.id));
    recomputePathsInPlace(remaining);

    await db.tags.bulkDelete([...removed]);
    await db.tags.bulkPut(remaining);
    if (dirtyCards.size > 0) {
      await db.cards.bulkPut(cards.filter((card) => dirtyCards.has(card.id)));
    }
    if (dirtySubCards.size > 0) {
      await db.subCards.bulkPut(subCards.filter((sub) => dirtySubCards.has(sub.id)));
    }
    if (dirtyTypes.size > 0) {
      await db.cardTypes.bulkPut(types.filter((type) => dirtyTypes.has(type.id)));
    }
    if (dirtySessions.size > 0) {
      await db.aiSessions.bulkPut(sessions.filter((session) => dirtySessions.has(session.id)));
    }
    return remaining.find((tag) => tag.id === targetId)!;
  });
}

export type DeleteTagMode = 'promote' | 'cascade';

export async function deleteTag(tagId: string, mode: DeleteTagMode = 'promote'): Promise<void> {
  await db.transaction('rw', db.tags, db.cards, db.subCards, db.cardTypes, db.aiSessions, async () => {
    const tags = (await db.tags.toArray()).map((tag) => ({ ...tag }));
    const target = tags.find((tag) => tag.id === tagId);
    if (!target) throw new Error('标签不存在');
    const cards = await db.cards.toArray();
    const subCards = await db.subCards.toArray();
    const types = await db.cardTypes.toArray();
    const sessions = await db.aiSessions.toArray();

    const removedIds = mode === 'cascade' ? getTagAndDescendantIds(tags, tagId) : new Set([tagId]);
    if (mode === 'promote') {
      const children = tags.filter((tag) => tag.parentId === tagId);
      const newParentId = target.parentId;
      for (const child of children) {
        if (childByName(tags, newParentId, child.name, tagId)) {
          throw new Error('上移子标签时会与目标层级已有标签重名，请先合并或选择删除整个子树');
        }
      }
      for (const child of children) {
        child.parentId = newParentId;
        child.updatedAt = nowIso();
      }
    }

    const remainingTags = tags
      .filter((tag) => !removedIds.has(tag.id))
      .map((tag) => ({ ...tag }));
    if (mode === 'promote') recomputePathsInPlace(remainingTags);

    const strip = (ids: string[]) => ids.filter((id) => !removedIds.has(id));
    const dirtyCards = cards.filter((card) => strip(card.tagIds).length !== card.tagIds.length);
    const dirtySubCards = subCards.filter((sub) => strip(sub.tagIds).length !== sub.tagIds.length);
    const dirtyTypes = types.filter((type) => strip(type.defaultTagIds).length !== type.defaultTagIds.length);
    const dirtySessions = sessions.filter(
      (session) => strip(session.targetTagIds).length !== session.targetTagIds.length,
    );

    for (const card of dirtyCards) card.tagIds = strip(card.tagIds);
    for (const sub of dirtySubCards) sub.tagIds = strip(sub.tagIds);
    for (const type of dirtyTypes) type.defaultTagIds = strip(type.defaultTagIds);
    for (const session of dirtySessions) session.targetTagIds = strip(session.targetTagIds);

    await db.tags.bulkDelete([...removedIds]);
    if (mode === 'promote') await db.tags.bulkPut(remainingTags);
    if (dirtyCards.length) await db.cards.bulkPut(dirtyCards);
    if (dirtySubCards.length) await db.subCards.bulkPut(dirtySubCards);
    if (dirtyTypes.length) await db.cardTypes.bulkPut(dirtyTypes);
    if (dirtySessions.length) await db.aiSessions.bulkPut(dirtySessions);
  });
}

export interface TagReorgResult {
  action: TagReorgAction;
  ok: boolean;
  message: string;
}

function findTagByPath(tags: Tag[], path: string): Tag | undefined {
  const target = normalizeTagPath(path);
  return tags.find((tag) => tag.path === target) || tags.find((tag) => tag.path === path.trim());
}

/**
 * 执行 AI 给出的标签重整建议（合并 / 改名 / 移动）。
 * 只动标签本身与卡片的标签引用，绝不动卡片正文。逐条执行，失败不影响后面的条目。
 */
export async function applyTagReorg(actions: TagReorgAction[]): Promise<TagReorgResult[]> {
  const results: TagReorgResult[] = [];
  for (const action of actions) {
    try {
      if (action.type === 'merge') {
        const target = await ensureTagPath(action.to);
        let merged = 0;
        for (const from of action.from) {
          const tags = await db.tags.toArray();
          const source = findTagByPath(tags, from);
          if (!source) throw new Error(`找不到标签“${from}”`);
          if (source.id === target.id) continue;
          await mergeTags(source.id, target.id);
          merged += 1;
        }
        results.push({ action, ok: true, message: merged ? `合并 ${merged} 个标签到“${action.to}”` : '无需合并（标签已是目标）' });
      } else {
        if (action.from.length !== 1) throw new Error('改名 / 移动只能指定一个来源标签');
        const tags = await db.tags.toArray();
        const source = findTagByPath(tags, action.from[0]);
        if (!source) throw new Error(`找不到标签“${action.from[0]}”`);
        const target = normalizeTagPath(action.to);
        const segments = target.split('/').filter(Boolean);
        if (segments.length === 0) throw new Error('目标标签为空');
        const name = segments[segments.length - 1];
        const parentPath = segments.slice(0, -1).join('/');
        let parentId: string | null = null;
        if (parentPath) {
          const parent = await ensureTagPath(parentPath);
          parentId = parent.id;
        }
        await updateTag(source.id, { name, parentId });
        results.push({ action, ok: true, message: `${action.type === 'rename' ? '改名' : '移动'}：“${source.path}” → “${target}”` });
      }
    } catch (error) {
      results.push({ action, ok: false, message: error instanceof Error ? error.message : '执行失败' });
    }
  }
  return results;
}
