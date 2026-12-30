import assert from 'node:assert/strict';
import test from 'node:test';
import { clearHostBridges, setHostBridges } from '../src/lib/hostBridge';
import { removeVaultStorage } from '../src/lib/storage';
import {
  ACTIVE_TYPING_GRACE_MS,
  IDLE_PAUSE_MS,
  MIN_PEAK_WINDOW_CHARS,
  MIN_SPEED_WINDOW_MS,
  PASTE_SPIKE_THRESHOLD,
  TODAY_WRITING_STORAGE_KEY,
  WARMUP_ACTIVE_MS,
  WRITING_HISTORY_STORAGE_KEY,
  computeSpeedSnapshot,
  createEmptyTodayProgress,
  createTypingSpeedTracker,
  flushWritingHistoryVaultSync,
  getLocalDateKey,
  loadWritingHistory,
  recordTypingProgress,
  resetTrackerChapter,
  saveTodayWritingProgress,
  type TodayWritingProgress,
  type TypingSpeedTracker,
} from '../src/lib/writingMetrics';

function sumBucketChars(tracker: TypingSpeedTracker): number {
  return tracker.buckets.reduce((sum, b) => sum + b.chars, 0);
}

test('writingMetrics: repeated Ctrl+Z / Ctrl+Y undo & redo never spike live speed, peak, or activeMs', () => {
  const t0 = new Date(2026, 4, 10, 14, 0, 0, 0).getTime();
  let tracker = createTypingSpeedTracker('proj::chap-undo', 1000, 0);
  let today = createEmptyTodayProgress(t0);

  // Establish a baseline typing speed (30 chars over 21.5s active time)
  const s1 = recordTypingProgress(tracker, today, 'proj::chap-undo', 1015, t0 + 1_000, 'typing');
  tracker = s1.tracker;
  today = s1.today;
  const s2 = recordTypingProgress(tracker, today, 'proj::chap-undo', 1030, t0 + 21_000, 'typing');
  tracker = s2.tracker;
  today = s2.today;

  const baselineSpeed = s2.snapshot.speedPerHour;
  const baselinePeak = tracker.peakSpeedPerHour;
  const baselineActiveMs = today.activeMs;
  const baselineLastActivity = tracker.lastActivityMs;
  const baselineBucketChars = sumBucketChars(tracker);
  assert.ok(baselineSpeed > 0);
  assert.equal(baselinePeak, baselineSpeed);
  assert.equal(today.netWords, 30);

  // Repeatedly press Ctrl+Z / Ctrl+Y toggling +-60 words in rapid bursts
  let ts = t0 + 21_200;
  for (let i = 0; i < 10; i += 1) {
    const undoStep = recordTypingProgress(tracker, today, 'proj::chap-undo', 970, ts, 'undo');
    tracker = undoStep.tracker;
    today = undoStep.today;
    assert.equal(tracker.lastWordCount, 970);
    assert.equal(tracker.peakSpeedPerHour, baselinePeak);
    assert.equal(today.activeMs, baselineActiveMs);
    assert.equal(tracker.lastActivityMs, baselineLastActivity);
    assert.equal(sumBucketChars(tracker), baselineBucketChars);
    assert.ok(undoStep.snapshot.speedPerHour <= baselineSpeed);

    ts += 150;
    const redoStep = recordTypingProgress(tracker, today, 'proj::chap-undo', 1030, ts, 'redo');
    tracker = redoStep.tracker;
    today = redoStep.today;
    assert.equal(tracker.lastWordCount, 1030);
    assert.equal(tracker.peakSpeedPerHour, baselinePeak);
    assert.equal(today.activeMs, baselineActiveMs);
    assert.equal(tracker.lastActivityMs, baselineLastActivity);
    assert.equal(sumBucketChars(tracker), baselineBucketChars);
    assert.equal(today.netWords, 30);
    assert.ok(redoStep.snapshot.speedPerHour <= baselineSpeed);

    ts += 150;
  }
});

