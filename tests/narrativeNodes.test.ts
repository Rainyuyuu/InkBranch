import assert from 'node:assert/strict';
import test from 'node:test';
import {
  stripLegacyWikiBrackets,
  validateAndNormalizeNovelData,
} from '../src/lib/novelSchema';
import {
  extractContextSentence,
  searchPriorMentions,
} from '../src/lib/priorMentionSearch';
import {
  compileEntityUnderlineMatcher,
  segmentManuscriptForUnderlines,
} from '../src/lib/manuscriptHighlight';
import {
  computeBookDashboardStats,
  formatSceneOutlineForWriting,
  getCharacterStateTimeline,
} from '../src/lib/storyAnalytics';
import {
  CARD_LAYOUT_H,
  CARD_W,
  computeBridgeCardPosition,
  computeRadiatedCardPosition,
} from '../src/components/canvas/canvasGeometry';
import {
  getPlotBreadcrumb,
  getPlotSpan,
  getPlotTreeIndex,
  isLeafPlotCard,
  isPlotCardEffectivelyCompleted,
  wouldCreatePlotCycle,
} from '../src/lib/plotTree';
import {
  createPlotCardEntity,
  mutateAddChildPlotCard,
  mutateCreateSceneVariant,
  mutateDeletePlotCard,
  mutateInsertBridgeCardOnEdge,
  mutateRadiatePlotCard,
  mutateReparentPlotCard,
} from '../src/store/novelMutations';
import type { NovelData, PlotCard } from '../src/types/novel';

