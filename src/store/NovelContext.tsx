import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createBlankNovel } from '../data/demoNovel';
import {
  getHostAPI,
  getTrashBridge,
  registerBeforeUnloadFlush,
  resolveBookTrashDir,
} from '../lib/hostBridge';
import { generateOutlineMarkdown } from '../lib/markdownExport';
import { repoClient } from '../lib/repoClient';
import { semanticMergeNovelData } from '../lib/semanticMerge';
import { loadVaultStorage, saveVaultStorage } from '../lib/storage';
import { formatBranchDisplayName } from '../lib/storyConstants';
import {
  isExternalSyncConflictError,
  type ExternalSyncHostAPIExtension,
  type ExternalSyncResolveStrategy,
} from '../lib/vaultMiniGit';
import {
  extractChapterForTrash,
  extractCharacterForTrash,
  extractForeshadowingForTrash,
  extractPlotCardForTrash,
  extractWorldEntryForTrash,
  restoreBookRecord,
} from '../lib/vaultTrash';
import {
  createCanvasFrameEntity,
  createChapterEntity,
  createCharacterEntity,
  createForeshadowingEntity,
  createPlotCardEntity,
  createWorldEntryEntity,
  type CreateSceneVariantOptions,
  mutateAddAct,
  mutateAddCanvasFrame,
  mutateAddChapter,
  mutateAddCharacter,
  mutateAddFactionRelation,
  mutateAddForeshadowing,
  mutateAddForeshadowingMilestone,
  mutateAddPlotCard,
  mutateAddPlotEdge,
  mutateAddRelation,
  mutateAddSceneStateChange,
  mutateAddSceneToChapter,
  mutateAddSceneWorldStateChange,
  mutateAddTrack,
  mutateAddWorldEntry,
  mutateAssignSceneToChapter,
  mutateAxisLabels,
  mutateBatchUpdateCharacterPositions,
  mutateCreateSceneVariant,
  mutateDeleteAct,
  mutateDeleteCanvasFrame,
  mutateDeleteFactionRelation,
  mutateDeleteForeshadowingMilestone,
  mutateDeletePlotEdge,
  mutateDeleteRelation,
  mutateDeleteSceneStateChange,
  mutateDeleteSceneWorldStateChange,
  mutateDeleteTrack,
  mutateForkAndUpdateSceneInChapter,
  mutateLinkSceneAsVariant,
  mutateMoveAct,
  mutateMoveChapter,
  mutateMoveSceneBetweenChapters,
  mutateMoveTrack,
  mutateRemoveSceneFromChapter,
  mutateReorderChapterToIndex,
  mutateReorderSceneInChapter,
  mutateUnlinkSceneVariant,
  mutateUpdateAct,
  mutateUpdateCanvasFrame,
  mutateUpdateChapter,
  mutateUpdateCharacter,
  mutateUpdateFactionRelation,
  mutateUpdateForeshadowing,
  mutateUpdateForeshadowingMilestone,
  mutateUpdatePlotCard,
  mutateUpdatePlotEdge,
  mutateUpdateRelation,
  mutateUpdateSceneStateChange,
  mutateUpdateSceneWorldStateChange,
  mutateUpdateTrack,
  mutateUpdateWorldEntry,
} from './novelMutations';
import { useSettings } from './SettingsContext';
import {
  computeAdaptiveHistoryLimit,
  HISTORY_COALESCE_MS,
  useNovelHistory,
} from './useNovelHistory';
import {
  WorkbenchUIProvider,
  useWorkbenchUI,
  useWorkbenchUIActions,
  type ToastAction,
  type ToastMessage,
  type WhatIfSeed,
  type WorkbenchUIContextValue,
} from './WorkbenchUIContext';
import type {
  AxisLabels,
  BranchEvaluation,
  CanvasFrame,
  Chapter,
  Character,
  CharacterRelation,
  CharacterStateChange,
  EvaluationMap,
  FactionRelation,
  ForeshadowingKind,
  ForeshadowingMilestone,
  ForeshadowingThread,
  InkBranchHostAPI,
  MergeResult,
  NovelData,
  PlotCard,
  PlotEdge,
  Point2D,
  RepoSnapshot,
  TimelineAct,
  TimelineTrack,
  VaultRecord,
  WorldEntry,
  WorldStateChange,
} from '../types/novel';
import type {
  BookTrashRecord,
  ChapterExternalAssetRefs,
  RestoreConflictStrategy,
  RestoreResult,
} from '../types/trash';

export { useWorkbenchUI };
export type { ToastAction, ToastMessage, WhatIfSeed, WorkbenchUIContextValue };

export interface ExternalSyncConflictState {
  projectPath: string;
  backupPath: string;
  localData: NovelData;
  externalData: NovelData | null;
  detectedAt: string;
  resolving?: boolean;
  lastMergeConflictLabels?: string[];
  lastError?: string;
}

export interface NovelSaveSyncContextValue {
  saveStatus: 'saved' | 'saving' | 'error';
  saveError: string | null;
  retrySave: () => Promise<void>;
  flushSaveNow: () => Promise<void>;
  externalSyncConflict: ExternalSyncConflictState | null;
  resolveExternalSyncConflict: (strategy: ExternalSyncResolveStrategy) => Promise<void>;
}

export interface NovelTrashContextValue {
  bookTrashRecords: BookTrashRecord[];
  restoreBookTrashRecord: (
    trashId: string,
    strategy?: RestoreConflictStrategy
  ) => Promise<void>;
  permanentlyDeleteBookTrashRecord: (
    trashId: string,
    options?: { trashManuscriptFile?: boolean; removeChapterGit?: boolean }
  ) => Promise<void>;
  clearBookTrash: () => Promise<void>;
  checkChapterTrashRefs: (
    record: BookTrashRecord
  ) => Promise<ChapterExternalAssetRefs | null>;
}

export interface NovelCoreContextValue {
  repo: RepoSnapshot | null;
  loading: boolean;
  initError: string | null;
  retryInitialize: () => Promise<void>;
  flushSaveNow: () => Promise<void>;

  // Data mutations (auto-saved to working directory)
  updateNovel: (updater: (prev: NovelData) => NovelData) => void;
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  undo: () => void;
  redo: () => void;
  updateAxisLabels: (patch: Partial<AxisLabels>) => void;
  addAct: (name?: string) => void;
  updateAct: (id: string, patch: Partial<TimelineAct>) => void;
  moveAct: (id: string, dir: -1 | 1) => void;
  deleteAct: (id: string) => void;
  addTrack: (name?: string) => void;
  updateTrack: (id: string, patch: Partial<TimelineTrack>) => void;
  moveTrack: (id: string, dir: -1 | 1) => void;
  deleteTrack: (id: string) => void;

  addPlotCard: (partial?: Partial<PlotCard>) => PlotCard | null;
  updatePlotCard: (id: string, patch: Partial<PlotCard>) => void;
  deletePlotCard: (id: string) => void;
  createSceneVariant: (
    sourceId: string,
    options?: CreateSceneVariantOptions & { openAfterCreate?: boolean }
  ) => PlotCard | null;
  linkSceneAsVariant: (sceneIdA: string, sceneIdB: string) => void;
  unlinkSceneVariant: (sceneId: string) => void;
  addPlotEdge: (
    sourceId: string,
    targetId: string,
    label?: string,
    color?: string,
    dashed?: boolean
  ) => void;
  updatePlotEdge: (id: string, patch: Partial<PlotEdge>) => void;
  deletePlotEdge: (id: string) => void;

  // Chapters (composed of ordered scenes; scenes may belong to multiple chapters)
  addChapter: (title?: string) => Chapter | null;
  updateChapter: (id: string, patch: Partial<Chapter>) => void;
  moveChapter: (id: string, dir: -1 | 1) => void;
  reorderChapterToIndex: (chapterId: string, targetIndex: number) => void;
  deleteChapter: (id: string) => void;
  assignSceneToChapter: (sceneId: string, chapterId: string | null) => void;
  addSceneToChapter: (sceneId: string, chapterId: string, targetIndex?: number) => void;
  removeSceneFromChapter: (sceneId: string, chapterId: string) => void;
  moveSceneBetweenChapters: (
    sceneId: string,
    fromChapterId: string,
    toChapterId: string,
    targetIndex?: number
  ) => void;
  reorderSceneInChapter: (chapterId: string, sceneId: string, dir: -1 | 1) => void;
  forkAndUpdateSceneInChapter: (
    chapterId: string,
    slotIndex: number,
    sceneId: string,
    patch: Partial<PlotCard>,
    variantLabel?: string
  ) => PlotCard | null;

  addCharacter: (partial?: Partial<Character>) => Character | null;
  updateCharacter: (id: string, patch: Partial<Character>) => void;
  deleteCharacter: (id: string) => void;
  addRelation: (
    sourceId: string,
    targetId: string,
    label: string,
    color?: string,
    dashed?: boolean,
    description?: string
  ) => void;
  updateRelation: (id: string, patch: Partial<CharacterRelation>) => void;
  deleteRelation: (id: string) => void;
  batchUpdateCharacterPositions: (positions: Record<string, Point2D>) => void;
  addFactionRelation: (
    sourceFaction: string,
    targetFaction: string,
    label: string,
    color?: string,
    dashed?: boolean,
    description?: string
  ) => void;
  updateFactionRelation: (id: string, patch: Partial<FactionRelation>) => void;
  deleteFactionRelation: (id: string) => void;

  addWorldEntry: (partial?: Partial<WorldEntry>) => WorldEntry | null;
  updateWorldEntry: (id: string, patch: Partial<WorldEntry>) => void;
  deleteWorldEntry: (id: string) => void;

  // Foreshadowing threads
  addForeshadowing: (partial?: Partial<ForeshadowingThread>) => ForeshadowingThread | null;
  updateForeshadowing: (id: string, patch: Partial<ForeshadowingThread>) => void;
  deleteForeshadowing: (id: string) => void;
  addForeshadowingMilestone: (
    threadId: string,
    sceneId: string,
    kind: ForeshadowingKind,
    note?: string
  ) => void;
  updateForeshadowingMilestone: (
    threadId: string,
    milestoneId: string,
    patch: Partial<ForeshadowingMilestone>
  ) => void;
  deleteForeshadowingMilestone: (threadId: string, milestoneId: string) => void;

  // Scene character state changes
  addSceneStateChange: (
    sceneId: string,
    characterId: string,
    category: string,
    detail: string
  ) => void;
  updateSceneStateChange: (
    sceneId: string,
    changeId: string,
    patch: Partial<CharacterStateChange>
  ) => void;
  deleteSceneStateChange: (sceneId: string, changeId: string) => void;

  // Scene world state changes
  addSceneWorldStateChange: (
    sceneId: string,
    worldId: string,
    category: string,
    detail: string
  ) => void;
  updateSceneWorldStateChange: (
    sceneId: string,
    changeId: string,
    patch: Partial<WorldStateChange>
  ) => void;
  deleteSceneWorldStateChange: (sceneId: string, changeId: string) => void;

  // Canvas frames
  addCanvasFrame: (partial?: Partial<CanvasFrame>) => CanvasFrame | null;
  updateCanvasFrame: (id: string, patch: Partial<CanvasFrame>) => void;
  deleteCanvasFrame: (id: string) => void;

  // Local image assets
  uploadAsset: (file: File) => Promise<string | null>;
  resolveAssetUrl: (ref?: string) => string;

  // Branch evaluations
  updateBranchEvaluation: (branchName: string, evaluation: BranchEvaluation) => Promise<void>;

