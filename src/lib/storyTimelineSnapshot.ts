import type {
  ForeshadowingKind,
  ForeshadowingStatus,
  MapPin,
  NovelData,
  PlotCard,
} from '../types/novel';
import {
  resolveCharacterFactionAtSnapshot,
  resolveRelationAtSnapshot,
} from './relationTimeline';
import { getStoryAnalyticsIndex } from './storyAnalytics';

export type TimelineCursorMode = 'act' | 'plot';

export interface StoryTimelineCursor {
  mode: TimelineCursorMode;
  /** null 表示全书最新进度（无截断） */
  targetId: string | null;
}

export interface TimelineActStop {
  id: string;
  label: string;
  timeframe: string;
  order: number;
  maxChronoIndex: number;
  sceneCount: number;
  changeCount: number;
  sceneIds: string[];
}

export interface TimelinePlotStop {
  id: string;
  title: string;
  actId: string;
  actName: string;
  timeLabel: string;
  chronoIndex: number;
  charChangeCount: number;
  worldChangeCount: number;
  foreshadowingCount: number;
  mapTriggerCount: number;
  totalEvents: number;
}

export interface StoryTimelineStops {
  actStops: TimelineActStop[];
  plotStops: TimelinePlotStop[];
}

export interface TimelineCategoryState {
  category: string;
  latestDetail: string;
  latestSceneId: string;
  latestSceneTitle: string;
  latestActName: string;
  latestChronoIndex: number;
  historyCount: number;
  isStepChange: boolean;
}

export interface TimelineStepChangeItem {
  id: string;
  kind: 'character' | 'world';
  entityId: string;
  entityName: string;
  entityColor: string;
  entityMeta: string;
  category: string;
  detail: string;
  sceneId: string;
  sceneTitle: string;
  actName: string;
}

export interface TimelineCharacterSnapshot {
  characterId: string;
  name: string;
  role: string;
  faction: string;
  color: string;
  firstAppearanceIndex: number;
  hasAppeared: boolean;
  latestCategories: TimelineCategoryState[];
  stepChanges: TimelineStepChangeItem[];
  totalChangesUpToCursor: number;
  lastActivityActIdx: number;
  isDormant: boolean;
}

export interface TimelineWorldSnapshot {
  worldId: string;
  title: string;
  category: string;
  summary: string;
  firstAppearanceIndex: number;
  hasAppeared: boolean;
  latestCategories: TimelineCategoryState[];
  stepChanges: TimelineStepChangeItem[];
  totalChangesUpToCursor: number;
  hasMap: boolean;
  mapPinCount: number;
  lastActivityActIdx: number;
  isDormant: boolean;
}

export interface TimelineForeshadowingMilestoneItem {
  milestoneId: string;
  threadId: string;
  threadTitle: string;
  threadColor: string;
  kind: ForeshadowingKind;
  sceneId: string;
  sceneTitle: string;
  actName: string;
  chronoIndex: number;
  note: string;
  isStepEvent: boolean;
}

export interface TimelineForeshadowingSnapshot {
  threadId: string;
  title: string;
  color: string;
  effectiveStatus: ForeshadowingStatus;
  rawStatus: ForeshadowingStatus;
  plantedChronoIndex: number;
  plantedActIdx: number;
  plantedActName: string;
  plantedSceneId: string;
  plantedSceneTitle: string;
  latestMilestone: TimelineForeshadowingMilestoneItem;
  stepMilestones: TimelineForeshadowingMilestoneItem[];
  totalMilestonesUpToCursor: number;
  actsElapsed: number;
  isStale: boolean;
}

export type TimelineMapPinStatus = 'triggered-now' | 'active' | 'upcoming' | 'broken' | 'static';

export interface TimelineMapPinSnapshot {
  key: string;
  mapEntryId: string;
  mapEntryTitle: string;
  pin: MapPin;
  status: TimelineMapPinStatus;
  targetTitle: string;
  targetChronoIndex: number | null;
  latestStateSummary: string;
}

export type TimelineIssueKind =
  | 'payoff-before-plant'
  | 'broken-map-pin'
  | 'orphan-state-change'
  | 'stale-foreshadowing'
  | 'dormant-entity';

export interface TimelineCheckIssue {
  id: string;
  kind: TimelineIssueKind;
  severity: 'warning' | 'info';
  title: string;
  detail: string;
  targetKind?: 'plot' | 'character' | 'world' | 'map';
  targetId?: string;
}

export interface TimelineStepRelationChange {
  id: string;
  kind: 'relation' | 'faction-relation' | 'faction-shift';
  title: string;
  label: string;
  color: string;
  note?: string;
}

