import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  clampZoom,
  computePinchTransform,
  createPinchAnchor,
  findCardAtWorldPoint,
  type PinchAnchor,
} from '../../lib/canvasTouch';
import type { CanvasFrame, NovelData, PlotCard, Point2D } from '../../types/novel';
import {
  CANVAS_MAX_ZOOM,
  CANVAS_MIN_ZOOM,
  CARD_H,
  CARD_W,
  DEFAULT_CANVAS_PAN,
  DEFAULT_CANVAS_ZOOM,
  getFrameMemberCards,
} from './canvasGeometry';

export interface DraggingCardState {
  id: string;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  dx: number;
  dy: number;
  moved: boolean;
}

export interface DraggingFrameState {
  id: string;
  mode: 'move' | 'resize';
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  origFrame: CanvasFrame;
  memberOrigPositions: { id: string; x: number; y: number }[];
}

export interface UseCanvasInteractionParams {
  plotCards: PlotCard[];
  cardMap: Map<string, PlotCard>;
  newEdgeColor: string;
  newEdgeDashed: boolean;
  onAddPlotEdge: (
    sourceId: string,
    targetId: string,
    label?: string,
    color?: string,
    dashed?: boolean
  ) => void;
  onUpdatePlotCard: (id: string, patch: Partial<PlotCard>) => void;
  onUpdateCanvasFrame: (id: string, patch: Partial<CanvasFrame>) => void;
  onUpdateNovel: (updater: (data: NovelData) => NovelData) => void;
  onInspectPlot: (cardId: string) => void;
  onNotifyConnected: () => void;
  onSpawnFromPortDrop?: (sourceId: string, dropWorldPt: Point2D) => void;
}

