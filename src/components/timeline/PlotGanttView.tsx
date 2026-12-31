import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Eye,
  EyeOff,
  Layers,
  Network,
  SlidersHorizontal,
} from 'lucide-react';
import {
  getPlotSpan,
  getPlotTreeIndex,
  isPlotCardEffectivelyCompleted,
  type PlotSpan,
} from '../../lib/plotTree';
import { resolveChapterActId } from '../../lib/storyAnalytics';
import { useNovel } from '../../store/NovelContext';
import { useI18n } from '../../store/SettingsContext';
import { useWorkbenchUI } from '../../store/WorkbenchUIContext';
import type { Chapter, PlotCard } from '../../types/novel';
import type { CompletedDisplayMode } from '../PlotCanvasView';
import { SceneHoverPreviewTrigger } from '../scenes/SceneHoverPreviewCard';
import { TrackManagerPopover } from './TrackManagerPopover';

export interface PlotGanttViewProps {
  completedMode: CompletedDisplayMode;
  onCycleCompletedMode: () => void;
}

type FlatGanttItem =
  | {
      kind: 'group';
      key: string;
      label: string;
      color: string;
      count: number;
    }
  | {
      kind: 'plot';
      card: PlotCard;
      depth: number;
      hasChildren: boolean;
      isExpanded: boolean;
      span: PlotSpan | null;
      done: number;
      total: number;
      isComplete: boolean;
    };

interface VisibleChapterEntry {
  chapter: Chapter;
  globalIdx: number;
}

const GANTT_ROW_PAGE_SIZE = 100;

const COMPLETED_LABEL: Record<CompletedDisplayMode, { zh: string; en: string }> = {
  show: { zh: '已写完：正常', en: 'Done: Show' },
  dim: { zh: '已写完：淡化', en: 'Done: Dim' },
  hide: { zh: '已写完：隐藏', en: 'Done: Hide' },
};

