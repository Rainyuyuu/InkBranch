import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BookMarked, FileText, Plus, Search, X } from 'lucide-react';
import { getPlotStatusLabel, PLOT_STATUS_MAP } from '../../../lib/storyConstants';
import { useI18n } from '../../../store/SettingsContext';
import type { Chapter, TimelineAct } from '../../../types/novel';
import { ActFilterDropdown } from '../../ActFilterDropdown';
import type { ChapterManuscriptStat } from '../WritingChapterSidebar';
import {
  ACT_FILTER_ALL,
  ACT_FILTER_UNASSIGNED,
  CHAPTER_PAGE_SIZE,
  CHAPTER_SEARCH_THRESHOLD,
  computeChapterWindow,
} from './prompterShared';

export interface PrompterChaptersTabProps {
  chapters: Chapter[];
  activeChapterId: string;
  activeChapterIdx: number;
  chapterStats: Record<string, ChapterManuscriptStat>;
  activeWordCount?: number;
  dirtyChapterId: string | null;
  sortedActs: TimelineAct[];
  actMetaMap: Map<string, { act: TimelineAct; color: string; index: number }>;
  chapterActMap: Map<string, string | null>;
  chapterInferredActMap: Map<string, string | null>;
  actChapterCounts: Map<string, number>;
  unassignedActCount: number;
  onSelectChapter: (chapterId: string) => void;
  onAddChapter: () => void;
}

