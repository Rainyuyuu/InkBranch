import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSettings } from './SettingsContext';
import type { InspectorTarget, SceneSubView, ViewMode, WorldSubView } from '../types/novel';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
  action?: ToastAction;
}

export interface WhatIfSeed {
  title: string;
  suggestedBranch: string;
}

export interface VariantCompareState {
  groupId: string;
  leftId?: string;
  rightId?: string;
}

export interface WorkbenchUIActionsValue {
  setViewMode: (v: ViewMode) => void;
  setWritingSubView: (sub: 'write' | 'compose') => void;
  openChaptersCompose: () => void;
  setWorldSubView: (sub: WorldSubView) => void;
  openWorldSubView: (sub: WorldSubView) => void;
  setSceneSubView: (v: SceneSubView) => void;
  openScenesView: (sub?: SceneSubView) => void;
  setCanvasParentId: (parentId: string | null) => void;
  openPlotCanvasAt: (parentId: string | null) => void;
  setActiveWriteChapterId: (chapterId: string | null) => void;
  openChapterInWriter: (chapterId: string) => void;
  setInspector: React.Dispatch<React.SetStateAction<InspectorTarget>>;
  jumpToEntityFromScene: (
    target: Exclude<InspectorTarget, null | { kind: 'plot'; id: string }>,
    fromSceneId: string
  ) => void;
  returnToPreviousScene: () => void;
  clearReturnScene: () => void;
  focusViewItem: (kind: 'inspiration' | 'foreshadowing', id: string) => void;
  clearFocusedItem: () => void;
  notify: (text: string, tone?: ToastMessage['tone'], action?: ToastAction) => void;
  dismissToast: () => void;
  setVaultModalOpen: (open: boolean) => void;
  setTrashModalOpen: (open: boolean) => void;
  openWhatIfModal: (title: string, suggestedBranch: string) => void;
  closeWhatIfModal: () => void;
  openVariantCompare: (groupId: string, leftId?: string, rightId?: string) => void;
  closeVariantCompare: () => void;
}

export interface FocusedViewItem {
  kind: 'inspiration' | 'foreshadowing';
  id: string;
  seq: number;
}

export interface WorkbenchUIContextValue extends WorkbenchUIActionsValue {
  viewMode: ViewMode;
  writingSubView: 'write' | 'compose';
  worldSubView: WorldSubView;
  sceneSubView: SceneSubView;
  canvasParentId: string | null;
  activeWriteChapterId: string | null;
  inspector: InspectorTarget;
  returnToSceneId: string | null;
  focusedItem: FocusedViewItem | null;
  toast: ToastMessage | null;
  vaultModalOpen: boolean;
  trashModalOpen: boolean;
  whatIfSeed: WhatIfSeed | null;
  variantCompare: VariantCompareState | null;
}

const WorkbenchUIActionsContext = createContext<WorkbenchUIActionsValue | null>(null);
const WorkbenchUIContext = createContext<WorkbenchUIContextValue | null>(null);

