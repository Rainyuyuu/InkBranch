import { useMemo } from 'react';
import {
  CHAR_NODE_H,
  CHAR_NODE_W,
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
import type { StoryTimelineSnapshot } from '../../lib/storyTimelineSnapshot';
import type {
  Character,
  FactionRelation,
  NovelData,
  Point2D,
} from '../../types/novel';
import {
  COLLAPSED_FACTION_H,
  COLLAPSED_FACTION_W,
  type DragFactionState,
  type DragNodeState,
  type EffectiveCharacterMeta,
  type RenderedCharEdge,
  type RenderedFactionEdge,
} from './characterGraphShared';

export interface UseCharacterGraphProjectionParams {
  data: NovelData;
  factionRelations: FactionRelation[];
  timelineSnapshot?: StoryTimelineSnapshot | null;
  showFactions: boolean;
  collapsedFactions: Set<string>;
  hideIsolated: boolean;
  focus: CharacterGraphFocus;
  graphZoom: number;
  graphPan: Point2D;
  viewportSize: { width: number; height: number };
  nodeSizes: Record<string, NodeSize>;
  selectedCharId: string | null;
  selectedRelId: string | null;
  selectedFactionRelId: string | null;
  dragNode: DragNodeState | null;
  dragFaction: DragFactionState | null;
  connectSourceId: string | null;
  hoverTargetCharId: string | null;
}

export function useCharacterGraphProjection({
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
}: UseCharacterGraphProjectionParams) {
  const getNodeSize = (chId: string): NodeSize =>
    nodeSizes[chId] ?? { width: CHAR_NODE_W, height: CHAR_NODE_H };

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

  // Dynamic timeline projection for characters & relations
  const isSliced = Boolean(timelineSnapshot && !timelineSnapshot.isLatest);

  const effectiveCharactersMeta = useMemo<EffectiveCharacterMeta[]>(() => {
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
    // Intentionally omits helper function identities; geometry inputs are tracked explicitly.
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
    // Intentionally omits helper function identities; cluster layout inputs are tracked explicitly.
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

    const charEdges: RenderedCharEdge[] = edgeCandidates
      .map(({ rel, stageCount, changedAtStep }): RenderedCharEdge | null => {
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
      .filter((item): item is RenderedCharEdge => Boolean(item));

    const factionEdges: RenderedFactionEdge[] = !showFactions
      ? []
      : effectiveFactionRelationsMeta
          .map(({ rel, stageCount, changedAtStep }): RenderedFactionEdge | null => {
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
          .filter((item): item is RenderedFactionEdge => Boolean(item));

    return { charEdges, factionEdges };
    // Intentionally omits helper function identities; edge geometry inputs are tracked explicitly.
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

  return {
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
    renderedCharEdges: renderedEdgesBundle.charEdges,
    renderedFactionEdges: renderedEdgesBundle.factionEdges,
    arrowColors,
  };
}
