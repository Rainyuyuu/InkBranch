import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Columns2,
  Copy,
  CornerDownLeft,
  Edit3,
  Eye,
  GitBranch,
  GitCompare,
  GitMerge,
  Loader2,
  RefreshCw,
  RotateCcw,
  Rows3,
  X,
} from 'lucide-react';
import type {
  ManuscriptRepoSnapshot,
  PrepareManuscriptMergeResult,
} from '../../lib/manuscriptMiniGit';
import { countManuscriptWords } from '../../lib/storyAnalytics';
import {
  assembleMergedParagraphs,
  computeInlineTextDiff,
  computeParagraphAwareTextDiff,
  type InlineDiffSegment,
  type MergeHunkChoice,
  type MergeParagraphHunk,
  type ParagraphDiffBlock,
} from '../../lib/textDiff';
import { useI18n } from '../../store/SettingsContext';
import { AutoResizeTextarea } from '../AutoResizeTextarea';
import { useConfirm } from '../ConfirmDialog';

export type ManuscriptModalMode =
  | {
      kind: 'compare';
      leftRef: string; // commit hash 或 branch name
      rightRef: string; // '__working__' 或 commit hash / branch name
    }
  | {
      kind: 'merge';
      sourceBranch: string;
      mergePrep: PrepareManuscriptMergeResult;
    };

export interface ManuscriptDiffMergeModalProps {
  open: boolean;
  mode: ManuscriptModalMode | null;
  chapterTitle: string;
  snapshot: ManuscriptRepoSnapshot | null;
  workingContent: string;
  readRefContent: (ref: string) => Promise<string>;
  onClose: () => void;
  onChangeCompareRefs: (leftRef: string, rightRef: string) => void;
  onInsertSnippet: (text: string) => void;
  onRestoreContent: (ref: string) => Promise<void>;
  onConfirmMerge: (
    sourceBranch: string,
    mergedContent: string,
    commitMessage: string
  ) => Promise<void>;
}

const WORKING_REF = '__working__';

type CompareViewMode = 'side-by-side' | 'unified';

type CompareDisplayItem =
  | { type: 'block'; block: ParagraphDiffBlock }
  | {
      type: 'collapsed-equal';
      id: string;
      blocks: ParagraphDiffBlock[];
      paragraphCount: number;
    };

type MergeDisplayItem =
  | { type: 'hunk'; hunk: MergeParagraphHunk; conflictIndex?: number }
  | {
      type: 'unchanged-run';
      id: string;
      hunks: MergeParagraphHunk[];
      paragraphCount: number;
    };