export const PlotGanttView: React.FC<PlotGanttViewProps> = ({
  completedMode,
  onCycleCompletedMode,
}) => {
  const { tr } = useI18n();
  const { repo, setInspector } = useNovel();
  const { openPlotCanvasAt } = useWorkbenchUI();
  const data = repo?.data;

  const sortedActs = useMemo(
    () => [...(data?.acts ?? [])].sort((a, b) => a.order - b.order),
    [data?.acts]
  );
  const sortedChapters = useMemo(
    () => [...(data?.chapters ?? [])].sort((a, b) => a.order - b.order),
    [data?.chapters]
  );
  const sortedTracks = useMemo(
    () => [...(data?.tracks ?? [])].sort((a, b) => a.order - b.order),
    [data?.tracks]
  );
  const trackMap = useMemo(() => new Map(sortedTracks.map((t) => [t.id, t])), [sortedTracks]);

  const [scale, setScale] = useState<'act' | 'chapter'>(() =>
    (data?.chapters?.length ?? 0) >= 2 ? 'chapter' : 'act'
  );
  const [actFilter, setActFilter] = useState<string>('all');
  const [trackFilter, setTrackFilter] = useState<string>('all');
  const [groupByTrack, setGroupByTrack] = useState(false);
  const [trackMgrOpen, setTrackMgrOpen] = useState(false);
  const trackMgrRef = useRef<HTMLDivElement | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [visibleRowCount, setVisibleRowCount] = useState(GANTT_ROW_PAGE_SIZE);

  useEffect(() => {
    setVisibleRowCount(GANTT_ROW_PAGE_SIZE);
  }, [scale, actFilter, trackFilter, groupByTrack, completedMode]);

  useEffect(() => {
    if (!trackMgrOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (trackMgrRef.current && !trackMgrRef.current.contains(e.target as Node)) {
        setTrackMgrOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTrackMgrOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [trackMgrOpen]);

  // Ensure stale actFilter resets if the act was deleted
  useEffect(() => {
    if (actFilter !== 'all' && !sortedActs.some((a) => a.id === actFilter)) {
      setActFilter('all');
    }
  }, [actFilter, sortedActs]);

  // Ensure stale trackFilter resets if the track was deleted
  useEffect(() => {
    if (trackFilter !== 'all' && !sortedTracks.some((t) => t.id === trackFilter)) {
      setTrackFilter('all');
    }
  }, [trackFilter, sortedTracks]);

  const handleSwitchToChapterScale = useCallback(() => {
    setScale('chapter');
    if (data && sortedChapters.length > 30 && actFilter === 'all' && sortedActs.length > 0) {
      let lastActWithChapters: string | null = null;
      for (let i = sortedChapters.length - 1; i >= 0; i -= 1) {
        const resolved = resolveChapterActId(sortedChapters[i], data);
        if (resolved && sortedActs.some((a) => a.id === resolved)) {
          lastActWithChapters = resolved;
          break;
        }
      }
      setActFilter(lastActWithChapters ?? sortedActs[0].id);
    }
  }, [actFilter, data, sortedActs, sortedChapters]);

  const visibleChapters = useMemo<VisibleChapterEntry[]>(() => {
    const all = sortedChapters.map((chapter, globalIdx) => ({ chapter, globalIdx }));
    if (!data || actFilter === 'all') return all;
    return all.filter((entry) => resolveChapterActId(entry.chapter, data) === actFilter);
  }, [actFilter, data, sortedChapters]);

  const treeIndex = useMemo(() => (data ? getPlotTreeIndex(data) : null), [data]);

  const parentIdsWithChildren = useMemo(() => {
    if (!treeIndex || !data) return [];
    const ids: string[] = [];
    for (const c of data.plotCards) {
      if (treeIndex.progressById.get(c.id)?.hasChildren) {
        ids.push(c.id);
      }
    }
    return ids;
  }, [data, treeIndex]);

  const handleOpenScene = useCallback(
    (cardId: string) => setInspector({ kind: 'plot', id: cardId }),
    [setInspector]
  );

  const handleNavigateEntity = useCallback(
    (target: { kind: 'character' | 'world'; id: string }) => setInspector(target),
    [setInspector]
  );

  const toggleExpand = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const rows = useMemo<FlatGanttItem[]>(() => {
    if (!data || !treeIndex) return [];

    const matchesTrack = (cardId: string): boolean => {
      if (trackFilter === 'all') return true;
      const card = treeIndex.cardById.get(cardId);
      if (!card) return false;
      if (card.trackId === trackFilter) return true;
      const kids = treeIndex.childrenByParent.get(cardId) ?? [];
      return kids.some((k) => matchesTrack(k.id));
    };

    const spanCache = new Map<string, PlotSpan | null>();
    const spanFor = (id: string): PlotSpan | null => {
      if (spanCache.has(id)) return spanCache.get(id)!;
      const s = getPlotSpan(data, id);
      spanCache.set(id, s);
      return s;
    };

    const firstGlobalIdx = visibleChapters[0]?.globalIdx ?? -1;
    const lastGlobalIdx = visibleChapters[visibleChapters.length - 1]?.globalIdx ?? -1;
    const isActScopedChapter = scale === 'chapter' && actFilter !== 'all';

    const matchesActScope = (cardId: string): boolean => {
      if (!isActScopedChapter) return true;
      const card = treeIndex.cardById.get(cardId);
      if (!card) return false;
      const sp = spanFor(cardId);
      if (sp && sp.startChapterIdx >= 0 && sp.endChapterIdx >= sp.startChapterIdx) {
        if (visibleChapters.length === 0) return false;
        const overlaps =
          sp.startChapterIdx <= lastGlobalIdx &&
          sp.endChapterIdx >= firstGlobalIdx &&
          visibleChapters.some(
            (e) => e.globalIdx >= sp.startChapterIdx && e.globalIdx <= sp.endChapterIdx
          );
        if (overlaps) return true;
      } else if (card.actId === actFilter) {
        return true;
      }
      const kids = treeIndex.childrenByParent.get(cardId) ?? [];
      return kids.some((k) => matchesActScope(k.id));
    };

    const sortSiblings = (list: PlotCard[]): PlotCard[] => {
      return [...list].sort((a, b) => {
        const sa = spanFor(a.id);
        const sb = spanFor(b.id);
        const ia =
          scale === 'chapter'
            ? (sa && sa.startChapterIdx >= 0 ? sa.startChapterIdx : 999999)
            : (sa && sa.startActIdx >= 0 ? sa.startActIdx : 999999);
        const ib =
          scale === 'chapter'
            ? (sb && sb.startChapterIdx >= 0 ? sb.startChapterIdx : 999999)
            : (sb && sb.startActIdx >= 0 ? sb.startActIdx : 999999);
        if (ia !== ib) return ia - ib;
        return (a.order ?? 0) - (b.order ?? 0);
      });
    };

    const out: FlatGanttItem[] = [];
    const visit = (card: PlotCard, depth: number) => {
      if (completedMode === 'hide' && isPlotCardEffectivelyCompleted(data, card.id)) return;
      if (!matchesTrack(card.id)) return;
      if (!matchesActScope(card.id)) return;
      const prog = treeIndex.progressById.get(card.id) ?? {
        done: 0,
        total: 1,
        isComplete: false,
        hasChildren: false,
      };
      const kids = sortSiblings(treeIndex.childrenByParent.get(card.id) ?? []);
      const isExpanded = expandedIds.has(card.id);
      out.push({
        kind: 'plot',
        card,
        depth,
        hasChildren: prog.hasChildren,
        isExpanded,
        span: spanFor(card.id),
        done: prog.done,
        total: prog.total,
        isComplete: prog.isComplete,
      });
      if (isExpanded && kids.length > 0) {
        for (const k of kids) {
          visit(k, depth + 1);
        }
      }
    };

    const roots = sortSiblings(treeIndex.childrenByParent.get('__root__') ?? []);
    if (groupByTrack && trackFilter === 'all' && sortedTracks.length > 1) {
      const visibleRoots = roots.filter(
        (r) =>
          !(completedMode === 'hide' && isPlotCardEffectivelyCompleted(data, r.id)) &&
          matchesActScope(r.id)
      );
      const bucketByTrack = new Map<string, PlotCard[]>();
      const unassignedRoots: PlotCard[] = [];
      for (const r of visibleRoots) {
        if (r.trackId && trackMap.has(r.trackId)) {
          const list = bucketByTrack.get(r.trackId);
          if (list) list.push(r);
          else bucketByTrack.set(r.trackId, [r]);
        } else {
          unassignedRoots.push(r);
        }
      }
      for (const track of sortedTracks) {
        const list = bucketByTrack.get(track.id);
        if (!list || list.length === 0) continue;
        out.push({
          kind: 'group',
          key: `track-${track.id}`,
          label: track.name,
          color: track.color,
          count: list.length,
        });
        for (const r of list) visit(r, 0);
      }
      if (unassignedRoots.length > 0) {
        out.push({
          kind: 'group',
          key: 'track-unassigned',
          label: tr('未分配线索', 'Unassigned track'),
          color: 'var(--text-faint)',
          count: unassignedRoots.length,
        });
        for (const r of unassignedRoots) visit(r, 0);
      }
    } else {
      for (const r of roots) {
        visit(r, 0);
      }
    }
    return out;
  }, [
    actFilter,
    completedMode,
    data,
    expandedIds,
    groupByTrack,
    scale,
    sortedTracks,
    tr,
    trackFilter,
    trackMap,
    treeIndex,
    visibleChapters,
  ]);

  // Build chapter act groups for the optional grouping strip in chapter scale
  const chapterActGroups = useMemo(() => {
    if (!data || scale !== 'chapter' || visibleChapters.length === 0) return [];
    const actMap = new Map(sortedActs.map((a) => [a.id, a]));
    const groups: Array<{ key: string; label: string; count: number }> = [];
    for (const entry of visibleChapters) {
      const actId = resolveChapterActId(entry.chapter, data) ?? '__unassigned__';
      const act = actMap.get(actId);
      const label = act ? act.name.split('·')[0].trim() : tr('未分卷', 'Unassigned');
      const last = groups[groups.length - 1];
      if (last && last.key === actId) {
        last.count += 1;
      } else {
        groups.push({ key: actId, label, count: 1 });
      }
    }
    return groups;
  }, [data, scale, sortedActs, tr, visibleChapters]);

  if (!data) return null;

  const colWidth = scale === 'chapter' ? 104 : 148;
  const colCount = scale === 'chapter' ? visibleChapters.length : sortedActs.length;
  const timelineWidth = Math.max(colCount * colWidth, 320);

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
      {/* Top control strip (overflow-visible so TrackManagerPopover never clips) */}
      <div
        className="relative z-20 px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs overflow-visible"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <div
            className="flex rounded-lg p-0.5"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
          >
            <button
              type="button"
              onClick={() => setScale('act')}
              className="px-2.5 py-1 rounded-md cursor-pointer transition whitespace-nowrap"
              style={{
                background: scale === 'act' ? 'var(--bg-elevated)' : 'transparent',
                color: scale === 'act' ? 'var(--text-ink)' : 'var(--text-muted)',
                fontWeight: scale === 'act' ? 600 : 450,
              }}
            >
              {tr('按卷', 'By act')}
            </button>
            <button
              type="button"
              onClick={handleSwitchToChapterScale}
              className="px-2.5 py-1 rounded-md cursor-pointer transition whitespace-nowrap"
              style={{
                background: scale === 'chapter' ? 'var(--bg-elevated)' : 'transparent',
                color: scale === 'chapter' ? 'var(--text-ink)' : 'var(--text-muted)',
                fontWeight: scale === 'chapter' ? 600 : 450,
              }}
            >
              {tr('按章', 'By chapter')}
            </button>
          </div>

          {scale === 'chapter' && sortedActs.length > 0 && (
            <select
              value={actFilter}
              onChange={(e) => setActFilter(e.target.value)}
              className="px-2.5 py-1 rounded-lg text-xs outline-none cursor-pointer"
              style={{
                background: actFilter !== 'all' ? 'var(--bg-elevated)' : 'var(--bg-subtle)',
                border: `1px solid ${actFilter !== 'all' ? 'var(--border-strong)' : 'var(--border-ink)'}`,
                color: 'var(--text-ink)',
              }}
              aria-label={tr('筛选分卷', 'Filter act')}
              title={tr('章节较多时可聚焦查看单卷章节', 'Focus on a single volume in chapter mode')}
            >
              <option value="all">{tr('全部分卷（全部章节）', 'All volumes')}</option>
              {sortedActs.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}

          <select
            value={trackFilter}
            onChange={(e) => setTrackFilter(e.target.value)}
            className="px-2.5 py-1 rounded-lg text-xs outline-none cursor-pointer"
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-ink)',
              color: 'var(--text-ink)',
            }}
            aria-label={tr('筛选线索', 'Filter track')}
          >
            <option value="all">{tr('全部线索', 'All tracks')}</option>
            {sortedTracks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <div ref={trackMgrRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setTrackMgrOpen((v) => !v)}
              aria-expanded={trackMgrOpen}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs cursor-pointer transition whitespace-nowrap"
              style={
                trackMgrOpen
                  ? {
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-ink)',
                      fontWeight: 500,
                    }
                  : {
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-ink)',
                      color: 'var(--text-muted)',
                    }
              }
              title={tr('新建、改名、换色、排序或删除线索', 'Create, rename, recolor, reorder, or delete tracks')}
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>{tr('管理线索', 'Tracks')}</span>
            </button>
            {trackMgrOpen && (
              <div className="absolute left-0 top-full mt-1.5 z-50">
                <TrackManagerPopover mode="manage" />
              </div>
            )}
          </div>

          {trackFilter === 'all' && sortedTracks.length > 1 && (
            <button
              type="button"
              onClick={() => setGroupByTrack((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg cursor-pointer transition whitespace-nowrap"
              style={{
                background: groupByTrack ? 'var(--bg-elevated)' : 'var(--bg-subtle)',
                border: `1px solid ${groupByTrack ? 'var(--border-strong)' : 'var(--border-ink)'}`,
                color: groupByTrack ? 'var(--text-ink)' : 'var(--text-muted)',
                fontWeight: groupByTrack ? 600 : 450,
              }}
              title={tr('按主线 / 支线 / 暗线分组对照查看', 'Group root plots by story track')}
            >
              <Layers className="w-3 h-3 shrink-0" />
              <span>{tr('按线索分组', 'Group by track')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onCycleCompletedMode}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap"
            style={{
              background: completedMode !== 'show' ? 'var(--bg-elevated)' : 'var(--bg-subtle)',
              border: '1px solid var(--border-ink)',
              color: completedMode !== 'show' ? 'var(--text-ink)' : 'var(--text-muted)',
              fontWeight: completedMode !== 'show' ? 600 : 450,
            }}
          >
            {completedMode === 'hide' ? (
              <EyeOff className="w-3 h-3 shrink-0" />
            ) : (
              <Eye className="w-3 h-3 shrink-0" />
            )}
            <span>{tr(COMPLETED_LABEL[completedMode].zh, COMPLETED_LABEL[completedMode].en)}</span>
          </button>
        </div>

        {parentIdsWithChildren.length > 0 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setExpandedIds(new Set(parentIdsWithChildren))}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg cursor-pointer hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-muted)' }}
            >
              <ChevronsUpDown className="w-3 h-3" />
              <span>{tr('全部展开', 'Expand all')}</span>
            </button>
            <button
              type="button"
              onClick={() => setExpandedIds(new Set())}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg cursor-pointer hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-muted)' }}
            >
              <ChevronsDownUp className="w-3 h-3" />
              <span>{tr('全部收起', 'Collapse all')}</span>
            </button>
          </div>
        )}
      </div>

      {/* Scrollable Gantt Grid */}
      {rows.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 p-8 text-center">
          <Layers className="w-7 h-7 opacity-30" />
          <p className="text-xs" style={{ color: 'var(--text-faint)' }}>
            {tr('当前筛选下暂无情节，试试切换线索或显示已写完情节。', 'No plots match current filters.')}
          </p>
        </div>
      ) : (
        <div className="relative z-0 flex-1 min-h-0 overflow-auto">
          <div className="min-w-max">
            {/* Sticky Column Header */}
            <div
              className="sticky top-0 z-20 flex border-b"
              style={{
                borderColor: 'var(--border-ink)',
                background: 'var(--bg-surface)',
              }}
            >
              <div
                className="sticky left-0 z-30 w-56 sm:w-64 shrink-0 px-3.5 py-2 border-r flex items-center text-[11.5px] font-semibold"
                style={{
                  borderColor: 'var(--border-ink)',
                  background: 'var(--bg-surface)',
                  color: 'var(--text-muted)',
                }}
              >
                {tr('情节（可展开子层级）', 'Plot hierarchy')}
              </div>

              <div className="flex flex-col" style={{ width: timelineWidth }}>
                {scale === 'chapter' && chapterActGroups.length > 0 && (
                  <div className="flex border-b" style={{ borderColor: 'var(--border-ink)' }}>
                    {chapterActGroups.map((g) => (
                      <div
                        key={g.key}
                        className="px-2 py-0.5 text-[10.5px] font-medium truncate border-r flex items-center gap-1"
                        style={{
                          width: g.count * colWidth,
                          borderColor: 'var(--border-ink)',
                          color: 'var(--text-faint)',
                        }}
                      >
                        <span className="truncate">{g.label}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex">
                  {colCount === 0 ? (
                    <div
                      className="px-3 py-2 text-[11px]"
                      style={{ color: 'var(--text-faint)' }}
                    >
                      {scale === 'chapter'
                        ? tr('尚未创建章节，可切回「按卷」查看', 'No chapters yet — switch to "By act"')
                        : tr('尚未创建分卷', 'No acts yet')}
                    </div>
                  ) : scale === 'chapter' ? (
                    visibleChapters.map(({ chapter: ch, globalIdx }) => (
                      <div
                        key={ch.id}
                        className="px-2 py-1.5 text-[11px] font-medium truncate border-r text-center"
                        style={{
                          width: colWidth,
                          borderColor: 'var(--border-ink)',
                          color: 'var(--text-muted)',
                        }}
                        title={ch.title}
                      >
                        <span className="font-mono-code text-[10px] mr-1 opacity-60">
                          {String(globalIdx + 1).padStart(2, '0')}
                        </span>
                        {ch.title.replace(/^第.{1,5}章\s*[·・:：]?\s*/, '').trim() || ch.title}
                      </div>
                    ))
                  ) : (
                    sortedActs.map((act) => (
                      <div
                        key={act.id}
                        className="px-2.5 py-2 text-[11.5px] font-medium truncate border-r flex items-center gap-1.5"
                        style={{
                          width: colWidth,
                          borderColor: 'var(--border-ink)',
                          color: 'var(--text-ink)',
                        }}
                        title={act.name}
                      >
                        <span className="truncate">{act.name}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Plot Rows */}
            <div className="divide-y" style={{ borderColor: 'var(--border-ink)' }}>
              {rows.slice(0, visibleRowCount).map((row) => {
                if (row.kind === 'group') {
                  return (
                    <div
                      key={row.key}
                      className="flex items-stretch h-7"
                      style={{
                        background: 'var(--bg-subtle)',
                        borderColor: 'var(--border-ink)',
                      }}
                    >
                      <div
                        className="sticky left-0 z-10 w-56 sm:w-64 shrink-0 px-3 border-r flex items-center gap-1.5 min-w-0"
                        style={{
                          borderColor: 'var(--border-ink)',
                          background: 'var(--bg-subtle)',
                        }}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: row.color }}
                        />
                        <span
                          className="text-[11px] font-semibold truncate"
                          style={{ color: 'var(--text-ink)' }}
                        >
                          {row.label}
                        </span>
                        <span
                          className="text-[10px] font-mono-code shrink-0"
                          style={{ color: 'var(--text-faint)' }}
                        >
                          {row.count}
                        </span>
                      </div>
                      <div className="flex-1" style={{ width: timelineWidth }} />
                    </div>
                  );
                }

                const { card, depth, hasChildren, isExpanded, span, done, total, isComplete } = row;
                const track = trackMap.get(card.trackId);
                const barColor = isComplete
                  ? 'var(--accent-sage)'
                  : (track?.color ?? 'var(--accent-indigo)');
                const isDimmed = completedMode === 'dim' && isComplete;

                let startIdx = -1;
                let endIdx = -1;
                let clippedLeft = false;
                let clippedRight = false;
                let spanLabel = '';

                if (scale === 'chapter') {
                  const gStart = span?.startChapterIdx ?? -1;
                  const gEnd = span?.endChapterIdx ?? -1;
                  if (visibleChapters.length > 0 && gStart >= 0 && gEnd >= gStart) {
                    const localStart = visibleChapters.findIndex((e) => e.globalIdx >= gStart);
                    let localEnd = -1;
                    for (let i = visibleChapters.length - 1; i >= 0; i -= 1) {
                      if (visibleChapters[i].globalIdx <= gEnd) {
                        localEnd = i;
                        break;
                      }
                    }
                    if (localStart >= 0 && localEnd >= localStart) {
                      startIdx = localStart;
                      endIdx = localEnd;
                      clippedLeft = gStart < visibleChapters[0].globalIdx;
                      clippedRight = gEnd > visibleChapters[visibleChapters.length - 1].globalIdx;
                      spanLabel =
                        gStart === gEnd
                          ? tr(`第${gStart + 1}章`, `Ch.${gStart + 1}`)
                          : tr(`第${gStart + 1}~${gEnd + 1}章`, `Ch.${gStart + 1}-${gEnd + 1}`);
                    }
                  }
                } else {
                  startIdx = span?.startActIdx ?? -1;
                  endIdx = span?.endActIdx ?? -1;
                  if (startIdx >= 0) {
                    spanLabel = sortedActs[startIdx]?.name.split('·')[0].trim() ?? '';
                  }
                }

                const hasBar = colCount > 0 && startIdx >= 0 && endIdx >= startIdx;
                const barLeft = hasBar ? startIdx * colWidth + (clippedLeft ? 0 : 6) : 0;
                const barWidth = hasBar
                  ? Math.max(
                      colWidth - (clippedLeft ? 0 : 6) - (clippedRight ? 0 : 6),
                      (endIdx - startIdx + 1) * colWidth -
                        (clippedLeft ? 0 : 6) -
                        (clippedRight ? 0 : 6)
                    )
                  : 0;
                const ratioPct = total > 0 ? Math.round((done / total) * 100) : 0;
                const radiusClass = `${clippedLeft ? 'rounded-l-sm' : 'rounded-l-full'} ${
                  clippedRight ? 'rounded-r-sm' : 'rounded-r-full'
                }`;
                const barDisplayLabel = `${clippedLeft ? '← ' : ''}${
                  isComplete
                    ? `${spanLabel} · ${tr('已写完', 'Done')}`
                    : hasChildren
                      ? `${spanLabel} · ${done}/${total}`
                      : spanLabel
                }${clippedRight ? ' →' : ''}`;

                return (
                  <div
                    key={card.id}
                    className="group flex items-stretch h-[42px] transition hover:bg-[var(--bg-hover)]"
                    style={{
                      opacity: isDimmed ? 0.5 : 1,
                      borderColor: 'var(--border-ink)',
                    }}
                  >
                    {/* Sticky left plot label cell */}
                    <div
                      className="sticky left-0 z-10 w-56 sm:w-64 shrink-0 px-2.5 border-r flex items-center gap-1.5 min-w-0"
                      style={{
                        borderColor: 'var(--border-ink)',
                        background: 'var(--bg-surface)',
                        paddingLeft: `${10 + depth * 16}px`,
                      }}
                    >
                      {hasChildren ? (
                        <button
                          type="button"
                          onClick={() => toggleExpand(card.id)}
                          className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                          style={{ color: 'var(--text-muted)' }}
                          aria-label={isExpanded ? tr('收起子情节', 'Collapse') : tr('展开子情节', 'Expand')}
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </button>
                      ) : (
                        <span className="w-4 shrink-0" />
                      )}

                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ background: barColor }}
                      />

                      <button
                        type="button"
                        onClick={() => handleOpenScene(card.id)}
                        className="text-xs font-serif-editorial font-medium truncate flex-1 min-w-0 text-left cursor-pointer hover:underline"
                        style={{ color: 'var(--text-ink)' }}
                        title={card.title}
                      >
                        {card.title}
                      </button>

                      {hasChildren && (
                        <span
                          className="text-[10px] font-mono-code px-1 py-0.5 rounded shrink-0 inline-flex items-center gap-0.5"
                          style={
                            isComplete
                              ? {
                                  background: 'var(--accent-sage-soft)',
                                  color: 'var(--accent-sage)',
                                }
                              : {
                                  background: 'var(--bg-subtle)',
                                  color: 'var(--text-muted)',
                                }
                          }
                        >
                          {isComplete && <Check className="w-2.5 h-2.5" />}
                          {done}/{total}
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => openPlotCanvasAt(card.id)}
                        className="p-1 rounded opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0 transition"
                        style={{ color: 'var(--accent-indigo)' }}
                        title={tr('在子画布中查看/拆细', 'Open in sub-canvas')}
                        aria-label={tr('在子画布中查看/拆细', 'Open in sub-canvas')}
                      >
                        <Network className="w-3 h-3" />
                      </button>
                    </div>

                    {/* Right Gantt Timeline Track */}
                    <div
                      className="relative flex items-center"
                      style={{ width: timelineWidth }}
                    >
                      {/* Subtle CSS gridlines (single element instead of colCount DOM nodes per row) */}
                      {colCount > 0 && (
                        <div
                          className="absolute inset-0 pointer-events-none"
                          style={{
                            backgroundImage: `repeating-linear-gradient(to right, transparent 0, transparent ${colWidth - 1}px, color-mix(in srgb, var(--border-ink) 55%, transparent) ${colWidth - 1}px, color-mix(in srgb, var(--border-ink) 55%, transparent) ${colWidth}px)`,
                            backgroundSize: `${colWidth}px 100%`,
                          }}
                        />
                      )}

                      {hasBar ? (
                        <SceneHoverPreviewTrigger
                          card={card}
                          data={data}
                          onOpenScene={handleOpenScene}
                          onNavigateEntity={handleNavigateEntity}
                        >
                          <button
                            type="button"
                            onClick={() => handleOpenScene(card.id)}
                            className={`relative z-10 h-6 overflow-hidden flex items-center px-2.5 text-[11px] font-medium cursor-pointer transition hover:brightness-95 border ${radiusClass}`}
                            style={{
                              marginLeft: barLeft,
                              width: barWidth,
                              borderColor: `color-mix(in srgb, ${barColor} 45%, transparent)`,
                              background: `color-mix(in srgb, ${barColor} 14%, var(--bg-elevated))`,
                              color: 'var(--text-ink)',
                            }}
                          >
                            {/* Proportional completion fill */}
                            <span
                              className="absolute inset-y-0 left-0 pointer-events-none transition-[width]"
                              style={{
                                width: `${ratioPct}%`,
                                background: `color-mix(in srgb, ${barColor} 32%, transparent)`,
                              }}
                            />
                            <span className="relative truncate">{barDisplayLabel}</span>
                          </button>
                        </SceneHoverPreviewTrigger>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleOpenScene(card.id)}
                          className="relative z-10 ml-3 px-2 py-0.5 rounded-full text-[10.5px] cursor-pointer border border-dashed"
                          style={{
                            borderColor: 'var(--border-strong)',
                            color: 'var(--text-faint)',
                          }}
                        >
                          {tr('待编排', 'Unscheduled')}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {rows.length > visibleRowCount && (
                <div
                  className="sticky left-0 flex items-center gap-2 px-3.5 py-2.5 text-xs"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <button
                    type="button"
                    onClick={() => setVisibleRowCount((c) => c + GANTT_ROW_PAGE_SIZE)}
                    className="px-3 py-1 rounded-lg border cursor-pointer transition hover:bg-[var(--bg-hover)] font-medium"
                    style={{
                      background: 'var(--bg-elevated)',
                      borderColor: 'var(--border-ink)',
                      color: 'var(--text-ink)',
                    }}
                  >
                    {tr(
                      `显示更多情节（剩余 ${rows.length - visibleRowCount} 条）`,
                      `Show more plots (${rows.length - visibleRowCount} remaining)`
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleRowCount(rows.length)}
                    className="px-2.5 py-1 rounded-lg cursor-pointer transition hover:bg-[var(--bg-hover)]"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    {tr(`显示全部 ${rows.length} 条`, `Show all ${rows.length}`)}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
