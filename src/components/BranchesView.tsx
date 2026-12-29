import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, GitBranch, GitMerge } from 'lucide-react';
import { layoutDag } from '../lib/dagLayout';
import { computeSemanticDiff } from '../lib/diffEngine';
import { useNovel } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import type { NovelData } from '../types/novel';
import { BranchDagSidebar } from './branches/BranchDagSidebar';
import { BranchDiffPanel } from './branches/BranchDiffPanel';
import { BranchNotesPanel } from './branches/BranchNotesPanel';
import { normalizeEval } from './branches/branchUtils';
import { useConfirm } from './ConfirmDialog';
import { SelectiveMergeModal } from './SelectiveMergeModal';

export const BranchesView: React.FC = () => {
  const confirm = useConfirm();
  const { locale, tr } = useI18n();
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
    return computeSemanticDiff(baseData, compareData, locale);
  }, [baseData, compareData, locale]);

  if (!repo) return null;

  const handleCheckout = async (name: string) => {
    if (name === repo.currentBranch) return;
    if (repo.isDirty) {
      const ok = await confirm({
        title: tr('放弃未提交改动并切换分支', 'Discard changes and switch branch'),
        message: tr(
          `当前分支「${repo.currentBranch}」还有未提交的大纲改动。\n点击“放弃并切换”将丢弃未提交改动并切换至「${name}」；建议先点击“取消”并提交快照。`,
          `Branch "${repo.currentBranch}" has uncommitted outline changes.\nClick "Discard & switch" to drop them and switch to "${name}", or cancel and commit a snapshot first.`
        ),
        confirmText: tr('放弃并切换', 'Discard & switch'),
        danger: true,
      });
      if (!ok) return;
      await checkoutBranch(name, true);
    } else {
      await checkoutBranch(name, false);
    }
  };

  const handleOpenSelectiveMerge = async (branchName: string) => {
    try {
      const srcData = await readRefData(branchName);
      setSelectiveMergeTarget({ sourceBranch: branchName, sourceData: srcData });
    } catch (err) {
      notify(
        tr(
          `读取分支数据失败：${err instanceof Error ? err.message : String(err)}`,
          `Failed to read branch data: ${err instanceof Error ? err.message : String(err)}`
        ),
        'error'
      );
    }
  };

  const handleQuickMerge = async (branchName: string, adoptLabel = false) => {
    const ok = await confirm({
      title: adoptLabel
        ? tr('采纳并合并剧情分支', 'Adopt and merge branch')
        : tr('一键合并剧情分支', 'Quick merge branch'),
      message: adoptLabel
        ? tr(
            `确定采纳「${branchName}」并将其合并到当前分支「${repo.currentBranch}」？`,
            `Adopt "${branchName}" and merge it into "${repo.currentBranch}"?`
          )
        : tr(
            `确定将剧情线「${branchName}」一键合并到当前分支「${repo.currentBranch}」吗？`,
            `Merge branch "${branchName}" into "${repo.currentBranch}"?`
          ),
      confirmText: adoptLabel ? tr('采纳并合并', 'Adopt & merge') : tr('确认合并', 'Merge'),
    });
    if (!ok) return;
    const res = await mergeBranch(branchName);
    if (res?.needsSelectiveMerge) {
      await handleOpenSelectiveMerge(branchName);
    }
  };

  const evalBase = normalizeEval(baseRef, repo.evaluations[baseRef]);
  const evalCompare = normalizeEval(compareRef, repo.evaluations[compareRef]);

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
            {tr('剧情分支与对比台', 'Story branches & diff')}
          </h2>
          <span
            className="hidden sm:inline font-mono-code text-[11px] px-2 py-0.5 rounded-md truncate"
            style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
          >
            {repo.currentBranch}
          </span>
          {repo.isDirty ? (
            <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-medium seal-badge shrink-0">
              {tr('有未提交改动', 'Uncommitted changes')}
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
            {tr('结构化 Diff', 'Semantic diff')}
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
          {tr(`分支与提交树（${repo.branches.length}）`, `Branches & tree (${repo.branches.length})`)}
        </button>
        <button
          onClick={() => setMobilePane('compare')}
          className="flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
          style={{
            background: mobilePane === 'compare' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
            color: mobilePane === 'compare' ? '#fff' : 'var(--text-muted)',
          }}
        >
          {tr('双线 Diff 与备注', 'Diff & notes')}
        </button>
      </div>

      <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
        {/* LEFT PANEL: Git Branch Manager & Interactive DAG Tree */}
        <BranchDagSidebar
          repo={repo}
          dag={dag}
          mobileVisible={mobilePane === 'tree'}
          switchingBranch={switchingBranch}
          forkFromRef={forkFromRef}
          onSetForkFromRef={setForkFromRef}
          onCommitSnapshot={commitSnapshot}
          onDiscardChanges={discardChanges}
          onCheckoutBranch={handleCheckout}
          onCreateBranch={createBranch}
          onDeleteBranch={deleteBranch}
          onOpenSelectiveMerge={handleOpenSelectiveMerge}
          onQuickMergeBranch={(branchName) => handleQuickMerge(branchName, false)}
          onNotify={notify}
        />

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
                    {tr(`基准 A：${b.name}`, `Base A: ${b.name}`)}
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
                    {tr(`对比 B：${b.name}`, `Compare B: ${b.name}`)}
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
                title={tr(
                  `从「${compareRef}」可视化逐条挑拣合并到当前分支「${repo.currentBranch}」`,
                  `Cherry-pick changes from "${compareRef}" into "${repo.currentBranch}"`
                )}
              >
                <GitMerge className="w-3.5 h-3.5" />
                {tr('挑拣合并到当前线', 'Selective merge into current')}
              </button>
            )}
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {rightTab === 'diff' ? (
              <BranchDiffPanel
                diff={diff}
                baseRef={baseRef}
                compareRef={compareRef}
                evalBase={evalBase}
                evalCompare={evalCompare}
                onOpenNotesTab={() => setRightTab('notes')}
              />
            ) : (
              <BranchNotesPanel
                currentBranch={repo.currentBranch}
                baseRef={baseRef}
                compareRef={compareRef}
                evalBase={evalBase}
                evalCompare={evalCompare}
                onUpdateEvaluation={updateBranchEvaluation}
                onCheckoutBranch={handleCheckout}
                onAdoptAndMerge={(refName) => handleQuickMerge(refName, true)}
              />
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
