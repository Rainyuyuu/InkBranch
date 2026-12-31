import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookmarkCheck,
  ChevronsUpDown,
  Download,
  Feather,
  FolderKanban,
  GitBranch,
  Loader2,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Redo2,
  Search,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { isSceneUnassigned } from '../../lib/storyAnalytics';
import { formatBranchDisplayName } from '../../lib/storyConstants';
import { useInspirations } from '../../store/InspirationContext';
import {
  useNovelCore,
  useNovelSaveSync,
  useNovelTrash,
  useWorkbenchUI,
} from '../../store/NovelContext';
import { DEFAULT_SETTINGS, useI18n, useSettings } from '../../store/SettingsContext';
import { BranchSwitcherMenu } from './BranchSwitcherMenu';
import { FontSizeQuickPopover } from './FontSizeQuickPopover';
import {
  computeNavBadgeCounts,
  getNavBadgeCount,
  NAV_ITEMS,
  NAV_SECTIONS,
} from './navItems';

export interface WorkspaceSidebarProps {
  isCompact: boolean;
  mobileDrawerOpen: boolean;
  onCloseMobileDrawer: () => void;
  branchMenuOpen: boolean;
  onToggleBranchMenu: () => void;
  onCloseBranchMenu: () => void;
  onOpenCommitModal: () => void;
  onOpenSearch: () => void;
}

