import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Crosshair,
  LayoutGrid,
  Layers,
  Link2,
  Maximize2,
  Shield,
  Sparkles,
  Trash2,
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
} from '../../lib/canvasTouch';
import {
  CHAR_NODE_H,
  CHAR_NODE_W,
  computeAutoCharacterLayout,
  computeFactionClusters,
  computeFactionEdgeEndpoints,
  computeFocusVisibility,
  computeNodeEdgeEndpoints,
  computeObstacleAwareEdgeGeometry,
  indexParallelEdges,
  type CharacterGraphFocus,
  type NodeRect,
  type NodeSize,
} from '../../lib/characterGraphLayout';
import { getStoryAnalyticsIndex } from '../../lib/storyAnalytics';
import { useI18n } from '../../store/SettingsContext';
import type {
  Character,
  CharacterRelation,
  FactionRelation,
  NovelData,
  Point2D,
} from '../../types/novel';
import { useConfirm } from '../ConfirmDialog';
import { useContextMenu } from '../ContextMenu';
import { CharacterHoverPreviewTrigger } from './CharacterHoverPreviewCard';

const GRAPH_WORLD_W = 2800;
const GRAPH_WORLD_H = 2000;
const GRAPH_MIN_ZOOM = 0.35;
const GRAPH_MAX_ZOOM = 1.8;

export interface CharacterGraphCanvasProps {
  data: NovelData;
  currentBranch: string;
  charMap: Map<string, Character>;
  selectedCharId: string | null;
  resolveAssetUrl: (path?: string) => string;
  onInspectCharacter: (charId: string) => void;
  onInspectWorld: (worldId: string) => void;
  onUpdateCharacterPosition: (charId: string, position: Point2D) => void;
  onBatchUpdateCharacterPositions: (positions: Record<string, Point2D>) => void;
  onDeleteCharacter: (charId: string) => void;
  onUpdateRelation: (relId: string, patch: Partial<CharacterRelation>) => void;
  onDeleteRelation: (relId: string) => void;
  onUpdateFactionRelation: (relId: string, patch: Partial<FactionRelation>) => void;
  onDeleteFactionRelation: (relId: string) => void;
  onOpenRelationModal: (sourceId: string, targetId?: string) => void;
  onOpenFactionRelationModal: (sourceFaction?: string, targetFaction?: string) => void;
  onOpenStateEvolution: (character: Character) => void;
}

