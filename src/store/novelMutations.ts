import { makeId } from '../lib/id';
import { CHAR_COLORS, TRACK_COLORS } from '../lib/storyConstants';
import type {
  AxisLabels,
  CanvasFrame,
  Chapter,
  Character,
  CharacterRelation,
  CharacterStateChange,
  FactionRelation,
  ForeshadowingKind,
  ForeshadowingMilestone,
  ForeshadowingThread,
  NovelData,
  PlotCard,
  PlotEdge,
  Point2D,
  TimelineAct,
  TimelineTrack,
  WorldEntry,
  WorldStateChange,
} from '../types/novel';

// Custom axis labels (horizontal columns & vertical rows)
export function mutateAxisLabels(d: NovelData, patch: Partial<AxisLabels>): NovelData {
  return {
    ...d,
    axisLabels: {
      columnLabel: d.axisLabels?.columnLabel || '卷 / 篇章',
      rowLabel: d.axisLabels?.rowLabel || '线索 / 视角',
      ...patch,
    },
  };
}

// Horizontal columns (acts)
export function mutateAddAct(d: NovelData, name?: string): NovelData {
  const idx = d.acts.length + 1;
  const colLabel = d.axisLabels?.columnLabel || '卷';
  const newAct: TimelineAct = {
    id: makeId('act'),
    name: name || `${colLabel} ${idx}`,
    timeframe: '',
    order: d.acts.length,
    description: '',
  };
  return { ...d, acts: [...d.acts, newAct] };
}

export function mutateUpdateAct(
  d: NovelData,
  id: string,
  patch: Partial<TimelineAct>
): NovelData {
  return {
    ...d,
    acts: d.acts.map((a) => (a.id === id ? { ...a, ...patch } : a)),
  };
}

export function mutateMoveAct(d: NovelData, id: string, dir: -1 | 1): NovelData {
  const sorted = [...d.acts].sort((a, b) => a.order - b.order);
  const idx = sorted.findIndex((a) => a.id === id);
  const targetIdx = idx + dir;
  if (idx === -1 || targetIdx < 0 || targetIdx >= sorted.length) return d;
  const [item] = sorted.splice(idx, 1);
  sorted.splice(targetIdx, 0, item);
  return {
    ...d,
    acts: sorted.map((a, i) => ({ ...a, order: i })),
  };
}

export function mutateDeleteAct(d: NovelData, id: string): NovelData {
  if (d.acts.length <= 1) return d;
  const remaining = d.acts.filter((a) => a.id !== id);
  if (remaining.length === d.acts.length) return d;
  const fallbackActId = remaining[0].id;
  return {
    ...d,
    acts: remaining,
    plotCards: d.plotCards.map((c) => (c.actId === id ? { ...c, actId: fallbackActId } : c)),
    chapters: (d.chapters ?? []).map((ch) =>
      ch.actId === id ? { ...ch, actId: undefined } : ch
    ),
  };
}

// Vertical rows (tracks)
export function mutateAddTrack(d: NovelData, name?: string): NovelData {
  const rowLabel = d.axisLabels?.rowLabel || '线索';
  const newTrack: TimelineTrack = {
    id: makeId('track'),
    name: name || `${rowLabel} ${d.tracks.length + 1}`,
    color: TRACK_COLORS[d.tracks.length % TRACK_COLORS.length],
    order: d.tracks.length,
    description: '',
  };
  return { ...d, tracks: [...d.tracks, newTrack] };
}

export function mutateUpdateTrack(
  d: NovelData,
  id: string,
  patch: Partial<TimelineTrack>
): NovelData {
  return {
    ...d,
    tracks: d.tracks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
  };
}

export function mutateMoveTrack(d: NovelData, id: string, dir: -1 | 1): NovelData {
  const sorted = [...d.tracks].sort((a, b) => a.order - b.order);
  const idx = sorted.findIndex((t) => t.id === id);
  const targetIdx = idx + dir;
  if (idx === -1 || targetIdx < 0 || targetIdx >= sorted.length) return d;
  const [item] = sorted.splice(idx, 1);
  sorted.splice(targetIdx, 0, item);
  return {
    ...d,
    tracks: sorted.map((t, i) => ({ ...t, order: i })),
  };
}

export function mutateDeleteTrack(d: NovelData, id: string): NovelData {
  if (d.tracks.length <= 1) return d;
  const remaining = d.tracks.filter((t) => t.id !== id);
  if (remaining.length === d.tracks.length) return d;
  const fallbackTrackId = remaining[0].id;
  return {
    ...d,
    tracks: remaining,
    plotCards: d.plotCards.map((c) => (c.trackId === id ? { ...c, trackId: fallbackTrackId } : c)),
  };
}

