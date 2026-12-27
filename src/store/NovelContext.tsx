import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createBlankNovel } from '../data/demoNovel';
import { backupClient, type WebDavConfigPublic } from '../lib/backupClient';
import { makeId } from '../lib/id';
import { generateOutlineMarkdown } from '../lib/markdownExport';
import { repoClient } from '../lib/repoClient';
import { useSettings } from './SettingsContext';
import type {
  AxisLabels,
  BranchEvaluation,
  CanvasFrame,
  Chapter,
  Character,
  CharacterRelation,
  CharacterStateChange,
  EvaluationMap,
  ForeshadowingKind,
  ForeshadowingMilestone,
  ForeshadowingThread,
  InspectorTarget,
  MergeResult,
  NovelData,
  PlotCard,
  PlotEdge,
  RepoSnapshot,
  SceneSubView,
  TimelineAct,
  TimelineTrack,
  VaultRecord,
  ViewMode,
  WorldEntry,
} from '../types/novel';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

interface NovelContextValue {
  repo: RepoSnapshot | null;
  loading: boolean;
  viewMode: ViewMode;
  setViewMode: (v: ViewMode) => void;
  sceneSubView: SceneSubView;
  setSceneSubView: (v: SceneSubView) => void;
  openScenesView: (sub?: SceneSubView) => void;
  inspector: InspectorTarget;
  setInspector: (t: InspectorTarget) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  toast: ToastMessage | null;
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  saveStatus: 'saved' | 'saving' | 'error';
  saveError: string | null;
  retrySave: () => Promise<void>;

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
  addPlotEdge: (sourceId: string, targetId: string, label?: string, color?: string, dashed?: boolean) => void;
  updatePlotEdge: (id: string, patch: Partial<PlotEdge>) => void;
  deletePlotEdge: (id: string) => void;

  // Chapters (composed of ordered scenes)
  addChapter: (title?: string) => Chapter | null;
  updateChapter: (id: string, patch: Partial<Chapter>) => void;
  moveChapter: (id: string, dir: -1 | 1) => void;
  deleteChapter: (id: string) => void;
  assignSceneToChapter: (sceneId: string, chapterId: string | null) => void;
  reorderSceneInChapter: (chapterId: string, sceneId: string, dir: -1 | 1) => void;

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
  addSceneStateChange: (sceneId: string, characterId: string, category: string, detail: string) => void;
  updateSceneStateChange: (sceneId: string, changeId: string, patch: Partial<CharacterStateChange>) => void;
  deleteSceneStateChange: (sceneId: string, changeId: string) => void;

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
  applySelectiveMerge: (mergedData: NovelData, sourceBranch: string, commitMessage?: string) => Promise<void>;
  discardChanges: () => Promise<void>;
  readRefData: (ref: string) => Promise<NovelData>;
  openLocalProject: () => Promise<boolean>;
  createNewProject: (title: string) => Promise<void>;
  createVaultInParent: (parentDir: string, title: string) => Promise<boolean>;
  selectFolder: (mode?: 'open' | 'create') => Promise<string | null>;
  exportCurrentMarkdown: () => Promise<void>;

  // Obsidian-style Vault Switcher
  vaults: VaultRecord[];
  vaultModalOpen: boolean;
  setVaultModalOpen: (open: boolean) => void;
  switchVault: (dirPath: string) => Promise<boolean>;
  openDemoVault: () => Promise<boolean>;
  removeVaultFromList: (dirPath: string) => void;
  revealVaultFolder: (dirPath: string) => Promise<void>;

  // WebDAV Cloud Backup
  cloudBackupStatus: 'idle' | 'syncing' | 'ok' | 'error';
  cloudBackupConfig: WebDavConfigPublic | null;
  refreshCloudBackupConfig: () => Promise<WebDavConfigPublic | null>;
  triggerCloudBackup: (silent?: boolean) => Promise<boolean>;
  applyRestoredSnapshot: (snap: RepoSnapshot, reloadInspirations?: boolean) => Promise<void>;

  // Quick modal triggers
  whatIfSeed: { title: string; suggestedBranch: string } | null;
  openWhatIfModal: (title: string, suggestedBranch: string) => void;
  closeWhatIfModal: () => void;
}

const NovelContext = createContext<NovelContextValue | null>(null);

const TRACK_COLORS = ['#2B4C7E', '#C04A3A', '#4E7A65', '#B57B2C', '#735D78', '#3B6E8C'];
const CHAR_COLORS = ['#2B4C7E', '#4E7A65', '#9E3A2F', '#B57B2C', '#735D78', '#2E6F7E'];
const VAULTS_STORAGE_KEY = 'inkbranch_vaults_v1';

function loadSavedVaults(): VaultRecord[] {
  try {
    const raw = localStorage.getItem(VAULTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as VaultRecord[]) : [];
  } catch {
    return [];
  }
}

