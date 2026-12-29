import React, { useState } from 'react';
import {
  CheckCircle2,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  GitMerge,
  Loader2,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { DagLayoutResult } from '../../lib/dagLayout';
import { isRunningInObsidian } from '../../lib/hostBridge';
import { useI18n } from '../../store/SettingsContext';
import type { RepoSnapshot } from '../../types/novel';
import { useConfirm } from '../ConfirmDialog';

interface BranchDagSidebarProps {
  repo: RepoSnapshot;
  dag: DagLayoutResult;
  mobileVisible: boolean;
  switchingBranch: string | null;
  forkFromRef: string;
  onSetForkFromRef: (ref: string) => void;
  onCommitSnapshot: (message: string) => Promise<void>;
  onDiscardChanges: () => Promise<void>;
  onCheckoutBranch: (branchName: string) => Promise<void>;
  onCreateBranch: (name: string, fromRef?: string, autoCommitMsg?: string) => Promise<void>;
  onDeleteBranch: (branchName: string) => Promise<void>;
  onOpenSelectiveMerge: (branchName: string) => Promise<void>;
  onQuickMergeBranch: (branchName: string) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const ROW_H = 62;
const LANE_W = 24;

export const BranchDagSidebar: React.FC<BranchDagSidebarProps> = ({
  repo,
  dag,
  mobileVisible,
  switchingBranch,
  forkFromRef,
  onSetForkFromRef,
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
  const [commitMsg, setCommitMsg] = useState('');
  const [newBranchName, setNewBranchName] = useState('');

  const defaultCommitMsg = tr('更新大纲快照', 'Update outline snapshot');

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
            `分叉前自动快照 (${repo.currentBranch})`,
            `Auto snapshot before fork (${repo.currentBranch})`
          )
        : undefined;
    await onCreateBranch(trimmed, forkFromRef || undefined, autoMsg);
    setNewBranchName('');
    onSetForkFromRef('');
  };

  const svgW = Math.max(64, (dag.maxLane + 1) * LANE_W + 24);
  const svgH = Math.max(120, dag.nodes.length * ROW_H + 16);

  return (
    <div
      className={`${
        mobileVisible ? 'flex' : 'hidden md:flex'
      } w-full md:w-[320px] xl:w-[390px] shrink-0 md:border-r flex-col overflow-hidden flex-1 md:flex-none`}
      style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
    >
      {/* Working tree commit box */}
      <div className="p-4 border-b space-y-2.5" style={{ borderColor: 'var(--border-ink)' }}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <GitBranch className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
            <span className="font-serif-editorial font-semibold text-sm truncate">
              {tr(`当前剧情线：${repo.currentBranch}`, `Current branch: ${repo.currentBranch}`)}
            </span>
          </div>
          {repo.isDirty ? (
            <span className="px-2 py-0.5 rounded-full text-[10.5px] font-medium seal-badge shrink-0">
              {tr('有未提交改动', 'Uncommitted changes')}
            </span>
          ) : (
            <span
              className="px-2 py-0.5 rounded-full text-[10.5px] shrink-0"
              style={{ background: 'var(--accent-sage-soft)', color: 'var(--accent-sage)' }}
            >
              {tr('已同步至快照', 'Synced with snapshot')}
            </span>
          )}
        </div>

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
              '输入快照说明（如：调整第三卷反转走向）…',
              'Snapshot message (e.g. adjust Act 3 twist)…'
            )}
            className="flex-1 px-2.5 py-1.5 rounded-lg text-xs outline-none"
            style={{
              background: 'var(--bg-canvas)',
              border: '1px solid var(--border-ink)',
              color: 'var(--text-ink)',
            }}
          />
          <button
            onClick={() => {
              void handleSubmitCommit();
            }}
            disabled={!repo.isDirty}
            className="px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer disabled:opacity-45 shrink-0"
            style={{ background: 'var(--accent-indigo)' }}
          >
            {tr('提交快照', 'Commit')}
          </button>
          {repo.isDirty && (
            <button
              onClick={() => {
                void confirm({
                  title: tr('还原未提交改动', 'Discard uncommitted changes'),
                  message: tr(
                    '确定放弃当前未提交的所有编辑并回到上次快照？',
                    'Discard all uncommitted edits and restore the last snapshot?'
                  ),
                  confirmText: tr('放弃改动', 'Discard changes'),
                  danger: true,
                }).then((ok) => {
                  if (ok) void onDiscardChanges();
                });
              }}
              className="p-1.5 rounded-lg cursor-pointer hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)]"
              title={tr('还原未提交改动', 'Discard uncommitted changes')}
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Parallel Storyline Branches List */}
      <div className="p-4 border-b space-y-2.5" style={{ borderColor: 'var(--border-ink)' }}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold">
            {tr(
              `平行剧情分支（${repo.branches.length}）`,
              `Parallel branches (${repo.branches.length})`
            )}
          </span>
          <span className="text-[11px] truncate" style={{ color: 'var(--text-faint)' }}>
            {isRunningInObsidian()
              ? tr('Obsidian 跨端轻 Git 引擎', 'Obsidian cross-platform lite Git')
              : repo.hasHostBackend
                ? tr('真实本地 Git 仓库', 'Local Git repository')
                : tr('内置类 Git 引擎', 'Built-in Git-like engine')}
          </span>
        </div>

        <div className="space-y-1.5 max-h-[160px] overflow-y-auto pr-1">
          {repo.branches.map((b) => (
            <div
              key={b.name}
              className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs transition"
              style={{
                background: b.isCurrent ? 'var(--accent-indigo-soft)' : 'var(--bg-canvas)',
                border: b.isCurrent
                  ? '1px solid var(--accent-indigo)'
                  : '1px solid var(--border-ink)',
              }}
            >
              <button
                onClick={() => {
                  void onCheckoutBranch(b.name);
                }}
                disabled={Boolean(switchingBranch)}
                className="flex items-center gap-2 min-w-0 text-left cursor-pointer flex-1 disabled:opacity-65"
                title={
                  b.isCurrent
                    ? tr('当前所在分支', 'Current branch')
                    : tr(`点击切换至 ${b.name}`, `Switch to ${b.name}`)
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
                <span className="font-mono-code font-medium truncate">{b.name}</span>
                {b.isCurrent && (
                  <span
                    className="px-1.5 py-0.2 rounded text-[9.5px] font-semibold text-white shrink-0"
                    style={{ background: 'var(--accent-indigo)' }}
                  >
                    HEAD
                  </span>
                )}
              </button>

              {!b.isCurrent && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => {
                      void onOpenSelectiveMerge(b.name);
                    }}
                    className="px-1.5 py-0.5 rounded text-[10.5px] font-medium hover:opacity-90 cursor-pointer flex items-center gap-0.5"
                    style={{
                      background: 'var(--accent-sage-soft)',
                      color: 'var(--accent-sage)',
                    }}
                    title={tr(
                      `打开可视化挑拣合并，自由选择要从「${b.name}」引入到当前分支的剧情`,
                      `Open selective merge to cherry-pick changes from "${b.name}" into current branch`
                    )}
                  >
                    <GitMerge className="w-3 h-3" /> {tr('挑拣合并', 'Selective')}
                  </button>
                  <button
                    onClick={() => {
                      void onQuickMergeBranch(b.name);
                    }}
                    className="p-1 rounded hover:bg-[var(--accent-sage-soft)] text-[var(--accent-sage)] cursor-pointer"
                    title={tr(
                      `一键快速合并「${b.name}」至当前分支`,
                      `Quick merge "${b.name}" into current branch`
                    )}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </button>
                  {b.name !== 'main' && (
                    <button
                      onClick={() => {
                        void confirm({
                          title: tr('删除剧情分支', 'Delete branch'),
                          message: tr(
                            `确定删除剧情线「${b.name}」？`,
                            `Delete story branch "${b.name}"?`
                          ),
                          confirmText: tr('删除', 'Delete'),
                          danger: true,
                        }).then((ok) => {
                          if (ok) void onDeleteBranch(b.name);
                        });
                      }}
                      className="p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
                      title={tr('删除该分支', 'Delete branch')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Create new branch inline form */}
        <form
          onSubmit={(e) => {
            void handleCreateBranchSubmit(e);
          }}
          className="pt-1 flex gap-1.5"
        >
          <input
            value={newBranchName}
            onChange={(e) => setNewBranchName(e.target.value)}
            placeholder={
              forkFromRef
                ? tr(
                    `从 ${forkFromRef.slice(0, 7)} 分叉新分支名…`,
                    `New branch name from ${forkFromRef.slice(0, 7)}…`
                  )
                : tr(
                    '新建平行剧情线（如 alt/happy-end）',
                    'New branch name (e.g. alt/happy-end)'
                  )
            }
            className="flex-1 px-2.5 py-1.5 rounded-lg text-xs outline-none font-mono-code"
            style={{
              background: 'var(--bg-canvas)',
              border: '1px solid var(--border-ink)',
              color: 'var(--text-ink)',
            }}
          />
          {forkFromRef && (
            <button
              type="button"
              onClick={() => onSetForkFromRef('')}
              className="p-1.5 rounded-lg cursor-pointer"
              style={{ background: 'var(--bg-subtle)' }}
              title={tr('取消指定历史基点', 'Clear selected base commit')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="submit"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer shrink-0"
            style={{
              background: 'var(--accent-vermilion)',
              color: '#fff',
            }}
          >
            <GitFork className="w-3.5 h-3.5" />
            {tr('分叉', 'Fork')}
          </button>
        </form>
      </div>

      {/* Visual Commit DAG Graph */}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-semibold flex items-center gap-1.5">
            <GitCommitHorizontal className="w-3.5 h-3.5" />
            {tr('剧情演进树（DAG 提交历史）', 'Commit history (DAG)')}
          </span>
          <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
            {tr(`共 ${repo.commits.length} 次快照`, `${repo.commits.length} snapshots`)}
          </span>
        </div>

        <div className="relative flex">
          <svg width={svgW} height={svgH} className="shrink-0 overflow-visible">
            {dag.nodes.map((node) =>
              node.commit.parents.map((pHash, pIdx) => {
                const parent = dag.nodeMap.get(pHash);
                if (!parent) return null;
                const x1 = 16 + node.lane * LANE_W;
                const y1 = 24 + node.row * ROW_H;
                const x2 = 16 + parent.lane * LANE_W;
                const y2 = 24 + parent.row * ROW_H;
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
              const cx = 16 + node.lane * LANE_W;
              const cy = 24 + node.row * ROW_H;
              return (
                <g key={`${node.commit.hash}-${node.row}`}>
                  {node.commit.isHead && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={9.5}
                      fill="none"
                      stroke={node.color}
                      strokeWidth={1.5}
                      strokeDasharray="3 2"
                    />
                  )}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={5.5}
                    fill={node.commit.isHead ? node.color : 'var(--bg-elevated)'}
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
              return (
                <div
                  key={`${c.hash}-${node.row}`}
                  className="h-[62px] flex flex-col justify-center pr-1 group border-b"
                  style={{ borderColor: 'var(--border-ink)' }}
                >
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {c.branches.map((bn) => (
                      <span
                        key={`${c.hash}-${bn}`}
                        className="px-1.5 py-0.5 rounded text-[10px] font-mono-code font-semibold text-white"
                        style={{ background: node.color }}
                      >
                        {bn}
                      </span>
                    ))}
                    <span className="font-mono-code text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
                      {c.shortHash}
                    </span>
                    <button
                      onClick={() => {
                        onSetForkFromRef(c.hash);
                        onNotify(
                          tr(
                            `已选定历史节点 ${c.shortHash} 作为分叉起点`,
                            `Selected commit ${c.shortHash} as fork base`
                          ),
                          'info'
                        );
                      }}
                      className="ml-auto opacity-0 group-hover:opacity-100 text-[10.5px] px-1.5 py-0.5 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer transition"
                      title={tr('从此历史提交创建平行分支', 'Fork a new branch from this commit')}
                    >
                      {tr('从此分叉', 'Fork here')}
                    </button>
                  </div>
                  <div className="text-xs font-medium truncate mt-0.5">{c.message}</div>
                  <div className="text-[10px]" style={{ color: 'var(--text-faint)' }}>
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
    </div>
  );
};
