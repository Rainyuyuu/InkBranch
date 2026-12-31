import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Eye,
  GitBranch,
  GitFork,
  LayoutList,
  Loader2,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  PencilLine,
  Plus,
  Save,
  Search,
} from 'lucide-react';
import type { ManuscriptRepoSnapshot } from '../../lib/manuscriptMiniGit';
import { resolveChapterActId } from '../../lib/storyAnalytics';
import { formatBranchDisplayName } from '../../lib/storyConstants';
import type { WebNovelCopyStyle } from '../../lib/webnovelFormat';
import type { SensitiveWordEntry } from '../../lib/webnovelProofread';
import type { Chapter, NovelData } from '../../types/novel';
import { WebNovelCopyPopover } from './WebNovelCopyPopover';
import type { ChapterManuscriptStat } from './WritingChapterSidebar';
import { WritingTypographyPopover } from './WritingTypographyPopover';
import {
  computeDropdownChapterWindow,
  DROPDOWN_CHAPTER_PAGE_SIZE,
  WEB_NOVEL_COPY_STYLE_OPTIONS,
  type SaveIndicatorState,
} from './writingViewShared';

export interface WritingToolbarProps {
  zenMode: boolean;
  onSetZenMode: (next: boolean) => void;
  editorPaneWidth: number;
  isCompactToolbar: boolean;
  isTwoRowToolbar: boolean;
  isUltraCompactToolbar: boolean;
  leftDocked: boolean;
  sidebarIsOpen: boolean;
  showSharedBranchInline: boolean;
  projectKey: string;
  data: NovelData;
  chapters: Chapter[];
  activeChapter: Chapter;
  activeChapterId: string | null;
  activeChapterIdx: number;
  prevChapter: Chapter | null;
  nextChapter: Chapter | null;
  chapterStats: Record<string, ChapterManuscriptStat>;
  currentWordCount: number;
  targetWords: number;
  wordCountTooltip: string;
  showStatusBar: boolean;
  saveState: SaveIndicatorState;
  surfaceMode: 'edit' | 'preview';
  findOpen: boolean;
  copyMenuOpen: boolean;
  setCopyMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  aaMenuOpen: boolean;
  setAaMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  chapterDropdownOpen: boolean;
  setChapterDropdownOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setSpeedDashboardOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setLeftDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setGitDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setSensitiveModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  copyMenuRef: React.RefObject<HTMLDivElement>;
  copyMenuBtnRef: React.RefObject<HTMLButtonElement>;
  aaMenuRef: React.RefObject<HTMLDivElement>;
  aaButtonRef: React.RefObject<HTMLButtonElement>;
  chapterDropdownRef: React.RefObject<HTMLDivElement>;
  chapterDropdownBtnRef: React.RefObject<HTMLButtonElement>;
  titleDraft: string;
  setTitleDraft: React.Dispatch<React.SetStateAction<string>>;
  titleInputCancelledRef: React.MutableRefObject<boolean>;
  activePathDisplay: string;
  sharedBranches: string[];
  forkingBranchDraft: boolean;
  body: string;
  copyStyle: WebNovelCopyStyle;
  fixPunctuation: boolean;
  preCopyCheck: boolean;
  sensitiveEntries: SensitiveWordEntry[];
  effectiveGitSnapshot: ManuscriptRepoSnapshot | null;
  gitDrawerOpen: boolean;
  hasNativePane: boolean;
  editorFontSize: number;
  writingPrompterFontSize: number;
  editorLineHeight: number;
  writingMaxWidth: number;
  writingTypewriterMode: boolean;
  writingAutoIndent: boolean;
  writingHighlightEntities: boolean;
  locale: 'zh' | 'en';
  tr: (zh: string, en: string) => string;
  onSelectChapter: (chapterId: string) => Promise<void>;
  onAddChapter: () => Promise<void>;
  onCommitHeaderTitle: () => Promise<void>;
  onJumpToChaptersDocked: () => void;
  onToggleSidebar: () => void;
  onForkBranchManuscript: () => Promise<void>;
  onManualSave: () => Promise<void>;
  onChangeSurfaceMode: (nextMode: 'edit' | 'preview') => void;
  onToggleFindBar: () => void;
  onCopyForWebNovel: (opts?: { forceCopy?: boolean; replaceSensitiveWords?: boolean }) => Promise<void>;
  onUpdateSettings: (patch: Record<string, unknown>) => void;
  onJumpToProofreadRange: (start: number, end: number) => void;
  onApplyPunctuationToBody: (nextText: string, changeCount: number) => void;
  onOpenInNativePane: () => Promise<void>;
  onDownloadMarkdown: () => void;
}