export const WorkbenchUIProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { settings } = useSettings();
  const [viewMode, setViewModeState] = useState<ViewMode>(() => {
    const start = settings.defaultStartView === 'last' ? 'scenes' : settings.defaultStartView;
    if (start === 'foreshadowing') return 'scenes';
    if (start === 'chapters') return 'write';
    if (start === 'characters') return 'world';
    return start;
  });
  const [writingSubView, setWritingSubView] = useState<'write' | 'compose'>(() =>
    settings.defaultStartView === 'chapters' ? 'compose' : 'write'
  );
  const [worldSubView, setWorldSubView] = useState<WorldSubView>(() =>
    settings.defaultStartView === 'characters' ? 'characters' : 'codex'
  );
  const [sceneSubView, setSceneSubViewState] = useState<SceneSubView>(() => {
    if (settings.defaultStartView === 'foreshadowing') return 'foreshadowing';
    const raw = settings.defaultSceneSubView as string | undefined;
    if (raw === 'canvas' || raw === 'list' || raw === 'gantt' || raw === 'foreshadowing') {
      return raw;
    }
    return 'canvas';
  });
  const setSceneSubView = useCallback((v: SceneSubView) => {
    setSceneSubViewState(v);
  }, []);

  const setViewMode = useCallback((v: ViewMode) => {
    if (v === 'foreshadowing') {
      setViewModeState('scenes');
      setSceneSubViewState('foreshadowing');
      return;
    }
    if (v === 'chapters') {
      setViewModeState('write');
      setWritingSubView('compose');
      return;
    }
    if (v === 'write') {
      setViewModeState('write');
      setWritingSubView('write');
      return;
    }
    if (v === 'characters') {
      setViewModeState('world');
      setWorldSubView('characters');
      return;
    }
    setViewModeState(v);
  }, []);

  const openChaptersCompose = useCallback(() => {
    setViewModeState('write');
    setWritingSubView('compose');
  }, []);

  const openWorldSubView = useCallback((sub: WorldSubView) => {
    setViewModeState('world');
    setWorldSubView(sub);
  }, []);
  const [canvasParentId, setCanvasParentId] = useState<string | null>(null);
  const [activeWriteChapterId, setActiveWriteChapterId] = useState<string | null>(null);
  const [inspector, setInspectorState] = useState<InspectorTarget>(null);
  const [returnToSceneId, setReturnToSceneId] = useState<string | null>(null);
  const [focusedItem, setFocusedItem] = useState<FocusedViewItem | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [vaultModalOpen, setVaultModalOpen] = useState(false);
  const [trashModalOpen, setTrashModalOpen] = useState(false);
  const [whatIfSeed, setWhatIfSeed] = useState<WhatIfSeed | null>(null);
  const [variantCompare, setVariantCompare] = useState<VariantCompareState | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const toastSeqRef = useRef(0);
  const focusSeqRef = useRef(0);

  const setInspector: React.Dispatch<React.SetStateAction<InspectorTarget>> = useCallback(
    (action) => {
      setInspectorState((prev) => {
        const next = typeof action === 'function' ? action(prev) : action;
        if (!next || next.kind === 'plot') {
          setReturnToSceneId(null);
        }
        return next;
      });
    },
    []
  );

  const jumpToEntityFromScene = useCallback(
    (
      target: Exclude<InspectorTarget, null | { kind: 'plot'; id: string }>,
      fromSceneId: string
    ) => {
      setReturnToSceneId(fromSceneId);
      setInspectorState(target);
    },
    []
  );

  const returnToPreviousScene = useCallback(() => {
    setReturnToSceneId((sceneId) => {
      if (sceneId) {
        setInspectorState({ kind: 'plot', id: sceneId });
      }
      return null;
    });
  }, []);

  const clearReturnScene = useCallback(() => {
    setReturnToSceneId(null);
  }, []);

  const focusViewItem = useCallback((kind: 'inspiration' | 'foreshadowing', id: string) => {
    focusSeqRef.current += 1;
    setFocusedItem({ kind, id, seq: focusSeqRef.current });
  }, []);

  const clearFocusedItem = useCallback(() => {
    setFocusedItem(null);
  }, []);

  const openScenesView = useCallback((sub?: SceneSubView) => {
    setViewMode('scenes');
    if (sub) setSceneSubView(sub);
  }, []);

  const openPlotCanvasAt = useCallback((parentId: string | null) => {
    setInspectorState(null);
    setReturnToSceneId(null);
    setCanvasParentId(parentId);
    setSceneSubView('canvas');
    setViewModeState('scenes');
  }, []);

  const openChapterInWriter = useCallback((chapterId: string) => {
    setActiveWriteChapterId(chapterId);
    setWritingSubView('write');
    setViewModeState('write');
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const notify = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'info', action?: ToastAction) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      toastSeqRef.current += 1;
      const id = Date.now() * 1000 + (toastSeqRef.current % 1000);
      setToast({ id, text, tone, action });
      // 错误提示停留更久（12 秒），带快捷操作按钮时延长至 5 秒方便用户点击
      const duration = tone === 'error' ? 12000 : action ? 5000 : 3400;
      toastTimerRef.current = window.setTimeout(() => {
        toastTimerRef.current = null;
        setToast((cur) => (cur?.id === id ? null : cur));
      }, duration);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, []);

  const openWhatIfModal = useCallback((title: string, suggestedBranch: string) => {
    setWhatIfSeed({ title, suggestedBranch });
  }, []);

  const closeWhatIfModal = useCallback(() => {
    setWhatIfSeed(null);
  }, []);

  const openVariantCompare = useCallback(
    (groupId: string, leftId?: string, rightId?: string) => {
      if (!groupId.trim()) return;
      setVariantCompare({ groupId, leftId, rightId });
    },
    []
  );

  const closeVariantCompare = useCallback(() => {
    setVariantCompare(null);
  }, []);

  const actionsValue = useMemo<WorkbenchUIActionsValue>(
    () => ({
      setViewMode,
      setWritingSubView,
      openChaptersCompose,
      setWorldSubView,
      openWorldSubView,
      setSceneSubView,
      openScenesView,
      setCanvasParentId,
      openPlotCanvasAt,
      setActiveWriteChapterId,
      openChapterInWriter,
      setInspector,
      jumpToEntityFromScene,
      returnToPreviousScene,
      clearReturnScene,
      focusViewItem,
      clearFocusedItem,
      notify,
      dismissToast,
      setVaultModalOpen,
      setTrashModalOpen,
      openWhatIfModal,
      closeWhatIfModal,
      openVariantCompare,
      closeVariantCompare,
    }),
    [
      setViewMode,
      openChaptersCompose,
      openWorldSubView,
      openScenesView,
      openPlotCanvasAt,
      openChapterInWriter,
      setInspector,
      jumpToEntityFromScene,
      returnToPreviousScene,
      clearReturnScene,
      focusViewItem,
      clearFocusedItem,
      notify,
      dismissToast,
      openWhatIfModal,
      closeWhatIfModal,
      openVariantCompare,
      closeVariantCompare,
    ]
  );

  const value = useMemo<WorkbenchUIContextValue>(
    () => ({
      viewMode,
      setViewMode,
      writingSubView,
      setWritingSubView,
      openChaptersCompose,
      worldSubView,
      setWorldSubView,
      openWorldSubView,
      sceneSubView,
      setSceneSubView,
      openScenesView,
      canvasParentId,
      setCanvasParentId,
      openPlotCanvasAt,
      activeWriteChapterId,
      setActiveWriteChapterId,
      openChapterInWriter,
      inspector,
      setInspector,
      returnToSceneId,
      jumpToEntityFromScene,
      returnToPreviousScene,
      clearReturnScene,
      focusedItem,
      focusViewItem,
      clearFocusedItem,
      toast,
      notify,
      dismissToast,
      vaultModalOpen,
      setVaultModalOpen,
      trashModalOpen,
      setTrashModalOpen,
      whatIfSeed,
      openWhatIfModal,
      closeWhatIfModal,
      variantCompare,
      openVariantCompare,
      closeVariantCompare,
    }),
    [
      viewMode,
      setViewMode,
      writingSubView,
      openChaptersCompose,
      worldSubView,
      openWorldSubView,
      sceneSubView,
      openScenesView,
      canvasParentId,
      openPlotCanvasAt,
      activeWriteChapterId,
      openChapterInWriter,
      inspector,
      setInspector,
      returnToSceneId,
      jumpToEntityFromScene,
      returnToPreviousScene,
      clearReturnScene,
      focusedItem,
      focusViewItem,
      clearFocusedItem,
      toast,
      notify,
      dismissToast,
      vaultModalOpen,
      trashModalOpen,
      whatIfSeed,
      openWhatIfModal,
      closeWhatIfModal,
      variantCompare,
      openVariantCompare,
      closeVariantCompare,
    ]
  );

  return (
    <WorkbenchUIActionsContext.Provider value={actionsValue}>
      <WorkbenchUIContext.Provider value={value}>{children}</WorkbenchUIContext.Provider>
    </WorkbenchUIActionsContext.Provider>
  );
};

export function useWorkbenchUIActions(): WorkbenchUIActionsValue {
  const ctx = useContext(WorkbenchUIActionsContext);
  if (!ctx) {
    throw new Error('useWorkbenchUIActions must be used within WorkbenchUIProvider');
  }
  return ctx;
}

export function useWorkbenchUI(): WorkbenchUIContextValue {
  const ctx = useContext(WorkbenchUIContext);
  if (!ctx) {
    throw new Error('useWorkbenchUI must be used within WorkbenchUIProvider');
  }
  return ctx;
}
