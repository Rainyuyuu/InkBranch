import type {
  Chapter,
  Character,
  CharacterStateChange,
  ForeshadowingKind,
  ForeshadowingMilestone,
  ForeshadowingStatus,
  ForeshadowingThread,
  NovelData,
  PlotCard,
  PlotStatus,
  TimelineAct,
  WorldEntry,
  WorldStateChange,
} from '../types/novel';
import { isOffscreenPlotCard, TRACK_COLORS } from './storyConstants';
import {
  buildDailyTrendSeries,
  computeWritingStreak,
  getLocalDateKey,
  type DailyTrendPoint,
  type WritingDailyLogEntry,
} from './writingMetrics';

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

export type ForeshadowingAnalysis = ForeshadowingHealth;

export interface ForeshadowingStats {
  total: number;
  open: number;
  resolved: number;
  dropped: number;
  warningCount: number;
  recoveryRate: number;
}

export interface CharacterTimelineStateItem {
  scene: PlotCard;
  actName: string;
  chronoIndex: number;
  change: CharacterStateChange;
}

export type CharacterStatePoint = CharacterTimelineStateItem;

export interface WorldTimelineStateItem {
  scene: PlotCard;
  actName: string;
  chronoIndex: number;
  change: WorldStateChange;
}

export interface EntityActPresence {
  actId: string;
  actName: string;
  count: number;
}

export type ActPresence = EntityActPresence;

export interface EntityPresenceSummary {
  totalAppearances: number;
  perAct: EntityActPresence[];
  trailingGapActs: number; // 从最后一次出场后，连续几列未再出场
  isMissingLong: boolean;
}

export interface StoryAnalyticsIndex {
  sortedActs: TimelineAct[];
  actIdSet: Set<string>;
  trackIdSet: Set<string>;
  actNameMap: Map<string, string>;
  sceneMap: Map<string, PlotCard>;
  chronoScenes: PlotCard[];
  chronoIndexMap: Map<string, number>;
  charActPresenceMap: Map<string, EntityActPresence[]>;
  worldActPresenceMap: Map<string, EntityActPresence[]>;
  charPresenceSummaryMap: Map<string, EntityPresenceSummary>;
  worldPresenceSummaryMap: Map<string, EntityPresenceSummary>;
  emptyPresenceSummary: EntityPresenceSummary;
  charAppearanceCountMap: Map<string, number>;
  worldAppearanceCountMap: Map<string, number>;
  charStateTimelineMap: Map<string, CharacterTimelineStateItem[]>;
  worldStateTimelineMap: Map<string, WorldTimelineStateItem[]>;
  foreshadowingAnalysisMap: Map<string, ForeshadowingHealth>;
  foreshadowingThreadMap: Map<string, ForeshadowingThread>;
  foreshadowingStats: ForeshadowingStats;
}

const EMPTY_STATE_TIMELINE: CharacterTimelineStateItem[] = [];
const EMPTY_WORLD_STATE_TIMELINE: WorldTimelineStateItem[] = [];
const storyAnalyticsCache = new WeakMap<NovelData, StoryAnalyticsIndex>();

