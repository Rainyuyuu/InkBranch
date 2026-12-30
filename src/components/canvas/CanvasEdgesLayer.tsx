import React from 'react';
import { Link2, PlusCircle, Trash2, X } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import type { PlotEdge, Point2D } from '../../types/novel';
import { useContextMenu } from '../ContextMenu';
import {
  CANVAS_WORLD_H,
  CANVAS_WORLD_W,
  EDGE_LABEL_HEIGHT,
  EDGE_LABEL_MAX_W,
  type RoutedEdgeLayout,
} from './canvasGeometry';

function resolveEdgeDimState(
  edge: PlotEdge,
  selectedEdgeId: string | null,
  dimmedCardIds?: ReadonlySet<string>
): { lineOpacity: number; labelOpacity: number; interactive: boolean } {
  if (selectedEdgeId === edge.id) {
    return { lineOpacity: 1, labelOpacity: 1, interactive: true };
  }
  const srcDimmed = dimmedCardIds?.has(edge.sourceId) ?? false;
  const tgtDimmed = dimmedCardIds?.has(edge.targetId) ?? false;
  if (!srcDimmed && !tgtDimmed) {
    return { lineOpacity: 0.85, labelOpacity: 1, interactive: true };
  }
  if (srcDimmed && tgtDimmed) {
    return { lineOpacity: 0.13, labelOpacity: 0.13, interactive: false };
  }
  return { lineOpacity: 0.3, labelOpacity: 0.34, interactive: true };
}

export interface CanvasEdgesLayerProps {
  routedEdges: readonly RoutedEdgeLayout[];
  dimmedCardIds?: ReadonlySet<string>;
  selectedEdgeId: string | null;
  onSelectEdge: (edgeId: string | null) => void;
  onDeleteEdge: (edgeId: string) => void;
  onInsertBridge?: (edgeId: string) => void;
  connectSourceId: string | null;
  activeConnectStart: Point2D | null;
  cursorWorld: Point2D | null;
  newEdgeColor: string;
  worldWidth?: number;
  worldHeight?: number;
}

