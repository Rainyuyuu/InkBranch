import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Crosshair,
  EyeOff,
  GitCommitHorizontal,
  LayoutGrid,
  Layers,
  Link2,
  Maximize2,
  Search,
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
import {
  resolveCharacterFactionAtSnapshot,
  resolveRelationAtSnapshot,
} from '../../lib/relationTimeline';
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
import { useConfirm } from '../ConfirmDialog';
import { useContextMenu } from '../ContextMenu';
import { CharacterHoverPreviewTrigger } from './CharacterHoverPreviewCard';
import { RelationStagesPopover } from './RelationStagesPopover';

const GRAPH_WORLD_W = 2800;
const GRAPH_WORLD_H = 2000;
const GRAPH_MIN_ZOOM = 0.35;
const GRAPH_MAX_ZOOM = 1.8;
const COLLAPSED_FACTION_W = 228;
const COLLAPSED_FACTION_H = 74;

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
  const [collapsedFactions, setCollapsedFactions] = useState<Set<string>>(() => new Set());
  const [hideIsolated, setHideIsolated] = useState(false);
  const [factionMenuOpen, setFactionMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [stagesTarget, setStagesTarget] = useState<
    { kind: 'char'; id: string } | { kind: 'faction'; id: string } | null
  >(null);
  const factionMenuRef = useRef<HTMLDivElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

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

  const getNodeSize = (chId: string): NodeSize =>
    nodeSizes[chId] ?? { width: CHAR_NODE_W, height: CHAR_NODE_H };

  const factionRelations = data.factionRelations ?? [];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (factionMenuOpen) {
          setFactionMenuOpen(false);
        } else if (searchOpen) {
          setSearchOpen(false);
          setSearchQuery('');
        } else if (connectSourceId) {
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
  }, [connectSourceId, factionMenuOpen, focus.kind, searchOpen]);

  useEffect(() => {
    if (!factionMenuOpen && !searchOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        factionMenuOpen &&
        factionMenuRef.current &&
        !factionMenuRef.current.contains(e.target as Node)
      ) {
        setFactionMenuOpen(false);
      }
      if (
        searchOpen &&
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [factionMenuOpen, searchOpen]);

  // Dynamic timeline projection for characters & relations
  const isSliced = Boolean(timelineSnapshot && !timelineSnapshot.isLatest);

  const effectiveCharactersMeta = useMemo(() => {
    return data.characters.map((ch) => {
      const fRes = resolveCharacterFactionAtSnapshot(ch, data, timelineSnapshot);
      const snap = isSliced ? timelineSnapshot?.charSnapshotById.get(ch.id) : undefined;
      return {
        ch: fRes.faction !== ch.faction ? { ...ch, faction: fRes.faction } : ch,
        factionChangedAtStep: fRes.changedAtStep,
        hasAppeared: snap ? snap.hasAppeared : true,
      };
    });
  }, [data, isSliced, timelineSnapshot]);

  const effectiveCharacters = useMemo(
    () => effectiveCharactersMeta.map((m) => m.ch),
    [effectiveCharactersMeta]
  );

  const charMetaById = useMemo(
    () => new Map(effectiveCharactersMeta.map((m) => [m.ch.id, m])),
    [effectiveCharactersMeta]
  );

  const effectiveCharRelations = useMemo(() => {
    return data.relations
      .map((rel) => {
        const res = resolveRelationAtSnapshot(rel, data, timelineSnapshot);
        if (!res.visible) return null;
        return {
          rel: {
            ...rel,
            label: res.label,
            color: res.color,
            dashed: res.dashed,
            directed: res.directed,
          },
          stageCount: res.stageCount,
          changedAtStep: res.changedAtStep,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [data, timelineSnapshot]);

  const effectiveRelations = useMemo(
    () => effectiveCharRelations.map((x) => x.rel),
    [effectiveCharRelations]
  );

  const effectiveFactionRelationsMeta = useMemo(() => {
    return factionRelations
      .map((rel) => {
        const res = resolveRelationAtSnapshot(rel, data, timelineSnapshot);
        if (!res.visible) return null;
        return {
          rel: {
            ...rel,
            label: res.label,
            color: res.color,
            dashed: res.dashed,
            directed: res.directed,
          },
          stageCount: res.stageCount,
          changedAtStep: res.changedAtStep,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [data, factionRelations, timelineSnapshot]);

  const effectiveFactionRelations = useMemo(
    () => effectiveFactionRelationsMeta.map((x) => x.rel),
    [effectiveFactionRelationsMeta]
  );

  // Degree count for hideIsolated filter
  const isolatedCharIds = useMemo(() => {
    const deg = new Map<string, number>();
    for (const r of effectiveRelations) {
      deg.set(r.sourceId, (deg.get(r.sourceId) ?? 0) + 1);
      deg.set(r.targetId, (deg.get(r.targetId) ?? 0) + 1);
    }
    const set = new Set<string>();
    for (const ch of effectiveCharacters) {
      if ((deg.get(ch.id) ?? 0) === 0) set.add(ch.id);
    }
    return set;
  }, [effectiveCharacters, effectiveRelations]);

  const displayCharacters = useMemo(() => {
    if (!hideIsolated) return effectiveCharacters;
    return effectiveCharacters.filter((ch) => !isolatedCharIds.has(ch.id));
  }, [effectiveCharacters, hideIsolated, isolatedCharIds]);

  const visibleCharacterNodes = useMemo(() => {
    if (!showFactions) return displayCharacters;
    return displayCharacters.filter((ch) => !collapsedFactions.has(ch.faction.trim()));
  }, [collapsedFactions, displayCharacters, showFactions]);

  const visibleCharacterIdSet = useMemo(
    () => new Set(visibleCharacterNodes.map((c) => c.id)),
    [visibleCharacterNodes]
  );

  // Viewport culling for large character graphs (> 60 visible nodes)
  const shouldCullGraph = visibleCharacterNodes.length > 60;
  const visibleWorldRect = useMemo(() => {
    const safeZoom = Number.isFinite(graphZoom) && graphZoom > 0 ? graphZoom : 1;
    const buf = 420;
    return {
      minX: -graphPan.x / safeZoom - buf,
      minY: -graphPan.y / safeZoom - buf,
      maxX: (viewportSize.width - graphPan.x) / safeZoom + buf,
      maxY: (viewportSize.height - graphPan.y) / safeZoom + buf,
    };
  }, [graphPan.x, graphPan.y, graphZoom, viewportSize.height, viewportSize.width]);

  const focusCharId = focus.kind === 'character' ? focus.characterId : null;
  const culledCharacterNodes = useMemo(() => {
    if (!shouldCullGraph) return visibleCharacterNodes;
    return visibleCharacterNodes.filter((ch) => {
      if (
        ch.id === selectedCharId ||
        ch.id === dragNode?.id ||
        ch.id === connectSourceId ||
        ch.id === hoverTargetCharId ||
        ch.id === focusCharId ||
        (dragFaction && Boolean(dragFaction.origPositions[ch.id]))
      ) {
        return true;
      }
      const pos = getEffectiveCharPos(ch);
      const size = getNodeSize(ch.id);
      return (
        pos.x + size.width >= visibleWorldRect.minX &&
        pos.x <= visibleWorldRect.maxX &&
        pos.y + size.height >= visibleWorldRect.minY &&
        pos.y <= visibleWorldRect.maxY
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    connectSourceId,
    dragFaction,
    dragNode,
    focusCharId,
    hoverTargetCharId,
    nodeSizes,
    selectedCharId,
    shouldCullGraph,
    visibleCharacterNodes,
    visibleWorldRect,
  ]);

  const culledCharacterIdsKey = useMemo(
    () => culledCharacterNodes.map((c) => c.id).join('\0'),
    [culledCharacterNodes]
  );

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

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return effectiveCharacters.slice(0, 8);
    return effectiveCharacters
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.alias.toLowerCase().includes(q) ||
          c.faction.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [effectiveCharacters, searchQuery]);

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

  const factionClusters = useMemo(() => {
    if (!showFactions) return [];
    const base = computeFactionClusters(
      displayCharacters,
      getEffectiveCharPos,
      data.worldEntries,
      (ch) => getNodeSize(ch.id)
    );
    return base.map((fc) => {
      if (!collapsedFactions.has(fc.name)) return fc;
      const cx = fc.x + fc.width / 2;
      const cy = fc.y + fc.height / 2;
      return {
        ...fc,
        x: Math.round(cx - COLLAPSED_FACTION_W / 2),
        y: Math.round(cy - COLLAPSED_FACTION_H / 2),
        width: COLLAPSED_FACTION_W,
        height: COLLAPSED_FACTION_H,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collapsedFactions, data.worldEntries, displayCharacters, dragFaction, dragNode, nodeSizes, showFactions]);

  const allFactionNames = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const ch of effectiveCharacters) {
      const f = ch.faction.trim();
      if (f && !seen.has(f)) {
        seen.add(f);
        list.push(f);
      }
    }
    return list;
  }, [effectiveCharacters]);

  const allFactionsCollapsed =
    allFactionNames.length > 0 &&
    allFactionNames.every((name) => collapsedFactions.has(name));

  const factionMemberCountMap = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ch of effectiveCharacters) {
      const f = ch.faction.trim();
      if (f) counts.set(f, (counts.get(f) ?? 0) + 1);
    }
    return counts;
  }, [effectiveCharacters]);

  const factionClusterMap = useMemo(
    () => new Map(factionClusters.map((fc) => [fc.name, fc])),
    [factionClusters]
  );

  const focusVis = useMemo(
    () =>
      computeFocusVisibility(
        effectiveCharacters,
        effectiveRelations,
        effectiveFactionRelations,
        focus
      ),
    [effectiveCharacters, effectiveFactionRelations, effectiveRelations, focus]
  );

  const charEdgeParallelIndex = useMemo(
    () => indexParallelEdges(effectiveRelations, (r) => [r.sourceId, r.targetId]),
    [effectiveRelations]
  );

  const factionEdgeParallelIndex = useMemo(
    () =>
      indexParallelEdges(effectiveFactionRelations, (r) => [
        r.sourceFaction,
        r.targetFaction,
      ]),
    [effectiveFactionRelations]
  );

  const culledCharacterIdSet = useMemo(
    () => new Set(culledCharacterNodes.map((c) => c.id)),
    [culledCharacterNodes]
  );

  const renderedEdgesBundle = useMemo(() => {
    const allCharRects = new Map<string, NodeRect>();
    for (const ch of visibleCharacterNodes) {
      const pos = getEffectiveCharPos(ch);
      const size = getNodeSize(ch.id);
      allCharRects.set(ch.id, {
        x: pos.x,
        y: pos.y,
        width: size.width,
        height: size.height,
      });
    }

    const isGraphDragging = Boolean(dragNode || dragFaction);
    const edgeCandidates = effectiveCharRelations.filter(({ rel }) => {
      if (!visibleCharacterIdSet.has(rel.sourceId) || !visibleCharacterIdSet.has(rel.targetId)) {
        return false;
      }
      if (!shouldCullGraph) return true;
      if (
        selectedRelId === rel.id ||
        focusVis.highlightedRelIds.has(rel.id) ||
        culledCharacterIdSet.has(rel.sourceId) ||
        culledCharacterIdSet.has(rel.targetId)
      ) {
        return true;
      }
      return false;
    });
    const fastMode = isGraphDragging || edgeCandidates.length > 150;
    const placedLabels: NodeRect[] = [];
    const obsList: Array<{ id: string; rect: NodeRect }> = [];
    if (!fastMode) {
      for (const [id, rect] of allCharRects.entries()) {
        obsList.push({ id, rect });
      }
    }

    const charEdges = edgeCandidates
      .map(({ rel, stageCount, changedAtStep }) => {
        const srcRect = allCharRects.get(rel.sourceId);
        const dstRect = allCharRects.get(rel.targetId);
        if (!srcRect || !dstRect) return null;
        const pts = computeNodeEdgeEndpoints(srcRect, dstRect);
        const meta = charEdgeParallelIndex.get(rel.id) ?? {
          pairIndex: 0,
          pairCount: 1,
          flipSign: false,
        };
        const badgeText = stageCount > 0 ? ` ⇄${stageCount}` : '';
        const fullLabel = `${rel.label}${badgeText}`;
        const labelWidth = fullLabel ? fullLabel.length * 12 + 24 : 0;
        const labelHeight = 22;

        const obstacles: NodeRect[] = [];
        if (!fastMode) {
          const pad = 380 + labelWidth;
          const minX = Math.min(pts.x1, pts.x2) - pad;
          const maxX = Math.max(pts.x1, pts.x2) + pad;
          const minY = Math.min(pts.y1, pts.y2) - pad;
          const maxY = Math.max(pts.y1, pts.y2) + pad;
          for (let i = 0; i < obsList.length; i++) {
            const entry = obsList[i];
            if (entry.id === rel.sourceId || entry.id === rel.targetId) continue;
            const r = entry.rect;
            if (r.x <= maxX && r.x + r.width >= minX && r.y <= maxY && r.y + r.height >= minY) {
              obstacles.push(r);
            }
          }
        }

        const geom = meta.flipSign
          ? computeObstacleAwareEdgeGeometry(pts.x2, pts.y2, pts.x1, pts.y1, obstacles, {
              pairIndex: meta.pairIndex,
              pairCount: meta.pairCount,
              labelWidth,
              labelHeight,
              placedLabels,
              fastMode,
            })
          : computeObstacleAwareEdgeGeometry(pts.x1, pts.y1, pts.x2, pts.y2, obstacles, {
              pairIndex: meta.pairIndex,
              pairCount: meta.pairCount,
              labelWidth,
              labelHeight,
              placedLabels,
              fastMode,
            });
        if (!fastMode && labelWidth > 0) {
          placedLabels.push(geom.labelRect);
        }
        return {
          rel,
          stageCount,
          changedAtStep,
          lineColor: rel.color || '#2B4C7E',
          ...geom,
          isSel: selectedRelId === rel.id,
          isHighlighted: focusVis.highlightedRelIds.has(rel.id),
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    const factionEdges = !showFactions
      ? []
      : effectiveFactionRelationsMeta
          .map(({ rel, stageCount, changedAtStep }) => {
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
            if (!isGraphDragging) {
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
              for (const ch of visibleCharacterNodes) {
                const f = ch.faction.trim();
                if (!f) {
                  const r = allCharRects.get(ch.id);
                  if (r) obstacles.push(r);
                }
              }
            }
            const badgeText = stageCount > 0 ? ` ⇄${stageCount}` : '';
            const labelWidth = rel.label
              ? Math.max(64, (rel.label.length + badgeText.length + 2) * 12 + 20)
              : 0;
            const labelHeight = 24;
            const geom = meta.flipSign
              ? computeObstacleAwareEdgeGeometry(pts.x2, pts.y2, pts.x1, pts.y1, obstacles, {
                  pairIndex: meta.pairIndex,
                  pairCount: meta.pairCount,
                  labelWidth,
                  labelHeight,
                  placedLabels,
                  fastMode: isGraphDragging,
                })
              : computeObstacleAwareEdgeGeometry(pts.x1, pts.y1, pts.x2, pts.y2, obstacles, {
                  pairIndex: meta.pairIndex,
                  pairCount: meta.pairCount,
                  labelWidth,
                  labelHeight,
                  placedLabels,
                  fastMode: isGraphDragging,
                });
            if (!isGraphDragging && labelWidth > 0) {
              placedLabels.push(geom.labelRect);
            }
            return {
              rel,
              stageCount,
              changedAtStep,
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
    culledCharacterIdSet,
    dragFaction,
    dragNode,
    effectiveCharRelations,
    effectiveFactionRelationsMeta,
    factionClusterMap,
    factionClusters,
    factionEdgeParallelIndex,
    focusVis,
    nodeSizes,
    selectedFactionRelId,
    selectedRelId,
    shouldCullGraph,
    showFactions,
    visibleCharacterIdSet,
    visibleCharacterNodes,
  ]);

  const arrowColors = useMemo(() => {
    const colors = new Set<string>();
    for (const e of renderedEdgesBundle.charEdges) {
      if (e.rel.directed) colors.add(e.lineColor);
    }
    for (const e of renderedEdgesBundle.factionEdges) {
      if (e.rel.directed) colors.add(e.lineColor);
    }
    return Array.from(colors);
  }, [renderedEdgesBundle]);

  const markerIdForColor = (color: string) => `ib-arrow-${color.replace(/[^a-zA-Z0-9]/g, '')}`;

  const toggleCollapseFaction = (name: string) => {
    setCollapsedFactions((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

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
    setSearchOpen(false);
    setSearchQuery('');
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
          className="absolute top-3 left-3 z-30 flex flex-wrap items-center gap-1.5 max-w-[calc(100%-24px)]"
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

            {showFactions && allFactionNames.length > 0 && (
              <button
                type="button"
                onClick={toggleCollapseAllFactions}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
                style={{
                  background: allFactionsCollapsed ? 'var(--accent-amber-soft)' : 'transparent',
                  color: allFactionsCollapsed ? 'var(--accent-amber)' : 'var(--text-muted)',
                }}
                title={
                  allFactionsCollapsed
                    ? tr('展开全部势力框', 'Expand all factions')
                    : tr('折叠全部势力为紧凑枢纽卡（宏观格局视图）', 'Collapse all factions into hub cards')
                }
              >
                {allFactionsCollapsed ? (
                  <ChevronsUpDown className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <ChevronsDownUp className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="hidden sm:inline">
                  {allFactionsCollapsed ? tr('展开势力', 'Expand') : tr('折叠势力', 'Collapse')}
                </span>
              </button>
            )}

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
              <span className="hidden sm:inline">{tr('一键整理', 'Auto layout')}</span>
            </button>

            <button
              type="button"
              onClick={() => setHideIsolated((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition whitespace-nowrap shrink-0"
              style={{
                background: hideIsolated ? 'var(--accent-indigo-soft)' : 'transparent',
                color: hideIsolated ? 'var(--accent-indigo)' : 'var(--text-muted)',
              }}
              title={tr('隐藏当前无连线的孤立/路人角色', 'Hide characters with zero visible relations')}
            >
              <EyeOff className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {hideIsolated && isolatedCharIds.size > 0
                  ? tr(`已藏 ${isolatedCharIds.size}`, `Hidden ${isolatedCharIds.size}`)
                  : tr('藏孤立', 'Declutter')}
              </span>
            </button>

            {/* Editorial Custom Faction Filter Dropdown */}
            {allFactionNames.length > 0 && (
              <>
                <div className="h-3.5 w-px mx-0.5 shrink-0" style={{ background: 'var(--border-ink)' }} />
                <div ref={factionMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setFactionMenuOpen((v) => !v)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition max-w-[160px]"
                    style={{
                      background:
                        focus.kind === 'faction' ? 'var(--accent-indigo-soft)' : 'transparent',
                      color:
                        focus.kind === 'faction' ? 'var(--accent-indigo)' : 'var(--text-muted)',
                    }}
                  >
                    <span className="truncate">
                      {focus.kind === 'faction' ? focus.faction : tr('全部势力', 'All factions')}
                    </span>
                    <ChevronDown className="w-3 h-3 shrink-0" />
                  </button>

                  {factionMenuOpen && (
                    <div
                      className="absolute left-0 top-full mt-1.5 min-w-[180px] rounded-xl border p-1 z-50 space-y-0.5"
                      style={{
                        background: 'var(--bg-elevated)',
                        borderColor: 'var(--border-strong)',
                        boxShadow: 'var(--shadow-float)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setFocus({ kind: 'none' });
                          setFactionMenuOpen(false);
                        }}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] cursor-pointer hover:bg-[var(--bg-hover)] text-left"
                        style={{
                          color: focus.kind === 'none' ? 'var(--accent-indigo)' : 'var(--text-ink)',
                          fontWeight: focus.kind === 'none' ? 600 : 400,
                        }}
                      >
                        <span>{tr('全部势力', 'All factions')}</span>
                        {focus.kind === 'none' && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                      {allFactionNames.map((name) => {
                        const active = focus.kind === 'faction' && focus.faction === name;
                        const count = factionMemberCountMap.get(name) ?? 0;
                        return (
                          <button
                            key={name}
                            type="button"
                            onClick={() => {
                              setFocus({ kind: 'faction', faction: name });
                              setFactionMenuOpen(false);
                            }}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] cursor-pointer hover:bg-[var(--bg-hover)] text-left"
                            style={{
                              background: active ? 'var(--accent-indigo-soft)' : 'transparent',
                              color: active ? 'var(--accent-indigo)' : 'var(--text-ink)',
                              fontWeight: active ? 600 : 400,
                            }}
                          >
                            <span className="truncate">{name}</span>
                            <span
                              className="text-[10px] font-mono-code shrink-0"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Quick Character Search & Locate */}
            <div className="h-3.5 w-px mx-0.5 shrink-0" style={{ background: 'var(--border-ink)' }} />
            <div ref={searchBoxRef} className="relative">
              <button
                type="button"
                onClick={() => setSearchOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)]"
                style={{
                  background: searchOpen ? 'var(--accent-indigo-soft)' : 'transparent',
                  color: searchOpen ? 'var(--accent-indigo)' : 'var(--text-muted)',
                }}
                title={tr('搜人名快速定位并聚焦', 'Find & focus character')}
              >
                <Search className="w-3.5 h-3.5 shrink-0" />
              </button>

              {searchOpen && (
                <div
                  className="absolute right-0 top-full mt-1.5 w-56 rounded-xl border p-1.5 z-50 space-y-1"
                  style={{
                    background: 'var(--bg-elevated)',
                    borderColor: 'var(--border-strong)',
                    boxShadow: 'var(--shadow-float)',
                  }}
                >
                  <input
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && searchMatches[0]) {
                        e.preventDefault();
                        focusAndCenterCharacter(searchMatches[0]);
                      }
                    }}
                    placeholder={tr('搜姓名、别名或势力…', 'Search name or faction…')}
                    className="w-full px-2.5 py-1 rounded-lg text-xs outline-none"
                    style={{
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-input)',
                      color: 'var(--text-ink)',
                    }}
                  />
                  <div className="max-h-48 overflow-y-auto space-y-0.5">
                    {searchMatches.length === 0 ? (
                      <div className="py-2 text-center text-[11px]" style={{ color: 'var(--text-faint)' }}>
                        {tr('无匹配角色', 'No match')}
                      </div>
                    ) : (
                      searchMatches.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => focusAndCenterCharacter(c)}
                          className="w-full flex items-center gap-2 px-2 py-1 rounded-lg text-xs hover:bg-[var(--bg-hover)] cursor-pointer text-left"
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ background: c.color }}
                          />
                          <span className="font-medium truncate flex-1">{c.name}</span>
                          {c.faction && (
                            <span
                              className="text-[10px] truncate max-w-[78px]"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {c.faction}
                            </span>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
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
              onClick={() => onUpdateRelation(selectedRel.id, { directed: !selectedRel.directed })}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] cursor-pointer"
              style={{
                background: selectedRel.directed ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
                color: selectedRel.directed ? 'var(--accent-indigo)' : 'var(--text-muted)',
              }}
              title={tr('切换无箭头 / 单向箭头', 'Toggle undirected / directed arrow')}
            >
              <ArrowRight className="w-3 h-3" />
              <span>{selectedRel.directed ? tr('箭头', 'Directed') : tr('无箭头', 'Flat')}</span>
            </button>
            <button
              type="button"
              onClick={() => setStagesTarget({ kind: 'char', id: selectedRel.id })}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer"
              style={{
                background:
                  (selectedRel.stages?.length ?? 0) > 0
                    ? 'var(--accent-amber-soft)'
                    : 'var(--bg-subtle)',
                color:
                  (selectedRel.stages?.length ?? 0) > 0
                    ? 'var(--accent-amber)'
                    : 'var(--text-ink)',
              }}
              title={tr('设置按卷/情节演变的关系阶段', 'Edit evolution stages')}
            >
              <GitCommitHorizontal className="w-3 h-3" />
              <span>
                {(selectedRel.stages?.length ?? 0) > 0
                  ? tr(`演变 ${selectedRel.stages!.length}`, `Stages ${selectedRel.stages!.length}`)
                  : tr('演变', 'Stages')}
              </span>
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
              onClick={() =>
                onUpdateFactionRelation(selectedFactionRel.id, {
                  directed: !selectedFactionRel.directed,
                })
              }
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] cursor-pointer"
              style={{
                background: selectedFactionRel.directed
                  ? 'var(--accent-indigo-soft)'
                  : 'var(--bg-subtle)',
                color: selectedFactionRel.directed ? 'var(--accent-indigo)' : 'var(--text-muted)',
              }}
            >
              <ArrowRight className="w-3 h-3" />
              <span>{selectedFactionRel.directed ? tr('箭头', 'Directed') : tr('无箭头', 'Flat')}</span>
            </button>
            <button
              type="button"
              onClick={() => setStagesTarget({ kind: 'faction', id: selectedFactionRel.id })}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer"
              style={{
                background:
                  (selectedFactionRel.stages?.length ?? 0) > 0
                    ? 'var(--accent-amber-soft)'
                    : 'var(--bg-subtle)',
                color:
                  (selectedFactionRel.stages?.length ?? 0) > 0
                    ? 'var(--accent-amber)'
                    : 'var(--text-ink)',
              }}
            >
              <GitCommitHorizontal className="w-3 h-3" />
              <span>
                {(selectedFactionRel.stages?.length ?? 0) > 0
                  ? tr(`演变 ${selectedFactionRel.stages!.length}`, `Stages ${selectedFactionRel.stages!.length}`)
                  : tr('演变', 'Stages')}
              </span>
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
          {/* Layer 1: Faction Cluster Zones (or Compact Collapsed Hub Cards) */}
          {showFactions &&
            factionClusters.map((cluster) => {
              const dimmed =
                focusVis.active && !focusVis.highlightedFactionNames.has(cluster.name);
              const isFocused = focus.kind === 'faction' && focus.faction === cluster.name;
              const isCollapsed = collapsedFactions.has(cluster.name);

              return (
                <div
                  key={cluster.name}
                  data-faction-box="1"
                  className="absolute rounded-2xl transition-opacity duration-200 overflow-hidden"
                  style={{
                    left: cluster.x,
                    top: cluster.y,
                    width: cluster.width,
                    height: cluster.height,
                    background: isCollapsed ? 'var(--bg-elevated)' : `${cluster.color}0D`,
                    border: `${isFocused || isCollapsed ? 2 : 1.5}px ${isCollapsed ? 'solid' : 'dashed'} ${cluster.color}${isFocused ? 'CC' : isCollapsed ? '99' : '55'}`,
                    boxShadow: isCollapsed ? 'var(--shadow-card)' : undefined,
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
                    className={`pointer-events-auto flex items-center justify-between gap-2 px-2.5 py-1.5 cursor-move ${
                      isCollapsed ? '' : 'rounded-t-2xl'
                    }`}
                    style={{ background: `${cluster.color}14` }}
                    title={tr(
                      '拖拽标题栏整组移动该势力成员 · 单击聚焦此势力',
                      'Drag header to move group · Click to focus faction'
                    )}
                  >
                    <div className="flex items-center gap-1 min-w-0">
                      <button
                        type="button"
                        data-faction-action="1"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleCollapseFaction(cluster.name);
                        }}
                        className="p-0.5 rounded hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                        style={{ color: cluster.color }}
                        title={
                          isCollapsed
                            ? tr('展开此势力成员', 'Expand faction members')
                            : tr('折叠为紧凑枢纽卡', 'Collapse into hub card')
                        }
                      >
                        {isCollapsed ? (
                          <ChevronRight className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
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

                  {isCollapsed && (
                    <div className="px-3 py-2 flex items-center justify-between gap-2 text-[10.5px]">
                      <div className="flex items-center -space-x-1">
                        {cluster.characterIds.slice(0, 5).map((cid) => {
                          const mc = charMap.get(cid);
                          if (!mc) return null;
                          return (
                            <span
                              key={cid}
                              className="w-5 h-5 rounded-full flex items-center justify-center text-[9.5px] font-bold text-white border"
                              style={{
                                background: mc.color,
                                borderColor: 'var(--bg-elevated)',
                              }}
                              title={mc.name}
                            >
                              {mc.name.slice(0, 1)}
                            </span>
                          );
                        })}
                        {cluster.characterIds.length > 5 && (
                          <span
                            className="pl-2 text-[10px]"
                            style={{ color: 'var(--text-faint)' }}
                          >
                            +{cluster.characterIds.length - 5}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        data-faction-action="1"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleCollapseFaction(cluster.name);
                        }}
                        className="pointer-events-auto text-[10.5px] font-medium cursor-pointer hover:underline shrink-0"
                        style={{ color: cluster.color }}
                      >
                        {tr('展开', 'Expand')}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

          {/* Layer 2: SVG Edges (Faction lines + Character lines, without labels) */}
          <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible">
            {arrowColors.length > 0 && (
              <defs>
                {arrowColors.map((col) => (
                  <marker
                    key={col}
                    id={markerIdForColor(col)}
                    viewBox="0 0 10 10"
                    refX="8.5"
                    refY="5"
                    markerWidth="6.5"
                    markerHeight="6.5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill={col} />
                  </marker>
                ))}
              </defs>
            )}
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
                    markerEnd={rel.directed ? `url(#${markerIdForColor(lineColor)})` : undefined}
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
                    markerEnd={rel.directed ? `url(#${markerIdForColor(lineColor)})` : undefined}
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
          {culledCharacterNodes.map((ch) => {
            const isSelected = selectedCharId === ch.id;
            const isFocusCenter = focus.kind === 'character' && focus.characterId === ch.id;
            const meta = charMetaById.get(ch.id);
            const notYetAppeared = isSliced && meta && !meta.hasAppeared;
            const factionShiftedNow = Boolean(isSliced && meta?.factionChangedAtStep);
            const isDimmed =
              (focusVis.active && !focusVis.highlightedCharIds.has(ch.id)) || notYetAppeared;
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
                  opacity: isDimmed ? (notYetAppeared ? 0.38 : 0.22) : 1,
                  background: 'var(--bg-elevated)',
                  border: isConnectHover
                    ? '2.5px solid var(--accent-indigo)'
                    : isConnectSrc
                      ? '2px solid var(--accent-vermilion)'
                      : factionShiftedNow
                        ? '2px solid var(--accent-amber)'
                        : isFocusCenter || isSelected
                          ? `2px solid ${ch.color}`
                          : '1px solid var(--border-ink)',
                  boxShadow: isConnectHover
                    ? '0 0 0 5px var(--accent-indigo-soft)'
                    : factionShiftedNow
                      ? '0 0 0 4px var(--accent-amber-soft), var(--shadow-float)'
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
            {renderedCharEdges.map(
              ({ rel, stageCount, changedAtStep, lineColor, labelX, labelY, isSel, isHighlighted }) => {
                if (!rel.label) return null;
                const dimmed = focusVis.active && !isHighlighted;
                const text = stageCount > 0 ? `${rel.label} ⇄${stageCount}` : rel.label;
                const halfW = text.length * 6 + 12;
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
                      fill={changedAtStep ? 'var(--accent-amber-soft)' : 'var(--bg-elevated)'}
                      stroke={
                        changedAtStep
                          ? 'var(--accent-amber)'
                          : isSel
                            ? lineColor
                            : 'var(--border-ink)'
                      }
                      strokeWidth={changedAtStep || isSel ? 1.8 : 1}
                    />
                    <text
                      textAnchor="middle"
                      dy="4"
                      fontSize="11"
                      fill={changedAtStep ? 'var(--accent-amber)' : 'var(--text-ink)'}
                      fontWeight={changedAtStep ? '600' : '500'}
                    >
                      {text}
                    </text>
                  </g>
                );
              }
            )}

            {renderedFactionEdges.map(
              ({ rel, stageCount, changedAtStep, lineColor, labelX, labelY, isSel, isHighlighted }) => {
                if (!rel.label) return null;
                const dimmed = focusVis.active && !isHighlighted;
                const text = stageCount > 0 ? `⚔ ${rel.label} ⇄${stageCount}` : `⚔ ${rel.label}`;
                const halfW = Math.max(32, text.length * 6 + 10);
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
                      stroke={
                        changedAtStep
                          ? 'var(--accent-amber)'
                          : isSel
                            ? 'var(--text-ink)'
                            : 'var(--bg-elevated)'
                      }
                      strokeWidth={changedAtStep || isSel ? 2.2 : 1.5}
                    />
                    <text
                      textAnchor="middle"
                      dy="4"
                      fontSize="11"
                      fill="#FFFFFF"
                      fontWeight="600"
                    >
                      {text}
                    </text>
                  </g>
                );
              }
            )}
          </svg>
        </div>
      </div>

      {/* Relation Evolution Stages Modal */}
      {stagesTarget &&
        stagesTarget.kind === 'char' &&
        (() => {
          const targetRel = data.relations.find((r) => r.id === stagesTarget.id);
          if (!targetRel) return null;
          const title = `${charMap.get(targetRel.sourceId)?.name ?? '?'} ↔ ${
            charMap.get(targetRel.targetId)?.name ?? '?'
          }`;
          return (
            <RelationStagesPopover
              open
              title={title}
              relation={targetRel}
              data={data}
              onUpdate={(patch) => onUpdateRelation(targetRel.id, patch)}
              onClose={() => setStagesTarget(null)}
            />
          );
        })()}

      {stagesTarget &&
        stagesTarget.kind === 'faction' &&
        (() => {
          const targetRel = factionRelations.find((r) => r.id === stagesTarget.id);
          if (!targetRel) return null;
          return (
            <RelationStagesPopover
              open
              title={`${targetRel.sourceFaction} ↔ ${targetRel.targetFaction}`}
              relation={targetRel}
              data={data}
              onUpdate={(patch) => onUpdateFactionRelation(targetRel.id, patch)}
              onClose={() => setStagesTarget(null)}
            />
          );
        })()}
    </div>
  );
};
