import React, { useEffect, useState } from 'react';
import {
  BookmarkCheck,
  CheckCircle2,
  Eye,
  GitBranch,
  GitCompare,
  GitFork,
  GitMerge,
  Loader2,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { DagLayoutResult } from '../../lib/dagLayout';
import { formatBranchDisplayName } from '../../lib/storyConstants';
import { useI18n } from '../../store/SettingsContext';
import type { GitCommit, RepoSnapshot } from '../../types/novel';
import { useConfirm } from '../ConfirmDialog';

interface BranchDagSidebarProps {
  repo: RepoSnapshot;
  dag: DagLayoutResult;
  mobileVisible: boolean;
  switchingBranch: string | null;
  forkFromRef: string;
  previewCommitHash: string | null;
  onSetForkFromRef: (ref: string) => void;
  onPreviewCommit: (commit: GitCommit) => void;
  onCompareCommitWithCurrent: (commit: GitCommit) => void;
  onCommitSnapshot: (message: string) => Promise<void>;
  onDiscardChanges: () => Promise<void>;
  onCheckoutBranch: (branchName: string) => Promise<void>;
  onCreateBranch: (name: string, fromRef?: string, autoCommitMsg?: string) => Promise<void>;
  onDeleteBranch: (branchName: string) => Promise<void>;
  onOpenSelectiveMerge: (branchName: string) => Promise<void>;
  onQuickMergeBranch: (branchName: string) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const ROW_H = 74;
const LANE_W = 22;

export const BranchDagSidebar: React.FC<BranchDagSidebarProps> = ({
  repo,
  dag,
  mobileVisible,
  switchingBranch,
  forkFromRef,
  previewCommitHash,
  onSetForkFromRef,
  onPreviewCommit,
  onCompareCommitWithCurrent,
  onCommitSnapshot,
  onDiscardChanges,
  onCheckoutBranch,
  onCreateBranch,
  onDeleteBranch,
  onOpenSelectiveMerge,
  onQuickMergeBranch,
  onNotify,
}) => {
  const confirm = useConfirm();
  const { locale, tr } = useI18n();
  const [sidebarTab, setSidebarTab] = useState<'branches' | 'history'>('branches');
  const [commitMsg, setCommitMsg] = useState('');
  const [newBranchName, setNewBranchName] = useState('');

  // 当从历史节点点“从此分叉”时，自动切回剧情线页签方便直接输入新分支名
  useEffect(() => {
    if (forkFromRef) {
      setSidebarTab('branches');
    }
  }, [forkFromRef]);

  const defaultCommitMsg = tr('保存大纲里程碑', 'Save outline milestone');

  const handleSubmitCommit = async () => {
    if (!repo.isDirty) return;
    await onCommitSnapshot(commitMsg.trim() || defaultCommitMsg);
    setCommitMsg('');
  };

  const handleCreateBranchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newBranchName.trim();
    if (!trimmed) return;
    const autoMsg =
      repo.isDirty && !forkFromRef
        ? tr(
            `分叉前自动里程碑 (${formatBranchDisplayName(repo.currentBranch, locale)})`,
            `Auto milestone before fork (${formatBranchDisplayName(repo.currentBranch, locale)})`
          )
        : undefined;
    await onCreateBranch(trimmed, forkFromRef || undefined, autoMsg);
    setNewBranchName('');
    onSetForkFromRef('');
  };

  const commitByHash = new Map(repo.commits.map((c) => [c.hash, c]));
  const svgW = Math.max(56, (dag.maxLane + 1) * LANE_W + 20);
  const svgH = Math.max(120, dag.nodes.length * ROW_H + 12);

  return (
    <div
      className={`${
        mobileVisible ? 'flex' : 'hidden md:flex'
      } w-full md:w-[340px] lg:w-[360px] xl:w-[390px] shrink-0 md:border-r flex-col overflow-hidden flex-1 md:flex-none`}
      style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
    >
      {/* Compact current status bar: expands milestone input only when there are new draft edits */}
      <div className="px-4 py-3 border-b space-y-2.5 shrink-0" style={{ borderColor: 'var(--border-ink)' }}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <GitBranch className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
            <span className="font-serif-editorial font-semibold text-sm truncate">
              {formatBranchDisplayName(repo.currentBranch, locale)}
            </span>
          </div>
          {repo.isDirty ? (
            <span
              className="px-2 py-0.5 rounded-full text-[10.5px] font-medium shrink-0"
              style={{ background: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}
            >
              {tr('有新草稿', 'Draft edited')}
            </span>
          ) : (
            <span
              className="px-2 py-0.5 rounded-full text-[10.5px] shrink-0"
              style={{ background: 'var(--accent-sage-soft)', color: 'var(--accent-sage)' }}
            >
              {tr('已存最新里程碑', 'Milestone saved')}
            </span>
          )}
        </div>

        {repo.isDirty && (
          <div className="flex gap-1.5">
            <input
              value={commitMsg}
              onChange={(e) => setCommitMsg(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && repo.isDirty) {
                  void handleSubmitCommit();
                }
              }}
              placeholder={tr(
                '写一句里程碑说明（可选）…',
                'Milestone note (optional)…'
              )}
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-xs outline-none"
              style={{
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-ink)',
              }}
            />
            <button
              type="button"
              onClick={() => {
                void handleSubmitCommit();
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer shrink-0"
              style={{ background: 'var(--accent-indigo)' }}
            >
              {tr('存里程碑', 'Save')}
            </button>
            <button
              type="button"
              onClick={() => {
                void confirm({
                  title: tr('还原到上次里程碑', 'Restore last milestone'),
                  message: tr(
                    '确定放弃当前剧情线上尚未存入里程碑的草稿改动，并恢复到上次里程碑吗？',
                    'Discard draft edits since the last milestone on this branch?'
                  ),
                  confirmText: tr('还原改动', 'Restore'),
                  danger: true,
                }).then((ok) => {
                  if (ok) void onDiscardChanges();
                });
              }}
              className="p-1.5 rounded-lg cursor-pointer hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] shrink-0"
              title={tr('还原到上次里程碑', 'Restore last milestone')}
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Segmented switcher: gives full breathing room to Branches OR Milestone History */}
      <div className="px-4 py-2.5 border-b shrink-0" style={{ borderColor: 'var(--border-ink)' }}>
        <div
          className="grid grid-cols-2 rounded-xl p-0.5 text-xs"
          style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
        >
          <button
            type="button"
            onClick={() => setSidebarTab('branches')}
            className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg font-medium cursor-pointer transition"
            style={{
              background: sidebarTab === 'branches' ? 'var(--bg-elevated)' : 'transparent',
              color: sidebarTab === 'branches' ? 'var(--text-ink)' : 'var(--text-muted)',
              boxShadow: sidebarTab === 'branches' ? 'var(--shadow-card)' : 'none',
            }}
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span>{tr('平行剧情线', 'Branches')}</span>
            <span className="font-mono-code text-[10.5px] opacity-70">{repo.branches.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarTab('history')}
            className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg font-medium cursor-pointer transition"
            style={{
              background: sidebarTab === 'history' ? 'var(--bg-elevated)' : 'transparent',
              color: sidebarTab === 'history' ? 'var(--text-ink)' : 'var(--text-muted)',
              boxShadow: sidebarTab === 'history' ? 'var(--shadow-card)' : 'none',
            }}
          >
            <BookmarkCheck className="w-3.5 h-3.5" />
            <span>{tr('历史里程碑', 'Milestones')}</span>
            <span className="font-mono-code text-[10.5px] opacity-70">{repo.commits.length}</span>
          </button>
        </div>
      </div>

      {/* TAB 1: Spacious Parallel Storyline Branch Cards */}
      {sidebarTab === 'branches' ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
            <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-faint)' }}>
              <span>{tr('点击任意剧情线即时切换', 'Click any branch to switch')}</span>
              <span>{tr('各线草稿自动保留', 'Drafts kept per branch')}</span>
            </div>

            {repo.branches.map((b) => {
              const tipCommit = commitByHash.get(b.commitHash);
              const displayName = formatBranchDisplayName(b.name, locale);
              return (
                <div
                  key={b.name}
                  className="rounded-xl p-3 space-y-2 transition"
                  style={{
                    background: b.isCurrent ? 'var(--accent-indigo-soft)' : 'var(--bg-canvas)',
                    border: b.isCurrent
                      ? '1px solid var(--accent-indigo)'
                      : '1px solid var(--border-ink)',
                  }}
                >
                  {/* Row 1: Full branch name (never cramped) + status badge */}
                  <button
                    type="button"
                    onClick={() => {
                      void onCheckoutBranch(b.name);
                    }}
                    disabled={Boolean(switchingBranch)}
                    className="w-full flex items-center justify-start gap-2 text-left cursor-pointer disabled:opacity-65"
                    title={
                      b.isCurrent
                        ? tr('当前所在剧情线', 'Current story branch')
                        : tr(
                            `点击切换至「${displayName}」（当前草稿自动保留）`,
                            `Switch to "${displayName}" (drafts preserved)`
                          )
                    }
                  >
                    {switchingBranch === b.name ? (
                      <Loader2
                        className="w-3.5 h-3.5 shrink-0 animate-spin"
                        style={{ color: 'var(--accent-indigo)' }}
                      />
                    ) : (
                      <GitBranch
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: b.isCurrent ? 'var(--accent-indigo)' : 'var(--text-muted)' }}
                      />
                    )}
                    <span className="font-serif-editorial font-semibold text-xs truncate flex-1">
                      {displayName}
                    </span>
                    {b.isCurrent ? (
                      <span
                        className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-white shrink-0"
                        style={{ background: 'var(--accent-indigo)' }}
                      >
                        {tr('当前', 'Active')}
                      </span>
                    ) : b.hasDraft ? (
                      <span
                        className="px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0"
                        style={{
                          background: 'var(--accent-amber-soft)',
                          color: 'var(--accent-amber)',
                        }}
                      >
                        {tr('有草稿', 'Draft')}
                      </span>
                    ) : null}
                  </button>

                  {/* Tip milestone summary */}
                  {tipCommit && (
                    <div
                      className="text-[11px] truncate pl-5.5"
                      style={{ color: 'var(--text-muted)' }}
                      title={tipCommit.message}
                    >
                      {tipCommit.message}
                    </div>
                  )}

                  {/* Row 2: Action buttons with ample room (non-current branches) */}
                  {!b.isCurrent && (
                    <div
                      className="flex items-center justify-between gap-2 pt-2 border-t"
                      style={{ borderColor: 'var(--border-ink)' }}
                    >
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            void onOpenSelectiveMerge(b.name);
                          }}
                          className="px-2 py-1 rounded-lg text-[11px] font-medium hover:opacity-90 cursor-pointer flex items-center gap-1"
                          style={{
                            background: 'var(--accent-sage-soft)',
                            color: 'var(--accent-sage)',
                          }}
                          title={tr(
                            `自由挑拣「${b.name}」的变动合并到当前线`,
                            `Cherry-pick changes from "${b.name}" into current branch`
                          )}
                        >
                          <GitMerge className="w-3 h-3" />
                          {tr('挑拣合并', 'Selective merge')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void onQuickMergeBranch(b.name);
                          }}
                          className="px-2 py-1 rounded-lg text-[11px] hover:bg-[var(--bg-hover)] cursor-pointer flex items-center gap-1"
                          style={{ color: 'var(--text-muted)' }}
                          title={tr(
                            `一键合并「${b.name}」至当前线`,
                            `Quick merge "${b.name}" into current branch`
                          )}
                        >
                          <CheckCircle2 className="w-3 h-3" style={{ color: 'var(--accent-sage)' }} />
                          {tr('合并', 'Merge')}
                        </button>
                      </div>

                      {b.name !== 'main' && (
                        <button
                          type="button"
                          onClick={() => {
                            void confirm({
                              title: tr('删除剧情线', 'Delete branch'),
                              message: tr(
                                `确定删除剧情线「${displayName}」？`,
                                `Delete story branch "${displayName}"?`
                              ),
                              confirmText: tr('删除', 'Delete'),
                              danger: true,
                            }).then((ok) => {
                              if (ok) void onDeleteBranch(b.name);
                            });
                          }}
                          className="p-1 rounded-lg hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
                          title={tr('删除该剧情线', 'Delete branch')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Bottom: Create new branch form */}
          <form
            onSubmit={(e) => {
              void handleCreateBranchSubmit(e);
            }}
            className="p-3.5 border-t space-y-2 shrink-0"
            style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
          >
            {forkFromRef && (
              <div
                className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg text-[11px]"
                style={{
                  background: 'var(--accent-vermilion-soft)',
                  color: 'var(--accent-vermilion)',
                }}
              >
                <span className="truncate">
                  {tr(
                    `将从历史里程碑 ${forkFromRef.slice(0, 7)} 分叉`,
                    `Forking from milestone ${forkFromRef.slice(0, 7)}`
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => onSetForkFromRef('')}
                  className="p-0.5 rounded hover:bg-black/10 cursor-pointer shrink-0"
                  title={tr('取消指定起点', 'Clear base milestone')}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
            <div className="flex gap-1.5">
              <input
                value={newBranchName}
                onChange={(e) => setNewBranchName(e.target.value)}
                placeholder={tr(
                  '新建平行剧情线（如：大团圆结局、黑化线）',
                  'New branch name (e.g. happy-ending)'
                )}
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-xs outline-none"
                style={{
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--text-ink)',
                }}
              />
              <button
                type="submit"
                disabled={!newBranchName.trim()}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer shrink-0 disabled:opacity-45"
                style={{
                  background: 'var(--accent-vermilion)',
                  color: '#fff',
                }}
              >
                <GitFork className="w-3.5 h-3.5" />
                {tr('分叉', 'Fork')}
              </button>
            </div>
          </form>
        </div>
      ) : (
        /* TAB 2: Full-Height Visual Milestone History Graph */
        <div className="flex-1 overflow-y-auto p-4">
          <div className="flex items-center justify-between mb-3 text-[11px]" style={{ color: 'var(--text-faint)' }}>
            <span>{tr('点击任意里程碑可只读回看', 'Click any milestone to preview')}</span>
            <span>{tr(`共 ${repo.commits.length} 个快照`, `${repo.commits.length} snapshots`)}</span>
          </div>

          <div className="relative flex items-start">
            <svg width={svgW} height={svgH} className="shrink-0 overflow-visible">
              {dag.nodes.map((node) =>
                node.commit.parents.map((pHash, pIdx) => {
                  const parent = dag.nodeMap.get(pHash);
                  if (!parent) return null;
                  const x1 = 14 + node.lane * LANE_W;
                  const y1 = 28 + node.row * ROW_H;
                  const x2 = 14 + parent.lane * LANE_W;
                  const y2 = 28 + parent.row * ROW_H;
                  const midY = (y1 + y2) / 2;
                  const d =
                    x1 === x2
                      ? `M ${x1} ${y1} L ${x2} ${y2}`
                      : `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
                  return (
                    <path
                      key={`${node.commit.hash}-${pHash}-${pIdx}`}
                      d={d}
                      fill="none"
                      stroke={node.color}
                      strokeWidth={2.2}
                      opacity={0.8}
                    />
                  );
                })
              )}

              {dag.nodes.map((node) => {
                const cx = 14 + node.lane * LANE_W;
                const cy = 28 + node.row * ROW_H;
                const isSelected = previewCommitHash === node.commit.hash;
                return (
                  <g key={`${node.commit.hash}-${node.row}`}>
                    {(node.commit.isHead || isSelected) && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={9.5}
                        fill="none"
                        stroke={node.color}
                        strokeWidth={isSelected ? 2 : 1.5}
                        strokeDasharray={isSelected ? undefined : '3 2'}
                      />
                    )}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={5.5}
                      fill={node.commit.isHead || isSelected ? node.color : 'var(--bg-elevated)'}
                      stroke={node.color}
                      strokeWidth={2.5}
                    />
                  </g>
                );
              })}
            </svg>

            <div className="flex-1 min-w-0">
              {dag.nodes.map((node) => {
                const c = node.commit;
                const isSelected = previewCommitHash === c.hash;
                return (
                  <div
                    key={`${c.hash}-${node.row}`}
                    onClick={() => onPreviewCommit(c)}
                    className="h-[74px] flex flex-col justify-center px-2.5 rounded-xl group border-b cursor-pointer transition overflow-hidden"
                    style={{
                      borderColor: 'var(--border-ink)',
                      background: isSelected ? 'var(--accent-indigo-soft)' : 'transparent',
                    }}
                    title={c.message}
                  >
                    {/* Line 1: Single-line non-wrapping badges + hash + hover actions */}
                    <div className="flex items-center gap-1.5 min-w-0">
                      <div className="flex items-center gap-1 min-w-0 overflow-hidden flex-1">
                        {c.branches.slice(0, 2).map((bn) => (
                          <span
                            key={`${c.hash}-${bn}`}
                            className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-white truncate max-w-[115px] shrink-0"
                            style={{ background: node.color }}
                          >
                            {formatBranchDisplayName(bn, locale)}
                          </span>
                        ))}
                        {c.branches.length > 2 && (
                          <span className="text-[10px] shrink-0" style={{ color: 'var(--text-faint)' }}>
                            +{c.branches.length - 2}
                          </span>
                        )}
                        <span
                          className="font-mono-code text-[10.5px] shrink-0"
                          style={{ color: 'var(--text-faint)' }}
                        >
                          {c.shortHash}
                        </span>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0 opacity-85 sm:opacity-0 sm:group-hover:opacity-100 transition">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onPreviewCommit(c);
                          }}
                          className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                          style={{ color: 'var(--accent-indigo)' }}
                          title={tr('只读回看此里程碑', 'Preview snapshot')}
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCompareCommitWithCurrent(c);
                          }}
                          className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                          style={{ color: 'var(--accent-sage)' }}
                          title={tr('与当前剧情线对比差异', 'Compare with current branch')}
                        >
                          <GitCompare className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSetForkFromRef(c.hash);
                            onNotify(
                              tr(
                                `已选定历史里程碑 ${c.shortHash} 作为分叉起点`,
                                `Selected milestone ${c.shortHash} as fork base`
                              ),
                              'info'
                            );
                          }}
                          className="p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
                          title={tr('从此历史里程碑分叉新剧情线', 'Fork a new branch from this milestone')}
                        >
                          <GitFork className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Line 2: Commit message */}
                    <div className="text-xs font-medium truncate mt-1">{c.message}</div>

                    {/* Line 3: Timestamp */}
                    <div className="text-[10.5px] mt-0.5" style={{ color: 'var(--text-faint)' }}>
                      {new Date(c.date).toLocaleString(locale === 'en' ? 'en-US' : 'zh-CN', {
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
