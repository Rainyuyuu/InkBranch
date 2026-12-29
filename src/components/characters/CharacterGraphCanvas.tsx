import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Link2,
  Maximize2,
  Sparkles,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  clampZoom,
  computePinchTransform,
  createPinchAnchor,
  findCardAtWorldPoint,
  type PinchAnchor,
} from '../../lib/canvasTouch';
import { getStoryAnalyticsIndex } from '../../lib/storyAnalytics';
import { useI18n } from '../../store/SettingsContext';
import type { Character, CharacterRelation, NovelData, Point2D } from '../../types/novel';
import { useConfirm } from '../ConfirmDialog';
import { useContextMenu } from '../ContextMenu';

const CHAR_NODE_W = 156;
const CHAR_NODE_H = 84;
const GRAPH_WORLD_W = 2400;
const GRAPH_WORLD_H = 1600;
const GRAPH_MIN_ZOOM = 0.45;
const GRAPH_MAX_ZOOM = 1.8;

export interface CharacterGraphCanvasProps {
  data: NovelData;
  currentBranch: string;
  charMap: Map<string, Character>;
  selectedCharId: string | null;
  resolveAssetUrl: (path?: string) => string;
  onInspectCharacter: (charId: string) => void;
  onUpdateCharacterPosition: (charId: string, position: Point2D) => void;
  onDeleteCharacter: (charId: string) => void;
  onUpdateRelation: (relId: string, patch: Partial<CharacterRelation>) => void;
  onDeleteRelation: (relId: string) => void;
  onOpenRelationModal: (sourceId: string, targetId?: string) => void;
  onOpenStateEvolution: (character: Character) => void;
}

