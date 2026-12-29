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
import type { InspectorTarget, SceneSubView, ViewMode } from '../types/novel';

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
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
  setSceneSubView: (v: SceneSubView) => void;
  openScenesView: (sub?: SceneSubView) => void;
  setInspector: React.Dispatch<React.SetStateAction<InspectorTarget>>;
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  setVaultModalOpen: (open: boolean) => void;
  openWhatIfModal: (title: string, suggestedBranch: string) => void;
  closeWhatIfModal: () => void;
  openVariantCompare: (groupId: string, leftId?: string, rightId?: string) => void;
  closeVariantCompare: () => void;
}

export interface WorkbenchUIContextValue extends WorkbenchUIActionsValue {
  viewMode: ViewMode;
  sceneSubView: SceneSubView;
  inspector: InspectorTarget;
  toast: ToastMessage | null;
  vaultModalOpen: boolean;
  whatIfSeed: WhatIfSeed | null;
  variantCompare: VariantCompareState | null;
}

const WorkbenchUIActionsContext = createContext<WorkbenchUIActionsValue | null>(null);
const WorkbenchUIContext = createContext<WorkbenchUIContextValue | null>(null);

export const WorkbenchUIProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { settings } = useSettings();
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    settings.defaultStartView === 'last' ? 'scenes' : settings.defaultStartView
  );
  const [sceneSubView, setSceneSubView] = useState<SceneSubView>(
    () => settings.defaultSceneSubView || 'timeline'
  );
  const [inspector, setInspector] = useState<InspectorTarget>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [vaultModalOpen, setVaultModalOpen] = useState(false);
  const [whatIfSeed, setWhatIfSeed] = useState<WhatIfSeed | null>(null);
  const [variantCompare, setVariantCompare] = useState<VariantCompareState | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const toastSeqRef = useRef(0);

  const openScenesView = useCallback((sub?: SceneSubView) => {
    setViewMode('scenes');
    if (sub) setSceneSubView(sub);
  }, []);

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    toastSeqRef.current += 1;
    const id = Date.now() * 1000 + (toastSeqRef.current % 1000);
    setToast({ id, text, tone });
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast((cur) => (cur?.id === id ? null : cur));
    }, 3400);
  }, []);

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
      setSceneSubView,
      openScenesView,
      setInspector,
      notify,
      setVaultModalOpen,
      openWhatIfModal,
      closeWhatIfModal,
      openVariantCompare,
      closeVariantCompare,
    }),
    [openScenesView, notify, openWhatIfModal, closeWhatIfModal, openVariantCompare, closeVariantCompare]
  );

  const value = useMemo<WorkbenchUIContextValue>(
    () => ({
      viewMode,
      setViewMode,
      sceneSubView,
      setSceneSubView,
      openScenesView,
      inspector,
      setInspector,
      toast,
      notify,
      vaultModalOpen,
      setVaultModalOpen,
      whatIfSeed,
      openWhatIfModal,
      closeWhatIfModal,
      variantCompare,
      openVariantCompare,
      closeVariantCompare,
    }),
    [
      viewMode,
      sceneSubView,
      openScenesView,
      inspector,
      toast,
      notify,
      vaultModalOpen,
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
