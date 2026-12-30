import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Feather, RotateCw, X } from 'lucide-react';
import { BranchesView } from './components/BranchesView';
import { ChaptersView } from './components/ChaptersView';
import { CharactersView } from './components/CharactersView';
import { ConfirmDialogProvider } from './components/ConfirmDialog';
import { ContextMenuProvider } from './components/ContextMenu';
import { ForeshadowingView } from './components/ForeshadowingView';
import { InspectorDrawer } from './components/InspectorDrawer';
import { InspirationsView } from './components/InspirationsView';
import { QuickInspirationModal } from './components/QuickInspirationModal';
import { ScenesHubView } from './components/ScenesHubView';
import { SceneVariantCompareModal } from './components/SceneVariantCompareModal';
import { SceneWorkbenchModal } from './components/SceneWorkbenchModal';
import { SettingsModal } from './components/SettingsModal';
import { AppErrorBoundary } from './components/shell/AppErrorBoundary';
import { CommandPalette } from './components/shell/CommandPalette';
import { CommitModal } from './components/shell/CommitModal';
import { ExternalSyncConflictBanner } from './components/shell/ExternalSyncConflictBanner';
import { MobileTopBar } from './components/shell/MobileTopBar';
import { NAV_ITEMS } from './components/shell/navItems';
import { ObsidianTopBar } from './components/shell/ObsidianTopBar';
import { WelcomeScreen } from './components/shell/WelcomeScreen';
import { WhatIfModal } from './components/shell/WhatIfModal';
import { WorkspaceSidebar } from './components/shell/WorkspaceSidebar';
import { TrashWorkbenchModal } from './components/TrashWorkbenchModal';
import { VaultSwitcherModal } from './components/VaultSwitcherModal';
import { WorldView } from './components/WorldView';
import { WritingView } from './components/WritingView';
import { isObsidianViewActive, isRunningInObsidian } from './lib/hostBridge';

const DashboardView = React.lazy(() => import('./components/DashboardView'));
import { InspirationProvider, useInspirations } from './store/InspirationContext';
import { NovelProvider, useNovelData, useWorkbenchUI } from './store/NovelContext';
import { SettingsProvider, useI18n, useSettings } from './store/SettingsContext';

const ToastBanner: React.FC = () => {
  const { tr } = useI18n();
  const { toast, dismissToast } = useWorkbenchUI();
  if (!toast) return null;

  return (
    <div
      role={toast.tone === 'error' ? 'alert' : 'status'}
      aria-live={toast.tone === 'error' ? 'assertive' : 'polite'}
      className="fixed bottom-5 right-5 z-[90] max-w-md flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-xs font-medium text-white shadow-lg"
      style={{
        background:
          toast.tone === 'error'
            ? 'var(--accent-vermilion)'
            : toast.tone === 'success'
              ? 'var(--accent-sage)'
              : 'var(--accent-indigo)',
      }}
    >
      <span className="leading-relaxed break-words">{toast.text}</span>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            toast.action?.onClick();
            dismissToast();
          }}
          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/20 hover:bg-white/30 text-white cursor-pointer shrink-0 whitespace-nowrap transition"
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        onClick={dismissToast}
        className="p-0.5 rounded-md hover:bg-white/20 cursor-pointer shrink-0 transition"
        aria-label={tr('关闭提示', 'Dismiss notification')}
        title={tr('关闭提示', 'Dismiss')}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

