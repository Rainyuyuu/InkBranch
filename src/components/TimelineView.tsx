import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  Filter,
  Flag,
  Inbox,
  Pencil,
  Plus,
  RotateCcw,
  Users,
} from 'lucide-react';
import { isSceneUnassigned } from '../lib/storyAnalytics';
import { PLOT_STATUS_LIST, suggestWhatIfBranchName } from '../lib/storyConstants';
import { useNovel } from '../store/NovelContext';
import { useI18n, useSettings } from '../store/SettingsContext';
import type { PlotCard, PlotStatus, TimelineAct, TimelineTrack } from '../types/novel';
import { useContextMenu, useSceneContextMenu } from './ContextMenu';
import { AxisConfigModal } from './timeline/AxisConfigModal';
import { TimelineColumnHeader } from './timeline/TimelineColumnHeader';
import { TimelineMatrixCell } from './timeline/TimelineMatrixCell';
import { TimelineRowHeader } from './timeline/TimelineRowHeader';
import { TimelineDimContext } from './timeline/TimelineSceneCard';
import { TimelineUnassignedDrawer } from './timeline/TimelineUnassignedDrawer';
import {
  INITIAL_TIMELINE_FILTERS,
  type ChapterFilterState,
  type DensityMode,
  type SceneForeInfo,
  type TimelineFilterState,
} from './timeline/types';

export interface TimelineViewProps {
  embedded?: boolean;
  showUnassignedPool?: boolean;
  onCloseUnassignedPool?: () => void;
}

const EMPTY_CARDS: PlotCard[] = [];

