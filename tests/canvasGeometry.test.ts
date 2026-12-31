import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CARD_LAYOUT_H,
  CARD_W,
  EDGE_LABEL_MAX_W,
  EDGE_LABEL_MIN_W,
  LAYOUT_COL_STEP_X,
  LAYOUT_ROW_GAP_Y,
  LAYOUT_STACK_GAP_Y,
  computeAutoLayoutPositions,
  computeRoutedEdges,
  computeSmartBezier,
  estimateEdgeLabelWidth,
  sampleCubicBezier,
  type CardRect,
} from '../src/components/canvas/canvasGeometry';
import type { PlotCard, PlotEdge, TimelineAct, TimelineTrack } from '../src/types/novel';

function makeRect(id: string, x: number, y: number, height = CARD_LAYOUT_H): CardRect {
  return { id, x, y, width: CARD_W, height };
}

function makeEdge(id: string, sourceId: string, targetId: string, label = ''): PlotEdge {
  return {
    id,
    sourceId,
    targetId,
    label,
    color: '#2B4C7E',
  };
}

function rectOverlapArea(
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

test('measured card heights drive exact horizontal and vertical port coordinates', () => {
  const srcPos = { x: 100, y: 100 };
  const dstHoriz = { x: 560, y: 100 };
  const horiz = computeSmartBezier(srcPos, dstHoriz, {
    srcHeight: 220,
    tgtHeight: 160,
  });

  assert.equal(horiz.srcSide, 'right');
  assert.equal(horiz.tgtSide, 'left');
  assert.equal(horiz.bezier.p0.x, 100 + CARD_W);
  assert.equal(horiz.bezier.p0.y, 100 + 220 / 2);
  assert.equal(horiz.bezier.p3.x, 560);
  assert.equal(horiz.bezier.p3.y, 100 + 160 / 2);

  // Vertical connection: source bottom port must sit at src.y + srcHeight (not hardcoded 148)
  const dstVert = { x: 100, y: 420 };
  const vert = computeSmartBezier(srcPos, dstVert, {
    srcHeight: 236,
    tgtHeight: 190,
  });

  assert.equal(vert.srcSide, 'bottom');
  assert.equal(vert.tgtSide, 'top');
  assert.equal(vert.bezier.p0.x, 100 + CARD_W / 2);
  assert.equal(vert.bezier.p0.y, 100 + 236);
  assert.equal(vert.bezier.p3.x, 100 + CARD_W / 2);
  assert.equal(vert.bezier.p3.y, 420);
});

test('cross-column horizontal edge automatically detours around intermediate blocking card', () => {
  const col1 = makeRect('c1', 90, 96, 184);
  const col2Blocker = makeRect('c2', 90 + LAYOUT_COL_STEP_X, 96, 184);
  const col3 = makeRect('c3', 90 + LAYOUT_COL_STEP_X * 2, 96, 184);
  const obstacles = [col1, col2Blocker, col3];

  const routed = computeSmartBezier(
    { x: col1.x, y: col1.y },
    { x: col3.x, y: col3.y },
    {
      srcHeight: col1.height,
      tgtHeight: col3.height,
      sourceId: col1.id,
      targetId: col3.id,
      obstacles,
    }
  );

  assert.equal(routed.detoured, true, 'Cross-column edge should detour around col2');

  const samples = sampleCubicBezier(routed.bezier, 40, 0.02, 0.98);
  for (const pt of samples) {
    const insideBlocker =
      pt.x >= col2Blocker.x &&
      pt.x <= col2Blocker.x + col2Blocker.width &&
      pt.y >= col2Blocker.y &&
      pt.y <= col2Blocker.y + col2Blocker.height;
    assert.equal(
      insideBlocker,
      false,
      `Detoured sample (${pt.x.toFixed(1)}, ${pt.y.toFixed(1)}) must not fall inside blocker card`
    );
  }

  // Verify comfortable clearance (>= 28px) at the horizontal midpoint above/below the blocker
  const clearanceAbove = col2Blocker.y - routed.midY;
  const clearanceBelow = routed.midY - (col2Blocker.y + col2Blocker.height);
  assert.ok(
    Math.max(clearanceAbove, clearanceBelow) >= 28,
    `Expected >= 28px vertical clearance around blocker, got above=${clearanceAbove.toFixed(1)}, below=${clearanceBelow.toFixed(1)}`
  );
});

test('bidirectional reciprocal edges (A->B and B->A) separate both curves and label centers', () => {
  const cardA = makeRect('a', 90, 120, 184);
  const cardB = makeRect('b', 90 + LAYOUT_COL_STEP_X, 120, 184);
  const rectMap = new Map<string, CardRect>([
    [cardA.id, cardA],
    [cardB.id, cardB],
  ]);

  const edges = [
    makeEdge('e-ab', 'a', 'b', '触发调查'),
    makeEdge('e-ba', 'b', 'a', '反向追查'),
  ];

  const routed = computeRoutedEdges(edges, rectMap);
  assert.equal(routed.length, 2);

  const ab = routed.find((r) => r.edge.id === 'e-ab')!;
  const ba = routed.find((r) => r.edge.id === 'e-ba')!;

  assert.notEqual(ab.bezier.pathD, ba.bezier.pathD, 'Reciprocal paths must be distinct');
  assert.ok(
    Math.abs(ab.bezier.midY - ba.bezier.midY) >= 40,
    `Reciprocal curve midpoints should separate clearly, got deltaY=${Math.abs(ab.bezier.midY - ba.bezier.midY).toFixed(1)}`
  );

  assert.ok(ab.labelBox && ba.labelBox);
  const labelDist = Math.hypot(
    ab.labelBox.cx - ba.labelBox.cx,
    ab.labelBox.cy - ba.labelBox.cy
  );
  assert.ok(labelDist >= 24, `Reciprocal label centers must not overlap (dist=${labelDist.toFixed(1)})`);

  const labelOverlap = rectOverlapArea(
    ab.labelBox.x,
    ab.labelBox.y,
    ab.labelBox.width,
    ab.labelBox.height,
    ba.labelBox.x,
    ba.labelBox.y,
    ba.labelBox.width,
    ba.labelBox.height
  );
  assert.equal(labelOverlap, 0, 'Reciprocal edge labels must not overlap each other');
});

test('multiple fan-out edges spread ports cleanly and place labels without overlapping cards or peer labels', () => {
  const src = makeRect('src', 90, 260, 184);
  const t1 = makeRect('t1', 90 + LAYOUT_COL_STEP_X, 96, 184);
  const t2 = makeRect('t2', 90 + LAYOUT_COL_STEP_X, 310, 184);
  const t3 = makeRect('t3', 90 + LAYOUT_COL_STEP_X, 520, 184);
  const cards = [src, t1, t2, t3];
  const rectMap = new Map(cards.map((c) => [c.id, c]));

  const edges = [
    makeEdge('e1', 'src', 't1', '线索分支一'),
    makeEdge('e2', 'src', 't2', '主线推进二'),
    makeEdge('e3', 'src', 't3', '伏笔回收三'),
  ];

  const routed = computeRoutedEdges(edges, rectMap, cards);
  assert.equal(routed.length, 3);

  // Source right-side port anchors should be spread apart (not stacked on the same y)
  const srcYs = routed.map((r) => r.bezier.bezier.p0.y).sort((a, b) => a - b);
  assert.ok(srcYs[1] - srcYs[0] >= 16, `Expected spread between ports 0 and 1, got ${srcYs}`);
  assert.ok(srcYs[2] - srcYs[1] >= 16, `Expected spread between ports 1 and 2, got ${srcYs}`);

  // No label box overlaps any card or any other label box
  const boxes = routed.map((r) => r.labelBox!);
  for (let i = 0; i < boxes.length; i += 1) {
    const b = boxes[i];
    for (const c of cards) {
      const cardOverlap = rectOverlapArea(b.x, b.y, b.width, b.height, c.x, c.y, c.width, c.height);
      assert.equal(cardOverlap, 0, `Label ${i} must not overlap card ${c.id}`);
    }
    for (let j = i + 1; j < boxes.length; j += 1) {
      const other = boxes[j];
      const peerOverlap = rectOverlapArea(
        b.x,
        b.y,
        b.width,
        b.height,
        other.x,
        other.y,
        other.width,
        other.height
      );
      assert.equal(peerOverlap, 0, `Label ${i} and label ${j} must not overlap`);
    }
  }
});

test('CJK and ASCII edge label width estimation is proportional and bounded', () => {
  assert.equal(estimateEdgeLabelWidth(''), 0);
  assert.equal(estimateEdgeLabelWidth('   '), 0);

  const shortW = estimateEdgeLabelWidth('因');
  assert.ok(shortW >= EDGE_LABEL_MIN_W, 'Short label respects minimum pill width');

  const ascii6 = estimateEdgeLabelWidth('causal');
  const cjk6 = estimateEdgeLabelWidth('因果关联线索');
  assert.ok(
    cjk6 > ascii6 + 20,
    `6 CJK chars (${cjk6}px) should be clearly wider than 6 ASCII chars (${ascii6}px)`
  );

  // 12 CJK chars should still comfortably fit within the 192px inter-column gap
  const cjk12 = estimateEdgeLabelWidth('主角发现密室暗格引发追杀');
  assert.ok(cjk12 <= 192, `12 CJK label (${cjk12}px) fits inside 192px column gap`);

  const veryLong = estimateEdgeLabelWidth('这是一段非常非常非常长的连线说明文字用于验证最大胶囊宽度上限裁剪');
  assert.equal(veryLong, EDGE_LABEL_MAX_W, 'Very long label caps at EDGE_LABEL_MAX_W');
});

test('auto-layout uses generous spacing constants for clean edges and labels', () => {
  assert.equal(LAYOUT_COL_STEP_X, 456);
  assert.equal(LAYOUT_COL_STEP_X - CARD_W, 192);
  assert.equal(LAYOUT_ROW_GAP_Y, 96);
  assert.equal(LAYOUT_STACK_GAP_Y, 56);

  const acts: TimelineAct[] = [
    { id: 'act-1', name: 'Act 1', timeframe: '', order: 0, description: '' },
    { id: 'act-2', name: 'Act 2', timeframe: '', order: 1, description: '' },
  ];
  const tracks: TimelineTrack[] = [
    { id: 't-1', name: 'Main', color: '#2B4C7E', order: 0, description: '' },
    { id: 't-2', name: 'Sub', color: '#B45309', order: 1, description: '' },
  ];
  const baseCard = {
    summary: '',
    beats: [],
    notes: '',
    timeLabel: '',
    status: 'draft' as const,
    characterIds: [],
    worldIds: [],
    tags: [],
    position: { x: 0, y: 0 },
  };
  const cards: PlotCard[] = [
    { ...baseCard, id: 'p1', title: 'P1', actId: 'act-1', trackId: 't-1', order: 0 },
    { ...baseCard, id: 'p2', title: 'P2', actId: 'act-2', trackId: 't-1', order: 0 },
    { ...baseCard, id: 'p3', title: 'P3', actId: 'act-1', trackId: 't-2', order: 0 },
  ];

  const pos = computeAutoLayoutPositions(acts, tracks, cards);
  assert.equal(pos.get('p2')!.x - (pos.get('p1')!.x + CARD_W), 192);
  assert.equal(pos.get('p3')!.y - (pos.get('p1')!.y + CARD_LAYOUT_H), 96);
});

test('computeRoutedEdges spatial index detours accurately with 200+ distractor cards', () => {
  const col1 = makeRect('c1', 90, 96, 184);
  const col2Blocker = makeRect('c2', 90 + LAYOUT_COL_STEP_X, 96, 184);
  const col3 = makeRect('c3', 90 + LAYOUT_COL_STEP_X * 2, 96, 184);
  const distractors: CardRect[] = [];
  for (let i = 0; i < 240; i += 1) {
    distractors.push(makeRect(`d-${i}`, 2000 + (i % 16) * 340, 2000 + Math.floor(i / 16) * 260, 184));
  }
  const all = [col1, col2Blocker, col3, ...distractors];
  const rectMap = new Map(all.map((c) => [c.id, c]));
  const edges = [makeEdge('e-cross', 'c1', 'c3', '跨列避障连线')];

  const t0 = performance.now();
  const routed = computeRoutedEdges(edges, rectMap, all);
  const elapsed = performance.now() - t0;

  assert.equal(routed.length, 1);
  assert.equal(routed[0].bezier.detoured, true, 'Must still detour around blocker with spatial grid');
  assert.ok(routed[0].labelBox, 'Label box must be computed');
  assert.ok(elapsed < 100, `Spatial-indexed routing should be fast, took ${elapsed.toFixed(1)}ms`);

  // Verify label does not overlap blocker or endpoints
  const lb = routed[0].labelBox!;
  for (const c of [col1, col2Blocker, col3]) {
    assert.equal(rectOverlapArea(lb.x, lb.y, lb.width, lb.height, c.x, c.y, c.width, c.height), 0);
  }
});

test('computeRoutedEdges fastMode preserves reciprocal separation and produces valid labels', () => {
  const cardA = makeRect('a', 90, 120, 184);
  const cardB = makeRect('b', 90 + LAYOUT_COL_STEP_X, 120, 184);
  const rectMap = new Map<string, CardRect>([
    [cardA.id, cardA],
    [cardB.id, cardB],
  ]);
  const edges = [
    makeEdge('e-ab', 'a', 'b', '正向'),
    makeEdge('e-ba', 'b', 'a', '反向'),
  ];

  const routed = computeRoutedEdges(edges, rectMap, [cardA, cardB], { fastMode: true });
  assert.equal(routed.length, 2);
  const ab = routed.find((r) => r.edge.id === 'e-ab')!;
  const ba = routed.find((r) => r.edge.id === 'e-ba')!;
  assert.notEqual(ab.bezier.pathD, ba.bezier.pathD, 'fastMode must still separate reciprocal edges');
  assert.equal(ab.bezier.detoured, false, 'fastMode skips obstacle detouring');
  assert.ok(ab.labelBox && ba.labelBox, 'fastMode must still emit midpoint labels');
});