export const WritingToolbar: React.FC<WritingToolbarProps> = ({
  zenMode,
  onSetZenMode,
  editorPaneWidth,
  isCompactToolbar,
  isTwoRowToolbar,
  isUltraCompactToolbar,
  leftDocked,
  sidebarIsOpen,
  showSharedBranchInline,
  projectKey,
  data,
  chapters,
  activeChapter,
  activeChapterId,
  activeChapterIdx,
  prevChapter,
  nextChapter,
  chapterStats,
  currentWordCount,
  targetWords,
  wordCountTooltip,
  showStatusBar,
  saveState,
  surfaceMode,
  findOpen,
  copyMenuOpen,
  setCopyMenuOpen,
  aaMenuOpen,
  setAaMenuOpen,
  chapterDropdownOpen,
  setChapterDropdownOpen,
  setSpeedDashboardOpen,
  setLeftDrawerOpen,
  setGitDrawerOpen,
  setSensitiveModalOpen,
  copyMenuRef,
  copyMenuBtnRef,
  aaMenuRef,
  aaButtonRef,
  chapterDropdownRef,
  chapterDropdownBtnRef,
  titleDraft,
  setTitleDraft,
  titleInputCancelledRef,
  activePathDisplay,
  sharedBranches,
  forkingBranchDraft,
  body,
  copyStyle,
  fixPunctuation,
  preCopyCheck,
  sensitiveEntries,
  effectiveGitSnapshot,
  gitDrawerOpen,
  hasNativePane,
  editorFontSize,
  writingPrompterFontSize,
  editorLineHeight,
  writingMaxWidth,
  writingTypewriterMode,
  writingAutoIndent,
  writingHighlightEntities,
  locale,
  tr,
  onSelectChapter,
  onAddChapter,
  onCommitHeaderTitle,
  onJumpToChaptersDocked,
  onToggleSidebar,
  onForkBranchManuscript,
  onManualSave,
  onChangeSurfaceMode,
  onToggleFindBar,
  onCopyForWebNovel,
  onUpdateSettings,
  onJumpToProofreadRange,
  onApplyPunctuationToBody,
  onOpenInNativePane,
  onDownloadMarkdown,
}) => {
  const [dropdownActFilter, setDropdownActFilter] = useState<'all' | 'unassigned' | string>(
    'all'
  );
  const [dropdownWindow, setDropdownWindow] = useState<{ start: number; end: number }>({
    start: 0,
    end: DROPDOWN_CHAPTER_PAGE_SIZE,
  });

  // Act filter data for the undocked chapter switcher dropdown
  const sortedActs = useMemo(
    () => [...(data.acts ?? [])].sort((a, b) => a.order - b.order),
    [data.acts]
  );

  const chapterIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    chapters.forEach((ch, idx) => {
      map.set(ch.id, idx);
    });
    return map;
  }, [chapters]);

  const chapterActIdMap = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const ch of chapters) {
      map.set(ch.id, resolveChapterActId(ch, data));
    }
    return map;
  }, [chapters, data]);

  const { actChapterCounts, unassignedChapterCount } = useMemo(() => {
    const counts = new Map<string, number>();
    let unassigned = 0;
    for (const ch of chapters) {
      const resolved = chapterActIdMap.get(ch.id) ?? null;
      if (resolved) {
        counts.set(resolved, (counts.get(resolved) ?? 0) + 1);
      } else {
        unassigned += 1;
      }
    }
    return { actChapterCounts: counts, unassignedChapterCount: unassigned };
  }, [chapterActIdMap, chapters]);

  const effectiveDropdownActFilter = useMemo(() => {
    if (dropdownActFilter === 'all' || dropdownActFilter === 'unassigned') {
      return dropdownActFilter;
    }
    return sortedActs.some((a) => a.id === dropdownActFilter)
      ? dropdownActFilter
      : 'all';
  }, [dropdownActFilter, sortedActs]);

  const filteredDropdownChapters = useMemo(() => {
    if (effectiveDropdownActFilter === 'all') return chapters;
    if (effectiveDropdownActFilter === 'unassigned') {
      return chapters.filter((ch) => (chapterActIdMap.get(ch.id) ?? null) === null);
    }
    return chapters.filter(
      (ch) => chapterActIdMap.get(ch.id) === effectiveDropdownActFilter
    );
  }, [chapterActIdMap, chapters, effectiveDropdownActFilter]);

  const filteredActiveDropdownIdx = useMemo(
    () =>
      activeChapterId
        ? filteredDropdownChapters.findIndex((c) => c.id === activeChapterId)
        : -1,
    [activeChapterId, filteredDropdownChapters]
  );

  // Reset act filter when switching project/branch
  useEffect(() => {
    setDropdownActFilter('all');
  }, [projectKey]);

  // Reset undocked chapter dropdown progressive window whenever opened or act filter changes
  useEffect(() => {
    if (!chapterDropdownOpen) return;
    setDropdownWindow(
      computeDropdownChapterWindow(
        filteredDropdownChapters.length,
        filteredActiveDropdownIdx,
        DROPDOWN_CHAPTER_PAGE_SIZE
      )
    );
  }, [
    chapterDropdownOpen,
    effectiveDropdownActFilter,
    filteredActiveDropdownIdx,
    filteredDropdownChapters.length,
  ]);

  const saveIndicator = (() => {
    switch (saveState) {
      case 'saving':
        return {
          label: tr('保存中…', 'Saving…'),
          color: 'var(--text-muted)',
          bg: 'var(--bg-subtle)',
          icon: <Loader2 className="w-3 h-3 animate-spin" />,
          compactIcon: <Loader2 className="w-3.5 h-3.5 animate-spin" />,
        };
      case 'unsaved':
        return {
          label: tr('未保存', 'Unsaved'),
          color: 'var(--accent-amber)',
          bg: 'var(--accent-amber-soft)',
          icon: <Save className="w-3 h-3" />,
          compactIcon: (
            <span
              className="w-2 h-2 rounded-full block"
              style={{ background: 'var(--accent-amber)' }}
            />
          ),
        };
      case 'conflict':
        return {
          label: tr('冲突', 'Conflict'),
          color: 'var(--accent-vermilion)',
          bg: 'var(--accent-vermilion-soft)',
          icon: <AlertTriangle className="w-3 h-3" />,
          compactIcon: <AlertTriangle className="w-3.5 h-3.5" />,
        };
      case 'error':
        return {
          label: tr('重试保存', 'Retry save'),
          color: 'var(--accent-vermilion)',
          bg: 'var(--accent-vermilion-soft)',
          icon: <AlertTriangle className="w-3 h-3" />,
          compactIcon: <AlertTriangle className="w-3.5 h-3.5" />,
        };
      default:
        return {
          label: tr('已保存', 'Saved'),
          color: 'var(--accent-sage)',
          bg: 'var(--accent-sage-soft)',
          icon: <Check className="w-3 h-3" />,
          compactIcon: <Check className="w-3.5 h-3.5" />,
        };
    }
  })();

  if (zenMode) {
    return (
      <header
        className="h-10 px-4 border-b flex items-center justify-between gap-2 shrink-0 select-none relative z-20"
        style={{
          borderColor: 'var(--border-ink)',
          background: 'var(--bg-surface)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
          <div
            className="inline-flex items-center rounded-md border shrink-0"
            style={{
              borderColor: 'var(--border-ink)',
              background: 'var(--bg-canvas)',
            }}
          >
            <button
              type="button"
              disabled={!prevChapter}
              onClick={() => {
                if (prevChapter) void onSelectChapter(prevChapter.id);
              }}
              className="p-1 rounded-l-md hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer disabled:cursor-default transition"
              style={{ color: 'var(--text-muted)' }}
              title={
                prevChapter
                  ? tr(`上一章：${prevChapter.title}`, `Previous: ${prevChapter.title}`)
                  : tr('已是第一章', 'First chapter')
              }
              aria-label={tr('上一章', 'Previous chapter')}
            >
              <ChevronLeft className="w-3 h-3" />
            </button>
            <span
              className="px-1.5 text-[11px] font-mono-code border-x whitespace-nowrap"
              style={{
                borderColor: 'var(--border-ink)',
                color: 'var(--text-faint)',
              }}
            >
              {String(activeChapterIdx + 1).padStart(2, '0')}/{chapters.length}
            </span>
            <button
              type="button"
              disabled={!nextChapter}
              onClick={() => {
                if (nextChapter) void onSelectChapter(nextChapter.id);
              }}
              className="p-1 rounded-r-md hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer disabled:cursor-default transition"
              style={{ color: 'var(--text-muted)' }}
              title={
                nextChapter
                  ? tr(`下一章：${nextChapter.title}`, `Next: ${nextChapter.title}`)
                  : tr('已是最后一章', 'Last chapter')
              }
              aria-label={tr('下一章', 'Next chapter')}
            >
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
          <span
            className="font-serif-editorial text-xs font-medium truncate"
            style={{ color: 'var(--text-muted)' }}
          >
            {activeChapter.title || tr('未命名章节', 'Untitled chapter')}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 text-[11px]">
          {!showStatusBar && (
            <span
              className="font-mono-code cursor-help whitespace-nowrap"
              style={{ color: 'var(--text-muted)' }}
              title={wordCountTooltip}
            >
              {targetWords > 0
                ? `${currentWordCount.toLocaleString()} / ${targetWords.toLocaleString()} ${tr('字', 'chars')}`
                : `${currentWordCount.toLocaleString()} ${tr('字', 'chars')}`}
            </span>
          )}

          <button
            type="button"
            onClick={() => {
              void onManualSave();
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition hover:opacity-90 whitespace-nowrap"
            style={{
              background: saveIndicator.bg,
              color: saveIndicator.color,
            }}
            title={`${saveIndicator.label} · ${tr('立即保存正文 (Ctrl+S)', 'Save manuscript now (Ctrl+S)')}`}
          >
            {editorPaneWidth < 480 ? saveIndicator.compactIcon : saveIndicator.icon}
            {editorPaneWidth >= 480 && <span>{saveIndicator.label}</span>}
          </button>

          <button
            type="button"
            onClick={() => onSetZenMode(false)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap"
            style={{
              color: 'var(--text-ink)',
              border: '1px solid var(--border-ink)',
            }}
            title={tr('退出禅模式 (Esc)', 'Exit Zen Mode (Esc)')}
          >
            <Minimize2 className="w-3 h-3 shrink-0" />
            {editorPaneWidth >= 460 && <span>{tr('退出禅模式', 'Exit Zen')}</span>}
          </button>
        </div>
      </header>
    );
  }

  // Shared toolbar pieces used across single-row (>= 620px) and two-row (< 620px) layouts
  const toolbarLeftCluster = (
    <div className="flex items-center gap-1.5 min-w-0 flex-1">
      {!isCompactToolbar && (
        <div
          className="inline-flex items-center rounded-lg p-0.5 text-[11.5px] shrink-0"
          style={{
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-ink)',
          }}
        >
          <button
            type="button"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold cursor-default whitespace-nowrap"
            style={{
              background: 'var(--bg-elevated)',
              color: 'var(--text-ink)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <PenLine className="w-3 h-3" style={{ color: 'var(--accent-indigo)' }} />
            <span>{tr('正文', 'Write')}</span>
          </button>
          <button
            type="button"
            onClick={onJumpToChaptersDocked}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium cursor-pointer transition hover:text-[var(--text-ink)] whitespace-nowrap"
            style={{ color: 'var(--text-muted)' }}
            title={tr('切换到章节编排（拖拽情节组章与调序）', 'Switch to chapter composer')}
          >
            <LayoutList className="w-3 h-3" />
            <span>{tr('编排', 'Compose')}</span>
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={onToggleSidebar}
        className={`inline-flex items-center justify-center gap-1.5 ${
          isCompactToolbar ? 'p-1.5' : 'px-2.5 py-1.5'
        } rounded-lg text-xs font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] shrink-0 whitespace-nowrap`}
        style={{
          background: sidebarIsOpen ? 'var(--accent-indigo-soft)' : 'transparent',
          color: sidebarIsOpen ? 'var(--accent-indigo)' : 'var(--text-muted)',
        }}
        title={
          sidebarIsOpen
            ? tr('收起目录与作战台', 'Collapse chapters & prompter')
            : tr('展开目录与作战台', 'Open chapters & prompter')
        }
        aria-label={
          sidebarIsOpen
            ? tr('收起目录与作战台', 'Collapse chapters & prompter')
            : tr('展开目录与作战台', 'Open chapters & prompter')
        }
        aria-pressed={sidebarIsOpen}
      >
        {sidebarIsOpen ? (
          <PanelLeftClose className="w-4 h-4 shrink-0" />
        ) : (
          <PanelLeftOpen className="w-4 h-4 shrink-0" />
        )}
        {!isCompactToolbar && <span>{tr('作战台', 'Desk')}</span>}
      </button>

      {/* Lightweight chapter switcher capsule when unified left sidebar is not docked */}
      {!leftDocked && (
        <div
          className="inline-flex items-center rounded-lg border shrink-0 relative"
          style={{
            borderColor: 'var(--border-ink)',
            background: 'var(--bg-canvas)',
          }}
        >
          <button
            type="button"
            disabled={!prevChapter}
            onClick={() => {
              if (prevChapter) void onSelectChapter(prevChapter.id);
            }}
            className="p-1.5 rounded-l-lg hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer disabled:cursor-default transition"
            style={{ color: 'var(--text-muted)' }}
            title={
              prevChapter
                ? tr(`上一章：${prevChapter.title}`, `Previous: ${prevChapter.title}`)
                : tr('已是第一章', 'First chapter')
            }
            aria-label={tr('上一章', 'Previous chapter')}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <button
            ref={chapterDropdownBtnRef}
            type="button"
            onClick={() => {
              setCopyMenuOpen(false);
              setAaMenuOpen(false);
              setSpeedDashboardOpen(false);
              setChapterDropdownOpen((v) => !v);
            }}
            className="px-1.5 py-1 text-xs font-mono-code inline-flex items-center gap-0.5 hover:bg-[var(--bg-hover)] cursor-pointer transition border-x whitespace-nowrap"
            style={{
              borderColor: 'var(--border-ink)',
              color: 'var(--text-muted)',
            }}
            title={tr('切换章节', 'Switch chapter')}
          >
            <span>
              {String(activeChapterIdx + 1).padStart(2, '0')}/{chapters.length}
            </span>
            <ChevronDown className="w-3 h-3" />
          </button>

          <button
            type="button"
            disabled={!nextChapter}
            onClick={() => {
              if (nextChapter) void onSelectChapter(nextChapter.id);
            }}
            className="p-1.5 rounded-r-lg hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer disabled:cursor-default transition"
            style={{ color: 'var(--text-muted)' }}
            title={
              nextChapter
                ? tr(`下一章：${nextChapter.title}`, `Next: ${nextChapter.title}`)
                : tr('已是最后一章', 'Last chapter')
            }
            aria-label={tr('下一章', 'Next chapter')}
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          {chapterDropdownOpen && (
            <div
              ref={chapterDropdownRef}
              className="absolute left-0 top-full mt-1.5 w-72 max-w-[calc(100vw-24px)] max-h-80 flex flex-col overflow-hidden rounded-xl border z-40"
              style={{
                background: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                boxShadow: 'var(--shadow-float)',
              }}
            >
              {/* Act filter pills */}
              {sortedActs.length > 0 && (
                <div
                  className="shrink-0 p-1.5 border-b flex flex-wrap gap-1"
                  style={{ borderColor: 'var(--border-ink)' }}
                >
                  <button
                    type="button"
                    onClick={() => setDropdownActFilter('all')}
                    className="px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap"
                    style={
                      effectiveDropdownActFilter === 'all'
                        ? {
                            background: 'var(--accent-indigo-soft)',
                            color: 'var(--accent-indigo)',
                          }
                        : { color: 'var(--text-muted)' }
                    }
                  >
                    {tr('全部', 'All')} ({chapters.length})
                  </button>
                  {sortedActs.map((act) => {
                    const active = effectiveDropdownActFilter === act.id;
                    const count = actChapterCounts.get(act.id) ?? 0;
                    return (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => setDropdownActFilter(act.id)}
                        className="px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] max-w-[140px] truncate"
                        style={
                          active
                            ? {
                                background: 'var(--accent-indigo-soft)',
                                color: 'var(--accent-indigo)',
                              }
                            : { color: 'var(--text-muted)' }
                        }
                        title={`${act.name} (${count})`}
                      >
                        {act.name} ({count})
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setDropdownActFilter('unassigned')}
                    className="px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap"
                    style={
                      effectiveDropdownActFilter === 'unassigned'
                        ? {
                            background: 'var(--accent-indigo-soft)',
                            color: 'var(--accent-indigo)',
                          }
                        : { color: 'var(--text-muted)' }
                    }
                  >
                    {tr('未分卷', 'Unassigned')} ({unassignedChapterCount})
                  </button>
                </div>
              )}

              <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-0.5">
                {dropdownWindow.start > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setDropdownWindow((prev) => ({
                        start: Math.max(0, prev.start - DROPDOWN_CHAPTER_PAGE_SIZE),
                        end: prev.end,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg text-xs font-medium text-center cursor-pointer transition hover:bg-[var(--bg-hover)]"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    {tr(
                      `显示更早章节（上方还有 ${dropdownWindow.start} 章）`,
                      `Show earlier chapters (${dropdownWindow.start} above)`
                    )}
                  </button>
                )}
                {filteredDropdownChapters.length === 0 ? (
                  <div
                    className="px-3 py-5 text-center text-xs"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {tr('该筛选下暂无章节', 'No chapters in this act')}
                  </div>
                ) : (
                  filteredDropdownChapters
                    .slice(
                      dropdownWindow.start,
                      Math.min(filteredDropdownChapters.length, dropdownWindow.end)
                    )
                    .map((ch) => {
                      const idx = chapterIndexMap.get(ch.id) ?? 0;
                      const isCur = ch.id === activeChapterId;
                      const wc = isCur
                        ? currentWordCount
                        : (chapterStats[ch.id]?.wordCount ?? 0);
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => {
                            void onSelectChapter(ch.id);
                          }}
                          className="w-full text-left px-2.5 py-2 rounded-lg text-sm flex items-start justify-between gap-2 cursor-pointer transition hover:bg-[var(--bg-hover)]"
                          style={{
                            background: isCur ? 'var(--accent-indigo-soft)' : undefined,
                            color: 'var(--text-ink)',
                          }}
                        >
                          <span className="font-serif-editorial font-medium leading-snug break-words flex-1 min-w-0">
                            <span
                              className="font-mono-code text-xs mr-1.5"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            {ch.title || tr('未命名章节', 'Untitled chapter')}
                          </span>
                          {wc > 0 && (
                            <span
                              className="font-mono-code text-xs shrink-0 mt-0.5"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {wc.toLocaleString()}
                            </span>
                          )}
                        </button>
                      );
                    })
                )}
                {dropdownWindow.end < filteredDropdownChapters.length && (
                  <button
                    type="button"
                    onClick={() =>
                      setDropdownWindow((prev) => ({
                        start: prev.start,
                        end: Math.min(
                          filteredDropdownChapters.length,
                          prev.end + DROPDOWN_CHAPTER_PAGE_SIZE
                        ),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg text-xs font-medium text-center cursor-pointer transition hover:bg-[var(--bg-hover)]"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    {tr(
                      `显示更多章节（剩余 ${filteredDropdownChapters.length - dropdownWindow.end} 章）`,
                      `Show more chapters (${filteredDropdownChapters.length - dropdownWindow.end} remaining)`
                    )}
                  </button>
                )}
              </div>

              <div
                className="shrink-0 p-1.5 border-t"
                style={{ borderColor: 'var(--border-ink)' }}
              >
                <button
                  type="button"
                  onClick={() => {
                    void onAddChapter();
                  }}
                  className="w-full px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition hover:bg-[var(--bg-hover)]"
                  style={{ color: 'var(--accent-indigo)' }}
                >
                  <Plus className="w-4 h-4" />
                  {tr('新建章节', 'New chapter')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Inline editable Chapter Title only when left sidebar is NOT docked (left sidebar header owns title & rename when docked) */}
      {!leftDocked && (
        <div className="flex-1 min-w-0 max-w-[340px] overflow-hidden">
          <input
            type="text"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={() => {
              void onCommitHeaderTitle();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                titleInputCancelledRef.current = true;
                setTitleDraft(activeChapter.title ?? '');
                e.currentTarget.blur();
              }
            }}
            placeholder={tr('输入章节标题…', 'Chapter title…')}
            className="w-full min-w-0 bg-transparent border border-transparent hover:border-[var(--border-ink)] focus:border-[var(--accent-indigo)] rounded-lg px-2 py-1 font-serif-editorial font-semibold text-sm outline-none transition truncate"
            style={{ color: 'var(--text-ink)' }}
            title={
              activePathDisplay
                ? tr(`关联路径：${activePathDisplay}`, `Path: ${activePathDisplay}`)
                : titleDraft || undefined
            }
          />
        </div>
      )}

      {/* Multi-branch shared capsule + Copy-on-Fork button (only inline when pane >= 1120px) */}
      {sharedBranches.length > 0 && showSharedBranchInline && (
        <div
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] shrink-0 border overflow-hidden"
          style={{
            background: 'var(--accent-amber-soft)',
            borderColor: 'color-mix(in srgb, var(--accent-amber) 30%, transparent)',
            color: 'var(--accent-amber)',
          }}
        >
          <GitFork className="w-3 h-3 shrink-0" />
          <span className="truncate max-w-[140px]">
            {tr(
              `共享正文（${sharedBranches
                .map((b) => formatBranchDisplayName(b, locale))
                .join('、')}）`,
              `Shared (${sharedBranches
                .map((b) => formatBranchDisplayName(b, locale))
                .join(', ')})`
            )}
          </span>
          <button
            type="button"
            disabled={forkingBranchDraft}
            onClick={() => {
              void onForkBranchManuscript();
            }}
            className="px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold cursor-pointer transition hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
            style={{
              background: 'var(--accent-amber)',
              color: '#ffffff',
            }}
          >
            {forkingBranchDraft
              ? tr('派生中…', 'Forking…')
              : tr('为当前分支派生独立稿', 'Fork for branch')}
          </button>
        </div>
      )}
    </div>
  );

  const toolbarSaveButton = (
    <button
      type="button"
      onClick={() => {
        void onManualSave();
      }}
      className={`inline-flex items-center justify-center gap-1 ${
        saveState === 'saved' || isCompactToolbar ? 'w-7 h-7 p-0' : 'px-2 py-1'
      } rounded-lg text-[11px] font-medium cursor-pointer transition shrink-0 whitespace-nowrap ${
        saveState === 'saved' ? 'hover:bg-[var(--bg-hover)]' : 'hover:opacity-90'
      }`}
      style={
        saveState === 'saved'
          ? {
              background: 'transparent',
              color: 'var(--text-faint)',
            }
          : {
              background: saveIndicator.bg,
              color: saveIndicator.color,
            }
      }
      title={`${saveIndicator.label} · ${tr('点击立即保存 (Ctrl+S)', 'Click to save now (Ctrl+S)')}`}
      aria-label={`${saveIndicator.label} · ${tr('立即保存正文', 'Save manuscript now')}`}
    >
      {saveState === 'saved' || isCompactToolbar
        ? saveIndicator.compactIcon
        : saveIndicator.icon}
      {saveState !== 'saved' && !isCompactToolbar && <span>{saveIndicator.label}</span>}
    </button>
  );

  const toolbarEditPreviewToggle = (
    <div
      role="group"
      aria-label={tr('编辑与阅读预览切换', 'Edit and reading preview mode')}
      className="inline-flex items-center p-0.5 rounded-lg border shrink-0"
      style={{
        background: 'var(--bg-subtle)',
        borderColor: 'var(--border-ink)',
      }}
    >
      <button
        type="button"
        onClick={() => onChangeSurfaceMode('edit')}
        aria-pressed={surfaceMode === 'edit'}
        title={tr('编辑模式', 'Edit mode')}
        className={`inline-flex items-center gap-1 ${
          isCompactToolbar ? 'px-1.5' : 'px-2'
        } py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap`}
        style={
          surfaceMode === 'edit'
            ? {
                background: 'var(--bg-surface)',
                color: 'var(--accent-indigo)',
                boxShadow: 'var(--shadow-card)',
              }
            : { color: 'var(--text-muted)' }
        }
      >
        <PencilLine className="w-3 h-3 shrink-0" />
        <span>{tr('编辑', 'Edit')}</span>
      </button>
      <button
        type="button"
        onClick={() => onChangeSurfaceMode('preview')}
        aria-pressed={surfaceMode === 'preview'}
        title={tr('阅读排版预览（不丢失编辑进度）', 'Reading layout preview (preserves cursor & scroll)')}
        className={`inline-flex items-center gap-1 ${
          isCompactToolbar ? 'px-1.5' : 'px-2'
        } py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap`}
        style={
          surfaceMode === 'preview'
            ? {
                background: 'var(--bg-surface)',
                color: 'var(--accent-indigo)',
                boxShadow: 'var(--shadow-card)',
              }
            : { color: 'var(--text-muted)' }
        }
      >
        <Eye className="w-3 h-3 shrink-0" />
        <span>{tr('预览', 'Preview')}</span>
      </button>
    </div>
  );

  const toolbarActionButtons = (
    <div className="flex items-center gap-1 shrink-0">
      {/* In-chapter Find & Replace toggle */}
      <button
        type="button"
        onClick={onToggleFindBar}
        className="p-1.5 rounded-lg cursor-pointer transition hover:bg-[var(--bg-hover)] shrink-0"
        style={{
          background: findOpen ? 'var(--accent-indigo-soft)' : undefined,
          color: findOpen ? 'var(--accent-indigo)' : 'var(--text-muted)',
        }}
        title={tr('查找与替换 (Ctrl+F)', 'Find & replace (Ctrl+F)')}
        aria-label={tr('查找与替换 (Ctrl+F)', 'Find & replace (Ctrl+F)')}
        aria-pressed={findOpen}
      >
        <Search className="w-3.5 h-3.5" />
      </button>

      {/* One-click Web-Novel Plain-Text Copy split button + format popover */}
      <div className="relative inline-flex items-center shrink-0">
        <div
          className="inline-flex items-center rounded-lg border overflow-hidden"
          style={{
            borderColor: copyMenuOpen
              ? 'color-mix(in srgb, var(--accent-indigo) 38%, transparent)'
              : 'var(--border-ink)',
            background: copyMenuOpen ? 'var(--accent-indigo-soft)' : 'transparent',
          }}
        >
          <button
            type="button"
            onClick={() => {
              void onCopyForWebNovel();
            }}
            className={`inline-flex items-center gap-1 ${
              isCompactToolbar ? 'px-1.5 py-1' : 'px-2 py-1'
            } text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap`}
            style={{
              color: copyMenuOpen ? 'var(--accent-indigo)' : 'var(--text-muted)',
            }}
            title={tr(
              '网文复制：一键清洗 Markdown 并按网文格式复制全文到剪贴板',
              'Copy prose: clean Markdown and copy web-novel formatted plain text'
            )}
            aria-label={tr('网文复制', 'Copy prose')}
          >
            <Copy className="w-3.5 h-3.5 shrink-0" />
            {!isCompactToolbar && <span>{tr('网文复制', 'Copy prose')}</span>}
          </button>
          <button
            ref={copyMenuBtnRef}
            type="button"
            onClick={() => {
              setAaMenuOpen(false);
              setChapterDropdownOpen(false);
              setSpeedDashboardOpen(false);
              setCopyMenuOpen((v) => !v);
            }}
            className="px-1 py-1 border-l cursor-pointer transition hover:bg-[var(--bg-hover)]"
            style={{
              borderColor: 'var(--border-ink)',
              color: copyMenuOpen ? 'var(--accent-indigo)' : 'var(--text-faint)',
            }}
            title={tr('选择网文复制排版格式', 'Choose web-novel copy format')}
            aria-label={tr('选择网文复制排版格式', 'Choose web-novel copy format')}
            aria-expanded={copyMenuOpen}
          >
            <ChevronDown className="w-3 h-3" />
          </button>
        </div>

        {copyMenuOpen && (
          <WebNovelCopyPopover
            popoverRef={copyMenuRef}
            alignUltraCompactRight={!leftDocked && isUltraCompactToolbar}
            body={body}
            copyStyle={copyStyle}
            styleOptions={WEB_NOVEL_COPY_STYLE_OPTIONS}
            fixPunctuation={fixPunctuation}
            preCopyCheck={preCopyCheck}
            sensitiveEntries={sensitiveEntries}
            onClose={() => setCopyMenuOpen(false)}
            onSelectStyle={(style) => onUpdateSettings({ webNovelCopyStyle: style })}
            onToggleFixPunctuation={() => {
              const next = !fixPunctuation;
              onUpdateSettings({
                webNovelFixPunctuation: next,
                webNovelNormalizeQuotes: next,
              });
            }}
            onTogglePreCopyCheck={() =>
              onUpdateSettings({ webNovelPreCopyCheck: !preCopyCheck })
            }
            onOpenSensitiveWords={() => {
              setCopyMenuOpen(false);
              setSensitiveModalOpen(true);
            }}
            onJumpToRange={onJumpToProofreadRange}
            onApplyPunctuationToBody={onApplyPunctuationToBody}
            onCopy={(opts) => {
              setCopyMenuOpen(false);
              void onCopyForWebNovel(opts);
            }}
          />
        )}
      </div>

      {/* Single-chapter Git Versions button (quiet icon-only) */}
      <button
        type="button"
        onClick={() => setGitDrawerOpen((v) => !v)}
        className="relative inline-flex items-center justify-center gap-1 p-1.5 rounded-lg text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] shrink-0 whitespace-nowrap"
        style={{
          background: gitDrawerOpen ? 'var(--accent-indigo-soft)' : 'transparent',
          color: gitDrawerOpen
            ? 'var(--accent-indigo)'
            : effectiveGitSnapshot?.initialized
              ? 'var(--text-ink)'
              : 'var(--text-muted)',
          border: gitDrawerOpen
            ? '1px solid color-mix(in srgb, var(--accent-indigo) 30%, transparent)'
            : '1px solid transparent',
        }}
        title={
          effectiveGitSnapshot?.initialized
            ? tr(
                `本章版本库：${
                  effectiveGitSnapshot.currentBranch === 'main'
                    ? '主稿'
                    : effectiveGitSnapshot.currentBranch
                }（共 ${effectiveGitSnapshot.commits.length} 个版本${
                  effectiveGitSnapshot.isDirty ? ' · 有未提交改动' : ''
                }）`,
                `Chapter Git: ${
                  effectiveGitSnapshot.currentBranch === 'main'
                    ? 'Main'
                    : effectiveGitSnapshot.currentBranch
                } (${effectiveGitSnapshot.commits.length} commits${
                  effectiveGitSnapshot.isDirty ? ' · uncommitted edits' : ''
                })`
              )
            : tr('打开本章版本库与分支管理', 'Open chapter version control')
        }
        aria-label={tr('本章版本库与分支管理', 'Chapter version control')}
        aria-expanded={gitDrawerOpen}
      >
        <GitBranch className="w-3.5 h-3.5 shrink-0" />
        {effectiveGitSnapshot?.initialized && effectiveGitSnapshot.commits.length > 0 && (
          <span
            className="text-[10px] font-mono-code leading-none"
            style={{ color: gitDrawerOpen ? 'var(--accent-indigo)' : 'var(--text-faint)' }}
          >
            {effectiveGitSnapshot.commits.length}
          </span>
        )}
        {effectiveGitSnapshot?.isDirty && (
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ background: 'var(--accent-amber)' }}
            aria-label={tr('有未提交改动', 'Uncommitted edits')}
          />
        )}
      </button>

      {/* Aa Typography Popover */}
      <div className="relative shrink-0">
        <button
          ref={aaButtonRef}
          type="button"
          onClick={() => {
            setCopyMenuOpen(false);
            setChapterDropdownOpen(false);
            setSpeedDashboardOpen(false);
            setAaMenuOpen((v) => !v);
          }}
          className="px-2 py-1 rounded-lg text-xs font-serif-editorial font-semibold cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap"
          style={{
            background: aaMenuOpen ? 'var(--accent-indigo-soft)' : undefined,
            color: aaMenuOpen ? 'var(--accent-indigo)' : 'var(--text-muted)',
          }}
          title={tr('排版与写作偏好', 'Typography & writing preferences')}
          aria-expanded={aaMenuOpen}
        >
          Aa
        </button>

        {aaMenuOpen && (
          <WritingTypographyPopover
            ref={aaMenuRef}
            fontSize={editorFontSize}
            prompterFontSize={writingPrompterFontSize}
            lineHeight={editorLineHeight}
            maxWidth={writingMaxWidth}
            typewriterMode={writingTypewriterMode}
            autoIndent={writingAutoIndent}
            showStatusBar={showStatusBar}
            showEntityUnderlines={writingHighlightEntities}
            onChange={onUpdateSettings}
            onChangePrompterFontSize={(size) =>
              onUpdateSettings({ writingPrompterFontSize: size })
            }
            onToggleShowStatusBar={(v) =>
              onUpdateSettings({ writingShowStatusBar: v })
            }
            onToggleEntityUnderlines={(v) =>
              onUpdateSettings({ writingHighlightEntities: v })
            }
            onClose={() => setAaMenuOpen(false)}
            tr={tr}
          />
        )}
      </div>

      {/* Obsidian native open OR Web download .md (icon-only) */}
      {hasNativePane ? (
        <button
          type="button"
          onClick={() => {
            void onOpenInNativePane();
          }}
          className="inline-flex items-center justify-center p-1.5 rounded-lg text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] shrink-0 whitespace-nowrap"
          style={{ color: 'var(--text-muted)' }}
          title={tr('原生打开：在 Obsidian 原生分屏中打开该 Markdown 文件', 'Open in native Obsidian pane')}
          aria-label={tr('原生打开', 'Open native')}
        >
          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
        </button>
      ) : (
        <button
          type="button"
          onClick={onDownloadMarkdown}
          className="inline-flex items-center justify-center p-1.5 rounded-lg text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] shrink-0 whitespace-nowrap"
          style={{ color: 'var(--text-muted)' }}
          title={tr('下载 .md：导出本章正文为 Markdown 文件', 'Download chapter as .md')}
          aria-label={tr('下载 .md', 'Download .md')}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
        </button>
      )}

      {/* Zen mode button */}
      <button
        type="button"
        onClick={() => {
          setLeftDrawerOpen(false);
          setCopyMenuOpen(false);
          setAaMenuOpen(false);
          setChapterDropdownOpen(false);
          setGitDrawerOpen(false);
          setSpeedDashboardOpen(false);
          onSetZenMode(true);
        }}
        className="p-1.5 rounded-lg cursor-pointer transition hover:bg-[var(--bg-hover)] shrink-0"
        style={{ color: 'var(--text-muted)' }}
        title={tr('禅模式：隐藏侧栏专注写作', 'Zen Mode')}
        aria-label={tr('禅模式', 'Zen Mode')}
      >
        <Maximize2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );

  if (isTwoRowToolbar) {
    return (
      <header
        className="px-2.5 py-1.5 min-h-12 border-b flex flex-wrap items-center gap-x-2 gap-y-1.5 shrink-0 relative z-20"
        style={{
          borderColor: 'var(--border-ink)',
          background: 'var(--bg-surface)',
        }}
      >
        {/* Row 1: [Sidebar toggle] Chapter title (flex-1 min-w-0 truncate) + [Save state] */}
        <div className="w-full flex items-center justify-between gap-1.5 min-w-0">
          {toolbarLeftCluster}
          {toolbarSaveButton}
        </div>

        {/* Row 2: Compact tool buttons */}
        <div className="w-full flex items-center justify-between gap-1.5 min-w-0 flex-wrap">
          {toolbarEditPreviewToggle}
          {toolbarActionButtons}
        </div>
      </header>
    );
  }

  return (
    <header
      className={`h-12 ${
        isCompactToolbar ? 'px-2.5 gap-1.5' : 'px-3 gap-2'
      } border-b flex items-center justify-between shrink-0 relative z-20`}
      style={{
        borderColor: 'var(--border-ink)',
        background: 'var(--bg-surface)',
      }}
    >
      {toolbarLeftCluster}

      <div
        className={`flex items-center ${
          editorPaneWidth < 1040 ? 'gap-1' : 'gap-1.5'
        } shrink-0 min-w-0`}
      >
        {toolbarSaveButton}
        {toolbarEditPreviewToggle}
        {toolbarActionButtons}
      </div>
    </header>
  );
};