test('writingMetrics: boundary case "type 100 -> delete 80 -> Ctrl+Z undo" restores netWords cleanly without spiking speed or peak', () => {
  const t0 = new Date(2026, 4, 10, 15, 0, 0, 0).getTime();
  let tracker = createTypingSpeedTracker('proj::chap-a', 500, 0);
  let today = createEmptyTodayProgress(t0);

  // Type 100 words steadily across 50s (20 words every 10s -> ~7000 chars/h)
  let wordCount = 500;
  let ts = t0 + 1_000;
  for (let i = 0; i < 5; i += 1) {
    wordCount += 20;
    const step = recordTypingProgress(tracker, today, 'proj::chap-a', wordCount, ts, 'typing');
    tracker = step.tracker;
    today = step.today;
    ts += 10_000;
  }

  assert.equal(wordCount, 600);
  assert.equal(today.netWords, 100);
  const peakAfterTyping = tracker.peakSpeedPerHour;
  assert.ok(peakAfterTyping > 0);
  assert.equal(sumBucketChars(tracker), 100);

  // Delete 80 words (within PASTE_SPIKE_THRESHOLD)
  const delStep = recordTypingProgress(tracker, today, 'proj::chap-a', 520, ts, 'typing');
  tracker = delStep.tracker;
  today = delStep.today;
  assert.equal(today.netWords, 20);
  assert.equal(sumBucketChars(tracker), 20);
  assert.equal(tracker.peakSpeedPerHour, peakAfterTyping);
  const activeAfterDelete = today.activeMs;

  // Press Ctrl+Z to undo the 80-word deletion
  const undoStep = recordTypingProgress(tracker, today, 'proj::chap-a', 600, ts + 200, 'undo');
  tracker = undoStep.tracker;
  today = undoStep.today;
  assert.equal(tracker.lastWordCount, 600);
  // netWords recovers cleanly back to 100 (never inflated above 100)
  assert.equal(today.netWords, 100);
  // Speed bucket, peak speed, and activeMs are strictly untouched by undo
  assert.equal(sumBucketChars(tracker), 20);
  assert.equal(tracker.peakSpeedPerHour, peakAfterTyping);
  assert.equal(today.activeMs, activeAfterDelete);
  assert.ok(undoStep.snapshot.speedPerHour <= peakAfterTyping);

  // Another spurious undo cannot inflate netWords beyond 100
  const extraUndo = recordTypingProgress(tracker, today, 'proj::chap-a', 650, ts + 400, 'undo');
  assert.equal(extraUndo.today.netWords, 100);
  assert.equal(extraUndo.tracker.peakSpeedPerHour, peakAfterTyping);
});

