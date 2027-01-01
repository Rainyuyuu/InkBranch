import { getWritingLogBridge, registerBeforeUnloadFlush } from './hostBridge';
import { loadVaultStorage, saveVaultStorage } from './storage';
import type { WritingDailyLogEntry } from '../types/novel';

export type { WritingDailyLogEntry };

export const SPEED_BUCKET_MS = 5_000; // 5 秒一桶
export const SPEED_WINDOW_MS = 300_000; // 5 分钟（60 个 5 秒桶）滑动窗口
export const IDLE_PAUSE_MS = 60_000; // 连续无敲字超过 60 秒自动暂停计时
export const ACTIVE_TYPING_GRACE_MS = 15_000; // 距上次敲字 <= 15 秒视为正在码字
export const MIN_SPEED_WINDOW_MS = 15_000; // 实时时速分母下限 15 秒，防起步虚高暴跳
export const MIN_PEAK_WINDOW_CHARS = 10; // 窗口有效字数 >= 10 字才更新峰值时速
export const WARMUP_ACTIVE_MS = 1_500; // 首次敲字或暂停恢复时的温柔起步活跃时长
export const PASTE_SPIKE_THRESHOLD = 80; // 单次字数骤增 > 80 字视为复制粘贴或导入初稿
export const TODAY_WRITING_STORAGE_KEY = 'inkbranch_today_writing_v1';
export const WRITING_HISTORY_STORAGE_KEY = 'inkbranch_writing_history_v1';
export const WRITING_HISTORY_MAX_DAYS = 365;

const WINDOW_BUCKET_COUNT = Math.floor(SPEED_WINDOW_MS / SPEED_BUCKET_MS);
const MS_PER_HOUR = 3_600_000;
const VAULT_HISTORY_SYNC_DEBOUNCE_MS = 2_500;
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface WritingStreakStats {
  currentStreak: number;
  longestStreak: number;
}

export interface DailyTrendPoint {
  date: string;
  label: string;
  netWords: number;
  activeMs: number;
  peakSpeedPerHour: number;
  metGoal?: boolean;
}

export type WritingChangeSource =
  | 'typing'
  | 'undo'
  | 'redo'
  | 'paste'
  | 'programmatic';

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
  /** 最近连续打字删字实际扣减掉的今日净增字数，用于 Ctrl+Z 撤销删字时安全回调而不虚增 */
  undoableDeletedNetWords?: number;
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
 * 正常打字删字时，从滑动窗口末尾（最新桶向前）扣回刚计入的字数（下限 0），
 * 防止「删 10 字再打 10 字」循环刷高实时时速与峰值。
 */
