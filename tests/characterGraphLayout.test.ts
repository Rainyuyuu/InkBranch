import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CHAR_NODE_H,
  CHAR_NODE_W,
  collectFactionSuggestions,
  computeAutoCharacterLayout,
  computeCurvedEdgeGeometry,
  computeFactionClusters,
  computeFactionEdgeEndpoints,
  computeFocusVisibility,
  computeNodeEdgeEndpoints,
  computeObstacleAwareEdgeGeometry,
  indexParallelEdges,
  rectsOverlap,
  segmentIntersectsRect,
  type NodeRect,
} from '../src/lib/characterGraphLayout';
import { NOVEL_DATA_TOP_LEVEL_KEYS, validateAndNormalizeNovelData } from '../src/lib/novelSchema';
import { semanticMergeNovelData } from '../src/lib/semanticMerge';
import {
  mutateAddFactionRelation,
  mutateBatchUpdateCharacterPositions,
  mutateDeleteFactionRelation,
  mutateUpdateFactionRelation,
} from '../src/store/novelMutations';
import type { Character, CharacterRelation, FactionRelation, NovelData, WorldEntry } from '../src/types/novel';

function makeChar(id: string, name: string, faction = '', x = 100, y = 100): Character {
  return {
    id,
    name,
    alias: '',
    role: '',
    color: '#2B4C7E',
    archetype: '',
    age: '',
    faction,
    summary: '',
    motivation: '',
    flaw: '',
    arc: '',
    fateInBranch: '',
    notes: '',
    tags: [],
    position: { x, y },
  };
}

function makeWorld(id: string, title: string, category = '势力'): WorldEntry {
  return {
    id,
    title,
    category,
    summary: '',
    details: '',
    attributes: [],
    tags: [],
  };
}