function makeBaseNovel(): NovelData {
  return {
    schemaVersion: 1,
    meta: {
      id: 'book-narr-1',
      title: '潮汐钟表匠',
      subtitle: '',
      author: '测试作者',
      genre: '奇幻悬疑',
      logline: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    acts: [
      { id: 'act-1', name: '第一卷 · 停摆', timeframe: '朔夜', order: 0, description: '' },
      { id: 'act-2', name: '第二卷 · 暗流', timeframe: '满潮', order: 1, description: '' },
    ],
    tracks: [
      { id: 'trk-1', name: '主线', color: '#2B4C7E', order: 0, description: '' },
    ],
    plotCards: [
      {
        id: 'sc-legacy',
        title: '主钟停摆三秒',
        summary: '开场异象',
        beats: ['听见低频震动'],
        notes: '',
        actId: 'act-1',
        trackId: 'trk-1',
        order: 0,
        timeLabel: '朔夜 · 广场',
        status: 'draft',
        characterIds: ['ch-1'],
        worldIds: [],
        tags: [],
        position: { x: 0, y: 0 },
      },
      {
        id: 'sc-pending',
        title: '旧档局大追捕',
        summary: '待编章的明线节点',
        beats: [],
        notes: '',
        actId: 'act-1',
        trackId: 'trk-1',
        order: 1,
        timeLabel: '雨夜',
        status: 'idea',
        characterIds: ['ch-1', 'ch-2'],
        worldIds: [],
        tags: [],
        position: { x: 300, y: 0 },
      },
      {
        id: 'sc-offscreen',
        title: '议会密谋抽时',
        summary: '幕后签发放行令',
        beats: [],
        notes: '',
        actId: 'act-2',
        trackId: 'trk-1',
        order: 0,
        timeLabel: '阴昼',
        status: 'draft',
        characterIds: ['ch-2'],
        worldIds: [],
        tags: [],
        isOffscreen: true,
        stateChanges: [
          {
            id: 'st-off-1',
            characterId: 'ch-2',
            category: '立场',
            detail: '暗中授权抽时',
          },
        ],
        position: { x: 600, y: 0 },
      },
    ],
    plotEdges: [],
    canvasFrames: [],
    chapters: [
      {
        id: 'cap-1',
        title: '第一章 · 停摆三秒',
        order: 0,
        actId: 'act-1',
        sceneIds: ['sc-legacy'],
        status: 'draft',
        notes: '',
      },
    ],
    foreshadowings: [
      {
        id: 'fs-1',
        title: '放行令签名',
        summary: '',
        status: 'open',
        color: '#B84333',
        authorNote: '',
        milestones: [
          {
            id: 'm-1',
            sceneId: 'sc-offscreen',
            kind: 'plant',
            note: '顾怀章在幕后签署',
          },
        ],
      },
    ],
    characters: [
      {
        id: 'ch-1',
        name: '林深',
        alias: '',
        role: '主角',
        color: '#2B4C7E',
        archetype: '',
        age: '26',
        faction: '',
        summary: '',
        motivation: '',
        flaw: '',
        arc: '',
        fateInBranch: '',
        notes: '',
        tags: [],
        position: { x: 0, y: 0 },
      },
      {
        id: 'ch-2',
        name: '顾怀章',
        alias: '',
        role: '对立面',
        color: '#9E3A2F',
        archetype: '',
        age: '54',
        faction: '',
        summary: '',
        motivation: '',
        flaw: '',
        arc: '',
        fateInBranch: '',
        notes: '',
        tags: [],
        position: { x: 200, y: 0 },
      },
    ],
    relations: [],
    factionRelations: [],
    worldEntries: [],
  };
}

test('novelSchema: preserves isOffscreen: true, strips false/non-boolean, stays legacy-compatible', () => {
  const base = makeBaseNovel();
  const raw = {
    ...base,
    plotCards: [
      base.plotCards[0],
      {
        ...base.plotCards[1],
        isOffscreen: false,
      },
      {
        ...base.plotCards[2],
        isOffscreen: true,
      },
      {
        ...base.plotCards[0],
        id: 'sc-invalid',
        isOffscreen: 'yes',
      },
    ],
  };

  const normalized = validateAndNormalizeNovelData(raw);
  const legacy = normalized.plotCards[0];
  const explicitFalse = normalized.plotCards[1];
  const offscreen = normalized.plotCards[2];
  const invalidType = normalized.plotCards[3];

  assert.equal('isOffscreen' in legacy, false);
  assert.equal('isOffscreen' in explicitFalse, false);
  assert.equal('isOffscreen' in invalidType, false);
  assert.equal(offscreen.isOffscreen, true);
});

test('novelMutations: createPlotCardEntity and mutateCreateSceneVariant preserve isOffscreen', () => {
  const base = makeBaseNovel();
  const created = createPlotCardEntity(base, {
    title: '幕后暗算',
    isOffscreen: true,
  });
  assert.equal(created.isOffscreen, true);

  const regular = createPlotCardEntity(base, {
    title: '明线相遇',
  });
  assert.equal('isOffscreen' in regular, false);

  const { variant } = mutateCreateSceneVariant(base, 'sc-offscreen', { variantLabel: '二次循环' });
  assert.ok(variant);
  assert.equal(variant.isOffscreen, true);
});

test('storyAnalytics: offscreen nodes are excluded from unchaptered count but stay tracked everywhere else', () => {
  const base = makeBaseNovel();
  const stats = computeBookDashboardStats(base, {}, [], 4000, '2026-05-10');

  assert.equal(stats.totalScenesCount, 3);
  assert.equal(stats.offscreenScenesCount, 1);
  // sc-legacy is in cap-1; sc-pending is unchaptered; sc-offscreen is excluded
  assert.equal(stats.unchapteredScenesCount, 1);

  const ch2States = getCharacterStateTimeline('ch-2', base);
  assert.equal(ch2States.length, 1);
  assert.equal(ch2States[0].scene.id, 'sc-offscreen');
  assert.equal(ch2States[0].change.detail, '暗中授权抽时');

  assert.equal(stats.foreshadowingStats.total, 1);
  const ch2Rank = stats.topCharacters.find((c) => c.characterId === 'ch-2');
  assert.ok(ch2Rank);
  assert.equal(ch2Rank.appearances, 2);
});

test('storyAnalytics: formatSceneOutlineForWriting uses 【场景】 for onscreen/legacy and 【幕后暗线】 for offscreen', () => {
  const base = makeBaseNovel();
  const legacyCard: PlotCard = base.plotCards[0];
  const offscreenCard: PlotCard = base.plotCards[2];

  const legacyBrief = formatSceneOutlineForWriting(legacyCard, base);
  assert.ok(legacyBrief.startsWith('【场景】主钟停摆三秒'));

  const offscreenBrief = formatSceneOutlineForWriting(offscreenCard, base);
  assert.ok(offscreenBrief.startsWith('【幕后暗线】议会密谋抽时'));
});

function boxesOverlap(a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  return (
    a.x < b.x + CARD_W &&
    a.x + CARD_W > b.x &&
    a.y < b.y + CARD_LAYOUT_H &&
    a.y + CARD_LAYOUT_H > b.y
  );
}

test('canvasGeometry: computeRadiatedCardPosition fans out without overlap and clamps bounds', () => {
  const base = makeBaseNovel();
  const source: PlotCard = {
    ...base.plotCards[0],
    position: { x: 100, y: 120 },
  };
  const cards: PlotCard[] = [source];

  // Repeated 'after' radiations should never collide with each other or source
  for (let i = 0; i < 3; i += 1) {
    const pos = computeRadiatedCardPosition(source, 'after', cards);
    assert.ok(pos.x >= source.position.x + CARD_W);
    assert.ok(pos.y >= 24);
    for (const existing of cards) {
      assert.equal(boxesOverlap(pos, existing.position), false);
    }
    cards.push({ ...source, id: `rad-after-${i}`, position: pos });
  }

  // 'before' clamps safely to x >= 24 when source is near left edge
  const beforePos = computeRadiatedCardPosition(source, 'before', cards);
  assert.ok(beforePos.x >= 24);
  assert.ok(beforePos.y >= 24);
  for (const existing of cards) {
    assert.equal(boxesOverlap(beforePos, existing.position), false);
  }

  // 'branch' places below-right cleanly without overlap
  const branchPos = computeRadiatedCardPosition(source, 'branch', cards);
  assert.ok(branchPos.y > source.position.y + CARD_LAYOUT_H);
  for (const existing of cards) {
    assert.equal(boxesOverlap(branchPos, existing.position), false);
  }
});

test('canvasGeometry: computeBridgeCardPosition places at midpoint and avoids blocking card', () => {
  const base = makeBaseNovel();
  const src: PlotCard = { ...base.plotCards[0], position: { x: 100, y: 100 } };
  const dst: PlotCard = { ...base.plotCards[1], position: { x: 900, y: 100 } };

  const clearPos = computeBridgeCardPosition(src, dst, [src, dst]);
  assert.equal(clearPos.x, 500);
  assert.equal(clearPos.y, 100);

  const blocker: PlotCard = { ...base.plotCards[2], position: { x: 500, y: 100 } };
  const dodgedPos = computeBridgeCardPosition(src, dst, [src, dst, blocker]);
  assert.equal(boxesOverlap(dodgedPos, blocker.position), false);
  assert.ok(dodgedPos.x >= 24 && dodgedPos.y >= 24);
});

test('novelMutations: mutateRadiatePlotCard creates linked cards for after/before/branch and preserves offscreen', () => {
  const base = makeBaseNovel();

  // After from regular card
  const afterRes = mutateRadiatePlotCard(base, 'sc-legacy', {
    direction: 'after',
    position: { x: 420, y: 0 },
    edgeColor: '#123456',
  });
  assert.ok(afterRes.card);
  assert.ok(afterRes.edge);
  assert.equal(afterRes.edge.sourceId, 'sc-legacy');
  assert.equal(afterRes.edge.targetId, afterRes.card.id);
  assert.equal(afterRes.edge.dashed, false);
  assert.equal(afterRes.edge.color, '#123456');
  assert.equal(afterRes.card.actId, 'act-1');
  assert.equal(afterRes.card.trackId, 'trk-1');

  // Before from offscreen card preserves isOffscreen and reverses edge direction
  const beforeRes = mutateRadiatePlotCard(afterRes.data, 'sc-offscreen', {
    direction: 'before',
    position: { x: 180, y: 0 },
  });
  assert.ok(beforeRes.card);
  assert.ok(beforeRes.edge);
  assert.equal(beforeRes.card.isOffscreen, true);
  assert.equal(beforeRes.edge.sourceId, beforeRes.card.id);
  assert.equal(beforeRes.edge.targetId, 'sc-offscreen');

  // Branch creates dashed edge
  const branchRes = mutateRadiatePlotCard(beforeRes.data, 'sc-legacy', {
    direction: 'branch',
    position: { x: 200, y: 300 },
  });
  assert.ok(branchRes.card);
  assert.ok(branchRes.edge);
  assert.equal(branchRes.edge.sourceId, 'sc-legacy');
  assert.equal(branchRes.edge.targetId, branchRes.card.id);
  assert.equal(branchRes.edge.dashed, true);
});

test('novelMutations: mutateInsertBridgeCardOnEdge splits A->B into A->mid->B with proper actId handling', () => {
  const base = makeBaseNovel();
  const sameActData: NovelData = {
    ...base,
    plotEdges: [
      {
        id: 'e-same',
        sourceId: 'sc-legacy',
        targetId: 'sc-pending',
        label: '引出追捕',
        color: '#2B4C7E',
        dashed: true,
      },
      {
        id: 'e-cross',
        sourceId: 'sc-legacy',
        targetId: 'sc-offscreen',
        label: '跨卷关联',
        color: '#B84333',
        dashed: false,
      },
    ],
  };

  // Same act inherits actId
  const resSame = mutateInsertBridgeCardOnEdge(sameActData, 'e-same', {
    position: { x: 150, y: 0 },
  });
  assert.ok(resSame.card);
  assert.ok(resSame.edges);
  assert.equal(resSame.card.actId, 'act-1');
  assert.equal(resSame.edges[0].sourceId, 'sc-legacy');
  assert.equal(resSame.edges[0].targetId, resSame.card.id);
  assert.equal(resSame.edges[0].label, '引出追捕');
  assert.equal(resSame.edges[0].dashed, true);
  assert.equal(resSame.edges[1].sourceId, resSame.card.id);
  assert.equal(resSame.edges[1].targetId, 'sc-pending');
  assert.equal(resSame.edges[1].label, '');
  assert.equal(resSame.data.plotEdges.some((e) => e.id === 'e-same'), false);
  assert.equal(resSame.data.plotEdges.length, 3);

  // Cross-act leaves actId empty (free node)
  const resCross = mutateInsertBridgeCardOnEdge(resSame.data, 'e-cross', {
    position: { x: 300, y: 0 },
  });
  assert.ok(resCross.card);
  assert.equal(resCross.card.actId, '');
});

test('novelSchema: normalizes parentId, drops dangling/self links, and breaks 2/3-node cycles', () => {
  const base = makeBaseNovel();
  const c0 = base.plotCards[0];
  const raw: NovelData = {
    ...base,
    plotCards: [
      { ...c0, id: 'p-root', title: 'Root' },
      { ...c0, id: 'p-child', title: 'Child', parentId: 'p-root' },
      { ...c0, id: 'p-self', title: 'Self', parentId: 'p-self' },
      { ...c0, id: 'p-dangling', title: 'Dangling', parentId: 'missing-id' },
      { ...c0, id: 'cyc-a', title: 'A', parentId: 'cyc-b' },
      { ...c0, id: 'cyc-b', title: 'B', parentId: 'cyc-a' },
      { ...c0, id: 'cyc-1', title: '1', parentId: 'cyc-3' },
      { ...c0, id: 'cyc-2', title: '2', parentId: 'cyc-1' },
      { ...c0, id: 'cyc-3', title: '3', parentId: 'cyc-2' },
    ],
  };

  const normalized = validateAndNormalizeNovelData(raw);
  const byId = new Map(normalized.plotCards.map((c) => [c.id, c]));

  assert.equal(byId.get('p-root')?.parentId, undefined);
  assert.equal(byId.get('p-child')?.parentId, 'p-root');
  assert.equal(byId.get('p-self')?.parentId, undefined);
  assert.equal(byId.get('p-dangling')?.parentId, undefined);
  assert.equal(byId.get('cyc-a')?.parentId, undefined);
  assert.equal(byId.get('cyc-b')?.parentId, 'cyc-a');
  assert.equal(byId.get('cyc-1')?.parentId, undefined);
  assert.equal(byId.get('cyc-2')?.parentId, 'cyc-1');
  assert.equal(byId.get('cyc-3')?.parentId, 'cyc-2');
});

test('plotTree: WeakMap cache, breadcrumb, recursive completion (offscreen fallback), cycles & span', () => {
  const base = makeBaseNovel();
  const data: NovelData = {
    ...base,
    chapters: [
      { id: 'ch-a', title: '第1章', order: 0, sceneIds: ['leaf-1'], notes: '' },
      { id: 'ch-b', title: '第2章', order: 1, sceneIds: ['leaf-2'], notes: '' },
    ],
    plotCards: [
      { ...base.plotCards[0], id: 'arc', title: '大剧情', status: 'draft', actId: 'act-1' },
      { ...base.plotCards[0], id: 'sub', title: '中段', status: 'draft', parentId: 'arc', actId: 'act-1' },
      { ...base.plotCards[0], id: 'leaf-1', title: '细1', status: 'locked', parentId: 'sub', actId: 'act-1' },
      { ...base.plotCards[0], id: 'leaf-2', title: '细2', status: 'locked', parentId: 'sub', actId: 'act-2' },
      {
        ...base.plotCards[0],
        id: 'leaf-off',
        title: '幕后暗线子点',
        status: 'idea',
        isOffscreen: true,
        parentId: 'arc',
        actId: 'act-2',
      },
    ],
  };

  const idx1 = getPlotTreeIndex(data);
  const idx2 = getPlotTreeIndex(data);
  assert.equal(idx1, idx2);

  assert.deepEqual(
    getPlotBreadcrumb(data, 'leaf-1').map((c) => c.id),
    ['arc', 'sub', 'leaf-1']
  );
  assert.equal(isLeafPlotCard(data, 'arc'), false);
  assert.equal(isLeafPlotCard(data, 'leaf-1'), true);

  // Offscreen uncompleted child should NOT block onscreen parent completion
  const arcProg = idx1.progressById.get('arc');
  assert.ok(arcProg);
  assert.equal(arcProg.hasChildren, true);
  assert.equal(arcProg.done, 2);
  assert.equal(arcProg.total, 2);
  assert.equal(arcProg.isComplete, true);
  assert.equal(isPlotCardEffectivelyCompleted(data, 'arc'), true);

  assert.equal(wouldCreatePlotCycle(data, 'arc', 'leaf-1'), true);
  assert.equal(wouldCreatePlotCycle(data, 'leaf-1', 'arc'), false);

  const span = getPlotSpan(data, 'arc');
  assert.ok(span);
  assert.equal(span.startChapterIdx, 0);
  assert.equal(span.endChapterIdx, 1);
  assert.equal(span.startActIdx, 0);
  assert.equal(span.endActIdx, 1);
});

test('novelMutations: addChild, reparent cycle guard, delete promotes children, radiate/bridge preserve parentId', () => {
  const base = makeBaseNovel();
  const root = createPlotCardEntity(base, { title: 'Root', actId: 'act-1', trackId: 'tr-1' });
  let data: NovelData = { ...base, plotCards: [root], plotEdges: [] };

  const c1Res = mutateAddChildPlotCard(data, root.id, { title: 'Child 1' });
  assert.ok(c1Res.card);
  assert.equal(c1Res.card.parentId, root.id);
  data = c1Res.data;

  // Radiate preserves parentId
  const radRes = mutateRadiatePlotCard(data, c1Res.card.id, {
    direction: 'after',
    position: { x: 400, y: 100 },
  });
  assert.ok(radRes.card);
  assert.ok(radRes.edge);
  assert.equal(radRes.card.parentId, root.id);
  data = radRes.data;

  // Bridge preserves shared parentId
  const brRes = mutateInsertBridgeCardOnEdge(data, radRes.edge.id);
  assert.ok(brRes.card);
  assert.equal(brRes.card.parentId, root.id);
  data = brRes.data;

  // Grandchild + cycle block
  const gcRes = mutateAddChildPlotCard(data, c1Res.card.id, { title: 'Grandchild' });
  assert.ok(gcRes.card);
  data = gcRes.data;
  const blocked = mutateReparentPlotCard(data, root.id, gcRes.card.id);
  assert.equal(blocked, data);

  // Deleting child promotes grandchild up to root
  const afterDel = mutateDeletePlotCard(data, c1Res.card.id);
  const promoted = afterDel.plotCards.find((c) => c.id === gcRes.card!.id);
  assert.ok(promoted);
  assert.equal(promoted.parentId, root.id);

  // Deleting root promotes grandchild to top-level (undefined parentId)
  const afterDelRoot = mutateDeletePlotCard(afterDel, root.id);
  const topPromoted = afterDelRoot.plotCards.find((c) => c.id === gcRes.card!.id);
  assert.ok(topPromoted);
  assert.equal(topPromoted.parentId, undefined);
});

test('novelSchema: stripLegacyWikiBrackets & normalizePlotCards clean [[...]] without touching chapter draft', () => {
  assert.equal(
    stripLegacyWikiBrackets('林深拆解[[双面青铜怀表]]，看到[[地点/静音钟室|静音钟室]]'),
    '林深拆解双面青铜怀表，看到静音钟室'
  );
  assert.equal(stripLegacyWikiBrackets('普通文本没有链接'), '普通文本没有链接');

  const base = makeBaseNovel();
  const dirty: NovelData = {
    ...base,
    plotCards: [
      {
        ...base.plotCards[0],
        summary: '林深打开[[双面青铜怀表]]发现[[密室/静音钟室|静音钟室]]',
        notes: '提醒[[顾怀章]]出场',
        beats: ['拿到[[议会铜牌]]', '普通桥段'],
      },
    ],
    chapters: [
      {
        id: 'ch-raw',
        title: '第一章',
        order: 0,
        sceneIds: [base.plotCards[0].id],
        notes: '',
        draft: '正文保留[[双面青铜怀表]]原样不动。',
      },
    ],
  };

  const normalized = validateAndNormalizeNovelData(dirty);
  const p0 = normalized.plotCards[0];
  assert.equal(p0.summary, '林深打开双面青铜怀表发现静音钟室');
  assert.equal(p0.notes, '提醒顾怀章出场');
  assert.deepEqual(p0.beats, ['拿到议会铜牌', '普通桥段']);
  assert.equal(normalized.chapters?.[0].draft, '正文保留[[双面青铜怀表]]原样不动。');
});

test('priorMentionSearch: extractContextSentence and searchPriorMentions sort prior chapters first and strip frontmatter', () => {
  const sample = '前一句结束。林深摸出骨笛吹了一声，雾港瞬间安静。下一句开始。';
  const start = sample.indexOf('骨笛');
  assert.equal(
    extractContextSentence(sample, start, start + 2),
    '林深摸出骨笛吹了一声，雾港瞬间安静。'
  );

  const results = searchPriorMentions(
    '骨笛',
    [
      {
        id: 'c1',
        title: '第一章',
        order: 0,
        content: '---\ntags: [骨笛]\n---\n他在旧巷捡到一枚骨笛。',
      },
      {
        id: 'c2',
        title: '第二章',
        order: 1,
        content: '骨笛的裂纹在月光下泛红。后来又响了一次骨笛。',
      },
      {
        id: 'c4',
        title: '第四章',
        order: 3,
        content: '骨笛彻底碎裂。',
      },
    ],
    2
  );

  // Prior chapters first, descending (c2 before c1), then later chapters (c4)
  assert.deepEqual(
    results.map((r) => [r.chapterId, r.isPrior, r.totalHits]),
    [
      ['c2', true, 2],
      ['c1', true, 1],
      ['c4', false, 1],
    ]
  );
  assert.equal(results[1].snippets[0].match, '骨笛');
  assert.ok(!results[1].snippets[0].before.includes('tags:'));
  assert.deepEqual(searchPriorMentions('   ', [], 1), []);
  assert.deepEqual(searchPriorMentions('不存在的词', [{ id: 'c1', title: '第一章', order: 0, content: '林深走在雨夜。' }], 2), []);
});

test('manuscriptHighlight: longest-first matching, alias support, >=2 chars, character priority', () => {
  const chars = [
    {
      id: 'c1',
      name: '林深',
      alias: '阿深,小林 / 林',
      role: '主角',
      color: '#2B4C7E',
      archetype: '',
      age: '',
      faction: '',
      summary: '',
      motivation: '',
      flaw: '',
      arc: '',
      fateInBranch: '',
      notes: '',
      tags: [],
      position: { x: 0, y: 0 },
    },
    {
      id: 'c2',
      name: '甲',
      alias: '',
      role: '',
      color: '#000000',
      archetype: '',
      age: '',
      faction: '',
      summary: '',
      motivation: '',
      flaw: '',
      arc: '',
      fateInBranch: '',
      notes: '',
      tags: [],
      position: { x: 0, y: 0 },
    },
  ];
  const worlds = [
    {
      id: 'w1',
      title: '双面青铜怀表',
      category: '物品',
      summary: '',
      details: '',
      attributes: [],
      tags: [],
    },
    {
      id: 'w2',
      title: '怀表',
      category: '物品',
      summary: '',
      details: '',
      attributes: [],
      tags: [],
    },
    {
      id: 'w3',
      title: '林深',
      category: '碰撞测试',
      summary: '',
      details: '',
      attributes: [],
      tags: [],
    },
  ];

  const matcher = compileEntityUnderlineMatcher(chars, worlds);
  const segs = segmentManuscriptForUnderlines('阿深拿着双面青铜怀表，旁边甲和林深回头看怀表。', matcher);
  assert.deepEqual(
    segs.filter((s) => s.kind !== 'text').map((s) => [s.kind, s.text, s.id]),
    [
      ['character', '阿深', 'c1'],
      ['world', '双面青铜怀表', 'w1'],
      ['character', '林深', 'c1'],
      ['world', '怀表', 'w2'],
    ]
  );

  // Empty matcher / null matcher returns plain text
  const emptyMatcher = compileEntityUnderlineMatcher([], []);
  assert.equal(emptyMatcher.regex, null);
  assert.deepEqual(segmentManuscriptForUnderlines('普通文字', emptyMatcher), [
    { kind: 'text', text: '普通文字' },
  ]);
});
