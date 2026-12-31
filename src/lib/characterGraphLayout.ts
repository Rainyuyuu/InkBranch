import type {
  Character,
  CharacterRelation,
  FactionRelation,
  Point2D,
  WorldEntry,
} from '../types/novel';

export const CHAR_NODE_W = 156;
export const CHAR_NODE_H = 112;
export const FACTION_BOX_MIN_W = 220;
export const FACTION_BOX_PAD_X = 28;
export const FACTION_BOX_PAD_TOP = 44;
export const FACTION_BOX_PAD_BOTTOM = 24;

export interface NodeSize {
  width: number;
  height: number;
}

export interface NodeRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const FACTION_PALETTE = [
  '#2B4C7E', // 靛青
  '#0F766E', // 松石
  '#B84333', // 朱砂
  '#B45309', // 琥珀
  '#6D597A', // 紫灰
  '#457B9D', // 青灰
  '#6B705C', // 苔青
  '#9C6644', // 赭石
];

export interface FactionCluster {
  name: string;
  color: string;
  characterIds: string[];
  x: number;
  y: number;
  width: number;
  height: number;
  linkedWorldId?: string;
}

export type CharacterGraphFocus =
  | { kind: 'none' }
  | { kind: 'faction'; faction: string }
  | { kind: 'character'; characterId: string };

export interface FocusVisibility {
  active: boolean;
  highlightedCharIds: Set<string>;
  highlightedRelIds: Set<string>;
  highlightedFactionNames: Set<string>;
  highlightedFactionRelIds: Set<string>;
}

export interface CurvedEdgeGeometry {
  pathD: string;
  labelX: number;
  labelY: number;
}

export interface ObstacleAwareEdgeGeometry extends CurvedEdgeGeometry {
  labelRect: NodeRect;
  avoidedObstacle: boolean;
}

export interface EdgeEndpoints {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * 基于势力名称哈希返回柔和、确定性的主题色。
 */
export function getFactionColor(factionName: string): string {
  const key = factionName.trim();
  if (!key) return FACTION_PALETTE[0];
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  const idx = Math.abs(hash) % FACTION_PALETTE.length;
  return FACTION_PALETTE[idx];
}

export function rectsOverlap(a: NodeRect, b: NodeRect, pad = 0): boolean {
  return (
    a.x - pad < b.x + b.width &&
    a.x + a.width + pad > b.x &&
    a.y - pad < b.y + b.height &&
    a.y + a.height + pad > b.y
  );
}

/**
 * Liang-Barsky 线段与轴对齐矩形精确相交检测。
 */
export function segmentIntersectsRect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  rect: NodeRect,
  pad = 0
): boolean {
  const rxMin = rect.x - pad;
  const ryMin = rect.y - pad;
  const rxMax = rect.x + rect.width + pad;
  const ryMax = rect.y + rect.height + pad;

  const dx = bx - ax;
  const dy = by - ay;
  let t0 = 0;
  let t1 = 1;

  const p = [-dx, dx, -dy, dy];
  const q = [ax - rxMin, rxMax - ax, ay - ryMin, ryMax - ay];

  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-8) {
      if (q[i] < 0) return false;
    } else {
      const r = q[i] / p[i];
      if (p[i] < 0) {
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

/**
 * 按角色 faction 聚合势力分区包围盒，并与同名世界观设定条目建立快捷跳转关联。
 */
export function computeFactionClusters(
  characters: readonly Character[],
  getPos: (ch: Character) => Point2D,
  worldEntries: readonly WorldEntry[] = [],
  getSize?: (ch: Character) => NodeSize
): FactionCluster[] {
  const worldByTitle = new Map<string, string>();
  for (const w of worldEntries) {
    const t = w.title.trim();
    if (t && !worldByTitle.has(t)) {
      worldByTitle.set(t, w.id);
    }
  }

  const groups = new Map<string, Character[]>();
  for (const ch of characters) {
    const name = ch.faction.trim();
    if (!name) continue;
    const list = groups.get(name);
    if (list) list.push(ch);
    else groups.set(name, [ch]);
  }

  const clusters: FactionCluster[] = [];
  for (const [name, members] of groups.entries()) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const ch of members) {
      const pos = getPos(ch);
      const size = getSize?.(ch) ?? { width: CHAR_NODE_W, height: CHAR_NODE_H };
      if (pos.x < minX) minX = pos.x;
      if (pos.y < minY) minY = pos.y;
      if (pos.x + size.width > maxX) maxX = pos.x + size.width;
      if (pos.y + size.height > maxY) maxY = pos.y + size.height;
    }

    const contentW = maxX - minX;
    const contentH = maxY - minY;
    const rawW = contentW + FACTION_BOX_PAD_X * 2;
    const width = Math.max(FACTION_BOX_MIN_W, rawW);
    const extraW = width - rawW;
    const height = Math.max(
      CHAR_NODE_H + FACTION_BOX_PAD_TOP + FACTION_BOX_PAD_BOTTOM,
      contentH + FACTION_BOX_PAD_TOP + FACTION_BOX_PAD_BOTTOM
    );

    clusters.push({
      name,
      color: getFactionColor(name),
      characterIds: members.map((m) => m.id),
      x: minX - FACTION_BOX_PAD_X - extraW / 2,
      y: minY - FACTION_BOX_PAD_TOP,
      width,
      height,
      linkedWorldId: worldByTitle.get(name),
    });
  }

  clusters.sort((a, b) => {
    if (b.characterIds.length !== a.characterIds.length) {
      return b.characterIds.length - a.characterIds.length;
    }
    return a.name.localeCompare(b.name, 'zh-CN');
  });

  return clusters;
}

