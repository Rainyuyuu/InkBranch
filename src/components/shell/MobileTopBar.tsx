import React from 'react';
import { Menu, Sparkles } from 'lucide-react';
import { useInspirations } from '../../store/InspirationContext';
import { useNovelData, useWorkbenchUI } from '../../store/NovelContext';
import { useI18n } from '../../store/SettingsContext';

export interface MobileTopBarProps {
  onOpenDrawer: () => void;
  onOpenCommitModal: () => void;
}

export const MobileTopBar: React.FC<MobileTopBarProps> = ({
  onOpenDrawer,
  onOpenCommitModal,
}) => {
  const { tr } = useI18n();
  const { openQuickCapture } = useInspirations();
  const { repo, switchingBranch } = useNovelData();
  const { setViewMode, setVaultModalOpen } = useWorkbenchUI();

  if (!repo) return null;

  return (
    <div
      className="h-11 px-2.5 border-b flex items-center justify-between gap-2 shrink-0 z-20 select-none"
      style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-ink)' }}
    >
      <div className="flex items-center gap-1.5 min-w-0">
        <button
          type="button"
          onClick={onOpenDrawer}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
          style={{ color: 'var(--text-ink)' }}
          title={tr('打开导航抽屉', 'Open navigation drawer')}
        >
          <Menu className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setVaultModalOpen(true)}
          className="font-serif-editorial font-semibold text-xs truncate cursor-pointer"
          style={{ color: 'var(--text-ink)' }}
          title={tr('切换或新建作品库', 'Switch or create novel vault')}
        >
          {repo.data.meta.title}
        </button>
        <button
          type="button"
          onClick={() => setViewMode('branches')}
          className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-mono-code shrink-0 cursor-pointer"
          style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
          title={tr('查看或切换剧情分支', 'View or switch story branches')}
        >
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{
              background: repo.isDirty ? 'var(--accent-vermilion)' : 'var(--accent-sage)',
            }}
          />
          <span className="max-w-[90px] truncate">{switchingBranch || repo.currentBranch}</span>
        </button>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => openQuickCapture()}
          className="p-1.5 rounded-lg cursor-pointer"
          style={{
            background: 'var(--accent-amber-soft)',
            color: 'var(--accent-amber)',
          }}
          title={tr('随手记灵感', 'Quick capture inspiration')}
        >
          <Sparkles className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onOpenCommitModal}
          className="px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
          style={{
            background: repo.isDirty ? 'var(--accent-vermilion)' : 'var(--bg-subtle)',
            color: repo.isDirty ? '#fff' : 'var(--text-muted)',
          }}
          title={tr('提交快照', 'Commit snapshot')}
        >
          {repo.isDirty ? tr('提交', 'Commit') : tr('已同步', 'Synced')}
        </button>
      </div>
    </div>
  );
};
