import React, { useEffect, useState } from 'react';
import { GitFork } from 'lucide-react';
import { useNovelData, useWorkbenchUI } from '../../store/NovelContext';
import { useI18n } from '../../store/SettingsContext';

export const WhatIfModal: React.FC = () => {
  const { tr } = useI18n();
  const { repo, createBranch } = useNovelData();
  const { whatIfSeed, closeWhatIfModal } = useWorkbenchUI();
  const [branchName, setBranchName] = useState('');

  useEffect(() => {
    if (whatIfSeed) {
      setBranchName(whatIfSeed.suggestedBranch);
    }
  }, [whatIfSeed]);

  if (!whatIfSeed || !repo) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[3px]"
      onClick={closeWhatIfModal}
      role="dialog"
      aria-modal="true"
      aria-label={tr('创建平行剧情线', 'Create parallel story branch')}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = branchName.trim();
          if (!trimmed) return;
          const autoCommitMsg = repo.isDirty
            ? tr(
                `节点「${whatIfSeed.title}」分叉前自动存里程碑`,
                `Auto-milestone before forking from "${whatIfSeed.title}"`
              )
            : undefined;
          void (async () => {
            await createBranch(trimmed, undefined, autoCommitMsg);
            closeWhatIfModal();
          })();
        }}
        onClick={(e) => e.stopPropagation()}
        className="paper-elevated rounded-2xl w-full max-w-md p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <GitFork className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-vermilion)' }} />
          <h3 className="font-serif-editorial font-semibold text-base">
            {tr(
              `从「${whatIfSeed.title}」分叉平行剧情线`,
              `Fork parallel branch from "${whatIfSeed.title}"`
            )}
          </h3>
        </div>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          {tr(
            '适合推演整本书的另一条剧情走向与结局（每条线草稿独立保留，随时切换或逐条挑拣合并）。如果只是想为这一场戏多写一版不同视角/循环写法，直接在场景内用「平行场景」更轻量。',
            'Best for exploring an alternate storyline or ending across the whole book (drafts stay separated per branch). To try alternate takes of just this single scene, use "Parallel scenes" inside the scene instead.'
          )}
        </p>
        <div>
          <label className="block text-xs mb-1" style={{ color: 'var(--text-muted)' }}>
            {tr('新平行剧情线名称', 'New story branch name')}
          </label>
          <input
            value={branchName}
            onChange={(e) => setBranchName(e.target.value)}
            placeholder={tr('例如：大团圆结局、主角黑化线', 'e.g. happy-ending, dark-arc')}
            className="w-full px-3 py-2 rounded-xl text-xs outline-none ink-field"
            autoFocus
          />
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={closeWhatIfModal}
            className="px-3.5 py-1.5 rounded-xl text-xs cursor-pointer"
            style={{ background: 'var(--bg-subtle)' }}
          >
            {tr('取消', 'Cancel')}
          </button>
          <button
            type="submit"
            disabled={!branchName.trim()}
            className="px-4 py-1.5 rounded-xl text-xs text-white font-medium cursor-pointer disabled:opacity-45"
            style={{ background: 'var(--accent-vermilion)' }}
          >
            {tr('创建并进入新世界线', 'Create and switch branch')}
          </button>
        </div>
      </form>
    </div>
  );
};