// Plot Cards (Scenes)
export function createPlotCardEntity(current: NovelData, partial?: Partial<PlotCard>): PlotCard {
  const actId = partial?.actId !== undefined ? partial.actId : (current.acts[0]?.id ?? '');
  const trackId = partial?.trackId !== undefined ? partial.trackId : (current.tracks[0]?.id ?? '');
  const actIndex = actId ? Math.max(0, current.acts.findIndex((a) => a.id === actId)) : 0;
  const trackIndex = trackId ? Math.max(0, current.tracks.findIndex((t) => t.id === trackId)) : 0;
  const siblings = current.plotCards.filter((c) => c.actId === actId && c.trackId === trackId);

  const isUnassigned = !actId || !trackId;
  const maxExistingY = current.plotCards.reduce((m, c) => Math.max(m, c.position?.y ?? 0), 0);
  const unassignedIndex = current.plotCards.filter((c) => !c.actId || !c.trackId).length;
  const defaultPos = isUnassigned
    ? {
        x: 80 + (unassignedIndex % 4) * 300,
        y: Math.max(580, maxExistingY + 210),
      }
    : {
        x: 100 + actIndex * 320 + (siblings.length % 2) * 30,
        y: 80 + trackIndex * 210 + siblings.length * 40,
      };

  const card: PlotCard = {
    id: makeId('plot'),
    title: partial?.title ?? '新情节',
    summary: partial?.summary ?? '',
    beats: partial?.beats ?? [],
    notes: partial?.notes ?? '',
    actId,
    trackId,
    order: partial?.order ?? siblings.length,
    timeLabel: partial?.timeLabel ?? '',
    status: partial?.status ?? 'idea',
    characterIds: partial?.characterIds ?? [],
    worldIds: partial?.worldIds ?? [],
    tags: partial?.tags ?? [],
    stateChanges: partial?.stateChanges ?? [],
    ...(partial?.worldStateChanges ? { worldStateChanges: partial.worldStateChanges } : {}),
    images: partial?.images ?? [],
    links: partial?.links ?? [],
    position: partial?.position ?? defaultPos,
  };
  if (partial?.tension !== undefined) card.tension = partial.tension;
  if (partial?.linkedNotePath !== undefined) card.linkedNotePath = partial.linkedNotePath;
  if (partial?.isOffscreen) card.isOffscreen = true;
  if (partial?.parentId?.trim()) card.parentId = partial.parentId.trim();
  return card;
}

export function mutateAddPlotCard(d: NovelData, card: PlotCard): NovelData {
  return { ...d, plotCards: [...d.plotCards, card] };
}

export function mutateUpdatePlotCard(
  d: NovelData,
  id: string,
  patch: Partial<PlotCard>
): NovelData {
  return {
    ...d,
    plotCards: d.plotCards.map((c) => (c.id === id ? { ...c, ...patch } : c)),
  };
}

function cleanupSingletonVariantGroup(cards: PlotCard[], groupId?: string): PlotCard[] {
  const gid = groupId?.trim();
  if (!gid) return cards;
  const members = cards.filter((c) => c.variantGroupId === gid);
  if (members.length !== 1) return cards;
  const loneId = members[0].id;
  return cards.map((c) =>
    c.id === loneId ? { ...c, variantGroupId: undefined, variantLabel: undefined } : c
  );
}

export function mutateDeletePlotCard(d: NovelData, id: string): NovelData {
  const target = d.plotCards.find((c) => c.id === id);
  const promotedParentId = target?.parentId?.trim() || undefined;
  const remainingCards = cleanupSingletonVariantGroup(
    d.plotCards
      .filter((c) => c.id !== id)
      .map((c) => {
        if (c.parentId !== id) return c;
        if (promotedParentId && promotedParentId !== c.id) {
          return { ...c, parentId: promotedParentId };
        }
        const next = { ...c };
        delete next.parentId;
        return next;
      }),
    target?.variantGroupId
  );
  return {
    ...d,
    plotCards: remainingCards,
    plotEdges: d.plotEdges.filter((e) => e.sourceId !== id && e.targetId !== id),
    chapters: (d.chapters ?? []).map((ch) => ({
      ...ch,
      sceneIds: ch.sceneIds.filter((sid) => sid !== id),
    })),
  };
}

export interface CreateSceneVariantOptions {
  variantLabel?: string;
  sourceDefaultLabel?: string;
  title?: string;
  targetChapterId?: string;
  insertIndex?: number;
}

/**
 * 基于已有场景派生一个「平行场景 / 平行版本」：
 * - 表现上是独立的新 PlotCard（可独立修改细纲、桥段、状态变动并编入任意章节）
 * - 组织结构上共享同一 variantGroupId，方便关联切换与并排对比细微差异
 */
export function mutateCreateSceneVariant(
  d: NovelData,
  sourceId: string,
  options?: CreateSceneVariantOptions
): { data: NovelData; variant: PlotCard | null } {
  const source = d.plotCards.find((c) => c.id === sourceId);
  if (!source) return { data: d, variant: null };

  const groupId = source.variantGroupId?.trim() || makeId('vgrp');
  const existingGroupMembers = d.plotCards.filter((c) => c.variantGroupId === groupId);
  const nextIndex = Math.max(2, existingGroupMembers.length + 1);

  const sourceNeedsGroup = !source.variantGroupId?.trim();
  const sourceLabel =
    source.variantLabel?.trim() ||
    (sourceNeedsGroup ? (options?.sourceDefaultLabel ?? '原版') : undefined);
  const variantLabel = options?.variantLabel?.trim() || `平行版 ${nextIndex}`;

  const siblings = d.plotCards.filter(
    (c) => c.actId === source.actId && c.trackId === source.trackId
  );

  const variant: PlotCard = {
    id: makeId('plot'),
    title: options?.title?.trim() || `${source.title}（${variantLabel}）`,
    summary: source.summary,
    beats: [...source.beats],
    notes: source.notes,
    actId: source.actId,
    trackId: source.trackId,
    order: siblings.length,
    timeLabel: source.timeLabel,
    status: source.status === 'locked' ? 'draft' : source.status,
    tension: source.tension,
    characterIds: [...source.characterIds],
    worldIds: [...source.worldIds],
    tags: [...source.tags],
    stateChanges: (source.stateChanges ?? []).map((sc) => ({
      ...sc,
      id: makeId('sc'),
    })),
    ...(source.worldStateChanges && source.worldStateChanges.length > 0
      ? {
          worldStateChanges: source.worldStateChanges.map((wsc) => ({
            ...wsc,
            id: makeId('wsc'),
          })),
        }
      : {}),
    images: [...(source.images ?? [])],
    links: (source.links ?? []).map((lk) => ({
      ...lk,
      id: makeId('lnk'),
    })),
    variantGroupId: groupId,
    variantLabel,
    ...(source.isOffscreen ? { isOffscreen: true } : {}),
    ...(source.parentId ? { parentId: source.parentId } : {}),
    position: {
      x: (source.position?.x ?? 100) + 46,
      y: (source.position?.y ?? 100) + 40,
    },
  };

  const updatedCards = d.plotCards.map((c) =>
    c.id === sourceId
      ? {
          ...c,
          variantGroupId: groupId,
          ...(sourceLabel ? { variantLabel: sourceLabel } : {}),
        }
      : c
  );

  let nextData: NovelData = {
    ...d,
    plotCards: [...updatedCards, variant],
  };

  if (options?.targetChapterId) {
    nextData = mutateAddSceneToChapter(
      nextData,
      variant.id,
      options.targetChapterId,
      options.insertIndex
    );
  }

  return { data: nextData, variant };
}

