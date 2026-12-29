import type {
  CanvasFrame,
  PlotCard,
  Point2D,
  TimelineAct,
  TimelineTrack,
} from '../../types/novel';

export const CARD_W = 264;
export const CARD_H = 148;
/** Actual visual height budget for cards with title, 2-line summary, badges and character chips */
export const CARD_LAYOUT_H = 184;
export const CANVAS_WORLD_W = 3200;
export const CANVAS_WORLD_H = 2000;
export const CANVAS_WORLD_PADDING = 800;
export const CANVAS_VIEWPORT_BUFFER = 420;
export const DEFAULT_CANVAS_ZOOM = 0.82;
export const DEFAULT_CANVAS_PAN: Point2D = { x: 24, y: 24 };
export const CANVAS_MIN_ZOOM = 0.45;
export const CANVAS_MAX_ZOOM = 1.6;

export interface CanvasWorldBounds {
  width: number;
  height: number;
}

export interface WorldRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * Dynamically computes the world dimensions from all cards and grouping frames
 * with generous trailing padding, using CANVAS_WORLD_W x CANVAS_WORLD_H as minimums.
 */
export function computeDynamicCanvasBounds(
  cards: readonly PlotCard[],
  frames: readonly CanvasFrame[] = [],
  padding = CANVAS_WORLD_PADDING
): CanvasWorldBounds {
  let maxRight = 0;
  let maxBottom = 0;

  for (const card of cards) {
    const x = card.position?.x;
    const y = card.position?.y;
    if (Number.isFinite(x)) {
      const right = x + CARD_W;
      if (right > maxRight) maxRight = right;
    }
    if (Number.isFinite(y)) {
      const bottom = y + CARD_LAYOUT_H;
      if (bottom > maxBottom) maxBottom = bottom;
    }
  }

  for (const frame of frames) {
    if (Number.isFinite(frame.x) && Number.isFinite(frame.width)) {
      const right = frame.x + frame.width;
      if (right > maxRight) maxRight = right;
    }
    if (Number.isFinite(frame.y) && Number.isFinite(frame.height)) {
      const bottom = frame.y + frame.height;
      if (bottom > maxBottom) maxBottom = bottom;
    }
  }

  return {
    width: Math.max(CANVAS_WORLD_W, Math.ceil(maxRight + padding)),
    height: Math.max(CANVAS_WORLD_H, Math.ceil(maxBottom + padding)),
  };
}

/**
 * Computes the visible world-space bounding rectangle for the current viewport,
 * expanded outward on all four sides by `buffer` world pixels.
 */
export function computeVisibleWorldRect(
  pan: Point2D,
  zoom: number,
  viewportWidth: number,
  viewportHeight: number,
  buffer = CANVAS_VIEWPORT_BUFFER
): WorldRect {
  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const safeW = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 1280;
  const safeH = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 800;

  return {
    minX: -pan.x / safeZoom - buffer,
    minY: -pan.y / safeZoom - buffer,
    maxX: (safeW - pan.x) / safeZoom + buffer,
    maxY: (safeH - pan.y) / safeZoom + buffer,
  };
}

export function isCardInWorldRect(pos: Point2D, rect: WorldRect): boolean {
  return (
    pos.x + CARD_W >= rect.minX &&
    pos.x <= rect.maxX &&
    pos.y + CARD_LAYOUT_H >= rect.minY &&
    pos.y <= rect.maxY
  );
}

export interface SmartBezierResult {
  pathD: string;
  midX: number;
  midY: number;
}

