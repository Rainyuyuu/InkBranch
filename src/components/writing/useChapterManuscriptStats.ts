import { useEffect, useMemo, useRef, useState } from 'react';
import { getManuscriptBridge } from '../../lib/hostBridge';
import type { Chapter, RepoSnapshot } from '../../types/novel';
import type { ChapterManuscriptStat } from './WritingChapterSidebar';
import {
  STAT_BATCH_SIZE,
  STAT_PRIORITY_NEIGHBORS,
  type LoadedDocState,
} from './writingViewShared';

export interface UseChapterManuscriptStatsParams {
  repo: RepoSnapshot | null;
  chapters: Chapter[];
  projectKey: string;
  projectKeyRef: React.MutableRefObject<string>;
  activeChapterIdRef: React.MutableRefObject<string | null>;
  docRef: React.MutableRefObject<LoadedDocState | null>;
  bridge: ReturnType<typeof getManuscriptBridge>;
  resolveChapterPath: (chapter: Chapter, repo: RepoSnapshot) => string;
}

export function useChapterManuscriptStats({
  repo,
  chapters,
  projectKey,
  projectKeyRef,
  activeChapterIdRef,
  docRef,
  bridge,
  resolveChapterPath,
}: UseChapterManuscriptStatsParams) {
  const [chapterStats, setChapterStats] = useState<Record<string, ChapterManuscriptStat>>({});
  const prevStatProjectKeyRef = useRef<string>('');

  // Batch stat all chapters for sidebar word counts (never persisted into NovelData)
  const chapterPathPairs = useMemo(() => {
    if (!repo) return [];
    return chapters.map((ch) => ({
      id: ch.id,
      path: resolveChapterPath(ch, repo),
    }));
  }, [chapters, repo, resolveChapterPath]);

  const chapterPathPairsRef = useRef(chapterPathPairs);
  chapterPathPairsRef.current = chapterPathPairs;

  const chapterPathsSig = useMemo(
    () => `${projectKey}::${chapterPathPairs.map((p) => `${p.id}=${p.path}`).join('|')}`,
    [chapterPathPairs, projectKey]
  );

  // Only re-run when chapterPathsSig or bridge changes (never on unrelated outline / beat edits).
  // Cold start prioritizes active chapter + 20 neighbors, then progressively stats remaining chapters in batches of 30.
  useEffect(() => {
    const pairs = chapterPathPairsRef.current;
    const runProjectKey = projectKeyRef.current;

    if (pairs.length === 0) {
      prevStatProjectKeyRef.current = runProjectKey;
      setChapterStats({});
      return;
    }

    if (prevStatProjectKeyRef.current !== runProjectKey) {
      prevStatProjectKeyRef.current = runProjectKey;
      setChapterStats({});
    } else {
      const validIds = new Set(pairs.map((p) => p.id));
      setChapterStats((prev) => {
        let pruned = false;
        const next: Record<string, ChapterManuscriptStat> = {};
        for (const key of Object.keys(prev)) {
          if (validIds.has(key)) next[key] = prev[key];
          else pruned = true;
        }
        return pruned ? next : prev;
      });
    }

    let cancelled = false;
    const pendingTimers: number[] = [];

    const curActiveId = activeChapterIdRef.current;
    const activeIdx = curActiveId ? pairs.findIndex((p) => p.id === curActiveId) : 0;
    const centerIdx = activeIdx >= 0 ? activeIdx : 0;
    const halfWindow = Math.floor(STAT_PRIORITY_NEIGHBORS / 2);
    let prioStart = Math.max(0, centerIdx - halfWindow);
    const prioEnd = Math.min(pairs.length, prioStart + STAT_PRIORITY_NEIGHBORS + 1);
    if (prioEnd - prioStart < STAT_PRIORITY_NEIGHBORS + 1) {
      prioStart = Math.max(0, prioEnd - (STAT_PRIORITY_NEIGHBORS + 1));
    }

    const priorityPairs = pairs.slice(prioStart, prioEnd);
    const remainingPairs = [...pairs.slice(0, prioStart), ...pairs.slice(prioEnd)];

    const statAndMergeBatch = async (batch: typeof pairs) => {
      if (cancelled || batch.length === 0 || projectKeyRef.current !== runProjectKey) return;
      const uniquePaths = Array.from(new Set(batch.map((p) => p.path).filter(Boolean)));
      if (uniquePaths.length === 0) return;

      const statsByPath = await bridge.statManuscripts(uniquePaths);
      if (cancelled || projectKeyRef.current !== runProjectKey) return;

      setChapterStats((prev) => {
        const next: Record<string, ChapterManuscriptStat> = { ...prev };
        const curDoc = docRef.current;
        for (const pair of batch) {
          const diskStat = statsByPath[pair.path] ?? {
            exists: false,
            mtime: 0,
            wordCount: 0,
          };
          if (
            curDoc &&
            curDoc.projectKey === runProjectKey &&
            curDoc.chapterId === pair.id &&
            curDoc.dirty
          ) {
            next[pair.id] = {
              exists: diskStat.exists || prev[pair.id]?.exists || false,
              mtime: diskStat.mtime || prev[pair.id]?.mtime || 0,
              wordCount: prev[pair.id]?.wordCount ?? diskStat.wordCount,
            };
          } else {
            next[pair.id] = diskStat;
          }
        }
        return next;
      });
    };

    void (async () => {
      try {
        await statAndMergeBatch(priorityPairs);
        for (let offset = 0; offset < remainingPairs.length; offset += STAT_BATCH_SIZE) {
          if (cancelled || projectKeyRef.current !== runProjectKey) return;
          await new Promise<void>((resolve) => {
            const timer = window.setTimeout(resolve, 0);
            pendingTimers.push(timer);
          });
          if (cancelled || projectKeyRef.current !== runProjectKey) return;
          await statAndMergeBatch(remainingPairs.slice(offset, offset + STAT_BATCH_SIZE));
        }
      } catch {
        // Ignore transient stat failures
      }
    })();

    return () => {
      cancelled = true;
      for (const timer of pendingTimers) {
        window.clearTimeout(timer);
      }
    };
  }, [chapterPathsSig, bridge, activeChapterIdRef, docRef, projectKeyRef]);

  return { chapterStats, setChapterStats };
}