/**
 * 将两个已有场景关联为同一组「平行场景」（若两者分属不同平行组则自动合并为同一组）
 */
export function mutateLinkSceneAsVariant(
  d: NovelData,
  sceneIdA: string,
  sceneIdB: string,
  defaultLabelA = '版本 1',
  defaultLabelB = '版本 2'
): NovelData {
  if (sceneIdA === sceneIdB) return d;
  const cardA = d.plotCards.find((c) => c.id === sceneIdA);
  const cardB = d.plotCards.find((c) => c.id === sceneIdB);
  if (!cardA || !cardB) return d;

  const groupA = cardA.variantGroupId?.trim();
  const groupB = cardB.variantGroupId?.trim();
  if (groupA && groupA === groupB) return d;

  const targetGroupId = groupA || groupB || makeId('vgrp');
  const nextCards = d.plotCards.map((c) => {
    if (c.id === sceneIdA) {
      return {
        ...c,
        variantGroupId: targetGroupId,
        variantLabel: c.variantLabel?.trim() || defaultLabelA,
      };
    }
    if (c.id === sceneIdB) {
      return {
        ...c,
        variantGroupId: targetGroupId,
        variantLabel: c.variantLabel?.trim() || defaultLabelB,
      };
    }
    if (groupB && c.variantGroupId === groupB) {
      return { ...c, variantGroupId: targetGroupId };
    }
    return c;
  });

  return { ...d, plotCards: nextCards };
}

/**
 * 将某场景移出当前平行场景组（若组内仅剩 1 个场景则自动清理孤立组 ID）
 */
export function mutateUnlinkSceneVariant(d: NovelData, sceneId: string): NovelData {
  const target = d.plotCards.find((c) => c.id === sceneId);
  if (!target?.variantGroupId) return d;
  const oldGroupId = target.variantGroupId;
  const cleared = d.plotCards.map((c) =>
    c.id === sceneId ? { ...c, variantGroupId: undefined, variantLabel: undefined } : c
  );
  return {
    ...d,
    plotCards: cleanupSingletonVariantGroup(cleared, oldGroupId),
  };
}

// Plot Edges
export function mutateAddPlotEdge(
  d: NovelData,
  sourceId: string,
  targetId: string,
  label = '',
  color = '#2B4C7E',
  dashed = false
): NovelData {
  if (sourceId === targetId) return d;
  if (d.plotEdges.some((e) => e.sourceId === sourceId && e.targetId === targetId)) return d;
  const edge: PlotEdge = {
    id: makeId('edge'),
    sourceId,
    targetId,
    label,
    color,
    dashed,
  };
  return { ...d, plotEdges: [...d.plotEdges, edge] };
}

export function mutateUpdatePlotEdge(
  d: NovelData,
  id: string,
  patch: Partial<PlotEdge>
): NovelData {
  return {
    ...d,
    plotEdges: d.plotEdges.map((e) => (e.id === id ? { ...e, ...patch } : e)),
  };
}

export function mutateDeletePlotEdge(d: NovelData, id: string): NovelData {
  return {
    ...d,
    plotEdges: d.plotEdges.filter((e) => e.id !== id),
  };
}

// Chapters (composed of ordered scenes)
export function createChapterEntity(current: NovelData, title?: string): Chapter {
  const existing = current.chapters ?? [];
  return {
    id: makeId('chap'),
    title: title || `第${existing.length + 1}章`,
    order: existing.length,
    sceneIds: [],
    status: 'idea',
    notes: '',
  };
}

export function mutateAddChapter(d: NovelData, chapter: Chapter): NovelData {
  return {
    ...d,
    chapters: [...(d.chapters ?? []), chapter],
  };
}

export function mutateUpdateChapter(
  d: NovelData,
  id: string,
  patch: Partial<Chapter>
): NovelData {
  return {
    ...d,
    chapters: (d.chapters ?? []).map((ch) => (ch.id === id ? { ...ch, ...patch } : ch)),
  };
}

export function mutateMoveChapter(d: NovelData, id: string, dir: -1 | 1): NovelData {
  const sorted = [...(d.chapters ?? [])].sort((a, b) => a.order - b.order);
  const idx = sorted.findIndex((c) => c.id === id);
  const target = idx + dir;
  if (idx === -1 || target < 0 || target >= sorted.length) return d;
  const [item] = sorted.splice(idx, 1);
  sorted.splice(target, 0, item);
  return {
    ...d,
    chapters: sorted.map((c, i) => ({ ...c, order: i })),
  };
}

