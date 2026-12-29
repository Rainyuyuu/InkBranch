import type {
  Chapter,
  CharacterStateChange,
  ForeshadowingMilestone,
  ForeshadowingThread,
  NovelData,
  PlotCard,
  TimelineAct,
} from '../types/novel';

export function isSceneUnassigned(scene: PlotCard, data: NovelData): boolean {
  if (!scene.actId || !scene.trackId) return true;
  const hasAct = data.acts.some((a) => a.id === scene.actId);
  const hasTrack = data.tracks.some((t) => t.id === scene.trackId);
  return !hasAct || !hasTrack;
}

export function getSortedActs(data: NovelData): TimelineAct[] {
  return [...data.acts].sort((a, b) => a.order - b.order);
}

/**
 * 按「横轴列序 -> 场景卡序 -> 纵轴行序」返回全局时间顺序的场景列表
 */
export function getChronologicalScenes(data: NovelData): PlotCard[] {
  const actOrder = new Map(getSortedActs(data).map((a, i) => [a.id, i]));
  const trackOrder = new Map(
    [...data.tracks].sort((a, b) => a.order - b.order).map((t, i) => [t.id, i])
  );
  return [...data.plotCards].sort((a, b) => {
    const ao = (actOrder.get(a.actId) ?? 999) - (actOrder.get(b.actId) ?? 999);
    if (ao !== 0) return ao;
    const co = a.order - b.order;
    if (co !== 0) return co;
    return (trackOrder.get(a.trackId) ?? 999) - (trackOrder.get(b.trackId) ?? 999);
  });
}

export function getSceneChronoIndexMap(data: NovelData): Map<string, number> {
  const list = getChronologicalScenes(data);
  return new Map(list.map((s, idx) => [s.id, idx]));
}

export interface ForeshadowingHealth {
  missingSceneIds: string[];
  hasPayoffBeforePlant: boolean;
  isUnresolved: boolean;
  warnings: string[];
  sortedMilestones: {
    milestone: ForeshadowingMilestone;
    scene: PlotCard | null;
    chronoIndex: number;
    actName: string;
  }[];
}

export function analyzeForeshadowing(
  thread: ForeshadowingThread,
  data: NovelData
): ForeshadowingHealth {
  const sceneMap = new Map(data.plotCards.map((p) => [p.id, p]));
  const actMap = new Map(data.acts.map((a) => [a.id, a.name]));
  const chronoMap = getSceneChronoIndexMap(data);

  const missingSceneIds: string[] = [];
  const enriched = thread.milestones.map((m) => {
    const scene = sceneMap.get(m.sceneId) ?? null;
    if (!scene) missingSceneIds.push(m.sceneId);
    const chronoIndex = scene ? (chronoMap.get(scene.id) ?? 9999) : 99999;
    return {
      milestone: m,
      scene,
      chronoIndex,
      actName: scene ? (actMap.get(scene.actId) ?? '') : '已删除场景',
    };
  });

  enriched.sort((a, b) => a.chronoIndex - b.chronoIndex);

  const plantIndices = enriched
    .filter((e) => e.milestone.kind === 'plant' && e.scene)
    .map((e) => e.chronoIndex);
  const payoffIndices = enriched
    .filter((e) => e.milestone.kind === 'payoff' && e.scene)
    .map((e) => e.chronoIndex);

  const earliestPlant = plantIndices.length > 0 ? Math.min(...plantIndices) : null;
  const earliestPayoff = payoffIndices.length > 0 ? Math.min(...payoffIndices) : null;

  const hasPayoffBeforePlant =
    earliestPlant !== null && earliestPayoff !== null && earliestPayoff < earliestPlant;
  const isUnresolved = thread.status === 'open' && payoffIndices.length === 0;

  const warnings: string[] = [];
  if (missingSceneIds.length > 0) {
    warnings.push(`有 ${missingSceneIds.length} 个关联场景已被删除（断头伏笔）`);
  }
  if (hasPayoffBeforePlant) {
    warnings.push('回收节点排在埋坑节点之前，请检查时间线顺序');
  }
  if (thread.status === 'open' && payoffIndices.length > 0) {
    warnings.push('已有回收节点，可标记为「已回收」');
  }
  if (thread.status === 'resolved' && payoffIndices.length === 0) {
    warnings.push('状态为已回收，但尚未绑定任何回收场景');
  }

  return {
    missingSceneIds,
    hasPayoffBeforePlant,
    isUnresolved,
    warnings,
    sortedMilestones: enriched,
  };
}