/**
 * 收集全书角色图谱中可用的势力名列表（去重排序，合并角色 faction 与世界观中的势力/组织类词条）。
 */
export function collectFactionSuggestions(
  characters: readonly Character[],
  worldEntries: readonly WorldEntry[] = []
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  for (const ch of characters) {
    const f = ch.faction.trim();
    if (f && !seen.has(f)) {
      seen.add(f);
      out.push(f);
    }
  }

  const orgCategoryRe = /势力|组织|阵营|门派|宗门|公会|教派|帝国|家族|学院|faction|org|guild/i;
  for (const w of worldEntries) {
    const title = w.title.trim();
    if (!title || seen.has(title)) continue;
    if (orgCategoryRe.test(w.category || '')) {
      seen.add(title);
      out.push(title);
    }
  }

  return out;
}

/**
 * 按无向关联权重贪心排序，尽量让连接紧密的分组/节点在环形或网格上相邻，减少跨屏长连线。
 */
function orderByAdjacency<T>(
  items: readonly T[],
  getKey: (item: T) => string,
  weights: ReadonlyMap<string, Map<string, number>>,
  getTieBreak: (item: T) => number
): T[] {
  if (items.length <= 2) return [...items];

  const byKey = new Map<string, T>();
  const remaining = new Set<string>();
  const totalWeight = new Map<string, number>();

  for (const item of items) {
    const k = getKey(item);
    byKey.set(k, item);
    remaining.add(k);
    const adj = weights.get(k);
    let sum = 0;
    if (adj) {
      for (const w of adj.values()) sum += w;
    }
    totalWeight.set(k, sum);
  }

  const pickStart = (): string => {
    let bestKey = '';
    let bestScore = -1;
    let bestTie = -1;
    for (const item of items) {
      const k = getKey(item);
      const score = totalWeight.get(k) ?? 0;
      const tie = getTieBreak(item);
      if (score > bestScore || (score === bestScore && tie > bestTie)) {
        bestKey = k;
        bestScore = score;
        bestTie = tie;
      }
    }
    return bestKey;
  };

  const ordered: T[] = [];
  let current = pickStart();
  while (remaining.size > 0) {
    remaining.delete(current);
    const item = byKey.get(current);
    if (item) ordered.push(item);
    if (remaining.size === 0) break;

    const adj = weights.get(current);
    let nextKey = '';
    let bestW = -1;
    let bestTotal = -1;
    for (const cand of remaining) {
      const w = adj?.get(cand) ?? 0;
      const tot = totalWeight.get(cand) ?? 0;
      if (w > bestW || (w === bestW && tot > bestTotal)) {
        bestW = w;
        bestTotal = tot;
        nextKey = cand;
      }
    }
    current = nextKey;
  }

  return ordered;
}

function addUndirectedWeight(
  weights: Map<string, Map<string, number>>,
  a: string,
  b: string,
  delta: number
) {
  if (!a || !b || a === b) return;
  let ma = weights.get(a);
  if (!ma) {
    ma = new Map();
    weights.set(a, ma);
  }
  ma.set(b, (ma.get(b) ?? 0) + delta);

  let mb = weights.get(b);
  if (!mb) {
    mb = new Map();
    weights.set(b, mb);
  }
  mb.set(a, (mb.get(a) ?? 0) + delta);
}

/**
 * 若两个矩形之间间隔不足 minGap，将整个坐标系中的元素沿连线方向温和推开，保证零重叠与充足呼吸感。
 */