export interface StoryTimelineSnapshot {
  cursor: StoryTimelineCursor;
  isLatest: boolean;
  cutoffChronoIndex: number;
  activeActIdx: number;
  activeActId: string | null;
  activePlotId: string | null;
  activeLabel: string;
  stops: StoryTimelineStops;
  currentStopSceneIds: Set<string>;
  stepCharChanges: TimelineStepChangeItem[];
  stepWorldChanges: TimelineStepChangeItem[];
  stepRelationChanges: TimelineStepRelationChange[];
  stepForeshadowings: TimelineForeshadowingMilestoneItem[];
  stepMapPins: TimelineMapPinSnapshot[];
  characters: TimelineCharacterSnapshot[];
  worldEntries: TimelineWorldSnapshot[];
  foreshadowings: TimelineForeshadowingSnapshot[];
  mapPins: TimelineMapPinSnapshot[];
  issues: TimelineCheckIssue[];
  charSnapshotById: Map<string, TimelineCharacterSnapshot>;
  worldSnapshotById: Map<string, TimelineWorldSnapshot>;
  pinStateByKey: Map<string, TimelineMapPinSnapshot>;
}

const FALLBACK_PLOT_STOPS_LIMIT = 30;
const DORMANT_ACT_GAP = 2;
const STALE_FORE_ACT_GAP = 2;

export function buildStoryTimelineStops(data: NovelData): StoryTimelineStops {
  const index = getStoryAnalyticsIndex(data);
  const { sortedActs, chronoScenes, chronoIndexMap, actNameMap } = index;

  // Map plotId -> count of map pins pointing to it
  const mapTriggerCountByPlot = new Map<string, number>();
  for (const w of data.worldEntries) {
    if (!w.mapImage) continue;
    for (const pin of w.mapPins ?? []) {
      if (pin.targetKind === 'plot' && pin.targetId) {
        mapTriggerCountByPlot.set(
          pin.targetId,
          (mapTriggerCountByPlot.get(pin.targetId) ?? 0) + 1
        );
      }
    }
  }

  // Map plotId -> count of foreshadowing milestones (excluding dropped threads)
  const foreCountByPlot = new Map<string, number>();
  for (const thread of data.foreshadowings ?? []) {
    if (thread.status === 'dropped') continue;
    for (const m of thread.milestones) {
      foreCountByPlot.set(m.sceneId, (foreCountByPlot.get(m.sceneId) ?? 0) + 1);
    }
  }

  // Build key plot stops (only plots that actually carry dynamic events)
  const keyPlotStops: TimelinePlotStop[] = [];
  for (const scene of chronoScenes) {
    const charChangeCount = scene.stateChanges?.length ?? 0;
    const worldChangeCount = scene.worldStateChanges?.length ?? 0;
    const foreshadowingCount = foreCountByPlot.get(scene.id) ?? 0;
    const mapTriggerCount = mapTriggerCountByPlot.get(scene.id) ?? 0;
    const totalEvents =
      charChangeCount + worldChangeCount + foreshadowingCount + mapTriggerCount;
    if (totalEvents === 0) continue;

    keyPlotStops.push({
      id: scene.id,
      title: scene.title || '未命名情节',
      actId: scene.actId,
      actName: actNameMap.get(scene.actId) ?? '',
      timeLabel: scene.timeLabel || '',
      chronoIndex: chronoIndexMap.get(scene.id) ?? 0,
      charChangeCount,
      worldChangeCount,
      foreshadowingCount,
      mapTriggerCount,
      totalEvents,
    });
  }

  // Fallback when no dynamic events exist yet so the timeline stays usable
  const plotStops =
    keyPlotStops.length > 0
      ? keyPlotStops
      : chronoScenes.slice(0, FALLBACK_PLOT_STOPS_LIMIT).map((scene) => ({
          id: scene.id,
          title: scene.title || '未命名情节',
          actId: scene.actId,
          actName: actNameMap.get(scene.actId) ?? '',
          timeLabel: scene.timeLabel || '',
          chronoIndex: chronoIndexMap.get(scene.id) ?? 0,
          charChangeCount: 0,
          worldChangeCount: 0,
          foreshadowingCount: 0,
          mapTriggerCount: 0,
          totalEvents: 0,
        }));

  // Group scenes by act to compute monotonic act maxChronoIndex
  const scenesByAct = new Map<string, PlotCard[]>();
  for (const scene of chronoScenes) {
    if (!scene.actId) continue;
    const list = scenesByAct.get(scene.actId) ?? [];
    list.push(scene);
    scenesByAct.set(scene.actId, list);
  }

  let runningMaxChrono = -1;
  const actStops: TimelineActStop[] = sortedActs.map((act) => {
    const actScenes = scenesByAct.get(act.id) ?? [];
    let changeCount = 0;
    const sceneIds: string[] = [];
    for (const s of actScenes) {
      sceneIds.push(s.id);
      const idx = chronoIndexMap.get(s.id);
      if (idx !== undefined && idx > runningMaxChrono) {
        runningMaxChrono = idx;
      }
      changeCount +=
        (s.stateChanges?.length ?? 0) +
        (s.worldStateChanges?.length ?? 0) +
        (foreCountByPlot.get(s.id) ?? 0) +
        (mapTriggerCountByPlot.get(s.id) ?? 0);
    }
    return {
      id: act.id,
      label: act.name,
      timeframe: act.timeframe || '',
      order: act.order,
      maxChronoIndex: runningMaxChrono,
      sceneCount: actScenes.length,
      changeCount,
      sceneIds,
    };
  });

  return { actStops, plotStops };
}

