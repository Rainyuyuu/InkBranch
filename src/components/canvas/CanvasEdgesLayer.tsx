import React from 'react';
import { Link2, Trash2, X } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import type { PlotCard, PlotEdge, Point2D } from '../../types/novel';
import { useContextMenu } from '../ContextMenu';
import { CANVAS_WORLD_H, CANVAS_WORLD_W, computeSmartBezier } from './canvasGeometry';

export interface CanvasEdgesLayerProps {
  plotEdges: PlotEdge[];
  cardMap: Map<string, PlotCard>;
  getEffectiveCardPos: (card: PlotCard) => Point2D;
  selectedEdgeId: string | null;
  onSelectEdge: (edgeId: string | null) => void;
  onDeleteEdge: (edgeId: string) => void;
  connectSourceId: string | null;
  activeConnectStart: Point2D | null;
  cursorWorld: Point2D | null;
  newEdgeColor: string;
  worldWidth?: number;
  worldHeight?: number;
  /** Changes only while a card or frame is actively dragged so memoized SVG edges track live drag offsets */
  dragRenderKey?: string | null;
}

const CanvasEdgesLayerImpl: React.FC<CanvasEdgesLayerProps> = ({
  plotEdges,
  cardMap,
  getEffectiveCardPos,
  selectedEdgeId,
  onSelectEdge,
  onDeleteEdge,
  connectSourceId,
  activeConnectStart,
  cursorWorld,
  newEdgeColor,
  worldWidth = CANVAS_WORLD_W,
  worldHeight = CANVAS_WORLD_H,
}) => {
  const { tr } = useI18n();
  const { openContextMenu } = useContextMenu();

  return (
    <svg
      width={worldWidth}
      height={worldHeight}
      className="absolute inset-0 pointer-events-none overflow-visible"
    >
      <defs>
        {plotEdges.map((edge) => {
          const color = edge.color || '#2B4C7E';
          return (
            <marker
              key={`marker-${edge.id}`}
              id={`arrow-${edge.id}`}
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6.5"
              markerHeight="6.5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill={color} />
            </marker>
          );
        })}
        <marker
          id="arrow-preview"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill={newEdgeColor} />
        </marker>
      </defs>

      {plotEdges.map((edge) => {
        const src = cardMap.get(edge.sourceId);
        const dst = cardMap.get(edge.targetId);
        if (!src || !dst) return null;

        const color = edge.color || '#2B4C7E';
        const { pathD, midX, midY } = computeSmartBezier(
          getEffectiveCardPos(src),
          getEffectiveCardPos(dst)
        );
        const isSel = selectedEdgeId === edge.id;

        return (
          <g
            key={edge.id}
            data-canvas-edge="1"
            className="pointer-events-auto cursor-pointer"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onSelectEdge(edge.id);
            }}
            onContextMenu={(e) =>
              openContextMenu(
                e,
                [
                  {
                    label: tr('编辑连线文字与颜色', 'Edit label & color'),
                    icon: <Link2 className="w-3.5 h-3.5" />,
                    onClick: () => onSelectEdge(edge.id),
                  },
                  {
                    label: tr('删除此连线', 'Delete connection'),
                    danger: true,
                    icon: <Trash2 className="w-3.5 h-3.5" />,
                    onClick: () => {
                      onDeleteEdge(edge.id);
                      if (selectedEdgeId === edge.id) {
                        onSelectEdge(null);
                      }
                    },
                  },
                ],
                edge.label
                  ? tr(`连线：${edge.label}`, `Link: ${edge.label}`)
                  : tr('场景连线', 'Scene connection')
              )
            }
          >
            <path d={pathD} fill="none" stroke="transparent" strokeWidth={16} />
            <path
              d={pathD}
              fill="none"
              stroke={color}
              strokeWidth={isSel ? 3.2 : 2}
              strokeDasharray={edge.dashed ? '6 4' : undefined}
              markerEnd={`url(#arrow-${edge.id})`}
              opacity={isSel ? 1 : 0.85}
            />
            {edge.label && (
              <g transform={`translate(${midX}, ${midY})`}>
                <rect
                  x={-(edge.label.length * 6 + 10)}
                  y={-10}
                  width={edge.label.length * 12 + 20}
                  height={20}
                  rx={10}
                  fill="var(--bg-elevated)"
                  stroke={isSel ? color : 'var(--border-ink)'}
                  strokeWidth={isSel ? 1.5 : 1}
                />
                <text
                  textAnchor="middle"
                  dy="3.5"
                  fontSize="10.5"
                  fill="var(--text-ink)"
                  fontWeight="500"
                >
                  {edge.label}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Live rubber-band preview line following cursor */}
      {connectSourceId && activeConnectStart && cursorWorld && (
        <path
          d={`M ${activeConnectStart.x} ${activeConnectStart.y} L ${cursorWorld.x} ${cursorWorld.y}`}
          fill="none"
          stroke={newEdgeColor}
          strokeWidth={2.5}
          strokeDasharray="6 4"
          markerEnd="url(#arrow-preview)"
          opacity={0.9}
        />
      )}
    </svg>
  );
};

export const CanvasEdgesLayer = React.memo(CanvasEdgesLayerImpl);
CanvasEdgesLayer.displayName = 'CanvasEdgesLayer';

export interface CanvasConnectBannerProps {
  sourceTitle: string;
  isDragConnecting: boolean;
  onCancel: () => void;
}

export const CanvasConnectBanner: React.FC<CanvasConnectBannerProps> = ({
  sourceTitle,
  isDragConnecting,
  onCancel,
}) => {
  const { tr } = useI18n();

  return (
    <div
      className="absolute top-4 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-full text-xs font-medium text-white shadow-lg flex items-center gap-2.5"
      style={{ background: 'var(--accent-vermilion)' }}
    >
      <Link2 className="w-3.5 h-3.5 shrink-0" />
      <span>
        {isDragConnecting
          ? tr(
              `拖到目标场景卡片上松手即可连线（起点：${sourceTitle}）`,
              `Release over a target scene card to connect (from: ${sourceTitle})`
            )
          : tr(
              `连线模式：点击另一张场景卡片完成连线（起点：${sourceTitle}）`,
              `Connect mode: click another scene card to link (from: ${sourceTitle})`
            )}
      </span>
      {!isDragConnecting && (
        <button
          type="button"
          onClick={onCancel}
          className="p-0.5 rounded hover:bg-white/20 cursor-pointer"
          title={tr('取消连线', 'Cancel connection')}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};

export interface CanvasEdgeInspectorProps {
  edge: PlotEdge;
  onUpdate: (edgeId: string, patch: Partial<PlotEdge>) => void;
  onDelete: (edgeId: string) => void;
}

export const CanvasEdgeInspector: React.FC<CanvasEdgeInspectorProps> = ({
  edge,
  onUpdate,
  onDelete,
}) => {
  const { tr } = useI18n();

  return (
    <div
      data-canvas-dock="1"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="absolute bottom-5 left-1/2 -translate-x-1/2 z-30 paper-elevated rounded-xl px-4 py-2 flex items-center gap-2.5 text-xs max-w-[calc(100%-24px)] overflow-x-auto"
    >
      <span className="shrink-0" style={{ color: 'var(--text-muted)' }}>
        {tr('连线文字', 'Label')}
      </span>
      <input
        value={edge.label}
        onChange={(e) => onUpdate(edge.id, { label: e.target.value })}
        placeholder={tr('留空或输入任意说明…', 'Leave empty or enter a note…')}
        className="w-40 px-2.5 py-1 rounded-md text-xs outline-none"
        style={{
          background: 'var(--bg-canvas)',
          border: '1px solid var(--border-ink)',
          color: 'var(--text-ink)',
        }}
      />
      <input
        type="color"
        value={edge.color || '#2B4C7E'}
        onChange={(e) => onUpdate(edge.id, { color: e.target.value })}
        className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent shrink-0"
        title={tr('自定义连线颜色', 'Custom line color')}
      />
      <button
        type="button"
        onClick={() => onUpdate(edge.id, { dashed: !edge.dashed })}
        className="px-2 py-1 rounded-md text-[11px] cursor-pointer shrink-0"
        style={{
          background: edge.dashed ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
          color: edge.dashed ? 'var(--accent-indigo)' : 'var(--text-muted)',
        }}
      >
        {edge.dashed ? tr('虚线', 'Dashed') : tr('实线', 'Solid')}
      </button>
      <button
        type="button"
        onClick={() => onDelete(edge.id)}
        className="flex items-center gap-1 text-[var(--accent-vermilion)] font-medium hover:underline cursor-pointer pl-1 shrink-0"
      >
        <Trash2 className="w-3.5 h-3.5" />
        {tr('删除', 'Delete')}
      </button>
    </div>
  );
};