function separateBoxes(
  boxes: Array<{ x: number; y: number; width: number; height: number }>,
  minGapX: number,
  minGapY: number
) {
  for (let iter = 0; iter < 40; iter++) {
    let moved = false;
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const acx = a.x + a.width / 2;
        const acy = a.y + a.height / 2;
        const bcx = b.x + b.width / 2;
        const bcy = b.y + b.height / 2;

        const reqW = (a.width + b.width) / 2 + minGapX;
        const reqH = (a.height + b.height) / 2 + minGapY;
        const dx = bcx - acx;
        const dy = bcy - acy;
        const overlapX = reqW - Math.abs(dx);
        const overlapY = reqH - Math.abs(dy);

        if (overlapX > 0 && overlapY > 0) {
          moved = true;
          if (overlapX < overlapY) {
            const sign = dx >= 0 ? 1 : -1;
            const shift = overlapX / 2 + 1;
            a.x -= sign * shift;
            b.x += sign * shift;
          } else {
            const sign = dy >= 0 ? 1 : -1;
            const shift = overlapY / 2 + 1;
            a.y -= sign * shift;
            b.y += sign * shift;
          }
        }
      }
    }
    if (!moved) break;
  }
}

/**
 * 自动整理角色关系网坐标（零重叠、坐标 >= 40，消除严格三点共线导致长连线穿卡的问题）。
 * - groupByFaction = true：
 *   - 3–8 个分组时采用宽椭圆环形（按势力/人物关联度邻接排序，天然无三点共线）；
 *   - 其余数量采用交错蜂窝网格（奇数行错开半列间距）。
 * - groupByFaction = false：
 *   - <= 10 个角色时采用防共线宽椭圆环形；
 *   - > 10 个角色时采用交错蜂窝网格。
 */
