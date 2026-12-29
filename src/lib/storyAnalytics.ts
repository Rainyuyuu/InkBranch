import type {
  Chapter,
  CharacterStateChange,
  ForeshadowingMilestone,
  ForeshadowingThread,
  NovelData,
  PlotCard,
  TimelineAct,
} from '../types/novel';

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
  foreshadowingAnalysisMap: Map<string, ForeshadowingHealth>;
  foreshadowingThreadMap: Map<string, ForeshadowingThread>;
  foreshadowingStats: ForeshadowingStats;
}

const EMPTY_STATE_TIMELINE: CharacterTimelineStateItem[] = [];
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
  const index = getStoryAnalyticsIndex(data);
  const timeline = index.charStateTimelineMap.get(characterId);
  if (!timeline || timeline.length === 0) return EMPTY_STATE_TIMELINE;
  const limit = index.chronoIndexMap.get(sceneId) ?? Infinity;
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