export function useCanvasInteraction({
  plotCards,
  cardMap,
  newEdgeColor,
  newEdgeDashed,
  onAddPlotEdge,
  onUpdatePlotCard,
  onUpdateCanvasFrame,
  onUpdateNovel,
  onInspectPlot,
  onNotifyConnected,
  onSpawnFromPortDrop,
}: UseCanvasInteractionParams) {
  const canvasRef = useRef<HTMLDivElement | null>(null);

  const [zoom, setZoom] = useState(DEFAULT_CANVAS_ZOOM);
  const [pan, setPan] = useState<Point2D>(DEFAULT_CANVAS_PAN);
  const [isPanning, setIsPanning] = useState(false);

  const [draggingCard, setDraggingCard] = useState<DraggingCardState | null>(null);
  const [draggingFrame, setDraggingFrame] = useState<DraggingFrameState | null>(null);

  // Connecting state (supports BOTH dragging from a port dot AND clicking the link button)
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [isDragConnecting, setIsDragConnecting] = useState(false);
  const [connectStartPoint, setConnectStartPoint] = useState<Point2D | null>(null);
  const [cursorWorld, setCursorWorld] = useState<Point2D | null>(null);
  const [hoverTargetCardId, setHoverTargetCardId] = useState<string | null>(null);

  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [selectedFrameId, setSelectedFrameId] = useState<string | null>(null);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);

  const panStartRef = useRef({ mx: 0, my: 0, px: 0, py: 0 });
  const activePointersRef = useRef<Map<number, Point2D>>(new Map());
  const pinchAnchorRef = useRef<PinchAnchor | null>(null);
  const primaryPointerIdRef = useRef<number | null>(null);
  const lastTouchTapRef = useRef<{ id: string; time: number } | null>(null);
  const suppressNextCardClickRef = useRef(false);

  // Mirror rapidly changing state in a ref so callbacks passed to memoized cards stay referentially stable.
  const liveRef = useRef({
    zoom,
    pan,
    isPanning,
    draggingCard,
    draggingFrame,
    connectSourceId,
    isDragConnecting,
    hoverTargetCardId,
    plotCards,
    newEdgeColor,
    newEdgeDashed,
    onAddPlotEdge,
    onUpdatePlotCard,
    onUpdateCanvasFrame,
    onUpdateNovel,
    onInspectPlot,
    onNotifyConnected,
    onSpawnFromPortDrop,
  });
  liveRef.current = {
    zoom,
    pan,
    isPanning,
    draggingCard,
    draggingFrame,
    connectSourceId,
    isDragConnecting,
    hoverTargetCardId,
    plotCards,
    newEdgeColor,
    newEdgeDashed,
    onAddPlotEdge,
    onUpdatePlotCard,
    onUpdateCanvasFrame,
    onUpdateNovel,
    onInspectPlot,
    onNotifyConnected,
    onSpawnFromPortDrop,
  };

  const cancelConnect = useCallback(() => {
    setConnectSourceId(null);
    setIsDragConnecting(false);
    setConnectStartPoint(null);
    setCursorWorld(null);
    setHoverTargetCardId(null);
  }, []);

  // Cancel connect mode on Esc
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        cancelConnect();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cancelConnect]);

  const clientToCanvasRel = useCallback((clientX: number, clientY: number): Point2D => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  }, []);

  const clientToWorld = useCallback(
    (clientX: number, clientY: number): Point2D => {
      const rel = clientToCanvasRel(clientX, clientY);
      const { pan: curPan, zoom: curZoom } = liveRef.current;
      return {
        x: (rel.x - curPan.x) / curZoom,
        y: (rel.y - curPan.y) / curZoom,
      };
    },
    [clientToCanvasRel]
  );

  const tryCapturePointer = useCallback((pointerId: number) => {
    try {
      canvasRef.current?.setPointerCapture(pointerId);
    } catch {
      // Ignore synthetic/unsupported capture
    }
  }, []);

  const tryReleasePointer = useCallback((pointerId: number) => {
    try {
      if (canvasRef.current?.hasPointerCapture(pointerId)) {
        canvasRef.current.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore already-released capture
    }
  }, []);

  /**
   * Registers a pointer-down on the canvas; automatically transitions to 2-finger pinch-zoom
   * when 2+ active pointers exist, returning true if captured by pinch gesture.
   */
  const registerCanvasPointerDown = useCallback(
    (e: React.PointerEvent, captureImmediately = false): boolean => {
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
        const { pan: curPan, zoom: curZoom, isDragConnecting: curDragConnecting } = liveRef.current;
        pinchAnchorRef.current = createPinchAnchor(pts[0], pts[1], curPan, curZoom);
        setDraggingCard(null);
        setDraggingFrame(null);
        setIsPanning(false);
        if (curDragConnecting) {
          cancelConnect();
        }
        primaryPointerIdRef.current = null;
        return true;
      }

      primaryPointerIdRef.current = e.pointerId;
      return false;
    },
    [cancelConnect, clientToCanvasRel, tryCapturePointer]
  );

  const finishConnection = useCallback(
    (sourceId: string, targetId: string) => {
      const {
        newEdgeColor: edgeColor,
        newEdgeDashed: edgeDashed,
        onAddPlotEdge: addEdge,
        onNotifyConnected: notifyConnected,
      } = liveRef.current;
      if (sourceId !== targetId) {
        addEdge(sourceId, targetId, '', edgeColor, edgeDashed);
        notifyConnected();
      }
      cancelConnect();
    },
    [cancelConnect]
  );

  const getEffectiveCardPos = useCallback((card: PlotCard): Point2D => {
    const { draggingCard: dCard, draggingFrame: dFrame } = liveRef.current;
    if (dCard && dCard.id === card.id) {
      return { x: dCard.origX + dCard.dx, y: dCard.origY + dCard.dy };
    }
    if (dFrame && dFrame.mode === 'move') {
      const m = dFrame.memberOrigPositions.find((x) => x.id === card.id);
      if (m) return { x: m.x + dFrame.dx, y: m.y + dFrame.dy };
    }
    return card.position;
  }, []);

  const handleCanvasPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if ((e.target as Element).closest('[data-canvas-dock="1"], [data-canvas-edge="1"]')) {
        return;
      }
      const isBg =
        e.target === e.currentTarget || (e.target as HTMLElement).dataset.canvasBg === '1';
      if (!isBg && activePointersRef.current.size === 0) return;
      if (registerCanvasPointerDown(e, isBg)) return;
      if (isBg) {
        cancelConnect();
        setSelectedEdgeId(null);
        setSelectedFrameId(null);
        setSelectedCardId(null);
        setIsPanning(true);
        const { pan: curPan } = liveRef.current;
        panStartRef.current = { mx: e.clientX, my: e.clientY, px: curPan.x, py: curPan.y };
      }
    },
    [cancelConnect, registerCanvasPointerDown]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (activePointersRef.current.has(e.pointerId)) {
        activePointersRef.current.set(e.pointerId, clientToCanvasRel(e.clientX, e.clientY));
      }

      // Two-finger pinch-zoom + pan
      if (activePointersRef.current.size >= 2 && pinchAnchorRef.current) {
        const pts = Array.from(activePointersRef.current.values());
        const next = computePinchTransform(
          pinchAnchorRef.current,
          pts[0],
          pts[1],
          CANVAS_MIN_ZOOM,
          CANVAS_MAX_ZOOM
        );
        setZoom(next.zoom);
        setPan(next.pan);
        return;
      }

      const {
        connectSourceId: curConnectSrc,
        isDragConnecting: curDragConn,
        plotCards: curCards,
        draggingFrame: curDragFrame,
        draggingCard: curDragCard,
        isPanning: curPanning,
        zoom: curZoom,
      } = liveRef.current;

      if (curConnectSrc) {
        const worldPt = clientToWorld(e.clientX, e.clientY);
        setCursorWorld(worldPt);
        if (curDragConn) {
          const hitId = findCardAtWorldPoint(
            worldPt,
            curCards,
            getEffectiveCardPos,
            CARD_W,
            CARD_H,
            curConnectSrc
          );
          setHoverTargetCardId(hitId);
        }
      }

      if (primaryPointerIdRef.current !== null && e.pointerId !== primaryPointerIdRef.current) {
        return;
      }

      if (curDragFrame) {
        tryCapturePointer(e.pointerId);
        const dx = Math.round((e.clientX - curDragFrame.startX) / curZoom);
        const dy = Math.round((e.clientY - curDragFrame.startY) / curZoom);
        setDraggingFrame((cur) => (cur ? { ...cur, dx, dy } : cur));
        return;
      }

      if (curDragCard) {
        const rawDx = e.clientX - curDragCard.startX;
        const rawDy = e.clientY - curDragCard.startY;
        const threshold = e.pointerType === 'touch' ? 7 : 4;
        const moved = curDragCard.moved || Math.hypot(rawDx, rawDy) > threshold;
        if (moved) {
          suppressNextCardClickRef.current = true;
          tryCapturePointer(e.pointerId);
        }
        const dx = Math.round(rawDx / curZoom);
        const dy = Math.round(rawDy / curZoom);
        setDraggingCard((cur) => (cur ? { ...cur, dx, dy, moved } : cur));
        return;
      }

      if (curPanning) {
        setPan({
          x: panStartRef.current.px + (e.clientX - panStartRef.current.mx),
          y: panStartRef.current.py + (e.clientY - panStartRef.current.my),
        });
      }
    },
    [clientToCanvasRel, clientToWorld, getEffectiveCardPos, tryCapturePointer]
  );

  const handlePointerUpOrCancel = useCallback(
    (e?: React.PointerEvent) => {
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

      const {
        isDragConnecting: curDragConn,
        connectSourceId: curConnectSrc,
        hoverTargetCardId: curHoverTarget,
        plotCards: curCards,
        draggingCard: curDragCard,
        draggingFrame: curDragFrame,
        onUpdatePlotCard: updateCard,
        onUpdateCanvasFrame: updateFrame,
        onUpdateNovel: updateNovelData,
        onInspectPlot: inspectPlot,
      } = liveRef.current;

      if (curDragConn && curConnectSrc) {
        const finalTarget =
          e && e.pointerType !== 'mouse'
            ? findCardAtWorldPoint(
                clientToWorld(e.clientX, e.clientY),
                curCards,
                getEffectiveCardPos,
                CARD_W,
                CARD_H,
                curConnectSrc
              )
            : curHoverTarget;
        if (finalTarget && finalTarget !== curConnectSrc) {
          finishConnection(curConnectSrc, finalTarget);
        } else if (e && liveRef.current.onSpawnFromPortDrop) {
          const dropPt = clientToWorld(e.clientX, e.clientY);
          const srcCard = curCards.find((c) => c.id === curConnectSrc);
          if (srcCard) {
            const srcPos = getEffectiveCardPos(srcCard);
            const margin = 24;
            const outsideSource =
              dropPt.x < srcPos.x - margin ||
              dropPt.x > srcPos.x + CARD_W + margin ||
              dropPt.y < srcPos.y - margin ||
              dropPt.y > srcPos.y + CARD_H + margin;
            const distFromCenter = Math.hypot(
              dropPt.x - (srcPos.x + CARD_W / 2),
              dropPt.y - (srcPos.y + CARD_H / 2)
            );
            if (outsideSource && distFromCenter >= 110) {
              liveRef.current.onSpawnFromPortDrop(curConnectSrc, dropPt);
            }
          }
          cancelConnect();
        } else {
          cancelConnect();
        }
      }

      // Commit final dragged card position once
      if (curDragCard && curDragCard.moved && (curDragCard.dx !== 0 || curDragCard.dy !== 0)) {
        updateCard(curDragCard.id, {
          position: {
            x: curDragCard.origX + curDragCard.dx,
            y: curDragCard.origY + curDragCard.dy,
          },
        });
      }

      // Commit final dragged/resized frame & contained cards once
      if (curDragFrame && (curDragFrame.dx !== 0 || curDragFrame.dy !== 0)) {
        if (curDragFrame.mode === 'resize') {
          updateFrame(curDragFrame.id, {
            width: Math.max(240, curDragFrame.origFrame.width + curDragFrame.dx),
            height: Math.max(180, curDragFrame.origFrame.height + curDragFrame.dy),
          });
        } else {
          const nextX = curDragFrame.origFrame.x + curDragFrame.dx;
          const nextY = curDragFrame.origFrame.y + curDragFrame.dy;
          const memberMap = new Map(
            curDragFrame.memberOrigPositions.map((m) => [
              m.id,
              { x: m.x + curDragFrame.dx, y: m.y + curDragFrame.dy },
            ])
          );
          updateNovelData((d) => ({
            ...d,
            canvasFrames: (d.canvasFrames ?? []).map((f) =>
              f.id === curDragFrame.id ? { ...f, x: nextX, y: nextY } : f
            ),
            plotCards: d.plotCards.map((c) => {
              const movedPos = memberMap.get(c.id);
              return movedPos ? { ...c, position: movedPos } : c;
            }),
          }));
        }
      }

      // Mobile double-tap detection (touch-action: none may suppress native dblclick)
      if (
        e &&
        e.pointerType !== 'mouse' &&
        curDragCard &&
        !curDragCard.moved &&
        !curConnectSrc
      ) {
        const now = Date.now();
        const last = lastTouchTapRef.current;
        if (last && last.id === curDragCard.id && now - last.time <= 340) {
          lastTouchTapRef.current = null;
          inspectPlot(curDragCard.id);
        } else {
          lastTouchTapRef.current = { id: curDragCard.id, time: now };
        }
      }

      setDraggingCard(null);
      setDraggingFrame(null);
      setIsPanning(false);
    },
    [cancelConnect, clientToWorld, finishConnection, getEffectiveCardPos, tryReleasePointer]
  );

  const handleWheel = useCallback((e: React.WheelEvent) => {
    if (
      canvasRef.current &&
      e.target instanceof Node &&
      !canvasRef.current.contains(e.target)
    ) {
      return;
    }
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      const delta = e.deltaY > 0 ? -0.07 : 0.07;
      setZoom((z) => clampZoom(z + delta, CANVAS_MIN_ZOOM, CANVAS_MAX_ZOOM));
    } else {
      // 普通滚轮或触控板双指滑动直接平移画布（按住 Shift 滚轮可横向移动）
      const dx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX;
      const dy = e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY;
      setPan((p) => ({
        x: p.x - dx,
        y: p.y - dy,
      }));
    }
  }, []);

  const handleCardPointerDown = useCallback(
    (e: React.PointerEvent, card: PlotCard) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if ((e.target as HTMLElement).closest('button, input, textarea, [data-port="1"], [data-radiate="1"]')) return;
      if (liveRef.current.connectSourceId) return;
      e.stopPropagation();
      if (registerCanvasPointerDown(e)) return;
      setSelectedCardId(card.id);
      setSelectedEdgeId(null);
      setSelectedFrameId(null);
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
    },
    [registerCanvasPointerDown]
  );

  const handleCardClick = useCallback(
    (card: PlotCard) => {
      if (suppressNextCardClickRef.current) {
        suppressNextCardClickRef.current = false;
        return;
      }
      const { connectSourceId: curConnectSrc, isDragConnecting: curDragConn } = liveRef.current;
      if (curConnectSrc && !curDragConn) {
        finishConnection(curConnectSrc, card.id);
        return;
      }
      setSelectedCardId(card.id);
      setSelectedEdgeId(null);
      setSelectedFrameId(null);
    },
    [finishConnection]
  );

  const handleCardDoubleClick = useCallback((cardId: string) => {
    if (!liveRef.current.connectSourceId) {
      liveRef.current.onInspectPlot(cardId);
    }
  }, []);

  const handleCardMouseEnter = useCallback((cardId: string) => {
    const { connectSourceId: curConnectSrc } = liveRef.current;
    if (curConnectSrc && curConnectSrc !== cardId) {
      setHoverTargetCardId(cardId);
    }
  }, []);

  const handleCardMouseLeave = useCallback((cardId: string) => {
    setHoverTargetCardId((cur) => (cur === cardId ? null : cur));
  }, []);

  const handlePortPointerDown = useCallback(
    (e: React.PointerEvent, card: PlotCard, portX: number, portY: number) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      if (registerCanvasPointerDown(e, true)) return;
      setSelectedEdgeId(null);
      setConnectSourceId(card.id);
      setIsDragConnecting(true);
      setConnectStartPoint({ x: portX, y: portY });
      setCursorWorld(clientToWorld(e.clientX, e.clientY));
    },
    [clientToWorld, registerCanvasPointerDown]
  );

  const handleToggleConnect = useCallback(
    (card: PlotCard) => {
      if (liveRef.current.connectSourceId === card.id) {
        cancelConnect();
      } else {
        setIsDragConnecting(false);
        setConnectSourceId(card.id);
        setConnectStartPoint({
          x: card.position.x + CARD_W,
          y: card.position.y + CARD_H / 2,
        });
      }
    },
    [cancelConnect]
  );

  const startClickConnectFromCard = useCallback((cardId: string) => {
    setConnectSourceId(cardId);
    setIsDragConnecting(false);
  }, []);

  const handleFrameMovePointerDown = useCallback(
    (e: React.PointerEvent, frame: CanvasFrame) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if ((e.target as HTMLElement).closest('input, button')) return;
      e.stopPropagation();
      if (registerCanvasPointerDown(e)) return;
      setSelectedFrameId(frame.id);
      const members = getFrameMemberCards(frame, liveRef.current.plotCards);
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
    },
    [registerCanvasPointerDown]
  );

  const handleFrameResizePointerDown = useCallback(
    (e: React.PointerEvent, frame: CanvasFrame) => {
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
    },
    [registerCanvasPointerDown]
  );

  const handleSelectFrame = useCallback((frameId: string | null) => {
    setSelectedFrameId(frameId);
    if (frameId !== null) {
      setSelectedEdgeId(null);
      setSelectedCardId(null);
    }
  }, []);

  const zoomIn = useCallback(() => {
    setZoom((z) => Math.min(CANVAS_MAX_ZOOM, Number((z + 0.1).toFixed(2))));
  }, []);

  const zoomOut = useCallback(() => {
    setZoom((z) => Math.max(CANVAS_MIN_ZOOM, Number((z - 0.1).toFixed(2))));
  }, []);

  const resetView = useCallback(() => {
    setZoom(DEFAULT_CANVAS_ZOOM);
    setPan(DEFAULT_CANVAS_PAN);
  }, []);

  const activeConnectStart: Point2D | null = useMemo(() => {
    if (connectStartPoint) return connectStartPoint;
    if (!connectSourceId) return null;
    const src = cardMap.get(connectSourceId);
    if (!src) return null;
    return { x: src.position.x + CARD_W, y: src.position.y + CARD_H / 2 };
  }, [connectStartPoint, connectSourceId, cardMap]);

  return {
    canvasRef,
    zoom,
    setZoom,
    pan,
    setPan,
    isPanning,
    draggingCard,
    draggingFrame,
    connectSourceId,
    isDragConnecting,
    activeConnectStart,
    cursorWorld,
    hoverTargetCardId,
    selectedEdgeId,
    setSelectedEdgeId,
    selectedFrameId,
    setSelectedFrameId,
    selectedCardId,
    setSelectedCardId,
    clientToWorld,
    cancelConnect,
    getEffectiveCardPos,
    handleCanvasPointerDown,
    handlePointerMove,
    handlePointerUpOrCancel,
    handleWheel,
    handleCardPointerDown,
    handleCardClick,
    handleCardDoubleClick,
    handleCardMouseEnter,
    handleCardMouseLeave,
    handlePortPointerDown,
    handleToggleConnect,
    startClickConnectFromCard,
    handleFrameMovePointerDown,
    handleFrameResizePointerDown,
    handleSelectFrame,
    zoomIn,
    zoomOut,
    resetView,
  };
}
