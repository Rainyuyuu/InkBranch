import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Columns2,
  Feather,
  FileDiff,
  FileText,
  GitBranch,
  GitFork,
  Link2,
  Loader2,
  MinusCircle,
  PlusCircle,
  RefreshCw,
  Rows3,
} from 'lucide-react';
import type {
  ChapterManuscriptDiffMeta,
  SemanticNovelDiff,
} from '../../lib/diffEngine';
import { splitFrontmatter } from '../../lib/frontmatter';
import {
  getManuscriptBridge,
  getManuscriptGit,
  resolveChapterGitRepoDir,
} from '../../lib/hostBridge';
import { countManuscriptWords } from '../../lib/storyAnalytics';
import {
  computeParagraphAwareTextDiff,
  type InlineDiffSegment,
  type ParagraphDiffBlock,
  type ParagraphDiffResult,
} from '../../lib/textDiff';
import { useI18n } from '../../store/SettingsContext';
import type { BranchEvaluation } from '../../types/novel';

interface BranchDiffPanelProps {
  diff: SemanticNovelDiff | null;
  baseRef: string;
  compareRef: string;
  evalBase: BranchEvaluation;
  evalCompare: BranchEvaluation;
  projectPath?: string | null;
  bookTitle?: string;
  onOpenNotesTab: () => void;
}

interface ManuscriptStatInfo {
  exists: boolean;
  mtime: number;
  wordCount: number;
}

interface ChapterGitBrief {
  initialized: boolean;
  branchCount: number;
  commitCount: number;
  latestMessage?: string;
  latestDate?: string;
  latestShortHash?: string;
}

interface LoadedChapterBodyDiff {
  cacheKey: string;
  loading: boolean;
  error: string | null;
  fromWordCount: number;
  toWordCount: number;
  addedParagraphs: number;
  removedParagraphs: number;
  modifiedParagraphs: number;
  result: ParagraphDiffResult | null;
}

type BodyDiffViewMode = 'unified' | 'side-by-side';

type DisplayBlockItem =
  | { type: 'block'; block: ParagraphDiffBlock }
  | {
      type: 'collapsed-equal';
      id: string;
      blocks: ParagraphDiffBlock[];
      paragraphCount: number;
    };

