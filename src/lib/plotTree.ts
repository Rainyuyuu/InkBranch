import type { NovelData, PlotCard } from '../types/novel';
import { resolveChapterActId } from './storyAnalytics';

export interface PlotCompletionProgress {
  done: number;
  total: number;
  isComplete: boolean;
  hasChildren: boolean;
}

export interface PlotSpan {
  startChapterIdx: number;
  endChapterIdx: number;
  chapterIds: string[];
  startActIdx: number;
  endActIdx: number;
  actIds: string[];
}

export interface PlotTreeIndex {
  cardById: Map<string, PlotCard>;
  childrenByParent: Map<string, PlotCard[]>;
  ancestorsById: Map<string, PlotCard[]>;
  depthById: Map<string, number>;
  descendantCountById: Map<string, number>;
  progressById: Map<string, PlotCompletionProgress>;
}

const ROOT_KEY = '__root__';
const treeIndexCache = new WeakMap<NovelData, PlotTreeIndex>();

function comparePlotSiblingOrder(a: PlotCard, b: PlotCard): number {
  const oa = Number.isFinite(a.order) ? a.order : 0;
  const ob = Number.isFinite(b.order) ? b.order : 0;
  if (oa !== ob) return oa - ob;
  const ya = a.position?.y ?? 0;
  const yb = b.position?.y ?? 0;
  if (ya !== yb) return ya - yb;
  const xa = a.position?.x ?? 0;
  const xb = b.position?.x ?? 0;
  if (xa !== xb) return xa - xb;
  return a.id.localeCompare(b.id);
}

/**
 * O(N) 构建并缓存全书情节父子层级索引（基于 WeakMap<NovelData, PlotTreeIndex>）。
 * 自动防御脏数据中的自引用、悬空 parentId 与成环引用。
 */
export function getPlotTreeIndex(data: NovelData): PlotTreeIndex {
  const cached = treeIndexCache.get(data);
  if (cached) return cached;

  const cards = data.plotCards ?? [];
  const cardById = new Map<string, PlotCard>();
  for (const c of cards) {
    cardById.set(c.id, c);
  }

  // Filter valid non-cyclic parent links
  const effectiveParentId = new Map<string, string | null>();
  for (const c of cards) {
    const pid = c.parentId?.trim();
    if (!pid || pid === c.id || !cardById.has(pid)) {
      effectiveParentId.set(c.id, null);
    } else {
      effectiveParentId.set(c.id, pid);
    }
  }

  // Guard against any cycles (e.g. A -> B -> A)
  for (const c of cards) {
    const visited = new Set<string>([c.id]);
    let cur = effectiveParentId.get(c.id) ?? null;
    while (cur) {
      if (visited.has(cur)) {
        effectiveParentId.set(c.id, null);
        break;
      }
      visited.add(cur);
      cur = effectiveParentId.get(cur) ?? null;
    }
  }

  const childrenByParent = new Map<string, PlotCard[]>();
  for (const c of cards) {
    const pid = effectiveParentId.get(c.id);
    const key = pid ?? ROOT_KEY;
    const list = childrenByParent.get(key);
    if (list) list.push(c);
    else childrenByParent.set(key, [c]);
  }
  for (const list of childrenByParent.values()) {
    list.sort(comparePlotSiblingOrder);
  }

  const ancestorsById = new Map<string, PlotCard[]>();
  const depthById = new Map<string, number>();
  const buildAncestors = (id: string): PlotCard[] => {
    const existing = ancestorsById.get(id);
    if (existing) return existing;
    const pid = effectiveParentId.get(id) ?? null;
    if (!pid) {
      ancestorsById.set(id, []);
      depthById.set(id, 0);
      return [];
    }
    const parentCard = cardById.get(pid);
    if (!parentCard) {
      ancestorsById.set(id, []);
      depthById.set(id, 0);
      return [];
    }
    const list = [...buildAncestors(pid), parentCard];
    ancestorsById.set(id, list);
    depthById.set(id, list.length);
    return list;
  };
  for (const c of cards) {
    buildAncestors(c.id);
  }

  const descendantCountById = new Map<string, number>();
  const leafListById = new Map<string, PlotCard[]>();
  const progressById = new Map<string, PlotCompletionProgress>();

  const computeSubtree = (id: string): PlotCard[] => {
    const cachedLeaves = leafListById.get(id);
    if (cachedLeaves) return cachedLeaves;

    const card = cardById.get(id);
    if (!card) return [];
    const directChildren = childrenByParent.get(id) ?? [];
    if (directChildren.length === 0) {
      descendantCountById.set(id, 0);
      const isComplete = card.status === 'locked';
      progressById.set(id, {
        done: isComplete ? 1 : 0,
        total: 1,
        isComplete,
        hasChildren: false,
      });
      const leaves = [card];
      leafListById.set(id, leaves);
      return leaves;
    }

    let descCount = 0;
    const allLeaves: PlotCard[] = [];
    for (const child of directChildren) {
      descCount += 1 + (descendantCountById.get(child.id) ?? 0);
      const subLeaves = computeSubtree(child.id);
      descCount =
        directChildren.reduce((acc, ch) => acc + 1 + (descendantCountById.get(ch.id) ?? 0), 0);
      allLeaves.push(...subLeaves);
    }
    descendantCountById.set(id, descCount);

    // Prefer non-cut onscreen leaves; fall back to non-cut leaves, then all leaves
    const nonCutOnscreen = allLeaves.filter((l) => l.status !== 'cut' && !l.isOffscreen);
    const nonCutAll = allLeaves.filter((l) => l.status !== 'cut');
    const trackedLeaves =
      nonCutOnscreen.length > 0
        ? nonCutOnscreen
        : nonCutAll.length > 0
          ? nonCutAll
          : allLeaves;

    const done = trackedLeaves.reduce((acc, l) => acc + (l.status === 'locked' ? 1 : 0), 0);
    const total = trackedLeaves.length;
    const isComplete = card.status === 'locked' || (total > 0 && done === total);

    progressById.set(id, {
      done,
      total,
      isComplete,
      hasChildren: true,
    });
    leafListById.set(id, allLeaves);
    return allLeaves;
  };

  for (const c of cards) {
    computeSubtree(c.id);
  }

  const index: PlotTreeIndex = {
    cardById,
    childrenByParent,
    ancestorsById,
    depthById,
    descendantCountById,
    progressById,
  };
  treeIndexCache.set(data, index);
  return index;
}

