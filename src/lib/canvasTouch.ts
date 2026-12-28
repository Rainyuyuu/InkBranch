import type { Point2D } from '../types/novel';

export interface PinchAnchor {
  startDist: number;
  startZoom: number;
  /** 世界坐标系下双指初始中点（用于缩放时将双指中心锚定不动） */
  worldMid: Point2D;
}

export function getPointerDistance(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function getPointerMidpoint(a: Point2D, b: Point2D): Point2D {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  };
}

export function clampZoom(zoom: number, minZoom = 0.45, maxZoom = 1.6): number {
  return Math.min(maxZoom, Math.max(minZoom, Number(zoom.toFixed(3))));
}

/**
 * 计算双指捏合开始时的世界锚点。
 * `p1` / `p2` 为相对于画布容器左上角的坐标（clientX - rect.left, clientY - rect.top）。
 */
export function createPinchAnchor(
  p1: Point2D,
  p2: Point2D,
  currentPan: Point2D,
  currentZoom: number
): PinchAnchor {
  const startDist = Math.max(10, getPointerDistance(p1, p2));
  const mid = getPointerMidpoint(p1, p2);
  return {
    startDist,
    startZoom: currentZoom,
    worldMid: {
      x: (mid.x - currentPan.x) / currentZoom,
      y: (mid.y - currentPan.y) / currentZoom,
    },
  };
}

/**
 * 根据当前双指相对画布坐标，计算新的缩放比例与平移偏移：
 * 缩放时始终将双指中心下的画布点锚定在手指正下方，同时自然支持双指平移。
 */
export function computePinchTransform(
  anchor: PinchAnchor,
  p1: Point2D,
  p2: Point2D,
  minZoom = 0.45,
  maxZoom = 1.6
): { zoom: number; pan: Point2D } {
  const currDist = Math.max(10, getPointerDistance(p1, p2));
  const scaleRatio = currDist / anchor.startDist;
  const zoom = clampZoom(anchor.startZoom * scaleRatio, minZoom, maxZoom);
  const currMid = getPointerMidpoint(p1, p2);
  return {
    zoom,
    pan: {
      x: currMid.x - anchor.worldMid.x * zoom,
      y: currMid.y - anchor.worldMid.y * zoom,
    },
  };
}

/**
 * 触摸/指针拖线时根据世界坐标命中目标卡片（移动端拖线不会触发 onMouseEnter，因此用几何命中检测）。
 */
export function findCardAtWorldPoint<T extends { id: string }>(
  worldPt: Point2D,
  cards: T[],
  getPos: (card: T) => Point2D,
  cardWidth: number,
  cardHeight: number,
  excludeId?: string | null,
  padding = 12
): string | null {
  // 逆序遍历，优先命中后渲染（视觉在最上层）的卡片
  for (let i = cards.length - 1; i >= 0; i--) {
    const card = cards[i];
    if (excludeId && card.id === excludeId) continue;
    const pos = getPos(card);
    if (
      worldPt.x >= pos.x - padding &&
      worldPt.x <= pos.x + cardWidth + padding &&
      worldPt.y >= pos.y - padding &&
      worldPt.y <= pos.y + cardHeight + padding
    ) {
      return card.id;
    }
  }
  return null;
}