export function mutateReorderChapterToIndex(
  d: NovelData,
  chapterId: string,
  targetIndex: number
): NovelData {
  const sorted = [...(d.chapters ?? [])].sort((a, b) => a.order - b.order);
  const oldIdx = sorted.findIndex((c) => c.id === chapterId);
  if (oldIdx === -1) return d;
  const clampedTarget = Math.max(0, Math.min(targetIndex, sorted.length));
  const [item] = sorted.splice(oldIdx, 1);
  const insertAt = Math.max(
    0,
    Math.min(oldIdx < clampedTarget ? clampedTarget - 1 : clampedTarget, sorted.length)
  );
  sorted.splice(insertAt, 0, item);
  return {
    ...d,
    chapters: sorted.map((c, i) => ({ ...c, order: i })),
  };
}

export function mutateDeleteChapter(d: NovelData, id: string): NovelData {
  return {
    ...d,
    chapters: (d.chapters ?? []).filter((ch) => ch.id !== id),
  };
}

export function mutateAssignSceneToChapter(
  d: NovelData,
  sceneId: string,
  chapterId: string | null
): NovelData {
  return {
    ...d,
    chapters: (d.chapters ?? []).map((ch) => {
      const without = ch.sceneIds.filter((sid) => sid !== sceneId);
      if (chapterId && ch.id === chapterId) {
        return { ...ch, sceneIds: [...without, sceneId] };
      }
      return { ...ch, sceneIds: without };
    }),
  };
}

/**
 * 将场景加入指定章节（允许同一场景同时存在于多个章节；若已在目标章且指定了位置则调整到该位置）
 */
export function mutateAddSceneToChapter(
  d: NovelData,
  sceneId: string,
  chapterId: string,
  targetIndex?: number
): NovelData {
  let changed = false;
  const nextChapters = (d.chapters ?? []).map((ch) => {
    if (ch.id !== chapterId) return ch;
    const oldIdx = ch.sceneIds.indexOf(sceneId);
    if (oldIdx !== -1) {
      if (targetIndex === undefined) return ch;
      const next = [...ch.sceneIds];
      const clampedTarget = Math.max(0, Math.min(targetIndex, next.length));
      next.splice(oldIdx, 1);
      const insertAt = Math.max(
        0,
        Math.min(oldIdx < clampedTarget ? clampedTarget - 1 : clampedTarget, next.length)
      );
      if (insertAt === oldIdx) return ch;
      next.splice(insertAt, 0, sceneId);
      changed = true;
      return { ...ch, sceneIds: next };
    }
    const next = [...ch.sceneIds];
    const insertAt =
      targetIndex === undefined ? next.length : Math.max(0, Math.min(targetIndex, next.length));
    next.splice(insertAt, 0, sceneId);
    changed = true;
    return { ...ch, sceneIds: next };
  });
  return changed ? { ...d, chapters: nextChapters } : d;
}

/**
 * 仅从指定章节移出某场景（不影响该场景在其他章节中的编排）
 */
export function mutateRemoveSceneFromChapter(
  d: NovelData,
  sceneId: string,
  chapterId: string
): NovelData {
  let changed = false;
  const nextChapters = (d.chapters ?? []).map((ch) => {
    if (ch.id !== chapterId) return ch;
    const next = ch.sceneIds.filter((sid) => sid !== sceneId);
    if (next.length === ch.sceneIds.length) return ch;
    changed = true;
    return { ...ch, sceneIds: next };
  });
  return changed ? { ...d, chapters: nextChapters } : d;
}

/**
 * 同章内拖动排序，或跨章拖动移动（仅影响来源章与目标章，保留第三方章节中的该场景）
 */
export function mutateMoveSceneBetweenChapters(
  d: NovelData,
  sceneId: string,
  fromChapterId: string,
  toChapterId: string,
  targetIndex?: number
): NovelData {
  if (fromChapterId === toChapterId) {
    return mutateAddSceneToChapter(d, sceneId, toChapterId, targetIndex);
  }
  const removed = mutateRemoveSceneFromChapter(d, sceneId, fromChapterId);
  return mutateAddSceneToChapter(removed, sceneId, toChapterId, targetIndex);
}

export function mutateReorderSceneInChapter(
  d: NovelData,
  chapterId: string,
  sceneId: string,
  dir: -1 | 1
): NovelData {
  return {
    ...d,
    chapters: (d.chapters ?? []).map((ch) => {
      if (ch.id !== chapterId) return ch;
      const next = [...ch.sceneIds];
      const idx = next.indexOf(sceneId);
      const target = idx + dir;
      if (idx === -1 || target < 0 || target >= next.length) return ch;
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return { ...ch, sceneIds: next };
    }),
  };
}

/**
 * 共享场景 Copy-on-Write 自动派生平行版本（原子变更）：
 * 1. 若原场景尚无 variantGroupId，则生成并写回原场景；新场景共享该组并合并 patch
 * 2. 仅将目标章节对应槽位的 sceneId 替换为新派生场景 ID，其他章节原场景保持不变
 * 3. 无损迁移该章节下属于原场景的 sceneDirectives 到新派生场景 ID 下
 */