test('writingMetrics: boundary case "bulk delete 200 -> multi-step Ctrl+Z undo" never inflates today.netWords, speed, or peak', () => {
  const t0 = new Date(2026, 4, 10, 16, 0, 0, 0).getTime();

  // Case 1: Single bulk delete of 200 words (above PASTE_SPIKE_THRESHOLD) followed by 5x +40 Ctrl+Z
  let tracker = createTypingSpeedTracker('proj::chap-b1', 2000, 0);
  let today = createEmptyTodayProgress(t0);

  const bulkDel = recordTypingProgress(tracker, today, 'proj::chap-b1', 1800, t0 + 1_000, 'typing');
  tracker = bulkDel.tracker;
  today = bulkDel.today;
  assert.equal(bulkDel.isBulkDelete, true);
  assert.equal(today.netWords, 0);
  assert.equal(tracker.peakSpeedPerHour, 0);

  let wc = 1800;
  let ts = t0 + 1_200;
  for (let i = 0; i < 5; i += 1) {
    wc += 40;
    const undoStep = recordTypingProgress(tracker, today, 'proj::chap-b1', wc, ts, 'undo');
    tracker = undoStep.tracker;
    today = undoStep.today;
    assert.equal(tracker.lastWordCount, wc);
    assert.equal(today.netWords, 0);
    assert.equal(today.activeMs, 0);
    assert.equal(tracker.peakSpeedPerHour, 0);
    assert.equal(undoStep.snapshot.speedPerHour, 0);
    assert.equal(undoStep.snapshot.isActivelyTyping, false);
    ts += 150;
  }

  // Case 2: 4x smaller deletions (-50 each) when today.netWords is already 0, followed by 4x +50 Ctrl+Z
  let tracker2 = createTypingSpeedTracker('proj::chap-b2', 2000, 0);
  let today2 = createEmptyTodayProgress(t0);
  let wc2 = 2000;
  let ts2 = t0 + 1_000;
  for (let i = 0; i < 4; i += 1) {
    wc2 -= 50;
    const delStep = recordTypingProgress(tracker2, today2, 'proj::chap-b2', wc2, ts2, 'typing');
    tracker2 = delStep.tracker;
    today2 = delStep.today;
    assert.equal(today2.netWords, 0);
    assert.equal(sumBucketChars(tracker2), 0);
    ts2 += 1_000;
  }

  const activeBeforeUndos = today2.activeMs;
  for (let i = 0; i < 4; i += 1) {
    wc2 += 50;
    const undoStep = recordTypingProgress(tracker2, today2, 'proj::chap-b2', wc2, ts2, 'undo');
    tracker2 = undoStep.tracker;
    today2 = undoStep.today;
    assert.equal(today2.netWords, 0);
    assert.equal(today2.activeMs, activeBeforeUndos);
    assert.equal(tracker2.peakSpeedPerHour, 0);
    assert.equal(undoStep.snapshot.speedPerHour, 0);
    ts2 += 150;
  }
});

test('writingMetrics: paste (even below threshold) and programmatic replacements never count toward speed, peak, activeMs, or netWords', () => {
  const t0 = new Date(2026, 4, 10, 17, 0, 0, 0).getTime();
  let tracker = createTypingSpeedTracker('proj::chap-paste', 300, 0);
  let today = createEmptyTodayProgress(t0);

  // Small paste (+35 chars, below PASTE_SPIKE_THRESHOLD=80)
  const smallPaste = recordTypingProgress(tracker, today, 'proj::chap-paste', 335, t0 + 1_000, 'paste');
  tracker = smallPaste.tracker;
  today = smallPaste.today;
  assert.equal(smallPaste.isPasteOrImport, true);
  assert.equal(smallPaste.changed, false);
  assert.equal(tracker.lastWordCount, 335);
  assert.equal(today.netWords, 0);
  assert.equal(today.activeMs, 0);
  assert.equal(tracker.peakSpeedPerHour, 0);
  assert.equal(smallPaste.snapshot.speedPerHour, 0);

  // Large paste (+500 chars)
  const bigPaste = recordTypingProgress(
    tracker,
    today,
    'proj::chap-paste',
    335 + PASTE_SPIKE_THRESHOLD + 420,
    t0 + 2_000,
    'paste'
  );
  tracker = bigPaste.tracker;
  today = bigPaste.today;
  assert.equal(bigPaste.isPasteOrImport, true);
  assert.equal(today.netWords, 0);
  assert.equal(tracker.peakSpeedPerHour, 0);
  assert.equal(bigPaste.snapshot.speedPerHour, 0);

  // Programmatic replace-all (+45 chars) & Git restore (-120 chars)
  const replaceAll = recordTypingProgress(
    tracker,
    today,
    'proj::chap-paste',
    tracker.lastWordCount + 45,
    t0 + 3_000,
    'programmatic'
  );
  tracker = replaceAll.tracker;
  today = replaceAll.today;
  assert.equal(replaceAll.changed, false);
  assert.equal(today.netWords, 0);
  assert.equal(today.activeMs, 0);
  assert.equal(tracker.peakSpeedPerHour, 0);
  assert.equal(replaceAll.snapshot.speedPerHour, 0);

  const gitRestore = recordTypingProgress(
    tracker,
    today,
    'proj::chap-paste',
    tracker.lastWordCount - 120,
    t0 + 4_000,
    'programmatic'
  );
  tracker = gitRestore.tracker;
  today = gitRestore.today;
  assert.equal(gitRestore.changed, false);
  assert.equal(today.netWords, 0);
  assert.equal(today.activeMs, 0);
  assert.equal(gitRestore.snapshot.speedPerHour, 0);

  // Undoing a paste after real typing must NOT wipe out real typed netWords
  const typed = recordTypingProgress(
    tracker,
    today,
    'proj::chap-paste',
    tracker.lastWordCount + 50,
    t0 + 25_000,
    'typing'
  );
  tracker = typed.tracker;
  today = typed.today;
  assert.equal(today.netWords, 50);

  const paste2 = recordTypingProgress(
    tracker,
    today,
    'proj::chap-paste',
    tracker.lastWordCount + 60,
    t0 + 26_000,
    'paste'
  );
  tracker = paste2.tracker;
  today = paste2.today;
  assert.equal(today.netWords, 50);

  const undoPaste2 = recordTypingProgress(
    tracker,
    today,
    'proj::chap-paste',
    tracker.lastWordCount - 60,
    t0 + 26_500,
    'undo'
  );
  assert.equal(undoPaste2.today.netWords, 50);
});