export const CharacterGraphCanvas: React.FC<CharacterGraphCanvasProps> = ({
  data,
  currentBranch,
  charMap,
  selectedCharId,
  resolveAssetUrl,
  onInspectCharacter,
  onUpdateCharacterPosition,
  onDeleteCharacter,
  onUpdateRelation,
  onDeleteRelation,
  onOpenRelationModal,
  onOpenStateEvolution,
}) => {
  const { tr } = useI18n();
  const confirm = useConfirm();
  const { openContextMenu } = useContextMenu();

  const graphRef = useRef<HTMLDivElement | null>(null);
  const [graphZoom, setGraphZoom] = useState(1);
  const [graphPan, setGraphPan] = useState<Point2D>({ x: 0, y: 0 });
  const [isGraphPanning, setIsGraphPanning] = useState(false);
  const graphPanStartRef = useRef({ mx: 0, my: 0, px: 0, py: 0 });
  const activePointersRef = useRef<Map<number, Point2D>>(new Map());
  const pinchAnchorRef = useRef<PinchAnchor | null>(null);
  const primaryPointerIdRef = useRef<number | null>(null);
  const lastTouchTapRef = useRef<{ id: string; time: number } | null>(null);

  const [dragNode, setDragNode] = useState<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);

  // Drag-from-port quick connect support (desktop + mobile touch)
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [connectStartPoint, setConnectStartPoint] = useState<Point2D | null>(null);
  const [cursorWorld, setCursorWorld] = useState<Point2D | null>(null);
  const [hoverTargetCharId, setHoverTargetCharId] = useState<string | null>(null);

  const [selectedRelId, setSelectedRelId] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && connectSourceId) {
        setConnectSourceId(null);
        setConnectStartPoint(null);
        setCursorWorld(null);
        setHoverTargetCharId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [connectSourceId]);

  const selectedRel = data.relations.find((r) => r.id === selectedRelId) ?? null;
  const { charAppearanceCountMap } = getStoryAnalyticsIndex(data);

  const clientToGraphRel = (clientX: number, clientY: number): Point2D => {
    const rect = graphRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  const clientToGraphWorld = (clientX: number, clientY: number): Point2D => {
    const rel = clientToGraphRel(clientX, clientY);
    return {
      x: (rel.x - graphPan.x) / graphZoom,
      y: (rel.y - graphPan.y) / graphZoom,
    };
  };

  const tryCaptureGraphPointer = (pointerId: number) => {
    try {
      graphRef.current?.setPointerCapture(pointerId);
    } catch {
      // Ignore synthetic/unsupported capture
    }
  };

  const tryReleaseGraphPointer = (pointerId: number) => {
    try {
      if (graphRef.current?.hasPointerCapture(pointerId)) {
        graphRef.current.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore already-released capture
    }
  };

  const getEffectiveCharPos = (ch: Character): Point2D =>
    dragNode?.id === ch.id ? { x: dragNode.x, y: dragNode.y } : ch.position;

  const cancelPortConnect = () => {
    setConnectSourceId(null);
    setConnectStartPoint(null);
    setCursorWorld(null);
    setHoverTargetCharId(null);
  };

  const registerGraphPointerDown = (
    e: React.PointerEvent,
    captureImmediately = false
  ): boolean => {
    const rel = clientToGraphRel(e.clientX, e.clientY);
    activePointersRef.current.set(e.pointerId, rel);
    if (captureImmediately) {
      tryCaptureGraphPointer(e.pointerId);
    }

    if (activePointersRef.current.size >= 2) {
      for (const pid of activePointersRef.current.keys()) {
        tryCaptureGraphPointer(pid);
      }
      const pts = Array.from(activePointersRef.current.values());
      pinchAnchorRef.current = createPinchAnchor(pts[0], pts[1], graphPan, graphZoom);
      setDragNode(null);
      setIsGraphPanning(false);
      if (connectSourceId) {
        cancelPortConnect();
      }
      primaryPointerIdRef.current = null;
      return true;
    }

    primaryPointerIdRef.current = e.pointerId;
    return false;
  };

  const startPortDrag = (e: React.PointerEvent, ch: Character, portX: number, portY: number) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    if (registerGraphPointerDown(e, true)) return;
    setSelectedRelId(null);
    setConnectSourceId(ch.id);
    setConnectStartPoint({ x: portX, y: portY });
    setCursorWorld(clientToGraphWorld(e.clientX, e.clientY));
  };

  const handleGraphPointerMove = (e: React.PointerEvent) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, clientToGraphRel(e.clientX, e.clientY));
    }

    if (activePointersRef.current.size >= 2 && pinchAnchorRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const next = computePinchTransform(
        pinchAnchorRef.current,
        pts[0],
        pts[1],
        GRAPH_MIN_ZOOM,
        GRAPH_MAX_ZOOM
      );
      setGraphZoom(next.zoom);
      setGraphPan(next.pan);
      return;
    }

    if (connectSourceId) {
      const worldPt = clientToGraphWorld(e.clientX, e.clientY);
      setCursorWorld(worldPt);
      const hitId = findCardAtWorldPoint(
        worldPt,
        data.characters,
        getEffectiveCharPos,
        CHAR_NODE_W,
        CHAR_NODE_H,
        connectSourceId
      );
      setHoverTargetCharId(hitId);
      return;
    }

    if (primaryPointerIdRef.current !== null && e.pointerId !== primaryPointerIdRef.current) {
      return;
    }

    if (dragNode) {
      const rawDx = e.clientX - dragNode.startX;
      const rawDy = e.clientY - dragNode.startY;
      const threshold = e.pointerType === 'touch' ? 7 : 4;
      const moved = dragNode.moved || Math.hypot(rawDx, rawDy) > threshold;
      if (moved) tryCaptureGraphPointer(e.pointerId);
      const dx = rawDx / graphZoom;
      const dy = rawDy / graphZoom;
      setDragNode((cur) =>
        cur
          ? {
              ...cur,
              moved,
              x: Math.max(20, Math.round(cur.origX + dx)),
              y: Math.max(20, Math.round(cur.origY + dy)),
            }
          : cur
      );
      return;
    }

    if (isGraphPanning) {
      setGraphPan({
        x: graphPanStartRef.current.px + (e.clientX - graphPanStartRef.current.mx),
        y: graphPanStartRef.current.py + (e.clientY - graphPanStartRef.current.my),
      });
    }
  };

  const handleGraphPointerUpOrCancel = (e?: React.PointerEvent) => {
    if (e) {
      activePointersRef.current.delete(e.pointerId);
      tryReleaseGraphPointer(e.pointerId);
    } else {
      activePointersRef.current.clear();
    }

    if (pinchAnchorRef.current) {
      if (activePointersRef.current.size < 2) {
        pinchAnchorRef.current = null;
        primaryPointerIdRef.current = null;
      }
      return;
    }

    if (e && primaryPointerIdRef.current !== null && e.pointerId !== primaryPointerIdRef.current) {
      return;
    }
    primaryPointerIdRef.current = null;

    if (connectSourceId) {
      const finalTarget =
        e && e.pointerType !== 'mouse'
          ? findCardAtWorldPoint(
              clientToGraphWorld(e.clientX, e.clientY),
              data.characters,
              getEffectiveCharPos,
              CHAR_NODE_W,
              CHAR_NODE_H,
              connectSourceId
            )
          : hoverTargetCharId;
      const srcId = connectSourceId;
      cancelPortConnect();
      if (finalTarget && finalTarget !== srcId) {
        onOpenRelationModal(srcId, finalTarget);
      }
      return;
    }

    if (
      dragNode &&
      dragNode.moved &&
      (dragNode.x !== dragNode.origX || dragNode.y !== dragNode.origY)
    ) {
      onUpdateCharacterPosition(dragNode.id, { x: dragNode.x, y: dragNode.y });
    }

    if (e && e.pointerType !== 'mouse' && dragNode && !dragNode.moved) {
      const now = Date.now();
      const last = lastTouchTapRef.current;
      if (last && last.id === dragNode.id && now - last.time <= 340) {
        lastTouchTapRef.current = null;
        onInspectCharacter(dragNode.id);
      } else {
        lastTouchTapRef.current = { id: dragNode.id, time: now };
      }
    }

    setDragNode(null);
    setIsGraphPanning(false);
  };

  const portDotCls =
    'absolute w-3 h-3 rounded-full border-2 border-white transition-transform cursor-crosshair z-20 hover:scale-125';

  return (
    <div className="flex-1 flex overflow-hidden">
      {/* Interactive Relationship Canvas (Mouse + Touch Pan / Drag / Pinch-Zoom / Port Connect) */}
      <div
        ref={graphRef}
        className="flex-1 relative overflow-hidden canvas-dot-grid select-none touch-none"
        style={{
          cursor: isGraphPanning ? 'grabbing' : connectSourceId ? 'crosshair' : 'grab',
        }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          if ((e.target as Element).closest('[data-graph-dock="1"], [data-graph-edge="1"]')) {
            return;
          }
          if (registerGraphPointerDown(e, true)) return;
          setSelectedRelId(null);
          setIsGraphPanning(true);
          graphPanStartRef.current = {
            mx: e.clientX,
            my: e.clientY,
            px: graphPan.x,
            py: graphPan.y,
          };
        }}
        onPointerMove={handleGraphPointerMove}
        onPointerUp={handleGraphPointerUpOrCancel}
        onPointerCancel={handleGraphPointerUpOrCancel}
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            const delta = e.deltaY > 0 ? -0.08 : 0.08;
            setGraphZoom((z) => clampZoom(z + delta, GRAPH_MIN_ZOOM, GRAPH_MAX_ZOOM));
          }
        }}
        onClick={() => setSelectedRelId(null)}
      >
        {/* Active port drag-connect banner */}
        {connectSourceId && (
          <div
            className="absolute top-4 left-1/2 -translate-x-1/2 z-30 px-4 py-1.5 rounded-full text-xs font-medium text-white shadow-lg flex items-center gap-2"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <Link2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              {tr(
                `拖到目标角色上松手以建立关系（起点：${charMap.get(connectSourceId)?.name ?? ''}）`,
                `Release over a target character to link (from: ${charMap.get(connectSourceId)?.name ?? ''})`
              )}
            </span>
          </div>
        )}

        {/* Floating relation quick editor when a relation line is clicked */}
        {selectedRel && (
          <div
            data-graph-dock="1"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-4 left-4 z-30 inline-flex flex-wrap items-center gap-2.5 paper-elevated rounded-xl px-3.5 py-2 text-xs max-w-[calc(100%-32px)]"
          >
            <span className="font-medium" style={{ color: 'var(--text-muted)' }}>
              {charMap.get(selectedRel.sourceId)?.name} — {charMap.get(selectedRel.targetId)?.name}
            </span>
            <input
              value={selectedRel.label}
              onChange={(e) => onUpdateRelation(selectedRel.id, { label: e.target.value })}
              placeholder={tr('关系文字', 'Relation label')}
              className="w-28 px-2 py-1 rounded-md text-xs outline-none"
              style={{
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-ink)',
              }}
            />
            <input
              type="color"
              value={selectedRel.color || '#2B4C7E'}
              onChange={(e) => onUpdateRelation(selectedRel.id, { color: e.target.value })}
              className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
              title={tr('自定义连线颜色', 'Custom line color')}
            />
            <button
              type="button"
              onClick={() => onUpdateRelation(selectedRel.id, { dashed: !selectedRel.dashed })}
              className="px-2 py-1 rounded-md text-[11px] cursor-pointer"
              style={{
                background: selectedRel.dashed ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
                color: selectedRel.dashed ? 'var(--accent-indigo)' : 'var(--text-muted)',
              }}
            >
              {selectedRel.dashed ? tr('虚线', 'Dashed') : tr('实线', 'Solid')}
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteRelation(selectedRel.id);
                setSelectedRelId(null);
              }}
              className="p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
              title={tr('删除此关系', 'Delete relation')}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Bottom-Right Zoom Controls */}
        <div
          data-graph-dock="1"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-4 right-4 z-30 flex items-center rounded-xl p-1 ink-floating-dock text-xs"
        >
          <button
            type="button"
            onClick={() => setGraphZoom((z) => clampZoom(z - 0.1, GRAPH_MIN_ZOOM, GRAPH_MAX_ZOOM))}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
            title={tr('缩小', 'Zoom out')}
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span
            className="px-2 text-[11px] font-mono-code min-w-[44px] text-center"
            style={{ color: 'var(--text-muted)' }}
          >
            {Math.round(graphZoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setGraphZoom((z) => clampZoom(z + 0.1, GRAPH_MIN_ZOOM, GRAPH_MAX_ZOOM))}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
            title={tr('放大', 'Zoom in')}
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <div className="h-3.5 w-px mx-0.5" style={{ background: 'var(--border-ink)' }} />
          <button
            type="button"
            onClick={() => {
              setGraphZoom(1);
              setGraphPan({ x: 0, y: 0 });
            }}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
            title={tr('重置视角', 'Reset view')}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <div
          className="absolute inset-0 origin-top-left"
          style={{
            transform: `translate3d(${graphPan.x}px, ${graphPan.y}px, 0) scale(${graphZoom})`,
            willChange: 'transform',
            width: GRAPH_WORLD_W,
            height: GRAPH_WORLD_H,
          }}
        >
          {/* SVG relations */}
          <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible">
            {data.relations.map((rel) => {
              const src = charMap.get(rel.sourceId);
              const dst = charMap.get(rel.targetId);
              if (!src || !dst) return null;
              const lineColor = rel.color || '#2B4C7E';
              const srcPos = getEffectiveCharPos(src);
              const dstPos = getEffectiveCharPos(dst);
              const x1 = srcPos.x + 76;
              const y1 = srcPos.y + 42;
              const x2 = dstPos.x + 76;
              const y2 = dstPos.y + 42;
              const midX = (x1 + x2) / 2;
              const midY = (y1 + y2) / 2;
              const isSel = selectedRelId === rel.id;

              return (
                <g
                  key={rel.id}
                  data-graph-edge="1"
                  className="pointer-events-auto cursor-pointer"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedRelId(rel.id);
                  }}
                >
                  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={14} />
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={lineColor}
                    strokeWidth={isSel ? 3.2 : 2}
                    strokeDasharray={rel.dashed ? '6 4' : undefined}
                    opacity={isSel ? 1 : 0.85}
                  />
                  {rel.label && (
                    <g transform={`translate(${midX}, ${midY})`}>
                      <rect
                        x={-(rel.label.length * 6 + 12)}
                        y={-11}
                        width={rel.label.length * 12 + 24}
                        height={22}
                        rx={11}
                        fill="var(--bg-elevated)"
                        stroke={isSel ? lineColor : 'var(--border-ink)'}
                        strokeWidth={isSel ? 1.8 : 1}
                      />
                      <text
                        textAnchor="middle"
                        dy="4"
                        fontSize="11"
                        fill="var(--text-ink)"
                        fontWeight="500"
                      >
                        {rel.label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Live rubber-band preview line while dragging a character port */}
            {connectSourceId && connectStartPoint && cursorWorld && (
              <line
                x1={connectStartPoint.x}
                y1={connectStartPoint.y}
                x2={cursorWorld.x}
                y2={cursorWorld.y}
                stroke="var(--accent-indigo)"
                strokeWidth={2.5}
                strokeDasharray="6 4"
                opacity={0.9}
              />
            )}
          </svg>

          {/* Draggable Character Nodes */}
          {data.characters.map((ch) => {
            const isSelected = selectedCharId === ch.id;
            const isConnectSrc = connectSourceId === ch.id;
            const isConnectHover =
              connectSourceId !== null &&
              connectSourceId !== ch.id &&
              hoverTargetCharId === ch.id;
            const appearanceCount = charAppearanceCountMap.get(ch.id) ?? 0;
            const nodePos = getEffectiveCharPos(ch);
            const portTitle = tr('按住拖到另一角色建立关系', 'Drag to another character to link');

            return (
              <div
                key={ch.id}
                onMouseEnter={() => {
                  if (connectSourceId && connectSourceId !== ch.id) {
                    setHoverTargetCharId(ch.id);
                  }
                }}
                onMouseLeave={() => {
                  setHoverTargetCharId((cur) => (cur === ch.id ? null : cur));
                }}
                onPointerDown={(e) => {
                  if (e.pointerType === 'mouse' && e.button !== 0) return;
                  if ((e.target as HTMLElement).closest('[data-char-port="1"]')) return;
                  if (connectSourceId) return;
                  e.stopPropagation();
                  if (registerGraphPointerDown(e)) return;
                  setDragNode({
                    id: ch.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: ch.position.x,
                    origY: ch.position.y,
                    x: ch.position.x,
                    y: ch.position.y,
                    moved: false,
                  });
                }}
                onClick={(e) => {
                  e.stopPropagation();
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onInspectCharacter(ch.id);
                }}
                onContextMenu={(e) =>
                  openContextMenu(
                    e,
                    [
                      {
                        label: tr('打开角色档案', 'Open character profile'),
                        icon: (
                          <Activity className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
                        ),
                        onClick: () => onInspectCharacter(ch.id),
                      },
                      {
                        label: tr('查看状态演变时间线', 'View state evolution timeline'),
                        icon: <Sparkles className="w-3.5 h-3.5" />,
                        onClick: () => onOpenStateEvolution(ch),
                      },
                      {
                        label: tr('从此角色新建关系连线', 'New relation from this character'),
                        icon: <Link2 className="w-3.5 h-3.5" />,
                        onClick: () => onOpenRelationModal(ch.id),
                      },
                      { type: 'divider' },
                      {
                        label: tr('删除角色', 'Delete character'),
                        danger: true,
                        icon: <Trash2 className="w-3.5 h-3.5" />,
                        onClick: () => {
                          void confirm({
                            title: tr('删除角色', 'Delete character'),
                            message: tr(
                              `确定删除角色「${ch.name}」吗？`,
                              `Are you sure you want to delete "${ch.name}"?`
                            ),
                            confirmText: tr('删除', 'Delete'),
                            danger: true,
                          }).then((ok) => {
                            if (ok) onDeleteCharacter(ch.id);
                          });
                        },
                      },
                    ],
                    tr(`角色：${ch.name}`, `Character: ${ch.name}`)
                  )
                }
                title={tr(
                  '拖拽调整位置 · 从左右圆点拖出关系线 · 双击打开人物档案',
                  'Drag to move · Drag side dots to link · Double-click to open profile'
                )}
                className="absolute w-[156px] rounded-xl p-3 cursor-move transition-shadow group"
                style={{
                  left: nodePos.x,
                  top: nodePos.y,
                  background: 'var(--bg-elevated)',
                  border: isConnectHover
                    ? '2.5px solid var(--accent-indigo)'
                    : isConnectSrc
                      ? '2px solid var(--accent-vermilion)'
                      : isSelected
                        ? `2px solid ${ch.color}`
                        : '1px solid var(--border-ink)',
                  boxShadow: isConnectHover
                    ? '0 0 0 5px var(--accent-indigo-soft)'
                    : isSelected
                      ? 'var(--shadow-float)'
                      : 'var(--shadow-card)',
                }}
              >
                {/* Right & Left quick-connect port dots */}
                <div
                  data-char-port="1"
                  onPointerDown={(e) =>
                    startPortDrag(e, ch, nodePos.x + CHAR_NODE_W, nodePos.y + CHAR_NODE_H / 2)
                  }
                  className={`${portDotCls} -right-1.5 top-1/2 -translate-y-1/2 opacity-45 group-hover:opacity-100`}
                  style={{ background: ch.color }}
                  title={portTitle}
                />
                <div
                  data-char-port="1"
                  onPointerDown={(e) =>
                    startPortDrag(e, ch, nodePos.x, nodePos.y + CHAR_NODE_H / 2)
                  }
                  className={`${portDotCls} -left-1.5 top-1/2 -translate-y-1/2 opacity-45 group-hover:opacity-100`}
                  style={{ background: ch.color }}
                  title={portTitle}
                />

                <div className="flex items-center gap-2.5">
                  {ch.avatar ? (
                    <img
                      src={resolveAssetUrl(ch.avatar)}
                      alt={ch.name}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-full object-cover shrink-0 border"
                      style={{ borderColor: ch.color }}
                    />
                  ) : (
                    <div
                      className="w-9 h-9 rounded-full flex items-center justify-center text-white font-serif-editorial font-bold text-sm shrink-0"
                      style={{ background: ch.color }}
                    >
                      {ch.name.slice(0, 1)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="font-serif-editorial font-semibold text-sm truncate">
                      {ch.name}
                    </div>
                    <div className="text-[10.5px] truncate" style={{ color: 'var(--text-muted)' }}>
                      {ch.alias || ch.role || tr('角色', 'Character')}
                    </div>
                  </div>
                </div>

                <div
                  className="mt-2 pt-2 border-t flex items-center justify-between text-[10.5px]"
                  style={{ borderColor: 'var(--border-ink)', color: 'var(--text-muted)' }}
                >
                  {ch.role ? (
                    <span
                      className="px-1.5 py-0.5 rounded text-[10px] truncate max-w-[78px]"
                      style={{ background: 'var(--bg-subtle)', color: 'var(--text-ink)' }}
                    >
                      {ch.role}
                    </span>
                  ) : (
                    <span />
                  )}
                  <span>
                    {tr(
                      `出场 ${appearanceCount} 次`,
                      `${appearanceCount} scene${appearanceCount === 1 ? '' : 's'}`
                    )}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right compact relations & branch-fate sidebar */}
      <div
        className="hidden lg:block w-[310px] shrink-0 border-l overflow-y-auto p-4 space-y-4"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-vermilion)' }} />
            {tr('当前分支人物命运速览', 'Character fates on this branch')}
          </div>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {tr('分支', 'Branch')}{' '}
            <span className="font-mono-code font-semibold">{currentBranch}</span>
          </p>
          <div className="mt-2.5 space-y-2">
            {data.characters.length === 0 ? (
              <p className="text-xs py-2" style={{ color: 'var(--text-faint)' }}>
                {tr('暂无角色', 'No characters yet')}
              </p>
            ) : (
              data.characters.map((ch) => (
                <div
                  key={ch.id}
                  onClick={() => onInspectCharacter(ch.id)}
                  className="p-2.5 rounded-lg cursor-pointer transition hover:bg-[var(--bg-hover)]"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                >
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: ch.color }} />
                    <span className="text-xs font-semibold truncate">{ch.name}</span>
                    <span className="text-[10.5px] ml-auto truncate" style={{ color: 'var(--text-faint)' }}>
                      {ch.faction}
                    </span>
                  </div>
                  <p className="text-[11.5px] mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    {ch.fateInBranch || tr('尚未记录本线命运…', 'No branch fate recorded yet…')}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="pt-3 border-t" style={{ borderColor: 'var(--border-ink)' }}>
          <div className="text-xs font-semibold mb-2">
            {tr(`关系列表（${data.relations.length}）`, `Relations (${data.relations.length})`)}
          </div>
          <div className="space-y-2">
            {data.relations.length === 0 ? (
              <p className="text-xs py-2" style={{ color: 'var(--text-faint)' }}>
                {tr('尚未添加任何关系', 'No relations added yet')}
              </p>
            ) : (
              data.relations.map((rel) => {
                const s = charMap.get(rel.sourceId);
                const t = charMap.get(rel.targetId);
                const lineColor = rel.color || '#2B4C7E';
                return (
                  <div
                    key={rel.id}
                    onClick={() => setSelectedRelId(rel.id)}
                    className="p-2.5 rounded-lg text-xs cursor-pointer transition"
                    style={{
                      background:
                        selectedRelId === rel.id ? 'var(--accent-indigo-soft)' : 'var(--bg-canvas)',
                      border: '1px solid var(--border-ink)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">
                        {s?.name ?? '?'} — {t?.name ?? '?'}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteRelation(rel.id);
                          if (selectedRelId === rel.id) setSelectedRelId(null);
                        }}
                        className="p-0.5 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
                        title={tr('删除此关系', 'Delete relation')}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <span
                        className="px-1.5 py-0.5 rounded text-[10px] text-white"
                        style={{ background: lineColor }}
                      >
                        {rel.label || tr('未命名关系', 'Untitled relation')}
                      </span>
                    </div>
                    {rel.description && (
                      <p className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                        {rel.description}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
