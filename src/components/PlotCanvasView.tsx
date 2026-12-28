import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Filter,
  FolderPlus,
  GitFork,
  LayoutGrid,
  Link2,
  Maximize2,
  Network,
  Plus,
  Trash2,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  clampZoom,
  computePinchTransform,
  createPinchAnchor,
  findCardAtWorldPoint,
  type PinchAnchor,
} from '../lib/canvasTouch';
import { useNovel } from '../store/NovelContext';
import type { CanvasFrame, PlotCard, Point2D } from '../types/novel';
import { useContextMenu, useSceneContextMenu } from './ContextMenu';
import { MentionRichText } from './MentionField';

const CARD_W = 264;
const CARD_H = 148;

function computeSmartBezier(src: Point2D, dst: Point2D): { pathD: string; midX: number; midY: number } {
  const sCx = src.x + CARD_W / 2;
  const sCy = src.y + CARD_H / 2;
  const dCx = dst.x + CARD_W / 2;
  const dCy = dst.y + CARD_H / 2;

  const dx = dCx - sCx;
  const dy = dCy - sCy;

  let x1: number, y1: number, x2: number, y2: number, c1x: number, c1y: number, c2x: number, c2y: number;

  if (Math.abs(dx) >= Math.abs(dy)) {
    // Horizontal connection
    if (dx >= 0) {
      x1 = src.x + CARD_W;
      y1 = sCy;
      x2 = dst.x;
      y2 = dCy;
      const offset = Math.max(55, Math.abs(x2 - x1) * 0.45);
      c1x = x1 + offset;
      c1y = y1;
      c2x = x2 - offset;
      c2y = y2;
    } else {
      x1 = src.x;
      y1 = sCy;
      x2 = dst.x + CARD_W;
      y2 = dCy;
      const offset = Math.max(55, Math.abs(x2 - x1) * 0.45);
      c1x = x1 - offset;
      c1y = y1;
      c2x = x2 + offset;
      c2y = y2;
    }
  } else {
    // Vertical connection
    if (dy >= 0) {
      x1 = sCx;
      y1 = src.y + CARD_H;
      x2 = dCx;
      y2 = dst.y;
      const offset = Math.max(50, Math.abs(y2 - y1) * 0.45);
      c1x = x1;
      c1y = y1 + offset;
      c2x = x2;
      c2y = y2 - offset;
    } else {
      x1 = sCx;
      y1 = src.y;
      x2 = dCx;
      y2 = dst.y + CARD_H;
      const offset = Math.max(50, Math.abs(y2 - y1) * 0.45);
      c1x = x1;
      c1y = y1 - offset;
      c2x = x2;
      c2y = y2 + offset;
    }
  }

  const pathD = `M ${x1} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x2} ${y2}`;
  // Cubic bezier midpoint at t = 0.5
  const midX = 0.125 * x1 + 0.375 * c1x + 0.375 * c2x + 0.125 * x2;
  const midY = 0.125 * y1 + 0.375 * c1y + 0.375 * c2y + 0.125 * y2;
  return { pathD, midX, midY };
}

