import type {
  Chapter,
  Character,
  FactionRelation,
  ForeshadowingMilestone,
  ForeshadowingThread,
  PlotCard,
  WorldEntry,
} from '../../../types/novel';
import type { ChapterContinuityAnalysis } from '../../../lib/storyAnalytics';

type ChapterContinuityResult = ChapterContinuityAnalysis;

export type PrompterTab = 'chapters' | 'outline' | 'cast' | 'lore';

export const CHAPTER_PAGE_SIZE = 80;
export const CHAPTER_SEARCH_THRESHOLD = 8;
export const ACT_FILTER_ALL = 'all';
export const ACT_FILTER_UNASSIGNED = '__unassigned__';

export function computeChapterWindow(
  total: number,
  activeIdx: number,
  pageSize: number
): { start: number; end: number } {
  if (total <= pageSize) return { start: 0, end: total };
  const safeIdx = activeIdx >= 0 && activeIdx < total ? activeIdx : 0;
  if (safeIdx < pageSize) {
    return { start: 0, end: pageSize };
  }
  const half = Math.floor(pageSize / 2);
  let start = Math.max(0, safeIdx - half);
  let end = Math.min(total, start + pageSize);
  if (end - start < pageSize) {
    start = Math.max(0, end - pageSize);
  }
  return { start, end };
}

export interface ForeshadowingItem {
  thread: ForeshadowingThread;
  milestone: ForeshadowingMilestone;
  scene: PlotCard;
}

export interface MergedCharStateEntry {
  characterId: string;
  characterName: string;
  characterColor: string;
  inCurrentChapter: boolean;
  inNextChapter: boolean;
  priorCategories: NonNullable<ChapterContinuityResult>['before']['characterStates'][number]['categories'];
  currentChanges: NonNullable<ChapterContinuityResult>['current']['stateChanges'];
}

export interface MergedWorldStateEntry {
  worldId: string;
  worldTitle: string;
  worldCategory: string;
  inCurrentChapter: boolean;
  inNextChapter: boolean;
  priorCategories: NonNullable<ChapterContinuityResult>['before']['worldStates'][number]['categories'];
  currentChanges: NonNullable<ChapterContinuityResult>['current']['worldStateChanges'];
}

export interface RadarCharacterItem {
  character: Character;
  proseHits: number;
  inScene: boolean;
}

export interface RadarWorldItem {
  entry: WorldEntry;
  proseHits: number;
  inScene: boolean;
}

export interface RadarFactionItem {
  name: string;
  members: Character[];
  worldEntry: WorldEntry | null;
  relations: FactionRelation[];
}

export function toggleSetId(
  setter: React.Dispatch<React.SetStateAction<Set<string>>>,
  id: string
): void {
  setter((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
}

export function computeBeatStats(
  chapScenes: readonly PlotCard[],
  checkedBeatSet: ReadonlySet<string>
): { total: number; checked: number; percent: number; allDone: boolean } {
  let total = 0;
  let checked = 0;
  for (const sc of chapScenes) {
    for (let bi = 0; bi < sc.beats.length; bi += 1) {
      total += 1;
      if (checkedBeatSet.has(`${sc.id}::${bi}`)) checked += 1;
    }
  }
  const percent = total > 0 ? Math.round((checked / total) * 100) : 0;
  return { total, checked, percent, allDone: total > 0 && checked === total };
}

export type { Chapter, ChapterContinuityResult };