function formatManuscriptBranchLabel(
  branchName: string,
  tr: (zh: string, en: string) => string
): string {
  const trimmed = (branchName || '').trim();
  if (!trimmed || trimmed === 'main') {
    return tr('主稿', 'Main draft');
  }
  return trimmed;
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

function formatRefLabel(
  ref: string,
  snapshot: ManuscriptRepoSnapshot | null,
  tr: (zh: string, en: string) => string
): string {
  if (ref === WORKING_REF) {
    const curBranch = snapshot
      ? formatManuscriptBranchLabel(snapshot.currentBranch, tr)
      : tr('主稿', 'Main draft');
    return tr(`当前编辑稿（${curBranch}）`, `Working draft (${curBranch})`);
  }
  if (snapshot) {
    const branch = snapshot.branches.find((b) => b.name === ref);
    if (branch) {
      return formatManuscriptBranchLabel(branch.name, tr);
    }
    const commit = snapshot.commits.find((c) => c.hash === ref || c.shortHash === ref);
    if (commit) {
      const msg = commit.message
        ? truncateText(commit.message, 24)
        : tr('无说明快照', 'Untitled snapshot');
      return `${commit.shortHash} · ${msg}`;
    }
  }
  return ref.length > 14 ? ref.slice(0, 7) : ref;
}

async function copyTextSafe(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      ta.style.pointerEvents = 'none';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

function renderSideInlineSegments(
  segments: InlineDiffSegment[],
  side: 'left' | 'right'
): React.ReactNode {
  return segments.map((seg, idx) => {
    if (seg.kind === 'equal') {
      return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
    }
    if (side === 'left' && seg.kind === 'removed') {
      return (
        <mark
          key={idx}
          className="rounded px-0.5"
          style={{
            background: 'var(--accent-indigo-soft)',
            color: 'var(--accent-indigo)',
            textDecoration: 'line-through',
            textDecorationThickness: '1.5px',
          }}
        >
          {seg.text}
        </mark>
      );
    }
    if (side === 'right' && seg.kind === 'added') {
      return (
        <mark
          key={idx}
          className="rounded px-0.5"
          style={{
            background: 'var(--accent-vermilion-soft)',
            color: 'var(--accent-vermilion)',
            fontWeight: 600,
          }}
        >
          {seg.text}
        </mark>
      );
    }
    return null;
  });
}

function renderUnifiedInlineSegments(segments: InlineDiffSegment[]): React.ReactNode {
  return segments.map((seg, idx) => {
    if (seg.kind === 'equal') {
      return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
    }
    if (seg.kind === 'removed') {
      return (
        <mark
          key={idx}
          className="rounded px-0.5"
          style={{
            background: 'var(--accent-indigo-soft)',
            color: 'var(--accent-indigo)',
            textDecoration: 'line-through',
            textDecorationThickness: '1.5px',
          }}
        >
          {seg.text}
        </mark>
      );
    }
    return (
      <mark
        key={idx}
        className="rounded px-0.5"
        style={{
          background: 'var(--accent-vermilion-soft)',
          color: 'var(--accent-vermilion)',
          fontWeight: 600,
        }}
      >
        {seg.text}
      </mark>
    );
  });
}

function groupCompareBlocks(
  blocks: ParagraphDiffBlock[],
  onlyChanges: boolean
): CompareDisplayItem[] {
  if (!onlyChanges) {
    return blocks.map((block) => ({ type: 'block', block }));
  }
  const items: CompareDisplayItem[] = [];
  let equalRun: ParagraphDiffBlock[] = [];

  const flushRun = () => {
    if (equalRun.length === 0) return;
    const nonEmpty = equalRun.filter((b) => b.leftText.trim().length > 0).length;
    items.push({
      type: 'collapsed-equal',
      id: `eq-run-${equalRun[0].id}`,
      blocks: equalRun,
      paragraphCount: nonEmpty > 0 ? nonEmpty : equalRun.length,
    });
    equalRun = [];
  };

  for (const block of blocks) {
    if (block.kind === 'equal') {
      equalRun.push(block);
    } else {
      flushRun();
      items.push({ type: 'block', block });
    }
  }
  flushRun();
  return items;
}

function groupMergeHunks(hunks: MergeParagraphHunk[]): MergeDisplayItem[] {
  const items: MergeDisplayItem[] = [];
  let unchangedRun: MergeParagraphHunk[] = [];
  let conflictCounter = 0;

  const flushRun = () => {
    if (unchangedRun.length === 0) return;
    const nonEmpty = unchangedRun.reduce(
      (sum, h) => sum + h.resolvedLines.filter((l) => l.trim().length > 0).length,
      0
    );
    const totalLines = unchangedRun.reduce((sum, h) => sum + h.resolvedLines.length, 0);
    items.push({
      type: 'unchanged-run',
      id: `unchanged-${unchangedRun[0].id}`,
      hunks: unchangedRun,
      paragraphCount: nonEmpty > 0 ? nonEmpty : totalLines,
    });
    unchangedRun = [];
  };

  for (const hunk of hunks) {
    if (hunk.kind === 'unchanged') {
      unchangedRun.push(hunk);
    } else {
      flushRun();
      if (hunk.kind === 'conflict') {
        conflictCounter += 1;
        items.push({ type: 'hunk', hunk, conflictIndex: conflictCounter });
      } else {
        items.push({ type: 'hunk', hunk });
      }
    }
  }
  flushRun();
  return items;
}

function getChoiceTextPreview(
  hunk: MergeParagraphHunk,
  choice: MergeHunkChoice | undefined
): string {
  if (!choice || choice === 'ours') return hunk.oursText;
  if (choice === 'theirs') return hunk.theirsText;
  if (choice === 'base') return hunk.baseText;
  if (choice === 'both') return [...hunk.oursLines, ...hunk.theirsLines].join('\n');
  return choice.custom;
}

interface RefOptionGroupProps {
  value: string;
  snapshot: ManuscriptRepoSnapshot | null;
  tr: (zh: string, en: string) => string;
}

const RefSelectOptions: React.FC<RefOptionGroupProps> = ({ value, snapshot, tr }) => {
  const branches = snapshot?.branches ?? [];
  const commits = snapshot?.commits ?? [];
  const currentBranchLabel = formatManuscriptBranchLabel(
    snapshot?.currentBranch ?? 'main',
    tr
  );

  const knownValue =
    value === WORKING_REF ||
    branches.some((b) => b.name === value) ||
    commits.some((c) => c.hash === value);

  return (
    <>
      <optgroup label={tr('当前工作区', 'Working workspace')}>
        <option value={WORKING_REF}>
          {snapshot?.isDirty
            ? tr(
                `当前编辑稿（${currentBranchLabel} · 有未提交改动）`,
                `Working draft (${currentBranchLabel} · Uncommitted)`
              )
            : tr(
                `当前编辑稿（${currentBranchLabel}）`,
                `Working draft (${currentBranchLabel})`
              )}
        </option>
      </optgroup>

      {branches.length > 0 && (
        <optgroup label={tr('单章分支', 'Chapter branches')}>
          {branches.map((branch) => {
            const displayName = formatManuscriptBranchLabel(branch.name, tr);
            return (
              <option key={`branch:${branch.name}`} value={branch.name}>
                {branch.isCurrent
                  ? tr(`${displayName}（当前分支）`, `${displayName} (current)`)
                  : displayName}
              </option>
            );
          })}
        </optgroup>
      )}

      {commits.length > 0 && (
        <optgroup label={tr('提交历史', 'Commit history')}>
          {commits.map((commit) => {
            const msg = commit.message
              ? truncateText(commit.message, 34)
              : tr('无说明快照', 'Untitled snapshot');
            return (
              <option key={`commit:${commit.hash}`} value={commit.hash}>
                {`${commit.shortHash} · ${msg}`}
              </option>
            );
          })}
        </optgroup>
      )}

      {!knownValue && value && (
        <optgroup label={tr('当前引用', 'Selected ref')}>
          <option value={value}>{value}</option>
        </optgroup>
      )}
    </>
  );
};

export const ManuscriptDiffMergeModal: React.FC<ManuscriptDiffMergeModalProps> = ({
  open,
  mode,
  chapterTitle,
  snapshot,
  workingContent,
  readRefContent,
  onClose,
  onChangeCompareRefs,
  onInsertSnippet,
  onRestoreContent,
  onConfirmMerge,
}) => {
  const { tr } = useI18n();
  const confirm = useConfirm();

  // Compare mode UI state
  const [viewMode, setViewMode] = useState<CompareViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'unified' : 'side-by-side'
  );
  const manualViewModeRef = useRef(false);
  const [onlyChanges, setOnlyChanges] = useState(false);
  const [expandedCompareRuns, setExpandedCompareRuns] = useState<Record<string, boolean>>({});
  const [fetchedLeft, setFetchedLeft] = useState<{ ref: string; text: string } | null>(null);
  const [fetchedRight, setFetchedRight] = useState<{ ref: string; text: string } | null>(null);
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Merge mode UI state
  const [choices, setChoices] = useState<Record<string, MergeHunkChoice>>({});
  const [expandedMergeRuns, setExpandedMergeRuns] = useState<Record<string, boolean>>({});
  const [commitMessage, setCommitMessage] = useState('');

  // Shared action feedback state
  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [feedbackKey, setFeedbackKey] = useState<string | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const confirmOpenRef = useRef(false);

  const flashFeedback = useCallback((key: string) => {
    setFeedbackKey(key);
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedbackKey((cur) => (cur === key ? null : cur));
      feedbackTimerRef.current = null;
    }, 1600);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  // Auto-adapt compare view mode on narrow screens unless manually chosen
  useEffect(() => {
    if (!open) return;
    const syncViewport = () => {
      if (manualViewModeRef.current) return;
      setViewMode(window.innerWidth < 768 ? 'unified' : 'side-by-side');
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    return () => window.removeEventListener('resize', syncViewport);
  }, [open]);

  // Escape to close (respect active ConfirmDialog / busy operations)
  useEffect(() => {
    if (!open || !mode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (busyAction || confirmOpenRef.current) return;
      if (typeof document !== 'undefined' && document.querySelector('[role="alertdialog"]')) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, mode, busyAction, onClose]);

  // Reset per-compare-refs transient states & fetch left/right ref contents
  const compareLeftRef = mode?.kind === 'compare' ? mode.leftRef : '';
  const compareRightRef = mode?.kind === 'compare' ? mode.rightRef : '';
  const snapshotHeadHash = snapshot?.headHash ?? '';

  useEffect(() => {
    if (!open || mode?.kind !== 'compare') return;
    setExpandedCompareRuns({});
    setActionError(null);
  }, [open, mode?.kind, compareLeftRef, compareRightRef, onlyChanges]);

  useEffect(() => {
    if (!open || mode?.kind !== 'compare') return;
    const needLeft = compareLeftRef !== WORKING_REF;
    const needRight = compareRightRef !== WORKING_REF;

    if (!needLeft && !needRight) {
      setLoadingDiff(false);
      setLoadError(null);
      return;
    }

    let cancelled = false;
    setLoadingDiff(true);
    setLoadError(null);

    const loadAll = async () => {
      try {
        const [leftRes, rightRes] = await Promise.all([
          needLeft ? readRefContent(compareLeftRef) : Promise.resolve<string | null>(null),
          needRight ? readRefContent(compareRightRef) : Promise.resolve<string | null>(null),
        ]);
        if (cancelled) return;
        if (needLeft && leftRes !== null) {
          setFetchedLeft({ ref: compareLeftRef, text: leftRes });
        }
        if (needRight && rightRes !== null) {
          setFetchedRight({ ref: compareRightRef, text: rightRes });
        }
        setLoadingDiff(false);
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        setLoadError(msg || tr('读取版本正文失败', 'Failed to load version content'));
        setLoadingDiff(false);
      }
    };

    void loadAll();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    mode?.kind,
    compareLeftRef,
    compareRightRef,
    snapshotHeadHash,
    reloadNonce,
    readRefContent,
    tr,
  ]);

  // Initialize merge mode state whenever mergePrep changes
  const mergePrep = mode?.kind === 'merge' ? mode.mergePrep : null;
  const mergeSourceBranch = mode?.kind === 'merge' ? mode.sourceBranch : '';

  useEffect(() => {
    if (!open || !mergePrep) return;
    const initialChoices: Record<string, MergeHunkChoice> = {};
    for (const hunk of mergePrep.mergeResult.hunks) {
      if (hunk.kind === 'conflict') {
        initialChoices[hunk.id] = 'ours';
      }
    }
    setChoices(initialChoices);
    setExpandedMergeRuns({});
    setActionError(null);

    const srcLabel = formatManuscriptBranchLabel(mergeSourceBranch || mergePrep.sourceBranch, tr);
    const curLabel = formatManuscriptBranchLabel(
      mergePrep.targetBranch || snapshot?.currentBranch || 'main',
      tr
    );
    setCommitMessage(
      tr(`合并「${srcLabel}」到「${curLabel}」`, `Merge "${srcLabel}" into "${curLabel}"`)
    );
  }, [open, mergePrep, mergeSourceBranch, snapshot?.currentBranch, tr]);

  // Derived compare texts & diff result
  const effectiveLeftText = useMemo(() => {
    if (!open || mode?.kind !== 'compare') return '';
    if (mode.leftRef === WORKING_REF) return workingContent;
    return fetchedLeft?.ref === mode.leftRef ? fetchedLeft.text : '';
  }, [open, mode, workingContent, fetchedLeft]);

  const effectiveRightText = useMemo(() => {
    if (!open || mode?.kind !== 'compare') return '';
    if (mode.rightRef === WORKING_REF) return workingContent;
    return fetchedRight?.ref === mode.rightRef ? fetchedRight.text : '';
  }, [open, mode, workingContent, fetchedRight]);

  const diffReady =
    open &&
    mode?.kind === 'compare' &&
    !loadingDiff &&
    !loadError &&
    (mode.leftRef === WORKING_REF || fetchedLeft?.ref === mode.leftRef) &&
    (mode.rightRef === WORKING_REF || fetchedRight?.ref === mode.rightRef);

  const diffResult = useMemo(() => {
    if (!diffReady) return null;
    return computeParagraphAwareTextDiff(effectiveLeftText, effectiveRightText);
  }, [diffReady, effectiveLeftText, effectiveRightText]);

  const compareDisplayItems = useMemo(() => {
    if (!diffResult) return [];
    return groupCompareBlocks(diffResult.blocks, onlyChanges);
  }, [diffResult, onlyChanges]);

  // Derived merge summary & live assembled content
  const mergeHunks = mergePrep?.mergeResult.hunks ?? [];

  const mergeDisplayItems = useMemo(() => {
    if (!mergePrep) return [];
    return groupMergeHunks(mergePrep.mergeResult.hunks);
  }, [mergePrep]);

  const autoMergedCount = useMemo(
    () =>
      mergeHunks.filter(
        (h) => h.kind === 'ours' || h.kind === 'theirs' || h.kind === 'both_same'
      ).length,
    [mergeHunks]
  );

  const conflictCount = mergePrep?.mergeResult.conflictCount ?? 0;

  const assembledMergedContent = useMemo(() => {
    if (!mergePrep) return '';
    return assembleMergedParagraphs(mergePrep.mergeResult.hunks, choices);
  }, [mergePrep, choices]);

  const assembledWordCount = useMemo(
    () => (mergePrep ? countManuscriptWords(assembledMergedContent) : 0),
    [mergePrep, assembledMergedContent]
  );

  // Handlers
  const handleCopy = useCallback(
    async (text: string, key: string) => {
      const ok = await copyTextSafe(text);
      if (ok) flashFeedback(key);
    },
    [flashFeedback]
  );

  const handleInsert = useCallback(
    (text: string, key: string) => {
      onInsertSnippet(text);
      flashFeedback(key);
    },
    [onInsertSnippet, flashFeedback]
  );

  const handleSelectViewMode = useCallback((next: CompareViewMode) => {
    manualViewModeRef.current = true;
    setViewMode(next);
  }, []);

  const handleRestoreLeft = useCallback(async () => {
    if (!mode || mode.kind !== 'compare' || mode.leftRef === WORKING_REF || busyAction) return;
    const leftLabel = formatRefLabel(mode.leftRef, snapshot, tr);
    confirmOpenRef.current = true;
    let ok = false;
    try {
      ok = await confirm({
        title: tr('恢复左侧版本到当前稿', 'Restore left version to working draft'),
        message: tr(
          `确定将「${leftLabel}」的正文恢复到当前编辑稿吗？\n如当前有未提交修改，将先自动存档再恢复，不会丢失任何内容。`,
          `Restore "${leftLabel}" into the current working draft?\nIf there are uncommitted changes, they will be automatically backed up as a snapshot first.`
        ),
        confirmText: tr('确认恢复', 'Restore version'),
        cancelText: tr('取消', 'Cancel'),
      });
    } finally {
      confirmOpenRef.current = false;
    }
    if (!ok) return;

    setBusyAction(true);
    setActionError(null);
    try {
      await onRestoreContent(mode.leftRef);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionError(msg || tr('恢复版本失败，请稍后重试', 'Failed to restore version'));
    } finally {
      setBusyAction(false);
    }
  }, [mode, busyAction, snapshot, tr, confirm, onRestoreContent, onClose]);

  const handleBulkChoice = useCallback(
    (target: 'ours' | 'theirs') => {
      if (!mergePrep) return;
      const next: Record<string, MergeHunkChoice> = {};
      for (const hunk of mergePrep.mergeResult.hunks) {
        if (hunk.kind === 'conflict') {
          next[hunk.id] = target;
        }
      }
      setChoices(next);
    },
    [mergePrep]
  );

  const handleSetHunkChoice = useCallback(
    (hunk: MergeParagraphHunk, nextKind: 'ours' | 'theirs' | 'both' | 'custom') => {
      setChoices((prev) => {
        if (nextKind === 'custom') {
          const existing = prev[hunk.id];
          if (existing && typeof existing === 'object') {
            return prev;
          }
          return {
            ...prev,
            [hunk.id]: { custom: getChoiceTextPreview(hunk, existing) },
          };
        }
        return {
          ...prev,
          [hunk.id]: nextKind,
        };
      });
    },
    []
  );

  const handleCustomTextChange = useCallback((hunkId: string, nextText: string) => {
    setChoices((prev) => ({
      ...prev,
      [hunkId]: { custom: nextText },
    }));
  }, []);

  const handleSubmitMerge = useCallback(async () => {
    if (!mode || mode.kind !== 'merge' || busyAction) return;
    const srcLabel = formatManuscriptBranchLabel(mode.sourceBranch, tr);
    const curLabel = formatManuscriptBranchLabel(
      mode.mergePrep.targetBranch || snapshot?.currentBranch || 'main',
      tr
    );
    const finalMsg =
      commitMessage.trim() ||
      tr(`合并「${srcLabel}」到「${curLabel}」`, `Merge "${srcLabel}" into "${curLabel}"`);

    setBusyAction(true);
    setActionError(null);
    try {
      await onConfirmMerge(mode.sourceBranch, assembledMergedContent, finalMsg);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionError(msg || tr('完成合并失败，请稍后重试', 'Failed to complete merge'));
    } finally {
      setBusyAction(false);
    }
  }, [
    mode,
    busyAction,
    tr,
    snapshot?.currentBranch,
    commitMessage,
    onConfirmMerge,
    assembledMergedContent,
    onClose,
  ]);

  if (!open || !mode) return null;

  const isCompare = mode.kind === 'compare';
  const leftDisplayLabel = isCompare ? formatRefLabel(mode.leftRef, snapshot, tr) : '';
  const rightDisplayLabel = isCompare ? formatRefLabel(mode.rightRef, snapshot, tr) : '';

  const mergeSourceLabel = !isCompare
    ? formatManuscriptBranchLabel(mode.sourceBranch || mode.mergePrep.sourceBranch, tr)
    : '';
  const mergeCurrentLabel = !isCompare
    ? formatManuscriptBranchLabel(
        mode.mergePrep.targetBranch || snapshot?.currentBranch || 'main',
        tr
      )
    : '';

  const renderCompareBlockRow = (block: ParagraphDiffBlock) => {
    const canPickLeft =
      (block.kind === 'modified' || block.kind === 'removed') && block.leftText.length > 0;
    const canCopyRight =
      (block.kind === 'modified' || block.kind === 'added') && block.rightText.length > 0;
    const leftInsertKey = `ins:${block.id}`;
    const leftCopyKey = `cL:${block.id}`;
    const rightCopyKey = `cR:${block.id}`;

    if (viewMode === 'unified') {
      if (block.kind === 'equal') {
        return (
          <div
            key={block.id}
            className="px-4 py-1.5 text-[14px] leading-[1.8] whitespace-pre-wrap break-words select-text"
            style={{ color: 'var(--text-ink)' }}
          >
            {block.leftText || '\u00A0'}
          </div>
        );
      }

      const isRemoved = block.kind === 'removed';
      const isAdded = block.kind === 'added';
      const borderColor = isRemoved
        ? 'var(--accent-indigo)'
        : isAdded
          ? 'var(--accent-vermilion)'
          : 'var(--border-strong)';
      const bgStyle = isRemoved
        ? 'color-mix(in srgb, var(--accent-indigo) 6%, var(--bg-surface))'
        : isAdded
          ? 'color-mix(in srgb, var(--accent-vermilion) 6%, var(--bg-surface))'
          : 'var(--bg-surface)';

      return (
        <div
          key={block.id}
          className="rounded-xl px-4 py-3 space-y-2 transition"
          style={{
            background: bgStyle,
            border: '1px solid var(--border-ink)',
            borderLeft: `3.5px solid ${borderColor}`,
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
              style={{
                background: isRemoved
                  ? 'var(--accent-indigo-soft)'
                  : isAdded
                    ? 'var(--accent-vermilion-soft)'
                    : 'var(--bg-subtle)',
                color: isRemoved
                  ? 'var(--accent-indigo)'
                  : isAdded
                    ? 'var(--accent-vermilion)'
                    : 'var(--text-muted)',
              }}
            >
              {isRemoved
                ? tr('左版旧段（已删）', 'Removed from left')
                : isAdded
                  ? tr('右版新增', 'Added in right')
                  : tr('段落修订', 'Modified paragraph')}
            </span>

            <div className="flex items-center gap-1.5">
              {canPickLeft && (
                <>
                  <button
                    type="button"
                    onClick={() => handleInsert(block.leftText, leftInsertKey)}
                    className="px-2 py-1 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer transition hover:opacity-90"
                    style={{
                      background:
                        feedbackKey === leftInsertKey
                          ? 'var(--accent-sage-soft)'
                          : 'var(--accent-indigo-soft)',
                      color:
                        feedbackKey === leftInsertKey
                          ? 'var(--accent-sage)'
                          : 'var(--accent-indigo)',
                    }}
                    title={tr('将左侧版本此段插入当前编辑光标处', 'Insert left paragraph at cursor')}
                  >
                    {feedbackKey === leftInsertKey ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <CornerDownLeft className="w-3 h-3" />
                    )}
                    {feedbackKey === leftInsertKey
                      ? tr('已插入', 'Inserted')
                      : tr('插入到光标', 'Insert at cursor')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopy(block.leftText, leftCopyKey);
                    }}
                    className="px-2 py-1 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer transition hover:bg-[var(--bg-hover)]"
                    style={{
                      background: 'var(--bg-subtle)',
                      color:
                        feedbackKey === leftCopyKey ? 'var(--accent-sage)' : 'var(--text-muted)',
                    }}
                    title={tr('复制左侧版本此段文字', 'Copy left paragraph')}
                  >
                    {feedbackKey === leftCopyKey ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    {feedbackKey === leftCopyKey
                      ? tr('已复制', 'Copied')
                      : block.kind === 'modified'
                        ? tr('复制左版', 'Copy left')
                        : tr('复制', 'Copy')}
                  </button>
                </>
              )}
              {canCopyRight && (
                <button
                  type="button"
                  onClick={() => {
                    void handleCopy(block.rightText, rightCopyKey);
                  }}
                  className="px-2 py-1 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer transition hover:bg-[var(--bg-hover)]"
                  style={{
                    background: 'var(--bg-subtle)',
                    color:
                      feedbackKey === rightCopyKey ? 'var(--accent-sage)' : 'var(--text-muted)',
                  }}
                  title={tr('复制右侧版本此段文字', 'Copy right paragraph')}
                >
                  {feedbackKey === rightCopyKey ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  {feedbackKey === rightCopyKey
                    ? tr('已复制', 'Copied')
                    : block.kind === 'modified'
                      ? tr('复制右版', 'Copy right')
                      : tr('复制', 'Copy')}
                </button>
              )}
            </div>
          </div>

          <div
            className="text-[14px] leading-[1.8] whitespace-pre-wrap break-words select-text"
            style={{ color: 'var(--text-ink)' }}
          >
            {block.kind === 'modified' && block.inlineSegments ? (
              renderUnifiedInlineSegments(block.inlineSegments)
            ) : isRemoved ? (
              <span
                style={{
                  color: 'var(--accent-indigo)',
                  textDecoration: 'line-through',
                  textDecorationThickness: '1.5px',
                }}
              >
                {block.leftText || '\u00A0'}
              </span>
            ) : (
              <span style={{ color: 'var(--accent-vermilion)', fontWeight: 500 }}>
                {block.rightText || '\u00A0'}
              </span>
            )}
          </div>
        </div>
      );
    }

    // Side-by-side mode
    const leftCellBg =
      block.kind === 'removed'
        ? 'color-mix(in srgb, var(--accent-indigo) 8%, var(--bg-surface))'
        : block.kind === 'modified'
          ? 'color-mix(in srgb, var(--accent-indigo) 4%, var(--bg-surface))'
          : block.kind === 'added'
            ? 'var(--bg-subtle)'
            : 'var(--bg-surface)';

    const rightCellBg =
      block.kind === 'added'
        ? 'color-mix(in srgb, var(--accent-vermilion) 8%, var(--bg-surface))'
        : block.kind === 'modified'
          ? 'color-mix(in srgb, var(--accent-vermilion) 4%, var(--bg-surface))'
          : block.kind === 'removed'
            ? 'var(--bg-subtle)'
            : 'var(--bg-surface)';

    const isChanged = block.kind !== 'equal';

    return (
      <div
        key={block.id}
        className={`grid grid-cols-2 gap-3 ${isChanged ? 'my-1.5' : ''}`}
      >
        {/* Left cell (Indigo) */}
        <div
          className={`rounded-xl px-4 ${isChanged ? 'py-3' : 'py-1.5'} flex flex-col gap-1.5 min-w-0`}
          style={{
            background: leftCellBg,
            border: isChanged ? '1px solid var(--border-ink)' : '1px solid transparent',
            borderLeft:
              block.kind === 'removed' || block.kind === 'modified'
                ? '3px solid var(--accent-indigo)'
                : isChanged
                  ? '1px dashed var(--border-input)'
                  : '1px solid transparent',
          }}
        >
          {canPickLeft && (
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => handleInsert(block.leftText, leftInsertKey)}
                className="px-2 py-0.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition hover:opacity-90"
                style={{
                  background:
                    feedbackKey === leftInsertKey
                      ? 'var(--accent-sage-soft)'
                      : 'var(--accent-indigo-soft)',
                  color:
                    feedbackKey === leftInsertKey
                      ? 'var(--accent-sage)'
                      : 'var(--accent-indigo)',
                }}
                title={tr('将此旧段插入当前编辑光标处', 'Insert this left paragraph at cursor')}
              >
                {feedbackKey === leftInsertKey ? (
                  <Check className="w-3 h-3" />
                ) : (
                  <CornerDownLeft className="w-3 h-3" />
                )}
                {feedbackKey === leftInsertKey
                  ? tr('已插入', 'Inserted')
                  : tr('插入到光标', 'Insert at cursor')}
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleCopy(block.leftText, leftCopyKey);
                }}
                className="px-2 py-0.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition hover:bg-[var(--bg-hover)]"
                style={{
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-ink)',
                  color: feedbackKey === leftCopyKey ? 'var(--accent-sage)' : 'var(--text-muted)',
                }}
                title={tr('复制左版段落', 'Copy left paragraph')}
              >
                {feedbackKey === leftCopyKey ? (
                  <Check className="w-3 h-3" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                {feedbackKey === leftCopyKey ? tr('已复制', 'Copied') : tr('复制', 'Copy')}
              </button>
            </div>
          )}

          <div
            className="text-[13.5px] sm:text-[14px] leading-[1.8] whitespace-pre-wrap break-words select-text"
            style={{ color: 'var(--text-ink)' }}
          >
            {block.kind === 'added' ? (
              <span className="text-[12px] italic select-none" style={{ color: 'var(--text-faint)' }}>
                {tr('（左侧版本无此段）', '(Not present in left version)')}
              </span>
            ) : block.kind === 'modified' && block.inlineSegments ? (
              renderSideInlineSegments(block.inlineSegments, 'left')
            ) : block.kind === 'removed' ? (
              <span style={{ color: 'var(--accent-indigo)' }}>
                {block.leftText || '\u00A0'}
              </span>
            ) : (
              block.leftText || '\u00A0'
            )}
          </div>
        </div>

        {/* Right cell (Vermilion) */}
        <div
          className={`rounded-xl px-4 ${isChanged ? 'py-3' : 'py-1.5'} flex flex-col gap-1.5 min-w-0`}
          style={{
            background: rightCellBg,
            border: isChanged ? '1px solid var(--border-ink)' : '1px solid transparent',
            borderLeft:
              block.kind === 'added' || block.kind === 'modified'
                ? '3px solid var(--accent-vermilion)'
                : isChanged
                  ? '1px dashed var(--border-input)'
                  : '1px solid transparent',
          }}
        >
          {canCopyRight && (
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => {
                  void handleCopy(block.rightText, rightCopyKey);
                }}
                className="px-2 py-0.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition hover:bg-[var(--bg-hover)]"
                style={{
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-ink)',
                  color:
                    feedbackKey === rightCopyKey ? 'var(--accent-sage)' : 'var(--text-muted)',
                }}
                title={tr('复制右版段落', 'Copy right paragraph')}
              >
                {feedbackKey === rightCopyKey ? (
                  <Check className="w-3 h-3" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                {feedbackKey === rightCopyKey ? tr('已复制', 'Copied') : tr('复制', 'Copy')}
              </button>
            </div>
          )}

          <div
            className="text-[13.5px] sm:text-[14px] leading-[1.8] whitespace-pre-wrap break-words select-text"
            style={{ color: 'var(--text-ink)' }}
          >
            {block.kind === 'removed' ? (
              <span className="text-[12px] italic select-none" style={{ color: 'var(--text-faint)' }}>
                {tr('（右侧版本已删除此段）', '(Removed in right version)')}
              </span>
            ) : block.kind === 'modified' && block.inlineSegments ? (
              renderSideInlineSegments(block.inlineSegments, 'right')
            ) : block.kind === 'added' ? (
              <span style={{ color: 'var(--accent-vermilion)', fontWeight: 500 }}>
                {block.rightText || '\u00A0'}
              </span>
            ) : (
              block.rightText || '\u00A0'
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderMergeConflictHunk = (hunk: MergeParagraphHunk, conflictIndex: number) => {
    const choice = choices[hunk.id] ?? 'ours';
    const activeKind: 'ours' | 'theirs' | 'both' | 'custom' =
      typeof choice === 'object'
        ? 'custom'
        : choice === 'base'
          ? 'ours'
          : choice;

    const pairSegments = computeInlineTextDiff(hunk.oursText, hunk.theirsText);
    const customText = typeof choice === 'object' ? choice.custom : '';
    const oursSelected = activeKind === 'ours' || activeKind === 'both';
    const theirsSelected = activeKind === 'theirs' || activeKind === 'both';

    return (
      <div
        key={hunk.id}
        className="paper-surface rounded-2xl overflow-hidden"
        style={{
          border: '1.5px solid var(--accent-vermilion)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        {/* Conflict Hunk Header + 4 Choice Pills */}
        <div
          className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2.5"
          style={{
            borderColor: 'var(--border-ink)',
            background: 'color-mix(in srgb, var(--accent-vermilion) 6%, var(--bg-surface))',
          }}
        >
          <div className="flex items-center gap-2">
            <span
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold"
              style={{
                background: 'var(--accent-vermilion)',
                color: '#fff',
              }}
            >
              <AlertTriangle className="w-3 h-3" />
              {tr(`冲突 #${conflictIndex}`, `Conflict #${conflictIndex}`)}
            </span>
            <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
              {tr('双方均改动了此处正文，请挑选最终保留方案', 'Both branches edited this section')}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleSetHunkChoice(hunk, 'ours')}
              className="px-2.5 py-1 rounded-lg text-[12px] font-medium cursor-pointer transition"
              style={{
                background:
                  activeKind === 'ours' ? 'var(--accent-indigo)' : 'var(--bg-surface)',
                color: activeKind === 'ours' ? '#fff' : 'var(--text-ink)',
                border:
                  activeKind === 'ours'
                    ? '1px solid var(--accent-indigo)'
                    : '1px solid var(--border-input)',
              }}
            >
              {tr('采用当前', 'Use current')}
            </button>
            <button
              type="button"
              onClick={() => handleSetHunkChoice(hunk, 'theirs')}
              className="px-2.5 py-1 rounded-lg text-[12px] font-medium cursor-pointer transition"
              style={{
                background:
                  activeKind === 'theirs' ? 'var(--accent-vermilion)' : 'var(--bg-surface)',
                color: activeKind === 'theirs' ? '#fff' : 'var(--text-ink)',
                border:
                  activeKind === 'theirs'
                    ? '1px solid var(--accent-vermilion)'
                    : '1px solid var(--border-input)',
              }}
            >
              {tr('采用来源', 'Use incoming')}
            </button>
            <button
              type="button"
              onClick={() => handleSetHunkChoice(hunk, 'both')}
              className="px-2.5 py-1 rounded-lg text-[12px] font-medium cursor-pointer transition"
              style={{
                background:
                  activeKind === 'both' ? 'var(--accent-sage)' : 'var(--bg-surface)',
                color: activeKind === 'both' ? '#fff' : 'var(--text-ink)',
                border:
                  activeKind === 'both'
                    ? '1px solid var(--accent-sage)'
                    : '1px solid var(--border-input)',
              }}
            >
              {tr('两者保留', 'Keep both')}
            </button>
            <button
              type="button"
              onClick={() => handleSetHunkChoice(hunk, 'custom')}
              className="px-2.5 py-1 rounded-lg text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer transition"
              style={{
                background:
                  activeKind === 'custom' ? 'var(--accent-amber)' : 'var(--bg-surface)',
                color: activeKind === 'custom' ? '#fff' : 'var(--text-ink)',
                border:
                  activeKind === 'custom'
                    ? '1px solid var(--accent-amber)'
                    : '1px solid var(--border-input)',
              }}
            >
              <Edit3 className="w-3 h-3" />
              {tr('手动编辑', 'Edit manually')}
            </button>
          </div>
        </div>

        {/* Side-by-side Conflict Comparison */}
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* Ours (Current Branch - Indigo) */}
          <div
            className="rounded-xl p-3.5 space-y-2 transition"
            style={{
              background: oursSelected
                ? 'color-mix(in srgb, var(--accent-indigo) 6%, var(--bg-canvas))'
                : 'var(--bg-canvas)',
              border: oursSelected
                ? '1.5px solid var(--accent-indigo)'
                : '1px solid var(--border-ink)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold"
                style={{ color: 'var(--accent-indigo)' }}
              >
                <GitBranch className="w-3.5 h-3.5" />
                {tr(`当前分支 · ${mergeCurrentLabel}`, `Current · ${mergeCurrentLabel}`)}
              </span>
              {oursSelected && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold"
                  style={{
                    background: 'var(--accent-indigo-soft)',
                    color: 'var(--accent-indigo)',
                  }}
                >
                  <Check className="w-3 h-3" />
                  {activeKind === 'both'
                    ? tr('将保留（在前）', 'Included (1st)')
                    : tr('已选用', 'Selected')}
                </span>
              )}
            </div>
            <div
              className="text-[13.5px] sm:text-[14px] leading-[1.8] whitespace-pre-wrap break-words select-text"
              style={{ color: 'var(--text-ink)' }}
            >
              {hunk.oursLines.length === 0 ? (
                <span className="text-[12.5px] italic" style={{ color: 'var(--text-faint)' }}>
                  {tr('（当前分支已删除此段内容）', '(Deleted in current branch)')}
                </span>
              ) : hunk.theirsLines.length === 0 ? (
                hunk.oursText
              ) : (
                renderSideInlineSegments(pairSegments, 'left')
              )}
            </div>
          </div>

          {/* Theirs (Source Branch - Vermilion) */}
          <div
            className="rounded-xl p-3.5 space-y-2 transition"
            style={{
              background: theirsSelected
                ? 'color-mix(in srgb, var(--accent-vermilion) 6%, var(--bg-canvas))'
                : 'var(--bg-canvas)',
              border: theirsSelected
                ? '1.5px solid var(--accent-vermilion)'
                : '1px solid var(--border-ink)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold"
                style={{ color: 'var(--accent-vermilion)' }}
              >
                <GitBranch className="w-3.5 h-3.5" />
                {tr(`来源分支 · ${mergeSourceLabel}`, `Incoming · ${mergeSourceLabel}`)}
              </span>
              {theirsSelected && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold"
                  style={{
                    background: 'var(--accent-vermilion-soft)',
                    color: 'var(--accent-vermilion)',
                  }}
                >
                  <Check className="w-3 h-3" />
                  {activeKind === 'both'
                    ? tr('将保留（在后）', 'Included (2nd)')
                    : tr('已选用', 'Selected')}
                </span>
              )}
            </div>
            <div
              className="text-[13.5px] sm:text-[14px] leading-[1.8] whitespace-pre-wrap break-words select-text"
              style={{ color: 'var(--text-ink)' }}
            >
              {hunk.theirsLines.length === 0 ? (
                <span className="text-[12.5px] italic" style={{ color: 'var(--text-faint)' }}>
                  {tr('（来源分支已删除此段内容）', '(Deleted in incoming branch)')}
                </span>
              ) : hunk.oursLines.length === 0 ? (
                hunk.theirsText
              ) : (
                renderSideInlineSegments(pairSegments, 'right')
              )}
            </div>
          </div>
        </div>

        {/* Manual Custom Editor */}
        {activeKind === 'custom' && (
          <div
            className="px-4 pb-4 pt-1 space-y-2 border-t"
            style={{
              borderColor: 'var(--border-ink)',
              background: 'color-mix(in srgb, var(--accent-amber) 4%, var(--bg-surface))',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <span
                className="text-[12px] font-semibold inline-flex items-center gap-1.5"
                style={{ color: 'var(--accent-amber)' }}
              >
                <Edit3 className="w-3.5 h-3.5" />
                {tr('手动微调该段最终文字', 'Fine-tune final text for this section')}
              </span>
              <div className="flex items-center gap-1.5 text-[11px]">
                <span style={{ color: 'var(--text-faint)' }}>{tr('快速填入：', 'Fill from:')}</span>
                <button
                  type="button"
                  onClick={() => handleCustomTextChange(hunk.id, hunk.oursText)}
                  className="px-2 py-0.5 rounded-md cursor-pointer hover:bg-[var(--bg-hover)]"
                  style={{ background: 'var(--bg-subtle)', color: 'var(--accent-indigo)' }}
                >
                  {tr('当前', 'Current')}
                </button>
                <button
                  type="button"
                  onClick={() => handleCustomTextChange(hunk.id, hunk.theirsText)}
                  className="px-2 py-0.5 rounded-md cursor-pointer hover:bg-[var(--bg-hover)]"
                  style={{ background: 'var(--bg-subtle)', color: 'var(--accent-vermilion)' }}
                >
                  {tr('来源', 'Incoming')}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleCustomTextChange(
                      hunk.id,
                      [...hunk.oursLines, ...hunk.theirsLines].join('\n')
                    )
                  }
                  className="px-2 py-0.5 rounded-md cursor-pointer hover:bg-[var(--bg-hover)]"
                  style={{ background: 'var(--bg-subtle)', color: 'var(--accent-sage)' }}
                >
                  {tr('两者拼接', 'Both')}
                </button>
              </div>
            </div>
            <AutoResizeTextarea
              minRows={3}
              value={customText}
              onChange={(e) => handleCustomTextChange(hunk.id, e.target.value)}
              placeholder={tr('在此输入或润色该冲突段的最终正文…', 'Edit the final prose for this section…')}
              className="w-full rounded-xl px-3.5 py-2.5 text-[14px] leading-[1.8] outline-none"
              style={{
                background: 'var(--bg-input)',
                border: '1.5px solid var(--accent-amber)',
                color: 'var(--text-ink)',
              }}
            />
          </div>
        )}
      </div>
    );
  };

  const renderAutoMergedHunk = (hunk: MergeParagraphHunk) => {
    const isOurs = hunk.kind === 'ours';
    const isTheirs = hunk.kind === 'theirs';
    const accent = isOurs ? 'var(--accent-indigo)' : 'var(--accent-sage)';
    const softBg = isOurs ? 'var(--accent-indigo-soft)' : 'var(--accent-sage-soft)';
    const badgeLabel = isOurs
      ? tr(`自动合并 · 当前分支（${mergeCurrentLabel}）改动`, `Auto-merged · Current (${mergeCurrentLabel})`)
      : isTheirs
        ? tr(`自动合并 · 来源分支（${mergeSourceLabel}）改动`, `Auto-merged · Incoming (${mergeSourceLabel})`)
        : tr('自动合并 · 双方相同改动', 'Auto-merged · Identical change on both sides');

    const isDeleted = hunk.resolvedLines.length === 0;
    const inlineSegs =
      !isDeleted && hunk.baseText && hunk.resolvedText && hunk.baseText !== hunk.resolvedText
        ? computeInlineTextDiff(hunk.baseText, hunk.resolvedText)
        : null;

    return (
      <div
        key={hunk.id}
        className="paper-surface rounded-xl px-4 py-3 space-y-2"
        style={{
          border: '1px solid var(--border-ink)',
          borderLeft: `3.5px solid ${accent}`,
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] font-medium"
            style={{ background: softBg, color: accent }}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {badgeLabel}
          </span>
        </div>

        <div
          className="text-[13.5px] sm:text-[14px] leading-[1.8] whitespace-pre-wrap break-words select-text"
          style={{ color: 'var(--text-ink)' }}
        >
          {isDeleted ? (
            <div className="space-y-1">
              <div className="text-[12px] italic" style={{ color: 'var(--text-muted)' }}>
                {isOurs
                  ? tr('（当前分支已删除以下段落）', '(Paragraphs deleted in current branch)')
                  : tr('（来源分支已删除以下段落）', '(Paragraphs deleted in incoming branch)')}
              </div>
              {hunk.baseText && (
                <div
                  className="text-[13px] opacity-70"
                  style={{ textDecoration: 'line-through', color: 'var(--text-muted)' }}
                >
                  {hunk.baseText}
                </div>
              )}
            </div>
          ) : inlineSegs ? (
            inlineSegs.map((seg, idx) => {
              if (seg.kind === 'equal') {
                return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
              }
              if (seg.kind === 'removed') {
                return (
                  <mark
                    key={idx}
                    className="rounded px-0.5"
                    style={{
                      background: 'var(--bg-subtle)',
                      color: 'var(--text-faint)',
                      textDecoration: 'line-through',
                    }}
                  >
                    {seg.text}
                  </mark>
                );
              }
              return (
                <mark
                  key={idx}
                  className="rounded px-0.5"
                  style={{
                    background: softBg,
                    color: accent,
                    fontWeight: 600,
                  }}
                >
                  {seg.text}
                </mark>
              );
            })
          ) : (
            hunk.resolvedText || '\u00A0'
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/50 p-2.5 sm:p-5 backdrop-blur-[3px]"
      onClick={() => {
        if (!busyAction) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={
        isCompare
          ? tr('正文版本对照台', 'Manuscript version comparison')
          : tr('逐段挑拣合并台', 'Paragraph merge workbench')
      }
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="paper-elevated rounded-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* ======================== MODAL HEADER ======================== */}
        <div
          className="px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{
                background: isCompare ? 'var(--accent-indigo-soft)' : 'var(--accent-sage-soft)',
                color: isCompare ? 'var(--accent-indigo)' : 'var(--accent-sage)',
              }}
            >
              {isCompare ? (
                <GitCompare className="w-4 h-4" />
              ) : (
                <GitMerge className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-serif-editorial font-bold text-[15px] sm:text-base truncate">
                  {isCompare
                    ? tr('正文版本对照台', 'Manuscript version comparison')
                    : tr(
                        `合并单章分支：「${mergeSourceLabel}」→「${mergeCurrentLabel}」`,
                        `Merge chapter branch: "${mergeSourceLabel}" → "${mergeCurrentLabel}"`
                      )}
                </h2>
                {chapterTitle && (
                  <span
                    className="px-2 py-0.5 rounded-full text-[11.5px] font-medium truncate max-w-[240px]"
                    style={{
                      background: 'var(--bg-subtle)',
                      color: 'var(--text-muted)',
                    }}
                    title={chapterTitle}
                  >
                    {chapterTitle}
                  </span>
                )}
              </div>
              <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {isCompare
                  ? tr(
                      '左靛蓝基准 vs 右朱砂目标 · 段落级细微差异高亮，支持局部挑拣旧段落直接插回正文',
                      'Left indigo baseline vs right vermilion target · Paragraph-aware diff with one-click snippet insertion'
                    )
                  : tr(
                      '基于共同祖先三方段落合并 · 单侧修改自动归并，仅冲突段落需你逐块拍板',
                      'Three-way paragraph merge from common ancestor · Non-overlapping edits auto-merge cleanly'
                    )}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busyAction}
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer shrink-0 disabled:opacity-40"
            title={tr('关闭 (Esc)', 'Close (Esc)')}
            aria-label={tr('关闭', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* ======================== TOP CONTROL BAR ======================== */}
        {isCompare ? (
          <div
            className="px-5 py-3 border-b space-y-2.5 shrink-0"
            style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-canvas)' }}
          >
            {/* Row 1: Left Picker + Swap + Right Picker */}
            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-2.5 items-center">
              {/* Left Ref Picker (Indigo) */}
              <div
                className="px-3 py-2 rounded-xl flex items-center gap-2 min-w-0"
                style={{
                  background: 'var(--accent-indigo-soft)',
                  border: '1px solid var(--accent-indigo)',
                }}
              >
                <span
                  className="text-[11px] font-semibold px-2 py-0.5 rounded shrink-0"
                  style={{ background: 'var(--accent-indigo)', color: '#fff' }}
                >
                  {tr('基准（左）', 'Base (L)')}
                </span>
                <select
                  aria-label={tr('基准版本（左 · 靛蓝）', 'Baseline version (Left · Indigo)')}
                  value={mode.leftRef}
                  onChange={(e) => onChangeCompareRefs(e.target.value, mode.rightRef)}
                  className="flex-1 min-w-0 bg-transparent text-[13px] font-semibold outline-none cursor-pointer"
                  style={{ color: 'var(--text-ink)' }}
                >
                  <RefSelectOptions value={mode.leftRef} snapshot={snapshot} tr={tr} />
                </select>
              </div>

              {/* Swap Button */}
              <button
                type="button"
                onClick={() => onChangeCompareRefs(mode.rightRef, mode.leftRef)}
                className="p-2 rounded-xl hover:bg-[var(--bg-hover)] cursor-pointer justify-self-center transition"
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--text-muted)',
                }}
                title={tr('互换左右对照版本', 'Swap left and right versions')}
                aria-label={tr('互换左右对照版本', 'Swap left and right versions')}
              >
                <ArrowLeftRight className="w-4 h-4" />
              </button>

              {/* Right Ref Picker (Vermilion) */}
              <div
                className="px-3 py-2 rounded-xl flex items-center gap-2 min-w-0"
                style={{
                  background: 'var(--accent-vermilion-soft)',
                  border: '1px solid var(--accent-vermilion)',
                }}
              >
                <span
                  className="text-[11px] font-semibold px-2 py-0.5 rounded shrink-0"
                  style={{ background: 'var(--accent-vermilion)', color: '#fff' }}
                >
                  {tr('目标（右）', 'Target (R)')}
                </span>
                <select
                  aria-label={tr('目标版本（右 · 朱砂）', 'Target version (Right · Vermilion)')}
                  value={mode.rightRef}
                  onChange={(e) => onChangeCompareRefs(mode.leftRef, e.target.value)}
                  className="flex-1 min-w-0 bg-transparent text-[13px] font-semibold outline-none cursor-pointer"
                  style={{ color: 'var(--text-ink)' }}
                >
                  <RefSelectOptions value={mode.rightRef} snapshot={snapshot} tr={tr} />
                </select>
              </div>
            </div>

            {/* Row 2: View Switch + Only Changes + Stats Pill */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {/* Side-by-side / Unified segmented toggle */}
                <div
                  className="inline-flex items-center p-0.5 rounded-xl"
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-ink)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectViewMode('side-by-side')}
                    className="px-2.5 py-1 rounded-lg text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition"
                    style={{
                      background:
                        viewMode === 'side-by-side' ? 'var(--accent-indigo)' : 'transparent',
                      color: viewMode === 'side-by-side' ? '#fff' : 'var(--text-muted)',
                    }}
                  >
                    <Columns2 className="w-3.5 h-3.5" />
                    {tr('并排对照', 'Side-by-side')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectViewMode('unified')}
                    className="px-2.5 py-1 rounded-lg text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition"
                    style={{
                      background:
                        viewMode === 'unified' ? 'var(--accent-indigo)' : 'transparent',
                      color: viewMode === 'unified' ? '#fff' : 'var(--text-muted)',
                    }}
                  >
                    <Rows3 className="w-3.5 h-3.5" />
                    {tr('单栏修订', 'Unified view')}
                  </button>
                </div>

                {/* Only Changed Paragraphs Toggle */}
                <button
                  type="button"
                  onClick={() => setOnlyChanges((v) => !v)}
                  className="px-3 py-1.5 rounded-xl text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition"
                  style={{
                    background: onlyChanges ? 'var(--accent-indigo-soft)' : 'var(--bg-surface)',
                    color: onlyChanges ? 'var(--accent-indigo)' : 'var(--text-muted)',
                    border: onlyChanges
                      ? '1px solid var(--accent-indigo)'
                      : '1px solid var(--border-ink)',
                  }}
                  aria-pressed={onlyChanges}
                >
                  <Eye className="w-3.5 h-3.5" />
                  {tr('仅看改动段落', 'Changed paragraphs only')}
                </button>
              </div>

              {/* Diff Stats Capsule */}
              {diffResult && (
                <div className="flex items-center gap-2">
                  {diffResult.identical ? (
                    <span
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-semibold"
                      style={{
                        background: 'var(--accent-sage-soft)',
                        color: 'var(--accent-sage)',
                      }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {tr('两版正文完全一致', 'Both versions are identical')}
                    </span>
                  ) : (
                    <span
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-medium"
                      style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border-ink)',
                        color: 'var(--text-ink)',
                      }}
                    >
                      <span>
                        {tr(
                          `共改动 ${diffResult.changedBlocks} 处`,
                          `${diffResult.changedBlocks} changes`
                        )}
                      </span>
                      <span style={{ color: 'var(--text-faint)' }}>·</span>
                      <span
                        className="font-semibold"
                        style={{ color: 'var(--accent-vermilion)' }}
                      >
                        +{diffResult.addedChars} {tr('字', 'chars')}
                      </span>
                      <span style={{ color: 'var(--text-faint)' }}>/</span>
                      <span
                        className="font-semibold"
                        style={{ color: 'var(--accent-indigo)' }}
                      >
                        -{diffResult.removedChars} {tr('字', 'chars')}
                      </span>
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Merge Mode Summary & Quick Controls Strip */
          <div
            className="px-5 py-3 border-b flex flex-wrap items-center justify-between gap-2.5 shrink-0"
            style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-canvas)' }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-medium"
                style={{
                  background: 'var(--accent-indigo-soft)',
                  color: 'var(--accent-indigo)',
                }}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {tr(`自动合并 ${autoMergedCount} 处`, `${autoMergedCount} auto-merged`)}
              </span>

              {conflictCount > 0 ? (
                <span
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-semibold"
                  style={{
                    background: 'var(--accent-vermilion-soft)',
                    color: 'var(--accent-vermilion)',
                  }}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {tr(`${conflictCount} 处冲突待选择`, `${conflictCount} conflicts to choose`)}
                </span>
              ) : (
                <span
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-semibold"
                  style={{
                    background: 'var(--accent-sage-soft)',
                    color: 'var(--accent-sage)',
                  }}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {tr('无冲突，可直接完成合并', 'No conflicts — ready to merge')}
                </span>
              )}

              {mode.mergePrep.alreadyUpToDate && (
                <span
                  className="text-[12px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {tr('（当前分支已包含来源分支内容）', '(Already up to date)')}
                </span>
              )}
            </div>

            {conflictCount > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleBulkChoice('ours')}
                  className="px-3 py-1.5 rounded-xl text-[12px] font-medium cursor-pointer transition hover:opacity-90"
                  style={{
                    background: 'var(--accent-indigo-soft)',
                    color: 'var(--accent-indigo)',
                    border: '1px solid var(--accent-indigo)',
                  }}
                >
                  {tr('全部采用当前', 'Use all current')}
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkChoice('theirs')}
                  className="px-3 py-1.5 rounded-xl text-[12px] font-medium cursor-pointer transition hover:opacity-90"
                  style={{
                    background: 'var(--accent-vermilion-soft)',
                    color: 'var(--accent-vermilion)',
                    border: '1px solid var(--accent-vermilion)',
                  }}
                >
                  {tr('全部采用来源', 'Use all incoming')}
                </button>
              </div>
            )}
          </div>
        )}

        {/* ======================== INLINE ERROR BANNER ======================== */}
        {actionError && (
          <div
            className="px-5 py-2.5 border-b flex items-center justify-between gap-2 text-[12.5px] shrink-0"
            style={{
              background: 'var(--accent-vermilion-soft)',
              borderColor: 'var(--accent-vermilion)',
              color: 'var(--accent-vermilion)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="truncate">{actionError}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="p-1 rounded hover:bg-black/5 cursor-pointer shrink-0"
              aria-label={tr('关闭错误提示', 'Dismiss error')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* ======================== MAIN SCROLLABLE BODY ======================== */}
        <div
          className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-2.5"
          style={{ background: 'var(--bg-canvas)' }}
        >
          {isCompare ? (
            loadingDiff ? (
              <div
                className="py-20 flex flex-col items-center justify-center gap-2.5 text-[13px]"
                style={{ color: 'var(--text-muted)' }}
              >
                <Loader2
                  className="w-5 h-5 animate-spin"
                  style={{ color: 'var(--accent-indigo)' }}
                />
                <span>{tr('正在读取版本正文并计算段落差异…', 'Loading versions and computing paragraph diff…')}</span>
              </div>
            ) : loadError ? (
              <div className="py-16 flex flex-col items-center justify-center gap-3 text-center">
                <AlertCircle className="w-6 h-6" style={{ color: 'var(--accent-vermilion)' }} />
                <p className="text-[13px] max-w-md" style={{ color: 'var(--text-ink)' }}>
                  {loadError}
                </p>
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="px-3.5 py-1.5 rounded-xl text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-input)',
                    color: 'var(--text-ink)',
                  }}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {tr('重新读取', 'Retry')}
                </button>
              </div>
            ) : !diffResult || diffResult.blocks.length === 0 ? (
              <div
                className="py-20 text-center text-[13.5px]"
                style={{ color: 'var(--text-faint)' }}
              >
                {tr('两版正文均为空白。', 'Both versions are empty.')}
              </div>
            ) : (
              <>
                {viewMode === 'side-by-side' && (
                  <div
                    className="sticky top-0 z-10 grid grid-cols-2 gap-3 pb-2 pt-0.5"
                    style={{ background: 'var(--bg-canvas)' }}
                  >
                    <div
                      className="px-3.5 py-1.5 rounded-lg text-[12px] font-semibold flex items-center gap-2 truncate"
                      style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border-ink)',
                        borderLeft: '3px solid var(--accent-indigo)',
                        color: 'var(--accent-indigo)',
                      }}
                      title={leftDisplayLabel}
                    >
                      <span className="truncate">{leftDisplayLabel}</span>
                    </div>
                    <div
                      className="px-3.5 py-1.5 rounded-lg text-[12px] font-semibold flex items-center gap-2 truncate"
                      style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border-ink)',
                        borderLeft: '3px solid var(--accent-vermilion)',
                        color: 'var(--accent-vermilion)',
                      }}
                      title={rightDisplayLabel}
                    >
                      <span className="truncate">{rightDisplayLabel}</span>
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  {compareDisplayItems.map((item) => {
                    if (item.type === 'block') {
                      return renderCompareBlockRow(item.block);
                    }
                    const isExpanded = Boolean(expandedCompareRuns[item.id]);
                    if (!isExpanded) {
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() =>
                            setExpandedCompareRuns((prev) => ({ ...prev, [item.id]: true }))
                          }
                          className="w-full py-2 px-4 my-1.5 rounded-xl text-[12.5px] font-medium flex items-center justify-center gap-2 cursor-pointer transition hover:bg-[var(--bg-hover)]"
                          style={{
                            background: 'var(--bg-subtle)',
                            border: '1px dashed var(--border-input)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                          <span>
                            {tr(
                              `已折叠 ${item.paragraphCount} 段相同正文 · 点击展开`,
                              `${item.paragraphCount} unchanged paragraphs collapsed · Click to expand`
                            )}
                          </span>
                        </button>
                      );
                    }

                    return (
                      <div key={item.id} className="space-y-1 my-1">
                        <div className="flex justify-center">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCompareRuns((prev) => ({ ...prev, [item.id]: false }))
                            }
                            className="px-3 py-1 rounded-full text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer transition hover:bg-[var(--bg-hover)]"
                            style={{
                              background: 'var(--bg-subtle)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            <ChevronDown className="w-3 h-3" />
                            {tr(
                              `收起 ${item.paragraphCount} 段相同正文`,
                              `Collapse ${item.paragraphCount} unchanged paragraphs`
                            )}
                          </button>
                        </div>
                        {item.blocks.map((blk) => renderCompareBlockRow(blk))}
                      </div>
                    );
                  })}
                </div>
              </>
            )
          ) : (
            /* ======================== MERGE MODE BODY ======================== */
            <div className="space-y-3">
              {mergeDisplayItems.length === 0 ? (
                <div
                  className="py-20 text-center text-[13.5px]"
                  style={{ color: 'var(--text-faint)' }}
                >
                  {tr('两分支正文均为空白，可直接完成合并。', 'Both branches are empty.')}
                </div>
              ) : (
                mergeDisplayItems.map((item) => {
                  if (item.type === 'unchanged-run') {
                    const expanded = Boolean(expandedMergeRuns[item.id]);
                    if (!expanded) {
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() =>
                            setExpandedMergeRuns((prev) => ({ ...prev, [item.id]: true }))
                          }
                          className="w-full py-2 px-4 rounded-xl text-[12.5px] font-medium flex items-center justify-center gap-2 cursor-pointer transition hover:bg-[var(--bg-hover)]"
                          style={{
                            background: 'var(--bg-subtle)',
                            border: '1px dashed var(--border-input)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                          <span>
                            {tr(
                              `已折叠 ${item.paragraphCount} 段未改动正文 · 点击展开`,
                              `${item.paragraphCount} unchanged paragraphs collapsed · Click to expand`
                            )}
                          </span>
                        </button>
                      );
                    }

                    const fullText = item.hunks.map((h) => h.resolvedText).join('\n');
                    return (
                      <div
                        key={item.id}
                        className="rounded-xl px-4 py-3 space-y-2"
                        style={{
                          background: 'var(--bg-surface)',
                          border: '1px solid var(--border-ink)',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="text-[11.5px] font-medium"
                            style={{ color: 'var(--text-faint)' }}
                          >
                            {tr(
                              `未改动正文（${item.paragraphCount} 段）`,
                              `Unchanged prose (${item.paragraphCount} paragraphs)`
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedMergeRuns((prev) => ({ ...prev, [item.id]: false }))
                            }
                            className="px-2.5 py-0.5 rounded-md text-[11.5px] inline-flex items-center gap-1 cursor-pointer hover:bg-[var(--bg-hover)]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <ChevronDown className="w-3 h-3" />
                            {tr('收起', 'Collapse')}
                          </button>
                        </div>
                        <div
                          className="text-[13.5px] sm:text-[14px] leading-[1.8] whitespace-pre-wrap break-words select-text"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {fullText || '\u00A0'}
                        </div>
                      </div>
                    );
                  }

                  if (item.hunk.kind === 'conflict') {
                    return renderMergeConflictHunk(item.hunk, item.conflictIndex ?? 1);
                  }

                  return renderAutoMergedHunk(item.hunk);
                })
              )}
            </div>
          )}
        </div>

        {/* ======================== BOTTOM ACTION BAR ======================== */}
        {isCompare ? (
          <div
            className="px-5 py-3 border-t flex flex-wrap items-center justify-between gap-3 shrink-0"
            style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
          >
            <div className="flex flex-wrap items-center gap-3 min-w-0">
              {mode.leftRef !== WORKING_REF &&
                diffResult &&
                !diffResult.identical &&
                !loadingDiff &&
                !loadError && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => {
                      void handleRestoreLeft();
                    }}
                    className="px-4 py-2 rounded-xl text-[13px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-95 disabled:opacity-50"
                    style={{ background: 'var(--accent-indigo)' }}
                  >
                    {busyAction ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="w-3.5 h-3.5" />
                    )}
                    {busyAction
                      ? tr('正在恢复版本…', 'Restoring…')
                      : tr('恢复左侧版本到当前稿', 'Restore left version to draft')}
                  </button>
                )}

              <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                {tr(
                  '提示：也可点击任意旧段落右上角「插入到光标」，局部回收灵感而不覆盖全章',
                  'Tip: Click "Insert at cursor" on any paragraph to cherry-pick prose without rolling back the whole chapter'
                )}
              </span>
            </div>

            <button
              type="button"
              disabled={busyAction}
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-[13px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] disabled:opacity-50"
              style={{
                background: 'var(--bg-subtle)',
                color: 'var(--text-ink)',
              }}
            >
              {tr('关闭', 'Close')}
            </button>
          </div>
        ) : (
          <div
            className="px-5 py-3.5 border-t flex flex-wrap items-center justify-between gap-3 shrink-0"
            style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
          >
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              <span
                className="px-2.5 py-1 rounded-lg text-[12px] font-semibold shrink-0"
                style={{
                  background: 'var(--bg-subtle)',
                  color: 'var(--text-ink)',
                }}
              >
                {tr(
                  `合并后预计 ${assembledWordCount.toLocaleString()} 字`,
                  `Estimated ${assembledWordCount.toLocaleString()} words`
                )}
              </span>

              <input
                type="text"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                placeholder={tr('输入合并提交说明…', 'Merge commit message…')}
                className="flex-1 min-w-[200px] px-3 py-1.5 rounded-xl text-[13px] outline-none"
                style={{
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-input)',
                  color: 'var(--text-ink)',
                }}
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={busyAction}
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl text-[13px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] disabled:opacity-50"
                style={{
                  background: 'var(--bg-subtle)',
                  color: 'var(--text-ink)',
                }}
              >
                {tr('取消', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => {
                  void handleSubmitMerge();
                }}
                className="px-4 py-2 rounded-xl text-[13px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-95 disabled:opacity-50"
                style={{ background: 'var(--accent-sage)' }}
              >
                {busyAction ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <GitMerge className="w-3.5 h-3.5" />
                )}
                {busyAction
                  ? tr('正在合并存档…', 'Merging…')
                  : tr('完成合并并存为新版本', 'Complete merge & save version')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