export function mutateForkAndUpdateSceneInChapter(
  d: NovelData,
  chapterId: string,
  slotIndex: number,
  sceneId: string,
  patch: Partial<PlotCard>,
  variantLabel?: string
): { data: NovelData; forked: PlotCard | null } {
  const source = d.plotCards.find((c) => c.id === sceneId);
  const chapter = (d.chapters ?? []).find((ch) => ch.id === chapterId);
  if (!source || !chapter) return { data: d, forked: null };

  const targetSlot =
    slotIndex >= 0 && slotIndex < chapter.sceneIds.length && chapter.sceneIds[slotIndex] === sceneId
      ? slotIndex
      : chapter.sceneIds.indexOf(sceneId);
  if (targetSlot === -1) return { data: d, forked: null };

  const groupId = source.variantGroupId?.trim() || makeId('vgrp');
  const sourceNeedsGroup = !source.variantGroupId?.trim();
  const sourceLabel = source.variantLabel?.trim() || (sourceNeedsGroup ? '原版' : undefined);
  const resolvedVariantLabel = variantLabel?.trim() || chapter.title.trim() || '平行版';

  const siblings = d.plotCards.filter(
    (c) => c.actId === source.actId && c.trackId === source.trackId
  );

  const baseCopy: PlotCard = {
    ...source,
    beats: [...source.beats],
    characterIds: [...source.characterIds],
    worldIds: [...source.worldIds],
    tags: [...source.tags],
    stateChanges: (source.stateChanges ?? []).map((sc) => ({
      ...sc,
      id: makeId('sc'),
    })),
    ...(source.worldStateChanges && source.worldStateChanges.length > 0
      ? {
          worldStateChanges: source.worldStateChanges.map((wsc) => ({
            ...wsc,
            id: makeId('wsc'),
          })),
        }
      : {}),
    images: [...(source.images ?? [])],
    links: (source.links ?? []).map((lk) => ({
      ...lk,
      id: makeId('lnk'),
    })),
    order: siblings.length,
    position: {
      x: (source.position?.x ?? 100) + 46,
      y: (source.position?.y ?? 100) + 40,
    },
  };

  const forked: PlotCard = {
    ...baseCopy,
    ...patch,
    id: makeId('plot'),
    variantGroupId: groupId,
    variantLabel: patch.variantLabel !== undefined ? patch.variantLabel : resolvedVariantLabel,
    position: patch.position ?? baseCopy.position,
  };

  const updatedCards = d.plotCards.map((c) =>
    c.id === sceneId
      ? {
          ...c,
          variantGroupId: groupId,
          ...(sourceLabel ? { variantLabel: sourceLabel } : {}),
        }
      : c
  );

  const nextChapters = (d.chapters ?? []).map((ch) => {
    if (ch.id !== chapterId) return ch;
    const nextSceneIds = [...ch.sceneIds];
    nextSceneIds[targetSlot] = forked.id;

    let nextDirectives = ch.sceneDirectives;
    if (ch.sceneDirectives && Object.prototype.hasOwnProperty.call(ch.sceneDirectives, sceneId)) {
      const migrated = { ...ch.sceneDirectives };
      migrated[forked.id] = { ...ch.sceneDirectives[sceneId] };
      if (!nextSceneIds.includes(sceneId)) {
        delete migrated[sceneId];
      }
      nextDirectives = migrated;
    }

    return {
      ...ch,
      sceneIds: nextSceneIds,
      ...(nextDirectives !== undefined ? { sceneDirectives: nextDirectives } : {}),
    };
  });

  return {
    data: {
      ...d,
      plotCards: [...updatedCards, forked],
      chapters: nextChapters,
    },
    forked,
  };
}

// Characters
export function createCharacterEntity(
  current: NovelData,
  partial?: Partial<Character>
): Character {
  const idx = current.characters.length;
  return {
    id: makeId('char'),
    name: partial?.name ?? '新角色',
    alias: partial?.alias ?? '',
    role: partial?.role ?? '',
    color: partial?.color ?? CHAR_COLORS[idx % CHAR_COLORS.length],
    avatar: partial?.avatar,
    images: partial?.images ?? [],
    archetype: partial?.archetype ?? '',
    age: partial?.age ?? '',
    faction: partial?.faction ?? '',
    summary: partial?.summary ?? '',
    motivation: partial?.motivation ?? '',
    flaw: partial?.flaw ?? '',
    arc: partial?.arc ?? '',
    fateInBranch: partial?.fateInBranch ?? '',
    notes: partial?.notes ?? '',
    tags: partial?.tags ?? [],
    position: partial?.position ?? {
      x: 180 + (idx % 3) * 210,
      y: 140 + Math.floor(idx / 3) * 180,
    },
  };
}

export function mutateAddCharacter(d: NovelData, character: Character): NovelData {
  return { ...d, characters: [...d.characters, character] };
}

export function mutateUpdateCharacter(
  d: NovelData,
  id: string,
  patch: Partial<Character>
): NovelData {
  return {
    ...d,
    characters: d.characters.map((c) => (c.id === id ? { ...c, ...patch } : c)),
  };
}

export function mutateDeleteCharacter(d: NovelData, id: string): NovelData {
  return {
    ...d,
    characters: d.characters.filter((c) => c.id !== id),
    relations: d.relations.filter((r) => r.sourceId !== id && r.targetId !== id),
    plotCards: d.plotCards.map((p) => ({
      ...p,
      characterIds: p.characterIds.filter((cid) => cid !== id),
    })),
  };
}

// Character Relations
export function mutateAddRelation(
  d: NovelData,
  sourceId: string,
  targetId: string,
  label: string,
  color = '#2B4C7E',
  dashed = false,
  description = ''
): NovelData {
  if (sourceId === targetId) return d;
  return {
    ...d,
    relations: [
      ...d.relations,
      {
        id: makeId('rel'),
        sourceId,
        targetId,
        label: label.trim() || '关系',
        color,
        dashed,
        description,
      },
    ],
  };
}

export function mutateUpdateRelation(
  d: NovelData,
  id: string,
  patch: Partial<CharacterRelation>
): NovelData {
  return {
    ...d,
    relations: d.relations.map((r) => (r.id === id ? { ...r, ...patch } : r)),
  };
}

export function mutateDeleteRelation(d: NovelData, id: string): NovelData {
  return {
    ...d,
    relations: d.relations.filter((r) => r.id !== id),
  };
}

