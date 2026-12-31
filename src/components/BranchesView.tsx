import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Eye,
  Flag,
  GitBranch,
  GitCompare,
  GitFork,
  GitMerge,
  Layers,
  Users,
  X,
} from 'lucide-react';
import { layoutDag } from '../lib/dagLayout';
import { computeSemanticDiff } from '../lib/diffEngine';
import { formatBranchDisplayName } from '../lib/storyConstants';
import { useNovelCore } from '../store/NovelContext';
import { useWorkbenchUIActions } from '../store/WorkbenchUIContext';
import { useI18n } from '../store/SettingsContext';
import type { GitCommit, NovelData } from '../types/novel';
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
  } = useNovelCore();
  const { notify } = useWorkbenchUIActions();

  const [rightTab, setRightTab] = useState<'diff' | 'notes' | 'preview'>('diff');
  const [mobilePane, setMobilePane] = useState<'tree' | 'compare'>('tree');
  const [selectiveMergeTarget, setSelectiveMergeTarget] = useState<{
    sourceBranch: string;
    sourceData: NovelData;
  } | null>(null);
  const [forkFromRef, setForkFromRef] = useState<string>('');
  const [previewCommit, setPreviewCommit] = useState<GitCommit | null>(null);
  const [previewData, setPreviewData] = useState<NovelData | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Comparison selections (supports both branch names and historical commit hashes)
  const [baseRef, setBaseRef] = useState<string>('main');
  const [compareRef, setCompareRef] = useState<string>('');
  const [baseData, setBaseData] = useState<NovelData | null>(null);
  const [compareData, setCompareData] = useState<NovelData | null>(null);

  const branchNamesKey = repo ? repo.branches.map((b) => b.name).join('|') : '';
  const commitHashesKey = repo ? repo.commits.map((c) => c.hash).join('|') : '';
  const baseBranchHash = repo?.branches.find((b) => b.name === baseRef)?.commitHash ?? baseRef;
  const compareBranchHash =
    repo?.branches.find((b) => b.name === compareRef)?.commitHash ?? compareRef;
  const baseIsDirtyCurrent = Boolean(repo && baseRef === repo.currentBranch && repo.isDirty);
  const compareIsDirtyCurrent = Boolean(repo && compareRef === repo.currentBranch && repo.isDirty);
  const liveBaseData = baseIsDirtyCurrent ? repo?.data ?? null : null;
  const liveCompareData = compareIsDirtyCurrent ? repo?.data ?? null : null;

  useEffect(() => {
    if (!branchNamesKey) return;
    const names = branchNamesKey.split('|').filter(Boolean);
    const commitHashes = new Set(commitHashesKey.split('|').filter(Boolean));
    if (names.length === 0) return;
    const isValidRef = (r: string) => names.includes(r) || commitHashes.has(r);

    const nextBase = isValidRef(baseRef) ? baseRef : names.includes('main') ? 'main' : names[0] ?? '';
    if (nextBase !== baseRef) setBaseRef(nextBase);

    if (!compareRef || !isValidRef(compareRef)) {
      const alt = names.find((n) => n !== nextBase);
      setCompareRef(alt ?? names[0] ?? '');
    }
  }, [branchNamesKey, commitHashesKey, baseRef, compareRef]);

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
        console.error('Failed reading branch/snapshot data for diff', err);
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

  const isCompareBranch = repo.branches.some((b) => b.name === compareRef);

  const handleCheckout = async (name: string) => {
    if (name === repo.currentBranch) return;
    // 引擎自动为每条剧情线保留独立工作草稿，切换零丢稿
    await checkoutBranch(name, false);
  };

  const handlePreviewCommit = async (commit: GitCommit) => {
    setPreviewCommit(commit);
    setRightTab('preview');
    setMobilePane('compare');
    setPreviewLoading(true);
    try {
      const snapData = await readRefData(commit.hash);
      setPreviewData(snapData);
    } catch (err) {
      notify(
        tr(
          `读取历史里程碑失败：${err instanceof Error ? err.message : String(err)}`,
          `Failed to load snapshot: ${err instanceof Error ? err.message : String(err)}`
        ),
        'error'
      );
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleCompareCommitWithCurrent = (commit: GitCommit) => {
    setBaseRef(commit.hash);
    setCompareRef(repo.currentBranch);
    setRightTab('diff');
    setMobilePane('compare');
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
    const srcLabel = formatBranchDisplayName(branchName, locale);
    const curLabel = formatBranchDisplayName(repo.currentBranch, locale);
    const ok = await confirm({
      title: adoptLabel
        ? tr('采纳并合并剧情线', 'Adopt and merge branch')
        : tr('一键合并剧情线', 'Quick merge branch'),
      message: adoptLabel
        ? tr(
            `确定采纳「${srcLabel}」并将其合并到当前剧情线「${curLabel}」？`,
            `Adopt "${srcLabel}" and merge it into "${curLabel}"?`
          )
        : tr(
            `确定将剧情线「${srcLabel}」一键合并到当前剧情线「${curLabel}」吗？`,
            `Merge branch "${srcLabel}" into "${curLabel}"?`
          ),
      confirmText: adoptLabel ? tr('采纳并合并', 'Adopt & merge') : tr('确认合并', 'Merge'),
    });
    if (!ok) return;
    const res = await mergeBranch(branchName);
    if (res?.needsSelectiveMerge) {
      await handleOpenSelectiveMerge(branchName);
    }
  };

  const formatRefLabel = (ref: string) => {
    const c = repo.commits.find((x) => x.hash === ref);
    if (c) return `${c.shortHash} · ${c.message.slice(0, 18)}`;
    return formatBranchDisplayName(ref, locale);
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
            {tr('剧情分支与历史对比', 'Story branches & history')}
          </h2>
          <span
            className="hidden sm:inline text-[11px] font-medium px-2 py-0.5 rounded-md truncate"
            style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
          >
            {formatBranchDisplayName(repo.currentBranch, locale)}
          </span>
          {repo.isDirty ? (
            <span
              className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-medium shrink-0"
              style={{ background: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}
            >
              {tr('有新草稿（已自动保存）', 'Auto-saved draft')}
            </span>
          ) : (
            <span
              className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10.5px] shrink-0"
              style={{ background: 'var(--accent-sage-soft)', color: 'var(--accent-sage)' }}
            >
              {tr('已存里程碑', 'Saved milestone')}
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
            {tr('双线对比', 'Compare')}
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
          {previewCommit && (
            <button
              onClick={() => setRightTab('preview')}
              className="px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition whitespace-nowrap flex items-center gap-1"
              style={{
                background: rightTab === 'preview' ? 'var(--bg-elevated)' : 'transparent',
                color: rightTab === 'preview' ? 'var(--accent-indigo)' : 'var(--text-muted)',
                boxShadow: rightTab === 'preview' ? 'var(--shadow-card)' : 'none',
              }}
            >
              <Eye className="w-3 h-3" />
              {tr('快照回看', 'Preview')}
            </button>
          )}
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
          {tr(`剧情线与里程碑（${repo.branches.length}）`, `Branches & history (${repo.branches.length})`)}
        </button>
        <button
          onClick={() => setMobilePane('compare')}
          className="flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
          style={{
            background: mobilePane === 'compare' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
            color: mobilePane === 'compare' ? '#fff' : 'var(--text-muted)',
          }}
        >
          {tr('对比与回看', 'Compare & preview')}
        </button>
      </div>

      <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
        {/* LEFT PANEL: Story Branches & Milestone Tree */}
        <BranchDagSidebar
          repo={repo}
          dag={dag}
          mobileVisible={mobilePane === 'tree'}
          switchingBranch={switchingBranch}
          forkFromRef={forkFromRef}
          previewCommitHash={rightTab === 'preview' ? previewCommit?.hash ?? null : null}
          onSetForkFromRef={setForkFromRef}
          onPreviewCommit={(c) => {
            void handlePreviewCommit(c);
          }}
          onCompareCommitWithCurrent={handleCompareCommitWithCurrent}
          onCommitSnapshot={commitSnapshot}
          onDiscardChanges={discardChanges}
          onCheckoutBranch={handleCheckout}
          onCreateBranch={createBranch}
          onDeleteBranch={deleteBranch}
          onOpenSelectiveMerge={handleOpenSelectiveMerge}
          onQuickMergeBranch={(branchName) => handleQuickMerge(branchName, false)}
          onNotify={notify}
        />

        {/* RIGHT PANEL: Side-by-Side Comparison, Notes, or Historical Snapshot Read-Only Preview */}
        <div
          className={`${
            mobilePane === 'compare' ? 'flex' : 'hidden md:flex'
          } flex-1 flex-col overflow-hidden min-w-0`}
        >
          {rightTab !== 'preview' && (
            <div
              className="px-5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2"
              style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
            >
              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <select
                  value={baseRef}
                  onChange={(e) => setBaseRef(e.target.value)}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium outline-none cursor-pointer max-w-[205px]"
                  style={{
                    background: 'var(--accent-indigo-soft)',
                    border: '1px solid var(--accent-indigo)',
                    color: 'var(--accent-text)',
                  }}
                >
                  <optgroup label={tr('平行剧情线', 'Story branches')}>
                    {repo.branches.map((b) => (
                      <option key={`b-${b.name}`} value={b.name}>
                        {tr(
                          `基准 A：${formatBranchDisplayName(b.name, locale)}`,
                          `Base A: ${formatBranchDisplayName(b.name, locale)}`
                        )}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={tr('历史里程碑快照', 'Historical milestones')}>
                    {repo.commits.slice(0, 30).map((c) => (
                      <option key={`c-${c.hash}`} value={c.hash}>
                        {tr(`基准 A：${c.shortHash} ${c.message.slice(0, 16)}`, `Base A: ${c.shortHash} ${c.message.slice(0, 16)}`)}
                      </option>
                    ))}
                  </optgroup>
                </select>

                <ArrowRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />

                <select
                  value={compareRef}
                  onChange={(e) => setCompareRef(e.target.value)}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium outline-none cursor-pointer max-w-[205px]"
                  style={{
                    background: 'var(--accent-vermilion-soft)',
                    border: '1px solid var(--accent-vermilion)',
                    color: 'var(--accent-vermilion)',
                  }}
                >
                  <optgroup label={tr('平行剧情线', 'Story branches')}>
                    {repo.branches.map((b) => (
                      <option key={`b2-${b.name}`} value={b.name}>
                        {tr(
                          `对比 B：${formatBranchDisplayName(b.name, locale)}`,
                          `Compare B: ${formatBranchDisplayName(b.name, locale)}`
                        )}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={tr('历史里程碑快照', 'Historical milestones')}>
                    {repo.commits.slice(0, 30).map((c) => (
                      <option key={`c2-${c.hash}`} value={c.hash}>
                        {tr(`对比 B：${c.shortHash} ${c.message.slice(0, 16)}`, `Compare B: ${c.shortHash} ${c.message.slice(0, 16)}`)}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              {compareRef && compareRef !== repo.currentBranch && compareData && (
                <button
                  onClick={() =>
                    setSelectiveMergeTarget({
                      sourceBranch: isCompareBranch ? compareRef : formatRefLabel(compareRef),
                      sourceData: compareData,
                    })
                  }
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap shrink-0"
                  style={{ background: 'var(--accent-sage)' }}
                  title={tr(
                    `从「${formatRefLabel(compareRef)}」可视化逐条挑拣合并到当前剧情线「${repo.currentBranch}」`,
                    `Cherry-pick changes from "${formatRefLabel(compareRef)}" into "${repo.currentBranch}"`
                  )}
                >
                  <GitMerge className="w-3.5 h-3.5" />
                  {tr('挑拣合并到当前线', 'Selective merge into current')}
                </button>
              )}
            </div>
          )}

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {rightTab === 'preview' && previewCommit ? (
              <div className="space-y-5 max-w-4xl">
                <div
                  className="rounded-2xl p-4 flex flex-wrap items-start justify-between gap-3"
                  style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className="px-2 py-0.5 rounded-md text-[11px] font-medium"
                        style={{ background: 'var(--accent-indigo-soft)', color: 'var(--accent-indigo)' }}
                      >
                        {tr('历史里程碑只读回看', 'Read-only milestone preview')}
                      </span>
                      <span className="font-mono-code text-xs" style={{ color: 'var(--text-faint)' }}>
                        {previewCommit.shortHash}
                      </span>
                      <span className="text-xs" style={{ color: 'var(--text-faint)' }}>
                        {new Date(previewCommit.date).toLocaleString(locale === 'en' ? 'en-US' : 'zh-CN')}
                      </span>
                    </div>
                    <h3 className="font-serif-editorial text-base font-bold">{previewCommit.message}</h3>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCompareCommitWithCurrent(previewCommit)}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-white flex items-center gap-1 cursor-pointer"
                      style={{ background: 'var(--accent-indigo)' }}
                    >
                      <GitCompare className="w-3.5 h-3.5" />
                      {tr('与当前线对比', 'Compare with current')}
                    </button>
                    {previewData && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectiveMergeTarget({
                            sourceBranch: `${previewCommit.shortHash} (${previewCommit.message.slice(0, 14)})`,
                            sourceData: previewData,
                          })
                        }
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-white flex items-center gap-1 cursor-pointer"
                        style={{ background: 'var(--accent-sage)' }}
                      >
                        <GitMerge className="w-3.5 h-3.5" />
                        {tr('从中挑拣恢复', 'Restore items')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setForkFromRef(previewCommit.hash);
                        setMobilePane('tree');
                        notify(
                          tr(
                            `已选定 ${previewCommit.shortHash} 为分叉起点，请在左侧输入新剧情线名称`,
                            `Selected ${previewCommit.shortHash} as fork base; enter branch name on the left`
                          ),
                          'info'
                        );
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer"
                      style={{ background: 'var(--accent-vermilion-soft)', color: 'var(--accent-vermilion)' }}
                    >
                      <GitFork className="w-3.5 h-3.5" />
                      {tr('从此分叉', 'Fork here')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRightTab('diff')}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
                      title={tr('返回对比视图', 'Back to compare')}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {previewLoading || !previewData ? (
                  <p className="text-xs py-10 text-center" style={{ color: 'var(--text-faint)' }}>
                    {tr('正在加载历史里程碑内容…', 'Loading historical snapshot…')}
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="rounded-xl p-3" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}>
                        <div className="flex items-center gap-1.5 mb-1" style={{ color: 'var(--text-faint)' }}>
                          <Layers className="w-3.5 h-3.5" /> {tr('场景数', 'Scenes')}
                        </div>
                        <div className="font-mono-code text-lg font-bold">{previewData.plotCards.length}</div>
                      </div>
                      <div className="rounded-xl p-3" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}>
                        <div className="flex items-center gap-1.5 mb-1" style={{ color: 'var(--text-faint)' }}>
                          <Users className="w-3.5 h-3.5" /> {tr('角色数', 'Characters')}
                        </div>
                        <div className="font-mono-code text-lg font-bold">{previewData.characters.length}</div>
                      </div>
                      <div className="rounded-xl p-3" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}>
                        <div className="flex items-center gap-1.5 mb-1" style={{ color: 'var(--text-faint)' }}>
                          <BookOpen className="w-3.5 h-3.5" /> {tr('设定词条', 'World entries')}
                        </div>
                        <div className="font-mono-code text-lg font-bold">{previewData.worldEntries.length}</div>
                      </div>
                      <div className="rounded-xl p-3" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}>
                        <div className="flex items-center gap-1.5 mb-1" style={{ color: 'var(--text-faint)' }}>
                          <Flag className="w-3.5 h-3.5" /> {tr('伏笔坑位', 'Foreshadowing')}
                        </div>
                        <div className="font-mono-code text-lg font-bold">{(previewData.foreshadowings ?? []).length}</div>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <h4 className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                        {tr(`当时场景列表（${previewData.plotCards.length}）`, `Scenes in this snapshot (${previewData.plotCards.length})`)}
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {previewData.plotCards.map((sc) => (
                          <div
                            key={sc.id}
                            className="rounded-xl p-3 text-xs space-y-1"
                            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-serif-editorial font-semibold truncate">{sc.title}</span>
                              {sc.timeLabel && (
                                <span className="text-[10.5px] shrink-0" style={{ color: 'var(--text-faint)' }}>
                                  {sc.timeLabel}
                                </span>
                              )}
                            </div>
                            {sc.summary && (
                              <p className="line-clamp-2 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                                {sc.summary}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : rightTab === 'diff' ? (
              <BranchDiffPanel
                diff={diff}
                baseRef={formatRefLabel(baseRef)}
                compareRef={formatRefLabel(compareRef)}
                evalBase={evalBase}
                evalCompare={evalCompare}
                projectPath={repo.projectPath}
                bookTitle={repo.data.meta.title || repo.projectName}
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
