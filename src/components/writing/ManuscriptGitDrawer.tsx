import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  GitBranch,
  GitCompare,
  GitFork,
  GitMerge,
  History,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { layoutDag } from '../../lib/dagLayout';
import type {
  ManuscriptBranchInfo,
  ManuscriptCommit,
  ManuscriptRepoSnapshot,
} from '../../lib/manuscriptMiniGit';
import { useI18n } from '../../store/SettingsContext';
import { useConfirm } from '../ConfirmDialog';

export interface ManuscriptGitDrawerProps {
  open: boolean;
  chapterTitle: string;
  snapshot: ManuscriptRepoSnapshot | null;
  loading: boolean;
  busy: boolean;
  currentWordCount: number;
  onClose: () => void;
  onCommit: (message: string) => Promise<void>;
  onCreateBranch: (
    branchName: string,
    fromRef?: string,
    commitCurrentFirst?: boolean
  ) => Promise<void>;
  onCheckoutBranch: (branchName: string) => Promise<void>;
  onDeleteBranch: (branchName: string) => Promise<void>;
  onRenameBranch: (oldName: string, newName: string) => Promise<void>;
  onCompareRef: (leftRef: string, rightRef?: string) => void;
  onMergeBranch: (sourceBranch: string) => Promise<void>;
  onRestoreCommit: (commitHash: string) => Promise<void>;
}

const ROW_H = 108;
const DOT_TOP_OFFSET = 25;

function formatManuscriptBranchName(name: string, locale: 'zh' | 'en'): string {
  const trimmed = (name || '').trim();
  if (!trimmed || trimmed === 'main') {
    return locale === 'en' ? 'Main' : '主稿';
  }
  return trimmed;
}

