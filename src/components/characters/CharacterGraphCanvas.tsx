import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  type CharacterGraphFocus,
  type FactionCluster,
  type NodeSize,
} from '../../lib/characterGraphLayout';
import { getStoryAnalyticsIndex } from '../../lib/storyAnalytics';
import type { StoryTimelineSnapshot } from '../../lib/storyTimelineSnapshot';
import { useI18n } from '../../store/SettingsContext';
import type {
  Character,
  CharacterRelation,
  FactionRelation,
  NovelData,
  Point2D,
} from '../../types/novel';
import { CharacterGraphFactionLayer } from './CharacterGraphFactionLayer';
import { CharacterGraphNodeCard } from './CharacterGraphNodeCard';
import { CharacterGraphRelationBar } from './CharacterGraphRelationBar';
import {
  GRAPH_MAX_ZOOM,
  GRAPH_MIN_ZOOM,
  GRAPH_WORLD_H,
  GRAPH_WORLD_W,
  type DragFactionState,
  type DragNodeState,
} from './characterGraphShared';
import {
  CharacterGraphEdgeLabels,
  CharacterGraphEdgePaths,
} from './CharacterGraphSvgLayers';
import { CharacterGraphToolbar } from './CharacterGraphToolbar';
import { useCharacterGraphProjection } from './useCharacterGraphProjection';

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
  timelineSnapshot?: StoryTimelineSnapshot | null;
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
  timelineSnapshot,
}) => {
  const { tr } = useI18n();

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
  const [collapsedFactions, setCollapsedFactions] = useState<Set<string>>(() => new Set());
  const [hideIsolated, setHideIsolated] = useState(false);

  const [dragNode, setDragNode] = useState<DragNodeState | null>(null);
  const [dragFaction, setDragFaction] = useState<DragFactionState | null>(null);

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
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 1280,
    height: 800,
  });

  // Track graph viewport dimensions for viewport culling on large casts
  useEffect(() => {
    const el = graphRef.current;
    if (!el) return;
    const updateSize = (w: number, h: number) => {
      const nextW = Math.round(w);
      const nextH = Math.round(h);
      if (nextW <= 0 || nextH <= 0) return;
      setViewportSize((prev) =>
        prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH }
      );
    };
    const rect = el.getBoundingClientRect();
    updateSize(rect.width, rect.height);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const cr = entries[0]?.contentRect;
      if (cr) updateSize(cr.width, cr.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const factionRelations = data.factionRelations ?? [];

  const {
    getNodeSize,
    getEffectiveCharPos,
    isSliced,
    effectiveCharacters,
    charMetaById,
    effectiveRelations,
    effectiveFactionRelations,
    isolatedCharIds,
    culledCharacterNodes,
    culledCharacterIdsKey,
    factionClusters,
    allFactionNames,
    allFactionsCollapsed,
    factionMemberCountMap,
    focusVis,
    renderedCharEdges,
    renderedFactionEdges,
    arrowColors,
  } = useCharacterGraphProjection({
    data,
    factionRelations,
    timelineSnapshot,
    showFactions,
    collapsedFactions,
    hideIsolated,
    focus,
    graphZoom,
    graphPan,
    viewportSize,
    nodeSizes,
    selectedCharId,
    selectedRelId,
    selectedFactionRelId,
    dragNode,
    dragFaction,
    connectSourceId,
    hoverTargetCharId,
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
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

  // Observe only currently mounted character cards, keyed by stable ID signature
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
  }, [culledCharacterIdsKey]);

  // Clear stale focus if target character/faction was deleted
  useEffect(() => {
    if (focus.kind === 'character' && !charMap.has(focus.characterId)) {
      setFocus({ kind: 'none' });
    } else if (
      focus.kind === 'faction' &&
      !effectiveCharacters.some((c) => c.faction.trim() === focus.faction)
    ) {
      setFocus({ kind: 'none' });
    }
  }, [charMap, effectiveCharacters, focus]);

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

  const toggleCollapseFaction = useCallback((name: string) => {
    setCollapsedFactions((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }, []);

  const toggleCollapseAllFactions = () => {
    if (allFactionsCollapsed) {
      setCollapsedFactions(new Set());
    } else {
      setCollapsedFactions(new Set(allFactionNames));
    }
  };

  const focusAndCenterCharacter = (targetChar: Character) => {
    if (hideIsolated && isolatedCharIds.has(targetChar.id)) {
      setHideIsolated(false);
    }
    const fac = targetChar.faction.trim();
    if (fac && collapsedFactions.has(fac)) {
      setCollapsedFactions((prev) => {
        const next = new Set(prev);
        next.delete(fac);
        return next;
      });
    }
    setFocus({ kind: 'character', characterId: targetChar.id });
    const rect = graphRef.current?.getBoundingClientRect();
    if (rect) {
      const size = getNodeSize(targetChar.id);
      const cx = targetChar.position.x + size.width / 2;
      const cy = targetChar.position.y + size.height / 2;
      setGraphPan({
        x: Math.round(rect.width / 2 - cx * graphZoom),
        y: Math.round(rect.height / 2 - cy * graphZoom),
      });
    }
  };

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
    if (effectiveCharacters.length === 0) return;
    const nextPositions = computeAutoCharacterLayout(effectiveCharacters, effectiveRelations, {
      groupByFaction: showFactions && allFactionNames.length > 0,
      factionRelations: effectiveFactionRelations,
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

  const startFactionDrag = (e: React.PointerEvent, cluster: FactionCluster) => {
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
  };

  const startNodeDrag = (e: React.PointerEvent, ch: Character) => {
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

  const registerNodeEl = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) nodeElRefs.current.set(id, el);
    else nodeElRefs.current.delete(id);
  }, []);

  const handleToggleFocusCharacter = useCallback((charId: string) => {
    setFocus((cur) =>
      cur.kind === 'character' && cur.characterId === charId
        ? { kind: 'none' }
        : { kind: 'character', characterId: charId }
    );
  }, []);

  const handleNodeMouseEnter = useCallback(
    (charId: string) => {
      if (connectSourceId && connectSourceId !== charId) {
        setHoverTargetCharId(charId);
      }
    },
    [connectSourceId]
  );

  const handleNodeMouseLeave = useCallback((charId: string) => {
    setHoverTargetCharId((cur) => (cur === charId ? null : cur));
  }, []);

  const handleSelectCharRel = useCallback((relId: string) => {
    setSelectedFactionRelId(null);
    setSelectedRelId(relId);
  }, []);

  const handleSelectFactionRel = useCallback((relId: string) => {
    setSelectedRelId(null);
    setSelectedFactionRelId(relId);
  }, []);

  const previewDisabled = Boolean(dragNode || dragFaction || isGraphPanning || connectSourceId);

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
        <CharacterGraphToolbar
          showFactions={showFactions}
          onToggleShowFactions={() => setShowFactions((v) => !v)}
          allFactionNames={allFactionNames}
          allFactionsCollapsed={allFactionsCollapsed}
          onToggleCollapseAllFactions={toggleCollapseAllFactions}
          onAutoArrange={handleAutoArrange}
          hideIsolated={hideIsolated}
          isolatedCount={isolatedCharIds.size}
          onToggleHideIsolated={() => setHideIsolated((v) => !v)}
          focus={focus}
          onSetFocus={setFocus}
          factionMemberCountMap={factionMemberCountMap}
          effectiveCharacters={effectiveCharacters}
          charMap={charMap}
          onFocusAndCenterCharacter={focusAndCenterCharacter}
          connectSourceId={connectSourceId}
          graphZoom={graphZoom}
          onSetGraphZoom={setGraphZoom}
          onSetGraphPan={setGraphPan}
        />

        <CharacterGraphRelationBar
          data={data}
          charMap={charMap}
          factionRelations={factionRelations}
          selectedRel={selectedRel}
          selectedFactionRel={selectedFactionRel}
          onUpdateRelation={onUpdateRelation}
          onDeleteRelation={onDeleteRelation}
          onClearSelectedRel={() => setSelectedRelId(null)}
          onUpdateFactionRelation={onUpdateFactionRelation}
          onDeleteFactionRelation={onDeleteFactionRelation}
          onClearSelectedFactionRel={() => setSelectedFactionRelId(null)}
        />

        <div
          className="absolute inset-0 origin-top-left"
          style={{
            transform: `translate3d(${graphPan.x}px, ${graphPan.y}px, 0) scale(${graphZoom})`,
            willChange: 'transform',
            width: GRAPH_WORLD_W,
            height: GRAPH_WORLD_H,
          }}
        >
          {/* Layer 1: Faction Cluster Zones (or Compact Collapsed Hub Cards) */}
          {showFactions && (
            <CharacterGraphFactionLayer
              factionClusters={factionClusters}
              focus={focus}
              focusActive={focusVis.active}
              highlightedFactionNames={focusVis.highlightedFactionNames}
              collapsedFactions={collapsedFactions}
              charMap={charMap}
              onToggleCollapseFaction={toggleCollapseFaction}
              onInspectWorld={onInspectWorld}
              onOpenFactionRelationModal={onOpenFactionRelationModal}
              onStartFactionDrag={startFactionDrag}
              tr={tr}
            />
          )}

          {/* Layer 2: SVG Edges (Faction lines + Character lines, without labels) */}
          <CharacterGraphEdgePaths
            arrowColors={arrowColors}
            renderedFactionEdges={renderedFactionEdges}
            renderedCharEdges={renderedCharEdges}
            focusActive={focusVis.active}
            onSelectFactionRel={handleSelectFactionRel}
            onSelectCharRel={handleSelectCharRel}
            connectSourceId={connectSourceId}
            connectStartPoint={connectStartPoint}
            cursorWorld={cursorWorld}
          />

          {/* Layer 3: Draggable Character Nodes */}
          {culledCharacterNodes.map((ch) => {
            const meta = charMetaById.get(ch.id);
            const notYetAppeared = Boolean(isSliced && meta && !meta.hasAppeared);
            const factionShiftedNow = Boolean(isSliced && meta?.factionChangedAtStep);
            const isDimmed =
              (focusVis.active && !focusVis.highlightedCharIds.has(ch.id)) || notYetAppeared;

            return (
              <CharacterGraphNodeCard
                key={ch.id}
                character={ch}
                data={data}
                currentBranch={currentBranch}
                avatarUrl={ch.avatar ? resolveAssetUrl(ch.avatar) : undefined}
                nodePos={getEffectiveCharPos(ch)}
                nodeSize={getNodeSize(ch.id)}
                appearanceCount={charAppearanceCountMap.get(ch.id) ?? 0}
                isSelected={selectedCharId === ch.id}
                isFocusCenter={focus.kind === 'character' && focus.characterId === ch.id}
                notYetAppeared={notYetAppeared}
                factionShiftedNow={factionShiftedNow}
                isDimmed={isDimmed}
                isConnectSrc={connectSourceId === ch.id}
                isConnectHover={
                  connectSourceId !== null &&
                  connectSourceId !== ch.id &&
                  hoverTargetCharId === ch.id
                }
                previewDisabled={previewDisabled}
                registerNodeEl={registerNodeEl}
                onInspectCharacter={onInspectCharacter}
                onOpenStateEvolution={onOpenStateEvolution}
                onOpenRelationModal={onOpenRelationModal}
                onDeleteCharacter={onDeleteCharacter}
                onToggleFocusCharacter={handleToggleFocusCharacter}
                onStartNodeDrag={startNodeDrag}
                onStartPortDrag={startPortDrag}
                onNodeMouseEnter={handleNodeMouseEnter}
                onNodeMouseLeave={handleNodeMouseLeave}
              />
            );
          })}

          {/* Layer 4: Upper Edge Labels (above nodes & lines to prevent occlusion) */}
          <CharacterGraphEdgeLabels
            renderedCharEdges={renderedCharEdges}
            renderedFactionEdges={renderedFactionEdges}
            focusActive={focusVis.active}
            onSelectCharRel={handleSelectCharRel}
            onSelectFactionRel={handleSelectFactionRel}
          />
        </div>
      </div>
    </div>
  );
};
