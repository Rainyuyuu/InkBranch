import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Feather,
  GitBranch,
  GitFork,
  LayoutList,
  Loader2,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  PencilLine,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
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
import { makeId } from '../lib/id';
import type { ManuscriptRepoSnapshot } from '../lib/manuscriptMiniGit';
import {
  scanManuscriptEntities,
  type ManuscriptEntityScanResult,
} from '../lib/manuscriptScanner';
import {
  searchPriorMentions,
  type PriorMentionChapterResult,
} from '../lib/priorMentionSearch';
import {
  analyzeManuscriptWords,
  countManuscriptWords,
  formatChapterOutlineForWriting,
  resolveChapterActId,
  type ManuscriptWordStats,
} from '../lib/storyAnalytics';
import { formatBranchDisplayName } from '../lib/storyConstants';
import {
  joinVaultPath,
  normalizeVaultPath,
  sanitizeFolderSegment,
} from '../lib/vaultMiniGit';
import { getObsidianHost } from '../lib/hostBridge';
import {
  findAllMatches,
  formatForWebNovelCopy,
  replaceAllMatches,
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
import { useInspirations } from '../store/InspirationContext';
import { useNovelCore } from '../store/NovelContext';
import {
  createCharacterEntity,
  createForeshadowingEntity,
  createPlotCardEntity,
  createWorldEntryEntity,
  mutateAddCharacter,
  mutateAddForeshadowing,
  mutateAddPlotCard,
  mutateAddSceneToChapter,
  mutateAddWorldEntry,
} from '../store/novelMutations';
import { useWorkbenchUI } from '../store/WorkbenchUIContext';
import {
  clampWritingSidebarRatio,
  useSettings,
  WRITING_SIDEBAR_RATIO_DEFAULT,
  WRITING_SIDEBAR_RATIO_MAX,
  WRITING_SIDEBAR_RATIO_MIN,
} from '../store/SettingsContext';
import type { Chapter, Character, PlotCard, RepoSnapshot } from '../types/novel';

const LazyChaptersView = React.lazy(() =>
  import('./ChaptersView').then((m) => ({ default: m.ChaptersView }))
);
import {
  ManuscriptEditorSurface,
  type ManuscriptChangeMeta,
  type ManuscriptEditorHandle,
} from './writing/ManuscriptEditorSurface';
import { SensitiveWordsModal } from './writing/SensitiveWordsModal';
import { WebNovelCopyPopover } from './writing/WebNovelCopyPopover';
import {
  ManuscriptDiffMergeModal,
  type ManuscriptModalMode,
} from './writing/ManuscriptDiffMergeModal';
import { ManuscriptGitDrawer } from './writing/ManuscriptGitDrawer';
import { ManuscriptReadingPreview } from './writing/ManuscriptReadingPreview';
import { MobileWritingQuickBar } from './writing/MobileWritingQuickBar';
import type { ChapterManuscriptStat } from './writing/WritingChapterSidebar';
import { WritingFindReplaceBar } from './writing/WritingFindReplaceBar';
import { WritingPrompterPanel } from './writing/WritingPrompterPanel';
import { WritingStatusBar } from './writing/WritingStatusBar';
import { WritingTypographyPopover } from './writing/WritingTypographyPopover';

type SaveIndicatorState = 'saved' | 'saving' | 'unsaved' | 'conflict' | 'error';

interface ConflictInfo {
  diskContent: string;
  diskMtime: number;
}

interface LoadedDocState {
  chapterId: string;
  projectKey: string;
  bookTitle: string;
  path: string;
  gitRepoDir: string;
  linkedNotePathBound: boolean;
  frontmatter: string;
  body: string;
  syncedFullContent: string;
  syncedMtime: number;
  fileExistsOnDisk: boolean;
  dirty: boolean;
  conflict: ConflictInfo | null;
  deletedExternally: boolean;
}

interface FlushOptions {
  forceOverwrite?: boolean;
  explicitManual?: boolean;
  snapshotOverride?: LoadedDocState;
}

const DEBOUNCE_SAVE_MS = 1000;
const MAX_DIRTY_WAIT_MS = 5000;
const WORD_STATS_THROTTLE_MS = 120;
const ENTITY_SCAN_DEBOUNCE_MS = 300;
const TODAY_PROGRESS_SAVE_DEBOUNCE_MS = 1500;
const SPEED_TICK_INTERVAL_MS = 5000;
const DEFAULT_CHAPTER_TARGET_WORDS = 3000;
const STAT_PRIORITY_NEIGHBORS = 20;
const STAT_BATCH_SIZE = 30;
const DROPDOWN_CHAPTER_PAGE_SIZE = 80;
const EMPTY_WORD_STATS: ManuscriptWordStats = {
  total: 0,
  withoutPunctuation: 0,
  cjk: 0,
  punctuation: 0,
  englishWords: 0,
  numberGroups: 0,
  nonWhitespaceChars: 0,
};
const EMPTY_SCAN_RESULT: ManuscriptEntityScanResult = {
  characterIds: [],
  worldIds: [],
  characterHits: {},
  worldHits: {},
};

const WEB_NOVEL_COPY_STYLE_OPTIONS: readonly {
  value: WebNovelCopyStyle;
  shortZh: string;
  shortEn: string;
  labelZh: string;
  labelEn: string;
  descZh: string;
  descEn: string;
}[] = [
  {
    value: 'indent-tight',
    shortZh: '段首空两格',
    shortEn: 'First-line indent',
    labelZh: '段首空两格（起点/番茄）',
    labelEn: 'First-line indent (Qidian/Fanqie)',
    descZh: '段首全角空两格，段间紧凑无空行',
    descEn: 'Two fullwidth spaces per paragraph, tight spacing',
  },
  {
    value: 'blank-line',
    shortZh: '段间空一行',
    shortEn: 'Blank line',
    labelZh: '段间空一行',
    labelEn: 'Blank line between paragraphs',
    descZh: '无首行缩进，段与段之间留一空行',
    descEn: 'No indent, one blank line between paragraphs',
  },
  {
    value: 'indent-blank',
    shortZh: '空两格+空行',
    shortEn: 'Indent + blank line',
    labelZh: '空两格+空行',
    labelEn: 'Indent + blank line',
    descZh: '段首全角空两格，且段间留一空行',
    descEn: 'Fullwidth indent plus one blank line',
  },
];

async function writeTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy fallback
    }
  }
  if (typeof document !== 'undefined') {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.className = 'fixed -left-[9999px] -top-[9999px] opacity-0 pointer-events-none';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      document.body.removeChild(ta);
    }
  }
  return false;
}