function summarizeCategories(cats: TimelineCategoryState[]): string {
  if (cats.length === 0) return '';
  return cats
    .slice(0, 2)
    .map((c) => `${c.category}：${c.latestDetail}`)
    .join(' · ');
}

export function computeStoryTimelineSnapshot(
  data: NovelData,
  cursor: StoryTimelineCursor
): StoryTimelineSnapshot {
  const index = getStoryAnalyticsIndex(data);
  const { sortedActs, chronoScenes, chronoIndexMap, actNameMap, sceneMap } = index;
  const stops = buildStoryTimelineStops(data);

  const actIdxById = new Map<string, number>();
  sortedActs.forEach((a, i) => actIdxById.set(a.id, i));

  // Resolve cursor
  let isLatest = cursor.targetId === null;
  let cutoffChronoIndex = Number.POSITIVE_INFINITY;
  let activeActIdx = sortedActs.length - 1;
  let activeActId: string | null = null;
  let activePlotId: string | null = null;
  let activeLabel = '全书最新';
  const currentStopSceneIds = new Set<string>();

  if (!isLatest) {
    if (cursor.mode === 'act') {
      const idx = stops.actStops.findIndex((s) => s.id === cursor.targetId);
      if (idx === -1) {
        isLatest = true;
      } else {
        const stop = stops.actStops[idx];
        cutoffChronoIndex = stop.maxChronoIndex;
        activeActIdx = idx;
        activeActId = stop.id;
        activeLabel = stop.label;
        for (const sid of stop.sceneIds) currentStopSceneIds.add(sid);
      }
    } else {
      const stop = stops.plotStops.find((s) => s.id === cursor.targetId);
      if (!stop) {
        isLatest = true;
      } else {
        cutoffChronoIndex = stop.chronoIndex;
        activePlotId = stop.id;
        activeActId = stop.actId || null;
        activeActIdx = stop.actId ? (actIdxById.get(stop.actId) ?? sortedActs.length - 1) : -1;
        activeLabel = stop.title;
        currentStopSceneIds.add(stop.id);
      }
    }
  }

  const charById = new Map(data.characters.map((c) => [c.id, c]));
  const worldById = new Map(data.worldEntries.map((w) => [w.id, w]));

  // Single pass over chronological scenes up to cutoff
  const charFirstApp = new Map<string, number>();
  const charLastAct = new Map<string, number>();
  const charCats = new Map<string, Map<string, TimelineCategoryState>>();
  const charTotalChanges = new Map<string, number>();
  const charStepChangesMap = new Map<string, TimelineStepChangeItem[]>();
  const stepCharChanges: TimelineStepChangeItem[] = [];

  const worldFirstApp = new Map<string, number>();
  const worldLastAct = new Map<string, number>();
  const worldCats = new Map<string, Map<string, TimelineCategoryState>>();
  const worldTotalChanges = new Map<string, number>();
  const worldStepChangesMap = new Map<string, TimelineStepChangeItem[]>();
  const stepWorldChanges: TimelineStepChangeItem[] = [];

  const issues: TimelineCheckIssue[] = [];
  const seenIssueIds = new Set<string>();
  const pushIssue = (issue: TimelineCheckIssue) => {
    if (seenIssueIds.has(issue.id)) return;
    seenIssueIds.add(issue.id);
    issues.push(issue);
  };

  for (const scene of chronoScenes) {
    const cIdx = chronoIndexMap.get(scene.id) ?? 0;
    if (cIdx > cutoffChronoIndex) break;

    const actIdx = scene.actId ? (actIdxById.get(scene.actId) ?? -1) : -1;
    const actName = actNameMap.get(scene.actId) ?? '';
    const isStep = !isLatest && currentStopSceneIds.has(scene.id);
    const charIdSetInScene = new Set(scene.characterIds);
    const worldIdSetInScene = new Set(scene.worldIds);

    for (const cid of scene.characterIds) {
      if (!charFirstApp.has(cid)) charFirstApp.set(cid, cIdx);
      if (actIdx >= 0) charLastAct.set(cid, actIdx);
    }
    for (const wid of scene.worldIds) {
      if (!worldFirstApp.has(wid)) worldFirstApp.set(wid, cIdx);
      if (actIdx >= 0) worldLastAct.set(wid, actIdx);
    }

    for (const sc of scene.stateChanges ?? []) {
      const ch = charById.get(sc.characterId);
      const cat = sc.category.trim() || '状态';

      if (!ch || !charIdSetInScene.has(sc.characterId)) {
        pushIssue({
          id: `orphan-char:${scene.id}:${sc.id}`,
          kind: 'orphan-state-change',
          severity: 'warning',
          title: !ch
            ? `「${scene.title}」存在已删除角色的状态变动`
            : `「${scene.title}」记录了未出场角色「${ch.name}」的变动`,
          detail: `[${cat}] ${sc.detail}`,
          targetKind: 'plot',
          targetId: scene.id,
        });
      }

      if (!charFirstApp.has(sc.characterId)) charFirstApp.set(sc.characterId, cIdx);
      if (actIdx >= 0) charLastAct.set(sc.characterId, actIdx);
      charTotalChanges.set(sc.characterId, (charTotalChanges.get(sc.characterId) ?? 0) + 1);

      let catMap = charCats.get(sc.characterId);
      if (!catMap) {
        catMap = new Map();
        charCats.set(sc.characterId, catMap);
      }
      const prev = catMap.get(cat);
      catMap.set(cat, {
        category: cat,
        latestDetail: sc.detail,
        latestSceneId: scene.id,
        latestSceneTitle: scene.title,
        latestActName: actName,
        latestChronoIndex: cIdx,
        historyCount: (prev?.historyCount ?? 0) + 1,
        isStepChange: isStep || Boolean(prev?.isStepChange && isStep),
      });

      if (isStep) {
        const item: TimelineStepChangeItem = {
          id: sc.id,
          kind: 'character',
          entityId: sc.characterId,
          entityName: ch?.name || '未知角色',
          entityColor: ch?.color || '#6B7280',
          entityMeta: ch?.role || '',
          category: cat,
          detail: sc.detail,
          sceneId: scene.id,
          sceneTitle: scene.title,
          actName,
        };
        stepCharChanges.push(item);
        const list = charStepChangesMap.get(sc.characterId) ?? [];
        list.push(item);
        charStepChangesMap.set(sc.characterId, list);
      }
    }

    for (const wsc of scene.worldStateChanges ?? []) {
      const w = worldById.get(wsc.worldId);
      const cat = wsc.category.trim() || '状态';

      if (!w || !worldIdSetInScene.has(wsc.worldId)) {
        pushIssue({
          id: `orphan-world:${scene.id}:${wsc.id}`,
          kind: 'orphan-state-change',
          severity: 'warning',
          title: !w
            ? `「${scene.title}」存在已删除设定的变动`
            : `「${scene.title}」记录了未关联词条「${w.title}」的变动`,
          detail: `[${cat}] ${wsc.detail}`,
          targetKind: 'plot',
          targetId: scene.id,
        });
      }

      if (!worldFirstApp.has(wsc.worldId)) worldFirstApp.set(wsc.worldId, cIdx);
      if (actIdx >= 0) worldLastAct.set(wsc.worldId, actIdx);
      worldTotalChanges.set(wsc.worldId, (worldTotalChanges.get(wsc.worldId) ?? 0) + 1);

      let catMap = worldCats.get(wsc.worldId);
      if (!catMap) {
        catMap = new Map();
        worldCats.set(wsc.worldId, catMap);
      }
      const prev = catMap.get(cat);
      catMap.set(cat, {
        category: cat,
        latestDetail: wsc.detail,
        latestSceneId: scene.id,
        latestSceneTitle: scene.title,
        latestActName: actName,
        latestChronoIndex: cIdx,
        historyCount: (prev?.historyCount ?? 0) + 1,
        isStepChange: isStep || Boolean(prev?.isStepChange && isStep),
      });

      if (isStep) {
        const item: TimelineStepChangeItem = {
          id: wsc.id,
          kind: 'world',
          entityId: wsc.worldId,
          entityName: w?.title || '未知设定',
          entityColor: '#A87124',
          entityMeta: w?.category || '',
          category: cat,
          detail: wsc.detail,
          sceneId: scene.id,
          sceneTitle: scene.title,
          actName,
        };
        stepWorldChanges.push(item);
        const list = worldStepChangesMap.get(wsc.worldId) ?? [];
        list.push(item);
        worldStepChangesMap.set(wsc.worldId, list);
      }
    }
  }

  const canCheckDormant = sortedActs.length >= 3 && activeActIdx >= DORMANT_ACT_GAP;

  const stepRelationChanges: TimelineStepRelationChange[] = [];
  const cursorView = {
    isLatest,
    cutoffChronoIndex,
    activeActIdx,
    activeActId,
    currentStopSceneIds,
  };

  const characters: TimelineCharacterSnapshot[] = data.characters.map((ch) => {
    const firstIdx = charFirstApp.get(ch.id) ?? -1;
    const lastAct = charLastAct.get(ch.id) ?? -1;
    const total = charTotalChanges.get(ch.id) ?? 0;
    const latestCategories = Array.from(charCats.get(ch.id)?.values() ?? []);
    const factionRes = resolveCharacterFactionAtSnapshot(ch, data, cursorView);
    const isDormant =
      canCheckDormant && total > 0 && lastAct >= 0 && activeActIdx - lastAct >= DORMANT_ACT_GAP;

    if (factionRes.changedAtStep) {
      stepRelationChanges.push({
        id: `fshift:${ch.id}`,
        kind: 'faction-shift',
        title: ch.name,
        label: `阵营 → ${factionRes.faction}`,
        color: ch.color,
        note: factionRes.activeNote,
      });
    }

    if (isDormant) {
      pushIssue({
        id: `dormant-char:${ch.id}`,
        kind: 'dormant-entity',
        severity: 'info',
        title: `角色「${ch.name}」已有变动记录，但已连续 ${activeActIdx - lastAct} 卷未出场`,
        detail: `上次活跃于「${sortedActs[lastAct]?.name || '更早卷'}」，可检查是否需要呼应或交代去向。`,
        targetKind: 'character',
        targetId: ch.id,
      });
    }

    return {
      characterId: ch.id,
      name: ch.name,
      role: ch.role,
      faction: factionRes.faction,
      color: ch.color,
      firstAppearanceIndex: firstIdx,
      hasAppeared: isLatest ? true : firstIdx !== -1,
      latestCategories,
      stepChanges: charStepChangesMap.get(ch.id) ?? [],
      totalChangesUpToCursor: total,
      lastActivityActIdx: lastAct,
      isDormant,
    };
  });

  if (!isLatest) {
    for (const rel of data.relations) {
      const res = resolveRelationAtSnapshot(rel, data, cursorView);
      if (res.visible && res.changedAtStep) {
        const src = charById.get(rel.sourceId)?.name || '?';
        const dst = charById.get(rel.targetId)?.name || '?';
        stepRelationChanges.push({
          id: `rel:${rel.id}`,
          kind: 'relation',
          title: `${src} ↔ ${dst}`,
          label: res.label,
          color: res.color,
          note: res.activeNote,
        });
      }
    }
    for (const frel of data.factionRelations ?? []) {
      const res = resolveRelationAtSnapshot(frel, data, cursorView);
      if (res.visible && res.changedAtStep) {
        stepRelationChanges.push({
          id: `frel:${frel.id}`,
          kind: 'faction-relation',
          title: `${frel.sourceFaction} ↔ ${frel.targetFaction}`,
          label: res.label,
          color: res.color,
          note: res.activeNote,
        });
      }
    }
  }

  const worldEntries: TimelineWorldSnapshot[] = data.worldEntries.map((w) => {
    const firstIdx = worldFirstApp.get(w.id) ?? -1;
    const lastAct = worldLastAct.get(w.id) ?? -1;
    const total = worldTotalChanges.get(w.id) ?? 0;
    const latestCategories = Array.from(worldCats.get(w.id)?.values() ?? []);
    const isDormant =
      canCheckDormant && total > 0 && lastAct >= 0 && activeActIdx - lastAct >= DORMANT_ACT_GAP;

    if (isDormant) {
      pushIssue({
        id: `dormant-world:${w.id}`,
        kind: 'dormant-entity',
        severity: 'info',
        title: `${w.category || '设定'}「${w.title}」曾有演变记录，但已连续 ${activeActIdx - lastAct} 卷未提及`,
        detail: `上次活跃于「${sortedActs[lastAct]?.name || '更早卷'}」，建议核对后续是否遗忘。`,
        targetKind: 'world',
        targetId: w.id,
      });
    }

    return {
      worldId: w.id,
      title: w.title,
      category: w.category,
      summary: w.summary,
      firstAppearanceIndex: firstIdx,
      hasAppeared: isLatest ? true : firstIdx !== -1,
      latestCategories,
      stepChanges: worldStepChangesMap.get(w.id) ?? [],
      totalChangesUpToCursor: total,
      hasMap: Boolean(w.mapImage),
      mapPinCount: w.mapPins?.length ?? 0,
      lastActivityActIdx: lastAct,
      isDormant,
    };
  });

  const charSnapshotById = new Map(characters.map((c) => [c.characterId, c]));
  const worldSnapshotById = new Map(worldEntries.map((w) => [w.worldId, w]));

  // Foreshadowings up to cutoff
  const foreshadowings: TimelineForeshadowingSnapshot[] = [];
  const stepForeshadowings: TimelineForeshadowingMilestoneItem[] = [];

  for (const thread of data.foreshadowings ?? []) {
    if (thread.status === 'dropped') continue;
    const visibleMilestones: TimelineForeshadowingMilestoneItem[] = [];
    for (const m of thread.milestones) {
      const scene = sceneMap.get(m.sceneId);
      if (!scene) continue;
      const cIdx = chronoIndexMap.get(scene.id) ?? 0;
      if (cIdx > cutoffChronoIndex) continue;
      const isStepEvent = !isLatest && currentStopSceneIds.has(scene.id);
      const item: TimelineForeshadowingMilestoneItem = {
        milestoneId: m.id,
        threadId: thread.id,
        threadTitle: thread.title,
        threadColor: thread.color,
        kind: m.kind,
        sceneId: scene.id,
        sceneTitle: scene.title,
        actName: actNameMap.get(scene.actId) ?? '',
        chronoIndex: cIdx,
        note: m.note,
        isStepEvent,
      };
      visibleMilestones.push(item);
      if (isStepEvent) stepForeshadowings.push(item);
    }

    if (visibleMilestones.length === 0) continue;
    visibleMilestones.sort((a, b) => a.chronoIndex - b.chronoIndex);

    const earliestPlant = visibleMilestones.find((m) => m.kind === 'plant') ?? null;
    const earliestPayoff = visibleMilestones.find((m) => m.kind === 'payoff') ?? null;

    if (
      earliestPlant &&
      earliestPayoff &&
      earliestPayoff.chronoIndex < earliestPlant.chronoIndex
    ) {
      pushIssue({
        id: `payoff-before-plant:${thread.id}`,
        kind: 'payoff-before-plant',
        severity: 'warning',
        title: `伏笔「${thread.title}」回收排在了埋坑之前`,
        detail: `「${earliestPayoff.sceneTitle}」早于「${earliestPlant.sceneTitle}」，请检查时间线顺序。`,
        targetKind: 'plot',
        targetId: earliestPayoff.sceneId,
      });
    }

    const plantedRef = earliestPlant ?? visibleMilestones[0];
    const plantedScene = sceneMap.get(plantedRef.sceneId);
    const plantedActIdx =
      plantedScene?.actId !== undefined && plantedScene.actId
        ? (actIdxById.get(plantedScene.actId) ?? 0)
        : 0;
    const hasPayoff = Boolean(earliestPayoff);
    const effectiveStatus: ForeshadowingStatus =
      hasPayoff || (isLatest && thread.status === 'resolved') ? 'resolved' : 'open';
    const lastMs = visibleMilestones[visibleMilestones.length - 1];
    const lastMsScene = sceneMap.get(lastMs.sceneId);
    const lastMsActIdx =
      lastMsScene?.actId !== undefined && lastMsScene.actId
        ? (actIdxById.get(lastMsScene.actId) ?? plantedActIdx)
        : plantedActIdx;
    const actsElapsed = Math.max(0, activeActIdx - lastMsActIdx);
    const isStale =
      effectiveStatus === 'open' &&
      sortedActs.length >= 3 &&
      activeActIdx >= STALE_FORE_ACT_GAP &&
      actsElapsed >= STALE_FORE_ACT_GAP;

    if (isStale) {
      pushIssue({
        id: `stale-fore:${thread.id}`,
        kind: 'stale-foreshadowing',
        severity: 'info',
        title: `伏笔「${thread.title}」已跨 ${actsElapsed} 卷未推进或回收`,
        detail: `最近节点：「${lastMs.sceneTitle}」${lastMs.note ? `（${lastMs.note}）` : ''}`,
        targetKind: 'plot',
        targetId: lastMs.sceneId,
      });
    }

    foreshadowings.push({
      threadId: thread.id,
      title: thread.title,
      color: thread.color,
      effectiveStatus,
      rawStatus: thread.status,
      plantedChronoIndex: plantedRef.chronoIndex,
      plantedActIdx,
      plantedActName: plantedRef.actName,
      plantedSceneId: plantedRef.sceneId,
      plantedSceneTitle: plantedRef.sceneTitle,
      latestMilestone: lastMs,
      stepMilestones: visibleMilestones.filter((m) => m.isStepEvent),
      totalMilestonesUpToCursor: visibleMilestones.length,
      actsElapsed,
      isStale,
    });
  }

  // Map pins state
  const mapPins: TimelineMapPinSnapshot[] = [];
  const stepMapPins: TimelineMapPinSnapshot[] = [];
  const pinStateByKey = new Map<string, TimelineMapPinSnapshot>();

  for (const mapEntry of data.worldEntries) {
    if (!mapEntry.mapImage) continue;
    for (const pin of mapEntry.mapPins ?? []) {
      const key = `${mapEntry.id}::${pin.id}`;
      let status: TimelineMapPinStatus = 'static';
      let targetTitle = '';
      let targetChronoIndex: number | null = null;
      let latestStateSummary = '';

      if (pin.targetKind && pin.targetId) {
        if (pin.targetKind === 'plot') {
          const targetPlot = sceneMap.get(pin.targetId);
          if (!targetPlot) {
            status = 'broken';
            pushIssue({
              id: `broken-pin:${key}`,
              kind: 'broken-map-pin',
              severity: 'warning',
              title: `地图「${mapEntry.title}」上的钉点「${pin.label}」指向已删除情节`,
              detail: '请重新绑定目标情节或移除该钉点。',
              targetKind: 'map',
              targetId: mapEntry.id,
            });
          } else {
            targetTitle = targetPlot.title;
            targetChronoIndex = chronoIndexMap.get(targetPlot.id) ?? 0;
            if (isLatest) {
              status = 'active';
            } else if (currentStopSceneIds.has(targetPlot.id)) {
              status = 'triggered-now';
            } else if (targetChronoIndex <= cutoffChronoIndex) {
              status = 'active';
            } else {
              status = 'upcoming';
            }
          }
        } else if (pin.targetKind === 'character') {
          const chSnap = charSnapshotById.get(pin.targetId);
          if (!chSnap) {
            status = 'broken';
            pushIssue({
              id: `broken-pin:${key}`,
              kind: 'broken-map-pin',
              severity: 'warning',
              title: `地图「${mapEntry.title}」上的钉点「${pin.label}」指向已删除角色`,
              detail: '请重新绑定目标角色或移除该钉点。',
              targetKind: 'map',
              targetId: mapEntry.id,
            });
          } else {
            targetTitle = chSnap.name;
            targetChronoIndex = chSnap.firstAppearanceIndex >= 0 ? chSnap.firstAppearanceIndex : null;
            latestStateSummary = summarizeCategories(chSnap.latestCategories);
            if (!isLatest && chSnap.stepChanges.length > 0) {
              status = 'triggered-now';
            } else if (!isLatest && !chSnap.hasAppeared) {
              status = 'upcoming';
            } else if (chSnap.totalChangesUpToCursor > 0) {
              status = 'active';
            }
          }
        } else if (pin.targetKind === 'world') {
          const wSnap = worldSnapshotById.get(pin.targetId);
          if (!wSnap) {
            status = 'broken';
            pushIssue({
              id: `broken-pin:${key}`,
              kind: 'broken-map-pin',
              severity: 'warning',
              title: `地图「${mapEntry.title}」上的钉点「${pin.label}」指向已删除词条`,
              detail: '请重新绑定目标设定词条或移除该钉点。',
              targetKind: 'map',
              targetId: mapEntry.id,
            });
          } else {
            targetTitle = wSnap.title;
            targetChronoIndex = wSnap.firstAppearanceIndex >= 0 ? wSnap.firstAppearanceIndex : null;
            latestStateSummary = summarizeCategories(wSnap.latestCategories);
            if (!isLatest && wSnap.stepChanges.length > 0) {
              status = 'triggered-now';
            } else if (!isLatest && !wSnap.hasAppeared && !wSnap.hasMap) {
              status = 'upcoming';
            } else if (wSnap.totalChangesUpToCursor > 0) {
              status = 'active';
            }
          }
        }
      }

      const snap: TimelineMapPinSnapshot = {
        key,
        mapEntryId: mapEntry.id,
        mapEntryTitle: mapEntry.title,
        pin,
        status,
        targetTitle,
        targetChronoIndex,
        latestStateSummary,
      };
      mapPins.push(snap);
      pinStateByKey.set(key, snap);
      if (status === 'triggered-now') {
        stepMapPins.push(snap);
      }
    }
  }

  return {
    cursor,
    isLatest,
    cutoffChronoIndex,
    activeActIdx,
    activeActId,
    activePlotId,
    activeLabel,
    stops,
    currentStopSceneIds,
    stepCharChanges,
    stepWorldChanges,
    stepRelationChanges,
    stepForeshadowings,
    stepMapPins,
    characters,
    worldEntries,
    foreshadowings,
    mapPins,
    issues,
    charSnapshotById,
    worldSnapshotById,
    pinStateByKey,
  };
}

