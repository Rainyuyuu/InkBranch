import assert from 'node:assert/strict';
import test from 'node:test';
import { clearHostBridges, setHostBridges } from '../src/lib/hostBridge';
import { removeVaultStorage, saveVaultStorage } from '../src/lib/storage';
import { computeBookDashboardStats } from '../src/lib/storyAnalytics';
import {
  TODAY_WRITING_STORAGE_KEY,
  WRITING_HISTORY_MAX_DAYS,
  WRITING_HISTORY_STORAGE_KEY,
  buildDailyTrendSeries,
  computeWritingStreak,
  getLocalDateKey,
  loadTodayWritingProgress,
  loadWritingHistory,
  mergeWritingHistories,
  saveTodayWritingProgress,
  syncWritingHistoryWithVault,
  type WritingDailyLogEntry,
} from '../src/lib/writingMetrics';
import type { NovelData } from '../src/types/novel';

function resetWritingStorage(): void {
  removeVaultStorage(TODAY_WRITING_STORAGE_KEY);
  removeVaultStorage(WRITING_HISTORY_STORAGE_KEY);
}

function makeSampleNovel(): NovelData {
  return {
    schemaVersion: 1,
    meta: {
      id: 'book-dash-1',
      title: '钟楼夜行录',
      subtitle: '',
      author: '测试作者',
      genre: '悬疑奇幻',
      logline: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    acts: [
      { id: 'act-1', name: '第一卷 · 雾港', timeframe: '初冬', order: 0, description: '' },
      { id: 'act-2', name: '第二卷 · 钟楼', timeframe: '深冬', order: 1, description: '' },
      { id: 'act-3', name: '第三卷 · 破晓', timeframe: '早春', order: 2, description: '' },
    ],
    tracks: [
      { id: 'tr-1', name: '主线', color: '#2B4C7E', order: 0, description: '' },
    ],
    plotCards: [
      {
        id: 'sc-1',
        title: '雾夜开场',
        summary: '',
        beats: ['雨中相遇', '拾得铜钥'],
        notes: '',
        actId: 'act-1',
        trackId: 'tr-1',
        order: 0,
        timeLabel: '',
        status: 'locked',
        characterIds: ['ch-1', 'ch-2'],
        worldIds: ['w-1'],
        tags: [],
        position: { x: 0, y: 0 },
      },
      {
        id: 'sc-2',
        title: '旧阁密谈',
        summary: '',
        beats: ['拆封密信', '立下约定'],
        notes: '',
        actId: 'act-1',
        trackId: 'tr-1',
        order: 1,
        timeLabel: '',
        status: 'draft',
        characterIds: ['ch-1'],
        worldIds: [],
        tags: [],
        position: { x: 0, y: 0 },
      },
      {
        id: 'sc-3',
        title: '钟楼对峙',
        summary: '',
        beats: ['揭穿真相'],
        notes: '',
        actId: 'act-2',
        trackId: 'tr-1',
        order: 0,
        timeLabel: '',
        status: 'idea',
        characterIds: ['ch-1'],
        worldIds: [],
        tags: [],
        position: { x: 0, y: 0 },
      },
      {
        id: 'sc-4',
        title: '破晓终战',
        summary: '',
        beats: ['齿轮停转'],
        notes: '',
        actId: 'act-3',
        trackId: 'tr-1',
        order: 0,
        timeLabel: '',
        status: 'idea',
        characterIds: ['ch-1'],
        worldIds: [],
        tags: [],
        position: { x: 0, y: 0 },
      },
      {
        id: 'sc-free',
        title: '游离彩蛋场',
        summary: '',
        beats: ['未编章桥段'],
        notes: '',
        actId: '',
        trackId: '',
        order: 0,
        timeLabel: '',
        status: 'idea',
        characterIds: [],
        worldIds: [],
        tags: [],
        position: { x: 0, y: 0 },
      },
    ],
    plotEdges: [],
    chapters: [
      {
        id: 'chap-1',
        title: '第一章 雾中来客',
        order: 0,
        // actId 故意留空，验证通过场景自动推导归属 act-1
        sceneIds: ['sc-1', 'sc-2'],
        status: 'locked',
        notes: '',
        targetWords: 3000,
        checkedBeatKeys: ['sc-1::0', 'sc-1::1', 'sc-2::0'],
      },
      {
        id: 'chap-2',
        title: '第二章 暗巷回声',
        order: 1,
        actId: 'act-2',
        sceneIds: ['sc-3'],
        status: 'draft',
        notes: '',
        targetWords: 3000,
        checkedBeatKeys: [],
      },
      {
        id: 'chap-3',
        title: '第三章 破晓钟声',
        order: 2,
        actId: 'act-3',
        sceneIds: ['sc-4'],
        status: 'idea',
        notes: '',
        targetWords: 4000,
        checkedBeatKeys: [],
      },
      {
        id: 'chap-unassigned',
        title: '番外 碎页',
        order: 3,
        sceneIds: [],
        status: 'draft',
        notes: '',
        targetWords: 2000,
        checkedBeatKeys: [],
      },
    ],
    foreshadowings: [
      {
        id: 'f-ok',
        title: '铜钥来历',
        summary: '',
        status: 'resolved',
        color: '#436E5A',
        authorNote: '',
        milestones: [
          { id: 'm1', sceneId: 'sc-1', kind: 'plant', note: '拾得铜钥' },
          { id: 'm2', sceneId: 'sc-3', kind: 'payoff', note: '开启密门' },
        ],
      },
      {
        id: 'f-warn',
        title: '断头伏笔与倒置回收',
        summary: '',
        status: 'open',
        color: '#B84333',
        authorNote: '',
        milestones: [
          { id: 'm3', sceneId: 'sc-1', kind: 'payoff', note: '回收太早' },
          { id: 'm4', sceneId: 'sc-3', kind: 'plant', note: '埋坑太晚' },
          { id: 'm5', sceneId: 'sc-deleted', kind: 'hint', note: '已删场景' },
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
        id: 'ch-2',
        name: '沈砚',
        alias: '',
        role: '关键配角',
        color: '#B84333',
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
    ],
    relations: [
      {
        id: 'rel-1',
        sourceId: 'ch-1',
        targetId: 'ch-2',
        label: '旧友',
        color: '#2B4C7E',
        description: '',
      },
    ],
    worldEntries: [
      {
        id: 'w-1',
        title: '雾港钟楼',
        category: '地点',
        summary: '',
        details: '',
        attributes: [],
        tags: [],
      },
    ],
  };
}

test('writingMetrics: migrates legacy today_writing storage losslessly and merges multi-device histories', () => {
  try {
    resetWritingStorage();

    // Seed legacy key only (simulating upgrade from older version)
    saveVaultStorage(
      TODAY_WRITING_STORAGE_KEY,
      JSON.stringify({
        date: '2026-05-09',
        netWords: 2350,
        activeMs: 1_800_000,
        peakSpeedPerHour: 3200,
      })
    );

    const migrated = loadWritingHistory();
    assert.equal(migrated.length, 1);
    assert.equal(migrated[0].date, '2026-05-09');
    assert.equal(migrated[0].netWords, 2350);
    assert.equal(migrated[0].activeMs, 1_800_000);
    assert.equal(migrated[0].peakSpeedPerHour, 3200);

    // Saving today's progress preserves historical entries and updates today
    saveTodayWritingProgress({
      date: '2026-05-10',
      netWords: 1600,
      activeMs: 1_200_000,
      peakSpeedPerHour: 2900,
    });

    const afterSave = loadWritingHistory();
    assert.equal(afterSave.length, 2);
    assert.deepEqual(
      afterSave.map((e) => [e.date, e.netWords]),
      [
        ['2026-05-09', 2350],
        ['2026-05-10', 1600],
      ]
    );

    // Multi-device merge takes max per date and newer updatedAt with zero overwrite
    const local: WritingDailyLogEntry[] = [
      {
        date: '2026-05-08',
        netWords: 1200,
        activeMs: 900_000,
        peakSpeedPerHour: 2400,
        updatedAt: '2026-05-08T10:00:00.000Z',
      },
      {
        date: '2026-05-10',
        netWords: 1600,
        activeMs: 1_500_000,
        peakSpeedPerHour: 2800,
        updatedAt: '2026-05-10T11:00:00.000Z',
      },
    ];
    const remote: WritingDailyLogEntry[] = [
      {
        date: '2026-05-09',
        netWords: 3100,
        activeMs: 2_200_000,
        peakSpeedPerHour: 4100,
        updatedAt: '2026-05-09T20:00:00.000Z',
      },
      {
        date: '2026-05-10',
        netWords: 2400,
        activeMs: 1_100_000,
        peakSpeedPerHour: 3500,
        updatedAt: '2026-05-10T14:30:00.000Z',
      },
    ];

    const merged = mergeWritingHistories(local, remote);
    assert.equal(merged.length, 3);
    assert.equal(merged[0].date, '2026-05-08');
    assert.equal(merged[1].date, '2026-05-09');
    assert.equal(merged[2].date, '2026-05-10');
    assert.equal(merged[2].netWords, 2400);
    assert.equal(merged[2].activeMs, 1_500_000);
    assert.equal(merged[2].peakSpeedPerHour, 3500);
    assert.equal(merged[2].updatedAt, '2026-05-10T14:30:00.000Z');

    // Prunes history beyond 365 days keeping newest dates
    const overLimit: WritingDailyLogEntry[] = [];
    const baseTime = new Date(2025, 0, 1, 12, 0, 0).getTime();
    for (let i = 0; i < 400; i += 1) {
      overLimit.push({
        date: getLocalDateKey(baseTime + i * 86_400_000),
        netWords: 100 + i,
        activeMs: 60_000,
        peakSpeedPerHour: 1000,
      });
    }
    const pruned = mergeWritingHistories(overLimit, []);
    assert.equal(pruned.length, WRITING_HISTORY_MAX_DAYS);
    assert.equal(pruned[pruned.length - 1].netWords, 499);
  } finally {
    resetWritingStorage();
  }
});

test('writingMetrics: syncWritingHistoryWithVault merges remote Vault log with local and writes back', async () => {
  const owner = Symbol('test-writing-log-bridge');
  try {
    resetWritingStorage();
    const todayKey = getLocalDateKey();

    saveTodayWritingProgress({
      date: todayKey,
      netWords: 1200,
      activeMs: 900_000,
      peakSpeedPerHour: 2600,
    });

    let remoteEntries: WritingDailyLogEntry[] = [
      {
        date: '2026-05-01',
        netWords: 4500,
        activeMs: 3_600_000,
        peakSpeedPerHour: 5000,
      },
      {
        date: todayKey,
        netWords: 2100,
        activeMs: 800_000,
        peakSpeedPerHour: 3100,
      },
    ];
    let saveCalls = 0;

    setHostBridges(
      {
        writingLog: {
          load: async () => remoteEntries,
          save: async (entries) => {
            saveCalls += 1;
            remoteEntries = entries;
          },
        },
      },
      owner
    );

    const synced = await syncWritingHistoryWithVault();
    assert.equal(saveCalls, 1);
    assert.equal(synced.length, 2);

    const todayEntry = synced.find((e) => e.date === todayKey);
    assert.ok(todayEntry);
    assert.equal(todayEntry.netWords, 2100);
    assert.equal(todayEntry.activeMs, 900_000);
    assert.equal(todayEntry.peakSpeedPerHour, 3100);

    // Local today progress should also pick up the higher synced values
    const loadedToday = loadTodayWritingProgress();
    assert.equal(loadedToday.netWords, 2100);
    assert.equal(loadedToday.activeMs, 900_000);
    assert.equal(loadedToday.peakSpeedPerHour, 3100);
  } finally {
    clearHostBridges(owner);
    resetWritingStorage();
  }
});

test('writingMetrics: computeWritingStreak & buildDailyTrendSeries handle active streaks, gaps, and daily goals', () => {
  const mk = (date: string, netWords: number): WritingDailyLogEntry => ({
    date,
    netWords,
    activeMs: netWords > 0 ? 600_000 : 0,
    peakSpeedPerHour: netWords > 0 ? 3000 : 0,
  });

  // 1. Consecutive streak including today
  const activeHistory = [
    mk('2026-05-01', 1500),
    mk('2026-05-02', 2000),
    mk('2026-05-03', 1800),
    mk('2026-05-04', 2200),
    mk('2026-05-08', 1000),
    mk('2026-05-09', 2500),
    mk('2026-05-10', 3000),
  ];
  const s1 = computeWritingStreak(activeHistory, '2026-05-10', 1);
  assert.equal(s1.currentStreak, 3);
  assert.equal(s1.longestStreak, 4);

  // 2. Yesterday written, today not yet written -> streak remains alive (3 days)
  const s2 = computeWritingStreak(activeHistory, '2026-05-11', 1);
  assert.equal(s2.currentStreak, 3);
  assert.equal(s2.longestStreak, 4);

  // 3. Cross-day gap (missed 2026-05-11, now 2026-05-12) -> currentStreak resets to 0
  const s3 = computeWritingStreak(activeHistory, '2026-05-12', 1);
  assert.equal(s3.currentStreak, 0);
  assert.equal(s3.longestStreak, 4);

  // 4. Higher minWords threshold filters low-word days
  const s4 = computeWritingStreak(activeHistory, '2026-05-10', 2000);
  assert.equal(s4.currentStreak, 2); // 05-09 (2500) & 05-10 (3000); 05-08 was 1000
  assert.equal(s4.longestStreak, 2);

  // 5. buildDailyTrendSeries pads missing days and marks metGoal
  const series = buildDailyTrendSeries(activeHistory, 5, '2026-05-10', 2500);
  assert.equal(series.length, 5);
  assert.deepEqual(
    series.map((p) => [p.date, p.label, p.netWords, p.metGoal]),
    [
      ['2026-05-06', '5/6', 0, false],
      ['2026-05-07', '5/7', 0, false],
      ['2026-05-08', '5/8', 1000, false],
      ['2026-05-09', '5/9', 2500, true],
      ['2026-05-10', '5/10', 3000, true],
    ]
  );
});

test('storyAnalytics: computeBookDashboardStats aggregates words, acts, beats, alerts, missing cast, and trends', () => {
  const novel = makeSampleNovel();
  const chapterWordMap: Record<string, number> = {
    'chap-1': 3300,
    'chap-2': 1200,
    'chap-3': 0,
    'chap-unassigned': 500,
  };
  const history: WritingDailyLogEntry[] = [
    { date: '2026-05-08', netWords: 2000, activeMs: 1_800_000, peakSpeedPerHour: 3200 },
    { date: '2026-05-09', netWords: 4200, activeMs: 3_000_000, peakSpeedPerHour: 4800 },
    { date: '2026-05-10', netWords: 3000, activeMs: 2_400_000, peakSpeedPerHour: 4100 },
  ];

  const stats = computeBookDashboardStats(novel, chapterWordMap, history, 4000, '2026-05-10');

  // 1. Book totals & averages
  assert.equal(stats.totalWords, 5000);
  assert.equal(stats.totalTargetWords, 12000); // 3000 + 3000 + 4000 + 2000
  assert.equal(stats.writtenChaptersCount, 3);
  assert.equal(stats.totalChaptersCount, 4);
  assert.equal(stats.overallTargetPercent, 42); // round(5000 / 12000 * 100)
  assert.equal(stats.avgWordsPerWrittenChapter, 1667); // round(5000 / 3)
  assert.equal(stats.chaptersStatusCounts.locked, 1);
  assert.equal(stats.chaptersStatusCounts.draft, 2);
  assert.equal(stats.chaptersStatusCounts.idea, 1);

  // 2. Per-act progress (including inferred act-1 and 未分卷)
  assert.equal(stats.actsProgress.length, 4); // act-1, act-2, act-3, 未分卷
  const act1 = stats.actsProgress[0];
  assert.equal(act1.actId, 'act-1');
  assert.equal(act1.chapterCount, 1);
  assert.equal(act1.totalWords, 3300);
  assert.equal(act1.sceneCount, 2);
  assert.equal(act1.lockedSceneCount, 1);
  assert.equal(act1.checkedBeats, 3);
  assert.equal(act1.totalBeats, 4);
  assert.equal(act1.beatPercent, 75);

  const unassignedAct = stats.actsProgress[3];
  assert.equal(unassignedAct.actId, null);
  assert.equal(unassignedAct.actName, '未分卷');
  assert.equal(unassignedAct.chapterCount, 1);
  assert.equal(unassignedAct.totalWords, 500);
  assert.equal(unassignedAct.sceneCount, 1); // sc-free

  // 3. Outline & beat health
  assert.equal(stats.totalScenesCount, 5);
  assert.equal(stats.lockedScenesCount, 1);
  assert.equal(stats.unchapteredScenesCount, 1); // sc-free
  assert.equal(stats.checkedBeats, 3);
  assert.equal(stats.totalBeats, 7); // 2 + 2 + 1 + 1 + 1
  assert.equal(stats.beatCompletionPercent, 43);

  // 4. Characters TOP & long-missing detection (ch-2 only appeared in act-1 -> gap 2 acts)
  assert.equal(stats.topCharacters[0].characterId, 'ch-1');
  assert.equal(stats.topCharacters[0].appearances, 4);
  assert.equal(stats.missingLongCharacters.length, 1);
  assert.equal(stats.missingLongCharacters[0].characterId, 'ch-2');
  assert.equal(stats.missingLongCharacters[0].trailingGapActs, 2);

  // 5. Foreshadowing stats & alerts
  assert.equal(stats.foreshadowingStats.total, 2);
  assert.equal(stats.foreshadowingStats.resolved, 1);
  assert.equal(stats.foreshadowingStats.open, 1);
  assert.equal(stats.foreshadowingStats.warningCount, 1);
  assert.equal(stats.foreshadowingStats.recoveryRate, 50);
  assert.equal(stats.foreshadowingAlerts.length, 1);
  assert.equal(stats.foreshadowingAlerts[0].threadId, 'f-warn');
  assert.ok(stats.foreshadowingAlerts[0].warnings.length >= 2);

  // 6. Attention chapters (in-progress first: chap-2 & chap-unassigned, then empty: chap-3)
  assert.deepEqual(
    stats.attentionChapters.map((c) => [c.chapterId, c.reason]),
    [
      ['chap-2', 'in-progress'],
      ['chap-unassigned', 'in-progress'],
      ['chap-3', 'empty'],
    ]
  );

  // 7. Writing trends & streak
  assert.equal(stats.todayNetWords, 3000);
  assert.equal(stats.todayGoalPercent, 75);
  assert.equal(stats.todayPeakSpeedPerHour, 4100);
  assert.equal(stats.last7DaysTotalWords, 9200);
  assert.equal(stats.last30DaysTotalWords, 9200);
  assert.equal(stats.currentStreak, 3);
  assert.equal(stats.longestStreak, 3);
  assert.equal(stats.trend14Days.length, 14);
  assert.equal(stats.trend30Days.length, 30);
});