test('writingMetrics: delete-10 / retype-10 loop deducts from sliding window tail and prevents speed farming', () => {
  const t0 = new Date(2026, 4, 10, 18, 0, 0, 0).getTime();
  let tracker = createTypingSpeedTracker('proj::chap-loop', 500, 0);
  let today = createEmptyTodayProgress(t0);

  // Initial 10 chars typed
  let res = recordTypingProgress(tracker, today, 'proj::chap-loop', 510, t0 + 1_000, 'typing');
  tracker = res.tracker;
  today = res.today;
  const initialPeak = tracker.peakSpeedPerHour;
  assert.equal(sumBucketChars(tracker), 10);
  assert.equal(today.netWords, 10);

  // Loop: delete 10 chars, retype 10 chars, 20 times in 40 seconds
  let ts = t0 + 2_000;
  for (let i = 0; i < 20; i += 1) {
    res = recordTypingProgress(tracker, today, 'proj::chap-loop', 500, ts, 'typing');
    tracker = res.tracker;
    today = res.today;
    assert.equal(sumBucketChars(tracker), 0);
    assert.equal(today.netWords, 0);
    assert.equal(res.snapshot.speedPerHour, 0);

    ts += 1_000;
    res = recordTypingProgress(tracker, today, 'proj::chap-loop', 510, ts, 'typing');
    tracker = res.tracker;
    today = res.today;
    assert.equal(sumBucketChars(tracker), 10);
    assert.equal(today.netWords, 10);
    // Peak can never grow above initialPeak because net window chars stays at 10 while activeMs grows
    assert.ok(tracker.peakSpeedPerHour <= initialPeak);
    ts += 1_000;
  }

  // Final speed is strictly lower than initialPeak because 40s+ elapsed for only 10 net chars
  assert.ok(res.snapshot.speedPerHour < initialPeak);
});