export const PrompterChaptersTab: React.FC<PrompterChaptersTabProps> = ({
  chapters,
  activeChapterId,
  activeChapterIdx,
  chapterStats,
  activeWordCount,
  dirtyChapterId,
  sortedActs,
  actMetaMap,
  chapterActMap,
  chapterInferredActMap,
  actChapterCounts,
  unassignedActCount,
  onSelectChapter,
  onAddChapter,
}) => {
  const { locale, tr } = useI18n();
  const [dirQuery, setDirQuery] = useState('');
  const [dirActFilter, setDirActFilter] = useState<string>(ACT_FILTER_ALL);
  const [dirFilterLimit, setDirFilterLimit] = useState(CHAPTER_PAGE_SIZE);

  const isLargeChapterList = chapters.length > CHAPTER_PAGE_SIZE;
  const showChapterSearch = chapters.length > CHAPTER_SEARCH_THRESHOLD;
  const [dirWindow, setDirWindow] = useState<{ start: number; end: number }>(() =>
    computeChapterWindow(chapters.length, activeChapterIdx, CHAPTER_PAGE_SIZE)
  );

  useEffect(() => {
    if (
      dirActFilter !== ACT_FILTER_ALL &&
      dirActFilter !== ACT_FILTER_UNASSIGNED &&
      !actMetaMap.has(dirActFilter)
    ) {
      setDirActFilter(ACT_FILTER_ALL);
    }
    if (dirActFilter === ACT_FILTER_UNASSIGNED && unassignedActCount === 0) {
      setDirActFilter(ACT_FILTER_ALL);
    }
  }, [actMetaMap, dirActFilter, unassignedActCount]);

  useEffect(() => {
    setDirWindow((prev) => {
      if (chapters.length <= CHAPTER_PAGE_SIZE) {
        return prev.start === 0 && prev.end === chapters.length
          ? prev
          : { start: 0, end: chapters.length };
      }
      const clampedEnd = Math.min(chapters.length, Math.max(prev.end, CHAPTER_PAGE_SIZE));
      const clampedStart = Math.min(prev.start, Math.max(0, clampedEnd - CHAPTER_PAGE_SIZE));
      if (activeChapterIdx >= clampedStart && activeChapterIdx < clampedEnd) {
        return prev.start === clampedStart && prev.end === clampedEnd
          ? prev
          : { start: clampedStart, end: clampedEnd };
      }
      return computeChapterWindow(chapters.length, activeChapterIdx, CHAPTER_PAGE_SIZE);
    });
  }, [activeChapterIdx, chapters.length]);

  useEffect(() => {
    setDirFilterLimit(CHAPTER_PAGE_SIZE);
  }, [dirActFilter, dirQuery]);

  const matchesActFilter = useCallback(
    (chapId: string, filter: string): boolean => {
      if (filter === ACT_FILTER_ALL) return true;
      const resolved = chapterActMap.get(chapId) ?? null;
      if (filter === ACT_FILTER_UNASSIGNED) return resolved === null;
      return resolved === filter;
    },
    [chapterActMap]
  );

  const directorySlice = useMemo(() => {
    const q = dirQuery.trim().toLowerCase();
    const hasFilter = Boolean(q) || dirActFilter !== ACT_FILTER_ALL;
    if (hasFilter) {
      const matched: { chap: Chapter; idx: number }[] = [];
      for (let idx = 0; idx < chapters.length; idx += 1) {
        const chap = chapters[idx];
        if (!matchesActFilter(chap.id, dirActFilter)) continue;
        if (q) {
          const numStr = String(idx + 1);
          const padStr = numStr.padStart(2, '0');
          if (
            !(chap.title || '').toLowerCase().includes(q) &&
            !numStr.includes(q) &&
            !padStr.includes(q)
          ) {
            continue;
          }
        }
        matched.push({ chap, idx });
      }
      return {
        items: matched.slice(0, dirFilterLimit),
        hiddenBefore: 0,
        hiddenAfter: Math.max(0, matched.length - dirFilterLimit),
        totalMatched: matched.length,
        isFiltered: true,
      };
    }
    if (!isLargeChapterList) {
      return {
        items: chapters.map((chap, idx) => ({ chap, idx })),
        hiddenBefore: 0,
        hiddenAfter: 0,
        totalMatched: chapters.length,
        isFiltered: false,
      };
    }
    const start = Math.max(0, Math.min(dirWindow.start, chapters.length));
    const end = Math.max(start, Math.min(dirWindow.end, chapters.length));
    const items: { chap: Chapter; idx: number }[] = [];
    for (let idx = start; idx < end; idx += 1) items.push({ chap: chapters[idx], idx });
    return {
      items,
      hiddenBefore: start,
      hiddenAfter: Math.max(0, chapters.length - end),
      totalMatched: chapters.length,
      isFiltered: false,
    };
  }, [chapters, dirActFilter, dirFilterLimit, dirQuery, dirWindow.end, dirWindow.start, isLargeChapterList, matchesActFilter]);

  const baseTotalWordCount = useMemo(() => {
    let sum = 0;
    for (const chap of chapters) {
      const stat = chapterStats[chap.id];
      if (stat && stat.wordCount > 0) sum += stat.wordCount;
    }
    return sum;
  }, [chapters, chapterStats]);

  const totalWordCount = useMemo(() => {
    if (activeWordCount === undefined) return baseTotalWordCount;
    const storedActiveWords = chapterStats[activeChapterId]?.wordCount ?? 0;
    return Math.max(0, baseTotalWordCount - storedActiveWords + activeWordCount);
  }, [activeWordCount, baseTotalWordCount, activeChapterId, chapterStats]);

  const chapter = { id: activeChapterId };
  const activeChapterWordCount =
    activeWordCount !== undefined ? activeWordCount : (chapterStats[activeChapterId]?.wordCount ?? 0);

  const renderActFilterPills = (selectedAct: string, onSelectAct: (actId: string) => void) => {
    if (sortedActs.length === 0) return null;
    return (
      <ActFilterDropdown
        acts={sortedActs}
        value={selectedAct}
        onChange={onSelectAct}
        totalCount={chapters.length}
        actCounts={actChapterCounts}
        unassignedCount={unassignedActCount}
        unassignedValue={ACT_FILTER_UNASSIGNED}
        allLabel={tr('全部分卷', 'All volumes')}
        align="right"
        compact
      />
    );
  };

  return (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Directory Top Bar */}
          <div className="relative z-20 px-3 pt-2 pb-1.5 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <BookMarked
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: 'var(--accent-indigo)' }}
              />
              <span className="text-[0.88em] font-semibold truncate">
                {tr('全书章节目录', 'Book Chapters')}
              </span>
              <span
                className="font-mono-code text-[0.82em] px-1.5 py-0.2 rounded shrink-0"
                style={{
                  background: 'var(--bg-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                {chapters.length}
              </span>
            </div>
            {renderActFilterPills(dirActFilter, setDirActFilter)}
          </div>

          {/* Quick Search (> 8 chapters) */}
          {showChapterSearch && (
            <div className="px-3 pb-2 shrink-0">
              <div
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border"
                style={{
                  background: 'var(--bg-input)',
                  borderColor: 'var(--border-input)',
                }}
              >
                <Search
                  className="w-3.5 h-3.5 shrink-0"
                  style={{ color: 'var(--text-faint)' }}
                />
                <input
                  type="text"
                  value={dirQuery}
                  onChange={(e) => setDirQuery(e.target.value)}
                  placeholder={tr('快速过滤章节标题或序号…', 'Filter chapters by title or #…')}
                  className="flex-1 min-w-0 bg-transparent text-[0.95em] outline-none"
                  style={{ color: 'var(--text-ink)' }}
                />
                {dirQuery && (
                  <button
                    type="button"
                    onClick={() => setDirQuery('')}
                    className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                    style={{ color: 'var(--text-faint)' }}
                    aria-label={tr('清空搜索', 'Clear filter')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Scrollable Chapter List */}
          <div className="flex-1 min-h-0 overflow-y-auto px-2.5 pb-2 space-y-1">
            {chapters.length === 0 ? (
              <div className="px-4 py-10 flex flex-col items-center justify-center text-center gap-3">
                <BookMarked
                  className="w-8 h-8 opacity-30"
                  style={{ color: 'var(--text-muted)' }}
                />
                <p
                  className="text-[1em] leading-relaxed"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {tr('还没有章节，新建一章开始落笔', 'No chapters yet. Create one to start writing.')}
                </p>
                <button
                  type="button"
                  onClick={onAddChapter}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[0.86em] font-semibold text-white cursor-pointer transition hover:opacity-90"
                  style={{ background: 'var(--accent-indigo)' }}
                >
                  <Plus className="w-4 h-4" />
                  {tr('新建章节', 'New chapter')}
                </button>
              </div>
            ) : directorySlice.items.length === 0 ? (
              <div
                className="px-4 py-8 text-center text-[0.86em] rounded-xl border border-dashed"
                style={{ color: 'var(--text-faint)', borderColor: 'var(--border-ink)' }}
              >
                {tr('未找到匹配的章节', 'No matching chapters found')}
              </div>
            ) : (
              <>
                {directorySlice.hiddenBefore > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setDirWindow((prev) => ({
                        start: Math.max(0, prev.start - CHAPTER_PAGE_SIZE),
                        end: prev.end,
                      }))
                    }
                    className="w-full py-2 px-3 rounded-xl border border-dashed text-[0.86em] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)]"
                    style={{
                      borderColor: 'var(--border-strong)',
                      color: 'var(--accent-indigo)',
                    }}
                  >
                    {tr(
                      `显示更早章节（上方还有 ${directorySlice.hiddenBefore} 章）`,
                      `Show earlier chapters (${directorySlice.hiddenBefore} above)`
                    )}
                  </button>
                )}

                {directorySlice.items.map(({ chap, idx }) => {
                  const isActive = chap.id === chapter.id;
                  const isDirty = chap.id === dirtyChapterId;
                  const stat = chapterStats[chap.id];
                  const wordCount = isActive ? activeChapterWordCount : (stat?.wordCount ?? 0);
                  const hasLinkedFile = Boolean(chap.linkedNotePath) || Boolean(stat?.exists);
                  const statusMeta = PLOT_STATUS_MAP[chap.status] ?? PLOT_STATUS_MAP.draft;
                  const statusLabel = getPlotStatusLabel(chap.status, locale);
                  const targetWords =
                    typeof chap.targetWords === 'number' && chap.targetWords > 0
                      ? chap.targetWords
                      : 0;
                  const progressPct =
                    targetWords > 0
                      ? Math.min(100, Math.round((wordCount / targetWords) * 100))
                      : 0;
                  const goalReached = targetWords > 0 && wordCount >= targetWords;
                  const indexLabel = String(idx + 1).padStart(2, '0');

                  return (
                    <div
                      key={chap.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectChapter(chap.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectChapter(chap.id);
                        }
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg cursor-pointer transition relative overflow-hidden group flex items-center gap-1.5 ${
                        isActive ? '' : 'hover:border-[var(--accent-indigo)]'
                      }`}
                      style={{
                        background: isActive ? 'var(--accent-indigo-soft)' : 'var(--bg-canvas)',
                        border: isActive
                          ? '1px solid color-mix(in srgb, var(--accent-indigo) 34%, transparent)'
                          : '1px solid var(--border-ink)',
                      }}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ background: statusMeta.dotColor }}
                        title={statusLabel}
                      />
                      <span
                        className="font-mono-code text-[0.82em] font-medium shrink-0"
                        style={{
                          color: isActive ? 'var(--accent-indigo)' : 'var(--text-faint)',
                        }}
                      >
                        {indexLabel}
                      </span>
                      <span
                        className={`font-serif-editorial text-[0.95em] font-medium truncate flex-1 min-w-0 ${
                          chap.status === 'cut' ? 'line-through opacity-65' : ''
                        }`}
                        style={{ color: 'var(--text-ink)' }}
                        title={chap.title}
                      >
                        {chap.title || tr('未命名章节', 'Untitled chapter')}
                      </span>
                      {isDirty && (
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: 'var(--accent-amber)' }}
                          title={tr('有未保存修改', 'Unsaved changes')}
                        />
                      )}

                      <div
                        className="flex items-center gap-1.5 shrink-0 text-[0.8em]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <span className="hidden sm:inline opacity-70 shrink-0 whitespace-nowrap">
                          {tr(`${chap.sceneIds.length}场`, `${chap.sceneIds.length}p`)}
                        </span>

                        <span
                          className="font-mono-code shrink-0 whitespace-nowrap"
                          style={{
                            color: goalReached
                              ? 'var(--accent-sage)'
                              : wordCount > 0
                                ? 'var(--text-muted)'
                                : 'var(--text-faint)',
                          }}
                          title={
                            targetWords > 0
                              ? tr(
                                  `当前 ${wordCount.toLocaleString()} / 目标 ${targetWords.toLocaleString()} 字 (${progressPct}%)`,
                                  `${wordCount.toLocaleString()} / ${targetWords.toLocaleString()} goal (${progressPct}%)`
                                )
                              : undefined
                          }
                        >
                          {targetWords > 0
                            ? `${wordCount.toLocaleString()}/${targetWords >= 1000 ? `${Math.round(targetWords / 100) / 10}k` : targetWords}`
                            : tr(`${wordCount.toLocaleString()}字`, `${wordCount.toLocaleString()}`)}
                        </span>

                        {hasLinkedFile && (
                          <span
                            className="inline-flex items-center shrink-0"
                            style={{ color: 'var(--text-faint)' }}
                            title={
                              chap.linkedNotePath
                                ? tr(
                                    `已关联正文：${chap.linkedNotePath}`,
                                    `Linked manuscript: ${chap.linkedNotePath}`
                                  )
                                : tr('已关联正文文件', 'Linked manuscript file')
                            }
                          >
                            <FileText className="w-3 h-3 opacity-65" />
                          </span>
                        )}
                      </div>

                      {targetWords > 0 && wordCount > 0 && (
                        <div
                          className="absolute inset-x-0 bottom-0 h-[2px] pointer-events-none"
                          style={{ background: 'color-mix(in srgb, var(--border-ink) 65%, transparent)' }}
                        >
                          <div
                            className="h-full transition-[width] duration-200"
                            style={{
                              width: `${progressPct}%`,
                              background: goalReached
                                ? 'var(--accent-sage)'
                                : 'var(--accent-indigo)',
                            }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}

                {directorySlice.hiddenAfter > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (directorySlice.isFiltered) {
                        setDirFilterLimit((n) => n + CHAPTER_PAGE_SIZE);
                      } else {
                        setDirWindow((prev) => ({
                          start: prev.start,
                          end: Math.min(chapters.length, prev.end + CHAPTER_PAGE_SIZE),
                        }));
                      }
                    }}
                    className="w-full py-2 px-3 rounded-xl border border-dashed text-[0.86em] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)]"
                    style={{
                      borderColor: 'var(--border-strong)',
                      color: 'var(--accent-indigo)',
                    }}
                  >
                    {tr(
                      `显示更多章节（剩余 ${directorySlice.hiddenAfter} 章）`,
                      `Show more chapters (${directorySlice.hiddenAfter} remaining)`
                    )}
                  </button>
                )}
              </>
            )}
          </div>

          {/* Fixed Bottom Manuscript Summary Bar */}
          <div
            className="px-3 py-2 border-t flex items-center justify-between gap-2 shrink-0"
            style={{
              borderColor: 'var(--border-ink)',
              background: 'var(--bg-canvas)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[0.86em] shrink-0" style={{ color: 'var(--text-muted)' }}>
                {tr('全书正文', 'Manuscript total')}
              </span>
              <span
                className="font-mono-code text-[0.92em] font-semibold truncate"
                style={{ color: 'var(--text-ink)' }}
              >
                {tr(
                  `${totalWordCount.toLocaleString()} 字`,
                  `${totalWordCount.toLocaleString()} chars`
                )}
              </span>
            </div>

            <button
              type="button"
              onClick={onAddChapter}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[0.86em] font-medium text-white cursor-pointer transition hover:opacity-90 shrink-0"
              style={{ background: 'var(--accent-indigo)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              {tr('新建章节', 'New chapter')}
            </button>
          </div>
        </div>
  );
};