  // Git & project actions
  switchingBranch: string | null;
  commitSnapshot: (message: string) => Promise<void>;
  createBranch: (branchName: string, fromRef?: string, commitFirstMsg?: string) => Promise<void>;
  checkoutBranch: (branchName: string, discardChanges?: boolean) => Promise<void>;
  deleteBranch: (branchName: string) => Promise<void>;
  mergeBranch: (sourceBranch: string) => Promise<MergeResult | null>;
  applySelectiveMerge: (
    mergedData: NovelData,
    sourceBranch: string,
    commitMessage?: string
  ) => Promise<void>;
  discardChanges: () => Promise<void>;
  readRefData: (ref: string) => Promise<NovelData>;
  openLocalProject: () => Promise<boolean>;
  createNewProject: (title: string) => Promise<void>;
  createVaultInParent: (parentDir: string, title: string) => Promise<boolean>;
  selectFolder: (mode?: 'open' | 'create') => Promise<string | null>;
  exportCurrentMarkdown: () => Promise<void>;

  // Obsidian-style Vault Switcher data & actions
  vaults: VaultRecord[];
  switchVault: (dirPath: string) => Promise<boolean>;
  renameVault: (dirPath: string, newTitle: string) => Promise<boolean>;
  openDemoVault: () => Promise<boolean>;
  removeVaultFromList: (dirPath: string) => void;
  revealVaultFolder: (dirPath: string) => Promise<void>;
}

export type NovelDataContextValue = NovelCoreContextValue &
  Omit<NovelSaveSyncContextValue, 'flushSaveNow'> &
  NovelTrashContextValue;

export type NovelContextValue = NovelDataContextValue & WorkbenchUIContextValue;

const NovelCoreContext = createContext<NovelCoreContextValue | null>(null);
const NovelSaveSyncContext = createContext<NovelSaveSyncContextValue | null>(null);
const NovelTrashContext = createContext<NovelTrashContextValue | null>(null);

const VAULTS_STORAGE_KEY = 'inkbranch_vaults_v1';

function loadSavedVaults(): VaultRecord[] {
  try {
    const raw = loadVaultStorage(VAULTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as VaultRecord[]) : [];
  } catch {
    return [];
  }
}

function saveVaultsList(list: VaultRecord[]): void {
  saveVaultStorage(VAULTS_STORAGE_KEY, JSON.stringify(list));
}

function estimateNovelSerializedBytes(data: NovelData): number {
  let bytes = 512;
  const addStr = (s?: string) => {
    if (s) bytes += s.length * 2;
  };
  addStr(data.meta?.title);
  addStr(data.meta?.subtitle);
  addStr(data.meta?.logline);
  for (const c of data.plotCards) {
    bytes += 180;
    addStr(c.title);
    addStr(c.summary);
    addStr(c.notes);
    for (const b of c.beats) addStr(b);
  }
  for (const ch of data.chapters ?? []) {
    bytes += 160;
    addStr(ch.title);
    addStr(ch.notes);
    addStr(ch.hook);
    addStr(ch.draft);
  }
  for (const ch of data.characters) {
    bytes += 220;
    addStr(ch.name);
    addStr(ch.summary);
    addStr(ch.motivation);
    addStr(ch.arc);
    addStr(ch.notes);
  }
  for (const w of data.worldEntries) {
    bytes += 180;
    addStr(w.title);
    addStr(w.summary);
    addStr(w.details);
  }
  for (const f of data.foreshadowings ?? []) {
    bytes += 140;
    addStr(f.title);
    addStr(f.summary);
    addStr(f.authorNote);
  }
  bytes += (data.plotEdges.length + data.relations.length) * 120;
  return bytes;
}

function computeAdaptiveAutoSaveDelayMs(baseDelayMs: number, data: NovelData): number {
  const base = Math.max(150, baseDelayMs || 250);
  const estimatedBytes = estimateNovelSerializedBytes(data);
  if (estimatedBytes >= 1_000_000) return Math.max(base, 1200);
  if (estimatedBytes >= 500_000) return Math.max(base, 800);
  if (estimatedBytes >= 200_000) return Math.max(base, 450);
  return base;
}

const NovelCoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { settings, locale, tr } = useSettings();
  const { notify, setInspector, setTrashModalOpen } = useWorkbenchUIActions();

  const trRef = useRef(tr);
  trRef.current = tr;

  const [repo, setRepo] = useState<RepoSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);
  const [vaults, setVaults] = useState<VaultRecord[]>(() => loadSavedVaults());
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [externalSyncConflict, setExternalSyncConflict] =
    useState<ExternalSyncConflictState | null>(null);
  const [switchingBranch, setSwitchingBranch] = useState<string | null>(null);
  const [bookTrashRecords, setBookTrashRecords] = useState<BookTrashRecord[]>([]);

  const mountedRef = useRef(true);
  const externalSyncConflictRef = useRef<ExternalSyncConflictState | null>(null);
  externalSyncConflictRef.current = externalSyncConflict;
  const bookTrashRecordsRef = useRef<BookTrashRecord[]>([]);
  bookTrashRecordsRef.current = bookTrashRecords;
  const trashLoadSeqRef = useRef(0);
  const loadedTrashDirRef = useRef<string | null>(null);
  const softDeleteByStateRef = useRef<WeakMap<NovelData, BookTrashRecord[]>>(new WeakMap());
  const permanentlyDeletedTrashIdsRef = useRef<Set<string>>(new Set());
  const lastHistoryPushAtRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const pendingSaveRef = useRef<{ projectPath: string | null; data: NovelData } | null>(null);
  const evalSaveTimerRef = useRef<number | null>(null);
  const pendingEvalSaveRef = useRef<{
    projectPath: string | null;
    evaluations: EvaluationMap;
  } | null>(null);
  const repoRef = useRef<RepoSnapshot | null>(null);
  repoRef.current = repo;

  // 前端按 (projectPath, commitHash) 缓存不可变的分支快照，切换分支与 Diff 对比零延迟命中
  const refDataCacheRef = useRef<Map<string, NovelData>>(new Map());
  const editEpochRef = useRef<number>(0);
  const pendingCheckoutRef = useRef<Promise<void> | null>(null);

  const {
    canUndo,
    canRedo,
    undoCount,
    redoCount,
    pushSnapshot,
    undo: popUndo,
    redo: popRedo,
    clearHistory: clearHistoryRaw,
  } = useNovelHistory();

  const clearHistory = useCallback(() => {
    lastHistoryPushAtRef.current = null;
    clearHistoryRaw();
  }, [clearHistoryRaw]);

  const rememberVault = useCallback((snap: RepoSnapshot) => {
    if (!snap.projectPath) return;
    const norm = snap.projectPath;
    const displayName = snap.data.meta.title || snap.projectName || '未命名作品';
    setVaults((prev) => {
      const next: VaultRecord[] = [
        { path: norm, name: displayName, lastOpenedAt: new Date().toISOString() },
        ...prev.filter((v) => v.path.toLowerCase() !== norm.toLowerCase()),
      ];
      saveVaultsList(next);
      return next;
    });
  }, []);

  const cacheKeyFor = useCallback((projectPath: string | null, commitHash: string) => {
    return `${(projectPath ?? '__virtual__').toLowerCase()}::${commitHash}`;
  }, []);

  const putRefCache = useCallback(
    (projectPath: string | null, commitHash: string, data: NovelData) => {
      if (!commitHash) return;
      const cache = refDataCacheRef.current;
      const key = cacheKeyFor(projectPath, commitHash);
      if (cache.has(key)) cache.delete(key);
      cache.set(key, data);
      const maxEntries =
        typeof window !== 'undefined' && window.innerWidth < 768 ? 6 : 16;
      while (cache.size > maxEntries) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
        else break;
      }
    },
    [cacheKeyFor]
  );

  const waitPendingCheckout = useCallback(async () => {
    if (pendingCheckoutRef.current) {
      try {
        await pendingCheckoutRef.current;
      } catch {
        // ignore
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const runInitialize = useCallback(async () => {
    setLoading(true);
    setInitError(null);
    try {
      const snap = await repoClient.initialize();
      if (!mountedRef.current) return;
      if (snap) {
        putRefCache(snap.projectPath, snap.headHash, snap.headData);
        setRepo(snap);
        rememberVault(snap);
      } else {
        setRepo(null);
      }
      if (repoClient.isObsidian()) {
        const obsBooks = await repoClient.listObsidianBooks().catch(() => []);
        if (mountedRef.current) {
          const validPaths = new Set(obsBooks.map((b) => b.path.toLowerCase()));
          setVaults((prev) => {
            const map = new Map<string, VaultRecord>();
            for (const v of prev) {
              if (validPaths.has(v.path.toLowerCase())) {
                map.set(v.path.toLowerCase(), v);
              }
            }
            for (const b of obsBooks) {
              const k = b.path.toLowerCase();
              if (!map.has(k)) {
                map.set(k, {
                  path: b.path,
                  name: b.name,
                  lastOpenedAt: new Date().toISOString(),
                });
              } else {
                map.set(k, { ...map.get(k)!, name: b.name });
              }
            }
            const next = Array.from(map.values());
            saveVaultsList(next);
            return next;
          });
        }
      }
      if (mountedRef.current) {
        setLoading(false);
      }
    } catch (err) {
      if (mountedRef.current) {
        const errMsg = err instanceof Error ? err.message : String(err);
        setInitError(errMsg);
        notify(
          trRef.current(`初始化项目失败：${errMsg}`, `Failed to initialize project: ${errMsg}`),
          'error'
        );
        setLoading(false);
      }
    }
  }, [notify, putRefCache, rememberVault]);

  useEffect(() => {
    void runInitialize();
  }, [runInitialize]);

  const bookTrashDir = repo
    ? resolveBookTrashDir(repo.projectPath, repo.data.meta.title || repo.projectName)
    : null;

  const saveBookTrashForDir = useCallback(async (dir: string, next: BookTrashRecord[]) => {
    try {
      await getTrashBridge().saveBookTrash(dir, next);
    } catch (err) {
      console.error('Failed to save book trash records', err);
    }
  }, []);

  useEffect(() => {
    trashLoadSeqRef.current += 1;
    const seq = trashLoadSeqRef.current;

    if (!bookTrashDir) {
      loadedTrashDirRef.current = null;
      bookTrashRecordsRef.current = [];
      permanentlyDeletedTrashIdsRef.current.clear();
      setBookTrashRecords([]);
      return;
    }

    if (loadedTrashDirRef.current !== bookTrashDir) {
      bookTrashRecordsRef.current = [];
      permanentlyDeletedTrashIdsRef.current.clear();
      setBookTrashRecords([]);
    }

    let active = true;
    void getTrashBridge()
      .loadBookTrash(bookTrashDir)
      .then((records) => {
        if (!active || !mountedRef.current || trashLoadSeqRef.current !== seq) return;
        loadedTrashDirRef.current = bookTrashDir;
        const diskRecords = Array.isArray(records) ? records : [];
        const pendingLocal = bookTrashRecordsRef.current;
        if (pendingLocal.length > 0) {
          const localIds = new Set(pendingLocal.map((r) => r.trashId));
          const merged = [
            ...pendingLocal,
            ...diskRecords.filter((r) => !localIds.has(r.trashId)),
          ];
          bookTrashRecordsRef.current = merged;
          setBookTrashRecords(merged);
          void saveBookTrashForDir(bookTrashDir, merged);
        } else {
          bookTrashRecordsRef.current = diskRecords;
          setBookTrashRecords(diskRecords);
        }
      })
      .catch((err) => {
        console.error('Failed to load book trash records', err);
        if (!active || !mountedRef.current || trashLoadSeqRef.current !== seq) return;
        loadedTrashDirRef.current = bookTrashDir;
      });

    return () => {
      active = false;
    };
  }, [bookTrashDir, saveBookTrashForDir]);

  const branchesSig = repo
    ? `${repo.projectPath ?? ''}::${repo.branches.map((b) => `${b.name}@${b.commitHash}`).join('|')}`
    : '';

  // 空闲时在后台静默预热其他平行分支快照，让首次切换分支与打开对比台都瞬时响应
  useEffect(() => {
    const cur = repoRef.current;
    if (!cur || cur.branches.length <= 1) return;
    const projectPath = cur.projectPath;
    if (cur.headHash) {
      putRefCache(projectPath, cur.headHash, cur.headData);
    }
    // 移动端跳过自动预热，桌面端最多预热最近 2 个分支，降低百万字小说启动内存峰值
    if (typeof window !== 'undefined' && window.innerWidth < 768) return;
    const commitDateByHash = new Map<string, number>();
    for (const c of cur.commits) {
      commitDateByHash.set(c.hash, Date.parse(c.date) || 0);
    }
    const missing = cur.branches
      .filter(
        (b) =>
          !b.isCurrent &&
          b.commitHash &&
          !refDataCacheRef.current.has(cacheKeyFor(projectPath, b.commitHash))
      )
      .sort(
        (a, b) =>
          (commitDateByHash.get(b.commitHash) ?? 0) - (commitDateByHash.get(a.commitHash) ?? 0)
      )
      .slice(0, 2);
    if (missing.length === 0) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      void Promise.all(
        missing.map(async (b) => {
          try {
            const d = await repoClient.readRefData(projectPath, b.name);
            if (!cancelled) {
              putRefCache(projectPath, b.commitHash, d);
            }
          } catch {
            // 静默忽略预热失败
          }
        })
      );
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [branchesSig, cacheKeyFor, putRefCache]);

  const cancelPendingSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    pendingSaveRef.current = null;
  }, []);

  const clearExternalSyncConflict = useCallback(() => {
    externalSyncConflictRef.current = null;
    if (mountedRef.current) {
      setExternalSyncConflict(null);
    }
  }, []);

  const executeSaveNow = useCallback(
    async (projectPath: string | null, data: NovelData) => {
      const activeConflict = externalSyncConflictRef.current;
      if (
        activeConflict &&
        (!projectPath || activeConflict.projectPath.toLowerCase() === projectPath.toLowerCase())
      ) {
        // 外部同步冲突尚未解决时，严格暂停后续自动保存覆写
        return;
      }
      if (mountedRef.current) setSaveStatus('saving');
      try {
        const res = await repoClient.saveWorkingData(projectPath, data);
        if (mountedRef.current) {
          setSaveStatus('saved');
          setSaveError(null);
          setRepo((cur) =>
            cur && cur.projectPath === projectPath ? { ...cur, isDirty: res.isDirty } : cur
          );
        }
      } catch (err) {
        if (isExternalSyncConflictError(err)) {
          cancelPendingSave();
          const conflictState: ExternalSyncConflictState = {
            projectPath: projectPath ?? err.bookDir,
            backupPath: err.backupPath,
            localData: repoRef.current?.data ?? err.localData,
            externalData: err.externalData,
            detectedAt: err.detectedAt,
          };
          externalSyncConflictRef.current = conflictState;
          if (mountedRef.current) {
            setExternalSyncConflict(conflictState);
            setSaveStatus('error');
            setSaveError(err.message);
          }
          notify(
            trRef.current(
              '检测到其他设备同步修改了大纲文件，已暂停自动保存并备份本地改动，请在顶部横幅选择处理方式。',
              'External sync modified the outline file. Auto-save is paused and your local changes were backed up. Resolve via the top banner.'
            ),
            'error'
          );
          return;
        }
        const msg = err instanceof Error ? err.message : String(err);
        if (mountedRef.current) {
          setSaveStatus('error');
          setSaveError(msg);
        }
        console.error('Failed to auto-save working data', err);
      }
    },
    [cancelPendingSave, notify]
  );

  const flushPendingSave = useCallback(async () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (evalSaveTimerRef.current !== null) {
      window.clearTimeout(evalSaveTimerRef.current);
      evalSaveTimerRef.current = null;
    }
    const pendingEval = pendingEvalSaveRef.current;
    if (pendingEval) {
      pendingEvalSaveRef.current = null;
      await repoClient
        .saveEvaluations(pendingEval.projectPath, pendingEval.evaluations)
        .catch(() => {});
    }
    const pending = pendingSaveRef.current;
    if (!pending) return;
    pendingSaveRef.current = null;
    await executeSaveNow(pending.projectPath, pending.data);
  }, [executeSaveNow]);

  const retrySave = useCallback(async () => {
    const cur = repoRef.current;
    if (!cur) return;
    if (externalSyncConflictRef.current) {
      notify(
        trRef.current(
          '当前存在未处理的外部同步冲突，请先在顶部横幅选择「加载云端最新」「保留本地」或「尝试自动合并」。',
          'Please resolve the external sync conflict using the banner at the top before saving.'
        ),
        'error'
      );
      return;
    }
    pendingSaveRef.current = null;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    await executeSaveNow(cur.projectPath, cur.data);
  }, [executeSaveNow, notify]);

  const flushSaveNow = useCallback(async () => {
    if (externalSyncConflictRef.current) {
      notify(
        trRef.current(
          '检测到外部同步冲突，已暂停自动保存覆写。请在顶部横幅选择处理方式。',
          'External sync conflict detected; auto-save is paused. Please resolve via the top banner.'
        ),
        'error'
      );
      return;
    }
    if (pendingSaveRef.current || pendingEvalSaveRef.current) {
      await flushPendingSave();
      return;
    }
    const cur = repoRef.current;
    if (!cur) return;
    await executeSaveNow(cur.projectPath, cur.data);
  }, [executeSaveNow, flushPendingSave, notify]);

  const resolveExternalSyncConflict = useCallback(
    async (strategy: ExternalSyncResolveStrategy) => {
      const conflict = externalSyncConflictRef.current;
      const cur = repoRef.current;
      if (!conflict || !cur) return;

      const latestLocal = cur.data;
      const nextResolvingState: ExternalSyncConflictState = {
        ...conflict,
        localData: latestLocal,
        resolving: true,
        lastError: undefined,
      };
      externalSyncConflictRef.current = nextResolvingState;
      if (mountedRef.current) {
        setExternalSyncConflict(nextResolvingState);
      }

      try {
        const hostApi = getHostAPI() as
          | (InkBranchHostAPI & Partial<ExternalSyncHostAPIExtension>)
          | undefined;

        if (hostApi?.resolveExternalSyncConflict && conflict.projectPath) {
          const result = await hostApi.resolveExternalSyncConflict(
            conflict.projectPath,
            strategy,
            latestLocal
          );

          if (!result.ok) {
            const failedState: ExternalSyncConflictState = {
              ...conflict,
              localData: latestLocal,
              resolving: false,
              lastMergeConflictLabels: result.conflictLabels,
              lastError: result.message,
            };
            externalSyncConflictRef.current = failedState;
            if (mountedRef.current) {
              setExternalSyncConflict(failedState);
            }
            notify(result.message, 'error');
            return;
          }

          cancelPendingSave();
          clearExternalSyncConflict();
          putRefCache(result.snapshot.projectPath, result.snapshot.headHash, result.snapshot.headData);
          if (mountedRef.current) {
            setRepo(result.snapshot);
            setSaveStatus('saved');
            setSaveError(null);
          }
          if (strategy === 'load-external') {
            clearHistory();
            setInspector(null);
          }
          notify(result.message, 'success');
          return;
        }

        // Fallback path for hosts without resolveExternalSyncConflict
        if (strategy === 'load-external') {
          const snap = await repoClient.openVaultAtPath(conflict.projectPath);
          cancelPendingSave();
          clearExternalSyncConflict();
          putRefCache(snap.projectPath, snap.headHash, snap.headData);
          if (mountedRef.current) {
            setRepo(snap);
            setSaveStatus('saved');
            setSaveError(null);
          }
          clearHistory();
          setInspector(null);
          notify(
            trRef.current(
              `已加载外部最新大纲（本地改动已备份至 ${conflict.backupPath}）`,
              `Loaded latest external outline (local backup saved at ${conflict.backupPath})`
            ),
            'success'
          );
          return;
        }

        if (strategy === 'keep-local') {
          if (hostApi?.saveWorkingData && conflict.projectPath) {
            await hostApi.saveWorkingData(conflict.projectPath, latestLocal, { force: true });
          } else {
            await repoClient.saveWorkingData(conflict.projectPath, latestLocal);
          }
          cancelPendingSave();
          clearExternalSyncConflict();
          if (mountedRef.current) {
            setSaveStatus('saved');
            setSaveError(null);
          }
          notify(
            trRef.current(
              '已保留本地大纲并恢复自动保存（外部版本已自动备份）',
              'Kept local outline and resumed auto-save (external version backed up)'
            ),
            'success'
          );
          return;
        }

        // strategy === 'auto-merge' fallback
        if (!conflict.externalData) {
          const failedState: ExternalSyncConflictState = {
            ...conflict,
            localData: latestLocal,
            resolving: false,
            lastError: trRef.current(
              '外部文件无法解析，无法自动合并，建议选择「保留本地（自动备份云端）」。',
              'External file could not be parsed for auto-merge. Choose "Keep Local (Backup Cloud)".'
            ),
          };
          externalSyncConflictRef.current = failedState;
          if (mountedRef.current) setExternalSyncConflict(failedState);
          notify(failedState.lastError!, 'error');
          return;
        }

        const { merged, conflicts } = semanticMergeNovelData(
          cur.headData,
          latestLocal,
          conflict.externalData
        );
        if (conflicts.length > 0) {
          const labels = conflicts.slice(0, 4).map((c) => `${c.section}「${c.label}」`);
          const msg = trRef.current(
            `自动合并发现 ${conflicts.length} 处冲突（${labels.join('、')}），已保留两边备份，请选择「加载云端最新」或「保留本地」。`,
            `Auto-merge found ${conflicts.length} conflicts (${labels.join(', ')}). Both backups are preserved; choose Load Cloud or Keep Local.`
          );
          const failedState: ExternalSyncConflictState = {
            ...conflict,
            localData: latestLocal,
            resolving: false,
            lastMergeConflictLabels: labels,
            lastError: msg,
          };
          externalSyncConflictRef.current = failedState;
          if (mountedRef.current) setExternalSyncConflict(failedState);
          notify(msg, 'error');
          return;
        }

        if (hostApi?.saveWorkingData && conflict.projectPath) {
          await hostApi.saveWorkingData(conflict.projectPath, merged, { force: true });
        } else {
          await repoClient.saveWorkingData(conflict.projectPath, merged);
        }
        cancelPendingSave();
        clearExternalSyncConflict();
        if (mountedRef.current) {
          setRepo((prev) => (prev ? { ...prev, data: merged, isDirty: true } : prev));
          setSaveStatus('saved');
          setSaveError(null);
        }
        notify(
          trRef.current('已自动合并本地与外部改动并保存', 'Auto-merged local and external changes'),
          'success'
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const failedState: ExternalSyncConflictState = {
          ...conflict,
          localData: latestLocal,
          resolving: false,
          lastError: msg,
        };
        externalSyncConflictRef.current = failedState;
        if (mountedRef.current) {
          setExternalSyncConflict(failedState);
        }
        notify(
          trRef.current(`处理外部同步冲突失败：${msg}`, `Failed to resolve sync conflict: ${msg}`),
          'error'
        );
      }
    },
    [cancelPendingSave, clearExternalSyncConflict, clearHistory, notify, putRefCache, setInspector]
  );

  // 浏览器 beforeunload / pagehide、切后台 visibilitychange、Obsidian 插件热更新卸载 & React 卸载兜底保存
  useEffect(() => {
    const flushIfPending = () => {
      if (pendingSaveRef.current || pendingEvalSaveRef.current) {
        void flushPendingSave();
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushIfPending();
      }
    };
    const unregisterHostFlush = registerBeforeUnloadFlush(() => flushPendingSave());
    window.addEventListener('beforeunload', flushIfPending);
    window.addEventListener('pagehide', flushIfPending);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      unregisterHostFlush();
      window.removeEventListener('beforeunload', flushIfPending);
      window.removeEventListener('pagehide', flushIfPending);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (pendingSaveRef.current || pendingEvalSaveRef.current) {
        void flushPendingSave();
      } else {
        if (saveTimerRef.current !== null) {
          window.clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
        }
        if (evalSaveTimerRef.current !== null) {
          window.clearTimeout(evalSaveTimerRef.current);
          evalSaveTimerRef.current = null;
        }
      }
    };
  }, [flushPendingSave]);

  const persistWorking = useCallback(
    (projectPath: string | null, nextData: NovelData) => {
      const activeConflict = externalSyncConflictRef.current;
      if (
        activeConflict &&
        (!projectPath || activeConflict.projectPath.toLowerCase() === projectPath.toLowerCase())
      ) {
        // 冲突未解决前暂停磁盘自动保存，防止覆盖外部同步文件
        return;
      }
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
      pendingSaveRef.current = { projectPath, data: nextData };
      setSaveStatus('saving');
      const delayMs = computeAdaptiveAutoSaveDelayMs(settings.autoSaveDelayMs || 250, nextData);
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        const pending = pendingSaveRef.current;
        if (!pending) return;
        pendingSaveRef.current = null;
        void executeSaveNow(pending.projectPath, pending.data);
      }, delayMs);
    },
    [executeSaveNow, settings.autoSaveDelayMs]
  );

  const updateNovel = useCallback(
    (updater: (prev: NovelData) => NovelData) => {
      const curRepo = repoRef.current;
      if (!curRepo) return;
      const prevSnapshot = curRepo.data;
      const nextData = updater(prevSnapshot);
      if (nextData === prevSnapshot) return;

      const stampedData: NovelData = {
        ...nextData,
        meta: { ...nextData.meta, updatedAt: new Date().toISOString() },
      };

      const now = Date.now();
      const coalesced =
        lastHistoryPushAtRef.current !== null &&
        now - lastHistoryPushAtRef.current <= HISTORY_COALESCE_MS;
      if (coalesced) {
        const inherited = softDeleteByStateRef.current.get(prevSnapshot);
        if (inherited && inherited.length > 0) {
          softDeleteByStateRef.current.set(stampedData, inherited);
        }
      }
      lastHistoryPushAtRef.current = now;

      editEpochRef.current += 1;
      repoRef.current = { ...curRepo, data: stampedData, isDirty: true };
      setRepo((prev) => (prev ? { ...prev, data: stampedData, isDirty: true } : prev));
      pushSnapshot(
        prevSnapshot,
        now,
        computeAdaptiveHistoryLimit(estimateNovelSerializedBytes(stampedData))
      );
      persistWorking(curRepo.projectPath, stampedData);
    },
    [persistWorking, pushSnapshot]
  );

  const performSoftDelete = useCallback(
    <T extends BookTrashRecord>(
      extractor: (
        prev: NovelData,
        sourceBranch: string,
        headHash?: string
      ) => { nextData: NovelData; record: T } | null
    ): T | null => {
      const curRepo = repoRef.current;
      if (!curRepo) return null;
      const prevSnapshot = curRepo.data;
      const extracted = extractor(
        prevSnapshot,
        curRepo.currentBranch,
        curRepo.headHash || undefined
      );
      if (!extracted) return null;

      const { nextData, record } = extracted;
      const stampedData: NovelData = {
        ...nextData,
        meta: { ...nextData.meta, updatedAt: new Date().toISOString() },
      };

      const now = Date.now();
      const coalesced =
        lastHistoryPushAtRef.current !== null &&
        now - lastHistoryPushAtRef.current <= HISTORY_COALESCE_MS;
      const inherited = coalesced ? (softDeleteByStateRef.current.get(prevSnapshot) ?? []) : [];
      softDeleteByStateRef.current.set(stampedData, [...inherited, record]);
      lastHistoryPushAtRef.current = now;

      editEpochRef.current += 1;
      repoRef.current = { ...curRepo, data: stampedData, isDirty: true };
      setRepo((prev) => (prev ? { ...prev, data: stampedData, isDirty: true } : prev));
      pushSnapshot(
        prevSnapshot,
        now,
        computeAdaptiveHistoryLimit(estimateNovelSerializedBytes(stampedData))
      );
      persistWorking(curRepo.projectPath, stampedData);

      const dir = resolveBookTrashDir(
        curRepo.projectPath,
        curRepo.data.meta.title || curRepo.projectName
      );
      const nextTrash = [
        record,
        ...bookTrashRecordsRef.current.filter((r) => r.trashId !== record.trashId),
      ];
      bookTrashRecordsRef.current = nextTrash;
      setBookTrashRecords(nextTrash);
      if (loadedTrashDirRef.current === dir) {
        void saveBookTrashForDir(dir, nextTrash);
      }

      notify(
        trRef.current(
          `已移入废稿箱「${record.title}」（可随时还原或 Ctrl+Z 撤销）`,
          `Moved "${record.title}" to Trash (restore anytime or Ctrl+Z)`
        ),
        'info',
        {
          label: trRef.current('查看废稿箱', 'Open Trash'),
          onClick: () => setTrashModalOpen(true),
        }
      );
      return record;
    },
    [notify, persistWorking, pushSnapshot, saveBookTrashForDir, setTrashModalOpen]
  );

  const undo = useCallback(() => {
    const curRepo = repoRef.current;
    if (!curRepo) return;
    const currentData = curRepo.data;
    const restored = popUndo(currentData);
    if (!restored) return;
    lastHistoryPushAtRef.current = null;
    editEpochRef.current += 1;
    repoRef.current = { ...curRepo, data: restored, isDirty: true };
    setRepo((prev) => (prev ? { ...prev, data: restored, isDirty: true } : prev));
    persistWorking(curRepo.projectPath, restored);

    const undoneRecords = softDeleteByStateRef.current.get(currentData);
    if (undoneRecords && undoneRecords.length > 0) {
      const removeIds = new Set(undoneRecords.map((r) => r.trashId));
      const prevTrash = bookTrashRecordsRef.current;
      const nextTrash = prevTrash.filter((r) => !removeIds.has(r.trashId));
      if (nextTrash.length !== prevTrash.length) {
        bookTrashRecordsRef.current = nextTrash;
        setBookTrashRecords(nextTrash);
        const dir = resolveBookTrashDir(
          curRepo.projectPath,
          curRepo.data.meta.title || curRepo.projectName
        );
        if (loadedTrashDirRef.current === dir) {
          void saveBookTrashForDir(dir, nextTrash);
        }
      }
    }
  }, [persistWorking, popUndo, saveBookTrashForDir]);

  const redo = useCallback(() => {
    const curRepo = repoRef.current;
    if (!curRepo) return;
    const restored = popRedo(curRepo.data);
    if (!restored) return;
    lastHistoryPushAtRef.current = null;
    editEpochRef.current += 1;
    repoRef.current = { ...curRepo, data: restored, isDirty: true };
    setRepo((prev) => (prev ? { ...prev, data: restored, isDirty: true } : prev));
    persistWorking(curRepo.projectPath, restored);

    const redoneRecords = softDeleteByStateRef.current.get(restored);
    if (redoneRecords && redoneRecords.length > 0) {
      const existingIds = new Set(bookTrashRecordsRef.current.map((r) => r.trashId));
      const toRestore = redoneRecords
        .filter(
          (r) =>
            !existingIds.has(r.trashId) && !permanentlyDeletedTrashIdsRef.current.has(r.trashId)
        )
        .reverse();
      if (toRestore.length > 0) {
        const nextTrash = [...toRestore, ...bookTrashRecordsRef.current];
        bookTrashRecordsRef.current = nextTrash;
        setBookTrashRecords(nextTrash);
        const dir = resolveBookTrashDir(
          curRepo.projectPath,
          curRepo.data.meta.title || curRepo.projectName
        );
        if (loadedTrashDirRef.current === dir) {
          void saveBookTrashForDir(dir, nextTrash);
        }
      }
    }
  }, [persistWorking, popRedo, saveBookTrashForDir]);

  // Custom axis labels (horizontal columns & vertical rows)
  const updateAxisLabels = useCallback(
    (patch: Partial<AxisLabels>) => {
      updateNovel((d) => mutateAxisLabels(d, patch));
    },
    [updateNovel]
  );

  // Horizontal columns (acts)
  const addAct = useCallback(
    (name?: string) => {
      updateNovel((d) => mutateAddAct(d, name));
    },
    [updateNovel]
  );

  const updateAct = useCallback(
    (id: string, patch: Partial<TimelineAct>) => {
      updateNovel((d) => mutateUpdateAct(d, id, patch));
    },
    [updateNovel]
  );

  const moveAct = useCallback(
    (id: string, dir: -1 | 1) => {
      updateNovel((d) => mutateMoveAct(d, id, dir));
    },
    [updateNovel]
  );

  const deleteAct = useCallback(
    (id: string) => {
      updateNovel((d) => mutateDeleteAct(d, id));
    },
    [updateNovel]
  );

  // Vertical rows (tracks)
  const addTrack = useCallback(
    (name?: string) => {
      updateNovel((d) => mutateAddTrack(d, name));
    },
    [updateNovel]
  );

  const updateTrack = useCallback(
    (id: string, patch: Partial<TimelineTrack>) => {
      updateNovel((d) => mutateUpdateTrack(d, id, patch));
    },
    [updateNovel]
  );

  const moveTrack = useCallback(
    (id: string, dir: -1 | 1) => {
      updateNovel((d) => mutateMoveTrack(d, id, dir));
    },
    [updateNovel]
  );

  const deleteTrack = useCallback(
    (id: string) => {
      updateNovel((d) => mutateDeleteTrack(d, id));
    },
    [updateNovel]
  );

  // Plot Cards
  const addPlotCard = useCallback(
    (partial?: Partial<PlotCard>): PlotCard | null => {
      const current = repoRef.current?.data;
      if (!current) return null;
      const card = createPlotCardEntity(current, partial);
      updateNovel((d) => mutateAddPlotCard(d, card));
      setInspector({ kind: 'plot', id: card.id });
      return card;
    },
    [setInspector, updateNovel]
  );

  const updatePlotCard = useCallback(
    (id: string, patch: Partial<PlotCard>) => {
      updateNovel((d) => mutateUpdatePlotCard(d, id, patch));
    },
    [updateNovel]
  );

  const deletePlotCard = useCallback(
    (id: string) => {
      const rec = performSoftDelete((prev, branch, headHash) =>
        extractPlotCardForTrash(prev, id, branch, headHash)
      );
      if (rec) {
        setInspector((cur) => (cur?.kind === 'plot' && cur.id === id ? null : cur));
      }
    },
    [performSoftDelete, setInspector]
  );

  const createSceneVariant = useCallback(
    (
      sourceId: string,
      options?: CreateSceneVariantOptions & { openAfterCreate?: boolean }
    ): PlotCard | null => {
      const current = repoRef.current?.data;
      if (!current) return null;
      let created: PlotCard | null = null;
      const sourceDefaultLabel = trRef.current('原版', 'Original');
      updateNovel((d) => {
        const res = mutateCreateSceneVariant(d, sourceId, {
          sourceDefaultLabel,
          ...options,
        });
        created = res.variant;
        return res.data;
      });
      if (created) {
        const createdCard: PlotCard = created;
        if (options?.openAfterCreate !== false) {
          setInspector({ kind: 'plot', id: createdCard.id });
        }
        notify(
          trRef.current(
            `已派生平行场景「${createdCard.title}」`,
            `Forked parallel version "${createdCard.title}"`
          ),
          'success'
        );
      }
      return created;
    },
    [notify, setInspector, updateNovel]
  );

  const linkSceneAsVariant = useCallback(
    (sceneIdA: string, sceneIdB: string) => {
      const labelA = trRef.current('版本 1', 'Version 1');
      const labelB = trRef.current('版本 2', 'Version 2');
      updateNovel((d) => mutateLinkSceneAsVariant(d, sceneIdA, sceneIdB, labelA, labelB));
      notify(
        trRef.current('已关联为平行版本', 'Linked as parallel versions'),
        'success'
      );
    },
    [notify, updateNovel]
  );

  const unlinkSceneVariant = useCallback(
    (sceneId: string) => {
      updateNovel((d) => mutateUnlinkSceneVariant(d, sceneId));
      notify(
        trRef.current('已取消平行关联', 'Unlinked parallel version'),
        'info'
      );
    },
    [notify, updateNovel]
  );

  const addPlotEdge = useCallback(
    (sourceId: string, targetId: string, label = '', color = '#2B4C7E', dashed = false) => {
      if (sourceId === targetId) return;
      updateNovel((d) => mutateAddPlotEdge(d, sourceId, targetId, label, color, dashed));
    },
    [updateNovel]
  );

  const updatePlotEdge = useCallback(
    (id: string, patch: Partial<PlotEdge>) => {
      updateNovel((d) => mutateUpdatePlotEdge(d, id, patch));
    },
    [updateNovel]
  );

  const deletePlotEdge = useCallback(
    (id: string) => {
      updateNovel((d) => mutateDeletePlotEdge(d, id));
    },
    [updateNovel]
  );

  // Chapters (composed of scenes)
  const addChapter = useCallback(
    (title?: string): Chapter | null => {
      const current = repoRef.current?.data;
      if (!current) return null;
      const chap = createChapterEntity(current, title);
      updateNovel((d) => mutateAddChapter(d, chap));
      return chap;
    },
    [updateNovel]
  );

  const updateChapter = useCallback(
    (id: string, patch: Partial<Chapter>) => {
      updateNovel((d) => mutateUpdateChapter(d, id, patch));
    },
    [updateNovel]
  );

  const moveChapter = useCallback(
    (id: string, dir: -1 | 1) => {
      updateNovel((d) => mutateMoveChapter(d, id, dir));
    },
    [updateNovel]
  );

  const reorderChapterToIndex = useCallback(
    (chapterId: string, targetIndex: number) => {
      updateNovel((d) => mutateReorderChapterToIndex(d, chapterId, targetIndex));
    },
    [updateNovel]
  );

  const deleteChapter = useCallback(
    (id: string) => {
      performSoftDelete((prev, branch, headHash) =>
        extractChapterForTrash(prev, id, branch, headHash)
      );
    },
    [performSoftDelete]
  );

  const assignSceneToChapter = useCallback(
    (sceneId: string, chapterId: string | null) => {
      updateNovel((d) => mutateAssignSceneToChapter(d, sceneId, chapterId));
    },
    [updateNovel]
  );

  const addSceneToChapter = useCallback(
    (sceneId: string, chapterId: string, targetIndex?: number) => {
      updateNovel((d) => mutateAddSceneToChapter(d, sceneId, chapterId, targetIndex));
    },
    [updateNovel]
  );

  const removeSceneFromChapter = useCallback(
    (sceneId: string, chapterId: string) => {
      updateNovel((d) => mutateRemoveSceneFromChapter(d, sceneId, chapterId));
    },
    [updateNovel]
  );

  const moveSceneBetweenChapters = useCallback(
    (sceneId: string, fromChapterId: string, toChapterId: string, targetIndex?: number) => {
      updateNovel((d) =>
        mutateMoveSceneBetweenChapters(d, sceneId, fromChapterId, toChapterId, targetIndex)
      );
    },
    [updateNovel]
  );

  const reorderSceneInChapter = useCallback(
    (chapterId: string, sceneId: string, dir: -1 | 1) => {
      updateNovel((d) => mutateReorderSceneInChapter(d, chapterId, sceneId, dir));
    },
    [updateNovel]
  );

  const forkAndUpdateSceneInChapter = useCallback(
    (
      chapterId: string,
      slotIndex: number,
      sceneId: string,
      patch: Partial<PlotCard>,
      variantLabel?: string
    ): PlotCard | null => {
      if (!repoRef.current?.data) return null;
      let forked: PlotCard | null = null;
      updateNovel((d) => {
        const res = mutateForkAndUpdateSceneInChapter(
          d,
          chapterId,
          slotIndex,
          sceneId,
          patch,
          variantLabel
        );
        forked = res.forked;
        return res.data;
      });
      return forked;
    },
    [updateNovel]
  );

  // Characters
  const addCharacter = useCallback(
    (partial?: Partial<Character>): Character | null => {
      const current = repoRef.current?.data;
      if (!current) return null;
      const ch = createCharacterEntity(current, partial);
      updateNovel((d) => mutateAddCharacter(d, ch));
      setInspector({ kind: 'character', id: ch.id });
      return ch;
    },
    [setInspector, updateNovel]
  );

  const updateCharacter = useCallback(
    (id: string, patch: Partial<Character>) => {
      updateNovel((d) => mutateUpdateCharacter(d, id, patch));
    },
    [updateNovel]
  );

  const deleteCharacter = useCallback(
    (id: string) => {
      const rec = performSoftDelete((prev, branch, headHash) =>
        extractCharacterForTrash(prev, id, branch, headHash)
      );
      if (rec) {
        setInspector((cur) => (cur?.kind === 'character' && cur.id === id ? null : cur));
      }
    },
    [performSoftDelete, setInspector]
  );

  const addRelation = useCallback(
    (
      sourceId: string,
      targetId: string,
      label: string,
      color = '#2B4C7E',
      dashed = false,
      description = ''
    ) => {
      if (sourceId === targetId) return;
      updateNovel((d) =>
        mutateAddRelation(d, sourceId, targetId, label, color, dashed, description)
      );
    },
    [updateNovel]
  );

  const updateRelation = useCallback(
    (id: string, patch: Partial<CharacterRelation>) => {
      updateNovel((d) => mutateUpdateRelation(d, id, patch));
    },
    [updateNovel]
  );

  const deleteRelation = useCallback(
    (id: string) => {
      updateNovel((d) => mutateDeleteRelation(d, id));
    },
    [updateNovel]
  );

  const batchUpdateCharacterPositions = useCallback(
    (positions: Record<string, Point2D>) => {
      updateNovel((d) => mutateBatchUpdateCharacterPositions(d, positions));
    },
    [updateNovel]
  );

  const addFactionRelation = useCallback(
    (
      sourceFaction: string,
      targetFaction: string,
      label: string,
      color = '#B84333',
      dashed = false,
      description = ''
    ) => {
      const src = sourceFaction.trim();
      const dst = targetFaction.trim();
      if (!src || !dst || src === dst) return;
      updateNovel((d) =>
        mutateAddFactionRelation(d, src, dst, label, color, dashed, description)
      );
    },
    [updateNovel]
  );

  const updateFactionRelation = useCallback(
    (id: string, patch: Partial<FactionRelation>) => {
      updateNovel((d) => mutateUpdateFactionRelation(d, id, patch));
    },
    [updateNovel]
  );

  const deleteFactionRelation = useCallback(
    (id: string) => {
      updateNovel((d) => mutateDeleteFactionRelation(d, id));
    },
    [updateNovel]
  );

  // World entries
  const addWorldEntry = useCallback(
    (partial?: Partial<WorldEntry>): WorldEntry | null => {
      if (!repoRef.current) return null;
      const entry = createWorldEntryEntity(partial);
      updateNovel((d) => mutateAddWorldEntry(d, entry));
      setInspector({ kind: 'world', id: entry.id });
      return entry;
    },
    [setInspector, updateNovel]
  );

  const updateWorldEntry = useCallback(
    (id: string, patch: Partial<WorldEntry>) => {
      updateNovel((d) => mutateUpdateWorldEntry(d, id, patch));
    },
    [updateNovel]
  );

  const deleteWorldEntry = useCallback(
    (id: string) => {
      const rec = performSoftDelete((prev, branch, headHash) =>
        extractWorldEntryForTrash(prev, id, branch, headHash)
      );
      if (rec) {
        setInspector((cur) => (cur?.kind === 'world' && cur.id === id ? null : cur));
      }
    },
    [performSoftDelete, setInspector]
  );

  // Foreshadowing threads CRUD
  const addForeshadowing = useCallback(
    (partial?: Partial<ForeshadowingThread>): ForeshadowingThread | null => {
      const cur = repoRef.current;
      if (!cur) return null;
      const created = createForeshadowingEntity(cur.data, partial);
      updateNovel((d) => mutateAddForeshadowing(d, created));
      return created;
    },
    [updateNovel]
  );

  const updateForeshadowing = useCallback(
    (id: string, patch: Partial<ForeshadowingThread>) => {
      updateNovel((d) => mutateUpdateForeshadowing(d, id, patch));
    },
    [updateNovel]
  );

  const deleteForeshadowing = useCallback(
    (id: string) => {
      performSoftDelete((prev, branch, headHash) =>
        extractForeshadowingForTrash(prev, id, branch, headHash)
      );
    },
    [performSoftDelete]
  );

  const addForeshadowingMilestone = useCallback(
    (threadId: string, sceneId: string, kind: ForeshadowingKind, note = '') => {
      updateNovel((d) => mutateAddForeshadowingMilestone(d, threadId, sceneId, kind, note));
    },
    [updateNovel]
  );

  const updateForeshadowingMilestone = useCallback(
    (threadId: string, milestoneId: string, patch: Partial<ForeshadowingMilestone>) => {
      updateNovel((d) => mutateUpdateForeshadowingMilestone(d, threadId, milestoneId, patch));
    },
    [updateNovel]
  );

  const deleteForeshadowingMilestone = useCallback(
    (threadId: string, milestoneId: string) => {
      updateNovel((d) => mutateDeleteForeshadowingMilestone(d, threadId, milestoneId));
    },
    [updateNovel]
  );

  // Scene character state changes CRUD
  const addSceneStateChange = useCallback(
    (sceneId: string, characterId: string, category: string, detail: string) => {
      updateNovel((d) => mutateAddSceneStateChange(d, sceneId, characterId, category, detail));
    },
    [updateNovel]
  );

  const updateSceneStateChange = useCallback(
    (sceneId: string, changeId: string, patch: Partial<CharacterStateChange>) => {
      updateNovel((d) => mutateUpdateSceneStateChange(d, sceneId, changeId, patch));
    },
    [updateNovel]
  );

  const deleteSceneStateChange = useCallback(
    (sceneId: string, changeId: string) => {
      updateNovel((d) => mutateDeleteSceneStateChange(d, sceneId, changeId));
    },
    [updateNovel]
  );

  // Scene world state changes CRUD
  const addSceneWorldStateChange = useCallback(
    (sceneId: string, worldId: string, category: string, detail: string) => {
      updateNovel((d) => mutateAddSceneWorldStateChange(d, sceneId, worldId, category, detail));
    },
    [updateNovel]
  );

  const updateSceneWorldStateChange = useCallback(
    (sceneId: string, changeId: string, patch: Partial<WorldStateChange>) => {
      updateNovel((d) => mutateUpdateSceneWorldStateChange(d, sceneId, changeId, patch));
    },
    [updateNovel]
  );

  const deleteSceneWorldStateChange = useCallback(
    (sceneId: string, changeId: string) => {
      updateNovel((d) => mutateDeleteSceneWorldStateChange(d, sceneId, changeId));
    },
    [updateNovel]
  );

  // Canvas Frames CRUD
  const addCanvasFrame = useCallback(
    (partial?: Partial<CanvasFrame>): CanvasFrame | null => {
      const cur = repoRef.current;
      if (!cur) return null;
      const created = createCanvasFrameEntity(cur.data, partial);
      updateNovel((d) => mutateAddCanvasFrame(d, created));
      return created;
    },
    [updateNovel]
  );

  const updateCanvasFrame = useCallback(
    (id: string, patch: Partial<CanvasFrame>) => {
      updateNovel((d) => mutateUpdateCanvasFrame(d, id, patch));
    },
    [updateNovel]
  );

  const deleteCanvasFrame = useCallback(
    (id: string) => {
      updateNovel((d) => mutateDeleteCanvasFrame(d, id));
    },
    [updateNovel]
  );

  // Local image asset upload & URL resolution
  const uploadAsset = useCallback(
    async (file: File): Promise<string | null> => {
      const cur = repoRef.current;
      try {
        const ref = await repoClient.saveImageAsset(cur?.projectPath ?? null, file);
        notify(
          tr('图片已保存到本地作品库资源目录', 'Image saved to local project assets'),
          'success'
        );
        return ref;
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        notify(tr(`保存图片失败：${errMsg}`, `Failed to save image: ${errMsg}`), 'error');
        return null;
      }
    },
    [notify, tr]
  );

  const resolveAssetUrl = useCallback((ref?: string): string => {
    return repoClient.resolveAssetUrl(repoRef.current?.projectPath ?? null, ref);
  }, []);

  // Evaluations (debounced disk write so typing in "作者的话" never blocks with fsync per keystroke)
  const updateBranchEvaluation = useCallback(
    async (branchName: string, evaluation: BranchEvaluation) => {
      const cur = repoRef.current;
      if (!cur) return;
      const nextMap: EvaluationMap = {
        ...cur.evaluations,
        [branchName]: { ...evaluation, branchName, updatedAt: new Date().toISOString() },
      };
      setRepo((r) => (r ? { ...r, evaluations: nextMap } : r));
      pendingEvalSaveRef.current = { projectPath: cur.projectPath, evaluations: nextMap };
      if (evalSaveTimerRef.current !== null) window.clearTimeout(evalSaveTimerRef.current);
      evalSaveTimerRef.current = window.setTimeout(() => {
        evalSaveTimerRef.current = null;
        const pending = pendingEvalSaveRef.current;
        if (!pending) return;
        pendingEvalSaveRef.current = null;
        void repoClient.saveEvaluations(pending.projectPath, pending.evaluations).catch((err) => {
          console.error('Failed to save branch evaluations', err);
        });
      }, 300);
    },
    []
  );

  // Git actions
  const commitSnapshot = useCallback(
    async (message: string) => {
      await waitPendingCheckout();
      const cur = repoRef.current;
      if (!cur) return;
      cancelPendingSave();
      try {
        const snap = await repoClient.commit(cur.projectPath, message, cur.data);
        putRefCache(snap.projectPath, snap.headHash, snap.headData);
        setRepo(snap);
        setSaveStatus('saved');
        setSaveError(null);
        const label = message.trim() || tr('更新大纲快照', 'Update outline snapshot');
        notify(tr(`已提交快照「${label}」`, `Committed snapshot "${label}"`), 'success');
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        notify(tr(`提交失败：${errMsg}`, `Commit failed: ${errMsg}`), 'error');
      }
    },
    [cancelPendingSave, notify, putRefCache, tr, waitPendingCheckout]
  );

  const createBranch = useCallback(
    async (branchName: string, fromRef?: string, commitFirstMsg?: string) => {
      await waitPendingCheckout();
      const cur = repoRef.current;
      if (!cur) return;
      if (commitFirstMsg) {
        cancelPendingSave();
      } else {
        await flushPendingSave();
      }
      try {
        const dataToCommit = commitFirstMsg
          ? { data: cur.data, message: commitFirstMsg }
          : undefined;
        const snap = await repoClient.createBranch(
          cur.projectPath,
          branchName,
          fromRef,
          dataToCommit
        );
        putRefCache(snap.projectPath, snap.headHash, snap.headData);
        setRepo(snap);
        setSaveStatus('saved');
        setSaveError(null);
        setInspector(null);
        const branchLabel = formatBranchDisplayName(snap.currentBranch, locale);
        notify(
          tr(
            `已创建并切换至平行剧情线「${branchLabel}」`,
            `Created and switched to branch "${branchLabel}"`
          ),
          'success'
        );
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        notify(tr(`创建分支失败：${errMsg}`, `Failed to create branch: ${errMsg}`), 'error');
      }
    },
    [cancelPendingSave, flushPendingSave, notify, putRefCache, setInspector, tr, waitPendingCheckout]
  );

  const checkoutBranch = useCallback(
    async (branchName: string, discardChangesFlag = false) => {
      await waitPendingCheckout();
      const cur = repoRef.current;
      if (!cur || cur.currentBranch === branchName) return;

      if (discardChangesFlag) {
        cancelPendingSave();
      } else {
        await flushPendingSave();
      }

      const freshCur = repoRef.current;
      if (!freshCur || freshCur.currentBranch === branchName) return;

      const prevBranchName = freshCur.currentBranch;
      const prevWasDirty = freshCur.isDirty;
      const targetBranch = freshCur.branches.find((b) => b.name === branchName);
      const cachedTargetData =
        targetBranch?.commitHash && !targetBranch.hasDraft
          ? refDataCacheRef.current.get(cacheKeyFor(freshCur.projectPath, targetBranch.commitHash))
          : undefined;

      const startEpoch = editEpochRef.current;
      const didOptimisticSwap = Boolean(cachedTargetData && targetBranch);

      if (didOptimisticSwap && cachedTargetData && targetBranch) {
        // 零延迟乐观切换（仅当目标分支无独立草稿时）：瞬间渲染目标分支，后端同步完成切换并自动暂存原分支草稿
        const optimisticSnap: RepoSnapshot = {
          ...freshCur,
          currentBranch: branchName,
          headHash: targetBranch.commitHash,
          isDirty: false,
          branches: freshCur.branches.map((b) => ({
            ...b,
            isCurrent: b.name === branchName,
            hasDraft:
              b.name === prevBranchName
                ? !discardChangesFlag && prevWasDirty
                : b.name === branchName
                  ? false
                  : b.hasDraft,
          })),
          commits: freshCur.commits.map((c) => ({
            ...c,
            isHead: c.hash === targetBranch.commitHash,
          })),
          data: cachedTargetData,
          headData: cachedTargetData,
        };
        setRepo(optimisticSnap);
        setSaveStatus('saved');
        setSaveError(null);
        clearHistory();
        setInspector(null);
      } else {
        setSwitchingBranch(branchName);
      }

      const runCheckout = (async () => {
        try {
          const snap = await repoClient.checkoutBranch(
            freshCur.projectPath,
            branchName,
            discardChangesFlag
          );
          putRefCache(snap.projectPath, snap.headHash, snap.headData);

          if (!didOptimisticSwap) {
            setRepo(snap);
            setSaveStatus('saved');
            setSaveError(null);
            clearHistory();
            setInspector(null);
          } else if (
            editEpochRef.current === startEpoch &&
            (snap.headHash !== targetBranch?.commitHash ||
              snap.currentBranch !== branchName ||
              snap.isDirty)
          ) {
            setRepo(snap);
          }

          const prevLabel = formatBranchDisplayName(prevBranchName, locale);
          const nextLabel = formatBranchDisplayName(branchName, locale);
          if (prevWasDirty && !discardChangesFlag && snap.isDirty) {
            notify(
              tr(
                `已自动保留「${prevLabel}」草稿，并恢复「${nextLabel}」的未存快照草稿`,
                `Stashed "${prevLabel}" draft and restored unsaved draft on "${nextLabel}"`
              ),
              'info'
            );
          } else if (prevWasDirty && !discardChangesFlag) {
            notify(
              tr(
                `已自动保留「${prevLabel}」草稿，并切换至「${nextLabel}」`,
                `Auto-saved draft on "${prevLabel}" and switched to "${nextLabel}"`
              ),
              'info'
            );
          } else if (snap.isDirty) {
            notify(
              tr(
                `已切换至「${nextLabel}」（已恢复上次未存快照的草稿）`,
                `Switched to "${nextLabel}" (restored working draft)`
              ),
              'info'
            );
          } else {
            notify(
              tr(`已切换至剧情线「${nextLabel}」`, `Switched to branch "${nextLabel}"`),
              'info'
            );
          }
        } catch (err) {
          if (didOptimisticSwap && editEpochRef.current === startEpoch) {
            setRepo(freshCur);
          }
          const errMsg = err instanceof Error ? err.message : String(err);
          notify(tr(`切换分支失败：${errMsg}`, `Failed to switch branch: ${errMsg}`), 'error');
        } finally {
          setSwitchingBranch(null);
        }
      })();

      pendingCheckoutRef.current = runCheckout;
      await runCheckout;
      if (pendingCheckoutRef.current === runCheckout) {
        pendingCheckoutRef.current = null;
      }
    },
    [
      cacheKeyFor,
      cancelPendingSave,
      clearHistory,
      flushPendingSave,
      notify,
      putRefCache,
      setInspector,
      tr,
      waitPendingCheckout,
    ]
  );

  const deleteBranch = useCallback(
    async (branchName: string) => {
      await waitPendingCheckout();
      const cur = repoRef.current;
      if (!cur) return;
      try {
        const snap = await repoClient.deleteBranch(cur.projectPath, branchName);
        setRepo(snap);
        const delLabel = formatBranchDisplayName(branchName, locale);
        notify(
          tr(`已删除剧情线「${delLabel}」`, `Deleted branch "${delLabel}"`),
          'info'
        );
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        notify(tr(`删除分支失败：${errMsg}`, `Failed to delete branch: ${errMsg}`), 'error');
      }
    },
    [notify, tr, waitPendingCheckout]
  );

  const mergeBranch = useCallback(
    async (sourceBranch: string): Promise<MergeResult | null> => {
      await waitPendingCheckout();
      await flushPendingSave();
      const cur = repoRef.current;
      if (!cur) return null;
      if (cur.isDirty) {
        const msg = tr(
          '当前分支还有未提交的大纲改动，请先「提交快照」或「放弃改动」后再合并。',
          'Current branch has uncommitted outline changes. Commit a snapshot or discard changes before merging.'
        );
        notify(msg, 'error');
        return { ok: false, message: msg };
      }
      try {
        const { result, snapshot } = await repoClient.mergeBranch(cur.projectPath, sourceBranch);
        putRefCache(snapshot.projectPath, snapshot.headHash, snapshot.headData);
        setRepo(snapshot);
        if (result.ok) {
          clearHistory();
          setSaveStatus('saved');
          setSaveError(null);
        }
        notify(result.message, result.ok ? 'success' : 'error');
        return result;
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        const msg = tr(`合并失败：${errMsg}`, `Merge failed: ${errMsg}`);
        notify(msg, 'error');
        return { ok: false, message: msg };
      }
    },
    [clearHistory, flushPendingSave, notify, putRefCache, tr, waitPendingCheckout]
  );

  const applySelectiveMerge = useCallback(
    async (mergedData: NovelData, sourceBranch: string, commitMessage?: string) => {
      await waitPendingCheckout();
      const cur = repoRef.current;
      if (!cur) return;
      cancelPendingSave();
      try {
        const msg =
          commitMessage?.trim() ||
          tr(
            `挑拣合并：从「${sourceBranch}」采纳选定剧情至「${cur.currentBranch}」`,
            `Selective merge: adopt selected changes from "${sourceBranch}" into "${cur.currentBranch}"`
          );
        const nextData: NovelData = {
          ...mergedData,
          meta: { ...mergedData.meta, updatedAt: new Date().toISOString() },
        };
        const snap = await repoClient.commit(cur.projectPath, msg, nextData);
        putRefCache(snap.projectPath, snap.headHash, snap.headData);
        setRepo(snap);
        setSaveStatus('saved');
        setSaveError(null);
        clearHistory();
        notify(
          tr('已完成可视化挑拣合并并提交快照', 'Selective merge completed and snapshot committed'),
          'success'
        );
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        notify(tr(`挑拣合并失败：${errMsg}`, `Selective merge failed: ${errMsg}`), 'error');
      }
    },
    [cancelPendingSave, clearHistory, notify, putRefCache, tr, waitPendingCheckout]
  );

  const discardChanges = useCallback(async () => {
    await waitPendingCheckout();
    const cur = repoRef.current;
    if (!cur) return;
    cancelPendingSave();
    const snap = await repoClient.discardChanges(cur.projectPath);
    putRefCache(snap.projectPath, snap.headHash, snap.headData);
    setRepo(snap);
    setSaveStatus('saved');
    setSaveError(null);
    clearHistory();
    setInspector(null);
    notify(
      tr('已还原当前分支未提交的改动', 'Discarded uncommitted changes on current branch'),
      'info'
    );
  }, [cancelPendingSave, clearHistory, notify, putRefCache, setInspector, tr, waitPendingCheckout]);

  const readRefData = useCallback(
    async (ref: string): Promise<NovelData> => {
      const cur = repoRef.current;
      if (!cur) throw new Error(tr('项目尚未加载', 'Project is not loaded yet'));

      // 直接命中当前分支（无需网络请求）
      if (ref === cur.currentBranch) {
        return cur.isDirty ? cur.data : cur.headData;
      }

      // 按 commitHash 查前端缓存（0ms，兼容 16 位 MiniGit hash 与 40 位 Git SHA）
      const matchedBranch = cur.branches.find((b) => b.name === ref);
      const targetHash = matchedBranch?.commitHash || (/^[0-9a-f]{16,40}$/i.test(ref) ? ref : '');
      if (targetHash) {
        const hit = refDataCacheRef.current.get(cacheKeyFor(cur.projectPath, targetHash));
        if (hit) return hit;
      }

      const data = await repoClient.readRefData(cur.projectPath, ref);
      if (targetHash) {
        putRefCache(cur.projectPath, targetHash, data);
      }
      return data;
    },
    [cacheKeyFor, putRefCache, tr]
  );

  const openLocalProject = useCallback(async (): Promise<boolean> => {
    await waitPendingCheckout();
    await flushPendingSave();
    try {
      const snap = await repoClient.openLocalFolder((folderName) => createBlankNovel(folderName));
      if (snap) {
        putRefCache(snap.projectPath, snap.headHash, snap.headData);
        clearExternalSyncConflict();
        setRepo(snap);
        setSaveStatus('saved');
        setSaveError(null);
        clearHistory();
        rememberVault(snap);
        setInspector(null);
        const title = snap.data.meta.title || snap.projectName;
        notify(tr(`已打开作品：《${title}》`, `Opened book: ${title}`), 'success');
        return true;
      }
      return false;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      notify(tr(`打开目录失败：${errMsg}`, `Failed to open folder: ${errMsg}`), 'error');
      return false;
    }
  }, [
    clearExternalSyncConflict,
    clearHistory,
    flushPendingSave,
    notify,
    putRefCache,
    rememberVault,
    setInspector,
    tr,
    waitPendingCheckout,
  ]);

  const createNewProject = useCallback(
    async (title: string) => {
      await flushPendingSave();
      try {
        const blank = createBlankNovel(title || '未命名长篇');
        const snap = await repoClient.createNewProject(blank);
        if (snap) {
          clearExternalSyncConflict();
          setRepo(snap);
          setSaveStatus('saved');
          setSaveError(null);
          clearHistory();
          rememberVault(snap);
          setInspector(null);
          notify(
            tr(
              `已创建新作品《${blank.meta.title}》`,
              `Created book "${blank.meta.title}"`
            ),
            'success'
          );
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        notify(tr(`创建作品失败：${errMsg}`, `Failed to create project: ${errMsg}`), 'error');
      }
    },
    [clearExternalSyncConflict, clearHistory, flushPendingSave, notify, rememberVault, setInspector, tr]
  );

  const createVaultInParent = useCallback(
    async (parentDir: string, title: string): Promise<boolean> => {
      await flushPendingSave();
      try {
        const cleanTitle = title.trim() || '未命名长篇';
        const blank = createBlankNovel(cleanTitle);
        const snap = await repoClient.createVaultInParent(parentDir, cleanTitle, blank);
        clearExternalSyncConflict();
        setRepo(snap);
        setSaveStatus('saved');
        setSaveError(null);
        clearHistory();
        rememberVault(snap);
        setInspector(null);
        notify(
          tr(
            `已新建作品《${cleanTitle}》`,
            `Created book "${cleanTitle}"`
          ),
          'success'
        );
        return true;
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        notify(tr(`创建作品失败：${errMsg}`, `Failed to create book: ${errMsg}`), 'error');
        return false;
      }
    },
    [clearExternalSyncConflict, clearHistory, flushPendingSave, notify, rememberVault, setInspector, tr]
  );

  const selectFolder = useCallback(async (mode: 'open' | 'create' = 'open') => {
    return repoClient.selectFolder(mode);
  }, []);

  const switchVault = useCallback(
    async (dirPath: string): Promise<boolean> => {
      await waitPendingCheckout();
      await flushPendingSave();
      try {
        const snap = await repoClient.openVaultAtPath(dirPath);
        putRefCache(snap.projectPath, snap.headHash, snap.headData);
        clearExternalSyncConflict();
        setRepo(snap);
        setSaveStatus('saved');
        setSaveError(null);
        clearHistory();
        rememberVault(snap);
        setInspector(null);
        const title = snap.data.meta.title || snap.projectName;
        notify(tr(`已切换作品：《${title}》`, `Switched book: ${title}`), 'info');
        return true;
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        notify(
          tr(
            `无法打开该作品（可能目录已移动或删除）：${errMsg}`,
            `Could not open book (folder may have been moved or deleted): ${errMsg}`
          ),
          'error'
        );
        return false;
      }
    },
    [
      clearExternalSyncConflict,
      clearHistory,
      flushPendingSave,
      notify,
      putRefCache,
      rememberVault,
      setInspector,
      tr,
      waitPendingCheckout,
    ]
  );

  const openDemoVault = useCallback(async (): Promise<boolean> => {
    await waitPendingCheckout();
    await flushPendingSave();
    try {
      const snap = await repoClient.openDemoVault();
      putRefCache(snap.projectPath, snap.headHash, snap.headData);
      clearExternalSyncConflict();
      setRepo(snap);
      setSaveStatus('saved');
      setSaveError(null);
      clearHistory();
      rememberVault(snap);
      setInspector(null);
      notify(
        tr(
          `已切换至演示作品：《${snap.data.meta.title}》`,
          `Switched to demo book: ${snap.data.meta.title}`
        ),
        'info'
      );
      return true;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      notify(tr(`打开演示库失败：${errMsg}`, `Failed to open demo project: ${errMsg}`), 'error');
      return false;
    }
  }, [
    clearExternalSyncConflict,
    clearHistory,
    flushPendingSave,
    notify,
    putRefCache,
    rememberVault,
    setInspector,
    tr,
    waitPendingCheckout,
  ]);

  const removeVaultFromList = useCallback((dirPath: string) => {
    setVaults((prev) => {
      const next = prev.filter((v) => v.path.toLowerCase() !== dirPath.toLowerCase());
      saveVaultsList(next);
      return next;
    });
  }, []);

  const renameVault = useCallback(
    async (dirPath: string, newTitle: string): Promise<boolean> => {
      const clean = newTitle.trim();
      if (!clean) return false;
      await waitPendingCheckout();
      await flushPendingSave();
      try {
        const res = await repoClient.renameProject(dirPath, clean);
        const oldLower = dirPath.toLowerCase();
        if (res) {
          setVaults((prev) => {
            const next = prev.map((v) =>
              v.path.toLowerCase() === oldLower
                ? { ...v, path: res.newPath, name: clean, lastOpenedAt: new Date().toISOString() }
                : v
            );
            saveVaultsList(next);
            return next;
          });
          if ((repoRef.current?.projectPath ?? '').toLowerCase() === oldLower) {
            putRefCache(res.newPath, res.snapshot.headHash, res.snapshot.headData);
            setRepo(res.snapshot);
            setSaveStatus('saved');
            setSaveError(null);
          }
          notify(tr(`已重命名作品为《${clean}》`, `Renamed project to "${clean}"`), 'success');
          return true;
        }
        // Fallback when running in browser preview without host filesystem
        if ((repoRef.current?.projectPath ?? '').toLowerCase() === oldLower) {
          updateNovel((d) => ({ ...d, meta: { ...d.meta, title: clean } }));
          setVaults((prev) => {
            const next = prev.map((v) =>
              v.path.toLowerCase() === oldLower ? { ...v, name: clean } : v
            );
            saveVaultsList(next);
            return next;
          });
          notify(tr(`已重命名作品为《${clean}》`, `Renamed project to "${clean}"`), 'success');
          return true;
        }
        return false;
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        notify(tr(`重命名失败：${errMsg}`, `Rename failed: ${errMsg}`), 'error');
        return false;
      }
    },
    [flushPendingSave, notify, putRefCache, tr, updateNovel, waitPendingCheckout]
  );

  const revealVaultFolder = useCallback(async (dirPath: string) => {
    await repoClient.revealFolder(dirPath);
  }, []);

  const restoreBookTrashRecord = useCallback(
    async (trashId: string, strategy: RestoreConflictStrategy = 'duplicate') => {
      const curRepo = repoRef.current;
      if (!curRepo) return;
      const record = bookTrashRecordsRef.current.find((r) => r.trashId === trashId);
      if (!record) return;

      let result: RestoreResult | null = null;
      updateNovel((prev) => {
        const res = restoreBookRecord(prev, record, strategy);
        result = res;
        return res.nextData;
      });
      if (!result) return;
      const resolvedResult: RestoreResult = result;

      const nextTrash = bookTrashRecordsRef.current.filter((r) => r.trashId !== trashId);
      bookTrashRecordsRef.current = nextTrash;
      setBookTrashRecords(nextTrash);

      const dir = resolveBookTrashDir(
        curRepo.projectPath,
        curRepo.data.meta.title || curRepo.projectName
      );
      await saveBookTrashForDir(dir, nextTrash);
      notify(trRef.current(resolvedResult.summaryZh, resolvedResult.summaryEn), 'success');
    },
    [notify, saveBookTrashForDir, updateNovel]
  );

  const permanentlyDeleteBookTrashRecord = useCallback(
    async (
      trashId: string,
      options?: { trashManuscriptFile?: boolean; removeChapterGit?: boolean }
    ) => {
      const curRepo = repoRef.current;
      if (!curRepo) return;
      const record = bookTrashRecordsRef.current.find((r) => r.trashId === trashId);
      if (!record) return;

      const dir = resolveBookTrashDir(
        curRepo.projectPath,
        curRepo.data.meta.title || curRepo.projectName
      );
      const bridge = getTrashBridge();

      if (
        record.entityKind === 'chapter' &&
        (options?.trashManuscriptFile || options?.removeChapterGit)
      ) {
        const refs = await bridge.checkChapterAssetRefs(
          dir,
          record.entity.id,
          record.entity.linkedNotePath,
          record.entity.manuscriptGitId
        );
        if (
          options.trashManuscriptFile &&
          refs.linkedNotePath &&
          refs.noteExists &&
          refs.noteReferencedByBranches.length === 0 &&
          bridge.trashManuscriptFile
        ) {
          await bridge.trashManuscriptFile(refs.linkedNotePath);
        }
        if (
          options.removeChapterGit &&
          refs.manuscriptGitId &&
          refs.gitDirExists &&
          refs.gitReferencedByBranches.length === 0 &&
          bridge.removeChapterGitDir
        ) {
          await bridge.removeChapterGitDir(dir, refs.manuscriptGitId);
        }
      }

      permanentlyDeletedTrashIdsRef.current.add(trashId);
      const nextTrash = bookTrashRecordsRef.current.filter((r) => r.trashId !== trashId);
      bookTrashRecordsRef.current = nextTrash;
      setBookTrashRecords(nextTrash);
      await saveBookTrashForDir(dir, nextTrash);

      notify(
        trRef.current(
          `已彻底删除「${record.title}」`,
          `Permanently deleted "${record.title}"`
        ),
        'info'
      );
    },
    [notify, saveBookTrashForDir]
  );

  const clearBookTrash = useCallback(async () => {
    const curRepo = repoRef.current;
    if (!curRepo) return;
    if (bookTrashRecordsRef.current.length === 0) return;

    const dir = resolveBookTrashDir(
      curRepo.projectPath,
      curRepo.data.meta.title || curRepo.projectName
    );
    for (const r of bookTrashRecordsRef.current) {
      permanentlyDeletedTrashIdsRef.current.add(r.trashId);
    }
    bookTrashRecordsRef.current = [];
    setBookTrashRecords([]);
    await saveBookTrashForDir(dir, []);

    notify(
      trRef.current(
        '已清空当前作品废稿箱（正文笔记与版本历史均保留完好）',
        'Cleared book trash (manuscript notes and version history preserved)'
      ),
      'info'
    );
  }, [notify, saveBookTrashForDir]);

  const checkChapterTrashRefs = useCallback(
    async (record: BookTrashRecord): Promise<ChapterExternalAssetRefs | null> => {
      if (record.entityKind !== 'chapter') return null;
      const curRepo = repoRef.current;
      if (!curRepo) return null;
      const dir = resolveBookTrashDir(
        curRepo.projectPath,
        curRepo.data.meta.title || curRepo.projectName
      );
      return getTrashBridge().checkChapterAssetRefs(
        dir,
        record.entity.id,
        record.entity.linkedNotePath,
        record.entity.manuscriptGitId
      );
    },
    []
  );

  const exportCurrentMarkdown = useCallback(async () => {
    const cur = repoRef.current;
    if (!cur) return;
    const md = generateOutlineMarkdown(cur.data, cur.currentBranch);
    const safeTitle = (cur.data.meta.title || 'outline').replace(/[\\/:*?"<>|]/g, '_');
    const safeBranch = cur.currentBranch.replace(/\//g, '-');
    const saved = await repoClient.exportMarkdown(
      cur.projectPath,
      md,
      `${safeTitle}-${safeBranch}.md`
    );
    if (saved) {
      notify(tr(`已导出大纲至 ${saved}`, `Exported outline to ${saved}`), 'success');
    }
  }, [notify, tr]);

  const saveSyncValue = useMemo<NovelSaveSyncContextValue>(
    () => ({
      saveStatus,
      saveError,
      retrySave,
      flushSaveNow,
      externalSyncConflict,
      resolveExternalSyncConflict,
    }),
    [
      saveStatus,
      saveError,
      retrySave,
      flushSaveNow,
      externalSyncConflict,
      resolveExternalSyncConflict,
    ]
  );

  const trashValue = useMemo<NovelTrashContextValue>(
    () => ({
      bookTrashRecords,
      restoreBookTrashRecord,
      permanentlyDeleteBookTrashRecord,
      clearBookTrash,
      checkChapterTrashRefs,
    }),
    [
      bookTrashRecords,
      restoreBookTrashRecord,
      permanentlyDeleteBookTrashRecord,
      clearBookTrash,
      checkChapterTrashRefs,
    ]
  );

  const coreValue = useMemo<NovelCoreContextValue>(
    () => ({
      repo,
      loading,
      initError,
      retryInitialize: runInitialize,
      flushSaveNow,
      updateNovel,
      canUndo,
      canRedo,
      undoCount,
      redoCount,
      undo,
      redo,
      updateAxisLabels,
      addAct,
      updateAct,
      moveAct,
      deleteAct,
      addTrack,
      updateTrack,
      moveTrack,
      deleteTrack,
      addPlotCard,
      updatePlotCard,
      deletePlotCard,
      createSceneVariant,
      linkSceneAsVariant,
      unlinkSceneVariant,
      addPlotEdge,
      updatePlotEdge,
      deletePlotEdge,
      addChapter,
      updateChapter,
      moveChapter,
      reorderChapterToIndex,
      deleteChapter,
      assignSceneToChapter,
      addSceneToChapter,
      removeSceneFromChapter,
      moveSceneBetweenChapters,
      reorderSceneInChapter,
      forkAndUpdateSceneInChapter,
      addCharacter,
      updateCharacter,
      deleteCharacter,
      addRelation,
      updateRelation,
      deleteRelation,
      batchUpdateCharacterPositions,
      addFactionRelation,
      updateFactionRelation,
      deleteFactionRelation,
      addWorldEntry,
      updateWorldEntry,
      deleteWorldEntry,
      addForeshadowing,
      updateForeshadowing,
      deleteForeshadowing,
      addForeshadowingMilestone,
      updateForeshadowingMilestone,
      deleteForeshadowingMilestone,
      addSceneStateChange,
      updateSceneStateChange,
      deleteSceneStateChange,
      addSceneWorldStateChange,
      updateSceneWorldStateChange,
      deleteSceneWorldStateChange,
      addCanvasFrame,
      updateCanvasFrame,
      deleteCanvasFrame,
      uploadAsset,
      resolveAssetUrl,
      updateBranchEvaluation,
      switchingBranch,
      commitSnapshot,
      createBranch,
      checkoutBranch,
      deleteBranch,
      mergeBranch,
      applySelectiveMerge,
      discardChanges,
      readRefData,
      openLocalProject,
      createNewProject,
      createVaultInParent,
      selectFolder,
      exportCurrentMarkdown,
      vaults,
      switchVault,
      renameVault,
      openDemoVault,
      removeVaultFromList,
      revealVaultFolder,
    }),
    [
      repo,
      loading,
      initError,
      runInitialize,
      flushSaveNow,
      updateNovel,
      canUndo,
      canRedo,
      undoCount,
      redoCount,
      undo,
      redo,
      updateAxisLabels,
      addAct,
      updateAct,
      moveAct,
      deleteAct,
      addTrack,
      updateTrack,
      moveTrack,
      deleteTrack,
      addPlotCard,
      updatePlotCard,
      deletePlotCard,
      createSceneVariant,
      linkSceneAsVariant,
      unlinkSceneVariant,
      addPlotEdge,
      updatePlotEdge,
      deletePlotEdge,
      addChapter,
      updateChapter,
      moveChapter,
      reorderChapterToIndex,
      deleteChapter,
      assignSceneToChapter,
      addSceneToChapter,
      removeSceneFromChapter,
      moveSceneBetweenChapters,
      reorderSceneInChapter,
      forkAndUpdateSceneInChapter,
      addCharacter,
      updateCharacter,
      deleteCharacter,
      addRelation,
      updateRelation,
      deleteRelation,
      batchUpdateCharacterPositions,
      addFactionRelation,
      updateFactionRelation,
      deleteFactionRelation,
      addWorldEntry,
      updateWorldEntry,
      deleteWorldEntry,
      addForeshadowing,
      updateForeshadowing,
      deleteForeshadowing,
      addForeshadowingMilestone,
      updateForeshadowingMilestone,
      deleteForeshadowingMilestone,
      addSceneStateChange,
      updateSceneStateChange,
      deleteSceneStateChange,
      addSceneWorldStateChange,
      updateSceneWorldStateChange,
      deleteSceneWorldStateChange,
      addCanvasFrame,
      updateCanvasFrame,
      deleteCanvasFrame,
      uploadAsset,
      resolveAssetUrl,
      updateBranchEvaluation,
      switchingBranch,
      commitSnapshot,
      createBranch,
      checkoutBranch,
      deleteBranch,
      mergeBranch,
      applySelectiveMerge,
      discardChanges,
      readRefData,
      openLocalProject,
      createNewProject,
      createVaultInParent,
      selectFolder,
      exportCurrentMarkdown,
      vaults,
      switchVault,
      renameVault,
      openDemoVault,
      removeVaultFromList,
      revealVaultFolder,
    ]
  );

  return (
    <NovelCoreContext.Provider value={coreValue}>
      <NovelSaveSyncContext.Provider value={saveSyncValue}>
        <NovelTrashContext.Provider value={trashValue}>{children}</NovelTrashContext.Provider>
      </NovelSaveSyncContext.Provider>
    </NovelCoreContext.Provider>
  );
};

export const NovelProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <WorkbenchUIProvider>
      <NovelCoreProvider>{children}</NovelCoreProvider>
    </WorkbenchUIProvider>
  );
};

export function useNovelCore(): NovelCoreContextValue {
  const ctx = useContext(NovelCoreContext);
  if (!ctx) throw new Error('useNovelCore must be used within NovelProvider');
  return ctx;
}

export function useNovelSaveSync(): NovelSaveSyncContextValue {
  const ctx = useContext(NovelSaveSyncContext);
  if (!ctx) throw new Error('useNovelSaveSync must be used within NovelProvider');
  return ctx;
}

export function useNovelTrash(): NovelTrashContextValue {
  const ctx = useContext(NovelTrashContext);
  if (!ctx) throw new Error('useNovelTrash must be used within NovelProvider');
  return ctx;
}

export function useNovelData(): NovelDataContextValue {
  const core = useNovelCore();
  const saveSync = useNovelSaveSync();
  const trash = useNovelTrash();
  return useMemo(
    () => ({ ...core, ...saveSync, ...trash }),
    [core, saveSync, trash]
  );
}

export function useNovel(): NovelContextValue {
  const data = useNovelData();
  const ui = useWorkbenchUI();
  return useMemo(() => ({ ...data, ...ui }), [data, ui]);
}