export function computeAutoCharacterLayout(
  characters: readonly Character[],
  relations: readonly CharacterRelation[],
  options: {
    groupByFaction: boolean;
    factionRelations?: readonly FactionRelation[];
  }
): Record<string, Point2D> {
  const positions: Record<string, Point2D> = {};
  if (characters.length === 0) return positions;

  const degree = new Map<string, number>();
  for (const ch of characters) degree.set(ch.id, 0);
  for (const r of relations) {
    if (degree.has(r.sourceId)) degree.set(r.sourceId, (degree.get(r.sourceId) ?? 0) + 1);
    if (degree.has(r.targetId)) degree.set(r.targetId, (degree.get(r.targetId) ?? 0) + 1);
  }

  const sortByDegree = (list: Character[]) =>
    [...list].sort((a, b) => {
      const dd = (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0);
      if (dd !== 0) return dd;
      return a.name.localeCompare(b.name, 'zh-CN');
    });

  const START_X = 72;
  const START_Y = 88;
  const INNER_STEP_X = CHAR_NODE_W + 58; // 214
  const INNER_STEP_Y = CHAR_NODE_H + 46; // 158

  if (!options.groupByFaction) {
    const total = characters.length;
    if (total === 1) {
      positions[characters[0].id] = { x: 260, y: 200 };
      return positions;
    }

    const nodeWeights = new Map<string, Map<string, number>>();
    for (const r of relations) {
      addUndirectedWeight(nodeWeights, r.sourceId, r.targetId, 1);
    }

    const ordered = orderByAdjacency(
      characters,
      (c) => c.id,
      nodeWeights,
      (c) => degree.get(c.id) ?? 0
    );

    if (total <= 10) {
      const stepArcX = CHAR_NODE_W + 132;
      const stepArcY = CHAR_NODE_H + 128;
      const rx = Math.max(220, (total * stepArcX) / (2 * Math.PI) * 1.18);
      const ry = Math.max(175, (total * stepArcY) / (2 * Math.PI) * 1.02);
      const startAngle = -Math.PI / 2;

      const boxes = ordered.map((ch, idx) => {
        const angle = startAngle + (idx / total) * Math.PI * 2;
        const cx = rx * Math.cos(angle);
        const cy = ry * Math.sin(angle);
        return {
          id: ch.id,
          x: cx - CHAR_NODE_W / 2,
          y: cy - CHAR_NODE_H / 2,
          width: CHAR_NODE_W,
          height: CHAR_NODE_H,
        };
      });

      separateBoxes(boxes, 108, 100);

      let minX = Infinity;
      let minY = Infinity;
      for (const b of boxes) {
        if (b.x < minX) minX = b.x;
        if (b.y < minY) minY = b.y;
      }
      for (const b of boxes) {
        positions[b.id] = {
          x: Math.round(b.x - minX + START_X),
          y: Math.round(b.y - minY + START_Y),
        };
      }
      return positions;
    }

    // > 10 characters: staggered honeycomb grid
    const cols = Math.max(3, Math.ceil(Math.sqrt(total * 1.3)));
    const STEP_X = CHAR_NODE_W + 124;
    const STEP_Y = CHAR_NODE_H + 124;
    for (let i = 0; i < total; i++) {
      const row = Math.floor(i / cols);
      const col = i % cols;
      const rowOffset = row % 2 === 1 ? STEP_X * 0.45 : 0;
      positions[ordered[i].id] = {
        x: Math.round(START_X + col * STEP_X + rowOffset),
        y: Math.round(START_Y + row * STEP_Y),
      };
    }
    return positions;
  }

  // Group by faction
  const charFactionById = new Map<string, string>();
  const factionMap = new Map<string, Character[]>();
  const independents: Character[] = [];

  for (const ch of characters) {
    const name = ch.faction.trim();
    if (!name) {
      charFactionById.set(ch.id, '__independent__');
      independents.push(ch);
      continue;
    }
    charFactionById.set(ch.id, name);
    const list = factionMap.get(name);
    if (list) list.push(ch);
    else factionMap.set(name, [ch]);
  }

  interface LayoutGroup {
    key: string;
    members: Character[];
    cols: number;
    rows: number;
    boxW: number;
    boxH: number;
    innerW: number;
    innerH: number;
    x: number;
    y: number;
    width: number;
    height: number;
  }

  const buildGroup = (key: string, members: Character[]): LayoutGroup => {
    const sorted = sortByDegree(members);
    const count = sorted.length;
    const cols = count <= 1 ? 1 : count <= 4 ? 2 : 3;
    const rows = Math.ceil(count / cols);
    const innerW = (cols - 1) * INNER_STEP_X + CHAR_NODE_W;
    const innerH = (rows - 1) * INNER_STEP_Y + CHAR_NODE_H;
    const boxW = Math.max(FACTION_BOX_MIN_W, innerW + FACTION_BOX_PAD_X * 2);
    const boxH = innerH + FACTION_BOX_PAD_TOP + FACTION_BOX_PAD_BOTTOM;
    return {
      key,
      members: sorted,
      cols,
      rows,
      boxW,
      boxH,
      innerW,
      innerH,
      x: 0,
      y: 0,
      width: boxW,
      height: boxH,
    };
  };

  const rawGroups: LayoutGroup[] = Array.from(factionMap.entries()).map(([name, list]) =>
    buildGroup(name, list)
  );
  if (independents.length > 0) {
    rawGroups.push(buildGroup('__independent__', independents));
  }

  // Adjacency weights between groups (cross-faction char links + explicit faction links)
  const groupWeights = new Map<string, Map<string, number>>();
  for (const r of relations) {
    const ga = charFactionById.get(r.sourceId);
    const gb = charFactionById.get(r.targetId);
    if (ga && gb && ga !== gb) addUndirectedWeight(groupWeights, ga, gb, 1);
  }
  for (const fr of options.factionRelations ?? []) {
    const ga = fr.sourceFaction.trim();
    const gb = fr.targetFaction.trim();
    if (factionMap.has(ga) && factionMap.has(gb) && ga !== gb) {
      addUndirectedWeight(groupWeights, ga, gb, 2);
    }
  }

  const orderedGroups = orderByAdjacency(
    rawGroups,
    (g) => g.key,
    groupWeights,
    (g) => g.members.length
  );

  const GROUP_GAP_X = 128;
  const GROUP_GAP_Y = 126;

  if (orderedGroups.length === 1) {
    orderedGroups[0].x = START_X;
    orderedGroups[0].y = START_Y;
  } else if (orderedGroups.length === 2) {
    orderedGroups[0].x = START_X;
    orderedGroups[0].y = START_Y;
    orderedGroups[1].x = START_X + orderedGroups[0].boxW + GROUP_GAP_X + 36;
    orderedGroups[1].y = START_Y + 42;
  } else if (orderedGroups.length >= 3 && orderedGroups.length <= 8) {
    // Wide ellipse layout prevents 3-in-a-row collinearity so chords avoid intermediate cards
    let maxW = 0;
    let maxH = 0;
    for (const g of orderedGroups) {
      if (g.boxW > maxW) maxW = g.boxW;
      if (g.boxH > maxH) maxH = g.boxH;
    }

    const n = orderedGroups.length;
    const perimeterX = n * (maxW + GROUP_GAP_X * 0.92);
    const perimeterY = n * (maxH + GROUP_GAP_Y * 0.78);
    const rx = Math.max(maxW + GROUP_GAP_X, perimeterX / (2 * Math.PI));
    const ry = Math.max(maxH + GROUP_GAP_Y * 0.65, perimeterY / (2 * Math.PI) * 0.86);
    const startAngle = -Math.PI / 2;

    for (let i = 0; i < n; i++) {
      const grp = orderedGroups[i];
      const angle = startAngle + (i / n) * Math.PI * 2;
      const cx = rx * Math.cos(angle);
      const cy = ry * Math.sin(angle);
      grp.x = cx - grp.boxW / 2;
      grp.y = cy - grp.boxH / 2;
    }

    separateBoxes(orderedGroups, 112, 108);
  } else {
    // > 8 groups: staggered honeycomb grid
    const groupCols = Math.ceil(Math.sqrt(orderedGroups.length * 1.25));
    const rowCount = Math.ceil(orderedGroups.length / groupCols);
    let cursorY = 0;

    for (let r = 0; r < rowCount; r++) {
      const slice = orderedGroups.slice(r * groupCols, (r + 1) * groupCols);
      let cursorX = r % 2 === 1 ? 140 : 0;
      let rowMaxH = 0;

      for (const grp of slice) {
        grp.x = cursorX;
        grp.y = cursorY;
        cursorX += grp.boxW + GROUP_GAP_X;
        if (grp.boxH > rowMaxH) rowMaxH = grp.boxH;
      }

      cursorY += rowMaxH + GROUP_GAP_Y + 16;
    }

    separateBoxes(orderedGroups, 108, 108);
  }

  // Normalize top-left margin to >= (START_X, START_Y)
  let minGroupX = Infinity;
  let minGroupY = Infinity;
  for (const grp of orderedGroups) {
    if (grp.x < minGroupX) minGroupX = grp.x;
    if (grp.y < minGroupY) minGroupY = grp.y;
  }

  for (const grp of orderedGroups) {
    const gx = grp.x - minGroupX + START_X;
    const gy = grp.y - minGroupY + START_Y;
    const extraW = grp.boxW - grp.innerW;
    const originX = gx + extraW / 2;
    const originY = gy + FACTION_BOX_PAD_TOP;

    for (let i = 0; i < grp.members.length; i++) {
      const col = i % grp.cols;
      const row = Math.floor(i / grp.cols);
      positions[grp.members[i].id] = {
        x: Math.round(originX + col * INNER_STEP_X),
        y: Math.round(originY + row * INNER_STEP_Y),
      };
    }
  }

  return positions;
}

