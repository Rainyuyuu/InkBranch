import React, { useCallback, useMemo, useState } from 'react';
import { FolderPlus, Link2, Maximize2, Plus, Wand2 } from 'lucide-react';
import { buildVariantGroupMap } from '../lib/textDiff';
import { suggestWhatIfBranchName } from '../lib/storyConstants';
import { useNovel } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import type { PlotCard } from '../types/novel';
import { useContextMenu, useSceneContextMenu } from './ContextMenu';
import { CanvasBoardMode } from './canvas/CanvasBoardMode';
import { CanvasCardNode } from './canvas/CanvasCardNode';
import {
  CanvasConnectBanner,
  CanvasEdgeInspector,
  CanvasEdgesLayer,
} from './canvas/CanvasEdgesLayer';
import { CanvasFramesLayer } from './canvas/CanvasFramesLayer';
import {
  CANVAS_WORLD_H,
  CANVAS_WORLD_W,
  computeAutoLayout,
} from './canvas/canvasGeometry';
import {
  CanvasFloatingDocks,
  CanvasHeaderBar,
  type CanvasSubMode,
} from './canvas/CanvasToolbar';
import { useCanvasInteraction } from './canvas/useCanvasInteraction';

export const PlotCanvasView: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { locale, tr } = useI18n();
  const {
    repo,
    inspector,
    setInspector,
    addPlotCard,
    updatePlotCard,
    addPlotEdge,
    updatePlotEdge,
    deletePlotEdge,
    addCanvasFrame,
    updateCanvasFrame,
    deleteCanvasFrame,
    updateNovel,
    openWhatIfModal,
    openVariantCompare,
    notify,
  } = useNovel();

  const { openContextMenu } = useContextMenu();
  const openSceneMenu = useSceneContextMenu();

  const [subMode, setSubMode] = useState<CanvasSubMode>('canvas');
  const [newEdgeColor, setNewEdgeColor] = useState('#2B4C7E');
  const [newEdgeDashed, setNewEdgeDashed] = useState(false);
  const [filterCharId, setFilterCharId] = useState<string>('all');

  const data = repo?.data;
  const colLabel = data?.axisLabels?.columnLabel || tr('卷 / 篇章', 'Act / Chapter');
  const rowLabel = data?.axisLabels?.rowLabel || tr('线索 / 视角', 'Track / POV');

  const trackMap = useMemo(
    () => new Map((data?.tracks ?? []).map((t) => [t.id, t])),
    [data?.tracks]
  );
  const actMap = useMemo(
    () => new Map((data?.acts ?? []).map((a) => [a.id, a])),
    [data?.acts]
  );
  const charMap = useMemo(
    () => new Map((data?.characters ?? []).map((c) => [c.id, c])),
    [data?.characters]
  );
  const variantGroupMap = useMemo(
    () => buildVariantGroupMap(data?.plotCards ?? []),
    [data?.plotCards]
  );
  const cardMap = useMemo(
    () => new Map((data?.plotCards ?? []).map((c) => [c.id, c])),
    [data?.plotCards]
  );

  const handleInspectPlot = useCallback(
    (cardId: string) => {
      setInspector({ kind: 'plot', id: cardId });
    },
    [setInspector]
  );

  const handleNotifyConnected = useCallback(() => {
    notify(
      tr(
        '连线成功！点击连线可填写说明文字或改颜色',
        'Connected! Click the line to edit its label or color.'
      ),
      'success'
    );
  }, [notify, tr]);

  const interaction = useCanvasInteraction({
    plotCards: data?.plotCards ?? [],
    cardMap,
    newEdgeColor,
    newEdgeDashed,
    onAddPlotEdge: addPlotEdge,
    onUpdatePlotCard: updatePlotCard,
    onUpdateCanvasFrame: updateCanvasFrame,
    onUpdateNovel: updateNovel,
    onInspectPlot: handleInspectPlot,
    onNotifyConnected: handleNotifyConnected,
  });

  const { startClickConnectFromCard } = interaction;

  const handleCardContextMenu = useCallback(
    (e: React.MouseEvent, card: PlotCard) => {
      openSceneMenu(e, card, [
        {
          label: tr('从此卡片开始连线…', 'Connect from this card…'),
          icon: <Link2 className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
          onClick: () => startClickConnectFromCard(card.id),
        },
      ]);
    },
    [openSceneMenu, startClickConnectFromCard, tr]
  );

  const handleForkWhatIf = useCallback(
    (card: PlotCard) => {
      openWhatIfModal(card.title, suggestWhatIfBranchName(card.title, locale));
    },
    [locale, openWhatIfModal]
  );

  const sortedActs = useMemo(
    () => [...(data?.acts ?? [])].sort((a, b) => a.order - b.order),
    [data?.acts]
  );

  if (!data) return null;

  const selectedEdge = data.plotEdges.find((e) => e.id === interaction.selectedEdgeId) ?? null;

  const handleAutoLayout = () => {
    updateNovel((d) => {
      const { positions, frames } = computeAutoLayout(
        d.acts,
        d.tracks,
        d.plotCards,
        d.canvasFrames ?? []
      );
      return {
        ...d,
        plotCards: d.plotCards.map((c) => {
          const nextPos = positions.get(c.id);
          return nextPos ? { ...c, position: nextPos } : c;
        }),
        canvasFrames: frames,
      };
    });
    interaction.setPan({ x: 24, y: 20 });
    interaction.setZoom(0.8);
    notify(
      tr(
        `已按「${colLabel}」与「${rowLabel}」自动整理场景与分组框排布`,
        `Auto-laid out scenes and frames by ${colLabel} and ${rowLabel}`
      ),
      'info'
    );
  };

  const handleAddSceneAtCenter = () => {
    addPlotCard({
      position: {
        x: Math.round((-interaction.pan.x + 280) / interaction.zoom),
        y: Math.round((-interaction.pan.y + 170) / interaction.zoom),
      },
    });
  };

  const handleAddFrame = () => {
    const existing = data.canvasFrames ?? [];
    const maxRight = existing.reduce((acc, f) => Math.max(acc, f.x + f.width), 0);
    const created = addCanvasFrame({
      x: existing.length > 0 ? maxRight + 40 : Math.round((-interaction.pan.x + 80) / interaction.zoom),
      y: Math.round((-interaction.pan.y + 60) / interaction.zoom),
    });
    if (created) {
      interaction.setSelectedFrameId(created.id);
      notify(
        tr(
          '已添加分组框：拖标题栏可带着框内场景一起移动',
          'Frame added: drag its header to move enclosed scenes together'
        ),
        'info'
      );
    }
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Docked top toolbar for Canvas / Board mode switcher & character filter */}
      <CanvasHeaderBar
        embedded={embedded}
        subMode={subMode}
        colLabel={colLabel}
        characters={data.characters}
        filterCharId={filterCharId}
        onFilterCharChange={setFilterCharId}
        onSubModeChange={setSubMode}
      />

      {/* Main Content */}
      {subMode === 'canvas' ? (
        <div
          ref={interaction.canvasRef}
          className="flex-1 relative overflow-hidden canvas-dot-grid select-none touch-none"
          style={{
            cursor: interaction.isPanning
              ? 'grabbing'
              : interaction.connectSourceId
                ? 'crosshair'
                : 'grab',
          }}
          onPointerDown={interaction.handleCanvasPointerDown}
          onContextMenu={(e) => {
            const rect = interaction.canvasRef.current?.getBoundingClientRect();
            const worldX = rect
              ? Math.round((e.clientX - rect.left - interaction.pan.x) / interaction.zoom)
              : 160;
            const worldY = rect
              ? Math.round((e.clientY - rect.top - interaction.pan.y) / interaction.zoom)
              : 160;
            openContextMenu(
              e,
              [
                {
                  label: tr('在此处新建待安排场景', 'New unassigned scene here'),
                  icon: <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
                  onClick: () =>
                    addPlotCard({
                      actId: '',
                      trackId: '',
                      title: tr('新待安排场景', 'New unassigned scene'),
                      position: { x: Math.max(20, worldX - 130), y: Math.max(20, worldY - 60) },
                    }),
                },
                {
                  label: tr('在此处新建场景', 'New scene here'),
                  icon: <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
                  onClick: () =>
                    addPlotCard({
                      position: { x: Math.max(20, worldX - 130), y: Math.max(20, worldY - 60) },
                    }),
                },
                {
                  label: tr('在此处新建分组框', 'New frame here'),
                  icon: <FolderPlus className="w-3.5 h-3.5" />,
                  onClick: () =>
                    addCanvasFrame({
                      x: Math.max(20, worldX - 180),
                      y: Math.max(20, worldY - 120),
                    }),
                },
                { type: 'divider' },
                {
                  label: tr('自动排布所有场景', 'Auto layout all scenes'),
                  icon: <Wand2 className="w-3.5 h-3.5" />,
                  onClick: handleAutoLayout,
                },
                {
                  label: tr('重置画布视角 (82%)', 'Reset canvas view (82%)'),
                  icon: <Maximize2 className="w-3.5 h-3.5" />,
                  onClick: interaction.resetView,
                },
              ],
              tr('场景画布', 'Scene canvas')
            );
          }}
          onPointerMove={interaction.handlePointerMove}
          onPointerUp={interaction.handlePointerUpOrCancel}
          onPointerCancel={interaction.handlePointerUpOrCancel}
          onWheel={interaction.handleWheel}
        >
          {/* Floating Docks (Bottom Tool Dock, Zoom Capsule) */}
          <CanvasFloatingDocks
            colLabel={colLabel}
            rowLabel={rowLabel}
            hasSelectedEdge={Boolean(selectedEdge)}
            onAddScene={handleAddSceneAtCenter}
            onAddFrame={handleAddFrame}
            newEdgeColor={newEdgeColor}
            onNewEdgeColorChange={setNewEdgeColor}
            newEdgeDashed={newEdgeDashed}
            onToggleNewEdgeDashed={() => setNewEdgeDashed((v) => !v)}
            onAutoLayout={handleAutoLayout}
            zoom={interaction.zoom}
            onZoomOut={interaction.zoomOut}
            onZoomIn={interaction.zoomIn}
            onResetView={interaction.resetView}
          />

          {/* Active connect-mode floating banner */}
          {interaction.connectSourceId && (
            <CanvasConnectBanner
              sourceTitle={cardMap.get(interaction.connectSourceId)?.title ?? ''}
              isDragConnecting={interaction.isDragConnecting}
              onCancel={interaction.cancelConnect}
            />
          )}

          {/* Floating custom edge editor when an edge is selected */}
          {selectedEdge && (
            <CanvasEdgeInspector
              edge={selectedEdge}
              onUpdate={updatePlotEdge}
              onDelete={(edgeId) => {
                deletePlotEdge(edgeId);
                interaction.setSelectedEdgeId(null);
              }}
            />
          )}

          {/* Transformed world layer */}
          <div
            data-canvas-bg="1"
            className="absolute inset-0 origin-top-left"
            style={{
              transform: `translate3d(${interaction.pan.x}px, ${interaction.pan.y}px, 0) scale(${interaction.zoom})`,
              willChange: 'transform',
              width: CANVAS_WORLD_W,
              height: CANVAS_WORLD_H,
            }}
          >
            {/* Group Frames Layer */}
            <CanvasFramesLayer
              frames={data.canvasFrames ?? []}
              selectedFrameId={interaction.selectedFrameId}
              draggingFrame={interaction.draggingFrame}
              onSelectFrame={interaction.handleSelectFrame}
              onUpdateFrame={updateCanvasFrame}
              onDeleteFrame={deleteCanvasFrame}
              onFrameMovePointerDown={interaction.handleFrameMovePointerDown}
              onFrameResizePointerDown={interaction.handleFrameResizePointerDown}
            />

            {/* SVG Edges Layer */}
            <CanvasEdgesLayer
              plotEdges={data.plotEdges}
              cardMap={cardMap}
              getEffectiveCardPos={interaction.getEffectiveCardPos}
              selectedEdgeId={interaction.selectedEdgeId}
              onSelectEdge={interaction.setSelectedEdgeId}
              onDeleteEdge={deletePlotEdge}
              connectSourceId={interaction.connectSourceId}
              activeConnectStart={interaction.activeConnectStart}
              cursorWorld={interaction.cursorWorld}
              newEdgeColor={newEdgeColor}
            />

            {/* Draggable Scene Cards (React.memo) */}
            {data.plotCards.map((card) => {
              const track = trackMap.get(card.trackId);
              const act = actMap.get(card.actId);
              const effPos = interaction.getEffectiveCardPos(card);
              const variantCount = card.variantGroupId
                ? (variantGroupMap.get(card.variantGroupId)?.length ?? 0)
                : 0;

              return (
                <CanvasCardNode
                  key={card.id}
                  card={card}
                  effX={effPos.x}
                  effY={effPos.y}
                  trackColor={track?.color ?? '#2B4C7E'}
                  actLabel={
                    act ? act.name.split('·')[0].trim() : tr('待安排', 'Unassigned')
                  }
                  isUnassignedAct={!act}
                  isSelected={inspector?.kind === 'plot' && inspector.id === card.id}
                  isConnectSrc={interaction.connectSourceId === card.id}
                  isConnectTargetHover={
                    interaction.connectSourceId !== null &&
                    interaction.connectSourceId !== card.id &&
                    interaction.hoverTargetCardId === card.id
                  }
                  isDimmed={filterCharId !== 'all' && !card.characterIds.includes(filterCharId)}
                  connectModeActive={interaction.connectSourceId !== null}
                  variantCount={variantCount}
                  charMap={charMap}
                  onOpenVariantCompare={openVariantCompare}
                  onMouseEnter={interaction.handleCardMouseEnter}
                  onMouseLeave={interaction.handleCardMouseLeave}
                  onCardPointerDown={interaction.handleCardPointerDown}
                  onCardClick={interaction.handleCardClick}
                  onCardDoubleClick={interaction.handleCardDoubleClick}
                  onCardContextMenu={handleCardContextMenu}
                  onPortPointerDown={interaction.handlePortPointerDown}
                  onToggleConnect={interaction.handleToggleConnect}
                  onForkWhatIf={handleForkWhatIf}
                />
              );
            })}
          </div>
        </div>
      ) : (
        <CanvasBoardMode
          sortedActs={sortedActs}
          plotCards={data.plotCards}
          trackMap={trackMap}
          colLabel={colLabel}
          selectedPlotId={inspector?.kind === 'plot' ? inspector.id : null}
          onAddSceneInAct={(actId) => addPlotCard({ actId })}
          onSelectScene={handleInspectPlot}
        />
      )}
    </div>
  );
};