function analyzeForeshadowingWithMaps(
  thread: ForeshadowingThread,
  sceneMap: Map<string, PlotCard>,
  actNameMap: Map<string, string>,
  chronoIndexMap: Map<string, number>
): ForeshadowingHealth {
  const missingSceneIds: string[] = [];
  const enriched = thread.milestones.map((m) => {
    const scene = sceneMap.get(m.sceneId) ?? null;
    if (!scene) missingSceneIds.push(m.sceneId);
    const chronoIndex = scene ? (chronoIndexMap.get(scene.id) ?? 9999) : 99999;
    return {
      milestone: m,
      scene,
      chronoIndex,
      actName: scene ? (actNameMap.get(scene.actId) ?? '') : '已删除场景',
    };
  });

  enriched.sort((a, b) => a.chronoIndex - b.chronoIndex);

  let earliestPlant: number | null = null;
  let earliestPayoff: number | null = null;
  let payoffCount = 0;

  for (const e of enriched) {
    if (!e.scene) continue;
    if (e.milestone.kind === 'plant') {
      if (earliestPlant === null || e.chronoIndex < earliestPlant) {
        earliestPlant = e.chronoIndex;
      }
    } else if (e.milestone.kind === 'payoff') {
      payoffCount += 1;
      if (earliestPayoff === null || e.chronoIndex < earliestPayoff) {
        earliestPayoff = e.chronoIndex;
      }
    }
  }

  const hasPayoffBeforePlant =
    earliestPlant !== null && earliestPayoff !== null && earliestPayoff < earliestPlant;
  const isUnresolved = thread.status === 'open' && payoffCount === 0;

  const warnings: string[] = [];
  if (missingSceneIds.length > 0) {
    warnings.push(`有 ${missingSceneIds.length} 个关联场景已被删除（断头伏笔）`);
  }
  if (hasPayoffBeforePlant) {
    warnings.push('回收节点排在埋坑节点之前，请检查时间线顺序');
  }
  if (thread.status === 'open' && payoffCount > 0) {
    warnings.push('已有回收节点，可标记为「已回收」');
  }
  if (thread.status === 'resolved' && payoffCount === 0) {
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

/**
 * 惰性预聚合整本小说的统计与时间线索引（单次 O(S log S + S) 构建，同份 NovelData 下 O(1) 复用）
 */
export function getStoryAnalyticsIndex(data: NovelData): StoryAnalyticsIndex {
  const cached = storyAnalyticsCache.get(data);
  if (cached) return cached;

  const sortedActs = [...data.acts].sort((a, b) => a.order - b.order);
  const actOrder = new Map<string, number>();
  const actNameMap = new Map<string, string>();
  const actIdSet = new Set<string>();
  sortedActs.forEach((a, i) => {
    actOrder.set(a.id, i);
    actNameMap.set(a.id, a.name);
    actIdSet.add(a.id);
  });

  const trackOrder = new Map<string, number>();
  const trackIdSet = new Set<string>();
  [...data.tracks]
    .sort((a, b) => a.order - b.order)
    .forEach((t, i) => {
      trackOrder.set(t.id, i);
      trackIdSet.add(t.id);
    });

  const chronoScenes = [...data.plotCards].sort((a, b) => {
    const ao = (actOrder.get(a.actId) ?? 999) - (actOrder.get(b.actId) ?? 999);
    if (ao !== 0) return ao;
    const co = a.order - b.order;
    if (co !== 0) return co;
    return (trackOrder.get(a.trackId) ?? 999) - (trackOrder.get(b.trackId) ?? 999);
  });

  const chronoIndexMap = new Map<string, number>();
  const sceneMap = new Map<string, PlotCard>();
  const actCount = sortedActs.length;
  const charActCounts = new Map<string, number[]>();
  const worldActCounts = new Map<string, number[]>();
  const charAppearanceCountMap = new Map<string, number>();
  const worldAppearanceCountMap = new Map<string, number>();
  const charStateTimelineMap = new Map<string, CharacterTimelineStateItem[]>();
  const worldStateTimelineMap = new Map<string, WorldTimelineStateItem[]>();

  chronoScenes.forEach((scene, idx) => {
    chronoIndexMap.set(scene.id, idx);
    sceneMap.set(scene.id, scene);

    const actIdx = actOrder.get(scene.actId);
    const actName = actNameMap.get(scene.actId) ?? '';

    if (scene.characterIds.length > 0) {
      const charIds =
        scene.characterIds.length > 1 ? new Set(scene.characterIds) : scene.characterIds;
      for (const cid of charIds) {
        charAppearanceCountMap.set(cid, (charAppearanceCountMap.get(cid) ?? 0) + 1);
        if (actIdx !== undefined) {
          let counts = charActCounts.get(cid);
          if (!counts) {
            counts = new Array<number>(actCount).fill(0);
            charActCounts.set(cid, counts);
          }
          counts[actIdx] += 1;
        }
      }
    }

    if (scene.worldIds.length > 0) {
      const worldIds = scene.worldIds.length > 1 ? new Set(scene.worldIds) : scene.worldIds;
      for (const wid of worldIds) {
        worldAppearanceCountMap.set(wid, (worldAppearanceCountMap.get(wid) ?? 0) + 1);
        if (actIdx !== undefined) {
          let counts = worldActCounts.get(wid);
          if (!counts) {
            counts = new Array<number>(actCount).fill(0);
            worldActCounts.set(wid, counts);
          }
          counts[actIdx] += 1;
        }
      }
    }

    const changes = scene.stateChanges;
    if (changes && changes.length > 0) {
      for (const change of changes) {
        let list = charStateTimelineMap.get(change.characterId);
        if (!list) {
          list = [];
          charStateTimelineMap.set(change.characterId, list);
        }
        list.push({
          scene,
          actName,
          chronoIndex: idx,
          change,
        });
      }
    }

    const wChanges = scene.worldStateChanges;
    if (wChanges && wChanges.length > 0) {
      for (const change of wChanges) {
        let list = worldStateTimelineMap.get(change.worldId);
        if (!list) {
          list = [];
          worldStateTimelineMap.set(change.worldId, list);
        }
        list.push({
          scene,
          actName,
          chronoIndex: idx,
          change,
        });
      }
    }
  });

  const buildPresenceSummary = (counts: number[] | undefined): EntityPresenceSummary => {
    let totalAppearances = 0;
    let lastIdx = -1;
    const perAct: EntityActPresence[] = sortedActs.map((act, i) => {
      const count = counts ? counts[i] : 0;
      totalAppearances += count;
      if (count > 0) lastIdx = i;
      return { actId: act.id, actName: act.name, count };
    });
    const trailingGapActs = lastIdx === -1 ? 0 : perAct.length - 1 - lastIdx;
    const isMissingLong = totalAppearances > 0 && trailingGapActs >= 2;
    return {
      totalAppearances,
      perAct,
      trailingGapActs,
      isMissingLong,
    };
  };

  const emptyPresenceSummary = buildPresenceSummary(undefined);
  const charActPresenceMap = new Map<string, EntityActPresence[]>();
  const charPresenceSummaryMap = new Map<string, EntityPresenceSummary>();
  for (const ch of data.characters) {
    const counts = charActCounts.get(ch.id);
    const summary = counts ? buildPresenceSummary(counts) : emptyPresenceSummary;
    charActPresenceMap.set(ch.id, summary.perAct);
    charPresenceSummaryMap.set(ch.id, summary);
  }
  for (const [cid, counts] of charActCounts) {
    if (!charPresenceSummaryMap.has(cid)) {
      const summary = buildPresenceSummary(counts);
      charActPresenceMap.set(cid, summary.perAct);
      charPresenceSummaryMap.set(cid, summary);
    }
  }

  const worldActPresenceMap = new Map<string, EntityActPresence[]>();
  const worldPresenceSummaryMap = new Map<string, EntityPresenceSummary>();
  for (const w of data.worldEntries) {
    const counts = worldActCounts.get(w.id);
    const summary = counts ? buildPresenceSummary(counts) : emptyPresenceSummary;
    worldActPresenceMap.set(w.id, summary.perAct);
    worldPresenceSummaryMap.set(w.id, summary);
  }
  for (const [wid, counts] of worldActCounts) {
    if (!worldPresenceSummaryMap.has(wid)) {
      const summary = buildPresenceSummary(counts);
      worldActPresenceMap.set(wid, summary.perAct);
      worldPresenceSummaryMap.set(wid, summary);
    }
  }

  const foreshadowingAnalysisMap = new Map<string, ForeshadowingHealth>();
  const foreshadowingThreadMap = new Map<string, ForeshadowingThread>();
  const threads = data.foreshadowings ?? [];
  let open = 0;
  let resolved = 0;
  let dropped = 0;
  let warningCount = 0;

  for (const thread of threads) {
    const health = analyzeForeshadowingWithMaps(thread, sceneMap, actNameMap, chronoIndexMap);
    foreshadowingAnalysisMap.set(thread.id, health);
    foreshadowingThreadMap.set(thread.id, thread);
    if (thread.status === 'open') open += 1;
    else if (thread.status === 'resolved') resolved += 1;
    else if (thread.status === 'dropped') dropped += 1;
    if (health.warnings.length > 0) warningCount += 1;
  }

  const total = threads.length;
  const activeTotal = total - dropped;
  const recoveryRate = activeTotal > 0 ? Math.round((resolved / activeTotal) * 100) : 0;
  const foreshadowingStats: ForeshadowingStats = {
    total,
    open,
    resolved,
    dropped,
    warningCount,
    recoveryRate,
  };

  const index: StoryAnalyticsIndex = {
    sortedActs,
    actIdSet,
    trackIdSet,
    actNameMap,
    sceneMap,
    chronoScenes,
    chronoIndexMap,
    charActPresenceMap,
    worldActPresenceMap,
    charPresenceSummaryMap,
    worldPresenceSummaryMap,
    emptyPresenceSummary,
    charAppearanceCountMap,
    worldAppearanceCountMap,
    charStateTimelineMap,
    worldStateTimelineMap,
    foreshadowingAnalysisMap,
    foreshadowingThreadMap,
    foreshadowingStats,
  };

  storyAnalyticsCache.set(data, index);
  return index;
}

export function isSceneUnassigned(scene: PlotCard, data: NovelData): boolean {
  if (!scene.actId || !scene.trackId) return true;
  const { actIdSet, trackIdSet } = getStoryAnalyticsIndex(data);
  return !actIdSet.has(scene.actId) || !trackIdSet.has(scene.trackId);
}

export function getSortedActs(data: NovelData): TimelineAct[] {
  return getStoryAnalyticsIndex(data).sortedActs;
}

/**
 * 按「横轴列序 -> 场景卡序 -> 纵轴行序」返回全局时间顺序的场景列表
 */
export function getChronologicalScenes(data: NovelData): PlotCard[] {
  return getStoryAnalyticsIndex(data).chronoScenes;
}

export function getSceneChronoIndexMap(data: NovelData): Map<string, number> {
  return getStoryAnalyticsIndex(data).chronoIndexMap;
}

export function analyzeForeshadowing(
  thread: ForeshadowingThread,
  data: NovelData
): ForeshadowingHealth {
  const index = getStoryAnalyticsIndex(data);
  if (index.foreshadowingThreadMap.get(thread.id) === thread) {
    const cached = index.foreshadowingAnalysisMap.get(thread.id);
    if (cached) return cached;
  }
  return analyzeForeshadowingWithMaps(
    thread,
    index.sceneMap,
    index.actNameMap,
    index.chronoIndexMap
  );
}

export function computeForeshadowingStats(data: NovelData): ForeshadowingStats {
  return getStoryAnalyticsIndex(data).foreshadowingStats;
}

export function getCharacterStateTimeline(
  characterId: string,
  data: NovelData
): CharacterTimelineStateItem[] {
  return getStoryAnalyticsIndex(data).charStateTimelineMap.get(characterId) ?? EMPTY_STATE_TIMELINE;
}

export function getCharacterStateUpToScene(
  characterId: string,
  sceneId: string,
  data: NovelData
): CharacterTimelineStateItem[] {
  if (!sceneId) return EMPTY_STATE_TIMELINE;
  const index = getStoryAnalyticsIndex(data);
  const limit = index.chronoIndexMap.get(sceneId);
  if (limit === undefined) return EMPTY_STATE_TIMELINE;
  const timeline = index.charStateTimelineMap.get(characterId);
  if (!timeline || timeline.length === 0) return EMPTY_STATE_TIMELINE;
  return timeline.filter((item) => item.chronoIndex <= limit);
}

export function getWorldStateTimeline(
  worldId: string,
  data: NovelData
): WorldTimelineStateItem[] {
  return getStoryAnalyticsIndex(data).worldStateTimelineMap.get(worldId) ?? EMPTY_WORLD_STATE_TIMELINE;
}

export function getWorldStateUpToScene(
  worldId: string,
  sceneId: string,
  data: NovelData
): WorldTimelineStateItem[] {
  if (!sceneId) return EMPTY_WORLD_STATE_TIMELINE;
  const index = getStoryAnalyticsIndex(data);
  const limit = index.chronoIndexMap.get(sceneId);
  if (limit === undefined) return EMPTY_WORLD_STATE_TIMELINE;
  const timeline = index.worldStateTimelineMap.get(worldId);
  if (!timeline || timeline.length === 0) return EMPTY_WORLD_STATE_TIMELINE;
  return timeline.filter((item) => item.chronoIndex <= limit);
}

export function getEntityPresenceByAct(
  kind: 'character' | 'world',
  entityId: string,
  data: NovelData
): EntityPresenceSummary {
  const index = getStoryAnalyticsIndex(data);
  const map = kind === 'character' ? index.charPresenceSummaryMap : index.worldPresenceSummaryMap;
  return map.get(entityId) ?? index.emptyPresenceSummary;
}

export type WordCountMode = 'webnovel' | 'no-punctuation';

export interface ManuscriptWordStats {
  total: number;
  withoutPunctuation: number;
  cjk: number;
  punctuation: number;
  englishWords: number;
  numberGroups: number;
  nonWhitespaceChars: number;
}

const ZERO_WIDTH_CONTROL_RE = /[\u200B-\u200D\u2060\uFEFF\u00AD]/g;

/**
 * 剥离 Markdown / Obsidian 语法外壳与不可见控制字符，仅保留读者可见正文，
 * 用于对齐起点/番茄/晋江等主流网文后台的字数统计口径。
 */
export function stripMarkdownForWordCount(text: string): string {
  if (!text) return '';

  let s = text.replace(/\r\n?/g, '\n');
  s = s.replace(ZERO_WIDTH_CONTROL_RE, '');

  // 1. HTML 注释与 Obsidian 私有注释
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/%%[\s\S]*?%%/g, '');

  // 2. 代码块围栏行（``` / ~~~）
  s = s.replace(/^[ \t]*(?:`{3,}|~{3,})[^\n]*$/gm, '');

  // 3. Obsidian 嵌入与 Markdown 图片（必须在双链与普通链接还原前处理）
  s = s.replace(/!\[\[[^\]]*\]\]/g, '');
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, '');

  // 4. 还原 Obsidian 双链与 Markdown 链接为显示文本
  s = s.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2');
  s = s.replace(/\[\[([^\]]+)\]\]/g, '$1');
  s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');

  // 5. 移除独占一行的 ASCII 分割线（--- / *** / ___），不影响中文破折号 ——
  s = s.replace(/^[ \t]*(?:[-*_][ \t]*){3,}$/gm, '');

  // 6. 移除行首引用、列表项与复选框、标题前缀
  s = s.replace(/^[ \t]*(?:>[ \t]?)+/gm, '');
  s = s.replace(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+\[[ xX]\][ \t]+/gm, '');
  s = s.replace(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/gm, '');
  s = s.replace(/^[ \t]*#{1,6}(?:[ \t]+|$)/gm, '');

  // 7. 剥离行内成对格式标记（` / ** / __ / ~~ / == / *）
  s = s.replace(/``([^`\n]+)``/g, '$1');
  s = s.replace(/`([^`\n]+)`/g, '$1');
  s = s.replace(/\*\*([^\n]+?)\*\*/g, '$1');
  s = s.replace(/__([^\n]+?)__/g, '$1');
  s = s.replace(/~~([^\n]+?)~~/g, '$1');
  s = s.replace(/==([^\n]+?)==/g, '$1');
  s = s.replace(/\*([^\s*\n](?:[^\n]*?[^\s*\n])?)\*/g, '$1');

  return s.replace(ZERO_WIDTH_CONTROL_RE, '');
}

const MANUSCRIPT_TOKEN_RE =
  /([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}])|(\p{Script=Latin}+(?:['’-][\p{Script=Latin}\p{Nd}]+|\p{Nd}[\p{Script=Latin}\p{Nd}]*)*)|([0-9\uFF10-\uFF19]+(?:[.,][0-9\uFF10-\uFF19]+)*)|(\S)/gu;

/**
 * 按网文标准统计正文构成：
 * - 组 1：CJK 汉字/假名/谚文（按单 Unicode 码点计 1 字，兼容扩展 B 等非 BMP 生僻字）
 * - 组 2：英文/拉丁单词（如 Hello / don't / S-rank 计 1 词）
 * - 组 3：连续数字串（含全角数字及小数点/千分位，如 2026 / 3.14 / 1,000 计 1 串）
 * - 组 4：其他非空白单码点（中英文标点与符号，…… 计 2、—— 计 2、“林深” 计 4）
 */
export function analyzeManuscriptWords(text: string): ManuscriptWordStats {
  const cleaned = stripMarkdownForWordCount(text);
  if (!cleaned) {
    return {
      total: 0,
      withoutPunctuation: 0,
      cjk: 0,
      punctuation: 0,
      englishWords: 0,
      numberGroups: 0,
      nonWhitespaceChars: 0,
    };
  }

  let cjk = 0;
  let englishWords = 0;
  let numberGroups = 0;
  let punctuation = 0;
  let nonWhitespaceChars = 0;

  MANUSCRIPT_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = MANUSCRIPT_TOKEN_RE.exec(cleaned)) !== null) {
    if (match[1] !== undefined) {
      cjk += 1;
      nonWhitespaceChars += 1;
    } else if (match[2] !== undefined) {
      englishWords += 1;
      nonWhitespaceChars += Array.from(match[2]).length;
    } else if (match[3] !== undefined) {
      numberGroups += 1;
      nonWhitespaceChars += Array.from(match[3]).length;
    } else if (match[4] !== undefined) {
      punctuation += 1;
      nonWhitespaceChars += 1;
    }
  }

  const withoutPunctuation = cjk + englishWords + numberGroups;
  const total = withoutPunctuation + punctuation;

  return {
    total,
    withoutPunctuation,
    cjk,
    punctuation,
    englishWords,
    numberGroups,
    nonWhitespaceChars,
  };
}

export function countManuscriptWords(
  text: string,
  mode: WordCountMode = 'webnovel'
): number {
  const stats = analyzeManuscriptWords(text);
  return mode === 'no-punctuation' ? stats.withoutPunctuation : stats.total;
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
  const kindLabel = isOffscreenPlotCard(scene) ? '幕后暗线' : '场景';

  lines.push(`【${kindLabel}】${scene.title}`);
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
    const curIdx = chronoMap.get(scene.id);
    lines.push('');
    lines.push('【出场人物与本场前状态】');
    for (const cid of scene.characterIds) {
      const ch = data.characters.find((c) => c.id === cid);
      if (!ch) continue;
      const priorStates =
        curIdx === undefined
          ? EMPTY_STATE_TIMELINE
          : getCharacterStateTimeline(cid, data).filter(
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

  // Linked world entries (with pre-scene state summary)
  if (scene.worldIds.length > 0) {
    const chronoMap = getSceneChronoIndexMap(data);
    const curIdx = chronoMap.get(scene.id);
    lines.push('');
    lines.push('【关联设定】');
    for (const wid of scene.worldIds) {
      const w = data.worldEntries.find((e) => e.id === wid);
      if (!w) continue;
      const priorStates =
        curIdx === undefined
          ? EMPTY_WORLD_STATE_TIMELINE
          : getWorldStateTimeline(wid, data).filter((item) => item.chronoIndex < curIdx);
      const latestByCat = new Map<string, string>();
      for (const st of priorStates) {
        latestByCat.set(st.change.category, st.change.detail);
      }
      const stateNote =
        latestByCat.size > 0
          ? `（当前状态：${Array.from(latestByCat.entries())
              .map(([k, v]) => `${k}：${v}`)
              .join('；')}）`
          : '';
      lines.push(`- ${w.title}${w.summary ? `：${w.summary}` : ''}${stateNote}`);
    }
  }

  // World state changes happening IN this scene
  if ((scene.worldStateChanges ?? []).length > 0) {
    lines.push('');
    lines.push('【本场设定状态变动】');
    for (const wsc of scene.worldStateChanges ?? []) {
      const w = data.worldEntries.find((e) => e.id === wsc.worldId);
      lines.push(`- ${w?.title || '未知设定'} [${wsc.category}]：${wsc.detail}`);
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
  const scenes = chapter.sceneIds
    .map((sid) => data.plotCards.find((p) => p.id === sid))
    .filter((p): p is PlotCard => Boolean(p));

  const lines: string[] = [];
  lines.push(`==============================`);
  lines.push(`${chapter.title}（共 ${scenes.length} 个场景）`);
  if (chapter.notes.trim()) {
    lines.push(`本章备注：${chapter.notes.trim()}`);
  }
  if (chapter.hook?.trim()) {
    lines.push(`补充备注：${chapter.hook.trim()}`);
  }
  lines.push(`==============================`);

  scenes.forEach((sc, idx) => {
    lines.push('');
    lines.push(`--- 场景 ${idx + 1} / ${scenes.length} ---`);
    lines.push(formatSceneOutlineForWriting(sc, data));

    const directive = chapter.sceneDirectives?.[sc.id];
    if (directive?.note?.trim()) {
      lines.push('');
      lines.push('【本章备注】');
      lines.push(directive.note.trim());
    }
    if (directive?.transitionOut?.trim()) {
      lines.push('');
      lines.push('【场间转场】');
      lines.push(directive.transitionOut.trim());
    }
  });

  if (chapter.draft?.trim()) {
    lines.push('');
    lines.push(`==============================`);
    lines.push('【关键台词 / 片段摘录】');
    lines.push(chapter.draft.trim());
  }

  return lines.join('\n');
}

/**
 * 解析章节归属卷 ID：
 * 1. 若 chapter.actId 存在且在 data.acts 中有效，直接返回；
 * 2. 否则遍历 chapter.sceneIds 对应场景的 actId 统计频次（仅计存在于 data.acts 的卷），
 *    返回占比最高的卷（并列时取首个出现的场景卷）；
 * 3. 若该章无场景或未归卷，返回 null（UI 归入「未分卷」）。
 */
export function resolveChapterActId(chapter: Chapter, data: NovelData): string | null {
  const index = getStoryAnalyticsIndex(data);
  if (chapter.actId && index.actIdSet.has(chapter.actId)) {
    return chapter.actId;
  }

  const counts = new Map<string, number>();
  for (const sid of chapter.sceneIds) {
    const scene = index.sceneMap.get(sid);
    if (!scene || !scene.actId || !index.actIdSet.has(scene.actId)) continue;
    counts.set(scene.actId, (counts.get(scene.actId) ?? 0) + 1);
  }

  let bestActId: string | null = null;
  let bestCount = 0;
  for (const [actId, count] of counts.entries()) {
    if (count > bestCount) {
      bestActId = actId;
      bestCount = count;
    }
  }
  return bestActId;
}

export interface ChapterContinuityStateHistoryEntry {
  changeId: string;
  sceneId: string;
  sceneTitle: string;
  chapterId: string;
  chapterTitle: string;
  detail: string;
}

export interface ChapterContinuityCharacterCategoryState {
  category: string;
  latestDetail: string;
  latestSceneId: string;
  latestSceneTitle: string;
  latestChapterId: string;
  latestChapterTitle: string;
  historyCount: number;
  history: ChapterContinuityStateHistoryEntry[];
}

export interface ChapterContinuityCharacterState {
  characterId: string;
  characterName: string;
  characterColor: string;
  characterRole: string;
  inCurrentChapter: boolean;
  inNextChapter: boolean;
  categories: ChapterContinuityCharacterCategoryState[];
}

export interface ChapterContinuityOpenForeshadowing {
  threadId: string;
  threadTitle: string;
  threadColor: string;
  threadStatus: ForeshadowingStatus;
  summary: string;
  plantedChapterId: string;
  plantedChapterTitle: string;
  plantedSceneId: string;
  plantedSceneTitle: string;
  chaptersElapsed: number;
  latestKind: 'plant' | 'hint';
  latestNote: string;
  latestChapterTitle: string;
}

export interface ChapterContinuityStateChangeItem {
  changeId: string;
  sceneId: string;
  sceneTitle: string;
  characterId: string;
  characterName: string;
  characterColor: string;
  category: string;
  detail: string;
}

export interface ChapterContinuityForeshadowingMilestone {
  milestoneId: string;
  threadId: string;
  threadTitle: string;
  threadColor: string;
  threadStatus: ForeshadowingStatus;
  kind: ForeshadowingKind;
  sceneId: string;
  sceneTitle: string;
  note: string;
}

export interface ChapterContinuityBeatProgress {
  checked: number;
  total: number;
  percent: number;
}

export interface ChapterContinuityNextSceneSummary {
  id: string;
  title: string;
  timeLabel: string;
  summary: string;
  firstBeat: string;
  beatCount: number;
  characterIds: string[];
}

export interface ChapterContinuityUpcomingStateChange extends ChapterContinuityStateChangeItem {
  isCurrentChapterChar: boolean;
}

export interface ChapterContinuityCharacterMovement {
  characterId: string;
  characterName: string;
  characterColor: string;
  characterRole: string;
  kind: 'debut' | 'return';
  gapChapters?: number;
  lastSeenChapterTitle?: string;
}

export interface ChapterContinuityWorldState {
  worldId: string;
  worldTitle: string;
  worldCategory: string;
  inCurrentChapter: boolean;
  inNextChapter: boolean;
  categories: ChapterContinuityCharacterCategoryState[];
}

export interface ChapterContinuityWorldStateChangeItem {
  changeId: string;
  sceneId: string;
  sceneTitle: string;
  worldId: string;
  worldTitle: string;
  worldCategory: string;
  category: string;
  detail: string;
}

export interface ChapterContinuityUpcomingWorldStateChange
  extends ChapterContinuityWorldStateChangeItem {
  isCurrentChapterWorld: boolean;
}

export interface ChapterContinuityBefore {
  characterStates: ChapterContinuityCharacterState[];
  worldStates: ChapterContinuityWorldState[];
  openForeshadowings: ChapterContinuityOpenForeshadowing[];
}

export interface ChapterContinuityCurrent {
  stateChanges: ChapterContinuityStateChangeItem[];
  worldStateChanges: ChapterContinuityWorldStateChangeItem[];
  foreshadowingMilestones: ChapterContinuityForeshadowingMilestone[];
  beatProgress: ChapterContinuityBeatProgress;
  appearingCharacterIds: string[];
}

export interface ChapterContinuityNext {
  chapterId: string;
  chapterTitle: string;
  notes: string;
  hook: string;
  transitionOut: string;
  scenes: ChapterContinuityNextSceneSummary[];
  upcomingStateChanges: ChapterContinuityUpcomingStateChange[];
  upcomingWorldStateChanges: ChapterContinuityUpcomingWorldStateChange[];
  upcomingForeshadowings: ChapterContinuityForeshadowingMilestone[];
  characterMovements: ChapterContinuityCharacterMovement[];
}

export interface ChapterContinuityAnalysis {
  chapterId: string;
  chapterIndex: number;
  totalChapters: number;
  prevSceneIds: string[];
  currentSceneIds: string[];
  nextSceneIds: string[];
  before: ChapterContinuityBefore;
  current: ChapterContinuityCurrent;
  next: ChapterContinuityNext | null;
}

const UPCOMING_FORE_PRIORITY: Record<ForeshadowingKind, number> = {
  payoff: 0,
  hint: 1,
  plant: 2,
};

function dedupeExistingSceneIds(sceneIds: string[], sceneMap: Map<string, PlotCard>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const sid of sceneIds) {
    if (seen.has(sid) || !sceneMap.has(sid)) continue;
    seen.add(sid);
    out.push(sid);
  }
  return out;
}

/**
 * 三段式章节连续性与下一阶段前瞻引擎：
 * - before：进入本章前的人物状态累积归并 & 在途未回收伏笔（严格不剧透本章及之后）
 * - current：本章内的人物状态变动、命中伏笔、桥段打勾进度、出场人物
 * - next：下一章前瞻（章节备注/钩子/场间转场、场景摘要、人物状态变动、伏笔节点、角色新登场/回归）
 */
export function analyzeChapterContinuity(
  chapterId: string,
  data: NovelData
): ChapterContinuityAnalysis | null {
  const sortedChapters = [...(data.chapters ?? [])].sort((a, b) => a.order - b.order);
  const idx = sortedChapters.findIndex((ch) => ch.id === chapterId);
  if (idx === -1) return null;

  const index = getStoryAnalyticsIndex(data);
  const { sceneMap } = index;

  const charMap = new Map<string, Character>();
  for (const ch of data.characters) {
    charMap.set(ch.id, ch);
  }
  const getCharMeta = (cid: string) => {
    const ch = charMap.get(cid);
    return {
      name: ch?.name || '未知角色',
      color: ch?.color || '#94a3b8',
      role: ch?.role || '',
    };
  };

  const worldMap = new Map<string, WorldEntry>();
  for (const w of data.worldEntries) {
    worldMap.set(w.id, w);
  }
  const getWorldMeta = (wid: string) => {
    const w = worldMap.get(wid);
    return {
      title: w?.title || '未知设定',
      category: w?.category?.trim() || '',
    };
  };

  const prevChapters = sortedChapters.slice(0, idx);
  const currentChapter = sortedChapters[idx];
  const nextChapter = sortedChapters[idx + 1] ?? null;

  // 构建 sceneFirstChapterIdxMap：记录每个场景最早出现在哪一章
  const sceneFirstChapterIdxMap = new Map<string, number>();
  sortedChapters.forEach((ch, cIdx) => {
    for (const sid of ch.sceneIds) {
      if (!sceneFirstChapterIdxMap.has(sid)) {
        sceneFirstChapterIdxMap.set(sid, cIdx);
      }
    }
  });

  // 收集三阶段去重有序场景 ID
  const prevSceneIds: string[] = [];
  const prevSceneIdSet = new Set<string>();
  const prevSceneOrderMap = new Map<string, number>();
  const prevSceneChapterMap = new Map<string, Chapter>();
  for (const ch of prevChapters) {
    for (const sid of ch.sceneIds) {
      if (prevSceneIdSet.has(sid) || !sceneMap.has(sid)) continue;
      prevSceneIdSet.add(sid);
      prevSceneOrderMap.set(sid, prevSceneIds.length);
      prevSceneChapterMap.set(sid, ch);
      prevSceneIds.push(sid);
    }
  }

  const currentSceneIds = dedupeExistingSceneIds(currentChapter.sceneIds, sceneMap);
  const currentSceneIdSet = new Set<string>(currentSceneIds);
  const currentSceneOrderMap = new Map<string, number>();
  currentSceneIds.forEach((sid, i) => currentSceneOrderMap.set(sid, i));

  const nextSceneIds = nextChapter ? dedupeExistingSceneIds(nextChapter.sceneIds, sceneMap) : [];
  const nextSceneIdSet = new Set<string>(nextSceneIds);
  const nextSceneOrderMap = new Map<string, number>();
  nextSceneIds.forEach((sid, i) => nextSceneOrderMap.set(sid, i));

  // 本章 & 下一章出场人物与关联设定集合
  const currentAppearingIds: string[] = [];
  const currentAppearingSet = new Set<string>();
  const currentInvolvedCharSet = new Set<string>();
  const currentWorldOrderMap = new Map<string, number>();
  const currentInvolvedWorldSet = new Set<string>();
  for (const sid of currentSceneIds) {
    const scene = sceneMap.get(sid);
    if (!scene) continue;
    for (const cid of scene.characterIds) {
      if (!currentAppearingSet.has(cid)) {
        currentAppearingSet.add(cid);
        currentAppearingIds.push(cid);
      }
      currentInvolvedCharSet.add(cid);
    }
    for (const sc of scene.stateChanges ?? []) {
      currentInvolvedCharSet.add(sc.characterId);
    }
    for (const wid of scene.worldIds) {
      if (!currentWorldOrderMap.has(wid)) {
        currentWorldOrderMap.set(wid, currentWorldOrderMap.size);
      }
      currentInvolvedWorldSet.add(wid);
    }
    for (const wsc of scene.worldStateChanges ?? []) {
      currentInvolvedWorldSet.add(wsc.worldId);
    }
  }

  const nextAppearingIds: string[] = [];
  const nextAppearingSet = new Set<string>();
  const nextInvolvedCharSet = new Set<string>();
  const nextWorldOrderMap = new Map<string, number>();
  const nextInvolvedWorldSet = new Set<string>();
  for (const sid of nextSceneIds) {
    const scene = sceneMap.get(sid);
    if (!scene) continue;
    for (const cid of scene.characterIds) {
      if (!nextAppearingSet.has(cid)) {
        nextAppearingSet.add(cid);
        nextAppearingIds.push(cid);
      }
      nextInvolvedCharSet.add(cid);
    }
    for (const sc of scene.stateChanges ?? []) {
      nextInvolvedCharSet.add(sc.characterId);
    }
    for (const wid of scene.worldIds) {
      if (!nextWorldOrderMap.has(wid)) {
        nextWorldOrderMap.set(wid, nextWorldOrderMap.size);
      }
      nextInvolvedWorldSet.add(wid);
    }
    for (const wsc of scene.worldStateChanges ?? []) {
      nextInvolvedWorldSet.add(wsc.worldId);
    }
  }

  // ========== 1. 进入本章前（before）==========
  const charCatHistoryMap = new Map<string, Map<string, ChapterContinuityStateHistoryEntry[]>>();
  const worldCatHistoryMap = new Map<string, Map<string, ChapterContinuityStateHistoryEntry[]>>();
  for (const sid of prevSceneIds) {
    const scene = sceneMap.get(sid);
    if (!scene) continue;
    const ch = prevSceneChapterMap.get(sid);
    if (scene.stateChanges && scene.stateChanges.length > 0) {
      for (const sc of scene.stateChanges) {
        const cat = sc.category.trim() || '状态';
        let catMap = charCatHistoryMap.get(sc.characterId);
        if (!catMap) {
          catMap = new Map<string, ChapterContinuityStateHistoryEntry[]>();
          charCatHistoryMap.set(sc.characterId, catMap);
        }
        let hist = catMap.get(cat);
        if (!hist) {
          hist = [];
          catMap.set(cat, hist);
        }
        hist.push({
          changeId: sc.id,
          sceneId: scene.id,
          sceneTitle: scene.title,
          chapterId: ch?.id ?? '',
          chapterTitle: ch?.title ?? '',
          detail: sc.detail,
        });
      }
    }
    if (scene.worldStateChanges && scene.worldStateChanges.length > 0) {
      for (const wsc of scene.worldStateChanges) {
        const cat = wsc.category.trim() || '状态';
        let catMap = worldCatHistoryMap.get(wsc.worldId);
        if (!catMap) {
          catMap = new Map<string, ChapterContinuityStateHistoryEntry[]>();
          worldCatHistoryMap.set(wsc.worldId, catMap);
        }
        let hist = catMap.get(cat);
        if (!hist) {
          hist = [];
          catMap.set(cat, hist);
        }
        hist.push({
          changeId: wsc.id,
          sceneId: scene.id,
          sceneTitle: scene.title,
          chapterId: ch?.id ?? '',
          chapterTitle: ch?.title ?? '',
          detail: wsc.detail,
        });
      }
    }
  }

  const currentCharOrderMap = new Map<string, number>();
  currentAppearingIds.forEach((cid, i) => currentCharOrderMap.set(cid, i));
  const nextCharOrderMap = new Map<string, number>();
  nextAppearingIds.forEach((cid, i) => nextCharOrderMap.set(cid, i));

  const beforeCharacterStates: ChapterContinuityCharacterState[] = [];
  for (const [cid, catMap] of charCatHistoryMap.entries()) {
    const meta = getCharMeta(cid);
    const categories: ChapterContinuityCharacterCategoryState[] = [];
    for (const [category, history] of catMap.entries()) {
      const latest = history[history.length - 1];
      categories.push({
        category,
        latestDetail: latest.detail,
        latestSceneId: latest.sceneId,
        latestSceneTitle: latest.sceneTitle,
        latestChapterId: latest.chapterId,
        latestChapterTitle: latest.chapterTitle,
        historyCount: history.length,
        history,
      });
    }
    beforeCharacterStates.push({
      characterId: cid,
      characterName: meta.name,
      characterColor: meta.color,
      characterRole: meta.role,
      inCurrentChapter: currentInvolvedCharSet.has(cid),
      inNextChapter: nextInvolvedCharSet.has(cid),
      categories,
    });
  }

  beforeCharacterStates.sort((a, b) => {
    const rankA = a.inCurrentChapter ? 0 : a.inNextChapter ? 1 : 2;
    const rankB = b.inCurrentChapter ? 0 : b.inNextChapter ? 1 : 2;
    if (rankA !== rankB) return rankA - rankB;
    if (rankA === 0) {
      return (
        (currentCharOrderMap.get(a.characterId) ?? 9999) -
        (currentCharOrderMap.get(b.characterId) ?? 9999)
      );
    }
    if (rankA === 1) {
      return (
        (nextCharOrderMap.get(a.characterId) ?? 9999) -
        (nextCharOrderMap.get(b.characterId) ?? 9999)
      );
    }
    return 0;
  });

  const beforeWorldStates: ChapterContinuityWorldState[] = [];
  for (const [wid, catMap] of worldCatHistoryMap.entries()) {
    const meta = getWorldMeta(wid);
    const categories: ChapterContinuityCharacterCategoryState[] = [];
    for (const [category, history] of catMap.entries()) {
      const latest = history[history.length - 1];
      categories.push({
        category,
        latestDetail: latest.detail,
        latestSceneId: latest.sceneId,
        latestSceneTitle: latest.sceneTitle,
        latestChapterId: latest.chapterId,
        latestChapterTitle: latest.chapterTitle,
        historyCount: history.length,
        history,
      });
    }
    beforeWorldStates.push({
      worldId: wid,
      worldTitle: meta.title,
      worldCategory: meta.category,
      inCurrentChapter: currentInvolvedWorldSet.has(wid),
      inNextChapter: nextInvolvedWorldSet.has(wid),
      categories,
    });
  }

  beforeWorldStates.sort((a, b) => {
    const rankA = a.inCurrentChapter ? 0 : a.inNextChapter ? 1 : 2;
    const rankB = b.inCurrentChapter ? 0 : b.inNextChapter ? 1 : 2;
    if (rankA !== rankB) return rankA - rankB;
    if (rankA === 0) {
      return (
        (currentWorldOrderMap.get(a.worldId) ?? 9999) -
        (currentWorldOrderMap.get(b.worldId) ?? 9999)
      );
    }
    if (rankA === 1) {
      return (
        (nextWorldOrderMap.get(a.worldId) ?? 9999) -
        (nextWorldOrderMap.get(b.worldId) ?? 9999)
      );
    }
    return 0;
  });

  // 在途未回收伏笔
  const openForeshadowings: ChapterContinuityOpenForeshadowing[] = [];
  for (const thread of data.foreshadowings ?? []) {
    if (thread.status === 'dropped') continue;

    let hasAnyPayoffMilestone = false;
    let paidOffInPrevOrCurrent = false;
    const prevActiveMilestones: {
      milestone: ForeshadowingMilestone;
      order: number;
      chapterIdx: number;
    }[] = [];

    for (const m of thread.milestones) {
      if (m.kind === 'payoff') {
        hasAnyPayoffMilestone = true;
        if (prevSceneIdSet.has(m.sceneId) || currentSceneIdSet.has(m.sceneId)) {
          paidOffInPrevOrCurrent = true;
        }
      } else if (
        (m.kind === 'plant' || m.kind === 'hint') &&
        prevSceneIdSet.has(m.sceneId)
      ) {
        const cIdx = sceneFirstChapterIdxMap.get(m.sceneId);
        if (cIdx !== undefined && cIdx < idx) {
          prevActiveMilestones.push({
            milestone: m,
            order: prevSceneOrderMap.get(m.sceneId) ?? 99999,
            chapterIdx: cIdx,
          });
        }
      }
    }

    if (prevActiveMilestones.length === 0) continue;
    if (paidOffInPrevOrCurrent) continue;
    // 若作者已标 resolved 且全书未绑定任何 payoff 节点，则视为已回收完毕，不计为在途未回收
    if (thread.status === 'resolved' && !hasAnyPayoffMilestone) continue;

    prevActiveMilestones.sort((a, b) => a.order - b.order);
    const earliestPlant =
      prevActiveMilestones.find((item) => item.milestone.kind === 'plant') ??
      prevActiveMilestones[0];
    const latestPrev = prevActiveMilestones[prevActiveMilestones.length - 1];

    const plantedChapter = sortedChapters[earliestPlant.chapterIdx];
    const plantedScene = sceneMap.get(earliestPlant.milestone.sceneId);
    const latestChapter = sortedChapters[latestPrev.chapterIdx];

    openForeshadowings.push({
      threadId: thread.id,
      threadTitle: thread.title,
      threadColor: thread.color,
      threadStatus: thread.status,
      summary: thread.summary,
      plantedChapterId: plantedChapter?.id ?? '',
      plantedChapterTitle: plantedChapter?.title ?? '',
      plantedSceneId: earliestPlant.milestone.sceneId,
      plantedSceneTitle: plantedScene?.title ?? '',
      chaptersElapsed: Math.max(0, idx - earliestPlant.chapterIdx),
      latestKind: latestPrev.milestone.kind === 'plant' ? 'plant' : 'hint',
      latestNote: latestPrev.milestone.note,
      latestChapterTitle: latestChapter?.title ?? '',
    });
  }

  openForeshadowings.sort((a, b) => b.chaptersElapsed - a.chaptersElapsed);

  // ========== 2. 本章内（current）==========
  const currentStateChanges: ChapterContinuityStateChangeItem[] = [];
  const currentWorldStateChanges: ChapterContinuityWorldStateChangeItem[] = [];
  for (const sid of currentSceneIds) {
    const scene = sceneMap.get(sid);
    if (!scene) continue;
    for (const sc of scene.stateChanges ?? []) {
      const meta = getCharMeta(sc.characterId);
      currentStateChanges.push({
        changeId: sc.id,
        sceneId: scene.id,
        sceneTitle: scene.title,
        characterId: sc.characterId,
        characterName: meta.name,
        characterColor: meta.color,
        category: sc.category.trim() || '状态',
        detail: sc.detail,
      });
    }
    for (const wsc of scene.worldStateChanges ?? []) {
      const meta = getWorldMeta(wsc.worldId);
      currentWorldStateChanges.push({
        changeId: wsc.id,
        sceneId: scene.id,
        sceneTitle: scene.title,
        worldId: wsc.worldId,
        worldTitle: meta.title,
        worldCategory: meta.category,
        category: wsc.category.trim() || '状态',
        detail: wsc.detail,
      });
    }
  }

  const currentForeshadowingMilestones: ChapterContinuityForeshadowingMilestone[] = [];
  for (const thread of data.foreshadowings ?? []) {
    for (const m of thread.milestones) {
      if (!currentSceneIdSet.has(m.sceneId)) continue;
      const scene = sceneMap.get(m.sceneId);
      currentForeshadowingMilestones.push({
        milestoneId: m.id,
        threadId: thread.id,
        threadTitle: thread.title,
        threadColor: thread.color,
        threadStatus: thread.status,
        kind: m.kind,
        sceneId: m.sceneId,
        sceneTitle: scene?.title ?? '',
        note: m.note,
      });
    }
  }
  currentForeshadowingMilestones.sort(
    (a, b) =>
      (currentSceneOrderMap.get(a.sceneId) ?? 9999) -
      (currentSceneOrderMap.get(b.sceneId) ?? 9999)
  );

  const checkedBeatSet = new Set(currentChapter.checkedBeatKeys ?? []);
  let totalBeats = 0;
  let checkedBeats = 0;
  for (const sid of currentSceneIds) {
    const scene = sceneMap.get(sid);
    if (!scene) continue;
    for (let bIdx = 0; bIdx < scene.beats.length; bIdx += 1) {
      totalBeats += 1;
      if (checkedBeatSet.has(`${sid}::${bIdx}`)) {
        checkedBeats += 1;
      }
    }
  }
  const beatProgress: ChapterContinuityBeatProgress = {
    checked: checkedBeats,
    total: totalBeats,
    percent: totalBeats > 0 ? Math.round((checkedBeats / totalBeats) * 100) : 0,
  };

  // ========== 3. 下一阶段预告（next）==========
  let next: ChapterContinuityNext | null = null;
  if (nextChapter) {
    const lastCurrentSceneId = currentSceneIds[currentSceneIds.length - 1];
    const transitionOut =
      (lastCurrentSceneId
        ? currentChapter.sceneDirectives?.[lastCurrentSceneId]?.transitionOut?.trim()
        : '') || '';

    const nextScenes: ChapterContinuityNextSceneSummary[] = [];
    const upcomingStateChanges: ChapterContinuityUpcomingStateChange[] = [];
    const upcomingWorldStateChanges: ChapterContinuityUpcomingWorldStateChange[] = [];

    for (const sid of nextSceneIds) {
      const scene = sceneMap.get(sid);
      if (!scene) continue;
      nextScenes.push({
        id: scene.id,
        title: scene.title,
        timeLabel: scene.timeLabel,
        summary: scene.summary,
        firstBeat: scene.beats.find((b) => b.trim().length > 0)?.trim() ?? '',
        beatCount: scene.beats.length,
        characterIds: [...scene.characterIds],
      });

      for (const sc of scene.stateChanges ?? []) {
        const meta = getCharMeta(sc.characterId);
        upcomingStateChanges.push({
          changeId: sc.id,
          sceneId: scene.id,
          sceneTitle: scene.title,
          characterId: sc.characterId,
          characterName: meta.name,
          characterColor: meta.color,
          category: sc.category.trim() || '状态',
          detail: sc.detail,
          isCurrentChapterChar: currentInvolvedCharSet.has(sc.characterId),
        });
      }

      for (const wsc of scene.worldStateChanges ?? []) {
        const meta = getWorldMeta(wsc.worldId);
        upcomingWorldStateChanges.push({
          changeId: wsc.id,
          sceneId: scene.id,
          sceneTitle: scene.title,
          worldId: wsc.worldId,
          worldTitle: meta.title,
          worldCategory: meta.category,
          category: wsc.category.trim() || '状态',
          detail: wsc.detail,
          isCurrentChapterWorld: currentInvolvedWorldSet.has(wsc.worldId),
        });
      }
    }

    // 优先展示本章出场人物在下一章的状态变动，组内维持场景顺序
    upcomingStateChanges.sort((a, b) => {
      if (a.isCurrentChapterChar !== b.isCurrentChapterChar) {
        return a.isCurrentChapterChar ? -1 : 1;
      }
      return (
        (nextSceneOrderMap.get(a.sceneId) ?? 9999) -
        (nextSceneOrderMap.get(b.sceneId) ?? 9999)
      );
    });

    upcomingWorldStateChanges.sort((a, b) => {
      if (a.isCurrentChapterWorld !== b.isCurrentChapterWorld) {
        return a.isCurrentChapterWorld ? -1 : 1;
      }
      return (
        (nextSceneOrderMap.get(a.sceneId) ?? 9999) -
        (nextSceneOrderMap.get(b.sceneId) ?? 9999)
      );
    });

    const upcomingForeshadowings: ChapterContinuityForeshadowingMilestone[] = [];
    for (const thread of data.foreshadowings ?? []) {
      if (thread.status === 'dropped') continue;
      for (const m of thread.milestones) {
        if (!nextSceneIdSet.has(m.sceneId)) continue;
        const scene = sceneMap.get(m.sceneId);
        upcomingForeshadowings.push({
          milestoneId: m.id,
          threadId: thread.id,
          threadTitle: thread.title,
          threadColor: thread.color,
          threadStatus: thread.status,
          kind: m.kind,
          sceneId: m.sceneId,
          sceneTitle: scene?.title ?? '',
          note: m.note,
        });
      }
    }
    upcomingForeshadowings.sort((a, b) => {
      const pDiff = UPCOMING_FORE_PRIORITY[a.kind] - UPCOMING_FORE_PRIORITY[b.kind];
      if (pDiff !== 0) return pDiff;
      return (
        (nextSceneOrderMap.get(a.sceneId) ?? 9999) -
        (nextSceneOrderMap.get(b.sceneId) ?? 9999)
      );
    });

    // 计算角色新登场（debut）与久别回归（return）
    const lastSeenChapterIdxMap = new Map<string, number>();
    for (let cIdx = 0; cIdx <= idx; cIdx += 1) {
      const ch = sortedChapters[cIdx];
      for (const sid of ch.sceneIds) {
        const scene = sceneMap.get(sid);
        if (!scene) continue;
        for (const cid of scene.characterIds) {
          lastSeenChapterIdxMap.set(cid, cIdx);
        }
      }
    }

    const characterMovements: ChapterContinuityCharacterMovement[] = [];
    for (const cid of nextAppearingIds) {
      const lastSeenIdx = lastSeenChapterIdxMap.get(cid);
      const meta = getCharMeta(cid);
      if (lastSeenIdx === undefined) {
        characterMovements.push({
          characterId: cid,
          characterName: meta.name,
          characterColor: meta.color,
          characterRole: meta.role,
          kind: 'debut',
        });
      } else if (lastSeenIdx < idx) {
        characterMovements.push({
          characterId: cid,
          characterName: meta.name,
          characterColor: meta.color,
          characterRole: meta.role,
          kind: 'return',
          gapChapters: idx - lastSeenIdx,
          lastSeenChapterTitle: sortedChapters[lastSeenIdx]?.title ?? '',
        });
      }
    }

    next = {
      chapterId: nextChapter.id,
      chapterTitle: nextChapter.title,
      notes: nextChapter.notes,
      hook: nextChapter.hook ?? '',
      transitionOut,
      scenes: nextScenes,
      upcomingStateChanges,
      upcomingWorldStateChanges,
      upcomingForeshadowings,
      characterMovements,
    };
  }

  return {
    chapterId: currentChapter.id,
    chapterIndex: idx,
    totalChapters: sortedChapters.length,
    prevSceneIds,
    currentSceneIds,
    nextSceneIds,
    before: {
      characterStates: beforeCharacterStates,
      worldStates: beforeWorldStates,
      openForeshadowings,
    },
    current: {
      stateChanges: currentStateChanges,
      worldStateChanges: currentWorldStateChanges,
      foreshadowingMilestones: currentForeshadowingMilestones,
      beatProgress,
      appearingCharacterIds: currentAppearingIds,
    },
    next,
  };
}

// ============================================================================
// 全书统计看板纯聚合引擎（Book Dashboard Stats）
// ============================================================================

const DEFAULT_DASHBOARD_CHAPTER_TARGET = 3000;
const UNASSIGNED_ACT_COLOR = '#64748b';

export interface DashboardActChapterItem {
  chapterId: string;
  title: string;
  order: number;
  actId: string | null;
  actName: string;
  status: PlotStatus;
  wordCount: number;
  targetWords: number;
  targetPercent: number;
  sceneCount: number;
  checkedBeats: number;
  totalBeats: number;
  hasLinkedNote: boolean;
}

export interface DashboardActProgress {
  actId: string | null; // null 表示「未分卷」
  actName: string;
  timeframe: string;
  color: string;
  chapterCount: number;
  writtenChaptersCount: number;
  totalWords: number;
  totalTargetWords: number;
  targetPercent: number;
  sceneCount: number;
  lockedSceneCount: number;
  sceneCompletionPercent: number;
  checkedBeats: number;
  totalBeats: number;
  beatPercent: number;
  chapters: DashboardActChapterItem[];
}

export interface DashboardCharacterRankItem {
  characterId: string;
  name: string;
  role: string;
  color: string;
  appearances: number;
  trailingGapActs: number;
  isMissingLong: boolean;
}

export interface DashboardForeshadowingAlertItem {
  threadId: string;
  title: string;
  color: string;
  status: ForeshadowingStatus;
  warnings: string[];
  isUnresolved: boolean;
}

export interface DashboardAttentionChapterItem {
  chapterId: string;
  title: string;
  order: number;
  actName: string;
  status: PlotStatus;
  wordCount: number;
  targetWords: number;
  targetPercent: number;
  reason: 'in-progress' | 'empty' | 'below-target';
}

export interface BookDashboardStats {
  // 1. 全书字数与目标进度
  totalWords: number;
  totalTargetWords: number;
  writtenChaptersCount: number;
  totalChaptersCount: number;
  overallTargetPercent: number;
  avgWordsPerWrittenChapter: number;
  chaptersStatusCounts: Record<PlotStatus, number>;

  // 2. 各卷进度分布（复用 resolveChapterActId，含「未分卷」若存在）
  actsProgress: DashboardActProgress[];

  // 3. 大纲与结构健康度
  sceneStatusCounts: Record<PlotStatus, number>;
  totalScenesCount: number;
  lockedScenesCount: number;
  unchapteredScenesCount: number;
  offscreenScenesCount: number;
  unplacedMatrixScenesCount: number;
  checkedBeats: number;
  totalBeats: number;
  beatCompletionPercent: number;
  topCharacters: DashboardCharacterRankItem[];
  missingLongCharacters: DashboardCharacterRankItem[];
  foreshadowingStats: ForeshadowingStats;
  foreshadowingAlerts: DashboardForeshadowingAlertItem[];
  attentionChapters: DashboardAttentionChapterItem[];
  allChaptersProgress: DashboardActChapterItem[];

  // 4. 码字趋势与打卡
  todayKey: string;
  dailyGoal: number;
  todayNetWords: number;
  todayActiveMs: number;
  todayPeakSpeedPerHour: number;
  todayGoalPercent: number;
  last7DaysTotalWords: number;
  last7DaysAvgWords: number;
  last30DaysTotalWords: number;
  last30DaysAvgWords: number;
  currentStreak: number;
  longestStreak: number;
  trend14Days: DailyTrendPoint[];
  trend30Days: DailyTrendPoint[];

  // 5. 全局资产数量
  assetCounts: {
    characters: number;
    relations: number;
    worldEntries: number;
    foreshadowings: number;
    scenes: number;
    chapters: number;
  };
}

function isReadonlyWordMap(
  value: ReadonlyMap<string, number> | Record<string, number>
): value is ReadonlyMap<string, number> {
  return value instanceof Map;
}

function readChapterWordCount(
  chapterWordMap: ReadonlyMap<string, number> | Record<string, number> | null | undefined,
  chapterId: string
): number {
  if (!chapterWordMap) return 0;
  const raw = isReadonlyWordMap(chapterWordMap)
    ? chapterWordMap.get(chapterId)
    : chapterWordMap[chapterId];
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return 0;
  return Math.floor(raw);
}

/**
 * 一次性纯聚合全书统计看板所需的全部结构化数据（字数、各卷进度、大纲健康度、伏笔与角色预警、码字趋势与打卡）。
 */
export function computeBookDashboardStats(
  data: NovelData,
  chapterWordMap: ReadonlyMap<string, number> | Record<string, number>,
  writingHistory: readonly WritingDailyLogEntry[],
  dailyGoal: number,
  todayKey?: string
): BookDashboardStats {
  const index = getStoryAnalyticsIndex(data);
  const { sortedActs, actIdSet, actNameMap, sceneMap } = index;
  const sortedChapters = [...(data.chapters ?? [])].sort((a, b) => a.order - b.order);

  // 收集全书已勾选桥段键（任一包含该场景的章节勾选即视为完成，避免重复计数）
  const globalCheckedBeatKeys = new Set<string>();
  const chapterAssignedSceneIds = new Set<string>();

  const chaptersStatusCounts: Record<PlotStatus, number> = {
    idea: 0,
    draft: 0,
    locked: 0,
    cut: 0,
  };

  let totalWords = 0;
  let totalTargetWords = 0;
  let writtenChaptersCount = 0;

  const chaptersByActKey = new Map<string, DashboardActChapterItem[]>();
  const allChaptersProgress: DashboardActChapterItem[] = [];

  for (const ch of sortedChapters) {
    const status: PlotStatus =
      ch.status === 'idea' || ch.status === 'draft' || ch.status === 'locked' || ch.status === 'cut'
        ? ch.status
        : 'draft';
    chaptersStatusCounts[status] += 1;

    const wordCount = readChapterWordCount(chapterWordMap, ch.id);
    const targetWords =
      typeof ch.targetWords === 'number' && Number.isFinite(ch.targetWords) && ch.targetWords > 0
        ? Math.floor(ch.targetWords)
        : DEFAULT_DASHBOARD_CHAPTER_TARGET;
    const targetPercent = targetWords > 0 ? Math.round((wordCount / targetWords) * 100) : 0;

    totalWords += wordCount;
    totalTargetWords += targetWords;
    if (wordCount > 0) writtenChaptersCount += 1;

    const checkedSet = new Set(ch.checkedBeatKeys ?? []);
    const uniqueSceneIds = dedupeExistingSceneIds(ch.sceneIds, sceneMap);
    let chTotalBeats = 0;
    let chCheckedBeats = 0;
    for (const sid of uniqueSceneIds) {
      chapterAssignedSceneIds.add(sid);
      const scene = sceneMap.get(sid);
      if (!scene) continue;
      for (let bIdx = 0; bIdx < scene.beats.length; bIdx += 1) {
        chTotalBeats += 1;
        const beatKey = `${sid}::${bIdx}`;
        if (checkedSet.has(beatKey)) {
          chCheckedBeats += 1;
          globalCheckedBeatKeys.add(beatKey);
        }
      }
    }

    const resolvedActId = resolveChapterActId(ch, data);
    const actName = resolvedActId ? (actNameMap.get(resolvedActId) ?? '未分卷') : '未分卷';

    const item: DashboardActChapterItem = {
      chapterId: ch.id,
      title: ch.title,
      order: ch.order,
      actId: resolvedActId,
      actName,
      status,
      wordCount,
      targetWords,
      targetPercent,
      sceneCount: uniqueSceneIds.length,
      checkedBeats: chCheckedBeats,
      totalBeats: chTotalBeats,
      hasLinkedNote: Boolean(ch.linkedNotePath?.trim()),
    };

    allChaptersProgress.push(item);
    const actBucketKey = resolvedActId ?? '__unassigned__';
    let list = chaptersByActKey.get(actBucketKey);
    if (!list) {
      list = [];
      chaptersByActKey.set(actBucketKey, list);
    }
    list.push(item);
  }

  // 场景状态与全局桥段统计
  const sceneStatusCounts: Record<PlotStatus, number> = {
    idea: 0,
    draft: 0,
    locked: 0,
    cut: 0,
  };
  let unchapteredScenesCount = 0;
  let offscreenScenesCount = 0;
  let unplacedMatrixScenesCount = 0;
  let globalTotalBeats = 0;
  let globalCheckedBeats = 0;

  const scenesByActKey = new Map<string, PlotCard[]>();
  for (const scene of data.plotCards) {
    const status: PlotStatus =
      scene.status === 'idea' ||
      scene.status === 'draft' ||
      scene.status === 'locked' ||
      scene.status === 'cut'
        ? scene.status
        : 'idea';
    sceneStatusCounts[status] += 1;

    const isOffscreen = isOffscreenPlotCard(scene);
    if (isOffscreen) {
      offscreenScenesCount += 1;
    } else if (!chapterAssignedSceneIds.has(scene.id)) {
      unchapteredScenesCount += 1;
    }
    if (isSceneUnassigned(scene, data)) {
      unplacedMatrixScenesCount += 1;
    }

    for (let bIdx = 0; bIdx < scene.beats.length; bIdx += 1) {
      globalTotalBeats += 1;
      if (globalCheckedBeatKeys.has(`${scene.id}::${bIdx}`)) {
        globalCheckedBeats += 1;
      }
    }

    const actBucketKey = scene.actId && actIdSet.has(scene.actId) ? scene.actId : '__unassigned__';
    let scList = scenesByActKey.get(actBucketKey);
    if (!scList) {
      scList = [];
      scenesByActKey.set(actBucketKey, scList);
    }
    scList.push(scene);
  }

  // 聚合各卷进度分布
  const buildActProgress = (
    actId: string | null,
    actName: string,
    timeframe: string,
    color: string
  ): DashboardActProgress => {
    const key = actId ?? '__unassigned__';
    const actChapters = chaptersByActKey.get(key) ?? [];
    const actScenes = scenesByActKey.get(key) ?? [];

    let actWords = 0;
    let actTargetWords = 0;
    let actWrittenChapters = 0;
    for (const ch of actChapters) {
      actWords += ch.wordCount;
      actTargetWords += ch.targetWords;
      if (ch.wordCount > 0) actWrittenChapters += 1;
    }

    let lockedSceneCount = 0;
    let actTotalBeats = 0;
    let actCheckedBeats = 0;
    for (const sc of actScenes) {
      if (sc.status === 'locked') lockedSceneCount += 1;
      for (let bIdx = 0; bIdx < sc.beats.length; bIdx += 1) {
        actTotalBeats += 1;
        if (globalCheckedBeatKeys.has(`${sc.id}::${bIdx}`)) {
          actCheckedBeats += 1;
        }
      }
    }

    return {
      actId,
      actName,
      timeframe,
      color,
      chapterCount: actChapters.length,
      writtenChaptersCount: actWrittenChapters,
      totalWords: actWords,
      totalTargetWords: actTargetWords,
      targetPercent: actTargetWords > 0 ? Math.round((actWords / actTargetWords) * 100) : 0,
      sceneCount: actScenes.length,
      lockedSceneCount,
      sceneCompletionPercent:
        actScenes.length > 0 ? Math.round((lockedSceneCount / actScenes.length) * 100) : 0,
      checkedBeats: actCheckedBeats,
      totalBeats: actTotalBeats,
      beatPercent: actTotalBeats > 0 ? Math.round((actCheckedBeats / actTotalBeats) * 100) : 0,
      chapters: actChapters,
    };
  };

  const actsProgress: DashboardActProgress[] = sortedActs.map((act, idx) =>
    buildActProgress(
      act.id,
      act.name,
      act.timeframe,
      TRACK_COLORS[idx % TRACK_COLORS.length]
    )
  );

  const hasUnassignedChapters = (chaptersByActKey.get('__unassigned__')?.length ?? 0) > 0;
  const hasUnassignedScenes = (scenesByActKey.get('__unassigned__')?.length ?? 0) > 0;
  if (hasUnassignedChapters || hasUnassignedScenes) {
    actsProgress.push(buildActProgress(null, '未分卷', '', UNASSIGNED_ACT_COLOR));
  }

  // 角色出场 TOP 与长期掉线预警（复用 charPresenceSummaryMap）
  const characterItems: DashboardCharacterRankItem[] = data.characters.map((ch) => {
    const summary = index.charPresenceSummaryMap.get(ch.id) ?? index.emptyPresenceSummary;
    const appearances = index.charAppearanceCountMap.get(ch.id) ?? summary.totalAppearances;
    return {
      characterId: ch.id,
      name: ch.name,
      role: ch.role,
      color: ch.color || '#64748b',
      appearances,
      trailingGapActs: summary.trailingGapActs,
      isMissingLong: summary.isMissingLong,
    };
  });

  const topCharacters = [...characterItems]
    .sort((a, b) => {
      if (b.appearances !== a.appearances) return b.appearances - a.appearances;
      return a.name.localeCompare(b.name, 'zh-CN');
    })
    .slice(0, 8);

  const missingLongCharacters = characterItems
    .filter((c) => c.isMissingLong)
    .sort((a, b) => {
      if (b.trailingGapActs !== a.trailingGapActs) {
        return b.trailingGapActs - a.trailingGapActs;
      }
      return b.appearances - a.appearances;
    });

  // 伏笔统计与异常清单（复用 computeForeshadowingStats 与 foreshadowingAnalysisMap）
  const foreshadowingStats = computeForeshadowingStats(data);
  const foreshadowingAlerts: DashboardForeshadowingAlertItem[] = [];
  for (const thread of data.foreshadowings ?? []) {
    const health = index.foreshadowingAnalysisMap.get(thread.id);
    if (!health || health.warnings.length === 0) continue;
    foreshadowingAlerts.push({
      threadId: thread.id,
      title: thread.title,
      color: thread.color || '#B84333',
      status: thread.status,
      warnings: health.warnings,
      isUnresolved: health.isUnresolved,
    });
  }

  // 待推进 / 低字数 / 空正文重点章节清单
  const attentionPriority: Record<DashboardAttentionChapterItem['reason'], number> = {
    'in-progress': 0,
    empty: 1,
    'below-target': 2,
  };
  const attentionChapters: DashboardAttentionChapterItem[] = [];
  for (const ch of allChaptersProgress) {
    if (ch.status === 'cut') continue;
    let reason: DashboardAttentionChapterItem['reason'] | null = null;
    if (ch.wordCount > 0 && ch.wordCount < ch.targetWords && ch.status !== 'locked') {
      reason = 'in-progress';
    } else if (ch.wordCount === 0 && ch.status !== 'locked') {
      reason = 'empty';
    } else if (ch.wordCount < ch.targetWords && ch.status === 'locked') {
      reason = 'below-target';
    }
    if (reason) {
      attentionChapters.push({
        chapterId: ch.chapterId,
        title: ch.title,
        order: ch.order,
        actName: ch.actName,
        status: ch.status,
        wordCount: ch.wordCount,
        targetWords: ch.targetWords,
        targetPercent: ch.targetPercent,
        reason,
      });
    }
  }
  attentionChapters.sort((a, b) => {
    const pDiff = attentionPriority[a.reason] - attentionPriority[b.reason];
    if (pDiff !== 0) return pDiff;
    return a.order - b.order;
  });

  // 码字趋势与连续打卡
  const effectiveTodayKey = todayKey || getLocalDateKey();
  const effectiveDailyGoal =
    typeof dailyGoal === 'number' && Number.isFinite(dailyGoal) && dailyGoal > 0
      ? Math.floor(dailyGoal)
      : 4000;
  const trend30Days = buildDailyTrendSeries(
    writingHistory,
    30,
    effectiveTodayKey,
    effectiveDailyGoal
  );
  const trend14Days = trend30Days.slice(-14);
  const last7Days = trend30Days.slice(-7);
  const todayPoint = trend30Days[trend30Days.length - 1];

  const last7DaysTotalWords = last7Days.reduce((sum, p) => sum + p.netWords, 0);
  const last30DaysTotalWords = trend30Days.reduce((sum, p) => sum + p.netWords, 0);
  const streak = computeWritingStreak(writingHistory, effectiveTodayKey, 1);

  const todayNetWords = todayPoint?.netWords ?? 0;
  const todayActiveMs = todayPoint?.activeMs ?? 0;
  const todayPeakSpeedPerHour = todayPoint?.peakSpeedPerHour ?? 0;

  return {
    totalWords,
    totalTargetWords,
    writtenChaptersCount,
    totalChaptersCount: sortedChapters.length,
    overallTargetPercent:
      totalTargetWords > 0 ? Math.round((totalWords / totalTargetWords) * 100) : 0,
    avgWordsPerWrittenChapter:
      writtenChaptersCount > 0 ? Math.round(totalWords / writtenChaptersCount) : 0,
    chaptersStatusCounts,

    actsProgress,

    sceneStatusCounts,
    totalScenesCount: data.plotCards.length,
    lockedScenesCount: sceneStatusCounts.locked,
    unchapteredScenesCount,
    offscreenScenesCount,
    unplacedMatrixScenesCount,
    checkedBeats: globalCheckedBeats,
    totalBeats: globalTotalBeats,
    beatCompletionPercent:
      globalTotalBeats > 0 ? Math.round((globalCheckedBeats / globalTotalBeats) * 100) : 0,
    topCharacters,
    missingLongCharacters,
    foreshadowingStats,
    foreshadowingAlerts,
    attentionChapters,
    allChaptersProgress,

    todayKey: effectiveTodayKey,
    dailyGoal: effectiveDailyGoal,
    todayNetWords,
    todayActiveMs,
    todayPeakSpeedPerHour,
    todayGoalPercent:
      effectiveDailyGoal > 0 ? Math.round((todayNetWords / effectiveDailyGoal) * 100) : 0,
    last7DaysTotalWords,
    last7DaysAvgWords: Math.round(last7DaysTotalWords / 7),
    last30DaysTotalWords,
    last30DaysAvgWords: Math.round(last30DaysTotalWords / 30),
    currentStreak: streak.currentStreak,
    longestStreak: streak.longestStreak,
    trend14Days,
    trend30Days,

    assetCounts: {
      characters: data.characters.length,
      relations: data.relations.length,
      worldEntries: data.worldEntries.length,
      foreshadowings: (data.foreshadowings ?? []).length,
      scenes: data.plotCards.length,
      chapters: sortedChapters.length,
    },
  };
}