function formatFullTime(iso: string, locale: 'zh' | 'en'): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso || '';
  return new Date(ts).toLocaleString(locale === 'en' ? 'en-US' : 'zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatRelativeTime(iso: string, locale: 'zh' | 'en'): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));

  if (diffSec < 60) {
    return locale === 'en' ? 'Just now' : '刚刚';
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return locale === 'en' ? `${diffMin}m ago` : `${diffMin} 分钟前`;
  }
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) {
    return locale === 'en' ? `${diffHour}h ago` : `${diffHour} 小时前`;
  }
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) {
    return locale === 'en' ? `${diffDay}d ago` : `${diffDay} 天前`;
  }

  const d = new Date(ts);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleString(locale === 'en' ? 'en-US' : 'zh-CN', {
    ...(sameYear ? {} : { year: 'numeric' }),
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message.trim();
  if (typeof err === 'string' && err.trim()) return err.trim();
  return fallback;
}

export const ManuscriptGitDrawer: React.FC<ManuscriptGitDrawerProps> = ({
  open,
  chapterTitle,
  snapshot,
  loading,
  busy,
  currentWordCount,
  onClose,
  onCommit,
  onCreateBranch,
  onCheckoutBranch,
  onDeleteBranch,
  onRenameBranch,
  onCompareRef,
  onMergeBranch,
  onRestoreCommit,
}) => {
  const confirm = useConfirm();
  const { locale, tr } = useI18n();

  const [commitMsg, setCommitMsg] = useState('');
  const [submittingCommit, setSubmittingCommit] = useState(false);

  const [newBranchOpen, setNewBranchOpen] = useState(false);
  const [newBranchName, setNewBranchName] = useState('');
  const [forkFromRef, setForkFromRef] = useState<string>('');
  const [commitCurrentFirst, setCommitCurrentFirst] = useState(true);
  const [creatingBranch, setCreatingBranch] = useState(false);

  const [switchingBranch, setSwitchingBranch] = useState<string | null>(null);
  const [mergingBranch, setMergingBranch] = useState<string | null>(null);
  const [restoringHash, setRestoringHash] = useState<string | null>(null);

  const [renamingBranch, setRenamingBranch] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [submittingRename, setSubmittingRename] = useState(false);

  const [inlineError, setInlineError] = useState<string | null>(null);

  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const newBranchInputRef = useRef<HTMLInputElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);

  const repoKey = snapshot?.repoDir ?? chapterTitle;

  // Reset transient inputs when switching chapters
  useEffect(() => {
    setCommitMsg('');
    setNewBranchOpen(false);
    setNewBranchName('');
    setForkFromRef('');
    setRenamingBranch(null);
    setRenameValue('');
    setInlineError(null);
  }, [repoKey]);

  // Focus branch input when inline creation form opens
  useEffect(() => {
    if (!newBranchOpen) return;
    const raf = window.requestAnimationFrame(() => {
      newBranchInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [newBranchOpen, forkFromRef]);

  // Focus rename input when editing a branch name
  useEffect(() => {
    if (!renamingBranch) return;
    const raf = window.requestAnimationFrame(() => {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [renamingBranch]);

  const initialized = Boolean(snapshot?.initialized);
  const isDirty = Boolean(snapshot?.isDirty);
  const currentBranchName = snapshot?.currentBranch || 'main';
  const currentBranchDisplay = formatManuscriptBranchName(currentBranchName, locale);
  const commits = snapshot?.commits ?? [];

  const sortedBranches = useMemo<ManuscriptBranchInfo[]>(() => {
    if (!snapshot?.branches?.length) return [];
    const mainList = snapshot.branches.filter((b) => b.name === 'main');
    const others = snapshot.branches.filter((b) => b.name !== 'main');
    return [...mainList, ...others];
  }, [snapshot?.branches]);

  const commitByHash = useMemo(() => {
    const map = new Map<string, ManuscriptCommit>();
    for (const c of commits) {
      map.set(c.hash, c);
    }
    return map;
  }, [commits]);

  const dag = useMemo(() => layoutDag(commits), [commits]);

  const forkSourceCommit = forkFromRef ? commitByHash.get(forkFromRef) ?? null : null;

  if (!open) return null;

  const isActionLocked = busy || loading || submittingCommit || creatingBranch || submittingRename;
  const isUpToDate = initialized && !isDirty;
  const canCommit = !isActionLocked && !isUpToDate;

  const handleCommitSubmit = async () => {
    if (!canCommit) return;
    setInlineError(null);
    setSubmittingCommit(true);
    try {
      const fallbackMsg = initialized
        ? tr('保存章节快照', 'Save chapter snapshot')
        : tr('初始化主稿', 'Initial manuscript');
      await onCommit(commitMsg.trim() || fallbackMsg);
      setCommitMsg('');
    } catch (err) {
      setInlineError(extractErrorMessage(err, tr('提交版本失败', 'Failed to commit version')));
    } finally {
      setSubmittingCommit(false);
    }
  };

  const handleOpenNewBranchForm = (fromHash?: string) => {
    setInlineError(null);
    setForkFromRef(fromHash ?? '');
    setCommitCurrentFirst(isDirty);
    setNewBranchOpen(true);
    if (fromHash && scrollBodyRef.current) {
      scrollBodyRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleCancelNewBranch = () => {
    setNewBranchOpen(false);
    setNewBranchName('');
    setForkFromRef('');
    setInlineError(null);
  };

  const handleCreateBranchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isActionLocked) return;
    const trimmed = newBranchName.trim();
    if (!trimmed) {
      setInlineError(tr('请输入新分支名称', 'Please enter a branch name'));
      return;
    }
    if (snapshot?.branches.some((b) => b.name === trimmed)) {
      setInlineError(
        tr(`单章分支「${trimmed}」已存在`, `Branch "${trimmed}" already exists`)
      );
      return;
    }

    setInlineError(null);
    setCreatingBranch(true);
    try {
      await onCreateBranch(
        trimmed,
        forkFromRef || undefined,
        initialized && isDirty ? commitCurrentFirst : undefined
      );
      setNewBranchName('');
      setForkFromRef('');
      setNewBranchOpen(false);
    } catch (err) {
      setInlineError(extractErrorMessage(err, tr('创建分支失败', 'Failed to create branch')));
    } finally {
      setCreatingBranch(false);
    }
  };

  const handleCheckout = async (branchName: string) => {
    if (isActionLocked || branchName === currentBranchName) return;
    setInlineError(null);
    setSwitchingBranch(branchName);
    try {
      await onCheckoutBranch(branchName);
    } catch (err) {
      setInlineError(extractErrorMessage(err, tr('切换分支失败', 'Failed to switch branch')));
    } finally {
      setSwitchingBranch(null);
    }
  };

  const handleMerge = async (branchName: string) => {
    if (isActionLocked || branchName === currentBranchName) return;
    setInlineError(null);
    setMergingBranch(branchName);
    try {
      await onMergeBranch(branchName);
    } catch (err) {
      setInlineError(extractErrorMessage(err, tr('合并分支失败', 'Failed to merge branch')));
    } finally {
      setMergingBranch(null);
    }
  };

  const handleStartRename = (branch: ManuscriptBranchInfo) => {
    if (branch.name === 'main' || isActionLocked) return;
    setInlineError(null);
    setRenamingBranch(branch.name);
    setRenameValue(branch.name);
  };

  const handleCancelRename = () => {
    setRenamingBranch(null);
    setRenameValue('');
    setInlineError(null);
  };

  const handleConfirmRename = async (oldName: string) => {
    const nextName = renameValue.trim();
    if (!nextName || nextName === oldName) {
      handleCancelRename();
      return;
    }
    if (snapshot?.branches.some((b) => b.name === nextName)) {
      setInlineError(
        tr(`单章分支「${nextName}」已存在`, `Branch "${nextName}" already exists`)
      );
      return;
    }
    setInlineError(null);
    setSubmittingRename(true);
    try {
      await onRenameBranch(oldName, nextName);
      setRenamingBranch(null);
      setRenameValue('');
    } catch (err) {
      setInlineError(extractErrorMessage(err, tr('重命名分支失败', 'Failed to rename branch')));
    } finally {
      setSubmittingRename(false);
    }
  };

  const handleDelete = async (branch: ManuscriptBranchInfo) => {
    if (branch.name === 'main' || branch.isCurrent || isActionLocked) return;
    const displayName = formatManuscriptBranchName(branch.name, locale);
    const ok = await confirm({
      title: tr('删除单章分支', 'Delete chapter branch'),
      message: tr(
        `确定删除单章分支「${displayName}」吗？${
          branch.hasDraft ? '\n该分支尚未提交的暂存草稿也将一并移除。' : ''
        }`,
        `Delete chapter branch "${displayName}"?${
          branch.hasDraft ? '\nIts uncommitted stashed draft will also be removed.' : ''
        }`
      ),
      confirmText: tr('删除分支', 'Delete'),
      cancelText: tr('取消', 'Cancel'),
      danger: true,
    });
    if (!ok) return;

    setInlineError(null);
    try {
      await onDeleteBranch(branch.name);
    } catch (err) {
      setInlineError(extractErrorMessage(err, tr('删除分支失败', 'Failed to delete branch')));
    }
  };

  const handleRestore = async (commit: ManuscriptCommit) => {
    if (isActionLocked) return;
    const ok = await confirm({
      title: tr('恢复到历史版本', 'Restore historical commit'),
      message: tr(
        `确定将本章正文恢复到「${commit.message || commit.shortHash}」(${commit.shortHash}) 吗？\n\n如当前有未提交修改，将先自动存档再恢复，绝不丢失已有内容。`,
        `Restore this chapter to "${commit.message || commit.shortHash}" (${commit.shortHash})?\n\nIf you have uncommitted edits, they will be automatically backed up as a commit before restoring.`
      ),
      confirmText: tr('确认恢复', 'Restore'),
      cancelText: tr('取消', 'Cancel'),
    });
    if (!ok) return;

    setInlineError(null);
    setRestoringHash(commit.hash);
    try {
      await onRestoreCommit(commit.hash);
    } catch (err) {
      setInlineError(extractErrorMessage(err, tr('恢复版本失败', 'Failed to restore commit')));
    } finally {
      setRestoringHash(null);
    }
  };

  const laneW = dag.maxLane >= 4 ? 14 : 18;
  const svgW = Math.max(34, (dag.maxLane + 1) * laneW + 14);
  const svgH = Math.max(ROW_H, dag.nodes.length * ROW_H + 8);

  return (
    <>
      {/* Narrow-screen backdrop; desktop leaves editor unobstructed on the left */}
      <div
        className="md:hidden absolute inset-0 z-30 bg-black/35 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        role="complementary"
        aria-label={tr('本章版本库', 'Chapter Git')}
        className="absolute inset-y-0 right-0 z-40 w-[380px] max-w-[92vw] h-full flex flex-col border-l shadow-2xl"
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-ink)',
          color: 'var(--text-ink)',
        }}
      >
        {/* 1. Header Bar */}
        <div
          className="px-4 py-3 border-b shrink-0 space-y-1.5"
          style={{ borderColor: 'var(--border-ink)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div
                className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                style={{
                  background: 'var(--accent-indigo-soft)',
                  color: 'var(--accent-indigo)',
                }}
              >
                {loading || busy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <GitBranch className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <h2 className="font-serif-editorial font-semibold text-[14px] leading-tight truncate">
                  {tr('本章版本库', 'Chapter Git')}
                </h2>
                {chapterTitle && (
                  <p
                    className="text-[12px] truncate mt-0.5"
                    style={{ color: 'var(--text-muted)' }}
                    title={chapterTitle}
                  >
                    {chapterTitle}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] transition cursor-pointer shrink-0"
              style={{ color: 'var(--text-muted)' }}
              title={tr('关闭版本抽屉', 'Close version drawer')}
              aria-label={tr('关闭', 'Close')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Current Branch Status Pill */}
          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12px] font-medium max-w-[210px]"
              style={{
                background: 'var(--accent-indigo-soft)',
                color: 'var(--accent-indigo)',
              }}
              title={currentBranchDisplay}
            >
              <GitBranch className="w-3 h-3 shrink-0" />
              <span className="truncate">{currentBranchDisplay}</span>
            </span>

            {initialized && isDirty && (
              <span
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[12px] font-medium shrink-0"
                style={{
                  background: 'var(--accent-amber-soft)',
                  color: 'var(--accent-amber)',
                }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ background: 'var(--accent-amber)' }}
                />
                {tr('未提交', 'Uncommitted')}
              </span>
            )}

            {initialized && !isDirty && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[12px] shrink-0"
                style={{
                  background: 'var(--accent-sage-soft)',
                  color: 'var(--accent-sage)',
                }}
              >
                <CheckCircle2 className="w-3 h-3 shrink-0" />
                {tr('已同步', 'Clean')}
              </span>
            )}

            {!initialized && !loading && (
              <span
                className="inline-flex items-center px-2 py-0.5 rounded-full text-[12px] shrink-0"
                style={{
                  background: 'var(--bg-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                {tr('未初始化', 'Not initialized')}
              </span>
            )}
          </div>
        </div>

        {/* 2. Quick Commit Bar */}
        <div
          className="px-4 py-3 border-b shrink-0 space-y-2"
          style={{
            borderColor: 'var(--border-ink)',
            background: 'var(--bg-canvas)',
          }}
        >
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={commitMsg}
              onChange={(e) => setCommitMsg(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void handleCommitSubmit();
                }
              }}
              disabled={isActionLocked || isUpToDate}
              placeholder={
                isUpToDate
                  ? tr('已与最新提交一致', 'Up to date with latest commit')
                  : tr(
                      '记一下这次改动，如「定稿开篇 / 重写冲突」…',
                      'Note this edit, e.g. "Lock opening / Rewrite clash"…'
                    )
              }
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-[13px] outline-none transition disabled:opacity-65"
              style={{
                background: 'var(--bg-input)',
                border: '1px solid var(--border-input)',
                boxShadow: 'var(--shadow-input)',
                color: 'var(--text-ink)',
              }}
            />
            <button
              type="button"
              onClick={() => {
                void handleCommitSubmit();
              }}
              disabled={!canCommit}
              title={
                isUpToDate
                  ? tr('当前正文已与最新提交一致', 'Already up to date with latest commit')
                  : tr('保存当前正文为新版本快照', 'Commit current manuscript as a new snapshot')
              }
              className="px-3 py-1.5 rounded-lg text-[13px] font-medium text-white shrink-0 inline-flex items-center gap-1.5 cursor-pointer transition disabled:opacity-45 disabled:cursor-not-allowed"
              style={{ background: 'var(--accent-indigo)' }}
            >
              {submittingCommit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{tr('存版本', 'Commit')}</span>
            </button>
          </div>

          {isUpToDate && (
            <div
              className="flex items-center gap-1.5 text-[12px]"
              style={{ color: 'var(--accent-sage)' }}
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>
                {tr(
                  '已与最新提交一致，继续写作后可存新版本',
                  'Up to date with latest commit'
                )}
              </span>
            </div>
          )}

          {inlineError && (
            <div
              className="flex items-start justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[12px]"
              style={{
                background: 'var(--accent-vermilion-soft)',
                color: 'var(--accent-vermilion)',
              }}
            >
              <div className="flex items-start gap-1.5 min-w-0">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span className="break-words">{inlineError}</span>
              </div>
              <button
                type="button"
                onClick={() => setInlineError(null)}
                className="p-0.5 rounded hover:bg-black/10 cursor-pointer shrink-0"
                aria-label={tr('关闭提示', 'Dismiss error')}
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        {/* Scrollable Body: Branches + Commit History DAG */}
        <div ref={scrollBodyRef} className="flex-1 min-h-0 overflow-y-auto">
          {/* 3. Chapter Branches Section */}
          <section
            className="px-4 py-3.5 border-b space-y-2.5"
            style={{ borderColor: 'var(--border-ink)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                <h3 className="text-[13px] font-semibold">
                  {tr('单章分支', 'Branches')}
                </h3>
                {initialized && (
                  <span
                    className="px-1.5 py-0.2 rounded-full text-[11px] font-mono-code"
                    style={{
                      background: 'var(--bg-subtle)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    {sortedBranches.length}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  if (newBranchOpen && !forkFromRef) {
                    handleCancelNewBranch();
                  } else {
                    handleOpenNewBranchForm();
                  }
                }}
                disabled={isActionLocked}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[12px] font-medium cursor-pointer transition hover:opacity-90 disabled:opacity-45"
                style={{
                  background: newBranchOpen
                    ? 'var(--bg-subtle)'
                    : 'var(--accent-indigo-soft)',
                  color: newBranchOpen
                    ? 'var(--text-muted)'
                    : 'var(--accent-indigo)',
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{tr('新分支', 'New branch')}</span>
              </button>
            </div>

            {/* Inline New Branch Creation Form */}
            {newBranchOpen && (
              <form
                onSubmit={(e) => {
                  void handleCreateBranchSubmit(e);
                }}
                className="rounded-xl p-3 space-y-2.5"
                style={{
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-strong)',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                {/* Fork Source Indicator */}
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  {forkFromRef ? (
                    <div
                      className="flex items-center gap-1.5 min-w-0 px-2 py-0.5 rounded-md"
                      style={{
                        background: 'var(--accent-vermilion-soft)',
                        color: 'var(--accent-vermilion)',
                      }}
                    >
                      <GitFork className="w-3 h-3 shrink-0" />
                      <span className="truncate">
                        {tr(
                          `从提交 ${forkSourceCommit?.shortHash ?? forkFromRef.slice(0, 7)} 分叉`,
                          `Forking from ${forkSourceCommit?.shortHash ?? forkFromRef.slice(0, 7)}`
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => setForkFromRef('')}
                        className="p-0.5 rounded hover:bg-black/10 cursor-pointer shrink-0"
                        title={tr('改回从当前分支分叉', 'Switch back to current branch')}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <span className="truncate" style={{ color: 'var(--text-muted)' }}>
                      {initialized
                        ? tr(
                            `从当前分支「${currentBranchDisplay}」分叉`,
                            `Branching from "${currentBranchDisplay}"`
                          )
                        : tr(
                            '将自动初始化「主稿」并创建新分支',
                            'Will initialize Main and create branch'
                          )}
                    </span>
                  )}
                </div>

                {forkSourceCommit?.message && (
                  <div
                    className="text-[12px] truncate px-2 py-1 rounded-md"
                    style={{
                      background: 'var(--bg-subtle)',
                      color: 'var(--text-muted)',
                    }}
                    title={forkSourceCommit.message}
                  >
                    {forkSourceCommit.message}
                  </div>
                )}

                <input
                  ref={newBranchInputRef}
                  type="text"
                  value={newBranchName}
                  onChange={(e) => setNewBranchName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      handleCancelNewBranch();
                    }
                  }}
                  disabled={creatingBranch}
                  placeholder={tr(
                    '输入新分支名，如「双线反转 / 温情版」…',
                    'Branch name, e.g. "twist-ending / soft-tone"…'
                  )}
                  className="w-full px-2.5 py-1.5 rounded-lg text-[13px] outline-none"
                  style={{
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-input)',
                    color: 'var(--text-ink)',
                  }}
                />

                {initialized && isDirty && (
                  <label className="flex items-start gap-2 text-[12px] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={commitCurrentFirst}
                      onChange={(e) => setCommitCurrentFirst(e.target.checked)}
                      className="mt-0.5 rounded cursor-pointer accent-[var(--accent-indigo)]"
                    />
                    <span style={{ color: 'var(--text-muted)' }}>
                      {tr(
                        '先自动提交当前改动再分叉',
                        'Auto-commit current edits before branching'
                      )}
                    </span>
                  </label>
                )}

                <div className="flex items-center justify-end gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={handleCancelNewBranch}
                    disabled={creatingBranch}
                    className="px-2.5 py-1 rounded-lg text-[12px] cursor-pointer hover:bg-[var(--bg-hover)] transition"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {tr('取消', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={!newBranchName.trim() || creatingBranch}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-[12px] font-medium text-white cursor-pointer transition disabled:opacity-45 disabled:cursor-not-allowed"
                    style={{ background: 'var(--accent-indigo)' }}
                  >
                    {creatingBranch ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <GitFork className="w-3 h-3" />
                    )}
                    <span>{tr('创建', 'Create')}</span>
                  </button>
                </div>
              </form>
            )}

            {/* Branch Capsules List */}
            {!initialized ? (
              <div
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px]"
                style={{
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-ink)',
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <GitBranch
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: 'var(--accent-indigo)' }}
                  />
                  <span className="font-medium truncate">
                    {formatManuscriptBranchName('main', locale)}
                  </span>
                </div>
                <span className="text-[12px] shrink-0" style={{ color: 'var(--text-faint)' }}>
                  {tr('首次存版本时自动创建', 'Created on first commit')}
                </span>
              </div>
            ) : (
              <div className="space-y-1.5">
                {sortedBranches.map((branch) => {
                  const displayName = formatManuscriptBranchName(branch.name, locale);
                  const isMain = branch.name === 'main';
                  const isRenamingThis = renamingBranch === branch.name;
                  const isSwitchingThis = switchingBranch === branch.name;
                  const isMergingThis = mergingBranch === branch.name;

                  if (isRenamingThis) {
                    return (
                      <div
                        key={branch.name}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl"
                        style={{
                          background: 'var(--bg-canvas)',
                          border: '1px solid var(--accent-indigo)',
                        }}
                      >
                        <input
                          ref={renameInputRef}
                          type="text"
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                              e.preventDefault();
                              void handleConfirmRename(branch.name);
                            } else if (e.key === 'Escape') {
                              e.stopPropagation();
                              handleCancelRename();
                            }
                          }}
                          disabled={submittingRename}
                          className="flex-1 min-w-0 px-2 py-0.5 rounded-md text-[13px] outline-none"
                          style={{
                            background: 'var(--bg-input)',
                            border: '1px solid var(--border-input)',
                            color: 'var(--text-ink)',
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            void handleConfirmRename(branch.name);
                          }}
                          disabled={submittingRename || !renameValue.trim()}
                          className="p-1 rounded-md text-white cursor-pointer disabled:opacity-45"
                          style={{ background: 'var(--accent-indigo)' }}
                          title={tr('确认重命名', 'Confirm rename')}
                        >
                          {submittingRename ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={handleCancelRename}
                          disabled={submittingRename}
                          className="p-1 rounded-md hover:bg-[var(--bg-hover)] cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                          title={tr('取消重命名', 'Cancel rename')}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={branch.name}
                      className="flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl transition"
                      style={{
                        background: branch.isCurrent
                          ? 'var(--accent-indigo-soft)'
                          : 'var(--bg-canvas)',
                        border: branch.isCurrent
                          ? '1px solid var(--accent-indigo)'
                          : '1px solid var(--border-ink)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          void handleCheckout(branch.name);
                        }}
                        disabled={branch.isCurrent || isActionLocked}
                        className={`flex-1 min-w-0 flex items-center gap-2 text-left ${
                          branch.isCurrent ? 'cursor-default' : 'cursor-pointer'
                        } disabled:opacity-80`}
                        title={
                          branch.isCurrent
                            ? tr('当前所在分支', 'Current branch')
                            : tr(
                                `点击切换到分支「${displayName}」（当前未提交稿件会自动暂存）`,
                                `Switch to "${displayName}" (uncommitted draft is auto-stashed)`
                              )
                        }
                      >
                        {isSwitchingThis ? (
                          <Loader2
                            className="w-3.5 h-3.5 shrink-0 animate-spin"
                            style={{ color: 'var(--accent-indigo)' }}
                          />
                        ) : (
                          <GitBranch
                            className="w-3.5 h-3.5 shrink-0"
                            style={{
                              color: branch.isCurrent
                                ? 'var(--accent-indigo)'
                                : 'var(--text-muted)',
                            }}
                          />
                        )}
                        <span
                          className={`text-[13px] truncate ${
                            branch.isCurrent ? 'font-semibold' : 'font-medium'
                          }`}
                          style={{
                            color: branch.isCurrent
                              ? 'var(--accent-indigo)'
                              : 'var(--text-ink)',
                          }}
                        >
                          {displayName}
                        </span>

                        {branch.hasDraft && (
                          <span
                            className="px-1.5 py-0.5 rounded-full text-[11px] font-medium shrink-0"
                            style={{
                              background: 'var(--accent-amber-soft)',
                              color: 'var(--accent-amber)',
                            }}
                          >
                            {tr('有草稿', 'Draft')}
                          </span>
                        )}
                      </button>

                      {/* Branch Action Icons */}
                      <div className="flex items-center gap-0.5 shrink-0">
                        {branch.isCurrent ? (
                          <>
                            {!isMain && (
                              <button
                                type="button"
                                onClick={() => handleStartRename(branch)}
                                disabled={isActionLocked}
                                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition disabled:opacity-45"
                                style={{ color: 'var(--text-muted)' }}
                                title={tr('重命名分支', 'Rename branch')}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <span
                              className="px-1.5 py-0.5 rounded-md text-[11px] font-medium text-white ml-0.5"
                              style={{ background: 'var(--accent-indigo)' }}
                            >
                              {tr('当前', 'Active')}
                            </span>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onCompareRef(branch.name, '__working__')}
                              disabled={isActionLocked}
                              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition disabled:opacity-45"
                              style={{ color: 'var(--accent-indigo)' }}
                              title={tr(
                                `对比「${displayName}」与当前正文`,
                                `Compare "${displayName}" with current draft`
                              )}
                            >
                              <GitCompare className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                void handleMerge(branch.name);
                              }}
                              disabled={isActionLocked || Boolean(mergingBranch)}
                              className="p-1.5 rounded-lg hover:bg-[var(--accent-sage-soft)] cursor-pointer transition disabled:opacity-45"
                              style={{ color: 'var(--accent-sage)' }}
                              title={tr(
                                `将「${displayName}」合并到当前分支「${currentBranchDisplay}」`,
                                `Merge "${displayName}" into "${currentBranchDisplay}"`
                              )}
                            >
                              {isMergingThis ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <GitMerge className="w-3.5 h-3.5" />
                              )}
                            </button>

                            {!isMain && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleStartRename(branch)}
                                  disabled={isActionLocked}
                                  className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition disabled:opacity-45"
                                  style={{ color: 'var(--text-muted)' }}
                                  title={tr('重命名分支', 'Rename branch')}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void handleDelete(branch);
                                  }}
                                  disabled={isActionLocked}
                                  className="p-1.5 rounded-lg hover:bg-[var(--accent-vermilion-soft)] cursor-pointer transition disabled:opacity-45"
                                  style={{ color: 'var(--accent-vermilion)' }}
                                  title={tr('删除分支', 'Delete branch')}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 4. Visual Commit DAG History Stream */}
          <section className="px-4 py-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                <h3 className="text-[13px] font-semibold">
                  {tr('提交历史', 'Commit History')}
                </h3>
              </div>
              {initialized && commits.length > 0 && (
                <span className="text-[12px]" style={{ color: 'var(--text-faint)' }}>
                  {tr(`共 ${commits.length} 个版本`, `${commits.length} commits`)}
                </span>
              )}
            </div>

            {loading && !snapshot ? (
              <div
                className="flex flex-col items-center justify-center py-10 gap-2 text-[13px]"
                style={{ color: 'var(--text-muted)' }}
              >
                <Loader2
                  className="w-5 h-5 animate-spin"
                  style={{ color: 'var(--accent-indigo)' }}
                />
                <span>{tr('正在加载本章版本历史…', 'Loading chapter version history…')}</span>
              </div>
            ) : !snapshot || !initialized || commits.length === 0 ? (
              <div
                className="rounded-xl p-5 text-center space-y-2.5"
                style={{
                  background: 'var(--bg-canvas)',
                  border: '1px dashed var(--border-strong)',
                }}
              >
                <div
                  className="w-10 h-10 rounded-full mx-auto flex items-center justify-center"
                  style={{
                    background: 'var(--accent-indigo-soft)',
                    color: 'var(--accent-indigo)',
                  }}
                >
                  <GitBranch className="w-5 h-5" />
                </div>
                <div className="font-serif-editorial font-semibold text-[14px]">
                  {tr('尚未开启本章独立版本库', 'No version history yet')}
                </div>
                <p
                  className="text-[12.5px] leading-relaxed"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {tr(
                    '点击上方「存版本」即可为本章开启独立 Git 版本库，可随时开分支试写不同稿件，不影响全书大纲分支。',
                    'Click "Commit" above to initialize an independent Git repository for this chapter. Branch and try alternate drafts anytime without affecting book-wide outline branches.'
                  )}
                </p>
              </div>
            ) : (
              <div className="relative flex items-start">
                {/* Left SVG DAG Track */}
                <svg
                  width={svgW}
                  height={svgH}
                  className="shrink-0 overflow-visible select-none"
                  aria-hidden="true"
                >
                  {dag.nodes.map((node) =>
                    node.commit.parents.map((pHash, pIdx) => {
                      const parent = dag.nodeMap.get(pHash);
                      if (!parent) return null;
                      const x1 = 12 + node.lane * laneW;
                      const y1 = DOT_TOP_OFFSET + node.row * ROW_H;
                      const x2 = 12 + parent.lane * laneW;
                      const y2 = DOT_TOP_OFFSET + parent.row * ROW_H;
                      const midY = (y1 + y2) / 2;
                      const d =
                        x1 === x2
                          ? `M ${x1} ${y1} L ${x2} ${y2}`
                          : `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
                      const strokeColor = pIdx > 0 ? parent.color : node.color;
                      return (
                        <path
                          key={`${node.commit.hash}-${pHash}-${pIdx}`}
                          d={d}
                          fill="none"
                          stroke={strokeColor}
                          strokeWidth={2.2}
                          strokeLinecap="round"
                          opacity={0.78}
                        />
                      );
                    })
                  )}

                  {dag.nodes.map((node) => {
                    const cx = 12 + node.lane * laneW;
                    const cy = DOT_TOP_OFFSET + node.row * ROW_H;
                    const isHead = node.commit.isHead;
                    const isMerge = node.commit.parents.length > 1;
                    return (
                      <g key={`${node.commit.hash}-${node.row}`}>
                        {isHead && (
                          <circle
                            cx={cx}
                            cy={cy}
                            r={8.5}
                            fill="none"
                            stroke={node.color}
                            strokeWidth={1.6}
                            strokeDasharray="3 2"
                          />
                        )}
                        <circle
                          cx={cx}
                          cy={cy}
                          r={isMerge ? 5.4 : 4.8}
                          fill={isHead ? node.color : 'var(--bg-surface)'}
                          stroke={node.color}
                          strokeWidth={2.4}
                        />
                        {isMerge && !isHead && (
                          <circle cx={cx} cy={cy} r={2} fill={node.color} />
                        )}
                      </g>
                    );
                  })}
                </svg>

                {/* Right Commit Cards */}
                <div className="flex-1 min-w-0">
                  {dag.nodes.map((node) => {
                    const c = commitByHash.get(node.commit.hash) ?? commits[node.row];
                    if (!c) return null;

                    const delta = c.wordCount - currentWordCount;
                    const isRestoringThis = restoringHash === c.hash;
                    const fullDate = formatFullTime(c.date, locale);
                    const relDate = formatRelativeTime(c.date, locale);
                    const deltaTooltip =
                      delta > 0
                        ? tr(
                            `较当前正文多 ${delta.toLocaleString()} 字`,
                            `${delta.toLocaleString()} more words than current draft`
                          )
                        : delta < 0
                          ? tr(
                              `较当前正文少 ${Math.abs(delta).toLocaleString()} 字`,
                              `${Math.abs(delta).toLocaleString()} fewer words than current draft`
                            )
                          : tr('与当前正文字数相同', 'Same word count as current draft');

                    return (
                      <div
                        key={`${c.hash}-${node.row}`}
                        style={{
                          height: ROW_H,
                          borderColor: 'var(--border-ink)',
                          background: c.isHead ? 'var(--accent-indigo-soft)' : 'transparent',
                        }}
                        className="group flex flex-col justify-center px-2.5 rounded-xl border-b transition hover:bg-[var(--bg-canvas)] overflow-hidden"
                      >
                        {/* Row 1: Commit Message + Branch Pills */}
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="text-[13.5px] font-medium truncate flex-1 min-w-0"
                            title={c.message}
                          >
                            {c.message || tr('无说明快照', 'Untitled commit')}
                          </span>

                          {c.branches.length > 0 && (
                            <div className="flex items-center gap-1 shrink-0">
                              {c.branches.slice(0, 2).map((bn) => (
                                <span
                                  key={`${c.hash}-${bn}`}
                                  className="px-1.5 py-0.5 rounded-md text-[11px] font-medium text-white truncate max-w-[82px]"
                                  style={{ background: node.color }}
                                  title={formatManuscriptBranchName(bn, locale)}
                                >
                                  {formatManuscriptBranchName(bn, locale)}
                                </span>
                              ))}
                              {c.branches.length > 2 && (
                                <span
                                  className="text-[11px] font-mono-code"
                                  style={{ color: 'var(--text-faint)' }}
                                >
                                  +{c.branches.length - 2}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Row 2: Hash · Relative Time · Word Count & Delta */}
                        <div
                          className="flex items-center gap-1.5 text-[12px] mt-1 min-w-0 overflow-hidden whitespace-nowrap"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <span
                            className="font-mono-code text-[11.5px] shrink-0"
                            style={{ color: 'var(--text-faint)' }}
                          >
                            {c.shortHash}
                          </span>
                          <span style={{ color: 'var(--border-strong)' }}>·</span>
                          <span className="truncate" title={fullDate}>
                            {relDate}
                          </span>
                          <span style={{ color: 'var(--border-strong)' }}>·</span>
                          <span className="shrink-0 tabular-nums">
                            {c.wordCount.toLocaleString()}
                            {tr(' 字', 'w')}
                          </span>
                          {delta !== 0 && (
                            <span
                              className="shrink-0 font-mono-code text-[11.5px] tabular-nums"
                              style={{
                                color:
                                  delta > 0
                                    ? 'var(--accent-sage)'
                                    : 'var(--accent-vermilion)',
                              }}
                              title={deltaTooltip}
                            >
                              {delta > 0 ? `+${delta.toLocaleString()}` : delta.toLocaleString()}
                            </span>
                          )}
                        </div>

                        {/* Row 3: Quick Actions */}
                        <div className="flex items-center gap-1 mt-1.5 opacity-85 group-hover:opacity-100 transition">
                          <button
                            type="button"
                            onClick={() => onCompareRef(c.hash, '__working__')}
                            disabled={isActionLocked}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[12px] cursor-pointer hover:bg-[var(--bg-hover)] transition disabled:opacity-45"
                            style={{ color: 'var(--accent-indigo)' }}
                            title={tr('与当前正文进行差异对比', 'Compare with current manuscript')}
                          >
                            <GitCompare className="w-3 h-3 shrink-0" />
                            <span>{tr('对比当前', 'Diff')}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenNewBranchForm(c.hash)}
                            disabled={isActionLocked}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[12px] cursor-pointer hover:bg-[var(--bg-hover)] transition disabled:opacity-45"
                            style={{ color: 'var(--text-muted)' }}
                            title={tr(
                              '以此历史版本为起点新建单章分支',
                              'Create a new chapter branch from this commit'
                            )}
                          >
                            <GitFork className="w-3 h-3 shrink-0" />
                            <span>{tr('从此分叉', 'Fork')}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              void handleRestore(c);
                            }}
                            disabled={isActionLocked || Boolean(restoringHash)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[12px] cursor-pointer hover:bg-[var(--accent-amber-soft)] transition disabled:opacity-45"
                            style={{ color: 'var(--accent-amber)' }}
                            title={tr(
                              '将正文恢复至此版本（未提交修改会先自动存档）',
                              'Restore manuscript to this commit (uncommitted edits auto-backed up)'
                            )}
                          >
                            {isRestoringThis ? (
                              <Loader2 className="w-3 h-3 shrink-0 animate-spin" />
                            ) : (
                              <RotateCcw className="w-3 h-3 shrink-0" />
                            )}
                            <span>{tr('恢复此版', 'Restore')}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </div>
      </aside>
    </>
  );
};