export function mutateBatchUpdateCharacterPositions(
  d: NovelData,
  positions: Record<string, Point2D>
): NovelData {
  const keys = Object.keys(positions);
  if (keys.length === 0) return d;
  let changed = false;
  const nextChars = d.characters.map((c) => {
    const pos = positions[c.id];
    if (!pos) return c;
    const nx = Math.max(20, Math.round(pos.x));
    const ny = Math.max(20, Math.round(pos.y));
    if (c.position.x === nx && c.position.y === ny) return c;
    changed = true;
    return { ...c, position: { x: nx, y: ny } };
  });
  return changed ? { ...d, characters: nextChars } : d;
}

// Faction Relations
export function mutateAddFactionRelation(
  d: NovelData,
  sourceFaction: string,
  targetFaction: string,
  label: string,
  color = '#B84333',
  dashed = false,
  description = ''
): NovelData {
  const src = sourceFaction.trim();
  const dst = targetFaction.trim();
  if (!src || !dst || src === dst) return d;
  const existing = d.factionRelations ?? [];
  return {
    ...d,
    factionRelations: [
      ...existing,
      {
        id: makeId('frel'),
        sourceFaction: src,
        targetFaction: dst,
        label: label.trim() || '关系',
        color,
        dashed,
        description,
      },
    ],
  };
}

export function mutateUpdateFactionRelation(
  d: NovelData,
  id: string,
  patch: Partial<FactionRelation>
): NovelData {
  const existing = d.factionRelations ?? [];
  return {
    ...d,
    factionRelations: existing.map((r) => {
      if (r.id !== id) return r;
      const next = { ...r, ...patch };
      if (typeof next.sourceFaction === 'string') next.sourceFaction = next.sourceFaction.trim();
      if (typeof next.targetFaction === 'string') next.targetFaction = next.targetFaction.trim();
      return next;
    }),
  };
}

export function mutateDeleteFactionRelation(d: NovelData, id: string): NovelData {
  const existing = d.factionRelations ?? [];
  return {
    ...d,
    factionRelations: existing.filter((r) => r.id !== id),
  };
}

// World Entries
export function createWorldEntryEntity(partial?: Partial<WorldEntry>): WorldEntry {
  return {
    id: makeId('world'),
    title: partial?.title ?? '新设定词条',
    category: partial?.category ?? '',
    summary: partial?.summary ?? '',
    details: partial?.details ?? '',
    attributes: partial?.attributes ?? [],
    tags: partial?.tags ?? [],
    images: partial?.images ?? [],
    mapImage: partial?.mapImage,
    mapPins: partial?.mapPins,
  };
}

export function mutateAddWorldEntry(d: NovelData, entry: WorldEntry): NovelData {
  return { ...d, worldEntries: [...d.worldEntries, entry] };
}

export function mutateUpdateWorldEntry(
  d: NovelData,
  id: string,
  patch: Partial<WorldEntry>
): NovelData {
  return {
    ...d,
    worldEntries: d.worldEntries.map((w) => (w.id === id ? { ...w, ...patch } : w)),
  };
}

export function mutateDeleteWorldEntry(d: NovelData, id: string): NovelData {
  return {
    ...d,
    worldEntries: d.worldEntries.filter((w) => w.id !== id),
    plotCards: d.plotCards.map((p) => ({
      ...p,
      worldIds: p.worldIds.filter((wid) => wid !== id),
      ...(p.worldStateChanges
        ? { worldStateChanges: p.worldStateChanges.filter((c) => c.worldId !== id) }
        : {}),
    })),
  };
}

// Foreshadowing Threads
export function createForeshadowingEntity(
  current: NovelData,
  partial?: Partial<ForeshadowingThread>
): ForeshadowingThread {
  const existing = current.foreshadowings ?? [];
  return {
    id: makeId('fore'),
    title: partial?.title ?? '新伏笔 / 坑位',
    summary: partial?.summary ?? '',
    status: partial?.status ?? 'open',
    color: partial?.color ?? TRACK_COLORS[existing.length % TRACK_COLORS.length],
    authorNote: partial?.authorNote ?? '',
    milestones: partial?.milestones ?? [],
  };
}

export function mutateAddForeshadowing(
  d: NovelData,
  thread: ForeshadowingThread
): NovelData {
  return {
    ...d,
    foreshadowings: [...(d.foreshadowings ?? []), thread],
  };
}

export function mutateUpdateForeshadowing(
  d: NovelData,
  id: string,
  patch: Partial<ForeshadowingThread>
): NovelData {
  return {
    ...d,
    foreshadowings: (d.foreshadowings ?? []).map((f) => (f.id === id ? { ...f, ...patch } : f)),
  };
}

export function mutateDeleteForeshadowing(d: NovelData, id: string): NovelData {
  return {
    ...d,
    foreshadowings: (d.foreshadowings ?? []).filter((f) => f.id !== id),
  };
}

export function mutateAddForeshadowingMilestone(
  d: NovelData,
  threadId: string,
  sceneId: string,
  kind: ForeshadowingKind,
  note = ''
): NovelData {
  const ms: ForeshadowingMilestone = {
    id: makeId('fm'),
    sceneId,
    kind,
    note,
  };
  return {
    ...d,
    foreshadowings: (d.foreshadowings ?? []).map((f) => {
      if (f.id !== threadId) return f;
      const nextStatus = kind === 'payoff' && f.status === 'open' ? 'resolved' : f.status;
      return { ...f, status: nextStatus, milestones: [...f.milestones, ms] };
    }),
  };
}

export function mutateUpdateForeshadowingMilestone(
  d: NovelData,
  threadId: string,
  milestoneId: string,
  patch: Partial<ForeshadowingMilestone>
): NovelData {
  return {
    ...d,
    foreshadowings: (d.foreshadowings ?? []).map((f) =>
      f.id === threadId
        ? {
            ...f,
            milestones: f.milestones.map((m) => (m.id === milestoneId ? { ...m, ...patch } : m)),
          }
        : f
    ),
  };
}

