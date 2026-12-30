import type {
  Character,
  CharacterRelation,
  FactionRelation,
  NovelData,
} from '../types/novel';
import { getStoryAnalyticsIndex } from './storyAnalytics';

export interface TimelineSnapshotCursorView {
  isLatest: boolean;
  cutoffChronoIndex: number;
  activeActIdx: number;
  activeActId: string | null;
  currentStopSceneIds: Set<string>;
}

export interface ResolvedCharacterFaction {
  faction: string;
  changedAtStep: boolean;
  totalShifts: number;
  activeNote?: string;
}

export interface ResolvedRelationState {
  visible: boolean;
  label: string;
  color: string;
  dashed: boolean;
  directed: boolean;
  stageCount: number;
  activeStageCount: number;
  changedAtStep: boolean;
  activeNote?: string;
}

interface AnchorEval {
  active: boolean;
  atStep: boolean;
  sortKey: number;
}

function evaluateAnchor(
  actId: string | undefined,
  sceneId: string | undefined,
  data: NovelData,
  snapshot: TimelineSnapshotCursorView | null | undefined,
  fallbackIndex: number
): AnchorEval {
  const index = getStoryAnalyticsIndex(data);
  const actIdxMap = new Map<string, number>();
  index.sortedActs.forEach((a, i) => actIdxMap.set(a.id, i));

  if (sceneId) {
    const cIdx = index.chronoIndexMap.get(sceneId);
    if (cIdx !== undefined) {
      if (!snapshot || snapshot.isLatest) {
        return { active: true, atStep: false, sortKey: cIdx };
      }
      return {
        active: cIdx <= snapshot.cutoffChronoIndex,
        atStep: snapshot.currentStopSceneIds.has(sceneId),
        sortKey: cIdx,
      };
    }
  }

  if (actId) {
    const aIdx = actIdxMap.get(actId);
    if (aIdx !== undefined) {
      const sortKey = aIdx * 10000 + 5000 + fallbackIndex;
      if (!snapshot || snapshot.isLatest) {
        return { active: true, atStep: false, sortKey };
      }
      return {
        active: aIdx <= snapshot.activeActIdx,
        atStep: snapshot.activeActId === actId,
        sortKey,
      };
    }
  }

  return { active: true, atStep: false, sortKey: fallbackIndex };
}

export function resolveCharacterFactionAtSnapshot(
  ch: Character,
  data: NovelData,
  snapshot?: TimelineSnapshotCursorView | null
): ResolvedCharacterFaction {
  const history = ch.factionHistory;
  if (!history || history.length === 0) {
    return {
      faction: ch.faction,
      changedAtStep: false,
      totalShifts: 0,
    };
  }

  const index = getStoryAnalyticsIndex(data);
  const evaluated = history.map((item, idx) => {
    const scene = item.sceneId ? index.sceneMap.get(item.sceneId) : undefined;
    const effectiveActId = item.actId || scene?.actId;
    const evalRes = evaluateAnchor(effectiveActId, item.sceneId, data, snapshot, idx);
    return { item, evalRes };
  });

  evaluated.sort((a, b) => a.evalRes.sortKey - b.evalRes.sortKey);

  let currentFaction = ch.faction;
  let changedAtStep = false;
  let activeNote: string | undefined;
  let activeCount = 0;

  for (const { item, evalRes } of evaluated) {
    if (!evalRes.active) continue;
    activeCount += 1;
    currentFaction = item.faction;
    if (item.note) activeNote = item.note;
    if (evalRes.atStep) changedAtStep = true;
  }

  return {
    faction: currentFaction,
    changedAtStep: snapshot && !snapshot.isLatest ? changedAtStep : false,
    totalShifts: history.length,
    ...(activeCount > 0 && activeNote ? { activeNote } : {}),
  };
}

export function resolveRelationAtSnapshot(
  rel: CharacterRelation | FactionRelation,
  data: NovelData,
  snapshot?: TimelineSnapshotCursorView | null
): ResolvedRelationState {
  const index = getStoryAnalyticsIndex(data);
  const actIdxMap = new Map<string, number>();
  index.sortedActs.forEach((a, i) => actIdxMap.set(a.id, i));

  let visible = true;
  if (rel.startActId && snapshot && !snapshot.isLatest) {
    const startIdx = actIdxMap.get(rel.startActId);
    if (startIdx !== undefined && startIdx > snapshot.activeActIdx) {
      visible = false;
    }
  }

  const stages = rel.stages ?? [];
  let label = rel.label;
  let color = rel.color || '#2B4C7E';
  let dashed = Boolean(rel.dashed);
  let activeStageCount = 0;
  let changedAtStep = false;
  let activeNote: string | undefined;

  if (stages.length > 0 && visible) {
    const evaluated = stages.map((stage, idx) => {
      const scene = stage.sceneId ? index.sceneMap.get(stage.sceneId) : undefined;
      const effectiveActId = stage.actId || scene?.actId;
      const evalRes = evaluateAnchor(effectiveActId, stage.sceneId, data, snapshot, idx);
      return { stage, evalRes };
    });

    evaluated.sort((a, b) => a.evalRes.sortKey - b.evalRes.sortKey);

    for (const { stage, evalRes } of evaluated) {
      if (!evalRes.active) continue;
      activeStageCount += 1;
      label = stage.label;
      if (stage.color) color = stage.color;
      if (stage.dashed !== undefined) dashed = stage.dashed;
      if (stage.note) activeNote = stage.note;
      if (evalRes.atStep) changedAtStep = true;
    }
  }

  return {
    visible,
    label,
    color,
    dashed,
    directed: Boolean(rel.directed),
    stageCount: stages.length,
    activeStageCount,
    changedAtStep: snapshot && !snapshot.isLatest ? changedAtStep : false,
    ...(activeNote ? { activeNote } : {}),
  };
}
