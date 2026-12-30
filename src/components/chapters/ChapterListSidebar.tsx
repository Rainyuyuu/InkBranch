import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookMarked,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  CopyPlus,
  FilePenLine,
  GitCompare,
  GripVertical,
  Layers,
  PenLine,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { getObsidianHost } from '../../lib/hostBridge';
import { countManuscriptWords, resolveChapterActId } from '../../lib/storyAnalytics';
import { PLOT_STATUS_LIST, PLOT_STATUS_MAP, TRACK_COLORS } from '../../lib/storyConstants';
import { useNovel } from '../../store/NovelContext';
import { useI18n } from '../../store/SettingsContext';
import type {
  Chapter,
  Character,
  InspectorTarget,
  NovelData,
  PlotCard,
  PlotStatus,
  TimelineAct,
  TimelineTrack,
} from '../../types/novel';
import { ActFilterDropdown } from '../ActFilterDropdown';
import { useConfirm } from '../ConfirmDialog';
import { useContextMenu } from '../ContextMenu';
import { MentionRichText } from '../MentionField';
import { ActManagerPopover } from './ActManagerPopover';

export type ChapterDragPayload =
  | { kind: 'pool-scene'; sceneId: string }
  | { kind: 'chapter-scene'; sceneId: string; fromChapterId: string }
  | { kind: 'chapter'; chapterId: string };

export type SceneDropIndicator = {
  chapterId: string;
  insertIndex: number;
} | null;

export type ChapterDropIndicator = {
  insertIndex: number;
} | null;

const CHAPTER_PAGE_SIZE = 60;
const ACT_FILTER_ALL = 'all';
const ACT_FILTER_UNASSIGNED = '__unassigned__';

interface ChapterListSidebarProps {
  data?: NovelData;
  mobileVisible?: boolean;
  chapters: Chapter[];
  targetChapter: Chapter | null;
  sceneMap: Map<string, PlotCard>;
  sceneChaptersMap: Map<string, Chapter[]>;
  variantGroupMap: Map<string, PlotCard[]>;
  trackMap: Map<string, TimelineTrack>;
  charMap: Map<string, Character>;
  inspector: InspectorTarget;
  dragPayload: ChapterDragPayload | null;
  sceneDropIndicator: SceneDropIndicator;
  chapterDropIndicator: ChapterDropIndicator;
  copiedChapId: string | null;
  onSelectChapter: (chapterId: string) => void;
  onAddChapter: (title?: string) => void;
  onUpdateChapter: (chapterId: string, patch: Partial<Chapter>) => void;
  onMoveChapter: (chapterId: string, delta: -1 | 1) => void;
  onDeleteChapter: (chapterId: string) => void;
  onAddSceneToChapter: (sceneId: string, chapterId: string, targetIndex?: number) => void;
  onRemoveSceneFromChapter: (sceneId: string, chapterId: string) => void;
  onReorderSceneInChapter: (chapterId: string, sceneId: string, delta: -1 | 1) => void;
  onCreateSceneVariant: (
    sceneId: string,
    targetChapterId?: string,
    insertIndex?: number
  ) => void;
  onOpenVariantCompare: (groupId: string, sceneId: string) => void;
  onInspectScene: (sceneId: string) => void;
  onDragStartPayload: (payload: ChapterDragPayload) => void;
  onDragEnd: () => void;
  onSetSceneDropIndicator: (indicator: SceneDropIndicator) => void;
  onSetChapterDropIndicator: (indicator: ChapterDropIndicator) => void;
  onDropScene: (
    targetChapterId: string,
    insertIndex: number | undefined,
    copyMode: boolean
  ) => void;
  onDropChapter: (insertIndex: number) => void;
  onCopyChapterBrief: (chap: Chapter) => Promise<void>;
  onOpenInWriter: (chapterId: string) => void;
  onOpenObsidianDraft: (chap: Chapter) => Promise<void>;
}

