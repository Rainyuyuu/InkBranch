import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Feather,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  GitMerge,
  Loader2,
  MinusCircle,
  PlusCircle,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { computeSemanticDiff } from '../lib/diffEngine';
import { isRunningInObsidian } from '../lib/hostBridge';
import { useNovel } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import type { BranchEvaluation, GitCommit, NovelData } from '../types/novel';
import { useConfirm } from './ConfirmDialog';
import { SelectiveMergeModal } from './SelectiveMergeModal';

const LANE_COLORS = ['#2B4C7E', '#B84333', '#436E5A', '#A87124', '#735D78', '#2E6F7E'];

function normalizeEval(branchName: string, raw?: Partial<BranchEvaluation> & { verdict?: string }): BranchEvaluation {
  return {
    branchName,
    tagline: raw?.tagline ?? '',
    authorNote: raw?.authorNote ?? raw?.verdict ?? '',
    updatedAt: raw?.updatedAt ?? new Date().toISOString(),
  };
}

interface DagNodeLayout {
  commit: GitCommit;
  row: number;
  lane: number;
  color: string;
}

function layoutDag(commits: GitCommit[]): {
  nodes: DagNodeLayout[];
  maxLane: number;
  nodeMap: Map<string, DagNodeLayout>;
} {
  const laneOwner: (string | null)[] = [];
  const nodes: DagNodeLayout[] = [];
  const nodeMap = new Map<string, DagNodeLayout>();

  for (let row = 0; row < commits.length; row++) {
    const c = commits[row];
    let lane = laneOwner.indexOf(c.hash);
    if (lane === -1) {
      lane = laneOwner.indexOf(null);
      if (lane === -1) {
        lane = laneOwner.length;
        laneOwner.push(c.hash);
      } else {
        laneOwner[lane] = c.hash;
      }
    }

    for (let i = 0; i < laneOwner.length; i++) {
      if (i !== lane && laneOwner[i] === c.hash) laneOwner[i] = null;
    }

    const layout: DagNodeLayout = {
      commit: c,
      row,
      lane,
      color: LANE_COLORS[lane % LANE_COLORS.length],
    };
    nodes.push(layout);
    nodeMap.set(c.hash, layout);

    if (c.parents.length === 0) {
      laneOwner[lane] = null;
    } else {
      laneOwner[lane] = c.parents[0];
      for (let pIdx = 1; pIdx < c.parents.length; pIdx++) {
        const pHash = c.parents[pIdx];
        if (!laneOwner.includes(pHash)) {
          const free = laneOwner.indexOf(null);
          if (free !== -1) laneOwner[free] = pHash;
          else laneOwner.push(pHash);
        }
      }
    }
  }

  const maxLane = nodes.reduce((m, n) => Math.max(m, n.lane), 0);
  return { nodes, maxLane, nodeMap };
}