export function computeSmartBezier(src: Point2D, dst: Point2D): SmartBezierResult {
  const sCx = src.x + CARD_W / 2;
  const sCy = src.y + CARD_H / 2;
  const dCx = dst.x + CARD_W / 2;
  const dCy = dst.y + CARD_H / 2;

  const dx = dCx - sCx;
  const dy = dCy - sCy;

  let x1: number;
  let y1: number;
  let x2: number;
  let y2: number;
  let c1x: number;
  let c1y: number;
  let c2x: number;
  let c2y: number;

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

const LAYOUT_ORIGIN_X = 90;
const LAYOUT_ORIGIN_Y = 96;
const LAYOUT_COL_STEP_X = 376;
const LAYOUT_STACK_GAP_Y = 32;
const LAYOUT_ROW_GAP_Y = 56;
const FRAME_PAD_X = 24;
const FRAME_PAD_TOP = 52;
const FRAME_PAD_BOTTOM = 24;

/**
 * Computes tidy, non-overlapping grid coordinates for every scene card based on act (column)
 * and track (row) ordering. Unassigned cards are placed neatly in a dedicated row below the matrix.
 */
export function computeAutoLayoutPositions(
  acts: TimelineAct[],
  tracks: TimelineTrack[],
  plotCards: PlotCard[]
): Map<string, Point2D> {
  const sortedActs = [...acts].sort((a, b) => a.order - b.order);
  const sortedTracks = [...tracks].sort((a, b) => a.order - b.order);
  const actIdx = new Map(sortedActs.map((a, i) => [a.id, i]));
  const trackIdx = new Map(sortedTracks.map((t, i) => [t.id, i]));

  const cells = new Map<string, PlotCard[]>();
  const unassignedCards: PlotCard[] = [];

  for (const card of plotCards) {
    const ai = actIdx.get(card.actId);
    const ti = trackIdx.get(card.trackId);
    if (ai === undefined || ti === undefined) {
      unassignedCards.push(card);
      continue;
    }
    const key = `${ai}-${ti}`;
    const list = cells.get(key);
    if (list) list.push(card);
    else cells.set(key, [card]);
  }

  // Sort cards within each cell by their explicit order so layout is deterministic
  for (const list of cells.values()) {
    list.sort((a, b) => a.order - b.order);
  }

  // Compute dynamic per-row vertical top offsets so multi-card cells never collide with the next row
  const rowMaxStack: number[] = Array.from({ length: Math.max(1, sortedTracks.length) }, () => 1);
  for (const [key, list] of cells.entries()) {
    const ti = Number(key.split('-')[1]);
    if (list.length > (rowMaxStack[ti] ?? 1)) {
      rowMaxStack[ti] = list.length;
    }
  }

  const rowTopY: number[] = [];
  let cursorY = LAYOUT_ORIGIN_Y;
  for (let ti = 0; ti < rowMaxStack.length; ti += 1) {
    rowTopY.push(cursorY);
    const stackCount = rowMaxStack[ti];
    const rowHeight = stackCount * CARD_LAYOUT_H + (stackCount - 1) * LAYOUT_STACK_GAP_Y;
    cursorY += rowHeight + LAYOUT_ROW_GAP_Y;
  }

  const positions = new Map<string, Point2D>();
  for (const [key, list] of cells.entries()) {
    const [aiStr, tiStr] = key.split('-');
    const ai = Number(aiStr);
    const ti = Number(tiStr);
    const baseX = LAYOUT_ORIGIN_X + ai * LAYOUT_COL_STEP_X;
    const baseY = rowTopY[ti] ?? LAYOUT_ORIGIN_Y;
    list.forEach((card, seq) => {
      positions.set(card.id, {
        x: baseX,
        y: baseY + seq * (CARD_LAYOUT_H + LAYOUT_STACK_GAP_Y),
      });
    });
  }

  // Place unassigned scenes cleanly below the matrix
  if (unassignedCards.length > 0) {
    const colsPerRow = Math.max(3, sortedActs.length || 4);
    const startY = cursorY + 24;
    unassignedCards.forEach((card, idx) => {
      const col = idx % colsPerRow;
      const row = Math.floor(idx / colsPerRow);
      positions.set(card.id, {
        x: LAYOUT_ORIGIN_X + col * LAYOUT_COL_STEP_X,
        y: startY + row * (CARD_LAYOUT_H + LAYOUT_STACK_GAP_Y),
      });
    });
  }

  return positions;
}

function computeRectOverlapArea(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number
): number {
  const ox = Math.max(0, Math.min(ax + aw, bx + bw) - Math.max(ax, bx));
  const oy = Math.max(0, Math.min(ay + ah, by + bh) - Math.max(ay, by));
  return ox * oy;
}

export interface AutoLayoutResult {
  positions: Map<string, Point2D>;
  frames: CanvasFrame[];
}

/**
 * Computes auto-layout positions for all cards AND automatically refits existing grouping frames
 * around their member cards so frames never end up misaligned or overlapping card titles.
 */
export function computeAutoLayout(
  acts: TimelineAct[],
  tracks: TimelineTrack[],
  plotCards: PlotCard[],
  canvasFrames: CanvasFrame[]
): AutoLayoutResult {
  // Capture each card's best-matching existing frame BEFORE moving cards
  const membersByFrame = new Map<string, string[]>();
  for (const f of canvasFrames) {
    membersByFrame.set(f.id, []);
  }

  for (const card of plotCards) {
    let bestFrameId: string | null = null;
    let bestArea = 0;
    for (const f of canvasFrames) {
      const area = computeRectOverlapArea(
        card.position.x,
        card.position.y,
        CARD_W,
        CARD_LAYOUT_H,
        f.x,
        f.y,
        f.width,
        f.height
      );
      if (area > bestArea) {
        bestArea = area;
        bestFrameId = f.id;
      }
    }
    if (bestFrameId) {
      membersByFrame.get(bestFrameId)?.push(card.id);
    }
  }

  const positions = computeAutoLayoutPositions(acts, tracks, plotCards);

  const frames: CanvasFrame[] = canvasFrames.map((frame) => {
    const memberIds = membersByFrame.get(frame.id) ?? [];
    if (memberIds.length === 0) return frame;

    let minX = Infinity;
    let minY = Infinity;
    let maxRight = -Infinity;
    let maxBottom = -Infinity;

    for (const cid of memberIds) {
      const pos = positions.get(cid);
      if (!pos) continue;
      if (pos.x < minX) minX = pos.x;
      if (pos.y < minY) minY = pos.y;
      if (pos.x + CARD_W > maxRight) maxRight = pos.x + CARD_W;
      if (pos.y + CARD_LAYOUT_H > maxBottom) maxBottom = pos.y + CARD_LAYOUT_H;
    }

    if (!Number.isFinite(minX) || !Number.isFinite(minY)) return frame;

    const nextX = Math.max(16, minX - FRAME_PAD_X);
    const nextY = Math.max(16, minY - FRAME_PAD_TOP);
    return {
      ...frame,
      x: nextX,
      y: nextY,
      width: Math.max(240, maxRight - nextX + FRAME_PAD_X),
      height: Math.max(180, maxBottom - nextY + FRAME_PAD_BOTTOM),
    };
  });

  return { positions, frames };
}

/**
 * Finds all scene cards whose center lies inside the given frame.
 */
export function getFrameMemberCards(
  frame: CanvasFrame,
  plotCards: PlotCard[]
): { id: string; x: number; y: number }[] {
  return plotCards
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
}
