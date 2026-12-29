import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Inbox, Pencil, Plus } from 'lucide-react';
import { isSceneUnassigned } from '../lib/storyAnalytics';
import { suggestWhatIfBranchName } from '../lib/storyConstants';
import { useNovel } from '../store/NovelContext';
import { useI18n, useSettings } from '../store/SettingsContext';
import type { PlotCard, TimelineAct, TimelineTrack } from '../types/novel';
import { useContextMenu, useSceneContextMenu } from './ContextMenu';
import { AxisConfigModal } from './timeline/AxisConfigModal';
import { TimelineColumnHeader } from './timeline/TimelineColumnHeader';
import { TimelineMatrixCell } from './timeline/TimelineMatrixCell';
import { TimelineRowHeader } from './timeline/TimelineRowHeader';
import { TimelineToolbar } from './timeline/TimelineToolbar';
import { TimelineUnassignedDrawer } from './timeline/TimelineUnassignedDrawer';
import {
  INITIAL_TIMELINE_FILTERS,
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

  const [hideLocked, setHideLocked] = useState(false);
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
      if (hideLocked && c.status === 'locked') continue;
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
  }, [data?.plotCards, hideLocked, filters, sceneChapterMap, sceneForeMap]);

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

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <TimelineToolbar
        embedded={embedded}
        colLabel={colLabel}
        rowLabel={rowLabel}
        density={density}
        hideLocked={hideLocked}
        filterOpen={filterOpen}
        activeFilterCount={activeFilterCount}
        filters={filters}
        characters={data.characters}
        worldEntries={data.worldEntries}
        allTags={allTags}
        onChangeDensity={setDensity}
        onToggleHideLocked={() => setHideLocked((v) => !v)}
        onToggleFilterOpen={() => setFilterOpen((v) => !v)}
        onUpdateFilters={updateFilters}
        onResetFilters={resetFilters}
        onAddTrack={() => addTrack()}
        onAddAct={() => addAct()}
        onAddScene={() => addPlotCard()}
      />

      {/* Main Customizable 2D Matrix + Optional Unassigned Scene Pool Sidebar */}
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

              return (
                <React.Fragment key={track.id}>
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

                  {/* Matrix cells */}
                  {sortedActs.map((act) => {
                    const cellKey = `${act.id}::${track.id}`;
                    const cards = cellCardsMap.get(cellKey) ?? EMPTY_CARDS;

                    return (
                      <TimelineMatrixCell
                        key={cellKey}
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
