import { loadVaultStorage, saveVaultStorage } from './storage';

export const SPEED_BUCKET_MS = 5_000; // 5 秒一桶
export const SPEED_WINDOW_MS = 300_000; // 5 分钟（60 个 5 秒桶）滑动窗口
export const IDLE_PAUSE_MS = 60_000; // 连续无敲字超过 60 秒自动暂停计时
export const ACTIVE_TYPING_GRACE_MS = 15_000; // 距上次敲字 <= 15 秒视为正在码字
export const MIN_SPEED_WINDOW_MS = 15_000; // 实时时速分母下限 15 秒，防起步虚高暴跳
export const MIN_PEAK_WINDOW_CHARS = 10; // 窗口有效字数 >= 10 字才更新峰值时速
export const WARMUP_ACTIVE_MS = 1_500; // 首次敲字或暂停恢复时的温柔起步活跃时长
export const PASTE_SPIKE_THRESHOLD = 80; // 单次字数骤增 > 80 字视为复制粘贴或导入初稿
export const TODAY_WRITING_STORAGE_KEY = 'inkbranch_today_writing_v1';

const WINDOW_BUCKET_COUNT = Math.floor(SPEED_WINDOW_MS / SPEED_BUCKET_MS);
const MS_PER_HOUR = 3_600_000;

export interface SpeedBucket {
  bucketIndex: number; // Math.floor(ts / 5000)（5 秒一桶）
  chars: number; // 该 5 秒内有效敲入字数（仅计打字净增，过滤粘贴与大删）
  activeMs: number; // 该桶累计活跃毫秒
}

export interface TypingSpeedTracker {
  lastChapterKey: string;
  lastWordCount: number;
  lastActivityMs: number;
  activeMs: number; // 本会话累计活跃毫秒
  peakSpeedPerHour: number; // 峰值时速（字/小时）
  buckets: SpeedBucket[]; // 最近 5 分钟（60 个 5 秒桶）滑动窗口
}

export interface TodayWritingProgress {
  date: string; // YYYY-MM-DD（本地日期）
  netWords: number; // 今日累计净增字数（>= 0）
  activeMs: number; // 今日累计活跃码字毫秒
  peakSpeedPerHour: number; // 今日峰值时速
}

export interface SpeedSnapshot {
  speedPerHour: number; // 实时时速（近 5 分钟滑动窗口，不足 15 秒按平滑起步窗口防虚高暴跳）
  avgSpeedPerHour: number; // 今日/会话活跃均速
  peakSpeedPerHour: number;
  activeSeconds: number;
  isActivelyTyping: boolean; // 距上次敲字 <= 15 秒
}

export interface RecordTypingResult {
  tracker: TypingSpeedTracker;
  today: TodayWritingProgress;
  snapshot: SpeedSnapshot;
  changed: boolean;
  isChapterReset: boolean;
  isPasteOrImport: boolean;
  isBulkDelete: boolean;
  delta: number;
}

function sanitizeNonNegativeInt(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.floor(value);
}

function getBucketIndex(tsMs: number): number {
  return Math.floor(tsMs / SPEED_BUCKET_MS);
}

function pruneExpiredBuckets(buckets: readonly SpeedBucket[], nowMs: number): SpeedBucket[] {
  if (buckets.length === 0) return [];
  const currentBucketIndex = getBucketIndex(nowMs);
  const minBucketIndex = currentBucketIndex - WINDOW_BUCKET_COUNT + 1;
  return buckets.filter(
    (b) => b.bucketIndex >= minBucketIndex && b.bucketIndex <= currentBucketIndex
  );
}

function sumBuckets(buckets: readonly SpeedBucket[]): { chars: number; activeMs: number } {
  let chars = 0;
  let activeMs = 0;
  for (const bucket of buckets) {
    chars += bucket.chars;
    activeMs += bucket.activeMs;
  }
  return { chars, activeMs };
}

/**
 * 获取本地日期键 `YYYY-MM-DD`（按设备本地时区，不使用 UTC）。
 */
