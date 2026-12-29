import React from 'react';
import { Feather, GitMerge } from 'lucide-react';
import { formatBranchDisplayName } from '../../lib/storyConstants';
import { useI18n } from '../../store/SettingsContext';
import type { BranchEvaluation } from '../../types/novel';
import { AutoResizeTextarea } from '../AutoResizeTextarea';

interface BranchNotesPanelProps {
  currentBranch: string;
  baseRef: string;
  compareRef: string;
  evalBase: BranchEvaluation;
  evalCompare: BranchEvaluation;
  onUpdateEvaluation: (branchName: string, ev: BranchEvaluation) => Promise<void>;
  onCheckoutBranch: (branchName: string) => Promise<void>;
  onAdoptAndMerge: (branchName: string) => Promise<void>;
}

export const BranchNotesPanel: React.FC<BranchNotesPanelProps> = ({
  currentBranch,
  baseRef,
  compareRef,
  evalBase,
  evalCompare,
  onUpdateEvaluation,
  onCheckoutBranch,
  onAdoptAndMerge,
}) => {
  const { locale, tr } = useI18n();

  const cards =
    baseRef === compareRef
      ? [
          {
            slot: 'base',
            refName: baseRef,
            ev: evalBase,
            accent: 'var(--accent-indigo)',
            soft: 'var(--accent-indigo-soft)',
            badge: tr('当前分支', 'Current branch'),
          },
        ]
      : [
          {
            slot: 'base',
            refName: baseRef,
            ev: evalBase,
            accent: 'var(--accent-indigo)',
            soft: 'var(--accent-indigo-soft)',
            badge: tr('基准线 A', 'Base A'),
          },
          {
            slot: 'compare',
            refName: compareRef,
            ev: evalCompare,
            accent: 'var(--accent-vermilion)',
            soft: 'var(--accent-vermilion-soft)',
            badge: tr('对比线 B', 'Compare B'),
          },
        ];

  return (
    <div
      key="tab-notes"
      className={`grid grid-cols-1 ${baseRef === compareRef ? '' : 'xl:grid-cols-2'} gap-5`}
    >
      {cards.map(({ slot, refName, ev, accent, soft, badge }) => (
        <div
          key={`${slot}-${refName}`}
          className="paper-surface rounded-xl p-5 flex flex-col gap-4 min-w-0"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <span
                className="px-2 py-0.5 rounded text-[10.5px] font-semibold"
                style={{ background: soft, color: accent }}
              >
                {badge}
              </span>
              <h3 className="font-serif-editorial font-bold text-base mt-1.5">
                {formatBranchDisplayName(refName, locale)}
              </h3>
            </div>
            <Feather className="w-4 h-4 mt-1 opacity-60" style={{ color: accent }} />
          </div>

          <div>
            <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
              {tr('这一版的一句话备注', 'One-line summary')}
            </label>
            <input
              value={ev.tagline}
              onChange={(e) => {
                void onUpdateEvaluation(refName, { ...ev, tagline: e.target.value });
              }}
              placeholder={tr(
                '比如：如果主角在第三卷选择不救所有人…',
                'e.g. What if the protagonist refuses to save everyone in Act 3…'
              )}
              className="w-full px-3 py-2 rounded-lg text-xs outline-none"
              style={{
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-ink)',
              }}
            />
          </div>

          <div className="flex-1 flex flex-col">
            <label className="block text-xs font-serif-editorial font-semibold mb-1.5">
              {tr('备注', 'Notes')}
            </label>
            <AutoResizeTextarea
              minRows={10}
              value={ev.authorNote}
              onChange={(e) => {
                void onUpdateEvaluation(refName, { ...ev, authorNote: e.target.value });
              }}
              placeholder={tr(
                '写下你对这条剧情线的真实想法：哪里写顺了、哪里觉得别扭、哪些桥段舍不得删、和另一版比起来更喜欢什么感觉……',
                'Write your candid evaluation of this branch: what flows well, what feels off, scenes worth keeping, and how it compares to other versions…'
              )}
              className="w-full px-3.5 py-3 rounded-lg text-sm leading-7 outline-none font-serif-editorial"
              style={{
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-ink)',
              }}
            />
          </div>

          <div
            className="pt-3 border-t flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--border-ink)' }}
          >
            {refName !== currentBranch ? (
              <>
                <button
                  onClick={() => {
                    void onCheckoutBranch(refName);
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                  style={{ background: 'var(--bg-subtle)' }}
                >
                  {tr('切换到此分支编辑', 'Switch to branch')}
                </button>
                <button
                  onClick={() => {
                    void onAdoptAndMerge(refName);
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer"
                  style={{ background: accent }}
                >
                  <GitMerge className="w-3.5 h-3.5" />
                  {tr('采纳并合并至当前线', 'Adopt & merge')}
                </button>
              </>
            ) : (
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {tr('当前正处于此剧情分支', 'Currently on this branch')}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
};