export function getRootPlotCards(data: NovelData): PlotCard[] {
  return getPlotTreeIndex(data).childrenByParent.get(ROOT_KEY) ?? [];
}

export function getChildPlotCards(data: NovelData, parentId: string | null): PlotCard[] {
  const key = parentId ?? ROOT_KEY;
  return getPlotTreeIndex(data).childrenByParent.get(key) ?? [];
}

export function getPlotBreadcrumb(data: NovelData, parentId: string | null): PlotCard[] {
  if (!parentId) return [];
  const idx = getPlotTreeIndex(data);
  const current = idx.cardById.get(parentId);
  if (!current) return [];
  const ancestors = idx.ancestorsById.get(parentId) ?? [];
  return [...ancestors, current];
}

export function isPlotCardEffectivelyCompleted(data: NovelData, cardId: string): boolean {
  return getPlotTreeIndex(data).progressById.get(cardId)?.isComplete ?? false;
}

export function isLeafPlotCard(data: NovelData, cardId: string): boolean {
  const progress = getPlotTreeIndex(data).progressById.get(cardId);
  return progress ? !progress.hasChildren : true;
}

export function wouldCreatePlotCycle(
  data: NovelData,
  cardId: string,
  candidateParentId: string | null
): boolean {
  if (!candidateParentId) return false;
  if (candidateParentId === cardId) return true;
  const idx = getPlotTreeIndex(data);
  const ancestors = idx.ancestorsById.get(candidateParentId) ?? [];
  return ancestors.some((a) => a.id === cardId);
}

/**
 * 收集某情节及其全部后代节点所跨越的卷与章节范围，用于甘特式进程图。
 */
export function getPlotSpan(data: NovelData, cardId: string): PlotSpan | null {
  const idx = getPlotTreeIndex(data);
  const root = idx.cardById.get(cardId);
  if (!root) return null;

  const subtreeIds: string[] = [];
  const stack: PlotCard[] = [root];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    subtreeIds.push(cur.id);
    const children = idx.childrenByParent.get(cur.id);
    if (children) {
      for (const ch of children) stack.push(ch);
    }
  }
  const idSet = new Set(subtreeIds);

  const sortedChapters = [...(data.chapters ?? [])].sort((a, b) => a.order - b.order);
  const sortedActs = [...(data.acts ?? [])].sort((a, b) => a.order - b.order);
  const actOrderIdx = new Map<string, number>();
  sortedActs.forEach((a, i) => actOrderIdx.set(a.id, i));

  let startChapterIdx = Infinity;
  let endChapterIdx = -1;
  const chapterIds: string[] = [];
  const actIdSet = new Set<string>();

  sortedChapters.forEach((ch, ci) => {
    if (ch.sceneIds.some((sid) => idSet.has(sid))) {
      chapterIds.push(ch.id);
      if (ci < startChapterIdx) startChapterIdx = ci;
      if (ci > endChapterIdx) endChapterIdx = ci;
      const chActId = resolveChapterActId(ch, data);
      if (chActId && actOrderIdx.has(chActId)) {
        actIdSet.add(chActId);
      }
    }
  });

  for (const sid of subtreeIds) {
    const c = idx.cardById.get(sid);
    if (c?.actId && actOrderIdx.has(c.actId)) {
      actIdSet.add(c.actId);
    }
  }

  let startActIdx = Infinity;
  let endActIdx = -1;
  const actIds: string[] = [];
  sortedActs.forEach((a, ai) => {
    if (actIdSet.has(a.id)) {
      actIds.push(a.id);
      if (ai < startActIdx) startActIdx = ai;
      if (ai > endActIdx) endActIdx = ai;
    }
  });

  if (chapterIds.length === 0 && actIds.length === 0) {
    return null;
  }

  return {
    startChapterIdx: chapterIds.length > 0 ? startChapterIdx : -1,
    endChapterIdx: chapterIds.length > 0 ? endChapterIdx : -1,
    chapterIds,
    startActIdx: actIds.length > 0 ? startActIdx : -1,
    endActIdx: actIds.length > 0 ? endActIdx : -1,
    actIds,
  };
}
