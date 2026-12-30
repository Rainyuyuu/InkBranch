import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BookMarked,
  BookOpen,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  FileText,
  Flag,
  History,
  LayoutList,
  Lightbulb,
  Loader2,
  PanelLeftClose,
  Pencil,
  Pin,
  Plus,
  Quote,
  Radar,
  Search,
  Shield,
  Sparkles,
  Square,
  UserPlus,
  X,
} from 'lucide-react';
import type { ManuscriptEntityScanResult } from '../../lib/manuscriptScanner';
import type { PriorMentionChapterResult } from '../../lib/priorMentionSearch';
import {
  analyzeChapterContinuity,
  countManuscriptWords,
  resolveChapterActId,
} from '../../lib/storyAnalytics';
import {
  FORESHADOWING_KIND_MAP,
  getForeshadowingKindLabel,
  getPlotStatusLabel,
  PLOT_STATUS_MAP,
  TRACK_COLORS,
} from '../../lib/storyConstants';
import { useInspirations } from '../../store/InspirationContext';
import { useI18n } from '../../store/SettingsContext';
import type {
  Chapter,
  Character,
  ForeshadowingMilestone,
  ForeshadowingThread,
  InspectorTarget,
  NovelData,
  PlotCard,
  TimelineAct,
  TimelineTrack,
  WorldEntry,
} from '../../types/novel';
import { ActFilterDropdown } from '../ActFilterDropdown';
import { MentionRichText } from '../MentionField';
import type { ChapterManuscriptStat } from './WritingChapterSidebar';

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

type PrompterTab = 'chapters' | 'outline' | 'cast' | 'lore';

const CHAPTER_PAGE_SIZE = 80;
const CHAPTER_SEARCH_THRESHOLD = 8;
const ACT_FILTER_ALL = 'all';
const ACT_FILTER_UNASSIGNED = '__unassigned__';