export function mutateDeleteForeshadowingMilestone(
  d: NovelData,
  threadId: string,
  milestoneId: string
): NovelData {
  return {
    ...d,
    foreshadowings: (d.foreshadowings ?? []).map((f) =>
      f.id === threadId
        ? { ...f, milestones: f.milestones.filter((m) => m.id !== milestoneId) }
        : f
    ),
  };
}

// Scene Character State Changes
export function mutateAddSceneStateChange(
  d: NovelData,
  sceneId: string,
  characterId: string,
  category: string,
  detail: string
): NovelData {
  const change: CharacterStateChange = {
    id: makeId('sc'),
    characterId,
    category: category.trim() || '状态',
    detail: detail.trim(),
  };
  return {
    ...d,
    plotCards: d.plotCards.map((p) => {
      if (p.id !== sceneId) return p;
      const hasChar = p.characterIds.includes(characterId);
      return {
        ...p,
        characterIds: hasChar ? p.characterIds : [...p.characterIds, characterId],
        stateChanges: [...(p.stateChanges ?? []), change],
      };
    }),
  };
}

export function mutateUpdateSceneStateChange(
  d: NovelData,
  sceneId: string,
  changeId: string,
  patch: Partial<CharacterStateChange>
): NovelData {
  return {
    ...d,
    plotCards: d.plotCards.map((p) =>
      p.id === sceneId
        ? {
            ...p,
            stateChanges: (p.stateChanges ?? []).map((c) =>
              c.id === changeId ? { ...c, ...patch } : c
            ),
          }
        : p
    ),
  };
}

export function mutateDeleteSceneStateChange(
  d: NovelData,
  sceneId: string,
  changeId: string
): NovelData {
  return {
    ...d,
    plotCards: d.plotCards.map((p) =>
      p.id === sceneId
        ? { ...p, stateChanges: (p.stateChanges ?? []).filter((c) => c.id !== changeId) }
        : p
    ),
  };
}

// Scene World State Changes
export function mutateAddSceneWorldStateChange(
  d: NovelData,
  sceneId: string,
  worldId: string,
  category: string,
  detail: string
): NovelData {
  const change: WorldStateChange = {
    id: makeId('wsc'),
    worldId,
    category: category.trim() || '状态',
    detail: detail.trim(),
  };
  return {
    ...d,
    plotCards: d.plotCards.map((p) => {
      if (p.id !== sceneId) return p;
      const hasWorld = p.worldIds.includes(worldId);
      return {
        ...p,
        worldIds: hasWorld ? p.worldIds : [...p.worldIds, worldId],
        worldStateChanges: [...(p.worldStateChanges ?? []), change],
      };
    }),
  };
}

export function mutateUpdateSceneWorldStateChange(
  d: NovelData,
  sceneId: string,
  changeId: string,
  patch: Partial<WorldStateChange>
): NovelData {
  return {
    ...d,
    plotCards: d.plotCards.map((p) =>
      p.id === sceneId
        ? {
            ...p,
            worldStateChanges: (p.worldStateChanges ?? []).map((c) =>
              c.id === changeId ? { ...c, ...patch } : c
            ),
          }
        : p
    ),
  };
}

export function mutateDeleteSceneWorldStateChange(
  d: NovelData,
  sceneId: string,
  changeId: string
): NovelData {
  return {
    ...d,
    plotCards: d.plotCards.map((p) =>
      p.id === sceneId
        ? {
            ...p,
            worldStateChanges: (p.worldStateChanges ?? []).filter((c) => c.id !== changeId),
          }
        : p
    ),
  };
}

// Canvas Frames
export function createCanvasFrameEntity(
  current: NovelData,
  partial?: Partial<CanvasFrame>
): CanvasFrame {
  const existing = current.canvasFrames ?? [];
  return {
    id: makeId('frame'),
    title: partial?.title ?? `事件分组 ${existing.length + 1}`,
    x: partial?.x ?? 60 + existing.length * 40,
    y: partial?.y ?? 60 + existing.length * 40,
    width: partial?.width ?? 360,
    height: partial?.height ?? 320,
    color: partial?.color ?? TRACK_COLORS[existing.length % TRACK_COLORS.length],
  };
}

export function mutateAddCanvasFrame(d: NovelData, frame: CanvasFrame): NovelData {
  return {
    ...d,
    canvasFrames: [...(d.canvasFrames ?? []), frame],
  };
}

export function mutateUpdateCanvasFrame(
  d: NovelData,
  id: string,
  patch: Partial<CanvasFrame>
): NovelData {
  return {
    ...d,
    canvasFrames: (d.canvasFrames ?? []).map((f) => (f.id === id ? { ...f, ...patch } : f)),
  };
}

export function mutateDeleteCanvasFrame(d: NovelData, id: string): NovelData {
  return {
    ...d,
    canvasFrames: (d.canvasFrames ?? []).filter((f) => f.id !== id),
  };
}

export type PlotRadiateDirection = 'after' | 'before' | 'branch';

