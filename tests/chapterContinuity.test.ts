import assert from 'node:assert/strict';
import test from 'node:test';
import { createBrowserManuscriptBridge } from '../src/lib/browserManuscriptBridge';
import { validateAndNormalizeNovelData } from '../src/lib/novelSchema';
import {
  analyzeChapterContinuity,
  getWorldStateTimeline,
  getWorldStateUpToScene,
  resolveChapterActId,
} from '../src/lib/storyAnalytics';
import type {
  Chapter,
  Character,
  ForeshadowingThread,
  NovelData,
  PlotCard,
  TimelineAct,
} from '../src/types/novel';

function makeAct(id: string, name: string, order: number): TimelineAct {
  return { id, name, timeframe: '', order, description: '' };
}

function makeCharacter(id: string, name: string, role = '', color = '#6366f1'): Character {
  return {
    id,
    name,
    alias: '',
    role,
    color,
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
  };
}

function makeScene(overrides: Partial<PlotCard> & { id: string; title: string }): PlotCard {
  return {
    summary: '',
    beats: [],
    notes: '',
    actId: 'act-1',
    trackId: 'track-1',
    order: 0,
    timeLabel: '',
    status: 'draft',
    characterIds: [],
    worldIds: [],
    tags: [],
    position: { x: 0, y: 0 },
    ...overrides,
  };
}

function makeChapter(overrides: Partial<Chapter> & { id: string; title: string; order: number }): Chapter {
  return {
    sceneIds: [],
    status: 'draft',
    notes: '',
    ...overrides,
  };
}

