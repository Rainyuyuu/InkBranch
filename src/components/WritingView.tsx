import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {  Feather,  Plus,} from 'lucide-react';
import {
  buildInitialChapterFrontmatter,
  joinFrontmatter,
  splitFrontmatter,
} from '../lib/frontmatter';
import {
  getManuscriptBridge,
  getManuscriptGit,
  getTrashBridge,
  isObsidianViewActive,
  isRunningInObsidian,
  registerBeforeUnloadFlush,
  resolveChapterGitRepoDir,
} from '../lib/hostBridge';
import {
  scanManuscriptEntities,
  type ManuscriptEntityScanResult,
} from '../lib/manuscriptScanner';
import {
  analyzeManuscriptWords,
  countManuscriptWords,
  type ManuscriptWordStats,
} from '../lib/storyAnalytics';
import {
  normalizeVaultPath,
} from '../lib/vaultMiniGit';
import { getObsidianHost } from '../lib/hostBridge';
import { makeId } from '../lib/id';
import type { ManuscriptRepoSnapshot } from '../lib/manuscriptMiniGit';
import { formatBranchDisplayName } from '../lib/storyConstants';
import { sanitizeFolderSegment } from '../lib/vaultMiniGit';
import {
  formatForWebNovelCopy,
  type WebNovelCopyStyle,
} from '../lib/webnovelFormat';
import {
  detectUnmatchedQuotes,
  loadSensitiveWordBank,
  parseSensitiveWordBank,
  saveSensitiveWordBank,
  scanSensitiveWords,
  type StoredSensitiveWordBank,
} from '../lib/webnovelProofread';
import {
  computeSpeedSnapshot,
  createEmptyTodayProgress,
  createTypingSpeedTracker,
  flushWritingHistoryVaultSync,
  getLocalDateKey,
  loadTodayWritingProgress,
  recordTypingProgress,
  resetTrackerChapter,
  saveTodayWritingProgress,
  syncWritingHistoryWithVault,
  type SpeedSnapshot,
  type TodayWritingProgress,
  type TypingSpeedTracker,
  type WritingChangeSource,
} from '../lib/writingMetrics';
import { useNovelCore } from '../store/NovelContext';
import { useWorkbenchUI } from '../store/WorkbenchUIContext';
import {
  clampWritingSidebarRatio,
  useSettings,
  WRITING_SIDEBAR_RATIO_DEFAULT,
  WRITING_SIDEBAR_RATIO_MAX,
  WRITING_SIDEBAR_RATIO_MIN,
} from '../store/SettingsContext';
import type { Chapter, Character, RepoSnapshot } from '../types/novel';

const LazyChaptersView = React.lazy(() =>
  import('./ChaptersView').then((m) => ({ default: m.ChaptersView }))
);
import {
  ManuscriptEditorSurface,
  type ManuscriptChangeMeta,
  type ManuscriptEditorHandle,
} from './writing/ManuscriptEditorSurface';
import { SensitiveWordsModal } from './writing/SensitiveWordsModal';
import {
  ManuscriptDiffMergeModal,
} from './writing/ManuscriptDiffMergeModal';
import { ManuscriptGitDrawer } from './writing/ManuscriptGitDrawer';
import { ManuscriptReadingPreview } from './writing/ManuscriptReadingPreview';
import { MobileWritingQuickBar } from './writing/MobileWritingQuickBar';
import type { ChapterManuscriptStat } from './writing/WritingChapterSidebar';
import { WritingFindReplaceBar } from './writing/WritingFindReplaceBar';
import { WritingPrompterPanel } from './writing/WritingPrompterPanel';
import { WritingStatusBar } from './writing/WritingStatusBar';

import { WritingBanners } from './writing/WritingBanners';
import { WritingStateCaptureModal } from './writing/WritingStateCaptureModal';
import { WritingToolbar } from './writing/WritingToolbar';
import { useChapterManuscriptGit } from './writing/useChapterManuscriptGit';
import { useChapterManuscriptStats } from './writing/useChapterManuscriptStats';
import { useWritingFindReplace } from './writing/useWritingFindReplace';
import { useWritingQuickCapture } from './writing/useWritingQuickCapture';
import {
  buildRenamedChapterPath,
  DEBOUNCE_SAVE_MS,
  DEFAULT_CHAPTER_TARGET_WORDS,
  EMPTY_SCAN_RESULT,
  EMPTY_WORD_STATS,
  ENTITY_SCAN_DEBOUNCE_MS,
  formatConflictStamp,
  getBookTitle,
  makeProjectKey,
  MAX_DIRTY_WAIT_MS,
  SPEED_TICK_INTERVAL_MS,
  splitPathStem,
  TODAY_PROGRESS_SAVE_DEBOUNCE_MS,
  WEB_NOVEL_COPY_STYLE_OPTIONS,
  WORD_STATS_THROTTLE_MS,
  writeTextToClipboard,
  type ConflictInfo,
  type FlushOptions,
  type LoadedDocState,
  type SaveIndicatorState,
} from './writing/writingViewShared';


