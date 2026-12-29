import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUpRight,
  BookMarked,
  BookOpen,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Flag,
  LayoutList,
  Lightbulb,
  PanelLeftClose,
  Pin,
  Plus,
  Quote,
  Radar,
  Search,
  Square,
  X,
} from 'lucide-react';
import type { ManuscriptEntityScanResult } from '../../lib/manuscriptScanner';
import {
  countManuscriptWords,
  getCharacterStateUpToScene,
  type CharacterTimelineStateItem,
} from '../../lib/storyAnalytics';
import {
  FORESHADOWING_KIND_MAP,
  getForeshadowingKindLabel,
  getPlotStatusLabel,
  PLOT_STATUS_MAP,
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
  TimelineTrack,
  WorldEntry,
} from '../../types/novel';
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
  onToggleBeatKey: (beatKey: string) => void;
  onInsertText: (text: string) => void;
  onSetInspector: (target: InspectorTarget) => void;
  onJumpToChapters?: () => void;
  onClose?: () => void;
  fontSize?: number;
  className?: string;
}

type PrompterTab = 'chapters' | 'outline' | 'cast' | 'lore';

const CHAPTER_PAGE_SIZE = 80;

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
  onToggleBeatKey,
  onInsertText,
  onSetInspector,
  onJumpToChapters,
  onClose,
  fontSize = 14,
  className = '',
}) => {
  const { locale, tr } = useI18n();
  const { items: inspirationItems, loading: inspirationsLoading } = useInspirations();

  const [activeTab, setActiveTab] = useState<PrompterTab>('outline');
  const [inspQuery, setInspQuery] = useState('');
  const [chapterPickerOpen, setChapterPickerOpen] = useState(false);
  const [dirQuery, setDirQuery] = useState('');
  const [dirFilterLimit, setDirFilterLimit] = useState(CHAPTER_PAGE_SIZE);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerFilterLimit, setPickerFilterLimit] = useState(CHAPTER_PAGE_SIZE);

  const pickerRef = useRef<HTMLDivElement | null>(null);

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

  // Progressive chapter window state for large books (> 80 chapters)
  const isLargeChapterList = chapters.length > CHAPTER_PAGE_SIZE;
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

  // Reset picker progressive window & search when opened
  useEffect(() => {
    if (!chapterPickerOpen) return;
    setPickerQuery('');
    setPickerFilterLimit(CHAPTER_PAGE_SIZE);
    setPickerWindow(computeChapterWindow(chapters.length, activeChapterIdx, CHAPTER_PAGE_SIZE));
  }, [activeChapterIdx, chapterPickerOpen, chapters.length]);

  // Reset directory filter limit when query changes
  useEffect(() => {
    setDirFilterLimit(CHAPTER_PAGE_SIZE);
  }, [dirQuery]);

  // Indexed chapter list for directory tab (filtered or windowed)
  const directorySlice = useMemo(() => {
    const q = dirQuery.trim().toLowerCase();
    if (q) {
      const matched: { chap: Chapter; idx: number }[] = [];
      for (let idx = 0; idx < chapters.length; idx += 1) {
        const chap = chapters[idx];
        const numStr = String(idx + 1);
        const padStr = numStr.padStart(2, '0');
        if (
          (chap.title || '').toLowerCase().includes(q) ||
          numStr.includes(q) ||
          padStr.includes(q)
        ) {
          matched.push({ chap, idx });
        }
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
  }, [chapters, dirFilterLimit, dirQuery, dirWindow.end, dirWindow.start, isLargeChapterList]);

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
    if (q) {
      const matched: { chap: Chapter; idx: number }[] = [];
      for (let idx = 0; idx < chapters.length; idx += 1) {
        const chap = chapters[idx];
        const numStr = String(idx + 1);
        const padStr = numStr.padStart(2, '0');
        if (
          (chap.title || '').toLowerCase().includes(q) ||
          numStr.includes(q) ||
          padStr.includes(q)
        ) {
          matched.push({ chap, idx });
        }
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

  const lastSceneId = chapScenes[chapScenes.length - 1]?.id;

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

  // Cumulative character state up to the last scene of this chapter
  const characterStatesMap = useMemo(() => {
    const map = new Map<string, CharacterTimelineStateItem[]>();
    const targetSceneId = lastSceneId ?? '';
    for (const item of radarCharacters) {
      const states = getCharacterStateUpToScene(item.character.id, targetSceneId, data);
      map.set(item.character.id, states);
    }
    return map;
  }, [data, lastSceneId, radarCharacters]);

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

  const castTabCount = radarCharacters.length + chapterForeshadowings.length;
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

          {/* Current Chapter Dropdown Selector */}
          <div ref={pickerRef} className="relative flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setChapterPickerOpen((v) => !v)}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-left hover:bg-[var(--bg-hover)] cursor-pointer transition"
              style={{
                borderColor: chapterPickerOpen
                  ? 'var(--accent-indigo)'
                  : 'var(--border-ink)',
                background: 'var(--bg-canvas)',
                color: 'var(--text-ink)',
              }}
              aria-expanded={chapterPickerOpen}
              title={tr(
                `${chapter.title || '未命名章节'} · ${chapter.sceneIds.length} 场 · ${activeChapterWordCount.toLocaleString()} 字`,
                `${chapter.title || 'Untitled chapter'} · ${chapter.sceneIds.length} scenes · ${activeChapterWordCount.toLocaleString()} chars`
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

            {chapterPickerOpen && (
              <div
                className="absolute left-0 right-0 top-full mt-1.5 max-h-80 overflow-y-auto rounded-xl border p-1.5 z-50 space-y-1"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border-strong)',
                  boxShadow: 'var(--shadow-float)',
                }}
              >
                {isLargeChapterList && (
                  <div
                    className="sticky top-0 z-10 pb-1.5 mb-1 border-b"
                    style={{
                      background: 'var(--bg-elevated)',
                      borderColor: 'var(--border-ink)',
                    }}
                  >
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
                        className="flex-1 min-w-0 bg-transparent text-[1em] outline-none"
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
                          className="pl-4 flex items-center justify-between gap-2 text-[0.86em]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <span>
                            {tr(`${ch.sceneIds.length} 场`, `${ch.sceneIds.length} scenes`)}
                          </span>
                          <span className="font-mono-code">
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

      {/* ================= TAB 1: CHAPTERS DIRECTORY ================= */}
      {activeTab === 'chapters' ? (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Directory Top Bar */}
          <div className="px-3.5 pt-3 pb-2 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <BookMarked
                className="w-4 h-4 shrink-0"
                style={{ color: 'var(--accent-indigo)' }}
              />
              <span className="text-[0.9em] font-semibold truncate">
                {tr('全书章节目录', 'Book Chapters')}
              </span>
              <span
                className="font-mono-code text-[0.86em] px-2 py-0.5 rounded-md shrink-0"
                style={{
                  background: 'var(--bg-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                {chapters.length}
              </span>
            </div>

            <button
              type="button"
              onClick={onAddChapter}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[0.86em] font-medium cursor-pointer transition hover:opacity-85 shrink-0"
              style={{
                background: 'var(--accent-indigo-soft)',
                color: 'var(--accent-indigo)',
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              {tr('新建章节', 'New chapter')}
            </button>
          </div>

          {/* Quick Filter Input for Large Chapter Lists (> 80 chapters) */}
          {isLargeChapterList && (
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
                  className="flex-1 min-w-0 bg-transparent text-[1em] outline-none"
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
          <div className="flex-1 min-h-0 overflow-y-auto px-3 pb-3 space-y-2">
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
                    <button
                      key={chap.id}
                      type="button"
                      onClick={() => onSelectChapter(chap.id)}
                      className={`w-full text-left p-3.5 rounded-xl cursor-pointer transition relative group ${
                        isActive ? '' : 'hover:border-[var(--accent-indigo)]'
                      }`}
                      style={{
                        background: isActive ? 'var(--accent-indigo-soft)' : 'var(--bg-canvas)',
                        border: isActive
                          ? '1px solid color-mix(in srgb, var(--accent-indigo) 34%, transparent)'
                          : '1px solid var(--border-ink)',
                      }}
                    >
                      {/* Row 1: Status dot + Order + Full Title + Linked .md + Dirty yellow dot */}
                      <div className="flex items-start gap-2 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full mt-1.5 shrink-0"
                          style={{ background: statusMeta.dotColor }}
                          title={statusLabel}
                        />
                        <span
                          className="font-mono-code text-[0.86em] font-medium mt-0.5 shrink-0"
                          style={{
                            color: isActive ? 'var(--accent-indigo)' : 'var(--text-faint)',
                          }}
                        >
                          {indexLabel}
                        </span>
                        <span
                          className={`font-serif-editorial text-[1.05em] font-semibold leading-snug break-words flex-1 min-w-0 line-clamp-2 ${
                            chap.status === 'cut' ? 'line-through opacity-65' : ''
                          }`}
                          style={{ color: 'var(--text-ink)' }}
                          title={chap.title}
                        >
                          {chap.title || tr('未命名章节', 'Untitled chapter')}
                        </span>

                        <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
                          {hasLinkedFile && (
                            <span
                              className="inline-flex items-center"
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
                              <FileText className="w-3.5 h-3.5 opacity-70" />
                            </span>
                          )}
                          {isDirty && (
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ background: 'var(--accent-amber)' }}
                              title={tr('有未保存修改', 'Unsaved changes')}
                            />
                          )}
                        </div>
                      </div>

                      {/* Row 2: Scene count & live word count */}
                      <div
                        className="mt-2 pl-4 flex items-center justify-between gap-2 text-[0.86em]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <span className="truncate">
                          {tr(`${chap.sceneIds.length} 场`, `${chap.sceneIds.length} scenes`)}
                        </span>
                        <span
                          className="font-mono-code shrink-0"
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
                            ? tr(
                                `${wordCount.toLocaleString()} / ${targetWords.toLocaleString()} 字`,
                                `${wordCount.toLocaleString()} / ${targetWords.toLocaleString()}`
                              )
                            : tr(
                                `${wordCount.toLocaleString()} 字`,
                                `${wordCount.toLocaleString()} chars`
                              )}
                        </span>
                      </div>

                      {/* Row 3: 2px target word progress bar */}
                      {targetWords > 0 && (
                        <div
                          className="mt-2 ml-4 h-[2px] rounded-full overflow-hidden"
                          style={{ background: 'var(--border-ink)' }}
                          title={tr(
                            `写作进度：${wordCount.toLocaleString()} / ${targetWords.toLocaleString()} 字 (${progressPct}%)`,
                            `Progress: ${wordCount.toLocaleString()} / ${targetWords.toLocaleString()} (${progressPct}%)`
                          )}
                        >
                          <div
                            className="h-full rounded-full transition-[width] duration-200"
                            style={{
                              width: `${progressPct}%`,
                              background: goalReached
                                ? 'var(--accent-sage)'
                                : 'var(--accent-indigo)',
                            }}
                          />
                        </div>
                      )}
                    </button>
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
            className="px-3.5 py-2.5 border-t flex items-center justify-between gap-2 shrink-0"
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
              {/* Chapter Notes / Additional Notes */}
              {hasChapterNotes && (
                <div
                  className="rounded-xl p-3.5 space-y-2.5 border"
                  style={{
                    background: 'var(--bg-canvas)',
                    borderColor: 'var(--border-ink)',
                  }}
                >
                  {chapter.notes?.trim() && (
                    <div className="space-y-1">
                      <div
                        className="text-[0.86em] font-semibold tracking-wide"
                        style={{ color: 'var(--text-faint)' }}
                      >
                        {tr('本章备注', 'Chapter notes')}
                      </div>
                      <div
                        className="text-[1em] leading-relaxed whitespace-pre-wrap break-words"
                        style={{ color: 'var(--text-ink)' }}
                      >
                        <MentionRichText text={chapter.notes.trim()} />
                      </div>
                    </div>
                  )}
                  {chapter.hook?.trim() && (
                    <div
                      className={
                        chapter.notes?.trim()
                          ? 'pt-2.5 border-t space-y-1'
                          : 'space-y-1'
                      }
                      style={{ borderColor: 'var(--border-ink)' }}
                    >
                      <div
                        className="text-[0.86em] font-semibold tracking-wide"
                        style={{ color: 'var(--text-faint)' }}
                      >
                        {tr('补充备注', 'Additional notes')}
                      </div>
                      <div
                        className="text-[1em] leading-relaxed whitespace-pre-wrap break-words"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <MentionRichText text={chapter.hook.trim()} />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Beat Progress Bar */}
              {beatStats.total > 0 && (
                <div
                  className="rounded-xl px-3.5 py-3 space-y-2 border"
                  style={{
                    background: beatStats.allDone
                      ? 'var(--accent-sage-soft)'
                      : 'var(--bg-canvas)',
                    borderColor: beatStats.allDone
                      ? 'color-mix(in srgb, var(--accent-sage) 30%, transparent)'
                      : 'var(--border-ink)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-[0.9em] font-semibold flex items-center gap-1.5"
                      style={{
                        color: beatStats.allDone
                          ? 'var(--accent-sage)'
                          : 'var(--text-ink)',
                      }}
                    >
                      {beatStats.allDone && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                      {tr(
                        `桥段推进 ${beatStats.checked} / ${beatStats.total}`,
                        `Beats ${beatStats.checked} / ${beatStats.total}`
                      )}
                    </span>
                    <span
                      className="font-mono-code text-[0.86em] font-semibold"
                      style={{
                        color: beatStats.allDone
                          ? 'var(--accent-sage)'
                          : 'var(--text-muted)',
                      }}
                    >
                      {beatStats.percent}%
                    </span>
                  </div>
                  <div
                    className="h-2 w-full rounded-full overflow-hidden"
                    style={{
                      background: beatStats.allDone
                        ? 'color-mix(in srgb, var(--accent-sage) 20%, transparent)'
                        : 'var(--bg-subtle)',
                    }}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${beatStats.percent}%`,
                        background: beatStats.allDone
                          ? 'var(--accent-sage)'
                          : 'var(--accent-indigo)',
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Scene Checklist */}
              {chapScenes.length === 0 ? (
                <div
                  className="rounded-xl p-6 text-center space-y-3"
                  style={{
                    background: 'var(--bg-canvas)',
                    border: '1px dashed var(--border-strong)',
                  }}
                >
                  <LayoutList
                    className="w-7 h-7 mx-auto opacity-40"
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <div className="space-y-1.5">
                    <p className="font-serif-editorial font-semibold text-[1.05em]">
                      {tr('本章尚未编排任何场景', 'No scenes assigned to this chapter')}
                    </p>
                    <p
                      className="text-[1em] leading-relaxed"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {tr(
                        '前往章节编排将场景加入本章后，写作时可在此对照细纲并逐条勾选桥段。',
                        'Assign scenes in Chapters to view outline beats and check them off while writing.'
                      )}
                    </p>
                  </div>
                  {onJumpToChapters && (
                    <button
                      type="button"
                      onClick={onJumpToChapters}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[0.86em] font-semibold text-white cursor-pointer transition hover:opacity-90"
                      style={{ background: 'var(--accent-indigo)' }}
                    >
                      <LayoutList className="w-4 h-4" />
                      {tr('前往章节编排', 'Go to Chapters')}
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {chapScenes.map((sc, idx) => {
                    const track = trackMap.get(sc.trackId);
                    const directive = chapter.sceneDirectives?.[sc.id];
                    const sceneForeshadowings = sceneForeshadowingMap.get(sc.id) ?? [];
                    const isLastScene = idx === chapScenes.length - 1;
                    const transitionOut = directive?.transitionOut?.trim();

                    return (
                      <div key={`${sc.id}-${idx}`} className="flex flex-col">
                        <article
                          className="rounded-xl p-3.5 space-y-2.5 border"
                          style={{
                            background: 'var(--bg-canvas)',
                            borderColor: 'var(--border-ink)',
                            borderLeft: `3px solid ${track?.color || 'var(--accent-indigo)'}`,
                          }}
                        >
                          {/* Scene Header */}
                          <div className="flex items-start gap-2">
                            <span
                              className="font-mono-code text-[0.86em] font-semibold mt-0.5 shrink-0 select-none"
                              style={{ color: 'var(--accent-indigo)' }}
                            >
                              {String(idx + 1).padStart(2, '0')}.
                            </span>
                            <div className="flex-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <h4 className="font-serif-editorial font-semibold text-[1.05em] leading-snug break-words">
                                  {sc.title || tr('未命名场景', 'Untitled scene')}
                                </h4>
                                {sc.timeLabel && (
                                  <span
                                    className="px-2 py-0.5 rounded-md text-[0.86em] font-medium shrink-0"
                                    style={{
                                      background: 'var(--bg-subtle)',
                                      color: 'var(--text-muted)',
                                    }}
                                  >
                                    {sc.timeLabel}
                                  </span>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onSetInspector({ kind: 'plot', id: sc.id })}
                              className="p-1.5 rounded-lg cursor-pointer hover:bg-[var(--bg-hover)] transition shrink-0"
                              style={{ color: 'var(--text-muted)' }}
                              title={tr('打开场景工作台 ↗', 'Open Scene Workbench ↗')}
                              aria-label={tr('打开场景工作台', 'Open Scene Workbench')}
                            >
                              <ArrowUpRight className="w-4 h-4" />
                            </button>
                          </div>

                          {/* Scene Summary */}
                          {sc.summary?.trim() && (
                            <div
                              className="text-[1em] leading-relaxed whitespace-pre-wrap break-words"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <MentionRichText text={sc.summary.trim()} />
                            </div>
                          )}

                          {/* Checkable Beats */}
                          {sc.beats.length > 0 && (
                            <div className="space-y-1 pt-0.5">
                              {sc.beats.map((beat, bi) => {
                                const beatKey = `${sc.id}::${bi}`;
                                const isChecked = checkedBeatSet.has(beatKey);
                                return (
                                  <div
                                    key={beatKey}
                                    onClick={() => onToggleBeatKey(beatKey)}
                                    className="flex items-start gap-2.5 px-2 py-1.5 -mx-2 rounded-lg hover:bg-[var(--bg-hover)] transition cursor-pointer"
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
                                        <CheckSquare className="w-4 h-4" />
                                      ) : (
                                        <Square className="w-4 h-4" />
                                      )}
                                    </button>
                                    <span
                                      className={`flex-1 min-w-0 text-[1em] leading-relaxed break-words transition ${
                                        isChecked ? 'line-through opacity-60' : ''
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

                          {/* Chapter-specific Scene Note */}
                          {directive?.note?.trim() && (
                            <div
                              className="px-3 py-2 rounded-lg text-[1em] leading-relaxed break-words"
                              style={{
                                background: 'var(--bg-subtle)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              <span
                                className="text-[0.86em] font-semibold mr-2"
                                style={{ color: 'var(--text-faint)' }}
                              >
                                {tr('场景备注', 'Scene note')}
                              </span>
                              <MentionRichText text={directive.note.trim()} />
                            </div>
                          )}

                          {/* Scene Foreshadowing Badges */}
                          {sceneForeshadowings.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {sceneForeshadowings.map(({ thread, milestone }) => {
                                const kindMeta = FORESHADOWING_KIND_MAP[milestone.kind];
                                const color = kindMeta?.color ?? 'var(--accent-vermilion)';
                                return (
                                  <span
                                    key={milestone.id}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[0.86em] font-medium max-w-full"
                                    style={{
                                      background: `color-mix(in srgb, ${color} 12%, transparent)`,
                                      color,
                                      border: `1px solid color-mix(in srgb, ${color} 26%, transparent)`,
                                    }}
                                    title={milestone.note || thread.summary || thread.title}
                                  >
                                    <span className="font-semibold shrink-0">
                                      [{getForeshadowingKindLabel(milestone.kind, locale)}]
                                    </span>
                                    <span className="truncate">{thread.title}</span>
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </article>

                        {/* Inter-scene Transition Bar */}
                        {!isLastScene && transitionOut && (
                          <div
                            className="flex items-start gap-2 px-3 py-2 mt-2 rounded-lg border border-dashed"
                            style={{
                              background: 'var(--bg-subtle)',
                              borderColor: 'var(--border-strong)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            <ArrowDown
                              className="w-3.5 h-3.5 mt-1 shrink-0"
                              style={{ color: 'var(--accent-indigo)' }}
                            />
                            <span
                              className="text-[0.86em] font-semibold shrink-0 mt-0.5"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {tr('转场', 'Transition')}
                            </span>
                            <span
                              className="flex-1 min-w-0 text-[1em] leading-relaxed break-words"
                              style={{ color: 'var(--text-ink)' }}
                            >
                              {transitionOut}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* ================= TAB 3: CAST & CLUES ================= */}
          {activeTab === 'cast' && (
            <div className="space-y-5">
              {/* Anti-retcon Character Radar */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div
                    className="text-[0.9em] font-semibold flex items-center gap-1.5"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    <Radar className="w-4 h-4 shrink-0" />
                    {tr('防吃设定雷达 · 出场与提及人物', 'Continuity Radar · Cast')}
                  </div>
                  <span
                    className="font-mono-code text-[0.86em]"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {radarCharacters.length}
                  </span>
                </div>

                {radarCharacters.length === 0 ? (
                  <p
                    className="text-center py-6 px-4 rounded-xl border border-dashed text-[1em] leading-relaxed"
                    style={{
                      color: 'var(--text-faint)',
                      borderColor: 'var(--border-ink)',
                    }}
                  >
                    {tr(
                      '本章场景暂无标记出场人物，正文中也暂未提及角色。',
                      'No characters tagged in scenes or mentioned in prose yet.'
                    )}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {radarCharacters.map(({ character: ch, proseHits, inScene }) => {
                      const statesUpTo = characterStatesMap.get(ch.id) ?? [];
                      const recentStates = statesUpTo.slice(-4);
                      const subMeta = [ch.alias, ch.role].filter(Boolean).join(' · ');

                      return (
                        <div
                          key={ch.id}
                          onClick={() => onSetInspector({ kind: 'character', id: ch.id })}
                          className="p-3.5 rounded-xl border space-y-2.5 cursor-pointer hover:border-[var(--accent-indigo)] transition"
                          style={{
                            background: 'var(--bg-canvas)',
                            borderColor:
                              proseHits > 0
                                ? 'color-mix(in srgb, var(--accent-indigo) 32%, var(--border-ink))'
                                : 'var(--border-ink)',
                          }}
                        >
                          {/* Header: Dot + Name + Alias/Role + Quick Insert */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="w-3 h-3 rounded-full shrink-0"
                                  style={{ background: ch.color }}
                                />
                                <span className="font-semibold text-[1.05em] truncate">
                                  {ch.name}
                                </span>
                              </div>
                              {subMeta && (
                                <div
                                  className="text-[0.86em] truncate pl-5"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {subMeta}
                                </div>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onInsertText(ch.name);
                              }}
                              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[0.86em] font-medium cursor-pointer transition hover:opacity-85"
                              style={{
                                background: 'var(--accent-indigo-soft)',
                                color: 'var(--accent-indigo)',
                              }}
                              title={tr(
                                `插入「${ch.name}」到正文光标处`,
                                `Insert "${ch.name}" at cursor`
                              )}
                            >
                              <Plus className="w-3.5 h-3.5" />
                              {tr('插入', 'Insert')}
                            </button>
                          </div>

                          {/* Presence Badges */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            {proseHits > 0 ? (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[0.86em] font-semibold"
                                style={{
                                  background: 'var(--accent-indigo-soft)',
                                  color: 'var(--accent-indigo)',
                                }}
                              >
                                {tr(`正文提及 ${proseHits} 次`, `In prose ×${proseHits}`)}
                              </span>
                            ) : (
                              <span
                                className="inline-flex items-center px-2 py-0.5 rounded-full text-[0.86em] font-medium"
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
                                className="inline-flex items-center px-2 py-0.5 rounded-full text-[0.86em]"
                                style={{
                                  background: 'var(--bg-subtle)',
                                  color: 'var(--text-muted)',
                                }}
                              >
                                {tr('本章出场', 'In scene')}
                              </span>
                            )}
                          </div>

                          {/* Current Branch Fate */}
                          {ch.fateInBranch?.trim() && (
                            <div
                              className="px-3 py-2 rounded-lg text-[1em] leading-relaxed break-words"
                              style={{
                                background: 'var(--accent-vermilion-soft)',
                                color: 'var(--accent-vermilion)',
                              }}
                            >
                              <span className="font-semibold mr-1">
                                {tr('分支命运：', 'Branch fate: ')}
                              </span>
                              <span>{ch.fateInBranch.trim()}</span>
                            </div>
                          )}

                          {/* Short Bio Summary */}
                          {ch.summary?.trim() && (
                            <p
                              className="text-[1em] leading-relaxed line-clamp-3"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {ch.summary.trim()}
                            </p>
                          )}

                          {/* Cumulative Character State up to this Chapter */}
                          {recentStates.length > 0 && (
                            <div
                              className="pt-2.5 border-t space-y-2"
                              style={{ borderColor: 'var(--border-ink)' }}
                            >
                              <div
                                className="text-[0.86em] font-semibold flex items-center gap-1.5"
                                style={{ color: 'var(--accent-indigo)' }}
                              >
                                <Activity className="w-3.5 h-3.5 shrink-0" />
                                {tr('截至本章的累积状态', 'Cumulative state up to this chapter')}
                              </div>
                              <div className="space-y-1.5">
                                {recentStates.map((st) => (
                                  <div
                                    key={st.change.id}
                                    className="text-[1em] leading-relaxed break-words"
                                  >
                                    <span
                                      className="px-2 py-0.5 rounded text-[0.86em] mr-1.5 font-medium inline-block"
                                      style={{
                                        background: 'var(--accent-indigo-soft)',
                                        color: 'var(--accent-indigo)',
                                      }}
                                    >
                                      {st.change.category}
                                    </span>
                                    <span>{st.change.detail}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Chapter Foreshadowing Reminders */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div
                    className="text-[0.9em] font-semibold flex items-center gap-1.5"
                    style={{ color: 'var(--accent-vermilion)' }}
                  >
                    <Flag className="w-4 h-4 shrink-0" />
                    {tr('本章伏笔提醒', 'Foreshadowing reminders')}
                  </div>
                  <span
                    className="font-mono-code text-[0.86em]"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {chapterForeshadowings.length}
                  </span>
                </div>

                {chapterForeshadowings.length === 0 ? (
                  <p
                    className="text-center py-6 px-4 rounded-xl border border-dashed text-[1em] leading-relaxed"
                    style={{
                      color: 'var(--text-faint)',
                      borderColor: 'var(--border-ink)',
                    }}
                  >
                    {tr('本章场景暂未关联任何伏笔节点。', 'No foreshadowing milestones in this chapter.')}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {chapterForeshadowings.map(({ thread, milestone, scene }) => {
                      const kindMeta = FORESHADOWING_KIND_MAP[milestone.kind];
                      return (
                        <div
                          key={milestone.id}
                          className="p-3.5 rounded-xl border space-y-2"
                          style={{
                            background: 'var(--bg-canvas)',
                            borderColor: 'var(--border-ink)',
                          }}
                        >
                          <div className="flex items-center gap-2 flex-wrap min-w-0">
                            <span
                              className="px-2 py-0.5 rounded text-[0.86em] font-semibold text-white shrink-0"
                              style={{
                                background: kindMeta?.color ?? 'var(--accent-vermilion)',
                              }}
                            >
                              {getForeshadowingKindLabel(milestone.kind, locale)}
                            </span>
                            <span className="font-semibold text-[1.05em] break-words">
                              {thread.title}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 text-[0.86em]">
                            <span style={{ color: 'var(--text-faint)' }}>
                              {tr('对应场景：', 'Scene: ')}
                            </span>
                            <button
                              type="button"
                              onClick={() => onSetInspector({ kind: 'plot', id: scene.id })}
                              className="truncate hover:underline cursor-pointer font-medium"
                              style={{ color: 'var(--accent-indigo)' }}
                            >
                              {scene.title || tr('未命名场景', 'Untitled scene')}
                            </button>
                          </div>

                          {milestone.note?.trim() && (
                            <p
                              className="text-[1em] leading-relaxed break-words"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {milestone.note.trim()}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ================= TAB 4: LORE & EXCERPTS ================= */}
          {activeTab === 'lore' && (
            <div className="space-y-5">
              {/* Linked & Mentioned Worldbuilding */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div
                    className="text-[0.9em] font-semibold flex items-center gap-1.5"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    <BookOpen className="w-4 h-4 shrink-0" />
                    {tr('关联与提及的世界观设定', 'Linked & mentioned lore')}
                  </div>
                  <span
                    className="font-mono-code text-[0.86em]"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {radarWorlds.length}
                  </span>
                </div>

                {radarWorlds.length === 0 ? (
                  <p
                    className="text-center py-6 px-4 rounded-xl border border-dashed text-[1em] leading-relaxed"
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
                  <div className="space-y-2.5">
                    {radarWorlds.map(({ entry: w, proseHits, inScene }) => (
                      <div
                        key={w.id}
                        onClick={() => onSetInspector({ kind: 'world', id: w.id })}
                        className="p-3.5 rounded-xl border space-y-2 cursor-pointer hover:border-[var(--accent-indigo)] transition"
                        style={{
                          background: 'var(--bg-canvas)',
                          borderColor:
                            proseHits > 0
                              ? 'color-mix(in srgb, var(--accent-indigo) 32%, var(--border-ink))'
                              : 'var(--border-ink)',
                        }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1 flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-[1.05em] break-words">
                              {w.title}
                            </span>
                            {w.category && (
                              <span
                                className="px-2 py-0.5 rounded text-[0.86em] shrink-0"
                                style={{
                                  background: 'var(--bg-subtle)',
                                  color: 'var(--text-muted)',
                                }}
                              >
                                {w.category}
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onInsertText(w.title);
                            }}
                            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[0.86em] font-medium cursor-pointer transition hover:opacity-85"
                            style={{
                              background: 'var(--accent-indigo-soft)',
                              color: 'var(--accent-indigo)',
                            }}
                            title={tr(
                              `插入「${w.title}」到正文光标处`,
                              `Insert "${w.title}" at cursor`
                            )}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            {tr('插入', 'Insert')}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {proseHits > 0 ? (
                            <span
                              className="inline-flex items-center px-2 py-0.5 rounded-full text-[0.86em] font-semibold"
                              style={{
                                background: 'var(--accent-indigo-soft)',
                                color: 'var(--accent-indigo)',
                              }}
                            >
                              {tr(`正文提及 ${proseHits} 次`, `In prose ×${proseHits}`)}
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center px-2 py-0.5 rounded-full text-[0.86em]"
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
                              className="inline-flex items-center px-2 py-0.5 rounded-full text-[0.86em]"
                              style={{
                                background: 'var(--bg-subtle)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              {tr('本章关联', 'Linked')}
                            </span>
                          )}
                        </div>

                        {(w.summary || w.details) && (
                          <p
                            className="text-[1em] leading-relaxed line-clamp-4"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {w.summary || w.details}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Chapter Key Lines / Excerpts (chapter.draft) */}
              {hasDraftExcerpt && (
                <section className="space-y-2.5">
                  <div
                    className="rounded-xl p-3.5 space-y-2.5 border"
                    style={{
                      background:
                        'color-mix(in srgb, var(--accent-amber-soft) 45%, var(--bg-canvas))',
                      borderColor:
                        'color-mix(in srgb, var(--accent-amber) 28%, var(--border-ink))',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Quote
                          className="w-4 h-4 shrink-0"
                          style={{ color: 'var(--accent-amber)' }}
                        />
                        <span
                          className="text-[0.9em] font-semibold truncate"
                          style={{ color: 'var(--accent-amber)' }}
                        >
                          {tr('本章关键台词 / 片段摘录', 'Key lines / excerpts')}
                        </span>
                        <span
                          className="font-mono-code text-[0.86em] shrink-0"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {tr(`${draftWordCount} 字`, `${draftWordCount} chars`)}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => onInsertText(chapter.draft ?? '')}
                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[0.86em] font-medium cursor-pointer transition hover:opacity-85"
                        style={{
                          background: 'var(--accent-amber)',
                          color: '#ffffff',
                        }}
                      >
                        {tr('插入光标处', 'Insert at cursor')}
                      </button>
                    </div>

                    <div
                      className="max-h-56 overflow-y-auto text-[1em] font-serif-editorial leading-relaxed whitespace-pre-wrap break-words pr-1"
                      style={{ color: 'var(--text-ink)' }}
                    >
                      {chapter.draft?.trim()}
                    </div>
                  </div>
                </section>
              )}

              {/* Cross-book Inspiration Quick Lookup */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div
                    className="text-[0.9em] font-semibold flex items-center gap-1.5"
                    style={{ color: 'var(--accent-sage)' }}
                  >
                    <Lightbulb className="w-4 h-4 shrink-0" />
                    {tr('跨作品灵感速查', 'Inspiration lookup')}
                  </div>
                  <span
                    className="font-mono-code text-[0.86em]"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {filteredInspirations.length}
                  </span>
                </div>

                <div
                  className="flex items-center gap-2 px-3 py-2 rounded-xl border"
                  style={{
                    background: 'var(--bg-input)',
                    borderColor: 'var(--border-input)',
                  }}
                >
                  <Search
                    className="w-4 h-4 shrink-0"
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
                    className="flex-1 min-w-0 bg-transparent text-[1em] outline-none"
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
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {inspirationsLoading ? (
                  <p
                    className="text-center py-5 text-[1em]"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {tr('正在加载灵感库…', 'Loading inspirations…')}
                  </p>
                ) : filteredInspirations.length === 0 ? (
                  <p
                    className="text-center py-6 px-4 rounded-xl border border-dashed text-[1em] leading-relaxed"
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
                  <div className="space-y-2.5">
                    {filteredInspirations.map((item) => {
                      const insertPayload = item.content.trim() || item.title.trim();
                      return (
                        <div
                          key={item.id}
                          className="p-3.5 rounded-xl border space-y-2"
                          style={{
                            background: 'var(--bg-canvas)',
                            borderColor: 'var(--border-ink)',
                          }}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                              {item.pinned && (
                                <Pin
                                  className="w-3.5 h-3.5 shrink-0"
                                  style={{ color: 'var(--accent-amber)' }}
                                />
                              )}
                              <span className="font-semibold text-[1.05em] truncate">
                                {item.title || tr('无标题灵感', 'Untitled inspiration')}
                              </span>
                            </div>
                            {insertPayload && (
                              <button
                                type="button"
                                onClick={() => onInsertText(insertPayload)}
                                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[0.86em] font-medium cursor-pointer transition hover:opacity-85"
                                style={{
                                  background: 'var(--accent-indigo-soft)',
                                  color: 'var(--accent-indigo)',
                                }}
                                title={tr('插入正文内容到光标处', 'Insert content at cursor')}
                              >
                                {tr('插入光标处', 'Insert at cursor')}
                              </button>
                            )}
                          </div>

                          {item.content?.trim() && (
                            <p
                              className="text-[1em] leading-relaxed line-clamp-3 whitespace-pre-wrap break-words"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {item.content.trim()}
                            </p>
                          )}

                          {(item.bookScope || item.tags.length > 0) && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {item.bookScope && (
                                <span
                                  className="px-2 py-0.5 rounded text-[0.86em]"
                                  style={{
                                    background: 'var(--accent-sage-soft)',
                                    color: 'var(--accent-sage)',
                                  }}
                                >
                                  {item.bookScope}
                                </span>
                              )}
                              {item.tags.slice(0, 3).map((tag) => (
                                <span
                                  key={tag}
                                  className="px-2 py-0.5 rounded text-[0.86em]"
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
