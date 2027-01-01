import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Flag,
  FolderPlus,
  GitBranch,
  Layers,
  Link2,
  Maximize2,
  Plus,
  Wand2,
} from 'lucide-react';
import {
  getPlotBreadcrumb,
  getPlotTreeIndex,
  isPlotCardEffectivelyCompleted,
} from '../lib/plotTree';
import { analyzeForeshadowing } from '../lib/storyAnalytics';
import { buildVariantGroupMap } from '../lib/textDiff';
import {
  FORESHADOWING_KIND_MAP,
  getForeshadowingKindLabel,
  suggestWhatIfBranchName,
} from '../lib/storyConstants';
import { useNovelCore, useWorkbenchUI } from '../store/NovelContext';
import {
  createPlotCardEntity,
  mutateAddChildPlotCard,
  mutateAddPlotCard,
  mutateInsertBridgeCardOnEdge,
  mutateRadiatePlotCard,
} from '../store/novelMutations';
import { useI18n } from '../store/SettingsContext';
import type { ForeshadowingKind, PlotCard, PlotEdge, Point2D } from '../types/novel';
import { useContextMenu, useSceneContextMenu } from './ContextMenu';
import { CanvasCardNode } from './canvas/CanvasCardNode';
import { CanvasForeshadowingPopover } from './canvas/CanvasForeshadowingPopover';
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
} from './canvas/CanvasToolbar';
import { useCanvasInteraction } from './canvas/useCanvasInteraction';

const EMPTY_STRING_SET: ReadonlySet<string> = new Set();

export type CompletedDisplayMode = 'show' | 'dim' | 'hide';

export interface PlotCanvasViewProps {
  embedded?: boolean;
  filterCharId?: string;
  onFilterCharChange?: (charId: string) => void;
  hiddenTrackIds?: ReadonlySet<string>;
  onToggleTrackDim?: (trackId: string, solo?: boolean) => void;
  onRestoreAllTracks?: () => void;
  highlightForeId?: string;
  onHighlightForeChange?: (foreId: string) => void;
  activeParentId?: string | null;
  onActiveParentChange?: (parentId: string | null) => void;
  filterActId?: string;
  completedMode?: CompletedDisplayMode;
}

