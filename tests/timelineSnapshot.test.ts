import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMO_BASE_NOVEL, createBlankNovel } from '../src/data/demoNovel';
import { validateAndNormalizeNovelData } from '../src/lib/novelSchema';
import {
  resolveCharacterFactionAtSnapshot,
  resolveRelationAtSnapshot,
} from '../src/lib/relationTimeline';
import {
  buildStoryEvolutionMatrix,
  buildStoryTimelineStops,
  computeStoryTimelineSnapshot,
} from '../src/lib/storyTimelineSnapshot';

test('buildStoryTimelineStops filters key event plots and preserves monotonic act maxChronoIndex', () => {
  const stops = buildStoryTimelineStops(DEMO_BASE_NOVEL);
  assert.equal(stops.actStops.length, 4);
  // act-4 has no plots yet, so it should inherit act-3's maxChronoIndex instead of dropping to -1
  assert.equal(
    stops.actStops[3].maxChronoIndex,
    stops.actStops[2].maxChronoIndex
  );
  assert.ok(stops.actStops[0].changeCount > 0);

  // plot-3-a and plot-3-b have no stateChanges / worldStateChanges / foreshadowing / map pin triggers
  const plotStopIds = stops.plotStops.map((p) => p.id);
  assert.ok(plotStopIds.includes('plot-1'));
  assert.ok(plotStopIds.includes('plot-2'));
  assert.ok(plotStopIds.includes('plot-4'));
  assert.ok(plotStopIds.includes('plot-5'));

  // Empty-events fallback: keeps up to 30 plots usable
  const blank = createBlankNovel();
  blank.acts = [{ id: 'a1', name: '第一卷', timeframe: '', order: 0, description: '' }];
  blank.tracks = [{ id: 't1', name: '主线', color: '#2B4C7E', order: 0, description: '' }];
  blank.plotCards = [
    {
      id: 'p-only',
      title: '纯过渡',
      summary: '',
      beats: [],
      notes: '',
      actId: 'a1',
      trackId: 't1',
      order: 0,
      timeLabel: '',
      status: 'idea',
      characterIds: [],
      worldIds: [],
      tags: [],
      position: { x: 0, y: 0 },
    },
  ];
  const fallbackStops = buildStoryTimelineStops(blank);
  assert.equal(fallbackStops.plotStops.length, 1);
  assert.equal(fallbackStops.plotStops[0].id, 'p-only');
});

test('computeStoryTimelineSnapshot enforces anti-spoiler projection across cast, lore, clues, and maps', () => {
  // 1. At act-1: plot-1 & plot-2 only; no plot-4 or plot-5 spoilers
  const atAct1 = computeStoryTimelineSnapshot(DEMO_BASE_NOVEL, {
    mode: 'act',
    targetId: 'act-1',
  });
  assert.equal(atAct1.isLatest, false);
  const linAct1 = atAct1.charSnapshotById.get('char-linshen')!;
  assert.equal(linAct1.hasAppeared, true);
  assert.equal(linAct1.totalChangesUpToCursor, 3); // sc-1, sc-2, sc-3
  const shenAct1 = atAct1.charSnapshotById.get('char-shenyan')!;
  assert.equal(shenAct1.hasAppeared, false);

  const ruleAct1 = atAct1.worldSnapshotById.get('world-rule-tide')!;
  assert.equal(ruleAct1.totalChangesUpToCursor, 1);
  assert.equal(ruleAct1.latestCategories[0].latestDetail, '主钟首次停摆三秒，下城出现瞬间白发“失时症”死者');

  const silenceAct1 = atAct1.worldSnapshotById.get('world-silence-room')!;
  assert.equal(silenceAct1.totalChangesUpToCursor, 0);

  // Map pin status at act-1:
  // pin-demo-square -> plot-1 (in act-1 -> triggered-now)
  // pin-sr-pendulum -> plot-5 (in act-3 -> upcoming)
  const squarePin = atAct1.pinStateByKey.get('world-lowtown::pin-demo-square')!;
  assert.equal(squarePin.status, 'triggered-now');
  const pendulumPin = atAct1.pinStateByKey.get('world-silence-room::pin-sr-pendulum')!;
  assert.equal(pendulumPin.status, 'upcoming');

  // 2. At plot-2: plot-1 is active (not current), plot-2 triggered now
  const atPlot2 = computeStoryTimelineSnapshot(DEMO_BASE_NOVEL, {
    mode: 'plot',
    targetId: 'plot-2',
  });
  assert.equal(atPlot2.pinStateByKey.get('world-lowtown::pin-demo-square')!.status, 'active');
  assert.ok(atPlot2.stepWorldChanges.some((c) => c.entityId === 'world-watch'));

  // 3. At latest: all changes visible, no upcoming pins
  const latest = computeStoryTimelineSnapshot(DEMO_BASE_NOVEL, {
    mode: 'plot',
    targetId: null,
  });
  assert.equal(latest.isLatest, true);
  assert.equal(
    latest.worldSnapshotById.get('world-rule-tide')!.totalChangesUpToCursor,
    2
  );
  assert.equal(
    latest.pinStateByKey.get('world-silence-room::pin-sr-pendulum')!.status,
    'active'
  );
});

