import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, FolderPlus, GitBranch, Link2, Maximize2, Plus, Wand2 } from 'lucide-react';
import { buildVariantGroupMap } from '../lib/textDiff';
import { suggestWhatIfBranchName } from '../lib/storyConstants';
import { useNovel } from '../store/NovelContext';
import {
  createPlotCardEntity,
  mutateAddPlotCard,
  mutateInsertBridgeCardOnEdge,
  mutateRadiatePlotCard,
} from '../store/novelMutations';
import { useI18n } from '../store/SettingsContext';
import type { PlotCard, PlotEdge, Point2D } from '../types/novel';
import { useContextMenu, useSceneContextMenu } from './ContextMenu';
import { CanvasBoardMode } from './canvas/CanvasBoardMode';
import { CanvasCardNode } from './canvas/CanvasCardNode';
import {
  CanvasConnectBanner,
  CanvasEdgeInspector,
  CanvasEdgeLabelsLayer,
  CanvasEdgesLayer,
} from './canvas/CanvasEdgesLayer';
import { CanvasFramesLayer } from './canvas/CanvasFramesLayer';
import {
  CANVAS_VIEWPORT_BUFFER,
  CARD_LAYOUT_H,
  CARD_W,
  computeAutoLayout,
  computeBridgeCardPosition,
  computeDynamicCanvasBounds,
  computeRadiatedCardPosition,
  computeRoutedEdges,
  computeVisibleWorldRect,
  getFrameMemberCards,
  isCardInWorldRect,
  type CardRect,
  type RadiateDirection,
} from './canvas/canvasGeometry';
import {
  CanvasFloatingDocks,
  CanvasHeaderBar,
  type CanvasSubMode,
} from './canvas/CanvasToolbar';
import { useCanvasInteraction } from './canvas/useCanvasInteraction';

