import React, { useState } from 'react';
import { X } from 'lucide-react';
import { formatBranchDisplayName } from '../../lib/storyConstants';
import { useNovelData } from '../../store/NovelContext';
import { useI18n } from '../../store/SettingsContext';

export interface CommitModalProps {
  open: boolean;
  onClose: () => void;
}

export const CommitModal: React.FC<CommitModalProps> = ({ open, onClose }) => {
  const { locale, tr } = useI18n();
  const { repo, commitSnapshot } = useNovelData();
  const [commitMessage, setCommitMessage] = useState('');

  if (!open || !repo) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[3px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={tr('保存历史里程碑快照', 'Save milestone snapshot')}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const msg = commitMessage.trim() || tr('保存大纲里程碑', 'Save outline milestone');
          void (async () => {
            await commitSnapshot(msg);
            setCommitMessage('');
            onClose();
          })();
        }}
        onClick={(e) => e.stopPropagation()}
        className="paper-elevated rounded-2xl w-full max-w-md p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-serif-editorial font-semibold text-base">
            {tr('保存里程碑快照', 'Save milestone snapshot')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
            title={tr('关闭', 'Close')}
            aria-label={tr('关闭', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          {tr('你的编辑均已实时自动保存。在当前剧情线「', 'Your edits are auto-saved in real time. Saving a milestone on "')}
          <span className="font-semibold" style={{ color: 'var(--text-ink)' }}>
            {formatBranchDisplayName(repo.currentBranch, locale)}
          </span>
          {tr(
            '」存一个命名里程碑，方便日后随时回看历史版本、从某节点分叉，或与平行线逐条对比。',
            '" records a named checkpoint of all scenes, chapters, characters, clues, and lore for history preview, forking, or branch comparison.'
          )}
        </p>
        <input
          value={commitMessage}
          onChange={(e) => setCommitMessage(e.target.value)}
          placeholder={tr(
            '例如：重写第三卷高潮，让顾怀章提前亮出底牌',
            'e.g. Rewrite Act 3 climax with early reveal'
          )}
          className="w-full px-3 py-2 rounded-xl text-xs outline-none ink-field"
          autoFocus
        />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-xl text-xs cursor-pointer"
            style={{ background: 'var(--bg-subtle)' }}
          >
            {tr('取消', 'Cancel')}
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 rounded-xl text-xs text-white font-medium cursor-pointer"
            style={{ background: 'var(--accent-indigo)' }}
          >
            {tr('保存里程碑', 'Save milestone')}
          </button>
        </div>
      </form>
    </div>
  );
};