/**
 * 计算两点间的连线路径与标签坐标；当同一对节点存在多条连线时，沿法向量使用二次贝塞尔曲线错开弧度。
 */
export function computeCurvedEdgeGeometry(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  pairIndex = 0,
  pairCount = 1
): CurvedEdgeGeometry {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const midX = (x1 + x2) / 2;
  const midY = (y1 + y2) / 2;

  if (pairCount <= 1 || len < 1) {
    return {
      pathD: `M ${x1} ${y1} L ${x2} ${y2}`,
      labelX: midX,
      labelY: midY,
    };
  }

  const nx = -dy / len;
  const ny = dx / len;
  const offsetRank = pairIndex - (pairCount - 1) / 2;
  const spacing = Math.min(48, Math.max(28, len * 0.14));
  const curveOffset = offsetRank * spacing;

  const ctrlX = midX + nx * curveOffset;
  const ctrlY = midY + ny * curveOffset;

  // Quadratic Bezier point at t = 0.5
  const labelX = 0.25 * x1 + 0.5 * ctrlX + 0.25 * x2;
  const labelY = 0.25 * y1 + 0.5 * ctrlY + 0.25 * y2;

  return {
    pathD: `M ${x1} ${y1} Q ${ctrlX} ${ctrlY} ${x2} ${y2}`,
    labelX,
    labelY,
  };
}

function evalQuadBezier(
  x1: number,
  y1: number,
  cx: number,
  cy: number,
  x2: number,
  y2: number,
  t: number
): Point2D {
  const u = 1 - t;
  return {
    x: u * u * x1 + 2 * u * t * cx + t * t * x2,
    y: u * u * y1 + 2 * u * t * cy + t * t * y2,
  };
}

/**
 * 障碍物避让连线路由：
 * - 先尝试默认直线或多重边基础曲线；
 * - 若连线穿过任一第三方卡片或标签与卡片/已有标签重叠，自动搜索最小弧度的二次贝塞尔绕行曲线与标签位置。
 */
