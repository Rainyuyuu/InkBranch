import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  PanelLeftClose,
  Pencil,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type { ManuscriptEntityScanResult } from '../../lib/manuscriptScanner';
import type { PriorMentionChapterResult } from '../../lib/priorMentionSearch';
import {
  analyzeChapterContinuity,
  countManuscriptWords,
  resolveChapterActId,
} from '../../lib/storyAnalytics';
import { PLOT_STATUS_MAP, TRACK_COLORS } from '../../lib/storyConstants';
import { useI18n } from '../../store/SettingsContext';
import type {
  Chapter,
  Character,
  InspectorTarget,
  NovelData,
  PlotCard,
  TimelineAct,
  TimelineTrack,
  WorldEntry,
} from '../../types/novel';
import { ActFilterDropdown } from '../ActFilterDropdown';
import type { ChapterManuscriptStat } from './WritingChapterSidebar';
import { PrompterCastTab } from './prompter/PrompterCastTab';
import { PrompterChaptersTab } from './prompter/PrompterChaptersTab';
import { PrompterLoreTab } from './prompter/PrompterLoreTab';
import { PrompterOutlineTab } from './prompter/PrompterOutlineTab';
import { PrompterPriorSearchDrawer } from './prompter/PrompterPriorSearchDrawer';
import {
  ACT_FILTER_ALL,
  ACT_FILTER_UNASSIGNED,
  CHAPTER_PAGE_SIZE,
  CHAPTER_SEARCH_THRESHOLD,
  computeBeatStats,
  computeChapterWindow,
  type ForeshadowingItem,
  type MergedCharStateEntry,
  type MergedWorldStateEntry,
  type PrompterTab,
} from './prompter/prompterShared';

export interface WritingPrompterPanelProps {
  data: NovelData;
  chapters: Chapter[];
  chapter: Chapter;
  chapterStats: Record<string, ChapterManuscriptStat>;
  /** Real-time word count for the active chapter so typing does not need to clone chapterStats */
  activeWordCount?: number;
  dirtyChapterId?: string | null;
  scannedEntities: ManuscriptEntityScanResult;
  onSelectChapter: (chapterId: string) => void;
  onAddChapter: () => void;
  onRenameChapter?: (chapterId: string, newTitle: string) => void | Promise<void>;
  onUpdateChapterAct?: (chapterId: string, actId: string | undefined) => void;
  onToggleBeatKey: (beatKey: string) => void;
  onInsertText: (text: string) => void;
  onSetInspector: (target: InspectorTarget) => void;
  onJumpToChapters?: () => void;
  onClose?: () => void;
  prevChapterTail?: {
    chapterId: string;
    chapterTitle: string;
    tailText: string;
    hook?: string;
  } | null;
  priorSearch?: {
    query: string;
    loading: boolean;
    results: PriorMentionChapterResult[];
  } | null;
  onClearPriorSearch?: () => void;
  onSearchPriorMentions?: (term: string) => void;
  onUpdatePlotCard?: (sceneId: string, patch: Partial<PlotCard>) => void;
  onAttachPlotToChapter?: (sceneId: string) => void;
  onCreatePlotInChapter?: (title: string) => void;
  onCopyChapterBrief?: () => void;
  fontSize?: number;
  className?: string;
}

