import type { AxisLabels, Chapter, NovelData, StoryMeta } from '../types/novel';
import { validateAndNormalizeNovelData } from './novelSchema';

export interface MergeConflictItem {
  section: string;
  id: string;
  label: string;
}

export interface SemanticMergeOutput {
  merged: NovelData;
  conflicts: MergeConflictItem[];
}

function getItemLabel(item: object, fallback: string): string {
  const rec = item as { title?: unknown; name?: unknown; label?: unknown };
  if (typeof rec.title === 'string' && rec.title.trim()) return rec.title.trim();
  if (typeof rec.name === 'string' && rec.name.trim()) return rec.name.trim();
  if (typeof rec.label === 'string' && rec.label.trim()) return rec.label.trim();
  return fallback;
}

/**
 * 3-way 按 id 语义合并：
 * - 仅一方新增/修改/删除：自动无损采纳
 * - 双方同时修改同一条目且内容不同：记录到 conflicts（调用方可据此触发挑拣合并，避免静默覆盖）
 */
function mergeArrayById<T extends { id: string }>(
  section: string,
  base: T[],
  ours: T[],
  theirs: T[],
  conflicts: MergeConflictItem[],
  preferTheirsOnConflict = false
): T[] {
  const baseMap = new Map(base.map((x) => [x.id, JSON.stringify(x)]));
  const theirsMap = new Map(theirs.map((x) => [x.id, x]));

  const result: T[] = [];
  const seen = new Set<string>();

  for (const item of ours) {
    seen.add(item.id);
    const tItem = theirsMap.get(item.id);
    const bStr = baseMap.get(item.id);
    const oStr = JSON.stringify(item);

    if (!tItem) {
      if (!bStr) {
        // 仅我方新增
        result.push(item);
      } else if (oStr !== bStr) {
        // 对方删除但我方改过：记冲突并保留我方避免误删
        conflicts.push({
          section,
          id: item.id,
          label: getItemLabel(item, item.id),
        });
        result.push(item);
      }
      // 否则：双方基线都有、我方未改、对方删除 -> 遵循对方删除
    } else {
      const tStr = JSON.stringify(tItem);
      if (oStr === tStr) {
        result.push(item);
      } else if (bStr && oStr === bStr) {
        // 仅对方修改
        result.push(tItem);
      } else if (bStr && tStr === bStr) {
        // 仅我方修改
        result.push(item);
      } else {
        // 双方都修改且不同 -> 真实冲突
        conflicts.push({
          section,
          id: item.id,
          label: getItemLabel(item, item.id),
        });
        result.push(preferTheirsOnConflict ? tItem : item);
      }
    }
  }

  for (const tItem of theirs) {
    if (!seen.has(tItem.id)) {
      const bStr = baseMap.get(tItem.id);
      const tStr = JSON.stringify(tItem);
      if (!bStr) {
        // 仅对方新增
        result.push(tItem);
      } else if (tStr !== bStr) {
        // 我方删除但对方改过：记冲突并保留对方避免丢数据
        conflicts.push({
          section,
          id: tItem.id,
          label: getItemLabel(tItem, tItem.id),
        });
        result.push(tItem);
      }
    }
  }

  return result;
}

function stripChapterCheckedBeatKeys(ch: Chapter): Omit<Chapter, 'checkedBeatKeys'> {
  const { checkedBeatKeys: _ignored, ...rest } = ch;
  return rest;
}

function mergeCheckedBeatKeys(
  baseKeys: string[] | undefined,
  oursKeys: string[] | undefined,
  theirsKeys: string[] | undefined
): string[] | undefined {
  const baseSet = new Set(baseKeys ?? []);
  const oursList = oursKeys ?? [];
  const theirsList = theirsKeys ?? [];
  const oursSet = new Set(oursList);
  const theirsSet = new Set(theirsList);

  const merged: string[] = [];
  const seen = new Set<string>();
  const add = (key: string) => {
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(key);
    }
  };

  for (const key of oursList) {
    if (!baseSet.has(key) || theirsSet.has(key)) {
      add(key);
    }
  }
  for (const key of theirsList) {
    if (!baseSet.has(key) || oursSet.has(key)) {
      add(key);
    }
  }

  return merged.length > 0 ? merged : undefined;
}

