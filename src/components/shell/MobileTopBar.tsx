import React from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  Menu,
  Redo2,
  Search,
  Sparkles,
  Undo2,
} from 'lucide-react';
import { formatBranchDisplayName } from '../../lib/storyConstants';
import { useInspirations } from '../../store/InspirationContext';
import { useNovelData, useWorkbenchUI } from '../../store/NovelContext';
import { useI18n } from '../../store/SettingsContext';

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
  const { openQuickCapture } = useInspirations();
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
  } = useNovelData();
  const { setViewMode, setVaultModalOpen } = useWorkbenchUI();

  if (!repo) return null;

  return (
    <div
      className="h-11 px-2 border-b flex items-center justify-between gap-1.5 shrink-0 z-20 select-none"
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
    </div>
  );
};