export const TimelineView: React.FC<TimelineViewProps> = ({
  embedded = false,
  showUnassignedPool = false,
  onCloseUnassignedPool,
}) => {
  const {
    repo,
    inspector,
    setInspector,
    updateAxisLabels,
    addAct,
    updateAct,
    moveAct,
    deleteAct,
    addTrack,
    updateTrack,
    moveTrack,
    deleteTrack,
    addPlotCard,
    updatePlotCard,
    updateNovel,
    openWhatIfModal,
  } = useNovel();

  const { settings } = useSettings();
  const { locale, tr } = useI18n();
  const { openContextMenu } = useContextMenu();
  const openSceneMenu = useSceneContextMenu();

  const [density, setDensity] = useState<DensityMode>(settings.defaultTimelineDensity);
  useEffect(() => {
    setDensity(settings.defaultTimelineDensity);
  }, [settings.defaultTimelineDensity]);

  const [dimLocked, setDimLocked] = useState(false);
  const [dimmedTrackIds, setDimmedTrackIds] = useState<Set<string>>(new Set());
  const [collapsedCols, setCollapsedCols] = useState<Set<string>>(new Set());
  const [collapsedRows, setCollapsedRows] = useState<Set<string>>(new Set());

  const [dragCardId, setDragCardId] = useState<string | null>(null);
  const [dragOverCell, setDragOverCell] = useState<string | null>(null);
  const [axisModalOpen, setAxisModalOpen] = useState(false);
  const [editingActId, setEditingActId] = useState<string | null>(null);
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<TimelineFilterState>(INITIAL_TIMELINE_FILTERS);

  const data = repo?.data;
  const colLabel = data?.axisLabels?.columnLabel || tr('卷 / 篇章', 'Act / Volume');
  const rowLabel = data?.axisLabels?.rowLabel || tr('线索 / 视角', 'Track / POV');

  const sortedActs = useMemo(
    () => (data ? [...data.acts].sort((a, b) => a.order - b.order) : []),
    [data]
  );
  const sortedTracks = useMemo(
    () => (data ? [...data.tracks].sort((a, b) => a.order - b.order) : []),
    [data]
  );

  const charMap = useMemo(
    () => new Map((data?.characters ?? []).map((c) => [c.id, c])),
    [data?.characters]
  );
  const worldMap = useMemo(
    () => new Map((data?.worldEntries ?? []).map((w) => [w.id, w])),
    [data?.worldEntries]
  );

  // Map sceneId -> assigned chapter title
  const sceneChapterMap = useMemo(() => {
    const map = new Map<string, string>();
    const chapters = [...(data?.chapters ?? [])].sort((a, b) => a.order - b.order);
    for (const ch of chapters) {
      for (const sid of ch.sceneIds) {
        map.set(sid, ch.title);
      }
    }
    return map;
  }, [data?.chapters]);

  // Map sceneId -> foreshadowing count & open count
  const sceneForeMap = useMemo(() => {
    const map = new Map<string, SceneForeInfo>();
    for (const t of data?.foreshadowings ?? []) {
      for (const m of t.milestones) {
        const cur = map.get(m.sceneId) ?? { total: 0, open: 0 };
        cur.total += 1;
        if (t.status === 'open') cur.open += 1;
        map.set(m.sceneId, cur);
      }
    }
    return map;
  }, [data?.foreshadowings]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const p of data?.plotCards ?? []) {
      for (const tg of p.tags) {
        if (tg.trim()) set.add(tg.trim());
      }
    }
    return Array.from(set);
  }, [data?.plotCards]);

  // Precompute act/track totals and filtered cell card lists for React.memo stability
  const { actSceneCounts, trackSceneCounts, cellCardsMap } = useMemo(() => {
    const actCounts = new Map<string, number>();
    const trackCounts = new Map<string, number>();
    const cells = new Map<string, PlotCard[]>();

    for (const c of data?.plotCards ?? []) {
      if (c.actId) actCounts.set(c.actId, (actCounts.get(c.actId) ?? 0) + 1);
      if (c.trackId) trackCounts.set(c.trackId, (trackCounts.get(c.trackId) ?? 0) + 1);

      if (!c.actId || !c.trackId) continue;
      if (filters.charId !== 'all' && !c.characterIds.includes(filters.charId)) continue;
      if (filters.worldId !== 'all' && !c.worldIds.includes(filters.worldId)) continue;
      if (filters.status !== 'all' && c.status !== filters.status) continue;
      if (filters.tag !== 'all' && !c.tags.includes(filters.tag)) continue;
      if (filters.chapState === 'assigned' && !sceneChapterMap.has(c.id)) continue;
      if (filters.chapState === 'unassigned' && sceneChapterMap.has(c.id)) continue;
      if (filters.foreOnly && (sceneForeMap.get(c.id)?.total ?? 0) === 0) continue;

      const key = `${c.actId}::${c.trackId}`;
      const bucket = cells.get(key);
      if (bucket) bucket.push(c);
      else cells.set(key, [c]);
    }

    for (const list of cells.values()) {
      list.sort((a, b) => a.order - b.order);
    }

    return {
      actSceneCounts: actCounts,
      trackSceneCounts: trackCounts,
      cellCardsMap: cells,
    };
  }, [data?.plotCards, filters, sceneChapterMap, sceneForeMap]);

  const unassignedScenes = useMemo(() => {
    if (!data) return [];
    return data.plotCards.filter((c) => isSceneUnassigned(c, data));
  }, [data]);

  const activeFilterCount =
    (filters.charId !== 'all' ? 1 : 0) +
    (filters.worldId !== 'all' ? 1 : 0) +
    (filters.status !== 'all' ? 1 : 0) +
    (filters.tag !== 'all' ? 1 : 0) +
    (filters.chapState !== 'all' ? 1 : 0) +
    (filters.foreOnly ? 1 : 0);

  const updateFilters = useCallback((patch: Partial<TimelineFilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetFilters = useCallback(() => {
    setFilters(INITIAL_TIMELINE_FILTERS);
  }, []);

  const toggleCol = useCallback((id: string) => {
    setCollapsedCols((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleRow = useCallback((id: string) => {
    setCollapsedRows((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleDimTrack = useCallback((trackId: string) => {
    setDimmedTrackIds((prev) => {
      const next = new Set(prev);
      if (next.has(trackId)) next.delete(trackId);
      else next.add(trackId);
      return next;
    });
  }, []);

  const soloTrack = useCallback(
    (trackId: string) => {
      setDimmedTrackIds((prev) => {
        const otherIds = sortedTracks.filter((t) => t.id !== trackId).map((t) => t.id);
        const alreadySolo =
          !prev.has(trackId) && otherIds.length > 0 && otherIds.every((id) => prev.has(id));
        if (alreadySolo) {
          return new Set();
        }
        return new Set(otherIds);
      });
    },
    [sortedTracks]
  );

  const restoreAllDimmed = useCallback(() => {
    setDimmedTrackIds(new Set());
    setDimLocked(false);
  }, []);

  const dimContextValue = useMemo(() => ({ dimLocked }), [dimLocked]);

  const handleExpandCollapsed = useCallback(
    (actId: string, trackId: string, colCollapsed: boolean, rowCollapsed: boolean) => {
      if (colCollapsed) toggleCol(actId);
      if (rowCollapsed) toggleRow(trackId);
    },
    [toggleCol, toggleRow]
  );

  const handleDragStartCard = useCallback((cardId: string) => {
    setDragCardId(cardId);
  }, []);

  const handleDragEndCard = useCallback(() => {
    setDragCardId(null);
    setDragOverCell(null);
  }, []);

  const handleDragOverCell = useCallback((cellKey: string) => {
    setDragOverCell((cur) => (cur === cellKey ? cur : cellKey));
  }, []);

  const handleDragLeaveCell = useCallback((cellKey: string) => {
    setDragOverCell((cur) => (cur === cellKey ? null : cur));
  }, []);

  const handleDropToCell = useCallback(
    (actId: string, trackId: string) => {
      if (!dragCardId || !data) return;
      const cellCount = data.plotCards.filter(
        (c) => c.actId === actId && c.trackId === trackId && c.id !== dragCardId
      ).length;
      updatePlotCard(dragCardId, { actId, trackId, order: cellCount });
      setDragCardId(null);
      setDragOverCell(null);
    },
    [dragCardId, data, updatePlotCard]
  );

  const handleSelectCard = useCallback(
    (cardId: string) => {
      setInspector({ kind: 'plot', id: cardId });
    },
    [setInspector]
  );

  const handleAddSceneInCell = useCallback(
    (actId: string, trackId: string) => {
      addPlotCard({ actId, trackId });
    },
    [addPlotCard]
  );

  const handleForkWhatIf = useCallback(
    (card: PlotCard) => {
      openWhatIfModal(card.title, suggestWhatIfBranchName(card.title, locale));
    },
    [locale, openWhatIfModal]
  );

  const handleCellContextMenu = useCallback(
    (e: React.MouseEvent, act: TimelineAct, track: TimelineTrack) => {
      openContextMenu(
        e,
        [
          {
            label: tr(
              `在此格添加场景（${act.name} · ${track.name}）`,
              `Add scene here (${act.name} · ${track.name})`
            ),
            icon: <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
            onClick: () => addPlotCard({ actId: act.id, trackId: track.id }),
          },
          {
            label: tr('新建待安排场景（进游离池）', 'New unassigned scene (to pool)'),
            icon: <Inbox className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
            onClick: () =>
              addPlotCard({
                actId: '',
                trackId: '',
                title: tr('新待安排场景', 'New unassigned scene'),
              }),
          },
          { type: 'divider' },
          {
            label: tr(`新增一列「${colLabel}」`, `Add column "${colLabel}"`),
            icon: <Plus className="w-3.5 h-3.5" />,
            onClick: () => addAct(),
          },
          {
            label: tr(`新增一行「${rowLabel}」`, `Add row "${rowLabel}"`),
            icon: <Plus className="w-3.5 h-3.5" />,
            onClick: () => addTrack(),
          },
        ],
        `${act.name} · ${track.name}`
      );
    },
    [openContextMenu, addPlotCard, addAct, addTrack, colLabel, rowLabel, tr]
  );

  const handleStopEditAct = useCallback(() => setEditingActId(null), []);
  const handleStopEditTrack = useCallback(() => setEditingTrackId(null), []);

  const handleMoveCardInCell = useCallback(
    (actId: string, trackId: string, cardId: string, dir: -1 | 1) => {
      updateNovel((d) => {
        const siblings = d.plotCards
          .filter((p) => p.actId === actId && p.trackId === trackId)
          .sort((a, b) => a.order - b.order);
        const idx = siblings.findIndex((p) => p.id === cardId);
        const nextIdx = idx + dir;
        if (idx < 0 || nextIdx < 0 || nextIdx >= siblings.length) return d;
        const reordered = [...siblings];
        const [moved] = reordered.splice(idx, 1);
        reordered.splice(nextIdx, 0, moved);
        const orderMap = new Map(reordered.map((p, i) => [p.id, i]));
        return {
          ...d,
          plotCards: d.plotCards.map((p) =>
            orderMap.has(p.id) ? { ...p, order: orderMap.get(p.id)! } : p
          ),
        };
      });
    },
    [updateNovel]
  );

  if (!data) return null;

  const selectedPlotId = inspector?.kind === 'plot' ? inspector.id : null;
  const colTemplate = sortedActs
    .map((a) => (collapsedCols.has(a.id) ? '56px' : 'minmax(255px, 1fr)'))
    .join(' ');
  const activeDimmedTrackCount = sortedTracks.reduce(
    (acc, t) => acc + (dimmedTrackIds.has(t.id) ? 1 : 0),
    0
  );
  const densityModes: readonly { id: DensityMode; label: string }[] = [
    { id: 'line', label: tr('极简行', 'Line') },
    { id: 'compact', label: tr('紧凑', 'Compact') },
    { id: 'full', label: tr('完整', 'Full') },
  ];

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Sub-header toolbar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 px-6 ${
          embedded ? 'py-2' : 'py-3'
        } border-b shrink-0`}
        style={{
          borderColor: 'var(--border-ink)',
          background: embedded ? 'var(--bg-canvas)' : 'var(--bg-surface)',
        }}
      >
        {!embedded ? (
          <div>
            <h2 className="font-serif-editorial text-lg font-semibold tracking-wide">
              {tr('场景时间线', 'Scene timeline')}
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {tr(
                '按场景排布故事（章节在「章节编排」页由场景组合而成）· 支持聚焦淡化、折叠列/行与悬浮预览',
                'Arrange scenes across the matrix · Supports focus/dim mode, collapsible rows/columns, and hover preview'
              )}
            </p>
          </div>
        ) : (
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {tr(
              `按「${colLabel} × ${rowLabel}」排布 · 支持拖拽归位、聚焦淡化与悬浮预览`,
              `Matrix: ${colLabel} × ${rowLabel} · Drag to assign, dim/focus tracks, or hover cards to preview`
            )}
          </div>
        )}

        <div className="flex items-center gap-2 flex-wrap">
          {/* Density switcher */}
          <div
            className="flex rounded-lg p-0.5 text-xs shrink-0"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
            title={tr(
              '切换场景显示密度，解决长篇卡片过长问题',
              'Switch card density for long-form outlines'
            )}
          >
            {densityModes.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setDensity(m.id)}
                className="px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition whitespace-nowrap"
                style={{
                  background: density === m.id ? 'var(--bg-elevated)' : 'transparent',
                  color: density === m.id ? 'var(--text-ink)' : 'var(--text-muted)',
                  boxShadow: density === m.id ? 'var(--shadow-card)' : 'none',
                }}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setDimLocked((v) => !v)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs cursor-pointer transition whitespace-nowrap shrink-0"
            style={{
              background: dimLocked ? 'var(--accent-sage-soft)' : 'var(--bg-canvas)',
              border: `1px solid ${dimLocked ? 'var(--accent-sage)' : 'var(--border-ink)'}`,
              color: dimLocked ? 'var(--accent-sage)' : 'var(--text-muted)',
            }}
            title={tr(
              '淡化状态为「已写完」的场景（保留在原格位对照节奏，悬浮仍可预览详情）',
              'Dim scenes marked as Written in place (still hoverable for full preview)'
            )}
          >
            {dimLocked ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {dimLocked ? tr('已淡化写完', 'Written dimmed') : tr('淡化已写完', 'Dim written')}
          </button>

          <button
            type="button"
            onClick={() => setFilterOpen((v) => !v)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs cursor-pointer transition whitespace-nowrap shrink-0"
            style={{
              background:
                filterOpen || activeFilterCount > 0
                  ? 'var(--accent-indigo-soft)'
                  : 'var(--bg-canvas)',
              border: `1px solid ${
                filterOpen || activeFilterCount > 0 ? 'var(--accent-indigo)' : 'var(--border-ink)'
              }`,
              color:
                filterOpen || activeFilterCount > 0
                  ? 'var(--accent-indigo)'
                  : 'var(--text-muted)',
            }}
            title={tr('展开多条件组合筛选', 'Toggle multi-criteria filters')}
          >
            <Filter className="w-3.5 h-3.5" />
            {tr('多维筛选', 'Filters')}
            {activeFilterCount > 0 && (
              <span
                className="px-1.5 py-0.2 rounded-full text-[10px] font-bold text-white"
                style={{ background: 'var(--accent-indigo)' }}
              >
                {activeFilterCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => addTrack()}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0"
            style={{
              background: 'var(--bg-subtle)',
              color: 'var(--text-ink)',
              border: '1px solid var(--border-ink)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            {tr(`新增${rowLabel}`, `Add ${rowLabel}`)}
          </button>

          <button
            type="button"
            onClick={() => addAct()}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0"
            style={{
              background: 'var(--bg-subtle)',
              color: 'var(--text-ink)',
              border: '1px solid var(--border-ink)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            {tr(`新增${colLabel}`, `Add ${colLabel}`)}
          </button>

          {!embedded && (
            <button
              type="button"
              onClick={() => addPlotCard()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-white transition cursor-pointer shadow-sm whitespace-nowrap shrink-0"
              style={{ background: 'var(--accent-indigo)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              {tr('新建场景', 'New scene')}
            </button>
          )}
        </div>
      </div>

      {/* Track Focus / Dim Pills Strip */}
      {sortedTracks.length > 0 && (
        <div
          className="px-6 py-1.5 border-b flex flex-wrap items-center gap-1.5 text-xs shrink-0"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
        >
          <span
            className="text-[11px] font-medium mr-0.5 shrink-0"
            style={{ color: 'var(--text-faint)' }}
            title={tr(
              '点击某条场景线可淡化/恢复，Shift+点击可仅聚焦该线',
              'Click a track to dim/restore; Shift+click to solo/focus'
            )}
          >
            {tr(`${rowLabel}聚焦：`, `${rowLabel} focus:`)}
          </span>
          {sortedTracks.map((track) => {
            const isDimmed = dimmedTrackIds.has(track.id);
            return (
              <button
                key={track.id}
                type="button"
                onClick={(e) => {
                  if (e.shiftKey) {
                    soloTrack(track.id);
                  } else {
                    toggleDimTrack(track.id);
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] cursor-pointer transition ${
                  isDimmed ? 'opacity-45 hover:opacity-85 line-through' : 'hover:opacity-90'
                }`}
                style={{
                  background: isDimmed ? 'var(--bg-subtle)' : 'var(--bg-canvas)',
                  border: `1px solid ${isDimmed ? 'var(--border-ink)' : 'var(--border-strong)'}`,
                  color: isDimmed ? 'var(--text-faint)' : 'var(--text-ink)',
                }}
                title={
                  isDimmed
                    ? tr(
                        `「${track.name}」已淡化 · 点击恢复正常显示，Shift+点击仅聚焦此线`,
                        `"${track.name}" is dimmed · Click to restore, Shift+click to focus only this track`
                      )
                    : tr(
                        `点击淡化「${track.name}」（保留原位对照）· Shift+点击仅聚焦此线`,
                        `Click to dim "${track.name}" in place · Shift+click to focus only this track`
                      )
                }
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: track.color }}
                />
                <span className="max-w-[120px] truncate">{track.name}</span>
                {isDimmed ? (
                  <EyeOff className="w-2.5 h-2.5 shrink-0" />
                ) : (
                  <Eye className="w-2.5 h-2.5 shrink-0 opacity-45" />
                )}
              </button>
            );
          })}

          {(activeDimmedTrackCount > 0 || dimLocked) && (
            <div className="ml-auto flex items-center gap-2 shrink-0">
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {[
                  activeDimmedTrackCount > 0
                    ? tr(`已淡化 ${activeDimmedTrackCount} 条`, `${activeDimmedTrackCount} dimmed`)
                    : '',
                  dimLocked ? tr('已淡化写完', 'Written dimmed') : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              <button
                type="button"
                onClick={restoreAllDimmed}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition hover:opacity-85"
                style={{
                  background: 'var(--accent-indigo-soft)',
                  color: 'var(--accent-indigo)',
                }}
              >
                <RotateCcw className="w-3 h-3" />
                {tr('恢复全部', 'Restore all')}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Multi-Condition Filter Bar */}
      {(filterOpen || activeFilterCount > 0) && (
        <div
          className="px-6 py-2.5 border-b flex flex-wrap items-center gap-2 text-xs shrink-0"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-canvas)' }}
        >
          <span
            className="flex items-center gap-1 font-medium mr-1"
            style={{ color: 'var(--text-muted)' }}
          >
            <Users className="w-3.5 h-3.5" /> {tr('筛选：', 'Filter:')}
          </span>
          <select
            value={filters.charId}
            onChange={(e) => updateFilters({ charId: e.target.value })}
            className="px-2 py-1 rounded-lg outline-none cursor-pointer"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
          >
            <option value="all">{tr('全部人物', 'All characters')}</option>
            {data.characters.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {tr(`人物：${ch.name}`, `Character: ${ch.name}`)}
              </option>
            ))}
          </select>

          <select
            value={filters.worldId}
            onChange={(e) => updateFilters({ worldId: e.target.value })}
            className="px-2 py-1 rounded-lg outline-none cursor-pointer"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
          >
            <option value="all">{tr('全部设定', 'All world entries')}</option>
            {data.worldEntries.map((w) => (
              <option key={w.id} value={w.id}>
                {tr(`设定：${w.title}`, `World: ${w.title}`)}
              </option>
            ))}
          </select>

          <select
            value={filters.status}
            onChange={(e) => updateFilters({ status: e.target.value as 'all' | PlotStatus })}
            className="px-2 py-1 rounded-lg outline-none cursor-pointer"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
          >
            <option value="all">{tr('全部状态', 'All statuses')}</option>
            {PLOT_STATUS_LIST.map((st) => (
              <option key={st.id} value={st.id}>
                {locale === 'en' ? st.en : st.zh}
              </option>
            ))}
          </select>

          {allTags.length > 0 && (
            <select
              value={filters.tag}
              onChange={(e) => updateFilters({ tag: e.target.value })}
              className="px-2 py-1 rounded-lg outline-none cursor-pointer"
              style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
            >
              <option value="all">{tr('全部标签', 'All tags')}</option>
              {allTags.map((tg) => (
                <option key={tg} value={tg}>
                  #{tg}
                </option>
              ))}
            </select>
          )}

          <select
            value={filters.chapState}
            onChange={(e) =>
              updateFilters({ chapState: e.target.value as ChapterFilterState })
            }
            className="px-2 py-1 rounded-lg outline-none cursor-pointer"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
          >
            <option value="all">{tr('编章不限', 'Any chapter')}</option>
            <option value="assigned">{tr('已编入章节', 'In a chapter')}</option>
            <option value="unassigned">{tr('尚未编章', 'Not in chapter')}</option>
          </select>

          <button
            type="button"
            onClick={() => updateFilters({ foreOnly: !filters.foreOnly })}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg cursor-pointer transition"
            style={{
              background: filters.foreOnly
                ? 'var(--accent-vermilion-soft)'
                : 'var(--bg-surface)',
              border: `1px solid ${
                filters.foreOnly ? 'var(--accent-vermilion)' : 'var(--border-ink)'
              }`,
              color: filters.foreOnly ? 'var(--accent-vermilion)' : 'var(--text-muted)',
            }}
          >
            <Flag className="w-3 h-3" /> {tr('仅看含伏笔', 'Foreshadowing only')}
          </button>

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={resetFilters}
              className="flex items-center gap-1 px-2 py-1 rounded-lg cursor-pointer ml-auto hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--accent-vermilion)' }}
            >
              <RotateCcw className="w-3 h-3" /> {tr('重置筛选', 'Reset filters')}
            </button>
          )}
        </div>
      )}

      {/* Main Customizable 2D Matrix + Optional Unassigned Scene Pool Sidebar */}
      <TimelineDimContext.Provider value={dimContextValue}>
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 overflow-auto p-5">
          <div
            className="inline-grid min-w-full rounded-xl overflow-hidden paper-surface"
            style={{
              gridTemplateColumns: `210px ${colTemplate}`,
            }}
          >
            {/* Top-left corner: opens custom axis config modal */}
            <div
              className="p-3.5 border-b border-r flex flex-col justify-center sticky left-0 z-20 min-w-0 overflow-hidden"
              style={{
                borderColor: 'var(--border-ink)',
                background: 'var(--bg-subtle)',
              }}
            >
              <button
                type="button"
                className="group cursor-pointer flex flex-col items-stretch text-left w-full min-w-0 overflow-hidden"
                onClick={() => setAxisModalOpen(true)}
                title={tr('点击自定义横轴与纵轴维度名称', 'Click to customize horizontal and vertical axis names')}
              >
                <div className="flex items-center justify-between gap-1 w-full min-w-0">
                  <span className="text-xs font-semibold truncate">
                    {rowLabel} × {colLabel}
                  </span>
                  <Pencil
                    className="w-3.5 h-3.5 shrink-0 opacity-50 group-hover:opacity-100 transition"
                    style={{ color: 'var(--accent-indigo)' }}
                  />
                </div>
                <span
                  className="text-[10.5px] mt-1 block truncate"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {tr('点击自定义横纵轴名称', 'Click to customize axis names')}
                </span>
                <span
                  className="text-[10.5px] mt-0.5 block font-mono-code truncate"
                  style={{ color: 'var(--text-faint)' }}
                >
                  {tr(`共 ${data.plotCards.length} 个场景`, `${data.plotCards.length} scenes total`)}
                </span>
              </button>
            </div>

            {/* Horizontal column headers */}
            {sortedActs.map((act, colIdx) => (
              <TimelineColumnHeader
                key={act.id}
                act={act}
                colIdx={colIdx}
                totalCols={sortedActs.length}
                colLabel={colLabel}
                sceneCount={actSceneCounts.get(act.id) ?? 0}
                density={density}
                isCollapsed={collapsedCols.has(act.id)}
                isEditing={editingActId === act.id}
                onToggleCollapse={toggleCol}
                onStartEdit={setEditingActId}
                onStopEdit={handleStopEditAct}
                onUpdateAct={updateAct}
                onMoveAct={moveAct}
                onDeleteAct={deleteAct}
              />
            ))}

            {/* Vertical rows */}
            {sortedTracks.map((track, rowIdx) => {
              const isRowCollapsed = collapsedRows.has(track.id);
              const isTrackDimmed = dimmedTrackIds.has(track.id);

              return (
                <React.Fragment key={track.id}>
                  <div
                    className="sticky left-0 z-10 relative flex flex-col group/rowhead"
                    style={{ background: 'var(--bg-surface)' }}
                  >
                    <div
                      className={`flex-1 flex flex-col [&>div]:flex-1 [&>div]:static transition-opacity ${
                        isTrackDimmed ? 'opacity-45 saturate-50 hover:opacity-95' : ''
                      }`}
                    >
                      <TimelineRowHeader
                        track={track}
                        rowIdx={rowIdx}
                        totalRows={sortedTracks.length}
                        rowLabel={rowLabel}
                        sceneCount={trackSceneCounts.get(track.id) ?? 0}
                        density={density}
                        isCollapsed={isRowCollapsed}
                        isEditing={editingTrackId === track.id}
                        onToggleCollapse={toggleRow}
                        onStartEdit={setEditingTrackId}
                        onStopEdit={handleStopEditTrack}
                        onUpdateTrack={updateTrack}
                        onMoveTrack={moveTrack}
                        onDeleteTrack={deleteTrack}
                      />
                    </div>
                    {editingTrackId !== track.id && !isRowCollapsed && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (e.shiftKey) {
                            soloTrack(track.id);
                          } else {
                            toggleDimTrack(track.id);
                          }
                        }}
                        className={`absolute right-2.5 bottom-2 z-20 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] cursor-pointer transition ${
                          isTrackDimmed
                            ? 'opacity-100'
                            : 'opacity-55 group-hover/rowhead:opacity-100 hover:bg-[var(--bg-hover)]'
                        }`}
                        style={{
                          background: isTrackDimmed
                            ? 'var(--accent-indigo-soft)'
                            : 'var(--bg-surface)',
                          color: isTrackDimmed ? 'var(--accent-indigo)' : 'var(--text-muted)',
                          border: isTrackDimmed
                            ? '1px solid var(--accent-indigo)'
                            : '1px solid transparent',
                        }}
                        title={
                          isTrackDimmed
                            ? tr(
                                '恢复此场景线正常显示（Shift+点击仅聚焦此线）',
                                'Restore this track (Shift+click to focus only this track)'
                              )
                            : tr(
                                '淡化此场景线，保留在原位对照（Shift+点击仅聚焦此线）',
                                'Dim this track in place (Shift+click to focus only this track)'
                              )
                        }
                      >
                        {isTrackDimmed ? (
                          <>
                            <EyeOff className="w-3 h-3" />
                            <span>{tr('已淡化', 'Dimmed')}</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3 h-3" />
                            <span>{tr('淡化', 'Dim')}</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {/* Matrix cells */}
                  {sortedActs.map((act) => {
                    const cellKey = `${act.id}::${track.id}`;
                    const cards = cellCardsMap.get(cellKey) ?? EMPTY_CARDS;

                    return (
                      <div
                        key={cellKey}
                        className={`flex flex-col [&>*]:flex-1 transition-opacity ${
                          isTrackDimmed ? 'opacity-25 saturate-50 hover:opacity-80' : ''
                        }`}
                      >
                        <TimelineMatrixCell
                          act={act}
                          track={track}
                          cards={cards}
                          density={density}
                          isColCollapsed={collapsedCols.has(act.id)}
                          isRowCollapsed={isRowCollapsed}
                          isDropTarget={dragOverCell === cellKey}
                          selectedPlotId={selectedPlotId}
                          sceneChapterMap={sceneChapterMap}
                          sceneForeMap={sceneForeMap}
                          charMap={charMap}
                          worldMap={worldMap}
                          onExpandCollapsed={handleExpandCollapsed}
                          onCellContextMenu={handleCellContextMenu}
                          onDragOverCell={handleDragOverCell}
                          onDragLeaveCell={handleDragLeaveCell}
                          onDropToCell={handleDropToCell}
                          onAddSceneInCell={handleAddSceneInCell}
                          onDragStartCard={handleDragStartCard}
                          onDragEndCard={handleDragEndCard}
                          onSelectCard={handleSelectCard}
                          onCardContextMenu={openSceneMenu}
                          onForkWhatIf={handleForkWhatIf}
                          onMoveCardInCell={handleMoveCardInCell}
                        />
                      </div>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Collapsible Unassigned Scene Pool Sidebar */}
        {showUnassignedPool && (
          <TimelineUnassignedDrawer
            unassignedScenes={unassignedScenes}
            charMap={charMap}
            onAddUnassignedScene={() =>
              addPlotCard({
                actId: '',
                trackId: '',
                title: tr('新待安排场景', 'New unassigned scene'),
              })
            }
            onClose={onCloseUnassignedPool}
            onDragStartCard={handleDragStartCard}
            onDragEndCard={handleDragEndCard}
            onSelectCard={handleSelectCard}
            onCardContextMenu={openSceneMenu}
          />
        )}
      </div>
      </TimelineDimContext.Provider>

      {/* Axis Label Customization Modal */}
      <AxisConfigModal
        open={axisModalOpen}
        columnLabel={colLabel}
        rowLabel={rowLabel}
        onSave={updateAxisLabels}
        onClose={() => setAxisModalOpen(false)}
      />
    </div>
  );
};