export function computeObstacleAwareEdgeGeometry(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  obstacles: readonly NodeRect[],
  options?: {
    pairIndex?: number;
    pairCount?: number;
    labelWidth?: number;
    labelHeight?: number;
    placedLabels?: readonly NodeRect[];
    fastMode?: boolean;
  }
): ObstacleAwareEdgeGeometry {
  const pairIndex = options?.pairIndex ?? 0;
  const pairCount = options?.pairCount ?? 1;
  const labelWidth = options?.labelWidth ?? 0;
  const labelHeight = options?.labelHeight ?? 22;
  const placedLabels = options?.placedLabels ?? [];
  const fastMode = Boolean(options?.fastMode);

  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const midX = (x1 + x2) / 2;
  const midY = (y1 + y2) / 2;

  if (len < 1) {
    const labelRect: NodeRect = {
      x: midX - labelWidth / 2,
      y: midY - labelHeight / 2,
      width: labelWidth,
      height: labelHeight,
    };
    return {
      pathD: `M ${x1} ${y1} L ${x2} ${y2}`,
      labelX: midX,
      labelY: midY,
      labelRect,
      avoidedObstacle: false,
    };
  }

  const nx = -dy / len;
  const ny = dx / len;
  const baseRank = pairCount <= 1 ? 0 : pairIndex - (pairCount - 1) / 2;
  const baseSpacing = Math.min(48, Math.max(28, len * 0.14));
  const baseOffset = pairCount <= 1 ? 0 : baseRank * baseSpacing;

  if (fastMode) {
    const cx = midX + nx * baseOffset;
    const cy = midY + ny * baseOffset;
    const lx = 0.25 * x1 + 0.5 * cx + 0.25 * x2;
    const ly = 0.25 * y1 + 0.5 * cy + 0.25 * y2;
    return {
      pathD:
        Math.abs(baseOffset) < 0.5
          ? `M ${x1} ${y1} L ${x2} ${y2}`
          : `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`,
      labelX: lx,
      labelY: ly,
      labelRect: {
        x: lx - labelWidth / 2,
        y: ly - labelHeight / 2,
        width: labelWidth,
        height: labelHeight,
      },
      avoidedObstacle: false,
    };
  }

  const preferredSign = baseOffset >= 0 ? 1 : -1;
  const mags = [96, 136, 180, 228, 280, 340];
  const candidateOffsets: number[] = [baseOffset];
  for (const mag of mags) {
    candidateOffsets.push(preferredSign * mag);
    candidateOffsets.push(-preferredSign * mag);
  }

  const maxCandidateMag = Math.max(Math.abs(baseOffset), 340);
  const envPad = maxCandidateMag + Math.max(labelWidth, labelHeight) + 24;
  const envMinX = Math.min(x1, x2) - envPad;
  const envMaxX = Math.max(x1, x2) + envPad;
  const envMinY = Math.min(y1, y2) - envPad;
  const envMaxY = Math.max(y1, y2) + envPad;

  const nearObstacles: NodeRect[] = [];
  for (let i = 0; i < obstacles.length; i++) {
    const r = obstacles[i];
    if (
      r.x <= envMaxX &&
      r.x + r.width >= envMinX &&
      r.y <= envMaxY &&
      r.y + r.height >= envMinY
    ) {
      nearObstacles.push(r);
    }
  }

  const nearPlacedLabels: NodeRect[] = [];
  if (labelWidth > 0 && placedLabels.length > 0) {
    for (let i = 0; i < placedLabels.length; i++) {
      const p = placedLabels[i];
      if (
        p.x <= envMaxX &&
        p.x + p.width >= envMinX &&
        p.y <= envMaxY &&
        p.y + p.height >= envMinY
      ) {
        nearPlacedLabels.push(p);
      }
    }
  }

  const labelTs = [0.5, 0.38, 0.62, 0.3, 0.7];
  const SEGMENTS = 12;

  const evaluateCurve = (curveOffset: number) => {
    const cx = midX + nx * curveOffset;
    const cy = midY + ny * curveOffset;

    let pathHits = 0;
    if (nearObstacles.length > 0) {
      const curveMinX = Math.min(x1, cx, x2) - 14;
      const curveMaxX = Math.max(x1, cx, x2) + 14;
      const curveMinY = Math.min(y1, cy, y2) - 14;
      const curveMaxY = Math.max(y1, cy, y2) + 14;
      const curveObs: NodeRect[] = [];
      for (let i = 0; i < nearObstacles.length; i++) {
        const rect = nearObstacles[i];
        if (
          rect.x <= curveMaxX &&
          rect.x + rect.width >= curveMinX &&
          rect.y <= curveMaxY &&
          rect.y + rect.height >= curveMinY
        ) {
          curveObs.push(rect);
        }
      }
      if (curveObs.length > 0) {
        let prevX = x1;
        let prevY = y1;
        for (let s = 1; s <= SEGMENTS; s++) {
          const pt = evalQuadBezier(x1, y1, cx, cy, x2, y2, s / SEGMENTS);
          for (let i = 0; i < curveObs.length; i++) {
            if (segmentIntersectsRect(prevX, prevY, pt.x, pt.y, curveObs[i], 14)) {
              pathHits++;
            }
          }
          prevX = pt.x;
          prevY = pt.y;
        }
      }
    }

    let bestLabel = {
      t: 0.5,
      x: 0.25 * x1 + 0.5 * cx + 0.25 * x2,
      y: 0.25 * y1 + 0.5 * cy + 0.25 * y2,
      rect: {
        x: 0,
        y: 0,
        width: labelWidth,
        height: labelHeight,
      } as NodeRect,
      cardOverlaps: 0,
      labelOverlaps: 0,
      score: Infinity,
    };

    for (const t of labelTs) {
      const pt = evalQuadBezier(x1, y1, cx, cy, x2, y2, t);
      const lRect: NodeRect = {
        x: pt.x - labelWidth / 2,
        y: pt.y - labelHeight / 2,
        width: labelWidth,
        height: labelHeight,
      };
      let cardOverlaps = 0;
      let labelOverlaps = 0;

      if (labelWidth > 0) {
        for (let i = 0; i < nearObstacles.length; i++) {
          if (rectsOverlap(lRect, nearObstacles[i], 8)) cardOverlaps++;
        }
        for (let i = 0; i < nearPlacedLabels.length; i++) {
          if (rectsOverlap(lRect, nearPlacedLabels[i], 6)) labelOverlaps++;
        }
      }

      const lScore = cardOverlaps * 1000 + labelOverlaps * 180 + Math.abs(t - 0.5) * 18;
      if (lScore < bestLabel.score) {
        bestLabel = {
          t,
          x: pt.x,
          y: pt.y,
          rect: lRect,
          cardOverlaps,
          labelOverlaps,
          score: lScore,
        };
      }
      if (cardOverlaps === 0 && labelOverlaps === 0) break;
    }

    const totalScore =
      pathHits * 10000 +
      bestLabel.cardOverlaps * 2000 +
      bestLabel.labelOverlaps * 250 +
      Math.abs(curveOffset - baseOffset) * 0.45 +
      Math.abs(bestLabel.t - 0.5) * 20;

    return {
      curveOffset,
      cx,
      cy,
      pathHits,
      bestLabel,
      totalScore,
    };
  };

  let best = evaluateCurve(candidateOffsets[0]);
  if (best.pathHits === 0 && best.bestLabel.cardOverlaps === 0 && best.bestLabel.labelOverlaps === 0) {
    return {
      pathD:
        Math.abs(best.curveOffset) < 0.5
          ? `M ${x1} ${y1} L ${x2} ${y2}`
          : `M ${x1} ${y1} Q ${best.cx} ${best.cy} ${x2} ${y2}`,
      labelX: best.bestLabel.x,
      labelY: best.bestLabel.y,
      labelRect: best.bestLabel.rect,
      avoidedObstacle: false,
    };
  }

  for (let i = 1; i < candidateOffsets.length; i++) {
    const cand = evaluateCurve(candidateOffsets[i]);
    if (cand.totalScore < best.totalScore) {
      best = cand;
    }
    if (cand.pathHits === 0 && cand.bestLabel.cardOverlaps === 0 && cand.bestLabel.labelOverlaps === 0) {
      break;
    }
  }

  return {
    pathD:
      Math.abs(best.curveOffset) < 0.5
        ? `M ${x1} ${y1} L ${x2} ${y2}`
        : `M ${x1} ${y1} Q ${best.cx} ${best.cy} ${x2} ${y2}`,
    labelX: best.bestLabel.x,
    labelY: best.bestLabel.y,
    labelRect: best.bestLabel.rect,
    avoidedObstacle: Math.abs(best.curveOffset - baseOffset) > 0.5,
  };
}