export function getLocalDateKey(now: Date | number = new Date()): string {
  const date = typeof now === 'number' ? new Date(now) : now;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function createEmptyTodayProgress(now: Date | number = new Date()): TodayWritingProgress {
  return {
    date: getLocalDateKey(now),
    netWords: 0,
    activeMs: 0,
    peakSpeedPerHour: 0,
  };
}

export function createTypingSpeedTracker(
  chapterKey = '',
  initialWordCount = 0,
  initialPeakSpeedPerHour = 0
): TypingSpeedTracker {
  return {
    lastChapterKey: chapterKey,
    lastWordCount: sanitizeNonNegativeInt(initialWordCount),
    lastActivityMs: 0,
    activeMs: 0,
    peakSpeedPerHour: sanitizeNonNegativeInt(initialPeakSpeedPerHour),
    buckets: [],
  };
}

/**
 * 切章 / 加载 / 恢复版本时重置基线，避免将字数跳变计入时速或今日净增。
 */
export function resetTrackerChapter(
  tracker: TypingSpeedTracker,
  chapterKey: string,
  currentWordCount: number,
  nowMs?: number
): TypingSpeedTracker {
  return {
    ...tracker,
    lastChapterKey: chapterKey,
    lastWordCount: sanitizeNonNegativeInt(currentWordCount),
    buckets:
      typeof nowMs === 'number' && Number.isFinite(nowMs)
        ? pruneExpiredBuckets(tracker.buckets, nowMs)
        : tracker.buckets,
  };
}

/**
 * 基于当前 tracker 与今日进度计算实时码字仪表盘快照。
 * 停手超过 15 秒自动切换 `isActivelyTyping: false`；停手超过 60 秒实时时速回落归零。
 */
export function computeSpeedSnapshot(
  tracker: TypingSpeedTracker,
  today: TodayWritingProgress,
  nowMs: number = Date.now()
): SpeedSnapshot {
  const todayKey = getLocalDateKey(nowMs);
  const isSameDay = today.date === todayKey;
  const effectiveToday = isSameDay ? today : createEmptyTodayProgress(nowMs);

  const timeSinceLastActivity =
    tracker.lastActivityMs > 0 ? Math.max(0, nowMs - tracker.lastActivityMs) : Infinity;
  const isActivelyTyping =
    tracker.lastActivityMs > 0 && timeSinceLastActivity <= ACTIVE_TYPING_GRACE_MS;

  const activeBuckets = pruneExpiredBuckets(tracker.buckets, nowMs);
  const { chars: windowChars, activeMs: windowActiveMs } = sumBuckets(activeBuckets);

  let speedPerHour = 0;
  if (
    tracker.lastActivityMs > 0 &&
    timeSinceLastActivity <= IDLE_PAUSE_MS &&
    windowChars > 0
  ) {
    const effectiveWindowMs = Math.max(
      windowActiveMs + timeSinceLastActivity,
      MIN_SPEED_WINDOW_MS
    );
    speedPerHour = Math.round((windowChars / effectiveWindowMs) * MS_PER_HOUR);
  }

  const totalActiveMs = isSameDay
    ? Math.max(effectiveToday.activeMs, tracker.activeMs)
    : effectiveToday.activeMs;
  const avgSpeedPerHour =
    effectiveToday.netWords > 0 && totalActiveMs > 0
      ? Math.round(
          (effectiveToday.netWords / Math.max(totalActiveMs, MIN_SPEED_WINDOW_MS)) * MS_PER_HOUR
        )
      : 0;

  const peakSpeedPerHour = isSameDay
    ? Math.max(tracker.peakSpeedPerHour, effectiveToday.peakSpeedPerHour)
    : effectiveToday.peakSpeedPerHour;

  return {
    speedPerHour,
    avgSpeedPerHour,
    peakSpeedPerHour,
    activeSeconds: Math.floor(totalActiveMs / 1000),
    isActivelyTyping,
  };
}

/**
 * 记录一次正文变动，返回不可变更新后的 tracker、today 与实时快照。
 */
export function recordTypingProgress(
  tracker: TypingSpeedTracker,
  today: TodayWritingProgress,
  chapterKey: string,
  nextWordCount: number,
  nowMs: number = Date.now()
): RecordTypingResult {
  const safeWordCount = sanitizeNonNegativeInt(nextWordCount);
  const todayKey = getLocalDateKey(nowMs);
  const dayRolledOver = today.date !== todayKey;
  const baseToday: TodayWritingProgress = dayRolledOver
    ? createEmptyTodayProgress(nowMs)
    : today;

  // 切章或首次初始化基线：只同步基准字数，不计增量
  if (chapterKey !== tracker.lastChapterKey) {
    const resetTracker: TypingSpeedTracker = {
      ...resetTrackerChapter(tracker, chapterKey, safeWordCount, nowMs),
      ...(dayRolledOver ? { activeMs: 0, peakSpeedPerHour: 0 } : {}),
    };
    return {
      tracker: resetTracker,
      today: baseToday,
      snapshot: computeSpeedSnapshot(resetTracker, baseToday, nowMs),
      changed: dayRolledOver,
      isChapterReset: true,
      isPasteOrImport: false,
      isBulkDelete: false,
      delta: 0,
    };
  }

  const delta = safeWordCount - tracker.lastWordCount;
  if (delta === 0) {
    const syncedTracker: TypingSpeedTracker = dayRolledOver
      ? {
          ...tracker,
          activeMs: 0,
          peakSpeedPerHour: 0,
          buckets: pruneExpiredBuckets(tracker.buckets, nowMs),
        }
      : tracker;
    return {
      tracker: syncedTracker,
      today: baseToday,
      snapshot: computeSpeedSnapshot(syncedTracker, baseToday, nowMs),
      changed: dayRolledOver,
      isChapterReset: false,
      isPasteOrImport: false,
      isBulkDelete: false,
      delta: 0,
    };
  }

  const prunedBuckets = pruneExpiredBuckets(tracker.buckets, nowMs);

  // 过滤粘贴 / 导入初稿 / 大段整删：推进基线但不污染打字时速与峰值
  if (Math.abs(delta) > PASTE_SPIKE_THRESHOLD) {
    const nextTracker: TypingSpeedTracker = {
      ...tracker,
      lastWordCount: safeWordCount,
      activeMs: dayRolledOver ? 0 : tracker.activeMs,
      peakSpeedPerHour: dayRolledOver ? 0 : tracker.peakSpeedPerHour,
      buckets: prunedBuckets,
    };
    return {
      tracker: nextTracker,
      today: baseToday,
      snapshot: computeSpeedSnapshot(nextTracker, baseToday, nowMs),
      changed: dayRolledOver,
      isChapterReset: false,
      isPasteOrImport: delta > PASTE_SPIKE_THRESHOLD,
      isBulkDelete: delta < -PASTE_SPIKE_THRESHOLD,
      delta,
    };
  }

  // 计算活跃时长：连续敲字 <= 60s 累计真实间隔；首次或停顿后恢复给予温柔起步时长
  let addedActiveMs = 0;
  if (tracker.lastActivityMs <= 0) {
    addedActiveMs = WARMUP_ACTIVE_MS;
  } else if (nowMs >= tracker.lastActivityMs) {
    const gap = nowMs - tracker.lastActivityMs;
    if (gap > IDLE_PAUSE_MS) {
      addedActiveMs = WARMUP_ACTIVE_MS;
    } else {
      addedActiveMs = gap;
    }
  }

  const currentBucketIndex = getBucketIndex(nowMs);
  const typedChars = delta > 0 ? delta : 0;
  const nextBuckets = prunedBuckets.map((b) => ({ ...b }));
  const lastBucket = nextBuckets[nextBuckets.length - 1];

  if (lastBucket && lastBucket.bucketIndex === currentBucketIndex) {
    lastBucket.chars += typedChars;
    lastBucket.activeMs += addedActiveMs;
  } else {
    nextBuckets.push({
      bucketIndex: currentBucketIndex,
      chars: typedChars,
      activeMs: addedActiveMs,
    });
  }

  const { chars: windowChars, activeMs: windowActiveMs } = sumBuckets(nextBuckets);
  const currentSpeedPerHour =
    windowChars > 0
      ? Math.round((windowChars / Math.max(windowActiveMs, MIN_SPEED_WINDOW_MS)) * MS_PER_HOUR)
      : 0;

  let nextPeak = dayRolledOver
    ? 0
    : Math.max(tracker.peakSpeedPerHour, baseToday.peakSpeedPerHour);
  if (windowChars >= MIN_PEAK_WINDOW_CHARS && currentSpeedPerHour > nextPeak) {
    nextPeak = currentSpeedPerHour;
  }

  const nextTracker: TypingSpeedTracker = {
    lastChapterKey: chapterKey,
    lastWordCount: safeWordCount,
    lastActivityMs: nowMs,
    activeMs: (dayRolledOver ? 0 : tracker.activeMs) + addedActiveMs,
    peakSpeedPerHour: nextPeak,
    buckets: nextBuckets,
  };

  const nextToday: TodayWritingProgress = {
    date: todayKey,
    netWords: Math.max(0, baseToday.netWords + delta),
    activeMs: baseToday.activeMs + addedActiveMs,
    peakSpeedPerHour: nextPeak,
  };

  return {
    tracker: nextTracker,
    today: nextToday,
    snapshot: computeSpeedSnapshot(nextTracker, nextToday, nowMs),
    changed: true,
    isChapterReset: false,
    isPasteOrImport: false,
    isBulkDelete: false,
    delta,
  };
}

/**
 * 读取今日写作进度（通过 Vault 级存储；跨天自动归零）。
 */
export function loadTodayWritingProgress(now: Date | number = new Date()): TodayWritingProgress {
  const todayKey = getLocalDateKey(now);
  try {
    const raw = loadVaultStorage(TODAY_WRITING_STORAGE_KEY);
    if (!raw) {
      return createEmptyTodayProgress(now);
    }
    const parsed = JSON.parse(raw) as Partial<TodayWritingProgress>;
    if (!parsed || parsed.date !== todayKey) {
      return createEmptyTodayProgress(now);
    }
    return {
      date: todayKey,
      netWords: sanitizeNonNegativeInt(parsed.netWords),
      activeMs: sanitizeNonNegativeInt(parsed.activeMs),
      peakSpeedPerHour: sanitizeNonNegativeInt(parsed.peakSpeedPerHour),
    };
  } catch {
    return createEmptyTodayProgress(now);
  }
}

/**
 * 持久化今日写作进度（统一通过 Vault 级存储保存）。
 */
export function saveTodayWritingProgress(progress: TodayWritingProgress): void {
  const payload: TodayWritingProgress = {
    date: typeof progress.date === 'string' && progress.date ? progress.date : getLocalDateKey(),
    netWords: sanitizeNonNegativeInt(progress.netWords),
    activeMs: sanitizeNonNegativeInt(progress.activeMs),
    peakSpeedPerHour: sanitizeNonNegativeInt(progress.peakSpeedPerHour),
  };
  saveVaultStorage(TODAY_WRITING_STORAGE_KEY, JSON.stringify(payload));
}
