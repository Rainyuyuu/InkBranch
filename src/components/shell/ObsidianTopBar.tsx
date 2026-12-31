import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookmarkCheck,
  ChevronsUpDown,
  Feather,
  GitBranch,
  Loader2,
  MoreHorizontal,
  Redo2,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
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
import { computeNavBadgeCounts, getNavBadgeCount, NAV_ITEMS } from './navItems';

export interface ObsidianTopBarProps {
  branchMenuOpen: boolean;
  onToggleBranchMenu: () => void;
  onCloseBranchMenu: () => void;
  onOpenCommitModal: () => void;
  onOpenSearch: () => void;
}

export const ObsidianTopBar: React.FC<ObsidianTopBarProps> = ({
  branchMenuOpen,
  onToggleBranchMenu,
  onCloseBranchMenu,
  onOpenCommitModal,
  onOpenSearch,
}) => {
  const { locale, isEn, tr } = useI18n();
  const { settings, setSettingsOpen } = useSettings();
  const { items: inspirations, inspirationTrashRecords, openQuickCapture } = useInspirations();
  const [fontPopoverOpen, setFontPopoverOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const fontBtnRef = useRef<HTMLButtonElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (branchMenuOpen) {
      setFontPopoverOpen(false);
      setMoreMenuOpen(false);
    }
  }, [branchMenuOpen]);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [moreMenuOpen]);
  const {
    repo,
    switchingBranch,
    canUndo,
    canRedo,
    undoCount,
    redoCount,
    undo,
    redo,
  } = useNovelCore();
  const { saveStatus, saveError, retrySave } = useNovelSaveSync();
  const { bookTrashRecords } = useNovelTrash();
  const { viewMode, setViewMode, setVaultModalOpen, setTrashModalOpen } = useWorkbenchUI();

  if (!repo) return null;

  const { data } = repo;
  const activeInspCount = inspirations.filter((i) => !i.archived).length;
  const badgeCounts = computeNavBadgeCounts(repo, activeInspCount);
  const totalTrashCount = bookTrashRecords.length + inspirationTrashRecords.length;
  const isCustomFontSize = settings.fontSize !== DEFAULT_SETTINGS.fontSize;
  const showBranchPill =
    repo.branches.length > 1 ||
    (repo.currentBranch !== 'main' && repo.currentBranch !== 'master');
  const primaryNavItems = NAV_ITEMS.filter(
    (item) =>
      item.id !== 'branches' &&
      item.id !== 'foreshadowing' &&
      item.id !== 'chapters' &&
      item.id !== 'characters'
  );

  return (
    <div
      className="relative h-11 px-2.5 lg:px-3 border-b flex items-center justify-between gap-1.5 lg:gap-2 shrink-0 z-40 select-none ink-shell-fixed-font"
      style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-ink)' }}
    >
      {/* Left: Book switcher + flush inline nav tabs */}
      <div className="flex items-center gap-1 min-w-0">
        <button
          type="button"
          onClick={() => setVaultModalOpen(true)}
          className="flex items-center gap-1.5 px-1.5 lg:px-2 py-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition shrink-0 max-w-[140px] xl:max-w-[170px]"
          title={tr('切换或新建作品（书架）', 'Switch or create book')}
        >
          <Feather className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-text)' }} />
          <span className="font-serif-editorial font-semibold text-[13px] truncate">
            {data.meta.title}
          </span>
          <ChevronsUpDown className="w-3 h-3 shrink-0 opacity-45" />
        </button>

        <div className="w-px h-4 mx-0.5 lg:mx-1 shrink-0" style={{ background: 'var(--border-ink)' }} />

        <nav className="flex items-center gap-0.5 overflow-x-auto no-scrollbar">
          {primaryNavItems.map((item) => {
            const Icon = item.icon;
            const active =
              viewMode === item.id || (item.id === 'world' && viewMode === 'characters');
            const badge = getNavBadgeCount(item.id, badgeCounts);
            const shortLabel = isEn ? item.shortEn : item.shortZh;
            const fullLabel = isEn ? item.enLabel : item.label;
            const fullDesc = isEn ? item.enDesc : item.desc;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setViewMode(item.id)}
                className="flex items-center gap-1 px-2 lg:px-2.5 py-1 rounded-lg text-[12px] cursor-pointer transition whitespace-nowrap shrink-0"
                style={{
                  background: active ? 'var(--accent-indigo-soft)' : 'transparent',
                  color: active ? 'var(--accent-text)' : 'var(--text-muted)',
                  fontWeight: active ? 600 : 450,
                }}
                title={`${fullLabel} — ${fullDesc} (${item.shortcut})`}
              >
                <Icon
                  className="w-3.5 h-3.5 shrink-0"
                  style={{
                    color: active
                      ? 'var(--accent-text)'
                      : item.id === 'inspirations'
                        ? 'var(--accent-amber)'
                        : 'var(--text-faint)',
                  }}
                />
                <span>{shortLabel}</span>
                {badge && (
                  <span
                    className={`text-[10px] font-mono-code px-1 rounded ${
                      badge.tone === 'vermilion' ? 'inline' : 'hidden 2xl:inline'
                    }`}
                    style={{
                      background:
                        badge.tone === 'vermilion'
                          ? 'var(--accent-vermilion-soft)'
                          : 'transparent',
                      color:
                        badge.tone === 'vermilion'
                          ? 'var(--accent-vermilion)'
                          : active
                            ? 'var(--accent-text)'
                            : 'var(--text-faint)',
                    }}
                  >
                    {badge.text}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Right: Conditional save status & branch pill + Search + Aa + More menu */}
      <div className="flex items-center gap-1 shrink-0">
        {saveStatus === 'error' ? (
          <button
            type="button"
            onClick={() => {
              void retrySave();
            }}
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-white cursor-pointer animate-pulse"
            style={{ background: 'var(--accent-vermilion)' }}
            title={saveError || tr('自动保存失败，点击立即重试', 'Auto-save failed, click to retry')}
          >
            <AlertTriangle className="w-3 h-3 shrink-0" />
            <span>{tr('重试保存', 'Retry save')}</span>
          </button>
        ) : saveStatus === 'saving' ? (
          <span
            className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] shrink-0"
            style={{ color: 'var(--text-faint)' }}
            title={tr('正在自动保存到本地文件…', 'Auto-saving locally…')}
          >
            <Loader2 className="w-3 h-3 animate-spin" />
            <span className="hidden xl:inline">{tr('保存中…', 'Saving…')}</span>
          </span>
        ) : null}

        {showBranchPill && (
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setFontPopoverOpen(false);
                setMoreMenuOpen(false);
                onToggleBranchMenu();
              }}
              className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11.5px] font-medium cursor-pointer hover:bg-[var(--bg-hover)] transition max-w-[120px] xl:max-w-[140px]"
              style={{
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-ink)',
              }}
              title={tr(
                '切换平行剧情线（各线草稿自动独立保留）',
                'Switch story branch (each branch keeps its own draft automatically)'
              )}
            >
              {switchingBranch ? (
                <Loader2
                  className="w-3 h-3 shrink-0 animate-spin"
                  style={{ color: 'var(--accent-indigo)' }}
                />
              ) : (
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{
                    background: repo.isDirty ? 'var(--accent-amber)' : 'var(--accent-sage)',
                  }}
                />
              )}
              <span className="truncate">
                {formatBranchDisplayName(switchingBranch || repo.currentBranch, locale)}
              </span>
            </button>

            <BranchSwitcherMenu
              open={branchMenuOpen}
              onClose={onCloseBranchMenu}
              align="right"
            />
          </div>
        )}

        <button
          type="button"
          onClick={onOpenSearch}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
          style={{ color: 'var(--text-muted)' }}
          title={tr('全局搜索与命令面板 (Ctrl+K)', 'Global search and command palette (Ctrl+K)')}
          aria-label={tr('全局搜索', 'Search')}
        >
          <Search className="w-3.5 h-3.5" />
        </button>

        <div className="relative">
          <button
            ref={fontBtnRef}
            type="button"
            onClick={() => {
              if (branchMenuOpen) onCloseBranchMenu();
              setMoreMenuOpen(false);
              setFontPopoverOpen((v) => !v);
            }}
            aria-expanded={fontPopoverOpen}
            aria-haspopup="dialog"
            aria-label={tr('界面内容字号', 'Interface font size')}
            className={`px-1.5 py-1 rounded-lg font-serif-editorial text-[12px] font-semibold leading-none cursor-pointer transition hover:bg-[var(--bg-hover)] ${
              viewMode === 'write' && !fontPopoverOpen && !isCustomFontSize
                ? 'opacity-55 hover:opacity-100'
                : ''
            }`}
            style={
              fontPopoverOpen || isCustomFontSize
                ? {
                    background: 'var(--bg-elevated)',
                    color: 'var(--text-ink)',
                    border: '1px solid var(--border-ink)',
                  }
                : {
                    color: 'var(--text-muted)',
                    border: '1px solid transparent',
                  }
            }
            title={tr(
              `界面内容字号（当前 ${settings.fontSize}px）`,
              `Interface font size (${settings.fontSize}px)`
            )}
          >
            Aa
          </button>
          <FontSizeQuickPopover
            open={fontPopoverOpen}
            onClose={() => setFontPopoverOpen(false)}
            triggerRef={fontBtnRef}
            placement="bottom-right"
          />
        </div>

        <div ref={moreMenuRef} className="relative">
          <button
            type="button"
            onClick={() => {
              if (branchMenuOpen) onCloseBranchMenu();
              setFontPopoverOpen(false);
              setMoreMenuOpen((v) => !v);
            }}
            aria-expanded={moreMenuOpen}
            aria-haspopup="menu"
            aria-label={tr('更多工具与设置', 'More tools & settings')}
            title={tr('更多工具与设置', 'More tools & settings')}
            className="relative p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
            style={
              moreMenuOpen || viewMode === 'dashboard' || viewMode === 'branches'
                ? {
                    background: 'var(--bg-elevated)',
                    color: 'var(--text-ink)',
                    border: '1px solid var(--border-ink)',
                  }
                : {
                    color: 'var(--text-muted)',
                    border: '1px solid transparent',
                  }
            }
          >
            <MoreHorizontal className="w-3.5 h-3.5" />
            {(repo.isDirty || totalTrashCount > 0) && !moreMenuOpen && (
              <span
                className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full"
                style={{ background: 'var(--accent-amber)' }}
              />
            )}
          </button>

          {moreMenuOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full mt-1.5 w-60 rounded-xl p-1.5 z-50 border"
              style={{
                background: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                boxShadow: 'var(--shadow-float)',
              }}
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setViewMode('dashboard');
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)] transition"
                style={
                  viewMode === 'dashboard'
                    ? { background: 'var(--bg-subtle)', color: 'var(--text-ink)', fontWeight: 600 }
                    : { color: 'var(--text-ink)' }
                }
              >
                <span className="flex items-center gap-2">
                  <BarChart3 className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                  {tr('统计看板', 'Stats dashboard')}
                </span>
                <span className="text-[10px] font-mono-code" style={{ color: 'var(--text-faint)' }}>
                  Ctrl+9
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setTrashModalOpen(true);
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)] transition"
                style={{ color: 'var(--text-ink)' }}
              >
                <span className="flex items-center gap-2">
                  <Trash2
                    className="w-3.5 h-3.5"
                    style={{
                      color: totalTrashCount > 0 ? 'var(--accent-amber)' : 'var(--text-muted)',
                    }}
                  />
                  {tr('废稿箱', 'Trash & Scraps')}
                </span>
                {totalTrashCount > 0 && (
                  <span
                    className="text-[10px] font-mono-code px-1.5 py-0.5 rounded-md"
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
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreMenuOpen(false);
                  openQuickCapture();
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)] transition"
                style={{ color: 'var(--text-ink)' }}
              >
                <span className="flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />
                  {tr('快速记灵感', 'Quick spark')}
                </span>
                <span className="text-[10px] font-mono-code" style={{ color: 'var(--text-faint)' }}>
                  Ctrl+Shift+N
                </span>
              </button>

              <div className="my-1 border-t" style={{ borderColor: 'var(--border-ink)' }} />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreMenuOpen(false);
                  onOpenCommitModal();
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)] transition"
                style={{ color: 'var(--text-ink)' }}
              >
                <span className="flex items-center gap-2">
                  <BookmarkCheck className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                  {tr('存里程碑快照', 'Save milestone')}
                  {repo.isDirty && (
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ background: 'var(--accent-amber)' }}
                    />
                  )}
                </span>
                <span className="text-[10px] font-mono-code" style={{ color: 'var(--text-faint)' }}>
                  Ctrl+Shift+S
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setViewMode('branches');
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)] transition"
                style={
                  viewMode === 'branches'
                    ? { background: 'var(--bg-subtle)', color: 'var(--text-ink)', fontWeight: 600 }
                    : { color: 'var(--text-ink)' }
                }
              >
                <span className="flex items-center gap-2 min-w-0">
                  <GitBranch className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                  <span className="truncate">{tr('剧情分支与对比', 'Branches & compare')}</span>
                </span>
                <span className="text-[10px] font-mono-code shrink-0" style={{ color: 'var(--text-faint)' }}>
                  {formatBranchDisplayName(repo.currentBranch, locale)} · {repo.branches.length}
                </span>
              </button>

              <div className="my-1 border-t" style={{ borderColor: 'var(--border-ink)' }} />

              <div className="flex items-center gap-1 px-0.5 py-0.5">
                <button
                  type="button"
                  role="menuitem"
                  disabled={!canUndo}
                  onClick={() => {
                    undo();
                    setMoreMenuOpen(false);
                  }}
                  className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)] disabled:opacity-35 disabled:cursor-not-allowed transition"
                  style={{ color: 'var(--text-ink)' }}
                  title={tr('撤销 (Ctrl+Z)', 'Undo (Ctrl+Z)')}
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>{tr('撤销', 'Undo')}</span>
                  {undoCount > 0 && (
                    <span className="text-[10px] font-mono-code" style={{ color: 'var(--text-faint)' }}>
                      {undoCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!canRedo}
                  onClick={() => {
                    redo();
                    setMoreMenuOpen(false);
                  }}
                  className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)] disabled:opacity-35 disabled:cursor-not-allowed transition"
                  style={{ color: 'var(--text-ink)' }}
                  title={tr('重做 (Ctrl+Y)', 'Redo (Ctrl+Y)')}
                >
                  <Redo2 className="w-3.5 h-3.5" />
                  <span>{tr('重做', 'Redo')}</span>
                  {redoCount > 0 && (
                    <span className="text-[10px] font-mono-code" style={{ color: 'var(--text-faint)' }}>
                      {redoCount}
                    </span>
                  )}
                </button>
              </div>

              <div className="my-1 border-t" style={{ borderColor: 'var(--border-ink)' }} />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setSettingsOpen(true);
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)] transition"
                style={{ color: 'var(--text-ink)' }}
              >
                <span className="flex items-center gap-2">
                  <Settings className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                  {tr('插件设置', 'Plugin settings')}
                </span>
                <span className="text-[10px] font-mono-code" style={{ color: 'var(--text-faint)' }}>
                  Ctrl+,
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