test('writingMetrics: normal continuous typing, 15s warmup smoothing, idle pause, and chapter reset', () => {
  try {
    removeVaultStorage(TODAY_WRITING_STORAGE_KEY);
    const t0 = new Date(2026, 4, 10, 19, 0, 0, 0).getTime();
    let tracker = createTypingSpeedTracker('proj::chap-normal', 0, 0);
    let today: TodayWritingProgress = createEmptyTodayProgress(t0);

    // 1. Warmup smoothing: 6 chars (< MIN_PEAK_WINDOW_CHARS) uses MIN_SPEED_WINDOW_MS denominator
    const w1 = recordTypingProgress(tracker, today, 'proj::chap-normal', 6, t0 + 1_000, 'typing');
    tracker = w1.tracker;
    today = w1.today;
    assert.equal(today.activeMs, WARMUP_ACTIVE_MS);
    assert.equal(w1.snapshot.speedPerHour, Math.round((6 / MIN_SPEED_WINDOW_MS) * 3_600_000));
    assert.equal(w1.snapshot.peakSpeedPerHour, 0); // 6 < MIN_PEAK_WINDOW_CHARS (10)
    assert.ok(6 < MIN_PEAK_WINDOW_CHARS);

    // 2. Reaching >= 10 chars updates peak smoothly with 15s denominator clamp
    const w2 = recordTypingProgress(tracker, today, 'proj::chap-normal', 18, t0 + 7_000, 'typing');
    tracker = w2.tracker;
    today = w2.today;
    assert.equal(today.activeMs, WARMUP_ACTIVE_MS + 6_000);
    assert.equal(w2.snapshot.speedPerHour, Math.round((18 / MIN_SPEED_WINDOW_MS) * 3_600_000));
    assert.equal(w2.snapshot.peakSpeedPerHour, w2.snapshot.speedPerHour);

    // 3. Past 15s active window, actual activeMs governs speed
    const w3 = recordTypingProgress(tracker, today, 'proj::chap-normal', 48, t0 + 27_000, 'typing');
    tracker = w3.tracker;
    today = w3.today;
    const expectedActive = WARMUP_ACTIVE_MS + 6_000 + 20_000;
    assert.equal(today.activeMs, expectedActive);
    assert.equal(w3.snapshot.speedPerHour, Math.round((48 / expectedActive) * 3_600_000));
    assert.equal(w3.snapshot.peakSpeedPerHour, w3.snapshot.speedPerHour);

    // 4. Grace & idle decay
    const afterGrace = computeSpeedSnapshot(tracker, today, t0 + 27_000 + ACTIVE_TYPING_GRACE_MS + 1_000);
    assert.equal(afterGrace.isActivelyTyping, false);
    assert.ok(afterGrace.speedPerHour > 0);

    const afterIdle = computeSpeedSnapshot(tracker, today, t0 + 27_000 + IDLE_PAUSE_MS + 1_000);
    assert.equal(afterIdle.isActivelyTyping, false);
    assert.equal(afterIdle.speedPerHour, 0);

    // 5. Chapter reset clears undoableDeletedNetWords and syncs word count cleanly
    tracker = resetTrackerChapter(tracker, 'proj::chap-next', 3000, t0 + 90_000);
    assert.equal(tracker.lastWordCount, 3000);
    assert.equal(tracker.undoableDeletedNetWords, 0);
  } finally {
    removeVaultStorage(TODAY_WRITING_STORAGE_KEY);
  }
});

test('writingMetrics: saveTodayWritingProgress refuses stale zero overwrite and flushWritingHistoryVaultSync persists immediately', async () => {
  const todayKey = getLocalDateKey();
  const savedSnapshots: Array<Array<{ date: string; netWords: number }>> = [];
  const owner = Symbol('test-writing-log');
  setHostBridges(
    {
      writingLog: {
        load: async () => [],
        save: async (entries) => {
          savedSnapshots.push(entries.map((e) => ({ date: e.date, netWords: e.netWords })));
        },
      },
    },
    owner
  );

  try {
    saveTodayWritingProgress({
      date: todayKey,
      netWords: 420,
      activeMs: 60_000,
      peakSpeedPerHour: 2500,
    });
    // Attempting to save stale all-zero progress for the same day must NOT wipe out 420
    saveTodayWritingProgress({
      date: todayKey,
      netWords: 0,
      activeMs: 0,
      peakSpeedPerHour: 0,
    });
    const history = loadWritingHistory();
    const todayEntry = history.find((e) => e.date === todayKey);
    assert.ok(todayEntry);
    assert.equal(todayEntry.netWords, 420);

    const flushed = await flushWritingHistoryVaultSync();
    assert.equal(flushed.find((e) => e.date === todayKey)?.netWords, 420);
    assert.ok(savedSnapshots.length >= 1);
    assert.equal(
      savedSnapshots[savedSnapshots.length - 1].find((e) => e.date === todayKey)?.netWords,
      420
    );
  } finally {
    clearHostBridges(owner);
    removeVaultStorage(TODAY_WRITING_STORAGE_KEY);
    removeVaultStorage(WRITING_HISTORY_STORAGE_KEY);
  }
});