export function mutateRadiatePlotCard(
  d: NovelData,
  sourceId: string,
  options: {
    direction: PlotRadiateDirection;
    position: { x: number; y: number };
    title?: string;
    edgeColor?: string;
    edgeLabel?: string;
  }
): { data: NovelData; card: PlotCard | null; edge: PlotEdge | null } {
  const source = d.plotCards.find((c) => c.id === sourceId);
  if (!source) return { data: d, card: null, edge: null };

  const trackColor = d.tracks.find((t) => t.id === source.trackId)?.color;
  const defaultTitle =
    options.direction === 'before'
      ? '前因情节'
      : options.direction === 'branch'
        ? '分叉情节'
        : '后续情节';

  const card = createPlotCardEntity(d, {
    actId: source.actId,
    trackId: source.trackId,
    title: options.title ?? defaultTitle,
    status: 'idea',
    ...(source.isOffscreen ? { isOffscreen: true } : {}),
    ...(source.parentId ? { parentId: source.parentId } : {}),
    position: options.position,
  });

  const edge: PlotEdge = {
    id: makeId('edge'),
    sourceId: options.direction === 'before' ? card.id : source.id,
    targetId: options.direction === 'before' ? source.id : card.id,
    label: options.edgeLabel ?? '',
    color: options.edgeColor || trackColor || '#2B4C7E',
    dashed: options.direction === 'branch',
  };

  return {
    data: {
      ...d,
      plotCards: [...d.plotCards, card],
      plotEdges: [...d.plotEdges, edge],
    },
    card,
    edge,
  };
}

export function mutateInsertBridgeCardOnEdge(
  d: NovelData,
  edgeId: string,
  options?: { position?: { x: number; y: number }; title?: string }
): { data: NovelData; card: PlotCard | null; edges: [PlotEdge, PlotEdge] | null } {
  const edge = d.plotEdges.find((e) => e.id === edgeId);
  if (!edge) return { data: d, card: null, edges: null };

  const src = d.plotCards.find((c) => c.id === edge.sourceId);
  const dst = d.plotCards.find((c) => c.id === edge.targetId);
  if (!src || !dst) return { data: d, card: null, edges: null };

  const actId = src.actId && src.actId === dst.actId ? src.actId : '';
  const trackId =
    src.trackId && src.trackId === dst.trackId ? src.trackId : (src.trackId || dst.trackId);
  const pos = options?.position ?? {
    x: Math.max(24, Math.round((src.position.x + dst.position.x) / 2)),
    y: Math.max(24, Math.round((src.position.y + dst.position.y) / 2)),
  };

  const sharedParentId =
    src.parentId && src.parentId === dst.parentId ? src.parentId : undefined;

  const card = createPlotCardEntity(d, {
    actId,
    trackId,
    title: options?.title ?? '过渡情节',
    status: 'idea',
    ...(sharedParentId ? { parentId: sharedParentId } : {}),
    position: pos,
  });

  const edge1: PlotEdge = {
    id: makeId('edge'),
    sourceId: edge.sourceId,
    targetId: card.id,
    label: edge.label,
    color: edge.color,
    dashed: edge.dashed,
  };
  const edge2: PlotEdge = {
    id: makeId('edge'),
    sourceId: card.id,
    targetId: edge.targetId,
    label: '',
    color: edge.color,
    dashed: edge.dashed,
  };

  const nextEdges: PlotEdge[] = [];
  for (const e of d.plotEdges) {
    if (e.id === edgeId) {
      nextEdges.push(edge1, edge2);
    } else {
      nextEdges.push(e);
    }
  }

  return {
    data: {
      ...d,
      plotCards: [...d.plotCards, card],
      plotEdges: nextEdges,
    },
    card,
    edges: [edge1, edge2],
  };
}

/**
 * 在指定父情节下创建子情节，默认继承父节点的卷/线/幕后属性并整齐排布在子画布中。
 */
export function mutateAddChildPlotCard(
  d: NovelData,
  parentId: string,
  partial?: Partial<PlotCard>
): { data: NovelData; card: PlotCard | null } {
  const parent = d.plotCards.find((c) => c.id === parentId);
  if (!parent) return { data: d, card: null };

  const siblings = d.plotCards.filter((c) => c.parentId === parentId);
  const idx = siblings.length;
  const defaultChildPos = {
    x: 80 + (idx % 3) * 300,
    y: 100 + Math.floor(idx / 3) * 210,
  };

  const card = createPlotCardEntity(d, {
    actId: partial?.actId !== undefined ? partial.actId : parent.actId,
    trackId: partial?.trackId !== undefined ? partial.trackId : parent.trackId,
    title: partial?.title ?? '新子情节',
    status: partial?.status ?? 'idea',
    order: partial?.order ?? idx,
    parentId,
    ...(partial?.isOffscreen !== undefined
      ? partial.isOffscreen
        ? { isOffscreen: true }
        : {}
      : parent.isOffscreen
        ? { isOffscreen: true }
        : {}),
    position: partial?.position ?? defaultChildPos,
  });

  return {
    data: {
      ...d,
      plotCards: [...d.plotCards, card],
    },
    card,
  };
}

/**
 * 调整情节的所属上级情节（自动拦截自引用与成环引用）。
 */
export function mutateReparentPlotCard(
  d: NovelData,
  cardId: string,
  nextParentId: string | null
): NovelData {
  const trimmed = nextParentId?.trim() || null;
  if (trimmed === cardId) return d;

  const byId = new Map(d.plotCards.map((c) => [c.id, c]));
  const target = byId.get(cardId);
  if (!target) return d;

  if (trimmed) {
    if (!byId.has(trimmed)) return d;
    // Walk ancestors of candidate parent to block cycles
    let cur: PlotCard | undefined = byId.get(trimmed);
    const seen = new Set<string>();
    while (cur) {
      if (cur.id === cardId || seen.has(cur.id)) return d;
      seen.add(cur.id);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
  }

  const currentParentId = target.parentId?.trim() || null;
  if (currentParentId === trimmed) return d;

  return {
    ...d,
    plotCards: d.plotCards.map((c) => {
      if (c.id !== cardId) return c;
      if (trimmed) return { ...c, parentId: trimmed };
      const next = { ...c };
      delete next.parentId;
      return next;
    }),
  };
}