function computeChapterWindow(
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

interface ForeshadowingItem {
  thread: ForeshadowingThread;
  milestone: ForeshadowingMilestone;
  scene: PlotCard;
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
  const { items: inspirationItems, loading: inspirationsLoading } = useInspirations();

  const [activeTab, setActiveTab] = useState<PrompterTab>('outline');
  const [inspQuery, setInspQuery] = useState('');
  const [chapterPickerOpen, setChapterPickerOpen] = useState(false);
  const [dirQuery, setDirQuery] = useState('');
  const [dirActFilter, setDirActFilter] = useState<string>(ACT_FILTER_ALL);
  const [dirFilterLimit, setDirFilterLimit] = useState(CHAPTER_PAGE_SIZE);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerActFilter, setPickerActFilter] = useState<string>(ACT_FILTER_ALL);
  const [pickerFilterLimit, setPickerFilterLimit] = useState(CHAPTER_PAGE_SIZE);

  // Inline chapter title rename state
  const [isRenamingChapter, setIsRenamingChapter] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const renameSettledRef = useRef(false);

  // Three-stage continuity UI states
  const [beforeStatesOpen, setBeforeStatesOpen] = useState(false);
  const [beforeWorldStatesOpen, setBeforeWorldStatesOpen] = useState(false);
  const [showOtherBeforeChars, setShowOtherBeforeChars] = useState(false);
  const [showOtherBeforeWorlds, setShowOtherBeforeWorlds] = useState(false);
  const [expandedHistoryKeys, setExpandedHistoryKeys] = useState<Record<string, boolean>>({});
  const [currentChangesOpen, setCurrentChangesOpen] = useState(false);
  const [nextLookaheadOpen, setNextLookaheadOpen] = useState(false);

  // Compact collapsible cast / faction / lore / excerpt / inspiration states
  const [expandedCastIds, setExpandedCastIds] = useState<Set<string>>(() => new Set());
  const [expandedFactionNames, setExpandedFactionNames] = useState<Set<string>>(() => new Set());
  const [expandedWorldIds, setExpandedWorldIds] = useState<Set<string>>(() => new Set());
  const [expandedInspIds, setExpandedInspIds] = useState<Set<string>>(() => new Set());
  const [draftExcerptOpen, setDraftExcerptOpen] = useState(false);

  // Handoff brief inline editing & quick attach states
  const [prevTailOpen, setPrevTailOpen] = useState(false);
  const [editingPlotId, setEditingPlotId] = useState<string | null>(null);
  const [editingPlotDraft, setEditingPlotDraft] = useState('');
  const [attachPickerOpen, setAttachPickerOpen] = useState(false);
  const [attachQuery, setAttachQuery] = useState('');
  const [newPlotInputOpen, setNewPlotInputOpen] = useState(false);
  const [newPlotTitleDraft, setNewPlotTitleDraft] = useState('');

  const pickerRef = useRef<HTMLDivElement | null>(null);

  // Exit inline rename & reset per-chapter transient expand states when switching chapters
  useEffect(() => {
    setIsRenamingChapter(false);
    setExpandedHistoryKeys({});
    setShowOtherBeforeChars(false);
    setShowOtherBeforeWorlds(false);
    setBeforeWorldStatesOpen(false);
    setPrevTailOpen(false);
    setNextLookaheadOpen(false);
    setExpandedCastIds(new Set());
    setExpandedFactionNames(new Set());
    setExpandedWorldIds(new Set());
    setExpandedInspIds(new Set());
    setDraftExcerptOpen(false);
    setEditingPlotId(null);
    setAttachPickerOpen(false);
    setNewPlotInputOpen(false);
  }, [chapter.id]);

  // Focus & select text when entering inline rename mode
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

  const toggleHistoryKey = useCallback((key: string) => {
    setExpandedHistoryKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const toggleSetId = useCallback(
    (setter: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) => {
      setter((prev) => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        return next;
      });
    },
    []
  );

  // Close quick chapter picker on outside click or Escape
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

  // Sorted acts & chapter-to-act resolution metadata
  const sortedActs = useMemo(
    () => [...data.acts].sort((a, b) => a.order - b.order),
    [data.acts]
  );

  const actMetaMap = useMemo(() => {
    const map = new Map<string, { act: TimelineAct; color: string; index: number }>();
    sortedActs.forEach((act, idx) => {
      map.set(act.id, {
        act,
        color: TRACK_COLORS[idx % TRACK_COLORS.length],
        index: idx,
      });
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

        if (resolved) {
          counts.set(resolved, (counts.get(resolved) ?? 0) + 1);
        } else {
          unassigned += 1;
        }
      }

      return {
        chapterActMap: resolvedMap,
        chapterInferredActMap: inferredMap,
        actChapterCounts: counts,
        unassignedActCount: unassigned,
      };
    }, [chapters, data]);

  // Reset invalid act filters if acts changed
  useEffect(() => {
    if (
      dirActFilter !== ACT_FILTER_ALL &&
      dirActFilter !== ACT_FILTER_UNASSIGNED &&
      !actMetaMap.has(dirActFilter)
    ) {
      setDirActFilter(ACT_FILTER_ALL);
    }
    if (dirActFilter === ACT_FILTER_UNASSIGNED && unassignedActCount === 0) {
      setDirActFilter(ACT_FILTER_ALL);
    }
  }, [actMetaMap, dirActFilter, unassignedActCount]);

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

  // Three-stage chapter continuity analysis
  const continuity = useMemo(
    () => analyzeChapterContinuity(chapter.id, data),
    [chapter.id, data]
  );

  // Merge before-chapter character states and current-chapter changes per character
  const mergedCharStates = useMemo(() => {
    if (!continuity) return [];
    type PriorCategory = (typeof continuity.before.characterStates)[number]['categories'][number];
    type CurrentChange = (typeof continuity.current.stateChanges)[number];
    interface MergedCharEntry {
      characterId: string;
      characterName: string;
      characterColor: string;
      inCurrentChapter: boolean;
      inNextChapter: boolean;
      priorCategories: PriorCategory[];
      currentChanges: CurrentChange[];
    }
    const map = new Map<string, MergedCharEntry>();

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

  // Merge before-chapter world states and current-chapter world changes per world entry
  const mergedWorldStates = useMemo(() => {
    if (!continuity) return [];
    type PriorCategory = (typeof continuity.before.worldStates)[number]['categories'][number];
    type CurrentChange = (typeof continuity.current.worldStateChanges)[number];
    interface MergedWorldEntry {
      worldId: string;
      worldTitle: string;
      worldCategory: string;
      inCurrentChapter: boolean;
      inNextChapter: boolean;
      priorCategories: PriorCategory[];
      currentChanges: CurrentChange[];
    }
    const map = new Map<string, MergedWorldEntry>();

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

  // Active chapter position & neighbors
  const activeChapterIdx = useMemo(
    () => chapters.findIndex((c) => c.id === chapter.id),
    [chapter.id, chapters]
  );
  const prevChapter = activeChapterIdx > 0 ? chapters[activeChapterIdx - 1] : null;
  const nextChapter =
    activeChapterIdx >= 0 && activeChapterIdx < chapters.length - 1
      ? chapters[activeChapterIdx + 1]
      : null;

  // Progressive chapter window state for large books (> 80 chapters) & search threshold (> 8 chapters)
  const isLargeChapterList = chapters.length > CHAPTER_PAGE_SIZE;
  const showChapterSearch = chapters.length > CHAPTER_SEARCH_THRESHOLD;
  const [dirWindow, setDirWindow] = useState<{ start: number; end: number }>(() =>
    computeChapterWindow(chapters.length, activeChapterIdx, CHAPTER_PAGE_SIZE)
  );
  const [pickerWindow, setPickerWindow] = useState<{ start: number; end: number }>(() =>
    computeChapterWindow(chapters.length, activeChapterIdx, CHAPTER_PAGE_SIZE)
  );

  // Keep active chapter inside directory window when switching chapters or chapter list changes
  useEffect(() => {
    setDirWindow((prev) => {
      if (chapters.length <= CHAPTER_PAGE_SIZE) {
        return prev.start === 0 && prev.end === chapters.length
          ? prev
          : { start: 0, end: chapters.length };
      }
      const clampedEnd = Math.min(chapters.length, Math.max(prev.end, CHAPTER_PAGE_SIZE));
      const clampedStart = Math.min(prev.start, Math.max(0, clampedEnd - CHAPTER_PAGE_SIZE));
      if (activeChapterIdx >= clampedStart && activeChapterIdx < clampedEnd) {
        return prev.start === clampedStart && prev.end === clampedEnd
          ? prev
          : { start: clampedStart, end: clampedEnd };
      }
      return computeChapterWindow(chapters.length, activeChapterIdx, CHAPTER_PAGE_SIZE);
    });
  }, [activeChapterIdx, chapters.length]);

  // Reset picker progressive window, act filter & search when opened
  useEffect(() => {
    if (!chapterPickerOpen) return;
    setPickerQuery('');
    setPickerActFilter(ACT_FILTER_ALL);
    setPickerFilterLimit(CHAPTER_PAGE_SIZE);
    setPickerWindow(computeChapterWindow(chapters.length, activeChapterIdx, CHAPTER_PAGE_SIZE));
  }, [activeChapterIdx, chapterPickerOpen, chapters.length]);

  // Reset directory filter limit when query or act filter changes
  useEffect(() => {
    setDirFilterLimit(CHAPTER_PAGE_SIZE);
  }, [dirActFilter, dirQuery]);

  const matchesActFilter = useCallback(
    (chapId: string, filter: string): boolean => {
      if (filter === ACT_FILTER_ALL) return true;
      const resolved = chapterActMap.get(chapId) ?? null;
      if (filter === ACT_FILTER_UNASSIGNED) return resolved === null;
      return resolved === filter;
    },
    [chapterActMap]
  );

  // Indexed chapter list for directory tab (filtered or windowed)
  const directorySlice = useMemo(() => {
    const q = dirQuery.trim().toLowerCase();
    const hasFilter = Boolean(q) || dirActFilter !== ACT_FILTER_ALL;
    if (hasFilter) {
      const matched: { chap: Chapter; idx: number }[] = [];
      for (let idx = 0; idx < chapters.length; idx += 1) {
        const chap = chapters[idx];
        if (!matchesActFilter(chap.id, dirActFilter)) continue;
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
        items: matched.slice(0, dirFilterLimit),
        hiddenBefore: 0,
        hiddenAfter: Math.max(0, matched.length - dirFilterLimit),
        totalMatched: matched.length,
        isFiltered: true,
      };
    }

    if (!isLargeChapterList) {
      return {
        items: chapters.map((chap, idx) => ({ chap, idx })),
        hiddenBefore: 0,
        hiddenAfter: 0,
        totalMatched: chapters.length,
        isFiltered: false,
      };
    }

    const start = Math.max(0, Math.min(dirWindow.start, chapters.length));
    const end = Math.max(start, Math.min(dirWindow.end, chapters.length));
    const items: { chap: Chapter; idx: number }[] = [];
    for (let idx = start; idx < end; idx += 1) {
      items.push({ chap: chapters[idx], idx });
    }
    return {
      items,
      hiddenBefore: start,
      hiddenAfter: Math.max(0, chapters.length - end),
      totalMatched: chapters.length,
      isFiltered: false,
    };
  }, [
    chapters,
    dirActFilter,
    dirFilterLimit,
    dirQuery,
    dirWindow.end,
    dirWindow.start,
    isLargeChapterList,
    matchesActFilter,
  ]);

  // Indexed chapter list for top chapter picker dropdown (only computed while open)
  const pickerSlice = useMemo(() => {
    if (!chapterPickerOpen) {
      return {
        items: [] as { chap: Chapter; idx: number }[],
        hiddenBefore: 0,
        hiddenAfter: 0,
        isFiltered: false,
      };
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
      return {
        items: chapters.map((chap, idx) => ({ chap, idx })),
        hiddenBefore: 0,
        hiddenAfter: 0,
        isFiltered: false,
      };
    }

    const start = Math.max(0, Math.min(pickerWindow.start, chapters.length));
    const end = Math.max(start, Math.min(pickerWindow.end, chapters.length));
    const items: { chap: Chapter; idx: number }[] = [];
    for (let idx = start; idx < end; idx += 1) {
      items.push({ chap: chapters[idx], idx });
    }
    return {
      items,
      hiddenBefore: start,
      hiddenAfter: Math.max(0, chapters.length - end),
      isFiltered: false,
    };
  }, [
    chapterPickerOpen,
    chapters,
    isLargeChapterList,
    matchesActFilter,
    pickerActFilter,
    pickerFilterLimit,
    pickerQuery,
    pickerWindow.end,
    pickerWindow.start,
  ]);

  // Base manuscript word count across all chapters (only recalculates when chapterStats changes)
  const baseTotalWordCount = useMemo(() => {
    let sum = 0;
    for (const chap of chapters) {
      const stat = chapterStats[chap.id];
      if (stat && stat.wordCount > 0) {
        sum += stat.wordCount;
      }
    }
    return sum;
  }, [chapters, chapterStats]);

  // Live total manuscript word count incorporating O(1) active chapter delta during typing
  const totalWordCount = useMemo(() => {
    if (activeWordCount === undefined) return baseTotalWordCount;
    const storedActiveWords = chapterStats[chapter.id]?.wordCount ?? 0;
    return Math.max(0, baseTotalWordCount - storedActiveWords + activeWordCount);
  }, [activeWordCount, baseTotalWordCount, chapter.id, chapterStats]);

  // Fast entity lookup maps
  const sceneMap = useMemo(
    () => new Map<string, PlotCard>(data.plotCards.map((s) => [s.id, s])),
    [data.plotCards]
  );

  const trackMap = useMemo(
    () => new Map<string, TimelineTrack>(data.tracks.map((t) => [t.id, t])),
    [data.tracks]
  );

  const charMap = useMemo(
    () => new Map<string, Character>(data.characters.map((c) => [c.id, c])),
    [data.characters]
  );

  const worldMap = useMemo(
    () => new Map<string, WorldEntry>(data.worldEntries.map((w) => [w.id, w])),
    [data.worldEntries]
  );

  // Ordered scenes belonging to this chapter
  const chapScenes = useMemo(
    () =>
      chapter.sceneIds
        .map((sid) => sceneMap.get(sid))
        .filter((s): s is PlotCard => Boolean(s)),
    [chapter.sceneIds, sceneMap]
  );

  // Checked beats progress calculation
  const checkedBeatSet = useMemo(
    () => new Set<string>(chapter.checkedBeatKeys ?? []),
    [chapter.checkedBeatKeys]
  );

  const beatStats = useMemo(() => {
    let total = 0;
    let checked = 0;
    for (const sc of chapScenes) {
      for (let bi = 0; bi < sc.beats.length; bi += 1) {
        total += 1;
        if (checkedBeatSet.has(`${sc.id}::${bi}`)) {
          checked += 1;
        }
      }
    }
    const percent = total > 0 ? Math.round((checked / total) * 100) : 0;
    return {
      total,
      checked,
      percent,
      allDone: total > 0 && checked === total,
    };
  }, [chapScenes, checkedBeatSet]);

  // Foreshadowings indexed by scene and ordered by chapter scene order
  const { sceneForeshadowingMap, chapterForeshadowings } = useMemo(() => {
    const byScene = new Map<string, ForeshadowingItem[]>();
    const orderIndex = new Map<string, number>();
    chapScenes.forEach((sc, idx) => {
      if (!orderIndex.has(sc.id)) {
        orderIndex.set(sc.id, idx);
      }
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
        if (list) {
          list.push(entry);
        } else {
          byScene.set(milestone.sceneId, [entry]);
        }
      }
    }

    allItems.sort(
      (a, b) =>
        (orderIndex.get(a.scene.id) ?? 9999) - (orderIndex.get(b.scene.id) ?? 9999)
    );

    return { sceneForeshadowingMap: byScene, chapterForeshadowings: allItems };
  }, [chapScenes, data.foreshadowings, sceneMap]);

  // Anti-retcon character radar: prose-mentioned first, then chapter-tagged
  const radarCharacters = useMemo(() => {
    const sceneCharSet = new Set<string>(chapScenes.flatMap((s) => s.characterIds));
    const seen = new Set<string>();
    const list: { character: Character; proseHits: number; inScene: boolean }[] = [];

    for (const cid of scannedEntities.characterIds) {
      if (seen.has(cid)) continue;
      const ch = charMap.get(cid);
      if (!ch) continue;
      seen.add(cid);
      list.push({
        character: ch,
        proseHits: scannedEntities.characterHits[cid] ?? 1,
        inScene: sceneCharSet.has(cid),
      });
    }

    for (const sc of chapScenes) {
      for (const cid of sc.characterIds) {
        if (seen.has(cid)) continue;
        const ch = charMap.get(cid);
        if (!ch) continue;
        seen.add(cid);
        list.push({
          character: ch,
          proseHits: 0,
          inScene: true,
        });
      }
    }

    return list;
  }, [chapScenes, charMap, scannedEntities.characterHits, scannedEntities.characterIds]);

  // World entries radar: prose-mentioned first, then chapter-linked
  const radarWorlds = useMemo(() => {
    const sceneWorldSet = new Set<string>(chapScenes.flatMap((s) => s.worldIds));
    const seen = new Set<string>();
    const list: { entry: WorldEntry; proseHits: number; inScene: boolean }[] = [];

    for (const wid of scannedEntities.worldIds) {
      if (seen.has(wid)) continue;
      const entry = worldMap.get(wid);
      if (!entry) continue;
      seen.add(wid);
      list.push({
        entry,
        proseHits: scannedEntities.worldHits[wid] ?? 1,
        inScene: sceneWorldSet.has(wid),
      });
    }

    for (const sc of chapScenes) {
      for (const wid of sc.worldIds) {
        if (seen.has(wid)) continue;
        const entry = worldMap.get(wid);
        if (!entry) continue;
        seen.add(wid);
        list.push({
          entry,
          proseHits: 0,
          inScene: true,
        });
      }
    }

    return list;
  }, [chapScenes, scannedEntities.worldHits, scannedEntities.worldIds, worldMap]);

  // Automatic faction intelligence derived from chapter/prose characters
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
    return factionNames.map((name) => {
      const members = data.characters.filter((c) => c.faction?.trim() === name);
      const worldEntry =
        data.worldEntries.find((w) => w.title.trim() === name) ?? null;
      const relatedRels = relations.filter(
        (r) => r.sourceFaction.trim() === name || r.targetFaction.trim() === name
      );
      return { name, members, worldEntry, relations: relatedRels };
    });
  }, [data.characters, data.factionRelations, data.worldEntries, radarCharacters]);

  // Map foreshadowing threadId -> earliest chapter title where it was planted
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

  // Plot cards not yet attached to this chapter (for "+ 挂入情节" inline picker)
  const attachablePlots = useMemo(() => {
    const attachedSet = new Set(chapter.sceneIds);
    const allAssigned = new Set<string>();
    for (const ch of chapters) {
      for (const sid of ch.sceneIds) allAssigned.add(sid);
    }
    const q = attachQuery.trim().toLowerCase();
    return data.plotCards
      .filter((p) => !attachedSet.has(p.id))
      .filter((p) => {
        if (!q) return true;
        return (
          p.title.toLowerCase().includes(q) ||
          p.summary.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const ua = allAssigned.has(a.id) ? 1 : 0;
        const ub = allAssigned.has(b.id) ? 1 : 0;
        if (ua !== ub) return ua - ub;
        return (a.order ?? 0) - (b.order ?? 0);
      })
      .slice(0, 30);
  }, [attachQuery, chapter.sceneIds, chapters, data.plotCards]);

  // Cross-book inspiration quick search (unarchived, pinned first, recent 5 by default)
  const filteredInspirations = useMemo(() => {
    const active = inspirationItems
      .filter((it) => !it.archived)
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });

    const q = inspQuery.trim().toLowerCase();
    if (!q) {
      return active.slice(0, 5);
    }

    return active
      .filter((it) => {
        if (it.title.toLowerCase().includes(q)) return true;
        if (it.content.toLowerCase().includes(q)) return true;
        if (it.bookScope.toLowerCase().includes(q)) return true;
        return it.tags.some((t) => t.toLowerCase().includes(q));
      })
      .slice(0, 20);
  }, [inspQuery, inspirationItems]);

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

  const renderActFilterPills = (
    selectedAct: string,
    onSelectAct: (actId: string) => void
  ) => {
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

  const renderNextLookaheadCard = () => {
    const next = continuity?.next;
    if (!next) return null;

    const firstNextScene = next.scenes[0] ?? null;
    const hasHandoff = Boolean(
      next.transitionOut || next.notes.trim() || next.hook.trim() || firstNextScene
    );
    const hasChanges = next.upcomingStateChanges.length > 0;
    const hasWorldChanges = next.upcomingWorldStateChanges.length > 0;
    const hasForeshadowings = next.upcomingForeshadowings.length > 0;
    const hasMovements = next.characterMovements.length > 0;
    const hasAnyContent =
      hasHandoff || hasChanges || hasWorldChanges || hasForeshadowings || hasMovements;
    const totalUpcomingChanges =
      next.upcomingStateChanges.length + next.upcomingWorldStateChanges.length;

    return (
      <section
        className="rounded-xl border overflow-hidden"
        style={{
          background:
            'color-mix(in srgb, var(--accent-indigo-soft) 35%, var(--bg-canvas))',
          borderColor:
            'color-mix(in srgb, var(--accent-indigo) 28%, var(--border-ink))',
        }}
      >
        <div
          className="px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-[var(--bg-hover)] transition"
          onClick={() => setNextLookaheadOpen((v) => !v)}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Compass
              className="w-4 h-4 shrink-0"
              style={{ color: 'var(--accent-indigo)' }}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="text-[0.86em] font-semibold shrink-0"
                  style={{ color: 'var(--accent-indigo)' }}
                >
                  {tr('下一章预告', 'Next chapter')}
                </span>
                <span
                  className="text-[0.86em] shrink-0"
                  style={{ color: 'var(--text-faint)' }}
                >
                  ·
                </span>
                <span className="font-serif-editorial text-[0.95em] font-semibold truncate">
                  {next.chapterTitle || tr('未命名章节', 'Untitled chapter')}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!nextLookaheadOpen && (hasForeshadowings || totalUpcomingChanges > 0) && (
              <span
                className="hidden sm:inline text-[0.76em] font-mono-code px-1.5 py-0.5 rounded"
                style={{
                  background: 'var(--bg-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                {[
                  hasForeshadowings ? tr(`伏笔 ${next.upcomingForeshadowings.length}`, `C ${next.upcomingForeshadowings.length}`) : '',
                  totalUpcomingChanges > 0 ? tr(`变动 ${totalUpcomingChanges}`, `S ${totalUpcomingChanges}`) : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectChapter(next.chapterId);
              }}
              className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md text-[0.78em] font-medium cursor-pointer transition hover:opacity-85"
              style={{
                background: 'var(--accent-indigo-soft)',
                color: 'var(--accent-indigo)',
              }}
              title={tr(`切换到下一章：${next.chapterTitle}`, `Switch to ${next.chapterTitle}`)}
            >
              <span>{tr('前往', 'Go')}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
            <ChevronDown
              className={`w-4 h-4 transition-transform ${nextLookaheadOpen ? 'rotate-180' : ''}`}
              style={{ color: 'var(--text-muted)' }}
            />
          </div>
        </div>

        {nextLookaheadOpen && (
          <div
            className="px-3.5 pb-3.5 pt-2.5 border-t space-y-3"
            style={{ borderColor: 'color-mix(in srgb, var(--accent-indigo) 16%, var(--border-ink))' }}
          >
            {!hasAnyContent ? (
              <p className="text-[0.9em]" style={{ color: 'var(--text-faint)' }}>
                {tr(
                  '下一章暂未编排细纲、状态变动或备注。',
                  'No scenes, state changes, or notes planned in the next chapter yet.'
                )}
              </p>
            ) : (
              <>
                {/* Handoff & Opening Scene */}
                {hasHandoff && (
                  <div className="space-y-2">
                    {next.transitionOut && (
                      <div
                        className="px-2.5 py-2 rounded-lg text-[0.92em] leading-relaxed break-words border border-dashed"
                        style={{
                          background: 'var(--bg-surface)',
                          borderColor: 'var(--border-strong)',
                        }}
                      >
                        <span
                          className="text-[0.84em] font-semibold mr-1.5"
                          style={{ color: 'var(--accent-indigo)' }}
                        >
                          {tr('本章末场转场', 'Transition out')}
                        </span>
                        <MentionRichText text={next.transitionOut} />
                      </div>
                    )}

                    {(next.notes.trim() || next.hook.trim()) && (
                      <div
                        className="px-2.5 py-2 rounded-lg text-[0.92em] leading-relaxed break-words space-y-1"
                        style={{ background: 'var(--bg-surface)' }}
                      >
                        {next.notes.trim() && (
                          <div>
                            <span
                              className="text-[0.84em] font-semibold mr-1.5"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {tr('下章备注', 'Next notes')}
                            </span>
                            <MentionRichText text={next.notes.trim()} />
                          </div>
                        )}
                        {next.hook.trim() && (
                          <div style={{ color: 'var(--text-muted)' }}>
                            <span
                              className="text-[0.84em] font-semibold mr-1.5"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {tr('钩子/补充', 'Hook')}
                            </span>
                            <MentionRichText text={next.hook.trim()} />
                          </div>
                        )}
                      </div>
                    )}

                    {firstNextScene && (
                      <div
                        className="px-2.5 py-2 rounded-lg border space-y-1"
                        style={{
                          background: 'var(--bg-surface)',
                          borderColor: 'var(--border-ink)',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <span
                              className="text-[0.8em] font-semibold px-1.5 py-0.5 rounded shrink-0"
                              style={{
                                background: 'var(--bg-subtle)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              {tr('下章首场', 'Opening scene')}
                            </span>
                            <button
                              type="button"
                              onClick={() => onSetInspector({ kind: 'plot', id: firstNextScene.id })}
                              className="font-serif-editorial text-[0.95em] font-semibold truncate hover:underline cursor-pointer text-left"
                              style={{ color: 'var(--text-ink)' }}
                            >
                              {firstNextScene.title || tr('未命名情节', 'Untitled plot')}
                            </button>
                          </div>
                          {next.scenes.length > 1 && (
                            <span
                              className="font-mono-code text-[0.8em] shrink-0"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {tr(`共 ${next.scenes.length} 场`, `${next.scenes.length} scenes`)}
                            </span>
                          )}
                        </div>
                        {firstNextScene.summary.trim() && (
                          <div
                            className="text-[0.9em] leading-relaxed line-clamp-2 break-words"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <MentionRichText text={firstNextScene.summary.trim()} />
                          </div>
                        )}
                        {firstNextScene.firstBeat && (
                          <div
                            className="text-[0.88em] leading-relaxed break-words flex items-start gap-1.5 pt-0.5"
                            style={{ color: 'var(--text-ink)' }}
                          >
                            <span
                              className="text-[0.84em] font-semibold shrink-0"
                              style={{ color: 'var(--accent-indigo)' }}
                            >
                              {tr('首条桥段：', 'Beat 1: ')}
                            </span>
                            <span className="flex-1 min-w-0 line-clamp-2">
                              <MentionRichText text={firstNextScene.firstBeat} />
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Upcoming Character State Changes */}
                {hasChanges && (
                  <div className="space-y-1.5">
                    <div
                      className="text-[0.84em] font-semibold flex items-center gap-1.5"
                      style={{ color: 'var(--accent-indigo)' }}
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      {tr(
                        `下章角色状态预告 (${next.upcomingStateChanges.length})`,
                        `Upcoming state changes (${next.upcomingStateChanges.length})`
                      )}
                    </div>
                    <div className="space-y-1.5">
                      {next.upcomingStateChanges.map((item) => (
                        <div
                          key={item.changeId}
                          className="px-2.5 py-2 rounded-lg border text-[0.92em] leading-relaxed space-y-1"
                          style={{
                            background: item.isCurrentChapterChar
                              ? 'color-mix(in srgb, var(--accent-amber-soft) 55%, var(--bg-surface))'
                              : 'var(--bg-surface)',
                            borderColor: item.isCurrentChapterChar
                              ? 'color-mix(in srgb, var(--accent-amber) 35%, var(--border-ink))'
                              : 'var(--border-ink)',
                          }}
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ background: item.characterColor }}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                onSetInspector({ kind: 'character', id: item.characterId })
                              }
                              className="font-semibold hover:underline cursor-pointer"
                            >
                              {item.characterName}
                            </button>
                            <span
                              className="px-1.5 py-0.2 rounded text-[0.84em] font-medium"
                              style={{
                                background: 'var(--accent-indigo-soft)',
                                color: 'var(--accent-indigo)',
                              }}
                            >
                              {item.category}
                            </span>
                            {item.isCurrentChapterChar && (
                              <span
                                className="px-1.5 py-0.2 rounded-full text-[0.78em] font-semibold"
                                style={{
                                  background: 'var(--accent-amber-soft)',
                                  color: 'var(--accent-amber)',
                                }}
                              >
                                {tr('本章出场 · 可提前铺垫', 'In this ch. · Foreshadow')}
                              </span>
                            )}
                          </div>
                          <div className="break-words" style={{ color: 'var(--text-ink)' }}>
                            <MentionRichText text={item.detail} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Upcoming World State Changes */}
                {hasWorldChanges && (
                  <div className="space-y-1.5">
                    <div
                      className="text-[0.84em] font-semibold flex items-center gap-1.5"
                      style={{ color: 'var(--accent-amber)' }}
                    >
                      <BookOpen className="w-3.5 h-3.5 shrink-0" />
                      {tr(
                        `下章设定状态预告 (${next.upcomingWorldStateChanges.length})`,
                        `Upcoming lore changes (${next.upcomingWorldStateChanges.length})`
                      )}
                    </div>
                    <div className="space-y-1.5">
                      {next.upcomingWorldStateChanges.map((item) => (
                        <div
                          key={item.changeId}
                          className="px-2.5 py-2 rounded-lg border text-[0.92em] leading-relaxed space-y-1"
                          style={{
                            background: item.isCurrentChapterWorld
                              ? 'color-mix(in srgb, var(--accent-amber-soft) 55%, var(--bg-surface))'
                              : 'var(--bg-surface)',
                            borderColor: item.isCurrentChapterWorld
                              ? 'color-mix(in srgb, var(--accent-amber) 35%, var(--border-ink))'
                              : 'var(--border-ink)',
                          }}
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <BookOpen
                              className="w-3 h-3 shrink-0"
                              style={{ color: 'var(--accent-amber)' }}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                onSetInspector({ kind: 'world', id: item.worldId })
                              }
                              className="font-semibold hover:underline cursor-pointer"
                            >
                              {item.worldTitle}
                            </button>
                            <span
                              className="px-1.5 py-0.2 rounded text-[0.84em] font-medium"
                              style={{
                                background: 'var(--accent-amber-soft)',
                                color: 'var(--accent-amber)',
                              }}
                            >
                              {item.category}
                            </span>
                            {item.isCurrentChapterWorld && (
                              <span
                                className="px-1.5 py-0.2 rounded-full text-[0.78em] font-semibold"
                                style={{
                                  background: 'var(--accent-amber-soft)',
                                  color: 'var(--accent-amber)',
                                }}
                              >
                                {tr('本章关联 · 可提前铺垫', 'In this ch. · Foreshadow')}
                              </span>
                            )}
                          </div>
                          <div className="break-words" style={{ color: 'var(--text-ink)' }}>
                            <MentionRichText text={item.detail} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Upcoming Foreshadowings */}
                {hasForeshadowings && (
                  <div className="space-y-1.5">
                    <div
                      className="text-[0.84em] font-semibold flex items-center gap-1.5"
                      style={{ color: 'var(--accent-vermilion)' }}
                    >
                      <Flag className="w-3.5 h-3.5 shrink-0" />
                      {tr(
                        `下章伏笔预告 (${next.upcomingForeshadowings.length})`,
                        `Upcoming foreshadowings (${next.upcomingForeshadowings.length})`
                      )}
                    </div>
                    <div className="space-y-1.5">
                      {next.upcomingForeshadowings.map((m) => {
                        const kindMeta = FORESHADOWING_KIND_MAP[m.kind];
                        const isPriority = m.kind === 'payoff' || m.kind === 'hint';
                        const badgeText =
                          m.kind === 'payoff'
                            ? tr('即将回收', 'Payoff next')
                            : m.kind === 'hint'
                              ? tr('即将推进', 'Hint next')
                              : tr('下章埋坑', 'Plant next');
                        return (
                          <div
                            key={m.milestoneId}
                            className="px-2.5 py-2 rounded-lg border text-[0.92em] leading-relaxed space-y-1"
                            style={{
                              background: isPriority
                                ? `color-mix(in srgb, ${kindMeta?.color ?? '#436E5A'} 10%, var(--bg-surface))`
                                : 'var(--bg-surface)',
                              borderColor: isPriority
                                ? `color-mix(in srgb, ${kindMeta?.color ?? '#436E5A'} 32%, var(--border-ink))`
                                : 'var(--border-ink)',
                            }}
                          >
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className="px-1.5 py-0.5 rounded text-[0.8em] font-semibold text-white shrink-0"
                                style={{ background: kindMeta?.color ?? 'var(--accent-vermilion)' }}
                              >
                                {badgeText}
                              </span>
                              <span className="font-semibold break-words">{m.threadTitle}</span>
                            </div>
                            {m.note.trim() && (
                              <div className="break-words" style={{ color: 'var(--text-muted)' }}>
                                <MentionRichText text={m.note.trim()} />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Character Movements (Debut / Return) */}
                {hasMovements && (
                  <div className="space-y-1.5">
                    <div
                      className="text-[0.84em] font-semibold flex items-center gap-1.5"
                      style={{ color: 'var(--accent-sage)' }}
                    >
                      <UserPlus className="w-3.5 h-3.5 shrink-0" />
                      {tr(
                        `下章人物动向 (${next.characterMovements.length})`,
                        `Upcoming cast movements (${next.characterMovements.length})`
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {next.characterMovements.map((mv) => (
                        <button
                          key={mv.characterId}
                          type="button"
                          onClick={() =>
                            onSetInspector({ kind: 'character', id: mv.characterId })
                          }
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[0.86em] cursor-pointer transition hover:border-[var(--accent-indigo)]"
                          style={{
                            background: 'var(--bg-surface)',
                            borderColor: 'var(--border-ink)',
                          }}
                          title={
                            mv.kind === 'return' && mv.lastSeenChapterTitle
                              ? tr(
                                  `上次出场：${mv.lastSeenChapterTitle}`,
                                  `Last seen: ${mv.lastSeenChapterTitle}`
                                )
                              : mv.characterRole || undefined
                          }
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ background: mv.characterColor }}
                          />
                          <span className="font-medium">{mv.characterName}</span>
                          <span
                            className="px-1.5 py-0.2 rounded-full text-[0.82em] font-semibold"
                            style={{
                              background:
                                mv.kind === 'debut'
                                  ? 'var(--accent-sage-soft)'
                                  : 'var(--accent-amber-soft)',
                              color:
                                mv.kind === 'debut'
                                  ? 'var(--accent-sage)'
                                  : 'var(--accent-amber)',
                            }}
                          >
                            {mv.kind === 'debut'
                              ? tr('新登场', 'Debut')
                              : tr(
                                  `阔别 ${mv.gapChapters ?? 1} 章回归`,
                                  `Returns after ${mv.gapChapters ?? 1} ch.`
                                )}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>
    );
  };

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

      {/* Inline Prior-Mention Search Drawer (查前文) */}
      {priorSearch && (
        <div
          className="border-b px-3.5 py-2.5 space-y-2 max-h-64 overflow-y-auto shrink-0"
          style={{
            borderColor: 'var(--border-strong)',
            background: 'var(--bg-canvas)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 text-[0.9em] font-semibold">
              <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
              <span className="truncate">
                {tr(`前文速查：「${priorSearch.query}」`, `History: "${priorSearch.query}"`)}
              </span>
              {!priorSearch.loading && (
                <span
                  className="text-[0.82em] font-mono-code shrink-0"
                  style={{ color: 'var(--text-faint)' }}
                >
                  {priorSearch.results.length}
                </span>
              )}
            </div>
            {onClearPriorSearch && (
              <button
                type="button"
                onClick={onClearPriorSearch}
                className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                style={{ color: 'var(--text-muted)' }}
                aria-label={tr('关闭前文速查', 'Close history search')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {priorSearch.loading ? (
            <div className="py-3 flex items-center justify-center gap-1.5 text-[0.88em]" style={{ color: 'var(--text-faint)' }}>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{tr('正在检索其他章节…', 'Searching chapters…')}</span>
            </div>
          ) : priorSearch.results.length === 0 ? (
            <p className="py-2 text-[0.88em] text-center" style={{ color: 'var(--text-faint)' }}>
              {tr(`前文暂未提及「${priorSearch.query}」`, `No mentions of "${priorSearch.query}" found`)}
            </p>
          ) : (
            <div className="space-y-2">
              {priorSearch.results.map((res) => (
                <div
                  key={res.chapterId}
                  className="p-2 rounded-lg border space-y-1.5"
                  style={{
                    background: 'var(--bg-surface)',
                    borderColor: 'var(--border-ink)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectChapter(res.chapterId)}
                      className="text-[0.88em] font-semibold truncate cursor-pointer hover:underline text-left"
                      style={{ color: 'var(--accent-indigo)' }}
                    >
                      {res.chapterTitle}
                    </button>
                    <span className="flex items-center gap-1 shrink-0">
                      {!res.isPrior && (
                        <span
                          className="px-1.5 py-0.2 rounded text-[0.75em]"
                          style={{ background: 'var(--bg-subtle)', color: 'var(--text-faint)' }}
                        >
                          {tr('后续', 'Later')}
                        </span>
                      )}
                      <span
                        className="text-[0.78em] font-mono-code"
                        style={{ color: 'var(--text-faint)' }}
                      >
                        ×{res.totalHits}
                      </span>
                    </span>
                  </div>
                  <div className="space-y-1">
                    {res.snippets.map((sn, si) => (
                      <p
                        key={si}
                        className="text-[0.84em] leading-relaxed break-words"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {sn.before}
                        <mark
                          className="px-0.5 rounded font-semibold"
                          style={{
                            background: 'var(--accent-amber-soft)',
                            color: 'var(--text-ink)',
                          }}
                        >
                          {sn.match}
                        </mark>
                        {sn.after}
                      </p>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 1: CHAPTERS DIRECTORY ================= */}
      {activeTab === 'chapters' ? (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Directory Top Bar */}
          <div className="relative z-20 px-3 pt-2 pb-1.5 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <BookMarked
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: 'var(--accent-indigo)' }}
              />
              <span className="text-[0.88em] font-semibold truncate">
                {tr('全书章节目录', 'Book Chapters')}
              </span>
              <span
                className="font-mono-code text-[0.82em] px-1.5 py-0.2 rounded shrink-0"
                style={{
                  background: 'var(--bg-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                {chapters.length}
              </span>
            </div>
            {renderActFilterPills(dirActFilter, setDirActFilter)}
          </div>

          {/* Quick Search (> 8 chapters) */}
          {showChapterSearch && (
            <div className="px-3 pb-2 shrink-0">
              <div
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border"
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
                  value={dirQuery}
                  onChange={(e) => setDirQuery(e.target.value)}
                  placeholder={tr('快速过滤章节标题或序号…', 'Filter chapters by title or #…')}
                  className="flex-1 min-w-0 bg-transparent text-[0.95em] outline-none"
                  style={{ color: 'var(--text-ink)' }}
                />
                {dirQuery && (
                  <button
                    type="button"
                    onClick={() => setDirQuery('')}
                    className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                    style={{ color: 'var(--text-faint)' }}
                    aria-label={tr('清空搜索', 'Clear filter')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Scrollable Chapter List */}
          <div className="flex-1 min-h-0 overflow-y-auto px-2.5 pb-2 space-y-1">
            {chapters.length === 0 ? (
              <div className="px-4 py-10 flex flex-col items-center justify-center text-center gap-3">
                <BookMarked
                  className="w-8 h-8 opacity-30"
                  style={{ color: 'var(--text-muted)' }}
                />
                <p
                  className="text-[1em] leading-relaxed"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {tr('还没有章节，新建一章开始落笔', 'No chapters yet. Create one to start writing.')}
                </p>
                <button
                  type="button"
                  onClick={onAddChapter}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[0.86em] font-semibold text-white cursor-pointer transition hover:opacity-90"
                  style={{ background: 'var(--accent-indigo)' }}
                >
                  <Plus className="w-4 h-4" />
                  {tr('新建章节', 'New chapter')}
                </button>
              </div>
            ) : directorySlice.items.length === 0 ? (
              <div
                className="px-4 py-8 text-center text-[0.86em] rounded-xl border border-dashed"
                style={{ color: 'var(--text-faint)', borderColor: 'var(--border-ink)' }}
              >
                {tr('未找到匹配的章节', 'No matching chapters found')}
              </div>
            ) : (
              <>
                {directorySlice.hiddenBefore > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setDirWindow((prev) => ({
                        start: Math.max(0, prev.start - CHAPTER_PAGE_SIZE),
                        end: prev.end,
                      }))
                    }
                    className="w-full py-2 px-3 rounded-xl border border-dashed text-[0.86em] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)]"
                    style={{
                      borderColor: 'var(--border-strong)',
                      color: 'var(--accent-indigo)',
                    }}
                  >
                    {tr(
                      `显示更早章节（上方还有 ${directorySlice.hiddenBefore} 章）`,
                      `Show earlier chapters (${directorySlice.hiddenBefore} above)`
                    )}
                  </button>
                )}

                {directorySlice.items.map(({ chap, idx }) => {
                  const isActive = chap.id === chapter.id;
                  const isDirty = chap.id === dirtyChapterId;
                  const stat = chapterStats[chap.id];
                  const wordCount = isActive ? activeChapterWordCount : (stat?.wordCount ?? 0);
                  const hasLinkedFile = Boolean(chap.linkedNotePath) || Boolean(stat?.exists);
                  const statusMeta = PLOT_STATUS_MAP[chap.status] ?? PLOT_STATUS_MAP.draft;
                  const statusLabel = getPlotStatusLabel(chap.status, locale);
                  const targetWords =
                    typeof chap.targetWords === 'number' && chap.targetWords > 0
                      ? chap.targetWords
                      : 0;
                  const progressPct =
                    targetWords > 0
                      ? Math.min(100, Math.round((wordCount / targetWords) * 100))
                      : 0;
                  const goalReached = targetWords > 0 && wordCount >= targetWords;
                  const indexLabel = String(idx + 1).padStart(2, '0');

                  return (
                    <div
                      key={chap.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectChapter(chap.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectChapter(chap.id);
                        }
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg cursor-pointer transition relative overflow-hidden group flex items-center gap-1.5 ${
                        isActive ? '' : 'hover:border-[var(--accent-indigo)]'
                      }`}
                      style={{
                        background: isActive ? 'var(--accent-indigo-soft)' : 'var(--bg-canvas)',
                        border: isActive
                          ? '1px solid color-mix(in srgb, var(--accent-indigo) 34%, transparent)'
                          : '1px solid var(--border-ink)',
                      }}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ background: statusMeta.dotColor }}
                        title={statusLabel}
                      />
                      <span
                        className="font-mono-code text-[0.82em] font-medium shrink-0"
                        style={{
                          color: isActive ? 'var(--accent-indigo)' : 'var(--text-faint)',
                        }}
                      >
                        {indexLabel}
                      </span>
                      <span
                        className={`font-serif-editorial text-[0.95em] font-medium truncate flex-1 min-w-0 ${
                          chap.status === 'cut' ? 'line-through opacity-65' : ''
                        }`}
                        style={{ color: 'var(--text-ink)' }}
                        title={chap.title}
                      >
                        {chap.title || tr('未命名章节', 'Untitled chapter')}
                      </span>
                      {isDirty && (
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: 'var(--accent-amber)' }}
                          title={tr('有未保存修改', 'Unsaved changes')}
                        />
                      )}

                      <div
                        className="flex items-center gap-1.5 shrink-0 text-[0.8em]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <span className="hidden sm:inline opacity-70 shrink-0 whitespace-nowrap">
                          {tr(`${chap.sceneIds.length}场`, `${chap.sceneIds.length}p`)}
                        </span>

                        <span
                          className="font-mono-code shrink-0 whitespace-nowrap"
                          style={{
                            color: goalReached
                              ? 'var(--accent-sage)'
                              : wordCount > 0
                                ? 'var(--text-muted)'
                                : 'var(--text-faint)',
                          }}
                          title={
                            targetWords > 0
                              ? tr(
                                  `当前 ${wordCount.toLocaleString()} / 目标 ${targetWords.toLocaleString()} 字 (${progressPct}%)`,
                                  `${wordCount.toLocaleString()} / ${targetWords.toLocaleString()} goal (${progressPct}%)`
                                )
                              : undefined
                          }
                        >
                          {targetWords > 0
                            ? `${wordCount.toLocaleString()}/${targetWords >= 1000 ? `${Math.round(targetWords / 100) / 10}k` : targetWords}`
                            : tr(`${wordCount.toLocaleString()}字`, `${wordCount.toLocaleString()}`)}
                        </span>

                        {hasLinkedFile && (
                          <span
                            className="inline-flex items-center shrink-0"
                            style={{ color: 'var(--text-faint)' }}
                            title={
                              chap.linkedNotePath
                                ? tr(
                                    `已关联正文：${chap.linkedNotePath}`,
                                    `Linked manuscript: ${chap.linkedNotePath}`
                                  )
                                : tr('已关联正文文件', 'Linked manuscript file')
                            }
                          >
                            <FileText className="w-3 h-3 opacity-65" />
                          </span>
                        )}
                      </div>

                      {targetWords > 0 && wordCount > 0 && (
                        <div
                          className="absolute inset-x-0 bottom-0 h-[2px] pointer-events-none"
                          style={{ background: 'color-mix(in srgb, var(--border-ink) 65%, transparent)' }}
                        >
                          <div
                            className="h-full transition-[width] duration-200"
                            style={{
                              width: `${progressPct}%`,
                              background: goalReached
                                ? 'var(--accent-sage)'
                                : 'var(--accent-indigo)',
                            }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}

                {directorySlice.hiddenAfter > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (directorySlice.isFiltered) {
                        setDirFilterLimit((n) => n + CHAPTER_PAGE_SIZE);
                      } else {
                        setDirWindow((prev) => ({
                          start: prev.start,
                          end: Math.min(chapters.length, prev.end + CHAPTER_PAGE_SIZE),
                        }));
                      }
                    }}
                    className="w-full py-2 px-3 rounded-xl border border-dashed text-[0.86em] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)]"
                    style={{
                      borderColor: 'var(--border-strong)',
                      color: 'var(--accent-indigo)',
                    }}
                  >
                    {tr(
                      `显示更多章节（剩余 ${directorySlice.hiddenAfter} 章）`,
                      `Show more chapters (${directorySlice.hiddenAfter} remaining)`
                    )}
                  </button>
                )}
              </>
            )}
          </div>

          {/* Fixed Bottom Manuscript Summary Bar */}
          <div
            className="px-3 py-2 border-t flex items-center justify-between gap-2 shrink-0"
            style={{
              borderColor: 'var(--border-ink)',
              background: 'var(--bg-canvas)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[0.86em] shrink-0" style={{ color: 'var(--text-muted)' }}>
                {tr('全书正文', 'Manuscript total')}
              </span>
              <span
                className="font-mono-code text-[0.92em] font-semibold truncate"
                style={{ color: 'var(--text-ink)' }}
              >
                {tr(
                  `${totalWordCount.toLocaleString()} 字`,
                  `${totalWordCount.toLocaleString()} chars`
                )}
              </span>
            </div>

            <button
              type="button"
              onClick={onAddChapter}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[0.86em] font-medium text-white cursor-pointer transition hover:opacity-90 shrink-0"
              style={{ background: 'var(--accent-indigo)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              {tr('新建章节', 'New chapter')}
            </button>
          </div>
        </div>
      ) : (
        /* ================= SCROLLABLE BODY FOR OUTLINE / CAST / LORE ================= */
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4">
          {/* ================= TAB 2: OUTLINE ================= */}
          {activeTab === 'outline' && (
            <>
              {/* Previous Chapter Tail Peek (上章接茬) */}
              {prevChapterTail && (prevChapterTail.tailText || prevChapterTail.hook) && (
                <div
                  className="rounded-xl border overflow-hidden"
                  style={{
                    background: 'var(--bg-canvas)',
                    borderColor: 'var(--border-ink)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setPrevTailOpen((v) => !v)}
                    className="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-[0.88em] cursor-pointer hover:bg-[var(--bg-hover)] transition"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      {prevTailOpen ? (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <Quote className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
                      <span className="font-medium truncate">
                        {tr('上章接茬：', 'Prev tail: ')}
                        {prevChapterTail.chapterTitle}
                      </span>
                    </span>
                    <span className="text-[0.82em] shrink-0" style={{ color: 'var(--text-faint)' }}>
                      {prevTailOpen ? tr('收起', 'Hide') : tr('展开', 'Peek')}
                    </span>
                  </button>
                  {prevTailOpen && (
                    <div
                      className="px-3.5 pb-3 pt-2 border-t space-y-2 text-[0.92em]"
                      style={{ borderColor: 'var(--border-ink)' }}
                    >
                      {prevChapterTail.tailText && (
                        <p
                          className="leading-relaxed whitespace-pre-wrap break-words font-serif-editorial"
                          style={{ color: 'var(--text-ink)' }}
                        >
                          {prevChapterTail.tailText}
                        </p>
                      )}
                      {prevChapterTail.hook && (
                        <div
                          className="px-2.5 py-1.5 rounded-lg text-[0.88em] leading-relaxed"
                          style={{
                            background: 'var(--accent-amber-soft)',
                            color: 'var(--text-ink)',
                          }}
                        >
                          <span className="font-semibold mr-1" style={{ color: 'var(--accent-amber)' }}>
                            {tr('章尾钩子：', 'Hook: ')}
                          </span>
                          {prevChapterTail.hook}
                        </div>
                      )}
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => onSelectChapter(prevChapterTail.chapterId)}
                          className="text-[0.84em] font-medium cursor-pointer hover:underline"
                          style={{ color: 'var(--accent-indigo)' }}
                        >
                          {tr('跳去上一章 →', 'Open previous chapter →')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Unified Compact Chapter Brief (合成细纲单) */}
              {chapScenes.length === 0 ? (
                <div className="space-y-2">
                  {(hasChapterNotes) && (
                    <div
                      className="rounded-xl px-3 py-2 border text-[0.9em] leading-snug space-y-1"
                      style={{
                        background: 'var(--bg-canvas)',
                        borderColor: 'var(--border-ink)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {chapter.notes?.trim() && (
                        <div>
                          <span className="text-[0.84em] font-semibold mr-1.5" style={{ color: 'var(--text-faint)' }}>
                            {tr('备注', 'Note')}
                          </span>
                          <MentionRichText text={chapter.notes.trim()} />
                        </div>
                      )}
                      {chapter.hook?.trim() && (
                        <div>
                          <span className="text-[0.84em] font-semibold mr-1.5" style={{ color: 'var(--text-faint)' }}>
                            {tr('钩子', 'Hook')}
                          </span>
                          <MentionRichText text={chapter.hook.trim()} />
                        </div>
                      )}
                    </div>
                  )}
                  <div
                    className="rounded-xl p-5 text-center space-y-2.5"
                    style={{
                      background: 'var(--bg-canvas)',
                      border: '1px dashed var(--border-strong)',
                    }}
                  >
                    <LayoutList
                      className="w-6 h-6 mx-auto opacity-40"
                      style={{ color: 'var(--text-muted)' }}
                    />
                    <div className="space-y-1">
                      <p className="font-serif-editorial font-semibold text-[1em]">
                        {tr('本章尚未编排任何情节', 'No plots assigned to this chapter')}
                      </p>
                      <p
                        className="text-[0.9em] leading-relaxed"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {tr(
                          '可直接挂入已有情节或新建细纲，也可以前往「编排」视图批量拖拽。',
                          'Attach an existing plot or create one below, or switch to Compose to drag and drop.'
                        )}
                      </p>
                    </div>
                    {onJumpToChapters && (
                      <button
                        type="button"
                        onClick={onJumpToChapters}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[0.84em] font-semibold text-white cursor-pointer transition hover:opacity-90"
                        style={{ background: 'var(--accent-indigo)' }}
                      >
                        <LayoutList className="w-3.5 h-3.5" />
                        {tr('前往章节编排', 'Go to Chapters')}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div
                  className="rounded-xl border divide-y overflow-hidden"
                  style={{
                    background: 'var(--bg-canvas)',
                    borderColor: 'var(--border-ink)',
                  }}
                >
                  {/* Slim Top Strip: chapter note + inline mini beat progress */}
                  {(hasChapterNotes || beatStats.total > 0) && (
                    <div
                      className="px-3 py-2 flex items-start justify-between gap-2 text-[0.88em]"
                      style={{
                        background: 'var(--bg-subtle)',
                        borderColor: 'var(--border-ink)',
                      }}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5 leading-snug">
                        {chapter.notes?.trim() && (
                          <div className="break-words" style={{ color: 'var(--text-ink)' }}>
                            <span
                              className="text-[0.84em] font-semibold mr-1.5"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {tr('备注', 'Note')}
                            </span>
                            <MentionRichText text={chapter.notes.trim()} />
                          </div>
                        )}
                        {chapter.hook?.trim() && (
                          <div className="break-words" style={{ color: 'var(--text-muted)' }}>
                            <span
                              className="text-[0.84em] font-semibold mr-1.5"
                              style={{ color: 'var(--accent-amber)' }}
                            >
                              {tr('钩子', 'Hook')}
                            </span>
                            <MentionRichText text={chapter.hook.trim()} />
                          </div>
                        )}
                      </div>

                      {beatStats.total > 0 && (
                        <div
                          className="shrink-0 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[0.82em] font-medium"
                          style={{
                            background: beatStats.allDone
                              ? 'var(--accent-sage-soft)'
                              : 'var(--bg-elevated)',
                            color: beatStats.allDone
                              ? 'var(--accent-sage)'
                              : 'var(--text-muted)',
                            border: '1px solid var(--border-ink)',
                          }}
                        >
                          {beatStats.allDone && <CheckCircle2 className="w-3 h-3 shrink-0" />}
                          <span className="font-mono-code whitespace-nowrap">
                            {beatStats.checked}/{beatStats.total}
                          </span>
                          <span
                            className="w-10 h-1.5 rounded-full overflow-hidden shrink-0"
                            style={{ background: 'var(--bg-subtle)' }}
                          >
                            <span
                              className="block h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${beatStats.percent}%`,
                                background: beatStats.allDone
                                  ? 'var(--accent-sage)'
                                  : 'var(--accent-indigo)',
                              }}
                            />
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Synthesized Continuous Plot Sections */}
                  {chapScenes.map((sc, idx) => {
                    const track = trackMap.get(sc.trackId);
                    const accentColor = track?.color || 'var(--accent-indigo)';
                    const directive = chapter.sceneDirectives?.[sc.id];
                    const sceneForeshadowings = sceneForeshadowingMap.get(sc.id) ?? [];
                    const isLastScene = idx === chapScenes.length - 1;
                    const transitionOut = directive?.transitionOut?.trim();

                    return (
                      <div key={`${sc.id}-${idx}`} className="flex flex-col">
                        <article
                          className="group/sc px-3 py-2 space-y-1 transition-colors hover:bg-[var(--bg-hover)]/45"
                          style={{
                            boxShadow: `inset 3px 0 0 ${accentColor}`,
                            borderColor: 'var(--border-ink)',
                          }}
                        >
                          {/* 1-line Plot Header */}
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="font-mono-code text-[0.82em] font-semibold shrink-0 select-none"
                              style={{ color: accentColor }}
                            >
                              {String(idx + 1).padStart(2, '0')}.
                            </span>
                            <h4 className="font-serif-editorial font-semibold text-[0.98em] leading-snug truncate">
                              {sc.title || tr('未命名情节', 'Untitled plot')}
                            </h4>
                            {sc.timeLabel && (
                              <span
                                className="px-1.5 py-0.2 rounded text-[0.78em] shrink-0 hidden sm:inline truncate max-w-[110px]"
                                style={{
                                  background: 'var(--bg-subtle)',
                                  color: 'var(--text-faint)',
                                }}
                              >
                                {sc.timeLabel}
                              </span>
                            )}
                            <div className="ml-auto flex items-center gap-0.5 shrink-0">
                              {onUpdatePlotCard && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdatePlotCard(sc.id, {
                                      status: sc.status === 'locked' ? 'draft' : 'locked',
                                    })
                                  }
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[0.74em] font-medium cursor-pointer transition hover:opacity-85 whitespace-nowrap"
                                  style={
                                    sc.status === 'locked'
                                      ? {
                                          background: 'var(--accent-sage-soft)',
                                          color: 'var(--accent-sage)',
                                        }
                                      : {
                                          background: 'var(--bg-subtle)',
                                          color: 'var(--text-muted)',
                                        }
                                  }
                                  title={
                                    sc.status === 'locked'
                                      ? tr('已标为写完，点击恢复为细纲', 'Completed — click to mark as draft')
                                      : tr('标为已写完（同步到画布、清单和进程图）', 'Mark written (syncs across Plot views)')
                                  }
                                >
                                  <Check className="w-2.5 h-2.5" />
                                  <span>{sc.status === 'locked' ? tr('已写完', 'Done') : tr('写完', 'Done')}</span>
                                </button>
                              )}
                              {onUpdatePlotCard && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPlotId(sc.id);
                                    setEditingPlotDraft(sc.summary ?? '');
                                  }}
                                  className="p-1 rounded opacity-0 group-hover/sc:opacity-100 focus:opacity-100 cursor-pointer hover:bg-[var(--bg-subtle)] transition shrink-0"
                                  style={{ color: 'var(--text-muted)' }}
                                  title={tr('就地修改细纲', 'Quick edit summary')}
                                  aria-label={tr('就地修改细纲', 'Quick edit summary')}
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onSetInspector({ kind: 'plot', id: sc.id })}
                                className="p-1 rounded opacity-0 group-hover/sc:opacity-100 focus:opacity-100 cursor-pointer hover:bg-[var(--bg-subtle)] transition shrink-0"
                                style={{ color: 'var(--text-muted)' }}
                                title={tr('打开情节工作台 ↗', 'Open Plot Workbench ↗')}
                                aria-label={tr('打开情节工作台', 'Open Plot Workbench')}
                              >
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Compact Plot Summary (inline editable) */}
                          {editingPlotId === sc.id && onUpdatePlotCard ? (
                            <div className="space-y-1 pt-0.5">
                              <textarea
                                value={editingPlotDraft}
                                onChange={(e) => setEditingPlotDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') {
                                    e.preventDefault();
                                    setEditingPlotId(null);
                                  } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                    e.preventDefault();
                                    onUpdatePlotCard(sc.id, { summary: editingPlotDraft.trim() });
                                    setEditingPlotId(null);
                                  }
                                }}
                                rows={3}
                                autoFocus
                                className="w-full px-2.5 py-1.5 rounded-lg text-[0.92em] leading-snug outline-none resize-y"
                                style={{
                                  background: 'var(--bg-input)',
                                  border: '1px solid var(--border-strong)',
                                  color: 'var(--text-ink)',
                                }}
                                placeholder={tr('输入情节细纲…', 'Enter plot summary…')}
                              />
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingPlotId(null)}
                                  className="px-2 py-0.5 rounded-md text-[0.8em] cursor-pointer hover:bg-[var(--bg-hover)]"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {tr('取消', 'Cancel')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onUpdatePlotCard(sc.id, { summary: editingPlotDraft.trim() });
                                    setEditingPlotId(null);
                                  }}
                                  className="px-2 py-0.5 rounded-md text-[0.8em] font-medium text-white cursor-pointer hover:opacity-90"
                                  style={{ background: 'var(--accent-indigo)' }}
                                >
                                  {tr('保存', 'Save')}
                                </button>
                              </div>
                            </div>
                          ) : sc.summary?.trim() ? (
                            <div
                              className="text-[0.94em] leading-snug whitespace-pre-wrap break-words pl-5"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <MentionRichText text={sc.summary.trim()} />
                            </div>
                          ) : null}

                          {/* Tight Checkable Beats */}
                          {sc.beats.length > 0 && (
                            <div className="space-y-0.5 pl-5">
                              {sc.beats.map((beat, bi) => {
                                const beatKey = `${sc.id}::${bi}`;
                                const isChecked = checkedBeatSet.has(beatKey);
                                return (
                                  <div
                                    key={beatKey}
                                    onClick={() => onToggleBeatKey(beatKey)}
                                    className="flex items-start gap-2 px-1.5 py-0.5 -mx-1.5 rounded-md hover:bg-[var(--bg-subtle)] transition cursor-pointer"
                                  >
                                    <button
                                      type="button"
                                      role="checkbox"
                                      aria-checked={isChecked}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onToggleBeatKey(beatKey);
                                      }}
                                      className="mt-0.5 shrink-0 cursor-pointer transition"
                                      style={{
                                        color: isChecked
                                          ? 'var(--accent-sage)'
                                          : 'var(--text-faint)',
                                      }}
                                      aria-label={
                                        isChecked
                                          ? tr('取消完成该桥段', 'Mark beat incomplete')
                                          : tr('勾选完成该桥段', 'Mark beat complete')
                                      }
                                    >
                                      {isChecked ? (
                                        <CheckSquare className="w-3.5 h-3.5" />
                                      ) : (
                                        <Square className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                    <span
                                      className={`flex-1 min-w-0 text-[0.92em] leading-snug break-words transition ${
                                        isChecked ? 'line-through opacity-55' : ''
                                      }`}
                                      style={{
                                        color: isChecked
                                          ? 'var(--text-faint)'
                                          : 'var(--text-ink)',
                                      }}
                                    >
                                      <MentionRichText text={beat} />
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Compact Chapter-specific Note */}
                          {directive?.note?.trim() && (
                            <div
                              className="ml-5 px-2.5 py-1 rounded-md text-[0.88em] leading-snug break-words"
                              style={{
                                background: 'var(--bg-subtle)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              <span
                                className="text-[0.84em] font-semibold mr-1.5"
                                style={{ color: 'var(--text-faint)' }}
                              >
                                {tr('备注', 'Note')}
                              </span>
                              <MentionRichText text={directive.note.trim()} />
                            </div>
                          )}

                          {/* Compact Foreshadowing Badges */}
                          {sceneForeshadowings.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 pl-5 pt-0.5">
                              {sceneForeshadowings.map(({ thread, milestone }) => {
                                const kindMeta = FORESHADOWING_KIND_MAP[milestone.kind];
                                const color = kindMeta?.color ?? 'var(--accent-vermilion)';
                                const plantChapTitle =
                                  milestone.kind !== 'plant'
                                    ? foreshadowPlantChapterMap.get(thread.id)
                                    : undefined;
                                return (
                                  <span
                                    key={milestone.id}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full text-[0.78em] font-medium max-w-full"
                                    style={{
                                      background: `color-mix(in srgb, ${color} 12%, transparent)`,
                                      color,
                                      border: `1px solid color-mix(in srgb, ${color} 24%, transparent)`,
                                    }}
                                    title={
                                      [
                                        milestone.note || thread.summary || thread.title,
                                        plantChapTitle
                                          ? tr(`埋坑于：${plantChapTitle}`, `Planted in: ${plantChapTitle}`)
                                          : '',
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')
                                    }
                                  >
                                    <span className="font-semibold shrink-0">
                                      [{getForeshadowingKindLabel(milestone.kind, locale)}]
                                    </span>
                                    <span className="truncate">{thread.title}</span>
                                    {plantChapTitle && (
                                      <span className="text-[0.82em] opacity-70 shrink-0 hidden sm:inline">
                                        · {plantChapTitle.split('·')[0].trim()}
                                      </span>
                                    )}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </article>

                        {/* Slim Inline Transition Divider */}
                        {!isLastScene && transitionOut && (
                          <div
                            className="flex items-center gap-1.5 px-3 py-1 border-t border-dashed text-[0.84em]"
                            style={{
                              background: 'var(--bg-subtle)',
                              borderColor: 'var(--border-ink)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            <ArrowDown
                              className="w-3 h-3 shrink-0"
                              style={{ color: 'var(--accent-indigo)' }}
                            />
                            <span
                              className="font-semibold shrink-0"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {tr('转场', 'Transition')}
                            </span>
                            <span className="truncate" style={{ color: 'var(--text-ink)' }}>
                              <MentionRichText text={transitionOut} />
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Slim Footer Action Strip inside Unified Card */}
                  {(onAttachPlotToChapter || onCreatePlotInChapter || onCopyChapterBrief) && (
                    <div
                      className="px-3 py-1.5 flex flex-wrap items-center gap-1.5"
                      style={{
                        background: 'var(--bg-subtle)',
                        borderColor: 'var(--border-ink)',
                      }}
                    >
                      {onAttachPlotToChapter && (
                        <button
                          type="button"
                          onClick={() => {
                            setNewPlotInputOpen(false);
                            setAttachQuery('');
                            setAttachPickerOpen((v) => !v);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[0.8em] font-medium cursor-pointer transition hover:opacity-85"
                          style={{
                            background: attachPickerOpen ? 'var(--bg-elevated)' : 'transparent',
                            color: 'var(--text-ink)',
                          }}
                        >
                          <Plus className="w-3 h-3" style={{ color: 'var(--accent-indigo)' }} />
                          <span>{tr('挂入情节', 'Attach plot')}</span>
                        </button>
                      )}
                      {onCreatePlotInChapter && (
                        <button
                          type="button"
                          onClick={() => {
                            setAttachPickerOpen(false);
                            setNewPlotTitleDraft('');
                            setNewPlotInputOpen((v) => !v);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[0.8em] font-medium cursor-pointer transition hover:opacity-85"
                          style={{
                            background: newPlotInputOpen ? 'var(--bg-elevated)' : 'transparent',
                            color: 'var(--text-ink)',
                          }}
                        >
                          <Plus className="w-3 h-3" style={{ color: 'var(--accent-sage)' }} />
                          <span>{tr('新建情节', 'New plot')}</span>
                        </button>
                      )}
                      {onCopyChapterBrief && (
                        <button
                          type="button"
                          onClick={onCopyChapterBrief}
                          className="ml-auto inline-flex items-center gap-1 px-2 py-1 rounded-md text-[0.8em] font-medium cursor-pointer transition hover:bg-[var(--bg-elevated)]"
                          style={{ color: 'var(--text-muted)' }}
                          title={tr(
                            '复制本章可交接简报（含情节细纲、角色状态、伏笔提醒）',
                            'Copy handoff-ready brief for this chapter'
                          )}
                        >
                          <Copy className="w-3 h-3" />
                          <span>{tr('复制简报', 'Copy brief')}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Compact Bottom Action Strip (only when chapter is empty, or inline picker/form open) */}
              {(onAttachPlotToChapter || onCreatePlotInChapter || onCopyChapterBrief) &&
                (chapScenes.length === 0 || attachPickerOpen || newPlotInputOpen) && (
                <div className="space-y-2 pt-0.5">
                  {chapScenes.length === 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {onAttachPlotToChapter && (
                      <button
                        type="button"
                        onClick={() => {
                          setNewPlotInputOpen(false);
                          setAttachQuery('');
                          setAttachPickerOpen((v) => !v);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[0.84em] font-medium cursor-pointer transition hover:opacity-85"
                        style={{
                          background: attachPickerOpen ? 'var(--bg-elevated)' : 'var(--bg-subtle)',
                          border: `1px solid ${attachPickerOpen ? 'var(--border-strong)' : 'var(--border-ink)'}`,
                          color: 'var(--text-ink)',
                        }}
                      >
                        <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
                        <span>{tr('挂入情节', 'Attach plot')}</span>
                      </button>
                    )}
                    {onCreatePlotInChapter && (
                      <button
                        type="button"
                        onClick={() => {
                          setAttachPickerOpen(false);
                          setNewPlotTitleDraft('');
                          setNewPlotInputOpen((v) => !v);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[0.84em] font-medium cursor-pointer transition hover:opacity-85"
                        style={{
                          background: newPlotInputOpen ? 'var(--bg-elevated)' : 'var(--bg-subtle)',
                          border: `1px solid ${newPlotInputOpen ? 'var(--border-strong)' : 'var(--border-ink)'}`,
                          color: 'var(--text-ink)',
                        }}
                      >
                        <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-sage)' }} />
                        <span>{tr('新建本章情节', 'New plot')}</span>
                      </button>
                    )}
                    {onCopyChapterBrief && (
                      <button
                        type="button"
                        onClick={onCopyChapterBrief}
                        className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[0.84em] font-medium cursor-pointer transition hover:opacity-85"
                        style={{
                          background: 'var(--bg-canvas)',
                          border: '1px solid var(--border-ink)',
                          color: 'var(--text-muted)',
                        }}
                        title={tr(
                          '复制本章可交接简报（含情节细纲、角色状态、伏笔提醒）',
                          'Copy handoff-ready brief for this chapter'
                        )}
                      >
                        <Copy className="w-3 h-3" />
                        <span>{tr('复制简报', 'Copy brief')}</span>
                      </button>
                    )}
                  </div>
                  )}

                  {attachPickerOpen && onAttachPlotToChapter && (
                    <div
                      className="p-2.5 rounded-xl border space-y-2"
                      style={{
                        background: 'var(--bg-canvas)',
                        borderColor: 'var(--border-strong)',
                      }}
                    >
                      <input
                        value={attachQuery}
                        onChange={(e) => setAttachQuery(e.target.value)}
                        placeholder={tr('搜索待挂入的情节…', 'Search plots to attach…')}
                        autoFocus
                        className="w-full px-2.5 py-1.5 rounded-lg text-[0.88em] outline-none"
                        style={{
                          background: 'var(--bg-input)',
                          border: '1px solid var(--border-input)',
                          color: 'var(--text-ink)',
                        }}
                      />
                      <div className="max-h-44 overflow-y-auto space-y-1">
                        {attachablePlots.length === 0 ? (
                          <div className="py-2 text-center text-[0.84em]" style={{ color: 'var(--text-faint)' }}>
                            {tr('没有可挂入的情节', 'No matching plots')}
                          </div>
                        ) : (
                          attachablePlots.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                onAttachPlotToChapter(p.id);
                                setAttachPickerOpen(false);
                              }}
                              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left text-[0.88em] cursor-pointer hover:bg-[var(--bg-hover)]"
                            >
                              <span className="truncate font-medium">{p.title}</span>
                              <span className="text-[0.8em] shrink-0" style={{ color: 'var(--accent-indigo)' }}>
                                {tr('+ 挂入', '+ Attach')}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}

                  {newPlotInputOpen && onCreatePlotInChapter && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const t = newPlotTitleDraft.trim();
                        if (!t) return;
                        onCreatePlotInChapter(t);
                        setNewPlotTitleDraft('');
                        setNewPlotInputOpen(false);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        value={newPlotTitleDraft}
                        onChange={(e) => setNewPlotTitleDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setNewPlotInputOpen(false);
                        }}
                        placeholder={tr('输入新情节标题，回车创建并挂入…', 'Plot title, press Enter…')}
                        autoFocus
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-[0.88em] outline-none"
                        style={{
                          background: 'var(--bg-input)',
                          border: '1px solid var(--border-strong)',
                          color: 'var(--text-ink)',
                        }}
                      />
                      <button
                        type="submit"
                        disabled={!newPlotTitleDraft.trim()}
                        className="px-3 py-1.5 rounded-lg text-[0.84em] font-medium text-white cursor-pointer disabled:opacity-40 shrink-0"
                        style={{ background: 'var(--accent-indigo)' }}
                      >
                        {tr('创建', 'Add')}
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* Stage 3: Next Chapter Lookahead Card */}
              {renderNextLookaheadCard()}
            </>
          )}

          {/* ================= TAB 3: CAST & CLUES (MERGED BEFORE -> CURRENT) ================= */}
          {activeTab === 'cast' && (
            <div className="space-y-4">
              {/* Unified Character States: Before (top) -> Current Chapter Changes (bottom) */}
              {continuity && (
                <section
                  className="rounded-xl border overflow-hidden"
                  style={{
                    background: 'var(--bg-canvas)',
                    borderColor: 'var(--border-ink)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setBeforeStatesOpen((v) => !v)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--bg-hover)] transition"
                  >
                    <div
                      className="text-[0.9em] font-semibold flex items-center gap-1.5 min-w-0"
                      style={{ color: 'var(--accent-indigo)' }}
                    >
                      <Activity className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {tr('角色状态 · 进章前 → 本章变', 'Character states · Before → Now')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className="font-mono-code text-[0.8em] px-1.5 py-0.5 rounded"
                        style={{
                          background: 'var(--bg-subtle)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {continuity.current.stateChanges.length > 0
                          ? tr(
                              `${mergedCharStates.length} 人 · 变 ${continuity.current.stateChanges.length}`,
                              `${mergedCharStates.length} · Δ${continuity.current.stateChanges.length}`
                            )
                          : mergedCharStates.length}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 transition-transform ${
                          beforeStatesOpen ? 'rotate-180' : ''
                        }`}
                        style={{ color: 'var(--text-muted)' }}
                      />
                    </div>
                  </button>

                  {beforeStatesOpen && (
                    <div
                      className="px-3 pb-3 pt-2.5 border-t space-y-2"
                      style={{ borderColor: 'var(--border-ink)' }}
                    >
                      {mergedCharStates.length === 0 ? (
                        <p className="text-[0.9em]" style={{ color: 'var(--text-faint)' }}>
                          {tr(
                            '前置章节与本章暂无记录角色状态变化。',
                            'No character state changes recorded yet.'
                          )}
                        </p>
                      ) : (
                        (() => {
                          const priorityChars = mergedCharStates.filter(
                            (cs) =>
                              cs.inCurrentChapter ||
                              cs.inNextChapter ||
                              cs.currentChanges.length > 0
                          );
                          const otherChars = mergedCharStates.filter(
                            (cs) =>
                              !cs.inCurrentChapter &&
                              !cs.inNextChapter &&
                              cs.currentChanges.length === 0
                          );
                          const visibleChars =
                            priorityChars.length > 0
                              ? showOtherBeforeChars
                                ? mergedCharStates
                                : priorityChars
                              : mergedCharStates;

                          return (
                            <>
                              {visibleChars.map((cs) => (
                                <div
                                  key={cs.characterId}
                                  className="rounded-lg border overflow-hidden"
                                  style={{
                                    background: 'var(--bg-surface)',
                                    borderColor:
                                      cs.currentChanges.length > 0
                                        ? 'color-mix(in srgb, var(--accent-indigo) 36%, var(--border-ink))'
                                        : 'var(--border-ink)',
                                  }}
                                >
                                  {/* Character Header */}
                                  <div className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onSetInspector({ kind: 'character', id: cs.characterId })
                                      }
                                      className="flex items-center gap-1.5 min-w-0 cursor-pointer hover:underline text-left"
                                    >
                                      <span
                                        className="w-2.5 h-2.5 rounded-full shrink-0"
                                        style={{ background: cs.characterColor }}
                                      />
                                      <span className="font-semibold text-[0.95em] truncate">
                                        {cs.characterName}
                                      </span>
                                    </button>
                                    <div className="flex items-center gap-1 shrink-0">
                                      {cs.currentChanges.length > 0 && (
                                        <span
                                          className="px-1.5 py-0.2 rounded-full text-[0.74em] font-semibold"
                                          style={{
                                            background: 'var(--accent-indigo-soft)',
                                            color: 'var(--accent-indigo)',
                                          }}
                                        >
                                          {tr(
                                            `本章变动 ${cs.currentChanges.length}`,
                                            `Δ ${cs.currentChanges.length}`
                                          )}
                                        </span>
                                      )}
                                      {cs.inCurrentChapter && cs.currentChanges.length === 0 && (
                                        <span
                                          className="px-1.5 py-0.2 rounded-full text-[0.74em] font-semibold"
                                          style={{
                                            background: 'var(--bg-subtle)',
                                            color: 'var(--text-muted)',
                                          }}
                                        >
                                          {tr('本章出场', 'In chapter')}
                                        </span>
                                      )}
                                      {!cs.inCurrentChapter && cs.inNextChapter && (
                                        <span
                                          className="px-1.5 py-0.2 rounded-full text-[0.74em] font-medium"
                                          style={{
                                            background: 'var(--accent-amber-soft)',
                                            color: 'var(--accent-amber)',
                                          }}
                                        >
                                          {tr('下章出场', 'Next ch.')}
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Top Band: Before This Chapter */}
                                  {cs.priorCategories.length > 0 && (
                                    <div
                                      className="px-2.5 py-1.5 border-t space-y-1"
                                      style={{ borderColor: 'var(--border-ink)' }}
                                    >
                                      <div
                                        className="text-[0.72em] font-semibold tracking-wide"
                                        style={{ color: 'var(--text-faint)' }}
                                      >
                                        {tr('进章前', 'Before')}
                                      </div>
                                      {cs.priorCategories.map((cat) => {
                                        const histKey = `${cs.characterId}::${cat.category}`;
                                        const isHistExpanded = Boolean(expandedHistoryKeys[histKey]);
                                        return (
                                          <div key={histKey} className="space-y-1">
                                            <div className="flex items-start gap-1.5 text-[0.9em] leading-relaxed">
                                              <span
                                                className="px-1.5 py-0.2 rounded text-[0.8em] font-medium shrink-0 mt-0.5"
                                                style={{
                                                  background: 'var(--bg-subtle)',
                                                  color: 'var(--text-muted)',
                                                }}
                                              >
                                                {cat.category}
                                              </span>
                                              <span className="flex-1 min-w-0 break-words">
                                                <MentionRichText text={cat.latestDetail} />
                                              </span>
                                              {cat.historyCount > 1 && (
                                                <button
                                                  type="button"
                                                  onClick={() => toggleHistoryKey(histKey)}
                                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[0.76em] font-medium shrink-0 cursor-pointer transition hover:opacity-85 mt-0.5"
                                                  style={{
                                                    background: 'var(--bg-subtle)',
                                                    color: 'var(--text-muted)',
                                                  }}
                                                  title={tr('展开/收起历史轨迹', 'Toggle history')}
                                                >
                                                  <History className="w-2.5 h-2.5" />
                                                  <span>{cat.historyCount}</span>
                                                </button>
                                              )}
                                            </div>

                                            {isHistExpanded && cat.historyCount > 1 && (
                                              <div
                                                className="ml-3 pl-2.5 border-l space-y-1 py-0.5"
                                                style={{ borderColor: 'var(--border-strong)' }}
                                              >
                                                {cat.history.map((h, hIdx) => (
                                                  <div
                                                    key={`${h.changeId}-${hIdx}`}
                                                    className="text-[0.84em] leading-relaxed space-y-0.5"
                                                  >
                                                    <div
                                                      className="text-[0.88em] flex items-center gap-1 flex-wrap"
                                                      style={{ color: 'var(--text-faint)' }}
                                                    >
                                                      <span>{h.chapterTitle || tr('前置章节', 'Earlier')}</span>
                                                      {h.sceneTitle && (
                                                        <>
                                                          <span>·</span>
                                                          <button
                                                            type="button"
                                                            onClick={() =>
                                                              onSetInspector({
                                                                kind: 'plot',
                                                                id: h.sceneId,
                                                              })
                                                            }
                                                            className="hover:underline cursor-pointer"
                                                            style={{ color: 'var(--accent-indigo)' }}
                                                          >
                                                            {h.sceneTitle}
                                                          </button>
                                                        </>
                                                      )}
                                                    </div>
                                                    <div
                                                      className="break-words"
                                                      style={{ color: 'var(--text-muted)' }}
                                                    >
                                                      <MentionRichText text={h.detail} />
                                                    </div>
                                                  </div>
                                                ))}
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}

                                  {/* Bottom Band: Changes in Current Chapter */}
                                  {cs.currentChanges.length > 0 && (
                                    <div
                                      className="px-2.5 py-1.5 border-t space-y-1"
                                      style={{
                                        borderColor: 'var(--border-ink)',
                                        background:
                                          'color-mix(in srgb, var(--accent-indigo-soft) 28%, var(--bg-surface))',
                                      }}
                                    >
                                      <div
                                        className="text-[0.72em] font-semibold tracking-wide"
                                        style={{ color: 'var(--accent-indigo)' }}
                                      >
                                        {tr('本章变', 'This chapter')}
                                      </div>
                                      {cs.currentChanges.map((sc) => (
                                        <div
                                          key={sc.changeId}
                                          className="flex items-start gap-1.5 text-[0.9em] leading-relaxed"
                                        >
                                          <span
                                            className="px-1.5 py-0.2 rounded text-[0.8em] font-medium shrink-0 mt-0.5"
                                            style={{
                                              background: 'var(--accent-indigo-soft)',
                                              color: 'var(--accent-indigo)',
                                            }}
                                          >
                                            {sc.category}
                                          </span>
                                          <span className="flex-1 min-w-0 break-words">
                                            <MentionRichText text={sc.detail} />
                                          </span>
                                          {sc.sceneTitle && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                onSetInspector({ kind: 'plot', id: sc.sceneId })
                                              }
                                              className="text-[0.78em] hover:underline cursor-pointer truncate max-w-[9em] shrink-0 mt-0.5"
                                              style={{ color: 'var(--text-faint)' }}
                                              title={sc.sceneTitle}
                                            >
                                              {sc.sceneTitle}
                                            </button>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              ))}

                              {priorityChars.length > 0 && otherChars.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setShowOtherBeforeChars((v) => !v)}
                                  className="w-full py-1.5 rounded-lg text-[0.84em] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] text-center"
                                  style={{ color: 'var(--accent-indigo)' }}
                                >
                                  {showOtherBeforeChars
                                    ? tr('收起其他前文角色', 'Hide other prior characters')
                                    : tr(
                                        `展开其余 ${otherChars.length} 位前文角色状态`,
                                        `Show ${otherChars.length} more prior characters`
                                      )}
                                </button>
                              )}
                            </>
                          );
                        })()
                      )}
                    </div>
                  )}
                </section>
              )}

              {/* Unified Foreshadowings: Current Chapter Milestones + Open Unresolved */}
              {continuity &&
                (continuity.current.foreshadowingMilestones.length > 0 ||
                  openForeshadowingCount > 0) && (
                  <section
                    className="rounded-xl border overflow-hidden"
                    style={{
                      background:
                        'color-mix(in srgb, var(--accent-amber-soft) 22%, var(--bg-canvas))',
                      borderColor:
                        'color-mix(in srgb, var(--accent-amber) 26%, var(--border-ink))',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setCurrentChangesOpen((v) => !v)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--bg-hover)] transition"
                    >
                      <div
                        className="text-[0.9em] font-semibold flex items-center gap-1.5 min-w-0"
                        style={{ color: 'var(--accent-vermilion)' }}
                      >
                        <Flag className="w-4 h-4 shrink-0" />
                        <span className="truncate">
                          {tr('伏笔 · 本章与在途', 'Foreshadowings · Chapter & Open')}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className="text-[0.78em] font-mono-code px-1.5 py-0.5 rounded"
                          style={{
                            background: 'var(--bg-subtle)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          {[
                            continuity.current.foreshadowingMilestones.length > 0
                              ? tr(
                                  `本章 ${continuity.current.foreshadowingMilestones.length}`,
                                  `Ch ${continuity.current.foreshadowingMilestones.length}`
                                )
                              : '',
                            openForeshadowingCount > 0
                              ? tr(`在途 ${openForeshadowingCount}`, `Open ${openForeshadowingCount}`)
                              : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                        <ChevronDown
                          className={`w-4 h-4 transition-transform ${
                            currentChangesOpen ? 'rotate-180' : ''
                          }`}
                          style={{ color: 'var(--text-muted)' }}
                        />
                      </div>
                    </button>

                    {currentChangesOpen && (
                      <div
                        className="px-3 pb-3 pt-2.5 border-t space-y-3"
                        style={{
                          borderColor:
                            'color-mix(in srgb, var(--accent-amber) 22%, var(--border-ink))',
                        }}
                      >
                        {continuity.current.foreshadowingMilestones.length > 0 && (
                          <div className="space-y-1.5">
                            <div
                              className="text-[0.8em] font-semibold"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {tr(
                                `本章伏笔节点 (${continuity.current.foreshadowingMilestones.length})`,
                                `In this chapter (${continuity.current.foreshadowingMilestones.length})`
                              )}
                            </div>
                            {continuity.current.foreshadowingMilestones.map((m) => {
                              const kindMeta = FORESHADOWING_KIND_MAP[m.kind];
                              return (
                                <div
                                  key={m.milestoneId}
                                  className="p-2.5 rounded-lg border space-y-1"
                                  style={{
                                    background: 'var(--bg-surface)',
                                    borderColor: 'var(--border-ink)',
                                  }}
                                >
                                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                                    <span
                                      className="px-1.5 py-0.2 rounded text-[0.78em] font-semibold text-white shrink-0"
                                      style={{
                                        background:
                                          kindMeta?.color ?? 'var(--accent-vermilion)',
                                      }}
                                    >
                                      {getForeshadowingKindLabel(m.kind, locale)}
                                    </span>
                                    <span className="font-semibold text-[0.94em] break-words">
                                      {m.threadTitle}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5 text-[0.82em]">
                                    <span style={{ color: 'var(--text-faint)' }}>
                                      {tr('对应情节：', 'Plot: ')}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onSetInspector({ kind: 'plot', id: m.sceneId })
                                      }
                                      className="truncate hover:underline cursor-pointer font-medium"
                                      style={{ color: 'var(--accent-indigo)' }}
                                    >
                                      {m.sceneTitle || tr('未命名情节', 'Untitled plot')}
                                    </button>
                                  </div>
                                  {m.note.trim() && (
                                    <p
                                      className="text-[0.9em] leading-relaxed break-words"
                                      style={{ color: 'var(--text-muted)' }}
                                    >
                                      <MentionRichText text={m.note.trim()} />
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {openForeshadowingCount > 0 && (
                          <div className="space-y-1.5">
                            <div
                              className="text-[0.8em] font-semibold flex items-center gap-1"
                              style={{ color: 'var(--accent-amber)' }}
                            >
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {tr(
                                  `在途未回收伏笔 (${openForeshadowingCount})`,
                                  `Open unresolved (${openForeshadowingCount})`
                                )}
                              </span>
                            </div>
                            {continuity.before.openForeshadowings.map((f) => {
                              const isOverdue = f.chaptersElapsed >= 3;
                              const clueText = f.latestNote.trim() || f.summary.trim();
                              return (
                                <div
                                  key={f.threadId}
                                  className="p-2.5 rounded-lg border space-y-1"
                                  style={{
                                    background: 'var(--bg-surface)',
                                    borderColor: 'var(--border-ink)',
                                  }}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                      <span
                                        className="w-2 h-2 rounded-full shrink-0"
                                        style={{
                                          background: f.threadColor || 'var(--accent-vermilion)',
                                        }}
                                      />
                                      <span className="font-semibold text-[0.92em] break-words">
                                        {f.threadTitle}
                                      </span>
                                    </div>
                                    <span
                                      className="px-1.5 py-0.2 rounded-full text-[0.74em] font-semibold shrink-0"
                                      style={{
                                        background: isOverdue
                                          ? 'var(--accent-vermilion-soft)'
                                          : 'var(--accent-amber-soft)',
                                        color: isOverdue
                                          ? 'var(--accent-vermilion)'
                                          : 'var(--accent-amber)',
                                      }}
                                    >
                                      {tr(
                                        `已跨 ${f.chaptersElapsed} 章`,
                                        `${f.chaptersElapsed} ch.`
                                      )}
                                    </span>
                                  </div>
                                  <div
                                    className="text-[0.8em] flex items-center gap-1 flex-wrap"
                                    style={{ color: 'var(--text-faint)' }}
                                  >
                                    <span>{tr('埋坑：', 'Planted: ')}</span>
                                    <span>{f.plantedChapterTitle}</span>
                                    {f.plantedSceneTitle && (
                                      <>
                                        <span>·</span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onSetInspector({ kind: 'plot', id: f.plantedSceneId })
                                          }
                                          className="hover:underline cursor-pointer font-medium"
                                          style={{ color: 'var(--accent-indigo)' }}
                                        >
                                          {f.plantedSceneTitle}
                                        </button>
                                      </>
                                    )}
                                  </div>
                                  {clueText && (
                                    <div
                                      className="text-[0.88em] leading-relaxed break-words"
                                      style={{ color: 'var(--text-muted)' }}
                                    >
                                      <MentionRichText text={clueText} />
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                )}

              {/* Anti-retcon Character Radar (Collapsible Compact List) */}
              <section className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <div
                    className="text-[0.86em] font-semibold flex items-center gap-1.5"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    <Radar className="w-3.5 h-3.5 shrink-0" />
                    {tr('出场与提及人物', 'Cast Radar')}
                  </div>
                  <span
                    className="font-mono-code text-[0.82em]"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {radarCharacters.length}
                  </span>
                </div>

                {radarCharacters.length === 0 ? (
                  <p
                    className="text-center py-5 px-4 rounded-xl border border-dashed text-[0.92em] leading-relaxed"
                    style={{
                      color: 'var(--text-faint)',
                      borderColor: 'var(--border-ink)',
                    }}
                  >
                    {tr(
                      '本章情节暂无标记出场人物，正文中也暂未提及角色。',
                      'No characters tagged in scenes or mentioned in prose yet.'
                    )}
                  </p>
                ) : (
                  <div
                    className="rounded-xl border overflow-hidden divide-y"
                    style={{
                      background: 'var(--bg-canvas)',
                      borderColor: 'var(--border-ink)',
                    }}
                  >
                    {radarCharacters.map(({ character: ch, proseHits, inScene }) => {
                      const isExpanded = expandedCastIds.has(ch.id);
                      const subMeta = [ch.alias, ch.role, ch.faction].filter(Boolean).join(' · ');

                      return (
                        <div key={ch.id} style={{ borderColor: 'var(--border-ink)' }}>
                          <div
                            role="button"
                            tabIndex={0}
                            aria-expanded={isExpanded}
                            onClick={() => toggleSetId(setExpandedCastIds, ch.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                toggleSetId(setExpandedCastIds, ch.id);
                              }
                            }}
                            className="min-h-[38px] px-2.5 py-1.5 flex items-center gap-1.5 cursor-pointer hover:bg-[var(--bg-hover)] transition select-none"
                          >
                            {isExpanded ? (
                              <ChevronDown
                                className="w-3 h-3 shrink-0"
                                style={{ color: 'var(--accent-indigo)' }}
                              />
                            ) : (
                              <ChevronRight
                                className="w-3 h-3 shrink-0"
                                style={{ color: 'var(--text-faint)' }}
                              />
                            )}
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ background: ch.color }}
                            />
                            <span className="font-semibold text-[0.94em] truncate">
                              {ch.name}
                            </span>
                            {ch.role && (
                              <span
                                className="whitespace-nowrap shrink-0 px-1.5 py-0.5 rounded text-[0.72em] leading-none"
                                style={{
                                  background: 'var(--bg-subtle)',
                                  color: 'var(--text-muted)',
                                }}
                              >
                                {ch.role}
                              </span>
                            )}
                            {ch.tags?.includes('待完善') && (
                              <span
                                className="px-1.5 py-0.5 rounded text-[0.72em] leading-none font-medium shrink-0 whitespace-nowrap"
                                style={{
                                  background: 'var(--accent-amber-soft)',
                                  color: 'var(--accent-amber)',
                                }}
                              >
                                {tr('待完善', 'Draft')}
                              </span>
                            )}
                            {proseHits > 0 && (
                              <span
                                className="px-1.5 py-0.5 rounded-full text-[0.72em] leading-none font-semibold shrink-0 font-mono-code"
                                style={{
                                  background: 'var(--accent-indigo-soft)',
                                  color: 'var(--accent-indigo)',
                                }}
                                title={tr(`正文提及 ${proseHits} 次`, `Mentioned in prose ${proseHits} times`)}
                              >
                                ×{proseHits}
                              </span>
                            )}

                            <span className="flex-1" />

                            <div className="shrink-0 flex items-center gap-0.5">
                              {onSearchPriorMentions && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onSearchPriorMentions(ch.name);
                                  }}
                                  className="p-1 rounded-md cursor-pointer transition hover:bg-[var(--bg-subtle)]"
                                  style={{ color: 'var(--text-muted)' }}
                                  title={tr(`查前文：「${ch.name}」`, `Search prior chapters for "${ch.name}"`)}
                                  aria-label={tr('查前文', 'Search history')}
                                >
                                  <Search className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onInsertText(ch.name);
                                }}
                                className="p-1 rounded-md cursor-pointer transition hover:opacity-85"
                                style={{
                                  background: 'var(--accent-indigo-soft)',
                                  color: 'var(--accent-indigo)',
                                }}
                                title={tr(
                                  `插入「${ch.name}」到正文光标处`,
                                  `Insert "${ch.name}" at cursor`
                                )}
                                aria-label={tr('插入', 'Insert')}
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div
                              className="px-3 py-2 border-t space-y-1.5 text-[0.9em]"
                              style={{
                                background: 'var(--bg-surface)',
                                borderColor: 'var(--border-ink)',
                              }}
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                  {subMeta && (
                                    <span
                                      className="text-[0.86em]"
                                      style={{ color: 'var(--text-muted)' }}
                                    >
                                      {subMeta}
                                    </span>
                                  )}
                                  {proseHits > 0 ? (
                                    <span
                                      className="px-1.5 py-0.2 rounded-full text-[0.78em] font-semibold"
                                      style={{
                                        background: 'var(--accent-indigo-soft)',
                                        color: 'var(--accent-indigo)',
                                      }}
                                    >
                                      {tr(`正文提及 ${proseHits} 次`, `In prose ×${proseHits}`)}
                                    </span>
                                  ) : (
                                    <span
                                      className="px-1.5 py-0.2 rounded-full text-[0.78em]"
                                      style={{
                                        background: 'var(--bg-subtle)',
                                        color: 'var(--text-muted)',
                                      }}
                                    >
                                      {tr('本章出场', 'In scene')}
                                    </span>
                                  )}
                                  {proseHits > 0 && inScene && (
                                    <span
                                      className="px-1.5 py-0.2 rounded-full text-[0.78em]"
                                      style={{
                                        background: 'var(--bg-subtle)',
                                        color: 'var(--text-muted)',
                                      }}
                                    >
                                      {tr('本章出场', 'In scene')}
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSetInspector({ kind: 'character', id: ch.id })
                                  }
                                  className="text-[0.82em] font-medium hover:underline cursor-pointer shrink-0 whitespace-nowrap"
                                  style={{ color: 'var(--accent-indigo)' }}
                                >
                                  {tr('打开档案 ↗', 'Profile ↗')}
                                </button>
                              </div>

                              {ch.fateInBranch?.trim() && (
                                <div
                                  className="px-2.5 py-1.5 rounded-lg text-[0.92em] leading-relaxed break-words"
                                  style={{
                                    background: 'var(--accent-vermilion-soft)',
                                    color: 'var(--accent-vermilion)',
                                  }}
                                >
                                  <span className="font-semibold mr-1">
                                    {tr('分支命运：', 'Branch fate: ')}
                                  </span>
                                  <MentionRichText text={ch.fateInBranch.trim()} />
                                </div>
                              )}

                              {ch.summary?.trim() && (
                                <p
                                  className="text-[0.92em] leading-relaxed break-words"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  <MentionRichText text={ch.summary.trim()} />
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Automatic Faction Intelligence (Collapsible Compact List) */}
              {radarFactions.length > 0 && (
                <section className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <div
                      className="text-[0.86em] font-semibold flex items-center gap-1.5"
                      style={{ color: 'var(--accent-amber)' }}
                    >
                      <Shield className="w-3.5 h-3.5 shrink-0" />
                      {tr('涉及势力与阵营关系', 'Factions & relations')}
                    </div>
                    <span
                      className="font-mono-code text-[0.82em]"
                      style={{ color: 'var(--text-faint)' }}
                    >
                      {radarFactions.length}
                    </span>
                  </div>

                  <div
                    className="rounded-xl border overflow-hidden divide-y"
                    style={{
                      background: 'var(--bg-canvas)',
                      borderColor: 'var(--border-ink)',
                    }}
                  >
                    {radarFactions.map((fac) => {
                      const isExpanded = expandedFactionNames.has(fac.name);
                      return (
                        <div key={fac.name} style={{ borderColor: 'var(--border-ink)' }}>
                          <div
                            role="button"
                            tabIndex={0}
                            aria-expanded={isExpanded}
                            onClick={() => toggleSetId(setExpandedFactionNames, fac.name)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                toggleSetId(setExpandedFactionNames, fac.name);
                              }
                            }}
                            className="min-h-[36px] px-2.5 py-1.5 flex items-center gap-1.5 cursor-pointer hover:bg-[var(--bg-hover)] transition select-none"
                          >
                            {isExpanded ? (
                              <ChevronDown
                                className="w-3 h-3 shrink-0"
                                style={{ color: 'var(--accent-amber)' }}
                              />
                            ) : (
                              <ChevronRight
                                className="w-3 h-3 shrink-0"
                                style={{ color: 'var(--text-faint)' }}
                              />
                            )}
                            <span className="font-semibold text-[0.9em] shrink-0 whitespace-nowrap">
                              {fac.name}
                            </span>
                            <div className="flex-1 min-w-0 flex items-center gap-1 overflow-hidden">
                              {fac.members.slice(0, 4).map((m) => (
                                <span
                                  key={m.id}
                                  className="inline-flex items-center gap-1 text-[0.76em] shrink-0"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  <span
                                    className="w-1.5 h-1.5 rounded-full shrink-0"
                                    style={{ background: m.color }}
                                  />
                                  <span>{m.name}</span>
                                </span>
                              ))}
                              {fac.members.length > 4 && (
                                <span
                                  className="text-[0.74em] shrink-0"
                                  style={{ color: 'var(--text-faint)' }}
                                >
                                  +{fac.members.length - 4}
                                </span>
                              )}
                            </div>
                            {fac.relations.length > 0 && (
                              <span
                                className="text-[0.76em] font-mono-code shrink-0 whitespace-nowrap"
                                style={{ color: 'var(--text-faint)' }}
                              >
                                {tr(`${fac.relations.length} 关系`, `${fac.relations.length}`)}
                              </span>
                            )}
                            {fac.worldEntry && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSetInspector({ kind: 'world', id: fac.worldEntry!.id });
                                }}
                                className="text-[0.78em] font-medium cursor-pointer hover:underline shrink-0 whitespace-nowrap"
                                style={{ color: 'var(--accent-indigo)' }}
                              >
                                {tr('词条 ↗', 'Lore ↗')}
                              </button>
                            )}
                          </div>

                          {isExpanded && (
                            <div
                              className="px-3 py-2 border-t space-y-1.5 text-[0.88em]"
                              style={{
                                background: 'var(--bg-surface)',
                                borderColor: 'var(--border-ink)',
                              }}
                            >
                              {fac.worldEntry?.summary?.trim() && (
                                <p
                                  className="leading-relaxed break-words"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {fac.worldEntry.summary.trim()}
                                </p>
                              )}

                              {fac.members.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1">
                                  {fac.members.map((m) => (
                                    <button
                                      key={m.id}
                                      type="button"
                                      onClick={() =>
                                        onSetInspector({ kind: 'character', id: m.id })
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[0.82em] cursor-pointer hover:opacity-85"
                                      style={{
                                        background: 'var(--bg-subtle)',
                                        color: 'var(--text-ink)',
                                      }}
                                    >
                                      <span
                                        className="w-2 h-2 rounded-full shrink-0"
                                        style={{ background: m.color }}
                                      />
                                      <span>{m.name}</span>
                                    </button>
                                  ))}
                                </div>
                              )}

                              {fac.relations.length > 0 && (
                                <div
                                  className="pt-1.5 border-t space-y-1"
                                  style={{ borderColor: 'var(--border-ink)' }}
                                >
                                  {fac.relations.map((rel) => {
                                    const isOut = rel.sourceFaction.trim() === fac.name;
                                    const other = isOut ? rel.targetFaction : rel.sourceFaction;
                                    return (
                                      <div
                                        key={rel.id}
                                        className="flex items-center gap-1.5 text-[0.86em] flex-wrap"
                                        style={{ color: 'var(--text-muted)' }}
                                      >
                                        <span
                                          className="w-1.5 h-1.5 rounded-full shrink-0"
                                          style={{ background: rel.color }}
                                        />
                                        <span
                                          className="font-medium"
                                          style={{ color: 'var(--text-ink)' }}
                                        >
                                          {other}
                                        </span>
                                        <span
                                          className="px-1.5 py-0.2 rounded text-[0.88em]"
                                          style={{
                                            background: `color-mix(in srgb, ${rel.color} 14%, transparent)`,
                                            color: rel.color,
                                          }}
                                        >
                                          {rel.label}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* STAGE 3: Next Chapter Lookahead Card */}
              {renderNextLookaheadCard()}
            </div>
          )}

          {/* ================= TAB 4: LORE & EXCERPTS ================= */}
          {activeTab === 'lore' && (
            <div className="space-y-4">
              {/* Unified World State Evolution: Before → Current Chapter (Default Collapsed) */}
              {continuity && (
                <section
                  className="rounded-xl border overflow-hidden"
                  style={{
                    background: 'var(--bg-canvas)',
                    borderColor:
                      continuity.current.worldStateChanges.length > 0
                        ? 'color-mix(in srgb, var(--accent-amber) 36%, var(--border-ink))'
                        : 'var(--border-ink)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setBeforeWorldStatesOpen((v) => !v)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--bg-hover)] transition"
                  >
                    <div
                      className="text-[0.9em] font-semibold flex items-center gap-1.5 min-w-0"
                      style={{ color: 'var(--accent-amber)' }}
                    >
                      <Activity className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {tr('设定状态 · 进章前 → 本章变', 'Lore state · Before → This ch.')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className="text-[0.78em] font-mono-code px-1.5 py-0.5 rounded"
                        style={{
                          background: 'var(--bg-subtle)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {continuity.current.worldStateChanges.length > 0
                          ? tr(
                              `${mergedWorldStates.length} 项 · 变 ${continuity.current.worldStateChanges.length}`,
                              `${mergedWorldStates.length} · Δ${continuity.current.worldStateChanges.length}`
                            )
                          : mergedWorldStates.length}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 transition-transform ${
                          beforeWorldStatesOpen ? 'rotate-180' : ''
                        }`}
                        style={{ color: 'var(--text-muted)' }}
                      />
                    </div>
                  </button>

                  {beforeWorldStatesOpen && (
                    <div
                      className="px-3 pb-3 pt-2.5 border-t space-y-2"
                      style={{ borderColor: 'var(--border-ink)' }}
                    >
                      {mergedWorldStates.length === 0 ? (
                        <p className="text-[0.9em]" style={{ color: 'var(--text-faint)' }}>
                          {tr(
                            '前置章节与本章暂无记录设定词条演变。可在情节详情或正文中选中文字点「变动」快速记录。',
                            'No lore state changes recorded yet. Log them in a plot or from selected prose.'
                          )}
                        </p>
                      ) : (
                        (() => {
                          const priorityWorlds = mergedWorldStates.filter(
                            (ws) =>
                              ws.inCurrentChapter ||
                              ws.inNextChapter ||
                              ws.currentChanges.length > 0
                          );
                          const otherWorlds = mergedWorldStates.filter(
                            (ws) =>
                              !ws.inCurrentChapter &&
                              !ws.inNextChapter &&
                              ws.currentChanges.length === 0
                          );
                          const visibleWorlds =
                            priorityWorlds.length > 0
                              ? showOtherBeforeWorlds
                                ? mergedWorldStates
                                : priorityWorlds
                              : mergedWorldStates;

                          return (
                            <>
                              {visibleWorlds.map((ws) => (
                                <div
                                  key={ws.worldId}
                                  className="rounded-lg border overflow-hidden"
                                  style={{
                                    background: 'var(--bg-surface)',
                                    borderColor:
                                      ws.currentChanges.length > 0
                                        ? 'color-mix(in srgb, var(--accent-amber) 38%, var(--border-ink))'
                                        : 'var(--border-ink)',
                                  }}
                                >
                                  <div className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onSetInspector({ kind: 'world', id: ws.worldId })
                                      }
                                      className="flex items-center gap-1.5 min-w-0 cursor-pointer hover:underline text-left"
                                    >
                                      <BookOpen
                                        className="w-3 h-3 shrink-0"
                                        style={{ color: 'var(--accent-amber)' }}
                                      />
                                      <span className="font-semibold text-[0.95em] truncate">
                                        {ws.worldTitle}
                                      </span>
                                      {ws.worldCategory && (
                                        <span
                                          className="px-1.5 py-0.2 rounded text-[0.72em] leading-none shrink-0 whitespace-nowrap"
                                          style={{
                                            background: 'var(--bg-subtle)',
                                            color: 'var(--text-muted)',
                                          }}
                                        >
                                          {ws.worldCategory}
                                        </span>
                                      )}
                                    </button>
                                    <div className="flex items-center gap-1 shrink-0">
                                      {ws.currentChanges.length > 0 && (
                                        <span
                                          className="px-1.5 py-0.2 rounded-full text-[0.74em] font-semibold"
                                          style={{
                                            background: 'var(--accent-amber-soft)',
                                            color: 'var(--accent-amber)',
                                          }}
                                        >
                                          {tr(
                                            `本章变动 ${ws.currentChanges.length}`,
                                            `Δ ${ws.currentChanges.length}`
                                          )}
                                        </span>
                                      )}
                                      {ws.inCurrentChapter && ws.currentChanges.length === 0 && (
                                        <span
                                          className="px-1.5 py-0.2 rounded-full text-[0.74em] font-semibold"
                                          style={{
                                            background: 'var(--bg-subtle)',
                                            color: 'var(--text-muted)',
                                          }}
                                        >
                                          {tr('本章关联', 'In chapter')}
                                        </span>
                                      )}
                                      {!ws.inCurrentChapter && ws.inNextChapter && (
                                        <span
                                          className="px-1.5 py-0.2 rounded-full text-[0.74em] font-medium"
                                          style={{
                                            background: 'var(--accent-amber-soft)',
                                            color: 'var(--accent-amber)',
                                          }}
                                        >
                                          {tr('下章关联', 'Next ch.')}
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {ws.priorCategories.length > 0 && (
                                    <div
                                      className="px-2.5 py-1.5 border-t space-y-1"
                                      style={{ borderColor: 'var(--border-ink)' }}
                                    >
                                      <div
                                        className="text-[0.72em] font-semibold tracking-wide"
                                        style={{ color: 'var(--text-faint)' }}
                                      >
                                        {tr('进章前', 'Before')}
                                      </div>
                                      {ws.priorCategories.map((cat) => {
                                        const histKey = `world::${ws.worldId}::${cat.category}`;
                                        const isHistExpanded = Boolean(expandedHistoryKeys[histKey]);
                                        return (
                                          <div key={histKey} className="space-y-1">
                                            <div className="flex items-start gap-1.5 text-[0.9em] leading-relaxed">
                                              <span
                                                className="px-1.5 py-0.2 rounded text-[0.8em] font-medium shrink-0 mt-0.5"
                                                style={{
                                                  background: 'var(--bg-subtle)',
                                                  color: 'var(--text-muted)',
                                                }}
                                              >
                                                {cat.category}
                                              </span>
                                              <span className="flex-1 min-w-0 break-words">
                                                <MentionRichText text={cat.latestDetail} />
                                              </span>
                                              {cat.historyCount > 1 && (
                                                <button
                                                  type="button"
                                                  onClick={() => toggleHistoryKey(histKey)}
                                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[0.76em] font-medium shrink-0 cursor-pointer transition hover:opacity-85 mt-0.5"
                                                  style={{
                                                    background: 'var(--bg-subtle)',
                                                    color: 'var(--text-muted)',
                                                  }}
                                                  title={tr('展开/收起历史轨迹', 'Toggle history')}
                                                >
                                                  <History className="w-2.5 h-2.5" />
                                                  <span>{cat.historyCount}</span>
                                                </button>
                                              )}
                                            </div>

                                            {isHistExpanded && cat.historyCount > 1 && (
                                              <div
                                                className="ml-3 pl-2.5 border-l space-y-1 py-0.5"
                                                style={{ borderColor: 'var(--border-strong)' }}
                                              >
                                                {cat.history.map((h, hIdx) => (
                                                  <div
                                                    key={`${h.changeId}-${hIdx}`}
                                                    className="text-[0.84em] leading-relaxed space-y-0.5"
                                                  >
                                                    <div
                                                      className="text-[0.88em] flex items-center gap-1 flex-wrap"
                                                      style={{ color: 'var(--text-faint)' }}
                                                    >
                                                      <span>{h.chapterTitle || tr('前置章节', 'Earlier')}</span>
                                                      {h.sceneTitle && (
                                                        <>
                                                          <span>·</span>
                                                          <button
                                                            type="button"
                                                            onClick={() =>
                                                              onSetInspector({
                                                                kind: 'plot',
                                                                id: h.sceneId,
                                                              })
                                                            }
                                                            className="hover:underline cursor-pointer"
                                                            style={{ color: 'var(--accent-indigo)' }}
                                                          >
                                                            {h.sceneTitle}
                                                          </button>
                                                        </>
                                                      )}
                                                    </div>
                                                    <div
                                                      className="break-words"
                                                      style={{ color: 'var(--text-muted)' }}
                                                    >
                                                      <MentionRichText text={h.detail} />
                                                    </div>
                                                  </div>
                                                ))}
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}

                                  {ws.currentChanges.length > 0 && (
                                    <div
                                      className="px-2.5 py-1.5 border-t space-y-1"
                                      style={{
                                        borderColor: 'var(--border-ink)',
                                        background:
                                          'color-mix(in srgb, var(--accent-amber-soft) 32%, var(--bg-surface))',
                                      }}
                                    >
                                      <div
                                        className="text-[0.72em] font-semibold tracking-wide"
                                        style={{ color: 'var(--accent-amber)' }}
                                      >
                                        {tr('本章变', 'This chapter')}
                                      </div>
                                      {ws.currentChanges.map((wsc) => (
                                        <div
                                          key={wsc.changeId}
                                          className="flex items-start gap-1.5 text-[0.9em] leading-relaxed"
                                        >
                                          <span
                                            className="px-1.5 py-0.2 rounded text-[0.8em] font-medium shrink-0 mt-0.5"
                                            style={{
                                              background: 'var(--accent-amber-soft)',
                                              color: 'var(--accent-amber)',
                                            }}
                                          >
                                            {wsc.category}
                                          </span>
                                          <span className="flex-1 min-w-0 break-words">
                                            <MentionRichText text={wsc.detail} />
                                          </span>
                                          {wsc.sceneTitle && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                onSetInspector({ kind: 'plot', id: wsc.sceneId })
                                              }
                                              className="text-[0.78em] hover:underline cursor-pointer truncate max-w-[9em] shrink-0 mt-0.5"
                                              style={{ color: 'var(--text-faint)' }}
                                              title={wsc.sceneTitle}
                                            >
                                              {wsc.sceneTitle}
                                            </button>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              ))}

                              {priorityWorlds.length > 0 && otherWorlds.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setShowOtherBeforeWorlds((v) => !v)}
                                  className="w-full py-1.5 rounded-lg text-[0.84em] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] text-center"
                                  style={{ color: 'var(--accent-amber)' }}
                                >
                                  {showOtherBeforeWorlds
                                    ? tr('收起其他前文设定', 'Hide other prior lore')
                                    : tr(
                                        `展开其余 ${otherWorlds.length} 项前文设定状态`,
                                        `Show ${otherWorlds.length} more prior lore states`
                                      )}
                                </button>
                              )}
                            </>
                          );
                        })()
                      )}
                    </div>
                  )}
                </section>
              )}

              {/* Linked & Mentioned Worldbuilding (Collapsible Compact List) */}
              <section className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <div
                    className="text-[0.86em] font-semibold flex items-center gap-1.5"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    {tr('关联与提及的设定', 'Linked & mentioned lore')}
                  </div>
                  <span
                    className="font-mono-code text-[0.82em]"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {radarWorlds.length}
                  </span>
                </div>

                {radarWorlds.length === 0 ? (
                  <p
                    className="text-center py-5 px-4 rounded-xl border border-dashed text-[0.92em] leading-relaxed"
                    style={{
                      color: 'var(--text-faint)',
                      borderColor: 'var(--border-ink)',
                    }}
                  >
                    {tr(
                      '本章暂未关联世界观设定，正文中也未提及词条。',
                      'No worldbuilding linked or mentioned in prose yet.'
                    )}
                  </p>
                ) : (
                  <div
                    className="rounded-xl border overflow-hidden divide-y"
                    style={{
                      background: 'var(--bg-canvas)',
                      borderColor: 'var(--border-ink)',
                    }}
                  >
                    {radarWorlds.map(({ entry: w, proseHits, inScene }) => {
                      const isExpanded = expandedWorldIds.has(w.id);
                      return (
                        <div key={w.id} style={{ borderColor: 'var(--border-ink)' }}>
                          <div
                            role="button"
                            tabIndex={0}
                            aria-expanded={isExpanded}
                            onClick={() => toggleSetId(setExpandedWorldIds, w.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                toggleSetId(setExpandedWorldIds, w.id);
                              }
                            }}
                            className="min-h-[38px] px-2.5 py-1.5 flex items-center gap-1.5 cursor-pointer hover:bg-[var(--bg-hover)] transition select-none"
                          >
                            {isExpanded ? (
                              <ChevronDown
                                className="w-3 h-3 shrink-0"
                                style={{ color: 'var(--accent-indigo)' }}
                              />
                            ) : (
                              <ChevronRight
                                className="w-3 h-3 shrink-0"
                                style={{ color: 'var(--text-faint)' }}
                              />
                            )}
                            <span className="font-semibold text-[0.94em] truncate">
                              {w.title}
                            </span>
                            {w.category && (
                              <span
                                className="whitespace-nowrap shrink-0 px-1.5 py-0.5 rounded text-[0.72em] leading-none"
                                style={{
                                  background: 'var(--bg-subtle)',
                                  color: 'var(--text-muted)',
                                }}
                              >
                                {w.category}
                              </span>
                            )}
                            {w.tags?.includes('待完善') && (
                              <span
                                className="px-1.5 py-0.5 rounded text-[0.72em] leading-none font-medium shrink-0 whitespace-nowrap"
                                style={{
                                  background: 'var(--accent-amber-soft)',
                                  color: 'var(--accent-amber)',
                                }}
                              >
                                {tr('待完善', 'Draft')}
                              </span>
                            )}
                            {proseHits > 0 && (
                              <span
                                className="px-1.5 py-0.5 rounded-full text-[0.72em] leading-none font-semibold shrink-0 font-mono-code"
                                style={{
                                  background: 'var(--accent-indigo-soft)',
                                  color: 'var(--accent-indigo)',
                                }}
                                title={tr(`正文提及 ${proseHits} 次`, `Mentioned in prose ${proseHits} times`)}
                              >
                                ×{proseHits}
                              </span>
                            )}

                            <span className="flex-1" />

                            <div className="shrink-0 flex items-center gap-0.5">
                              {onSearchPriorMentions && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onSearchPriorMentions(w.title);
                                  }}
                                  className="p-1 rounded-md cursor-pointer transition hover:bg-[var(--bg-subtle)]"
                                  style={{ color: 'var(--text-muted)' }}
                                  title={tr(`查前文：「${w.title}」`, `Search prior chapters for "${w.title}"`)}
                                  aria-label={tr('查前文', 'Search history')}
                                >
                                  <Search className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onInsertText(w.title);
                                }}
                                className="p-1 rounded-md cursor-pointer transition hover:opacity-85"
                                style={{
                                  background: 'var(--accent-indigo-soft)',
                                  color: 'var(--accent-indigo)',
                                }}
                                title={tr(
                                  `插入「${w.title}」到正文光标处`,
                                  `Insert "${w.title}" at cursor`
                                )}
                                aria-label={tr('插入', 'Insert')}
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div
                              className="px-3 py-2 border-t space-y-1.5 text-[0.9em]"
                              style={{
                                background: 'var(--bg-surface)',
                                borderColor: 'var(--border-ink)',
                              }}
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {proseHits > 0 ? (
                                    <span
                                      className="px-1.5 py-0.2 rounded-full text-[0.78em] font-semibold"
                                      style={{
                                        background: 'var(--accent-indigo-soft)',
                                        color: 'var(--accent-indigo)',
                                      }}
                                    >
                                      {tr(`正文提及 ${proseHits} 次`, `In prose ×${proseHits}`)}
                                    </span>
                                  ) : (
                                    <span
                                      className="px-1.5 py-0.2 rounded-full text-[0.78em]"
                                      style={{
                                        background: 'var(--bg-subtle)',
                                        color: 'var(--text-muted)',
                                      }}
                                    >
                                      {tr('本章关联', 'Linked')}
                                    </span>
                                  )}
                                  {proseHits > 0 && inScene && (
                                    <span
                                      className="px-1.5 py-0.2 rounded-full text-[0.78em]"
                                      style={{
                                        background: 'var(--bg-subtle)',
                                        color: 'var(--text-muted)',
                                      }}
                                    >
                                      {tr('本章关联', 'Linked')}
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => onSetInspector({ kind: 'world', id: w.id })}
                                  className="text-[0.82em] font-medium hover:underline cursor-pointer shrink-0 whitespace-nowrap"
                                  style={{ color: 'var(--accent-indigo)' }}
                                >
                                  {tr('打开词条 ↗', 'Entry ↗')}
                                </button>
                              </div>

                              {w.summary?.trim() && (
                                <p
                                  className="text-[0.92em] leading-relaxed break-words"
                                  style={{ color: 'var(--text-ink)' }}
                                >
                                  <MentionRichText text={w.summary.trim()} />
                                </p>
                              )}

                              {w.details?.trim() && (
                                <p
                                  className="text-[0.88em] leading-relaxed whitespace-pre-wrap break-words"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  <MentionRichText text={w.details.trim()} />
                                </p>
                              )}

                              {w.attributes.length > 0 && (
                                <div
                                  className="p-2 rounded-lg space-y-1 text-[0.84em]"
                                  style={{
                                    background: 'var(--bg-canvas)',
                                    border: '1px solid var(--border-ink)',
                                  }}
                                >
                                  {w.attributes.map((attr, idx) => (
                                    <div key={idx} className="flex items-start gap-1.5 min-w-0">
                                      <span
                                        className="font-semibold shrink-0"
                                        style={{ color: 'var(--text-muted)' }}
                                      >
                                        {attr.key}
                                        {tr('：', ':')}
                                      </span>
                                      <span className="break-words" style={{ color: 'var(--text-ink)' }}>
                                        <MentionRichText text={attr.value} />
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Chapter Key Lines / Excerpts (Default Collapsed) */}
              {hasDraftExcerpt && (
                <section>
                  <div
                    className="rounded-xl border overflow-hidden"
                    style={{
                      background:
                        'color-mix(in srgb, var(--accent-amber-soft) 40%, var(--bg-canvas))',
                      borderColor:
                        'color-mix(in srgb, var(--accent-amber) 28%, var(--border-ink))',
                    }}
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={draftExcerptOpen}
                      onClick={() => setDraftExcerptOpen((v) => !v)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setDraftExcerptOpen((v) => !v);
                        }
                      }}
                      className="px-3 py-2 flex items-center justify-between gap-2 cursor-pointer hover:bg-[var(--bg-hover)] transition select-none"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        {draftExcerptOpen ? (
                          <ChevronDown
                            className="w-3 h-3 shrink-0"
                            style={{ color: 'var(--accent-amber)' }}
                          />
                        ) : (
                          <ChevronRight
                            className="w-3 h-3 shrink-0"
                            style={{ color: 'var(--accent-amber)' }}
                          />
                        )}
                        <Quote
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: 'var(--accent-amber)' }}
                        />
                        <span
                          className="text-[0.86em] font-semibold truncate"
                          style={{ color: 'var(--accent-amber)' }}
                        >
                          {tr('关键台词 / 摘录', 'Key lines / excerpts')}
                        </span>
                        <span
                          className="font-mono-code text-[0.78em] shrink-0"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {tr(`${draftWordCount} 字`, `${draftWordCount}`)}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInsertText(chapter.draft ?? '');
                        }}
                        className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[0.78em] font-medium cursor-pointer transition hover:opacity-85 whitespace-nowrap"
                        style={{
                          background: 'var(--accent-amber)',
                          color: '#ffffff',
                        }}
                      >
                        {tr('插入光标处', 'Insert')}
                      </button>
                    </div>

                    {draftExcerptOpen && (
                      <div
                        className="px-3 pb-2.5 pt-2 border-t max-h-56 overflow-y-auto text-[0.94em] font-serif-editorial leading-relaxed whitespace-pre-wrap break-words"
                        style={{
                          color: 'var(--text-ink)',
                          borderColor:
                            'color-mix(in srgb, var(--accent-amber) 22%, var(--border-ink))',
                        }}
                      >
                        <MentionRichText text={chapter.draft?.trim() ?? ''} />
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* Cross-book Inspiration Quick Lookup (Collapsible Compact List) */}
              <section className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <div
                    className="text-[0.86em] font-semibold flex items-center gap-1.5"
                    style={{ color: 'var(--accent-sage)' }}
                  >
                    <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                    {tr('跨作品灵感速查', 'Inspiration lookup')}
                  </div>
                  <span
                    className="font-mono-code text-[0.82em]"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {filteredInspirations.length}
                  </span>
                </div>

                <div
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border"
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
                    value={inspQuery}
                    onChange={(e) => setInspQuery(e.target.value)}
                    placeholder={tr(
                      '搜索灵感标题、正文、书名或标签…',
                      'Search title, content, book, or tags…'
                    )}
                    className="flex-1 min-w-0 bg-transparent text-[0.92em] outline-none"
                    style={{ color: 'var(--text-ink)' }}
                  />
                  {inspQuery && (
                    <button
                      type="button"
                      onClick={() => setInspQuery('')}
                      className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                      style={{ color: 'var(--text-faint)' }}
                      aria-label={tr('清空搜索', 'Clear search')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {inspirationsLoading ? (
                  <p
                    className="text-center py-4 text-[0.92em]"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {tr('正在加载灵感库…', 'Loading inspirations…')}
                  </p>
                ) : filteredInspirations.length === 0 ? (
                  <p
                    className="text-center py-5 px-4 rounded-xl border border-dashed text-[0.92em] leading-relaxed"
                    style={{
                      color: 'var(--text-faint)',
                      borderColor: 'var(--border-ink)',
                    }}
                  >
                    {inspQuery.trim()
                      ? tr('未找到匹配的灵感条目', 'No matching inspirations found')
                      : tr('暂无未归档的灵感条目', 'No active inspirations yet')}
                  </p>
                ) : (
                  <div
                    className="rounded-xl border overflow-hidden divide-y"
                    style={{
                      background: 'var(--bg-canvas)',
                      borderColor: 'var(--border-ink)',
                    }}
                  >
                    {filteredInspirations.map((item) => {
                      const isExpanded = expandedInspIds.has(item.id);
                      const insertPayload = item.content.trim() || item.title.trim();
                      return (
                        <div key={item.id} style={{ borderColor: 'var(--border-ink)' }}>
                          <div
                            role="button"
                            tabIndex={0}
                            aria-expanded={isExpanded}
                            onClick={() => toggleSetId(setExpandedInspIds, item.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                toggleSetId(setExpandedInspIds, item.id);
                              }
                            }}
                            className="min-h-[36px] px-2.5 py-1.5 flex items-center gap-1.5 cursor-pointer hover:bg-[var(--bg-hover)] transition select-none"
                          >
                            {isExpanded ? (
                              <ChevronDown
                                className="w-3 h-3 shrink-0"
                                style={{ color: 'var(--accent-sage)' }}
                              />
                            ) : (
                              <ChevronRight
                                className="w-3 h-3 shrink-0"
                                style={{ color: 'var(--text-faint)' }}
                              />
                            )}
                            {item.pinned && (
                              <Pin
                                className="w-3 h-3 shrink-0"
                                style={{ color: 'var(--accent-amber)' }}
                              />
                            )}
                            <span className="font-semibold text-[0.92em] truncate flex-1 min-w-0">
                              {item.title || tr('无标题灵感', 'Untitled inspiration')}
                            </span>
                            {insertPayload && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onInsertText(insertPayload);
                                }}
                                className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-md text-[0.76em] font-medium cursor-pointer transition hover:opacity-85 whitespace-nowrap"
                                style={{
                                  background: 'var(--accent-indigo-soft)',
                                  color: 'var(--accent-indigo)',
                                }}
                                title={tr('插入正文内容到光标处', 'Insert content at cursor')}
                              >
                                {tr('插入', 'Insert')}
                              </button>
                            )}
                          </div>

                          {isExpanded && (
                            <div
                              className="px-3 py-2 border-t space-y-1.5 text-[0.9em]"
                              style={{
                                background: 'var(--bg-surface)',
                                borderColor: 'var(--border-ink)',
                              }}
                            >
                              {item.content?.trim() && (
                                <p
                                  className="text-[0.92em] leading-relaxed whitespace-pre-wrap break-words"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  <MentionRichText text={item.content.trim()} />
                                </p>
                              )}
                              {(item.bookScope || item.tags.length > 0) && (
                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                  {item.bookScope && (
                                    <span
                                      className="px-1.5 py-0.5 rounded text-[0.78em]"
                                      style={{
                                        background: 'var(--accent-sage-soft)',
                                        color: 'var(--accent-sage)',
                                      }}
                                    >
                                      {item.bookScope}
                                    </span>
                                  )}
                                  {item.tags.slice(0, 4).map((tag) => (
                                    <span
                                      key={tag}
                                      className="px-1.5 py-0.5 rounded text-[0.78em]"
                                      style={{
                                        background: 'var(--bg-subtle)',
                                        color: 'var(--text-muted)',
                                      }}
                                    >
                                      #{tag}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      )}
    </aside>
  );
};

export const WritingPrompterPanel = React.memo(WritingPrompterPanelImpl);
WritingPrompterPanel.displayName = 'WritingPrompterPanel';