export interface CharacterTimelineStateItem {
  scene: PlotCard;
  actName: string;
  chronoIndex: number;
  change: CharacterStateChange;
}

export function getCharacterStateTimeline(
  characterId: string,
  data: NovelData
): CharacterTimelineStateItem[] {
  const actMap = new Map(data.acts.map((a) => [a.id, a.name]));
  const ordered = getChronologicalScenes(data);
  const items: CharacterTimelineStateItem[] = [];
  ordered.forEach((scene, idx) => {
    for (const change of scene.stateChanges ?? []) {
      if (change.characterId === characterId) {
        items.push({
          scene,
          actName: actMap.get(scene.actId) ?? '',
          chronoIndex: idx,
          change,
        });
      }
    }
  });
  return items;
}

export function getCharacterStateUpToScene(
  characterId: string,
  sceneId: string,
  data: NovelData
): CharacterTimelineStateItem[] {
  const chronoMap = getSceneChronoIndexMap(data);
  const limit = chronoMap.get(sceneId) ?? Infinity;
  return getCharacterStateTimeline(characterId, data).filter((item) => item.chronoIndex <= limit);
}

export interface EntityActPresence {
  actId: string;
  actName: string;
  count: number;
}

export interface EntityPresenceSummary {
  totalAppearances: number;
  perAct: EntityActPresence[];
  trailingGapActs: number; // 从最后一次出场后，连续几列未再出场
  isMissingLong: boolean;
}

export function getEntityPresenceByAct(
  kind: 'character' | 'world',
  entityId: string,
  data: NovelData
): EntityPresenceSummary {
  const acts = getSortedActs(data);
  const perAct: EntityActPresence[] = acts.map((act) => {
    const count = data.plotCards.filter((p) => {
      if (p.actId !== act.id) return false;
      return kind === 'character'
        ? p.characterIds.includes(entityId)
        : p.worldIds.includes(entityId);
    }).length;
    return { actId: act.id, actName: act.name, count };
  });

  const totalAppearances = perAct.reduce((sum, x) => sum + x.count, 0);
  let lastIdx = -1;
  perAct.forEach((p, idx) => {
    if (p.count > 0) lastIdx = idx;
  });
  const trailingGapActs = lastIdx === -1 ? 0 : perAct.length - 1 - lastIdx;
  const isMissingLong = totalAppearances > 0 && trailingGapActs >= 2;

  return {
    totalAppearances,
    perAct,
    trailingGapActs,
    isMissingLong,
  };
}

export function countManuscriptWords(text: string): number {
  if (!text) return 0;
  return text.replace(/\s+/g, '').length;
}

const FORE_KIND_TEXT: Record<string, string> = {
  plant: '埋坑',
  hint: '推进',
  payoff: '回收',
};

/**
 * 将单个场景整理为可直接粘贴进外部写作软件的干净细纲单
 */
