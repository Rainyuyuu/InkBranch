import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookmarkCheck,
  GitBranch,
  Menu,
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
import { FontSizeQuickPopover } from './FontSizeQuickPopover';

export interface MobileTopBarProps {
  onOpenDrawer: () => void;
  onOpenCommitModal: () => void;
  onOpenSearch: () => void;
}

export const MobileTopBar: React.FC<MobileTopBarProps> = ({
  onOpenDrawer,
  onOpenCommitModal,
  onOpenSearch,
}) => {
  const { locale, tr } = useI18n();
  const { settings, setSettingsOpen } = useSettings();
  const { inspirationTrashRecords, openQuickCapture } = useInspirations();
  const [fontPopoverOpen, setFontPopoverOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const fontBtnRef = useRef<HTMLButtonElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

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

  const totalTrashCount = bookTrashRecords.length + inspirationTrashRecords.length;
  const isCustomFontSize = settings.fontSize !== DEFAULT_SETTINGS.fontSize;
  const showBranchPill =
    repo.branches.length > 1 ||
    (repo.currentBranch !== 'main' && repo.currentBranch !== 'master');

  return (
    <div
      className="relative h-11 px-2 border-b flex items-center justify-between gap-1.5 shrink-0 z-40 select-none ink-shell-fixed-font"
      style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-ink)' }}
    >
      <div className="flex items-center gap-1 min-w-0">
        <button
          type="button"
          onClick={onOpenDrawer}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
          style={{ color: 'var(--text-ink)' }}
          title={tr('打开导航抽屉', 'Open navigation drawer')}
          aria-label={tr('打开导航抽屉', 'Open navigation drawer')}
        >
          <Menu className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setVaultModalOpen(true)}
          className="font-serif-editorial font-semibold text-xs truncate cursor-pointer max-w-[140px]"
          style={{ color: 'var(--text-ink)' }}
          title={tr('切换或新建作品（书架）', 'Switch or create book')}
        >
          {repo.data.meta.title}
        </button>
        {showBranchPill && (
          <button
            type="button"
            onClick={() => setViewMode('branches')}
            className="flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] font-medium shrink-0 cursor-pointer"
            style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
            title={tr('查看或切换剧情线', 'View or switch story branches')}
          >
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{
                background: repo.isDirty ? 'var(--accent-amber)' : 'var(--accent-sage)',
              }}
            />
            <span className="max-w-[74px] truncate">
              {formatBranchDisplayName(switchingBranch || repo.currentBranch, locale)}
            </span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-0.5 shrink-0">
        {saveStatus === 'error' && (
          <button
            type="button"
            onClick={() => {
              void retrySave();
            }}
            className="p-1.5 rounded-lg text-white cursor-pointer animate-pulse"
            style={{ background: 'var(--accent-vermilion)' }}
            title={saveError || tr('保存失败，点击重试', 'Save failed, tap to retry')}
            aria-label={tr('重试保存', 'Retry save')}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={onOpenSearch}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
          title={tr('全局搜索与命令面板', 'Search & commands')}
          aria-label={tr('全局搜索', 'Search')}
        >
          <Search className="w-3.5 h-3.5" />
        </button>
        <button
          ref={fontBtnRef}
          type="button"
          onClick={() => {
            setMoreMenuOpen(false);
            setFontPopoverOpen((v) => !v);
          }}
          aria-expanded={fontPopoverOpen}
          aria-haspopup="dialog"
          aria-label={tr('界面内容字号', 'Interface font size')}
          className="px-1.5 py-1 rounded-lg font-serif-editorial text-[11.5px] font-semibold leading-none hover:bg-[var(--bg-hover)] cursor-pointer transition"
          style={
            fontPopoverOpen || isCustomFontSize
              ? {
                  background: 'var(--bg-elevated)',
                  color: 'var(--text-ink)',
                  border: '1px solid var(--border-ink)',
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

        <div ref={moreMenuRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setFontPopoverOpen(false);
              setMoreMenuOpen((v) => !v);
            }}
            aria-expanded={moreMenuOpen}
            aria-haspopup="menu"
            aria-label={tr('更多工具', 'More tools')}
            title={tr('更多工具', 'More tools')}
            className="relative p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
            style={
              moreMenuOpen || viewMode === 'dashboard' || viewMode === 'branches'
                ? {
                    background: 'var(--bg-elevated)',
                    color: 'var(--text-ink)',
                    border: '1px solid var(--border-ink)',
                  }
                : { color: 'var(--text-muted)', border: '1px solid transparent' }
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
              className="absolute right-0 top-full mt-1.5 w-56 rounded-xl p-1.5 z-50 border"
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
                  {tr('统计看板', 'Dashboard')}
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
                </span>
                {repo.isDirty && (
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ background: 'var(--accent-amber)' }}
                  />
                )}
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
                  {repo.branches.length}
                </span>
              </button>

              <div className="my-1 border-t" style={{ borderColor: 'var(--border-ink)' }} />

              <div className="flex items-center gap-1 px-1 py-0.5">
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
                  {tr('插件设置', 'Settings')}
                </span>
                <span className="text-[10px] font-mono-code" style={{ color: 'var(--text-faint)' }}>
                  Ctrl+,
                </span>
              </button>
            </div>
          )}
        </div>
      </div>

      <FontSizeQuickPopover
        open={fontPopoverOpen}
        onClose={() => setFontPopoverOpen(false)}
        triggerRef={fontBtnRef}
        placement="bottom-right-inset"
      />
    </div>
  );
};