export const WorkspaceSidebar: React.FC<WorkspaceSidebarProps> = ({
  isCompact,
  mobileDrawerOpen,
  onCloseMobileDrawer,
  branchMenuOpen,
  onToggleBranchMenu,
  onCloseBranchMenu,
  onOpenCommitModal,
  onOpenSearch,
}) => {
  const { locale, isEn, tr } = useI18n();
  const { settings, isDark, cycleLightDark, toggleSidebar, setSettingsOpen } = useSettings();
  const { items: inspirations, inspirationTrashRecords, openQuickCapture } = useInspirations();
  const [fontPopoverOpen, setFontPopoverOpen] = useState(false);
  const fontBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (branchMenuOpen) setFontPopoverOpen(false);
  }, [branchMenuOpen]);

  useEffect(() => {
    if (isCompact && !mobileDrawerOpen) setFontPopoverOpen(false);
  }, [isCompact, mobileDrawerOpen]);
  const {
    repo,
    switchingBranch,
    canUndo,
    canRedo,
    undoCount,
    redoCount,
    undo,
    redo,
    exportCurrentMarkdown,
  } = useNovelCore();
  const { saveStatus, saveError, retrySave } = useNovelSaveSync();
  const { bookTrashRecords } = useNovelTrash();
  const { viewMode, setViewMode, setVaultModalOpen, setTrashModalOpen } = useWorkbenchUI();

  if (!repo) return null;

  const { data } = repo;
  const collapsed = !isCompact && settings.sidebarCollapsed;
  const activeInspCount = inspirations.filter((i) => !i.archived).length;
  const badgeCounts = computeNavBadgeCounts(repo, activeInspCount);
  const unassignedSceneCount = data.plotCards.filter((s) => isSceneUnassigned(s, data)).length;
  const totalTrashCount = bookTrashRecords.length + inspirationTrashRecords.length;
  const isCustomFontSize = settings.fontSize !== DEFAULT_SETTINGS.fontSize;

  return (
    <>
      {/* Mobile drawer backdrop */}
      {isCompact && mobileDrawerOpen && (
        <div
          className="absolute inset-0 z-40 bg-black/40 backdrop-blur-[1px]"
          onClick={onCloseMobileDrawer}
        />
      )}

      <aside
        className={
          isCompact
            ? `absolute inset-y-0 left-0 z-50 w-[256px] px-2.5 py-2.5 flex flex-col select-none ink-shell-fixed-font shadow-2xl transition-transform duration-200 ${
                mobileDrawerOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'
              }`
            : `shrink-0 h-full flex flex-col z-30 transition-[width] duration-150 select-none ink-shell-fixed-font ${
                collapsed ? 'w-[62px] px-2 py-2.5' : 'w-[236px] px-2.5 py-2.5'
              }`
        }
        style={{
          background: 'var(--bg-shell)',
          borderRight: isCompact ? '1px solid var(--border-ink)' : undefined,
        }}
      >
        {/* 1. Workspace / Vault header */}
        {collapsed ? (
          <div className="flex flex-col items-center gap-1.5 mb-2">
            <button
              type="button"
              onClick={() => setVaultModalOpen(true)}
              className="w-9 h-9 rounded-xl flex items-center justify-center text-white cursor-pointer shadow-sm transition hover:opacity-90"
              style={{ background: 'var(--accent-indigo)' }}
              title={tr(
                `《${data.meta.title}》· 点击切换作品`,
                `"${data.meta.title}" · Click to switch book`
              )}
            >
              <Feather className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleSidebar}
              className="w-9 h-7 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition"
              style={{ color: 'var(--text-muted)' }}
              title={tr('展开侧边栏 (Ctrl+\\)', 'Expand sidebar (Ctrl+\\)')}
            >
              <PanelLeftOpen className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1 mb-2">
            <button
              type="button"
              onClick={() => setVaultModalOpen(true)}
              className="flex-1 min-w-0 flex items-center gap-2 px-2 py-1.5 rounded-xl hover:bg-[var(--bg-hover)] transition cursor-pointer text-left"
              title={tr('点击切换或管理我的作品（书架）', 'Switch or manage books')}
            >
              <div
                className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0 shadow-xs"
                style={{ background: 'var(--accent-indigo)' }}
              >
                <Feather className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1">
                  <span className="font-serif-editorial font-semibold text-[13px] tracking-tight truncate">
                    {data.meta.title}
                  </span>
                  <ChevronsUpDown className="w-3 h-3 shrink-0 opacity-45" />
                </div>
                <div className="text-[10px] truncate" style={{ color: 'var(--text-faint)' }}>
                  {repo.projectPath ? repo.projectName : tr('演示作品', 'Demo book')}
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => (isCompact ? onCloseMobileDrawer() : toggleSidebar())}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition shrink-0"
              style={{ color: 'var(--text-faint)' }}
              title={
                isCompact
                  ? tr('关闭抽屉', 'Close drawer')
                  : tr('收起侧边栏 (Ctrl+\\)', 'Collapse sidebar (Ctrl+\\)')
              }
            >
              {isCompact ? <X className="w-4 h-4" /> : <PanelLeftClose className="w-3.5 h-3.5" />}
            </button>
          </div>
        )}

        {/* 2. Git branch & snapshot capsule */}
        {collapsed ? (
          <div className="flex flex-col items-center gap-1 mb-2.5">
            <button
              type="button"
              onClick={onOpenCommitModal}
              className="relative w-9 h-9 rounded-xl flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition"
              style={{
                color: 'var(--accent-indigo)',
              }}
              title={
                repo.isDirty
                  ? tr(
                      `当前剧情线 ${formatBranchDisplayName(repo.currentBranch, locale)}（草稿已自动保存，点击存里程碑快照）`,
                      `Current branch ${formatBranchDisplayName(repo.currentBranch, locale)} (auto-saved draft — click to save milestone)`
                    )
                  : tr(
                      `当前剧情线 ${formatBranchDisplayName(repo.currentBranch, locale)}（已存最新里程碑）`,
                      `Current branch ${formatBranchDisplayName(repo.currentBranch, locale)} (up to date with milestone)`
                    )
              }
            >
              <GitBranch className="w-4 h-4" />
              {repo.isDirty && (
                <span
                  className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full"
                  style={{ background: 'var(--accent-amber)' }}
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => openQuickCapture()}
              className="w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer transition hover:opacity-90"
              style={{
                background: 'var(--accent-amber-soft)',
                color: 'var(--accent-amber)',
              }}
              title={tr(
                '随手记一条跨项目灵感 (Ctrl+Shift+N)',
                'Quick capture cross-project spark (Ctrl+Shift+N)'
              )}
            >
              <Sparkles className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenSearch}
              className="w-9 h-8 rounded-xl flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition"
              style={{ color: 'var(--text-muted)' }}
              title={tr('搜索与命令面板 (Ctrl+K)', 'Search and command palette (Ctrl+K)')}
            >
              <Search className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="space-y-1.5 mb-3">
            {/* Branch switcher + Commit */}
            <div
              className="flex items-center justify-between gap-1 rounded-xl p-1 relative"
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-ink)',
                boxShadow: 'var(--shadow-card)',
              }}
            >
              <button
                type="button"
                onClick={onToggleBranchMenu}
                className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11.5px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] min-w-0 flex-1"
                style={{ color: 'var(--text-ink)' }}
                title={tr('切换平行剧情线', 'Switch story branch')}
              >
                {switchingBranch ? (
                  <Loader2
                    className="w-3 h-3 shrink-0 animate-spin"
                    style={{ color: 'var(--accent-indigo)' }}
                  />
                ) : (
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{
                      background: repo.isDirty
                        ? 'var(--accent-amber)'
                        : 'var(--accent-sage)',
                    }}
                  />
                )}
                <span className="truncate">
                  {formatBranchDisplayName(switchingBranch || repo.currentBranch, locale)}
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenCommitModal}
                className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition shrink-0 hover:opacity-90"
                style={{
                  background: repo.isDirty ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
                  color: repo.isDirty ? 'var(--accent-text)' : 'var(--text-muted)',
                }}
                title={tr(
                  '草稿已自动保存 · 点击存里程碑快照 (Ctrl+Shift+S)',
                  'Auto-saved · Save milestone snapshot (Ctrl+Shift+S)'
                )}
              >
                <BookmarkCheck className="w-3 h-3" />
                <span>{tr('存里程碑', 'Milestone')}</span>
              </button>

              <BranchSwitcherMenu
                open={branchMenuOpen}
                onClose={onCloseBranchMenu}
                align="left"
              />
            </div>

            {/* Save error retry or active saving indicator (hidden when idle/saved) */}
            {saveStatus === 'error' ? (
              <button
                type="button"
                onClick={() => {
                  void retrySave();
                }}
                className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium text-white cursor-pointer animate-pulse"
                style={{ background: 'var(--accent-vermilion)' }}
                title={
                  saveError ||
                  tr('自动保存失败，点击立即重试', 'Auto-save failed, click to retry')
                }
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{tr('未保存 · 点此重试', 'Unsaved · Click to retry')}</span>
              </button>
            ) : saveStatus === 'saving' ? (
              <div
                className="flex items-center px-2 text-[10.5px]"
                style={{ color: 'var(--text-faint)' }}
              >
                <span className="inline-flex items-center gap-1">
                  <Loader2 className="w-2.5 h-2.5 animate-spin" />
                  {tr('正在自动保存…', 'Auto-saving…')}
                </span>
              </div>
            ) : null}

            {/* Search trigger */}
            <button
              type="button"
              onClick={onOpenSearch}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs cursor-pointer transition hover:border-[var(--border-strong)]"
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-muted)',
              }}
              title={tr('全局搜索与命令面板 (Ctrl+K)', 'Global search and command palette (Ctrl+K)')}
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 shrink-0 opacity-70" />
                <span className="truncate">{tr('搜索 / 命令…', 'Search / commands…')}</span>
              </span>
              <kbd
                className="font-mono-code text-[10px] px-1.5 py-0.5 rounded shrink-0"
                style={{ background: 'var(--bg-subtle)', color: 'var(--text-faint)' }}
              >
                Ctrl+K
              </kbd>
            </button>

            {/* Quick capture + undo/redo compact row */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => openQuickCapture()}
                className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition hover:opacity-90"
                style={{
                  background: 'var(--accent-amber-soft)',
                  color: 'var(--accent-amber)',
                }}
                title={tr(
                  '随时记一条跨项目灵感 (Ctrl+Shift+N)',
                  'Quick capture cross-project spark (Ctrl+Shift+N)'
                )}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{tr('记灵感', 'Spark')}</span>
              </button>

              <div
                className="flex items-center rounded-xl p-0.5"
                style={{
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-ink)',
                }}
              >
                <button
                  type="button"
                  onClick={undo}
                  disabled={!canUndo}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition disabled:opacity-30 disabled:cursor-not-allowed"
                  title={
                    canUndo
                      ? tr(
                          `撤销 (Ctrl+Z · 可撤销 ${undoCount} 步)`,
                          `Undo (Ctrl+Z · ${undoCount} steps)`
                        )
                      : tr('暂无可撤销操作', 'Nothing to undo')
                  }
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={redo}
                  disabled={!canRedo}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition disabled:opacity-30 disabled:cursor-not-allowed"
                  title={
                    canRedo
                      ? tr(
                          `重做 (Ctrl+Y · 可重做 ${redoCount} 步)`,
                          `Redo (Ctrl+Y · ${redoCount} steps)`
                        )
                      : tr('暂无可重做操作', 'Nothing to redo')
                  }
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 3. Grouped navigation sections */}
        <nav className="flex-1 overflow-y-auto space-y-3 pr-0.5">
          {NAV_SECTIONS.filter(
            (sec) => sec.id !== 'git' || repo.branches.length > 1 || viewMode === 'branches'
          ).map((sec) => {
            const secItems = NAV_ITEMS.filter(
              (i) =>
                i.section === sec.id &&
                i.id !== 'foreshadowing' &&
                i.id !== 'chapters' &&
                i.id !== 'characters'
            );
            return (
              <div key={sec.id} className="space-y-0.5">
                {!collapsed && (
                  <div
                    className="px-2.5 pb-1 text-[10.5px] font-medium tracking-wider"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {isEn ? sec.enLabel : sec.label}
                  </div>
                )}
                {secItems.map((item) => {
                  const Icon = item.icon;
                  const active =
                    viewMode === item.id || (item.id === 'world' && viewMode === 'characters');
                  const badge = getNavBadgeCount(item.id, badgeCounts);
                  const itemLabel = isEn ? item.enLabel : item.label;
                  const itemDesc = isEn ? item.enDesc : item.desc;

                  if (collapsed) {
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setViewMode(item.id)}
                        className="w-full h-9 rounded-xl flex items-center justify-center cursor-pointer transition relative"
                        style={{
                          background: active ? 'var(--bg-elevated)' : 'transparent',
                          border: active
                            ? '1px solid var(--border-ink)'
                            : '1px solid transparent',
                          boxShadow: active ? 'var(--shadow-card)' : 'none',
                          color: active ? 'var(--accent-indigo)' : 'var(--text-muted)',
                        }}
                        title={`${itemLabel} — ${itemDesc} (${item.shortcut})`}
                      >
                        <Icon className="w-[17px] h-[17px]" />
                        {item.id === 'foreshadowing' && badgeCounts.openForeCount > 0 && (
                          <span
                            className="absolute top-1 right-1.5 w-2 h-2 rounded-full"
                            style={{ background: 'var(--accent-vermilion)' }}
                          />
                        )}
                      </button>
                    );
                  }

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setViewMode(item.id);
                        if (isCompact) onCloseMobileDrawer();
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-[7px] rounded-xl text-[13px] cursor-pointer transition group"
                      style={{
                        background: active ? 'var(--bg-elevated)' : 'transparent',
                        border: active
                          ? '1px solid var(--border-ink)'
                          : '1px solid transparent',
                        boxShadow: active ? 'var(--shadow-card)' : 'none',
                        color: active ? 'var(--text-ink)' : 'var(--text-muted)',
                        fontWeight: active ? 600 : 450,
                      }}
                      title={`${itemDesc} (${item.shortcut})`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className="w-4 h-4 shrink-0 transition-colors"
                          style={{
                            color: active
                              ? 'var(--accent-indigo)'
                              : item.id === 'inspirations'
                                ? 'var(--accent-amber)'
                                : 'var(--text-faint)',
                          }}
                        />
                        <span className="truncate">{itemLabel}</span>
                        {item.id === 'scenes' && unassignedSceneCount > 0 && (
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ background: 'var(--accent-amber)' }}
                            title={tr(
                              `含 ${unassignedSceneCount} 个待安排场景`,
                              `${unassignedSceneCount} unassigned scenes`
                            )}
                          />
                        )}
                      </span>
                      {badge && (
                        <span
                          className="text-[10.5px] font-mono-code px-1.5 py-0.5 rounded-md shrink-0"
                          style={{
                            background:
                              badge.tone === 'vermilion'
                                ? 'var(--accent-vermilion-soft)'
                                : badge.tone === 'amber'
                                  ? 'var(--accent-amber-soft)'
                                  : 'transparent',
                            color:
                              badge.tone === 'vermilion'
                                ? 'var(--accent-vermilion)'
                                : badge.tone === 'amber'
                                  ? 'var(--accent-amber)'
                                  : 'var(--text-faint)',
                          }}
                        >
                          {badge.text}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}

          {/* Dashboard & quiet single-branch utility entries */}
          <div className="pt-2 border-t space-y-0.5" style={{ borderColor: 'var(--border-ink)' }}>
            {repo.branches.length <= 1 && viewMode !== 'branches' && (
              collapsed ? (
                <button
                  type="button"
                  onClick={() => setViewMode('branches')}
                  className="w-full h-9 rounded-xl flex items-center justify-center cursor-pointer transition relative"
                  style={{
                    color: 'var(--text-muted)',
                    border: '1px solid transparent',
                  }}
                  title={tr('分支与里程碑 (Ctrl+8)', 'Branches & milestones (Ctrl+8)')}
                >
                  <GitBranch className="w-[17px] h-[17px]" />
                  {repo.isDirty && (
                    <span
                      className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full"
                      style={{ background: 'var(--accent-amber)' }}
                    />
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('branches');
                    if (isCompact) onCloseMobileDrawer();
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-[6px] rounded-xl text-[12px] cursor-pointer transition hover:bg-[var(--bg-hover)]"
                  style={{
                    color: 'var(--text-faint)',
                    fontWeight: 450,
                  }}
                  title={tr('查看历史里程碑或新建平行分支 (Ctrl+8)', 'View milestones or create parallel branches (Ctrl+8)')}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <GitBranch className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{tr('分支与里程碑', 'Branches & milestones')}</span>
                  </span>
                  {repo.isDirty && (
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ background: 'var(--accent-amber)' }}
                    />
                  )}
                </button>
              )
            )}
            {collapsed ? (
              <button
                type="button"
                onClick={() => setViewMode('dashboard')}
                className="w-full h-9 rounded-xl flex items-center justify-center cursor-pointer transition"
                style={{
                  background: viewMode === 'dashboard' ? 'var(--bg-elevated)' : 'transparent',
                  border:
                    viewMode === 'dashboard'
                      ? '1px solid var(--border-ink)'
                      : '1px solid transparent',
                  boxShadow: viewMode === 'dashboard' ? 'var(--shadow-card)' : 'none',
                  color: viewMode === 'dashboard' ? 'var(--accent-indigo)' : 'var(--text-muted)',
                }}
                title={tr('全书统计看板 (Ctrl+9)', 'Book analytics dashboard (Ctrl+9)')}
              >
                <BarChart3 className="w-[17px] h-[17px]" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setViewMode('dashboard');
                  if (isCompact) onCloseMobileDrawer();
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-[7px] rounded-xl text-[13px] cursor-pointer transition"
                style={{
                  background: viewMode === 'dashboard' ? 'var(--bg-elevated)' : 'transparent',
                  border:
                    viewMode === 'dashboard'
                      ? '1px solid var(--border-ink)'
                      : '1px solid transparent',
                  boxShadow: viewMode === 'dashboard' ? 'var(--shadow-card)' : 'none',
                  color: viewMode === 'dashboard' ? 'var(--text-ink)' : 'var(--text-muted)',
                  fontWeight: viewMode === 'dashboard' ? 600 : 450,
                }}
                title={tr(
                  '全书字数、每日码字趋势、分卷进度与健康度总览 (Ctrl+9)',
                  'Book word counts, daily trend, act progress & story health (Ctrl+9)'
                )}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <BarChart3
                    className="w-4 h-4 shrink-0"
                    style={{
                      color:
                        viewMode === 'dashboard' ? 'var(--accent-indigo)' : 'var(--text-faint)',
                    }}
                  />
                  <span className="truncate">{tr('统计看板', 'Dashboard')}</span>
                </span>
                <span
                  className="text-[10px] font-mono-code shrink-0"
                  style={{ color: 'var(--text-faint)' }}
                >
                  Ctrl+9
                </span>
              </button>
            )}
          </div>
        </nav>

        {/* 4. Bottom utility dock */}
        <div
          className={`relative pt-2.5 mt-2 border-t ${
            collapsed
              ? 'flex flex-col items-center gap-1'
              : 'flex items-center justify-between gap-1'
          }`}
          style={{ borderColor: 'var(--border-ink)' }}
        >
          <FontSizeQuickPopover
            open={fontPopoverOpen}
            onClose={() => setFontPopoverOpen(false)}
            triggerRef={fontBtnRef}
            placement="top-left"
          />
          {collapsed ? (
            <>
              <button
                type="button"
                onClick={() => setVaultModalOpen(true)}
                className="w-9 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition"
                style={{ color: 'var(--text-muted)' }}
                title={tr('书架 / 切换作品', 'Books / switch novel')}
              >
                <FolderKanban className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setTrashModalOpen(true)}
                className="relative w-9 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition"
                style={{ color: 'var(--text-muted)' }}
                title={
                  totalTrashCount > 0
                    ? tr(`废稿箱（${totalTrashCount} 条）`, `Trash & Scraps (${totalTrashCount})`)
                    : tr('废稿箱', 'Trash & Scraps')
                }
                aria-label={tr('废稿箱', 'Trash & Scraps')}
              >
                <Trash2 className="w-4 h-4" />
                {totalTrashCount > 0 && (
                  <span
                    className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full flex items-center justify-center text-[9.5px] font-mono-code leading-none"
                    style={{
                      background: 'var(--accent-amber-soft)',
                      color: 'var(--accent-amber)',
                    }}
                  >
                    {totalTrashCount > 99 ? '99+' : totalTrashCount}
                  </span>
                )}
              </button>
              <button
                ref={fontBtnRef}
                type="button"
                onClick={() => setFontPopoverOpen((v) => !v)}
                aria-expanded={fontPopoverOpen}
                aria-haspopup="dialog"
                aria-label={tr('界面内容字号', 'Interface font size')}
                className="w-9 h-8 rounded-lg flex items-center justify-center font-serif-editorial text-[12px] font-semibold hover:bg-[var(--bg-hover)] cursor-pointer transition"
                style={
                  fontPopoverOpen || isCustomFontSize
                    ? {
                        background: 'var(--accent-indigo-soft)',
                        color: 'var(--accent-text)',
                      }
                    : { color: 'var(--text-muted)' }
                }
                title={tr(
                  `界面内容字号（当前 ${settings.fontSize}px）`,
                  `Interface font size (${settings.fontSize}px)`
                )}
              >
                Aa
              </button>
              <button
                type="button"
                onClick={cycleLightDark}
                className="w-9 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition"
                style={{ color: 'var(--text-muted)' }}
                title={
                  isDark
                    ? tr('切换浅色主题', 'Switch to light theme')
                    : tr('切换深色主题', 'Switch to dark theme')
                }
              >
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="w-9 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition"
                style={{ color: 'var(--text-muted)' }}
                title={tr('设置中心 (Ctrl+,)', 'Settings (Ctrl+,)')}
              >
                <Settings className="w-4 h-4" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setVaultModalOpen(true)}
                className="flex items-center gap-1.5 px-1.5 py-1.5 rounded-lg text-xs hover:bg-[var(--bg-hover)] cursor-pointer transition min-w-0 shrink-0"
                style={{ color: 'var(--text-muted)' }}
                title={tr('切换 / 新建作品（书架）', 'Switch or create book')}
              >
                <FolderKanban className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{tr('书架', 'Books')}</span>
              </button>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setTrashModalOpen(true);
                    if (isCompact) onCloseMobileDrawer();
                  }}
                  className="flex items-center gap-1 px-1.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
                  style={{ color: 'var(--text-muted)' }}
                  title={
                    totalTrashCount > 0
                      ? tr(`废稿箱（${totalTrashCount} 条）`, `Trash & Scraps (${totalTrashCount})`)
                      : tr('废稿箱', 'Trash & Scraps')
                  }
                  aria-label={tr('废稿箱', 'Trash & Scraps')}
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  {totalTrashCount > 0 && (
                    <span
                      className="text-[10px] font-mono-code leading-none px-1 py-0.5 rounded-md"
                      style={{
                        background: 'var(--accent-amber-soft)',
                        color: 'var(--accent-amber)',
                      }}
                    >
                      {totalTrashCount > 99 ? '99+' : totalTrashCount}
                    </span>
                  )}
                </button>
                <button
                  ref={fontBtnRef}
                  type="button"
                  onClick={() => setFontPopoverOpen((v) => !v)}
                  aria-expanded={fontPopoverOpen}
                  aria-haspopup="dialog"
                  aria-label={tr('界面内容字号', 'Interface font size')}
                  className="px-1.5 py-1 rounded-lg font-serif-editorial text-[12px] font-semibold leading-none hover:bg-[var(--bg-hover)] cursor-pointer transition"
                  style={
                    fontPopoverOpen || isCustomFontSize
                      ? {
                          background: 'var(--accent-indigo-soft)',
                          color: 'var(--accent-text)',
                        }
                      : { color: 'var(--text-muted)' }
                  }
                  title={tr(
                    `界面内容字号（当前 ${settings.fontSize}px）`,
                    `Interface font size (${settings.fontSize}px)`
                  )}
                >
                  Aa
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void exportCurrentMarkdown();
                  }}
                  className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
                  style={{ color: 'var(--text-muted)' }}
                  title={tr(
                    '导出当前分支大纲为 Markdown',
                    'Export current branch outline as Markdown'
                  )}
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={cycleLightDark}
                  className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
                  style={{ color: 'var(--text-muted)' }}
                  title={
                    isDark
                      ? tr('切换浅色主题', 'Switch to light theme')
                      : tr('切换深色主题', 'Switch to dark theme')
                  }
                >
                  {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
                  style={{ color: 'var(--text-muted)' }}
                  title={tr('设置中心 (Ctrl+,)', 'Settings (Ctrl+,)')}
                >
                  <Settings className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          )}
        </div>
      </aside>
    </>
  );
};
