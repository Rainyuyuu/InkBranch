import React from 'react';
import { formatBranchDisplayName } from '../../lib/storyConstants';
import { useNovelData, useWorkbenchUI } from '../../store/NovelContext';
import { useI18n } from '../../store/SettingsContext';

export interface BranchSwitcherMenuProps {
  open: boolean;
  onClose: () => void;
  align?: 'left' | 'right';
}

export const BranchSwitcherMenu: React.FC<BranchSwitcherMenuProps> = ({
  open,
  onClose,
  align = 'left',
}) => {
  const { locale, tr } = useI18n();
  const { repo, checkoutBranch } = useNovelData();
  const { setViewMode } = useWorkbenchUI();

  if (!open || !repo) return null;

  const positionClass =
    align === 'right' ? 'top-9 right-0 w-64' : 'top-10 left-0 w-64';

  const handleSelectBranch = (branchName: string, isCurrent: boolean) => {
    void (async () => {
      onClose();
      if (isCurrent) return;
      // 底层自动为各分支保留独立草稿，切分支零丢稿、无需警告打断
      await checkoutBranch(branchName, false);
    })();
  };

  return (
    <div
      className={`absolute ${positionClass} paper-elevated rounded-xl p-2 z-50 space-y-1`}
      onMouseLeave={onClose}
    >
      <div
        className="px-2 py-1 text-[10.5px] font-semibold flex items-center justify-between"
        style={{ color: 'var(--text-faint)' }}
      >
        <span>{tr('快速切换平行剧情线', 'Switch story branch')}</span>
        <span className="font-normal opacity-80">{tr('草稿自动保留', 'Drafts kept')}</span>
      </div>
      {repo.branches.map((b) => {
        const displayName = formatBranchDisplayName(b.name, locale);
        return (
          <button
            key={b.name}
            type="button"
            onClick={() => handleSelectBranch(b.name, b.isCurrent)}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer hover:bg-[var(--bg-hover)]"
            style={{
              background: b.isCurrent ? 'var(--accent-indigo-soft)' : 'transparent',
              color: b.isCurrent ? 'var(--accent-text)' : 'var(--text-ink)',
            }}
          >
            <span className="truncate flex items-center gap-1.5">
              {b.hasDraft && (
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ background: 'var(--accent-amber)' }}
                  title={tr('该剧情线有尚未存里程碑的自动草稿', 'Has auto-saved draft changes')}
                />
              )}
              <span className="truncate">{displayName}</span>
            </span>
            <span
              className="text-[10px] shrink-0"
              style={{ color: b.isCurrent ? 'var(--accent-text)' : 'var(--text-faint)' }}
            >
              {b.isCurrent
                ? tr('当前', 'Current')
                : b.hasDraft
                  ? tr('有草稿', 'Draft')
                  : ''}
            </span>
          </button>
        );
      })}
      <div className="pt-1 border-t" style={{ borderColor: 'var(--border-ink)' }}>
        <button
          type="button"
          onClick={() => {
            onClose();
            setViewMode('branches');
          }}
          className="block w-full px-2.5 py-1.5 rounded-lg text-xs font-medium text-left hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: 'var(--accent-text)' }}
        >
          {tr('打开剧情对比与挑拣合并 →', 'Open branch compare & selective merge →')}
        </button>
      </div>
    </div>
  );
};
