import React from 'react';
import { useNovelData, useWorkbenchUI } from '../../store/NovelContext';
import { useI18n, useSettings } from '../../store/SettingsContext';
import { useConfirm } from '../ConfirmDialog';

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
  const confirm = useConfirm();
  const { tr } = useI18n();
  const { settings } = useSettings();
  const { repo, checkoutBranch } = useNovelData();
  const { setViewMode } = useWorkbenchUI();

  if (!open || !repo) return null;

  const positionClass =
    align === 'right' ? 'top-9 right-0 w-60' : 'top-10 left-0 w-64';

  const handleSelectBranch = (branchName: string, isCurrent: boolean) => {
    void (async () => {
      onClose();
      if (isCurrent) return;
      if (repo.isDirty) {
        if (settings.confirmBeforeDiscard) {
          const ok = await confirm({
            title: tr('放弃未提交改动并切换分支', 'Discard uncommitted changes and switch branch'),
            message: tr(
              `当前分支有未提交改动，是否放弃改动并切换至「${branchName}」？`,
              `The current branch has uncommitted changes. Discard them and switch to "${branchName}"?`
            ),
            confirmText: tr('放弃并切换', 'Discard and switch'),
            cancelText: tr('取消', 'Cancel'),
            danger: true,
          });
          if (!ok) return;
        }
        await checkoutBranch(branchName, true);
      } else {
        await checkoutBranch(branchName, false);
      }
    })();
  };

  return (
    <div
      className={`absolute ${positionClass} paper-elevated rounded-xl p-2 z-50 space-y-1`}
      onMouseLeave={onClose}
    >
      <div
        className="px-2 py-1 text-[10.5px] font-semibold"
        style={{ color: 'var(--text-faint)' }}
      >
        {tr('快速切换平行剧情线', 'Switch story branch')}
      </div>
      {repo.branches.map((b) => (
        <button
          key={b.name}
          type="button"
          onClick={() => handleSelectBranch(b.name, b.isCurrent)}
          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-mono-code cursor-pointer hover:bg-[var(--bg-hover)]"
          style={{
            background: b.isCurrent ? 'var(--accent-indigo-soft)' : 'transparent',
            color: b.isCurrent ? 'var(--accent-text)' : 'var(--text-ink)',
          }}
        >
          <span className="truncate">{b.name}</span>
          {b.isCurrent && (
            <span className="text-[10px] shrink-0">{tr('当前', 'Current')}</span>
          )}
        </button>
      ))}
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
          {tr('打开分支对比与挑拣合并 →', 'Open branch diff & selective merge →')}
        </button>
      </div>
    </div>
  );
};