export const BranchesView: React.FC = () => {
  const confirm = useConfirm();
  const { tr } = useI18n();
  const {
    repo,
    switchingBranch,
    commitSnapshot,
    createBranch,
    checkoutBranch,
    deleteBranch,
    mergeBranch,
    applySelectiveMerge,
    discardChanges,
    readRefData,
    updateBranchEvaluation,
    notify,
  } = useNovel();

  const [rightTab, setRightTab] = useState<'diff' | 'notes'>('diff');
  const [mobilePane, setMobilePane] = useState<'tree' | 'compare'>('tree');
  const [selectiveMergeTarget, setSelectiveMergeTarget] = useState<{
    sourceBranch: string;
    sourceData: NovelData;
  } | null>(null);
  const [commitMsg, setCommitMsg] = useState('');
  const [newBranchName, setNewBranchName] = useState('');
  const [forkFromRef, setForkFromRef] = useState<string>('');

  // Comparison selections
  const [baseRef, setBaseRef] = useState<string>('main');
  const [compareRef, setCompareRef] = useState<string>('');
  const [baseData, setBaseData] = useState<NovelData | null>(null);
  const [compareData, setCompareData] = useState<NovelData | null>(null);

  const branchNamesKey = repo ? repo.branches.map((b) => b.name).join('|') : '';
  const baseBranchHash = repo?.branches.find((b) => b.name === baseRef)?.commitHash ?? '';
  const compareBranchHash = repo?.branches.find((b) => b.name === compareRef)?.commitHash ?? '';
  const baseIsDirtyCurrent = Boolean(repo && baseRef === repo.currentBranch && repo.isDirty);
  const compareIsDirtyCurrent = Boolean(repo && compareRef === repo.currentBranch && repo.isDirty);
  const liveBaseData = baseIsDirtyCurrent ? repo?.data ?? null : null;
  const liveCompareData = compareIsDirtyCurrent ? repo?.data ?? null : null;

  useEffect(() => {
    if (!branchNamesKey) return;
    const names = branchNamesKey.split('|').filter(Boolean);
    if (names.length === 0) return;
    if (!names.includes(baseRef)) {
      setBaseRef(names.includes('main') ? 'main' : names[0] ?? '');
    }
    if (!compareRef || !names.includes(compareRef) || compareRef === baseRef) {
      const alt = names.find((n) => n !== (names.includes(baseRef) ? baseRef : names[0]));
      setCompareRef(alt ?? names[0] ?? '');
    }
  }, [branchNamesKey, baseRef, compareRef]);

  useEffect(() => {
    if (!repo || !baseRef || !compareRef) return;
    let active = true;
    const loadBoth = async () => {
      try {
        const [bData, cData] = await Promise.all([
          liveBaseData ? Promise.resolve(liveBaseData) : readRefData(baseRef),
          liveCompareData ? Promise.resolve(liveCompareData) : readRefData(compareRef),
        ]);
        if (active) {
          setBaseData(bData);
          setCompareData(cData);
        }
      } catch (err) {
        console.error('Failed reading branch data for diff', err);
      }
    };
    void loadBoth();
    return () => {
      active = false;
    };
  }, [
    repo?.projectPath,
    baseRef,
    compareRef,
    baseBranchHash,
    compareBranchHash,
    liveBaseData,
    liveCompareData,
    readRefData,
  ]);

  const dag = useMemo(() => layoutDag(repo?.commits ?? []), [repo?.commits]);
  const diff = useMemo(() => {
    if (!baseData || !compareData) return null;
    return computeSemanticDiff(baseData, compareData);
  }, [baseData, compareData]);

  if (!repo) return null;

  const handleCheckout = async (name: string) => {
    if (name === repo.currentBranch) return;
    if (repo.isDirty) {
      const ok = await confirm({
        title: '放弃未提交改动并切换分支',
        message: `当前分支「${repo.currentBranch}」还有未提交的大纲改动。\n点击“放弃并切换”将丢弃未提交改动并切换至「${name}」；建议先点击“取消”并提交快照。`,
        confirmText: '放弃并切换',
        danger: true,
      });
      if (!ok) return;
      await checkoutBranch(name, true);
    } else {
      await checkoutBranch(name, false);
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBranchName.trim()) return;
    await createBranch(
      newBranchName.trim(),
      forkFromRef || undefined,
      repo.isDirty && !forkFromRef ? `分叉前自动快照 (${repo.currentBranch})` : undefined
    );
    setNewBranchName('');
    setForkFromRef('');
  };

  const evalBase = normalizeEval(baseRef, repo.evaluations[baseRef]);
  const evalCompare = normalizeEval(compareRef, repo.evaluations[compareRef]);

  const ROW_H = 62;
  const LANE_W = 24;
  const svgW = Math.max(64, (dag.maxLane + 1) * LANE_W + 24);
  const svgH = Math.max(120, dag.nodes.length * ROW_H + 16);

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
      {/* Unified Sleek Single-Row 48px Header */}
      <header
        className="h-12 px-5 border-b flex items-center justify-between gap-3 shrink-0"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <GitBranch className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
          <h2 className="font-serif-editorial text-[15px] font-semibold tracking-tight shrink-0">
            {tr('剧情分支与对比台', 'Story Branches & Diff')}
          </h2>
          <span
            className="hidden sm:inline font-mono-code text-[11px] px-2 py-0.5 rounded-md truncate"
            style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
          >
            {repo.currentBranch}
          </span>
          {repo.isDirty ? (
            <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-medium seal-badge shrink-0">
              {tr('有未提交改动', 'Uncommitted Changes')}
            </span>
          ) : (
            <span
              className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10.5px] shrink-0"
              style={{ background: 'var(--accent-sage-soft)', color: 'var(--accent-sage)' }}
            >
              {tr('已同步', 'Synced')}
            </span>
          )}
        </div>

        <div
          className="flex rounded-xl p-0.5 shrink-0"
          style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
        >
          <button
            onClick={() => setRightTab('diff')}
            className="px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition whitespace-nowrap"
            style={{
              background: rightTab === 'diff' ? 'var(--bg-elevated)' : 'transparent',
              color: rightTab === 'diff' ? 'var(--text-ink)' : 'var(--text-muted)',
              boxShadow: rightTab === 'diff' ? 'var(--shadow-card)' : 'none',
            }}
          >
            {tr('结构化 Diff', 'Semantic Diff')}
          </button>
          <button
            onClick={() => setRightTab('notes')}
            className="px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition whitespace-nowrap"
            style={{
              background: rightTab === 'notes' ? 'var(--bg-elevated)' : 'transparent',
              color: rightTab === 'notes' ? 'var(--text-ink)' : 'var(--text-muted)',
              boxShadow: rightTab === 'notes' ? 'var(--shadow-card)' : 'none',
            }}
          >
            {tr('备注', 'Notes')}
          </button>
        </div>
      </header>

      {/* Narrow/mobile pane switcher */}
      <div
        className="md:hidden px-4 py-2 border-b flex gap-1.5 shrink-0"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <button
          onClick={() => setMobilePane('tree')}
          className="flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
          style={{
            background: mobilePane === 'tree' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
            color: mobilePane === 'tree' ? '#fff' : 'var(--text-muted)',
          }}
        >
          分支与提交树（{repo.branches.length}）
        </button>
        <button
          onClick={() => setMobilePane('compare')}
          className="flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
          style={{
            background: mobilePane === 'compare' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
            color: mobilePane === 'compare' ? '#fff' : 'var(--text-muted)',
          }}
        >
          双线 Diff 与备注
        </button>
      </div>

      <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
      {/* LEFT PANEL: Git Branch Manager & Interactive DAG Tree */}
      <div
        className={`${
          mobilePane === 'tree' ? 'flex' : 'hidden md:flex'
        } w-full md:w-[320px] xl:w-[390px] shrink-0 md:border-r flex-col overflow-hidden flex-1 md:flex-none`}
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        {/* Working tree commit box */}
        <div className="p-4 border-b space-y-2.5" style={{ borderColor: 'var(--border-ink)' }}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GitBranch className="w-4 h-4" style={{ color: 'var(--accent-indigo)' }} />
              <span className="font-serif-editorial font-semibold text-sm">
                当前剧情线：{repo.currentBranch}
              </span>
            </div>
            {repo.isDirty ? (
              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-medium seal-badge">
                有未提交改动
              </span>
            ) : (
              <span
                className="px-2 py-0.5 rounded-full text-[10.5px]"
                style={{ background: 'var(--accent-sage-soft)', color: 'var(--accent-sage)' }}
              >
                已同步至快照
              </span>
            )}
          </div>

          <div className="flex gap-1.5">
            <input
              value={commitMsg}
              onChange={(e) => setCommitMsg(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && repo.isDirty) {
                  void commitSnapshot(commitMsg || '更新大纲快照');
                  setCommitMsg('');
                }
              }}
              placeholder="输入快照说明（如：调整第三卷反转走向）…"
              className="flex-1 px-2.5 py-1.5 rounded-lg text-xs outline-none"
              style={{
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-ink)',
              }}
            />
            <button
              onClick={() => {
                void (async () => {
                  await commitSnapshot(commitMsg || '更新大纲快照');
                  setCommitMsg('');
                })();
              }}
              disabled={!repo.isDirty}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer disabled:opacity-45 shrink-0"
              style={{ background: 'var(--accent-indigo)' }}
            >
              提交快照
            </button>
            {repo.isDirty && (
              <button
                onClick={() => {
                  void confirm({
                    title: '还原未提交改动',
                    message: '确定放弃当前未提交的所有编辑并回到上次快照？',
                    confirmText: '放弃改动',
                    danger: true,
                  }).then((ok) => {
                    if (ok) void discardChanges();
                  });
                }}
                className="p-1.5 rounded-lg cursor-pointer hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)]"
                title="还原未提交改动"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Parallel Storyline Branches List */}
        <div className="p-4 border-b space-y-2.5" style={{ borderColor: 'var(--border-ink)' }}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">平行剧情分支（{repo.branches.length}）</span>
            <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
              {isRunningInObsidian()
                ? 'Obsidian 跨端轻 Git 引擎'
                : repo.isElectron
                  ? '真实本地 Git 仓库'
                  : '内置类 Git 引擎'}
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
                  onClick={() => { void handleCheckout(b.name); }}
                  disabled={Boolean(switchingBranch)}
                  className="flex items-center gap-2 min-w-0 text-left cursor-pointer flex-1 disabled:opacity-65"
                  title={b.isCurrent ? '当前所在分支' : `点击切换至 ${b.name}`}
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
                        void (async () => {
                          try {
                            const srcData = await readRefData(b.name);
                            setSelectiveMergeTarget({ sourceBranch: b.name, sourceData: srcData });
                          } catch (err) {
                            notify(
                              `读取分支数据失败：${err instanceof Error ? err.message : String(err)}`,
                              'error'
                            );
                          }
                        })();
                      }}
                      className="px-1.5 py-0.5 rounded text-[10.5px] font-medium hover:opacity-90 cursor-pointer flex items-center gap-0.5"
                      style={{
                        background: 'var(--accent-sage-soft)',
                        color: 'var(--accent-sage)',
                      }}
                      title={`打开可视化挑拣合并，自由选择要从「${b.name}」引入到当前分支的剧情`}
                    >
                      <GitMerge className="w-3 h-3" /> 挑拣合并
                    </button>
                    <button
                      onClick={() => {
                        void (async () => {
                          const ok = await confirm({
                            title: '一键合并剧情分支',
                            message: `确定将剧情线「${b.name}」一键合并到当前分支「${repo.currentBranch}」吗？`,
                            confirmText: '确认合并',
                          });
                          if (!ok) return;
                          const res = await mergeBranch(b.name);
                          if (res?.needsSelectiveMerge) {
                            const srcData = await readRefData(b.name);
                            setSelectiveMergeTarget({ sourceBranch: b.name, sourceData: srcData });
                          }
                        })();
                      }}
                      className="p-1 rounded hover:bg-[var(--accent-sage-soft)] text-[var(--accent-sage)] cursor-pointer"
                      title={`一键快速合并「${b.name}」至当前分支`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    </button>
                    {b.name !== 'main' && (
                      <button
                        onClick={() => {
                          void confirm({
                            title: '删除剧情分支',
                            message: `确定删除剧情线「${b.name}」？`,
                            confirmText: '删除',
                            danger: true,
                          }).then((ok) => {
                            if (ok) void deleteBranch(b.name);
                          });
                        }}
                        className="p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
                        title="删除该分支"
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
          <form onSubmit={(e) => { void handleCreateBranch(e); }} className="pt-1 flex gap-1.5">
            <input
              value={newBranchName}
              onChange={(e) => setNewBranchName(e.target.value)}
              placeholder={
                forkFromRef
                  ? `从 ${forkFromRef.slice(0, 7)} 分叉新分支名…`
                  : '新建平行剧情线（如 alt/happy-end）'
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
                onClick={() => setForkFromRef('')}
                className="p-1.5 rounded-lg cursor-pointer"
                style={{ background: 'var(--bg-subtle)' }}
                title="取消指定历史基点"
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
              分叉
            </button>
          </form>
        </div>

        {/* Visual Commit DAG Graph */}
        <div className="flex-1 overflow-y-auto p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold flex items-center gap-1.5">
              <GitCommitHorizontal className="w-3.5 h-3.5" />
              剧情演进树（DAG 提交历史）
            </span>
            <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
              共 {repo.commits.length} 次快照
            </span>
          </div>

          <div className="relative flex">
            <svg width={svgW} height={svgH} className="shrink-0 overflow-visible">
              {dag.nodes.map((node) =>
                node.commit.parents.map((pHash) => {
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
                      key={`${node.commit.hash}-${pHash}`}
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
                  <g key={node.commit.hash}>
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
                    key={c.hash}
                    className="h-[62px] flex flex-col justify-center pr-1 group border-b"
                    style={{ borderColor: 'var(--border-ink)' }}
                  >
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {c.branches.map((bn) => (
                        <span
                          key={bn}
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
                          setForkFromRef(c.hash);
                          notify(`已选定历史节点 ${c.shortHash} 作为分叉起点`, 'info');
                        }}
                        className="ml-auto opacity-0 group-hover:opacity-100 text-[10.5px] px-1.5 py-0.5 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer transition"
                        title="从此历史提交创建平行分支"
                      >
                        从此分叉
                      </button>
                    </div>
                    <div className="text-xs font-medium truncate mt-0.5">{c.message}</div>
                    <div className="text-[10px]" style={{ color: 'var(--text-faint)' }}>
                      {new Date(c.date).toLocaleString('zh-CN', {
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

      {/* RIGHT PANEL: Side-by-Side Storyline Diff & Author's Notes */}
      <div
        className={`${
          mobilePane === 'compare' ? 'flex' : 'hidden md:flex'
        } flex-1 flex-col overflow-hidden min-w-0`}
      >
        {/* Comparator Header */}
        <div
          className="px-5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
        >
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <select
              value={baseRef}
              onChange={(e) => setBaseRef(e.target.value)}
              className="px-2.5 py-1 rounded-lg text-xs font-mono-code font-medium outline-none cursor-pointer max-w-[175px]"
              style={{
                background: 'var(--accent-indigo-soft)',
                border: '1px solid var(--accent-indigo)',
                color: 'var(--accent-text)',
              }}
            >
              {repo.branches.map((b) => (
                <option key={b.name} value={b.name}>
                  基准 A：{b.name}
                </option>
              ))}
            </select>

            <ArrowRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />

            <select
              value={compareRef}
              onChange={(e) => setCompareRef(e.target.value)}
              className="px-2.5 py-1 rounded-lg text-xs font-mono-code font-medium outline-none cursor-pointer max-w-[185px]"
              style={{
                background: 'var(--accent-vermilion-soft)',
                border: '1px solid var(--accent-vermilion)',
                color: 'var(--accent-vermilion)',
              }}
            >
              {repo.branches.map((b) => (
                <option key={b.name} value={b.name}>
                  对比 B：{b.name}
                </option>
              ))}
            </select>
          </div>

          {compareRef && compareRef !== repo.currentBranch && compareData && (
            <button
              onClick={() =>
                setSelectiveMergeTarget({
                  sourceBranch: compareRef,
                  sourceData: compareData,
                })
              }
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap shrink-0"
              style={{ background: 'var(--accent-sage)' }}
              title={`从「${compareRef}」可视化逐条挑拣合并到当前分支「${repo.currentBranch}」`}
            >
              <GitMerge className="w-3.5 h-3.5" /> 挑拣合并到当前线
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {rightTab === 'diff' ? (
            !diff ? (
              <div
                key="tab-diff-loading"
                className="paper-surface rounded-xl p-10 text-center flex flex-col items-center justify-center gap-2"
              >
                <Loader2 className="w-5 h-5 animate-spin" style={{ color: 'var(--accent-indigo)' }} />
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {tr('正在加载分支对比数据…', 'Loading branch diff…')}
                </p>
              </div>
            ) : (
            <div key="tab-diff" className="space-y-6">
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                <div className="xl:col-span-5 min-w-0 paper-surface rounded-xl p-4 flex flex-col justify-between">
                  <div>
                    <div className="text-xs font-semibold flex items-center justify-between">
                      <span>差异总览</span>
                      <span className="font-mono-code" style={{ color: 'var(--accent-indigo)' }}>
                        共 {diff.totalChanges} 处结构分歧
                      </span>
                    </div>
                    <p className="text-[11.5px] mt-1" style={{ color: 'var(--text-muted)' }}>
                      展示从 <span className="font-mono-code font-semibold">{baseRef}</span> 演变为{' '}
                      <span className="font-mono-code font-semibold">{compareRef}</span> 的全部情节、人物与世界观差异
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 mt-4">
                    <div className="p-2.5 rounded-lg text-center" style={{ background: 'var(--bg-canvas)' }}>
                      <div className="text-lg font-mono-code font-bold" style={{ color: 'var(--accent-indigo)' }}>
                        {diff.plotCards.added.length + diff.plotCards.removed.length + diff.plotCards.modified.length}
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        场景变动
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg text-center" style={{ background: 'var(--bg-canvas)' }}>
                      <div className="text-lg font-mono-code font-bold" style={{ color: 'var(--accent-vermilion)' }}>
                        {diff.characters.modified.length + diff.characters.added.length + diff.relations.modified.length}
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        人物与关系变化
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg text-center" style={{ background: 'var(--bg-canvas)' }}>
                      <div className="text-lg font-mono-code font-bold" style={{ color: 'var(--accent-sage)' }}>
                        {diff.worldEntries.added.length + diff.worldEntries.removed.length + diff.worldEntries.modified.length}
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        世界观设定分歧
                      </div>
                    </div>
                  </div>
                </div>

                {/* Side-by-side Author's Notes quick preview */}
                <div className="xl:col-span-7 min-w-0 paper-surface rounded-xl p-4 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold flex items-center gap-1.5">
                      <Feather className="w-3.5 h-3.5" style={{ color: 'var(--accent-vermilion)' }} />
                      双线备注速览
                    </span>
                    <button
                      onClick={() => setRightTab('notes')}
                      className="text-[11px] font-medium hover:underline cursor-pointer"
                      style={{ color: 'var(--accent-indigo)' }}
                    >
                      展开编辑 →
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div
                      className="p-3 rounded-lg space-y-1"
                      style={{ background: 'var(--accent-indigo-soft)' }}
                    >
                      <div className="font-mono-code text-[11px] font-semibold" style={{ color: 'var(--accent-indigo)' }}>
                        {baseRef}
                      </div>
                      <p className="line-clamp-4 leading-relaxed font-serif-editorial" style={{ color: 'var(--text-ink)' }}>
                        {evalBase.authorNote || '暂无备注，可点击右上角记录你对这一版的想法…'}
                      </p>
                    </div>

                    <div
                      className="p-3 rounded-lg space-y-1"
                      style={{ background: 'var(--accent-vermilion-soft)' }}
                    >
                      <div className="font-mono-code text-[11px] font-semibold" style={{ color: 'var(--accent-vermilion)' }}>
                        {compareRef}
                      </div>
                      <p className="line-clamp-4 leading-relaxed font-serif-editorial" style={{ color: 'var(--text-ink)' }}>
                        {evalCompare.authorNote || '暂无备注，可点击右上角记录你对这一版的想法…'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {diff.totalChanges === 0 ? (
                <div className="paper-surface rounded-xl p-10 text-center">
                  <CheckCircle2 className="w-8 h-8 mx-auto mb-2" style={{ color: 'var(--accent-sage)' }} />
                  <p className="font-serif-editorial font-semibold">两条剧情线内容完全一致</p>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                    请选择两个不同的分支进行对比，或在当前分支修改大纲后再回来查看差异
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* 1. Plot Cards Diff */}
                  <section className="paper-surface rounded-xl p-5 space-y-3">
                    <h3 className="font-serif-editorial font-semibold text-sm flex items-center justify-between">
                      <span>一、场景走向差异</span>
                      <span className="text-xs font-mono-code" style={{ color: 'var(--text-muted)' }}>
                        +{diff.plotCards.added.length} / -{diff.plotCards.removed.length} / ~{diff.plotCards.modified.length}
                      </span>
                    </h3>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      {diff.plotCards.removed.map((card) => (
                        <div
                          key={`rem-${card.id}`}
                          className="p-3.5 rounded-lg space-y-1"
                          style={{
                            background: 'var(--accent-indigo-soft)',
                            border: '1px solid var(--accent-indigo)',
                          }}
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="inline-flex items-center gap-1 font-semibold" style={{ color: 'var(--accent-indigo)' }}>
                              <MinusCircle className="w-3.5 h-3.5" />
                              仅存在于「{baseRef}」
                            </span>
                            <span className="font-mono-code" style={{ color: 'var(--text-muted)' }}>
                              {card.timeLabel}
                            </span>
                          </div>
                          <div className="font-serif-editorial font-semibold text-sm">{card.title}</div>
                          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                            {card.summary}
                          </p>
                        </div>
                      ))}

                      {diff.plotCards.added.map((card) => (
                        <div
                          key={`add-${card.id}`}
                          className="p-3.5 rounded-lg space-y-1"
                          style={{
                            background: 'var(--accent-vermilion-soft)',
                            border: '1px solid var(--accent-vermilion)',
                          }}
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="inline-flex items-center gap-1 font-semibold" style={{ color: 'var(--accent-vermilion)' }}>
                              <PlusCircle className="w-3.5 h-3.5" />
                              仅存在于「{compareRef}」
                            </span>
                            <span className="font-mono-code" style={{ color: 'var(--text-muted)' }}>
                              {card.timeLabel}
                            </span>
                          </div>
                          <div className="font-serif-editorial font-semibold text-sm">{card.title}</div>
                          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                            {card.summary}
                          </p>
                        </div>
                      ))}
                    </div>

                    {diff.plotCards.modified.map((mod) => (
                      <div
                        key={`mod-${mod.id}`}
                        className="p-3.5 rounded-lg space-y-2"
                        style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                      >
                        <div className="font-serif-editorial font-semibold text-sm">
                          改动场景：{mod.after.title}
                        </div>
                        <div className="space-y-1.5 text-xs">
                          {mod.changes.map((ch) => (
                            <div key={ch.field} className="grid grid-cols-1 md:grid-cols-2 gap-2">
                              <div className="p-2 rounded" style={{ background: 'var(--accent-indigo-soft)' }}>
                                <span className="font-semibold text-[10.5px] block mb-0.5" style={{ color: 'var(--accent-indigo)' }}>
                                  {ch.label}（{baseRef}）
                                </span>
                                {ch.before}
                              </div>
                              <div className="p-2 rounded" style={{ background: 'var(--accent-vermilion-soft)' }}>
                                <span className="font-semibold text-[10.5px] block mb-0.5" style={{ color: 'var(--accent-vermilion)' }}>
                                  {ch.label}（{compareRef}）
                                </span>
                                {ch.after}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </section>

                  {/* 2. Characters & Relations Diff */}
                  {(diff.characters.modified.length > 0 ||
                    diff.characters.added.length > 0 ||
                    diff.characters.removed.length > 0 ||
                    diff.relations.modified.length > 0) && (
                    <section className="paper-surface rounded-xl p-5 space-y-3">
                      <h3 className="font-serif-editorial font-semibold text-sm">
                        二、角色命运结局与关系分歧
                      </h3>
                      <div className="space-y-3">
                        {diff.characters.modified.map((mod) => (
                          <div
                            key={mod.id}
                            className="p-3.5 rounded-lg space-y-2"
                            style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className="w-6 h-6 rounded-full flex items-center justify-center text-white text-xs font-bold"
                                style={{ background: mod.after.color }}
                              >
                                {mod.after.name.slice(0, 1)}
                              </span>
                              <span className="font-serif-editorial font-semibold text-sm">
                                {mod.after.name}
                              </span>
                            </div>
                            {mod.changes.map((ch) => (
                              <div key={ch.field} className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                                <div className="p-2.5 rounded-lg" style={{ background: 'var(--accent-indigo-soft)' }}>
                                  <div className="text-[10.5px] font-semibold mb-0.5" style={{ color: 'var(--accent-indigo)' }}>
                                    {ch.label} · {baseRef}
                                  </div>
                                  <div className="leading-relaxed">{ch.before}</div>
                                </div>
                                <div className="p-2.5 rounded-lg" style={{ background: 'var(--accent-vermilion-soft)' }}>
                                  <div className="text-[10.5px] font-semibold mb-0.5" style={{ color: 'var(--accent-vermilion)' }}>
                                    {ch.label} · {compareRef}
                                  </div>
                                  <div className="leading-relaxed">{ch.after}</div>
                                </div>
                              </div>
                            ))}
                          </div>
                        ))}

                        {diff.relations.modified.map((rm) => (
                          <div
                            key={rm.id}
                            className="p-3 rounded-lg text-xs space-y-1.5"
                            style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                          >
                            <div className="font-semibold">人物关系变动</div>
                            {rm.changes.map((ch) => (
                              <div key={ch.field} className="flex items-center gap-2 flex-wrap">
                                <span style={{ color: 'var(--text-muted)' }}>{ch.label}：</span>
                                <span className="px-2 py-0.5 rounded" style={{ background: 'var(--accent-indigo-soft)' }}>
                                  {ch.before}
                                </span>
                                <ArrowRight className="w-3.5 h-3.5" />
                                <span className="px-2 py-0.5 rounded" style={{ background: 'var(--accent-vermilion-soft)' }}>
                                  {ch.after}
                                </span>
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* 3. Worldbuilding Diff */}
                  {(diff.worldEntries.added.length > 0 ||
                    diff.worldEntries.removed.length > 0 ||
                    diff.worldEntries.modified.length > 0) && (
                    <section className="paper-surface rounded-xl p-5 space-y-3">
                      <h3 className="font-serif-editorial font-semibold text-sm">三、世界观与设定变动</h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {diff.worldEntries.added.map((w) => (
                          <div
                            key={w.id}
                            className="p-3.5 rounded-lg"
                            style={{
                              background: 'var(--accent-vermilion-soft)',
                              border: '1px solid var(--accent-vermilion)',
                            }}
                          >
                            <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-vermilion)' }}>
                              + 「{compareRef}」新增设定
                            </div>
                            <div className="font-serif-editorial font-semibold text-sm mt-1">{w.title}</div>
                            <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                              {w.summary}
                            </p>
                          </div>
                        ))}
                        {diff.worldEntries.removed.map((w) => (
                          <div
                            key={w.id}
                            className="p-3.5 rounded-lg"
                            style={{
                              background: 'var(--accent-indigo-soft)',
                              border: '1px solid var(--accent-indigo)',
                            }}
                          >
                            <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-indigo)' }}>
                              - 仅「{baseRef}」保留设定
                            </div>
                            <div className="font-serif-editorial font-semibold text-sm mt-1">{w.title}</div>
                            <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                              {w.summary}
                            </p>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              )}
            </div>
            )
          ) : (
            /* Tab 2: Author's Notes Side-by-Side */
            <div
              key="tab-notes"
              className={`grid grid-cols-1 ${baseRef === compareRef ? '' : 'xl:grid-cols-2'} gap-5`}
            >
              {(baseRef === compareRef
                ? [
                    {
                      slot: 'base',
                      refName: baseRef,
                      ev: evalBase,
                      accent: 'var(--accent-indigo)',
                      soft: 'var(--accent-indigo-soft)',
                      badge: tr('当前分支', 'Current Branch'),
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
                  ]
              ).map(({ slot, refName, ev, accent, soft, badge }) => (
                <div key={`${slot}-${refName}`} className="paper-surface rounded-xl p-5 flex flex-col gap-4 min-w-0">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span
                        className="px-2 py-0.5 rounded text-[10.5px] font-semibold"
                        style={{ background: soft, color: accent }}
                      >
                        {badge}
                      </span>
                      <h3 className="font-mono-code font-bold text-base mt-1.5">{refName}</h3>
                    </div>
                    <Feather className="w-4 h-4 mt-1 opacity-60" style={{ color: accent }} />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                      这一版的一句话备注
                    </label>
                    <input
                      value={ev.tagline}
                      onChange={(e) => {
                        void updateBranchEvaluation(refName, { ...ev, tagline: e.target.value });
                      }}
                      placeholder="比如：如果主角在第三卷选择不救所有人…"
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
                      备注
                    </label>
                    <textarea
                      rows={12}
                      value={ev.authorNote}
                      onChange={(e) => {
                        void updateBranchEvaluation(refName, { ...ev, authorNote: e.target.value });
                      }}
                      placeholder="写下你对这条剧情线的真实想法：哪里写顺了、哪里觉得别扭、哪些桥段舍不得删、和另一版比起来更喜欢什么感觉……"
                      className="w-full flex-1 px-3.5 py-3 rounded-lg text-sm leading-7 outline-none resize-y font-serif-editorial"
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
                    {refName !== repo.currentBranch ? (
                      <>
                        <button
                          onClick={() => { void handleCheckout(refName); }}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                          style={{ background: 'var(--bg-subtle)' }}
                        >
                          切换到此分支编辑
                        </button>
                        <button
                          onClick={() => {
                            void (async () => {
                              const ok = await confirm({
                                title: '采纳并合并剧情分支',
                                message: `确定采纳「${refName}」并将其合并到当前分支「${repo.currentBranch}」？`,
                                confirmText: '采纳并合并',
                              });
                              if (!ok) return;
                              const res = await mergeBranch(refName);
                              if (res?.needsSelectiveMerge) {
                                const srcData = await readRefData(refName);
                                setSelectiveMergeTarget({
                                  sourceBranch: refName,
                                  sourceData: srcData,
                                });
                              }
                            })();
                          }}
                          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer"
                          style={{ background: accent }}
                        >
                          <GitMerge className="w-3.5 h-3.5" />
                          采纳并合并至当前线
                        </button>
                      </>
                    ) : (
                      <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        当前正处于此剧情分支
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      </div>

      {selectiveMergeTarget && (
        <SelectiveMergeModal
          currentBranch={repo.currentBranch}
          sourceBranch={selectiveMergeTarget.sourceBranch}
          currentData={repo.data}
          sourceData={selectiveMergeTarget.sourceData}
          onClose={() => setSelectiveMergeTarget(null)}
          onConfirm={async (mergedData, msg) => {
            await applySelectiveMerge(mergedData, selectiveMergeTarget.sourceBranch, msg);
          }}
        />
      )}
    </div>
  );
};