function groupDiffBlocks(
  blocks: ParagraphDiffBlock[],
  onlyChanges: boolean
): DisplayBlockItem[] {
  if (!onlyChanges) {
    return blocks.map((block) => ({ type: 'block', block }));
  }
  const items: DisplayBlockItem[] = [];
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

function formatShortDate(iso: string | undefined, locale: 'zh' | 'en'): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  return d.toLocaleString(locale === 'en' ? 'en-US' : 'zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function truncateBrief(text: string | undefined, maxLen = 22): string {
  const clean = (text ?? '').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

export const BranchDiffPanel: React.FC<BranchDiffPanelProps> = ({
  diff,
  baseRef,
  compareRef,
  evalBase,
  evalCompare,
  projectPath,
  bookTitle,
  onOpenNotesTab,
}) => {
  const { locale, tr } = useI18n();

  // L2 lightweight stat + single-chapter mini-Git brief state
  const [manuscriptStats, setManuscriptStats] = useState<Record<string, ManuscriptStatInfo>>({});
  const [statsLoading, setStatsLoading] = useState(false);
  const [gitBriefs, setGitBriefs] = useState<Record<string, ChapterGitBrief>>({});

  // L3 on-demand paragraph diff state (strictly triggered by explicit button click)
  const [expandedDiffIds, setExpandedDiffIds] = useState<Record<string, boolean>>({});
  const [bodyDiffMap, setBodyDiffMap] = useState<Record<string, LoadedChapterBodyDiff>>({});
  const [viewModeMap, setViewModeMap] = useState<Record<string, BodyDiffViewMode>>({});
  const [onlyChangesMap, setOnlyChangesMap] = useState<Record<string, boolean>>({});
  const [expandedEqualRuns, setExpandedEqualRuns] = useState<Record<string, boolean>>({});
  const requestNonceRef = useRef(0);

  // Reset L3 expanded/cached panels whenever diff target changes
  useEffect(() => {
    requestNonceRef.current += 1;
    setExpandedDiffIds({});
    setBodyDiffMap({});
    setExpandedEqualRuns({});
  }, [diff, baseRef, compareRef]);

  // Extract all paths & mini-Git IDs for L2 metadata lookup (diverged / added-only / removed-only)
  const l2Targets = useMemo(() => {
    if (!diff) {
      return { paths: [] as string[], gitIds: [] as string[], pathsKey: '', gitIdsKey: '' };
    }
    const pathSet = new Set<string>();
    const gitIdSet = new Set<string>();
    for (const meta of Object.values(diff.chapters.manuscriptMetaById)) {
      if (
        meta.relation === 'diverged' ||
        meta.relation === 'added-only' ||
        meta.relation === 'removed-only'
      ) {
        if (meta.fromPath) pathSet.add(meta.fromPath);
        if (meta.toPath) pathSet.add(meta.toPath);
        if (meta.fromGitId) gitIdSet.add(meta.fromGitId);
        if (meta.toGitId) gitIdSet.add(meta.toGitId);
      }
    }
    const paths = Array.from(pathSet).sort();
    const gitIds = Array.from(gitIdSet).sort();
    return {
      paths,
      gitIds,
      pathsKey: paths.join('\0'),
      gitIdsKey: gitIds.join('\0'),
    };
  }, [diff]);

  // L2.1: Lightweight mtime-cached statManuscripts call (never reads full body unless bridge needs mtime update)
  useEffect(() => {
    if (l2Targets.paths.length === 0) {
      setManuscriptStats({});
      setStatsLoading(false);
      return;
    }
    let active = true;
    setStatsLoading(true);
    const run = async () => {
      try {
        const bridge = getManuscriptBridge();
        const result = await bridge.statManuscripts(l2Targets.paths);
        if (active) {
          setManuscriptStats(result ?? {});
        }
      } catch {
        if (active) {
          setManuscriptStats({});
        }
      } finally {
        if (active) {
          setStatsLoading(false);
        }
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [l2Targets.pathsKey]);

  // L2.2: Optional read-only single-chapter mini-Git snapshot summary (gracefully degrades on error)
  useEffect(() => {
    if (l2Targets.gitIds.length === 0) {
      setGitBriefs({});
      return;
    }
    let active = true;
    const run = async () => {
      try {
        const git = getManuscriptGit();
        const resolvedTitle = bookTitle?.trim() || '';
        const entries = await Promise.all(
          l2Targets.gitIds.map(async (gitId): Promise<[string, ChapterGitBrief] | null> => {
            try {
              const repoDir = resolveChapterGitRepoDir(projectPath, resolvedTitle, gitId);
              const snap = await git.getRepoSnapshot(repoDir, '');
              if (!snap.initialized) {
                return [gitId, { initialized: false, branchCount: 0, commitCount: 0 }];
              }
              const latest = snap.commits[0];
              return [
                gitId,
                {
                  initialized: true,
                  branchCount: snap.branches.length,
                  commitCount: snap.commits.length,
                  latestMessage: latest?.message,
                  latestDate: latest?.date,
                  latestShortHash: latest?.shortHash,
                },
              ];
            } catch {
              return null;
            }
          })
        );
        if (!active) return;
        const next: Record<string, ChapterGitBrief> = {};
        for (const entry of entries) {
          if (entry) next[entry[0]] = entry[1];
        }
        setGitBriefs(next);
      } catch {
        if (active) setGitBriefs({});
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [l2Targets.gitIdsKey, projectPath, bookTitle]);

  // L3: On-demand deep manuscript body diff loader
  const loadChapterBodyDiff = useCallback(
    async (chapterId: string, fromPath: string, toPath: string, cacheKey: string) => {
      const nonce = requestNonceRef.current;
      setBodyDiffMap((prev) => ({
        ...prev,
        [chapterId]: {
          cacheKey,
          loading: true,
          error: null,
          fromWordCount: prev[chapterId]?.fromWordCount ?? 0,
          toWordCount: prev[chapterId]?.toWordCount ?? 0,
          addedParagraphs: 0,
          removedParagraphs: 0,
          modifiedParagraphs: 0,
          result: null,
        },
      }));

      try {
        const bridge = getManuscriptBridge();
        const [fromSnap, toSnap] = await Promise.all([
          bridge.readManuscript(fromPath),
          bridge.readManuscript(toPath),
        ]);
        if (requestNonceRef.current !== nonce) return;

        if (!fromSnap.exists || !toSnap.exists) {
          const missingList = [
            !fromSnap.exists ? fromPath : null,
            !toSnap.exists ? toPath : null,
          ].filter(Boolean);
          setBodyDiffMap((prev) => ({
            ...prev,
            [chapterId]: {
              cacheKey,
              loading: false,
              error: tr(
                `正文文件不存在：${missingList.join('、')}`,
                `Manuscript file not found: ${missingList.join(', ')}`
              ),
              fromWordCount: 0,
              toWordCount: 0,
              addedParagraphs: 0,
              removedParagraphs: 0,
              modifiedParagraphs: 0,
              result: null,
            },
          }));
          return;
        }

        const fromBody = splitFrontmatter(fromSnap.content).body;
        const toBody = splitFrontmatter(toSnap.content).body;
        const result = computeParagraphAwareTextDiff(fromBody, toBody);
        const fromWordCount = countManuscriptWords(fromBody);
        const toWordCount = countManuscriptWords(toBody);

        let addedParagraphs = 0;
        let removedParagraphs = 0;
        let modifiedParagraphs = 0;
        for (const block of result.blocks) {
          if (block.kind === 'added') addedParagraphs += 1;
          else if (block.kind === 'removed') removedParagraphs += 1;
          else if (block.kind === 'modified') modifiedParagraphs += 1;
        }

        setBodyDiffMap((prev) => ({
          ...prev,
          [chapterId]: {
            cacheKey,
            loading: false,
            error: null,
            fromWordCount,
            toWordCount,
            addedParagraphs,
            removedParagraphs,
            modifiedParagraphs,
            result,
          },
        }));
      } catch (err) {
        if (requestNonceRef.current !== nonce) return;
        const msg = err instanceof Error ? err.message : String(err);
        setBodyDiffMap((prev) => ({
          ...prev,
          [chapterId]: {
            cacheKey,
            loading: false,
            error: msg || tr('读取正文内容失败', 'Failed to read manuscript content'),
            fromWordCount: 0,
            toWordCount: 0,
            addedParagraphs: 0,
            removedParagraphs: 0,
            modifiedParagraphs: 0,
            result: null,
          },
        }));
      }
    },
    [tr]
  );

  const handleToggleBodyDiff = useCallback(
    (chapterId: string, meta: ChapterManuscriptDiffMeta) => {
      if (!meta.fromPath || !meta.toPath) return;
      const isCurrentlyOpen = Boolean(expandedDiffIds[chapterId]);
      if (isCurrentlyOpen) {
        setExpandedDiffIds((prev) => ({ ...prev, [chapterId]: false }));
        return;
      }

      setExpandedDiffIds((prev) => ({ ...prev, [chapterId]: true }));
      const fromStat = manuscriptStats[meta.fromPath];
      const toStat = manuscriptStats[meta.toPath];
      const cacheKey = `${meta.fromPath}\0${meta.toPath}\0${fromStat?.mtime ?? 0}\0${toStat?.mtime ?? 0}`;
      const existing = bodyDiffMap[chapterId];
      if (existing && existing.cacheKey === cacheKey && existing.result && !existing.error) {
        return;
      }
      void loadChapterBodyDiff(chapterId, meta.fromPath, meta.toPath, cacheKey);
    },
    [expandedDiffIds, manuscriptStats, bodyDiffMap, loadChapterBodyDiff]
  );

  if (!diff) {
    return (
      <div
        key="tab-diff-loading"
        className="paper-surface rounded-xl p-10 text-center flex flex-col items-center justify-center gap-2"
      >
        <Loader2 className="w-5 h-5 animate-spin" style={{ color: 'var(--accent-indigo)' }} />
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          {tr('正在加载分支对比数据…', 'Loading branch diff…')}
        </p>
      </div>
    );
  }

  const sceneChangesCount =
    diff.plotCards.added.length + diff.plotCards.removed.length + diff.plotCards.modified.length;
  const charRelChangesCount =
    diff.characters.modified.length +
    diff.characters.added.length +
    diff.characters.removed.length +
    diff.relations.modified.length +
    diff.relations.added.length +
    diff.relations.removed.length;
  const worldChangesCount =
    diff.worldEntries.added.length +
    diff.worldEntries.removed.length +
    diff.worldEntries.modified.length;
  const chapterChangesCount =
    diff.chapters.added.length + diff.chapters.removed.length + diff.chapters.modified.length;
  const foreshadowChangesCount =
    diff.foreshadowings.added.length +
    diff.foreshadowings.removed.length +
    diff.foreshadowings.modified.length;

  const formatWordCountLabel = (count: number) =>
    locale === 'en' ? `${count.toLocaleString()} words` : `${count.toLocaleString()} 字`;

  const formatWordDelta = (delta: number) => {
    const sign = delta > 0 ? '+' : '';
    return locale === 'en'
      ? `${sign}${delta.toLocaleString()} words`
      : `${sign}${delta.toLocaleString()} 字`;
  };

  const renderGitBriefTag = (gitId: string | undefined) => {
    if (!gitId) return null;
    const brief = gitBriefs[gitId];
    if (!brief || !brief.initialized || brief.commitCount === 0) return null;
    const latestMsg = truncateBrief(brief.latestMessage, 20);
    const latestTime = formatShortDate(brief.latestDate, locale);
    return (
      <div
        className="mt-1 flex items-center gap-1.5 flex-wrap text-[10.5px]"
        style={{ color: 'var(--text-faint)' }}
      >
        <GitBranch className="w-3 h-3 shrink-0" />
        <span>
          {tr(
            `${brief.branchCount} 分支 · ${brief.commitCount} 提交`,
            `${brief.branchCount} branch(es) · ${brief.commitCount} commit(s)`
          )}
        </span>
        {latestMsg && (
          <span className="truncate max-w-[200px]" title={brief.latestMessage}>
            {tr(`· 最新「${latestMsg}」`, `· Latest "${latestMsg}"`)}
          </span>
        )}
        {latestTime && <span className="font-mono-code">{latestTime}</span>}
      </div>
    );
  };

  const renderDiffBlockRow = (
    block: ParagraphDiffBlock,
    viewMode: BodyDiffViewMode
  ) => {
    if (viewMode === 'unified') {
      if (block.kind === 'equal') {
        return (
          <div
            key={block.id}
            className="px-3.5 py-1 text-[13px] leading-[1.8] font-serif-editorial whitespace-pre-wrap break-words select-text"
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
          : 'var(--accent-amber)';
      const bgStyle = isRemoved
        ? 'color-mix(in srgb, var(--accent-indigo) 6%, var(--bg-surface))'
        : isAdded
          ? 'color-mix(in srgb, var(--accent-vermilion) 6%, var(--bg-surface))'
          : 'var(--bg-surface)';

      return (
        <div
          key={block.id}
          className="rounded-lg px-3.5 py-2.5 space-y-1.5"
          style={{
            background: bgStyle,
            border: '1px solid var(--border-ink)',
            borderLeft: `3px solid ${borderColor}`,
          }}
        >
          <div>
            <span
              className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-medium"
              style={{
                background: isRemoved
                  ? 'var(--accent-indigo-soft)'
                  : isAdded
                    ? 'var(--accent-vermilion-soft)'
                    : 'var(--accent-amber-soft)',
                color: isRemoved
                  ? 'var(--accent-indigo)'
                  : isAdded
                    ? 'var(--accent-vermilion)'
                    : 'var(--accent-amber)',
              }}
            >
              {isRemoved
                ? tr(`仅 ${baseRef}（已删）`, `Removed (${baseRef})`)
                : isAdded
                  ? tr(`${compareRef} 新增`, `Added (${compareRef})`)
                  : tr('段落修订', 'Modified')}
            </span>
          </div>
          <div
            className="text-[13px] leading-[1.8] font-serif-editorial whitespace-pre-wrap break-words select-text"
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
    const isChanged = block.kind !== 'equal';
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

    return (
      <div
        key={block.id}
        className={`grid grid-cols-1 md:grid-cols-2 gap-2.5 ${isChanged ? 'my-1' : ''}`}
      >
        <div
          className={`rounded-lg px-3.5 ${isChanged ? 'py-2.5' : 'py-1'} min-w-0`}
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
          <div
            className="text-[13px] leading-[1.8] font-serif-editorial whitespace-pre-wrap break-words select-text"
            style={{ color: 'var(--text-ink)' }}
          >
            {block.kind === 'added' ? (
              <span className="text-[11.5px] italic select-none" style={{ color: 'var(--text-faint)' }}>
                {tr(`（${baseRef} 无此段）`, `(Not in ${baseRef})`)}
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

        <div
          className={`rounded-lg px-3.5 ${isChanged ? 'py-2.5' : 'py-1'} min-w-0`}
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
          <div
            className="text-[13px] leading-[1.8] font-serif-editorial whitespace-pre-wrap break-words select-text"
            style={{ color: 'var(--text-ink)' }}
          >
            {block.kind === 'removed' ? (
              <span className="text-[11.5px] italic select-none" style={{ color: 'var(--text-faint)' }}>
                {tr(`（${compareRef} 已删此段）`, `(Removed in ${compareRef})`)}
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

  const renderChapterBodyDiffPanel = (
    chapterId: string,
    meta: ChapterManuscriptDiffMeta
  ) => {
    if (!expandedDiffIds[chapterId] || !meta.fromPath || !meta.toPath) return null;
    const loaded = bodyDiffMap[chapterId];
    const viewMode: BodyDiffViewMode = viewModeMap[chapterId] ?? 'unified';
    const onlyChanges = onlyChangesMap[chapterId] ?? true;

    const fromStat = manuscriptStats[meta.fromPath];
    const toStat = manuscriptStats[meta.toPath];
    const cacheKey = `${meta.fromPath}\0${meta.toPath}\0${fromStat?.mtime ?? 0}\0${toStat?.mtime ?? 0}`;

    const netDelta = loaded ? loaded.toWordCount - loaded.fromWordCount : 0;
    const displayItems = loaded?.result
      ? groupDiffBlocks(loaded.result.blocks, onlyChanges)
      : [];

    return (
      <div
        className="mt-2.5 rounded-xl overflow-hidden"
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-strong)',
        }}
      >
        {/* Summary & Controls Toolbar */}
        <div
          className="px-3.5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2"
          style={{
            borderColor: 'var(--border-ink)',
            background: 'var(--bg-subtle)',
          }}
        >
          <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
            <span className="font-semibold inline-flex items-center gap-1" style={{ color: 'var(--text-ink)' }}>
              <FileDiff className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
              {tr('正文段落差异', 'Manuscript paragraph diff')}
            </span>
            {loaded && !loaded.loading && !loaded.error && loaded.result && (
              <>
                <span
                  className="px-1.5 py-0.5 rounded font-mono-code"
                  style={{
                    background: 'var(--accent-vermilion-soft)',
                    color: 'var(--accent-vermilion)',
                  }}
                >
                  {tr(`新增 ${loaded.addedParagraphs} 段`, `+${loaded.addedParagraphs} para`)}
                </span>
                <span
                  className="px-1.5 py-0.5 rounded font-mono-code"
                  style={{
                    background: 'var(--accent-indigo-soft)',
                    color: 'var(--accent-indigo)',
                  }}
                >
                  {tr(`删除 ${loaded.removedParagraphs} 段`, `-${loaded.removedParagraphs} para`)}
                </span>
                <span
                  className="px-1.5 py-0.5 rounded font-mono-code"
                  style={{
                    background: 'var(--accent-amber-soft)',
                    color: 'var(--accent-amber)',
                  }}
                >
                  {tr(`修改 ${loaded.modifiedParagraphs} 段`, `~${loaded.modifiedParagraphs} para`)}
                </span>
                <span
                  className="px-1.5 py-0.5 rounded font-mono-code font-medium"
                  style={{
                    background:
                      netDelta > 0
                        ? 'var(--accent-sage-soft)'
                        : netDelta < 0
                          ? 'var(--accent-vermilion-soft)'
                          : 'var(--bg-canvas)',
                    color:
                      netDelta > 0
                        ? 'var(--accent-sage)'
                        : netDelta < 0
                          ? 'var(--accent-vermilion)'
                          : 'var(--text-muted)',
                  }}
                >
                  {tr(
                    `净变化 ${formatWordDelta(netDelta)}（${loaded.fromWordCount.toLocaleString()} → ${loaded.toWordCount.toLocaleString()}）`,
                    `Net ${formatWordDelta(netDelta)} (${loaded.fromWordCount.toLocaleString()} → ${loaded.toWordCount.toLocaleString()})`
                  )}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {/* Inline / Side-by-side switcher */}
            <div
              className="flex rounded-lg p-0.5 text-[11px]"
              style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
            >
              <button
                type="button"
                onClick={() =>
                  setViewModeMap((prev) => ({ ...prev, [chapterId]: 'unified' }))
                }
                className="px-2 py-0.5 rounded-md inline-flex items-center gap-1 cursor-pointer transition"
                style={{
                  background: viewMode === 'unified' ? 'var(--bg-elevated)' : 'transparent',
                  color: viewMode === 'unified' ? 'var(--text-ink)' : 'var(--text-muted)',
                  boxShadow: viewMode === 'unified' ? 'var(--shadow-card)' : 'none',
                }}
              >
                <Rows3 className="w-3 h-3" />
                {tr('行内视图', 'Inline')}
              </button>
              <button
                type="button"
                onClick={() =>
                  setViewModeMap((prev) => ({ ...prev, [chapterId]: 'side-by-side' }))
                }
                className="px-2 py-0.5 rounded-md inline-flex items-center gap-1 cursor-pointer transition"
                style={{
                  background: viewMode === 'side-by-side' ? 'var(--bg-elevated)' : 'transparent',
                  color: viewMode === 'side-by-side' ? 'var(--text-ink)' : 'var(--text-muted)',
                  boxShadow: viewMode === 'side-by-side' ? 'var(--shadow-card)' : 'none',
                }}
              >
                <Columns2 className="w-3 h-3" />
                {tr('并排视图', 'Side by side')}
              </button>
            </div>

            {/* Only changes / Show all toggle */}
            <button
              type="button"
              onClick={() =>
                setOnlyChangesMap((prev) => ({ ...prev, [chapterId]: !onlyChanges }))
              }
              className="px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition"
              style={{
                background: onlyChanges ? 'var(--accent-indigo-soft)' : 'var(--bg-canvas)',
                color: onlyChanges ? 'var(--accent-indigo)' : 'var(--text-muted)',
                border: '1px solid var(--border-ink)',
              }}
            >
              {onlyChanges
                ? tr('仅看差异段落', 'Changes only')
                : tr('展示全部段落', 'Show all')}
            </button>

            {/* Collapse */}
            <button
              type="button"
              onClick={() =>
                setExpandedDiffIds((prev) => ({ ...prev, [chapterId]: false }))
              }
              className="px-2 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-0.5 cursor-pointer hover:bg-[var(--bg-hover)] transition"
              style={{
                background: 'var(--bg-canvas)',
                color: 'var(--text-muted)',
                border: '1px solid var(--border-ink)',
              }}
            >
              <ChevronUp className="w-3.5 h-3.5" />
              {tr('收起', 'Collapse')}
            </button>
          </div>
        </div>

        {/* Body Area */}
        <div className="p-3.5 max-h-[540px] overflow-y-auto space-y-1.5">
          {!loaded || loaded.loading ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
              <Loader2 className="w-4 h-4 animate-spin" style={{ color: 'var(--accent-indigo)' }} />
              {tr('正在读取两份正文并计算段落差异…', 'Reading manuscripts and computing paragraph diff…')}
            </div>
          ) : loaded.error ? (
            <div
              className="p-3.5 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs"
              style={{
                background: 'var(--accent-vermilion-soft)',
                color: 'var(--accent-vermilion)',
              }}
            >
              <span className="inline-flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {loaded.error}
              </span>
              <button
                type="button"
                onClick={() => {
                  void loadChapterBodyDiff(chapterId, meta.fromPath!, meta.toPath!, cacheKey);
                }}
                className="px-2.5 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                style={{ background: 'var(--bg-surface)', color: 'var(--text-ink)' }}
              >
                <RefreshCw className="w-3 h-3" />
                {tr('重试', 'Retry')}
              </button>
            </div>
          ) : loaded.result?.identical ? (
            <div
              className="py-6 text-center text-xs space-y-1"
              style={{ color: 'var(--text-muted)' }}
            >
              <CheckCircle2 className="w-5 h-5 mx-auto" style={{ color: 'var(--accent-sage)' }} />
              <div className="font-medium" style={{ color: 'var(--text-ink)' }}>
                {tr('两份独立正文文件的正文内容完全一致', 'Both manuscript files have identical body text')}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                {tr(
                  '（已自动忽略文件头 YAML Frontmatter 元数据差异）',
                  '(YAML frontmatter metadata differences are excluded)'
                )}
              </div>
            </div>
          ) : (
            <>
              {viewMode === 'side-by-side' && (
                <div className="hidden md:grid grid-cols-2 gap-2.5 pb-1.5 text-[11px] font-semibold">
                  <div
                    className="px-3 py-1 rounded-md truncate"
                    style={{
                      background: 'var(--accent-indigo-soft)',
                      color: 'var(--accent-indigo)',
                    }}
                  >
                    {tr(`${baseRef} · ${meta.fromPath}`, `${baseRef} · ${meta.fromPath}`)}
                  </div>
                  <div
                    className="px-3 py-1 rounded-md truncate"
                    style={{
                      background: 'var(--accent-vermilion-soft)',
                      color: 'var(--accent-vermilion)',
                    }}
                  >
                    {tr(`${compareRef} · ${meta.toPath}`, `${compareRef} · ${meta.toPath}`)}
                  </div>
                </div>
              )}

              {displayItems.map((item) => {
                if (item.type === 'block') {
                  return renderDiffBlockRow(item.block, viewMode);
                }
                const runKey = `${chapterId}:${item.id}`;
                const runExpanded = Boolean(expandedEqualRuns[runKey]);
                if (runExpanded) {
                  return (
                    <div key={item.id} className="space-y-1">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedEqualRuns((prev) => ({ ...prev, [runKey]: false }))
                        }
                        className="w-full py-1 px-2.5 rounded-md text-[11px] flex items-center justify-center gap-1 cursor-pointer hover:bg-[var(--bg-hover)] transition"
                        style={{
                          background: 'var(--bg-subtle)',
                          color: 'var(--text-faint)',
                        }}
                      >
                        <ChevronDown className="w-3 h-3" />
                        {tr(
                          `折叠 ${item.paragraphCount} 段未改动正文`,
                          `Collapse ${item.paragraphCount} unchanged paragraph(s)`
                        )}
                      </button>
                      {item.blocks.map((b) => renderDiffBlockRow(b, viewMode))}
                    </div>
                  );
                }
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      setExpandedEqualRuns((prev) => ({ ...prev, [runKey]: true }))
                    }
                    className="w-full py-1.5 px-3 rounded-lg text-[11px] flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[var(--bg-hover)] transition border border-dashed"
                    style={{
                      background: 'var(--bg-canvas)',
                      borderColor: 'var(--border-ink)',
                      color: 'var(--text-faint)',
                    }}
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                    {tr(
                      `已折叠 ${item.paragraphCount} 段未改动正文 · 点击展开`,
                      `${item.paragraphCount} unchanged paragraph(s) hidden · Click to expand`
                    )}
                  </button>
                );
              })}
            </>
          )}
        </div>
      </div>
    );
  };

  const renderChapterManuscriptStatusBar = (
    chapterId: string,
    meta: ChapterManuscriptDiffMeta | undefined
  ) => {
    if (!meta || meta.relation === 'unbound') return null;

    if (meta.relation === 'shared') {
      return (
        <div
          className="px-3 py-2 rounded-lg flex flex-wrap items-center justify-between gap-2 text-[11.5px]"
          style={{
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-ink)',
            color: 'var(--text-muted)',
          }}
        >
          <span className="inline-flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
            <span>
              {tr(
                '两分支共用同一正文文件（可在写作台查看单章版本库）',
                'Both branches share the same manuscript file (view single-chapter version history in Writing view)'
              )}
            </span>
          </span>
          {meta.toPath && (
            <span
              className="font-mono-code text-[10.5px] truncate max-w-[260px]"
              style={{ color: 'var(--text-faint)' }}
              title={meta.toPath}
            >
              {meta.toPath}
            </span>
          )}
        </div>
      );
    }

    if (meta.relation === 'diverged') {
      const fromStat = meta.fromPath ? manuscriptStats[meta.fromPath] : undefined;
      const toStat = meta.toPath ? manuscriptStats[meta.toPath] : undefined;
      const bothExist = Boolean(fromStat?.exists && toStat?.exists);
      const wordDelta =
        bothExist && fromStat && toStat ? toStat.wordCount - fromStat.wordCount : null;
      const isExpanded = Boolean(expandedDiffIds[chapterId]);

      return (
        <div className="space-y-0">
          <div
            className="p-3 rounded-lg space-y-2 text-xs"
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-strong)',
              borderLeft: '3px solid var(--accent-amber)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold"
                  style={{
                    background: 'var(--accent-amber-soft)',
                    color: 'var(--accent-amber)',
                  }}
                >
                  <GitFork className="w-3 h-3" />
                  {tr('已分叉独立稿', 'Diverged manuscript')}
                </span>

                {statsLoading && !fromStat && !toStat ? (
                  <span
                    className="inline-flex items-center gap-1 text-[11px]"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    <Loader2 className="w-3 h-3 animate-spin" />
                    {tr('读取字数中…', 'Checking word counts…')}
                  </span>
                ) : bothExist && fromStat && toStat && wordDelta !== null ? (
                  <span className="font-mono-code text-[11.5px] flex items-center gap-1.5 flex-wrap">
                    <span style={{ color: 'var(--text-ink)' }}>
                      {fromStat.wordCount.toLocaleString()} → {toStat.wordCount.toLocaleString()}
                      {locale === 'en' ? ' words' : ' 字'}
                    </span>
                    <span
                      className="px-1.5 py-0.5 rounded text-[10.5px] font-semibold"
                      style={{
                        background:
                          wordDelta > 0
                            ? 'var(--accent-sage-soft)'
                            : wordDelta < 0
                              ? 'var(--accent-vermilion-soft)'
                              : 'var(--bg-subtle)',
                        color:
                          wordDelta > 0
                            ? 'var(--accent-sage)'
                            : wordDelta < 0
                              ? 'var(--accent-vermilion)'
                              : 'var(--text-muted)',
                      }}
                    >
                      {wordDelta > 0
                        ? `+${wordDelta.toLocaleString()}`
                        : wordDelta.toLocaleString()}
                    </span>
                  </span>
                ) : (
                  <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                    {tr('部分正文文件尚未创建或已移动', 'One or both manuscript files not found on disk')}
                  </span>
                )}
              </div>

              {bothExist && (
                <button
                  type="button"
                  onClick={() => handleToggleBodyDiff(chapterId, meta)}
                  className="px-2.5 py-1 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-90 shrink-0"
                  style={{
                    background: isExpanded ? 'var(--accent-indigo)' : 'var(--accent-indigo-soft)',
                    color: isExpanded ? '#fff' : 'var(--accent-indigo)',
                  }}
                >
                  {isExpanded ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      {tr('收起正文对比', 'Hide manuscript diff')}
                    </>
                  ) : (
                    <>
                      <FileDiff className="w-3.5 h-3.5" />
                      {tr('对比正文内容', 'Compare manuscript')}
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
              <div
                className="p-2 rounded-md min-w-0"
                style={{ background: 'var(--accent-indigo-soft)' }}
              >
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <span className="font-semibold truncate" style={{ color: 'var(--accent-indigo)' }}>
                    {baseRef}
                  </span>
                  <span className="font-mono-code shrink-0" style={{ color: 'var(--text-muted)' }}>
                    {fromStat
                      ? fromStat.exists
                        ? formatWordCountLabel(fromStat.wordCount)
                        : tr('文件不存在', 'Missing')
                      : '—'}
                  </span>
                </div>
                <div
                  className="font-mono-code text-[10.5px] break-all"
                  style={{ color: 'var(--text-ink)' }}
                >
                  {meta.fromPath}
                </div>
                {renderGitBriefTag(meta.fromGitId)}
              </div>

              <div
                className="p-2 rounded-md min-w-0"
                style={{ background: 'var(--accent-vermilion-soft)' }}
              >
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <span
                    className="font-semibold truncate"
                    style={{ color: 'var(--accent-vermilion)' }}
                  >
                    {compareRef}
                  </span>
                  <span className="font-mono-code shrink-0" style={{ color: 'var(--text-muted)' }}>
                    {toStat
                      ? toStat.exists
                        ? formatWordCountLabel(toStat.wordCount)
                        : tr('文件不存在', 'Missing')
                      : '—'}
                  </span>
                </div>
                <div
                  className="font-mono-code text-[10.5px] break-all"
                  style={{ color: 'var(--text-ink)' }}
                >
                  {meta.toPath}
                </div>
                {renderGitBriefTag(meta.toGitId)}
              </div>
            </div>
          </div>

          {renderChapterBodyDiffPanel(chapterId, meta)}
        </div>
      );
    }

    // added-only or removed-only
    const isAddedOnly = meta.relation === 'added-only';
    const singlePath = isAddedOnly ? meta.toPath : meta.fromPath;
    const singleGitId = isAddedOnly ? meta.toGitId : meta.fromGitId;
    const singleStat = singlePath ? manuscriptStats[singlePath] : undefined;

    return (
      <div
        className="mt-2 px-3 py-2 rounded-lg text-[11px] space-y-1"
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-ink)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <FileText
              className="w-3.5 h-3.5 shrink-0"
              style={{
                color: isAddedOnly ? 'var(--accent-vermilion)' : 'var(--accent-indigo)',
              }}
            />
            <span
              className="font-semibold shrink-0"
              style={{
                color: isAddedOnly ? 'var(--accent-vermilion)' : 'var(--accent-indigo)',
              }}
            >
              {isAddedOnly
                ? tr(`仅「${compareRef}」绑定正文`, `Manuscript in "${compareRef}"`)
                : tr(`仅「${baseRef}」绑定正文`, `Manuscript in "${baseRef}"`)}
            </span>
            <span
              className="font-mono-code text-[10.5px] truncate max-w-[260px]"
              style={{ color: 'var(--text-ink)' }}
              title={singlePath}
            >
              {singlePath}
            </span>
          </span>
          <span className="font-mono-code shrink-0" style={{ color: 'var(--text-muted)' }}>
            {statsLoading && !singleStat
              ? tr('统计中…', 'Checking…')
              : singleStat
                ? singleStat.exists
                  ? formatWordCountLabel(singleStat.wordCount)
                  : tr('文件不存在', 'Missing')
                : '—'}
          </span>
        </div>
        {renderGitBriefTag(singleGitId)}
      </div>
    );
  };

  const isMonoField = (field: string) =>
    field === 'linkedNotePath' || field === 'manuscriptGitId';

  return (
    <div key="tab-diff" className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-6 min-w-0 paper-surface rounded-xl p-4 flex flex-col justify-between">
          <div>
            <div className="text-xs font-semibold flex items-center justify-between gap-2">
              <span>{tr('差异总览', 'Diff overview')}</span>
              <span className="font-mono-code" style={{ color: 'var(--accent-indigo)' }}>
                {tr(`共 ${diff.totalChanges} 处结构分歧`, `${diff.totalChanges} changes`)}
              </span>
            </div>
            <p className="text-[11.5px] mt-1" style={{ color: 'var(--text-muted)' }}>
              {tr('展示从 ', 'Showing all scene, chapter, character, world, and foreshadowing differences from ')}
              <span className="font-mono-code font-semibold">{baseRef}</span>
              {tr(' 演变为 ', ' to ')}
              <span className="font-mono-code font-semibold">{compareRef}</span>
              {tr(' 的全部场景、章节、人物、世界观与伏笔差异', '')}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-4">
            <div className="p-2.5 rounded-lg text-center" style={{ background: 'var(--bg-canvas)' }}>
              <div className="text-lg font-mono-code font-bold" style={{ color: 'var(--accent-indigo)' }}>
                {sceneChangesCount}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {tr('场景变动', 'Scenes')}
              </div>
            </div>
            <div className="p-2.5 rounded-lg text-center" style={{ background: 'var(--bg-canvas)' }}>
              <div className="text-lg font-mono-code font-bold" style={{ color: 'var(--accent-amber)' }}>
                {chapterChangesCount}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {tr('章节变动', 'Chapters')}
              </div>
            </div>
            <div className="p-2.5 rounded-lg text-center" style={{ background: 'var(--bg-canvas)' }}>
              <div className="text-lg font-mono-code font-bold" style={{ color: 'var(--accent-vermilion)' }}>
                {charRelChangesCount}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {tr('人物关系', 'Cast')}
              </div>
            </div>
            <div className="p-2.5 rounded-lg text-center" style={{ background: 'var(--bg-canvas)' }}>
              <div className="text-lg font-mono-code font-bold" style={{ color: 'var(--accent-sage)' }}>
                {worldChangesCount}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {tr('世界观', 'World')}
              </div>
            </div>
            <div className="p-2.5 rounded-lg text-center col-span-2 sm:col-span-1" style={{ background: 'var(--bg-canvas)' }}>
              <div className="text-lg font-mono-code font-bold" style={{ color: 'var(--text-ink)' }}>
                {foreshadowChangesCount}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {tr('伏笔坑位', 'Threads')}
              </div>
            </div>
          </div>
        </div>

        {/* Side-by-side Author's Notes quick preview */}
        <div className="xl:col-span-6 min-w-0 paper-surface rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold flex items-center gap-1.5">
              <Feather className="w-3.5 h-3.5" style={{ color: 'var(--accent-vermilion)' }} />
              {tr('双线备注速览', 'Branch notes preview')}
            </span>
            <button
              onClick={onOpenNotesTab}
              className="text-[11px] font-medium hover:underline cursor-pointer"
              style={{ color: 'var(--accent-indigo)' }}
            >
              {tr('展开编辑 →', 'Edit notes →')}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg space-y-1" style={{ background: 'var(--accent-indigo-soft)' }}>
              <div className="font-mono-code text-[11px] font-semibold" style={{ color: 'var(--accent-indigo)' }}>
                {baseRef}
              </div>
              <p className="line-clamp-4 leading-relaxed font-serif-editorial" style={{ color: 'var(--text-ink)' }}>
                {evalBase.authorNote ||
                  tr(
                    '暂无备注，可点击右上角记录你对这一版的想法…',
                    'No notes yet. Click Notes in the top right to record your thoughts…'
                  )}
              </p>
            </div>

            <div className="p-3 rounded-lg space-y-1" style={{ background: 'var(--accent-vermilion-soft)' }}>
              <div className="font-mono-code text-[11px] font-semibold" style={{ color: 'var(--accent-vermilion)' }}>
                {compareRef}
              </div>
              <p className="line-clamp-4 leading-relaxed font-serif-editorial" style={{ color: 'var(--text-ink)' }}>
                {evalCompare.authorNote ||
                  tr(
                    '暂无备注，可点击右上角记录你对这一版的想法…',
                    'No notes yet. Click Notes in the top right to record your thoughts…'
                  )}
              </p>
            </div>
          </div>
        </div>
      </div>

      {diff.totalChanges === 0 ? (
        <div className="paper-surface rounded-xl p-10 text-center">
          <CheckCircle2 className="w-8 h-8 mx-auto mb-2" style={{ color: 'var(--accent-sage)' }} />
          <p className="font-serif-editorial font-semibold">
            {tr('两条剧情线内容完全一致', 'Both story branches are identical')}
          </p>
          <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
            {tr(
              '请选择两个不同的分支进行对比，或在当前分支修改大纲后再回来查看差异',
              'Select two different branches to compare, or edit the current outline and check back.'
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* 1. Plot Cards Diff */}
          {sceneChangesCount > 0 && (
            <section className="paper-surface rounded-xl p-5 space-y-3">
              <h3 className="font-serif-editorial font-semibold text-sm flex items-center justify-between">
                <span>{tr('一、场景走向差异', '1. Scene differences')}</span>
                <span className="text-xs font-mono-code" style={{ color: 'var(--text-muted)' }}>
                  +{diff.plotCards.added.length} / -{diff.plotCards.removed.length} / ~
                  {diff.plotCards.modified.length}
                </span>
              </h3>

              {(diff.plotCards.removed.length > 0 || diff.plotCards.added.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                  <div className="space-y-3 min-w-0">
                    {diff.plotCards.removed.length > 0 ? (
                      diff.plotCards.removed.map((card) => (
                        <div
                          key={`rem-${card.id}`}
                          className="p-3.5 rounded-lg space-y-1"
                          style={{
                            background: 'var(--accent-indigo-soft)',
                            border: '1px solid var(--accent-indigo)',
                          }}
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span
                              className="inline-flex items-center gap-1 font-semibold"
                              style={{ color: 'var(--accent-indigo)' }}
                            >
                              <MinusCircle className="w-3.5 h-3.5" />
                              {tr(`仅存在于「${baseRef}」`, `Only in "${baseRef}"`)}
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
                      ))
                    ) : (
                      <div
                        className="p-3.5 rounded-lg text-xs text-center border border-dashed"
                        style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                      >
                        {tr(`「${baseRef}」无独有场景`, `No exclusive scenes in "${baseRef}"`)}
                      </div>
                    )}
                  </div>

                  <div className="space-y-3 min-w-0">
                    {diff.plotCards.added.length > 0 ? (
                      diff.plotCards.added.map((card) => (
                        <div
                          key={`add-${card.id}`}
                          className="p-3.5 rounded-lg space-y-1"
                          style={{
                            background: 'var(--accent-vermilion-soft)',
                            border: '1px solid var(--accent-vermilion)',
                          }}
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span
                              className="inline-flex items-center gap-1 font-semibold"
                              style={{ color: 'var(--accent-vermilion)' }}
                            >
                              <PlusCircle className="w-3.5 h-3.5" />
                              {tr(`仅存在于「${compareRef}」`, `Only in "${compareRef}"`)}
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
                      ))
                    ) : (
                      <div
                        className="p-3.5 rounded-lg text-xs text-center border border-dashed"
                        style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                      >
                        {tr(`「${compareRef}」无新增场景`, `No added scenes in "${compareRef}"`)}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {diff.plotCards.modified.map((mod) => (
                <div
                  key={`mod-${mod.id}`}
                  className="p-3.5 rounded-lg space-y-2"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                >
                  <div className="font-serif-editorial font-semibold text-sm">
                    {tr(`改动场景：${mod.after.title}`, `Modified scene: ${mod.after.title}`)}
                  </div>
                  <div className="space-y-1.5 text-xs">
                    {mod.changes.map((ch) => (
                      <div key={ch.field} className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <div className="p-2 rounded" style={{ background: 'var(--accent-indigo-soft)' }}>
                          <span
                            className="font-semibold text-[10.5px] block mb-0.5"
                            style={{ color: 'var(--accent-indigo)' }}
                          >
                            {tr(`${ch.label}（${baseRef}）`, `${ch.label} (${baseRef})`)}
                          </span>
                          {ch.before}
                        </div>
                        <div className="p-2 rounded" style={{ background: 'var(--accent-vermilion-soft)' }}>
                          <span
                            className="font-semibold text-[10.5px] block mb-0.5"
                            style={{ color: 'var(--accent-vermilion)' }}
                          >
                            {tr(`${ch.label}（${compareRef}）`, `${ch.label} (${compareRef})`)}
                          </span>
                          {ch.after}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* 2. Characters & Relations Diff */}
          {charRelChangesCount > 0 && (
            <section className="paper-surface rounded-xl p-5 space-y-3">
              <h3 className="font-serif-editorial font-semibold text-sm">
                {tr('二、角色命运结局与关系分歧', '2. Characters & relation differences')}
              </h3>
              <div className="space-y-3">
                {(diff.characters.added.length > 0 || diff.characters.removed.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                    <div className="space-y-3 min-w-0">
                      {diff.characters.removed.length > 0 ? (
                        diff.characters.removed.map((c) => (
                          <div
                            key={`char-rem-${c.id}`}
                            className="p-3.5 rounded-lg"
                            style={{
                              background: 'var(--accent-indigo-soft)',
                              border: '1px solid var(--accent-indigo)',
                            }}
                          >
                            <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-indigo)' }}>
                              {tr(`- 仅「${baseRef}」保留角色`, `- Only in "${baseRef}"`)}
                            </div>
                            <div className="font-serif-editorial font-semibold text-sm mt-1">{c.name}</div>
                            {c.summary && (
                              <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                                {c.summary}
                              </p>
                            )}
                          </div>
                        ))
                      ) : (
                        <div
                          className="p-3.5 rounded-lg text-xs text-center border border-dashed"
                          style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                        >
                          {tr(`「${baseRef}」无独有角色`, `No exclusive characters in "${baseRef}"`)}
                        </div>
                      )}
                    </div>
                    <div className="space-y-3 min-w-0">
                      {diff.characters.added.length > 0 ? (
                        diff.characters.added.map((c) => (
                          <div
                            key={`char-add-${c.id}`}
                            className="p-3.5 rounded-lg"
                            style={{
                              background: 'var(--accent-vermilion-soft)',
                              border: '1px solid var(--accent-vermilion)',
                            }}
                          >
                            <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-vermilion)' }}>
                              {tr(`+ 「${compareRef}」新增角色`, `+ Added in "${compareRef}"`)}
                            </div>
                            <div className="font-serif-editorial font-semibold text-sm mt-1">{c.name}</div>
                            {c.summary && (
                              <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                                {c.summary}
                              </p>
                            )}
                          </div>
                        ))
                      ) : (
                        <div
                          className="p-3.5 rounded-lg text-xs text-center border border-dashed"
                          style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                        >
                          {tr(`「${compareRef}」无新增角色`, `No added characters in "${compareRef}"`)}
                        </div>
                      )}
                    </div>
                  </div>
                )}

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
                      <span className="font-serif-editorial font-semibold text-sm">{mod.after.name}</span>
                    </div>
                    {mod.changes.map((ch) => (
                      <div key={ch.field} className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                        <div className="p-2.5 rounded-lg" style={{ background: 'var(--accent-indigo-soft)' }}>
                          <div
                            className="text-[10.5px] font-semibold mb-0.5"
                            style={{ color: 'var(--accent-indigo)' }}
                          >
                            {ch.label} · {baseRef}
                          </div>
                          <div className="leading-relaxed">{ch.before}</div>
                        </div>
                        <div className="p-2.5 rounded-lg" style={{ background: 'var(--accent-vermilion-soft)' }}>
                          <div
                            className="text-[10.5px] font-semibold mb-0.5"
                            style={{ color: 'var(--accent-vermilion)' }}
                          >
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
                    <div className="font-semibold">{tr('人物关系变动', 'Relation change')}</div>
                    {rm.changes.map((ch) => (
                      <div key={ch.field} className="flex items-center gap-2 flex-wrap">
                        <span style={{ color: 'var(--text-muted)' }}>
                          {ch.label}
                          {tr('：', ': ')}
                        </span>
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
          {worldChangesCount > 0 && (
            <section className="paper-surface rounded-xl p-5 space-y-3">
              <h3 className="font-serif-editorial font-semibold text-sm">
                {tr('三、世界观与设定变动', '3. Worldbuilding differences')}
              </h3>
              {(diff.worldEntries.added.length > 0 || diff.worldEntries.removed.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                  <div className="space-y-3 min-w-0">
                    {diff.worldEntries.removed.length > 0 ? (
                      diff.worldEntries.removed.map((w) => (
                        <div
                          key={`w-rem-${w.id}`}
                          className="p-3.5 rounded-lg"
                          style={{
                            background: 'var(--accent-indigo-soft)',
                            border: '1px solid var(--accent-indigo)',
                          }}
                        >
                          <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-indigo)' }}>
                            {tr(`- 仅「${baseRef}」保留设定`, `- Only in "${baseRef}"`)}
                          </div>
                          <div className="font-serif-editorial font-semibold text-sm mt-1">{w.title}</div>
                          <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                            {w.summary}
                          </p>
                        </div>
                      ))
                    ) : (
                      <div
                        className="p-3.5 rounded-lg text-xs text-center border border-dashed"
                        style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                      >
                        {tr(`「${baseRef}」无独有设定`, `No exclusive entries in "${baseRef}"`)}
                      </div>
                    )}
                  </div>
                  <div className="space-y-3 min-w-0">
                    {diff.worldEntries.added.length > 0 ? (
                      diff.worldEntries.added.map((w) => (
                        <div
                          key={`w-add-${w.id}`}
                          className="p-3.5 rounded-lg"
                          style={{
                            background: 'var(--accent-vermilion-soft)',
                            border: '1px solid var(--accent-vermilion)',
                          }}
                        >
                          <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-vermilion)' }}>
                            {tr(`+ 「${compareRef}」新增设定`, `+ Added in "${compareRef}"`)}
                          </div>
                          <div className="font-serif-editorial font-semibold text-sm mt-1">{w.title}</div>
                          <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                            {w.summary}
                          </p>
                        </div>
                      ))
                    ) : (
                      <div
                        className="p-3.5 rounded-lg text-xs text-center border border-dashed"
                        style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                      >
                        {tr(`「${compareRef}」无新增设定`, `No added entries in "${compareRef}"`)}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {diff.worldEntries.modified.map((mod) => (
                <div
                  key={`wmod-${mod.id}`}
                  className="p-3.5 rounded-lg space-y-2"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                >
                  <div className="font-serif-editorial font-semibold text-sm">{mod.after.title}</div>
                  <div className="space-y-1.5 text-xs">
                    {mod.changes.map((ch) => (
                      <div key={ch.field} className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <div className="p-2 rounded" style={{ background: 'var(--accent-indigo-soft)' }}>
                          <span
                            className="font-semibold text-[10.5px] block mb-0.5"
                            style={{ color: 'var(--accent-indigo)' }}
                          >
                            {tr(`${ch.label}（${baseRef}）`, `${ch.label} (${baseRef})`)}
                          </span>
                          {ch.before}
                        </div>
                        <div className="p-2 rounded" style={{ background: 'var(--accent-vermilion-soft)' }}>
                          <span
                            className="font-semibold text-[10.5px] block mb-0.5"
                            style={{ color: 'var(--accent-vermilion)' }}
                          >
                            {tr(`${ch.label}（${compareRef}）`, `${ch.label} (${compareRef})`)}
                          </span>
                          {ch.after}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* 4. Chapters Diff (L1 Structure + L2 Manuscript Meta + L3 On-Demand Body Diff) */}
          {chapterChangesCount > 0 && (
            <section className="paper-surface rounded-xl p-5 space-y-3">
              <h3 className="font-serif-editorial font-semibold text-sm flex items-center justify-between">
                <span>{tr('四、章节编排与正文变动', '4. Chapter & manuscript differences')}</span>
                <span className="text-xs font-mono-code" style={{ color: 'var(--text-muted)' }}>
                  +{diff.chapters.added.length} / -{diff.chapters.removed.length} / ~
                  {diff.chapters.modified.length}
                </span>
              </h3>

              {(diff.chapters.removed.length > 0 || diff.chapters.added.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                  <div className="space-y-3 min-w-0">
                    {diff.chapters.removed.length > 0 ? (
                      diff.chapters.removed.map((ch) => (
                        <div
                          key={`ch-rem-${ch.id}`}
                          className="p-3.5 rounded-lg"
                          style={{
                            background: 'var(--accent-indigo-soft)',
                            border: '1px solid var(--accent-indigo)',
                          }}
                        >
                          <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-indigo)' }}>
                            {tr(`- 仅「${baseRef}」保留章节`, `- Only in "${baseRef}"`)}
                          </div>
                          <div className="font-serif-editorial font-semibold text-sm mt-1">{ch.title}</div>
                          {renderChapterManuscriptStatusBar(
                            ch.id,
                            diff.chapters.manuscriptMetaById[ch.id]
                          )}
                        </div>
                      ))
                    ) : (
                      <div
                        className="p-3.5 rounded-lg text-xs text-center border border-dashed"
                        style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                      >
                        {tr(`「${baseRef}」无独有章节`, `No exclusive chapters in "${baseRef}"`)}
                      </div>
                    )}
                  </div>
                  <div className="space-y-3 min-w-0">
                    {diff.chapters.added.length > 0 ? (
                      diff.chapters.added.map((ch) => (
                        <div
                          key={`ch-add-${ch.id}`}
                          className="p-3.5 rounded-lg"
                          style={{
                            background: 'var(--accent-vermilion-soft)',
                            border: '1px solid var(--accent-vermilion)',
                          }}
                        >
                          <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-vermilion)' }}>
                            {tr(`+ 「${compareRef}」新增章节`, `+ Added in "${compareRef}"`)}
                          </div>
                          <div className="font-serif-editorial font-semibold text-sm mt-1">{ch.title}</div>
                          {renderChapterManuscriptStatusBar(
                            ch.id,
                            diff.chapters.manuscriptMetaById[ch.id]
                          )}
                        </div>
                      ))
                    ) : (
                      <div
                        className="p-3.5 rounded-lg text-xs text-center border border-dashed"
                        style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                      >
                        {tr(`「${compareRef}」无新增章节`, `No added chapters in "${compareRef}"`)}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {diff.chapters.modified.map((mod) => (
                <div
                  key={`ch-mod-${mod.id}`}
                  className="p-3.5 rounded-lg space-y-2.5"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                >
                  <div className="font-serif-editorial font-semibold text-sm">{mod.after.title}</div>

                  {renderChapterManuscriptStatusBar(mod.id, mod.chapterManuscriptMeta)}

                  <div className="space-y-1.5 text-xs">
                    {mod.changes.map((c) => {
                      const mono = isMonoField(c.field);
                      return (
                        <div key={c.field} className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          <div
                            className="p-2 rounded min-w-0"
                            style={{ background: 'var(--accent-indigo-soft)' }}
                          >
                            <span
                              className="font-semibold text-[10.5px] block mb-0.5"
                              style={{ color: 'var(--accent-indigo)' }}
                            >
                              {tr(`${c.label}（${baseRef}）`, `${c.label} (${baseRef})`)}
                            </span>
                            <div
                              className={
                                mono ? 'font-mono-code text-[11px] break-all' : 'leading-relaxed'
                              }
                            >
                              {c.before}
                            </div>
                          </div>
                          <div
                            className="p-2 rounded min-w-0"
                            style={{ background: 'var(--accent-vermilion-soft)' }}
                          >
                            <span
                              className="font-semibold text-[10.5px] block mb-0.5"
                              style={{ color: 'var(--accent-vermilion)' }}
                            >
                              {tr(`${c.label}（${compareRef}）`, `${c.label} (${compareRef})`)}
                            </span>
                            <div
                              className={
                                mono ? 'font-mono-code text-[11px] break-all' : 'leading-relaxed'
                              }
                            >
                              {c.after}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* 5. Foreshadowings Diff */}
          {foreshadowChangesCount > 0 && (
            <section className="paper-surface rounded-xl p-5 space-y-3">
              <h3 className="font-serif-editorial font-semibold text-sm flex items-center justify-between">
                <span>{tr('五、伏笔 / 坑位变动', '5. Foreshadowing differences')}</span>
                <span className="text-xs font-mono-code" style={{ color: 'var(--text-muted)' }}>
                  +{diff.foreshadowings.added.length} / -{diff.foreshadowings.removed.length} / ~
                  {diff.foreshadowings.modified.length}
                </span>
              </h3>
              {(diff.foreshadowings.removed.length > 0 || diff.foreshadowings.added.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                  <div className="space-y-3 min-w-0">
                    {diff.foreshadowings.removed.length > 0 ? (
                      diff.foreshadowings.removed.map((f) => (
                        <div
                          key={`f-rem-${f.id}`}
                          className="p-3.5 rounded-lg"
                          style={{
                            background: 'var(--accent-indigo-soft)',
                            border: '1px solid var(--accent-indigo)',
                          }}
                        >
                          <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-indigo)' }}>
                            {tr(`- 仅「${baseRef}」保留伏笔`, `- Only in "${baseRef}"`)}
                          </div>
                          <div className="font-serif-editorial font-semibold text-sm mt-1">{f.title}</div>
                        </div>
                      ))
                    ) : (
                      <div
                        className="p-3.5 rounded-lg text-xs text-center border border-dashed"
                        style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                      >
                        {tr(`「${baseRef}」无独有伏笔`, `No exclusive threads in "${baseRef}"`)}
                      </div>
                    )}
                  </div>
                  <div className="space-y-3 min-w-0">
                    {diff.foreshadowings.added.length > 0 ? (
                      diff.foreshadowings.added.map((f) => (
                        <div
                          key={`f-add-${f.id}`}
                          className="p-3.5 rounded-lg"
                          style={{
                            background: 'var(--accent-vermilion-soft)',
                            border: '1px solid var(--accent-vermilion)',
                          }}
                        >
                          <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-vermilion)' }}>
                            {tr(`+ 「${compareRef}」新增伏笔`, `+ Added in "${compareRef}"`)}
                          </div>
                          <div className="font-serif-editorial font-semibold text-sm mt-1">{f.title}</div>
                        </div>
                      ))
                    ) : (
                      <div
                        className="p-3.5 rounded-lg text-xs text-center border border-dashed"
                        style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                      >
                        {tr(`「${compareRef}」无新增伏笔`, `No added threads in "${compareRef}"`)}
                      </div>
                    )}
                  </div>
                </div>
              )}
              {diff.foreshadowings.modified.map((mod) => (
                <div
                  key={`f-mod-${mod.id}`}
                  className="p-3.5 rounded-lg space-y-2"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                >
                  <div className="font-serif-editorial font-semibold text-sm">{mod.after.title}</div>
                  <div className="space-y-1.5 text-xs">
                    {mod.changes.map((c) => (
                      <div key={c.field} className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <div className="p-2 rounded" style={{ background: 'var(--accent-indigo-soft)' }}>
                          <span
                            className="font-semibold text-[10.5px] block mb-0.5"
                            style={{ color: 'var(--accent-indigo)' }}
                          >
                            {tr(`${c.label}（${baseRef}）`, `${c.label} (${baseRef})`)}
                          </span>
                          {c.before}
                        </div>
                        <div className="p-2 rounded" style={{ background: 'var(--accent-vermilion-soft)' }}>
                          <span
                            className="font-semibold text-[10.5px] block mb-0.5"
                            style={{ color: 'var(--accent-vermilion)' }}
                          >
                            {tr(`${c.label}（${compareRef}）`, `${c.label} (${compareRef})`)}
                          </span>
                          {c.after}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          )}
        </div>
      )}
    </div>
  );
};