function saveVaultsList(list: VaultRecord[]): void {
  try {
    localStorage.setItem(VAULTS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

export const NovelProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { settings } = useSettings();
  const [repo, setRepo] = useState<RepoSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    settings.defaultStartView === 'last' ? 'scenes' : settings.defaultStartView
  );
  const [sceneSubView, setSceneSubView] = useState<SceneSubView>(
    () => settings.defaultSceneSubView || 'timeline'
  );
  const openScenesView = useCallback((sub?: SceneSubView) => {
    setViewMode('scenes');
    if (sub) setSceneSubView(sub);
  }, []);
  const [inspector, setInspector] = useState<InspectorTarget>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [whatIfSeed, setWhatIfSeed] = useState<{ title: string; suggestedBranch: string } | null>(null);
  const [vaults, setVaults] = useState<VaultRecord[]>(() => loadSavedVaults());
  const [vaultModalOpen, setVaultModalOpen] = useState(false);

  const theme =
    settings.themePreset === 'study-dark' || settings.themePreset === 'obsidian-dark'
      ? 'dark'
      : 'light';
  const toggleTheme = useCallback(() => {}, []);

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

  const saveTimerRef = useRef<number | null>(null);
  const pendingSaveRef = useRef<{ projectPath: string | null; data: NovelData } | null>(null);
  const evalSaveTimerRef = useRef<number | null>(null);
  const pendingEvalSaveRef = useRef<{ projectPath: string | null; evaluations: EvaluationMap } | null>(null);
  const repoRef = useRef<RepoSnapshot | null>(null);
  repoRef.current = repo;
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [switchingBranch, setSwitchingBranch] = useState<string | null>(null);
  const [cloudBackupStatus, setCloudBackupStatus] = useState<'idle' | 'syncing' | 'ok' | 'error'>('idle');
  const [cloudBackupConfig, setCloudBackupConfig] = useState<WebDavConfigPublic | null>(null);
  const cloudBackupConfigRef = useRef<WebDavConfigPublic | null>(null);
  cloudBackupConfigRef.current = cloudBackupConfig;
  const cloudSyncInFlightRef = useRef<boolean>(false);

  // 前端按 (projectPath, commitHash) 缓存不可变的分支快照，切换分支与 Diff 对比零延迟命中
  const refDataCacheRef = useRef<Map<string, NovelData>>(new Map());
  const editEpochRef = useRef<number>(0);
  const pendingCheckoutRef = useRef<Promise<void> | null>(null);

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
      if (cache.size > 48) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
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

  // Multi-step Undo / Redo history stack
  const [historyState, setHistoryState] = useState<{ past: NovelData[]; future: NovelData[] }>({
    past: [],
    future: [],
  });
  const lastHistoryPushRef = useRef<number>(0);

  const clearHistory = useCallback(() => {
    setHistoryState({ past: [], future: [] });
    lastHistoryPushRef.current = 0;
  }, []);

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = Date.now();
    setToast({ id, text, tone });
    window.setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur));
    }, 3400);
  }, []);

  useEffect(() => {
    let mounted = true;
    repoClient
      .initialize()
      .then(async (snap) => {
        if (!mounted) return;
        putRefCache(snap.projectPath, snap.headHash, snap.headData);
        setRepo(snap);
        rememberVault(snap);
        if (repoClient.isObsidian()) {
          const obsBooks = await repoClient.listObsidianBooks().catch(() => []);
          if (mounted && obsBooks.length > 0) {
            setVaults((prev) => {
              const map = new Map<string, VaultRecord>();
              for (const v of prev) map.set(v.path.toLowerCase(), v);
              for (const b of obsBooks) {
                const k = b.path.toLowerCase();
                if (!map.has(k)) {
                  map.set(k, { path: b.path, name: b.name, lastOpenedAt: new Date().toISOString() });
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
        setLoading(false);
      })
      .catch((err) => {
        if (mounted) {
          notify(`初始化项目失败：${err instanceof Error ? err.message : String(err)}`, 'error');
          setLoading(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, [notify, putRefCache, rememberVault]);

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
    const missing = cur.branches
      .filter(
        (b) =>
          !b.isCurrent &&
          b.commitHash &&
          !refDataCacheRef.current.has(cacheKeyFor(projectPath, b.commitHash))
      )
      .slice(0, 6);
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
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    pendingSaveRef.current = null;
  }, []);

  const executeSaveNow = useCallback(async (projectPath: string | null, data: NovelData) => {
    setSaveStatus('saving');
    try {
      const res = await repoClient.saveWorkingData(projectPath, data);
      setSaveStatus('saved');
      setSaveError(null);
      setRepo((cur) =>
        cur && cur.projectPath === projectPath ? { ...cur, isDirty: res.isDirty } : cur
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setSaveStatus('error');
      setSaveError(msg);
      console.error('Failed to auto-save working data', err);
    }
  }, []);

  const flushPendingSave = useCallback(async () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (evalSaveTimerRef.current) {
      window.clearTimeout(evalSaveTimerRef.current);
      evalSaveTimerRef.current = null;
    }
    const pendingEval = pendingEvalSaveRef.current;
    if (pendingEval) {
      pendingEvalSaveRef.current = null;
      await repoClient.saveEvaluations(pendingEval.projectPath, pendingEval.evaluations).catch(() => {});
    }
    const pending = pendingSaveRef.current;
    if (!pending) return;
    pendingSaveRef.current = null;
    await executeSaveNow(pending.projectPath, pending.data);
  }, [executeSaveNow]);

  const retrySave = useCallback(async () => {
    const cur = repoRef.current;
    if (!cur) return;
    pendingSaveRef.current = null;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    await executeSaveNow(cur.projectPath, cur.data);
  }, [executeSaveNow]);

  // 供 WinForms 关闭窗口时调用 & 浏览器 beforeunload 兜底保存
  useEffect(() => {
    const win = window as unknown as { __INKBRANCH_FLUSH__?: () => Promise<void> };
    win.__INKBRANCH_FLUSH__ = flushPendingSave;
    const onBeforeUnload = () => {
      if (pendingSaveRef.current || pendingEvalSaveRef.current) {
        void flushPendingSave();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      delete win.__INKBRANCH_FLUSH__;
    };
  }, [flushPendingSave]);

  const persistWorking = useCallback(
    (projectPath: string | null, nextData: NovelData) => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      pendingSaveRef.current = { projectPath, data: nextData };
      setSaveStatus('saving');
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        const pending = pendingSaveRef.current;
        if (!pending) return;
        pendingSaveRef.current = null;
        void executeSaveNow(pending.projectPath, pending.data);
      }, settings.autoSaveDelayMs || 250);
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
      const shouldPushNew = now - lastHistoryPushRef.current > 650;
      lastHistoryPushRef.current = now;
      editEpochRef.current += 1;

      setRepo((prev) => (prev ? { ...prev, data: stampedData, isDirty: true } : prev));
      setHistoryState((h) => {
        if (!shouldPushNew && h.past.length > 0) {
          return { past: h.past, future: [] };
        }
        const nextPast = [...h.past, prevSnapshot];
        if (nextPast.length > 60) nextPast.shift();
        return { past: nextPast, future: [] };
      });
      persistWorking(curRepo.projectPath, stampedData);
    },
    [persistWorking]
  );

  const undo = useCallback(() => {
    const curRepo = repoRef.current;
    if (!curRepo) return;
    let restored: NovelData | null = null;
    setHistoryState((h) => {
      if (h.past.length === 0) return h;
      restored = h.past[h.past.length - 1];
      const nextPast = h.past.slice(0, -1);
      const nextFuture = [curRepo.data, ...h.future].slice(0, 60);
      lastHistoryPushRef.current = 0;
      return { past: nextPast, future: nextFuture };
    });
    if (restored) {
      const target = restored;
      editEpochRef.current += 1;
      setRepo((prev) => (prev ? { ...prev, data: target, isDirty: true } : prev));
      persistWorking(curRepo.projectPath, target);
    }
  }, [persistWorking]);

  const redo = useCallback(() => {
    const curRepo = repoRef.current;
    if (!curRepo) return;
    let restored: NovelData | null = null;
    setHistoryState((h) => {
      if (h.future.length === 0) return h;
      const [nextData, ...restFuture] = h.future;
      restored = nextData;
      const nextPast = [...h.past, curRepo.data].slice(-60);
      lastHistoryPushRef.current = 0;
      return { past: nextPast, future: restFuture };
    });
    if (restored) {
      const target = restored;
      editEpochRef.current += 1;
      setRepo((prev) => (prev ? { ...prev, data: target, isDirty: true } : prev));
      persistWorking(curRepo.projectPath, target);
    }
  }, [persistWorking]);

  // Custom axis labels (horizontal columns & vertical rows)
  const updateAxisLabels = useCallback(
    (patch: Partial<AxisLabels>) => {
      updateNovel((d) => ({
        ...d,
        axisLabels: {
          columnLabel: d.axisLabels?.columnLabel || '卷 / 篇章',
          rowLabel: d.axisLabels?.rowLabel || '线索 / 视角',
          ...patch,
        },
      }));
    },
    [updateNovel]
  );

  // Horizontal columns (acts)
  const addAct = useCallback(
    (name?: string) => {
      updateNovel((d) => {
        const idx = d.acts.length + 1;
        const colLabel = d.axisLabels?.columnLabel || '卷';
        const newAct: TimelineAct = {
          id: makeId('act'),
          name: name || `${colLabel} ${idx}`,
          timeframe: '',
          order: d.acts.length,
          description: '',
        };
        return { ...d, acts: [...d.acts, newAct] };
      });
    },
    [updateNovel]
  );

  const updateAct = useCallback(
    (id: string, patch: Partial<TimelineAct>) => {
      updateNovel((d) => ({
        ...d,
        acts: d.acts.map((a) => (a.id === id ? { ...a, ...patch } : a)),
      }));
    },
    [updateNovel]
  );

  const moveAct = useCallback(
    (id: string, dir: -1 | 1) => {
      updateNovel((d) => {
        const sorted = [...d.acts].sort((a, b) => a.order - b.order);
        const idx = sorted.findIndex((a) => a.id === id);
        const targetIdx = idx + dir;
        if (idx === -1 || targetIdx < 0 || targetIdx >= sorted.length) return d;
        const [item] = sorted.splice(idx, 1);
        sorted.splice(targetIdx, 0, item);
        return {
          ...d,
          acts: sorted.map((a, i) => ({ ...a, order: i })),
        };
      });
    },
    [updateNovel]
  );

  const deleteAct = useCallback(
    (id: string) => {
      updateNovel((d) => {
        if (d.acts.length <= 1) return d;
        const remaining = d.acts.filter((a) => a.id !== id);
        const fallbackActId = remaining[0].id;
        return {
          ...d,
          acts: remaining,
          plotCards: d.plotCards.map((c) => (c.actId === id ? { ...c, actId: fallbackActId } : c)),
        };
      });
    },
    [updateNovel]
  );

  // Vertical rows (tracks)
  const addTrack = useCallback(
    (name?: string) => {
      updateNovel((d) => {
        const rowLabel = d.axisLabels?.rowLabel || '线索';
        const newTrack: TimelineTrack = {
          id: makeId('track'),
          name: name || `${rowLabel} ${d.tracks.length + 1}`,
          color: TRACK_COLORS[d.tracks.length % TRACK_COLORS.length],
          order: d.tracks.length,
          description: '',
        };
        return { ...d, tracks: [...d.tracks, newTrack] };
      });
    },
    [updateNovel]
  );

  const updateTrack = useCallback(
    (id: string, patch: Partial<TimelineTrack>) => {
      updateNovel((d) => ({
        ...d,
        tracks: d.tracks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      }));
    },
    [updateNovel]
  );

  const moveTrack = useCallback(
    (id: string, dir: -1 | 1) => {
      updateNovel((d) => {
        const sorted = [...d.tracks].sort((a, b) => a.order - b.order);
        const idx = sorted.findIndex((t) => t.id === id);
        const targetIdx = idx + dir;
        if (idx === -1 || targetIdx < 0 || targetIdx >= sorted.length) return d;
        const [item] = sorted.splice(idx, 1);
        sorted.splice(targetIdx, 0, item);
        return {
          ...d,
          tracks: sorted.map((t, i) => ({ ...t, order: i })),
        };
      });
    },
    [updateNovel]
  );

  const deleteTrack = useCallback(
    (id: string) => {
      updateNovel((d) => {
        if (d.tracks.length <= 1) return d;
        const remaining = d.tracks.filter((t) => t.id !== id);
        const fallbackTrackId = remaining[0].id;
        return {
          ...d,
          tracks: remaining,
          plotCards: d.plotCards.map((c) => (c.trackId === id ? { ...c, trackId: fallbackTrackId } : c)),
        };
      });
    },
    [updateNovel]
  );

  // Plot Cards
  const addPlotCard = useCallback(
    (partial?: Partial<PlotCard>): PlotCard | null => {
      const current = repoRef.current?.data;
      if (!current) return null;
      const actId = partial?.actId !== undefined ? partial.actId : (current.acts[0]?.id ?? '');
      const trackId = partial?.trackId !== undefined ? partial.trackId : (current.tracks[0]?.id ?? '');
      const actIndex = actId
        ? Math.max(0, current.acts.findIndex((a) => a.id === actId))
        : 0;
      const trackIndex = trackId
        ? Math.max(0, current.tracks.findIndex((t) => t.id === trackId))
        : 0;
      const siblings = current.plotCards.filter((c) => c.actId === actId && c.trackId === trackId);

      const isUnassigned = !actId || !trackId;
      const maxExistingY = current.plotCards.reduce(
        (m, c) => Math.max(m, c.position?.y ?? 0),
        0
      );
      const unassignedIndex = current.plotCards.filter((c) => !c.actId || !c.trackId).length;
      const defaultPos = isUnassigned
        ? {
            x: 80 + (unassignedIndex % 4) * 300,
            y: Math.max(580, maxExistingY + 210),
          }
        : {
            x: 100 + actIndex * 320 + (siblings.length % 2) * 30,
            y: 80 + trackIndex * 210 + siblings.length * 40,
          };

      const card: PlotCard = {
        id: makeId('plot'),
        title: partial?.title ?? '新场景',
        summary: partial?.summary ?? '',
        beats: partial?.beats ?? [],
        notes: partial?.notes ?? '',
        actId,
        trackId,
        order: partial?.order ?? siblings.length,
        timeLabel: partial?.timeLabel ?? '',
        status: partial?.status ?? 'idea',
        characterIds: partial?.characterIds ?? [],
        worldIds: partial?.worldIds ?? [],
        tags: partial?.tags ?? [],
        stateChanges: partial?.stateChanges ?? [],
        images: partial?.images ?? [],
        links: partial?.links ?? [],
        position: partial?.position ?? defaultPos,
      };

      updateNovel((d) => ({ ...d, plotCards: [...d.plotCards, card] }));
      setInspector({ kind: 'plot', id: card.id });
      return card;
    },
    [updateNovel]
  );

  const updatePlotCard = useCallback(
    (id: string, patch: Partial<PlotCard>) => {
      updateNovel((d) => ({
        ...d,
        plotCards: d.plotCards.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      }));
    },
    [updateNovel]
  );

  const deletePlotCard = useCallback(
    (id: string) => {
      updateNovel((d) => ({
        ...d,
        plotCards: d.plotCards.filter((c) => c.id !== id),
        plotEdges: d.plotEdges.filter((e) => e.sourceId !== id && e.targetId !== id),
        chapters: (d.chapters ?? []).map((ch) => ({
          ...ch,
          sceneIds: ch.sceneIds.filter((sid) => sid !== id),
        })),
      }));
      setInspector((cur) => (cur?.kind === 'plot' && cur.id === id ? null : cur));
    },
    [updateNovel]
  );

  const addPlotEdge = useCallback(
    (sourceId: string, targetId: string, label = '', color = '#2B4C7E', dashed = false) => {
      if (sourceId === targetId) return;
      updateNovel((d) => {
        if (d.plotEdges.some((e) => e.sourceId === sourceId && e.targetId === targetId)) return d;
        const edge: PlotEdge = {
          id: makeId('edge'),
          sourceId,
          targetId,
          label,
          color,
          dashed,
        };
        return { ...d, plotEdges: [...d.plotEdges, edge] };
      });
    },
    [updateNovel]
  );

  const updatePlotEdge = useCallback(
    (id: string, patch: Partial<PlotEdge>) => {
      updateNovel((d) => ({
        ...d,
        plotEdges: d.plotEdges.map((e) => (e.id === id ? { ...e, ...patch } : e)),
      }));
    },
    [updateNovel]
  );

  const deletePlotEdge = useCallback(
    (id: string) => {
      updateNovel((d) => ({
        ...d,
        plotEdges: d.plotEdges.filter((e) => e.id !== id),
      }));
    },
    [updateNovel]
  );

  // Chapters (composed of scenes)
  const addChapter = useCallback(
    (title?: string): Chapter | null => {
      const current = repoRef.current?.data;
      if (!current) return null;
      const existing = current.chapters ?? [];
      const chap: Chapter = {
        id: makeId('chap'),
        title: title || `第${existing.length + 1}章`,
        order: existing.length,
        sceneIds: [],
        status: 'idea',
        notes: '',
      };
      updateNovel((d) => ({
        ...d,
        chapters: [...(d.chapters ?? []), chap],
      }));
      return chap;
    },
    [updateNovel]
  );

  const updateChapter = useCallback(
    (id: string, patch: Partial<Chapter>) => {
      updateNovel((d) => ({
        ...d,
        chapters: (d.chapters ?? []).map((ch) => (ch.id === id ? { ...ch, ...patch } : ch)),
      }));
    },
    [updateNovel]
  );

  const moveChapter = useCallback(
    (id: string, dir: -1 | 1) => {
      updateNovel((d) => {
        const sorted = [...(d.chapters ?? [])].sort((a, b) => a.order - b.order);
        const idx = sorted.findIndex((c) => c.id === id);
        const target = idx + dir;
        if (idx === -1 || target < 0 || target >= sorted.length) return d;
        const [item] = sorted.splice(idx, 1);
        sorted.splice(target, 0, item);
        return {
          ...d,
          chapters: sorted.map((c, i) => ({ ...c, order: i })),
        };
      });
    },
    [updateNovel]
  );

  const deleteChapter = useCallback(
    (id: string) => {
      updateNovel((d) => ({
        ...d,
        chapters: (d.chapters ?? []).filter((ch) => ch.id !== id),
      }));
    },
    [updateNovel]
  );

  const assignSceneToChapter = useCallback(
    (sceneId: string, chapterId: string | null) => {
      updateNovel((d) => ({
        ...d,
        chapters: (d.chapters ?? []).map((ch) => {
          const without = ch.sceneIds.filter((sid) => sid !== sceneId);
          if (chapterId && ch.id === chapterId) {
            return { ...ch, sceneIds: [...without, sceneId] };
          }
          return { ...ch, sceneIds: without };
        }),
      }));
    },
    [updateNovel]
  );

  const reorderSceneInChapter = useCallback(
    (chapterId: string, sceneId: string, dir: -1 | 1) => {
      updateNovel((d) => ({
        ...d,
        chapters: (d.chapters ?? []).map((ch) => {
          if (ch.id !== chapterId) return ch;
          const next = [...ch.sceneIds];
          const idx = next.indexOf(sceneId);
          const target = idx + dir;
          if (idx === -1 || target < 0 || target >= next.length) return ch;
          const [item] = next.splice(idx, 1);
          next.splice(target, 0, item);
          return { ...ch, sceneIds: next };
        }),
      }));
    },
    [updateNovel]
  );

  // Characters
  const addCharacter = useCallback(
    (partial?: Partial<Character>): Character | null => {
      const current = repoRef.current?.data;
      if (!current) return null;
      const idx = current.characters.length;
      const ch: Character = {
        id: makeId('char'),
        name: partial?.name ?? '新角色',
        alias: partial?.alias ?? '',
        role: partial?.role ?? '',
        color: partial?.color ?? CHAR_COLORS[idx % CHAR_COLORS.length],
        archetype: partial?.archetype ?? '',
        age: partial?.age ?? '',
        faction: partial?.faction ?? '',
        summary: partial?.summary ?? '',
        motivation: partial?.motivation ?? '',
        flaw: partial?.flaw ?? '',
        arc: partial?.arc ?? '',
        fateInBranch: partial?.fateInBranch ?? '',
        notes: partial?.notes ?? '',
        tags: partial?.tags ?? [],
        position: partial?.position ?? {
          x: 180 + (idx % 3) * 210,
          y: 140 + Math.floor(idx / 3) * 180,
        },
      };
      updateNovel((d) => ({ ...d, characters: [...d.characters, ch] }));
      setInspector({ kind: 'character', id: ch.id });
      return ch;
    },
    [updateNovel]
  );

  const updateCharacter = useCallback(
    (id: string, patch: Partial<Character>) => {
      updateNovel((d) => ({
        ...d,
        characters: d.characters.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      }));
    },
    [updateNovel]
  );

  const deleteCharacter = useCallback(
    (id: string) => {
      updateNovel((d) => ({
        ...d,
        characters: d.characters.filter((c) => c.id !== id),
        relations: d.relations.filter((r) => r.sourceId !== id && r.targetId !== id),
        plotCards: d.plotCards.map((p) => ({
          ...p,
          characterIds: p.characterIds.filter((cid) => cid !== id),
        })),
      }));
      setInspector((cur) => (cur?.kind === 'character' && cur.id === id ? null : cur));
    },
    [updateNovel]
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
      updateNovel((d) => ({
        ...d,
        relations: [
          ...d.relations,
          {
            id: makeId('rel'),
            sourceId,
            targetId,
            label: label.trim() || '关系',
            color,
            dashed,
            description,
          },
        ],
      }));
    },
    [updateNovel]
  );

  const updateRelation = useCallback(
    (id: string, patch: Partial<CharacterRelation>) => {
      updateNovel((d) => ({
        ...d,
        relations: d.relations.map((r) => (r.id === id ? { ...r, ...patch } : r)),
      }));
    },
    [updateNovel]
  );

  const deleteRelation = useCallback(
    (id: string) => {
      updateNovel((d) => ({
        ...d,
        relations: d.relations.filter((r) => r.id !== id),
      }));
    },
    [updateNovel]
  );

  // World entries
  const addWorldEntry = useCallback(
    (partial?: Partial<WorldEntry>): WorldEntry | null => {
      if (!repoRef.current) return null;
      const entry: WorldEntry = {
        id: makeId('world'),
        title: partial?.title ?? '新设定词条',
        category: partial?.category ?? '',
        summary: partial?.summary ?? '',
        details: partial?.details ?? '',
        attributes: partial?.attributes ?? [],
        tags: partial?.tags ?? [],
      };
      updateNovel((d) => ({ ...d, worldEntries: [...d.worldEntries, entry] }));
      setInspector({ kind: 'world', id: entry.id });
      return entry;
    },
    [updateNovel]
  );

  const updateWorldEntry = useCallback(
    (id: string, patch: Partial<WorldEntry>) => {
      updateNovel((d) => ({
        ...d,
        worldEntries: d.worldEntries.map((w) => (w.id === id ? { ...w, ...patch } : w)),
      }));
    },
    [updateNovel]
  );

  const deleteWorldEntry = useCallback(
    (id: string) => {
      updateNovel((d) => ({
        ...d,
        worldEntries: d.worldEntries.filter((w) => w.id !== id),
        plotCards: d.plotCards.map((p) => ({
          ...p,
          worldIds: p.worldIds.filter((wid) => wid !== id),
        })),
      }));
      setInspector((cur) => (cur?.kind === 'world' && cur.id === id ? null : cur));
    },
    [updateNovel]
  );

  // Foreshadowing threads CRUD
  const addForeshadowing = useCallback(
    (partial?: Partial<ForeshadowingThread>): ForeshadowingThread | null => {
      const cur = repoRef.current;
      if (!cur) return null;
      const existing = cur.data.foreshadowings ?? [];
      const created: ForeshadowingThread = {
        id: makeId('fore'),
        title: partial?.title ?? '新伏笔 / 坑位',
        summary: partial?.summary ?? '',
        status: partial?.status ?? 'open',
        color: partial?.color ?? TRACK_COLORS[existing.length % TRACK_COLORS.length],
        authorNote: partial?.authorNote ?? '',
        milestones: partial?.milestones ?? [],
      };
      updateNovel((d) => ({
        ...d,
        foreshadowings: [...(d.foreshadowings ?? []), created],
      }));
      return created;
    },
    [updateNovel]
  );

  const updateForeshadowing = useCallback(
    (id: string, patch: Partial<ForeshadowingThread>) => {
      updateNovel((d) => ({
        ...d,
        foreshadowings: (d.foreshadowings ?? []).map((f) => (f.id === id ? { ...f, ...patch } : f)),
      }));
    },
    [updateNovel]
  );

  const deleteForeshadowing = useCallback(
    (id: string) => {
      updateNovel((d) => ({
        ...d,
        foreshadowings: (d.foreshadowings ?? []).filter((f) => f.id !== id),
      }));
    },
    [updateNovel]
  );

  const addForeshadowingMilestone = useCallback(
    (threadId: string, sceneId: string, kind: ForeshadowingKind, note = '') => {
      const ms: ForeshadowingMilestone = {
        id: makeId('fm'),
        sceneId,
        kind,
        note,
      };
      updateNovel((d) => ({
        ...d,
        foreshadowings: (d.foreshadowings ?? []).map((f) => {
          if (f.id !== threadId) return f;
          const nextStatus = kind === 'payoff' && f.status === 'open' ? 'resolved' : f.status;
          return { ...f, status: nextStatus, milestones: [...f.milestones, ms] };
        }),
      }));
    },
    [updateNovel]
  );

  const updateForeshadowingMilestone = useCallback(
    (threadId: string, milestoneId: string, patch: Partial<ForeshadowingMilestone>) => {
      updateNovel((d) => ({
        ...d,
        foreshadowings: (d.foreshadowings ?? []).map((f) =>
          f.id === threadId
            ? {
                ...f,
                milestones: f.milestones.map((m) => (m.id === milestoneId ? { ...m, ...patch } : m)),
              }
            : f
        ),
      }));
    },
    [updateNovel]
  );

  const deleteForeshadowingMilestone = useCallback(
    (threadId: string, milestoneId: string) => {
      updateNovel((d) => ({
        ...d,
        foreshadowings: (d.foreshadowings ?? []).map((f) =>
          f.id === threadId
            ? { ...f, milestones: f.milestones.filter((m) => m.id !== milestoneId) }
            : f
        ),
      }));
    },
    [updateNovel]
  );

  // Scene character state changes CRUD
  const addSceneStateChange = useCallback(
    (sceneId: string, characterId: string, category: string, detail: string) => {
      const change: CharacterStateChange = {
        id: makeId('sc'),
        characterId,
        category: category.trim() || '状态',
        detail: detail.trim(),
      };
      updateNovel((d) => ({
        ...d,
        plotCards: d.plotCards.map((p) => {
          if (p.id !== sceneId) return p;
          const hasChar = p.characterIds.includes(characterId);
          return {
            ...p,
            characterIds: hasChar ? p.characterIds : [...p.characterIds, characterId],
            stateChanges: [...(p.stateChanges ?? []), change],
          };
        }),
      }));
    },
    [updateNovel]
  );

  const updateSceneStateChange = useCallback(
    (sceneId: string, changeId: string, patch: Partial<CharacterStateChange>) => {
      updateNovel((d) => ({
        ...d,
        plotCards: d.plotCards.map((p) =>
          p.id === sceneId
            ? {
                ...p,
                stateChanges: (p.stateChanges ?? []).map((c) =>
                  c.id === changeId ? { ...c, ...patch } : c
                ),
              }
            : p
        ),
      }));
    },
    [updateNovel]
  );

  const deleteSceneStateChange = useCallback(
    (sceneId: string, changeId: string) => {
      updateNovel((d) => ({
        ...d,
        plotCards: d.plotCards.map((p) =>
          p.id === sceneId
            ? { ...p, stateChanges: (p.stateChanges ?? []).filter((c) => c.id !== changeId) }
            : p
        ),
      }));
    },
    [updateNovel]
  );

  // Canvas Frames CRUD
  const addCanvasFrame = useCallback(
    (partial?: Partial<CanvasFrame>): CanvasFrame | null => {
      const cur = repoRef.current;
      if (!cur) return null;
      const existing = cur.data.canvasFrames ?? [];
      const created: CanvasFrame = {
        id: makeId('frame'),
        title: partial?.title ?? `事件分组 ${existing.length + 1}`,
        x: partial?.x ?? 60 + existing.length * 40,
        y: partial?.y ?? 60 + existing.length * 40,
        width: partial?.width ?? 360,
        height: partial?.height ?? 320,
        color: partial?.color ?? TRACK_COLORS[existing.length % TRACK_COLORS.length],
      };
      updateNovel((d) => ({
        ...d,
        canvasFrames: [...(d.canvasFrames ?? []), created],
      }));
      return created;
    },
    [updateNovel]
  );

  const updateCanvasFrame = useCallback(
    (id: string, patch: Partial<CanvasFrame>) => {
      updateNovel((d) => ({
        ...d,
        canvasFrames: (d.canvasFrames ?? []).map((f) => (f.id === id ? { ...f, ...patch } : f)),
      }));
    },
    [updateNovel]
  );

  const deleteCanvasFrame = useCallback(
    (id: string) => {
      updateNovel((d) => ({
        ...d,
        canvasFrames: (d.canvasFrames ?? []).filter((f) => f.id !== id),
      }));
    },
    [updateNovel]
  );

  // Local image asset upload & URL resolution
  const uploadAsset = useCallback(
    async (file: File): Promise<string | null> => {
      const cur = repoRef.current;
      try {
        const ref = await repoClient.saveImageAsset(cur?.projectPath ?? null, file);
        notify('图片已保存到本地作品库资源目录', 'success');
        return ref;
      } catch (err) {
        notify(`保存图片失败：${err instanceof Error ? err.message : String(err)}`, 'error');
        return null;
      }
    },
    [notify]
  );

  const resolveAssetUrl = useCallback((ref?: string): string => {
    return repoClient.resolveAssetUrl(repoRef.current?.projectPath ?? null, ref);
  }, []);

  // Evaluations (debounced disk write so typing in "作者的话" never blocks with fsync per keystroke)
  const updateBranchEvaluation = useCallback(async (branchName: string, evaluation: BranchEvaluation) => {
    const cur = repoRef.current;
    if (!cur) return;
    const nextMap: EvaluationMap = {
      ...cur.evaluations,
      [branchName]: { ...evaluation, branchName, updatedAt: new Date().toISOString() },
    };
    setRepo((r) => (r ? { ...r, evaluations: nextMap } : r));
    pendingEvalSaveRef.current = { projectPath: cur.projectPath, evaluations: nextMap };
    if (evalSaveTimerRef.current) window.clearTimeout(evalSaveTimerRef.current);
    evalSaveTimerRef.current = window.setTimeout(() => {
      evalSaveTimerRef.current = null;
      const pending = pendingEvalSaveRef.current;
      if (!pending) return;
      pendingEvalSaveRef.current = null;
      void repoClient.saveEvaluations(pending.projectPath, pending.evaluations).catch((err) => {
        console.error('Failed to save branch evaluations', err);
      });
    }, 300);
  }, []);

  const refreshCloudBackupConfig = useCallback(async (): Promise<WebDavConfigPublic | null> => {
    if (!repoClient.isElectron() || repoClient.isObsidian()) return null;
    try {
      const cfg = await backupClient.getConfig();
      setCloudBackupConfig(cfg);
      if (cfg.lastBackupStatus === 'ok') setCloudBackupStatus('ok');
      else if (cfg.lastBackupStatus === 'error') setCloudBackupStatus('error');
      return cfg;
    } catch {
      return null;
    }
  }, []);

  // 启动后加载云端备份配置（仅独立桌面版需要；Obsidian 版由坚果云等同步插件接管）
  useEffect(() => {
    if (!loading && repo?.isElectron && !repoClient.isObsidian()) {
      void refreshCloudBackupConfig();
    }
  }, [loading, repo?.isElectron, refreshCloudBackupConfig]);

  const triggerCloudBackup = useCallback(
    async (silent = false): Promise<boolean> => {
      const cur = repoRef.current;
      if (!cur || !cur.projectPath || !cur.isElectron) return false;
      if (cloudSyncInFlightRef.current) return false;

      cloudSyncInFlightRef.current = true;
      setCloudBackupStatus('syncing');
      try {
        await flushPendingSave();
        const latest = repoRef.current ?? cur;
        const res = await backupClient.runBackup({
          dirPath: latest.projectPath!,
          currentBranch: latest.currentBranch,
          branchCount: latest.branches.length,
        });
        setCloudBackupConfig(res.config);
        setCloudBackupStatus('ok');
        notify(
          silent
            ? `已自动云备份至坚果云（${(res.item.size / 1024).toFixed(1)} KB）`
            : `云端备份完成：${res.item.fileName}（${(res.item.size / 1024).toFixed(1)} KB）`,
          'success'
        );
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setCloudBackupStatus('error');
        void refreshCloudBackupConfig();
        notify(`云端备份失败：${msg}`, 'error');
        return false;
      } finally {
        cloudSyncInFlightRef.current = false;
      }
    },
    [flushPendingSave, notify, refreshCloudBackupConfig]
  );

  const applyRestoredSnapshot = useCallback(
    async (snap: RepoSnapshot, reloadInspirations = false) => {
      cancelPendingSave();
      putRefCache(snap.projectPath, snap.headHash, snap.headData);
      setRepo(snap);
      setSaveStatus('saved');
      setSaveError(null);
      clearHistory();
      rememberVault(snap);
      setInspector(null);
      if (snap.projectPath) {
        try {
          localStorage.setItem('inkbranch_last_project_path', snap.projectPath);
        } catch {
          // ignore
        }
      }
      if (reloadInspirations) {
        window.dispatchEvent(new Event('inkbranch:reload-inspirations'));
      }
    },
    [cancelPendingSave, clearHistory, putRefCache, rememberVault]
  );

  // 定时自动云端备份
  useEffect(() => {
    const cfg = cloudBackupConfig;
    if (!cfg?.enabled || !cfg.hasPassword || !cfg.autoBackupIntervalMinutes || cfg.autoBackupIntervalMinutes <= 0) {
      return;
    }
    const ms = Math.max(5, cfg.autoBackupIntervalMinutes) * 60 * 1000;
    const timer = window.setInterval(() => {
      void triggerCloudBackup(true);
    }, ms);
    return () => window.clearInterval(timer);
  }, [
    cloudBackupConfig?.enabled,
    cloudBackupConfig?.hasPassword,
    cloudBackupConfig?.autoBackupIntervalMinutes,
    triggerCloudBackup,
    cloudBackupConfig,
  ]);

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
        notify(`已提交快照「${message.trim() || '更新大纲快照'}」`, 'success');
        const cfg = cloudBackupConfigRef.current;
        if (cfg?.enabled && cfg.hasPassword && cfg.autoBackupOnCommit) {
          void triggerCloudBackup(true);
        }
      } catch (err) {
        notify(`提交失败：${err instanceof Error ? err.message : String(err)}`, 'error');
      }
    },
    [cancelPendingSave, notify, putRefCache, triggerCloudBackup, waitPendingCheckout]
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
        const snap = await repoClient.createBranch(cur.projectPath, branchName, fromRef, dataToCommit);
        putRefCache(snap.projectPath, snap.headHash, snap.headData);
        setRepo(snap);
        setSaveStatus('saved');
        setSaveError(null);
        setInspector(null);
        notify(`已创建并切换至平行剧情线「${snap.currentBranch}」`, 'success');
      } catch (err) {
        notify(`创建分支失败：${err instanceof Error ? err.message : String(err)}`, 'error');
      }
    },
    [cancelPendingSave, flushPendingSave, notify, putRefCache, waitPendingCheckout]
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

      const targetBranch = freshCur.branches.find((b) => b.name === branchName);
      const cachedTargetData =
        targetBranch?.commitHash
          ? refDataCacheRef.current.get(cacheKeyFor(freshCur.projectPath, targetBranch.commitHash))
          : undefined;

      const startEpoch = editEpochRef.current;
      const didOptimisticSwap = Boolean(cachedTargetData && targetBranch);

      if (didOptimisticSwap && cachedTargetData && targetBranch) {
        // 零延迟乐观切换：瞬间渲染目标分支，后端同步完成真实 git checkout（~35ms）
        const optimisticSnap: RepoSnapshot = {
          ...freshCur,
          currentBranch: branchName,
          headHash: targetBranch.commitHash,
          isDirty: false,
          branches: freshCur.branches.map((b) => ({
            ...b,
            isCurrent: b.name === branchName,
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
            // 仅在磁盘真实状态与乐观预测不一致时才更新，避免多余二次重绘
            setRepo(snap);
          }
          notify(`已切换至剧情线「${branchName}」`, 'info');
        } catch (err) {
          if (didOptimisticSwap && editEpochRef.current === startEpoch) {
            setRepo(freshCur);
          }
          notify(`切换分支失败：${err instanceof Error ? err.message : String(err)}`, 'error');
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
    [cacheKeyFor, cancelPendingSave, clearHistory, flushPendingSave, notify, putRefCache, waitPendingCheckout]
  );

  const deleteBranch = useCallback(
    async (branchName: string) => {
      await waitPendingCheckout();
      const cur = repoRef.current;
      if (!cur) return;
      try {
        const snap = await repoClient.deleteBranch(cur.projectPath, branchName);
        setRepo(snap);
        notify(`已删除剧情线「${branchName}」`, 'info');
      } catch (err) {
        notify(`删除分支失败：${err instanceof Error ? err.message : String(err)}`, 'error');
      }
    },
    [notify, waitPendingCheckout]
  );

  const mergeBranch = useCallback(
    async (sourceBranch: string): Promise<MergeResult | null> => {
      await waitPendingCheckout();
      await flushPendingSave();
      const cur = repoRef.current;
      if (!cur) return null;
      if (cur.isDirty) {
        const msg = '当前分支还有未提交的大纲改动，请先「提交快照」或「放弃改动」后再合并。';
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
        const msg = `合并失败：${err instanceof Error ? err.message : String(err)}`;
        notify(msg, 'error');
        return { ok: false, message: msg };
      }
    },
    [clearHistory, flushPendingSave, notify, putRefCache, waitPendingCheckout]
  );

  const applySelectiveMerge = useCallback(
    async (mergedData: NovelData, sourceBranch: string, commitMessage?: string) => {
      await waitPendingCheckout();
      const cur = repoRef.current;
      if (!cur) return;
      cancelPendingSave();
      try {
        const msg =
          commitMessage?.trim() || `挑拣合并：从「${sourceBranch}」采纳选定剧情至「${cur.currentBranch}」`;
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
        notify(`已完成可视化挑拣合并并提交快照`, 'success');
      } catch (err) {
        notify(`挑拣合并失败：${err instanceof Error ? err.message : String(err)}`, 'error');
      }
    },
    [cancelPendingSave, clearHistory, notify, putRefCache, waitPendingCheckout]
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
    notify('已还原当前分支未提交的改动', 'info');
  }, [cancelPendingSave, clearHistory, notify, putRefCache, waitPendingCheckout]);

  const readRefData = useCallback(
    async (ref: string): Promise<NovelData> => {
      const cur = repoRef.current;
      if (!cur) throw new Error('项目尚未加载');

      // 直接命中当前分支（无需网络请求）
      if (ref === cur.currentBranch) {
        return cur.isDirty ? cur.data : cur.headData;
      }

      // 按 commitHash 查前端缓存（0ms）
      const matchedBranch = cur.branches.find((b) => b.name === ref);
      const targetHash = matchedBranch?.commitHash || (/^[0-9a-f]{40}$/i.test(ref) ? ref : '');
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
    [cacheKeyFor, putRefCache]
  );

  const openLocalProject = useCallback(async (): Promise<boolean> => {
    await waitPendingCheckout();
    await flushPendingSave();
    try {
      const snap = await repoClient.openLocalFolder((folderName) => createBlankNovel(folderName));
      if (snap) {
        putRefCache(snap.projectPath, snap.headHash, snap.headData);
        setRepo(snap);
        setSaveStatus('saved');
        setSaveError(null);
        clearHistory();
        rememberVault(snap);
        setInspector(null);
        notify(`已打开作品库：《${snap.data.meta.title || snap.projectName}》`, 'success');
        return true;
      }
      return false;
    } catch (err) {
      notify(`打开目录失败：${err instanceof Error ? err.message : String(err)}`, 'error');
      return false;
    }
  }, [clearHistory, flushPendingSave, notify, putRefCache, rememberVault, waitPendingCheckout]);

  const createNewProject = useCallback(
    async (title: string) => {
      await flushPendingSave();
      try {
        const blank = createBlankNovel(title || '未命名长篇');
        const snap = await repoClient.createNewProject(blank);
        if (snap) {
          setRepo(snap);
          setSaveStatus('saved');
          setSaveError(null);
          clearHistory();
          rememberVault(snap);
          setInspector(null);
          notify(`已创建新作品库《${blank.meta.title}》并初始化 Git 仓库`, 'success');
        }
      } catch (err) {
        notify(`创建作品失败：${err instanceof Error ? err.message : String(err)}`, 'error');
      }
    },
    [clearHistory, flushPendingSave, notify, rememberVault]
  );

  const createVaultInParent = useCallback(
    async (parentDir: string, title: string): Promise<boolean> => {
      await flushPendingSave();
      try {
        const cleanTitle = title.trim() || '未命名长篇';
        const blank = createBlankNovel(cleanTitle);
        const snap = await repoClient.createVaultInParent(parentDir, cleanTitle, blank);
        setRepo(snap);
        setSaveStatus('saved');
        setSaveError(null);
        clearHistory();
        rememberVault(snap);
        setInspector(null);
        notify(`已新建作品库《${cleanTitle}》并初始化 Git 仓库`, 'success');
        return true;
      } catch (err) {
        notify(`创建作品库失败：${err instanceof Error ? err.message : String(err)}`, 'error');
        return false;
      }
    },
    [clearHistory, flushPendingSave, notify, rememberVault]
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
        setRepo(snap);
        setSaveStatus('saved');
        setSaveError(null);
        clearHistory();
        rememberVault(snap);
        setInspector(null);
        notify(`已切换作品库：《${snap.data.meta.title || snap.projectName}》`, 'info');
        return true;
      } catch (err) {
        notify(`无法打开该作品库（可能目录已移动或删除）：${err instanceof Error ? err.message : String(err)}`, 'error');
        return false;
      }
    },
    [clearHistory, flushPendingSave, notify, putRefCache, rememberVault, waitPendingCheckout]
  );

  const openDemoVault = useCallback(async (): Promise<boolean> => {
    await waitPendingCheckout();
    await flushPendingSave();
    try {
      const snap = await repoClient.openDemoVault();
      putRefCache(snap.projectPath, snap.headHash, snap.headData);
      setRepo(snap);
      setSaveStatus('saved');
      setSaveError(null);
      clearHistory();
      rememberVault(snap);
      setInspector(null);
      notify(`已切换至演示作品库：《${snap.data.meta.title}》`, 'info');
      return true;
    } catch (err) {
      notify(`打开演示库失败：${err instanceof Error ? err.message : String(err)}`, 'error');
      return false;
    }
  }, [clearHistory, flushPendingSave, notify, putRefCache, rememberVault, waitPendingCheckout]);

  const removeVaultFromList = useCallback((dirPath: string) => {
    setVaults((prev) => {
      const next = prev.filter((v) => v.path.toLowerCase() !== dirPath.toLowerCase());
      saveVaultsList(next);
      return next;
    });
  }, []);

  const revealVaultFolder = useCallback(async (dirPath: string) => {
    await repoClient.revealFolder(dirPath);
  }, []);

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
      notify(`已导出大纲至 ${saved}`, 'success');
    }
  }, [notify]);

  const openWhatIfModal = useCallback((title: string, suggestedBranch: string) => {
    setWhatIfSeed({ title, suggestedBranch });
  }, []);

  const closeWhatIfModal = useCallback(() => setWhatIfSeed(null), []);

  return (
    <NovelContext.Provider
      value={{
        repo,
        loading,
        viewMode,
        setViewMode,
        sceneSubView,
        setSceneSubView,
        openScenesView,
        inspector,
        setInspector,
        theme,
        toggleTheme,
        toast,
        notify,
        saveStatus,
        saveError,
        retrySave,
        updateNovel,
        canUndo: historyState.past.length > 0,
        canRedo: historyState.future.length > 0,
        undoCount: historyState.past.length,
        redoCount: historyState.future.length,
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
        addPlotEdge,
        updatePlotEdge,
        deletePlotEdge,
        addChapter,
        updateChapter,
        moveChapter,
        deleteChapter,
        assignSceneToChapter,
        reorderSceneInChapter,
        addCharacter,
        updateCharacter,
        deleteCharacter,
        addRelation,
        updateRelation,
        deleteRelation,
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
        vaultModalOpen,
        setVaultModalOpen,
        switchVault,
        openDemoVault,
        removeVaultFromList,
        revealVaultFolder,
        whatIfSeed,
        openWhatIfModal,
        closeWhatIfModal,
        cloudBackupStatus,
        cloudBackupConfig,
        refreshCloudBackupConfig,
        triggerCloudBackup,
        applyRestoredSnapshot,
      }}
    >
      {children}
    </NovelContext.Provider>
  );
};

export function useNovel(): NovelContextValue {
  const ctx = useContext(NovelContext);
  if (!ctx) throw new Error('useNovel must be used within NovelProvider');
  return ctx;
}
