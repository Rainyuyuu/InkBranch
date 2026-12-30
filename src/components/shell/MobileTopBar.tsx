import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookmarkCheck,
  Menu,
  Redo2,
  Search,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import { formatBranchDisplayName } from '../../lib/storyConstants';
import { useInspirations } from '../../store/InspirationContext';
import { useNovelData, useWorkbenchUI } from '../../store/NovelContext';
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
  const { settings } = useSettings();
  const { inspirationTrashRecords, openQuickCapture } = useInspirations();
  const [fontPopoverOpen, setFontPopoverOpen] = useState(false);
  const fontBtnRef = useRef<HTMLButtonElement | null>(null);
  const {
    repo,
    switchingBranch,
    saveStatus,
    saveError,
    retrySave,
    canUndo,
    canRedo,
    undo,
    redo,
    bookTrashRecords,
  } = useNovelData();
  const { viewMode, setViewMode, setVaultModalOpen, setTrashModalOpen } = useWorkbenchUI();

  if (!repo) return null;

  const totalTrashCount = bookTrashRecords.length + inspirationTrashRecords.length;
  const isCustomFontSize = settings.fontSize !== DEFAULT_SETTINGS.fontSize;

  return (
    <div
      className="relative h-11 px-2 border-b flex items-center justify-between gap-1.5 shrink-0 z-30 select-none ink-shell-fixed-font"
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
          className="font-serif-editorial font-semibold text-xs truncate cursor-pointer max-w-[110px]"
          style={{ color: 'var(--text-ink)' }}
          title={tr('切换或新建作品（书架）', 'Switch or create book')}
        >
          {repo.data.meta.title}
        </button>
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
          onClick={undo}
          disabled={!canUndo}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-30"
          style={{ color: 'var(--text-muted)' }}
          title={tr('撤销', 'Undo')}
          aria-label={tr('撤销', 'Undo')}
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={!canRedo}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-30"
          style={{ color: 'var(--text-muted)' }}
          title={tr('重做', 'Redo')}
          aria-label={tr('重做', 'Redo')}
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>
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
          onClick={() => setFontPopoverOpen((v) => !v)}
          aria-expanded={fontPopoverOpen}
          aria-haspopup="dialog"
          aria-label={tr('界面内容字号', 'Interface font size')}
          className="px-1.5 py-1 rounded-lg font-serif-editorial text-[11.5px] font-semibold leading-none hover:bg-[var(--bg-hover)] cursor-pointer transition"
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
          onClick={() => setViewMode('dashboard')}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
          style={
            viewMode === 'dashboard'
              ? {
                  background: 'var(--accent-indigo-soft)',
                  color: 'var(--accent-text)',
                }
              : { color: 'var(--text-muted)' }
          }
          title={tr('全书统计看板 (Ctrl+9)', 'Book analytics dashboard (Ctrl+9)')}
          aria-label={tr('全书统计看板', 'Book analytics dashboard')}
        >
          <BarChart3 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setTrashModalOpen(true)}
          className="relative p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
          style={{
            color: totalTrashCount > 0 ? 'var(--accent-amber)' : 'var(--text-muted)',
          }}
          title={
            totalTrashCount > 0
              ? tr(`废稿箱（${totalTrashCount} 条）`, `Trash & Scraps (${totalTrashCount})`)
              : tr('废稿箱', 'Trash & Scraps')
          }
          aria-label={tr('废稿箱', 'Trash & Scraps')}
        >
          <Trash2 className="w-3.5 h-3.5" />
          {totalTrashCount > 0 && (
            <span
              className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full flex items-center justify-center text-[9px] font-mono-code font-medium leading-none"
              style={{
                background: 'color-mix(in srgb, var(--accent-amber) 18%, var(--bg-surface))',
                color: 'var(--accent-amber)',
                border: '1px solid var(--border-ink)',
              }}
            >
              {totalTrashCount > 99 ? '99+' : totalTrashCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => openQuickCapture()}
          className="p-1.5 rounded-lg cursor-pointer"
          style={{
            background: 'var(--accent-amber-soft)',
            color: 'var(--accent-amber)',
          }}
          title={tr('随手记灵感', 'Quick capture inspiration')}
          aria-label={tr('随手记灵感', 'Quick capture')}
        >
          <Sparkles className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onOpenCommitModal}
          className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
          style={{
            background: repo.isDirty ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
            color: repo.isDirty ? 'var(--accent-text)' : 'var(--text-muted)',
          }}
          title={tr('保存历史里程碑快照', 'Save milestone snapshot')}
        >
          <BookmarkCheck className="w-3 h-3" />
          <span className="hidden xs:inline">{tr('里程碑', 'Save')}</span>
        </button>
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
