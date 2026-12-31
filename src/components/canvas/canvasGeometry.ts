import type {
  CanvasFrame,
  PlotCard,
  PlotEdge,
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

export const LAYOUT_ORIGIN_X = 90;
export const LAYOUT_ORIGIN_Y = 96;
/** Column pitch = 456px -> 192px net horizontal gap between 264px cards */
export const LAYOUT_COL_STEP_X = 456;
export const LAYOUT_STACK_GAP_Y = 56;
export const LAYOUT_ROW_GAP_Y = 96;
const FRAME_PAD_X = 24;
const FRAME_PAD_TOP = 52;
const FRAME_PAD_BOTTOM = 24;

export const EDGE_LABEL_HEIGHT = 24;
export const EDGE_LABEL_MIN_W = 48;
export const EDGE_LABEL_MAX_W = 204;
export const EDGE_LABEL_PADDING_X = 28;
export const EDGE_LABEL_CARD_MARGIN = 10;
export const EDGE_LABEL_PEER_MARGIN = 6;
export const EDGE_OBSTACLE_CLEARANCE = 34;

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

export type PortSide = 'left' | 'right' | 'top' | 'bottom';

export interface CardRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CubicBezierPoints {
  p0: Point2D;
  p1: Point2D;
  p2: Point2D;
  p3: Point2D;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Lightweight uniform-grid spatial index for fast AABB queries on cards and labels.
 */
export class RectSpatialIndex<T extends BoundingBox> {
  private readonly cellSize: number;
  private readonly cells = new Map<string, T[]>();
  private readonly stamps = new Map<T, number>();
  private queryStamp = 0;

  constructor(cellSize = 360) {
    this.cellSize = Math.max(64, cellSize);
  }

  insert(item: T): void {
    const minCx = Math.floor(item.x / this.cellSize);
    const maxCx = Math.floor((item.x + item.width) / this.cellSize);
    const minCy = Math.floor(item.y / this.cellSize);
    const maxCy = Math.floor((item.y + item.height) / this.cellSize);
    for (let cx = minCx; cx <= maxCx; cx += 1) {
      for (let cy = minCy; cy <= maxCy; cy += 1) {
        const key = `${cx},${cy}`;
        let bucket = this.cells.get(key);
        if (!bucket) {
          bucket = [];
          this.cells.set(key, bucket);
        }
        bucket.push(item);
      }
    }
  }

  query(minX: number, minY: number, maxX: number, maxY: number, out: T[] = []): T[] {
    out.length = 0;
    const minCx = Math.floor(minX / this.cellSize);
    const maxCx = Math.floor(maxX / this.cellSize);
    const minCy = Math.floor(minY / this.cellSize);
    const maxCy = Math.floor(maxY / this.cellSize);
    this.queryStamp += 1;
    const stamp = this.queryStamp;

    for (let cx = minCx; cx <= maxCx; cx += 1) {
      for (let cy = minCy; cy <= maxCy; cy += 1) {
        const bucket = this.cells.get(`${cx},${cy}`);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i += 1) {
          const item = bucket[i];
          if (this.stamps.get(item) === stamp) continue;
          this.stamps.set(item, stamp);
          if (
            item.x <= maxX &&
            item.x + item.width >= minX &&
            item.y <= maxY &&
            item.y + item.height >= minY
          ) {
            out.push(item);
          }
        }
      }
    }
    return out;
  }
}

export interface SmartBezierOptions {
  srcWidth?: number;
  srcHeight?: number;
  tgtWidth?: number;
  tgtHeight?: number;
  srcSideOffset?: number;
  tgtSideOffset?: number;
  bidirectionalOffset?: number;
  /** Canonical unit normal vector for reciprocal edge separation */
  normalVector?: Point2D;
  obstacles?: readonly CardRect[];
  obstacleIndex?: RectSpatialIndex<CardRect>;
  fastMode?: boolean;
  sourceId?: string;
  targetId?: string;
  forcedSides?: { srcSide: PortSide; tgtSide: PortSide };
}

export interface SmartBezierResult {
  pathD: string;
  midX: number;
  midY: number;
  bezier: CubicBezierPoints;
  srcSide: PortSide;
  tgtSide: PortSide;
  detoured: boolean;
}

export interface LabelBox {
  x: number;
  y: number;
  cx: number;
  cy: number;
  width: number;
  height: number;
}

export interface RoutedEdgeLayout {
  edge: PlotEdge;
  bezier: SmartBezierResult;
  labelBox: LabelBox | null;
}

/**
 * Dynamically computes the world dimensions from all cards and grouping frames
 * with generous trailing padding, using CANVAS_WORLD_W x CANVAS_WORLD_H as minimums.
 */
export function computeDynamicCanvasBounds(
  cards: readonly PlotCard[],
  frames: readonly CanvasFrame[] = [],
  padding = CANVAS_WORLD_PADDING,
  cardHeightMap?: Readonly<Record<string, number>>
): CanvasWorldBounds {
  let maxRight = 0;
  let maxBottom = 0;

  for (const card of cards) {
    const x = card.position?.x;
    const y = card.position?.y;
    const cardH = cardHeightMap?.[card.id] ?? CARD_LAYOUT_H;
    if (Number.isFinite(x)) {
      const right = x + CARD_W;
      if (right > maxRight) maxRight = right;
    }
    if (Number.isFinite(y)) {
      const bottom = y + cardH;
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

export function isCardInWorldRect(
  pos: Point2D,
  rect: WorldRect,
  cardHeight = CARD_LAYOUT_H
): boolean {
  return (
    pos.x + CARD_W >= rect.minX &&
    pos.x <= rect.maxX &&
    pos.y + cardHeight >= rect.minY &&
    pos.y <= rect.maxY
  );
}

/** Evaluates a cubic Bezier curve at parameter t in [0, 1]. */
export function evaluateCubicBezier(bezier: CubicBezierPoints, t: number): Point2D {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  const a = mt2 * mt;
  const b = 3 * mt2 * t;
  const c = 3 * mt * t2;
  const d = t2 * t;
  return {
    x: a * bezier.p0.x + b * bezier.p1.x + c * bezier.p2.x + d * bezier.p3.x,
    y: a * bezier.p0.y + b * bezier.p1.y + c * bezier.p2.y + d * bezier.p3.y,
  };
}

/** Evaluates the first derivative (tangent vector) of a cubic Bezier at t in [0, 1]. */
export function evaluateCubicBezierTangent(bezier: CubicBezierPoints, t: number): Point2D {
  const mt = 1 - t;
  const a = 3 * mt * mt;
  const b = 6 * mt * t;
  const c = 3 * t * t;
  return {
    x:
      a * (bezier.p1.x - bezier.p0.x) +
      b * (bezier.p2.x - bezier.p1.x) +
      c * (bezier.p3.x - bezier.p2.x),
    y:
      a * (bezier.p1.y - bezier.p0.y) +
      b * (bezier.p2.y - bezier.p1.y) +
      c * (bezier.p3.y - bezier.p2.y),
  };
}

/** Samples interior points along a cubic Bezier curve. */
export function sampleCubicBezier(
  bezier: CubicBezierPoints,
  steps = 28,
  tStart = 0.04,
  tEnd = 0.96
): Point2D[] {
  const pts: Point2D[] = [];
  const count = Math.max(2, steps);
  for (let i = 0; i <= count; i += 1) {
    const t = tStart + ((tEnd - tStart) * i) / count;
    pts.push(evaluateCubicBezier(bezier, t));
  }
  return pts;
}

/** Chooses the natural port sides between two cards based on their center delta. */
export function determinePortSides(
  srcPos: Point2D,
  dstPos: Point2D,
  srcWidth = CARD_W,
  srcHeight = CARD_LAYOUT_H,
  tgtWidth = CARD_W,
  tgtHeight = CARD_LAYOUT_H
): { srcSide: PortSide; tgtSide: PortSide } {
  const sCx = srcPos.x + srcWidth / 2;
  const sCy = srcPos.y + srcHeight / 2;
  const dCx = dstPos.x + tgtWidth / 2;
  const dCy = dstPos.y + tgtHeight / 2;
  const dx = dCx - sCx;
  const dy = dCy - sCy;

  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { srcSide: 'right', tgtSide: 'left' }
      : { srcSide: 'left', tgtSide: 'right' };
  }
  return dy >= 0
    ? { srcSide: 'bottom', tgtSide: 'top' }
    : { srcSide: 'top', tgtSide: 'bottom' };
}

function getPortPoint(
  pos: Point2D,
  width: number,
  height: number,
  side: PortSide,
  offset: number
): Point2D {
  switch (side) {
    case 'right':
      return { x: pos.x + width, y: pos.y + height / 2 + offset };
    case 'left':
      return { x: pos.x, y: pos.y + height / 2 + offset };
    case 'bottom':
      return { x: pos.x + width / 2 + offset, y: pos.y + height };
    case 'top':
      return { x: pos.x + width / 2 + offset, y: pos.y };
  }
}

/** Liang-Barsky line segment vs axis-aligned padded rectangle intersection test. */
function segmentIntersectsRect(
  a: Point2D,
  b: Point2D,
  rect: CardRect,
  pad: number
): boolean {
  const minX = rect.x - pad;
  const maxX = rect.x + rect.width + pad;
  const minY = rect.y - pad;
  const maxY = rect.y + rect.height + pad;

  const dx = b.x - a.x;
  const dy = b.y - a.y;

  let t0 = 0;
  let t1 = 1;

  const checks: [number, number][] = [
    [-dx, a.x - minX],
    [dx, maxX - a.x],
    [-dy, a.y - minY],
    [dy, maxY - a.y],
  ];

  for (const [p, q] of checks) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

function findBlockingObstacles(
  bezier: CubicBezierPoints,
  obstacles: readonly CardRect[],
  pad: number
): CardRect[] {
  if (obstacles.length === 0) return [];
  const minBx = Math.min(bezier.p0.x, bezier.p1.x, bezier.p2.x, bezier.p3.x) - pad;
  const maxBx = Math.max(bezier.p0.x, bezier.p1.x, bezier.p2.x, bezier.p3.x) + pad;
  const minBy = Math.min(bezier.p0.y, bezier.p1.y, bezier.p2.y, bezier.p3.y) - pad;
  const maxBy = Math.max(bezier.p0.y, bezier.p1.y, bezier.p2.y, bezier.p3.y) + pad;

  const candidates: CardRect[] = [];
  for (let i = 0; i < obstacles.length; i += 1) {
    const obs = obstacles[i];
    if (
      obs.x <= maxBx &&
      obs.x + obs.width >= minBx &&
      obs.y <= maxBy &&
      obs.y + obs.height >= minBy
    ) {
      candidates.push(obs);
    }
  }
  if (candidates.length === 0) return [];

  const span = Math.hypot(bezier.p3.x - bezier.p0.x, bezier.p3.y - bezier.p0.y);
  const segs = Math.min(24, Math.max(10, Math.ceil(span / 45)));
  const pts = sampleCubicBezier(bezier, segs, 0.04, 0.96);
  const hits: CardRect[] = [];
  for (let o = 0; o < candidates.length; o += 1) {
    const obs = candidates[o];
    for (let i = 0; i < pts.length - 1; i += 1) {
      if (segmentIntersectsRect(pts[i], pts[i + 1], obs, pad)) {
        hits.push(obs);
        break;
      }
    }
  }
  return hits;
}

function formatBezierPath(bezier: CubicBezierPoints): string {
  const r = (n: number) => Math.round(n * 10) / 10;
  return `M ${r(bezier.p0.x)} ${r(bezier.p0.y)} C ${r(bezier.p1.x)} ${r(bezier.p1.y)}, ${r(bezier.p2.x)} ${r(bezier.p2.y)}, ${r(bezier.p3.x)} ${r(bezier.p3.y)}`;
}

/**
 * Computes a smart cubic Bezier curve between two cards using real card heights,
 * adaptive control points, port fan-out/fan-in offsets, reciprocal edge separation,
 * and automatic obstacle avoidance around intermediate cards.
 */
export function computeSmartBezier(
  src: Point2D,
  dst: Point2D,
  options: SmartBezierOptions = {}
): SmartBezierResult {
  const srcW = options.srcWidth ?? CARD_W;
  const srcH = options.srcHeight ?? CARD_LAYOUT_H;
  const tgtW = options.tgtWidth ?? CARD_W;
  const tgtH = options.tgtHeight ?? CARD_LAYOUT_H;
  const srcOffset = options.srcSideOffset ?? 0;
  const tgtOffset = options.tgtSideOffset ?? 0;
  const bidirOffset = options.bidirectionalOffset ?? 0;

  const { srcSide, tgtSide } =
    options.forcedSides ?? determinePortSides(src, dst, srcW, srcH, tgtW, tgtH);

  const p0 = getPortPoint(src, srcW, srcH, srcSide, srcOffset);
  const p3 = getPortPoint(dst, tgtW, tgtH, tgtSide, tgtOffset);

  const isHorizontal = srcSide === 'left' || srcSide === 'right';
  let p1: Point2D;
  let p2: Point2D;

  if (isHorizontal) {
    const netGap = Math.abs(p3.x - p0.x);
    const ctrlLen = Math.min(Math.max(28, netGap * 0.42), 140);
    p1 = {
      x: p0.x + (srcSide === 'right' ? ctrlLen : -ctrlLen),
      y: p0.y,
    };
    p2 = {
      x: p3.x + (tgtSide === 'right' ? ctrlLen : -ctrlLen),
      y: p3.y,
    };
  } else {
    const netGap = Math.abs(p3.y - p0.y);
    const ctrlLen = Math.min(Math.max(28, netGap * 0.42), 140);
    p1 = {
      x: p0.x,
      y: p0.y + (srcSide === 'bottom' ? ctrlLen : -ctrlLen),
    };
    p2 = {
      x: p3.x,
      y: p3.y + (tgtSide === 'bottom' ? ctrlLen : -ctrlLen),
    };
  }

  // Apply symmetric normal bow for reciprocal / parallel edges
  if (bidirOffset !== 0) {
    let nx: number;
    let ny: number;
    if (options.normalVector) {
      nx = options.normalVector.x;
      ny = options.normalVector.y;
    } else {
      const segDx = p3.x - p0.x;
      const segDy = p3.y - p0.y;
      const len = Math.hypot(segDx, segDy) || 1;
      nx = -segDy / len;
      ny = segDx / len;
    }
    // Scale by 1 / 0.75 so B(0.5) shifts by exact bidirOffset
    const ctrlShift = bidirOffset / 0.75;
    p1 = { x: p1.x + nx * ctrlShift, y: p1.y + ny * ctrlShift };
    p2 = { x: p2.x + nx * ctrlShift, y: p2.y + ny * ctrlShift };
  }

  let bezier: CubicBezierPoints = { p0, p1, p2, p3 };
  let detoured = false;

  if (!options.fastMode && (options.obstacleIndex || (options.obstacles && options.obstacles.length > 0))) {
    // Query only obstacles inside the expanded corridor bounding box around the edge
    const corridorPad = 320;
    const cMinX = Math.min(p0.x, p1.x, p2.x, p3.x) - corridorPad;
    const cMaxX = Math.max(p0.x, p1.x, p2.x, p3.x) + corridorPad;
    const cMinY = Math.min(p0.y, p1.y, p2.y, p3.y) - corridorPad;
    const cMaxY = Math.max(p0.y, p1.y, p2.y, p3.y) + corridorPad;

    const rawObstacles = options.obstacleIndex
      ? options.obstacleIndex.query(cMinX, cMinY, cMaxX, cMaxY)
      : (options.obstacles ?? []);

    const relevantObstacles: CardRect[] = [];
    for (let i = 0; i < rawObstacles.length; i += 1) {
      const o = rawObstacles[i];
      if (o.id === options.sourceId || o.id === options.targetId) continue;
      if (
        !options.obstacleIndex &&
        (o.x > cMaxX || o.x + o.width < cMinX || o.y > cMaxY || o.y + o.height < cMinY)
      ) {
        continue;
      }
      relevantObstacles.push(o);
    }

    if (relevantObstacles.length > 0) {
      const initialHits = findBlockingObstacles(bezier, relevantObstacles, 6);
      if (initialHits.length > 0) {
        let blockMinX = Infinity;
        let blockMinY = Infinity;
        let blockMaxX = -Infinity;
        let blockMaxY = -Infinity;
        for (const obs of initialHits) {
          if (obs.x < blockMinX) blockMinX = obs.x;
          if (obs.y < blockMinY) blockMinY = obs.y;
          if (obs.x + obs.width > blockMaxX) blockMaxX = obs.x + obs.width;
          if (obs.y + obs.height > blockMaxY) blockMaxY = obs.y + obs.height;
        }

        const clearances = [EDGE_OBSTACLE_CLEARANCE, 48, 68, 96, 136];
        const baseStrictHits = findBlockingObstacles(bezier, relevantObstacles, 0).length;
        let bestCandidate: CubicBezierPoints | null = null;
        let bestScore = Infinity;

        if (isHorizontal) {
          const spanX = Math.abs(p3.x - p0.x);
          const dirX = p3.x >= p0.x ? 1 : -1;
          const pullX = Math.min(Math.max(40, spanX * 0.16), 110);
          const avgEndY = (p0.y + p3.y) / 2;

          for (const sideDir of [-1, 1] as const) {
            for (const clearance of clearances) {
              const extraBidir = bidirOffset !== 0 ? Math.abs(bidirOffset) * 0.35 : 0;
              const totalClearance = clearance + extraBidir;
              const apexY =
                sideDir < 0 ? blockMinY - totalClearance : blockMaxY + totalClearance;
              const cy = (apexY - 0.34 * avgEndY) / 0.66;
              const cand: CubicBezierPoints = {
                p0,
                p1: { x: p0.x + dirX * pullX, y: cy },
                p2: { x: p3.x - dirX * pullX, y: cy },
                p3,
              };
              const strictHits = findBlockingObstacles(cand, relevantObstacles, 0).length;
              const safeHits = findBlockingObstacles(cand, relevantObstacles, 20).length;
              const bidirMismatchPenalty =
                bidirOffset !== 0 && Math.sign(bidirOffset) !== sideDir ? 35 : 0;
              const score =
                strictHits * 100000 +
                safeHits * 10000 +
                clearance * 2 +
                Math.abs(apexY - avgEndY) * 0.4 +
                bidirMismatchPenalty;
              if (score < bestScore) {
                bestScore = score;
                bestCandidate = cand;
              }
              if (strictHits === 0 && safeHits === 0) break;
            }
          }
        } else {
          const spanY = Math.abs(p3.y - p0.y);
          const dirY = p3.y >= p0.y ? 1 : -1;
          const pullY = Math.min(Math.max(40, spanY * 0.16), 110);
          const avgEndX = (p0.x + p3.x) / 2;

          for (const sideDir of [-1, 1] as const) {
            for (const clearance of clearances) {
              const extraBidir = bidirOffset !== 0 ? Math.abs(bidirOffset) * 0.35 : 0;
              const totalClearance = clearance + extraBidir;
              const apexX =
                sideDir < 0 ? blockMinX - totalClearance : blockMaxX + totalClearance;
              const cx = (apexX - 0.34 * avgEndX) / 0.66;
              const cand: CubicBezierPoints = {
                p0,
                p1: { x: cx, y: p0.y + dirY * pullY },
                p2: { x: cx, y: p3.y - dirY * pullY },
                p3,
              };
              const strictHits = findBlockingObstacles(cand, relevantObstacles, 0).length;
              const safeHits = findBlockingObstacles(cand, relevantObstacles, 20).length;
              const bidirMismatchPenalty =
                bidirOffset !== 0 && Math.sign(bidirOffset) !== sideDir ? 35 : 0;
              const score =
                strictHits * 100000 +
                safeHits * 10000 +
                clearance * 2 +
                Math.abs(apexX - avgEndX) * 0.4 +
                bidirMismatchPenalty;
              if (score < bestScore) {
                bestScore = score;
                bestCandidate = cand;
              }
              if (strictHits === 0 && safeHits === 0) break;
            }
          }
        }

        if (bestCandidate) {
          const candStrictHits = findBlockingObstacles(bestCandidate, relevantObstacles, 0).length;
          if (candStrictHits < baseStrictHits || candStrictHits === 0) {
            bezier = bestCandidate;
            detoured = true;
          }
        }
      }
    }
  }

  const mid = evaluateCubicBezier(bezier, 0.5);
  return {
    pathD: formatBezierPath(bezier),
    midX: mid.x,
    midY: mid.y,
    bezier,
    srcSide,
    tgtSide,
    detoured,
  };
}

/**
 * Estimates edge label pill width accurately for CJK (~11.5px/char) and ASCII (~6.8px/char)
 * text, including horizontal padding and clamping to [EDGE_LABEL_MIN_W, EDGE_LABEL_MAX_W].
 */
export function estimateEdgeLabelWidth(label: string): number {
  const trimmed = label.trim();
  if (!trimmed) return 0;
  let textWidth = 0;
  for (const ch of trimmed) {
    const code = ch.codePointAt(0) ?? 0;
    if (
      (code >= 0x2e80 && code <= 0x9fff) ||
      (code >= 0xac00 && code <= 0xd7af) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe10 && code <= 0xfe6f) ||
      (code >= 0xff00 && code <= 0xffef) ||
      code > 0xffff
    ) {
      textWidth += 11.5;
    } else if (ch === ' ') {
      textWidth += 4;
    } else {
      textWidth += 6.8;
    }
  }
  const raw = Math.ceil(textWidth + EDGE_LABEL_PADDING_X);
  return Math.min(EDGE_LABEL_MAX_W, Math.max(EDGE_LABEL_MIN_W, raw));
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

const LABEL_T_CANDIDATES = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74] as const;
const LABEL_NORMAL_OFFSETS = [0, -18, 18, -34, 34] as const;

function placeEdgeLabel(
  bezier: CubicBezierPoints,
  label: string,
  allCards: readonly CardRect[],
  placedLabels: readonly LabelBox[],
  cardIndex?: RectSpatialIndex<CardRect>,
  labelIndex?: RectSpatialIndex<LabelBox>,
  cardScratch: CardRect[] = [],
  labelScratch: LabelBox[] = []
): LabelBox | null {
  const width = estimateEdgeLabelWidth(label);
  if (width <= 0) return null;
  const height = EDGE_LABEL_HEIGHT;

  let bestBox: LabelBox | null = null;
  let bestPenalty = Infinity;

  for (const t of LABEL_T_CANDIDATES) {
    const pt = evaluateCubicBezier(bezier, t);
    const tan = evaluateCubicBezierTangent(bezier, t);
    const tanLen = Math.hypot(tan.x, tan.y) || 1;
    const nx = -tan.y / tanLen;
    const ny = tan.x / tanLen;

    for (const normalOff of LABEL_NORMAL_OFFSETS) {
      const cx = pt.x + nx * normalOff;
      const cy = pt.y + ny * normalOff;
      const x = cx - width / 2;
      const y = cy - height / 2;

      let penalty = Math.abs(t - 0.5) * 48 + Math.abs(normalOff) * 1.6;

      // Penalize overlapping cards (strict + 10px safety margin)
      const nearbyCards = cardIndex
        ? cardIndex.query(
            x - EDGE_LABEL_CARD_MARGIN,
            y - EDGE_LABEL_CARD_MARGIN,
            x + width + EDGE_LABEL_CARD_MARGIN,
            y + height + EDGE_LABEL_CARD_MARGIN,
            cardScratch
          )
        : allCards;

      for (let i = 0; i < nearbyCards.length; i += 1) {
        const card = nearbyCards[i];
        const strictArea = computeRectOverlapArea(
          x,
          y,
          width,
          height,
          card.x,
          card.y,
          card.width,
          card.height
        );
        if (strictArea > 0) {
          penalty += strictArea * 50 + 12000;
        }
        const marginArea = computeRectOverlapArea(
          x,
          y,
          width,
          height,
          card.x - EDGE_LABEL_CARD_MARGIN,
          card.y - EDGE_LABEL_CARD_MARGIN,
          card.width + EDGE_LABEL_CARD_MARGIN * 2,
          card.height + EDGE_LABEL_CARD_MARGIN * 2
        );
        if (marginArea > 0) {
          penalty += marginArea * 12 + 1800;
        }
      }

      // Penalize overlapping previously placed labels (with peer spacing margin)
      const nearbyLabels = labelIndex
        ? labelIndex.query(
            x - EDGE_LABEL_PEER_MARGIN,
            y - EDGE_LABEL_PEER_MARGIN,
            x + width + EDGE_LABEL_PEER_MARGIN,
            y + height + EDGE_LABEL_PEER_MARGIN,
            labelScratch
          )
        : placedLabels;

      for (let i = 0; i < nearbyLabels.length; i += 1) {
        const prev = nearbyLabels[i];
        const peerArea = computeRectOverlapArea(
          x,
          y,
          width,
          height,
          prev.x - EDGE_LABEL_PEER_MARGIN,
          prev.y - EDGE_LABEL_PEER_MARGIN,
          prev.width + EDGE_LABEL_PEER_MARGIN * 2,
          prev.height + EDGE_LABEL_PEER_MARGIN * 2
        );
        if (peerArea > 0) {
          penalty += peerArea * 25 + 5000;
        }
      }

      if (penalty < bestPenalty) {
        bestPenalty = penalty;
        bestBox = { x, y, cx, cy, width, height };
      }

      // Fast path: ideal midpoint with zero collisions
      if (penalty === 0) {
        return bestBox;
      }
    }
  }

  return bestBox;
}

interface PortAttachment {
  edgeId: string;
  end: 'src' | 'tgt';
  sortCoord: number;
  bidirOffset: number;
}

export interface ComputeRoutedEdgesOptions {
  /** Skip expensive obstacle detour & label collision sweeping (e.g. while dragging cards) */
  fastMode?: boolean;
}

/**
 * Coordinates routing for a full set of canvas edges:
 * - Reciprocal / parallel edge separation
 * - Multi-edge port fan-out & fan-in spreading within the middle 55% of each card edge
 * - Intermediate card obstacle avoidance (spatial-grid accelerated)
 * - Collision-avoiding label placement against nearby cards and peer labels
 */
export function computeRoutedEdges(
  edges: readonly PlotEdge[],
  cardRects: ReadonlyMap<string, CardRect>,
  allObstacles?: readonly CardRect[],
  options?: ComputeRoutedEdgesOptions
): RoutedEdgeLayout[] {
  const fastMode = Boolean(options?.fastMode);
  const obstacles = fastMode ? [] : (allObstacles ?? Array.from(cardRects.values()));

  // Build spatial indices once when running full obstacle-aware routing
  let cardIndex: RectSpatialIndex<CardRect> | undefined;
  let labelIndex: RectSpatialIndex<LabelBox> | undefined;
  if (!fastMode && obstacles.length > 0) {
    cardIndex = new RectSpatialIndex<CardRect>(360);
    for (let i = 0; i < obstacles.length; i += 1) {
      cardIndex.insert(obstacles[i]);
    }
    labelIndex = new RectSpatialIndex<LabelBox>(240);
  }

  // 1. Detect reciprocal (A->B & B->A) and parallel edges
  const pairGroups = new Map<string, PlotEdge[]>();
  for (const edge of edges) {
    if (!cardRects.has(edge.sourceId) || !cardRects.has(edge.targetId)) continue;
    const key =
      edge.sourceId < edge.targetId
        ? `${edge.sourceId}::${edge.targetId}`
        : `${edge.targetId}::${edge.sourceId}`;
    const list = pairGroups.get(key);
    if (list) list.push(edge);
    else pairGroups.set(key, [edge]);
  }

  const bidirOffsetMap = new Map<string, number>();
  const bidirNormalMap = new Map<string, Point2D>();

  for (const group of pairGroups.values()) {
    if (group.length <= 1) continue;
    const first = group[0];
    const minId = first.sourceId < first.targetId ? first.sourceId : first.targetId;
    const maxId = first.sourceId < first.targetId ? first.targetId : first.sourceId;
    const rMin = cardRects.get(minId);
    const rMax = cardRects.get(maxId);
    if (!rMin || !rMax) continue;

    const dx = rMax.x + rMax.width / 2 - (rMin.x + rMin.width / 2);
    const dy = rMax.y + rMax.height / 2 - (rMin.y + rMin.height / 2);
    const len = Math.hypot(dx, dy) || 1;
    // Canonical unit normal perpendicular to minId -> maxId
    const canonicalNormal: Point2D = { x: -dy / len, y: dx / len };

    if (group.length === 2 && group[0].sourceId !== group[1].sourceId) {
      for (const e of group) {
        const sign = e.sourceId === minId ? -1 : 1;
        bidirOffsetMap.set(e.id, sign * 26);
        bidirNormalMap.set(e.id, canonicalNormal);
      }
    } else {
      const sorted = [...group].sort((a, b) => a.id.localeCompare(b.id));
      const step = 30;
      sorted.forEach((e, idx) => {
        const offset = (idx - (sorted.length - 1) / 2) * step;
        bidirOffsetMap.set(e.id, offset);
        bidirNormalMap.set(e.id, canonicalNormal);
      });
    }
  }

  // 2. Determine port sides and gather port attachments per (cardId, side) for fan-out/fan-in
  const edgeSides = new Map<string, { srcSide: PortSide; tgtSide: PortSide }>();
  const sideBuckets = new Map<string, PortAttachment[]>();

  const pushAttachment = (cardId: string, side: PortSide, att: PortAttachment) => {
    const key = `${cardId}::${side}`;
    const list = sideBuckets.get(key);
    if (list) list.push(att);
    else sideBuckets.set(key, [att]);
  };

  for (const edge of edges) {
    const src = cardRects.get(edge.sourceId);
    const dst = cardRects.get(edge.targetId);
    if (!src || !dst) continue;

    const sides = determinePortSides(src, dst, src.width, src.height, dst.width, dst.height);
    edgeSides.set(edge.id, sides);
    const bidir = bidirOffsetMap.get(edge.id) ?? 0;

    const dstCenterX = dst.x + dst.width / 2;
    const dstCenterY = dst.y + dst.height / 2;
    const srcCenterX = src.x + src.width / 2;
    const srcCenterY = src.y + src.height / 2;

    const srcIsVertSide = sides.srcSide === 'left' || sides.srcSide === 'right';
    const tgtIsVertSide = sides.tgtSide === 'left' || sides.tgtSide === 'right';

    pushAttachment(edge.sourceId, sides.srcSide, {
      edgeId: edge.id,
      end: 'src',
      sortCoord: srcIsVertSide ? dstCenterY : dstCenterX,
      bidirOffset: bidir,
    });
    pushAttachment(edge.targetId, sides.tgtSide, {
      edgeId: edge.id,
      end: 'tgt',
      sortCoord: tgtIsVertSide ? srcCenterY : srcCenterX,
      bidirOffset: bidir,
    });
  }

  // 3. Spread multiple attachments within the middle 55% of each card side
  const portOffsets = new Map<string, number>(); // key: `${edgeId}:${end}`
  for (const [bucketKey, attachments] of sideBuckets.entries()) {
    if (attachments.length <= 1) continue;
    const [cardId, side] = bucketKey.split('::') as [string, PortSide];
    const rect = cardRects.get(cardId);
    if (!rect) continue;

    attachments.sort((a, b) => {
      if (Math.abs(a.sortCoord - b.sortCoord) > 0.5) return a.sortCoord - b.sortCoord;
      if (a.bidirOffset !== b.bidirOffset) return a.bidirOffset - b.bidirOffset;
      return a.edgeId.localeCompare(b.edgeId);
    });

    const sideLen = side === 'left' || side === 'right' ? rect.height : rect.width;
    const usableSpan = sideLen * 0.55;
    const count = attachments.length;
    const step = Math.min(count === 2 ? 32 : 28, usableSpan / (count - 1));

    attachments.forEach((att, idx) => {
      const offset = (idx - (count - 1) / 2) * step;
      portOffsets.set(`${att.edgeId}:${att.end}`, offset);
    });
  }

  // 4. Compute smart Bezier & obstacle-aware label box for every edge
  const results: RoutedEdgeLayout[] = [];
  const placedLabels: LabelBox[] = [];
  const cardScratch: CardRect[] = [];
  const labelScratch: LabelBox[] = [];

  for (const edge of edges) {
    const src = cardRects.get(edge.sourceId);
    const dst = cardRects.get(edge.targetId);
    if (!src || !dst) continue;

    const sides = edgeSides.get(edge.id);
    const bezier = computeSmartBezier(
      { x: src.x, y: src.y },
      { x: dst.x, y: dst.y },
      {
        srcWidth: src.width,
        srcHeight: src.height,
        tgtWidth: dst.width,
        tgtHeight: dst.height,
        srcSideOffset: portOffsets.get(`${edge.id}:src`) ?? 0,
        tgtSideOffset: portOffsets.get(`${edge.id}:tgt`) ?? 0,
        bidirectionalOffset: bidirOffsetMap.get(edge.id) ?? 0,
        normalVector: bidirNormalMap.get(edge.id),
        obstacleIndex: cardIndex,
        fastMode,
        sourceId: edge.sourceId,
        targetId: edge.targetId,
        forcedSides: sides,
      }
    );

    let labelBox: LabelBox | null = null;
    if (edge.label.trim()) {
      if (fastMode) {
        const width = estimateEdgeLabelWidth(edge.label);
        if (width > 0) {
          const height = EDGE_LABEL_HEIGHT;
          labelBox = {
            x: bezier.midX - width / 2,
            y: bezier.midY - height / 2,
            cx: bezier.midX,
            cy: bezier.midY,
            width,
            height,
          };
        }
      } else {
        labelBox = placeEdgeLabel(
          bezier.bezier,
          edge.label,
          obstacles,
          placedLabels,
          cardIndex,
          labelIndex,
          cardScratch,
          labelScratch
        );
      }
    }

    if (labelBox && !fastMode) {
      placedLabels.push(labelBox);
      labelIndex?.insert(labelBox);
    }

    results.push({ edge, bezier, labelBox });
  }

  return results;
}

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
  plotCards: PlotCard[],
  cardHeightMap?: Readonly<Record<string, number>>
): { id: string; x: number; y: number }[] {
  return plotCards
    .filter((c) => {
      const h = cardHeightMap?.[c.id] ?? CARD_H;
      const cx = c.position.x + CARD_W / 2;
      const cy = c.position.y + h / 2;
      return (
        cx >= frame.x &&
        cx <= frame.x + frame.width &&
        cy >= frame.y &&
        cy <= frame.y + frame.height
      );
    })
    .map((c) => ({ id: c.id, x: c.position.x, y: c.position.y }));
}

export type RadiateDirection = 'after' | 'before' | 'branch';

function rectsOverlapWithMargin(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  marginX: number,
  marginY: number
): boolean {
  return (
    ax < bx + bw + marginX &&
    ax + aw + marginX > bx &&
    ay < by + bh + marginY &&
    ay + ah + marginY > by
  );
}

function hasCardCollision(
  candidate: Point2D,
  allCards: readonly PlotCard[],
  cardHeightMap?: Readonly<Record<string, number>>,
  candidateHeight = CARD_LAYOUT_H,
  marginX = 24,
  marginY = 20
): boolean {
  for (const card of allCards) {
    const ch = cardHeightMap?.[card.id] ?? CARD_LAYOUT_H;
    if (
      rectsOverlapWithMargin(
        candidate.x,
        candidate.y,
        CARD_W,
        candidateHeight,
        card.position.x,
        card.position.y,
        CARD_W,
        ch,
        marginX,
        marginY
      )
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Computes a collision-free position for a newly radiated node (`after` / `before` / `branch`)
 * relative to `sourceCard`, fanning out vertically when repeated radiations occur.
 */
export function computeRadiatedCardPosition(
  sourceCard: PlotCard,
  direction: RadiateDirection,
  allCards: readonly PlotCard[],
  cardHeightMap?: Readonly<Record<string, number>>
): Point2D {
  const stepX = CARD_W + 156;
  const stepY = CARD_LAYOUT_H + 36;
  const srcH = cardHeightMap?.[sourceCard.id] ?? CARD_LAYOUT_H;

  if (direction === 'branch') {
    const baseX = Math.max(24, Math.round(sourceCard.position.x + Math.round(stepX * 0.45)));
    const baseY = Math.max(24, Math.round(sourceCard.position.y + srcH + 80));
    for (let col = 0; col < 6; col += 1) {
      const cx = baseX + col * stepX;
      for (let row = 0; row < 5; row += 1) {
        const candidate = { x: cx, y: baseY + row * stepY };
        if (!hasCardCollision(candidate, allCards, cardHeightMap)) {
          return candidate;
        }
      }
    }
    return { x: baseX, y: baseY };
  }

  const baseX =
    direction === 'after'
      ? sourceCard.position.x + stepX
      : Math.max(24, sourceCard.position.x - stepX);
  const baseY = Math.max(24, sourceCard.position.y);
  const rowOffsets = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, 6];

  for (let col = 0; col < 6; col += 1) {
    const cx = Math.max(24, baseX + col * stepX);
    for (const rowOff of rowOffsets) {
      const cy = Math.round(baseY + rowOff * stepY);
      if (cy < 24) continue;
      const candidate = { x: Math.round(cx), y: cy };
      if (!hasCardCollision(candidate, allCards, cardHeightMap)) {
        return candidate;
      }
    }
  }

  return { x: Math.round(baseX), y: Math.round(baseY) };
}

/**
 * Computes a collision-free midpoint position for inserting a bridge node between `srcCard` and `dstCard`.
 */
export function computeBridgeCardPosition(
  srcCard: PlotCard,
  dstCard: PlotCard,
  allCards: readonly PlotCard[],
  cardHeightMap?: Readonly<Record<string, number>>
): Point2D {
  const stepX = CARD_W + 156;
  const stepY = CARD_LAYOUT_H + 36;
  const midX = Math.max(24, Math.round((srcCard.position.x + dstCard.position.x) / 2));
  const midY = Math.max(24, Math.round((srcCard.position.y + dstCard.position.y) / 2));

  const offsets: Point2D[] = [
    { x: 0, y: 0 },
    { x: 0, y: stepY },
    { x: 0, y: -stepY },
    { x: Math.round(stepX * 0.5), y: 0 },
    { x: 0, y: stepY * 2 },
  ];

  for (const off of offsets) {
    const cx = Math.round(midX + off.x);
    const cy = Math.round(midY + off.y);
    if (cx < 24 || cy < 24) continue;
    const candidate = { x: cx, y: cy };
    if (!hasCardCollision(candidate, allCards, cardHeightMap)) {
      return candidate;
    }
  }

  return { x: midX, y: midY + 96 };
}