const CanvasEdgesLayerImpl: React.FC<CanvasEdgesLayerProps> = ({
  routedEdges,
  dimmedCardIds,
  selectedEdgeId,
  onSelectEdge,
  onDeleteEdge,
  onInsertBridge,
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
      className="absolute inset-0 pointer-events-none overflow-visible z-0"
    >
      <defs>
        {routedEdges.map(({ edge }) => {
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

      {routedEdges.map(({ edge, bezier }) => {
        const color = edge.color || '#2B4C7E';
        const isSel = selectedEdgeId === edge.id;
        const { lineOpacity, interactive } = resolveEdgeDimState(
          edge,
          selectedEdgeId,
          dimmedCardIds
        );

        return (
          <g
            key={edge.id}
            data-canvas-edge="1"
            opacity={lineOpacity}
            className={interactive ? 'cursor-pointer' : undefined}
            style={{
              pointerEvents: interactive ? 'auto' : 'none',
              transition: 'opacity 160ms ease',
            }}
            onPointerDown={(e) => {
              if (!interactive) return;
              e.stopPropagation();
            }}
            onClick={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              onSelectEdge(edge.id);
            }}
            onContextMenu={(e) => {
              if (!interactive) return;
              openContextMenu(
                e,
                [
                  {
                    label: tr('编辑连线文字与颜色', 'Edit label & color'),
                    icon: <Link2 className="w-3.5 h-3.5" />,
                    onClick: () => onSelectEdge(edge.id),
                  },
                  ...(onInsertBridge
                    ? [
                        {
                          label: tr('中间插入过渡节点', 'Insert bridge node'),
                          icon: (
                            <PlusCircle
                              className="w-3.5 h-3.5"
                              style={{ color: 'var(--accent-indigo)' }}
                            />
                          ),
                          onClick: () => onInsertBridge(edge.id),
                        },
                      ]
                    : []),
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
              );
            }}
          >
            <path d={bezier.pathD} fill="none" stroke="transparent" strokeWidth={16} />
            <path
              d={bezier.pathD}
              fill="none"
              stroke={color}
              strokeWidth={isSel ? 3.2 : 2}
              strokeDasharray={edge.dashed ? '6 4' : undefined}
              markerEnd={`url(#arrow-${edge.id})`}
            />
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

export interface CanvasEdgeLabelsLayerProps {
  routedEdges: readonly RoutedEdgeLayout[];
  dimmedCardIds?: ReadonlySet<string>;
  selectedEdgeId: string | null;
  onSelectEdge: (edgeId: string | null) => void;
  onDeleteEdge: (edgeId: string) => void;
  onInsertBridge?: (edgeId: string) => void;
}

const CanvasEdgeLabelsLayerImpl: React.FC<CanvasEdgeLabelsLayerProps> = ({
  routedEdges,
  dimmedCardIds,
  selectedEdgeId,
  onSelectEdge,
  onDeleteEdge,
  onInsertBridge,
}) => {
  const { tr } = useI18n();
  const { openContextMenu } = useContextMenu();

  return (
    <div className="absolute inset-0 pointer-events-none z-30">
      {routedEdges.map(({ edge, labelBox }) => {
        if (!labelBox || !edge.label.trim()) return null;
        const color = edge.color || '#2B4C7E';
        const isSel = selectedEdgeId === edge.id;
        const { labelOpacity, interactive } = resolveEdgeDimState(
          edge,
          selectedEdgeId,
          dimmedCardIds
        );

        return (
          <button
            key={`label-${edge.id}`}
            type="button"
            data-canvas-edge="1"
            onPointerDown={(e) => {
              if (!interactive) return;
              e.stopPropagation();
            }}
            onClick={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              onSelectEdge(edge.id);
            }}
            onContextMenu={(e) => {
              if (!interactive) return;
              openContextMenu(
                e,
                [
                  {
                    label: tr('编辑连线文字与颜色', 'Edit label & color'),
                    icon: <Link2 className="w-3.5 h-3.5" />,
                    onClick: () => onSelectEdge(edge.id),
                  },
                  ...(onInsertBridge
                    ? [
                        {
                          label: tr('中间插入过渡节点', 'Insert bridge node'),
                          icon: (
                            <PlusCircle
                              className="w-3.5 h-3.5"
                              style={{ color: 'var(--accent-indigo)' }}
                            />
                          ),
                          onClick: () => onInsertBridge(edge.id),
                        },
                      ]
                    : []),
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
                tr(`连线：${edge.label}`, `Link: ${edge.label}`)
              );
            }}
            title={edge.label}
            className="absolute inline-flex items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium select-none"
            style={{
              left: labelBox.cx,
              top: labelBox.cy,
              height: EDGE_LABEL_HEIGHT,
              maxWidth: EDGE_LABEL_MAX_W,
              transform: 'translate(-50%, -50%)',
              opacity: labelOpacity,
              pointerEvents: interactive ? 'auto' : 'none',
              cursor: interactive ? 'pointer' : 'default',
              transition: 'opacity 160ms ease, box-shadow 150ms ease, border-color 150ms ease',
              background: isSel
                ? 'var(--bg-elevated)'
                : 'color-mix(in srgb, var(--bg-elevated) 92%, transparent)',
              backdropFilter: 'blur(6px)',
              WebkitBackdropFilter: 'blur(6px)',
              color: 'var(--text-ink)',
              border: isSel ? `1.5px solid ${color}` : '1px solid var(--border-ink)',
              boxShadow: isSel
                ? `0 2px 10px color-mix(in srgb, ${color} 28%, transparent)`
                : '0 1px 4px rgba(15, 23, 42, 0.08)',
            }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ background: color }}
            />
            <span className="truncate leading-none">{edge.label}</span>
          </button>
        );
      })}
    </div>
  );
};

export const CanvasEdgeLabelsLayer = React.memo(CanvasEdgeLabelsLayerImpl);
CanvasEdgeLabelsLayer.displayName = 'CanvasEdgeLabelsLayer';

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
              `拖到目标卡片连线，或拖到空白处松手长出新节点（起点：${sourceTitle}）`,
              `Drop on a card to link, or on blank canvas to spawn a new node (from: ${sourceTitle})`
            )
          : tr(
              `连线模式：点击另一张卡片完成连线（起点：${sourceTitle}）`,
              `Connect mode: click another card to link (from: ${sourceTitle})`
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
  onInsertBridge?: (edgeId: string) => void;
}

export const CanvasEdgeInspector: React.FC<CanvasEdgeInspectorProps> = ({
  edge,
  onUpdate,
  onDelete,
  onInsertBridge,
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
        className="px-2 py-1 rounded-md text-[11px] cursor-pointer shrink-0 whitespace-nowrap"
        style={{
          background: edge.dashed ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
          color: edge.dashed ? 'var(--accent-indigo)' : 'var(--text-muted)',
        }}
      >
        {edge.dashed ? tr('虚线', 'Dashed') : tr('实线', 'Solid')}
      </button>
      {onInsertBridge && (
        <button
          type="button"
          onClick={() => onInsertBridge(edge.id)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer shrink-0 whitespace-nowrap hover:opacity-90 transition"
          style={{
            background: 'var(--accent-indigo-soft)',
            color: 'var(--accent-indigo)',
          }}
          title={tr(
            '将当前连线拆开，在中间插入一个过渡节点',
            'Split this connection and insert a bridge node in the middle'
          )}
        >
          <PlusCircle className="w-3.5 h-3.5 shrink-0" />
          {tr('中间插节点', 'Insert node')}
        </button>
      )}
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