export function formatSceneOutlineForWriting(scene: PlotCard, data: NovelData): string {
  const lines: string[] = [];
  const act = data.acts.find((a) => a.id === scene.actId);
  const track = data.tracks.find((t) => t.id === scene.trackId);
  const chapters = (data.chapters ?? []).filter((ch) => ch.sceneIds.includes(scene.id));

  lines.push(`【场景】${scene.title}`);
  const locParts = [
    act ? act.name : '待安排',
    track ? track.name : '',
    scene.timeLabel || '',
    chapters.length > 0 ? `所属章节：${chapters.map((ch) => ch.title).join(' / ')}` : '',
  ].filter(Boolean);
  if (locParts.length > 0) {
    lines.push(`位置：${locParts.join(' · ')}`);
  }

  if (scene.summary.trim()) {
    lines.push('');
    lines.push('【场景细纲】');
    lines.push(scene.summary.trim());
  }

  if (scene.beats.length > 0) {
    lines.push('');
    lines.push('【关键桥段】');
    scene.beats.forEach((b, idx) => {
      lines.push(`${idx + 1}. ${b}`);
    });
  }

  // Characters & their cumulative states BEFORE this scene
  if (scene.characterIds.length > 0) {
    const chronoMap = getSceneChronoIndexMap(data);
    const curIdx = chronoMap.get(scene.id) ?? Infinity;
    lines.push('');
    lines.push('【出场人物与本场前状态】');
    for (const cid of scene.characterIds) {
      const ch = data.characters.find((c) => c.id === cid);
      if (!ch) continue;
      const priorStates = getCharacterStateTimeline(cid, data).filter(
        (item) => item.chronoIndex < curIdx
      );
      const latestByCat = new Map<string, string>();
      for (const st of priorStates) {
        latestByCat.set(st.change.category, st.change.detail);
      }
      const stateSummary =
        latestByCat.size > 0
          ? Array.from(latestByCat.entries())
              .map(([k, v]) => `${k}：${v}`)
              .join('；')
          : '暂无前置状态变动';
      lines.push(`- ${ch.name}${ch.role ? `（${ch.role}）` : ''}：${stateSummary}`);
    }
  }

  // State changes happening IN this scene
  if ((scene.stateChanges ?? []).length > 0) {
    lines.push('');
    lines.push('【本场人物状态变动】');
    for (const sc of scene.stateChanges ?? []) {
      const ch = data.characters.find((c) => c.id === sc.characterId);
      lines.push(`- ${ch?.name || '未知角色'} [${sc.category}]：${sc.detail}`);
    }
  }

  // Foreshadowings linked to this scene
  const foreItems: string[] = [];
  for (const thread of data.foreshadowings ?? []) {
    for (const m of thread.milestones) {
      if (m.sceneId === scene.id) {
        foreItems.push(
          `- [${FORE_KIND_TEXT[m.kind] || m.kind}] ${thread.title}${m.note ? `：${m.note}` : ''}`
        );
      }
    }
  }
  if (foreItems.length > 0) {
    lines.push('');
    lines.push('【本场伏笔提醒】');
    lines.push(...foreItems);
  }

  // Linked world entries
  if (scene.worldIds.length > 0) {
    lines.push('');
    lines.push('【关联设定】');
    for (const wid of scene.worldIds) {
      const w = data.worldEntries.find((e) => e.id === wid);
      if (!w) continue;
      lines.push(`- ${w.title}${w.summary ? `：${w.summary}` : ''}`);
    }
  }

  // Author notes
  if (scene.notes.trim()) {
    lines.push('');
    lines.push('【备注】');
    lines.push(scene.notes.trim());
  }

  // Reference links
  if ((scene.links ?? []).length > 0) {
    lines.push('');
    lines.push('【参考链接】');
    for (const lk of scene.links ?? []) {
      lines.push(`- ${lk.title || lk.url}：${lk.url}${lk.note ? `（${lk.note}）` : ''}`);
    }
  }

  return lines.join('\n');
}

/**
 * 将整个章节的所有场景整理为一份开写前细纲单，方便粘贴到写作软件
 */
export function formatChapterOutlineForWriting(chapter: Chapter, data: NovelData): string {
  const lines: string[] = [];
  lines.push(`==============================`);
  lines.push(`${chapter.title}（共 ${chapter.sceneIds.length} 个场景）`);
  if (chapter.notes.trim()) {
    lines.push(`备注：${chapter.notes.trim()}`);
  }
  lines.push(`==============================`);

  const scenes = chapter.sceneIds
    .map((sid) => data.plotCards.find((p) => p.id === sid))
    .filter((p): p is PlotCard => Boolean(p));

  scenes.forEach((sc, idx) => {
    lines.push('');
    lines.push(`--- 场景 ${idx + 1} / ${scenes.length} ---`);
    lines.push(formatSceneOutlineForWriting(sc, data));
  });

  return lines.join('\n');
}