function computeDropdownChapterWindow(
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

function formatConflictStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function splitPathStem(normPath: string): { stem: string; ext: string } {
  const dotIdx = normPath.lastIndexOf('.');
  const slashIdx = normPath.lastIndexOf('/');
  if (dotIdx > slashIdx) {
    return { stem: normPath.slice(0, dotIdx), ext: normPath.slice(dotIdx) };
  }
  return { stem: normPath, ext: '.md' };
}

function buildRenamedChapterPath(oldPath: string, newTitle: string): string {
  const normOld = normalizeVaultPath(oldPath);
  const slashIdx = normOld.lastIndexOf('/');
  const parentDir = slashIdx >= 0 ? normOld.slice(0, slashIdx) : '';
  const fileName = slashIdx >= 0 ? normOld.slice(slashIdx + 1) : normOld;
  const { stem, ext } = splitPathStem(fileName);
  const branchSuffixMatch = stem.match(/( \[[^[\]]+\])(?: \(\d+\))?$/);
  const branchTag = branchSuffixMatch ? branchSuffixMatch[1] : '';
  const safeTitle = sanitizeFolderSegment(newTitle.trim() || '未命名章节');
  const nextFileName = `${safeTitle}${branchTag}${ext || '.md'}`;
  return parentDir
    ? joinVaultPath(parentDir, nextFileName)
    : normalizeVaultPath(nextFileName);
}

function makeProjectKey(repo: RepoSnapshot | null): string {
  if (!repo) return '';
  return `${repo.projectPath ?? '__virtual__'}::${repo.currentBranch}`;
}

function getBookTitle(repo: RepoSnapshot | null): string {
  if (!repo) return '未命名作品';
  return repo.data.meta.title?.trim() || repo.projectName?.trim() || '未命名作品';
}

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
  const { addInspiration } = useInspirations();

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
  const prevStatProjectKeyRef = useRef<string>('');
  const loadSeqRef = useRef(0);
  const selectSeqRef = useRef(0);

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
  const [chapterStats, setChapterStats] = useState<Record<string, ChapterManuscriptStat>>({});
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
  const [dropdownActFilter, setDropdownActFilter] = useState<'all' | 'unassigned' | string>(
    'all'
  );
  const [dropdownWindow, setDropdownWindow] = useState<{ start: number; end: number }>({
    start: 0,
    end: DROPDOWN_CHAPTER_PAGE_SIZE,
  });
  const [titleDraft, setTitleDraft] = useState('');
  const titleInputCancelledRef = useRef(false);
  const renamingChaptersRef = useRef<Set<string>>(new Set());

  // In-chapter Find & Replace state
  const [findOpen, setFindOpen] = useState(false);
  const [findShowReplace, setFindShowReplace] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [findCaseSensitive, setFindCaseSensitive] = useState(false);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [findFocusTrigger, setFindFocusTrigger] = useState(0);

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

  // Single-chapter Git version control state
  const [gitSnapshot, setGitSnapshot] = useState<ManuscriptRepoSnapshot | null>(null);
  const [gitLoading, setGitLoading] = useState(false);
  const [gitBusy, setGitBusy] = useState(false);
  const [gitDrawerOpen, setGitDrawerOpen] = useState(false);
  const [gitModalMode, setGitModalMode] = useState<ManuscriptModalMode | null>(null);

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

  // Batch stat all chapters for sidebar word counts (never persisted into NovelData)
  const chapterPathPairs = useMemo(() => {
    if (!repo) return [];
    return chapters.map((ch) => ({
      id: ch.id,
      path: resolveChapterPath(ch, repo),
    }));
  }, [chapters, repo, resolveChapterPath]);

  const chapterPathPairsRef = useRef(chapterPathPairs);
  chapterPathPairsRef.current = chapterPathPairs;

  const chapterPathsSig = useMemo(
    () => `${projectKey}::${chapterPathPairs.map((p) => `${p.id}=${p.path}`).join('|')}`,
    [chapterPathPairs, projectKey]
  );

  // Only re-run when chapterPathsSig or bridge changes (never on unrelated outline / beat edits).
  // Cold start prioritizes active chapter + 20 neighbors, then progressively stats remaining chapters in batches of 30.
  useEffect(() => {
    const pairs = chapterPathPairsRef.current;
    const runProjectKey = projectKeyRef.current;

    if (pairs.length === 0) {
      prevStatProjectKeyRef.current = runProjectKey;
      setChapterStats({});
      return;
    }

    if (prevStatProjectKeyRef.current !== runProjectKey) {
      prevStatProjectKeyRef.current = runProjectKey;
      setChapterStats({});
    } else {
      const validIds = new Set(pairs.map((p) => p.id));
      setChapterStats((prev) => {
        let pruned = false;
        const next: Record<string, ChapterManuscriptStat> = {};
        for (const key of Object.keys(prev)) {
          if (validIds.has(key)) next[key] = prev[key];
          else pruned = true;
        }
        return pruned ? next : prev;
      });
    }

    let cancelled = false;
    const pendingTimers: number[] = [];

    const curActiveId = activeChapterIdRef.current;
    const activeIdx = curActiveId ? pairs.findIndex((p) => p.id === curActiveId) : 0;
    const centerIdx = activeIdx >= 0 ? activeIdx : 0;
    const halfWindow = Math.floor(STAT_PRIORITY_NEIGHBORS / 2);
    let prioStart = Math.max(0, centerIdx - halfWindow);
    const prioEnd = Math.min(pairs.length, prioStart + STAT_PRIORITY_NEIGHBORS + 1);
    if (prioEnd - prioStart < STAT_PRIORITY_NEIGHBORS + 1) {
      prioStart = Math.max(0, prioEnd - (STAT_PRIORITY_NEIGHBORS + 1));
    }

    const priorityPairs = pairs.slice(prioStart, prioEnd);
    const remainingPairs = [...pairs.slice(0, prioStart), ...pairs.slice(prioEnd)];

    const statAndMergeBatch = async (batch: typeof pairs) => {
      if (cancelled || batch.length === 0 || projectKeyRef.current !== runProjectKey) return;
      const uniquePaths = Array.from(new Set(batch.map((p) => p.path).filter(Boolean)));
      if (uniquePaths.length === 0) return;

      const statsByPath = await bridge.statManuscripts(uniquePaths);
      if (cancelled || projectKeyRef.current !== runProjectKey) return;

      setChapterStats((prev) => {
        const next: Record<string, ChapterManuscriptStat> = { ...prev };
        const curDoc = docRef.current;
        for (const pair of batch) {
          const diskStat = statsByPath[pair.path] ?? {
            exists: false,
            mtime: 0,
            wordCount: 0,
          };
          if (
            curDoc &&
            curDoc.projectKey === runProjectKey &&
            curDoc.chapterId === pair.id &&
            curDoc.dirty
          ) {
            next[pair.id] = {
              exists: diskStat.exists || prev[pair.id]?.exists || false,
              mtime: diskStat.mtime || prev[pair.id]?.mtime || 0,
              wordCount: prev[pair.id]?.wordCount ?? diskStat.wordCount,
            };
          } else {
            next[pair.id] = diskStat;
          }
        }
        return next;
      });
    };

    void (async () => {
      try {
        await statAndMergeBatch(priorityPairs);
        for (let offset = 0; offset < remainingPairs.length; offset += STAT_BATCH_SIZE) {
          if (cancelled || projectKeyRef.current !== runProjectKey) return;
          await new Promise<void>((resolve) => {
            const timer = window.setTimeout(resolve, 0);
            pendingTimers.push(timer);
          });
          if (cancelled || projectKeyRef.current !== runProjectKey) return;
          await statAndMergeBatch(remainingPairs.slice(offset, offset + STAT_BATCH_SIZE));
        }
      } catch {
        // Ignore transient stat failures
      }
    })();

    return () => {
      cancelled = true;
      for (const timer of pendingTimers) {
        window.clearTimeout(timer);
      }
    };
  }, [chapterPathsSig, bridge]);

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
    gitDrawerOpen,
    speedDashboardOpen,
    copyMenuOpen,
    aaMenuOpen,
    findOpen,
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
  }, [handleChangeSurfaceMode]);

  // Act filter data for the undocked chapter switcher dropdown
  const sortedActs = useMemo(
    () => [...(data?.acts ?? [])].sort((a, b) => a.order - b.order),
    [data?.acts]
  );

  const chapterIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    chapters.forEach((ch, idx) => {
      map.set(ch.id, idx);
    });
    return map;
  }, [chapters]);

  const chapterActIdMap = useMemo(() => {
    const map = new Map<string, string | null>();
    if (!data) return map;
    for (const ch of chapters) {
      map.set(ch.id, resolveChapterActId(ch, data));
    }
    return map;
  }, [chapters, data]);

  const { actChapterCounts, unassignedChapterCount } = useMemo(() => {
    const counts = new Map<string, number>();
    let unassigned = 0;
    for (const ch of chapters) {
      const resolved = chapterActIdMap.get(ch.id) ?? null;
      if (resolved) {
        counts.set(resolved, (counts.get(resolved) ?? 0) + 1);
      } else {
        unassigned += 1;
      }
    }
    return { actChapterCounts: counts, unassignedChapterCount: unassigned };
  }, [chapterActIdMap, chapters]);

  const effectiveDropdownActFilter = useMemo(() => {
    if (dropdownActFilter === 'all' || dropdownActFilter === 'unassigned') {
      return dropdownActFilter;
    }
    return sortedActs.some((a) => a.id === dropdownActFilter)
      ? dropdownActFilter
      : 'all';
  }, [dropdownActFilter, sortedActs]);

  const filteredDropdownChapters = useMemo(() => {
    if (effectiveDropdownActFilter === 'all') return chapters;
    if (effectiveDropdownActFilter === 'unassigned') {
      return chapters.filter((ch) => (chapterActIdMap.get(ch.id) ?? null) === null);
    }
    return chapters.filter(
      (ch) => chapterActIdMap.get(ch.id) === effectiveDropdownActFilter
    );
  }, [chapterActIdMap, chapters, effectiveDropdownActFilter]);

  const filteredActiveDropdownIdx = useMemo(
    () =>
      activeChapterId
        ? filteredDropdownChapters.findIndex((c) => c.id === activeChapterId)
        : -1,
    [activeChapterId, filteredDropdownChapters]
  );

  // Reset act filter when switching project/branch
  useEffect(() => {
    setDropdownActFilter('all');
  }, [projectKey]);

  // Reset undocked chapter dropdown progressive window whenever opened or act filter changes
  useEffect(() => {
    if (!chapterDropdownOpen) return;
    setDropdownWindow(
      computeDropdownChapterWindow(
        filteredDropdownChapters.length,
        filteredActiveDropdownIdx,
        DROPDOWN_CHAPTER_PAGE_SIZE
      )
    );
  }, [
    chapterDropdownOpen,
    effectiveDropdownActFilter,
    filteredActiveDropdownIdx,
    filteredDropdownChapters.length,
  ]);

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

  // In-chapter Find & Replace matches and actions
  const findMatches = useMemo(
    () =>
      findOpen && findQuery
        ? findAllMatches(body, findQuery, findCaseSensitive)
        : [],
    [body, findCaseSensitive, findOpen, findQuery]
  );

  const safeActiveMatchIdx =
    findMatches.length > 0 ? Math.min(activeMatchIdx, findMatches.length - 1) : -1;

  useEffect(() => {
    if (!findOpen || !findQuery) {
      setActiveMatchIdx(0);
      return;
    }
    setActiveMatchIdx(0);
    const matches = findAllMatches(bodyRef.current, findQuery, findCaseSensitive);
    if (matches.length > 0) {
      const first = matches[0];
      requestAnimationFrame(() => {
        editorRef.current?.selectRangeAndScroll(first.start, first.end);
      });
    }
  }, [findOpen, findQuery, findCaseSensitive]);

  const handleToggleFindBar = useCallback(() => {
    if (findOpen) {
      setFindOpen(false);
    } else {
      handleChangeSurfaceMode('edit');
      setCopyMenuOpen(false);
      setAaMenuOpen(false);
      setSpeedDashboardOpen(false);
      setFindOpen(true);
      setFindFocusTrigger((n) => n + 1);
    }
  }, [findOpen, handleChangeSurfaceMode]);

  const handleFindNext = useCallback(() => {
    if (findMatches.length === 0) return;
    const nextIdx =
      safeActiveMatchIdx >= 0 ? (safeActiveMatchIdx + 1) % findMatches.length : 0;
    const match = findMatches[nextIdx];
    setActiveMatchIdx(nextIdx);
    editorRef.current?.selectRangeAndScroll(match.start, match.end);
  }, [findMatches, safeActiveMatchIdx]);

  const handleFindPrev = useCallback(() => {
    if (findMatches.length === 0) return;
    const prevIdx =
      safeActiveMatchIdx >= 0
        ? (safeActiveMatchIdx - 1 + findMatches.length) % findMatches.length
        : findMatches.length - 1;
    const match = findMatches[prevIdx];
    setActiveMatchIdx(prevIdx);
    editorRef.current?.selectRangeAndScroll(match.start, match.end);
  }, [findMatches, safeActiveMatchIdx]);

  const handleReplaceCurrent = useCallback(() => {
    if (findMatches.length === 0 || safeActiveMatchIdx < 0) return;
    const current = findMatches[safeActiveMatchIdx];
    const nextPreview =
      body.slice(0, current.start) + replaceText + body.slice(current.end);
    const nextMatches = findAllMatches(nextPreview, findQuery, findCaseSensitive);
    const searchFrom = current.start + replaceText.length;
    let nextIdx = nextMatches.findIndex((m) => m.start >= searchFrom);
    if (nextIdx === -1) nextIdx = 0;

    editorRef.current?.replaceRange(current.start, current.end, replaceText);
    setActiveMatchIdx(nextIdx);
    if (nextMatches[nextIdx]) {
      const targetMatch = nextMatches[nextIdx];
      requestAnimationFrame(() => {
        editorRef.current?.selectRangeAndScroll(targetMatch.start, targetMatch.end);
      });
    }
  }, [body, findCaseSensitive, findMatches, findQuery, replaceText, safeActiveMatchIdx]);

  const handleReplaceAll = useCallback(() => {
    if (!findQuery) return;
    const { nextText, count } = replaceAllMatches(
      body,
      findQuery,
      replaceText,
      findCaseSensitive
    );
    if (count === 0) return;
    handleBodyChange(nextText, { source: 'programmatic' });
    setActiveMatchIdx(0);
    notify(tr(`已替换 ${count} 处`, `Replaced ${count} matches`), 'success');
  }, [body, findCaseSensitive, findQuery, handleBodyChange, notify, replaceText, tr]);

  const handleCloseFindBar = useCallback(() => {
    setFindOpen(false);
  }, []);

  const handleToggleFindReplaceRow = useCallback(() => {
    setFindShowReplace((v) => !v);
  }, []);

  const handleToggleFindCaseSensitive = useCallback(() => {
    setFindCaseSensitive((v) => !v);
  }, []);

  // Floating selection toolbar callbacks (stable refs for React.memo ManuscriptEditorSurface)
  const handleSaveSelectionToInspiration = useCallback(
    (selectedText: string) => {
      if (!selectedText.trim()) return;
      const currentRepo = repoRef.current;
      const chapTitle =
        activeChapter?.title?.trim() || tr('未命名章节', 'Untitled chapter');
      addInspiration({
        kind: 'inspiration',
        title: `${chapTitle} · ${tr('片段', 'Excerpt')}`,
        content: selectedText,
        bookScope:
          currentRepo?.data.meta.title?.trim() ||
          currentRepo?.projectName?.trim() ||
          '',
        tags: [tr('正文摘录', 'Prose clip')],
      });
      notify(tr('已存入灵感库', 'Saved to Inspirations'), 'success');
    },
    [activeChapter?.title, addInspiration, notify, tr]
  );

  const handleCutSelectionToInspiration = useCallback(
    (selectedText: string) => {
      if (!selectedText.trim()) return;
      const currentRepo = repoRef.current;
      const chapTitle =
        activeChapter?.title?.trim() || tr('未命名章节', 'Untitled chapter');
      addInspiration({
        kind: 'inspiration',
        title: `${chapTitle} · ${tr('剪存片段', 'Cut excerpt')}`,
        content: selectedText,
        bookScope:
          currentRepo?.data.meta.title?.trim() ||
          currentRepo?.projectName?.trim() ||
          '',
        tags: [tr('正文废稿', 'Cut prose')],
      });
      notify(
        tr(
          '已剪存到灵感库（可随时 Ctrl+Z 撤销正文删除）',
          'Cut to Inspirations (press Ctrl+Z anytime to undo deletion)'
        ),
        'success'
      );
    },
    [activeChapter?.title, addInspiration, notify, tr]
  );

  const handleInspectMatchedEntity = useCallback(
    (target: { kind: 'character' | 'world'; id: string }) => {
      setInspector(target);
    },
    [setInspector]
  );

  // Zero-interruption silent capture & prior-mention search states
  const [prevChapterTail, setPrevChapterTail] = useState<{
    chapterId: string;
    chapterTitle: string;
    tailText: string;
    hook?: string;
  } | null>(null);
  const [priorSearch, setPriorSearch] = useState<{
    query: string;
    loading: boolean;
    results: PriorMentionChapterResult[];
  } | null>(null);
  const priorSearchSeqRef = useRef(0);
  const chapterTextCacheRef = useRef<Map<string, { mtime: number; content: string }>>(new Map());

  const handleQuickCaptureCharacter = useCallback(
    (selectedText: string, contextSentence: string) => {
      const name = selectedText.trim();
      const curData = repoRef.current?.data;
      if (!name || !curData) return;
      const existing = curData.characters.find(
        (c) => c.name.trim().toLowerCase() === name.toLowerCase()
      );
      if (existing) {
        notify(
          tr(`角色「${existing.name}」已存在`, `Character "${existing.name}" already exists`),
          'info',
          {
            label: tr('查看档案', 'View'),
            onClick: () => setInspector({ kind: 'character', id: existing.id }),
          }
        );
        return;
      }
      const created = createCharacterEntity(curData, {
        name,
        role: tr('配角', 'Supporting'),
        summary: contextSentence.trim(),
        tags: [tr('待完善', 'Needs detail')],
      });
      updateNovel((d) => mutateAddCharacter(d, created));
      notify(
        tr(`已静默建角色草稿「${name}」`, `Draft character "${name}" saved`),
        'success',
        {
          label: tr('补详情', 'Edit'),
          onClick: () => setInspector({ kind: 'character', id: created.id }),
        }
      );
    },
    [notify, setInspector, tr, updateNovel]
  );

  const handleQuickCaptureWorld = useCallback(
    (selectedText: string, contextSentence: string) => {
      const title = selectedText.trim();
      const curData = repoRef.current?.data;
      if (!title || !curData) return;
      const existing = curData.worldEntries.find(
        (w) => w.title.trim().toLowerCase() === title.toLowerCase()
      );
      if (existing) {
        notify(
          tr(`设定「${existing.title}」已存在`, `Lore entry "${existing.title}" already exists`),
          'info',
          {
            label: tr('查看词条', 'View'),
            onClick: () => setInspector({ kind: 'world', id: existing.id }),
          }
        );
        return;
      }
      const created = createWorldEntryEntity({
        title,
        category: tr('设定', 'Lore'),
        summary: contextSentence.trim(),
        tags: [tr('待完善', 'Needs detail')],
      });
      updateNovel((d) => mutateAddWorldEntry(d, created));
      notify(
        tr(`已静默存设定草稿「${title}」`, `Draft lore "${title}" saved`),
        'success',
        {
          label: tr('补详情', 'Edit'),
          onClick: () => setInspector({ kind: 'world', id: created.id }),
        }
      );
    },
    [notify, setInspector, tr, updateNovel]
  );

  const handleQuickCaptureForeshadowing = useCallback(
    (selectedText: string, contextSentence: string) => {
      const curData = repoRef.current?.data;
      const chap = activeChapter;
      if (!curData) return;
      const cleaned = selectedText
        .trim()
        .replace(/^[“”"'「」『』《》【】]+/, '')
        .replace(/[“”"'「」『』《》【】，。！？；：、,.!?;:]+$/, '')
        .trim();
      const titleBase = cleaned || selectedText.trim();
      if (!titleBase) return;
      const title = titleBase.length > 28 ? `${titleBase.slice(0, 28)}…` : titleBase;
      const anchorSceneId = chap?.sceneIds?.[0];
      const created = createForeshadowingEntity(curData, {
        title,
        summary: contextSentence.trim(),
        status: 'open',
        milestones: anchorSceneId
          ? [
              {
                id: makeId('fm'),
                sceneId: anchorSceneId,
                kind: 'plant',
                note: selectedText.trim().slice(0, 120),
              },
            ]
          : [],
      });
      updateNovel((d) => mutateAddForeshadowing(d, created));
      notify(
        tr(`已静默挂入待回收伏笔「${title}」`, `Open clue "${title}" saved`),
        'success',
        {
          label: tr('去伏笔页', 'Open Clues'),
          onClick: () => {
            focusViewItem('foreshadowing', created.id);
            openScenesView('foreshadowing');
          },
        }
      );
    },
    [activeChapter, focusViewItem, notify, openScenesView, tr, updateNovel]
  );

  // Quick 1-second state-change capture from prose selection bar
  const [stateCaptureDraft, setStateCaptureDraft] = useState<{
    targetKind: 'world' | 'character';
    entityId: string;
    category: string;
    detail: string;
    sceneId: string;
  } | null>(null);

  const handleQuickCaptureStateChange = useCallback(
    (selectedText: string, contextSentence: string) => {
      const curData = repoRef.current?.data;
      const chap = activeChapter;
      if (!curData || !chap) return;

      const selScan = scanManuscriptEntities(selectedText, curData);
      const ctxScan = scanManuscriptEntities(contextSentence, curData);

      let targetKind: 'world' | 'character' = 'world';
      let entityId = '';

      if (selScan.worldIds.length > 0) {
        targetKind = 'world';
        entityId = selScan.worldIds[0];
      } else if (selScan.characterIds.length > 0) {
        targetKind = 'character';
        entityId = selScan.characterIds[0];
      } else if (ctxScan.worldIds.length > 0) {
        targetKind = 'world';
        entityId = ctxScan.worldIds[0];
      } else if (ctxScan.characterIds.length > 0) {
        targetKind = 'character';
        entityId = ctxScan.characterIds[0];
      } else {
        const chapFirstWorld = chap.sceneIds
          .map((sid) => curData.plotCards.find((p) => p.id === sid))
          .flatMap((p) => p?.worldIds ?? [])
          .find((wid) => curData.worldEntries.some((w) => w.id === wid));
        if (chapFirstWorld) {
          targetKind = 'world';
          entityId = chapFirstWorld;
        } else if (curData.worldEntries.length > 0) {
          targetKind = 'world';
          entityId = curData.worldEntries[0].id;
        } else if (curData.characters.length > 0) {
          targetKind = 'character';
          entityId = curData.characters[0].id;
        }
      }

      const defaultSceneId =
        chap.sceneIds.length > 0
          ? chap.sceneIds[chap.sceneIds.length - 1]
          : '';

      setStateCaptureDraft({
        targetKind,
        entityId,
        category: tr('状态', 'Status'),
        detail: selectedText.trim(),
        sceneId: defaultSceneId,
      });
    },
    [activeChapter, tr]
  );

  const closeStateCaptureDraft = useCallback(() => {
    setStateCaptureDraft(null);
    requestAnimationFrame(() => editorRef.current?.focus());
  }, []);

  const commitStateCaptureDraft = useCallback(
    (createSceneIfMissing = false) => {
      const draft = stateCaptureDraft;
      const curData = repoRef.current?.data;
      const chap = activeChapter;
      if (!draft || !curData || !chap) return;
      const detail = draft.detail.trim();
      if (!detail || !draft.entityId) return;

      let targetSceneId = draft.sceneId;
      if (!targetSceneId) {
        if (!createSceneIfMissing) return;
        const createdPlot = createPlotCardEntity(curData, {
          title: chap.title.trim() || tr('本章情节', 'Chapter plot'),
          actId: chap.actId ?? '',
        });
        targetSceneId = createdPlot.id;
        updateNovel((d) =>
          mutateAddSceneToChapter(
            mutateAddPlotCard(d, createdPlot),
            createdPlot.id,
            chap.id
          )
        );
      }

      const cat = draft.category.trim() || tr('状态', 'Status');
      if (draft.targetKind === 'world') {
        addSceneWorldStateChange(targetSceneId, draft.entityId, cat, detail);
        const w = curData.worldEntries.find((e) => e.id === draft.entityId);
        notify(
          tr(
            `已记设定变动：「${w?.title || '设定'} · ${cat}」`,
            `Lore change saved: "${w?.title || 'Lore'} · ${cat}"`
          ),
          'success',
          {
            label: tr('查看情节', 'Open plot'),
            onClick: () => setInspector({ kind: 'plot', id: targetSceneId }),
          }
        );
      } else {
        addSceneStateChange(targetSceneId, draft.entityId, cat, detail);
        const ch = curData.characters.find((c) => c.id === draft.entityId);
        notify(
          tr(
            `已记角色变动：「${ch?.name || '角色'} · ${cat}」`,
            `Cast change saved: "${ch?.name || 'Cast'} · ${cat}"`
          ),
          'success',
          {
            label: tr('查看情节', 'Open plot'),
            onClick: () => setInspector({ kind: 'plot', id: targetSceneId }),
          }
        );
      }

      setStateCaptureDraft(null);
      requestAnimationFrame(() => editorRef.current?.focus());
    },
    [
      activeChapter,
      addSceneStateChange,
      addSceneWorldStateChange,
      notify,
      setInspector,
      stateCaptureDraft,
      tr,
      updateNovel,
    ]
  );

  const handleSearchPriorMentions = useCallback(
    (rawTerm: string) => {
      const term = rawTerm.trim();
      if (!term) return;
      const currentRepo = repoRef.current;
      if (!currentRepo || !activeChapter) return;
      if (canDockLeft) {
        updateSettings({ writingPrompterOpen: true });
      } else {
        setLeftDrawerOpen(true);
      }
      const seq = (priorSearchSeqRef.current += 1);
      setPriorSearch({ query: term, loading: true, results: [] });

      const otherChapters = [...(currentRepo.data.chapters ?? [])]
        .filter((c) => c.id !== activeChapter.id)
        .sort((a, b) => a.order - b.order);
      const curOrder = activeChapter.order;

      void (async () => {
        const loaded: Array<{ id: string; title: string; order: number; content: string }> = [];
        for (const ch of otherChapters) {
          let content = '';
          try {
            const path = resolveChapterPath(ch, currentRepo);
            if (path) {
              const snap = await bridgeRef.current.readManuscript(path);
              if (snap.exists && snap.content) {
                content = snap.content;
                chapterTextCacheRef.current.set(ch.id, { mtime: snap.mtime, content });
              }
            }
          } catch {
            const cached = chapterTextCacheRef.current.get(ch.id);
            if (cached) content = cached.content;
          }
          if (!content.trim() && ch.draft?.trim()) {
            content = ch.draft;
          }
          loaded.push({ id: ch.id, title: ch.title, order: ch.order, content });
        }
        if (priorSearchSeqRef.current !== seq) return;
        const results = searchPriorMentions(term, loaded, curOrder);
        setPriorSearch({ query: term, loading: false, results });
      })();
    },
    [activeChapter, canDockLeft, resolveChapterPath, updateSettings]
  );

  const handleClearPriorSearch = useCallback(() => {
    priorSearchSeqRef.current += 1;
    setPriorSearch(null);
  }, []);

  const handleUpdatePlotCardInPrompter = useCallback(
    (sceneId: string, patch: Partial<PlotCard>) => {
      updatePlotCard(sceneId, patch);
    },
    [updatePlotCard]
  );

  const handleAttachPlotToChapter = useCallback(
    (sceneId: string) => {
      if (!activeChapterId) return;
      addSceneToChapter(sceneId, activeChapterId);
      notify(tr('已挂入本章细纲', 'Attached plot to this chapter'), 'success');
    },
    [activeChapterId, addSceneToChapter, notify, tr]
  );

  const handleCreatePlotInChapter = useCallback(
    (title: string) => {
      const trimmed = title.trim();
      const chap = activeChapter;
      const curData = repoRef.current?.data;
      if (!trimmed || !chap || !curData) return;
      const actId = resolveChapterActId(chap, curData) ?? curData.acts[0]?.id ?? '';
      const created = createPlotCardEntity(curData, { title: trimmed, actId });
      updateNovel((d) => mutateAddSceneToChapter(mutateAddPlotCard(d, created), created.id, chap.id));
      notify(tr(`已新建并挂入情节「${trimmed}」`, `Created and attached "${trimmed}"`), 'success');
    },
    [activeChapter, notify, tr, updateNovel]
  );

  const handleCopyChapterBrief = useCallback(() => {
    const curData = repoRef.current?.data;
    if (!activeChapter || !curData) return;
    const text = formatChapterOutlineForWriting(activeChapter, curData);
    void navigator.clipboard
      .writeText(text)
      .then(() => {
        notify(
          tr(
            `已复制「${activeChapter.title}」写作简报，可直接交给写作/代笔参考`,
            `Copied handoff brief for "${activeChapter.title}"`
          ),
          'success'
        );
      })
      .catch(() => {
        notify(tr('复制失败，请检查剪贴板权限', 'Copy failed'), 'error');
      });
  }, [activeChapter, notify, tr]);

  // Derive real-time Git dirty state from in-memory body (zero disk IO during typing)
  const effectiveGitSnapshot = useMemo<ManuscriptRepoSnapshot | null>(() => {
    if (!gitSnapshot) return null;
    const isDirty = gitSnapshot.initialized && body !== gitSnapshot.headContent;
    return {
      ...gitSnapshot,
      isDirty,
      workingContent: body,
      branches: gitSnapshot.branches.map((b) =>
        b.isCurrent ? { ...b, hasDraft: isDirty } : b
      ),
    };
  }, [gitSnapshot, body]);

  // Apply manuscript body produced by single-chapter Git operations losslessly back to editor & .md file
  const applyBodyFromGit = useCallback(
    async (nextBody: string): Promise<void> => {
      clearSaveTimers();
      clearWordStatsTimer();
      const doc = docRef.current;
      const nextStats = analyzeManuscriptWords(nextBody);
      if (!doc) {
        setBody(nextBody);
        setWordStats(nextStats);
        return;
      }

      const oldWc = countManuscriptWords(doc.body);
      const newWc = nextStats.total;

      doc.body = nextBody;
      doc.dirty = true;
      doc.conflict = null;
      doc.deletedExternally = false;

      setBody(nextBody);
      setWordStats(nextStats);
      setConflictState(null);
      setDeletedExternally(false);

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

      setChapterStats((prev) => ({
        ...prev,
        [doc.chapterId]: {
          exists: prev[doc.chapterId]?.exists ?? doc.fileExistsOnDisk,
          mtime: prev[doc.chapterId]?.mtime ?? doc.syncedMtime,
          wordCount: newWc,
        },
      }));

      await flushNow({ forceOverwrite: true, explicitManual: true });
    },
    [clearSaveTimers, clearWordStatsTimer, flushNow, recomputeSessionNetWords, recordTypingForDoc]
  );

  const handleGitCommit = useCallback(
    async (message: string) => {
      if (!chapterGitRepoDir) return;
      setGitBusy(true);
      try {
        await flushNow();
        const currentBody = docRef.current?.body ?? body;
        const wc = countManuscriptWords(currentBody);
        const res = await manuscriptGitRef.current.commit(
          chapterGitRepoDir,
          message,
          currentBody,
          wc
        );
        setGitSnapshot(res.snapshot);
        if (res.skipped) {
          notify(
            tr(
              '当前正文与最新提交一致，无需重复提交',
              'Manuscript matches the latest commit; no new version needed'
            ),
            'info'
          );
        } else {
          notify(tr('已存为新版本', 'Committed as new version'), 'success');
        }
      } finally {
        setGitBusy(false);
      }
    },
    [body, chapterGitRepoDir, flushNow, notify, tr]
  );

  const handleGitCreateBranch = useCallback(
    async (branchName: string, fromRef?: string, commitCurrentFirst?: boolean) => {
      if (!chapterGitRepoDir) return;
      setGitBusy(true);
      try {
        await flushNow();
        const currentBody = docRef.current?.body ?? body;
        const wc = countManuscriptWords(currentBody);
        const snapshot = await manuscriptGitRef.current.createBranch(
          chapterGitRepoDir,
          branchName,
          fromRef,
          currentBody,
          {
            commitCurrentFirstMessage: commitCurrentFirst
              ? tr(
                  `创建分支「${branchName}」前自动提交`,
                  `Auto-commit before creating branch "${branchName}"`
                )
              : undefined,
            wordCount: wc,
          }
        );
        if (snapshot.workingContent !== currentBody) {
          await applyBodyFromGit(snapshot.workingContent);
        }
        setGitSnapshot(snapshot);
        notify(
          tr(
            `已创建并切换到单章分支「${branchName}」`,
            `Created and switched to branch "${branchName}"`
          ),
          'success'
        );
      } finally {
        setGitBusy(false);
      }
    },
    [applyBodyFromGit, body, chapterGitRepoDir, flushNow, notify, tr]
  );

  const handleGitCheckoutBranch = useCallback(
    async (branchName: string) => {
      if (!chapterGitRepoDir) return;
      setGitBusy(true);
      try {
        await flushNow();
        const currentBody = docRef.current?.body ?? body;
        const snapshot = await manuscriptGitRef.current.checkoutBranch(
          chapterGitRepoDir,
          branchName,
          currentBody
        );
        await applyBodyFromGit(snapshot.workingContent);
        setGitSnapshot(snapshot);
        const displayName = branchName === 'main' ? tr('主稿', 'Main') : branchName;
        notify(
          tr(
            `已切换到单章分支「${displayName}」`,
            `Switched to chapter branch "${displayName}"`
          ),
          'success'
        );
      } finally {
        setGitBusy(false);
      }
    },
    [applyBodyFromGit, body, chapterGitRepoDir, flushNow, notify, tr]
  );

  const handleGitDeleteBranch = useCallback(
    async (branchName: string) => {
      if (!chapterGitRepoDir) return;
      setGitBusy(true);
      try {
        const currentBody = docRef.current?.body ?? body;
        const snapshot = await manuscriptGitRef.current.deleteBranch(
          chapterGitRepoDir,
          branchName,
          currentBody
        );
        setGitSnapshot(snapshot);
        notify(
          tr(`已删除单章分支「${branchName}」`, `Deleted chapter branch "${branchName}"`),
          'info'
        );
      } finally {
        setGitBusy(false);
      }
    },
    [body, chapterGitRepoDir, notify, tr]
  );

  const handleGitRenameBranch = useCallback(
    async (oldName: string, newName: string) => {
      if (!chapterGitRepoDir) return;
      setGitBusy(true);
      try {
        const currentBody = docRef.current?.body ?? body;
        const snapshot = await manuscriptGitRef.current.renameBranch(
          chapterGitRepoDir,
          oldName,
          newName,
          currentBody
        );
        setGitSnapshot(snapshot);
        notify(
          tr(
            `已将分支「${oldName}」重命名为「${newName}」`,
            `Renamed branch "${oldName}" to "${newName}"`
          ),
          'success'
        );
      } finally {
        setGitBusy(false);
      }
    },
    [body, chapterGitRepoDir, notify, tr]
  );

  const handleGitRestoreCommit = useCallback(
    async (ref: string) => {
      if (!chapterGitRepoDir) return;
      setGitBusy(true);
      try {
        await flushNow();
        const currentBody = docRef.current?.body ?? body;
        const wc = countManuscriptWords(currentBody);
        const res = await manuscriptGitRef.current.restoreCommitToWorking(
          chapterGitRepoDir,
          ref,
          currentBody,
          wc
        );
        await applyBodyFromGit(res.snapshot.workingContent);
        setGitSnapshot(res.snapshot);
        if (res.autoBackedUp) {
          notify(
            tr(
              '已恢复该版本，原未提交改动已自动存档备份',
              'Restored version; previous uncommitted edits were automatically backed up'
            ),
            'success'
          );
        } else {
          notify(tr('已恢复该版本正文', 'Restored version to working draft'), 'success');
        }
      } finally {
        setGitBusy(false);
      }
    },
    [applyBodyFromGit, body, chapterGitRepoDir, flushNow, notify, tr]
  );

  const handleGitCompareRef = useCallback((leftRef: string, rightRef?: string) => {
    setGitModalMode({
      kind: 'compare',
      leftRef,
      rightRef: rightRef ?? '__working__',
    });
  }, []);

  const handleGitMergeBranch = useCallback(
    async (sourceBranch: string) => {
      if (!chapterGitRepoDir) return;
      setGitBusy(true);
      try {
        await flushNow();
        const currentBody = docRef.current?.body ?? body;
        const mergePrep = await manuscriptGitRef.current.prepareMerge(
          chapterGitRepoDir,
          sourceBranch,
          currentBody
        );
        setGitModalMode({
          kind: 'merge',
          sourceBranch,
          mergePrep,
        });
      } finally {
        setGitBusy(false);
      }
    },
    [body, chapterGitRepoDir, flushNow]
  );

  const handleGitConfirmMerge = useCallback(
    async (sourceBranch: string, mergedContent: string, commitMessage: string) => {
      if (!chapterGitRepoDir) return;
      setGitBusy(true);
      try {
        const snapshot = await manuscriptGitRef.current.completeMerge(
          chapterGitRepoDir,
          sourceBranch,
          mergedContent,
          countManuscriptWords(mergedContent),
          commitMessage
        );
        await applyBodyFromGit(snapshot.workingContent);
        setGitSnapshot(snapshot);
        setGitModalMode(null);
        notify(
          tr(
            '分支合并完成并已存为新版本',
            'Branch merged and committed as new version'
          ),
          'success'
        );
      } finally {
        setGitBusy(false);
      }
    },
    [applyBodyFromGit, chapterGitRepoDir, notify, tr]
  );

  const handleReadGitRefContent = useCallback(
    async (ref: string): Promise<string> => {
      if (!chapterGitRepoDir) return '';
      return manuscriptGitRef.current.readRefContent(chapterGitRepoDir, ref);
    },
    [chapterGitRepoDir]
  );

  const handleGitInsertSnippet = useCallback(
    (text: string) => {
      editorRef.current?.insertAtCursor(text);
      notify(tr('已插入到当前光标处', 'Inserted at current cursor'), 'info');
    },
    [notify, tr]
  );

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

  const saveIndicator = (() => {
    switch (saveState) {
      case 'saving':
        return {
          label: tr('保存中…', 'Saving…'),
          color: 'var(--text-muted)',
          bg: 'var(--bg-subtle)',
          icon: <Loader2 className="w-3 h-3 animate-spin" />,
          compactIcon: <Loader2 className="w-3.5 h-3.5 animate-spin" />,
        };
      case 'unsaved':
        return {
          label: tr('未保存', 'Unsaved'),
          color: 'var(--accent-amber)',
          bg: 'var(--accent-amber-soft)',
          icon: <Save className="w-3 h-3" />,
          compactIcon: (
            <span
              className="w-2 h-2 rounded-full block"
              style={{ background: 'var(--accent-amber)' }}
            />
          ),
        };
      case 'conflict':
        return {
          label: tr('冲突', 'Conflict'),
          color: 'var(--accent-vermilion)',
          bg: 'var(--accent-vermilion-soft)',
          icon: <AlertTriangle className="w-3 h-3" />,
          compactIcon: <AlertTriangle className="w-3.5 h-3.5" />,
        };
      case 'error':
        return {
          label: tr('重试保存', 'Retry save'),
          color: 'var(--accent-vermilion)',
          bg: 'var(--accent-vermilion-soft)',
          icon: <AlertTriangle className="w-3 h-3" />,
          compactIcon: <AlertTriangle className="w-3.5 h-3.5" />,
        };
      default:
        return {
          label: tr('已保存', 'Saved'),
          color: 'var(--accent-sage)',
          bg: 'var(--accent-sage-soft)',
          icon: <Check className="w-3 h-3" />,
          compactIcon: <Check className="w-3.5 h-3.5" />,
        };
    }
  })();

  // Shared toolbar pieces used across single-row (>= 620px) and two-row (< 620px) layouts
  const toolbarLeftCluster = (
    <div className="flex items-center gap-1.5 min-w-0 flex-1">
      {!isCompactToolbar && (
        <div
          className="inline-flex items-center rounded-lg p-0.5 text-[11.5px] shrink-0"
          style={{
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-ink)',
          }}
        >
          <button
            type="button"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold cursor-default whitespace-nowrap"
            style={{
              background: 'var(--bg-elevated)',
              color: 'var(--text-ink)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <PenLine className="w-3 h-3" style={{ color: 'var(--accent-indigo)' }} />
            <span>{tr('正文', 'Write')}</span>
          </button>
          <button
            type="button"
            onClick={handleJumpToChaptersDocked}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium cursor-pointer transition hover:text-[var(--text-ink)] whitespace-nowrap"
            style={{ color: 'var(--text-muted)' }}
            title={tr('切换到章节编排（拖拽情节组章与调序）', 'Switch to chapter composer')}
          >
            <LayoutList className="w-3 h-3" />
            <span>{tr('编排', 'Compose')}</span>
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={handleToggleSidebar}
        className={`inline-flex items-center justify-center gap-1.5 ${
          isCompactToolbar ? 'p-1.5' : 'px-2.5 py-1.5'
        } rounded-lg text-xs font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] shrink-0 whitespace-nowrap`}
        style={{
          background: sidebarIsOpen ? 'var(--accent-indigo-soft)' : 'transparent',
          color: sidebarIsOpen ? 'var(--accent-indigo)' : 'var(--text-muted)',
        }}
        title={
          sidebarIsOpen
            ? tr('收起目录与作战台', 'Collapse chapters & prompter')
            : tr('展开目录与作战台', 'Open chapters & prompter')
        }
        aria-label={
          sidebarIsOpen
            ? tr('收起目录与作战台', 'Collapse chapters & prompter')
            : tr('展开目录与作战台', 'Open chapters & prompter')
        }
        aria-pressed={sidebarIsOpen}
      >
        {sidebarIsOpen ? (
          <PanelLeftClose className="w-4 h-4 shrink-0" />
        ) : (
          <PanelLeftOpen className="w-4 h-4 shrink-0" />
        )}
        {!isCompactToolbar && <span>{tr('作战台', 'Desk')}</span>}
      </button>

      {/* Lightweight chapter switcher capsule when unified left sidebar is not docked */}
      {!leftDocked && (
        <div
          className="inline-flex items-center rounded-lg border shrink-0 relative"
          style={{
            borderColor: 'var(--border-ink)',
            background: 'var(--bg-canvas)',
          }}
        >
          <button
            type="button"
            disabled={!prevChapter}
            onClick={() => {
              if (prevChapter) void handleSelectChapter(prevChapter.id);
            }}
            className="p-1.5 rounded-l-lg hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer disabled:cursor-default transition"
            style={{ color: 'var(--text-muted)' }}
            title={
              prevChapter
                ? tr(`上一章：${prevChapter.title}`, `Previous: ${prevChapter.title}`)
                : tr('已是第一章', 'First chapter')
            }
            aria-label={tr('上一章', 'Previous chapter')}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <button
            ref={chapterDropdownBtnRef}
            type="button"
            onClick={() => {
              setCopyMenuOpen(false);
              setAaMenuOpen(false);
              setSpeedDashboardOpen(false);
              setChapterDropdownOpen((v) => !v);
            }}
            className="px-1.5 py-1 text-xs font-mono-code inline-flex items-center gap-0.5 hover:bg-[var(--bg-hover)] cursor-pointer transition border-x whitespace-nowrap"
            style={{
              borderColor: 'var(--border-ink)',
              color: 'var(--text-muted)',
            }}
            title={tr('切换章节', 'Switch chapter')}
          >
            <span>
              {String(activeChapterIdx + 1).padStart(2, '0')}/{chapters.length}
            </span>
            <ChevronDown className="w-3 h-3" />
          </button>

          <button
            type="button"
            disabled={!nextChapter}
            onClick={() => {
              if (nextChapter) void handleSelectChapter(nextChapter.id);
            }}
            className="p-1.5 rounded-r-lg hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer disabled:cursor-default transition"
            style={{ color: 'var(--text-muted)' }}
            title={
              nextChapter
                ? tr(`下一章：${nextChapter.title}`, `Next: ${nextChapter.title}`)
                : tr('已是最后一章', 'Last chapter')
            }
            aria-label={tr('下一章', 'Next chapter')}
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          {chapterDropdownOpen && (
            <div
              ref={chapterDropdownRef}
              className="absolute left-0 top-full mt-1.5 w-72 max-w-[calc(100vw-24px)] max-h-80 flex flex-col overflow-hidden rounded-xl border z-40"
              style={{
                background: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                boxShadow: 'var(--shadow-float)',
              }}
            >
              {/* Act filter pills */}
              {sortedActs.length > 0 && (
                <div
                  className="shrink-0 p-1.5 border-b flex flex-wrap gap-1"
                  style={{ borderColor: 'var(--border-ink)' }}
                >
                  <button
                    type="button"
                    onClick={() => setDropdownActFilter('all')}
                    className="px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap"
                    style={
                      effectiveDropdownActFilter === 'all'
                        ? {
                            background: 'var(--accent-indigo-soft)',
                            color: 'var(--accent-indigo)',
                          }
                        : { color: 'var(--text-muted)' }
                    }
                  >
                    {tr('全部', 'All')} ({chapters.length})
                  </button>
                  {sortedActs.map((act) => {
                    const active = effectiveDropdownActFilter === act.id;
                    const count = actChapterCounts.get(act.id) ?? 0;
                    return (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => setDropdownActFilter(act.id)}
                        className="px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] max-w-[140px] truncate"
                        style={
                          active
                            ? {
                                background: 'var(--accent-indigo-soft)',
                                color: 'var(--accent-indigo)',
                              }
                            : { color: 'var(--text-muted)' }
                        }
                        title={`${act.name} (${count})`}
                      >
                        {act.name} ({count})
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setDropdownActFilter('unassigned')}
                    className="px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap"
                    style={
                      effectiveDropdownActFilter === 'unassigned'
                        ? {
                            background: 'var(--accent-indigo-soft)',
                            color: 'var(--accent-indigo)',
                          }
                        : { color: 'var(--text-muted)' }
                    }
                  >
                    {tr('未分卷', 'Unassigned')} ({unassignedChapterCount})
                  </button>
                </div>
              )}

              <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-0.5">
                {dropdownWindow.start > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setDropdownWindow((prev) => ({
                        start: Math.max(0, prev.start - DROPDOWN_CHAPTER_PAGE_SIZE),
                        end: prev.end,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg text-xs font-medium text-center cursor-pointer transition hover:bg-[var(--bg-hover)]"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    {tr(
                      `显示更早章节（上方还有 ${dropdownWindow.start} 章）`,
                      `Show earlier chapters (${dropdownWindow.start} above)`
                    )}
                  </button>
                )}
                {filteredDropdownChapters.length === 0 ? (
                  <div
                    className="px-3 py-5 text-center text-xs"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {tr('该筛选下暂无章节', 'No chapters in this act')}
                  </div>
                ) : (
                  filteredDropdownChapters
                    .slice(
                      dropdownWindow.start,
                      Math.min(filteredDropdownChapters.length, dropdownWindow.end)
                    )
                    .map((ch) => {
                      const idx = chapterIndexMap.get(ch.id) ?? 0;
                      const isCur = ch.id === activeChapterId;
                      const wc = isCur
                        ? currentWordCount
                        : (chapterStats[ch.id]?.wordCount ?? 0);
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => {
                            void handleSelectChapter(ch.id);
                          }}
                          className="w-full text-left px-2.5 py-2 rounded-lg text-sm flex items-start justify-between gap-2 cursor-pointer transition hover:bg-[var(--bg-hover)]"
                          style={{
                            background: isCur ? 'var(--accent-indigo-soft)' : undefined,
                            color: 'var(--text-ink)',
                          }}
                        >
                          <span className="font-serif-editorial font-medium leading-snug break-words flex-1 min-w-0">
                            <span
                              className="font-mono-code text-xs mr-1.5"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            {ch.title || tr('未命名章节', 'Untitled chapter')}
                          </span>
                          {wc > 0 && (
                            <span
                              className="font-mono-code text-xs shrink-0 mt-0.5"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {wc.toLocaleString()}
                            </span>
                          )}
                        </button>
                      );
                    })
                )}
                {dropdownWindow.end < filteredDropdownChapters.length && (
                  <button
                    type="button"
                    onClick={() =>
                      setDropdownWindow((prev) => ({
                        start: prev.start,
                        end: Math.min(
                          filteredDropdownChapters.length,
                          prev.end + DROPDOWN_CHAPTER_PAGE_SIZE
                        ),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg text-xs font-medium text-center cursor-pointer transition hover:bg-[var(--bg-hover)]"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    {tr(
                      `显示更多章节（剩余 ${filteredDropdownChapters.length - dropdownWindow.end} 章）`,
                      `Show more chapters (${filteredDropdownChapters.length - dropdownWindow.end} remaining)`
                    )}
                  </button>
                )}
              </div>

              <div
                className="shrink-0 p-1.5 border-t"
                style={{ borderColor: 'var(--border-ink)' }}
              >
                <button
                  type="button"
                  onClick={() => {
                    void handleAddChapter();
                  }}
                  className="w-full px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition hover:bg-[var(--bg-hover)]"
                  style={{ color: 'var(--accent-indigo)' }}
                >
                  <Plus className="w-4 h-4" />
                  {tr('新建章节', 'New chapter')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Inline editable Chapter Title only when left sidebar is NOT docked (left sidebar header owns title & rename when docked) */}
      {!leftDocked && (
        <div className="flex-1 min-w-0 max-w-[340px] overflow-hidden">
          <input
            type="text"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={() => {
              void handleCommitHeaderTitle();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                titleInputCancelledRef.current = true;
                setTitleDraft(activeChapter.title ?? '');
                e.currentTarget.blur();
              }
            }}
            placeholder={tr('输入章节标题…', 'Chapter title…')}
            className="w-full min-w-0 bg-transparent border border-transparent hover:border-[var(--border-ink)] focus:border-[var(--accent-indigo)] rounded-lg px-2 py-1 font-serif-editorial font-semibold text-sm outline-none transition truncate"
            style={{ color: 'var(--text-ink)' }}
            title={
              activePathDisplay
                ? tr(`关联路径：${activePathDisplay}`, `Path: ${activePathDisplay}`)
                : titleDraft || undefined
            }
          />
        </div>
      )}

      {/* Multi-branch shared capsule + Copy-on-Fork button (only inline when pane >= 1120px) */}
      {sharedBranches.length > 0 && showSharedBranchInline && (
        <div
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] shrink-0 border overflow-hidden"
          style={{
            background: 'var(--accent-amber-soft)',
            borderColor: 'color-mix(in srgb, var(--accent-amber) 30%, transparent)',
            color: 'var(--accent-amber)',
          }}
        >
          <GitFork className="w-3 h-3 shrink-0" />
          <span className="truncate max-w-[140px]">
            {tr(
              `共享正文（${sharedBranches
                .map((b) => formatBranchDisplayName(b, locale))
                .join('、')}）`,
              `Shared (${sharedBranches
                .map((b) => formatBranchDisplayName(b, locale))
                .join(', ')})`
            )}
          </span>
          <button
            type="button"
            disabled={forkingBranchDraft}
            onClick={() => {
              void handleForkBranchManuscript();
            }}
            className="px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold cursor-pointer transition hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
            style={{
              background: 'var(--accent-amber)',
              color: '#ffffff',
            }}
          >
            {forkingBranchDraft
              ? tr('派生中…', 'Forking…')
              : tr('为当前分支派生独立稿', 'Fork for branch')}
          </button>
        </div>
      )}
    </div>
  );

  const toolbarSaveButton = (
    <button
      type="button"
      onClick={() => {
        void handleManualSave();
      }}
      className={`inline-flex items-center justify-center gap-1 ${
        saveState === 'saved' || isCompactToolbar ? 'w-7 h-7 p-0' : 'px-2 py-1'
      } rounded-lg text-[11px] font-medium cursor-pointer transition shrink-0 whitespace-nowrap ${
        saveState === 'saved' ? 'hover:bg-[var(--bg-hover)]' : 'hover:opacity-90'
      }`}
      style={
        saveState === 'saved'
          ? {
              background: 'transparent',
              color: 'var(--text-faint)',
            }
          : {
              background: saveIndicator.bg,
              color: saveIndicator.color,
            }
      }
      title={`${saveIndicator.label} · ${tr('点击立即保存 (Ctrl+S)', 'Click to save now (Ctrl+S)')}`}
      aria-label={`${saveIndicator.label} · ${tr('立即保存正文', 'Save manuscript now')}`}
    >
      {saveState === 'saved' || isCompactToolbar
        ? saveIndicator.compactIcon
        : saveIndicator.icon}
      {saveState !== 'saved' && !isCompactToolbar && <span>{saveIndicator.label}</span>}
    </button>
  );

  const toolbarEditPreviewToggle = (
    <div
      role="group"
      aria-label={tr('编辑与阅读预览切换', 'Edit and reading preview mode')}
      className="inline-flex items-center p-0.5 rounded-lg border shrink-0"
      style={{
        background: 'var(--bg-subtle)',
        borderColor: 'var(--border-ink)',
      }}
    >
      <button
        type="button"
        onClick={() => handleChangeSurfaceMode('edit')}
        aria-pressed={surfaceMode === 'edit'}
        title={tr('编辑模式', 'Edit mode')}
        className={`inline-flex items-center gap-1 ${
          isCompactToolbar ? 'px-1.5' : 'px-2'
        } py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap`}
        style={
          surfaceMode === 'edit'
            ? {
                background: 'var(--bg-surface)',
                color: 'var(--accent-indigo)',
                boxShadow: 'var(--shadow-card)',
              }
            : { color: 'var(--text-muted)' }
        }
      >
        <PencilLine className="w-3 h-3 shrink-0" />
        <span>{tr('编辑', 'Edit')}</span>
      </button>
      <button
        type="button"
        onClick={() => handleChangeSurfaceMode('preview')}
        aria-pressed={surfaceMode === 'preview'}
        title={tr('阅读排版预览（不丢失编辑进度）', 'Reading layout preview (preserves cursor & scroll)')}
        className={`inline-flex items-center gap-1 ${
          isCompactToolbar ? 'px-1.5' : 'px-2'
        } py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap`}
        style={
          surfaceMode === 'preview'
            ? {
                background: 'var(--bg-surface)',
                color: 'var(--accent-indigo)',
                boxShadow: 'var(--shadow-card)',
              }
            : { color: 'var(--text-muted)' }
        }
      >
        <Eye className="w-3 h-3 shrink-0" />
        <span>{tr('预览', 'Preview')}</span>
      </button>
    </div>
  );

  const toolbarActionButtons = (
    <div className="flex items-center gap-1 shrink-0">
      {/* In-chapter Find & Replace toggle */}
      <button
        type="button"
        onClick={handleToggleFindBar}
        className="p-1.5 rounded-lg cursor-pointer transition hover:bg-[var(--bg-hover)] shrink-0"
        style={{
          background: findOpen ? 'var(--accent-indigo-soft)' : undefined,
          color: findOpen ? 'var(--accent-indigo)' : 'var(--text-muted)',
        }}
        title={tr('查找与替换 (Ctrl+F)', 'Find & replace (Ctrl+F)')}
        aria-label={tr('查找与替换 (Ctrl+F)', 'Find & replace (Ctrl+F)')}
        aria-pressed={findOpen}
      >
        <Search className="w-3.5 h-3.5" />
      </button>

      {/* One-click Web-Novel Plain-Text Copy split button + format popover */}
      <div className="relative inline-flex items-center shrink-0">
        <div
          className="inline-flex items-center rounded-lg border overflow-hidden"
          style={{
            borderColor: copyMenuOpen
              ? 'color-mix(in srgb, var(--accent-indigo) 38%, transparent)'
              : 'var(--border-ink)',
            background: copyMenuOpen ? 'var(--accent-indigo-soft)' : 'transparent',
          }}
        >
          <button
            type="button"
            onClick={() => {
              void handleCopyForWebNovel();
            }}
            className={`inline-flex items-center gap-1 ${
              isCompactToolbar ? 'px-1.5 py-1' : 'px-2 py-1'
            } text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap`}
            style={{
              color: copyMenuOpen ? 'var(--accent-indigo)' : 'var(--text-muted)',
            }}
            title={tr(
              '网文复制：一键清洗 Markdown 并按网文格式复制全文到剪贴板',
              'Copy prose: clean Markdown and copy web-novel formatted plain text'
            )}
            aria-label={tr('网文复制', 'Copy prose')}
          >
            <Copy className="w-3.5 h-3.5 shrink-0" />
            {!isCompactToolbar && <span>{tr('网文复制', 'Copy prose')}</span>}
          </button>
          <button
            ref={copyMenuBtnRef}
            type="button"
            onClick={() => {
              setAaMenuOpen(false);
              setChapterDropdownOpen(false);
              setSpeedDashboardOpen(false);
              setCopyMenuOpen((v) => !v);
            }}
            className="px-1 py-1 border-l cursor-pointer transition hover:bg-[var(--bg-hover)]"
            style={{
              borderColor: 'var(--border-ink)',
              color: copyMenuOpen ? 'var(--accent-indigo)' : 'var(--text-faint)',
            }}
            title={tr('选择网文复制排版格式', 'Choose web-novel copy format')}
            aria-label={tr('选择网文复制排版格式', 'Choose web-novel copy format')}
            aria-expanded={copyMenuOpen}
          >
            <ChevronDown className="w-3 h-3" />
          </button>
        </div>

        {copyMenuOpen && (
          <WebNovelCopyPopover
            popoverRef={copyMenuRef}
            alignUltraCompactRight={!leftDocked && isUltraCompactToolbar}
            body={body}
            copyStyle={settings.webNovelCopyStyle}
            styleOptions={WEB_NOVEL_COPY_STYLE_OPTIONS}
            fixPunctuation={settings.webNovelFixPunctuation}
            preCopyCheck={settings.webNovelPreCopyCheck}
            sensitiveEntries={sensitiveEntries}
            onClose={() => setCopyMenuOpen(false)}
            onSelectStyle={(style) => updateSettings({ webNovelCopyStyle: style })}
            onToggleFixPunctuation={() => {
              const next = !settings.webNovelFixPunctuation;
              updateSettings({
                webNovelFixPunctuation: next,
                webNovelNormalizeQuotes: next,
              });
            }}
            onTogglePreCopyCheck={() =>
              updateSettings({ webNovelPreCopyCheck: !settings.webNovelPreCopyCheck })
            }
            onOpenSensitiveWords={() => {
              setCopyMenuOpen(false);
              setSensitiveModalOpen(true);
            }}
            onJumpToRange={handleJumpToProofreadRange}
            onApplyPunctuationToBody={handleApplyPunctuationToBody}
            onCopy={(opts) => {
              setCopyMenuOpen(false);
              void handleCopyForWebNovel(opts);
            }}
          />
        )}
      </div>

      {/* Single-chapter Git Versions button (quiet icon-only) */}
      <button
        type="button"
        onClick={() => setGitDrawerOpen((v) => !v)}
        className="relative inline-flex items-center justify-center gap-1 p-1.5 rounded-lg text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] shrink-0 whitespace-nowrap"
        style={{
          background: gitDrawerOpen ? 'var(--accent-indigo-soft)' : 'transparent',
          color: gitDrawerOpen
            ? 'var(--accent-indigo)'
            : effectiveGitSnapshot?.initialized
              ? 'var(--text-ink)'
              : 'var(--text-muted)',
          border: gitDrawerOpen
            ? '1px solid color-mix(in srgb, var(--accent-indigo) 30%, transparent)'
            : '1px solid transparent',
        }}
        title={
          effectiveGitSnapshot?.initialized
            ? tr(
                `本章版本库：${
                  effectiveGitSnapshot.currentBranch === 'main'
                    ? '主稿'
                    : effectiveGitSnapshot.currentBranch
                }（共 ${effectiveGitSnapshot.commits.length} 个版本${
                  effectiveGitSnapshot.isDirty ? ' · 有未提交改动' : ''
                }）`,
                `Chapter Git: ${
                  effectiveGitSnapshot.currentBranch === 'main'
                    ? 'Main'
                    : effectiveGitSnapshot.currentBranch
                } (${effectiveGitSnapshot.commits.length} commits${
                  effectiveGitSnapshot.isDirty ? ' · uncommitted edits' : ''
                })`
              )
            : tr('打开本章版本库与分支管理', 'Open chapter version control')
        }
        aria-label={tr('本章版本库与分支管理', 'Chapter version control')}
        aria-expanded={gitDrawerOpen}
      >
        <GitBranch className="w-3.5 h-3.5 shrink-0" />
        {effectiveGitSnapshot?.initialized && effectiveGitSnapshot.commits.length > 0 && (
          <span
            className="text-[10px] font-mono-code leading-none"
            style={{ color: gitDrawerOpen ? 'var(--accent-indigo)' : 'var(--text-faint)' }}
          >
            {effectiveGitSnapshot.commits.length}
          </span>
        )}
        {effectiveGitSnapshot?.isDirty && (
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ background: 'var(--accent-amber)' }}
            aria-label={tr('有未提交改动', 'Uncommitted edits')}
          />
        )}
      </button>

      {/* Aa Typography Popover */}
      <div className="relative shrink-0">
        <button
          ref={aaButtonRef}
          type="button"
          onClick={() => {
            setCopyMenuOpen(false);
            setChapterDropdownOpen(false);
            setSpeedDashboardOpen(false);
            setAaMenuOpen((v) => !v);
          }}
          className="px-2 py-1 rounded-lg text-xs font-serif-editorial font-semibold cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap"
          style={{
            background: aaMenuOpen ? 'var(--accent-indigo-soft)' : undefined,
            color: aaMenuOpen ? 'var(--accent-indigo)' : 'var(--text-muted)',
          }}
          title={tr('排版与写作偏好', 'Typography & writing preferences')}
          aria-expanded={aaMenuOpen}
        >
          Aa
        </button>

        {aaMenuOpen && (
          <WritingTypographyPopover
            ref={aaMenuRef}
            fontSize={settings.editorFontSize}
            prompterFontSize={settings.writingPrompterFontSize}
            lineHeight={settings.editorLineHeight}
            maxWidth={settings.writingMaxWidth}
            typewriterMode={settings.writingTypewriterMode}
            autoIndent={settings.writingAutoIndent}
            showStatusBar={settings.writingShowStatusBar}
            showEntityUnderlines={settings.writingHighlightEntities}
            onChange={updateSettings}
            onChangePrompterFontSize={(size) =>
              updateSettings({ writingPrompterFontSize: size })
            }
            onToggleShowStatusBar={(v) =>
              updateSettings({ writingShowStatusBar: v })
            }
            onToggleEntityUnderlines={(v) =>
              updateSettings({ writingHighlightEntities: v })
            }
            onClose={() => setAaMenuOpen(false)}
            tr={tr}
          />
        )}
      </div>

      {/* Obsidian native open OR Web download .md (icon-only) */}
      {bridge.openInNativePane ? (
        <button
          type="button"
          onClick={() => {
            void handleOpenInNativePane();
          }}
          className="inline-flex items-center justify-center p-1.5 rounded-lg text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] shrink-0 whitespace-nowrap"
          style={{ color: 'var(--text-muted)' }}
          title={tr('原生打开：在 Obsidian 原生分屏中打开该 Markdown 文件', 'Open in native Obsidian pane')}
          aria-label={tr('原生打开', 'Open native')}
        >
          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
        </button>
      ) : (
        <button
          type="button"
          onClick={handleDownloadMarkdown}
          className="inline-flex items-center justify-center p-1.5 rounded-lg text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] shrink-0 whitespace-nowrap"
          style={{ color: 'var(--text-muted)' }}
          title={tr('下载 .md：导出本章正文为 Markdown 文件', 'Download chapter as .md')}
          aria-label={tr('下载 .md', 'Download .md')}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
        </button>
      )}

      {/* Zen mode button */}
      <button
        type="button"
        onClick={() => {
          setLeftDrawerOpen(false);
          setCopyMenuOpen(false);
          setAaMenuOpen(false);
          setChapterDropdownOpen(false);
          setGitDrawerOpen(false);
          setSpeedDashboardOpen(false);
          setZenMode(true);
        }}
        className="p-1.5 rounded-lg cursor-pointer transition hover:bg-[var(--bg-hover)] shrink-0"
        style={{ color: 'var(--text-muted)' }}
        title={tr('禅模式：隐藏侧栏专注写作', 'Zen Mode')}
        aria-label={tr('禅模式', 'Zen Mode')}
      >
        <Maximize2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );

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
        {zenMode ? (
          <header
            className="h-10 px-4 border-b flex items-center justify-between gap-2 shrink-0 select-none relative z-20"
            style={{
              borderColor: 'var(--border-ink)',
              background: 'var(--bg-surface)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
              <div
                className="inline-flex items-center rounded-md border shrink-0"
                style={{
                  borderColor: 'var(--border-ink)',
                  background: 'var(--bg-canvas)',
                }}
              >
                <button
                  type="button"
                  disabled={!prevChapter}
                  onClick={() => {
                    if (prevChapter) void handleSelectChapter(prevChapter.id);
                  }}
                  className="p-1 rounded-l-md hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer disabled:cursor-default transition"
                  style={{ color: 'var(--text-muted)' }}
                  title={
                    prevChapter
                      ? tr(`上一章：${prevChapter.title}`, `Previous: ${prevChapter.title}`)
                      : tr('已是第一章', 'First chapter')
                  }
                  aria-label={tr('上一章', 'Previous chapter')}
                >
                  <ChevronLeft className="w-3 h-3" />
                </button>
                <span
                  className="px-1.5 text-[11px] font-mono-code border-x whitespace-nowrap"
                  style={{
                    borderColor: 'var(--border-ink)',
                    color: 'var(--text-faint)',
                  }}
                >
                  {String(activeChapterIdx + 1).padStart(2, '0')}/{chapters.length}
                </span>
                <button
                  type="button"
                  disabled={!nextChapter}
                  onClick={() => {
                    if (nextChapter) void handleSelectChapter(nextChapter.id);
                  }}
                  className="p-1 rounded-r-md hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer disabled:cursor-default transition"
                  style={{ color: 'var(--text-muted)' }}
                  title={
                    nextChapter
                      ? tr(`下一章：${nextChapter.title}`, `Next: ${nextChapter.title}`)
                      : tr('已是最后一章', 'Last chapter')
                  }
                  aria-label={tr('下一章', 'Next chapter')}
                >
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>
              <span
                className="font-serif-editorial text-xs font-medium truncate"
                style={{ color: 'var(--text-muted)' }}
              >
                {activeChapter.title || tr('未命名章节', 'Untitled chapter')}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 text-[11px]">
              {!settings.writingShowStatusBar && (
                <span
                  className="font-mono-code cursor-help whitespace-nowrap"
                  style={{ color: 'var(--text-muted)' }}
                  title={wordCountTooltip}
                >
                  {targetWords > 0
                    ? `${currentWordCount.toLocaleString()} / ${targetWords.toLocaleString()} ${tr('字', 'chars')}`
                    : `${currentWordCount.toLocaleString()} ${tr('字', 'chars')}`}
                </span>
              )}

              <button
                type="button"
                onClick={() => {
                  void handleManualSave();
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition hover:opacity-90 whitespace-nowrap"
                style={{
                  background: saveIndicator.bg,
                  color: saveIndicator.color,
                }}
                title={`${saveIndicator.label} · ${tr('立即保存正文 (Ctrl+S)', 'Save manuscript now (Ctrl+S)')}`}
              >
                {editorPaneWidth < 480 ? saveIndicator.compactIcon : saveIndicator.icon}
                {editorPaneWidth >= 480 && <span>{saveIndicator.label}</span>}
              </button>

              <button
                type="button"
                onClick={() => setZenMode(false)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap"
                style={{
                  color: 'var(--text-ink)',
                  border: '1px solid var(--border-ink)',
                }}
                title={tr('退出禅模式 (Esc)', 'Exit Zen Mode (Esc)')}
              >
                <Minimize2 className="w-3 h-3 shrink-0" />
                {editorPaneWidth >= 460 && <span>{tr('退出禅模式', 'Exit Zen')}</span>}
              </button>
            </div>
          </header>
        ) : isTwoRowToolbar ? (
          <header
            className="px-2.5 py-1.5 min-h-12 border-b flex flex-wrap items-center gap-x-2 gap-y-1.5 shrink-0 relative z-20"
            style={{
              borderColor: 'var(--border-ink)',
              background: 'var(--bg-surface)',
            }}
          >
            {/* Row 1: [Sidebar toggle] Chapter title (flex-1 min-w-0 truncate) + [Save state] */}
            <div className="w-full flex items-center justify-between gap-1.5 min-w-0">
              {toolbarLeftCluster}
              {toolbarSaveButton}
            </div>

            {/* Row 2: Compact tool buttons */}
            <div className="w-full flex items-center justify-between gap-1.5 min-w-0 flex-wrap">
              {toolbarEditPreviewToggle}
              {toolbarActionButtons}
            </div>
          </header>
        ) : (
          <header
            className={`h-12 ${
              isCompactToolbar ? 'px-2.5 gap-1.5' : 'px-3 gap-2'
            } border-b flex items-center justify-between shrink-0 relative z-20`}
            style={{
              borderColor: 'var(--border-ink)',
              background: 'var(--bg-surface)',
            }}
          >
            {toolbarLeftCluster}

            <div
              className={`flex items-center ${
                editorPaneWidth < 1040 ? 'gap-1' : 'gap-1.5'
              } shrink-0 min-w-0`}
            >
              {toolbarSaveButton}
              {toolbarEditPreviewToggle}
              {toolbarActionButtons}
            </div>
          </header>
        )}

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

        {/* Dedicated Multi-branch Shared Banner (shown whenever pane < 1120px so header never crowds) */}
        {!zenMode && sharedBranches.length > 0 && !showSharedBranchInline && (
          <div
            className="px-3 py-1.5 border-b flex items-center justify-between gap-2 text-[11px] shrink-0"
            style={{
              background: 'var(--accent-amber-soft)',
              borderColor: 'color-mix(in srgb, var(--accent-amber) 30%, transparent)',
              color: 'var(--accent-amber)',
            }}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
              <GitFork className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {tr(
                  `共享正文（${sharedBranches
                    .map((b) => formatBranchDisplayName(b, locale))
                    .join('、')}）`,
                  `Shared (${sharedBranches
                    .map((b) => formatBranchDisplayName(b, locale))
                    .join(', ')})`
                )}
              </span>
            </span>
            <button
              type="button"
              disabled={forkingBranchDraft}
              onClick={() => {
                void handleForkBranchManuscript();
              }}
              className="px-2 py-0.5 rounded-md text-[10.5px] font-semibold shrink-0 cursor-pointer whitespace-nowrap"
              style={{ background: 'var(--accent-amber)', color: '#ffffff' }}
            >
              {forkingBranchDraft
                ? tr('派生中…', 'Forking…')
                : tr('派生独立稿', 'Fork draft')}
            </button>
          </div>
        )}

        {/* Web Preview Mode Dismissible Notice */}
        {!zenMode && !bridge.isPersistentVault && !webNoticeDismissed && (
          <div
            className="px-4 py-1.5 border-b flex items-center justify-between gap-2 text-[11px] shrink-0"
            style={{
              background: 'var(--bg-canvas)',
              borderColor: 'var(--border-ink)',
              color: 'var(--text-muted)',
            }}
          >
            <span className="truncate">
              {tr(
                '当前为浏览器预览模式，正文保存在本地 IndexedDB；建议随时点击「下载 .md」备份，在 Obsidian 中使用时将直接读写 Vault 文件。',
                'Browser preview mode: manuscripts are stored in IndexedDB. Download .md anytime; Obsidian saves directly to your Vault.'
              )}
            </span>
            <button
              type="button"
              onClick={() => setWebNoticeDismissed(true)}
              className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
              aria-label={tr('关闭提示', 'Dismiss notice')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* CAS External Conflict Protection Banner */}
        {conflictState && (
          <div
            role="alert"
            className="px-4 py-3 border-b space-y-2 shrink-0"
            style={{
              background: 'var(--accent-vermilion-soft)',
              borderColor: 'color-mix(in srgb, var(--accent-vermilion) 32%, transparent)',
            }}
          >
            <div className="flex items-start gap-2 text-xs">
              <AlertTriangle
                className="w-4 h-4 shrink-0 mt-0.5"
                style={{ color: 'var(--accent-vermilion)' }}
              />
              <div className="space-y-0.5 min-w-0">
                <div
                  className="font-semibold"
                  style={{ color: 'var(--accent-vermilion)' }}
                >
                  {tr(
                    '检测到正文文件在外部被修改，已暂停自动保存以防静默覆盖',
                    'External file modification detected — auto-save paused to prevent data loss'
                  )}
                </div>
                <p
                  className="text-[11px] leading-relaxed"
                  style={{ color: 'var(--text-ink)' }}
                >
                  {tr(
                    '以下任意选择都会先为您完整留存另一版本副本，绝不丢失任何字句：',
                    'Both resolution actions automatically save a backup copy of the other version so nothing is lost:'
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pl-6">
              <button
                type="button"
                disabled={resolvingConflict}
                onClick={() => {
                  void handleConflictKeepLocal();
                }}
                className="px-3 py-1.5 rounded-lg text-[11.5px] font-medium text-white cursor-pointer transition hover:opacity-90 disabled:opacity-50"
                style={{ background: 'var(--accent-indigo)' }}
              >
                {tr(
                  '保留当前稿（外部版另存冲突副本）',
                  'Keep local draft (save external copy)'
                )}
              </button>

              <button
                type="button"
                disabled={resolvingConflict}
                onClick={() => {
                  void handleConflictUseExternal();
                }}
                className="px-3 py-1.5 rounded-lg text-[11.5px] font-medium cursor-pointer transition border hover:bg-[var(--bg-hover)] disabled:opacity-50"
                style={{
                  background: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-ink)',
                }}
              >
                {tr(
                  '采用外部最新版（当前稿另存备份）',
                  'Use external version (backup local draft)'
                )}
              </button>

              {bridge.openInNativePane && (
                <button
                  type="button"
                  onClick={() => {
                    void handleOpenExternalFile();
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11.5px] font-medium cursor-pointer transition border hover:bg-[var(--bg-hover)]"
                  style={{
                    background: 'var(--bg-surface)',
                    borderColor: 'var(--border-ink)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  {tr('在 Obsidian 原生分屏打开外部文件', 'Open external file in Obsidian')}
                </button>
              )}
            </div>
          </div>
        )}

        {/* External File Deleted Protection Banner */}
        {deletedExternally && !conflictState && (
          <div
            role="alert"
            className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs shrink-0"
            style={{
              background: 'var(--accent-amber-soft)',
              borderColor: 'color-mix(in srgb, var(--accent-amber) 32%, transparent)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Trash2
                className="w-4 h-4 shrink-0"
                style={{ color: 'var(--accent-amber)' }}
              />
              <span className="leading-relaxed" style={{ color: 'var(--text-ink)' }}>
                {tr(
                  '该章节的正文文件已在外部被删除，编辑器已完整保留当前全部文字。',
                  'The manuscript file was deleted externally. All your text is preserved in memory.'
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                void handleResaveDeletedFile();
              }}
              className="px-3 py-1.5 rounded-lg text-[11.5px] font-medium text-white cursor-pointer transition hover:opacity-90 shrink-0"
              style={{ background: 'var(--accent-indigo)' }}
            >
              {tr('重新保存到 Vault', 'Re-save to Vault')}
            </button>
          </div>
        )}

        {/* Legacy Chapter.draft One-Click Import Banner */}
        {showDraftImportBanner && !conflictState && !deletedExternally && (
          <div
            className="px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-xs shrink-0"
            style={{
              background: 'var(--accent-indigo-soft)',
              borderColor: 'color-mix(in srgb, var(--accent-indigo) 22%, transparent)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: 'var(--accent-indigo)' }}
              />
              <span className="truncate" style={{ color: 'var(--text-ink)' }}>
                {tr(
                  `本章细纲台已有摘录片段（${draftExcerptWords.toLocaleString()} 字），可一键导入为正文初稿`,
                  `This chapter has outline excerpts (${draftExcerptWords.toLocaleString()} chars) ready to import as your draft`
                )}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  void handleImportDraftExcerpt();
                }}
                className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-white cursor-pointer transition hover:opacity-90"
                style={{ background: 'var(--accent-indigo)' }}
              >
                {tr('导入为初稿', 'Import as draft')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDismissedDraftImportIds((prev) => {
                    const next = new Set(prev);
                    next.add(activeChapter.id);
                    return next;
                  });
                }}
                className="p-1 rounded-md hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
                aria-label={tr('暂不导入', 'Dismiss')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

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
      {stateCaptureDraft && (() => {
        const chapterScenes = activeChapter.sceneIds
          .map((sid) => data.plotCards.find((p) => p.id === sid))
          .filter((p): p is NonNullable<typeof p> => Boolean(p));
        const quickCats =
          stateCaptureDraft.targetKind === 'world'
            ? locale === 'en'
              ? ['Status', 'Owner', 'Ability', 'Faction', 'Rule', 'Damaged']
              : ['状态', '归属', '能力', '势力格局', '规则揭露', '损毁']
            : locale === 'en'
              ? ['Realm', 'Item', 'Injury', 'Bond', 'Secret']
              : ['境界', '持有物', '伤势', '关系', '秘密'];

        const orderedWorlds = [
          ...data.worldEntries.filter((w) => priorityWorldIds.has(w.id)),
          ...data.worldEntries.filter((w) => !priorityWorldIds.has(w.id)),
        ];
        const orderedChars = [
          ...data.characters.filter((c) => priorityCharacterIds.has(c.id)),
          ...data.characters.filter((c) => !priorityCharacterIds.has(c.id)),
        ];

        const hasScene = Boolean(stateCaptureDraft.sceneId);
        const canSubmit =
          Boolean(stateCaptureDraft.detail.trim()) &&
          Boolean(stateCaptureDraft.entityId);

        return (
          <div
            className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/30 backdrop-blur-[1px]"
            onClick={closeStateCaptureDraft}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={tr('快速记入状态变动', 'Quick log state change')}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  closeStateCaptureDraft();
                }
              }}
              className="paper-elevated w-full max-w-md rounded-2xl border overflow-hidden"
              style={{ borderColor: 'var(--border-strong)' }}
            >
              <div
                className="px-4 py-2.5 border-b flex items-center justify-between gap-2"
                style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <Activity className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
                  <span>{tr('1 秒记状态变动', 'Quick state change')}</span>
                </div>
                <div
                  className="inline-flex rounded-lg p-0.5 text-[11px]"
                  style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      const nextEntity =
                        orderedWorlds[0]?.id ?? '';
                      setStateCaptureDraft((prev) =>
                        prev
                          ? { ...prev, targetKind: 'world', entityId: nextEntity }
                          : null
                      );
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium cursor-pointer transition"
                    style={
                      stateCaptureDraft.targetKind === 'world'
                        ? {
                            background: 'var(--bg-elevated)',
                            color: 'var(--accent-amber)',
                            boxShadow: 'var(--shadow-card)',
                          }
                        : { color: 'var(--text-muted)' }
                    }
                  >
                    <BookOpen className="w-3 h-3" />
                    {tr('设定词条', 'Lore')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextEntity =
                        orderedChars[0]?.id ?? '';
                      setStateCaptureDraft((prev) =>
                        prev
                          ? { ...prev, targetKind: 'character', entityId: nextEntity }
                          : null
                      );
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium cursor-pointer transition"
                    style={
                      stateCaptureDraft.targetKind === 'character'
                        ? {
                            background: 'var(--bg-elevated)',
                            color: 'var(--accent-indigo)',
                            boxShadow: 'var(--shadow-card)',
                          }
                        : { color: 'var(--text-muted)' }
                    }
                  >
                    <Users className="w-3 h-3" />
                    {tr('人物', 'Cast')}
                  </button>
                </div>
              </div>

              <div className="p-4 space-y-2.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <select
                    value={stateCaptureDraft.entityId}
                    onChange={(e) =>
                      setStateCaptureDraft((prev) =>
                        prev ? { ...prev, entityId: e.target.value } : null
                      )
                    }
                    className="sm:col-span-7 px-2.5 py-1.5 rounded-lg outline-none"
                    style={{
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-input)',
                      color: 'var(--text-ink)',
                    }}
                  >
                    {stateCaptureDraft.targetKind === 'world' ? (
                      orderedWorlds.length === 0 ? (
                        <option value="">{tr('暂无设定词条', 'No lore entries')}</option>
                      ) : (
                        orderedWorlds.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.category ? `${w.title}（${w.category}）` : w.title}
                          </option>
                        ))
                      )
                    ) : orderedChars.length === 0 ? (
                      <option value="">{tr('暂无人物', 'No characters')}</option>
                    ) : (
                      orderedChars.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))
                    )}
                  </select>
                  <input
                    value={stateCaptureDraft.category}
                    onChange={(e) =>
                      setStateCaptureDraft((prev) =>
                        prev ? { ...prev, category: e.target.value } : null
                      )
                    }
                    placeholder={tr('类别（如 状态）', 'Category')}
                    className="sm:col-span-5 px-2.5 py-1.5 rounded-lg outline-none"
                    style={{
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-input)',
                      color: 'var(--text-ink)',
                    }}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {quickCats.map((cat) => {
                    const active = stateCaptureDraft.category === cat;
                    const isWorld = stateCaptureDraft.targetKind === 'world';
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() =>
                          setStateCaptureDraft((prev) =>
                            prev ? { ...prev, category: cat } : null
                          )
                        }
                        className="px-2 py-0.5 rounded-md text-[10.5px] cursor-pointer transition"
                        style={
                          active
                            ? {
                                background: isWorld
                                  ? 'var(--accent-amber-soft)'
                                  : 'var(--accent-indigo-soft)',
                                color: isWorld
                                  ? 'var(--accent-amber)'
                                  : 'var(--accent-indigo)',
                                fontWeight: 600,
                              }
                            : {
                                background: 'var(--bg-subtle)',
                                color: 'var(--text-muted)',
                              }
                        }
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>

                <input
                  autoFocus
                  value={stateCaptureDraft.detail}
                  onChange={(e) =>
                    setStateCaptureDraft((prev) =>
                      prev ? { ...prev, detail: e.target.value } : null
                    )
                  }
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === 'Enter' && canSubmit) {
                      e.preventDefault();
                      commitStateCaptureDraft(!hasScene);
                    }
                  }}
                  placeholder={tr('简述这一刻发生了什么变化…', 'Describe what changed…')}
                  className="w-full px-3 py-2 rounded-lg outline-none"
                  style={{
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-input)',
                    color: 'var(--text-ink)',
                  }}
                />

                {chapterScenes.length > 1 && (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] shrink-0" style={{ color: 'var(--text-muted)' }}>
                      {tr('挂入情节：', 'Plot:')}
                    </span>
                    <select
                      value={stateCaptureDraft.sceneId}
                      onChange={(e) =>
                        setStateCaptureDraft((prev) =>
                          prev ? { ...prev, sceneId: e.target.value } : null
                        )
                      }
                      className="flex-1 min-w-0 px-2 py-1 rounded-lg text-[11px] outline-none"
                      style={{
                        background: 'var(--bg-input)',
                        border: '1px solid var(--border-input)',
                        color: 'var(--text-ink)',
                      }}
                    >
                      {chapterScenes.map((sc) => (
                        <option key={sc.id} value={sc.id}>
                          {sc.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {!hasScene && (
                  <p className="text-[11px]" style={{ color: 'var(--accent-amber)' }}>
                    {tr(
                      '本章暂无挂入情节，确认后将自动为本章新建情节并记录此变动。',
                      'This chapter has no plot yet — confirming will create one and attach this change.'
                    )}
                  </p>
                )}
              </div>

              <div
                className="px-4 py-2.5 border-t flex items-center justify-end gap-2"
                style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
              >
                <button
                  type="button"
                  onClick={closeStateCaptureDraft}
                  className="px-3 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {tr('取消', 'Cancel')}
                </button>
                <button
                  type="button"
                  disabled={!canSubmit}
                  onClick={() => commitStateCaptureDraft(!hasScene)}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer disabled:opacity-40 transition hover:opacity-90"
                  style={{
                    background:
                      stateCaptureDraft.targetKind === 'world'
                        ? 'var(--accent-amber)'
                        : 'var(--accent-indigo)',
                  }}
                >
                  {hasScene
                    ? tr('记入变动', 'Save change')
                    : tr('新建情节并记入', 'Create plot & save')}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