export const ChapterListSidebar: React.FC<ChapterListSidebarProps> = ({
  data,
  mobileVisible = true,
  chapters,
  targetChapter,
  sceneMap,
  sceneChaptersMap,
  variantGroupMap,
  trackMap,
  charMap,
  inspector,
  dragPayload,
  sceneDropIndicator,
  chapterDropIndicator,
  copiedChapId,
  onSelectChapter,
  onAddChapter,
  onUpdateChapter,
  onMoveChapter,
  onDeleteChapter,
  onAddSceneToChapter,
  onRemoveSceneFromChapter,
  onReorderSceneInChapter,
  onCreateSceneVariant,
  onOpenVariantCompare,
  onInspectScene,
  onDragStartPayload,
  onDragEnd,
  onSetSceneDropIndicator,
  onSetChapterDropIndicator,
  onDropScene,
  onDropChapter,
  onCopyChapterBrief,
  onOpenInWriter,
  onOpenObsidianDraft,
}) => {
  const confirm = useConfirm();
  const { tr } = useI18n();
  const { repo } = useNovel();
  const { openContextMenu } = useContextMenu();
  const hasObsidianHost = Boolean(getObsidianHost());
  const [visibleCount, setVisibleCount] = useState(CHAPTER_PAGE_SIZE);
  const [actFilter, setActFilter] = useState<string>(ACT_FILTER_ALL);
  const [expandedChapterIds, setExpandedChapterIds] = useState<Set<string>>(() => new Set());
  const [actMgrOpen, setActMgrOpen] = useState(false);
  const actMgrRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!actMgrOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (actMgrRef.current && !actMgrRef.current.contains(e.target as Node)) {
        setActMgrOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActMgrOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [actMgrOpen]);

  const toggleChapterExpanded = useCallback((chapterId: string) => {
    setExpandedChapterIds((prev) => {
      const next = new Set(prev);
      if (next.has(chapterId)) next.delete(chapterId);
      else next.add(chapterId);
      return next;
    });
  }, []);

  const expandAllChapters = useCallback(() => {
    setExpandedChapterIds(new Set(chapters.map((c) => c.id)));
  }, [chapters]);

  const collapseAllChapters = useCallback(() => {
    setExpandedChapterIds(new Set());
  }, []);

  const novelData = data ?? repo?.data ?? null;

  const sortedActs = useMemo(
    () => (novelData ? [...novelData.acts].sort((a, b) => a.order - b.order) : []),
    [novelData]
  );

  const actMetaMap = useMemo(() => {
    const map = new Map<string, { act: TimelineAct; color: string }>();
    sortedActs.forEach((act, idx) => {
      map.set(act.id, {
        act,
        color: TRACK_COLORS[idx % TRACK_COLORS.length],
      });
    });
    return map;
  }, [sortedActs]);

  const { chapterActMap, actChapterCounts, unassignedActCount } = useMemo(() => {
    const resolvedMap = new Map<string, string | null>();
    const counts = new Map<string, number>();
    let unassigned = 0;

    if (novelData && sortedActs.length > 0) {
      for (const chap of chapters) {
        const resolved = resolveChapterActId(chap, novelData);
        resolvedMap.set(chap.id, resolved);
        if (resolved) {
          counts.set(resolved, (counts.get(resolved) ?? 0) + 1);
        } else {
          unassigned += 1;
        }
      }
    }

    return {
      chapterActMap: resolvedMap,
      actChapterCounts: counts,
      unassignedActCount: unassigned,
    };
  }, [chapters, novelData, sortedActs.length]);

  useEffect(() => {
    if (
      actFilter !== ACT_FILTER_ALL &&
      actFilter !== ACT_FILTER_UNASSIGNED &&
      !actMetaMap.has(actFilter)
    ) {
      setActFilter(ACT_FILTER_ALL);
    }
    if (actFilter === ACT_FILTER_UNASSIGNED && unassignedActCount === 0) {
      setActFilter(ACT_FILTER_ALL);
    }
  }, [actFilter, actMetaMap, unassignedActCount]);

  const filteredChapterEntries = useMemo(() => {
    const entries: { chap: Chapter; chapIdx: number }[] = [];
    for (let i = 0; i < chapters.length; i += 1) {
      const chap = chapters[i];
      if (actFilter !== ACT_FILTER_ALL) {
        const resolved = chapterActMap.get(chap.id) ?? null;
        if (actFilter === ACT_FILTER_UNASSIGNED) {
          if (resolved !== null) continue;
        } else if (resolved !== actFilter) {
          continue;
        }
      }
      entries.push({ chap, chapIdx: i });
    }
    return entries;
  }, [actFilter, chapterActMap, chapters]);

  const selectedFilteredIdx = useMemo(
    () =>
      targetChapter
        ? filteredChapterEntries.findIndex((entry) => entry.chap.id === targetChapter.id)
        : -1,
    [filteredChapterEntries, targetChapter]
  );

  const effectiveVisibleCount =
    selectedFilteredIdx >= 0
      ? Math.min(filteredChapterEntries.length, Math.max(visibleCount, selectedFilteredIdx + 1))
      : Math.min(filteredChapterEntries.length, visibleCount);

  const displayedChapterEntries = useMemo(
    () =>
      filteredChapterEntries.length > effectiveVisibleCount
        ? filteredChapterEntries.slice(0, effectiveVisibleCount)
        : filteredChapterEntries,
    [filteredChapterEntries, effectiveVisibleCount]
  );
  const remainingChapters = filteredChapterEntries.length - displayedChapterEntries.length;

  const loadMoreChapters = useCallback(() => {
    setVisibleCount((prev) =>
      Math.min(
        filteredChapterEntries.length,
        Math.max(prev, effectiveVisibleCount) + CHAPTER_PAGE_SIZE
      )
    );
  }, [filteredChapterEntries.length, effectiveVisibleCount]);

  const handleListScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      if (remainingChapters <= 0) return;
      const el = e.currentTarget;
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 360) {
        loadMoreChapters();
      }
    },
    [remainingChapters, loadMoreChapters]
  );

  const isDraggingScene = Boolean(dragPayload && dragPayload.kind !== 'chapter');
  const isDraggingChapter = dragPayload?.kind === 'chapter';

  const confirmDeleteChapter = (chap: Chapter, detailedMsg: boolean) => {
    void confirm({
      title: tr('删除章节', 'Delete chapter'),
      message: detailedMsg
        ? tr(
            `确定删除章节「${chap.title}」？（里面的情节不会丢失，仍保留在情节库及其他章节）`,
            `Delete chapter "${chap.title}"? (Scenes remain in the scene pool and other chapters.)`
          )
        : tr(
            `确定删除章节「${chap.title}」吗？（情节不会被删除）`,
            `Delete chapter "${chap.title}"? (Scenes will not be deleted.)`
          ),
      confirmText: tr('删除', 'Delete'),
      danger: true,
    }).then((ok) => {
      if (ok) onDeleteChapter(chap.id);
    });
  };

  return (
    <div
      onScroll={handleListScroll}
      className={`${
        mobileVisible ? 'block' : 'hidden md:block'
      } flex-1 overflow-y-auto p-4 sm:p-6 min-w-0`}
    >
      {chapters.length === 0 ? (
        <div className="h-64 flex flex-col items-center justify-center text-center paper-surface rounded-xl p-8">
          <BookMarked
            className="w-10 h-10 mb-3 opacity-35"
            style={{ color: 'var(--accent-indigo)' }}
          />
          <p className="font-serif-editorial font-semibold">
            {tr('还没有编排任何章节', 'No chapters arranged yet')}
          </p>
          <p className="text-xs mt-1 mb-4" style={{ color: 'var(--text-muted)' }}>
            {tr(
              '点击「新建章节」，然后把左侧写好的情节拖进章节里组合成正文目录',
              'Click "New chapter", then drag scenes from the pool on the left to build your table of contents.'
            )}
          </p>
          <button
            onClick={() => onAddChapter(tr('第一章', 'Chapter 1'))}
            className="px-4 py-2 rounded-lg text-xs text-white font-medium cursor-pointer"
            style={{ background: 'var(--accent-indigo)' }}
          >
            {tr('+ 新建第一章', '+ New chapter 1')}
          </button>
        </div>
      ) : (
        <div className="max-w-4xl mx-auto space-y-2">
          {/* Single-Line Volume Filter & Management Bar + Expand/Collapse All */}
          <div className="relative z-20 flex flex-wrap items-center gap-1.5 pb-1 overflow-visible">
            {sortedActs.length > 0 && (
              <ActFilterDropdown
                acts={sortedActs}
                value={actFilter}
                onChange={setActFilter}
                totalCount={chapters.length}
                actCounts={actChapterCounts}
                unassignedCount={unassignedActCount}
                unassignedValue={ACT_FILTER_UNASSIGNED}
                align="left"
              />
            )}

            <div ref={actMgrRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setActMgrOpen((v) => !v)}
                aria-expanded={actMgrOpen}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition whitespace-nowrap"
                style={
                  actMgrOpen
                    ? {
                        background: 'var(--bg-elevated)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-ink)',
                      }
                    : {
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border-ink)',
                        color: 'var(--text-muted)',
                      }
                }
                title={tr('新建、改名、排序或删除分卷', 'Create, rename, reorder, or delete volumes')}
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>{tr('管理分卷', 'Volumes')}</span>
              </button>
              {actMgrOpen && (
                <div className="absolute left-0 top-full mt-1.5 z-50">
                  <ActManagerPopover />
                </div>
              )}
            </div>

            {chapters.length > 0 && (
              <div className="ml-auto flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={expandAllChapters}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] cursor-pointer hover:bg-[var(--bg-hover)] whitespace-nowrap"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <ChevronsUpDown className="w-3 h-3" />
                  <span>{tr('全部展开', 'Expand')}</span>
                </button>
                <button
                  type="button"
                  onClick={collapseAllChapters}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] cursor-pointer hover:bg-[var(--bg-hover)] whitespace-nowrap"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <ChevronsDownUp className="w-3 h-3" />
                  <span>{tr('全部收起', 'Collapse')}</span>
                </button>
              </div>
            )}
          </div>

          {displayedChapterEntries.length === 0 ? (
            <div
              className="paper-surface rounded-xl p-8 text-center space-y-2.5"
              style={{ border: '1px dashed var(--border-strong)' }}
            >
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {tr('该卷下暂无章节。', 'No chapters in this act yet.')}
              </p>
              <button
                type="button"
                onClick={() => setActFilter(ACT_FILTER_ALL)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                style={{
                  background: 'var(--accent-indigo-soft)',
                  color: 'var(--accent-indigo)',
                }}
              >
                {tr('查看全部章节', 'Show all chapters')}
              </button>
            </div>
          ) : null}

          {displayedChapterEntries.map(({ chap, chapIdx }) => {
            const isSelectedChap = targetChapter?.id === chap.id;
            const isSceneDropChapter = isDraggingScene && sceneDropIndicator?.chapterId === chap.id;
            const showChapDropBefore =
              isDraggingChapter && chapterDropIndicator?.insertIndex === chapIdx;
            const showChapDropAfter =
              isDraggingChapter &&
              chapIdx === chapters.length - 1 &&
              chapterDropIndicator?.insertIndex === chapters.length;
            const isBeingDraggedChap =
              dragPayload?.kind === 'chapter' && dragPayload.chapterId === chap.id;

            const scenes = chap.sceneIds
              .map((sid) => sceneMap.get(sid))
              .filter((s): s is NonNullable<typeof s> => Boolean(s));
            const chapWords = countManuscriptWords(chap.draft || '');
            const statusMeta = PLOT_STATUS_MAP[chap.status] ?? PLOT_STATUS_MAP.draft;
            const resolvedActId = chapterActMap.get(chap.id) ?? null;
            const actMeta = resolvedActId ? actMetaMap.get(resolvedActId) : undefined;

            return (
              <div key={chap.id} className="relative">
                {showChapDropBefore && (
                  <div
                    className="h-1 rounded-full mb-2 transition-all"
                    style={{ background: 'var(--accent-indigo)' }}
                  />
                )}

                <div
                  onClick={() => onSelectChapter(chap.id)}
                  onContextMenu={(e) =>
                    openContextMenu(
                      e,
                      [
                        {
                          label: chap.linkedNotePath
                            ? tr('打开正文（内置写作台）', 'Open prose (Manuscript studio)')
                            : tr('写正文（内置写作台）', 'Write prose (Manuscript studio)'),
                          icon: (
                            <PenLine
                              className="w-3.5 h-3.5"
                              style={{ color: 'var(--accent-indigo)' }}
                            />
                          ),
                          onClick: () => onOpenInWriter(chap.id),
                        },
                        {
                          label: tr('复制整章细纲去写作软件', 'Copy chapter brief for writing'),
                          icon: (
                            <Copy
                              className="w-3.5 h-3.5"
                              style={{ color: 'var(--accent-indigo)' }}
                            />
                          ),
                          onClick: () => {
                            void onCopyChapterBrief(chap);
                          },
                        },
                        ...(hasObsidianHost
                          ? [
                              {
                                label: tr(
                                  '在 Obsidian 原生分屏中打开',
                                  'Open in Obsidian native split pane'
                                ),
                                icon: (
                                  <FilePenLine
                                    className="w-3.5 h-3.5"
                                    style={{ color: 'var(--text-muted)' }}
                                  />
                                ),
                                onClick: () => {
                                  void onOpenObsidianDraft(chap);
                                },
                              },
                            ]
                          : []),
                        { type: 'divider' },
                        {
                          label: tr('上移一章', 'Move chapter up'),
                          disabled: chapIdx === 0,
                          icon: <ArrowUp className="w-3.5 h-3.5" />,
                          onClick: () => onMoveChapter(chap.id, -1),
                        },
                        {
                          label: tr('下移一章', 'Move chapter down'),
                          disabled: chapIdx === chapters.length - 1,
                          icon: <ArrowDown className="w-3.5 h-3.5" />,
                          onClick: () => onMoveChapter(chap.id, 1),
                        },
                        {
                          label: tr('新建章节', 'New chapter'),
                          icon: <Plus className="w-3.5 h-3.5" />,
                          onClick: () => onAddChapter(),
                        },
                        { type: 'divider' },
                        {
                          label: tr('删除章节（保留内部情节）', 'Delete chapter (keep plots)'),
                          danger: true,
                          icon: <Trash2 className="w-3.5 h-3.5" />,
                          onClick: () => confirmDeleteChapter(chap, false),
                        },
                      ],
                      tr(`章节：${chap.title}`, `Chapter: ${chap.title}`)
                    )
                  }
                  onDragOver={(e) => {
                    if (!dragPayload) return;
                    e.preventDefault();
                    if (dragPayload.kind === 'chapter') {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const midY = rect.top + rect.height / 2;
                      const insertIndex = e.clientY < midY ? chapIdx : chapIdx + 1;
                      if (chapterDropIndicator?.insertIndex !== insertIndex) {
                        onSetChapterDropIndicator({ insertIndex });
                      }
                      e.dataTransfer.dropEffect = 'move';
                      return;
                    }
                    // Dragging a scene over chapter container (outside specific scene rows -> append at end)
                    e.dataTransfer.dropEffect =
                      dragPayload.kind === 'pool-scene' || e.ctrlKey || e.altKey || e.metaKey
                        ? 'copy'
                        : 'move';
                    if (
                      sceneDropIndicator?.chapterId !== chap.id ||
                      sceneDropIndicator.insertIndex !== scenes.length
                    ) {
                      onSetSceneDropIndicator({ chapterId: chap.id, insertIndex: scenes.length });
                    }
                  }}
                  onDragLeave={(e) => {
                    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                    if (sceneDropIndicator?.chapterId === chap.id) {
                      onSetSceneDropIndicator(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (!dragPayload) return;
                    if (dragPayload.kind === 'chapter') {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const insertIndex = e.clientY < rect.top + rect.height / 2 ? chapIdx : chapIdx + 1;
                      onDropChapter(insertIndex);
                      return;
                    }
                    const insertIdx =
                      sceneDropIndicator?.chapterId === chap.id
                        ? sceneDropIndicator.insertIndex
                        : scenes.length;
                    onDropScene(chap.id, insertIdx, e.ctrlKey || e.altKey || e.metaKey);
                    setExpandedChapterIds((prev) => {
                      if (prev.has(chap.id)) return prev;
                      const next = new Set(prev);
                      next.add(chap.id);
                      return next;
                    });
                  }}
                  className="group/chap paper-surface rounded-xl px-3 py-2 transition-all"
                  style={{
                    opacity: isBeingDraggedChap ? 0.55 : 1,
                    border: isSceneDropChapter
                      ? '2px dashed var(--accent-indigo)'
                      : isSelectedChap
                        ? '1.5px solid var(--accent-indigo)'
                        : '1px solid var(--border-ink)',
                    background: isSceneDropChapter
                      ? 'var(--accent-indigo-soft)'
                      : 'var(--bg-surface)',
                  }}
                >
                  {/* Compact Chapter Header (click row to toggle expand/collapse) */}
                  <div
                    onClick={() => toggleChapterExpanded(chap.id)}
                    className="flex items-center gap-2 justify-between cursor-pointer select-none min-w-0"
                  >
                    <div className="flex items-center gap-1.5 flex-1 min-w-0">
                      <span
                        draggable
                        onClick={(e) => e.stopPropagation()}
                        onDragStart={(e) => {
                          e.stopPropagation();
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', chap.id);
                          onDragStartPayload({ kind: 'chapter', chapterId: chap.id });
                        }}
                        onDragEnd={onDragEnd}
                        className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-grab active:cursor-grabbing shrink-0"
                        style={{ color: 'var(--text-faint)' }}
                        title={tr('拖动调整章节顺序', 'Drag to reorder chapter')}
                      >
                        <GripVertical className="w-3.5 h-3.5" />
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleChapterExpanded(chap.id);
                        }}
                        className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                        style={{ color: 'var(--text-muted)' }}
                        aria-label={expandedChapterIds.has(chap.id) ? tr('收起章节', 'Collapse chapter') : tr('展开章节', 'Expand chapter')}
                      >
                        {expandedChapterIds.has(chap.id) ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <BookMarked
                        className="w-3.5 h-3.5 shrink-0"
                        style={{
                          color: isSelectedChap ? 'var(--accent-indigo)' : 'var(--text-muted)',
                        }}
                      />
                      <input
                        value={chap.title}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => onUpdateChapter(chap.id, { title: e.target.value })}
                        className="font-serif-editorial font-semibold text-sm bg-transparent outline-none min-w-[100px] max-w-[240px] border-b border-transparent focus:border-[var(--border-strong)] truncate"
                        style={{ color: 'var(--text-ink)' }}
                      />
                      {actMeta && (
                        <span
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] shrink-0 max-w-[108px]"
                          style={{
                            background: 'var(--bg-subtle)',
                            color: 'var(--text-muted)',
                          }}
                          title={
                            chap.actId
                              ? tr(`归属卷：${actMeta.act.name}`, `Act: ${actMeta.act.name}`)
                              : tr(
                                  `归属卷（由情节推导）：${actMeta.act.name}`,
                                  `Act (from scenes): ${actMeta.act.name}`
                                )
                          }
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ background: actMeta.color }}
                          />
                          <span className="truncate">{actMeta.act.name.split('·')[0].trim()}</span>
                        </span>
                      )}
                      {!expandedChapterIds.has(chap.id) && scenes.length > 0 && (
                        <span
                          className="hidden lg:inline truncate text-[11px] min-w-0 flex-1"
                          style={{ color: 'var(--text-faint)' }}
                          title={scenes.map((s) => s.title).join(' · ')}
                        >
                          {scenes.map((s) => s.title).join(' · ')}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <span
                        className="text-[10.5px] font-mono-code mr-0.5 whitespace-nowrap"
                        style={{ color: 'var(--text-faint)' }}
                      >
                        {tr(
                          `${scenes.length} 场${chapWords > 0 ? ` · ${chapWords} 字` : ''}`,
                          `${scenes.length}p${chapWords > 0 ? ` · ${chapWords}c` : ''}`
                        )}
                      </span>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenInWriter(chap.id);
                        }}
                        className="px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 cursor-pointer transition hover:opacity-90 text-white whitespace-nowrap"
                        style={{
                          background: 'var(--accent-indigo)',
                        }}
                        title={tr(
                          '在写作工作台打开本章正文',
                          'Open this chapter in Writer'
                        )}
                      >
                        <PenLine className="w-3 h-3" />
                        <span>{tr('写正文', 'Write')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void onCopyChapterBrief(chap);
                        }}
                        className="p-1 rounded-md cursor-pointer transition opacity-55 group-hover/chap:opacity-100 hover:bg-[var(--bg-hover)]"
                        style={{
                          color:
                            copiedChapId === chap.id
                              ? 'var(--accent-sage)'
                              : 'var(--text-muted)',
                        }}
                        title={tr(
                          '复制整章简报（含情节细纲、人物状态与伏笔提醒）',
                          'Copy full chapter brief'
                        )}
                      >
                        {copiedChapId === chap.id ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <select
                        value={chap.status}
                        onChange={(e) =>
                          onUpdateChapter(chap.id, { status: e.target.value as PlotStatus })
                        }
                        className={`px-1.5 py-0.5 rounded text-[10.5px] font-medium outline-none cursor-pointer ${statusMeta.badgeClass} ${
                          chap.status === 'cut' ? 'line-through' : ''
                        }`}
                      >
                        {PLOT_STATUS_LIST.map((st) => (
                          <option key={st.id} value={st.id}>
                            {tr(st.zh, st.en)}
                          </option>
                        ))}
                      </select>

                      <div className="hidden sm:flex items-center gap-0.5 opacity-0 group-hover/chap:opacity-100 transition">
                        {chapIdx > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMoveChapter(chap.id, -1);
                            }}
                            className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                            title={tr('章序上移', 'Move chapter up')}
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                        )}
                        {chapIdx < chapters.length - 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMoveChapter(chap.id, 1);
                            }}
                            className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                            title={tr('章序下移', 'Move chapter down')}
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            confirmDeleteChapter(chap, true);
                          }}
                          className="p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
                          title={tr('删除章节（情节保留）', 'Delete chapter (keep plots)')}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Expanded Body: Composed Plots & Note */}
                  {expandedChapterIds.has(chap.id) && (
                  <div className="space-y-1.5 pt-2 mt-2 border-t" style={{ borderColor: 'var(--border-ink)' }}>
                  <div className="space-y-1.5">
                    {scenes.length === 0 ? (
                      <div
                        className="py-4 px-3 rounded-lg border border-dashed text-center text-xs"
                        style={{
                          borderColor: 'var(--border-strong)',
                          color: 'var(--text-faint)',
                        }}
                      >
                        {tr(
                          '将左侧情节或其他章节中的情节拖拽到此处，组成本章内容',
                          'Drag scenes from the left pool or another chapter here'
                        )}
                      </div>
                    ) : (
                      scenes.map((sc, sIdx) => {
                        const track = trackMap.get(sc.trackId);
                        const linkedChaps = sceneChaptersMap.get(sc.id) ?? [];
                        const isMultiChap = linkedChaps.length > 1;
                        const variantMembers = sc.variantGroupId
                          ? (variantGroupMap.get(sc.variantGroupId) ?? [])
                          : [];
                        const isBeingDraggedScene =
                          dragPayload?.kind === 'chapter-scene' &&
                          dragPayload.sceneId === sc.id &&
                          dragPayload.fromChapterId === chap.id;
                        const showDropBefore =
                          isDraggingScene &&
                          sceneDropIndicator?.chapterId === chap.id &&
                          sceneDropIndicator.insertIndex === sIdx;
                        const showDropAfter =
                          isDraggingScene &&
                          sIdx === scenes.length - 1 &&
                          sceneDropIndicator?.chapterId === chap.id &&
                          sceneDropIndicator.insertIndex === scenes.length;

                        return (
                          <div key={`${chap.id}-${sc.id}`} className="relative">
                            {showDropBefore && (
                              <div
                                className="h-0.5 rounded-full mb-1.5 transition-all"
                                style={{ background: 'var(--accent-indigo)' }}
                              />
                            )}

                            <div
                              draggable
                              onDragStart={(e) => {
                                e.stopPropagation();
                                e.dataTransfer.effectAllowed = 'copyMove';
                                e.dataTransfer.setData('text/plain', sc.id);
                                onDragStartPayload({
                                  kind: 'chapter-scene',
                                  sceneId: sc.id,
                                  fromChapterId: chap.id,
                                });
                              }}
                              onDragEnd={onDragEnd}
                              onDragOver={(e) => {
                                if (!isDraggingScene) return;
                                e.preventDefault();
                                e.stopPropagation();
                                const rect = e.currentTarget.getBoundingClientRect();
                                const insertIndex =
                                  e.clientY < rect.top + rect.height / 2 ? sIdx : sIdx + 1;
                                if (
                                  sceneDropIndicator?.chapterId !== chap.id ||
                                  sceneDropIndicator.insertIndex !== insertIndex
                                ) {
                                  onSetSceneDropIndicator({ chapterId: chap.id, insertIndex });
                                }
                                e.dataTransfer.dropEffect =
                                  dragPayload?.kind === 'pool-scene' ||
                                  e.ctrlKey ||
                                  e.altKey ||
                                  e.metaKey
                                    ? 'copy'
                                    : 'move';
                              }}
                              onDrop={(e) => {
                                if (!isDraggingScene) return;
                                e.preventDefault();
                                e.stopPropagation();
                                const rect = e.currentTarget.getBoundingClientRect();
                                const insertIndex =
                                  e.clientY < rect.top + rect.height / 2 ? sIdx : sIdx + 1;
                                onDropScene(
                                  chap.id,
                                  insertIndex,
                                  e.ctrlKey || e.altKey || e.metaKey
                                );
                              }}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                onInspectScene(sc.id);
                              }}
                              onContextMenu={(e) => {
                                e.stopPropagation();
                                const otherChaptersToJoin: Chapter[] = [];
                                for (const otherCh of chapters) {
                                  if (!otherCh.sceneIds.includes(sc.id)) {
                                    otherChaptersToJoin.push(otherCh);
                                    if (otherChaptersToJoin.length >= 8) break;
                                  }
                                }
                                openContextMenu(
                                  e,
                                  [
                                    {
                                      label: tr('打开情节工作台编辑', 'Edit in plot workbench'),
                                      icon: <FilePenLine className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
                                      onClick: () => onInspectScene(sc.id),
                                    },
                                    {
                                      label: tr('派生平行版', 'Fork parallel version'),
                                      icon: <CopyPlus className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
                                      onClick: () => onCreateSceneVariant(sc.id),
                                    },
                                    ...(variantMembers.length >= 2 && sc.variantGroupId
                                      ? [
                                          {
                                            label: tr(
                                              `平行对比（共 ${variantMembers.length} 版）`,
                                              `Compare parallel versions (${variantMembers.length})`
                                            ),
                                            icon: (
                                              <GitCompare
                                                className="w-3.5 h-3.5"
                                                style={{ color: 'var(--accent-amber)' }}
                                              />
                                            ),
                                            onClick: () => {
                                              if (sc.variantGroupId) {
                                                onOpenVariantCompare(sc.variantGroupId, sc.id);
                                              }
                                            },
                                          },
                                        ]
                                      : []),
                                    ...(otherChaptersToJoin.length > 0
                                      ? [
                                          { type: 'divider' as const },
                                          ...otherChaptersToJoin.map((targetCh) => ({
                                            label: tr(
                                              `同时编入「${targetCh.title}」`,
                                              `Also add to "${targetCh.title}"`
                                            ),
                                            icon: <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-sage)' }} />,
                                            onClick: () => onAddSceneToChapter(sc.id, targetCh.id),
                                          })),
                                        ]
                                      : []),
                                    { type: 'divider' },
                                    {
                                      label: tr('仅从本章移出', 'Remove from this chapter only'),
                                      danger: true,
                                      icon: <X className="w-3.5 h-3.5" />,
                                      onClick: () => onRemoveSceneFromChapter(sc.id, chap.id),
                                    },
                                  ],
                                  tr(`情节：${sc.title}`, `Plot: ${sc.title}`)
                                );
                              }}
                              className="rounded-lg px-2.5 py-1.5 flex items-start gap-1.5 group/sc cursor-grab active:cursor-grabbing transition-opacity"
                              style={{
                                opacity: isBeingDraggedScene ? 0.45 : 1,
                                background: 'var(--bg-elevated)',
                                border:
                                  inspector?.kind === 'plot' && inspector.id === sc.id
                                    ? '1.5px solid var(--accent-indigo)'
                                    : '1px solid var(--border-ink)',
                                borderLeft: `4px solid ${track?.color ?? '#2B4C7E'}`,
                              }}
                              title={tr(
                                '拖动直接调整顺序或跨章移动（按住 Ctrl 拖可保留原章同时加入目标章）· 双击编辑详情',
                                'Drag to reorder or move across chapters (hold Ctrl/Alt to also keep in original chapter) · Double-click to edit'
                              )}
                            >
                              <GripVertical
                                className="w-3.5 h-3.5 mt-0.5 shrink-0 opacity-35 group-hover/sc:opacity-75 transition"
                                style={{ color: 'var(--text-faint)' }}
                              />
                              <span
                                className="font-mono-code text-[11px] font-semibold mt-0.5 w-5 shrink-0 text-center"
                                style={{ color: 'var(--text-faint)' }}
                              >
                                {sIdx + 1}
                              </span>

                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-serif-editorial font-semibold text-sm">
                                    {sc.title}
                                  </span>
                                  {sc.timeLabel && (
                                    <span
                                      className="text-[11px]"
                                      style={{ color: 'var(--text-muted)' }}
                                    >
                                      {sc.timeLabel}
                                    </span>
                                  )}
                                  {isMultiChap && (
                                    <span
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium"
                                      style={{
                                        background: 'var(--accent-indigo-soft)',
                                        color: 'var(--accent-indigo)',
                                      }}
                                      title={tr(
                                        `同一情节同时出现在：${linkedChaps.map((c) => c.title).join('、')}`,
                                        `Same scene appears in: ${linkedChaps.map((c) => c.title).join(', ')}`
                                      )}
                                    >
                                      <Layers className="w-2.5 h-2.5" />
                                      {tr(`共 ${linkedChaps.length} 章`, `${linkedChaps.length} ch.`)}
                                    </span>
                                  )}
                                  {variantMembers.length >= 2 && sc.variantGroupId && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (sc.variantGroupId) {
                                          onOpenVariantCompare(sc.variantGroupId, sc.id);
                                        }
                                      }}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer hover:opacity-85 transition"
                                      style={{
                                        background: 'var(--accent-amber-soft)',
                                        color: 'var(--accent-amber)',
                                      }}
                                      title={tr(
                                        `平行情节（共 ${variantMembers.length} 版：${variantMembers
                                          .map((m) => m.variantLabel || m.title)
                                          .join(' / ')}）· 点击平行对比`,
                                        `Parallel versions (${variantMembers.length}) · Click to compare`
                                      )}
                                    >
                                      <GitCompare className="w-2.5 h-2.5" />
                                      {sc.variantLabel
                                        ? tr(`平行版·${sc.variantLabel}`, `Parallel·${sc.variantLabel}`)
                                        : tr(`平行版 ×${variantMembers.length}`, `Parallel ×${variantMembers.length}`)}
                                    </button>
                                  )}
                                  <div className="flex items-center gap-1 ml-auto">
                                    {sc.characterIds.slice(0, 3).map((cid) => {
                                      const ch = charMap.get(cid);
                                      if (!ch) return null;
                                      return (
                                        <span
                                          key={cid}
                                          className="px-1.5 py-0.2 rounded text-[10px] text-white"
                                          style={{ background: ch.color }}
                                        >
                                          {ch.name}
                                        </span>
                                      );
                                    })}
                                  </div>
                                </div>
                                {sc.summary && (
                                  <div
                                    className="text-[11px] mt-0.5 line-clamp-1"
                                    style={{ color: 'var(--text-muted)' }}
                                  >
                                    <MentionRichText text={sc.summary} />
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center gap-0.5 opacity-0 group-hover/sc:opacity-100 transition shrink-0">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onCreateSceneVariant(sc.id);
                                  }}
                                  className="p-1 rounded hover:bg-[var(--accent-indigo-soft)] cursor-pointer"
                                  style={{ color: 'var(--accent-indigo)' }}
                                  title={tr(
                                    '派生平行版（同一场戏的其他平行版本）',
                                    'Fork parallel version of this scene'
                                  )}
                                >
                                  <CopyPlus className="w-3 h-3" />
                                </button>
                                {sIdx > 0 && (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onReorderSceneInChapter(chap.id, sc.id, -1);
                                    }}
                                    className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                                    title={tr('情节上移', 'Move plot up')}
                                  >
                                    <ArrowUp className="w-3 h-3" />
                                  </button>
                                )}
                                {sIdx < scenes.length - 1 && (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onReorderSceneInChapter(chap.id, sc.id, 1);
                                    }}
                                    className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                                    title={tr('情节下移', 'Move plot down')}
                                  >
                                    <ArrowDown className="w-3 h-3" />
                                  </button>
                                )}
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onRemoveSceneFromChapter(sc.id, chap.id);
                                  }}
                                  className="p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
                                  title={tr(
                                    '仅从本章移出（保留情节及在其他章节中的编排）',
                                    'Remove from this chapter only'
                                  )}
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {showDropAfter && (
                              <div
                                className="h-0.5 rounded-full mt-1.5 transition-all"
                                style={{ background: 'var(--accent-indigo)' }}
                              />
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Chapter Author's Note */}
                  <input
                    value={chap.notes}
                    onChange={(e) => onUpdateChapter(chap.id, { notes: e.target.value })}
                    placeholder={tr(
                      '备注（记一下本章节奏、章末卡点或修改想法…）',
                      'Notes (pacing, cliffhanger, or revision ideas…)'
                    )}
                    className="w-full px-2.5 py-1 rounded-lg text-[11px] outline-none"
                    style={{
                      background: 'var(--bg-canvas)',
                      border: '1px solid var(--border-ink)',
                      color: 'var(--text-ink)',
                    }}
                  />
                  </div>
                  )}
                </div>

                {showChapDropAfter && (
                  <div
                    className="h-1 rounded-full mt-2 transition-all"
                    style={{ background: 'var(--accent-indigo)' }}
                  />
                )}
              </div>
            );
          })}

          {remainingChapters > 0 && (
            <div className="pt-2 pb-4 flex justify-center">
              <button
                type="button"
                onClick={loadMoreChapters}
                className="px-4 py-2 rounded-xl text-xs font-medium cursor-pointer transition hover:bg-[var(--bg-hover)]"
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--text-muted)',
                }}
              >
                {tr(
                  `加载更多章节（剩余 ${remainingChapters} 章）`,
                  `Load more chapters (${remainingChapters} remaining)`
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