test('computeStoryTimelineSnapshot health checks catch logic issues accurately', () => {
  const d = createBlankNovel();
  d.acts = [
    { id: 'a1', name: '卷一', timeframe: '', order: 0, description: '' },
    { id: 'a2', name: '卷二', timeframe: '', order: 1, description: '' },
    { id: 'a3', name: '卷三', timeframe: '', order: 2, description: '' },
  ];
  d.tracks = [{ id: 't1', name: '主线', color: '#2B4C7E', order: 0, description: '' }];
  d.characters = [
    {
      id: 'c1',
      name: '主角',
      alias: '',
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
  ];
  d.worldEntries = [
    {
      id: 'w1',
      title: '古镜',
      category: '物品',
      summary: '',
      details: '',
      attributes: [],
      tags: [],
      mapImage: 'data:image/svg+xml;utf8,<svg/>',
      mapPins: [
        {
          id: 'pin-broken',
          x: 50,
          y: 50,
          label: '断链钉点',
          color: '#B84333',
          targetKind: 'plot',
          targetId: 'deleted-plot',
        },
      ],
    },
  ];
  d.plotCards = [
    {
      id: 'p1',
      title: '早场',
      summary: '',
      beats: [],
      notes: '',
      actId: 'a1',
      trackId: 't1',
      order: 0,
      timeLabel: '',
      status: 'draft',
      characterIds: [], // intentionally omits c1 -> orphan-state-change
      worldIds: ['w1'],
      tags: [],
      stateChanges: [{ id: 'sc1', characterId: 'c1', category: '伤势', detail: '骨折' }],
      worldStateChanges: [{ id: 'wsc1', worldId: 'w1', category: '状态', detail: '开裂' }],
      position: { x: 0, y: 0 },
    },
    {
      id: 'p2',
      title: '晚场',
      summary: '',
      beats: [],
      notes: '',
      actId: 'a3',
      trackId: 't1',
      order: 0,
      timeLabel: '',
      status: 'draft',
      characterIds: [],
      worldIds: [],
      tags: [],
      position: { x: 100, y: 0 },
    },
  ];
  d.foreshadowings = [
    {
      id: 'f-inverted',
      title: '倒置伏笔',
      summary: '',
      status: 'open',
      color: '#B84333',
      authorNote: '',
      milestones: [
        { id: 'm1', sceneId: 'p1', kind: 'payoff', note: '提前回收' },
        { id: 'm2', sceneId: 'p2', kind: 'plant', note: '后来才埋' },
      ],
    },
    {
      id: 'f-stale',
      title: '久未推进伏笔',
      summary: '',
      status: 'open',
      color: '#A87124',
      authorNote: '',
      milestones: [{ id: 'm3', sceneId: 'p1', kind: 'plant', note: '卷一埋下' }],
    },
  ];

  const snap = computeStoryTimelineSnapshot(d, { mode: 'plot', targetId: null });
  const kinds = new Set(snap.issues.map((i) => i.kind));
  assert.ok(kinds.has('broken-map-pin'));
  assert.ok(kinds.has('orphan-state-change'));
  assert.ok(kinds.has('payoff-before-plant'));
  assert.ok(kinds.has('stale-foreshadowing'));
  assert.ok(kinds.has('dormant-entity'));
});

test('buildStoryEvolutionMatrix organizes characters, world lore, and foreshadowings across acts', () => {
  const matrix = buildStoryEvolutionMatrix(DEMO_BASE_NOVEL);
  assert.equal(matrix.acts.length, 4);
  assert.equal(matrix.unassignedCount, 0);

  // Characters & world lore with dynamic events appear; untouched entities are excluded
  const linRow = matrix.rows.find((r) => r.kind === 'character' && r.entityId === 'char-linshen');
  assert.ok(linRow);
  assert.equal(linRow.cellsByActId['act-1']?.length, 3);
  assert.equal(linRow.cellsByActId['act-2']?.length, 1);

  const watchRow = matrix.rows.find((r) => r.kind === 'world' && r.entityId === 'world-watch');
  assert.ok(watchRow);
  assert.equal(watchRow.cellsByActId['act-1']?.length, 1);
  assert.equal(watchRow.cellsByActId['act-3']?.length, 1);

  const baixiRow = matrix.rows.find((r) => r.kind === 'character' && r.entityId === 'char-baixi');
  assert.equal(baixiRow, undefined);

  // Grouping order: characters -> world -> foreshadowings
  const kinds = matrix.rows.map((r) => r.kind);
  const firstWorld = kinds.indexOf('world');
  const firstFore = kinds.indexOf('foreshadowing');
  assert.ok(firstWorld > 0);
  if (firstFore !== -1) {
    assert.ok(firstFore > firstWorld);
  }
});

test('relationTimeline resolves dynamic faction shifts, relation stages, and schema normalization', () => {
  const act1 = computeStoryTimelineSnapshot(DEMO_BASE_NOVEL, { mode: 'act', targetId: 'act-1' });
  const plot3 = computeStoryTimelineSnapshot(DEMO_BASE_NOVEL, { mode: 'plot', targetId: 'plot-3' });
  const plot4 = computeStoryTimelineSnapshot(DEMO_BASE_NOVEL, { mode: 'plot', targetId: 'plot-4' });
  const plot5 = computeStoryTimelineSnapshot(DEMO_BASE_NOVEL, { mode: 'plot', targetId: 'plot-5' });
  const latest = computeStoryTimelineSnapshot(DEMO_BASE_NOVEL, { mode: 'plot', targetId: null });

  const shenyan = DEMO_BASE_NOVEL.characters.find((c) => c.id === 'char-shenyan')!;
  const rel1 = DEMO_BASE_NOVEL.relations.find((r) => r.id === 'rel-1')!;
  const frel2 = DEMO_BASE_NOVEL.factionRelations!.find((r) => r.id === 'frel-2')!;

  // Character faction shift: Shen Yan leaves archive bureau in act-3 / plot-5
  assert.equal(resolveCharacterFactionAtSnapshot(shenyan, DEMO_BASE_NOVEL, act1).faction, '钟楼议会旧档局');
  assert.equal(resolveCharacterFactionAtSnapshot(shenyan, DEMO_BASE_NOVEL, plot3).faction, '钟楼议会旧档局');
  const shiftAtPlot5 = resolveCharacterFactionAtSnapshot(shenyan, DEMO_BASE_NOVEL, plot5);
  assert.equal(shiftAtPlot5.faction, '雾港下城修表铺');
  assert.equal(shiftAtPlot5.changedAtStep, true);
  assert.equal(resolveCharacterFactionAtSnapshot(shenyan, DEMO_BASE_NOVEL, latest).faction, '雾港下城修表铺');
  assert.equal(act1.charSnapshotById.get('char-shenyan')!.faction, '钟楼议会旧档局');
  assert.equal(plot5.charSnapshotById.get('char-shenyan')!.faction, '雾港下城修表铺');
  assert.ok(plot5.stepRelationChanges.some((c) => c.kind === 'faction-shift'));

  // Character relation evolution: rel-1 hidden in act-1 -> 秘密同盟 at plot-3 -> 生死托付 at plot-5
  assert.equal(resolveRelationAtSnapshot(rel1, DEMO_BASE_NOVEL, act1).visible, false);
  const rAtP3 = resolveRelationAtSnapshot(rel1, DEMO_BASE_NOVEL, plot3);
  assert.equal(rAtP3.visible, true);
  assert.equal(rAtP3.label, '秘密同盟');
  assert.equal(rAtP3.changedAtStep, true);
  const rAtP5 = resolveRelationAtSnapshot(rel1, DEMO_BASE_NOVEL, plot5);
  assert.equal(rAtP5.label, '生死托付');
  assert.equal(rAtP5.changedAtStep, true);
  assert.equal(resolveRelationAtSnapshot(rel1, DEMO_BASE_NOVEL, latest).label, '生死托付');

  // Faction relation evolution: frel-2 breaks down at plot-4
  assert.equal(resolveRelationAtSnapshot(frel2, DEMO_BASE_NOVEL, act1).label, '表面封禁 / 暗中默许');
  const frAtP4 = resolveRelationAtSnapshot(frel2, DEMO_BASE_NOVEL, plot4);
  assert.equal(frAtP4.label, '全面清剿 / 决裂');
  assert.equal(frAtP4.changedAtStep, true);

  // Matrix includes faction shift entry
  const matrix = buildStoryEvolutionMatrix(DEMO_BASE_NOVEL);
  const shenRow = matrix.rows.find((r) => r.kind === 'character' && r.entityId === 'char-shenyan');
  assert.ok(shenRow);
  assert.ok(shenRow.cellsByActId['act-3']?.some((i) => i.category === '阵营'));

  // Schema normalization keeps valid stages / factionHistory and strips invalid entries
  const normalized = validateAndNormalizeNovelData({
    ...DEMO_BASE_NOVEL,
    relations: [
      {
        ...rel1,
        directed: true,
        stages: [...(rel1.stages ?? []), { id: 'bad', label: '' }],
      },
    ],
  });
  assert.equal(normalized.relations[0].directed, true);
  assert.equal(normalized.relations[0].stages?.length, 2);
});
