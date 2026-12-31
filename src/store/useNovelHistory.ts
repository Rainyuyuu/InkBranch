import { useCallback, useMemo, useRef, useState } from 'react';
import type { NovelData } from '../types/novel';

export const HISTORY_MAX_ENTRIES = 60;
export const HISTORY_COALESCE_MS = 650;

export function computeAdaptiveHistoryLimit(estimatedBytes: number): number {
  if (!Number.isFinite(estimatedBytes) || estimatedBytes < 300_000) return HISTORY_MAX_ENTRIES;
  if (estimatedBytes < 800_000) return 35;
  return 20;
}

export interface HistoryState<T = NovelData> {
  past: T[];
  future: T[];
  lastPushAt: number | null;
}

export function createEmptyHistory<T = NovelData>(): HistoryState<T> {
  return { past: [], future: [], lastPushAt: null };
}

export function pushHistorySnapshot<T = NovelData>(
  state: HistoryState<T>,
  prevSnapshot: T,
  now = Date.now(),
  coalesceMs = HISTORY_COALESCE_MS,
  maxEntries = HISTORY_MAX_ENTRIES
): HistoryState<T> {
  const shouldPushNew = state.lastPushAt === null || now - state.lastPushAt > coalesceMs;
  if (!shouldPushNew && state.past.length > 0) {
    return {
      past: state.past,
      future: [],
      lastPushAt: now,
    };
  }
  const nextPast = [...state.past, prevSnapshot];
  if (nextPast.length > maxEntries) {
    nextPast.splice(0, nextPast.length - maxEntries);
  }
  return {
    past: nextPast,
    future: [],
    lastPushAt: now,
  };
}

export function popUndoSnapshot<T = NovelData>(
  state: HistoryState<T>,
  currentData: T,
  maxEntries = HISTORY_MAX_ENTRIES
): { nextState: HistoryState<T>; restored: T | null } {
  if (state.past.length === 0) {
    return { nextState: state, restored: null };
  }
  const restored = state.past[state.past.length - 1];
  const nextPast = state.past.slice(0, -1);
  const nextFuture = [currentData, ...state.future].slice(0, maxEntries);
  return {
    nextState: {
      past: nextPast,
      future: nextFuture,
      lastPushAt: null,
    },
    restored,
  };
}

export function popRedoSnapshot<T = NovelData>(
  state: HistoryState<T>,
  currentData: T,
  maxEntries = HISTORY_MAX_ENTRIES
): { nextState: HistoryState<T>; restored: T | null } {
  if (state.future.length === 0) {
    return { nextState: state, restored: null };
  }
  const [restored, ...restFuture] = state.future;
  const nextPast = [...state.past, currentData].slice(-maxEntries);
  return {
    nextState: {
      past: nextPast,
      future: restFuture,
      lastPushAt: null,
    },
    restored,
  };
}

export interface NovelHistoryController {
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  pushSnapshot: (prevSnapshot: NovelData, now?: number, maxEntries?: number) => void;
  undo: (currentData: NovelData) => NovelData | null;
  redo: (currentData: NovelData) => NovelData | null;
  clearHistory: () => void;
}

export function useNovelHistory(): NovelHistoryController {
  const historyRef = useRef<HistoryState<NovelData>>(createEmptyHistory());
  const [counts, setCounts] = useState<{ undoCount: number; redoCount: number }>({
    undoCount: 0,
    redoCount: 0,
  });

  const syncCounts = useCallback((next: HistoryState<NovelData>) => {
    setCounts((prev) =>
      prev.undoCount === next.past.length && prev.redoCount === next.future.length
        ? prev
        : { undoCount: next.past.length, redoCount: next.future.length }
    );
  }, []);

  const pushSnapshot = useCallback(
    (prevSnapshot: NovelData, now?: number, maxEntries?: number) => {
      const next = pushHistorySnapshot(
        historyRef.current,
        prevSnapshot,
        now,
        HISTORY_COALESCE_MS,
        maxEntries ?? HISTORY_MAX_ENTRIES
      );
      historyRef.current = next;
      syncCounts(next);
    },
    [syncCounts]
  );

  const undo = useCallback(
    (currentData: NovelData): NovelData | null => {
      const { nextState, restored } = popUndoSnapshot(historyRef.current, currentData);
      if (!restored) return null;
      historyRef.current = nextState;
      syncCounts(nextState);
      return restored;
    },
    [syncCounts]
  );

  const redo = useCallback(
    (currentData: NovelData): NovelData | null => {
      const { nextState, restored } = popRedoSnapshot(historyRef.current, currentData);
      if (!restored) return null;
      historyRef.current = nextState;
      syncCounts(nextState);
      return restored;
    },
    [syncCounts]
  );

  const clearHistory = useCallback(() => {
    const empty = createEmptyHistory<NovelData>();
    historyRef.current = empty;
    syncCounts(empty);
  }, [syncCounts]);

  return useMemo(
    () => ({
      canUndo: counts.undoCount > 0,
      canRedo: counts.redoCount > 0,
      undoCount: counts.undoCount,
      redoCount: counts.redoCount,
      pushSnapshot,
      undo,
      redo,
      clearHistory,
    }),
    [counts.undoCount, counts.redoCount, pushSnapshot, undo, redo, clearHistory]
  );
}