function makeBaseNovel(partial?: Partial<NovelData>): NovelData {
  return {
    schemaVersion: 1,
    meta: {
      id: 'novel-test',
      title: '测试长篇',
      subtitle: '',
      author: '作者',
      genre: '奇幻',
      logline: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    acts: [
      makeAct('act-1', '第一卷·起风', 0),
      makeAct('act-2', '第二卷·暗流', 1),
      makeAct('act-3', '第三卷·终局', 2),
    ],
    tracks: [{ id: 'track-1', name: '主线', color: '#3b82f6', order: 0, description: '' }],
    plotCards: [],
    plotEdges: [],
    chapters: [],
    foreshadowings: [],
    characters: [],
    relations: [],
    worldEntries: [],
    ...partial,
  };
}

test('novelSchema normalizeChapters preserves valid actId and drops empty/invalid actId', () => {
  const raw = makeBaseNovel({
    chapters: [
      makeChapter({ id: 'ch-1', title: '第一章', order: 0, actId: '  act-1  ' }),
      makeChapter({ id: 'ch-2', title: '第二章', order: 1, actId: '   ' }),
      { ...makeChapter({ id: 'ch-3', title: '第三章', order: 2 }), actId: 123 as unknown as string },
    ],
  });

  const normalized = validateAndNormalizeNovelData(raw);
  assert.equal(normalized.chapters?.[0].actId, 'act-1');
  assert.equal('actId' in (normalized.chapters?.[1] ?? {}), false);
  assert.equal('actId' in (normalized.chapters?.[2] ?? {}), false);
});

test('resolveChapterActId handles explicit actId, invalid actId fallback, majority vote, ties, and unassigned chapters', () => {
  const data = makeBaseNovel({
    plotCards: [
      makeScene({ id: 's-a1-1', title: '卷一场1', actId: 'act-1' }),
      makeScene({ id: 's-a1-2', title: '卷一场2', actId: 'act-1' }),
      makeScene({ id: 's-a2-1', title: '卷二场1', actId: 'act-2' }),
      makeScene({ id: 's-a2-2', title: '卷二场2', actId: 'act-2' }),
      makeScene({ id: 's-free', title: '游离场', actId: '' }),
      makeScene({ id: 's-ghost', title: '已删卷场', actId: 'act-deleted' }),
    ],
  });

  // 1. Explicit valid actId takes precedence over scene acts
  const explicitCh = makeChapter({
    id: 'ch-explicit',
    title: '显式归卷',
    order: 0,
    actId: 'act-3',
    sceneIds: ['s-a1-1', 's-a1-2'],
  });
  assert.equal(resolveChapterActId(explicitCh, data), 'act-3');

  // 2. Invalid/deleted explicit actId falls back to scene majority
  const fallbackCh = makeChapter({
    id: 'ch-fallback',
    title: '失效卷回退',
    order: 1,
    actId: 'act-nonexistent',
    sceneIds: ['s-a1-1', 's-a2-1', 's-a2-2'],
  });
  assert.equal(resolveChapterActId(fallbackCh, data), 'act-2');

  // 3. Tie breaks in favor of the first-appearing scene's act
  const tieCh = makeChapter({
    id: 'ch-tie',
    title: '并列取首场',
    order: 2,
    sceneIds: ['s-a2-1', 's-a1-1', 's-a1-2', 's-a2-2'],
  });
  assert.equal(resolveChapterActId(tieCh, data), 'act-2');

  // 4. Empty chapter or only unassigned/deleted-act scenes -> null
  const emptyCh = makeChapter({ id: 'ch-empty', title: '空章', order: 3, sceneIds: [] });
  assert.equal(resolveChapterActId(emptyCh, data), null);

  const unassignedCh = makeChapter({
    id: 'ch-unassigned',
    title: '未归卷场',
    order: 4,
    sceneIds: ['s-free', 's-ghost', 's-missing'],
  });
  assert.equal(resolveChapterActId(unassignedCh, data), null);
});

function buildMultiChapterStory(): NovelData {
  const characters: Character[] = [
    makeCharacter('c-lin', '林深', '主角', '#3b82f6'),
    makeCharacter('c-su', '苏晚', '女主', '#ec4899'),
    makeCharacter('c-gu', '顾衡', '宿敌', '#ef4444'),
    makeCharacter('c-mo', '莫长老', '导师', '#10b981'),
    makeCharacter('c-xin', '新人物', '神秘客', '#a855f7'),
  ];

  const plotCards: PlotCard[] = [
    makeScene({
      id: 's1',
      title: '雨夜拾钥',
      timeLabel: '第一夜',
      summary: '林深在古巷拾得青铜钥匙。',
      beats: ['雨夜遇袭', '拾获青铜钥匙'],
      characterIds: ['c-lin', 'c-gu'],
      stateChanges: [
        { id: 'sc-1', characterId: 'c-lin', category: '持有物', detail: '获得残缺青铜钥匙' },
        { id: 'sc-2', characterId: 'c-lin', category: '伤势', detail: '左臂轻伤' },
        { id: 'sc-3', characterId: 'c-gu', category: '立场', detail: '暗中监视林深' },
      ],
    }),
    makeScene({
      id: 's2',
      title: '密室对峙',
      timeLabel: '次日拂晓',
      summary: '林深与苏晚汇合，发现钥匙暗纹。',
      beats: ['密室开启', '苏晚辨认暗纹'],
      characterIds: ['c-lin', 'c-su'],
      stateChanges: [
        { id: 'sc-4', characterId: 'c-lin', category: '持有物', detail: '钥匙与残图合二为一' },
        { id: 'sc-5', characterId: 'c-su', category: '已知秘密', detail: '得知古塔封印真相' },
      ],
    }),
    makeScene({
      id: 's3',
      title: '酒馆暗探',
      timeLabel: '第三日黄昏',
      summary: '林深与苏晚潜入城南酒馆追查幕后人。',
      beats: ['伪装入场', '套出黑市情报', '突围撤离'],
      characterIds: ['c-lin', 'c-su', 'c-lin'], // intentional duplicate to verify dedupe
      stateChanges: [
        { id: 'sc-6', characterId: 'c-lin', category: '伤势', detail: '旧伤复发并中毒' },
      ],
    }),
    makeScene({
      id: 's4',
      title: '城门伏击',
      timeLabel: '第四日午夜',
      summary: '顾衡回归拦截，神秘客首次现身。',
      beats: ['   ', '城门合围', '神秘客破阵'],
      characterIds: ['c-lin', 'c-gu', 'c-xin'],
      stateChanges: [
        { id: 'sc-7', characterId: 'c-xin', category: '立场', detail: '暂助林深脱身' },
        { id: 'sc-8', characterId: 'c-lin', category: '境界', detail: '生死关头突破筑基' },
      ],
    }),
    makeScene({
      id: 's5',
      title: '古塔终战',
      timeLabel: '第七日',
      summary: '莫长老现身揭晓最终真相。',
      beats: ['登顶古塔', '终极反转'],
      characterIds: ['c-lin', 'c-mo'],
      stateChanges: [
        { id: 'sc-9', characterId: 'c-lin', category: '已知秘密', detail: '得知身世真相' },
      ],
    }),
  ];

  // Intentionally unsorted chapter array to test sorting by chapter.order
  const chapters: Chapter[] = [
    makeChapter({
      id: 'ch-3',
      title: '第三章·城门夜战',
      order: 2,
      sceneIds: ['s4'],
      notes: '高潮前奏',
      hook: '神秘客摘下面具',
    }),
    makeChapter({
      id: 'ch-1',
      title: '第一章·雨夜残钥',
      order: 0,
      sceneIds: ['s1', 's2'],
      notes: '开篇立钩',
    }),
    makeChapter({
      id: 'ch-4',
      title: '第四章·古塔终局',
      order: 3,
      sceneIds: ['s5'],
      notes: '收束全卷',
    }),
    makeChapter({
      id: 'ch-2',
      title: '第二章·酒馆迷踪',
      order: 1,
      sceneIds: ['s3'],
      notes: '中段推进',
      hook: '酒馆外响起马蹄声',
      sceneDirectives: {
        s3: { transitionOut: '趁夜色奔向城南门' },
      },
      checkedBeatKeys: ['s3::0', 's3::2', 's-removed::0', 's3::99'],
    }),
  ];

  const foreshadowings: ForeshadowingThread[] = [
    // 1. Planted in ch-1 (s1), hinted in ch-2 (s3), paid off in ch-3 (s4), status='resolved'
    // -> At ch-2: STILL open in `before` because payoff is in ch-3 (later), not prev ∪ current!
    {
      id: 'f-key',
      title: '青铜钥匙来历',
      summary: '古塔密室的真正开关',
      status: 'resolved',
      color: '#f59e0b',
      authorNote: '',
      milestones: [
        { id: 'm1', sceneId: 's1', kind: 'plant', note: '雨夜拾得残钥' },
        { id: 'm2', sceneId: 's3', kind: 'hint', note: '黑市老板认出纹路' },
        { id: 'm3', sceneId: 's4', kind: 'payoff', note: '钥匙触发城门机关' },
      ],
    },
    // 2. Planted in ch-1 (s2), paid off in ch-2 (s3) -> NOT in ch-2 `before.openForeshadowings`
    {
      id: 'f-tavern',
      title: '黑市密信',
      summary: '指向城南酒馆的线索',
      status: 'open',
      color: '#06b6d4',
      authorNote: '',
      milestones: [
        { id: 'm4', sceneId: 's2', kind: 'plant', note: '暗格发现密信' },
        { id: 'm5', sceneId: 's3', kind: 'payoff', note: '酒馆找到接头人' },
      ],
    },
    // 3. Planted in ch-1 (s1), status='resolved' with NO payoff milestone anywhere -> NOT open
    {
      id: 'f-manual-resolved',
      title: '手动标记已回收的旧坑',
      summary: '',
      status: 'resolved',
      color: '#22c55e',
      authorNote: '',
      milestones: [{ id: 'm6', sceneId: 's1', kind: 'plant', note: '首章提及' }],
    },
    // 4. Dropped thread -> always excluded from before.openForeshadowings and next.upcomingForeshadowings
    {
      id: 'f-dropped',
      title: '已废弃支线',
      summary: '',
      status: 'dropped',
      color: '#64748b',
      authorNote: '',
      milestones: [
        { id: 'm7', sceneId: 's1', kind: 'plant', note: '废案起头' },
        { id: 'm8', sceneId: 's4', kind: 'payoff', note: '废案回收' },
      ],
    },
    // 5. Planted in ch-3 (s4) -> MUST NOT spoil in ch-1 or ch-2 `before`
    {
      id: 'f-future',
      title: '神秘客身世',
      summary: '',
      status: 'open',
      color: '#a855f7',
      authorNote: '',
      milestones: [
        { id: 'm9', sceneId: 's4', kind: 'plant', note: '城门初现令牌' },
        { id: 'm10', sceneId: 's5', kind: 'payoff', note: '古塔揭晓身份' },
      ],
    },
    // 6. Planted in ch-1 (s1), still open with hint in ch-3 (s4)
    {
      id: 'f-tower',
      title: '古塔禁制',
      summary: '',
      status: 'open',
      color: '#ef4444',
      authorNote: '',
      milestones: [
        { id: 'm11', sceneId: 's1', kind: 'plant', note: '远眺古塔异象' },
        { id: 'm12', sceneId: 's4', kind: 'hint', note: '古塔钟鸣示警' },
      ],
    },
  ];

  return makeBaseNovel({ characters, plotCards, chapters, foreshadowings });
}

test('analyzeChapterContinuity: unknown chapterId returns null', () => {
  const data = buildMultiChapterStory();
  assert.equal(analyzeChapterContinuity('ch-missing', data), null);
});

test('analyzeChapterContinuity: first chapter has empty before (no spoilers) and accurate current/next', () => {
  const data = buildMultiChapterStory();
  const res = analyzeChapterContinuity('ch-1', data);
  assert.ok(res);
  assert.equal(res.chapterIndex, 0);
  assert.equal(res.totalChapters, 4);
  assert.deepEqual(res.prevSceneIds, []);
  assert.deepEqual(res.currentSceneIds, ['s1', 's2']);
  assert.deepEqual(res.nextSceneIds, ['s3']);

  // No spoilers in before
  assert.deepEqual(res.before.characterStates, []);
  assert.deepEqual(res.before.openForeshadowings, []);

  // Current chapter
  assert.deepEqual(res.current.appearingCharacterIds, ['c-lin', 'c-gu', 'c-su']);
  assert.equal(res.current.stateChanges.length, 5);
  assert.equal(res.current.beatProgress.total, 4);
  assert.equal(res.current.beatProgress.checked, 0);
  assert.equal(res.current.beatProgress.percent, 0);

  // Next chapter (ch-2)
  assert.ok(res.next);
  assert.equal(res.next.chapterId, 'ch-2');
  assert.equal(res.next.hook, '酒馆外响起马蹄声');
  assert.equal(res.next.transitionOut, '');
  // Both Lin & Su appeared in ch-1, so no debut or return in ch-2
  assert.deepEqual(res.next.characterMovements, []);
});

test('analyzeChapterContinuity: middle chapter merges multi-category state history, tracks open foreshadowings, and previews next chapter', () => {
  const data = buildMultiChapterStory();
  const res = analyzeChapterContinuity('ch-2', data);
  assert.ok(res);
  assert.equal(res.chapterIndex, 1);

  // ----- BEFORE: characterStates -----
  // c-lin and c-su are in ch-2 (inCurrentChapter: true); c-gu is in ch-3 (inCurrentChapter: false, inNextChapter: true)
  assert.deepEqual(
    res.before.characterStates.map((c) => c.characterId),
    ['c-lin', 'c-su', 'c-gu']
  );

  const linBefore = res.before.characterStates[0];
  assert.equal(linBefore.inCurrentChapter, true);
  assert.equal(linBefore.inNextChapter, true);
  assert.equal(linBefore.categories.length, 2);

  const linItems = linBefore.categories.find((cat) => cat.category === '持有物');
  assert.ok(linItems);
  assert.equal(linItems.historyCount, 2);
  assert.equal(linItems.latestDetail, '钥匙与残图合二为一');
  assert.equal(linItems.latestSceneTitle, '密室对峙');
  assert.equal(linItems.latestChapterTitle, '第一章·雨夜残钥');
  assert.deepEqual(
    linItems.history.map((h) => h.detail),
    ['获得残缺青铜钥匙', '钥匙与残图合二为一']
  );

  // No spoiler: ch-2's injury update ('旧伤复发并中毒') must NOT appear in `before`
  const linInjury = linBefore.categories.find((cat) => cat.category === '伤势');
  assert.ok(linInjury);
  assert.equal(linInjury.latestDetail, '左臂轻伤');
  assert.equal(linInjury.historyCount, 1);

  const guBefore = res.before.characterStates[2];
  assert.equal(guBefore.inCurrentChapter, false);
  assert.equal(guBefore.inNextChapter, true);

  // ----- BEFORE: openForeshadowings -----
  // Should include f-key (payoff in ch-3) and f-tower (open)
  // Must exclude f-tavern (paid off in ch-2), f-manual-resolved (resolved without payoff), f-dropped, f-future (planted in ch-3)
  const openIds = res.before.openForeshadowings.map((f) => f.threadId).sort();
  assert.deepEqual(openIds, ['f-key', 'f-tower']);
  for (const f of res.before.openForeshadowings) {
    assert.equal(f.plantedChapterTitle, '第一章·雨夜残钥');
    assert.equal(f.chaptersElapsed, 1);
  }

  // ----- CURRENT -----
  assert.deepEqual(res.current.appearingCharacterIds, ['c-lin', 'c-su']);
  assert.equal(res.current.stateChanges.length, 1);
  assert.equal(res.current.stateChanges[0].detail, '旧伤复发并中毒');
  assert.deepEqual(
    res.current.foreshadowingMilestones.map((m) => `${m.threadId}:${m.kind}`),
    ['f-key:hint', 'f-tavern:payoff']
  );
  // Stale beat keys ('s-removed::0', 's3::99') ignored; 2 of 3 real beats checked
  assert.deepEqual(res.current.beatProgress, { checked: 2, total: 3, percent: 67 });

  // ----- NEXT (ch-3) -----
  assert.ok(res.next);
  assert.equal(res.next.chapterId, 'ch-3');
  assert.equal(res.next.chapterTitle, '第三章·城门夜战');
  assert.equal(res.next.notes, '高潮前奏');
  assert.equal(res.next.hook, '神秘客摘下面具');
  assert.equal(res.next.transitionOut, '趁夜色奔向城南门');

  assert.equal(res.next.scenes.length, 1);
  assert.equal(res.next.scenes[0].firstBeat, '城门合围'); // skips whitespace-only first beat

  // upcomingStateChanges: c-lin (isCurrentChapterChar=true) prioritized before c-xin (false)
  assert.deepEqual(
    res.next.upcomingStateChanges.map((u) => ({
      cid: u.characterId,
      isCur: u.isCurrentChapterChar,
    })),
    [
      { cid: 'c-lin', isCur: true },
      { cid: 'c-xin', isCur: false },
    ]
  );

  // upcomingForeshadowings: payoff > hint > plant, dropped excluded
  assert.deepEqual(
    res.next.upcomingForeshadowings.map((f) => `${f.threadId}:${f.kind}`),
    ['f-key:payoff', 'f-tower:hint', 'f-future:plant']
  );

  // characterMovements: c-lin continued (omitted), c-gu returns after missing ch-2 (gap=1), c-xin debuts
  assert.deepEqual(
    res.next.characterMovements.map((m) => ({
      id: m.characterId,
      kind: m.kind,
      gap: m.gapChapters,
    })),
    [
      { id: 'c-gu', kind: 'return', gap: 1 },
      { id: 'c-xin', kind: 'debut', gap: undefined },
    ]
  );
});

test('analyzeChapterContinuity: last chapter returns next === null and multi-chapter elapsed count', () => {
  const data = buildMultiChapterStory();
  const res = analyzeChapterContinuity('ch-4', data);
  assert.ok(res);
  assert.equal(res.chapterIndex, 3);
  assert.equal(res.next, null);
  assert.deepEqual(res.nextSceneIds, []);

  // At ch-4 (idx=3): f-tower planted in ch-1 (idx=0) => chaptersElapsed = 3
  // f-key paid off in ch-3 (prev) => excluded
  // f-future paid off in ch-4 (current) => excluded from `before.openForeshadowings`, shown in `current`
  assert.deepEqual(
    res.before.openForeshadowings.map((f) => ({ id: f.threadId, elapsed: f.chaptersElapsed })),
    [{ id: 'f-tower', elapsed: 3 }]
  );
  assert.deepEqual(
    res.current.foreshadowingMilestones.map((m) => `${m.threadId}:${m.kind}`),
    ['f-future:payoff']
  );
});

test('analyzeChapterContinuity: empty chapter handles zero scenes cleanly without spoilers', () => {
  const data = buildMultiChapterStory();
  // Insert an empty interlude chapter between ch-1 and ch-2
  const emptyCh = makeChapter({
    id: 'ch-empty',
    title: '间章·留白',
    order: 0.5,
    sceneIds: [],
    notes: '过渡空章',
  });
  data.chapters = [...(data.chapters ?? []), emptyCh];

  const res = analyzeChapterContinuity('ch-empty', data);
  assert.ok(res);
  assert.equal(res.chapterIndex, 1);
  assert.deepEqual(res.currentSceneIds, []);
  assert.deepEqual(res.current.stateChanges, []);
  assert.deepEqual(res.current.foreshadowingMilestones, []);
  assert.deepEqual(res.current.appearingCharacterIds, []);
  assert.deepEqual(res.current.beatProgress, { checked: 0, total: 0, percent: 0 });

  // Before still has ch-1's cumulative states, no spoiler from ch-2 (s3)
  const linBefore = res.before.characterStates.find((c) => c.characterId === 'c-lin');
  assert.ok(linBefore);
  assert.equal(linBefore.inCurrentChapter, false);
  assert.equal(linBefore.inNextChapter, true);
  assert.equal(
    linBefore.categories.find((c) => c.category === '伤势')?.latestDetail,
    '左臂轻伤'
  );

  // Next is ch-2; c-lin and c-su appeared in ch-1 (idx=0) and NOT in ch-empty (idx=1) -> return with gap=1
  assert.ok(res.next);
  assert.equal(res.next.chapterId, 'ch-2');
  assert.equal(res.next.transitionOut, '');
  assert.deepEqual(
    res.next.characterMovements.map((m) => ({
      id: m.characterId,
      kind: m.kind,
      gap: m.gapChapters,
    })),
    [
      { id: 'c-lin', kind: 'return', gap: 1 },
      { id: 'c-su', kind: 'return', gap: 1 },
    ]
  );
});

test('browserManuscriptBridge.renameManuscript safely renames, auto-suffixes on conflict, and handles NOT_FOUND', async () => {
  const bridge = createBrowserManuscriptBridge({ forceMemoryOnly: true });
  assert.ok(bridge.renameManuscript);

  // Missing source returns NOT_FOUND
  const missing = await bridge.renameManuscript('小说正文/书/不存在.md', '小说正文/书/新章.md');
  assert.equal(missing.ok, false);
  assert.equal(missing.error, 'NOT_FOUND');

  // Create two manuscripts
  await bridge.writeManuscript({ path: '小说正文/书/第一章.md', content: '第一章正文内容' });
  await bridge.writeManuscript({ path: '小说正文/书/重名章.md', content: '已有正文绝不可覆盖' });

  // Same path is a no-op
  const same = await bridge.renameManuscript('小说正文/书/第一章.md', '小说正文/书/第一章.md');
  assert.deepEqual(same, { ok: true, path: '小说正文/书/第一章.md' });

  // Conflict with allowAutoSuffix: false rejects cleanly and keeps both intact
  const blocked = await bridge.renameManuscript('小说正文/书/第一章.md', '小说正文/书/重名章.md', {
    allowAutoSuffix: false,
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.conflict, true);
  assert.equal((await bridge.readManuscript('小说正文/书/第一章.md')).content, '第一章正文内容');
  assert.equal((await bridge.readManuscript('小说正文/书/重名章.md')).content, '已有正文绝不可覆盖');

  // Conflict with default allowAutoSuffix auto-generates "(2)" without overwriting
  const suffixed = await bridge.renameManuscript('小说正文/书/第一章.md', '小说正文/书/重名章.md');
  assert.deepEqual(suffixed, { ok: true, path: '小说正文/书/重名章 (2).md' });
  assert.equal((await bridge.readManuscript('小说正文/书/第一章.md')).exists, false);
  assert.equal((await bridge.readManuscript('小说正文/书/重名章.md')).content, '已有正文绝不可覆盖');
  assert.equal((await bridge.readManuscript('小说正文/书/重名章 (2).md')).content, '第一章正文内容');

  // Second collision generates "(3)"
  await bridge.writeManuscript({ path: '小说正文/书/另一章.md', content: '另一章正文' });
  const suffixed3 = await bridge.renameManuscript('小说正文/书/另一章.md', '小说正文/书/重名章.md');
  assert.deepEqual(suffixed3, { ok: true, path: '小说正文/书/重名章 (3).md' });
  assert.equal((await bridge.readManuscript('小说正文/书/重名章 (3).md')).content, '另一章正文');
});

test('world state timeline & analyzeChapterContinuity track dynamic lore without spoilers', () => {
  const data = buildMultiChapterStory();
  data.worldEntries = [
    {
      id: 'w-watch',
      title: '双面怀表',
      category: '物品',
      summary: '神秘怀表',
      details: '',
      attributes: [],
      tags: [],
    },
    {
      id: 'w-council',
      title: '钟楼议会',
      category: '势力',
      summary: '上城权力机构',
      details: '',
      attributes: [],
      tags: [],
    },
  ];

  // s1 (ch-1): w-watch 状态初显
  // s3 (ch-2): w-watch 状态更新 + w-council 格局变化
  // s4 (ch-3): w-watch 能力揭露 + w-council 状态更新
  const plotMap = new Map(data.plotCards.map((p) => [p.id, p]));
  plotMap.get('s1')!.worldIds = ['w-watch'];
  plotMap.get('s1')!.worldStateChanges = [
    { id: 'wsc-1', worldId: 'w-watch', category: '状态', detail: '背面指针开始倒转' },
  ];
  plotMap.get('s3')!.worldIds = ['w-watch', 'w-council'];
  plotMap.get('s3')!.worldStateChanges = [
    { id: 'wsc-2', worldId: 'w-watch', category: '状态', detail: '表壳夹层被打开' },
    { id: 'wsc-3', worldId: 'w-council', category: '势力格局', detail: '议会内部出现改良派暗流' },
  ];
  plotMap.get('s4')!.worldIds = ['w-watch', 'w-council'];
  plotMap.get('s4')!.worldStateChanges = [
    { id: 'wsc-4', worldId: 'w-watch', category: '能力', detail: '解锁静音钟室声纹气闸' },
    { id: 'wsc-5', worldId: 'w-council', category: '势力格局', detail: '密账外泄导致维稳派动摇' },
  ];

  // 1. Global timeline & up-to-scene helper
  const watchTimeline = getWorldStateTimeline('w-watch', data);
  assert.deepEqual(
    watchTimeline.map((item) => item.change.id),
    ['wsc-1', 'wsc-2', 'wsc-4']
  );
  const upToS3 = getWorldStateUpToScene('w-watch', 's3', data);
  assert.deepEqual(
    upToS3.map((item) => item.change.id),
    ['wsc-1', 'wsc-2']
  );

  // 2. Continuity at ch-2: before has only s1 (no s3/s4 spoilers), current has s3, next has s4
  const ch2 = analyzeChapterContinuity('ch-2', data);
  assert.ok(ch2);
  assert.equal(ch2.before.worldStates.length, 1);
  assert.equal(ch2.before.worldStates[0].worldId, 'w-watch');
  assert.equal(ch2.before.worldStates[0].inCurrentChapter, true);
  assert.equal(ch2.before.worldStates[0].categories[0].latestDetail, '背面指针开始倒转');
  assert.deepEqual(
    ch2.current.worldStateChanges.map((wsc) => wsc.changeId),
    ['wsc-2', 'wsc-3']
  );
  assert.ok(ch2.next);
  assert.deepEqual(
    ch2.next.upcomingWorldStateChanges.map((u) => ({
      id: u.changeId,
      isCur: u.isCurrentChapterWorld,
    })),
    [
      { id: 'wsc-4', isCur: true },
      { id: 'wsc-5', isCur: true },
    ]
  );

  // 3. Continuity at ch-3: w-watch & w-council history merged cleanly
  const ch3 = analyzeChapterContinuity('ch-3', data);
  assert.ok(ch3);
  const watchBeforeCh3 = ch3.before.worldStates.find((w) => w.worldId === 'w-watch');
  assert.ok(watchBeforeCh3);
  assert.equal(watchBeforeCh3.categories[0].historyCount, 2);
  assert.equal(watchBeforeCh3.categories[0].latestDetail, '表壳夹层被打开');
});