const WorkbenchShell: React.FC = () => {
  const { tr } = useI18n();
  const { settings, settingsOpen, toggleSidebar, setSettingsOpen } = useSettings();
  const { quickModalOpen, openQuickCapture, closeQuickCapture } = useInspirations();
  const { repo, loading, initError, retryInitialize, undo, redo, flushSaveNow } = useNovelData();
  const {
    viewMode,
    setViewMode,
    inspector,
    setInspector,
    vaultModalOpen,
    setVaultModalOpen,
    trashModalOpen,
    setTrashModalOpen,
    whatIfSeed,
    closeWhatIfModal,
    variantCompare,
    closeVariantCompare,
    notify,
  } = useWorkbenchUI();

  const [commitModalOpen, setCommitModalOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [isCompact, setIsCompact] = useState(false);
  const shellRef = useRef<HTMLDivElement | null>(null);

  const isObsidian = isRunningInObsidian();
  const collapsed = !isCompact && settings.sidebarCollapsed;

  // Responsive container width detection (< 940px in Obsidian, < 768px in standalone desktop)
  useEffect(() => {
    const el = shellRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const threshold = isObsidian ? 940 : 768;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width ?? window.innerWidth;
      setIsCompact(w < threshold);
      if (w >= threshold) setMobileDrawerOpen(false);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [loading, isObsidian]);

  // Listen for Obsidian command palette quick inspiration event
  useEffect(() => {
    const onObsQuick = () => openQuickCapture();
    window.addEventListener('inkbranch:open-quick-inspiration', onObsQuick);
    return () => window.removeEventListener('inkbranch:open-quick-inspiration', onObsQuick);
  }, [openQuickCapture]);

  // Scoped keyboard shortcuts:
  // In Obsidian, ONLY handle shortcuts when InkBranch is the active view (via workspace.getActiveViewOfType)
  // AND focus is not inside another Obsidian pane, sidebar input, or native Obsidian modal.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;

      const shellEl = shellRef.current;
      const targetNode = e.target as Node | null;
      const targetEl = e.target as HTMLElement | null;

      if (isObsidian) {
        if (!isObsidianViewActive()) return;
        // Never hijack keys if an Obsidian native modal/command-palette/prompt is open above us
        const targetInShell = Boolean(shellEl && targetNode && shellEl.contains(targetNode));
        if (!targetInShell) {
          const isBodyOrDoc =
            !targetNode || targetNode === document.body || targetNode === document.documentElement;
          if (!isBodyOrDoc) return;
          if (document.querySelector('.modal-container, .prompt')) return;
        }
      }

      const mod = e.ctrlKey || e.metaKey;
      const isTextInput = Boolean(
        targetEl &&
          (targetEl.tagName === 'INPUT' ||
            targetEl.tagName === 'TEXTAREA' ||
            targetEl.isContentEditable)
      );

      if (mod && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        openQuickCapture();
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setCommitModalOpen(true);
      } else if (mod && !e.shiftKey && e.key.toLowerCase() === 's') {
        // Ctrl+S 符合写作者直觉：若当前视图（如写作区）接管了保存，则由其统一落盘并提示，避免重复 toast
        e.preventDefault();
        const viewSaveEvent = new CustomEvent('inkbranch:view-save', { cancelable: true });
        window.dispatchEvent(viewSaveEvent);
        if (!viewSaveEvent.defaultPrevented) {
          void flushSaveNow().then(() => {
            notify(tr('当前改动已自动保存', 'Changes saved automatically'), 'success');
          });
        }
      } else if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (mod && e.key === '\\') {
        e.preventDefault();
        toggleSidebar();
      } else if (mod && e.key === ',') {
        e.preventDefault();
        setSettingsOpen(true);
      } else if (mod && !isTextInput && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (
        mod &&
        !isTextInput &&
        (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))
      ) {
        e.preventDefault();
        redo();
      } else if (mod && e.key >= '1' && e.key <= '8') {
        const idx = Number(e.key) - 1;
        if (NAV_ITEMS[idx]) {
          e.preventDefault();
          setViewMode(NAV_ITEMS[idx].id);
        }
      } else if (mod && e.key === '9') {
        e.preventDefault();
        setViewMode('dashboard');
      } else if (e.key === 'Escape') {
        // 严格单层弹窗栈：每次 Esc 仅关闭最顶层一个浮窗，最后才关闭场景工作台/侧边详情
        if (branchMenuOpen) {
          e.preventDefault();
          setBranchMenuOpen(false);
        } else if (searchOpen) {
          e.preventDefault();
          setSearchOpen(false);
        } else if (commitModalOpen) {
          e.preventDefault();
          setCommitModalOpen(false);
        } else if (whatIfSeed) {
          e.preventDefault();
          closeWhatIfModal();
        } else if (quickModalOpen) {
          e.preventDefault();
          closeQuickCapture();
        } else if (variantCompare) {
          e.preventDefault();
          closeVariantCompare();
        } else if (trashModalOpen) {
          e.preventDefault();
          setTrashModalOpen(false);
        } else if (settingsOpen) {
          e.preventDefault();
          setSettingsOpen(false);
        } else if (vaultModalOpen) {
          e.preventDefault();
          setVaultModalOpen(false);
        } else if (mobileDrawerOpen) {
          e.preventDefault();
          setMobileDrawerOpen(false);
        } else if (inspector) {
          e.preventDefault();
          setInspector(null);
        } else {
          const viewEscEvent = new CustomEvent('inkbranch:view-escape', { cancelable: true });
          window.dispatchEvent(viewEscEvent);
          if (viewEscEvent.defaultPrevented) {
            e.preventDefault();
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    branchMenuOpen,
    closeQuickCapture,
    closeVariantCompare,
    closeWhatIfModal,
    commitModalOpen,
    flushSaveNow,
    inspector,
    isObsidian,
    mobileDrawerOpen,
    notify,
    openQuickCapture,
    quickModalOpen,
    redo,
    searchOpen,
    setInspector,
    setSettingsOpen,
    setTrashModalOpen,
    setVaultModalOpen,
    setViewMode,
    settingsOpen,
    toggleSidebar,
    tr,
    trashModalOpen,
    undo,
    variantCompare,
    vaultModalOpen,
    whatIfSeed,
  ]);

  if (loading) {
    return (
      <div className="h-full min-h-[320px] flex flex-col items-center justify-center gap-3">
        <Feather className="w-7 h-7 animate-pulse" style={{ color: 'var(--accent-indigo)' }} />
        <p className="font-serif-editorial text-sm" style={{ color: 'var(--text-muted)' }}>
          {tr('正在铺展手稿与剧情分支仓库…', 'Loading manuscript and story branch repository…')}
        </p>
      </div>
    );
  }

  if (!repo) {
    if (initError) {
      return (
        <div
          className="h-full min-h-[320px] flex items-center justify-center p-6"
          style={{ background: 'var(--bg-canvas)' }}
        >
          <div className="paper-elevated w-full max-w-md rounded-2xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  background: 'var(--accent-vermilion-soft)',
                  color: 'var(--accent-vermilion)',
                }}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1 min-w-0">
                <h2 className="font-serif-editorial text-base font-bold">
                  {tr('读取本地作品库失败', 'Failed to open local novel vault')}
                </h2>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {tr(
                    '为避免误覆盖你原有的大纲文件，墨枝已暂停进入空白欢迎页。这通常是云同步占用或插件刚完成更新所致，请点击下方按钮重试。',
                    'To protect your existing outline files from accidental overwrite, InkBranch did not open a blank workspace. Retry below once file sync settles.'
                  )}
                </p>
              </div>
            </div>

            <pre
              className="text-[11px] font-mono-code p-3 rounded-xl overflow-auto max-h-36 whitespace-pre-wrap break-all"
              style={{
                background: 'var(--bg-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              {initError}
            </pre>

            <button
              type="button"
              onClick={() => {
                void retryInitialize();
              }}
              className="w-full py-2.5 rounded-xl text-xs font-medium text-white flex items-center justify-center gap-1.5 cursor-pointer transition hover:opacity-95"
              style={{ background: 'var(--accent-indigo)' }}
            >
              <RotateCw className="w-3.5 h-3.5" />
              {tr('重新读取作品库', 'Retry loading vault')}
            </button>
          </div>
        </div>
      );
    }
    return <WelcomeScreen />;
  }

  return (
    <ContextMenuProvider
      onOpenCommandPalette={() => setSearchOpen(true)}
      onOpenCommitModal={() => setCommitModalOpen(true)}
    >
      <div
        ref={shellRef}
        className={`h-full w-full flex overflow-hidden relative ${
          isObsidian ? 'flex-col' : 'flex-col md:flex-row'
        }`}
        style={{ background: isObsidian ? 'var(--bg-canvas)' : 'var(--bg-shell)' }}
      >
        {isObsidian && !isCompact && (
          <ObsidianTopBar
            branchMenuOpen={branchMenuOpen}
            onToggleBranchMenu={() => setBranchMenuOpen((v) => !v)}
            onCloseBranchMenu={() => setBranchMenuOpen(false)}
            onOpenCommitModal={() => setCommitModalOpen(true)}
            onOpenSearch={() => setSearchOpen(true)}
          />
        )}

        {isCompact && (
          <MobileTopBar
            onOpenDrawer={() => setMobileDrawerOpen(true)}
            onOpenCommitModal={() => setCommitModalOpen(true)}
            onOpenSearch={() => setSearchOpen(true)}
          />
        )}

        {(!isObsidian || isCompact) && (
          <WorkspaceSidebar
            isCompact={isCompact}
            mobileDrawerOpen={mobileDrawerOpen}
            onCloseMobileDrawer={() => setMobileDrawerOpen(false)}
            branchMenuOpen={branchMenuOpen}
            onToggleBranchMenu={() => setBranchMenuOpen((v) => !v)}
            onCloseBranchMenu={() => setBranchMenuOpen(false)}
            onOpenCommitModal={() => setCommitModalOpen(true)}
            onOpenSearch={() => setSearchOpen(true)}
          />
        )}

        {/* Main workspace panel (flush in Obsidian; framed in standalone desktop) */}
        <div
          className={`flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden ${
            isObsidian || isCompact ? 'p-0' : 'p-2 pl-0'
          }`}
        >
          <ExternalSyncConflictBanner />
          <div
            className={`flex-1 min-w-0 min-h-0 flex overflow-hidden relative ${
              isObsidian || isCompact ? 'rounded-none border-0' : 'workspace-frame rounded-2xl'
            }`}
            style={{ background: 'var(--bg-surface)' }}
          >
            <main className="h-full flex-1 min-w-0 min-h-0 overflow-hidden">
              {viewMode === 'inspirations' && <InspirationsView />}
              {viewMode === 'scenes' && <ScenesHubView />}
              {viewMode === 'chapters' && <ChaptersView />}
              {viewMode === 'write' && <WritingView />}
              {viewMode === 'characters' && <CharactersView />}
              {viewMode === 'world' && <WorldView />}
              {viewMode === 'foreshadowing' && <ForeshadowingView />}
              {viewMode === 'branches' && <BranchesView />}
              {viewMode === 'dashboard' && (
                <React.Suspense
                  fallback={
                    <div className="h-full w-full flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                      <Feather className="w-4 h-4 animate-pulse" style={{ color: 'var(--accent-indigo)' }} />
                      <span>{tr('正在加载全书统计看板…', 'Loading book analytics dashboard…')}</span>
                    </div>
                  }
                >
                  <DashboardView />
                </React.Suspense>
              )}
            </main>

            {viewMode !== 'branches' && <InspectorDrawer />}
          </div>
        </div>

        <SceneWorkbenchModal />
        <SceneVariantCompareModal />
        <QuickInspirationModal />
        <CommitModal open={commitModalOpen} onClose={() => setCommitModalOpen(false)} />
        <WhatIfModal />
        <VaultSwitcherModal />
        <TrashWorkbenchModal />
        <SettingsModal />
        <CommandPalette
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          collapsed={collapsed}
          onOpenCommitModal={() => setCommitModalOpen(true)}
        />
        <ToastBanner />
      </div>
    </ContextMenuProvider>
  );
};

export function App() {
  return (
    <AppErrorBoundary>
      <SettingsProvider>
        <ConfirmDialogProvider>
          <NovelProvider>
            <InspirationProvider>
              <WorkbenchShell />
            </InspirationProvider>
          </NovelProvider>
        </ConfirmDialogProvider>
      </SettingsProvider>
    </AppErrorBoundary>
  );
}

export default App;