/**
 * 规范化无向节点对键，并计算每条边在其节点对内的 (pairIndex, pairCount)，用于多重连线自动错开。
 */
export function indexParallelEdges<T extends { id: string }>(
  edges: readonly T[],
  getEndpoints: (edge: T) => [string, string]
): Map<string, { pairIndex: number; pairCount: number; flipSign: boolean }> {
  const groups = new Map<string, T[]>();
  for (const edge of edges) {
    const [a, b] = getEndpoints(edge);
    const key = a < b ? `${a}\0${b}` : `${b}\0${a}`;
    const list = groups.get(key);
    if (list) list.push(edge);
    else groups.set(key, [edge]);
  }

  const result = new Map<string, { pairIndex: number; pairCount: number; flipSign: boolean }>();
  for (const list of groups.values()) {
    const count = list.length;
    for (let i = 0; i < count; i++) {
      const edge = list[i];
      const [a, b] = getEndpoints(edge);
      result.set(edge.id, {
        pairIndex: i,
        pairCount: count,
        flipSign: a > b,
      });
    }
  }
  return result;
}

/**
 * 计算射线从矩形中心指向目标点时与矩形边界的交点。
 */
function intersectRectBoundary(
  rect: NodeRect,
  targetX: number,
  targetY: number
): Point2D {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const dx = targetX - cx;
  const dy = targetY - cy;

  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) {
    return { x: cx, y: cy };
  }

  const halfW = rect.width / 2;
  const halfH = rect.height / 2;
  const scaleX = Math.abs(dx) > 0.001 ? halfW / Math.abs(dx) : Infinity;
  const scaleY = Math.abs(dy) > 0.001 ? halfH / Math.abs(dy) : Infinity;
  const t = Math.min(scaleX, scaleY);

  return {
    x: cx + dx * t,
    y: cy + dy * t,
  };
}

/**
 * 计算两个节点矩形（角色卡或势力框）之间连线的边界交点，避免连线穿透卡片内部文字。
 */