export const PlotCanvasView: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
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
    notify,
  } = useNovel();

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const { openContextMenu } = useContextMenu();
  const openSceneMenu = useSceneContextMenu();
  const [subMode, setSubMode] = useState<'canvas' | 'board'>('canvas');
  const [zoom, setZoom] = useState(0.82);
  const [pan, setPan] = useState({ x: 24, y: 24 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef({ mx: 0, my: 0, px: 0, py: 0 });
  const activePointersRef = useRef<Map<number, Point2D>>(new Map());
  const pinchAnchorRef = useRef<PinchAnchor | null>(null);
  const primaryPointerIdRef = useRef<number | null>(null);
  const lastTouchTapRef = useRef<{ id: string; time: number } | null>(null);

  const [draggingCard, setDraggingCard] = useState<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    dx: number;
    dy: number;
    moved: boolean;
  } | null>(null);
  const suppressNextCardClickRef = useRef(false);

  // Connecting state (supports BOTH dragging from a port dot AND clicking the link button)
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [isDragConnecting, setIsDragConnecting] = useState(false);
  const [connectStartPoint, setConnectStartPoint] = useState<Point2D | null>(null);
  const [cursorWorld, setCursorWorld] = useState<Point2D | null>(null);
  const [hoverTargetCardId, setHoverTargetCardId] = useState<string | null>(null);

  const [newEdgeColor, setNewEdgeColor] = useState('#2B4C7E');
  const [newEdgeDashed, setNewEdgeDashed] = useState(false);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [selectedFrameId, setSelectedFrameId] = useState<string | null>(null);
  const [filterCharId, setFilterCharId] = useState<string>('all');

  const [draggingFrame, setDraggingFrame] = useState<{
    id: string;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    dx: number;
    dy: number;
    origFrame: CanvasFrame;
    memberOrigPositions: { id: string; x: number; y: number }[];
  } | null>(null);

  const data = repo?.data;
  const colLabel = data?.axisLabels?.columnLabel || '卷 / 篇章';
  const rowLabel = data?.axisLabels?.rowLabel || '线索 / 视角';
  const trackMap = useMemo(() => new Map((data?.tracks ?? []).map((t) => [t.id, t])), [data?.tracks]);
  const actMap = useMemo(() => new Map((data?.acts ?? []).map((a) => [a.id, a])), [data?.acts]);
  const charMap = useMemo(() => new Map((data?.characters ?? []).map((c) => [c.id, c])), [data?.characters]);
  const cardMap = useMemo(() => new Map((data?.plotCards ?? []).map((c) => [c.id, c])), [data?.plotCards]);

  // Cancel connect mode on Esc
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConnectSourceId(null);
        setIsDragConnecting(false);
        setConnectStartPoint(null);
        setCursorWorld(null);
        setHoverTargetCardId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!data) return null;

  const selectedEdge = data.plotEdges.find((e) => e.id === selectedEdgeId) ?? null;

  const clientToCanvasRel = (clientX: number, clientY: number): Point2D => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  };

  const clientToWorld = (clientX: number, clientY: number): Point2D => {
    const rel = clientToCanvasRel(clientX, clientY);
    return {
      x: (rel.x - pan.x) / zoom,
      y: (rel.y - pan.y) / zoom,
    };
  };

  const tryCapturePointer = (pointerId: number) => {
    try {
      canvasRef.current?.setPointerCapture(pointerId);
    } catch {
      // Ignore synthetic/unsupported capture
    }
  };

  const tryReleasePointer = (pointerId: number) => {
    try {
      if (canvasRef.current?.hasPointerCapture(pointerId)) {
        canvasRef.current.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore already-released capture
    }
  };

  /**
   * 登记画布上的指针按下事件；当同时存在两根手指时自动切换为双指捏合缩放模式，返回 true 表示已接管为捏合手势。
   * `captureImmediately` 仅在背景平移、端口连线或双指捏合时立刻捕获，卡片/节点拖曳在超过位移阈值后再捕获，保证点击与双击 100% 原生触发。
   */
  const registerCanvasPointerDown = (
    e: React.PointerEvent,
    captureImmediately = false
  ): boolean => {
    const rel = clientToCanvasRel(e.clientX, e.clientY);
    activePointersRef.current.set(e.pointerId, rel);
    if (captureImmediately) {
      tryCapturePointer(e.pointerId);
    }

    if (activePointersRef.current.size >= 2) {
      for (const pid of activePointersRef.current.keys()) {
        tryCapturePointer(pid);
      }
      const pts = Array.from(activePointersRef.current.values());
      pinchAnchorRef.current = createPinchAnchor(pts[0], pts[1], pan, zoom);
      // 取消进行中的单指拖拽/连线，避免双指缩放时卡片跟着跳动
      setDraggingCard(null);
      setDraggingFrame(null);
      setIsPanning(false);
      if (isDragConnecting) {
        setConnectSourceId(null);
        setIsDragConnecting(false);
        setConnectStartPoint(null);
        setCursorWorld(null);
        setHoverTargetCardId(null);
      }
      primaryPointerIdRef.current = null;
      return true;
    }

    primaryPointerIdRef.current = e.pointerId;
    return false;
  };

  const finishConnection = (sourceId: string, targetId: string) => {
    if (sourceId !== targetId) {
      addPlotEdge(sourceId, targetId, '', newEdgeColor, newEdgeDashed);
      notify('连线成功！点击连线可填写说明文字或改颜色', 'success');
    }
    setConnectSourceId(null);
    setIsDragConnecting(false);
    setConnectStartPoint(null);
    setCursorWorld(null);
    setHoverTargetCardId(null);
  };

  const handleAutoLayout = () => {
    const sortedActs = [...data.acts].sort((a, b) => a.order - b.order);
    const sortedTracks = [...data.tracks].sort((a, b) => a.order - b.order);
    const actIdx = new Map(sortedActs.map((a, i) => [a.id, i]));
    const trackIdx = new Map(sortedTracks.map((t, i) => [t.id, i]));
    const cellCounters = new Map<string, number>();

    data.plotCards.forEach((card) => {
      const ai = actIdx.get(card.actId) ?? 0;
      const ti = trackIdx.get(card.trackId) ?? 0;
      const key = `${ai}-${ti}`;
      const seq = cellCounters.get(key) ?? 0;
      cellCounters.set(key, seq + 1);
      updatePlotCard(card.id, {
        position: {
          x: 70 + ai * 350 + seq * 28,
          y: 70 + ti * 220 + seq * 165,
        },
      });
    });
    setPan({ x: 24, y: 20 });
    setZoom(0.8);
    notify(`已按「${colLabel}」与「${rowLabel}」自动整理画布排布`, 'info');
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, clientToCanvasRel(e.clientX, e.clientY));
    }

    // 双指捏合缩放 + 同步双指平移
    if (activePointersRef.current.size >= 2 && pinchAnchorRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const next = computePinchTransform(pinchAnchorRef.current, pts[0], pts[1], 0.45, 1.6);
      setZoom(next.zoom);
      setPan(next.pan);
      return;
    }

    if (connectSourceId) {
      const worldPt = clientToWorld(e.clientX, e.clientY);
      setCursorWorld(worldPt);
      if (isDragConnecting) {
        const hitId = findCardAtWorldPoint(
          worldPt,
          data.plotCards,
          getEffectiveCardPos,
          CARD_W,
          CARD_H,
          connectSourceId
        );
        setHoverTargetCardId(hitId);
      }
    }

    if (primaryPointerIdRef.current !== null && e.pointerId !== primaryPointerIdRef.current) {
      return;
    }

    if (draggingFrame) {
      tryCapturePointer(e.pointerId);
      const dx = Math.round((e.clientX - draggingFrame.startX) / zoom);
      const dy = Math.round((e.clientY - draggingFrame.startY) / zoom);
      setDraggingFrame((cur) => (cur ? { ...cur, dx, dy } : cur));
      return;
    }

    if (draggingCard) {
      const rawDx = e.clientX - draggingCard.startX;
      const rawDy = e.clientY - draggingCard.startY;
      const threshold = e.pointerType === 'touch' ? 7 : 4;
      const moved = draggingCard.moved || Math.hypot(rawDx, rawDy) > threshold;
      if (moved) {
        suppressNextCardClickRef.current = true;
        tryCapturePointer(e.pointerId);
      }
      const dx = Math.round(rawDx / zoom);
      const dy = Math.round(rawDy / zoom);
      setDraggingCard((cur) => (cur ? { ...cur, dx, dy, moved } : cur));
      return;
    }

    if (isPanning) {
      setPan({
        x: panStartRef.current.px + (e.clientX - panStartRef.current.mx),
        y: panStartRef.current.py + (e.clientY - panStartRef.current.my),
      });
    }
  };

  const handlePointerUpOrCancel = (e?: React.PointerEvent) => {
    if (e) {
      activePointersRef.current.delete(e.pointerId);
      tryReleasePointer(e.pointerId);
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

    if (isDragConnecting && connectSourceId) {
      const finalTarget =
        e && e.pointerType !== 'mouse'
          ? findCardAtWorldPoint(
              clientToWorld(e.clientX, e.clientY),
              data.plotCards,
              getEffectiveCardPos,
              CARD_W,
              CARD_H,
              connectSourceId
            )
          : hoverTargetCardId;
      if (finalTarget && finalTarget !== connectSourceId) {
        finishConnection(connectSourceId, finalTarget);
      } else {
        setConnectSourceId(null);
        setIsDragConnecting(false);
        setConnectStartPoint(null);
        setCursorWorld(null);
        setHoverTargetCardId(null);
      }
    }

    // Commit final dragged card position once (no per-frame JSON serialization lag!)
    if (draggingCard && draggingCard.moved && (draggingCard.dx !== 0 || draggingCard.dy !== 0)) {
      updatePlotCard(draggingCard.id, {
        position: {
          x: draggingCard.origX + draggingCard.dx,
          y: draggingCard.origY + draggingCard.dy,
        },
      });
    }

    // Commit final dragged/resized frame & contained cards once
    if (draggingFrame && (draggingFrame.dx !== 0 || draggingFrame.dy !== 0)) {
      if (draggingFrame.mode === 'resize') {
        updateCanvasFrame(draggingFrame.id, {
          width: Math.max(240, draggingFrame.origFrame.width + draggingFrame.dx),
          height: Math.max(180, draggingFrame.origFrame.height + draggingFrame.dy),
        });
      } else {
        const nextX = draggingFrame.origFrame.x + draggingFrame.dx;
        const nextY = draggingFrame.origFrame.y + draggingFrame.dy;
        const memberMap = new Map(
          draggingFrame.memberOrigPositions.map((m) => [
            m.id,
            { x: m.x + draggingFrame.dx, y: m.y + draggingFrame.dy },
          ])
        );
        updateNovel((d) => ({
          ...d,
          canvasFrames: (d.canvasFrames ?? []).map((f) =>
            f.id === draggingFrame.id ? { ...f, x: nextX, y: nextY } : f
          ),
          plotCards: d.plotCards.map((c) => {
            const movedPos = memberMap.get(c.id);
            return movedPos ? { ...c, position: movedPos } : c;
          }),
        }));
      }
    }

    // 移动端双击检测（touch-action: none 下浏览器可能抑制 onDoubleClick）
    if (e && e.pointerType !== 'mouse' && draggingCard && !draggingCard.moved && !connectSourceId) {
      const now = Date.now();
      const last = lastTouchTapRef.current;
      if (last && last.id === draggingCard.id && now - last.time <= 340) {
        lastTouchTapRef.current = null;
        setInspector({ kind: 'plot', id: draggingCard.id });
      } else {
        lastTouchTapRef.current = { id: draggingCard.id, time: now };
      }
    }

    setDraggingCard(null);
    setDraggingFrame(null);
    setIsPanning(false);
  };

  const getEffectiveCardPos = (card: PlotCard): Point2D => {
    if (draggingCard && draggingCard.id === card.id) {
      return { x: draggingCard.origX + draggingCard.dx, y: draggingCard.origY + draggingCard.dy };
    }
    if (draggingFrame && draggingFrame.mode === 'move') {
      const m = draggingFrame.memberOrigPositions.find((x) => x.id === card.id);
      if (m) return { x: m.x + draggingFrame.dx, y: m.y + draggingFrame.dy };
    }
    return card.position;
  };

  const handleCardClick = (card: PlotCard) => {
    if (suppressNextCardClickRef.current) {
      suppressNextCardClickRef.current = false;
      return;
    }
    if (connectSourceId && !isDragConnecting) {
      finishConnection(connectSourceId, card.id);
      return;
    }
    setSelectedEdgeId(null);
  };

  const startPortDrag = (e: React.PointerEvent, card: PlotCard, portX: number, portY: number) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    if (registerCanvasPointerDown(e, true)) return;
    setSelectedEdgeId(null);
    setConnectSourceId(card.id);
    setIsDragConnecting(true);
    setConnectStartPoint({ x: portX, y: portY });
    setCursorWorld(clientToWorld(e.clientX, e.clientY));
  };

  const sortedActs = [...data.acts].sort((a, b) => a.order - b.order);

  // Rubber-band start coordinates when in click-to-connect or drag-to-connect mode
  const activeConnectStart: Point2D | null = useMemo(() => {
    if (connectStartPoint) return connectStartPoint;
    if (!connectSourceId) return null;
    const src = cardMap.get(connectSourceId);
    if (!src) return null;
    return { x: src.position.x + CARD_W, y: src.position.y + CARD_H / 2 };
  }, [connectStartPoint, connectSourceId, cardMap]);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Toolbar (hidden in embedded canvas mode — replaced by tldraw-style frosted floating docks!) */}
      {(!embedded || subMode === 'board') && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 px-5 ${embedded ? 'py-2' : 'py-3'} border-b`}
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
        >
          <div className="flex items-center gap-3">
            {!embedded ? (
              <div>
                <h2 className="font-serif-editorial text-lg font-semibold">场景自由画布与分栏</h2>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  从卡片边缘圆点直接拖拽到另一张卡片即可连线 · 双击卡片打开场景工作台
                </p>
              </div>
            ) : (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                按「{colLabel}」分栏纵览 · 双击卡片打开场景工作台
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div
              className="flex rounded-lg p-0.5"
              style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
            >
              <button
                onClick={() => setSubMode('canvas')}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition whitespace-nowrap"
                style={{
                  background: subMode === 'canvas' ? 'var(--bg-elevated)' : 'transparent',
                  color: subMode === 'canvas' ? 'var(--text-ink)' : 'var(--text-muted)',
                  boxShadow: subMode === 'canvas' ? 'var(--shadow-card)' : 'none',
                }}
              >
                <Network className="w-3.5 h-3.5" />
                自由画布
              </button>
              <button
                onClick={() => setSubMode('board')}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition whitespace-nowrap"
                style={{
                  background: subMode === 'board' ? 'var(--bg-elevated)' : 'transparent',
                  color: subMode === 'board' ? 'var(--text-ink)' : 'var(--text-muted)',
                  boxShadow: subMode === 'board' ? 'var(--shadow-card)' : 'none',
                }}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                按{colLabel}分栏
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      {subMode === 'canvas' ? (
        <div
          ref={canvasRef}
          className="flex-1 relative overflow-hidden canvas-dot-grid select-none touch-none"
          style={{ cursor: isPanning ? 'grabbing' : connectSourceId ? 'crosshair' : 'grab' }}
          onPointerDown={(e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            if ((e.target as Element).closest('[data-canvas-dock="1"], [data-canvas-edge="1"]')) {
              return;
            }
            const isBg =
              e.target === e.currentTarget || (e.target as HTMLElement).dataset.canvasBg === '1';
            if (!isBg && activePointersRef.current.size === 0) return;
            if (registerCanvasPointerDown(e, isBg)) return;
            if (isBg) {
              setConnectSourceId(null);
              setIsDragConnecting(false);
              setConnectStartPoint(null);
              setCursorWorld(null);
              setSelectedEdgeId(null);
              setSelectedFrameId(null);
              setIsPanning(true);
              panStartRef.current = { mx: e.clientX, my: e.clientY, px: pan.x, py: pan.y };
            }
          }}
          onContextMenu={(e) => {
            const rect = canvasRef.current?.getBoundingClientRect();
            const worldX = rect ? Math.round((e.clientX - rect.left - pan.x) / zoom) : 160;
            const worldY = rect ? Math.round((e.clientY - rect.top - pan.y) / zoom) : 160;
            openContextMenu(
              e,
              [
                {
                  label: '在此处新建待安排场景',
                  icon: <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
                  onClick: () =>
                    addPlotCard({
                      actId: '',
                      trackId: '',
                      title: '新待安排场景',
                      position: { x: Math.max(20, worldX - 130), y: Math.max(20, worldY - 60) },
                    }),
                },
                {
                  label: '在此处新建场景',
                  icon: <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
                  onClick: () =>
                    addPlotCard({
                      position: { x: Math.max(20, worldX - 130), y: Math.max(20, worldY - 60) },
                    }),
                },
                {
                  label: '在此处新建分组框',
                  icon: <FolderPlus className="w-3.5 h-3.5" />,
                  onClick: () =>
                    addCanvasFrame({
                      x: Math.max(20, worldX - 180),
                      y: Math.max(20, worldY - 120),
                    }),
                },
                { type: 'divider' },
                {
                  label: '自动排布所有场景',
                  icon: <Wand2 className="w-3.5 h-3.5" />,
                  onClick: handleAutoLayout,
                },
                {
                  label: '重置画布视角 (82%)',
                  icon: <Maximize2 className="w-3.5 h-3.5" />,
                  onClick: () => {
                    setZoom(0.82);
                    setPan({ x: 24, y: 24 });
                  },
                },
              ],
              '场景画布'
            );
          }}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUpOrCancel}
          onPointerCancel={handlePointerUpOrCancel}
          onWheel={(e) => {
            if (e.ctrlKey || e.metaKey) {
              e.preventDefault();
              const delta = e.deltaY > 0 ? -0.07 : 0.07;
              setZoom((z) => clampZoom(z + delta, 0.45, 1.6));
            }
          }}
        >
          {/* Top-Left Compact Frosted Pill: Canvas/Board Mode + Character Focus */}
          <div
            data-canvas-dock="1"
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute top-3 left-3 z-30 flex items-center gap-1.5 px-1.5 py-1 rounded-xl ink-floating-dock text-xs max-w-[calc(100%-24px)] overflow-x-auto"
          >
            <button
              onClick={() => setSubMode('canvas')}
              className="flex items-center gap-1 px-2 py-1 rounded-lg font-medium cursor-pointer transition"
              style={{
                background: 'var(--bg-subtle)',
                color: 'var(--text-ink)',
              }}
            >
              <Network className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
              自由画布
            </button>
            <button
              onClick={() => setSubMode('board')}
              className="flex items-center gap-1 px-2 py-1 rounded-lg cursor-pointer transition hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-muted)' }}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              按{colLabel}分栏
            </button>
            <div className="h-3.5 w-px mx-0.5" style={{ background: 'var(--border-ink)' }} />
            <div className="flex items-center gap-1 px-1.5">
              <Filter
                className="w-3 h-3"
                style={{
                  color: filterCharId !== 'all' ? 'var(--accent-indigo)' : 'var(--text-faint)',
                }}
              />
              <select
                value={filterCharId}
                onChange={(e) => setFilterCharId(e.target.value)}
                className="bg-transparent text-xs outline-none cursor-pointer border-0 !shadow-none"
                style={{
                  color: filterCharId !== 'all' ? 'var(--accent-indigo)' : 'var(--text-muted)',
                }}
              >
                <option value="all">聚焦人物…</option>
                {data.characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Bottom-Center tldraw / AFFiNE Frosted Floating Tool Dock */}
          {!selectedEdge && (
            <div
              data-canvas-dock="1"
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 px-2 py-1.5 rounded-2xl ink-floating-dock text-xs max-w-[calc(100%-24px)] overflow-x-auto"
            >
              <button
                onClick={() =>
                  addPlotCard({
                    position: {
                      x: Math.round((-pan.x + 280) / zoom),
                      y: Math.round((-pan.y + 170) / zoom),
                    },
                  })
                }
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl font-medium text-white cursor-pointer transition hover:opacity-95"
                style={{ background: 'var(--accent-indigo)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                新场景
              </button>
              <button
                onClick={() => {
                  const existing = data.canvasFrames ?? [];
                  const maxRight = existing.reduce((acc, f) => Math.max(acc, f.x + f.width), 0);
                  const created = addCanvasFrame({
                    x: existing.length > 0 ? maxRight + 40 : Math.round((-pan.x + 80) / zoom),
                    y: Math.round((-pan.y + 60) / zoom),
                  });
                  if (created) {
                    setSelectedFrameId(created.id);
                    notify('已添加分组框：拖标题栏可带着框内场景一起移动', 'info');
                  }
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl cursor-pointer transition hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-ink)' }}
                title="新建事件区域分组框（拖动框会连带移动框内场景卡）"
              >
                <FolderPlus className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                分组框
              </button>

              <div className="h-4 w-px mx-1" style={{ background: 'var(--border-ink)' }} />

              <div className="flex items-center gap-1.5 px-1.5 py-1 rounded-xl" title="新连线默认颜色与线型">
                <input
                  type="color"
                  value={newEdgeColor}
                  onChange={(e) => setNewEdgeColor(e.target.value)}
                  className="w-4 h-4 rounded-full cursor-pointer border-0 bg-transparent"
                />
                <button
                  onClick={() => setNewEdgeDashed((v) => !v)}
                  className="px-2 py-0.5 rounded-lg text-[11px] cursor-pointer transition hover:bg-[var(--bg-hover)]"
                  style={{
                    background: newEdgeDashed ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
                    color: newEdgeDashed ? 'var(--accent-indigo)' : 'var(--text-muted)',
                  }}
                >
                  {newEdgeDashed ? '虚线' : '实线'}
                </button>
              </div>

              <div className="h-4 w-px mx-1" style={{ background: 'var(--border-ink)' }} />

              <button
                onClick={handleAutoLayout}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl cursor-pointer transition hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-ink)' }}
                title={`按${colLabel}与${rowLabel}自动排布卡片`}
              >
                <Wand2 className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                自动排布
              </button>
            </div>
          )}

          {/* Bottom-Right Frosted Zoom Capsule */}
          <div
            data-canvas-dock="1"
            onPointerDown={(e) => e.stopPropagation()}
            className="hidden sm:flex absolute bottom-4 right-4 z-30 items-center rounded-xl p-1 ink-floating-dock text-xs"
          >
            <button
              onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.1).toFixed(2))))}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
              title="缩小"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-[11px] font-mono-code min-w-[44px] text-center" style={{ color: 'var(--text-muted)' }}>
              {Math.round(zoom * 100)}%
            </span>
            <button
              onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(2))))}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
              title="放大"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <div className="h-3.5 w-px mx-0.5" style={{ background: 'var(--border-ink)' }} />
            <button
              onClick={() => {
                setZoom(0.82);
                setPan({ x: 24, y: 24 });
              }}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
              title="重置视角"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Active connect-mode floating banner */}
          {connectSourceId && (
            <div
              className="absolute top-4 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-full text-xs font-medium text-white shadow-lg flex items-center gap-2.5"
              style={{ background: 'var(--accent-vermilion)' }}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>
                {isDragConnecting
                  ? `拖到目标场景卡片上松手即可连线（起点：${cardMap.get(connectSourceId)?.title ?? ''}）`
                  : `连线模式：点击另一张场景卡片完成连线（起点：${cardMap.get(connectSourceId)?.title ?? ''}）`}
              </span>
              {!isDragConnecting && (
                <button
                  onClick={() => {
                    setConnectSourceId(null);
                    setConnectStartPoint(null);
                    setCursorWorld(null);
                  }}
                  className="p-0.5 rounded hover:bg-white/20 cursor-pointer"
                  title="取消连线"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Floating custom edge editor when an edge is selected */}
          {selectedEdge && (
            <div
              data-canvas-dock="1"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              className="absolute bottom-5 left-1/2 -translate-x-1/2 z-30 paper-elevated rounded-xl px-4 py-2 flex items-center gap-2.5 text-xs max-w-[calc(100%-24px)] overflow-x-auto"
            >
              <span style={{ color: 'var(--text-muted)' }}>连线文字</span>
              <input
                value={selectedEdge.label}
                onChange={(e) => updatePlotEdge(selectedEdge.id, { label: e.target.value })}
                placeholder="留空或输入任意说明…"
                className="w-40 px-2.5 py-1 rounded-md text-xs outline-none"
                style={{
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--text-ink)',
                }}
              />
              <input
                type="color"
                value={selectedEdge.color || '#2B4C7E'}
                onChange={(e) => updatePlotEdge(selectedEdge.id, { color: e.target.value })}
                className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
                title="自定义连线颜色"
              />
              <button
                onClick={() => updatePlotEdge(selectedEdge.id, { dashed: !selectedEdge.dashed })}
                className="px-2 py-1 rounded-md text-[11px] cursor-pointer"
                style={{
                  background: selectedEdge.dashed ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
                  color: selectedEdge.dashed ? 'var(--accent-indigo)' : 'var(--text-muted)',
                }}
              >
                {selectedEdge.dashed ? '虚线' : '实线'}
              </button>
              <button
                onClick={() => {
                  deletePlotEdge(selectedEdge.id);
                  setSelectedEdgeId(null);
                }}
                className="flex items-center gap-1 text-[var(--accent-vermilion)] font-medium hover:underline cursor-pointer pl-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                删除
              </button>
            </div>
          )}

          {/* Transformed world layer */}
          <div
            data-canvas-bg="1"
            className="absolute inset-0 origin-top-left"
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              willChange: 'transform',
              width: 3200,
              height: 2000,
            }}
          >
            {/* Group Frames Layer (behind edges & cards; dragging header moves contained cards together) */}
            {(data.canvasFrames ?? []).map((frame) => {
              const isSelFrame = selectedFrameId === frame.id;
              const isThisDragging = draggingFrame?.id === frame.id;
              const effX =
                isThisDragging && draggingFrame.mode === 'move'
                  ? draggingFrame.origFrame.x + draggingFrame.dx
                  : frame.x;
              const effY =
                isThisDragging && draggingFrame.mode === 'move'
                  ? draggingFrame.origFrame.y + draggingFrame.dy
                  : frame.y;
              const effW =
                isThisDragging && draggingFrame.mode === 'resize'
                  ? Math.max(240, draggingFrame.origFrame.width + draggingFrame.dx)
                  : frame.width;
              const effH =
                isThisDragging && draggingFrame.mode === 'resize'
                  ? Math.max(180, draggingFrame.origFrame.height + draggingFrame.dy)
                  : frame.height;
              return (
                <div
                  key={frame.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedFrameId(frame.id);
                    setSelectedEdgeId(null);
                  }}
                  onContextMenu={(e) =>
                    openContextMenu(
                      e,
                      [
                        {
                          label: '删除分组框（保留框内场景）',
                          danger: true,
                          icon: <Trash2 className="w-3.5 h-3.5" />,
                          onClick: () => deleteCanvasFrame(frame.id),
                        },
                      ],
                      `分组框：${frame.title}`
                    )
                  }
                  className="absolute rounded-2xl"
                  style={{
                    left: effX,
                    top: effY,
                    width: effW,
                    height: effH,
                    background: `color-mix(in srgb, ${frame.color} 7%, transparent)`,
                    border: isSelFrame ? `2px solid ${frame.color}` : `1.5px dashed ${frame.color}`,
                  }}
                >
                  {/* Frame Draggable Title Header */}
                  <div
                    onPointerDown={(e) => {
                      if (e.pointerType === 'mouse' && e.button !== 0) return;
                      if ((e.target as HTMLElement).closest('input, button')) return;
                      e.stopPropagation();
                      if (registerCanvasPointerDown(e)) return;
                      setSelectedFrameId(frame.id);
                      const members = data.plotCards
                        .filter((c) => {
                          const cx = c.position.x + CARD_W / 2;
                          const cy = c.position.y + CARD_H / 2;
                          return (
                            cx >= frame.x &&
                            cx <= frame.x + frame.width &&
                            cy >= frame.y &&
                            cy <= frame.y + frame.height
                          );
                        })
                        .map((c) => ({ id: c.id, x: c.position.x, y: c.position.y }));
                      setDraggingFrame({
                        id: frame.id,
                        mode: 'move',
                        startX: e.clientX,
                        startY: e.clientY,
                        dx: 0,
                        dy: 0,
                        origFrame: { ...frame },
                        memberOrigPositions: members,
                      });
                    }}
                    className="px-3 py-2 flex items-center justify-between gap-2 cursor-move rounded-t-2xl"
                    style={{
                      background: `color-mix(in srgb, ${frame.color} 14%, transparent)`,
                    }}
                    title="拖拽此栏可连同框内所有场景一起平移"
                  >
                    <input
                      value={frame.title}
                      onChange={(e) => updateCanvasFrame(frame.id, { title: e.target.value })}
                      className="font-serif-editorial font-semibold text-xs bg-transparent outline-none flex-1 min-w-0 border-0 !shadow-none"
                      style={{ color: `color-mix(in srgb, ${frame.color} 58%, var(--text-ink))` }}
                    />
                    <div className="flex items-center gap-1 shrink-0">
                      <input
                        type="color"
                        value={frame.color}
                        onChange={(e) => updateCanvasFrame(frame.id, { color: e.target.value })}
                        className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent"
                        title="修改分组框颜色"
                      />
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteCanvasFrame(frame.id);
                          setSelectedFrameId(null);
                        }}
                        className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                        style={{ color: frame.color }}
                        title="删除分组框（场景卡保留）"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Resize Corner Handle */}
                  <div
                    onPointerDown={(e) => {
                      if (e.pointerType === 'mouse' && e.button !== 0) return;
                      e.stopPropagation();
                      if (registerCanvasPointerDown(e)) return;
                      setSelectedFrameId(frame.id);
                      setDraggingFrame({
                        id: frame.id,
                        mode: 'resize',
                        startX: e.clientX,
                        startY: e.clientY,
                        dx: 0,
                        dy: 0,
                        origFrame: { ...frame },
                        memberOrigPositions: [],
                      });
                    }}
                    className="absolute right-1 bottom-1 w-6 h-6 cursor-nwse-resize rounded-br-xl flex items-end justify-end p-1 opacity-70 hover:opacity-100"
                    title="拖拽调整分组框大小"
                  >
                    <span
                      className="w-2.5 h-2.5 border-r-2 border-b-2 rounded-br"
                      style={{ borderColor: frame.color }}
                    />
                  </div>
                </div>
              );
            })}

            {/* SVG Edges Layer */}
            <svg
              width={3200}
              height={2000}
              className="absolute inset-0 pointer-events-none overflow-visible"
            >
              <defs>
                {data.plotEdges.map((edge) => {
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

              {data.plotEdges.map((edge) => {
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
                      setSelectedEdgeId(edge.id);
                    }}
                    onContextMenu={(e) =>
                      openContextMenu(
                        e,
                        [
                          {
                            label: '编辑连线文字与颜色',
                            icon: <Link2 className="w-3.5 h-3.5" />,
                            onClick: () => setSelectedEdgeId(edge.id),
                          },
                          {
                            label: '删除此连线',
                            danger: true,
                            icon: <Trash2 className="w-3.5 h-3.5" />,
                            onClick: () => {
                              deletePlotEdge(edge.id);
                              setSelectedEdgeId((cur) => (cur === edge.id ? null : cur));
                            },
                          },
                        ],
                        edge.label ? `连线：${edge.label}` : '场景连线'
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

            {/* Draggable Scene Cards with Edge Connection Ports */}
            {data.plotCards.map((card) => {
              const track = trackMap.get(card.trackId);
              const act = actMap.get(card.actId);
              const isSelected = inspector?.kind === 'plot' && inspector.id === card.id;
              const isConnectSrc = connectSourceId === card.id;
              const isConnectTargetHover =
                connectSourceId !== null &&
                connectSourceId !== card.id &&
                hoverTargetCardId === card.id;

              const isDimmed =
                filterCharId !== 'all' && !card.characterIds.includes(filterCharId);
              const effPos = getEffectiveCardPos(card);

              const portCommonCls =
                'absolute w-3.5 h-3.5 rounded-full border-2 border-white transition-transform cursor-crosshair z-20 hover:scale-125';

              return (
                <div
                  key={card.id}
                  onMouseEnter={() => {
                    if (connectSourceId && connectSourceId !== card.id) {
                      setHoverTargetCardId(card.id);
                    }
                  }}
                  onMouseLeave={() => {
                    setHoverTargetCardId((cur) => (cur === card.id ? null : cur));
                  }}
                  onPointerDown={(e) => {
                    if (e.pointerType === 'mouse' && e.button !== 0) return;
                    if ((e.target as HTMLElement).closest('button, [data-port="1"]')) return;
                    if (connectSourceId) return;
                    e.stopPropagation();
                    if (registerCanvasPointerDown(e)) return;
                    suppressNextCardClickRef.current = false;
                    setDraggingCard({
                      id: card.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: card.position.x,
                      origY: card.position.y,
                      dx: 0,
                      dy: 0,
                      moved: false,
                    });
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCardClick(card);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (!connectSourceId) {
                      setInspector({ kind: 'plot', id: card.id });
                    }
                  }}
                  onContextMenu={(e) =>
                    openSceneMenu(e, card, [
                      {
                        label: '从此卡片开始连线…',
                        icon: <Link2 className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
                        onClick: () => {
                          setConnectSourceId(card.id);
                          setIsDragConnecting(false);
                        },
                      },
                    ])
                  }
                  className="absolute rounded-xl p-3.5 transition-shadow group"
                  style={{
                    left: effPos.x,
                    top: effPos.y,
                    width: CARD_W,
                    minHeight: CARD_H,
                    opacity: isDimmed ? 0.25 : 1,
                    background: 'var(--bg-elevated)',
                    border: isConnectTargetHover
                      ? '2.5px solid var(--accent-indigo)'
                      : isConnectSrc
                        ? '2px solid var(--accent-vermilion)'
                        : isSelected
                          ? '2px solid var(--accent-indigo)'
                          : '1px solid var(--border-ink)',
                    borderTop: `4px solid ${track?.color ?? '#2B4C7E'}`,
                    boxShadow: isConnectTargetHover
                      ? '0 0 0 5px var(--accent-indigo-soft)'
                      : isSelected
                        ? 'var(--shadow-float)'
                        : 'var(--shadow-card)',
                    cursor: connectSourceId ? 'crosshair' : 'move',
                  }}
                  title="拖拽排布 · 从四边圆点拖出连线 · 双击编辑场景"
                >
                  {/* 4 Edge Connection Handle Dots (Right, Left, Bottom, Top) */}
                  <div
                    data-port="1"
                    onPointerDown={(e) =>
                      startPortDrag(e, card, card.position.x + CARD_W, card.position.y + CARD_H / 2)
                    }
                    className={`${portCommonCls} -right-2 top-1/2 -translate-y-1/2 opacity-55 group-hover:opacity-100`}
                    style={{ background: 'var(--accent-indigo)' }}
                    title="按住拖到另一张卡片连线"
                  />
                  <div
                    data-port="1"
                    onPointerDown={(e) =>
                      startPortDrag(e, card, card.position.x, card.position.y + CARD_H / 2)
                    }
                    className={`${portCommonCls} -left-2 top-1/2 -translate-y-1/2 opacity-55 group-hover:opacity-100`}
                    style={{ background: 'var(--accent-indigo)' }}
                    title="按住拖到另一张卡片连线"
                  />
                  <div
                    data-port="1"
                    onPointerDown={(e) =>
                      startPortDrag(e, card, card.position.x + CARD_W / 2, card.position.y + CARD_H)
                    }
                    className={`${portCommonCls} left-1/2 -bottom-2 -translate-x-1/2 opacity-0 group-hover:opacity-100`}
                    style={{ background: 'var(--accent-indigo)' }}
                    title="按住拖到另一张卡片连线"
                  />
                  <div
                    data-port="1"
                    onPointerDown={(e) =>
                      startPortDrag(e, card, card.position.x + CARD_W / 2, card.position.y)
                    }
                    className={`${portCommonCls} left-1/2 -top-2 -translate-x-1/2 opacity-0 group-hover:opacity-100`}
                    style={{ background: 'var(--accent-indigo)' }}
                    title="按住拖到另一张卡片连线"
                  />

                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-[11px] truncate"
                      style={{ color: act ? 'var(--text-faint)' : 'var(--accent-amber)' }}
                    >
                      {act ? act.name.split('·')[0].trim() : '待安排'}
                      {card.timeLabel ? ` · ${card.timeLabel}` : ''}
                    </span>
                    <div className="flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (connectSourceId === card.id) {
                            setConnectSourceId(null);
                            setConnectStartPoint(null);
                            setCursorWorld(null);
                          } else {
                            setIsDragConnecting(false);
                            setConnectSourceId(card.id);
                            setConnectStartPoint({
                              x: card.position.x + CARD_W,
                              y: card.position.y + CARD_H / 2,
                            });
                          }
                        }}
                        className="px-1.5 py-0.5 rounded-md text-[10.5px] font-medium flex items-center gap-0.5 transition cursor-pointer"
                        style={{
                          background: isConnectSrc ? 'var(--accent-vermilion)' : 'var(--bg-subtle)',
                          color: isConnectSrc ? '#fff' : 'var(--text-muted)',
                        }}
                        title="点击进入连线模式，再点击目标卡片完成连线"
                      >
                        <Link2 className="w-3 h-3" />
                        连线
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openWhatIfModal(card.title, `alt/whatif-${card.id.slice(-4)}`);
                        }}
                        className="p-1 rounded-md transition cursor-pointer hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)]"
                        title="从此场景分叉平行剧情线"
                      >
                        <GitFork className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <h4 className="font-serif-editorial font-semibold text-sm mt-1.5 leading-snug">
                    {card.title}
                  </h4>

                  <div
                    className="text-xs mt-1 line-clamp-2 leading-relaxed"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {card.summary ? (
                      <MentionRichText text={card.summary} />
                    ) : (
                      '双击打开右侧编辑器补充场景概要…'
                    )}
                  </div>

                  {card.characterIds.length > 0 && (
                    <div className="mt-2.5 flex items-center gap-1 flex-wrap">
                      {card.characterIds.slice(0, 4).map((cid) => {
                        const ch = charMap.get(cid);
                        if (!ch) return null;
                        return (
                          <span key={cid} className="ink-dot-chip !text-[10.5px] !py-0.5 !px-1.5">
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ background: ch.color }}
                            />
                            {ch.name}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Structured Column Board View */
        <div className="flex-1 overflow-x-auto p-6">
          <div className="flex gap-5 items-start min-h-full">
            {sortedActs.map((act) => {
              const cards = data.plotCards
                .filter((c) => c.actId === act.id)
                .sort((a, b) => a.order - b.order);
              return (
                <div
                  key={act.id}
                  className="w-[320px] shrink-0 rounded-xl p-3.5 paper-surface flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-serif-editorial font-semibold text-sm">{act.name}</h3>
                      <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {act.timeframe ? `${act.timeframe} · ` : ''}
                        {cards.length} 个场景
                      </span>
                    </div>
                    <button
                      onClick={() => addPlotCard({ actId: act.id })}
                      className="p-1.5 rounded-md hover:bg-[var(--bg-hover)] cursor-pointer"
                      title={`在此${colLabel}新建场景`}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {cards.map((card) => {
                      const track = trackMap.get(card.trackId);
                      const isSelected = inspector?.kind === 'plot' && inspector.id === card.id;
                      return (
                        <div
                          key={card.id}
                          onClick={() => setInspector({ kind: 'plot', id: card.id })}
                          className="rounded-lg p-3 cursor-pointer transition"
                          style={{
                            background: 'var(--bg-elevated)',
                            border: isSelected
                              ? '1.5px solid var(--accent-indigo)'
                              : '1px solid var(--border-ink)',
                            borderLeft: `4px solid ${track?.color ?? '#2B4C7E'}`,
                          }}
                        >
                          {card.timeLabel && (
                            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                              {card.timeLabel}
                            </div>
                          )}
                          <div className="font-serif-editorial font-semibold text-sm mt-0.5">{card.title}</div>
                          {card.summary && (
                            <p className="text-xs mt-1 line-clamp-3" style={{ color: 'var(--text-muted)' }}>
                              {card.summary}
                            </p>
                          )}
                          {card.beats.length > 0 && (
                            <ul className="mt-2 space-y-0.5 text-[11px] list-disc list-inside" style={{ color: 'var(--text-faint)' }}>
                              {card.beats.slice(0, 2).map((b, i) => (
                                <li key={i} className="truncate">
                                  {b}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