export const PlotCanvasView: React.FC<PlotCanvasViewProps> = ({
  embedded = false,
  filterCharId: controlledFilterCharId,
  onFilterCharChange: controlledOnFilterCharChange,
  hiddenTrackIds: controlledHiddenTrackIds,
  onToggleTrackDim: controlledOnToggleTrackDim,
  onRestoreAllTracks: controlledOnRestoreAllTracks,
  highlightForeId: controlledHighlightForeId,
  onHighlightForeChange: _controlledOnHighlightForeChange,
  activeParentId: controlledActiveParentId,
  onActiveParentChange: controlledOnActiveParentChange,
  filterActId = 'all',
  completedMode = 'show',
}) => {
  const { locale, tr } = useI18n();
  const {
    repo,
    addPlotCard,
    updatePlotCard,
    addPlotEdge,
    updatePlotEdge,
    deletePlotEdge,
    addCanvasFrame,
    updateCanvasFrame,
    deleteCanvasFrame,
    addForeshadowing,
    addForeshadowingMilestone,
    deleteForeshadowingMilestone,
    updateNovel,
  } = useNovelCore();
  const {
    inspector,
    setInspector,
    focusViewItem,
    openWhatIfModal,
    openVariantCompare,
    notify,
  } = useWorkbenchUI();

  const { openContextMenu } = useContextMenu();
  const openSceneMenu = useSceneContextMenu();

  const [newEdgeColor, setNewEdgeColor] = useState('#2B4C7E');
  const [newEdgeDashed, setNewEdgeDashed] = useState(false);
  const [internalFilterCharId, setInternalFilterCharId] = useState<string>('all');
  const [internalHiddenTrackIds, setInternalHiddenTrackIds] = useState<Set<string>>(() => new Set());
  const [internalHighlightForeId] = useState<string>('');
  const [internalParentId, setInternalParentId] = useState<string | null>(null);
  const [foreAttachCardId, setForeAttachCardId] = useState<string | null>(null);

  const filterCharId = controlledFilterCharId ?? internalFilterCharId;
  const setFilterCharId = controlledOnFilterCharChange ?? setInternalFilterCharId;
  const hiddenTrackIds = controlledHiddenTrackIds ?? internalHiddenTrackIds;
  const highlightForeId = controlledHighlightForeId ?? internalHighlightForeId;
  const rawActiveParentId =
    controlledActiveParentId !== undefined ? controlledActiveParentId : internalParentId;
  const setActiveParentId = controlledOnActiveParentChange ?? setInternalParentId;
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
      if (heightFlushRafRef.current !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(heightFlushRafRef.current);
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

    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      heightFlushRafRef.current = window.requestAnimationFrame(flush);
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

  const sortedTracks = useMemo(
    () => [...(data?.tracks ?? [])].sort((a, b) => a.order - b.order),
    [data?.tracks]
  );

  const handleToggleTrackDim = useCallback(
    (trackId: string, solo = false) => {
      if (controlledOnToggleTrackDim) {
        controlledOnToggleTrackDim(trackId, solo);
        return;
      }
      setInternalHiddenTrackIds((prev) => {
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
    [controlledOnToggleTrackDim, sortedTracks]
  );

  const handleRestoreAllTracks = useCallback(() => {
    if (controlledOnRestoreAllTracks) {
      controlledOnRestoreAllTracks();
      return;
    }
    setInternalHiddenTrackIds(new Set());
  }, [controlledOnRestoreAllTracks]);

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

  const treeIndex = useMemo(() => (data ? getPlotTreeIndex(data) : null), [data]);
  const effectiveParentId =
    rawActiveParentId && cardMap.has(rawActiveParentId) ? rawActiveParentId : null;
  const breadcrumb = useMemo(
    () => (data && effectiveParentId ? getPlotBreadcrumb(data, effectiveParentId) : []),
    [data, effectiveParentId]
  );
  const activeParentCard = effectiveParentId ? (cardMap.get(effectiveParentId) ?? null) : null;

  // Scope cards to current hierarchy level & completed hide filter
  const levelCards = useMemo(() => {
    if (!data) return [];
    return data.plotCards.filter((c) => {
      if ((c.parentId ?? null) !== effectiveParentId) return false;
      if (completedMode === 'hide' && isPlotCardEffectivelyCompleted(data, c.id)) return false;
      return true;
    });
  }, [completedMode, data, effectiveParentId]);

  const levelCardIdSet = useMemo(
    () => new Set(levelCards.map((c) => c.id)),
    [levelCards]
  );

  const handleDrillDown = useCallback(
    (card: PlotCard) => {
      setActiveParentId(card.id);
      setEditingCardId(null);
      setForeAttachCardId(null);
    },
    [setActiveParentId]
  );

  const handleAddChildHere = useCallback(() => {
    if (!effectiveParentId) return;
    let createdId: string | null = null;
    updateNovel((d) => {
      const res = mutateAddChildPlotCard(d, effectiveParentId, {
        title: tr('新子情节', 'New sub-plot'),
      });
      createdId = res.card?.id ?? null;
      return res.data;
    });
    if (createdId) {
      setEditingCardId(createdId);
    }
  }, [effectiveParentId, tr, updateNovel]);

  const interaction = useCanvasInteraction({
    plotCards: levelCards,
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
      const parent = effectiveParentId
        ? currentData.plotCards.find((c) => c.id === effectiveParentId) ?? null
        : null;
      const card = createPlotCardEntity(currentData, {
        actId: parent ? parent.actId : '',
        trackId: parent ? parent.trackId : '',
        ...(parent?.isOffscreen ? { isOffscreen: true } : {}),
        ...(parent ? { parentId: parent.id } : {}),
        title: parent ? tr('新子情节', 'New sub-plot') : tr('新情节', 'New plot point'),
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
    [effectiveParentId, repo?.data, setSelectedCardId, setSelectedEdgeId, setSelectedFrameId, tr, updateNovel]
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
  }, [cardMap, editingCardId, handleRadiateCard, inspector, interaction.selectedCardId]);

  const handleOpenForeAttach = useCallback((card: PlotCard) => {
    setForeAttachCardId(card.id);
  }, []);

  const handleCardContextMenu = useCallback(
    (e: React.MouseEvent, card: PlotCard) => {
      openSceneMenu(e, card, [
        {
          label: tr('进入拆细（子画布）', 'Drill into sub-canvas'),
          icon: <Layers className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
          onClick: () => handleDrillDown(card),
        },
        {
          label: tr('挂伏笔…', 'Attach foreshadowing…'),
          icon: <Flag className="w-3.5 h-3.5" style={{ color: 'var(--accent-vermilion)' }} />,
          onClick: () => handleOpenForeAttach(card),
        },
        { type: 'divider' },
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
    [handleDrillDown, handleOpenForeAttach, handleRadiateCard, openSceneMenu, startClickConnectFromCard, tr]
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
    if (!hasData) return;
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
  }, [hasData, interaction.canvasRef]);

  // Active foreshadowing highlight chain data
  const activeForeHighlight = useMemo(() => {
    if (!data || !highlightForeId) return null;
    const thread = (data.foreshadowings ?? []).find((t) => t.id === highlightForeId);
    if (!thread) return null;
    const health = analyzeForeshadowing(thread, data);
    const steps = health.sortedMilestones
      .filter((item): item is typeof item & { scene: PlotCard } => Boolean(item.scene))
      .map((item, idx) => ({
        order: idx + 1,
        kind: item.milestone.kind,
        note: item.milestone.note,
        cardId: item.scene.id,
        color: FORESHADOWING_KIND_MAP[item.milestone.kind].color,
      }));
    const memberSet = new Set(steps.map((s) => s.cardId));
    const badgesByCard = new Map<
      string,
      Array<{ kind: ForeshadowingKind; order: number; color: string }>
    >();
    for (const st of steps) {
      const list = badgesByCard.get(st.cardId);
      const badge = { kind: st.kind, order: st.order, color: st.color };
      if (list) list.push(badge);
      else badgesByCard.set(st.cardId, [badge]);
    }
    return { thread, steps, memberSet, badgesByCard };
  }, [data, highlightForeId]);

  // Unified dimmed cards set (character focus + track dim + act filter + completed dim + foreshadowing highlight)
  const dimmedCardIds = useMemo<ReadonlySet<string>>(() => {
    if (!data || levelCards.length === 0) return EMPTY_STRING_SET;
    const hasCharFilter = filterCharId !== 'all';
    const hasTrackDim = hiddenTrackIds.size > 0;
    const hasActFilter = filterActId !== 'all';
    const hasCompletedDim = completedMode === 'dim';
    const hasForeFilter = Boolean(activeForeHighlight);
    if (!hasCharFilter && !hasTrackDim && !hasActFilter && !hasCompletedDim && !hasForeFilter) {
      return EMPTY_STRING_SET;
    }
    const next = new Set<string>();
    for (const card of levelCards) {
      const dimmedByChar = hasCharFilter && !card.characterIds.includes(filterCharId);
      const dimmedByTrack = hasTrackDim && hiddenTrackIds.has(card.trackId);
      const dimmedByAct = hasActFilter && card.actId !== filterActId;
      const dimmedByDone = hasCompletedDim && isPlotCardEffectivelyCompleted(data, card.id);
      const dimmedByFore =
        hasForeFilter && !activeForeHighlight!.memberSet.has(card.id);
      if (dimmedByChar || dimmedByTrack || dimmedByAct || dimmedByDone || dimmedByFore) {
        next.add(card.id);
      }
    }
    return next.size > 0 ? next : EMPTY_STRING_SET;
  }, [
    activeForeHighlight,
    completedMode,
    data,
    filterActId,
    filterCharId,
    hiddenTrackIds,
    levelCards,
  ]);

  // Show frames only on root level
  const levelFrames = useMemo(
    () => (effectiveParentId === null ? (data?.canvasFrames ?? []) : []),
    [data?.canvasFrames, effectiveParentId]
  );

  // Dim grouping frames whose enclosed cards are non-empty and all dimmed
  const dimmedFrameIds = useMemo<ReadonlySet<string>>(() => {
    if (levelFrames.length === 0 || levelCards.length === 0 || dimmedCardIds.size === 0) {
      return EMPTY_STRING_SET;
    }
    const next = new Set<string>();
    for (const frame of levelFrames) {
      const members = getFrameMemberCards(frame, levelCards, cardHeightMap);
      if (members.length > 0 && members.every((m) => dimmedCardIds.has(m.id))) {
        next.add(frame.id);
      }
    }
    return next.size > 0 ? next : EMPTY_STRING_SET;
  }, [cardHeightMap, dimmedCardIds, levelCards, levelFrames]);

  // Dynamic world dimensions expanded beyond current level cards/frames
  const worldBounds = useMemo(
    () =>
      computeDynamicCanvasBounds(
        levelCards,
        levelFrames,
        undefined,
        cardHeightMap
      ),
    [cardHeightMap, levelCards, levelFrames]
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
    if (foreAttachCardId) pinned.add(foreAttachCardId);
    if (activeForeHighlight) {
      for (const id of activeForeHighlight.memberSet) pinned.add(id);
    }
    if (editingCardId) pinned.add(editingCardId);
    if (inspectedPlotId) pinned.add(inspectedPlotId);
    return pinned;
  }, [
    activeForeHighlight,
    draggingCardId,
    draggingFrameMoveMembers,
    editingCardId,
    foreAttachCardId,
    inspectedPlotId,
    interaction.connectSourceId,
    interaction.hoverTargetCardId,
    interaction.selectedCardId,
  ]);

  const visibleCards = useMemo(() => {
    if (levelCards.length === 0) return levelCards;
    return levelCards.filter(
      (card) =>
        pinnedCardIds.has(card.id) ||
        isCardInWorldRect(card.position, visibleWorldRect, cardHeightMap[card.id] ?? CARD_LAYOUT_H)
    );
  }, [cardHeightMap, levelCards, pinnedCardIds, visibleWorldRect]);

  const prevVisibleEdgesRef = useRef<PlotEdge[]>([]);
  const visibleEdges = useMemo(() => {
    const edges = data?.plotEdges ?? [];
    const next = edges.filter((edge) => {
      if (!levelCardIdSet.has(edge.sourceId) || !levelCardIdSet.has(edge.targetId)) {
        return false;
      }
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
    levelCardIdSet,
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
    if (visibleEdges.length === 0 || levelCards.length === 0) return [];
    const rectMap = new Map<string, CardRect>();
    const visibleObstacles: CardRect[] = [];
    for (const card of visibleCards) {
      const pos = interaction.getEffectiveCardPos(card);
      const rect: CardRect = {
        id: card.id,
        x: pos.x,
        y: pos.y,
        width: CARD_W,
        height: cardHeightMap[card.id] ?? CARD_LAYOUT_H,
      };
      rectMap.set(card.id, rect);
      visibleObstacles.push(rect);
    }
    for (const edge of visibleEdges) {
      if (!rectMap.has(edge.sourceId)) {
        const src = cardMap.get(edge.sourceId);
        if (src) {
          const pos = interaction.getEffectiveCardPos(src);
          rectMap.set(src.id, {
            id: src.id,
            x: pos.x,
            y: pos.y,
            width: CARD_W,
            height: cardHeightMap[src.id] ?? CARD_LAYOUT_H,
          });
        }
      }
      if (!rectMap.has(edge.targetId)) {
        const dst = cardMap.get(edge.targetId);
        if (dst) {
          const pos = interaction.getEffectiveCardPos(dst);
          rectMap.set(dst.id, {
            id: dst.id,
            x: pos.x,
            y: pos.y,
            width: CARD_W,
            height: cardHeightMap[dst.id] ?? CARD_LAYOUT_H,
          });
        }
      }
    }
    const fastRouteMode = Boolean(dragRenderKey) || visibleEdges.length > 250;
    return computeRoutedEdges(visibleEdges, rectMap, visibleObstacles, {
      fastMode: fastRouteMode,
    });
  }, [
    cardHeightMap,
    cardMap,
    dragRenderKey,
    interaction.getEffectiveCardPos,
    levelCards.length,
    visibleCards,
    visibleEdges,
  ]);

  // True Fit-to-View centering current level's cards (and root frames)
  const handleFitView = useCallback(() => {
    if (levelCards.length === 0 && levelFrames.length === 0) {
      interaction.setPan({ x: 32, y: 28 });
      interaction.setZoom(0.9);
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const c of levelCards) {
      const h = cardHeightMap[c.id] ?? CARD_LAYOUT_H;
      minX = Math.min(minX, c.position.x);
      minY = Math.min(minY, c.position.y);
      maxX = Math.max(maxX, c.position.x + CARD_W);
      maxY = Math.max(maxY, c.position.y + h);
    }
    for (const f of levelFrames) {
      minX = Math.min(minX, f.x);
      minY = Math.min(minY, f.y);
      maxX = Math.max(maxX, f.x + f.width);
      maxY = Math.max(maxY, f.y + f.height);
    }
    const bw = Math.max(240, maxX - minX);
    const bh = Math.max(160, maxY - minY);
    const vw = Math.max(360, viewportSize.width);
    const vh = Math.max(260, viewportSize.height);
    const nextZoom = Math.max(
      0.45,
      Math.min(1.0, Number(Math.min((vw - 96) / bw, (vh - 120) / bh).toFixed(2)))
    );
    const cx = minX + bw / 2;
    const cy = minY + bh / 2;
    interaction.setZoom(nextZoom);
    interaction.setPan({
      x: Math.round(vw / 2 - cx * nextZoom),
      y: Math.round(vh / 2 - cy * nextZoom),
    });
  }, [cardHeightMap, interaction.setPan, interaction.setZoom, levelCards, levelFrames, viewportSize.height, viewportSize.width]);

  const prevLevelRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (prevLevelRef.current === effectiveParentId) return;
    const isInitial = prevLevelRef.current === undefined;
    prevLevelRef.current = effectiveParentId;
    if (!isInitial) {
      handleFitView();
    }
  }, [effectiveParentId, handleFitView]);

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

  const handleAttachForeshadowingOnCard = useCallback(
    (
      cardId: string,
      params: {
        threadId: string;
        newThreadTitle: string;
        kind: ForeshadowingKind;
        note: string;
      }
    ) => {
      let targetThreadId = params.threadId;
      if (!targetThreadId && params.newThreadTitle) {
        const created = addForeshadowing({ title: params.newThreadTitle });
        if (created) targetThreadId = created.id;
      }
      if (!targetThreadId) return;
      addForeshadowingMilestone(targetThreadId, cardId, params.kind, params.note);
      notify(tr('已挂入伏笔节点', 'Foreshadowing milestone attached'), 'success');
    },
    [addForeshadowing, addForeshadowingMilestone, notify, tr]
  );

  const foreAttachCard = foreAttachCardId ? (cardMap.get(foreAttachCardId) ?? null) : null;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Standalone top toolbar (hidden when embedded in ScenesHubView single-row header) */}
      {!embedded && (
        <CanvasHeaderBar
          embedded={false}
          rowLabel={rowLabel}
          characters={data.characters}
          tracks={sortedTracks}
          filterCharId={filterCharId}
          hiddenTrackIds={hiddenTrackIds}
          onFilterCharChange={setFilterCharId}
          onToggleTrackDim={handleToggleTrackDim}
          onRestoreAllTracks={handleRestoreAllTracks}
        />
      )}

      {/* Breadcrumb Bar when drilled inside a parent plot */}
      {effectiveParentId && activeParentCard && (
        <div
          className="h-9 px-4 border-b flex items-center justify-between gap-2 shrink-0 text-xs"
          style={{
            borderColor: 'var(--border-ink)',
            background: 'var(--bg-canvas)',
          }}
        >
          <div className="flex items-center gap-1 min-w-0 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveParentId(null)}
              className="px-1.5 py-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
              style={{ color: 'var(--text-muted)' }}
            >
              {tr('全部剧情', 'All plots')}
            </button>
            {breadcrumb.map((bc, idx) => {
              const isLast = idx === breadcrumb.length - 1;
              return (
                <React.Fragment key={bc.id}>
                  <ChevronRight className="w-3 h-3 shrink-0" style={{ color: 'var(--text-faint)' }} />
                  {isLast ? (
                    <span
                      className="font-serif-editorial font-semibold truncate max-w-[200px]"
                      style={{ color: 'var(--text-ink)' }}
                    >
                      {bc.title}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveParentId(bc.id)}
                      className="px-1.5 py-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer truncate max-w-[140px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {bc.title}
                    </button>
                  )}
                </React.Fragment>
              );
            })}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                setActiveParentId(
                  breadcrumb.length >= 2 ? breadcrumb[breadcrumb.length - 2].id : null
                )
              }
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md cursor-pointer hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-muted)' }}
            >
              <ArrowLeft className="w-3 h-3" />
              <span>{tr('上一层', 'Up')}</span>
            </button>
            <button
              type="button"
              onClick={() => setInspector({ kind: 'plot', id: activeParentCard.id })}
              className="px-2 py-0.5 rounded-md cursor-pointer hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-ink)', border: '1px solid var(--border-ink)' }}
            >
              {tr('工作台', 'Workbench')}
            </button>
            <button
              type="button"
              onClick={handleAddChildHere}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-white cursor-pointer hover:opacity-95"
              style={{ background: 'var(--accent-indigo)' }}
            >
              <Plus className="w-3 h-3" />
              <span>{tr('子情节', 'Sub-plot')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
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
                  label: tr('在此处新建自由情节', 'New free plot here'),
                  icon: <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
                  onClick: () =>
                    addPlotCard({
                      actId: '',
                      trackId: '',
                      title: tr('新情节', 'New plot'),
                      position: { x: Math.max(20, worldX - 130), y: Math.max(20, worldY - 60) },
                    }),
                },
                {
                  label: tr('在此处新建情节', 'New plot here'),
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
                  label: tr('自动排布所有情节', 'Auto layout all plots'),
                  icon: <Wand2 className="w-3.5 h-3.5" />,
                  onClick: handleAutoLayout,
                },
                {
                  label: tr('适配全部情节 (Fit)', 'Fit plots to view'),
                  icon: <Maximize2 className="w-3.5 h-3.5" />,
                  onClick: handleFitView,
                },
              ],
              tr('剧情画布', 'Plot canvas')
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
            onAddFrame={() => {
              const existing = data.canvasFrames ?? [];
              const maxRight = existing.reduce((acc, f) => Math.max(acc, f.x + f.width), 0);
              const created = addCanvasFrame({
                x:
                  existing.length > 0
                    ? maxRight + 40
                    : Math.round((-interaction.pan.x + 80) / interaction.zoom),
                y: Math.round((-interaction.pan.y + 60) / interaction.zoom),
              });
              if (created) {
                interaction.setSelectedFrameId(created.id);
                notify(
                  tr(
                    '已添加分组框：拖标题栏可带着框内情节一起移动',
                    'Frame added: drag its header to move enclosed plots together'
                  ),
                  'info'
                );
              }
            }}
            newEdgeColor={newEdgeColor}
            onNewEdgeColorChange={setNewEdgeColor}
            newEdgeDashed={newEdgeDashed}
            onToggleNewEdgeDashed={() => setNewEdgeDashed((v) => !v)}
            onAutoLayout={handleAutoLayout}
            zoom={interaction.zoom}
            onZoomOut={interaction.zoomOut}
            onZoomIn={interaction.zoomIn}
            onResetView={handleFitView}
          />

          {/* Empty Sub-Canvas Hint */}
          {effectiveParentId && activeParentCard && levelCards.length === 0 && (
            <div
              data-canvas-dock="1"
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute inset-0 flex items-center justify-center pointer-events-none z-10 p-6"
            >
              <div
                className="pointer-events-auto rounded-2xl border p-5 text-center space-y-2.5 max-w-sm shadow-sm"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border-ink)',
                }}
              >
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {tr(
                    `「${activeParentCard.title}」暂无子情节，双击空白处或点击下方按钮拆出第一个子情节。`,
                    `"${activeParentCard.title}" has no sub-plots yet. Double-click blank canvas or click below to create one.`
                  )}
                </p>
                <button
                  type="button"
                  onClick={handleAddChildHere}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer hover:opacity-95"
                  style={{ background: 'var(--accent-indigo)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{tr('拆出第一个子情节', 'Add first sub-plot')}</span>
                </button>
              </div>
            </div>
          )}

          {/* Direct Canvas Foreshadowing Attach Popover */}
          {foreAttachCard && (
            <CanvasForeshadowingPopover
              card={foreAttachCard}
              threads={data.foreshadowings ?? []}
              onClose={() => setForeAttachCardId(null)}
              onAttach={(params) => handleAttachForeshadowingOnCard(foreAttachCard.id, params)}
              onDeleteMilestone={deleteForeshadowingMilestone}
              onJumpToThread={(threadId) => {
                setForeAttachCardId(null);
                focusViewItem('foreshadowing', threadId);
                setInspector(null);
              }}
            />
          )}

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
            {/* Group Frames Layer (root level only) */}
            {effectiveParentId === null && (
              <CanvasFramesLayer
                frames={levelFrames}
                selectedFrameId={interaction.selectedFrameId}
                draggingFrame={interaction.draggingFrame}
                dimmedFrameIds={dimmedFrameIds}
                onSelectFrame={interaction.handleSelectFrame}
                onUpdateFrame={updateCanvasFrame}
                onDeleteFrame={deleteCanvasFrame}
                onFrameMovePointerDown={interaction.handleFrameMovePointerDown}
                onFrameResizePointerDown={interaction.handleFrameResizePointerDown}
              />
            )}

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
                  foreBadges={activeForeHighlight?.badgesByCard.get(card.id)}
                  onOpenForeAttach={handleOpenForeAttach}
                  childProgress={treeIndex?.progressById.get(card.id)}
                  onDrillDown={handleDrillDown}
                />
              );
            })}

            {/* Foreshadowing Highlight Chain Overlay */}
            {activeForeHighlight && activeForeHighlight.steps.length >= 2 && (
              <svg
                className="absolute inset-0 pointer-events-none z-20 overflow-visible"
                width={worldBounds.width}
                height={worldBounds.height}
              >
                {activeForeHighlight.steps.slice(0, -1).map((step, i) => {
                  const next = activeForeHighlight.steps[i + 1];
                  if (step.cardId === next.cardId) return null;
                  const srcCard = cardMap.get(step.cardId);
                  const dstCard = cardMap.get(next.cardId);
                  if (!srcCard || !dstCard) return null;
                  const p1 = interaction.getEffectiveCardPos(srcCard);
                  const p2 = interaction.getEffectiveCardPos(dstCard);
                  const h1 = cardHeightMap[srcCard.id] ?? CARD_LAYOUT_H;
                  const h2 = cardHeightMap[dstCard.id] ?? CARD_LAYOUT_H;
                  const x1 = p1.x + CARD_W / 2;
                  const y1 = p1.y + h1 / 2;
                  const x2 = p2.x + CARD_W / 2;
                  const y2 = p2.y + h2 / 2;
                  const dx = (x2 - x1) * 0.45;
                  const midX = (x1 + x2) / 2;
                  const midY = (y1 + y2) / 2 - 18;
                  const pathD = `M ${x1} ${y1} C ${x1 + dx} ${midY}, ${x2 - dx} ${midY}, ${x2} ${y2}`;
                  const label = `${step.order} ${getForeshadowingKindLabel(step.kind, locale)} → ${next.order} ${getForeshadowingKindLabel(next.kind, locale)}`;
                  return (
                    <g key={`fore-link-${step.order}-${next.order}`}>
                      <path
                        d={pathD}
                        fill="none"
                        stroke={activeForeHighlight.thread.color}
                        strokeWidth={2.5}
                        strokeDasharray="6 4"
                        strokeLinecap="round"
                        opacity={0.9}
                      />
                      <g transform={`translate(${midX}, ${midY - 6})`}>
                        <rect
                          x={-54}
                          y={-10}
                          width={108}
                          height={20}
                          rx={10}
                          fill={activeForeHighlight.thread.color}
                        />
                        <text
                          x={0}
                          y={4}
                          textAnchor="middle"
                          fill="#ffffff"
                          fontSize={10.5}
                          fontWeight={600}
                        >
                          {label}
                        </text>
                      </g>
                    </g>
                  );
                })}
              </svg>
            )}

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
    </div>
  );
};