export const CharacterGraphCanvas: React.FC<CharacterGraphCanvasProps> = ({
  data,
  currentBranch,
  charMap,
  selectedCharId,
  resolveAssetUrl,
  onInspectCharacter,
  onInspectWorld,
  onUpdateCharacterPosition,
  onBatchUpdateCharacterPositions,
  onDeleteCharacter,
  onUpdateRelation,
  onDeleteRelation,
  onUpdateFactionRelation,
  onDeleteFactionRelation,
  onOpenRelationModal,
  onOpenFactionRelationModal,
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

  const [showFactions, setShowFactions] = useState(true);
  const [focus, setFocus] = useState<CharacterGraphFocus>({ kind: 'none' });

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

  const [dragFaction, setDragFaction] = useState<{
    name: string;
    startX: number;
    startY: number;
    dx: number;
    dy: number;
    moved: boolean;
    origPositions: Record<string, Point2D>;
  } | null>(null);

  // Drag-from-port quick connect support (desktop + mobile touch)
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [connectStartPoint, setConnectStartPoint] = useState<Point2D | null>(null);
  const [cursorWorld, setCursorWorld] = useState<Point2D | null>(null);
  const [hoverTargetCharId, setHoverTargetCharId] = useState<string | null>(null);

  const [selectedRelId, setSelectedRelId] = useState<string | null>(null);
  const [selectedFactionRelId, setSelectedFactionRelId] = useState<string | null>(null);

  // Measure actual rendered character card sizes so faction boxes & edge routing never clip/overlap
  const nodeElRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [nodeSizes, setNodeSizes] = useState<Record<string, NodeSize>>({});

  useEffect(() => {
    const els = nodeElRefs.current;
    const updateAll = () => {
      setNodeSizes((prev) => {
        let next: Record<string, NodeSize> | null = null;
        for (const [id, el] of els.entries()) {
          const w = Math.round(el.offsetWidth);
          const h = Math.round(el.offsetHeight);
          if (w <= 0 || h <= 0) continue;
          const old = prev[id];
          if (!old || Math.abs(old.width - w) >= 1 || Math.abs(old.height - h) >= 1) {
            if (!next) next = { ...prev };
            next[id] = { width: w, height: h };
          }
        }
        return next ?? prev;
      });
    };

    updateAll();

    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateAll);
    for (const el of els.values()) {
      ro.observe(el);
    }
    return () => ro.disconnect();
  }, [data.characters]);

  const getNodeSize = (chId: string): NodeSize =>
    nodeSizes[chId] ?? { width: CHAR_NODE_W, height: CHAR_NODE_H };

  const factionRelations = data.factionRelations ?? [];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (connectSourceId) {
          setConnectSourceId(null);
          setConnectStartPoint(null);
          setCursorWorld(null);
          setHoverTargetCharId(null);
        } else if (focus.kind !== 'none') {
          setFocus({ kind: 'none' });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [connectSourceId, focus.kind]);

  // Clear stale focus if target character/faction was deleted
  useEffect(() => {
    if (focus.kind === 'character' && !charMap.has(focus.characterId)) {
      setFocus({ kind: 'none' });
    } else if (
      focus.kind === 'faction' &&
      !data.characters.some((c) => c.faction.trim() === focus.faction)
    ) {
      setFocus({ kind: 'none' });
    }
  }, [charMap, data.characters, focus]);

  const selectedRel = data.relations.find((r) => r.id === selectedRelId) ?? null;
  const selectedFactionRel =
    factionRelations.find((r) => r.id === selectedFactionRelId) ?? null;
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

  const getEffectiveCharPos = (ch: Character): Point2D => {
    if (dragNode?.id === ch.id) {
      return { x: dragNode.x, y: dragNode.y };
    }
    if (dragFaction && dragFaction.origPositions[ch.id]) {
      const orig = dragFaction.origPositions[ch.id];
      return {
        x: Math.max(20, Math.round(orig.x + dragFaction.dx)),
        y: Math.max(20, Math.round(orig.y + dragFaction.dy)),
      };
    }
    return ch.position;
  };

  const factionClusters = useMemo(
    () =>
      showFactions
        ? computeFactionClusters(
            data.characters,
            getEffectiveCharPos,
            data.worldEntries,
            (ch) => getNodeSize(ch.id)
          )
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.characters, data.worldEntries, dragFaction, dragNode, nodeSizes, showFactions]
  );

  const allFactionNames = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const ch of data.characters) {
      const f = ch.faction.trim();
      if (f && !seen.has(f)) {
        seen.add(f);
        list.push(f);
      }
    }
    return list;
  }, [data.characters]);

  const factionClusterMap = useMemo(
    () => new Map(factionClusters.map((fc) => [fc.name, fc])),
    [factionClusters]
  );

  const focusVis = useMemo(
    () => computeFocusVisibility(data.characters, data.relations, factionRelations, focus),
    [data.characters, data.relations, factionRelations, focus]
  );

  const charEdgeParallelIndex = useMemo(
    () => indexParallelEdges(data.relations, (r) => [r.sourceId, r.targetId]),
    [data.relations]
  );

  const factionEdgeParallelIndex = useMemo(
    () => indexParallelEdges(factionRelations, (r) => [r.sourceFaction, r.targetFaction]),
    [factionRelations]
  );

  const renderedEdgesBundle = useMemo(() => {
    const allCharRects = new Map<string, NodeRect>();
    for (const ch of data.characters) {
      const pos = getEffectiveCharPos(ch);
      const size = getNodeSize(ch.id);
      allCharRects.set(ch.id, {
        x: pos.x,
        y: pos.y,
        width: size.width,
        height: size.height,
      });
    }

    const placedLabels: NodeRect[] = [];

    const charEdges = data.relations
      .map((rel) => {
        const srcRect = allCharRects.get(rel.sourceId);
        const dstRect = allCharRects.get(rel.targetId);
        if (!srcRect || !dstRect) return null;
        const pts = computeNodeEdgeEndpoints(srcRect, dstRect);
        const meta = charEdgeParallelIndex.get(rel.id) ?? {
          pairIndex: 0,
          pairCount: 1,
          flipSign: false,
        };
        const obstacles: NodeRect[] = [];
        for (const [id, rect] of allCharRects.entries()) {
          if (id !== rel.sourceId && id !== rel.targetId) {
            obstacles.push(rect);
          }
        }
        const labelWidth = rel.label ? rel.label.length * 12 + 22 : 0;
        const labelHeight = 22;
        const geom = meta.flipSign
          ? computeObstacleAwareEdgeGeometry(pts.x2, pts.y2, pts.x1, pts.y1, obstacles, {
              pairIndex: meta.pairIndex,
              pairCount: meta.pairCount,
              labelWidth,
              labelHeight,
              placedLabels,
            })
          : computeObstacleAwareEdgeGeometry(pts.x1, pts.y1, pts.x2, pts.y2, obstacles, {
              pairIndex: meta.pairIndex,
              pairCount: meta.pairCount,
              labelWidth,
              labelHeight,
              placedLabels,
            });
        if (labelWidth > 0) {
          placedLabels.push(geom.labelRect);
        }
        return {
          rel,
          lineColor: rel.color || '#2B4C7E',
          ...geom,
          isSel: selectedRelId === rel.id,
          isHighlighted: focusVis.highlightedRelIds.has(rel.id),
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    const factionEdges = !showFactions
      ? []
      : factionRelations
          .map((rel) => {
            const srcF = rel.sourceFaction.trim();
            const dstF = rel.targetFaction.trim();
            const srcBox = factionClusterMap.get(srcF);
            const dstBox = factionClusterMap.get(dstF);
            if (!srcBox || !dstBox) return null;
            const pts = computeFactionEdgeEndpoints(srcBox, dstBox);
            const meta = factionEdgeParallelIndex.get(rel.id) ?? {
              pairIndex: 0,
              pairCount: 1,
              flipSign: false,
            };
            const obstacles: NodeRect[] = [];
            for (const fc of factionClusters) {
              if (fc.name !== srcF && fc.name !== dstF) {
                obstacles.push({
                  x: fc.x,
                  y: fc.y,
                  width: fc.width,
                  height: fc.height,
                });
              }
            }
            for (const ch of data.characters) {
              const f = ch.faction.trim();
              if (!f) {
                const r = allCharRects.get(ch.id);
                if (r) obstacles.push(r);
              }
            }
            const labelWidth = rel.label ? Math.max(64, (rel.label.length + 2) * 12 + 20) : 0;
            const labelHeight = 24;
            const geom = meta.flipSign
              ? computeObstacleAwareEdgeGeometry(pts.x2, pts.y2, pts.x1, pts.y1, obstacles, {
                  pairIndex: meta.pairIndex,
                  pairCount: meta.pairCount,
                  labelWidth,
                  labelHeight,
                  placedLabels,
                })
              : computeObstacleAwareEdgeGeometry(pts.x1, pts.y1, pts.x2, pts.y2, obstacles, {
                  pairIndex: meta.pairIndex,
                  pairCount: meta.pairCount,
                  labelWidth,
                  labelHeight,
                  placedLabels,
                });
            if (labelWidth > 0) {
              placedLabels.push(geom.labelRect);
            }
            return {
              rel,
              lineColor: rel.color || '#B84333',
              ...geom,
              isSel: selectedFactionRelId === rel.id,
              isHighlighted: focusVis.highlightedFactionRelIds.has(rel.id),
            };
          })
          .filter((item): item is NonNullable<typeof item> => Boolean(item));

    return { charEdges, factionEdges };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    charEdgeParallelIndex,
    data.characters,
    data.relations,
    dragFaction,
    dragNode,
    factionClusterMap,
    factionClusters,
    factionEdgeParallelIndex,
    factionRelations,
    focusVis,
    nodeSizes,
    selectedFactionRelId,
    selectedRelId,
    showFactions,
  ]);

  const renderedCharEdges = renderedEdgesBundle.charEdges;
  const renderedFactionEdges = renderedEdgesBundle.factionEdges;

  const fitPositionsInView = (positions: Record<string, Point2D>) => {
    const entries = Object.entries(positions);
    if (entries.length === 0 || !graphRef.current) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [id, p] of entries) {
      const size = getNodeSize(id);
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x + size.width > maxX) maxX = p.x + size.width;
      if (p.y + size.height > maxY) maxY = p.y + size.height;
    }
    const padX = 96;
    const topInset = 72;
    const padY = 64;
    const contentW = Math.max(240, maxX - minX + padX * 2);
    const contentH = Math.max(180, maxY - minY + padY * 2);
    const rect = graphRef.current.getBoundingClientRect();
    const availH = Math.max(160, rect.height - topInset);
    const zoom = clampZoom(
      Math.min(rect.width / contentW, availH / contentH, 1.0),
      GRAPH_MIN_ZOOM,
      GRAPH_MAX_ZOOM
    );
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    setGraphZoom(zoom);
    setGraphPan({
      x: Math.round(rect.width / 2 - centerX * zoom),
      y: Math.round(topInset + availH / 2 - centerY * zoom),
    });
  };

  const handleAutoArrange = () => {
    if (data.characters.length === 0) return;
    const nextPositions = computeAutoCharacterLayout(data.characters, data.relations, {
      groupByFaction: showFactions && allFactionNames.length > 0,
      factionRelations,
    });
    onBatchUpdateCharacterPositions(nextPositions);
    fitPositionsInView(nextPositions);
  };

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
      setDragFaction(null);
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
    setSelectedFactionRelId(null);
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

    if (dragFaction) {
      const rawDx = e.clientX - dragFaction.startX;
      const rawDy = e.clientY - dragFaction.startY;
      const threshold = e.pointerType === 'touch' ? 7 : 4;
      const moved = dragFaction.moved || Math.hypot(rawDx, rawDy) > threshold;
      if (moved) tryCaptureGraphPointer(e.pointerId);
      setDragFaction((cur) =>
        cur
          ? {
              ...cur,
              moved,
              dx: rawDx / graphZoom,
              dy: rawDy / graphZoom,
            }
          : cur
      );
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

    if (dragFaction) {
      if (dragFaction.moved && (Math.abs(dragFaction.dx) > 0.5 || Math.abs(dragFaction.dy) > 0.5)) {
        const nextPositions: Record<string, Point2D> = {};
        for (const [cid, orig] of Object.entries(dragFaction.origPositions)) {
          nextPositions[cid] = {
            x: Math.max(20, Math.round(orig.x + dragFaction.dx)),
            y: Math.max(20, Math.round(orig.y + dragFaction.dy)),
          };
        }
        onBatchUpdateCharacterPositions(nextPositions);
      } else if (!dragFaction.moved) {
        setFocus((cur) =>
          cur.kind === 'faction' && cur.faction === dragFaction.name
            ? { kind: 'none' }
            : { kind: 'faction', faction: dragFaction.name }
        );
      }
      setDragFaction(null);
      setIsGraphPanning(false);
      return;
    }

    if (dragNode) {
      if (dragNode.moved && (dragNode.x !== dragNode.origX || dragNode.y !== dragNode.origY)) {
        onUpdateCharacterPosition(dragNode.id, { x: dragNode.x, y: dragNode.y });
      } else if (!dragNode.moved) {
        if (e && e.pointerType !== 'mouse') {
          const now = Date.now();
          const last = lastTouchTapRef.current;
          if (last && last.id === dragNode.id && now - last.time <= 340) {
            lastTouchTapRef.current = null;
            onInspectCharacter(dragNode.id);
          } else {
            lastTouchTapRef.current = { id: dragNode.id, time: now };
            setFocus((cur) =>
              cur.kind === 'character' && cur.characterId === dragNode.id
                ? { kind: 'none' }
                : { kind: 'character', characterId: dragNode.id }
            );
          }
        } else {
          setFocus((cur) =>
            cur.kind === 'character' && cur.characterId === dragNode.id
              ? { kind: 'none' }
              : { kind: 'character', characterId: dragNode.id }
          );
        }
      }
    }

    setDragNode(null);
    setIsGraphPanning(false);
  };

  const portDotCls =
    'absolute w-3 h-3 rounded-full border-2 border-white transition-transform cursor-crosshair z-20 hover:scale-125';

  const activeFocusLabel =
    focus.kind === 'faction'
      ? tr(`聚焦势力：${focus.faction}`, `Faction: ${focus.faction}`)
      : focus.kind === 'character'
        ? tr(
            `聚焦人物：${charMap.get(focus.characterId)?.name ?? ''}`,
            `Character: ${charMap.get(focus.characterId)?.name ?? ''}`
          )
        : '';

  return (
    <div className="flex-1 flex overflow-hidden">
      {/* Interactive Relationship Canvas */}
      <div
        ref={graphRef}
        className="flex-1 relative overflow-hidden canvas-dot-grid select-none touch-none"
        style={{
          cursor: isGraphPanning ? 'grabbing' : connectSourceId ? 'crosshair' : 'grab',
        }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          if (
            (e.target as Element).closest(
              '[data-graph-dock="1"], [data-graph-edge="1"], [data-faction-drag="1"]'
            )
          ) {
            return;
          }
          if (registerGraphPointerDown(e, true)) return;
          setSelectedRelId(null);
          setSelectedFactionRelId(null);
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
          if (!graphRef.current?.contains(e.target as Node)) return;
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            const delta = e.deltaY > 0 ? -0.08 : 0.08;
            setGraphZoom((z) => clampZoom(z + delta, GRAPH_MIN_ZOOM, GRAPH_MAX_ZOOM));
          }
        }}
        onClick={() => {
          setSelectedRelId(null);
          setSelectedFactionRelId(null);
        }}
      >
        {/* Top-Left Single-Row Compact Control & Faction Focus Dock */}
        <div
          data-graph-dock="1"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute top-3 left-3 z-30 flex items-center gap-1.5 max-w-[calc(100%-24px)]"
        >
          <div className="inline-flex items-center gap-1 rounded-xl p-1 ink-floating-dock text-xs whitespace-nowrap">
            <button
              type="button"
              onClick={() => setShowFactions((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition whitespace-nowrap shrink-0"
              style={{
                background: showFactions ? 'var(--accent-indigo-soft)' : 'transparent',
                color: showFactions ? 'var(--accent-indigo)' : 'var(--text-muted)',
              }}
              title={tr('显示或隐藏势力分区底框与势力连线', 'Show or hide faction zones and links')}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>{tr('势力分区', 'Factions')}</span>
            </button>
            <div className="h-3.5 w-px mx-0.5 shrink-0" style={{ background: 'var(--border-ink)' }} />
            <button
              type="button"
              onClick={handleAutoArrange}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
              style={{ color: 'var(--text-ink)' }}
              title={
                showFactions && allFactionNames.length > 0
                  ? tr('按势力自动分群排布并居中', 'Auto-arrange grouped by faction')
                  : tr('按关系中心度自动排布并居中', 'Auto-arrange by relationship degree')
              }
            >
              <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
              <span>{tr('一键整理', 'Auto layout')}</span>
            </button>

            {allFactionNames.length > 0 && (
              <>
                <div className="h-3.5 w-px mx-0.5 shrink-0" style={{ background: 'var(--border-ink)' }} />
                <select
                  aria-label={tr('聚焦势力筛选', 'Focus faction filter')}
                  value={focus.kind === 'faction' ? focus.faction : ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFocus(val ? { kind: 'faction', faction: val } : { kind: 'none' });
                  }}
                  className="px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer outline-none max-w-[160px]"
                  style={{
                    background:
                      focus.kind === 'faction' ? 'var(--accent-indigo-soft)' : 'transparent',
                    color:
                      focus.kind === 'faction' ? 'var(--accent-indigo)' : 'var(--text-muted)',
                    border: 'none',
                  }}
                >
                  <option value="">{tr('全部势力', 'All factions')}</option>
                  {allFactionNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>

          {focus.kind === 'character' && (
            <button
              type="button"
              onClick={() => setFocus({ kind: 'none' })}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium cursor-pointer ink-floating-dock whitespace-nowrap shrink-0"
              style={{ color: 'var(--accent-indigo)' }}
              title={tr('清除聚焦（Esc）', 'Clear focus (Esc)')}
            >
              <Crosshair className="w-3 h-3 shrink-0" />
              <span>{activeFocusLabel}</span>
              <X className="w-3 h-3 shrink-0" />
            </button>
          )}
        </div>

        {/* Active port drag-connect banner */}
        {connectSourceId && (
          <div
            className="absolute top-14 left-1/2 -translate-x-1/2 z-30 px-4 py-1.5 rounded-full text-xs font-medium text-white shadow-lg flex items-center gap-2"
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

        {/* Floating character relation quick editor */}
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

        {/* Floating faction relation quick editor */}
        {!selectedRel && selectedFactionRel && (
          <div
            data-graph-dock="1"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-4 left-4 z-30 inline-flex flex-wrap items-center gap-2.5 paper-elevated rounded-xl px-3.5 py-2 text-xs max-w-[calc(100%-32px)]"
          >
            <Shield className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-vermilion)' }} />
            <span className="font-medium" style={{ color: 'var(--text-muted)' }}>
              {selectedFactionRel.sourceFaction} — {selectedFactionRel.targetFaction}
            </span>
            <input
              value={selectedFactionRel.label}
              onChange={(e) =>
                onUpdateFactionRelation(selectedFactionRel.id, { label: e.target.value })
              }
              placeholder={tr('势力关系', 'Faction relation')}
              className="w-28 px-2 py-1 rounded-md text-xs outline-none"
              style={{
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-ink)',
              }}
            />
            <input
              type="color"
              value={selectedFactionRel.color || '#B84333'}
              onChange={(e) =>
                onUpdateFactionRelation(selectedFactionRel.id, { color: e.target.value })
              }
              className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
              title={tr('自定义连线颜色', 'Custom line color')}
            />
            <button
              type="button"
              onClick={() =>
                onUpdateFactionRelation(selectedFactionRel.id, {
                  dashed: !selectedFactionRel.dashed,
                })
              }
              className="px-2 py-1 rounded-md text-[11px] cursor-pointer"
              style={{
                background: selectedFactionRel.dashed
                  ? 'var(--accent-indigo-soft)'
                  : 'var(--bg-subtle)',
                color: selectedFactionRel.dashed ? 'var(--accent-indigo)' : 'var(--text-muted)',
              }}
            >
              {selectedFactionRel.dashed ? tr('虚线', 'Dashed') : tr('实线', 'Solid')}
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteFactionRelation(selectedFactionRel.id);
                setSelectedFactionRelId(null);
              }}
              className="p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
              title={tr('删除此势力关系', 'Delete faction relation')}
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
          {/* Layer 1: Faction Cluster Zones */}
          {showFactions &&
            factionClusters.map((cluster) => {
              const dimmed =
                focusVis.active && !focusVis.highlightedFactionNames.has(cluster.name);
              const isFocused = focus.kind === 'faction' && focus.faction === cluster.name;

              return (
                <div
                  key={cluster.name}
                  data-faction-box="1"
                  className="absolute rounded-2xl transition-opacity duration-200"
                  style={{
                    left: cluster.x,
                    top: cluster.y,
                    width: cluster.width,
                    height: cluster.height,
                    background: `${cluster.color}0D`,
                    border: `${isFocused ? 2 : 1.5}px dashed ${cluster.color}${isFocused ? 'AA' : '55'}`,
                    opacity: dimmed ? 0.2 : 1,
                    pointerEvents: 'none',
                  }}
                >
                  <div
                    data-faction-drag="1"
                    onPointerDown={(e) => {
                      if (e.pointerType === 'mouse' && e.button !== 0) return;
                      if ((e.target as Element).closest('[data-faction-action="1"]')) return;
                      e.stopPropagation();
                      if (registerGraphPointerDown(e)) return;
                      const origPositions: Record<string, Point2D> = {};
                      for (const cid of cluster.characterIds) {
                        const c = charMap.get(cid);
                        if (c) origPositions[cid] = { x: c.position.x, y: c.position.y };
                      }
                      setDragFaction({
                        name: cluster.name,
                        startX: e.clientX,
                        startY: e.clientY,
                        dx: 0,
                        dy: 0,
                        moved: false,
                        origPositions,
                      });
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="pointer-events-auto flex items-center justify-between gap-2 px-3 py-1.5 rounded-t-2xl cursor-move"
                    style={{ background: `${cluster.color}14` }}
                    title={tr(
                      '拖拽标题栏整组移动该势力成员 · 单击聚焦此势力',
                      'Drag header to move group · Click to focus faction'
                    )}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ background: cluster.color }}
                      />
                      <span
                        className="text-xs font-serif-editorial font-semibold truncate"
                        style={{ color: cluster.color }}
                      >
                        {cluster.name}
                      </span>
                      <span
                        className="text-[10.5px] shrink-0 px-1.5 py-0.2 rounded-full"
                        style={{
                          background: 'var(--bg-elevated)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {cluster.characterIds.length}
                      </span>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      {cluster.linkedWorldId && (
                        <button
                          type="button"
                          data-faction-action="1"
                          onClick={(e) => {
                            e.stopPropagation();
                            onInspectWorld(cluster.linkedWorldId!);
                          }}
                          className="p-1 rounded-md hover:bg-[var(--bg-elevated)] cursor-pointer transition"
                          style={{ color: cluster.color }}
                          title={tr('打开同名世界观设定', 'Open linked lore entry')}
                        >
                          <BookOpen className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        data-faction-action="1"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenFactionRelationModal(cluster.name);
                        }}
                        className="p-1 rounded-md hover:bg-[var(--bg-elevated)] cursor-pointer transition"
                        style={{ color: cluster.color }}
                        title={tr('从此势力新建势力关系', 'New faction relation')}
                      >
                        <Link2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}

          {/* Layer 2: SVG Edges (Faction lines + Character lines, without labels) */}
          <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible">
            {/* Faction edges */}
            {renderedFactionEdges.map(({ rel, lineColor, pathD, isSel, isHighlighted }) => {
              const dimmed = focusVis.active && !isHighlighted;
              return (
                <g
                  key={`fedge-${rel.id}`}
                  data-graph-edge="1"
                  className="pointer-events-auto cursor-pointer transition-opacity duration-200"
                  style={{ opacity: dimmed ? 0.16 : 1 }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedRelId(null);
                    setSelectedFactionRelId(rel.id);
                  }}
                >
                  <path d={pathD} fill="none" stroke="transparent" strokeWidth={18} />
                  <path
                    d={pathD}
                    fill="none"
                    stroke={lineColor}
                    strokeWidth={isSel ? 4.2 : 3}
                    strokeDasharray={rel.dashed ? '9 6' : undefined}
                    opacity={isSel ? 1 : 0.72}
                  />
                </g>
              );
            })}

            {/* Character edges */}
            {renderedCharEdges.map(({ rel, lineColor, pathD, isSel, isHighlighted }) => {
              const dimmed = focusVis.active && !isHighlighted;
              return (
                <g
                  key={`cedge-${rel.id}`}
                  data-graph-edge="1"
                  className="pointer-events-auto cursor-pointer transition-opacity duration-200"
                  style={{ opacity: dimmed ? 0.16 : 1 }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedFactionRelId(null);
                    setSelectedRelId(rel.id);
                  }}
                >
                  <path d={pathD} fill="none" stroke="transparent" strokeWidth={14} />
                  <path
                    d={pathD}
                    fill="none"
                    stroke={lineColor}
                    strokeWidth={isSel ? 3.2 : 2}
                    strokeDasharray={rel.dashed ? '6 4' : undefined}
                    opacity={isSel ? 1 : 0.85}
                  />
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

          {/* Layer 3: Draggable Character Nodes */}
          {data.characters.map((ch) => {
            const isSelected = selectedCharId === ch.id;
            const isFocusCenter = focus.kind === 'character' && focus.characterId === ch.id;
            const isDimmed = focusVis.active && !focusVis.highlightedCharIds.has(ch.id);
            const isConnectSrc = connectSourceId === ch.id;
            const isConnectHover =
              connectSourceId !== null &&
              connectSourceId !== ch.id &&
              hoverTargetCharId === ch.id;
            const appearanceCount = charAppearanceCountMap.get(ch.id) ?? 0;
            const nodePos = getEffectiveCharPos(ch);
            const nodeSize = getNodeSize(ch.id);
            const portTitle = tr('按住拖到另一角色建立关系', 'Drag to another character to link');

            return (
              <CharacterHoverPreviewTrigger
                key={ch.id}
                character={ch}
                data={data}
                currentBranch={currentBranch}
                avatarUrl={ch.avatar ? resolveAssetUrl(ch.avatar) : undefined}
                disabled={Boolean(dragNode || dragFaction || isGraphPanning || connectSourceId)}
                onOpenEdit={() => onInspectCharacter(ch.id)}
                onOpenStateEvolution={() => onOpenStateEvolution(ch)}
                className="absolute z-10"
                style={{ left: nodePos.x, top: nodePos.y }}
              >
              <div
                ref={(el) => {
                  if (el) nodeElRefs.current.set(ch.id, el);
                  else nodeElRefs.current.delete(ch.id);
                }}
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
                        label:
                          focus.kind === 'character' && focus.characterId === ch.id
                            ? tr('取消聚焦此人', 'Clear character focus')
                            : tr('聚焦此人关系网', 'Focus neighborhood'),
                        icon: <Crosshair className="w-3.5 h-3.5" />,
                        onClick: () =>
                          setFocus((cur) =>
                            cur.kind === 'character' && cur.characterId === ch.id
                              ? { kind: 'none' }
                              : { kind: 'character', characterId: ch.id }
                          ),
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
                className="relative w-[156px] rounded-xl p-3 cursor-move transition-[opacity,box-shadow] duration-200 group"
                style={{
                  opacity: isDimmed ? 0.22 : 1,
                  background: 'var(--bg-elevated)',
                  border: isConnectHover
                    ? '2.5px solid var(--accent-indigo)'
                    : isConnectSrc
                      ? '2px solid var(--accent-vermilion)'
                      : isFocusCenter || isSelected
                        ? `2px solid ${ch.color}`
                        : '1px solid var(--border-ink)',
                  boxShadow: isConnectHover
                    ? '0 0 0 5px var(--accent-indigo-soft)'
                    : isFocusCenter
                      ? `0 0 0 4px ${ch.color}28, var(--shadow-float)`
                      : isSelected
                        ? 'var(--shadow-float)'
                        : 'var(--shadow-card)',
                }}
              >
                {/* Right & Left quick-connect port dots */}
                <div
                  data-char-port="1"
                  onPointerDown={(e) =>
                    startPortDrag(
                      e,
                      ch,
                      nodePos.x + nodeSize.width,
                      nodePos.y + nodeSize.height / 2
                    )
                  }
                  className={`${portDotCls} -right-1.5 top-1/2 -translate-y-1/2 opacity-45 group-hover:opacity-100`}
                  style={{ background: ch.color }}
                  title={portTitle}
                />
                <div
                  data-char-port="1"
                  onPointerDown={(e) =>
                    startPortDrag(e, ch, nodePos.x, nodePos.y + nodeSize.height / 2)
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
              </CharacterHoverPreviewTrigger>
            );
          })}

          {/* Layer 4: Upper Edge Labels (above nodes & lines to prevent occlusion) */}
          <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            {renderedCharEdges.map(({ rel, lineColor, labelX, labelY, isSel, isHighlighted }) => {
              if (!rel.label) return null;
              const dimmed = focusVis.active && !isHighlighted;
              const halfW = rel.label.length * 6 + 11;
              return (
                <g
                  key={`clbl-${rel.id}`}
                  data-graph-edge="1"
                  transform={`translate(${labelX}, ${labelY})`}
                  className="pointer-events-auto cursor-pointer transition-opacity duration-200"
                  style={{ opacity: dimmed ? 0.16 : 1 }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedFactionRelId(null);
                    setSelectedRelId(rel.id);
                  }}
                >
                  <rect
                    x={-halfW}
                    y={-11}
                    width={halfW * 2}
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
              );
            })}

            {renderedFactionEdges.map(({ rel, lineColor, labelX, labelY, isSel, isHighlighted }) => {
              if (!rel.label) return null;
              const dimmed = focusVis.active && !isHighlighted;
              const textLen = rel.label.length + 2;
              const halfW = Math.max(32, textLen * 6 + 10);
              return (
                <g
                  key={`flbl-${rel.id}`}
                  data-graph-edge="1"
                  transform={`translate(${labelX}, ${labelY})`}
                  className="pointer-events-auto cursor-pointer transition-opacity duration-200"
                  style={{ opacity: dimmed ? 0.16 : 1 }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedRelId(null);
                    setSelectedFactionRelId(rel.id);
                  }}
                >
                  <rect
                    x={-halfW}
                    y={-12}
                    width={halfW * 2}
                    height={24}
                    rx={6}
                    fill={lineColor}
                    stroke={isSel ? 'var(--text-ink)' : 'var(--bg-elevated)'}
                    strokeWidth={isSel ? 2 : 1.5}
                  />
                  <text
                    textAnchor="middle"
                    dy="4"
                    fontSize="11"
                    fill="#FFFFFF"
                    fontWeight="600"
                  >
                    {`⚔ ${rel.label}`}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
};