/**
 * 章节 3-way 合并：
 * - 将写作打勾状态 `checkedBeatKeys` 从实质内容冲突检测中剥离，避免勾选桥段引发误报冲突；
 * - 无论采用哪一方的章节结构，均对 `checkedBeatKeys` 做 3-way 集合合并并保留。
 */
function mergeChaptersById(
  section: string,
  base: Chapter[],
  ours: Chapter[],
  theirs: Chapter[],
  conflicts: MergeConflictItem[],
  preferTheirsOnConflict = false
): Chapter[] {
  const baseMap = new Map(base.map((x) => [x.id, x]));
  const theirsMap = new Map(theirs.map((x) => [x.id, x]));

  const result: Chapter[] = [];
  const seen = new Set<string>();

  const attachMergedBeats = (
    chosen: Chapter,
    bItem: Chapter | undefined,
    oItem: Chapter | undefined,
    tItem: Chapter | undefined
  ): Chapter => {
    const mergedKeys = mergeCheckedBeatKeys(
      bItem?.checkedBeatKeys,
      oItem?.checkedBeatKeys,
      tItem?.checkedBeatKeys
    );
    const { checkedBeatKeys: _drop, ...core } = chosen;
    return mergedKeys ? { ...core, checkedBeatKeys: mergedKeys } : core;
  };

  for (const oItem of ours) {
    seen.add(oItem.id);
    const bItem = baseMap.get(oItem.id);
    const tItem = theirsMap.get(oItem.id);
    const bCoreStr = bItem ? JSON.stringify(stripChapterCheckedBeatKeys(bItem)) : undefined;
    const oCoreStr = JSON.stringify(stripChapterCheckedBeatKeys(oItem));

    if (!tItem) {
      if (!bCoreStr) {
        result.push(oItem);
      } else if (oCoreStr !== bCoreStr) {
        conflicts.push({
          section,
          id: oItem.id,
          label: getItemLabel(oItem, oItem.id),
        });
        result.push(oItem);
      }
    } else {
      const tCoreStr = JSON.stringify(stripChapterCheckedBeatKeys(tItem));
      if (oCoreStr === tCoreStr) {
        result.push(attachMergedBeats(oItem, bItem, oItem, tItem));
      } else if (bCoreStr && oCoreStr === bCoreStr) {
        result.push(attachMergedBeats(tItem, bItem, oItem, tItem));
      } else if (bCoreStr && tCoreStr === bCoreStr) {
        result.push(attachMergedBeats(oItem, bItem, oItem, tItem));
      } else {
        conflicts.push({
          section,
          id: oItem.id,
          label: getItemLabel(oItem, oItem.id),
        });
        result.push(
          attachMergedBeats(preferTheirsOnConflict ? tItem : oItem, bItem, oItem, tItem)
        );
      }
    }
  }

  for (const tItem of theirs) {
    if (!seen.has(tItem.id)) {
      const bItem = baseMap.get(tItem.id);
      const bCoreStr = bItem ? JSON.stringify(stripChapterCheckedBeatKeys(bItem)) : undefined;
      const tCoreStr = JSON.stringify(stripChapterCheckedBeatKeys(tItem));
      if (!bCoreStr) {
        result.push(tItem);
      } else if (tCoreStr !== bCoreStr) {
        conflicts.push({
          section,
          id: tItem.id,
          label: getItemLabel(tItem, tItem.id),
        });
        result.push(tItem);
      }
    }
  }

  return result;
}