export function computeNodeEdgeEndpoints(
  srcRect: NodeRect,
  dstRect: NodeRect
): EdgeEndpoints {
  const dstCx = dstRect.x + dstRect.width / 2;
  const dstCy = dstRect.y + dstRect.height / 2;
  const srcCx = srcRect.x + srcRect.width / 2;
  const srcCy = srcRect.y + srcRect.height / 2;

  const p1 = intersectRectBoundary(srcRect, dstCx, dstCy);
  const p2 = intersectRectBoundary(dstRect, srcCx, srcCy);

  return {
    x1: p1.x,
    y1: p1.y,
    x2: p2.x,
    y2: p2.y,
  };
}

/**
 * 计算两个势力包围盒之间连线的边界交点，避免势力关系线穿过内部人物卡片。
 */
export function computeFactionEdgeEndpoints(
  srcBox: NodeRect,
  dstBox: NodeRect
): EdgeEndpoints {
  return computeNodeEdgeEndpoints(srcBox, dstBox);
}

/**
 * 计算势力聚焦或单人一跳邻域聚焦时各元素的高亮可见集合。
 */
export function computeFocusVisibility(
  characters: readonly Character[],
  relations: readonly CharacterRelation[],
  factionRelations: readonly FactionRelation[],
  focus: CharacterGraphFocus
): FocusVisibility {
  const highlightedCharIds = new Set<string>();
  const highlightedRelIds = new Set<string>();
  const highlightedFactionNames = new Set<string>();
  const highlightedFactionRelIds = new Set<string>();

  if (focus.kind === 'none') {
    for (const c of characters) highlightedCharIds.add(c.id);
    for (const r of relations) highlightedRelIds.add(r.id);
    for (const c of characters) {
      const f = c.faction.trim();
      if (f) highlightedFactionNames.add(f);
    }
    for (const fr of factionRelations) highlightedFactionRelIds.add(fr.id);
    return {
      active: false,
      highlightedCharIds,
      highlightedRelIds,
      highlightedFactionNames,
      highlightedFactionRelIds,
    };
  }

  const charMap = new Map(characters.map((c) => [c.id, c]));

  if (focus.kind === 'faction') {
    const targetFaction = focus.faction.trim();
    if (!targetFaction) {
      return computeFocusVisibility(characters, relations, factionRelations, { kind: 'none' });
    }
    highlightedFactionNames.add(targetFaction);

    const coreIds = new Set<string>();
    for (const ch of characters) {
      if (ch.faction.trim() === targetFaction) {
        coreIds.add(ch.id);
        highlightedCharIds.add(ch.id);
      }
    }

    for (const rel of relations) {
      const srcIn = coreIds.has(rel.sourceId);
      const dstIn = coreIds.has(rel.targetId);
      if (srcIn || dstIn) {
        highlightedRelIds.add(rel.id);
        highlightedCharIds.add(rel.sourceId);
        highlightedCharIds.add(rel.targetId);
        const srcF = charMap.get(rel.sourceId)?.faction.trim();
        const dstF = charMap.get(rel.targetId)?.faction.trim();
        if (srcF) highlightedFactionNames.add(srcF);
        if (dstF) highlightedFactionNames.add(dstF);
      }
    }

    for (const fr of factionRelations) {
      const s = fr.sourceFaction.trim();
      const t = fr.targetFaction.trim();
      if (s === targetFaction || t === targetFaction) {
        highlightedFactionRelIds.add(fr.id);
        if (s) highlightedFactionNames.add(s);
        if (t) highlightedFactionNames.add(t);
      }
    }

    return {
      active: true,
      highlightedCharIds,
      highlightedRelIds,
      highlightedFactionNames,
      highlightedFactionRelIds,
    };
  }

  // focus.kind === 'character'
  const center = charMap.get(focus.characterId);
  if (!center) {
    return computeFocusVisibility(characters, relations, factionRelations, { kind: 'none' });
  }

  highlightedCharIds.add(center.id);
  const centerFaction = center.faction.trim();
  if (centerFaction) highlightedFactionNames.add(centerFaction);

  for (const rel of relations) {
    if (rel.sourceId === center.id || rel.targetId === center.id) {
      highlightedRelIds.add(rel.id);
      highlightedCharIds.add(rel.sourceId);
      highlightedCharIds.add(rel.targetId);
      const otherId = rel.sourceId === center.id ? rel.targetId : rel.sourceId;
      const otherFaction = charMap.get(otherId)?.faction.trim();
      if (otherFaction) highlightedFactionNames.add(otherFaction);
    }
  }

  if (centerFaction) {
    for (const fr of factionRelations) {
      const s = fr.sourceFaction.trim();
      const t = fr.targetFaction.trim();
      if (s === centerFaction || t === centerFaction) {
        highlightedFactionRelIds.add(fr.id);
      }
    }
  }

  return {
    active: true,
    highlightedCharIds,
    highlightedRelIds,
    highlightedFactionNames,
    highlightedFactionRelIds,
  };
}