export type EvolutionMatrixRowKind = 'character' | 'world' | 'foreshadowing';

export interface EvolutionMatrixCellItem {
  id: string;
  category: string;
  detail: string;
  sceneId: string;
  sceneTitle: string;
  kind?: ForeshadowingKind;
}

export interface EvolutionMatrixRow {
  rowKey: string;
  kind: EvolutionMatrixRowKind;
  entityId: string;
  title: string;
  subtitle: string;
  color: string;
  totalEvents: number;
  cellsByActId: Record<string, EvolutionMatrixCellItem[]>;
}

export interface StoryEvolutionMatrix {
  acts: { id: string; name: string; timeframe: string }[];
  rows: EvolutionMatrixRow[];
  unassignedCount: number;
}

export function buildStoryEvolutionMatrix(data: NovelData): StoryEvolutionMatrix {
  const index = getStoryAnalyticsIndex(data);
  const { sortedActs, actIdSet, chronoScenes, chronoIndexMap, sceneMap } = index;

  const acts = sortedActs.map((a) => ({
    id: a.id,
    name: a.name,
    timeframe: a.timeframe || '',
  }));

  const rowMap = new Map<string, EvolutionMatrixRow>();
  let unassignedCount = 0;

  const ensureRow = (
    rowKey: string,
    kind: EvolutionMatrixRowKind,
    entityId: string,
    title: string,
    subtitle: string,
    color: string
  ): EvolutionMatrixRow => {
    const existing = rowMap.get(rowKey);
    if (existing) return existing;
    const created: EvolutionMatrixRow = {
      rowKey,
      kind,
      entityId,
      title,
      subtitle,
      color,
      totalEvents: 0,
      cellsByActId: {},
    };
    rowMap.set(rowKey, created);
    return created;
  };

  const pushCell = (row: EvolutionMatrixRow, actId: string, item: EvolutionMatrixCellItem) => {
    if (!actId || !actIdSet.has(actId)) {
      unassignedCount += 1;
      return;
    }
    if (!row.cellsByActId[actId]) {
      row.cellsByActId[actId] = [];
    }
    row.cellsByActId[actId].push(item);
    row.totalEvents += 1;
  };

  const charById = new Map(data.characters.map((c) => [c.id, c]));
  const worldById = new Map(data.worldEntries.map((w) => [w.id, w]));

  for (const scene of chronoScenes) {
    for (const sc of scene.stateChanges ?? []) {
      const ch = charById.get(sc.characterId);
      const row = ensureRow(
        `character::${sc.characterId}`,
        'character',
        sc.characterId,
        ch?.name || '未知角色',
        ch?.faction || ch?.role || '',
        ch?.color || '#6B7280'
      );
      pushCell(row, scene.actId, {
        id: sc.id,
        category: sc.category.trim() || '状态',
        detail: sc.detail,
        sceneId: scene.id,
        sceneTitle: scene.title,
      });
    }

    for (const wsc of scene.worldStateChanges ?? []) {
      const w = worldById.get(wsc.worldId);
      const row = ensureRow(
        `world::${wsc.worldId}`,
        'world',
        wsc.worldId,
        w?.title || '未知设定',
        w?.category || '',
        '#A87124'
      );
      pushCell(row, scene.actId, {
        id: wsc.id,
        category: wsc.category.trim() || '状态',
        detail: wsc.detail,
        sceneId: scene.id,
        sceneTitle: scene.title,
      });
    }
  }

  // Character faction shifts
  for (const ch of data.characters) {
    for (const fh of ch.factionHistory ?? []) {
      const scene = fh.sceneId ? sceneMap.get(fh.sceneId) : undefined;
      const effectiveActId = fh.actId || scene?.actId || '';
      const row = ensureRow(
        `character::${ch.id}`,
        'character',
        ch.id,
        ch.name,
        ch.faction || ch.role || '',
        ch.color || '#6B7280'
      );
      pushCell(row, effectiveActId, {
        id: fh.id,
        category: '阵营',
        detail: `转入「${fh.faction}」${fh.note ? `（${fh.note}）` : ''}`,
        sceneId: scene?.id ?? '',
        sceneTitle: scene?.title ?? '',
      });
    }
  }

  for (const thread of data.foreshadowings ?? []) {
    if (thread.status === 'dropped') continue;
    const orderedMilestones = thread.milestones
      .map((m) => {
        const scene = sceneMap.get(m.sceneId);
        return scene ? { m, scene, cIdx: chronoIndexMap.get(scene.id) ?? 0 } : null;
      })
      .filter((x): x is { m: typeof thread.milestones[number]; scene: PlotCard; cIdx: number } =>
        Boolean(x)
      )
      .sort((a, b) => a.cIdx - b.cIdx);

    if (orderedMilestones.length === 0) continue;

    const row = ensureRow(
      `foreshadowing::${thread.id}`,
      'foreshadowing',
      thread.id,
      thread.title,
      thread.status === 'resolved' ? '已回收' : '在途',
      thread.color || '#B84333'
    );

    for (const { m, scene } of orderedMilestones) {
      pushCell(row, scene.actId, {
        id: m.id,
        category: m.kind,
        detail: m.note || scene.title,
        sceneId: scene.id,
        sceneTitle: scene.title,
        kind: m.kind,
      });
    }
  }

  const kindOrder: Record<EvolutionMatrixRowKind, number> = {
    character: 0,
    world: 1,
    foreshadowing: 2,
  };

  const rows = Array.from(rowMap.values())
    .filter((r) => r.totalEvents > 0)
    .sort((a, b) => {
      if (kindOrder[a.kind] !== kindOrder[b.kind]) {
        return kindOrder[a.kind] - kindOrder[b.kind];
      }
      return b.totalEvents - a.totalEvents;
    });

  return { acts, rows, unassignedCount };
}