function makeBaseNovel(): NovelData {
  return {
    schemaVersion: 1,
    meta: {
      id: 'book-test',
      title: '测试书',
      subtitle: '',
      author: '',
      genre: '',
      logline: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    axisLabels: { columnLabel: '卷', rowLabel: '线' },
    acts: [],
    tracks: [],
    plotCards: [],
    plotEdges: [],
    canvasFrames: [],
    chapters: [],
    foreshadowings: [],
    characters: [
      makeChar('c1', '林深', '下城区', 100, 100),
      makeChar('c2', '白汐', '下城区', 280, 120),
      makeChar('c3', '顾怀章', '钟楼议会', 600, 100),
      makeChar('c4', '沈砚', '', 100, 400),
    ],
    relations: [
      {
        id: 'r1',
        sourceId: 'c1',
        targetId: 'c2',
        label: '同盟',
        color: '#0F766E',
        description: '',
      },
      {
        id: 'r2',
        sourceId: 'c1',
        targetId: 'c3',
        label: '宿敌',
        color: '#B84333',
        description: '',
      },
    ],
    factionRelations: [],
    worldEntries: [
      makeWorld('w1', '钟楼议会', '组织'),
      makeWorld('w2', '旧档局', '势力'),
    ],
  };
}

test('computeFactionClusters groups non-empty factions and links matching world entries', () => {
  const novel = makeBaseNovel();
  const clusters = computeFactionClusters(
    novel.characters,
    (c) => c.position,
    novel.worldEntries
  );
  assert.equal(clusters.length, 2);
  const lower = clusters.find((f) => f.name === '下城区');
  const council = clusters.find((f) => f.name === '钟楼议会');
  assert.ok(lower && council);
  assert.deepEqual(lower.characterIds, ['c1', 'c2']);
  assert.equal(lower.linkedWorldId, undefined);
  assert.deepEqual(council.characterIds, ['c3']);
  assert.equal(council.linkedWorldId, 'w1');
  assert.ok(lower.width >= 280 + CHAR_NODE_W - 100);
  assert.ok(lower.height >= 20 + CHAR_NODE_H);

  const suggestions = collectFactionSuggestions(novel.characters, novel.worldEntries);
  assert.ok(suggestions.includes('下城区'));
  assert.ok(suggestions.includes('钟楼议会'));
  assert.ok(suggestions.includes('旧档局'));
});

test('computeAutoCharacterLayout produces non-overlapping valid coordinates in both modes', () => {
  const chars = [
    makeChar('c1', '甲', 'A', 0, 0),
    makeChar('c2', '乙', 'A', 0, 0),
    makeChar('c3', '丙', 'A', 0, 0),
    makeChar('c4', '丁', 'B', 0, 0),
    makeChar('c5', '戊', 'B', 0, 0),
    makeChar('c6', '己', '', 0, 0),
  ];
  const rels: CharacterRelation[] = [
    { id: 'r1', sourceId: 'c1', targetId: 'c2', label: '', color: '#000', description: '' },
    { id: 'r2', sourceId: 'c1', targetId: 'c4', label: '', color: '#000', description: '' },
  ];

  for (const groupByFaction of [true, false]) {
    const positions = computeAutoCharacterLayout(chars, rels, { groupByFaction });
    const ids = chars.map((c) => c.id);
    assert.equal(Object.keys(positions).length, ids.length);
    for (let i = 0; i < ids.length; i++) {
      const a = positions[ids[i]];
      assert.ok(a.x >= 40 && a.y >= 40);
      for (let j = i + 1; j < ids.length; j++) {
        const b = positions[ids[j]];
        const overlapX = a.x < b.x + CHAR_NODE_W && a.x + CHAR_NODE_W > b.x;
        const overlapY = a.y < b.y + CHAR_NODE_H && a.y + CHAR_NODE_H > b.y;
        assert.equal(overlapX && overlapY, false, `nodes ${ids[i]} and ${ids[j]} overlapped`);
      }
    }
  }
});

test('computeCurvedEdgeGeometry separates parallel edges and preserves single straight edge', () => {
  const single = computeCurvedEdgeGeometry(0, 0, 200, 0, 0, 1);
  assert.equal(single.pathD, 'M 0 0 L 200 0');
  assert.equal(single.labelX, 100);
  assert.equal(single.labelY, 0);

  const e0 = computeCurvedEdgeGeometry(0, 0, 200, 0, 0, 2);
  const e1 = computeCurvedEdgeGeometry(0, 0, 200, 0, 1, 2);
  assert.ok(e0.pathD.includes('Q '));
  assert.ok(e1.pathD.includes('Q '));
  assert.notEqual(e0.labelY, e1.labelY);
  assert.ok(Math.abs(e0.labelY - e1.labelY) > 10);

  const idx = indexParallelEdges(
    [
      { id: 'a', sourceId: '1', targetId: '2' },
      { id: 'b', sourceId: '2', targetId: '1' },
    ],
    (e) => [e.sourceId, e.targetId]
  );
  assert.equal(idx.get('a')?.pairCount, 2);
  assert.equal(idx.get('b')?.pairCount, 2);
  assert.notEqual(idx.get('a')?.pairIndex, idx.get('b')?.pairIndex);
});

test('computeFactionEdgeEndpoints intersects box boundaries cleanly', () => {
  const boxA = { x: 0, y: 0, width: 200, height: 100 };
  const boxB = { x: 400, y: 0, width: 200, height: 100 };
  const ep = computeFactionEdgeEndpoints(boxA, boxB);
  assert.equal(ep.x1, 200);
  assert.equal(ep.y1, 50);
  assert.equal(ep.x2, 400);
  assert.equal(ep.y2, 50);
});

test('computeFocusVisibility computes faction and character 1-hop neighborhood correctly', () => {
  const novel = makeBaseNovel();
  const fRels: FactionRelation[] = [
    {
      id: 'fr1',
      sourceFaction: '下城区',
      targetFaction: '钟楼议会',
      label: '剥削',
      color: '#B84333',
      description: '',
    },
  ];

  const byFaction = computeFocusVisibility(novel.characters, novel.relations, fRels, {
    kind: 'faction',
    faction: '下城区',
  });
  assert.equal(byFaction.active, true);
  assert.ok(byFaction.highlightedCharIds.has('c1'));
  assert.ok(byFaction.highlightedCharIds.has('c2'));
  assert.ok(byFaction.highlightedCharIds.has('c3')); // linked via r2
  assert.equal(byFaction.highlightedCharIds.has('c4'), false);
  assert.ok(byFaction.highlightedFactionRelIds.has('fr1'));

  const byChar = computeFocusVisibility(novel.characters, novel.relations, fRels, {
    kind: 'character',
    characterId: 'c2',
  });
  assert.ok(byChar.highlightedCharIds.has('c2'));
  assert.ok(byChar.highlightedCharIds.has('c1'));
  assert.equal(byChar.highlightedCharIds.has('c3'), false);
  assert.ok(byChar.highlightedRelIds.has('r1'));
  assert.equal(byChar.highlightedRelIds.has('r2'), false);
});

test('faction relation mutations, batch position updates, schema, and semantic merge work together', () => {
  assert.ok(NOVEL_DATA_TOP_LEVEL_KEYS.includes('factionRelations'));

  let d = makeBaseNovel();
  // Self loop rejected
  assert.equal(mutateAddFactionRelation(d, '下城区', '下城区', '无效'), d);
  assert.equal(mutateAddFactionRelation(d, '  ', '钟楼议会', '无效'), d);

  d = mutateAddFactionRelation(d, '下城区', '钟楼议会', '对峙', '#B84333', true, '长期矛盾');
  assert.equal(d.factionRelations?.length, 1);
  const frId = d.factionRelations![0].id;
  assert.equal(d.factionRelations![0].label, '对峙');

  d = mutateUpdateFactionRelation(d, frId, { label: '暗战' });
  assert.equal(d.factionRelations![0].label, '暗战');

  d = mutateBatchUpdateCharacterPositions(d, {
    c1: { x: 10, y: 15 }, // clamped to >= 20
    c2: { x: 300.6, y: 200.4 },
  });
  assert.deepEqual(d.characters.find((c) => c.id === 'c1')?.position, { x: 20, y: 20 });
  assert.deepEqual(d.characters.find((c) => c.id === 'c2')?.position, { x: 301, y: 200 });

  // Schema normalizes missing factionRelations
  const rawWithout = { ...makeBaseNovel() } as Partial<NovelData>;
  delete rawWithout.factionRelations;
  const normalized = validateAndNormalizeNovelData(rawWithout);
  assert.deepEqual(normalized.factionRelations, []);

  // 3-way semantic merge preserves added factionRelations
  const base = makeBaseNovel();
  const theirs = mutateAddFactionRelation(base, '下城区', '钟楼议会', '休战');
  const { merged } = semanticMergeNovelData(base, base, theirs);
  assert.equal(merged.factionRelations?.length, 1);
  assert.equal(merged.factionRelations?.[0].label, '休战');

  d = mutateDeleteFactionRelation(d, frId);
  assert.equal(d.factionRelations?.length, 0);
});

test('computeObstacleAwareEdgeGeometry detours around intermediate card and keeps label clear (regression)', () => {
  // Exact screenshot scenario: 钟老(100,100) — 白汐(400,100) — 林深(700,100)
  const srcRect: NodeRect = { x: 100, y: 100, width: CHAR_NODE_W, height: CHAR_NODE_H };
  const midRect: NodeRect = { x: 400, y: 100, width: CHAR_NODE_W, height: CHAR_NODE_H };
  const dstRect: NodeRect = { x: 700, y: 100, width: CHAR_NODE_W, height: CHAR_NODE_H };

  const ep = computeNodeEdgeEndpoints(srcRect, dstRect);
  const geom = computeObstacleAwareEdgeGeometry(ep.x1, ep.y1, ep.x2, ep.y2, [midRect], {
    labelWidth: 84,
    labelHeight: 22,
  });

  assert.equal(geom.avoidedObstacle, true);
  assert.ok(geom.pathD.includes('Q '));
  assert.equal(rectsOverlap(geom.labelRect, midRect, 4), false);

  // Sample the quadratic bezier curve to ensure zero segments clip midRect
  const m = geom.pathD.match(/M ([\d.-]+) ([\d.-]+) Q ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/);
  assert.ok(m, 'expected quadratic Bezier path');
  const [, sx, sy, cx, cy, ex, ey] = m.map(Number);
  let px = sx;
  let py = sy;
  for (let i = 1; i <= 16; i++) {
    const t = i / 16;
    const u = 1 - t;
    const x = u * u * sx + 2 * u * t * cx + t * t * ex;
    const y = u * u * sy + 2 * u * t * cy + t * t * ey;
    assert.equal(segmentIntersectsRect(px, py, x, y, midRect, 0), false);
    px = x;
    py = y;
  }
});

test('5 single-member factions auto-layout avoids box overlap and keeps all routed labels clear', () => {
  const chars = [
    makeChar('c1', '钟老', '初代主钟'),
    makeChar('c2', '白汐', '旧港黑市'),
    makeChar('c3', '林深', '雾港下城'),
    makeChar('c4', '顾怀章', '钟楼议会高层'),
    makeChar('c5', '沈砚', '钟楼议会档案'),
  ];
  const rels: CharacterRelation[] = [
    { id: 'r1', sourceId: 'c1', targetId: 'c3', label: '养父与学徒', color: '#2B4C7E', description: '' },
    { id: 'r2', sourceId: 'c2', targetId: 'c3', label: '发小 / 线人', color: '#2B4C7E', description: '' },
    { id: 'r3', sourceId: 'c1', targetId: 'c4', label: '昔日同僚', color: '#6D597A', description: '' },
    { id: 'r4', sourceId: 'c4', targetId: 'c3', label: '理念对立', color: '#B84333', description: '' },
    { id: 'r5', sourceId: 'c4', targetId: 'c5', label: '上下级 / 猜忌', color: '#B45309', description: '' },
    { id: 'r6', sourceId: 'c5', targetId: 'c3', label: '永隔时差的挚爱', color: '#6D597A', description: '' },
  ];

  const positions = computeAutoCharacterLayout(chars, rels, { groupByFaction: true });
  const positionedChars = chars.map((c) => ({ ...c, position: positions[c.id] }));
  const clusters = computeFactionClusters(positionedChars, (c) => c.position, []);
  assert.equal(clusters.length, 5);

  // Zero faction box overlap
  for (let i = 0; i < clusters.length; i++) {
    for (let j = i + 1; j < clusters.length; j++) {
      assert.equal(
        rectsOverlap(clusters[i], clusters[j], 20),
        false,
        `faction boxes ${clusters[i].name} and ${clusters[j].name} too close or overlapping`
      );
    }
  }

  // Routed edge labels do not overlap any third-party character card
  const rectById = new Map<string, NodeRect>(
    positionedChars.map((c) => [c.id, { x: c.position.x, y: c.position.y, width: CHAR_NODE_W, height: CHAR_NODE_H }])
  );
  const placedLabels: NodeRect[] = [];
  for (const r of rels) {
    const sr = rectById.get(r.sourceId)!;
    const dr = rectById.get(r.targetId)!;
    const obstacles: NodeRect[] = [];
    for (const [id, rect] of rectById.entries()) {
      if (id !== r.sourceId && id !== r.targetId) obstacles.push(rect);
    }
    const ep = computeNodeEdgeEndpoints(sr, dr);
    const geom = computeObstacleAwareEdgeGeometry(ep.x1, ep.y1, ep.x2, ep.y2, obstacles, {
      labelWidth: r.label.length * 12 + 22,
      labelHeight: 22,
      placedLabels,
    });
    for (const obs of obstacles) {
      assert.equal(
        rectsOverlap(geom.labelRect, obs, 2),
        false,
        `label "${r.label}" overlapped another card`
      );
    }
    placedLabels.push(geom.labelRect);
  }
});

test('computeObstacleAwareEdgeGeometry detours accurately with 150+ distractor obstacles', () => {
  const blocker: NodeRect = { x: 260, y: 80, width: CHAR_NODE_W, height: CHAR_NODE_H };
  const distractors: NodeRect[] = [];
  for (let i = 0; i < 160; i++) {
    distractors.push({
      x: 2000 + (i % 16) * 260,
      y: 2000 + Math.floor(i / 16) * 180,
      width: CHAR_NODE_W,
      height: CHAR_NODE_H,
    });
  }
  const obstacles = [blocker, ...distractors];
  const geom = computeObstacleAwareEdgeGeometry(100, 120, 620, 120, obstacles, {
    labelWidth: 72,
    labelHeight: 22,
  });
  assert.equal(geom.avoidedObstacle, true, 'Must still detour around blocker with envelope pre-filtering');
  assert.equal(rectsOverlap(geom.labelRect, blocker, 2), false, 'Label must not overlap blocker');
});

test('computeObstacleAwareEdgeGeometry fastMode emits base curve and midpoint label', () => {
  const blocker: NodeRect = { x: 260, y: 80, width: CHAR_NODE_W, height: CHAR_NODE_H };
  const geom = computeObstacleAwareEdgeGeometry(100, 120, 500, 120, [blocker], {
    pairIndex: 0,
    pairCount: 1,
    labelWidth: 64,
    labelHeight: 22,
    fastMode: true,
  });
  assert.equal(geom.avoidedObstacle, false);
  assert.equal(geom.pathD, 'M 100 120 L 500 120');
  assert.equal(geom.labelX, 300);
  assert.equal(geom.labelY, 120);
});