const WritingPrompterPanelImpl: React.FC<WritingPrompterPanelProps> = ({
  data,
  chapters,
  chapter,
  chapterStats,
  activeWordCount,
  dirtyChapterId = null,
  scannedEntities,
  onSelectChapter,
  onAddChapter,
  onRenameChapter,
  onUpdateChapterAct,
  onToggleBeatKey,
  onInsertText,
  onSetInspector,
  onJumpToChapters,
  onClose,
  prevChapterTail = null,
  priorSearch = null,
  onClearPriorSearch,
  onSearchPriorMentions,
  onUpdatePlotCard,
  onAttachPlotToChapter,
  onCreatePlotInChapter,
  onCopyChapterBrief,
  fontSize = 14,
  className = '',
}) => {
  const { locale, tr } = useI18n();

  const [activeTab, setActiveTab] = useState<PrompterTab>('outline');
  const [chapterPickerOpen, setChapterPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerActFilter, setPickerActFilter] = useState<string>(ACT_FILTER_ALL);
  const [pickerFilterLimit, setPickerFilterLimit] = useState(CHAPTER_PAGE_SIZE);
  const [nextLookaheadOpen, setNextLookaheadOpen] = useState(false);

  const [isRenamingChapter, setIsRenamingChapter] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const renameSettledRef = useRef(false);
  const pickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setIsRenamingChapter(false);
    setNextLookaheadOpen(false);
  }, [chapter.id]);

  useEffect(() => {
    if (!isRenamingChapter) return;
    const input = renameInputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, [isRenamingChapter]);

  const startInlineRename = useCallback(() => {
    if (!onRenameChapter) return;
    renameSettledRef.current = false;
    setChapterPickerOpen(false);
    setRenameDraft(chapter.title || '');
    setIsRenamingChapter(true);
  }, [chapter.title, onRenameChapter]);

  const cancelInlineRename = useCallback(() => {
    renameSettledRef.current = true;
    setIsRenamingChapter(false);
  }, []);

  const commitInlineRename = useCallback(() => {
    if (renameSettledRef.current) return;
    renameSettledRef.current = true;
    setIsRenamingChapter(false);
    const trimmed = renameDraft.trim();
    if (!trimmed || trimmed === (chapter.title || '').trim()) return;
    void onRenameChapter?.(chapter.id, trimmed);
  }, [chapter.id, chapter.title, onRenameChapter, renameDraft]);

  useEffect(() => {
    if (!chapterPickerOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (pickerRef.current && !pickerRef.current.contains(target)) {
        setChapterPickerOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setChapterPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [chapterPickerOpen]);

  const sortedActs = useMemo(
    () => [...data.acts].sort((a, b) => a.order - b.order),
    [data.acts]
  );

  const actMetaMap = useMemo(() => {
    const map = new Map<string, { act: TimelineAct; color: string; index: number }>();
    sortedActs.forEach((act, idx) => {
      map.set(act.id, { act, color: TRACK_COLORS[idx % TRACK_COLORS.length], index: idx });
    });
    return map;
  }, [sortedActs]);

  const { chapterActMap, chapterInferredActMap, actChapterCounts, unassignedActCount } =
    useMemo(() => {
      const resolvedMap = new Map<string, string | null>();
      const inferredMap = new Map<string, string | null>();
      const counts = new Map<string, number>();
      let unassigned = 0;

      for (const chap of chapters) {
        const resolved = resolveChapterActId(chap, data);
        resolvedMap.set(chap.id, resolved);
        const inferred = chap.actId
          ? resolveChapterActId({ ...chap, actId: undefined }, data)
          : resolved;
        inferredMap.set(chap.id, inferred);

        if (resolved) counts.set(resolved, (counts.get(resolved) ?? 0) + 1);
        else unassigned += 1;
      }
      return {
        chapterActMap: resolvedMap,
        chapterInferredActMap: inferredMap,
        actChapterCounts: counts,
        unassignedActCount: unassigned,
      };
    }, [chapters, data]);

  useEffect(() => {
    if (
      pickerActFilter !== ACT_FILTER_ALL &&
      pickerActFilter !== ACT_FILTER_UNASSIGNED &&
      !actMetaMap.has(pickerActFilter)
    ) {
      setPickerActFilter(ACT_FILTER_ALL);
    }
    if (pickerActFilter === ACT_FILTER_UNASSIGNED && unassignedActCount === 0) {
      setPickerActFilter(ACT_FILTER_ALL);
    }
  }, [actMetaMap, pickerActFilter, unassignedActCount]);

  const activeChapterIdx = useMemo(
    () => chapters.findIndex((c) => c.id === chapter.id),
    [chapter.id, chapters]
  );
  const prevChapter = activeChapterIdx > 0 ? chapters[activeChapterIdx - 1] : null;
  const nextChapter =
    activeChapterIdx >= 0 && activeChapterIdx < chapters.length - 1
      ? chapters[activeChapterIdx + 1]
      : null;

  const isLargeChapterList = chapters.length > CHAPTER_PAGE_SIZE;
  const showChapterSearch = chapters.length > CHAPTER_SEARCH_THRESHOLD;
  const [pickerWindow, setPickerWindow] = useState<{ start: number; end: number }>(() =>
    computeChapterWindow(chapters.length, activeChapterIdx, CHAPTER_PAGE_SIZE)
  );

  useEffect(() => {
    if (!chapterPickerOpen) return;
    setPickerQuery('');
    setPickerActFilter(ACT_FILTER_ALL);
    setPickerFilterLimit(CHAPTER_PAGE_SIZE);
    setPickerWindow(computeChapterWindow(chapters.length, activeChapterIdx, CHAPTER_PAGE_SIZE));
  }, [activeChapterIdx, chapterPickerOpen, chapters.length]);

  const matchesActFilter = useCallback(
    (chapId: string, filter: string): boolean => {
      if (filter === ACT_FILTER_ALL) return true;
      const resolved = chapterActMap.get(chapId) ?? null;
      if (filter === ACT_FILTER_UNASSIGNED) return resolved === null;
      return resolved === filter;
    },
    [chapterActMap]
  );

  const pickerSlice = useMemo(() => {
    if (!chapterPickerOpen) {
      return { items: [] as { chap: Chapter; idx: number }[], hiddenBefore: 0, hiddenAfter: 0, isFiltered: false };
    }
    const q = pickerQuery.trim().toLowerCase();
    const hasFilter = Boolean(q) || pickerActFilter !== ACT_FILTER_ALL;
    if (hasFilter) {
      const matched: { chap: Chapter; idx: number }[] = [];
      for (let idx = 0; idx < chapters.length; idx += 1) {
        const chap = chapters[idx];
        if (!matchesActFilter(chap.id, pickerActFilter)) continue;
        if (q) {
          const numStr = String(idx + 1);
          const padStr = numStr.padStart(2, '0');
          if (
            !(chap.title || '').toLowerCase().includes(q) &&
            !numStr.includes(q) &&
            !padStr.includes(q)
          ) {
            continue;
          }
        }
        matched.push({ chap, idx });
      }
      return {
        items: matched.slice(0, pickerFilterLimit),
        hiddenBefore: 0,
        hiddenAfter: Math.max(0, matched.length - pickerFilterLimit),
        isFiltered: true,
      };
    }
    if (!isLargeChapterList) {
      return { items: chapters.map((chap, idx) => ({ chap, idx })), hiddenBefore: 0, hiddenAfter: 0, isFiltered: false };
    }
    const start = Math.max(0, Math.min(pickerWindow.start, chapters.length));
    const end = Math.max(start, Math.min(pickerWindow.end, chapters.length));
    const items: { chap: Chapter; idx: number }[] = [];
    for (let idx = start; idx < end; idx += 1) items.push({ chap: chapters[idx], idx });
    return { items, hiddenBefore: start, hiddenAfter: Math.max(0, chapters.length - end), isFiltered: false };
  }, [chapterPickerOpen, chapters, isLargeChapterList, matchesActFilter, pickerActFilter, pickerFilterLimit, pickerQuery, pickerWindow.end, pickerWindow.start]);

  const continuity = useMemo(() => analyzeChapterContinuity(chapter.id, data), [chapter.id, data]);

  const mergedCharStates = useMemo<MergedCharStateEntry[]>(() => {
    if (!continuity) return [];
    const map = new Map<string, MergedCharStateEntry>();
    for (const cs of continuity.before.characterStates) {
      map.set(cs.characterId, {
        characterId: cs.characterId,
        characterName: cs.characterName,
        characterColor: cs.characterColor,
        inCurrentChapter: cs.inCurrentChapter,
        inNextChapter: cs.inNextChapter,
        priorCategories: cs.categories,
        currentChanges: [],
      });
    }
    for (const sc of continuity.current.stateChanges) {
      const existing = map.get(sc.characterId);
      if (existing) {
        existing.currentChanges.push(sc);
        existing.inCurrentChapter = true;
      } else {
        map.set(sc.characterId, {
          characterId: sc.characterId,
          characterName: sc.characterName,
          characterColor: sc.characterColor,
          inCurrentChapter: true,
          inNextChapter: false,
          priorCategories: [],
          currentChanges: [sc],
        });
      }
    }
    const list = Array.from(map.values());
    list.sort((a, b) => {
      const aHasCur = a.currentChanges.length > 0 ? 1 : 0;
      const bHasCur = b.currentChanges.length > 0 ? 1 : 0;
      if (aHasCur !== bHasCur) return bHasCur - aHasCur;
      if (a.inCurrentChapter !== b.inCurrentChapter) return a.inCurrentChapter ? -1 : 1;
      if (a.inNextChapter !== b.inNextChapter) return a.inNextChapter ? -1 : 1;
      return 0;
    });
    return list;
  }, [continuity]);

  const mergedWorldStates = useMemo<MergedWorldStateEntry[]>(() => {
    if (!continuity) return [];
    const map = new Map<string, MergedWorldStateEntry>();
    for (const ws of continuity.before.worldStates) {
      map.set(ws.worldId, {
        worldId: ws.worldId,
        worldTitle: ws.worldTitle,
        worldCategory: ws.worldCategory,
        inCurrentChapter: ws.inCurrentChapter,
        inNextChapter: ws.inNextChapter,
        priorCategories: ws.categories,
        currentChanges: [],
      });
    }
    for (const wsc of continuity.current.worldStateChanges) {
      const existing = map.get(wsc.worldId);
      if (existing) {
        existing.currentChanges.push(wsc);
        existing.inCurrentChapter = true;
      } else {
        map.set(wsc.worldId, {
          worldId: wsc.worldId,
          worldTitle: wsc.worldTitle,
          worldCategory: wsc.worldCategory,
          inCurrentChapter: true,
          inNextChapter: false,
          priorCategories: [],
          currentChanges: [wsc],
        });
      }
    }
    const list = Array.from(map.values());
    list.sort((a, b) => {
      const aHasCur = a.currentChanges.length > 0 ? 1 : 0;
      const bHasCur = b.currentChanges.length > 0 ? 1 : 0;
      if (aHasCur !== bHasCur) return bHasCur - aHasCur;
      if (a.inCurrentChapter !== b.inCurrentChapter) return a.inCurrentChapter ? -1 : 1;
      if (a.inNextChapter !== b.inNextChapter) return a.inNextChapter ? -1 : 1;
      return 0;
    });
    return list;
  }, [continuity]);

  const sceneMap = useMemo(() => new Map<string, PlotCard>(data.plotCards.map((s) => [s.id, s])), [data.plotCards]);
  const trackMap = useMemo(() => new Map<string, TimelineTrack>(data.tracks.map((t) => [t.id, t])), [data.tracks]);
  const charMap = useMemo(() => new Map<string, Character>(data.characters.map((c) => [c.id, c])), [data.characters]);
  const worldMap = useMemo(() => new Map<string, WorldEntry>(data.worldEntries.map((w) => [w.id, w])), [data.worldEntries]);

  const chapScenes = useMemo(
    () => chapter.sceneIds.map((sid) => sceneMap.get(sid)).filter((s): s is PlotCard => Boolean(s)),
    [chapter.sceneIds, sceneMap]
  );

  const checkedBeatSet = useMemo(() => new Set<string>(chapter.checkedBeatKeys ?? []), [chapter.checkedBeatKeys]);
  const beatStats = useMemo(() => computeBeatStats(chapScenes, checkedBeatSet), [chapScenes, checkedBeatSet]);

  const { sceneForeshadowingMap, chapterForeshadowings } = useMemo(() => {
    const byScene = new Map<string, ForeshadowingItem[]>();
    const orderIndex = new Map<string, number>();
    chapScenes.forEach((sc, idx) => {
      if (!orderIndex.has(sc.id)) orderIndex.set(sc.id, idx);
    });
    const allItems: ForeshadowingItem[] = [];
    for (const thread of data.foreshadowings ?? []) {
      for (const milestone of thread.milestones) {
        if (!orderIndex.has(milestone.sceneId)) continue;
        const scene = sceneMap.get(milestone.sceneId);
        if (!scene) continue;
        const entry: ForeshadowingItem = { thread, milestone, scene };
        allItems.push(entry);
        const list = byScene.get(milestone.sceneId);
        if (list) list.push(entry);
        else byScene.set(milestone.sceneId, [entry]);
      }
    }
    allItems.sort((a, b) => (orderIndex.get(a.scene.id) ?? 9999) - (orderIndex.get(b.scene.id) ?? 9999));
    return { sceneForeshadowingMap: byScene, chapterForeshadowings: allItems };
  }, [chapScenes, data.foreshadowings, sceneMap]);

  const radarCharacters = useMemo(() => {
    const sceneCharSet = new Set<string>(chapScenes.flatMap((s) => s.characterIds));
    const seen = new Set<string>();
    const list: { character: Character; proseHits: number; inScene: boolean }[] = [];
    for (const cid of scannedEntities.characterIds) {
      if (seen.has(cid)) continue;
      const ch = charMap.get(cid);
      if (!ch) continue;
      seen.add(cid);
      list.push({ character: ch, proseHits: scannedEntities.characterHits[cid] ?? 1, inScene: sceneCharSet.has(cid) });
    }
    for (const sc of chapScenes) {
      for (const cid of sc.characterIds) {
        if (seen.has(cid)) continue;
        const ch = charMap.get(cid);
        if (!ch) continue;
        seen.add(cid);
        list.push({ character: ch, proseHits: 0, inScene: true });
      }
    }
    return list;
  }, [chapScenes, charMap, scannedEntities.characterHits, scannedEntities.characterIds]);

  const radarWorlds = useMemo(() => {
    const sceneWorldSet = new Set<string>(chapScenes.flatMap((s) => s.worldIds));
    const seen = new Set<string>();
    const list: { entry: WorldEntry; proseHits: number; inScene: boolean }[] = [];
    for (const wid of scannedEntities.worldIds) {
      if (seen.has(wid)) continue;
      const entry = worldMap.get(wid);
      if (!entry) continue;
      seen.add(wid);
      list.push({ entry, proseHits: scannedEntities.worldHits[wid] ?? 1, inScene: sceneWorldSet.has(wid) });
    }
    for (const sc of chapScenes) {
      for (const wid of sc.worldIds) {
        if (seen.has(wid)) continue;
        const entry = worldMap.get(wid);
        if (!entry) continue;
        seen.add(wid);
        list.push({ entry, proseHits: 0, inScene: true });
      }
    }
    return list;
  }, [chapScenes, scannedEntities.worldHits, scannedEntities.worldIds, worldMap]);

  const radarFactions = useMemo(() => {
    const factionNames: string[] = [];
    const seen = new Set<string>();
    for (const { character } of radarCharacters) {
      const f = character.faction?.trim();
      if (!f || seen.has(f)) continue;
      seen.add(f);
      factionNames.push(f);
    }
    if (factionNames.length === 0) return [];
    const relations = data.factionRelations ?? [];
    return factionNames.map((name) => ({
      name,
      members: data.characters.filter((c) => c.faction?.trim() === name),
      worldEntry: data.worldEntries.find((w) => w.title.trim() === name) ?? null,
      relations: relations.filter((r) => r.sourceFaction.trim() === name || r.targetFaction.trim() === name),
    }));
  }, [data.characters, data.factionRelations, data.worldEntries, radarCharacters]);

  const foreshadowPlantChapterMap = useMemo(() => {
    const map = new Map<string, string>();
    const chapByScene = new Map<string, Chapter>();
    for (const ch of chapters) {
      for (const sid of ch.sceneIds) {
        if (!chapByScene.has(sid)) chapByScene.set(sid, ch);
      }
    }
    for (const t of data.foreshadowings ?? []) {
      const plant = t.milestones.find((m) => m.kind === 'plant');
      if (plant) {
        const ch = chapByScene.get(plant.sceneId);
        if (ch) map.set(t.id, ch.title);
      }
    }
    return map;
  }, [chapters, data.foreshadowings]);

  const hasChapterNotes = Boolean(chapter.notes?.trim() || chapter.hook?.trim());
  const hasDraftExcerpt = Boolean(chapter.draft?.trim());
  const draftWordCount = useMemo(
    () => (hasDraftExcerpt ? countManuscriptWords(chapter.draft ?? '') : 0),
    [chapter.draft, hasDraftExcerpt]
  );

  const currentForeshadowingCount =
    continuity?.current.foreshadowingMilestones.length ?? chapterForeshadowings.length;
  const openForeshadowingCount = continuity?.before.openForeshadowings.length ?? 0;
  const castTabCount = radarCharacters.length + currentForeshadowingCount;
  const loreTabCount = radarWorlds.length + (hasDraftExcerpt ? 1 : 0);
  const proseCharCount = scannedEntities.characterIds.length;
  const proseWorldCount = scannedEntities.worldIds.length;
  const activeChapterWordCount =
    activeWordCount !== undefined ? activeWordCount : (chapterStats[chapter.id]?.wordCount ?? 0);

  const safeFontSize = Math.min(20, Math.max(12, Math.round(fontSize)));
  const tabTextSize =
    locale === 'en'
      ? 'text-[length:clamp(11px,0.82em,14px)]'
      : 'text-[length:clamp(11px,0.86em,15px)]';

  const renderActFilterPills = (selectedAct: string, onSelectAct: (actId: string) => void) => {
    if (sortedActs.length === 0) return null;
    return (
      <ActFilterDropdown
        acts={sortedActs}
        value={selectedAct}
        onChange={onSelectAct}
        totalCount={chapters.length}
        actCounts={actChapterCounts}
        unassignedCount={unassignedActCount}
        unassignedValue={ACT_FILTER_UNASSIGNED}
        allLabel={tr('全部分卷', 'All volumes')}
        align="right"
        compact
      />
    );
  };

  const toggleNextLookahead = useCallback(() => setNextLookaheadOpen((v) => !v), []);

  return (
    <aside
      className={`flex flex-col h-full min-h-0 overflow-hidden ${className}`}
      style={{
        background: 'var(--bg-surface)',
        color: 'var(--text-ink)',
        fontSize: `${safeFontSize}px`,
        ['--prompter-fs' as string]: `${safeFontSize}px`,
      }}
    >
      {/* Unified Header: Quick Chapter Switcher + 4-Tab Switcher */}
      <div
        className="px-3 pt-2.5 pb-2.5 border-b space-y-2.5 shrink-0"
        style={{ borderColor: 'var(--border-ink)' }}
      >
        {/* Row 1: Quick Chapter Switch Bar + Collapse Button */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!prevChapter}
            onClick={() => {
              if (prevChapter) {
                setChapterPickerOpen(false);
                onSelectChapter(prevChapter.id);
              }
            }}
            className="p-1.5 rounded-lg border hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer disabled:cursor-default transition shrink-0"
            style={{
              borderColor: 'var(--border-ink)',
              background: 'var(--bg-canvas)',
              color: 'var(--text-muted)',
            }}
            title={
              prevChapter
                ? tr(`上一章：${prevChapter.title}`, `Previous: ${prevChapter.title}`)
                : tr('已是第一章', 'First chapter')
            }
            aria-label={tr('上一章', 'Previous chapter')}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          {/* Current Chapter Dropdown Selector + Inline Rename */}
          <div ref={pickerRef} className="relative flex-1 min-w-0">
            {isRenamingChapter ? (
              <div
                className="w-full flex items-center gap-1 px-2 py-1 rounded-lg border"
                style={{
                  borderColor: 'var(--accent-indigo)',
                  background: 'var(--bg-input)',
                  color: 'var(--text-ink)',
                }}
              >
                <span
                  className="font-mono-code text-[0.86em] font-medium shrink-0"
                  style={{ color: 'var(--accent-indigo)' }}
                >
                  {String(Math.max(0, activeChapterIdx) + 1).padStart(2, '0')}
                </span>
                <input
                  ref={renameInputRef}
                  type="text"
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onBlur={commitInlineRename}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitInlineRename();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      cancelInlineRename();
                    }
                  }}
                  placeholder={tr('输入章节名…', 'Chapter title…')}
                  className="flex-1 min-w-0 bg-transparent font-serif-editorial text-[1.02em] font-semibold outline-none"
                  style={{ color: 'var(--text-ink)' }}
                  aria-label={tr('重命名章节', 'Rename chapter')}
                />
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={commitInlineRename}
                  className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                  style={{ color: 'var(--accent-sage)' }}
                  title={tr('确认保存 (Enter)', 'Save (Enter)')}
                  aria-label={tr('确认重命名', 'Confirm rename')}
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={cancelInlineRename}
                  className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                  style={{ color: 'var(--text-faint)' }}
                  title={tr('取消 (Esc)', 'Cancel (Esc)')}
                  aria-label={tr('取消重命名', 'Cancel rename')}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div
                className="w-full flex items-center rounded-lg border transition overflow-hidden"
                style={{
                  borderColor: chapterPickerOpen
                    ? 'var(--accent-indigo)'
                    : 'var(--border-ink)',
                  background: 'var(--bg-canvas)',
                  color: 'var(--text-ink)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setChapterPickerOpen((v) => !v)}
                  onDoubleClick={(e) => {
                    if (!onRenameChapter) return;
                    e.stopPropagation();
                    startInlineRename();
                  }}
                  className="flex-1 min-w-0 flex items-center justify-between gap-1.5 px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)] cursor-pointer transition"
                  aria-expanded={chapterPickerOpen}
                  title={tr(
                    `${chapter.title || '未命名章节'} · ${chapter.sceneIds.length} 场 · ${activeChapterWordCount.toLocaleString()} 字${onRenameChapter ? '（双击或点右侧铅笔改名）' : ''}`,
                    `${chapter.title || 'Untitled chapter'} · ${chapter.sceneIds.length} scenes · ${activeChapterWordCount.toLocaleString()} chars${onRenameChapter ? ' (double-click or click pencil to rename)' : ''}`
                  )}
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span
                      className="font-mono-code text-[0.86em] font-medium shrink-0"
                      style={{ color: 'var(--accent-indigo)' }}
                    >
                      {String(Math.max(0, activeChapterIdx) + 1).padStart(2, '0')}
                    </span>
                    <span className="font-serif-editorial text-[1.05em] font-semibold truncate">
                      {chapter.title || tr('未命名章节', 'Untitled chapter')}
                    </span>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 transition-transform ${
                      chapterPickerOpen ? 'rotate-180' : ''
                    }`}
                    style={{ color: 'var(--text-muted)' }}
                  />
                </button>

                {onRenameChapter && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      startInlineRename();
                    }}
                    className="px-1.5 py-1.5 border-l hover:bg-[var(--bg-hover)] cursor-pointer transition shrink-0"
                    style={{
                      borderColor: 'var(--border-ink)',
                      color: 'var(--text-muted)',
                    }}
                    title={tr('修改章节名', 'Rename chapter')}
                    aria-label={tr('修改章节名', 'Rename chapter')}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {chapterPickerOpen && !isRenamingChapter && (
              <div
                className="absolute left-0 right-0 top-full mt-1.5 max-h-80 overflow-y-auto rounded-xl border p-1.5 z-50 space-y-1"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border-strong)',
                  boxShadow: 'var(--shadow-float)',
                }}
              >
                {(showChapterSearch || sortedActs.length > 0) && (
                  <div
                    className="sticky top-0 z-10 pb-1.5 mb-1 border-b space-y-1.5"
                    style={{
                      background: 'var(--bg-elevated)',
                      borderColor: 'var(--border-ink)',
                    }}
                  >
                    {showChapterSearch && (
                      <div
                        className="flex items-center gap-1.5 px-2 py-1 rounded-lg border"
                        style={{
                          background: 'var(--bg-input)',
                          borderColor: 'var(--border-input)',
                        }}
                      >
                        <Search
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: 'var(--text-faint)' }}
                        />
                        <input
                          type="text"
                          value={pickerQuery}
                          onChange={(e) => {
                            setPickerQuery(e.target.value);
                            setPickerFilterLimit(CHAPTER_PAGE_SIZE);
                          }}
                          placeholder={tr('快速过滤章节标题或序号…', 'Filter chapters by title or #…')}
                          className="flex-1 min-w-0 bg-transparent text-[0.95em] outline-none"
                          style={{ color: 'var(--text-ink)' }}
                        />
                        {pickerQuery && (
                          <button
                            type="button"
                            onClick={() => setPickerQuery('')}
                            className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                            style={{ color: 'var(--text-faint)' }}
                            aria-label={tr('清空搜索', 'Clear filter')}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                    {renderActFilterPills(pickerActFilter, (actId) => {
                      setPickerActFilter(actId);
                      setPickerFilterLimit(CHAPTER_PAGE_SIZE);
                    })}
                  </div>
                )}

                {pickerSlice.hiddenBefore > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setPickerWindow((prev) => ({
                        start: Math.max(0, prev.start - CHAPTER_PAGE_SIZE),
                        end: prev.end,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg text-[0.86em] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] text-center"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    {tr(
                      `显示更早章节（上方还有 ${pickerSlice.hiddenBefore} 章）`,
                      `Show earlier chapters (${pickerSlice.hiddenBefore} above)`
                    )}
                  </button>
                )}

                {pickerSlice.items.length === 0 ? (
                  <div
                    className="px-2.5 py-4 text-center text-[0.86em]"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {tr('未找到匹配章节', 'No matching chapters')}
                  </div>
                ) : (
                  pickerSlice.items.map(({ chap: ch, idx }) => {
                    const isCur = ch.id === chapter.id;
                    const isDirty = ch.id === dirtyChapterId;
                    const wc = isCur
                      ? activeChapterWordCount
                      : (chapterStats[ch.id]?.wordCount ?? 0);
                    const statusMeta = PLOT_STATUS_MAP[ch.status] ?? PLOT_STATUS_MAP.draft;
                    const resolvedActId = chapterActMap.get(ch.id) ?? null;
                    const actMeta = resolvedActId ? actMetaMap.get(resolvedActId) : undefined;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          setChapterPickerOpen(false);
                          onSelectChapter(ch.id);
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-lg cursor-pointer transition hover:bg-[var(--bg-hover)] space-y-1"
                        style={{
                          background: isCur ? 'var(--accent-indigo-soft)' : undefined,
                          color: 'var(--text-ink)',
                        }}
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full mt-1.5 shrink-0"
                            style={{ background: statusMeta.dotColor }}
                          />
                          <span
                            className="font-mono-code text-[0.86em] mt-0.5 shrink-0"
                            style={{
                              color: isCur ? 'var(--accent-indigo)' : 'var(--text-faint)',
                            }}
                          >
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="font-serif-editorial text-[1.05em] font-semibold leading-snug break-words flex-1 min-w-0">
                            {ch.title || tr('未命名章节', 'Untitled chapter')}
                          </span>
                          {isDirty && (
                            <span
                              className="w-2 h-2 rounded-full mt-1.5 shrink-0"
                              style={{ background: 'var(--accent-amber)' }}
                              title={tr('有未保存修改', 'Unsaved changes')}
                            />
                          )}
                        </div>
                        <div
                          className="pl-4 flex items-center justify-between gap-2 text-[0.84em]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="shrink-0">
                              {tr(`${ch.sceneIds.length} 场`, `${ch.sceneIds.length} scenes`)}
                            </span>
                            {actMeta && (
                              <span className="inline-flex items-center gap-1 truncate opacity-80">
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ background: actMeta.color }}
                                />
                                <span className="truncate">{actMeta.act.name}</span>
                              </span>
                            )}
                          </div>
                          <span className="font-mono-code shrink-0">
                            {tr(`${wc.toLocaleString()} 字`, `${wc.toLocaleString()} chars`)}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}

                {pickerSlice.hiddenAfter > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (pickerSlice.isFiltered) {
                        setPickerFilterLimit((n) => n + CHAPTER_PAGE_SIZE);
                      } else {
                        setPickerWindow((prev) => ({
                          start: prev.start,
                          end: Math.min(chapters.length, prev.end + CHAPTER_PAGE_SIZE),
                        }));
                      }
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg text-[0.86em] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] text-center"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    {tr(
                      `显示更多章节（剩余 ${pickerSlice.hiddenAfter} 章）`,
                      `Show more chapters (${pickerSlice.hiddenAfter} remaining)`
                    )}
                  </button>
                )}

                <div
                  className="pt-1.5 mt-1 border-t"
                  style={{ borderColor: 'var(--border-ink)' }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setChapterPickerOpen(false);
                      onAddChapter();
                    }}
                    className="w-full px-2.5 py-2 rounded-lg text-[0.86em] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition hover:bg-[var(--bg-hover)]"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    <Plus className="w-4 h-4" />
                    {tr('新建章节', 'New chapter')}
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!nextChapter}
            onClick={() => {
              if (nextChapter) {
                setChapterPickerOpen(false);
                onSelectChapter(nextChapter.id);
              }
            }}
            className="p-1.5 rounded-lg border hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer disabled:cursor-default transition shrink-0"
            style={{
              borderColor: 'var(--border-ink)',
              background: 'var(--bg-canvas)',
              color: 'var(--text-muted)',
            }}
            title={
              nextChapter
                ? tr(`下一章：${nextChapter.title}`, `Next: ${nextChapter.title}`)
                : tr('已是最后一章', 'Last chapter')
            }
            aria-label={tr('下一章', 'Next chapter')}
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg cursor-pointer hover:bg-[var(--bg-hover)] transition shrink-0"
              style={{ color: 'var(--text-muted)' }}
              title={tr('收起目录与作战台', 'Collapse sidebar')}
              aria-label={tr('收起目录与作战台', 'Collapse sidebar')}
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Row 2: 4-Tab Bar (目录 / 细纲 / 人物 / 设定) */}
        <div
          className="grid grid-cols-4 gap-1 p-1 rounded-xl"
          style={{ background: 'var(--bg-subtle)' }}
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'chapters'}
            onClick={() => setActiveTab('chapters')}
            className={`py-1.5 px-1 rounded-lg ${tabTextSize} font-medium cursor-pointer transition flex items-center justify-center gap-1 whitespace-nowrap min-w-0 overflow-hidden`}
            style={{
              background: activeTab === 'chapters' ? 'var(--bg-elevated)' : 'transparent',
              color: activeTab === 'chapters' ? 'var(--accent-indigo)' : 'var(--text-muted)',
              boxShadow: activeTab === 'chapters' ? 'var(--shadow-card)' : 'none',
            }}
          >
            <span className="truncate">{tr('目录', 'Chapters')}</span>
            {chapters.length > 0 && locale !== 'en' && (
              <span
                className="font-mono-code text-[0.92em] shrink-0"
                style={{
                  color: activeTab === 'chapters' ? 'var(--accent-indigo)' : 'var(--text-faint)',
                }}
              >
                {chapters.length}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'outline'}
            onClick={() => setActiveTab('outline')}
            className={`py-1.5 px-1 rounded-lg ${tabTextSize} font-medium cursor-pointer transition flex items-center justify-center gap-1 whitespace-nowrap min-w-0 overflow-hidden`}
            style={{
              background: activeTab === 'outline' ? 'var(--bg-elevated)' : 'transparent',
              color: activeTab === 'outline' ? 'var(--accent-indigo)' : 'var(--text-muted)',
              boxShadow: activeTab === 'outline' ? 'var(--shadow-card)' : 'none',
            }}
            title={
              beatStats.total > 0
                ? tr(
                    `桥段进度 ${beatStats.checked}/${beatStats.total}`,
                    `Beats ${beatStats.checked}/${beatStats.total}`
                  )
                : undefined
            }
          >
            <span className="truncate">{tr('细纲', 'Outline')}</span>
            {beatStats.total > 0 && locale !== 'en' && (
              <span
                className="font-mono-code text-[0.92em] shrink-0"
                style={{
                  color: beatStats.allDone ? 'var(--accent-sage)' : 'var(--text-faint)',
                }}
              >
                {beatStats.checked}/{beatStats.total}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'cast'}
            onClick={() => setActiveTab('cast')}
            className={`py-1.5 px-1 rounded-lg ${tabTextSize} font-medium cursor-pointer transition flex items-center justify-center gap-1 whitespace-nowrap min-w-0 overflow-hidden`}
            style={{
              background: activeTab === 'cast' ? 'var(--bg-elevated)' : 'transparent',
              color: activeTab === 'cast' ? 'var(--accent-indigo)' : 'var(--text-muted)',
              boxShadow: activeTab === 'cast' ? 'var(--shadow-card)' : 'none',
            }}
            title={
              proseCharCount > 0
                ? tr(
                    `正文实时提及 ${proseCharCount} 位角色`,
                    `${proseCharCount} cast mentioned in prose`
                  )
                : undefined
            }
          >
            <span className="truncate">{tr('人物', 'Cast')}</span>
            {castTabCount > 0 && (
              <span
                className="font-mono-code text-[0.92em] shrink-0"
                style={{
                  color: proseCharCount > 0 ? 'var(--accent-indigo)' : 'var(--text-faint)',
                }}
              >
                {castTabCount}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'lore'}
            onClick={() => setActiveTab('lore')}
            className={`py-1.5 px-1 rounded-lg ${tabTextSize} font-medium cursor-pointer transition flex items-center justify-center gap-1 whitespace-nowrap min-w-0 overflow-hidden`}
            style={{
              background: activeTab === 'lore' ? 'var(--bg-elevated)' : 'transparent',
              color: activeTab === 'lore' ? 'var(--accent-indigo)' : 'var(--text-muted)',
              boxShadow: activeTab === 'lore' ? 'var(--shadow-card)' : 'none',
            }}
            title={
              proseWorldCount > 0
                ? tr(
                    `正文实时提及 ${proseWorldCount} 条设定`,
                    `${proseWorldCount} lore entries mentioned in prose`
                  )
                : undefined
            }
          >
            <span className="truncate">{tr('设定', 'Lore')}</span>
            {loreTabCount > 0 && (
              <span
                className="font-mono-code text-[0.92em] shrink-0"
                style={{
                  color: proseWorldCount > 0 ? 'var(--accent-indigo)' : 'var(--text-faint)',
                }}
              >
                {loreTabCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {priorSearch && (
        <PrompterPriorSearchDrawer
          priorSearch={priorSearch}
          onClearPriorSearch={onClearPriorSearch}
          onSelectChapter={onSelectChapter}
        />
      )}

      {activeTab === 'chapters' ? (
        <PrompterChaptersTab
          chapters={chapters}
          activeChapterId={chapter.id}
          activeChapterIdx={activeChapterIdx}
          chapterStats={chapterStats}
          activeWordCount={activeWordCount}
          dirtyChapterId={dirtyChapterId}
          sortedActs={sortedActs}
          actMetaMap={actMetaMap}
          chapterActMap={chapterActMap}
          chapterInferredActMap={chapterInferredActMap}
          actChapterCounts={actChapterCounts}
          unassignedActCount={unassignedActCount}
          onSelectChapter={onSelectChapter}
          onAddChapter={onAddChapter}
        />
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4">
          {activeTab === 'outline' && (
            <PrompterOutlineTab
              data={data}
              chapters={chapters}
              chapter={chapter}
              chapScenes={chapScenes}
              trackMap={trackMap}
              checkedBeatSet={checkedBeatSet}
              beatStats={beatStats}
              sceneForeshadowingMap={sceneForeshadowingMap}
              foreshadowPlantChapterMap={foreshadowPlantChapterMap}
              hasChapterNotes={hasChapterNotes}
              prevChapterTail={prevChapterTail}
              continuity={continuity}
              nextLookaheadOpen={nextLookaheadOpen}
              onToggleNextLookahead={toggleNextLookahead}
              onSelectChapter={onSelectChapter}
              onToggleBeatKey={onToggleBeatKey}
              onInsertText={onInsertText}
              onSetInspector={onSetInspector}
              onJumpToChapters={onJumpToChapters}
              onUpdatePlotCard={onUpdatePlotCard}
              onAttachPlotToChapter={onAttachPlotToChapter}
              onCreatePlotInChapter={onCreatePlotInChapter}
              onCopyChapterBrief={onCopyChapterBrief}
            />
          )}

          {activeTab === 'cast' && (
            <PrompterCastTab
              chapterId={chapter.id}
              continuity={continuity}
              mergedCharStates={mergedCharStates}
              chapterForeshadowings={chapterForeshadowings}
              currentForeshadowingCount={currentForeshadowingCount}
              openForeshadowingCount={openForeshadowingCount}
              foreshadowPlantChapterMap={foreshadowPlantChapterMap}
              radarCharacters={radarCharacters}
              radarFactions={radarFactions}
              proseCharCount={proseCharCount}
              worldMap={worldMap}
              nextLookaheadOpen={nextLookaheadOpen}
              onToggleNextLookahead={toggleNextLookahead}
              onSelectChapter={onSelectChapter}
              onSetInspector={onSetInspector}
              onInsertText={onInsertText}
              onSearchPriorMentions={onSearchPriorMentions}
            />
          )}

          {activeTab === 'lore' && (
            <PrompterLoreTab
              chapter={chapter}
              continuity={continuity}
              mergedWorldStates={mergedWorldStates}
              radarWorlds={radarWorlds}
              proseWorldCount={proseWorldCount}
              hasDraftExcerpt={hasDraftExcerpt}
              draftWordCount={draftWordCount}
              onInsertText={onInsertText}
              onSetInspector={onSetInspector}
              onSearchPriorMentions={onSearchPriorMentions}
            />
          )}
        </div>
      )}
    </aside>
  );
};

export const WritingPrompterPanel = React.memo(WritingPrompterPanelImpl);
WritingPrompterPanel.displayName = 'WritingPrompterPanel';
