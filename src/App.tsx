import React, { useEffect, useRef, useState } from 'react';
import { Feather } from 'lucide-react';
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
import { MobileTopBar } from './components/shell/MobileTopBar';
import { NAV_ITEMS } from './components/shell/navItems';
import { ObsidianTopBar } from './components/shell/ObsidianTopBar';
import { WelcomeScreen } from './components/shell/WelcomeScreen';
import { WhatIfModal } from './components/shell/WhatIfModal';
import { WorkspaceSidebar } from './components/shell/WorkspaceSidebar';
import { VaultSwitcherModal } from './components/VaultSwitcherModal';
import { WorldView } from './components/WorldView';
import { isRunningInObsidian } from './lib/hostBridge';
import { InspirationProvider, useInspirations } from './store/InspirationContext';
import { NovelProvider, useNovelData, useWorkbenchUI } from './store/NovelContext';
import { SettingsProvider, useI18n, useSettings } from './store/SettingsContext';

const ToastBanner: React.FC = () => {
  const { toast } = useWorkbenchUI();
  if (!toast) return null;

  return (
    <div
      className="fixed bottom-5 right-5 z-[90] px-4 py-2.5 rounded-xl text-xs font-medium text-white shadow-lg"
      style={{
        background:
          toast.tone === 'error'
            ? 'var(--accent-vermilion)'
            : toast.tone === 'success'
              ? 'var(--accent-sage)'
              : 'var(--accent-indigo)',
      }}
    >
      {toast.text}
    </div>
  );
};

const WorkbenchShell: React.FC = () => {
  const { tr } = useI18n();
  const { settings, toggleSidebar, setSettingsOpen } = useSettings();
  const { openQuickCapture, closeQuickCapture } = useInspirations();
  const { repo, loading, undo, redo } = useNovelData();
  const {
    viewMode,
    setViewMode,
    setInspector,
    setVaultModalOpen,
    closeWhatIfModal,
  } = useWorkbenchUI();

  const [commitModalOpen, setCommitModalOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [isCompact, setIsCompact] = useState(false);
  const shellRef = useRef<HTMLDivElement | null>(null);

  const isObsidian = isRunningInObsidian();
  const collapsed = !isCompact && settings.sidebarCollapsed;

  // Responsive container width detection (< 880px in Obsidian, < 768px in standalone desktop)
  useEffect(() => {
    const el = shellRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const threshold = isObsidian ? 880 : 768;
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

  // Global keyboard shortcuts: Ctrl+Shift+N, Ctrl+K, Ctrl+\, Ctrl+,, Ctrl+S, Ctrl+Z/Y, Ctrl+1..7, Esc
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (mod && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        openQuickCapture();
      } else if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (mod && e.key === '\\') {
        e.preventDefault();
        toggleSidebar();
      } else if (mod && e.key === ',') {
        e.preventDefault();
        setSettingsOpen(true);
      } else if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setCommitModalOpen(true);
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
      } else if (mod && e.key >= '1' && e.key <= '7') {
        const idx = Number(e.key) - 1;
        if (NAV_ITEMS[idx]) {
          e.preventDefault();
          setViewMode(NAV_ITEMS[idx].id);
        }
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setBranchMenuOpen(false);
        setSettingsOpen(false);
        setVaultModalOpen(false);
        setCommitModalOpen(false);
        closeWhatIfModal();
        closeQuickCapture();
        setInspector(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    closeQuickCapture,
    closeWhatIfModal,
    openQuickCapture,
    redo,
    setInspector,
    setSettingsOpen,
    setVaultModalOpen,
    setViewMode,
    toggleSidebar,
    undo,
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
          className={`flex-1 min-w-0 min-h-0 flex overflow-hidden ${
            isObsidian || isCompact ? 'p-0' : 'p-2 pl-0'
          }`}
        >
          <div
            className={`flex-1 min-w-0 flex overflow-hidden relative ${
              isObsidian || isCompact ? 'rounded-none border-0' : 'workspace-frame rounded-2xl'
            }`}
            style={{ background: 'var(--bg-surface)' }}
          >
            <main className="flex-1 min-w-0 overflow-hidden">
              {viewMode === 'inspirations' && <InspirationsView />}
              {viewMode === 'scenes' && <ScenesHubView />}
              {viewMode === 'chapters' && <ChaptersView />}
              {viewMode === 'characters' && <CharactersView />}
              {viewMode === 'world' && <WorldView />}
              {viewMode === 'foreshadowing' && <ForeshadowingView />}
              {viewMode === 'branches' && <BranchesView />}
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