function deductCharsFromBucketsTail(buckets: SpeedBucket[], charsToDeduct: number): void {
  let remaining = sanitizeNonNegativeInt(charsToDeduct);
  for (let i = buckets.length - 1; i >= 0 && remaining > 0; i -= 1) {
    const bucket = buckets[i];
    if (bucket.chars <= 0) continue;
    const deducted = Math.min(bucket.chars, remaining);
    bucket.chars -= deducted;
    remaining -= deducted;
  }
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
    undoableDeletedNetWords: 0,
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
    undoableDeletedNetWords: 0,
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
  nowMs: number = Date.now(),
  source: WritingChangeSource = 'typing'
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
          undoableDeletedNetWords: 0,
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
  const prevUndoableDeleted = dayRolledOver
    ? 0
    : sanitizeNonNegativeInt(tracker.undoableDeletedNetWords);

  // 非打字来源（撤销 / 重做 / 粘贴 / 程序化替换或恢复）：
  // 绝不计入 5 分钟滑动窗口桶、绝不刷新峰值时速、绝不增加活跃时长，仅同步基线；
  // 若为 undo/redo 使字数回升，最多回调之前真实打字删字扣掉的今日净增，绝不虚增今日字数。
  if (source !== 'typing') {
    let nextNetWords = baseToday.netWords;
    let nextUndoableDeleted = prevUndoableDeleted;

    if ((source === 'undo' || source === 'redo') && delta > 0) {
      const restored = Math.min(delta, prevUndoableDeleted);
      nextNetWords = baseToday.netWords + restored;
      nextUndoableDeleted = prevUndoableDeleted - restored;
    } else if (source === 'paste' || source === 'programmatic') {
      nextUndoableDeleted = 0;
    }

    const nextToday: TodayWritingProgress =
      nextNetWords !== baseToday.netWords
        ? { ...baseToday, netWords: nextNetWords }
        : baseToday;

    const nextTracker: TypingSpeedTracker = {
      ...tracker,
      lastWordCount: safeWordCount,
      activeMs: dayRolledOver ? 0 : tracker.activeMs,
      peakSpeedPerHour: dayRolledOver ? 0 : tracker.peakSpeedPerHour,
      undoableDeletedNetWords: nextUndoableDeleted,
      buckets: prunedBuckets,
    };

    return {
      tracker: nextTracker,
      today: nextToday,
      snapshot: computeSpeedSnapshot(nextTracker, nextToday, nowMs),
      changed: dayRolledOver || nextNetWords !== baseToday.netWords,
      isChapterReset: false,
      isPasteOrImport: source === 'paste' && delta > 0,
      isBulkDelete: false,
      delta,
    };
  }

  // 过滤粘贴 / 导入初稿 / 大段整删：推进基线但不污染打字时速与峰值
  if (Math.abs(delta) > PASTE_SPIKE_THRESHOLD) {
    const nextTracker: TypingSpeedTracker = {
      ...tracker,
      lastWordCount: safeWordCount,
      activeMs: dayRolledOver ? 0 : tracker.activeMs,
      peakSpeedPerHour: dayRolledOver ? 0 : tracker.peakSpeedPerHour,
      undoableDeletedNetWords: 0,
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

  if (delta < 0) {
    deductCharsFromBucketsTail(nextBuckets, -delta);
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

  const nextNetWords = Math.max(0, baseToday.netWords + delta);
  const nextUndoableDeleted =
    delta < 0 ? prevUndoableDeleted + (baseToday.netWords - nextNetWords) : 0;

  const nextTracker: TypingSpeedTracker = {
    lastChapterKey: chapterKey,
    lastWordCount: safeWordCount,
    lastActivityMs: nowMs,
    activeMs: (dayRolledOver ? 0 : tracker.activeMs) + addedActiveMs,
    peakSpeedPerHour: nextPeak,
    buckets: nextBuckets,
    undoableDeletedNetWords: nextUndoableDeleted,
  };

  const nextToday: TodayWritingProgress = {
    date: todayKey,
    netWords: nextNetWords,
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

function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_KEY_RE.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(year, month - 1, day, 12, 0, 0);
  return (
    d.getFullYear() === year &&
    d.getMonth() === month - 1 &&
    d.getDate() === day
  );
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const base = isValidDateKey(dateKey) ? dateKey : getLocalDateKey();
  const year = Number(base.slice(0, 4));
  const month = Number(base.slice(5, 7));
  const day = Number(base.slice(8, 10));
  const d = new Date(year, month - 1, day + deltaDays, 12, 0, 0);
  return getLocalDateKey(d);
}

function formatTrendDateLabel(dateKey: string): string {
  const month = Number(dateKey.slice(5, 7));
  const day = Number(dateKey.slice(8, 10));
  return `${month}/${day}`;
}

function sanitizeDailyLogEntry(raw: unknown): WritingDailyLogEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<WritingDailyLogEntry>;
  if (!isValidDateKey(obj.date)) return null;
  const netWords = sanitizeNonNegativeInt(obj.netWords);
  const activeMs = sanitizeNonNegativeInt(obj.activeMs);
  const peakSpeedPerHour = sanitizeNonNegativeInt(obj.peakSpeedPerHour);
  const updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
      ? obj.updatedAt.trim()
      : undefined;
  return updatedAt
    ? { date: obj.date, netWords, activeMs, peakSpeedPerHour, updatedAt }
    : { date: obj.date, netWords, activeMs, peakSpeedPerHour };
}

function pickNewerUpdatedAt(a?: string, b?: string): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return a >= b ? a : b;
}

function mergeTwoEntries(
  a: WritingDailyLogEntry,
  b: WritingDailyLogEntry
): WritingDailyLogEntry {
  const updatedAt = pickNewerUpdatedAt(a.updatedAt, b.updatedAt);
  const merged: WritingDailyLogEntry = {
    date: a.date,
    netWords: Math.max(a.netWords, b.netWords),
    activeMs: Math.max(a.activeMs, b.activeMs),
    peakSpeedPerHour: Math.max(a.peakSpeedPerHour, b.peakSpeedPerHour),
  };
  if (updatedAt) merged.updatedAt = updatedAt;
  return merged;
}

function pruneAndSortHistory(
  entries: readonly WritingDailyLogEntry[],
  maxDays = WRITING_HISTORY_MAX_DAYS
): WritingDailyLogEntry[] {
  const byDate = new Map<string, WritingDailyLogEntry>();
  for (const raw of entries) {
    const clean = sanitizeDailyLogEntry(raw);
    if (!clean) continue;
    const prev = byDate.get(clean.date);
    byDate.set(clean.date, prev ? mergeTwoEntries(prev, clean) : clean);
  }
  const sorted = Array.from(byDate.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  if (sorted.length > maxDays) {
    return sorted.slice(sorted.length - maxDays);
  }
  return sorted;
}

function parseRawHistoryPayload(raw: string | null): WritingDailyLogEntry[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    const list = Array.isArray(parsed)
      ? parsed
      : parsed &&
          typeof parsed === 'object' &&
          Array.isArray((parsed as { entries?: unknown }).entries)
        ? (parsed as { entries: unknown[] }).entries
        : [];
    return pruneAndSortHistory(list as WritingDailyLogEntry[]);
  } catch {
    return [];
  }
}

function parseLegacyTodayEntry(): WritingDailyLogEntry | null {
  try {
    const raw = loadVaultStorage(TODAY_WRITING_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const clean = sanitizeDailyLogEntry(parsed);
    if (!clean) return null;
    if (clean.netWords === 0 && clean.activeMs === 0 && clean.peakSpeedPerHour === 0) {
      return null;
    }
    return clean;
  } catch {
    return null;
  }
}

function areHistoriesEquivalent(
  a: readonly WritingDailyLogEntry[],
  b: readonly WritingDailyLogEntry[]
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (
      a[i].date !== b[i].date ||
      a[i].netWords !== b[i].netWords ||
      a[i].activeMs !== b[i].activeMs ||
      a[i].peakSpeedPerHour !== b[i].peakSpeedPerHour
    ) {
      return false;
    }
  }
  return true;
}

/**
 * 合并两份每日码字历史记录（按日期取更大值/最新时间戳合并，天然适配多端同步零覆盖），
 * 按日期升序排列并保留最近 365 天。
 */
export function mergeWritingHistories(
  local: readonly WritingDailyLogEntry[],
  remote: readonly WritingDailyLogEntry[]
): WritingDailyLogEntry[] {
  const byDate = new Map<string, WritingDailyLogEntry>();
  for (const raw of local) {
    const clean = sanitizeDailyLogEntry(raw);
    if (!clean) continue;
    const prev = byDate.get(clean.date);
    byDate.set(clean.date, prev ? mergeTwoEntries(prev, clean) : clean);
  }
  for (const raw of remote) {
    const clean = sanitizeDailyLogEntry(raw);
    if (!clean) continue;
    const prev = byDate.get(clean.date);
    byDate.set(clean.date, prev ? mergeTwoEntries(prev, clean) : clean);
  }
  const sorted = Array.from(byDate.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  if (sorted.length > WRITING_HISTORY_MAX_DAYS) {
    return sorted.slice(sorted.length - WRITING_HISTORY_MAX_DAYS);
  }
  return sorted;
}

/**
 * 读取本地每日码字历史（最多保留近 365 天）。
 * 100% 向下兼容旧键 `inkbranch_today_writing_v1`：若旧键有有效记录则自动无损迁入历史表。
 */
export function loadWritingHistory(): WritingDailyLogEntry[] {
  const rawHistory = loadVaultStorage(WRITING_HISTORY_STORAGE_KEY);
  const stored = parseRawHistoryPayload(rawHistory);
  const legacy = parseLegacyTodayEntry();
  if (!legacy) {
    return stored;
  }
  const merged = mergeWritingHistories(stored, [legacy]);
  if (!rawHistory || !areHistoriesEquivalent(stored, merged)) {
    saveVaultStorage(WRITING_HISTORY_STORAGE_KEY, JSON.stringify(merged));
  }
  return merged;
}

function persistWritingHistoryLocal(
  entries: readonly WritingDailyLogEntry[]
): WritingDailyLogEntry[] {
  const normalized = pruneAndSortHistory(entries, WRITING_HISTORY_MAX_DAYS);
  saveVaultStorage(WRITING_HISTORY_STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}

let vaultSyncTimer: number | null = null;
let vaultSyncUnloadRegistered = false;
let vaultSyncInFlight: Promise<WritingDailyLogEntry[]> | null = null;

function ensureVaultSyncUnloadHook(): void {
  if (vaultSyncUnloadRegistered) return;
  vaultSyncUnloadRegistered = true;
  registerBeforeUnloadFlush(async () => {
    if (vaultSyncTimer !== null) {
      if (typeof window !== 'undefined') window.clearTimeout(vaultSyncTimer);
      vaultSyncTimer = null;
      await syncWritingHistoryWithVault();
    }
  });
}

function scheduleVaultHistorySync(): void {
  if (!getWritingLogBridge()) return;
  ensureVaultSyncUnloadHook();
  if (vaultSyncTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(vaultSyncTimer);
  }
  if (typeof window === 'undefined') {
    void syncWritingHistoryWithVault();
    return;
  }
  vaultSyncTimer = window.setTimeout(() => {
    vaultSyncTimer = null;
    void syncWritingHistoryWithVault();
  }, VAULT_HISTORY_SYNC_DEBOUNCE_MS);
}

/**
 * 立即清除防抖定时器并触发一次与 Vault `writing-log.json` 的双向合并同步。
 */
export async function flushWritingHistoryVaultSync(): Promise<WritingDailyLogEntry[]> {
  if (vaultSyncTimer !== null) {
    if (typeof window !== 'undefined') window.clearTimeout(vaultSyncTimer);
    vaultSyncTimer = null;
  }
  return syncWritingHistoryWithVault();
}

/**
 * 将本机码字历史与 Vault 内的 `writing-log.json` 双向合并同步：
 * 拉取远端 -> 按日期取最大值无损合并 -> 回写本机与 Vault（若存在差异）。
 */
export async function syncWritingHistoryWithVault(): Promise<WritingDailyLogEntry[]> {
  if (vaultSyncInFlight) {
    return vaultSyncInFlight;
  }
  const run = (async (): Promise<WritingDailyLogEntry[]> => {
    const local = loadWritingHistory();
    const bridge = getWritingLogBridge();
    if (!bridge) {
      return local;
    }
    try {
      const remoteRaw = await bridge.load();
      const remote = pruneAndSortHistory(remoteRaw ?? [], WRITING_HISTORY_MAX_DAYS);
      const merged = mergeWritingHistories(local, remote);
      if (!areHistoriesEquivalent(local, merged)) {
        persistWritingHistoryLocal(merged);
        const todayKey = getLocalDateKey();
        const mergedToday = merged.find((item) => item.date === todayKey);
        if (mergedToday) {
          saveVaultStorage(
            TODAY_WRITING_STORAGE_KEY,
            JSON.stringify({
              date: mergedToday.date,
              netWords: mergedToday.netWords,
              activeMs: mergedToday.activeMs,
              peakSpeedPerHour: mergedToday.peakSpeedPerHour,
            })
          );
        }
      }
      if (!areHistoriesEquivalent(remote, merged)) {
        await bridge.save(merged);
      }
      return merged;
    } catch {
      return local;
    }
  })();

  vaultSyncInFlight = run;
  try {
    return await run;
  } finally {
    if (vaultSyncInFlight === run) {
      vaultSyncInFlight = null;
    }
  }
}

/**
 * 计算连续码字打卡天数与历史最长连续天数。
 * - `currentStreak`：若今日达标从今日向前累计；否则若昨日达标（今日尚未结束）从昨日向前累计；若跨天断签则归零。
 * - `longestStreak`：历史全部记录中最长的连续达标天数。
 */
export function computeWritingStreak(
  history: readonly WritingDailyLogEntry[],
  todayKey: string = getLocalDateKey(),
  minWords = 1
): WritingStreakStats {
  const safeTodayKey = isValidDateKey(todayKey) ? todayKey : getLocalDateKey();
  const threshold = Math.max(1, sanitizeNonNegativeInt(minWords) || 1);
  const normalized = pruneAndSortHistory(history, WRITING_HISTORY_MAX_DAYS);

  const qualifiedDates: string[] = [];
  const qualifiedSet = new Set<string>();
  for (const entry of normalized) {
    if (entry.netWords >= threshold) {
      qualifiedDates.push(entry.date);
      qualifiedSet.add(entry.date);
    }
  }

  if (qualifiedDates.length === 0) {
    return { currentStreak: 0, longestStreak: 0 };
  }

  let longestStreak = 1;
  let run = 1;
  for (let i = 1; i < qualifiedDates.length; i += 1) {
    if (qualifiedDates[i] === shiftDateKey(qualifiedDates[i - 1], 1)) {
      run += 1;
      if (run > longestStreak) longestStreak = run;
    } else {
      run = 1;
    }
  }

  const yesterdayKey = shiftDateKey(safeTodayKey, -1);
  let cursor: string | null = null;
  if (qualifiedSet.has(safeTodayKey)) {
    cursor = safeTodayKey;
  } else if (qualifiedSet.has(yesterdayKey)) {
    cursor = yesterdayKey;
  }

  let currentStreak = 0;
  while (cursor && qualifiedSet.has(cursor)) {
    currentStreak += 1;
    cursor = shiftDateKey(cursor, -1);
  }

  return { currentStreak, longestStreak };
}

/**
 * 构建近 N 天的每日码字趋势序列（包含无记录日期的 0 值补齐，按日期升序）。
 */
export function buildDailyTrendSeries(
  history: readonly WritingDailyLogEntry[],
  days: number,
  todayKey: string = getLocalDateKey(),
  dailyGoal?: number
): DailyTrendPoint[] {
  const safeDays = Math.max(1, Math.min(WRITING_HISTORY_MAX_DAYS, Math.floor(days) || 14));
  const safeTodayKey = isValidDateKey(todayKey) ? todayKey : getLocalDateKey();
  const normalized = pruneAndSortHistory(history, WRITING_HISTORY_MAX_DAYS);
  const byDate = new Map<string, WritingDailyLogEntry>();
  for (const entry of normalized) {
    byDate.set(entry.date, entry);
  }

  const hasGoal = typeof dailyGoal === 'number' && Number.isFinite(dailyGoal) && dailyGoal > 0;
  const goal = hasGoal ? Math.floor(dailyGoal) : 0;

  const series: DailyTrendPoint[] = [];
  for (let offset = safeDays - 1; offset >= 0; offset -= 1) {
    const date = shiftDateKey(safeTodayKey, -offset);
    const entry = byDate.get(date);
    const netWords = entry?.netWords ?? 0;
    const activeMs = entry?.activeMs ?? 0;
    const peakSpeedPerHour = entry?.peakSpeedPerHour ?? 0;
    const point: DailyTrendPoint = {
      date,
      label: formatTrendDateLabel(date),
      netWords,
      activeMs,
      peakSpeedPerHour,
    };
    if (hasGoal) {
      point.metGoal = netWords >= goal;
    }
    series.push(point);
  }

  return series;
}

/**
 * 读取今日写作进度（通过 Vault 级存储；跨天自动归零；兼容历史表同步记录）。
 */
export function loadTodayWritingProgress(now: Date | number = new Date()): TodayWritingProgress {
  const todayKey = getLocalDateKey(now);
  let fromTodayKey: TodayWritingProgress | null = null;
  try {
    const raw = loadVaultStorage(TODAY_WRITING_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TodayWritingProgress>;
      if (parsed && parsed.date === todayKey) {
        fromTodayKey = {
          date: todayKey,
          netWords: sanitizeNonNegativeInt(parsed.netWords),
          activeMs: sanitizeNonNegativeInt(parsed.activeMs),
          peakSpeedPerHour: sanitizeNonNegativeInt(parsed.peakSpeedPerHour),
        };
      }
    }
  } catch {
    fromTodayKey = null;
  }

  const history = parseRawHistoryPayload(loadVaultStorage(WRITING_HISTORY_STORAGE_KEY));
  const fromHistory = history.find((item) => item.date === todayKey) ?? null;

  if (fromTodayKey && fromHistory) {
    return {
      date: todayKey,
      netWords: Math.max(fromTodayKey.netWords, fromHistory.netWords),
      activeMs: Math.max(fromTodayKey.activeMs, fromHistory.activeMs),
      peakSpeedPerHour: Math.max(fromTodayKey.peakSpeedPerHour, fromHistory.peakSpeedPerHour),
    };
  }
  if (fromTodayKey) return fromTodayKey;
  if (fromHistory) {
    return {
      date: todayKey,
      netWords: fromHistory.netWords,
      activeMs: fromHistory.activeMs,
      peakSpeedPerHour: fromHistory.peakSpeedPerHour,
    };
  }
  return createEmptyTodayProgress(now);
}

/**
 * 持久化今日写作进度（同时兼容旧键并写入 365 天历史表，若 Vault 桥接可用则防抖同步）。
 */
export function saveTodayWritingProgress(progress: TodayWritingProgress): void {
  const dateKey = isValidDateKey(progress.date) ? progress.date : getLocalDateKey();
  const payload: TodayWritingProgress = {
    date: dateKey,
    netWords: sanitizeNonNegativeInt(progress.netWords),
    activeMs: sanitizeNonNegativeInt(progress.activeMs),
    peakSpeedPerHour: sanitizeNonNegativeInt(progress.peakSpeedPerHour),
  };

  const existingHistory = parseRawHistoryPayload(loadVaultStorage(WRITING_HISTORY_STORAGE_KEY));
  const hasAnyMetric =
    payload.netWords > 0 || payload.activeMs > 0 || payload.peakSpeedPerHour > 0;
  const idx = existingHistory.findIndex((item) => item.date === dateKey);

  // 防御过期零值擦除：若本地历史中当日已有非 0 记录而传入全为 0，绝不覆盖
  if (!hasAnyMetric && idx >= 0) {
    const existing = existingHistory[idx];
    if (existing.netWords > 0 || existing.activeMs > 0 || existing.peakSpeedPerHour > 0) {
      return;
    }
  }

  saveVaultStorage(TODAY_WRITING_STORAGE_KEY, JSON.stringify(payload));

  if (idx >= 0 || hasAnyMetric) {
    const nextEntry: WritingDailyLogEntry = {
      ...payload,
      updatedAt: new Date().toISOString(),
    };
    const nextHistory =
      idx >= 0
        ? existingHistory.map((item, i) => (i === idx ? nextEntry : item))
        : [...existingHistory, nextEntry];
    persistWritingHistoryLocal(nextHistory);
    scheduleVaultHistorySync();
  }
}