export const WritingView: React.FC = () => {
  const {
    repo,
    addChapter,
    updateChapter,
    updateNovel,
    updatePlotCard,
    addSceneToChapter,
    addSceneStateChange,
    addSceneWorldStateChange,
    readRefData,
    flushSaveNow,
  } = useNovelCore();
  const {
    activeWriteChapterId,
    setActiveWriteChapterId,
    setInspector,
    notify,
    writingSubView,
    setWritingSubView,
    openScenesView,
    focusViewItem,
  } = useWorkbenchUI();
  const { settings, updateSettings, locale, tr } = useSettings();

  const bridge = getManuscriptBridge();
  const bridgeRef = useRef(bridge);
  bridgeRef.current = bridge;

  const manuscriptGit = getManuscriptGit();
  const manuscriptGitRef = useRef(manuscriptGit);
  manuscriptGitRef.current = manuscriptGit;

  const repoRef = useRef(repo);
  repoRef.current = repo;

  const trRef = useRef(tr);
  trRef.current = tr;

  const projectKey = makeProjectKey(repo);
  const projectKeyRef = useRef(projectKey);
  projectKeyRef.current = projectKey;

  const data = repo?.data ?? null;

  const chapters = useMemo(
    () => [...(data?.chapters ?? [])].sort((a, b) => a.order - b.order),
    [data?.chapters]
  );

  const activeChapter = useMemo<Chapter | null>(() => {
    if (chapters.length === 0) return null;
    if (activeWriteChapterId) {
      const matched = chapters.find((c) => c.id === activeWriteChapterId);
      if (matched) return matched;
    }
    return chapters[0];
  }, [activeWriteChapterId, chapters]);

  const activeChapterId = activeChapter?.id ?? null;
  const activeChapterIdRef = useRef<string | null>(activeChapterId);
  activeChapterIdRef.current = activeChapterId;
  const activeChapterIdx = useMemo(
    () => (activeChapterId ? chapters.findIndex((c) => c.id === activeChapterId) : -1),
    [activeChapterId, chapters]
  );

  const boundLinkedPath = useMemo(
    () =>
      activeChapter?.linkedNotePath?.trim()
        ? normalizeVaultPath(activeChapter.linkedNotePath)
        : '',
    [activeChapter?.linkedNotePath]
  );

  const resolveChapterPath = useCallback(
    (chap: Chapter, currentRepo: RepoSnapshot): string => {
      const linked = chap.linkedNotePath?.trim();
      if (linked) return normalizeVaultPath(linked);
      return normalizeVaultPath(
        bridgeRef.current.resolveDefaultChapterPath({
          bookTitle: getBookTitle(currentRepo),
          chapterTitle: chap.title || '未命名章节',
        })
      );
    },
    []
  );

  const effectivePath = useMemo(() => {
    if (!activeChapter || !repo) return '';
    return resolveChapterPath(activeChapter, repo);
  }, [activeChapter, repo, resolveChapterPath]);

  const chapterGitKey = useMemo(() => {
    if (!activeChapter) return '';
    return activeChapter.manuscriptGitId?.trim() || activeChapter.id;
  }, [activeChapter]);

  const chapterGitRepoDir = useMemo(() => {
    if (!chapterGitKey || !repo) return '';
    return resolveChapterGitRepoDir(
      repo.projectPath,
      repo.data.meta.title || repo.projectName,
      chapterGitKey
    );
  }, [chapterGitKey, repo]);

  // Editor & container refs
  const containerRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<ManuscriptEditorHandle | null>(null);
  const savedEditorScrollTopRef = useRef<number | null>(null);
  const copyMenuRef = useRef<HTMLDivElement | null>(null);
  const copyMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const aaMenuRef = useRef<HTMLDivElement | null>(null);
  const aaButtonRef = useRef<HTMLButtonElement | null>(null);
  const chapterDropdownRef = useRef<HTMLDivElement | null>(null);
  const chapterDropdownBtnRef = useRef<HTMLButtonElement | null>(null);

  // Authoritative mutable document buffer ref
  const docRef = useRef<LoadedDocState | null>(null);
  const inFlightFlushRef = useRef<Promise<boolean> | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const maxWaitTimerRef = useRef<number | null>(null);
  const wordStatsTimerRef = useRef<number | null>(null);
  const pendingChangeSourceRef = useRef<WritingChangeSource>('typing');
  const loadSeqRef = useRef(0);
  const selectSeqRef = useRef(0);

  // Progressive batched stat for sidebar word counts
  const { chapterStats, setChapterStats } = useChapterManuscriptStats({
    repo,
    chapters,
    projectKey,
    projectKeyRef,
    activeChapterIdRef,
    docRef,
    bridge,
    resolveChapterPath,
  });

  // Session net words tracking per (projectKey::chapterId)
  const sessionBaselineRef = useRef<Map<string, number>>(new Map());
  const sessionCurrentRef = useRef<Map<string, number>>(new Map());

  // Real-time typing speed & today progress tracking (Vault-scoped)
  const [initialTodayProgress] = useState<TodayWritingProgress>(() =>
    loadTodayWritingProgress()
  );
  const todayProgressRef = useRef<TodayWritingProgress>(initialTodayProgress);
  const trackerRef = useRef<TypingSpeedTracker>(
    createTypingSpeedTracker('', 0, initialTodayProgress.peakSpeedPerHour)
  );
  const todaySaveTimerRef = useRef<number | null>(null);
  const todayDirtyRef = useRef(false);

  // UI state
  const [body, setBody] = useState('');
  const [wordStats, setWordStats] = useState<ManuscriptWordStats>(EMPTY_WORD_STATS);
  const [loadingChapter, setLoadingChapter] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saveState, setSaveState] = useState<SaveIndicatorState>('saved');
  const [conflictState, setConflictState] = useState<ConflictInfo | null>(null);
  const [deletedExternally, setDeletedExternally] = useState(false);
  const [activePathDisplay, setActivePathDisplay] = useState('');
  const [sessionNetWords, setSessionNetWords] = useState(0);
  const [todayNetWords, setTodayNetWords] = useState<number>(
    () => initialTodayProgress.netWords
  );
  const [speedSnapshot, setSpeedSnapshot] = useState<SpeedSnapshot>(() =>
    computeSpeedSnapshot(trackerRef.current, todayProgressRef.current)
  );
  const [speedDashboardOpen, setSpeedDashboardOpen] = useState(false);
  const [scannedEntities, setScannedEntities] =
    useState<ManuscriptEntityScanResult>(EMPTY_SCAN_RESULT);

  // Responsive & panel layout state
  const [containerWidth, setContainerWidth] = useState<number>(1280);
  const [isCoarsePointer, setIsCoarsePointer] = useState<boolean>(
    () =>
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(pointer: coarse)').matches)
  );
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false);
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const dragRatioRef = useRef<number | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const [zenMode, setZenMode] = useState(false);
  const [surfaceMode, setSurfaceMode] = useState<'edit' | 'preview'>('edit');

  // Toolbar popovers & inline editors
  const [copyMenuOpen, setCopyMenuOpen] = useState(false);
  const [sensitiveModalOpen, setSensitiveModalOpen] = useState(false);
  const [sensitiveBank, setSensitiveBank] = useState<StoredSensitiveWordBank>(() =>
    loadSensitiveWordBank()
  );
  const sensitiveEntries = useMemo(
    () => parseSensitiveWordBank(sensitiveBank.text),
    [sensitiveBank.text]
  );

  // Sync linked Vault sensitive-word note when opening the copy popover
  useEffect(() => {
    if (!copyMenuOpen || !sensitiveBank.notePath) return;
    const host = getObsidianHost();
    if (!host?.readVaultNote) return;
    let cancelled = false;
    void host
      .readVaultNote(sensitiveBank.notePath)
      .then((content) => {
        if (cancelled || content === null) return;
        setSensitiveBank((prev) => {
          if (prev.notePath !== sensitiveBank.notePath || prev.text === content) return prev;
          const next = { ...prev, text: content };
          saveSensitiveWordBank(next);
          return next;
        });
      })
      .catch(() => {
        // Keep last cached local list when linked note is temporarily unavailable
      });
    return () => {
      cancelled = true;
    };
  }, [copyMenuOpen, sensitiveBank.notePath]);

  const handleSaveSensitiveBank = useCallback((nextBank: StoredSensitiveWordBank) => {
    setSensitiveBank(nextBank);
    saveSensitiveWordBank(nextBank);
  }, []);
  const [aaMenuOpen, setAaMenuOpen] = useState(false);
  const [chapterDropdownOpen, setChapterDropdownOpen] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const titleInputCancelledRef = useRef(false);
  const renamingChaptersRef = useRef<Set<string>>(new Set());


  const bodyRef = useRef(body);
  bodyRef.current = body;

  // Multi-branch sharing state
  const [sharedBranches, setSharedBranches] = useState<string[]>([]);
  const [forkingBranchDraft, setForkingBranchDraft] = useState(false);
  const [resolvingConflict, setResolvingConflict] = useState(false);

  // Dismissible notices
  const [webNoticeDismissed, setWebNoticeDismissed] = useState(false);
  const [dismissedDraftImportIds, setDismissedDraftImportIds] = useState<Set<string>>(
    () => new Set()
  );

  // Derived responsive flags (>= 900px docked resizable split defaulting to 50/50, < 900px floating drawer)
  const canDockLeft = containerWidth >= 900;
  const isNarrow = containerWidth < 768;
  const leftDocked = !zenMode && canDockLeft && settings.writingPrompterOpen;
  const persistedSidebarRatio = clampWritingSidebarRatio(settings.writingSidebarRatio);
  const activeRatio = dragRatio ?? persistedSidebarRatio;
  const isResizingSidebar = dragRatio !== null;
  const leftWidth = useMemo(() => {
    const minW = 280;
    const maxW = Math.max(
      minW,
      Math.min(containerWidth - 360, containerWidth * WRITING_SIDEBAR_RATIO_MAX)
    );
    return Math.round(Math.min(maxW, Math.max(minW, containerWidth * activeRatio)));
  }, [activeRatio, containerWidth]);

  // Actual width of the right editor pane (container-based, never window.innerWidth)
  const editorPaneWidth = leftDocked
    ? Math.max(320, containerWidth - leftWidth)
    : containerWidth;
  const isCompactToolbar = editorPaneWidth < 900;
  const isTwoRowToolbar = leftDocked ? editorPaneWidth < 460 : editorPaneWidth < 620;
  const isUltraCompactToolbar = editorPaneWidth < 460;
  const showSharedBranchInline = editorPaneWidth >= 1120;

  const cleanupSidebarDrag = useCallback(() => {
    if (dragCleanupRef.current) {
      const fn = dragCleanupRef.current;
      dragCleanupRef.current = null;
      fn();
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanupSidebarDrag();
    };
  }, [cleanupSidebarDrag]);

  useEffect(() => {
    if (!leftDocked && dragCleanupRef.current) {
      cleanupSidebarDrag();
      dragRatioRef.current = null;
      setDragRatio(null);
    }
  }, [cleanupSidebarDrag, leftDocked]);

  const handleSidebarResizePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const containerEl = containerRef.current;
      if (!containerEl) return;
      const initialRect = containerEl.getBoundingClientRect();
      if (initialRect.width <= 0) return;

      e.preventDefault();
      cleanupSidebarDrag();

      const prevUserSelect = document.body.style.userSelect;
      const prevCursor = document.body.style.cursor;
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';

      const startRatio = clampWritingSidebarRatio(settings.writingSidebarRatio);
      dragRatioRef.current = startRatio;
      setDragRatio(startRatio);

      let didMove = false;

      const computeClampedRatio = (clientX: number): number => {
        const rect = containerRef.current?.getBoundingClientRect() ?? initialRect;
        const width = rect.width > 0 ? rect.width : initialRect.width;
        const minW = 280;
        const maxW = Math.max(
          minW,
          Math.min(width - 360, width * WRITING_SIDEBAR_RATIO_MAX)
        );
        const clampedPx = Math.min(maxW, Math.max(minW, clientX - rect.left));
        return clampWritingSidebarRatio(clampedPx / width);
      };

      const onPointerMove = (ev: PointerEvent) => {
        didMove = true;
        const nextRatio = computeClampedRatio(ev.clientX);
        dragRatioRef.current = nextRatio;
        setDragRatio(nextRatio);
      };

      const finishDrag = (commit: boolean) => {
        cleanupSidebarDrag();
        const finalRatio = dragRatioRef.current;
        dragRatioRef.current = null;
        setDragRatio(null);
        if (commit && didMove && finalRatio !== null) {
          const rounded = Math.round(finalRatio * 10000) / 10000;
          updateSettings({ writingSidebarRatio: clampWritingSidebarRatio(rounded) });
        }
      };

      const onPointerUp = () => finishDrag(true);
      const onPointerCancel = () => finishDrag(false);

      dragCleanupRef.current = () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerCancel);
        document.body.style.userSelect = prevUserSelect;
        document.body.style.cursor = prevCursor;
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerCancel);
    },
    [cleanupSidebarDrag, settings.writingSidebarRatio, updateSettings]
  );

  const handleResetSidebarRatio = useCallback(() => {
    cleanupSidebarDrag();
    dragRatioRef.current = null;
    setDragRatio(null);
    updateSettings({ writingSidebarRatio: WRITING_SIDEBAR_RATIO_DEFAULT });
  }, [cleanupSidebarDrag, updateSettings]);

  // Measure container width via ResizeObserver (never window.innerWidth)
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const initialW = el.getBoundingClientRect().width;
    if (initialW > 0) {
      setContainerWidth(initialW);
    }
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width;
      if (typeof w === 'number' && w > 0) {
        setContainerWidth(w);
        if (w >= 900) {
          setLeftDrawerOpen(false);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [chapters.length === 0]);

  // React to touch / coarse pointer capability changes for MobileWritingQuickBar
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(pointer: coarse)');
    setIsCoarsePointer(mq.matches);
    const onChange = (ev: MediaQueryListEvent) => setIsCoarsePointer(ev.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  // Preserve textarea scroll position across edit <-> preview CSS hidden transitions
  const handleChangeSurfaceMode = useCallback((nextMode: 'edit' | 'preview') => {
    if (nextMode === 'preview') {
      if (editorRef.current) {
        savedEditorScrollTopRef.current = editorRef.current.getScrollTop();
      }
      setSurfaceMode('preview');
    } else {
      setSurfaceMode('edit');
    }
  }, []);

  const handleBackToEdit = useCallback(() => {
    handleChangeSurfaceMode('edit');
  }, [handleChangeSurfaceMode]);

  useLayoutEffect(() => {
    if (surfaceMode === 'edit' && savedEditorScrollTopRef.current !== null) {
      const top = savedEditorScrollTopRef.current;
      savedEditorScrollTopRef.current = null;
      editorRef.current?.setScrollTop(top);
    }
  }, [surfaceMode]);

  // Keep title input synced with active chapter
  useEffect(() => {
    setTitleDraft(activeChapter?.title ?? '');
  }, [activeChapter?.id, activeChapter?.title]);

  const flushPendingWordStatsNow = useCallback((silent = false) => {
    if (wordStatsTimerRef.current === null) return;
    window.clearTimeout(wordStatsTimerRef.current);
    wordStatsTimerRef.current = null;
    const changeSource = pendingChangeSourceRef.current;
    pendingChangeSourceRef.current = 'typing';
    const doc = docRef.current;
    if (!doc) return;
    const stats = analyzeManuscriptWords(doc.body);
    const chapterKey = `${doc.projectKey}::${doc.chapterId}`;
    if (trackerRef.current.lastChapterKey === chapterKey) {
      const res = recordTypingProgress(
        trackerRef.current,
        todayProgressRef.current,
        chapterKey,
        stats.total,
        Date.now(),
        changeSource
      );
      trackerRef.current = res.tracker;
      todayProgressRef.current = res.today;
      if (res.changed) {
        todayDirtyRef.current = true;
      }
      if (!silent) {
        setWordStats(stats);
        setSpeedSnapshot(res.snapshot);
        setTodayNetWords(res.today.netWords);
      }
    } else if (!silent) {
      setWordStats(stats);
    }
  }, []);

  const flushTodayProgressNow = useCallback(
    (silent = false) => {
      flushPendingWordStatsNow(silent);
      if (todaySaveTimerRef.current !== null) {
        window.clearTimeout(todaySaveTimerRef.current);
        todaySaveTimerRef.current = null;
      }
      if (todayDirtyRef.current) {
        todayDirtyRef.current = false;
        saveTodayWritingProgress(todayProgressRef.current);
        void flushWritingHistoryVaultSync();
      }
    },
    [flushPendingWordStatsNow]
  );

  // Sync writing history from Vault on mount so today's baseline never lags behind other devices/tabs
  useEffect(() => {
    let cancelled = false;
    void syncWritingHistoryWithVault().then((merged) => {
      if (cancelled) return;
      const todayKey = getLocalDateKey();
      const entry = merged.find((item) => item.date === todayKey);
      if (!entry) return;
      const cur = todayProgressRef.current;
      const sameDay = cur.date === todayKey;
      const nextToday: TodayWritingProgress = {
        date: todayKey,
        netWords: sameDay ? Math.max(cur.netWords, entry.netWords) : entry.netWords,
        activeMs: sameDay ? Math.max(cur.activeMs, entry.activeMs) : entry.activeMs,
        peakSpeedPerHour: sameDay
          ? Math.max(cur.peakSpeedPerHour, entry.peakSpeedPerHour)
          : entry.peakSpeedPerHour,
      };
      if (
        !sameDay ||
        nextToday.netWords !== cur.netWords ||
        nextToday.activeMs !== cur.activeMs ||
        nextToday.peakSpeedPerHour !== cur.peakSpeedPerHour
      ) {
        todayProgressRef.current = nextToday;
        setTodayNetWords(nextToday.netWords);
        setSpeedSnapshot(computeSpeedSnapshot(trackerRef.current, nextToday));
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const scheduleSaveTodayProgress = useCallback(() => {
    todayDirtyRef.current = true;
    if (todaySaveTimerRef.current !== null) {
      window.clearTimeout(todaySaveTimerRef.current);
    }
    todaySaveTimerRef.current = window.setTimeout(() => {
      todaySaveTimerRef.current = null;
      todayDirtyRef.current = false;
      saveTodayWritingProgress(todayProgressRef.current);
    }, TODAY_PROGRESS_SAVE_DEBOUNCE_MS);
  }, []);

  const resetTypingBaseline = useCallback((chapterKey: string, wordCount: number) => {
    const nowMs = Date.now();
    pendingChangeSourceRef.current = 'typing';
    if (todayProgressRef.current.date !== getLocalDateKey(nowMs)) {
      todayProgressRef.current = createEmptyTodayProgress(nowMs);
      todayDirtyRef.current = false;
    }
    trackerRef.current = resetTrackerChapter(
      trackerRef.current,
      chapterKey,
      wordCount,
      nowMs
    );
    setSpeedSnapshot(
      computeSpeedSnapshot(trackerRef.current, todayProgressRef.current, nowMs)
    );
    setTodayNetWords(todayProgressRef.current.netWords);
  }, []);

  const recordTypingForDoc = useCallback(
    (
      doc: LoadedDocState,
      wordCount: number,
      source: WritingChangeSource = 'typing'
    ) => {
      const chapterKey = `${doc.projectKey}::${doc.chapterId}`;
      if (trackerRef.current.lastChapterKey !== chapterKey) {
        resetTypingBaseline(chapterKey, wordCount);
        return;
      }
      const res = recordTypingProgress(
        trackerRef.current,
        todayProgressRef.current,
        chapterKey,
        wordCount,
        Date.now(),
        source
      );
      trackerRef.current = res.tracker;
      todayProgressRef.current = res.today;
      setSpeedSnapshot(res.snapshot);
      setTodayNetWords(res.today.netWords);
      if (res.changed) {
        scheduleSaveTodayProgress();
      }
    },
    [resetTypingBaseline, scheduleSaveTodayProgress]
  );

  // Smooth idle decay timer: only runs while actively typing or speed > 0 (zero background idle polling)
  const shouldTickSpeed =
    speedSnapshot.isActivelyTyping || speedSnapshot.speedPerHour > 0;

  useEffect(() => {
    if (!shouldTickSpeed) return;
    const timer = window.setInterval(() => {
      const nowMs = Date.now();
      if (todayProgressRef.current.date !== getLocalDateKey(nowMs)) {
        todayProgressRef.current = createEmptyTodayProgress(nowMs);
        todayDirtyRef.current = false;
        setTodayNetWords(0);
      }
      const nextSnap = computeSpeedSnapshot(
        trackerRef.current,
        todayProgressRef.current,
        nowMs
      );
      setSpeedSnapshot((prev) =>
        prev.speedPerHour === nextSnap.speedPerHour &&
        prev.avgSpeedPerHour === nextSnap.avgSpeedPerHour &&
        prev.peakSpeedPerHour === nextSnap.peakSpeedPerHour &&
        prev.activeSeconds === nextSnap.activeSeconds &&
        prev.isActivelyTyping === nextSnap.isActivelyTyping
          ? prev
          : nextSnap
      );
    }, SPEED_TICK_INTERVAL_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [shouldTickSpeed]);

  useEffect(() => {
    if (!settings.writingShowStatusBar && speedDashboardOpen) {
      setSpeedDashboardOpen(false);
    }
  }, [settings.writingShowStatusBar, speedDashboardOpen]);

  const recomputeSessionNetWords = useCallback((forProjectKey: string) => {
    const prefix = `${forProjectKey}::`;
    let net = 0;
    for (const [k, baseline] of sessionBaselineRef.current.entries()) {
      if (!k.startsWith(prefix)) continue;
      const cur = sessionCurrentRef.current.get(k) ?? baseline;
      net += cur - baseline;
    }
    setSessionNetWords(net);
  }, []);

  const clearSaveTimers = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (maxWaitTimerRef.current !== null) {
      window.clearTimeout(maxWaitTimerRef.current);
      maxWaitTimerRef.current = null;
    }
  }, []);

  const clearWordStatsTimer = useCallback(() => {
    if (wordStatsTimerRef.current !== null) {
      window.clearTimeout(wordStatsTimerRef.current);
      wordStatsTimerRef.current = null;
    }
  }, []);

  // 120ms throttled word stats calculation so rapid typing never runs full-chapter regexes on every keystroke
  const scheduleWordStatsUpdate = useCallback(
    (source: WritingChangeSource = 'typing') => {
      if (wordStatsTimerRef.current === null) {
        pendingChangeSourceRef.current = source;
      } else if (source !== 'typing') {
        // 同一 120ms 节流窗口内只要包含撤销/重做/粘贴/程序化写入，优先按非打字来源处理，防止速度飙升
        pendingChangeSourceRef.current = source;
      }
      if (wordStatsTimerRef.current !== null) return;
      wordStatsTimerRef.current = window.setTimeout(() => {
        wordStatsTimerRef.current = null;
        const changeSource = pendingChangeSourceRef.current;
        pendingChangeSourceRef.current = 'typing';
        const doc = docRef.current;
        if (!doc) return;
        const stats = analyzeManuscriptWords(doc.body);
        setWordStats(stats);

        const sessionKey = `${doc.projectKey}::${doc.chapterId}`;
        if (!sessionBaselineRef.current.has(sessionKey)) {
          sessionBaselineRef.current.set(sessionKey, stats.total);
        }
        sessionCurrentRef.current.set(sessionKey, stats.total);
        recomputeSessionNetWords(doc.projectKey);
        recordTypingForDoc(doc, stats.total, changeSource);
      }, WORD_STATS_THROTTLE_MS);
    },
    [recomputeSessionNetWords, recordTypingForDoc]
  );

  // Core serialized CAS flush engine
  const flushNow = useCallback(
    async (options?: FlushOptions): Promise<boolean> => {
      while (inFlightFlushRef.current) {
        try {
          await inFlightFlushRef.current;
        } catch {
          // ignore prior failure before re-checking
        }
      }

      const doc = options?.snapshotOverride ?? docRef.current;
      if (!doc) return true;

      if (doc.conflict && !options?.forceOverwrite) {
        return false;
      }

      if (doc.deletedExternally && !options?.forceOverwrite) {
        return false;
      }

      if (!doc.dirty && !options?.explicitManual && !options?.forceOverwrite) {
        return true;
      }

      if (!options?.snapshotOverride) {
        clearSaveTimers();
      }

      const run = (async (): Promise<boolean> => {
        const currentRepo = repoRef.current;
        const isCurrentDoc = docRef.current === doc;
        const sameProject = doc.projectKey === projectKeyRef.current;

        const writeBody = doc.body;
        const writeChapterId = doc.chapterId;

        let targetPath = doc.path;
        if (
          !doc.linkedNotePathBound &&
          !doc.fileExistsOnDisk &&
          sameProject &&
          currentRepo
        ) {
          const liveChap = (currentRepo.data.chapters ?? []).find(
            (c) => c.id === writeChapterId
          );
          if (liveChap) {
            targetPath = resolveChapterPath(liveChap, currentRepo);
          }
        }

        const bookTitle =
          sameProject && currentRepo ? getBookTitle(currentRepo) : doc.bookTitle || '未命名作品';
        const fm =
          doc.frontmatter ||
          buildInitialChapterFrontmatter({
            chapterId: writeChapterId,
            bookTitle,
          });
        const fullContent = joinFrontmatter(fm, writeBody);

        if (isCurrentDoc) {
          setSaveState('saving');
        }

        try {
          const res = await bridgeRef.current.writeManuscript({
            path: targetPath,
            content: fullContent,
            expectedMtime: options?.forceOverwrite ? undefined : doc.syncedMtime,
            expectedContent: options?.forceOverwrite
              ? undefined
              : doc.syncedFullContent,
            forceOverwrite: options?.forceOverwrite,
          });

          if (res.conflict) {
            doc.conflict = res.conflict;
            if (docRef.current === doc) {
              clearSaveTimers();
              setConflictState(res.conflict);
              setSaveState('conflict');
            }
            return false;
          }

          const normWrittenPath = normalizeVaultPath(res.path);
          doc.path = normWrittenPath;
          doc.frontmatter = fm;
          doc.syncedMtime = res.mtime;
          doc.syncedFullContent = fullContent;
          doc.fileExistsOnDisk = true;
          doc.deletedExternally = false;
          doc.conflict = null;

          const stillDirty = doc.body !== writeBody;
          doc.dirty = stillDirty;

          if (!doc.linkedNotePathBound) {
            doc.linkedNotePathBound = true;
            if (sameProject) {
              updateChapter(writeChapterId, { linkedNotePath: normWrittenPath });
            }
          }

          if (docRef.current === doc) {
            setActivePathDisplay(normWrittenPath);
            setConflictState(null);
            setDeletedExternally(false);
            setSaveState(stillDirty ? 'unsaved' : 'saved');
          }

          if (sameProject) {
            const flushedStats = analyzeManuscriptWords(doc.body);
            if (docRef.current === doc) {
              const pendingSource =
                wordStatsTimerRef.current !== null
                  ? pendingChangeSourceRef.current
                  : 'typing';
              pendingChangeSourceRef.current = 'typing';
              clearWordStatsTimer();
              setWordStats(flushedStats);
              recordTypingForDoc(doc, flushedStats.total, pendingSource);
            }
            const sessionKey = `${doc.projectKey}::${writeChapterId}`;
            if (!sessionBaselineRef.current.has(sessionKey)) {
              sessionBaselineRef.current.set(sessionKey, flushedStats.total);
            }
            sessionCurrentRef.current.set(sessionKey, flushedStats.total);
            recomputeSessionNetWords(doc.projectKey);

            setChapterStats((prev) => ({
              ...prev,
              [writeChapterId]: {
                exists: true,
                mtime: res.mtime,
                wordCount: flushedStats.total,
              },
            }));
          }

          return true;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (docRef.current === doc) {
            setSaveState('error');
            notify(
              trRef.current(`保存正文失败：${msg}`, `Failed to save manuscript: ${msg}`),
              'error'
            );
          }
          return false;
        }
      })();

      inFlightFlushRef.current = run;
      try {
        return await run;
      } finally {
        if (inFlightFlushRef.current === run) {
          inFlightFlushRef.current = null;
        }
      }
    },
    [clearSaveTimers, clearWordStatsTimer, notify, recomputeSessionNetWords, recordTypingForDoc, resolveChapterPath, updateChapter]
  );

  const flushNowRef = useRef(flushNow);
  flushNowRef.current = flushNow;

  // Single-chapter Git version control state & handlers
  const {
    gitSnapshot,
    setGitSnapshot,
    gitLoading,
    setGitLoading,
    gitBusy,
    gitDrawerOpen,
    setGitDrawerOpen,
    gitModalMode,
    setGitModalMode,
    effectiveGitSnapshot,
    handleGitCommit,
    handleGitCreateBranch,
    handleGitCheckoutBranch,
    handleGitDeleteBranch,
    handleGitRenameBranch,
    handleGitRestoreCommit,
    handleGitCompareRef,
    handleGitMergeBranch,
    handleGitConfirmMerge,
    handleReadGitRefContent,
    handleGitInsertSnippet,
  } = useChapterManuscriptGit({
    chapterGitRepoDir,
    body,
    docRef,
    manuscriptGitRef,
    editorRef,
    sessionBaselineRef,
    sessionCurrentRef,
    pendingChangeSourceRef,
    clearSaveTimers,
    clearWordStatsTimer,
    flushNow,
    setBody,
    setWordStats,
    setConflictState,
    setDeletedExternally,
    setChapterStats,
    recomputeSessionNetWords,
    recordTypingForDoc,
    notify,
    tr,
  });
  const scheduleAutoSave = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void flushNowRef.current();
    }, DEBOUNCE_SAVE_MS);

    if (maxWaitTimerRef.current === null) {
      maxWaitTimerRef.current = window.setTimeout(() => {
        maxWaitTimerRef.current = null;
        void flushNowRef.current();
      }, MAX_DIRTY_WAIT_MS);
    }
  }, []);

  // Load chapter manuscript whenever (projectKey, activeChapterId, boundLinkedPath) changes
  useEffect(() => {
    const currentRepo = repoRef.current;
    if (!currentRepo || !activeChapterId) {
      // Flush previous doc if any when leaving to empty state
      const prevDoc = docRef.current;
      if (prevDoc && prevDoc.dirty && !prevDoc.conflict && !prevDoc.deletedExternally) {
        void flushNowRef.current({ snapshotOverride: prevDoc });
      }
      docRef.current = null;
      clearWordStatsTimer();
      resetTypingBaseline('', 0);
      setBody('');
      setWordStats(EMPTY_WORD_STATS);
      setLoadFailed(false);
      setConflictState(null);
      setDeletedExternally(false);
      setActivePathDisplay('');
      setSaveState('saved');
      setGitSnapshot(null);
      setGitLoading(false);
      setGitModalMode(null);
      return;
    }

    const chap = (currentRepo.data.chapters ?? []).find((c) => c.id === activeChapterId);
    if (!chap) return;

    const targetPath = resolveChapterPath(chap, currentRepo);
    const repoDirForChapter = resolveChapterGitRepoDir(
      currentRepo.projectPath,
      currentRepo.data.meta.title || currentRepo.projectName,
      chap.manuscriptGitId?.trim() || chap.id
    );
    const existingDoc = docRef.current;

    // Skip reload if we are already editing this exact chapter + bound path + chapter Git repo (e.g. just bound on first write, renamed, or forked)
    if (
      existingDoc &&
      existingDoc.projectKey === projectKey &&
      existingDoc.chapterId === activeChapterId &&
      existingDoc.path === targetPath &&
      existingDoc.gitRepoDir === repoDirForChapter
    ) {
      setActivePathDisplay(targetPath);
      return;
    }

    const seq = ++loadSeqRef.current;
    let cancelled = false;

    const prevDocToFlush =
      existingDoc &&
      (existingDoc.projectKey !== projectKey ||
        existingDoc.chapterId !== activeChapterId ||
        existingDoc.path !== targetPath ||
        existingDoc.gitRepoDir !== repoDirForChapter) &&
      existingDoc.dirty &&
      !existingDoc.conflict &&
      !existingDoc.deletedExternally
        ? existingDoc
        : null;

    // Detach stale doc buffer immediately so in-flight transition cannot read/write old chapter state
    docRef.current = null;
    clearSaveTimers();
    setLoadingChapter(true);
    setLoadFailed(false);
    setConflictState(null);
    setDeletedExternally(false);
    setGitSnapshot(null);
    setGitLoading(true);
    setGitModalMode(null);

    const snapshotBookTitle = getBookTitle(currentRepo);

    void (async () => {
      if (prevDocToFlush) {
        await flushNowRef.current({ snapshotOverride: prevDocToFlush });
      }
      if (cancelled || loadSeqRef.current !== seq) return;

      try {
        const snapshot = await bridgeRef.current.readManuscript(targetPath);
        if (cancelled || loadSeqRef.current !== seq) return;

        const { frontmatter, body: loadedBody } = snapshot.exists
          ? splitFrontmatter(snapshot.content)
          : { frontmatter: '', body: '' };

        const normPath = normalizeVaultPath(snapshot.path || targetPath);
        const nextDoc: LoadedDocState = {
          chapterId: activeChapterId,
          projectKey,
          bookTitle: snapshotBookTitle,
          path: normPath,
          gitRepoDir: repoDirForChapter,
          linkedNotePathBound: Boolean(chap.linkedNotePath?.trim()),
          frontmatter,
          body: loadedBody,
          syncedFullContent: snapshot.exists ? snapshot.content : '',
          syncedMtime: snapshot.exists ? snapshot.mtime : 0,
          fileExistsOnDisk: snapshot.exists,
          dirty: false,
          conflict: null,
          deletedExternally: false,
        };

        docRef.current = nextDoc;
        clearWordStatsTimer();
        const loadedStats = analyzeManuscriptWords(loadedBody);
        const wc = loadedStats.total;
        setBody(loadedBody);
        setWordStats(loadedStats);
        setActivePathDisplay(normPath);
        setSaveState('saved');
        setConflictState(null);
        setDeletedExternally(false);
        setLoadFailed(false);
        setLoadingChapter(false);

        const sessionKey = `${projectKey}::${activeChapterId}`;
        if (!sessionBaselineRef.current.has(sessionKey)) {
          sessionBaselineRef.current.set(sessionKey, wc);
        }
        sessionCurrentRef.current.set(sessionKey, wc);
        recomputeSessionNetWords(projectKey);
        resetTypingBaseline(sessionKey, wc);

        setChapterStats((prev) => ({
          ...prev,
          [activeChapterId]: {
            exists: snapshot.exists,
            mtime: snapshot.mtime,
            wordCount: wc,
          },
        }));

        // Load chapter-local Git snapshot without writing anything for uninitialized chapters
        try {
          const gitSnap = await manuscriptGitRef.current.getRepoSnapshot(
            repoDirForChapter,
            loadedBody
          );
          if (!cancelled && loadSeqRef.current === seq) {
            setGitSnapshot(gitSnap);
            setGitLoading(false);
          }
        } catch {
          if (!cancelled && loadSeqRef.current === seq) {
            setGitSnapshot(null);
            setGitLoading(false);
          }
        }
      } catch (err) {
        if (cancelled || loadSeqRef.current !== seq) return;
        const msg = err instanceof Error ? err.message : String(err);
        docRef.current = null;
        clearWordStatsTimer();
        resetTypingBaseline('', 0);
        setBody('');
        setWordStats(EMPTY_WORD_STATS);
        setActivePathDisplay(targetPath);
        setLoadFailed(true);
        setLoadingChapter(false);
        setGitLoading(false);
        setGitSnapshot(null);
        setSaveState('error');
        notify(
          trRef.current(`读取章节正文失败：${msg}`, `Failed to read manuscript: ${msg}`),
          'error'
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    activeChapterId,
    boundLinkedPath,
    chapterGitKey,
    chapterGitRepoDir,
    clearSaveTimers,
    clearWordStatsTimer,
    notify,
    projectKey,
    recomputeSessionNetWords,
    resetTypingBaseline,
    resolveChapterPath,
  ]);

  // Register beforeunload flush, visibilitychange flush, and unmount flush
  useEffect(() => {
    const unregisterHostFlush = registerBeforeUnloadFlush(async () => {
      flushTodayProgressNow();
      await flushNowRef.current();
    });

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushTodayProgressNow();
        void flushNowRef.current();
      }
    };

    const onBeforeUnload = () => {
      flushTodayProgressNow();
      const doc = docRef.current;
      if (doc && doc.dirty && !doc.conflict && !doc.deletedExternally) {
        void flushNowRef.current();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('beforeunload', onBeforeUnload);

    return () => {
      unregisterHostFlush();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('beforeunload', onBeforeUnload);
      clearSaveTimers();
      flushTodayProgressNow(true);
      clearWordStatsTimer();
      const doc = docRef.current;
      if (doc && doc.dirty && !doc.conflict && !doc.deletedExternally) {
        void flushNowRef.current({ snapshotOverride: doc });
      }
    };
  }, [clearSaveTimers, clearWordStatsTimer, flushTodayProgressNow]);


  // Subscribe to external Vault file events (modify / rename / delete)
  useEffect(() => {
    const subscribe = bridgeRef.current.subscribeVaultEvents;
    if (!subscribe) return;

    const unsubscribe = subscribe((ev) => {
      const currentRepo = repoRef.current;
      const doc = docRef.current;

      if (ev.kind === 'rename') {
        const normOld = normalizeVaultPath(ev.oldPath);
        const normNew = normalizeVaultPath(ev.newPath);
        if (!normOld || !normNew || normOld === normNew) return;

        if (currentRepo) {
          for (const ch of currentRepo.data.chapters ?? []) {
            if (ch.linkedNotePath && normalizeVaultPath(ch.linkedNotePath) === normOld) {
              updateChapter(ch.id, { linkedNotePath: normNew });
            }
          }
        }

        if (doc && doc.path === normOld) {
          doc.path = normNew;
          setActivePathDisplay(normNew);
          if (!doc.linkedNotePathBound && doc.fileExistsOnDisk) {
            doc.linkedNotePathBound = true;
            updateChapter(doc.chapterId, { linkedNotePath: normNew });
          }
        }
        return;
      }

      if (ev.kind === 'delete') {
        const normPath = normalizeVaultPath(ev.path);
        if (!normPath) return;

        if (doc && doc.path === normPath) {
          clearSaveTimers();
          doc.deletedExternally = true;
          doc.fileExistsOnDisk = false;
          doc.syncedMtime = 0;
          doc.syncedFullContent = '';
          setDeletedExternally(true);
          setSaveState('unsaved');
        }

        if (currentRepo) {
          for (const ch of currentRepo.data.chapters ?? []) {
            const chPath = resolveChapterPath(ch, currentRepo);
            if (chPath === normPath && (!doc || doc.chapterId !== ch.id)) {
              setChapterStats((prev) => ({
                ...prev,
                [ch.id]: { exists: false, mtime: 0, wordCount: 0 },
              }));
            }
          }
        }
        return;
      }

      if (ev.kind === 'modify') {
        const normPath = normalizeVaultPath(ev.path);
        if (!normPath) return;

        if (doc && doc.path === normPath) {
          if (ev.mtime && ev.mtime === doc.syncedMtime) return;

          void (async () => {
            if (inFlightFlushRef.current) {
              try {
                await inFlightFlushRef.current;
              } catch {
                // ignore prior flush error before checking external content
              }
            }
            if (docRef.current !== doc) return;
            if (ev.mtime && ev.mtime === doc.syncedMtime) return;

            const snap = await bridgeRef.current.readManuscript(normPath);
            if (docRef.current !== doc || !snap.exists) return;

            if (snap.content === doc.syncedFullContent) {
              doc.syncedMtime = snap.mtime;
              return;
            }

            if (!doc.dirty) {
              const { frontmatter, body: externalBody } = splitFrontmatter(snap.content);
              const oldWc = countManuscriptWords(doc.body);
              const extStats = analyzeManuscriptWords(externalBody);
              const newWc = extStats.total;
              const delta = newWc - oldWc;

              doc.frontmatter = frontmatter;
              doc.body = externalBody;
              doc.syncedFullContent = snap.content;
              doc.syncedMtime = snap.mtime;
              doc.fileExistsOnDisk = true;
              doc.deletedExternally = false;
              doc.conflict = null;

              clearWordStatsTimer();
              setBody(externalBody);
              setWordStats(extStats);
              setConflictState(null);
              setDeletedExternally(false);
              setSaveState('saved');

              const sessionKey = `${doc.projectKey}::${doc.chapterId}`;
              const prevBase = sessionBaselineRef.current.get(sessionKey);
              if (prevBase !== undefined) {
                sessionBaselineRef.current.set(sessionKey, prevBase + delta);
              }
              sessionCurrentRef.current.set(sessionKey, newWc);
              recomputeSessionNetWords(doc.projectKey);
              resetTypingBaseline(sessionKey, newWc);

              setChapterStats((prev) => ({
                ...prev,
                [doc.chapterId]: {
                  exists: true,
                  mtime: snap.mtime,
                  wordCount: newWc,
                },
              }));

              notify(trRef.current('已同步外部修改', 'Synced external changes'), 'info');
            } else {
              clearSaveTimers();
              const conflict: ConflictInfo = {
                diskContent: snap.content,
                diskMtime: snap.mtime,
              };
              doc.conflict = conflict;
              setConflictState(conflict);
              setSaveState('conflict');
            }
          })();
          return;
        }

        // Non-active chapter modified externally: refresh its word count stat
        if (currentRepo) {
          const matchedChaps = (currentRepo.data.chapters ?? []).filter(
            (ch) => resolveChapterPath(ch, currentRepo) === normPath
          );
          if (matchedChaps.length > 0) {
            void bridgeRef.current
              .statManuscripts([normPath])
              .then((res) => {
                const st = res[normPath];
                if (!st) return;
                setChapterStats((prev) => {
                  const next = { ...prev };
                  for (const ch of matchedChaps) {
                    next[ch.id] = st;
                  }
                  return next;
                });
              })
              .catch(() => {});
          }
        }
      }
    });

    return () => {
      unsubscribe();
    };
  }, [clearSaveTimers, clearWordStatsTimer, notify, recomputeSessionNetWords, resetTypingBaseline, resolveChapterPath, updateChapter]);

  // Multi-branch shared manuscript detection (lightweight, cached via readRefData)
  const otherBranchesSig = useMemo(() => {
    if (!repo || repo.branches.length <= 1) return '';
    return repo.branches
      .filter((b) => !b.isCurrent)
      .map((b) => `${b.name}@${b.commitHash}`)
      .join('|');
  }, [repo]);

  useEffect(() => {
    const currentRepo = repoRef.current;
    if (!currentRepo || currentRepo.branches.length <= 1 || !effectivePath) {
      setSharedBranches([]);
      return;
    }

    const normTarget = normalizeVaultPath(effectivePath);
    if (!normTarget) {
      setSharedBranches([]);
      return;
    }

    const otherBranches = currentRepo.branches.filter((b) => !b.isCurrent);
    if (otherBranches.length === 0) {
      setSharedBranches([]);
      return;
    }

    let cancelled = false;

    void (async () => {
      const matched: string[] = [];
      await Promise.all(
        otherBranches.map(async (branch) => {
          try {
            const branchData = await readRefData(branch.name);
            if (cancelled) return;
            const usesSame = (branchData.chapters ?? []).some(
              (ch) =>
                Boolean(ch.linkedNotePath?.trim()) &&
                normalizeVaultPath(ch.linkedNotePath!) === normTarget
            );
            if (usesSame) {
              matched.push(branch.name);
            }
          } catch {
            // Ignore branch read errors
          }
        })
      );
      if (cancelled) return;
      matched.sort((a, b) => a.localeCompare(b));
      setSharedBranches(matched);
    })();

    return () => {
      cancelled = true;
    };
  }, [effectivePath, otherBranchesSig, projectKey, readRefData]);

  // 300ms debounced prose entity scanning for Prompter anti-retcon radar
  useEffect(() => {
    if (!data || !body) {
      setScannedEntities(EMPTY_SCAN_RESULT);
      return;
    }
    const timer = window.setTimeout(() => {
      setScannedEntities(scanManuscriptEntities(body, data));
    }, ENTITY_SCAN_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [body, data]);

  // Close popovers on outside click
  useEffect(() => {
    if (!copyMenuOpen && !aaMenuOpen && !chapterDropdownOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        copyMenuOpen &&
        copyMenuRef.current &&
        !copyMenuRef.current.contains(target) &&
        copyMenuBtnRef.current &&
        !copyMenuBtnRef.current.contains(target)
      ) {
        setCopyMenuOpen(false);
      }
      if (
        aaMenuOpen &&
        aaMenuRef.current &&
        !aaMenuRef.current.contains(target) &&
        aaButtonRef.current &&
        !aaButtonRef.current.contains(target)
      ) {
        setAaMenuOpen(false);
      }
      if (
        chapterDropdownOpen &&
        chapterDropdownRef.current &&
        !chapterDropdownRef.current.contains(target) &&
        chapterDropdownBtnRef.current &&
        !chapterDropdownBtnRef.current.contains(target)
      ) {
        setChapterDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [copyMenuOpen, aaMenuOpen, chapterDropdownOpen]);


  // Editor text change handler — 60fps hot path (no sync regex word count, no 600-key chapterStats clone)
  const handleBodyChange = useCallback(
    (nextBody: string, meta?: ManuscriptChangeMeta) => {
      setBody(nextBody);
      const doc = docRef.current;
      if (!doc) return;

      doc.body = nextBody;
      doc.dirty = true;

      scheduleWordStatsUpdate(meta?.source ?? 'typing');

      if (doc.conflict) {
        setSaveState('conflict');
        return;
      }

      setSaveState('unsaved');
      if (!doc.deletedExternally) {
        scheduleAutoSave();
      }
    },
    [scheduleAutoSave, scheduleWordStatsUpdate]
  );

  const handleSelectChapter = useCallback(
    async (nextChapterId: string) => {
      setLeftDrawerOpen(false);
      setChapterDropdownOpen(false);
      if (nextChapterId === activeChapterId) return;
      const selectSeq = ++selectSeqRef.current;
      await flushNow();
      if (selectSeqRef.current !== selectSeq) return;
      setActiveWriteChapterId(nextChapterId);
    },
    [activeChapterId, flushNow, setActiveWriteChapterId]
  );

  const handleAddChapter = useCallback(async () => {
    const selectSeq = ++selectSeqRef.current;
    await flushNow();
    if (selectSeqRef.current !== selectSeq) return;
    const created = addChapter();
    if (created) {
      setActiveWriteChapterId(created.id);
      setLeftDrawerOpen(false);
      setChapterDropdownOpen(false);
    }
  }, [addChapter, flushNow, setActiveWriteChapterId]);

  const handleCreateFirstChapter = useCallback(() => {
    const created = addChapter(tr('第一章', 'Chapter 1'));
    if (created) {
      setActiveWriteChapterId(created.id);
    }
  }, [addChapter, setActiveWriteChapterId, tr]);

  const handleManualSave = useCallback(async () => {
    const ok = await flushNow({ explicitManual: true });
    await flushSaveNow();
    if (ok) {
      notify(tr('正文已保存', 'Manuscript saved'), 'success');
    }
  }, [flushNow, flushSaveNow, notify, tr]);

  // Coordinate Ctrl+S anywhere in WritingView with App.tsx so manuscript + outline save once with a single toast
  useEffect(() => {
    const onViewSave = (ev: Event) => {
      ev.preventDefault();
      void handleManualSave();
    };
    window.addEventListener('inkbranch:view-save', onViewSave);
    return () => window.removeEventListener('inkbranch:view-save', onViewSave);
  }, [handleManualSave]);

  const findOtherBranchesUsingPath = useCallback(
    async (
      currentRepo: RepoSnapshot,
      chapterId: string,
      normTarget: string,
      manuscriptGitId?: string
    ): Promise<string[]> => {
      if (!normTarget) return [];
      const found = new Set<string>();

      if (currentRepo.branches.length > 1) {
        const otherBranches = currentRepo.branches.filter((b) => !b.isCurrent);
        await Promise.all(
          otherBranches.map(async (branch) => {
            try {
              const branchData = await readRefData(branch.name);
              const usesSame = (branchData.chapters ?? []).some(
                (ch) =>
                  Boolean(ch.linkedNotePath?.trim()) &&
                  normalizeVaultPath(ch.linkedNotePath!) === normTarget
              );
              if (usesSame) {
                found.add(branch.name);
              }
            } catch {
              // Ignore branch read errors
            }
          })
        );
      }

      // Also check staged branch drafts in Obsidian Vault when available
      if (currentRepo.projectPath) {
        try {
          const refs = await getTrashBridge().checkChapterAssetRefs(
            currentRepo.projectPath,
            chapterId,
            normTarget,
            manuscriptGitId
          );
          for (const branchName of refs.noteReferencedByBranches ?? []) {
            if (branchName && branchName !== currentRepo.currentBranch) {
              found.add(branchName);
            }
          }
        } catch {
          // Ignore host ref inspection errors
        }
      }

      return Array.from(found).sort((a, b) => a.localeCompare(b));
    },
    [readRefData]
  );

  const handleUpdateChapterAct = useCallback(
    (chapterId: string, actId: string | undefined) => {
      updateChapter(chapterId, { actId });
    },
    [updateChapter]
  );

  const handleRenameChapter = useCallback(
    async (chapterId: string, rawNewTitle: string): Promise<void> => {
      const trimmed = rawNewTitle.trim();
      const currentRepo = repoRef.current;
      if (!trimmed || !currentRepo) return;

      const targetChap = (currentRepo.data.chapters ?? []).find(
        (c) => c.id === chapterId
      );
      if (!targetChap || trimmed === targetChap.title) return;

      if (renamingChaptersRef.current.has(chapterId)) return;
      renamingChaptersRef.current.add(chapterId);

      try {
        const isActiveChap = chapterId === activeChapterIdRef.current;

        // 1. Immediately sync outline title across all views
        updateChapter(chapterId, { title: trimmed });
        if (isActiveChap) {
          setTitleDraft(trimmed);
        }

        // Wait for any in-flight flush on the active chapter before inspecting disk binding
        if (isActiveChap && inFlightFlushRef.current) {
          try {
            await inFlightFlushRef.current;
          } catch {
            // ignore prior flush error
          }
        }

        const liveRepo = repoRef.current ?? currentRepo;
        const liveChap =
          (liveRepo.data.chapters ?? []).find((c) => c.id === chapterId) ?? targetChap;
        const boundPathRaw =
          liveChap.linkedNotePath?.trim() ||
          (isActiveChap &&
          docRef.current?.chapterId === chapterId &&
          docRef.current.linkedNotePathBound
            ? docRef.current.path
            : '');

        // 2. Unbound chapter: update planned path on active unwritten doc so first auto-save uses new chapter title
        if (!boundPathRaw) {
          const doc = docRef.current;
          if (
            isActiveChap &&
            doc &&
            doc.chapterId === chapterId &&
            !doc.fileExistsOnDisk &&
            !doc.linkedNotePathBound
          ) {
            const plannedPath = normalizeVaultPath(
              bridgeRef.current.resolveDefaultChapterPath({
                bookTitle: getBookTitle(liveRepo),
                chapterTitle: trimmed,
              })
            );
            doc.path = plannedPath;
            setActivePathDisplay(plannedPath);
          }
          return;
        }

        let oldPath = normalizeVaultPath(boundPathRaw);
        if (!oldPath) return;

        // 3. Bound chapter: check cross-branch (and same-branch sibling) sharing to prevent broken links / wild chapters
        const sharedBySameBranchSibling = (liveRepo.data.chapters ?? []).some(
          (ch) =>
            ch.id !== chapterId &&
            Boolean(ch.linkedNotePath?.trim()) &&
            normalizeVaultPath(ch.linkedNotePath!) === oldPath
        );

        let sharingOtherBranches: string[] = [];
        if (
          isActiveChap &&
          docRef.current?.path === oldPath &&
          sharedBranches.length > 0
        ) {
          sharingOtherBranches = sharedBranches;
        } else {
          sharingOtherBranches = await findOtherBranchesUsingPath(
            liveRepo,
            chapterId,
            oldPath,
            liveChap.manuscriptGitId
          );
        }

        if (sharingOtherBranches.length > 0 || sharedBySameBranchSibling) {
          notify(
            tr(
              '已更新章节名（该正文与其他分支共享，磁盘文件名保持原样以防断链）',
              'Chapter title updated (manuscript is shared with other branches; disk filename kept unchanged to prevent broken links)'
            ),
            'info'
          );
          return;
        }

        // 4. Ensure pending edits on active chapter are flushed before renaming disk file
        const activeDoc = docRef.current;
        if (activeDoc && activeDoc.chapterId === chapterId) {
          if (activeDoc.dirty && !activeDoc.conflict && !activeDoc.deletedExternally) {
            const flushed = await flushNow();
            if (!flushed) {
              notify(
                tr(
                  '已更新章节名，但正文存在待处理冲突或未完成保存，磁盘文件名暂保持原样',
                  'Chapter title updated; disk filename kept unchanged while pending save/conflict is unresolved'
                ),
                'info'
              );
              return;
            }
          }
          if (
            docRef.current &&
            docRef.current.chapterId === chapterId &&
            docRef.current.path
          ) {
            oldPath = normalizeVaultPath(docRef.current.path);
          }
        }

        const newPath = buildRenamedChapterPath(oldPath, trimmed);
        if (!newPath || newPath === oldPath) {
          return;
        }

        const renameFn = bridgeRef.current.renameManuscript;
        if (!renameFn) {
          return;
        }

        const res = await renameFn(oldPath, newPath, { allowAutoSuffix: true });

        if (res.ok && res.path) {
          const normNewPath = normalizeVaultPath(res.path);
          if (docRef.current && docRef.current.chapterId === chapterId) {
            docRef.current.path = normNewPath;
            docRef.current.linkedNotePathBound = true;
            setActivePathDisplay(normNewPath);
          }
          updateChapter(chapterId, { title: trimmed, linkedNotePath: normNewPath });
          setChapterStats((prev) => (prev[chapterId] ? { ...prev } : prev));
          notify(
            tr(
              '章节名与正文文件已同步更新',
              'Chapter title and manuscript file synced'
            ),
            'success'
          );
          return;
        }

        if (!res.ok && res.error === 'NOT_FOUND') {
          if (docRef.current && docRef.current.chapterId === chapterId) {
            docRef.current.path = newPath;
            docRef.current.fileExistsOnDisk = false;
            setActivePathDisplay(newPath);
          }
          updateChapter(chapterId, { title: trimmed, linkedNotePath: newPath });
          notify(tr('章节名已更新', 'Chapter title updated'), 'success');
          return;
        }

        notify(
          tr(
            `已更新章节名，但正文文件重命名失败：${res.error || '未知错误'}（原文件链接已保留）`,
            `Chapter title updated, but failed to rename manuscript file: ${res.error || 'Unknown error'} (original link preserved)`
          ),
          'error'
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        notify(
          tr(
            `已更新章节名，但同步正文文件名失败：${msg}（原文件链接已保留）`,
            `Chapter title updated, but syncing manuscript filename failed: ${msg} (original link preserved)`
          ),
          'error'
        );
      } finally {
        renamingChaptersRef.current.delete(chapterId);
      }
    },
    [
      findOtherBranchesUsingPath,
      flushNow,
      notify,
      sharedBranches,
      tr,
      updateChapter,
    ]
  );

  const handleCommitHeaderTitle = useCallback(async () => {
    if (titleInputCancelledRef.current) {
      titleInputCancelledRef.current = false;
      return;
    }
    if (!activeChapter) return;
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleDraft(activeChapter.title ?? '');
      return;
    }
    if (trimmed !== activeChapter.title) {
      await handleRenameChapter(activeChapter.id, trimmed);
    }
  }, [activeChapter, handleRenameChapter, titleDraft]);

  const handleToggleSpeedDashboard = useCallback(() => {
    setCopyMenuOpen(false);
    setAaMenuOpen(false);
    setChapterDropdownOpen(false);
    setSpeedDashboardOpen((v) => !v);
  }, []);

  const handleCloseSpeedDashboard = useCallback(() => {
    setSpeedDashboardOpen(false);
  }, []);

  const handleChangeTargetWords = useCallback(
    (nextTarget: number) => {
      if (!activeChapterId) return;
      updateChapter(activeChapterId, { targetWords: nextTarget });
    },
    [activeChapterId, updateChapter]
  );

  const handleChangeDailyGoal = useCallback(
    (nextGoal: number) => {
      updateSettings({ writingDailyGoal: nextGoal });
    },
    [updateSettings]
  );

  // Conflict Resolution 1: Keep local, save external disk version as conflict copy
  const handleConflictKeepLocal = useCallback(async () => {
    const doc = docRef.current;
    if (!doc || !conflictState || resolvingConflict) return;
    setResolvingConflict(true);
    try {
      const { stem } = splitPathStem(doc.path);
      const conflictPath = `${stem}.conflict-${formatConflictStamp()}.md`;
      const savedConflictPath = await bridgeRef.current.copyManuscript(
        '',
        conflictPath,
        conflictState.diskContent
      );
      const ok = await flushNow({ forceOverwrite: true, explicitManual: true });
      if (ok) {
        notify(
          tr(
            `已保留当前稿，外部版本另存为：${savedConflictPath}`,
            `Kept local draft; external copy saved to: ${savedConflictPath}`
          ),
          'success'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      notify(tr(`处理冲突失败：${msg}`, `Conflict resolution failed: ${msg}`), 'error');
    } finally {
      setResolvingConflict(false);
    }
  }, [conflictState, flushNow, notify, resolvingConflict, tr]);

  // Conflict Resolution 2: Use external version, save local draft as backup
  const handleConflictUseExternal = useCallback(async () => {
    const doc = docRef.current;
    const currentRepo = repoRef.current;
    if (!doc || !conflictState || resolvingConflict) return;
    setResolvingConflict(true);
    try {
      const { stem } = splitPathStem(doc.path);
      const backupPath = `${stem}.local-backup-${formatConflictStamp()}.md`;
      const fm =
        doc.frontmatter ||
        buildInitialChapterFrontmatter({
          chapterId: doc.chapterId,
          bookTitle: getBookTitle(currentRepo),
        });
      const localFull = joinFrontmatter(fm, doc.body);
      const savedBackupPath = await bridgeRef.current.copyManuscript(
        '',
        backupPath,
        localFull
      );

      const { frontmatter: extFm, body: extBody } = splitFrontmatter(
        conflictState.diskContent
      );
      const oldWc = countManuscriptWords(doc.body);
      const extStats = analyzeManuscriptWords(extBody);
      const newWc = extStats.total;

      clearSaveTimers();
      clearWordStatsTimer();
      doc.frontmatter = extFm;
      doc.body = extBody;
      doc.syncedFullContent = conflictState.diskContent;
      doc.syncedMtime = conflictState.diskMtime;
      doc.fileExistsOnDisk = true;
      doc.dirty = false;
      doc.conflict = null;
      doc.deletedExternally = false;

      setBody(extBody);
      setWordStats(extStats);
      setConflictState(null);
      setDeletedExternally(false);
      setSaveState('saved');

      const sessionKey = `${doc.projectKey}::${doc.chapterId}`;
      const prevBase = sessionBaselineRef.current.get(sessionKey);
      if (prevBase !== undefined) {
        sessionBaselineRef.current.set(sessionKey, prevBase + (newWc - oldWc));
      }
      sessionCurrentRef.current.set(sessionKey, newWc);
      recomputeSessionNetWords(doc.projectKey);
      pendingChangeSourceRef.current = 'typing';
      recordTypingForDoc(doc, newWc, 'programmatic');

      setChapterStats((prev) => ({
        ...prev,
        [doc.chapterId]: {
          exists: true,
          mtime: conflictState.diskMtime,
          wordCount: newWc,
        },
      }));

      notify(
        tr(
          `已加载外部最新版，当前稿已备份至：${savedBackupPath}`,
          `Loaded external version; local draft backed up to: ${savedBackupPath}`
        ),
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      notify(tr(`处理冲突失败：${msg}`, `Conflict resolution failed: ${msg}`), 'error');
    } finally {
      setResolvingConflict(false);
    }
  }, [clearSaveTimers, clearWordStatsTimer, conflictState, notify, recomputeSessionNetWords, recordTypingForDoc, resolvingConflict, tr]);

  const handleOpenExternalFile = useCallback(async () => {
    const openNative = bridgeRef.current.openInNativePane;
    if (!openNative) return;
    const targetPath = docRef.current?.path || effectivePath;
    if (!targetPath) return;
    await openNative(targetPath);
  }, [effectivePath]);

  const handleOpenInNativePane = useCallback(async () => {
    const openNative = bridgeRef.current.openInNativePane;
    if (!openNative) return;
    const doc = docRef.current;
    if (doc && !doc.fileExistsOnDisk) {
      const ok = await flushNow({ explicitManual: true });
      if (!ok) return;
    } else if (doc && doc.dirty && !doc.conflict && !doc.deletedExternally) {
      await flushNow();
    }
    const targetPath = docRef.current?.path || effectivePath;
    if (!targetPath) return;
    await openNative(targetPath);
  }, [effectivePath, flushNow]);

  const handleDownloadMarkdown = useCallback(() => {
    if (!activeChapter || !repo) return;
    const doc = docRef.current;
    const fm =
      doc?.frontmatter ||
      buildInitialChapterFrontmatter({
        chapterId: activeChapter.id,
        bookTitle: getBookTitle(repo),
      });
    const fullContent = joinFrontmatter(fm, body);
    const fileName = `${sanitizeFolderSegment(activeChapter.title || '未命名章节')}.md`;
    const blob = new Blob([fullContent], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    notify(tr(`已下载：${fileName}`, `Downloaded: ${fileName}`), 'success');
  }, [activeChapter, body, notify, repo, tr]);

  const handleResaveDeletedFile = useCallback(async () => {
    const ok = await flushNow({ forceOverwrite: true, explicitManual: true });
    if (ok) {
      notify(tr('已重新保存到 Vault', 'Re-saved to Vault'), 'success');
    }
  }, [flushNow, notify, tr]);

  // Multi-branch Copy-on-Fork
  const handleForkBranchManuscript = useCallback(async () => {
    const currentRepo = repoRef.current;
    const doc = docRef.current;
    if (!currentRepo || !activeChapter || !doc || forkingBranchDraft) return;
    setForkingBranchDraft(true);
    try {
      if (doc.dirty && !doc.conflict && !doc.deletedExternally) {
        const flushed = await flushNow();
        if (!flushed) return;
      }

      const bookTitle = getBookTitle(currentRepo);
      const forkBody = doc.body;
      const targetPath = bridgeRef.current.resolveDefaultChapterPath({
        bookTitle,
        chapterTitle: activeChapter.title || '未命名章节',
        branchSuffix: currentRepo.currentBranch,
      });

      const fm =
        doc.frontmatter ||
        buildInitialChapterFrontmatter({
          chapterId: activeChapter.id,
          bookTitle,
          branchName: currentRepo.currentBranch,
        });
      const fullContent = joinFrontmatter(fm, forkBody);

      const newPath = await bridgeRef.current.copyManuscript(
        doc.fileExistsOnDisk ? doc.path : '',
        targetPath,
        fullContent
      );
      const normNew = normalizeVaultPath(newPath);
      const snap = await bridgeRef.current.readManuscript(normNew);

      const newGitId = `${activeChapter.id}-${makeId('mgit')}`;
      const newGitRepoDir = resolveChapterGitRepoDir(
        currentRepo.projectPath,
        currentRepo.data.meta.title || currentRepo.projectName,
        newGitId
      );
      const branchLabel = formatBranchDisplayName(currentRepo.currentBranch, locale);
      let nextGitSnap: ManuscriptRepoSnapshot;
      if (forkBody.trim().length > 0) {
        const commitMsg = tr(
          `派生独立稿（${branchLabel}）`,
          `Forked independent draft (${branchLabel})`
        );
        const commitRes = await manuscriptGitRef.current.commit(
          newGitRepoDir,
          commitMsg,
          forkBody,
          countManuscriptWords(forkBody)
        );
        nextGitSnap = commitRes.snapshot;
      } else {
        nextGitSnap = await manuscriptGitRef.current.getRepoSnapshot(
          newGitRepoDir,
          forkBody
        );
      }

      const stillDirty = doc.body !== forkBody;
      doc.path = normNew;
      doc.gitRepoDir = newGitRepoDir;
      doc.linkedNotePathBound = true;
      doc.syncedMtime = snap.mtime;
      doc.syncedFullContent = snap.exists ? snap.content : fullContent;
      doc.fileExistsOnDisk = snap.exists;
      doc.dirty = stillDirty;
      doc.conflict = null;
      doc.deletedExternally = false;

      setActivePathDisplay(normNew);
      setSharedBranches([]);
      setSaveState(stillDirty ? 'unsaved' : 'saved');
      setGitSnapshot(nextGitSnap);
      setGitLoading(false);
      setGitModalMode(null);

      updateChapter(activeChapter.id, {
        linkedNotePath: normNew,
        manuscriptGitId: newGitId,
      });

      notify(
        tr(
          `已为「${branchLabel}」派生独立稿并隔离独立版本库：${normNew}`,
          `Forked independent manuscript and isolated chapter Git for "${branchLabel}": ${normNew}`
        ),
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      notify(tr(`派生独立稿失败：${msg}`, `Failed to fork manuscript: ${msg}`), 'error');
    } finally {
      setForkingBranchDraft(false);
    }
  }, [activeChapter, flushNow, forkingBranchDraft, locale, notify, tr, updateChapter]);

  // One-click import legacy Chapter.draft excerpt into empty body (lossless: keeps Chapter.draft intact)
  const handleImportDraftExcerpt = useCallback(async () => {
    const doc = docRef.current;
    if (!activeChapter?.draft?.trim() || !doc) return;
    const excerpt = activeChapter.draft.trim();
    clearSaveTimers();
    clearWordStatsTimer();
    const oldWc = countManuscriptWords(doc.body);
    const excerptStats = analyzeManuscriptWords(excerpt);
    const newWc = excerptStats.total;

    doc.body = excerpt;
    doc.dirty = true;
    setBody(excerpt);
    setWordStats(excerptStats);
    setSaveState('unsaved');

    const sessionKey = `${doc.projectKey}::${doc.chapterId}`;
    const prevBase = sessionBaselineRef.current.get(sessionKey);
    if (prevBase !== undefined) {
      sessionBaselineRef.current.set(sessionKey, prevBase + (newWc - oldWc));
    } else {
      sessionBaselineRef.current.set(sessionKey, newWc);
    }
    sessionCurrentRef.current.set(sessionKey, newWc);
    recomputeSessionNetWords(doc.projectKey);
    pendingChangeSourceRef.current = 'typing';
    recordTypingForDoc(doc, newWc, 'programmatic');

    setDismissedDraftImportIds((prev) => {
      const next = new Set(prev);
      next.add(activeChapter.id);
      return next;
    });
    const ok = await flushNow({ explicitManual: true });
    if (ok) {
      notify(
        tr('已将细纲台摘录导入为正文初稿（原摘录保留不变）', 'Imported outline excerpt as draft (original kept intact)'),
        'success'
      );
    }
  }, [activeChapter, clearSaveTimers, clearWordStatsTimer, flushNow, notify, recomputeSessionNetWords, recordTypingForDoc, tr]);

  const handleToggleBeatKey = useCallback(
    (beatKey: string) => {
      if (!activeChapter) return;
      const existing = activeChapter.checkedBeatKeys ?? [];
      const has = existing.includes(beatKey);
      const next = has
        ? existing.filter((k) => k !== beatKey)
        : [...existing, beatKey];
      updateChapter(activeChapter.id, {
        checkedBeatKeys: next.length > 0 ? next : undefined,
      });
    },
    [activeChapter, updateChapter]
  );

  const handleInsertText = useCallback((text: string) => {
    editorRef.current?.insertAtCursor(text);
  }, []);

  const handleInsertQuickPair = useCallback((before: string, after?: string) => {
    editorRef.current?.insertSnippetWithCursor(before, after);
  }, []);

  // One-click web-novel plain-text formatted copy (with optional pre-publish quote & sensitive-word check)
  const handleCopyForWebNovel = useCallback(
    async (opts?: { forceCopy?: boolean; replaceSensitiveWords?: boolean }) => {
      const currentBody = docRef.current?.body ?? body;
      if (!currentBody.trim()) {
        notify(
          tr('当前章节暂无正文可复制', 'No prose to copy in this chapter'),
          'info'
        );
        return;
      }

      if (!opts?.forceCopy && settings.webNovelPreCopyCheck) {
        const quoteIssues = detectUnmatchedQuotes(currentBody);
        const sensitiveHits = scanSensitiveWords(currentBody, sensitiveEntries);
        if (quoteIssues.length > 0 || sensitiveHits.length > 0) {
          setAaMenuOpen(false);
          setChapterDropdownOpen(false);
          setSpeedDashboardOpen(false);
          setCopyMenuOpen(true);
          notify(
            tr(
              `发稿预检发现 ${sensitiveHits.length} 处敏感词、${quoteIssues.length} 处引号异常，请在面板确认后再复制`,
              `Pre-flight found ${sensitiveHits.length} sensitive words and ${quoteIssues.length} quote issues — review before copying`
            ),
            'info'
          );
          return;
        }
      }

      const formatted = formatForWebNovelCopy(currentBody, {
        style: settings.webNovelCopyStyle,
        normalizeQuotes: settings.webNovelNormalizeQuotes,
        normalizePunctuation: settings.webNovelFixPunctuation,
        sensitiveEntries,
        replaceSensitiveWords: Boolean(opts?.replaceSensitiveWords),
      });
      if (!formatted.text || formatted.paragraphCount === 0) {
        notify(
          tr('当前章节暂无正文可复制', 'No prose to copy in this chapter'),
          'info'
        );
        return;
      }
      const copied = await writeTextToClipboard(formatted.text);
      if (!copied) {
        notify(
          tr('复制失败，请检查剪贴板权限', 'Copy failed — please check clipboard permissions'),
          'error'
        );
        return;
      }
      const styleOpt =
        WEB_NOVEL_COPY_STYLE_OPTIONS.find((o) => o.value === settings.webNovelCopyStyle) ??
        WEB_NOVEL_COPY_STYLE_OPTIONS[0];
      const styleLabel = tr(styleOpt.shortZh, styleOpt.shortEn);
      const extrasZh: string[] = [];
      const extrasEn: string[] = [];
      if ((formatted.punctuationChanges ?? 0) > 0) {
        extrasZh.push(`规整标点 ${formatted.punctuationChanges} 处`);
        extrasEn.push(`fixed ${formatted.punctuationChanges} punctuation`);
      }
      if ((formatted.sensitiveReplacedCount ?? 0) > 0) {
        extrasZh.push(`脱敏 ${formatted.sensitiveReplacedCount} 处`);
        extrasEn.push(`masked ${formatted.sensitiveReplacedCount}`);
      }
      const suffixZh = extrasZh.length > 0 ? `（${extrasZh.join('，')}）` : '';
      const suffixEn = extrasEn.length > 0 ? ` (${extrasEn.join(', ')})` : '';
      notify(
        tr(
          `已按「${styleLabel}」复制 ${formatted.wordCount.toLocaleString()} 字${suffixZh}`,
          `Copied ${formatted.wordCount.toLocaleString()} chars using "${styleLabel}"${suffixEn}`
        ),
        'success'
      );
    },
    [
      body,
      notify,
      sensitiveEntries,
      settings.webNovelCopyStyle,
      settings.webNovelFixPunctuation,
      settings.webNovelNormalizeQuotes,
      settings.webNovelPreCopyCheck,
      tr,
    ]
  );

  const handleJumpToProofreadRange = useCallback(
    (start: number, end: number) => {
      setCopyMenuOpen(false);
      handleChangeSurfaceMode('edit');
      requestAnimationFrame(() => {
        editorRef.current?.selectRangeAndScroll(start, end);
      });
    },
    [handleChangeSurfaceMode]
  );

  const handleApplyPunctuationToBody = useCallback(
    (nextText: string, changeCount: number) => {
      handleBodyChange(nextText, { source: 'programmatic' });
      notify(
        tr(
          `已规整正文 ${changeCount} 处标点/引号（可 Ctrl+Z 撤销）`,
          `Normalized ${changeCount} punctuation/quote marks (Ctrl+Z to undo)`
        ),
        'success'
      );
    },
    [handleBodyChange, notify, tr]
  );

  // In-chapter Find & Replace state, matches, and stable handlers
  const {
    findOpen,
    setFindOpen,
    setFindShowReplace,
    findShowReplace,
    findQuery,
    setFindQuery,
    replaceText,
    setReplaceText,
    findCaseSensitive,
    findMatches,
    safeActiveMatchIdx,
    findFocusTrigger,
    setFindFocusTrigger,
    handleToggleFindBar,
    handleFindNext,
    handleFindPrev,
    handleReplaceCurrent,
    handleReplaceAll,
    handleCloseFindBar,
    handleToggleFindReplaceRow,
    handleToggleFindCaseSensitive,
  } = useWritingFindReplace({
    body,
    bodyRef,
    editorRef,
    handleChangeSurfaceMode,
    handleBodyChange,
    setCopyMenuOpen,
    setAaMenuOpen,
    setSpeedDashboardOpen,
    notify,
    tr,
  });

  // Scoped Esc handling coordinated after App.tsx modal stack (so modals close before popovers / drawers / preview / zen mode)
  useEffect(() => {
    const onViewEscape = (ev: Event) => {
      if (gitModalMode) {
        ev.preventDefault();
        setGitModalMode(null);
      } else if (gitDrawerOpen) {
        ev.preventDefault();
        setGitDrawerOpen(false);
      } else if (speedDashboardOpen) {
        ev.preventDefault();
        setSpeedDashboardOpen(false);
      } else if (copyMenuOpen) {
        ev.preventDefault();
        setCopyMenuOpen(false);
      } else if (aaMenuOpen) {
        ev.preventDefault();
        setAaMenuOpen(false);
      } else if (findOpen) {
        ev.preventDefault();
        setFindOpen(false);
      } else if (chapterDropdownOpen) {
        ev.preventDefault();
        setChapterDropdownOpen(false);
      } else if (leftDrawerOpen) {
        ev.preventDefault();
        setLeftDrawerOpen(false);
      } else if (surfaceMode === 'preview') {
        ev.preventDefault();
        handleChangeSurfaceMode('edit');
      } else if (zenMode) {
        ev.preventDefault();
        setZenMode(false);
      }
    };
    window.addEventListener('inkbranch:view-escape', onViewEscape);
    return () => window.removeEventListener('inkbranch:view-escape', onViewEscape);
  }, [
    gitModalMode,
    setGitModalMode,
    gitDrawerOpen,
    setGitDrawerOpen,
    speedDashboardOpen,
    copyMenuOpen,
    aaMenuOpen,
    findOpen,
    setFindOpen,
    chapterDropdownOpen,
    leftDrawerOpen,
    surfaceMode,
    handleChangeSurfaceMode,
    zenMode,
  ]);

  // Scoped Ctrl+F / Ctrl+H for in-chapter Find & Replace (strictly respects Obsidian active view & modals)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const mod = e.ctrlKey || e.metaKey;
      if (!mod || e.altKey || e.shiftKey) return;
      const key = e.key.toLowerCase();
      if (key !== 'f' && key !== 'h') return;

      if (isRunningInObsidian() && !isObsidianViewActive()) return;
      if (document.querySelector('.modal-container, .prompt')) return;

      const targetNode = e.target as Node | null;
      const writingEl = containerRef.current;
      const targetInWriting = Boolean(
        writingEl && targetNode && writingEl.contains(targetNode)
      );
      if (!targetInWriting) {
        const isBodyOrDoc =
          !targetNode ||
          targetNode === document.body ||
          targetNode === document.documentElement;
        if (!isBodyOrDoc) return;
      }

      e.preventDefault();
      e.stopPropagation();
      handleChangeSurfaceMode('edit');
      setFindOpen(true);
      if (key === 'h') {
        setFindShowReplace(true);
      }
      setFindFocusTrigger((n) => n + 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleChangeSurfaceMode, setFindFocusTrigger, setFindOpen, setFindShowReplace]);

  // Zero-interruption silent capture, quick state change, prior-mention search & prompter plot actions
  const {
    prevChapterTail,
    setPrevChapterTail,
    priorSearch,
    stateCaptureDraft,
    setStateCaptureDraft,
    handleSaveSelectionToInspiration,
    handleCutSelectionToInspiration,
    handleInspectMatchedEntity,
    handleQuickCaptureCharacter,
    handleQuickCaptureWorld,
    handleQuickCaptureForeshadowing,
    handleQuickCaptureStateChange,
    closeStateCaptureDraft,
    commitStateCaptureDraft,
    handleSearchPriorMentions,
    handleClearPriorSearch,
    handleUpdatePlotCardInPrompter,
    handleAttachPlotToChapter,
    handleCreatePlotInChapter,
    handleCopyChapterBrief,
  } = useWritingQuickCapture({
    repoRef,
    bridgeRef,
    editorRef,
    activeChapter,
    activeChapterId,
    canDockLeft,
    resolveChapterPath,
    updateNovel,
    updatePlotCard,
    addSceneToChapter,
    addSceneStateChange,
    addSceneWorldStateChange,
    setInspector,
    focusViewItem,
    openScenesView,
    updateSettings,
    setLeftDrawerOpen,
    notify,
    tr,
  });


  const handleToggleSidebar = useCallback(() => {
    if (canDockLeft) {
      updateSettings({ writingPrompterOpen: !settings.writingPrompterOpen });
    } else {
      setLeftDrawerOpen((v) => !v);
    }
  }, [canDockLeft, settings.writingPrompterOpen, updateSettings]);

  // Stable callback wrappers to preserve React.memo on WritingPrompterPanel & ManuscriptEditorSurface
  const handleSelectChapterSync = useCallback(
    (id: string) => {
      void handleSelectChapter(id);
    },
    [handleSelectChapter]
  );

  const handleAddChapterSync = useCallback(() => {
    void handleAddChapter();
  }, [handleAddChapter]);

  const handleJumpToChaptersDocked = useCallback(() => {
    void flushNow();
    setWritingSubView('compose');
  }, [flushNow, setWritingSubView]);

  const handleCloseDockedSidebar = useCallback(() => {
    updateSettings({ writingPrompterOpen: false });
  }, [updateSettings]);

  const handleJumpToChaptersDrawer = useCallback(() => {
    setLeftDrawerOpen(false);
    void flushNow();
    setWritingSubView('compose');
  }, [flushNow, setWritingSubView]);

  const handleCloseDrawerSidebar = useCallback(() => {
    setLeftDrawerOpen(false);
  }, []);

  // Stable priority sets for caret-following @ / [[ mention autocomplete & mobile quick bar (chapter scenes first, then scanned prose)
  const { priorityCharacterIds, priorityWorldIds } = useMemo(() => {
    const charIds = new Set<string>();
    const worldIds = new Set<string>();
    if (activeChapter && data?.plotCards) {
      const cardById = new Map(data.plotCards.map((c) => [c.id, c]));
      for (const sid of activeChapter.sceneIds) {
        const card = cardById.get(sid);
        if (!card) continue;
        for (const cid of card.characterIds) charIds.add(cid);
        for (const wid of card.worldIds) worldIds.add(wid);
      }
    }
    for (const cid of scannedEntities.characterIds) charIds.add(cid);
    for (const wid of scannedEntities.worldIds) worldIds.add(wid);
    return {
      priorityCharacterIds: charIds,
      priorityWorldIds: worldIds,
    };
  }, [
    activeChapter,
    data?.plotCards,
    scannedEntities.characterIds,
    scannedEntities.worldIds,
  ]);

  const priorityCharacterList = useMemo<Character[]>(() => {
    if (!data?.characters?.length || priorityCharacterIds.size === 0) return [];
    const charById = new Map<string, Character>();
    for (const ch of data.characters) {
      charById.set(ch.id, ch);
    }
    const list: Character[] = [];
    for (const id of priorityCharacterIds) {
      const ch = charById.get(id);
      if (ch && ch.name.trim()) {
        list.push(ch);
        if (list.length >= 10) break;
      }
    }
    return list;
  }, [data?.characters, priorityCharacterIds]);

  const handleEditorBlur = useCallback(() => {
    void flushNow();
  }, [flushNow]);

  const handleEditorSaveShortcut = useCallback(() => {
    void handleManualSave();
  }, [handleManualSave]);

  const currentWordCount = wordStats.total;
  const wordCountTooltip = useMemo(() => {
    const enNum = wordStats.englishWords + wordStats.numberGroups;
    return tr(
      `网文标准 ${wordStats.total.toLocaleString()} 字（不含标点 ${wordStats.withoutPunctuation.toLocaleString()} 字）· 汉字 ${wordStats.cjk.toLocaleString()} · 标点 ${wordStats.punctuation.toLocaleString()} · 英文/数字 ${enNum.toLocaleString()}`,
      `Standard ${wordStats.total.toLocaleString()} (No punct ${wordStats.withoutPunctuation.toLocaleString()}) · CJK ${wordStats.cjk.toLocaleString()} · Punct ${wordStats.punctuation.toLocaleString()} · EN/Num ${enNum.toLocaleString()}`
    );
  }, [tr, wordStats]);
  const targetWords =
    typeof activeChapter?.targetWords === 'number' && activeChapter.targetWords > 0
      ? activeChapter.targetWords
      : 0;

  const draftExcerptText = activeChapter?.draft?.trim() ?? '';
  const showDraftImportBanner = Boolean(
    activeChapter &&
      !loadingChapter &&
      !body.trim() &&
      draftExcerptText &&
      !dismissedDraftImportIds.has(activeChapter.id)
  );
  const draftExcerptWords = useMemo(
    () => (showDraftImportBanner ? countManuscriptWords(draftExcerptText) : 0),
    [draftExcerptText, showDraftImportBanner]
  );

  const dirtyChapterId =
    saveState === 'unsaved' || saveState === 'saving' || saveState === 'conflict'
      ? activeChapterId
      : null;

  const prevChapter = activeChapterIdx > 0 ? chapters[activeChapterIdx - 1] : null;
  const nextChapter =
    activeChapterIdx >= 0 && activeChapterIdx < chapters.length - 1
      ? chapters[activeChapterIdx + 1]
      : null;

  useEffect(() => {
    if (!prevChapter || !repo) {
      setPrevChapterTail(null);
      return;
    }
    let cancelled = false;
    const chap = prevChapter;
    const currentRepo = repo;
    void (async () => {
      let raw = '';
      try {
        const path = resolveChapterPath(chap, currentRepo);
        if (path) {
          const snap = await bridgeRef.current.readManuscript(path);
          if (snap.exists && snap.content) raw = snap.content;
        }
      } catch {
        // Fallback to chapter draft below
      }
      if (!raw.trim() && chap.draft?.trim()) {
        raw = chap.draft;
      }
      const cleanBody = splitFrontmatter(raw).body.trim();
      let tailText = cleanBody;
      if (cleanBody.length > 320) {
        const slice = cleanBody.slice(cleanBody.length - 320);
        const breakIdx = slice.search(/[\n。！？!?]/);
        tailText =
          breakIdx >= 0 && breakIdx < 120
            ? `…${slice.slice(breakIdx + 1).trimStart()}`
            : `…${slice.trimStart()}`;
      }
      if (!cancelled) {
        setPrevChapterTail(
          tailText || chap.hook?.trim()
            ? {
                chapterId: chap.id,
                chapterTitle: chap.title,
                tailText,
                hook: chap.hook?.trim() || undefined,
              }
            : null
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [prevChapter?.id, prevChapter?.title, prevChapter?.hook, prevChapter?.draft, repo, resolveChapterPath]);

  const sidebarIsOpen = canDockLeft ? settings.writingPrompterOpen : leftDrawerOpen;

  if (!repo || !data) {
    return null;
  }

  if (writingSubView === 'compose') {
    return (
      <React.Suspense
        fallback={
          <div className="h-full w-full flex items-center justify-center text-xs" style={{ color: 'var(--text-faint)' }}>
            {tr('正在加载章节编排…', 'Loading chapter composer…')}
          </div>
        }
      >
        <LazyChaptersView
          embedded
          onSwitchToWrite={(chapId) => {
            if (chapId) setActiveWriteChapterId(chapId);
            setWritingSubView('write');
          }}
        />
      </React.Suspense>
    );
  }

  // Gentle empty state when book has no chapters
  if (chapters.length === 0 || !activeChapter) {
    return (
      <div
        ref={containerRef}
        className="h-full min-h-0 w-full flex items-center justify-center p-6 overflow-hidden"
        style={{ background: 'var(--bg-canvas)' }}
      >
        <div
          className="w-full max-w-md rounded-2xl p-7 text-center space-y-4 border"
          style={{
            background: 'var(--bg-surface)',
            borderColor: 'var(--border-ink)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div
            className="w-12 h-12 mx-auto rounded-2xl flex items-center justify-center"
            style={{
              background: 'var(--accent-indigo-soft)',
              color: 'var(--accent-indigo)',
            }}
          >
            <Feather className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2
              className="font-serif-editorial text-lg font-bold"
              style={{ color: 'var(--text-ink)' }}
            >
              {tr('铺开纸页，开始书写第一章', 'Open the page and write Chapter 1')}
            </h2>
            <p
              className="text-xs leading-relaxed"
              style={{ color: 'var(--text-muted)' }}
            >
              {tr(
                '当前作品还没有章节。你可以先在这里新建第一章直接落笔，之后随时回到章节编排中挂接场景与细纲。',
                'This book has no chapters yet. Create Chapter 1 to start writing right away, and link outline scenes anytime.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCreateFirstChapter}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium text-white cursor-pointer transition hover:opacity-95"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <Plus className="w-4 h-4" />
            {tr('新建第一章并开始写作', 'Create Chapter 1 & Start Writing')}
          </button>
        </div>
      </div>
    );
  }


  return (
    <div
      ref={containerRef}
      className="h-full min-h-0 w-full flex overflow-hidden relative"
      style={{ background: 'var(--bg-surface)', color: 'var(--text-ink)' }}
    >
      {/* Unified Left Docked Sidebar (Chapters + Prompter: >= 900px resizable split, default 50/50) */}
      {leftDocked && (
        <div
          key="left-dock"
          className="shrink-0 h-full min-h-0 border-r"
          style={{
            width: `${leftWidth}px`,
            borderColor: 'var(--border-ink)',
          }}
        >
          <WritingPrompterPanel
            data={data}
            chapters={chapters}
            chapter={activeChapter}
            chapterStats={chapterStats}
            activeWordCount={currentWordCount}
            dirtyChapterId={dirtyChapterId}
            scannedEntities={scannedEntities}
            onSelectChapter={handleSelectChapterSync}
            onAddChapter={handleAddChapterSync}
            onRenameChapter={handleRenameChapter}
            onUpdateChapterAct={handleUpdateChapterAct}
            onToggleBeatKey={handleToggleBeatKey}
            onInsertText={handleInsertText}
            onSetInspector={setInspector}
            onJumpToChapters={handleJumpToChaptersDocked}
            onClose={handleCloseDockedSidebar}
            prevChapterTail={prevChapterTail}
            priorSearch={priorSearch}
            onClearPriorSearch={handleClearPriorSearch}
            onSearchPriorMentions={handleSearchPriorMentions}
            onUpdatePlotCard={handleUpdatePlotCardInPrompter}
            onAttachPlotToChapter={handleAttachPlotToChapter}
            onCreatePlotInChapter={handleCreatePlotInChapter}
            onCopyChapterBrief={handleCopyChapterBrief}
            fontSize={settings.writingPrompterFontSize}
          />
        </div>
      )}

      {/* Draggable Vertical Resize Handle between Left Sidebar & Editor */}
      {leftDocked && (
        <div
          key="left-resize-handle"
          role="separator"
          aria-orientation="vertical"
          aria-label={tr('拖动调节左右宽度', 'Resize split panes')}
          aria-valuemin={Math.round(WRITING_SIDEBAR_RATIO_MIN * 100)}
          aria-valuemax={Math.round(WRITING_SIDEBAR_RATIO_MAX * 100)}
          aria-valuenow={Math.round(activeRatio * 100)}
          onPointerDown={handleSidebarResizePointerDown}
          onDoubleClick={handleResetSidebarRatio}
          className="w-[6px] -ml-[3px] -mr-[3px] shrink-0 h-full z-20 cursor-col-resize select-none touch-none group flex items-stretch justify-center"
          title={tr(
            '拖动调节左右宽度 · 双击恢复左右各半',
            'Drag to resize · Double-click to reset 50/50'
          )}
        >
          <div
            className="w-[2px] h-full transition-colors duration-150 bg-transparent group-hover:bg-[var(--accent-indigo)]"
            style={
              isResizingSidebar
                ? { background: 'var(--accent-indigo)' }
                : undefined
            }
          />
        </div>
      )}

      {/* Center Editor Column — ALWAYS mounted with stable key so ManuscriptEditorSurface never unmounts */}
      <div
        key="editor-column"
        className="h-full flex-1 min-w-0 min-h-0 flex flex-col relative overflow-hidden"
        style={{ background: 'var(--bg-surface)' }}
      >
        {/* Top Toolbar (Normal vs Zen Mode) */}
        <WritingToolbar
          zenMode={zenMode}
          onSetZenMode={setZenMode}
          editorPaneWidth={editorPaneWidth}
          isCompactToolbar={isCompactToolbar}
          isTwoRowToolbar={isTwoRowToolbar}
          isUltraCompactToolbar={isUltraCompactToolbar}
          leftDocked={leftDocked}
          sidebarIsOpen={sidebarIsOpen}
          showSharedBranchInline={showSharedBranchInline}
          projectKey={projectKey}
          data={data}
          chapters={chapters}
          activeChapter={activeChapter}
          activeChapterId={activeChapterId}
          activeChapterIdx={activeChapterIdx}
          prevChapter={prevChapter}
          nextChapter={nextChapter}
          chapterStats={chapterStats}
          currentWordCount={currentWordCount}
          targetWords={targetWords}
          wordCountTooltip={wordCountTooltip}
          showStatusBar={settings.writingShowStatusBar}
          saveState={saveState}
          surfaceMode={surfaceMode}
          findOpen={findOpen}
          copyMenuOpen={copyMenuOpen}
          setCopyMenuOpen={setCopyMenuOpen}
          aaMenuOpen={aaMenuOpen}
          setAaMenuOpen={setAaMenuOpen}
          chapterDropdownOpen={chapterDropdownOpen}
          setChapterDropdownOpen={setChapterDropdownOpen}
          setSpeedDashboardOpen={setSpeedDashboardOpen}
          setLeftDrawerOpen={setLeftDrawerOpen}
          setGitDrawerOpen={setGitDrawerOpen}
          setSensitiveModalOpen={setSensitiveModalOpen}
          copyMenuRef={copyMenuRef}
          copyMenuBtnRef={copyMenuBtnRef}
          aaMenuRef={aaMenuRef}
          aaButtonRef={aaButtonRef}
          chapterDropdownRef={chapterDropdownRef}
          chapterDropdownBtnRef={chapterDropdownBtnRef}
          titleDraft={titleDraft}
          setTitleDraft={setTitleDraft}
          titleInputCancelledRef={titleInputCancelledRef}
          activePathDisplay={activePathDisplay}
          sharedBranches={sharedBranches}
          forkingBranchDraft={forkingBranchDraft}
          body={body}
          copyStyle={settings.webNovelCopyStyle}
          fixPunctuation={settings.webNovelFixPunctuation}
          preCopyCheck={settings.webNovelPreCopyCheck}
          sensitiveEntries={sensitiveEntries}
          effectiveGitSnapshot={effectiveGitSnapshot}
          gitDrawerOpen={gitDrawerOpen}
          hasNativePane={Boolean(bridge.openInNativePane)}
          editorFontSize={settings.editorFontSize}
          writingPrompterFontSize={settings.writingPrompterFontSize}
          editorLineHeight={settings.editorLineHeight}
          writingMaxWidth={settings.writingMaxWidth}
          writingTypewriterMode={settings.writingTypewriterMode}
          writingAutoIndent={settings.writingAutoIndent}
          writingHighlightEntities={settings.writingHighlightEntities}
          locale={locale}
          tr={tr}
          onSelectChapter={handleSelectChapter}
          onAddChapter={handleAddChapter}
          onCommitHeaderTitle={handleCommitHeaderTitle}
          onJumpToChaptersDocked={handleJumpToChaptersDocked}
          onToggleSidebar={handleToggleSidebar}
          onForkBranchManuscript={handleForkBranchManuscript}
          onManualSave={handleManualSave}
          onChangeSurfaceMode={handleChangeSurfaceMode}
          onToggleFindBar={handleToggleFindBar}
          onCopyForWebNovel={handleCopyForWebNovel}
          onUpdateSettings={updateSettings}
          onJumpToProofreadRange={handleJumpToProofreadRange}
          onApplyPunctuationToBody={handleApplyPunctuationToBody}
          onOpenInNativePane={handleOpenInNativePane}
          onDownloadMarkdown={handleDownloadMarkdown}
        />

        {/* Top Word Count & Real-time Typing Speed Status Bar (right below toolbar, above prose & banners) */}
        {settings.writingShowStatusBar && (
          <WritingStatusBar
            wordStats={wordStats}
            targetWords={targetWords > 0 ? targetWords : DEFAULT_CHAPTER_TARGET_WORDS}
            sessionNetWords={sessionNetWords}
            todayNetWords={todayNetWords}
            dailyGoal={settings.writingDailyGoal}
            speedPerHour={speedSnapshot.speedPerHour}
            peakSpeedPerHour={speedSnapshot.peakSpeedPerHour}
            activeSeconds={speedSnapshot.activeSeconds}
            isActivelyTyping={speedSnapshot.isActivelyTyping}
            compact={editorPaneWidth < 540}
            placement="top"
            dashboardOpen={speedDashboardOpen}
            onToggleDashboard={handleToggleSpeedDashboard}
            onCloseDashboard={handleCloseSpeedDashboard}
            onChangeTargetWords={handleChangeTargetWords}
            onChangeDailyGoal={handleChangeDailyGoal}
          />
        )}

        <WritingBanners
          zenMode={zenMode}
          sharedBranches={sharedBranches}
          showSharedBranchInline={showSharedBranchInline}
          forkingBranchDraft={forkingBranchDraft}
          onForkBranchManuscript={() => {
            void handleForkBranchManuscript();
          }}
          isPersistentVault={bridge.isPersistentVault}
          webNoticeDismissed={webNoticeDismissed}
          onDismissWebNotice={() => setWebNoticeDismissed(true)}
          conflictState={conflictState}
          resolvingConflict={resolvingConflict}
          onConflictKeepLocal={() => {
            void handleConflictKeepLocal();
          }}
          onConflictUseExternal={() => {
            void handleConflictUseExternal();
          }}
          canOpenInNativePane={Boolean(bridge.openInNativePane)}
          onOpenExternalFile={() => {
            void handleOpenExternalFile();
          }}
          deletedExternally={deletedExternally}
          onResaveDeletedFile={() => {
            void handleResaveDeletedFile();
          }}
          showDraftImportBanner={showDraftImportBanner}
          draftExcerptWords={draftExcerptWords}
          onImportDraftExcerpt={() => {
            void handleImportDraftExcerpt();
          }}
          onDismissDraftImport={() => {
            setDismissedDraftImportIds((prev) => {
              const next = new Set(prev);
              next.add(activeChapter.id);
              return next;
            });
          }}
          locale={locale}
          tr={tr}
        />

        {/* In-chapter Find & Replace Bar (visible in edit mode) */}
        <WritingFindReplaceBar
          open={findOpen && surfaceMode === 'edit'}
          showReplace={findShowReplace}
          query={findQuery}
          replacement={replaceText}
          caseSensitive={findCaseSensitive}
          matchCount={findMatches.length}
          activeMatchIndex={safeActiveMatchIdx}
          onChangeQuery={setFindQuery}
          onChangeReplacement={setReplaceText}
          onToggleShowReplace={handleToggleFindReplaceRow}
          onToggleCaseSensitive={handleToggleFindCaseSensitive}
          onPrevMatch={handleFindPrev}
          onNextMatch={handleFindNext}
          onReplaceCurrent={handleReplaceCurrent}
          onReplaceAll={handleReplaceAll}
          onClose={handleCloseFindBar}
          focusTrigger={findFocusTrigger}
        />

        {/* Core Manuscript Editor Surface — NEVER unmounted on layout/drawer/zen/preview changes */}
        <div
          className={
            surfaceMode === 'preview'
              ? 'hidden'
              : 'flex-1 min-h-0 flex flex-col overflow-hidden'
          }
        >
          <ManuscriptEditorSurface
            ref={editorRef}
            value={body}
            onChange={handleBodyChange}
            placeholder={
              loadingChapter
                ? tr('正在读取章节正文…', 'Loading chapter manuscript…')
                : tr(
                    '在此开始书写本章正文…（输入后自动无损保存至 Markdown，Ctrl+S 立即落盘）',
                    'Start writing your chapter here… (auto-saved losslessly to Markdown, Ctrl+S to save immediately)'
                  )
            }
            readOnly={loadingChapter || loadFailed}
            maxWidth={settings.writingMaxWidth}
            typewriterMode={settings.writingTypewriterMode}
            autoIndent={settings.writingAutoIndent}
            onBlur={handleEditorBlur}
            onSaveShortcut={handleEditorSaveShortcut}
            mentionCharacters={data.characters}
            mentionWorldEntries={data.worldEntries}
            priorityCharacterIds={priorityCharacterIds}
            priorityWorldIds={priorityWorldIds}
            onSaveSelectionToInspiration={handleSaveSelectionToInspiration}
            onCutSelectionToInspiration={handleCutSelectionToInspiration}
            onInspectMatchedEntity={handleInspectMatchedEntity}
            onQuickCaptureCharacter={handleQuickCaptureCharacter}
            onQuickCaptureWorld={handleQuickCaptureWorld}
            onQuickCaptureForeshadowing={handleQuickCaptureForeshadowing}
            onQuickCaptureStateChange={handleQuickCaptureStateChange}
            onSearchPriorMentions={handleSearchPriorMentions}
            highlightEntities={settings.writingHighlightEntities}
          />
        </div>

        {/* Lightweight Reading Layout Preview (mounted alongside hidden editor so cursor & scroll stay intact) */}
        {surfaceMode === 'preview' && (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <ManuscriptReadingPreview
              title={activeChapter.title}
              body={body}
              maxWidth={settings.writingMaxWidth}
              onBackToEdit={handleBackToEdit}
            />
          </div>
        )}

        {/* Mobile / Narrow-Screen Quick Punctuation & Priority Characters Bar */}
        {surfaceMode === 'edit' && (isNarrow || isCoarsePointer) && (
          <MobileWritingQuickBar
            priorityCharacters={priorityCharacterList}
            onInsertPair={handleInsertQuickPair}
            onInsertName={handleInsertText}
          />
        )}
      </div>

      {/* Unified Left Floating Drawer (< 900px & opened & not Zen) */}
      {!canDockLeft && !zenMode && leftDrawerOpen && (
        <div key="left-drawer" className="absolute inset-0 z-40 flex">
          <div
            className="w-[350px] max-w-[90%] h-full shadow-2xl border-r relative z-10"
            style={{
              background: 'var(--bg-surface)',
              borderColor: 'var(--border-ink)',
            }}
          >
            <WritingPrompterPanel
              data={data}
              chapters={chapters}
              chapter={activeChapter}
              chapterStats={chapterStats}
              activeWordCount={currentWordCount}
              dirtyChapterId={dirtyChapterId}
              scannedEntities={scannedEntities}
              onSelectChapter={handleSelectChapterSync}
              onAddChapter={handleAddChapterSync}
              onRenameChapter={handleRenameChapter}
              onUpdateChapterAct={handleUpdateChapterAct}
              onToggleBeatKey={handleToggleBeatKey}
              onInsertText={handleInsertText}
              onSetInspector={setInspector}
              onJumpToChapters={handleJumpToChaptersDrawer}
              onClose={handleCloseDrawerSidebar}
              prevChapterTail={prevChapterTail}
              priorSearch={priorSearch}
              onClearPriorSearch={handleClearPriorSearch}
              onSearchPriorMentions={handleSearchPriorMentions}
              onUpdatePlotCard={handleUpdatePlotCardInPrompter}
              onAttachPlotToChapter={handleAttachPlotToChapter}
              onCreatePlotInChapter={handleCreatePlotInChapter}
              onCopyChapterBrief={handleCopyChapterBrief}
              fontSize={settings.writingPrompterFontSize}
            />
          </div>
          <div
            className="flex-1 bg-black/35 backdrop-blur-[1px]"
            onClick={() => setLeftDrawerOpen(false)}
          />
        </div>
      )}

      {/* Right Single-Chapter Git Drawer — never unmounts ManuscriptEditorSurface */}
      <ManuscriptGitDrawer
        open={gitDrawerOpen}
        chapterTitle={activeChapter.title || tr('未命名章节', 'Untitled chapter')}
        snapshot={effectiveGitSnapshot}
        loading={gitLoading || loadingChapter}
        busy={gitBusy}
        currentWordCount={currentWordCount}
        onClose={() => setGitDrawerOpen(false)}
        onCommit={handleGitCommit}
        onCreateBranch={handleGitCreateBranch}
        onCheckoutBranch={handleGitCheckoutBranch}
        onDeleteBranch={handleGitDeleteBranch}
        onRenameBranch={handleGitRenameBranch}
        onCompareRef={handleGitCompareRef}
        onMergeBranch={handleGitMergeBranch}
        onRestoreCommit={handleGitRestoreCommit}
      />

      {/* Single-Chapter Diff & Three-Way Merge Modal — never unmounts ManuscriptEditorSurface */}
      <ManuscriptDiffMergeModal
        open={Boolean(gitModalMode)}
        mode={gitModalMode}
        chapterTitle={activeChapter.title || tr('未命名章节', 'Untitled chapter')}
        snapshot={effectiveGitSnapshot}
        workingContent={body}
        readRefContent={handleReadGitRefContent}
        onClose={() => setGitModalMode(null)}
        onChangeCompareRefs={(leftRef, rightRef) =>
          setGitModalMode({ kind: 'compare', leftRef, rightRef })
        }
        onInsertSnippet={handleGitInsertSnippet}
        onRestoreContent={handleGitRestoreCommit}
        onConfirmMerge={handleGitConfirmMerge}
      />
      {/* Sensitive Words Manager Modal */}
      <SensitiveWordsModal
        open={sensitiveModalOpen}
        bank={sensitiveBank}
        onClose={() => setSensitiveModalOpen(false)}
        onSave={handleSaveSensitiveBank}
      />

      {/* Quick 1-Second State Change Capture Modal */}
      <WritingStateCaptureModal
        draft={stateCaptureDraft}
        activeChapter={activeChapter}
        data={data}
        priorityWorldIds={priorityWorldIds}
        priorityCharacterIds={priorityCharacterIds}
        locale={locale}
        tr={tr}
        onChangeDraft={setStateCaptureDraft}
        onClose={closeStateCaptureDraft}
        onCommit={commitStateCaptureDraft}
      />
    </div>
  );
};