const EMPTY_STRING_SET: ReadonlySet<string> = new Set();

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
  const [hiddenTrackIds, setHiddenTrackIds] = useState<Set<string>>(() => new Set());
  const [cardHeightMap, setCardHeightMap] = useState<Record<string, number>>({});
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 1280,
    height: 800,
  });

  const cardHeightsRef = useRef<Record<string, number>>({});
  const pendingHeightsRef = useRef<Record<string, number>>({});
  const heightFlushRafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (heightFlushRafRef.current !== null && typeof cancelAnimationFrame !== 'undefined') {
        cancelAnimationFrame(heightFlushRafRef.current);
      }
    };
  }, []);

  const handleCardHeightChange = useCallback((cardId: string, height: number) => {
    if (!Number.isFinite(height) || height <= 0) return;
    const rounded = Math.round(height);
    const prev = cardHeightsRef.current[cardId] ?? 0;
    if (Math.abs(rounded - prev) < 2) return;

    cardHeightsRef.current[cardId] = rounded;
    pendingHeightsRef.current[cardId] = rounded;

    if (heightFlushRafRef.current !== null) return;
    const flush = () => {
      heightFlushRafRef.current = null;
      const batch = pendingHeightsRef.current;
      pendingHeightsRef.current = {};
      if (Object.keys(batch).length === 0) return;
      setCardHeightMap((cur) => {
        let changed = false;
        for (const [id, h] of Object.entries(batch)) {
          if (Math.abs((cur[id] ?? 0) - h) >= 2) {
            changed = true;
            break;
          }
        }
        return changed ? { ...cur, ...batch } : cur;
      });
    };

    if (typeof requestAnimationFrame !== 'undefined') {
      heightFlushRafRef.current = requestAnimationFrame(flush);
    } else {
      flush();
    }
  }, []);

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

  const sortedActs = useMemo(
    () => [...(data?.acts ?? [])].sort((a, b) => a.order - b.order),
    [data?.acts]
  );

  const sortedTracks = useMemo(
    () => [...(data?.tracks ?? [])].sort((a, b) => a.order - b.order),
    [data?.tracks]
  );

  const handleToggleTrackDim = useCallback(
    (trackId: string, solo = false) => {
      setHiddenTrackIds((prev) => {
        if (solo) {
          const otherIds = sortedTracks
            .filter((t) => t.id !== trackId)
            .map((t) => t.id);
          const alreadySoloed =
            !prev.has(trackId) &&
            otherIds.length > 0 &&
            otherIds.every((id) => prev.has(id));
          if (alreadySoloed) {
            return new Set();
          }
          // Also dim unassigned scenes (trackId === '') when soloing a specific track
          return new Set([...otherIds, '']);
        }
        const next = new Set(prev);
        if (next.has(trackId)) {
          next.delete(trackId);
        } else {
          next.add(trackId);
        }
        return next;
      });
    },
    [sortedTracks]
  );

  const handleRestoreAllTracks = useCallback(() => {
    setHiddenTrackIds(new Set());
  }, []);

  const handleInspectPlot = useCallback(
    (cardId: string) => {
      setInspector({ kind: 'plot', id: cardId });
    },
    [setInspector]
  );

  const handleNavigateEntity = useCallback(
    (target: { kind: 'character' | 'world'; id: string }) => {
      setInspector(target);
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

  const spawnFromPortDropRef = useRef<(sourceId: string, dropWorldPt: Point2D) => void>(() => {});
  const handleSpawnFromPortDropStable = useCallback(
    (sourceId: string, dropWorldPt: Point2D) => {
      spawnFromPortDropRef.current(sourceId, dropWorldPt);
    },
    []
  );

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
    onSpawnFromPortDrop: handleSpawnFromPortDropStable,
  });

  const {
    startClickConnectFromCard,
    setSelectedCardId,
    setSelectedEdgeId,
    setSelectedFrameId,
  } = interaction;

  const handleSelectEdge = useCallback(
    (edgeId: string | null) => {
      setSelectedEdgeId(edgeId);
      if (edgeId !== null) {
        setSelectedCardId(null);
        setSelectedFrameId(null);
        setEditingCardId(null);
      }
    },
    [setSelectedCardId, setSelectedEdgeId, setSelectedFrameId]
  );

  const handleRadiateCard = useCallback(
    (sourceCard: PlotCard, direction: RadiateDirection) => {
      const currentData = repo?.data;
      if (!currentData) return;
      const position = computeRadiatedCardPosition(
        sourceCard,
        direction,
        currentData.plotCards,
        cardHeightMap
      );
      const title =
        direction === 'before'
          ? tr('前因情节', 'Cause')
          : direction === 'branch'
            ? tr('分叉情节', 'Branch')
            : tr('后续情节', 'Consequence');

      let createdId: string | null = null;
      updateNovel((d) => {
        const res = mutateRadiatePlotCard(d, sourceCard.id, {
          direction,
          position,
          title,
          edgeColor: newEdgeColor,
        });
        createdId = res.card?.id ?? null;
        return res.data;
      });
      if (createdId) {
        setSelectedCardId(createdId);
        setSelectedEdgeId(null);
        setSelectedFrameId(null);
        setEditingCardId(createdId);
      }
    },
    [
      cardHeightMap,
      newEdgeColor,
      repo?.data,
      setSelectedCardId,
      setSelectedEdgeId,
      setSelectedFrameId,
      tr,
      updateNovel,
    ]
  );

  spawnFromPortDropRef.current = (sourceId: string, dropWorldPt: Point2D) => {
    const direction: RadiateDirection = newEdgeDashed ? 'branch' : 'after';
    const position = {
      x: Math.max(24, Math.round(dropWorldPt.x - CARD_W / 2)),
      y: Math.max(24, Math.round(dropWorldPt.y - 64)),
    };
    const title =
      direction === 'branch' ? tr('分叉情节', 'Branch') : tr('后续情节', 'Consequence');
    let createdId: string | null = null;
    updateNovel((d) => {
      const res = mutateRadiatePlotCard(d, sourceId, {
        direction,
        position,
        title,
        edgeColor: newEdgeColor,
      });
      createdId = res.card?.id ?? null;
      return res.data;
    });
    if (createdId) {
      setSelectedCardId(createdId);
      setSelectedEdgeId(null);
      setSelectedFrameId(null);
      setEditingCardId(createdId);
    }
  };

  const handleCreateFreeCardAtWorld = useCallback(
    (worldX: number, worldY: number) => {
      const currentData = repo?.data;
      if (!currentData) return;
      const card = createPlotCardEntity(currentData, {
        actId: '',
        trackId: '',
        title: tr('新情节', 'New plot point'),
        status: 'idea',
        position: {
          x: Math.max(24, Math.round(worldX - CARD_W / 2)),
          y: Math.max(24, Math.round(worldY - 64)),
        },
      });
      updateNovel((d) => mutateAddPlotCard(d, card));
      setSelectedCardId(card.id);
      setSelectedEdgeId(null);
      setSelectedFrameId(null);
      setEditingCardId(card.id);
    },
    [repo?.data, setSelectedCardId, setSelectedEdgeId, setSelectedFrameId, tr, updateNovel]
  );

  const handleInsertBridgeOnEdge = useCallback(
    (edgeId: string) => {
      const currentData = repo?.data;
      if (!currentData) return;
      const edge = currentData.plotEdges.find((e) => e.id === edgeId);
      if (!edge) return;
      const src = currentData.plotCards.find((c) => c.id === edge.sourceId);
      const dst = currentData.plotCards.find((c) => c.id === edge.targetId);
      if (!src || !dst) return;
      const position = computeBridgeCardPosition(src, dst, currentData.plotCards, cardHeightMap);
      let createdId: string | null = null;
      updateNovel((d) => {
        const res = mutateInsertBridgeCardOnEdge(d, edgeId, {
          position,
          title: tr('过渡情节', 'Bridge plot point'),
        });
        createdId = res.card?.id ?? null;
        return res.data;
      });
      if (createdId) {
        setSelectedEdgeId(null);
        setSelectedCardId(createdId);
        setSelectedFrameId(null);
        setEditingCardId(createdId);
      }
    },
    [
      cardHeightMap,
      repo?.data,
      setSelectedCardId,
      setSelectedEdgeId,
      setSelectedFrameId,
      tr,
      updateNovel,
    ]
  );

  const handleCommitInlineTitle = useCallback(
    (cardId: string, rawTitle: string, nextAction: 'none' | 'after' = 'none') => {
      const trimmed = rawTitle.trim();
      const existing = cardMap.get(cardId);
      if (trimmed && existing && trimmed !== existing.title) {
        updatePlotCard(cardId, { title: trimmed });
      }
      setEditingCardId(null);
      if (nextAction === 'after' && existing) {
        handleRadiateCard(
          trimmed ? { ...existing, title: trimmed } : existing,
          'after'
        );
      }
    },
    [cardMap, handleRadiateCard, updatePlotCard]
  );

  const handleCancelInlineTitle = useCallback(() => {
    setEditingCardId(null);
  }, []);

  // Keyboard shortcuts: Tab -> radiate consequence, Shift+Tab -> radiate cause
  useEffect(() => {
    if (subMode !== 'canvas') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (editingCardId || inspector) return;
      const selectedId = interaction.selectedCardId;
      if (!selectedId) return;
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable)
      ) {
        return;
      }
      const card = cardMap.get(selectedId);
      if (!card) return;
      e.preventDefault();
      handleRadiateCard(card, e.shiftKey ? 'before' : 'after');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cardMap, editingCardId, handleRadiateCard, inspector, interaction.selectedCardId, subMode]);

  const handleCardContextMenu = useCallback(
    (e: React.MouseEvent, card: PlotCard) => {
      openSceneMenu(e, card, [
        {
          label: tr('长出前因节点 (Shift+Tab)', 'Add preceding cause (Shift+Tab)'),
          icon: <ArrowLeft className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />,
          onClick: () => handleRadiateCard(card, 'before'),
        },
        {
          label: tr('长出后续节点 (Tab)', 'Add consequence (Tab)'),
          icon: <ArrowRight className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
          onClick: () => handleRadiateCard(card, 'after'),
        },
        {
          label: tr('拉出分叉节点', 'Branch out alternate node'),
          icon: <GitBranch className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />,
          onClick: () => handleRadiateCard(card, 'branch'),
        },
        { type: 'divider' },
        {
          label: tr('从此卡片开始连线…', 'Connect from this card…'),
          icon: <Link2 className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
          onClick: () => startClickConnectFromCard(card.id),
        },
      ]);
    },
    [handleRadiateCard, openSceneMenu, startClickConnectFromCard, tr]
  );

  const handleForkWhatIf = useCallback(
    (card: PlotCard) => {
      openWhatIfModal(card.title, suggestWhatIfBranchName(card.title, locale));
    },
    [locale, openWhatIfModal]
  );

  // Observe canvas viewport dimensions for viewport culling
  const hasData = Boolean(data);
  useEffect(() => {
    if (!hasData || subMode !== 'canvas') return;
    const el = interaction.canvasRef.current;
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
      if (cr) {
        updateSize(cr.width, cr.height);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasData, interaction.canvasRef, subMode]);

  // Unified dimmed cards set (character focus + dimmed timeline tracks)
  const dimmedCardIds = useMemo<ReadonlySet<string>>(() => {
    const cards = data?.plotCards ?? [];
    const hasCharFilter = filterCharId !== 'all';
    const hasTrackDim = hiddenTrackIds.size > 0;
    if ((!hasCharFilter && !hasTrackDim) || cards.length === 0) {
      return EMPTY_STRING_SET;
    }
    const next = new Set<string>();
    for (const card of cards) {
      const dimmedByChar = hasCharFilter && !card.characterIds.includes(filterCharId);
      const dimmedByTrack = hasTrackDim && hiddenTrackIds.has(card.trackId);
      if (dimmedByChar || dimmedByTrack) {
        next.add(card.id);
      }
    }
    return next.size > 0 ? next : EMPTY_STRING_SET;
  }, [data?.plotCards, filterCharId, hiddenTrackIds]);

  // Dim grouping frames whose enclosed cards are non-empty and all dimmed
  const dimmedFrameIds = useMemo<ReadonlySet<string>>(() => {
    const frames = data?.canvasFrames ?? [];
    const cards = data?.plotCards ?? [];
    if (frames.length === 0 || cards.length === 0 || dimmedCardIds.size === 0) {
      return EMPTY_STRING_SET;
    }
    const next = new Set<string>();
    for (const frame of frames) {
      const members = getFrameMemberCards(frame, cards, cardHeightMap);
      if (members.length > 0 && members.every((m) => dimmedCardIds.has(m.id))) {
        next.add(frame.id);
      }
    }
    return next.size > 0 ? next : EMPTY_STRING_SET;
  }, [cardHeightMap, data?.canvasFrames, data?.plotCards, dimmedCardIds]);

  // Dynamic world dimensions expanded beyond all cards/frames + 800px padding
  const worldBounds = useMemo(
    () =>
      computeDynamicCanvasBounds(
        data?.plotCards ?? [],
        data?.canvasFrames ?? [],
        undefined,
        cardHeightMap
      ),
    [cardHeightMap, data?.canvasFrames, data?.plotCards]
  );

  // Visible world rectangle expanded by 420px buffer on all sides
  const visibleWorldRect = useMemo(
    () =>
      computeVisibleWorldRect(
        interaction.pan,
        interaction.zoom,
        viewportSize.width,
        viewportSize.height,
        CANVAS_VIEWPORT_BUFFER
      ),
    [interaction.pan, interaction.zoom, viewportSize.height, viewportSize.width]
  );

  // Always keep interactive/selected cards mounted regardless of viewport bounds
  const draggingCardId = interaction.draggingCard?.id ?? null;
  const draggingFrameMoveMembers =
    interaction.draggingFrame?.mode === 'move'
      ? interaction.draggingFrame.memberOrigPositions
      : null;
  const inspectedPlotId = inspector?.kind === 'plot' ? inspector.id : null;

  const pinnedCardIds = useMemo(() => {
    const pinned = new Set<string>();
    if (draggingCardId) pinned.add(draggingCardId);
    if (draggingFrameMoveMembers) {
      for (const m of draggingFrameMoveMembers) {
        pinned.add(m.id);
      }
    }
    if (interaction.connectSourceId) pinned.add(interaction.connectSourceId);
    if (interaction.hoverTargetCardId) pinned.add(interaction.hoverTargetCardId);
    if (interaction.selectedCardId) pinned.add(interaction.selectedCardId);
    if (editingCardId) pinned.add(editingCardId);
    if (inspectedPlotId) pinned.add(inspectedPlotId);
    return pinned;
  }, [
    draggingCardId,
    draggingFrameMoveMembers,
    editingCardId,
    inspectedPlotId,
    interaction.connectSourceId,
    interaction.hoverTargetCardId,
    interaction.selectedCardId,
  ]);

  const visibleCards = useMemo(() => {
    const cards = data?.plotCards ?? [];
    if (cards.length === 0) return cards;
    return cards.filter(
      (card) =>
        pinnedCardIds.has(card.id) ||
        isCardInWorldRect(card.position, visibleWorldRect, cardHeightMap[card.id] ?? CARD_LAYOUT_H)
    );
  }, [cardHeightMap, data?.plotCards, pinnedCardIds, visibleWorldRect]);

  const prevVisibleEdgesRef = useRef<PlotEdge[]>([]);
  const visibleEdges = useMemo(() => {
    const edges = data?.plotEdges ?? [];
    const next = edges.filter((edge) => {
      const src = cardMap.get(edge.sourceId);
      const dst = cardMap.get(edge.targetId);
      if (!src || !dst) return false;
      if (
        edge.id === interaction.selectedEdgeId ||
        pinnedCardIds.has(edge.sourceId) ||
        pinnedCardIds.has(edge.targetId)
      ) {
        return true;
      }
      return (
        isCardInWorldRect(src.position, visibleWorldRect, cardHeightMap[src.id] ?? CARD_LAYOUT_H) ||
        isCardInWorldRect(dst.position, visibleWorldRect, cardHeightMap[dst.id] ?? CARD_LAYOUT_H)
      );
    });
    const prev = prevVisibleEdgesRef.current;
    if (prev.length === next.length && next.every((e, i) => e === prev[i])) {
      return prev;
    }
    prevVisibleEdgesRef.current = next;
    return next;
  }, [
    cardHeightMap,
    cardMap,
    data?.plotEdges,
    interaction.selectedEdgeId,
    pinnedCardIds,
    visibleWorldRect,
  ]);

  const dragRenderKey = interaction.draggingCard
    ? `c:${interaction.draggingCard.id}:${interaction.draggingCard.dx},${interaction.draggingCard.dy}`
    : interaction.draggingFrame && interaction.draggingFrame.mode === 'move'
      ? `f:${interaction.draggingFrame.id}:${interaction.draggingFrame.dx},${interaction.draggingFrame.dy}`
      : null;

  // Compute routed Bezier curves + obstacle-avoiding label boxes once for both SVG & label layers
  const routedEdges = useMemo(() => {
    void dragRenderKey;
    const cards = data?.plotCards ?? [];
    if (visibleEdges.length === 0 || cards.length === 0) return [];
    const rectMap = new Map<string, CardRect>();
    const allObstacles: CardRect[] = [];
    for (const card of cards) {
      const pos = interaction.getEffectiveCardPos(card);
      const rect: CardRect = {
        id: card.id,
        x: pos.x,
        y: pos.y,
        width: CARD_W,
        height: cardHeightMap[card.id] ?? CARD_LAYOUT_H,
      };
      rectMap.set(card.id, rect);
      allObstacles.push(rect);
    }
    return computeRoutedEdges(visibleEdges, rectMap, allObstacles);
  }, [
    cardHeightMap,
    data?.plotCards,
    dragRenderKey,
    interaction.getEffectiveCardPos,
    visibleEdges,
  ]);

  const handleAddSceneInAct = useCallback(
    (actId: string) => {
      addPlotCard({ actId });
    },
    [addPlotCard]
  );

  if (!data) return null;

  const selectedEdge = data.plotEdges.find((e) => e.id === interaction.selectedEdgeId) ?? null;
  const isAnyDragging = Boolean(interaction.draggingCard || interaction.draggingFrame);
  const isConnecting = interaction.connectSourceId !== null || interaction.isDragConnecting;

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
      {/* Docked top toolbar for Canvas / Board mode switcher, character filter & track dimming */}
      <CanvasHeaderBar
        embedded={embedded}
        subMode={subMode}
        colLabel={colLabel}
        rowLabel={rowLabel}
        characters={data.characters}
        tracks={sortedTracks}
        filterCharId={filterCharId}
        hiddenTrackIds={hiddenTrackIds}
        onFilterCharChange={setFilterCharId}
        onToggleTrackDim={handleToggleTrackDim}
        onRestoreAllTracks={handleRestoreAllTracks}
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
          onDoubleClick={(e) => {
            if (interaction.connectSourceId) return;
            const isBg =
              e.target === e.currentTarget || (e.target as HTMLElement).dataset.canvasBg === '1';
            if (!isBg) return;
            const pt = interaction.clientToWorld(e.clientX, e.clientY);
            handleCreateFreeCardAtWorld(pt.x, pt.y);
          }}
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
              onInsertBridge={handleInsertBridgeOnEdge}
              onDelete={(edgeId) => {
                deletePlotEdge(edgeId);
                interaction.setSelectedEdgeId(null);
              }}
            />
          )}

          {/* Transformed world layer */}
          <div
            data-canvas-bg="1"
            className="absolute inset-0 origin-top-left z-0"
            style={{
              transform: `translate3d(${interaction.pan.x}px, ${interaction.pan.y}px, 0) scale(${interaction.zoom})`,
              willChange: 'transform',
              width: worldBounds.width,
              height: worldBounds.height,
            }}
          >
            {/* Group Frames Layer */}
            <CanvasFramesLayer
              frames={data.canvasFrames ?? []}
              selectedFrameId={interaction.selectedFrameId}
              draggingFrame={interaction.draggingFrame}
              dimmedFrameIds={dimmedFrameIds}
              onSelectFrame={interaction.handleSelectFrame}
              onUpdateFrame={updateCanvasFrame}
              onDeleteFrame={deleteCanvasFrame}
              onFrameMovePointerDown={interaction.handleFrameMovePointerDown}
              onFrameResizePointerDown={interaction.handleFrameResizePointerDown}
            />

            {/* SVG Edges Layer (beneath cards so lines never obscure card bodies) */}
            <CanvasEdgesLayer
              routedEdges={routedEdges}
              dimmedCardIds={dimmedCardIds}
              selectedEdgeId={interaction.selectedEdgeId}
              onSelectEdge={handleSelectEdge}
              onDeleteEdge={deletePlotEdge}
              onInsertBridge={handleInsertBridgeOnEdge}
              connectSourceId={interaction.connectSourceId}
              activeConnectStart={interaction.activeConnectStart}
              cursorWorld={interaction.cursorWorld}
              newEdgeColor={newEdgeColor}
              worldWidth={worldBounds.width}
              worldHeight={worldBounds.height}
            />

            {/* Draggable Scene Cards (Viewport-culled & React.memo) */}
            {visibleCards.map((card) => {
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
                  data={data}
                  effX={effPos.x}
                  effY={effPos.y}
                  measuredHeight={cardHeightMap[card.id]}
                  trackColor={track?.color ?? '#2B4C7E'}
                  actLabel={
                    act ? act.name.split('·')[0].trim() : tr('待安排', 'Unassigned')
                  }
                  isUnassignedAct={!act}
                  isSelected={
                    interaction.selectedCardId === card.id ||
                    (inspector?.kind === 'plot' && inspector.id === card.id)
                  }
                  isEditingTitle={editingCardId === card.id}
                  isDragging={interaction.draggingCard?.id === card.id}
                  isPanning={interaction.isPanning}
                  isConnecting={isConnecting}
                  isAnyDragging={isAnyDragging}
                  isConnectSrc={interaction.connectSourceId === card.id}
                  isConnectTargetHover={
                    interaction.connectSourceId !== null &&
                    interaction.connectSourceId !== card.id &&
                    interaction.hoverTargetCardId === card.id
                  }
                  isDimmed={dimmedCardIds.has(card.id)}
                  connectModeActive={interaction.connectSourceId !== null}
                  variantCount={variantCount}
                  charMap={charMap}
                  onHeightChange={handleCardHeightChange}
                  onOpenScene={handleInspectPlot}
                  onNavigateEntity={handleNavigateEntity}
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
                  onCommitInlineTitle={handleCommitInlineTitle}
                  onCancelInlineTitle={handleCancelInlineTitle}
                  onRadiate={handleRadiateCard}
                />
              );
            })}

            {/* Upper Floating Edge Labels Layer (rendered above cards so labels are never clipped) */}
            <CanvasEdgeLabelsLayer
              routedEdges={routedEdges}
              dimmedCardIds={dimmedCardIds}
              selectedEdgeId={interaction.selectedEdgeId}
              onSelectEdge={handleSelectEdge}
              onDeleteEdge={deletePlotEdge}
              onInsertBridge={handleInsertBridgeOnEdge}
            />
          </div>
        </div>
      ) : (
        <CanvasBoardMode
          data={data}
          sortedActs={sortedActs}
          plotCards={data.plotCards}
          trackMap={trackMap}
          colLabel={colLabel}
          selectedPlotId={inspector?.kind === 'plot' ? inspector.id : null}
          onAddSceneInAct={handleAddSceneInAct}
          onSelectScene={handleInspectPlot}
          onNavigateEntity={handleNavigateEntity}
        />
      )}
    </div>
  );
};