function mergeMeta(base: StoryMeta, ours: StoryMeta, theirs: StoryMeta): StoryMeta {
  const pick = <K extends keyof StoryMeta>(key: K): StoryMeta[K] => {
    if (ours[key] === theirs[key]) return ours[key];
    if (ours[key] === base[key]) return theirs[key];
    if (theirs[key] === base[key]) return ours[key];
    return ours[key];
  };
  return {
    id: pick('id'),
    title: pick('title'),
    subtitle: pick('subtitle'),
    author: pick('author'),
    genre: pick('genre'),
    logline: pick('logline'),
    createdAt: ours.createdAt || theirs.createdAt || base.createdAt,
    updatedAt: new Date().toISOString(),
  };
}

function mergeAxisLabels(
  base?: AxisLabels,
  ours?: AxisLabels,
  theirs?: AxisLabels
): AxisLabels {
  const bCol = base?.columnLabel ?? '卷 / 篇章';
  const oCol = ours?.columnLabel ?? bCol;
  const tCol = theirs?.columnLabel ?? bCol;

  const bRow = base?.rowLabel ?? '线索 / 视角';
  const oRow = ours?.rowLabel ?? bRow;
  const tRow = theirs?.rowLabel ?? bRow;

  const columnLabel = oCol === tCol ? oCol : oCol === bCol ? tCol : oCol;
  const rowLabel = oRow === tRow ? oRow : oRow === bRow ? tRow : oRow;
  return { columnLabel, rowLabel };
}

/**
 * 完整 3-way 语义合并（覆盖 NovelData 全部 13 个顶层字段，不漏掉伏笔、分组框与轴标签）
 */
export function semanticMergeNovelData(
  rawBase: NovelData,
  rawOurs: NovelData,
  rawTheirs: NovelData,
  options?: { preferTheirsOnConflict?: boolean }
): SemanticMergeOutput {
  const base = validateAndNormalizeNovelData(rawBase);
  const ours = validateAndNormalizeNovelData(rawOurs);
  const theirs = validateAndNormalizeNovelData(rawTheirs);
  const preferTheirs = Boolean(options?.preferTheirsOnConflict);

  const conflicts: MergeConflictItem[] = [];

  const merged: NovelData = {
    schemaVersion: 1,
    meta: mergeMeta(base.meta, ours.meta, theirs.meta),
    axisLabels: mergeAxisLabels(base.axisLabels, ours.axisLabels, theirs.axisLabels),
    acts: mergeArrayById('卷 / 篇章', base.acts, ours.acts, theirs.acts, conflicts, preferTheirs),
    tracks: mergeArrayById('线索 / 视角', base.tracks, ours.tracks, theirs.tracks, conflicts, preferTheirs),
    plotCards: mergeArrayById('场景', base.plotCards, ours.plotCards, theirs.plotCards, conflicts, preferTheirs),
    plotEdges: mergeArrayById('场景连线', base.plotEdges, ours.plotEdges, theirs.plotEdges, conflicts, preferTheirs),
    canvasFrames: mergeArrayById(
      '画布分组框',
      base.canvasFrames ?? [],
      ours.canvasFrames ?? [],
      theirs.canvasFrames ?? [],
      conflicts,
      preferTheirs
    ),
    chapters: mergeChaptersById(
      '章节',
      base.chapters ?? [],
      ours.chapters ?? [],
      theirs.chapters ?? [],
      conflicts,
      preferTheirs
    ),
    foreshadowings: mergeArrayById(
      '伏笔',
      base.foreshadowings ?? [],
      ours.foreshadowings ?? [],
      theirs.foreshadowings ?? [],
      conflicts,
      preferTheirs
    ),
    characters: mergeArrayById('角色', base.characters, ours.characters, theirs.characters, conflicts, preferTheirs),
    relations: mergeArrayById('角色关系', base.relations, ours.relations, theirs.relations, conflicts, preferTheirs),
    factionRelations: mergeArrayById(
      '势力关系',
      base.factionRelations ?? [],
      ours.factionRelations ?? [],
      theirs.factionRelations ?? [],
      conflicts,
      preferTheirs
    ),
    worldEntries: mergeArrayById('设定词条', base.worldEntries, ours.worldEntries, theirs.worldEntries, conflicts, preferTheirs),
  };

  return { merged, conflicts };
}
