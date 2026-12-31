import type { computeObstacleAwareEdgeGeometry } from '../../lib/characterGraphLayout';
import type {
  Character,
  CharacterRelation,
  FactionRelation,
  Point2D,
} from '../../types/novel';

export const GRAPH_WORLD_W = 2800;
export const GRAPH_WORLD_H = 2000;
export const GRAPH_MIN_ZOOM = 0.35;
export const GRAPH_MAX_ZOOM = 1.8;
export const COLLAPSED_FACTION_W = 228;
export const COLLAPSED_FACTION_H = 74;

export interface DragNodeState {
  id: string;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  x: number;
  y: number;
  moved: boolean;
}

export interface DragFactionState {
  name: string;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  moved: boolean;
  origPositions: Record<string, Point2D>;
}

export interface EffectiveCharacterMeta {
  ch: Character;
  factionChangedAtStep: boolean;
  hasAppeared: boolean;
}

type EdgeGeometry = ReturnType<typeof computeObstacleAwareEdgeGeometry>;

export type RenderedCharEdge = EdgeGeometry & {
  rel: CharacterRelation;
  stageCount: number;
  changedAtStep: boolean;
  lineColor: string;
  isSel: boolean;
  isHighlighted: boolean;
};

export type RenderedFactionEdge = EdgeGeometry & {
  rel: FactionRelation;
  stageCount: number;
  changedAtStep: boolean;
  lineColor: string;
  isSel: boolean;
  isHighlighted: boolean;
};

export type StagesTarget =
  | { kind: 'char'; id: string }
  | { kind: 'faction'; id: string };

export function markerIdForColor(color: string): string {
  return `ib-arrow-${color.replace(/[^a-zA-Z0-9]/g, '')}`;
}
