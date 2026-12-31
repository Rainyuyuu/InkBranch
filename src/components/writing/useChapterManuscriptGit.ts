import { useCallback, useMemo, useState } from 'react';
import { getManuscriptGit } from '../../lib/hostBridge';
import type { ManuscriptRepoSnapshot } from '../../lib/manuscriptMiniGit';
import {
  analyzeManuscriptWords,
  countManuscriptWords,
  type ManuscriptWordStats,
} from '../../lib/storyAnalytics';
import type { WritingChangeSource } from '../../lib/writingMetrics';
import type { ManuscriptEditorHandle } from './ManuscriptEditorSurface';
import type { ManuscriptModalMode } from './ManuscriptDiffMergeModal';
import type { ChapterManuscriptStat } from './WritingChapterSidebar';
import type { ConflictInfo, FlushOptions, LoadedDocState } from './writingViewShared';

export interface UseChapterManuscriptGitParams {
  chapterGitRepoDir: string;
  body: string;
  docRef: React.MutableRefObject<LoadedDocState | null>;
  manuscriptGitRef: React.MutableRefObject<ReturnType<typeof getManuscriptGit>>;
  editorRef: React.MutableRefObject<ManuscriptEditorHandle | null>;
  sessionBaselineRef: React.MutableRefObject<Map<string, number>>;
  sessionCurrentRef: React.MutableRefObject<Map<string, number>>;
  pendingChangeSourceRef: React.MutableRefObject<WritingChangeSource>;
  clearSaveTimers: () => void;
  clearWordStatsTimer: () => void;
  flushNow: (opts?: FlushOptions) => Promise<boolean>;
  setBody: React.Dispatch<React.SetStateAction<string>>;
  setWordStats: React.Dispatch<React.SetStateAction<ManuscriptWordStats>>;
  setConflictState: React.Dispatch<React.SetStateAction<ConflictInfo | null>>;
  setDeletedExternally: React.Dispatch<React.SetStateAction<boolean>>;
  setChapterStats: React.Dispatch<React.SetStateAction<Record<string, ChapterManuscriptStat>>>;
  recomputeSessionNetWords: (forProjectKey: string) => void;
  recordTypingForDoc: (doc: LoadedDocState, wordCount: number, source: WritingChangeSource) => void;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  tr: (zh: string, en: string) => string;
}

export function useChapterManuscriptGit({
  chapterGitRepoDir,
  body,
  docRef,
  manuscriptGitRef,
  editorRef,
  sessionBaselineRef,
  sessionCurrentRef,
  pendingChangeSourceRef,
  clearSaveTimers,
  clearWordStatsTimer,
  flushNow,
  setBody,
  setWordStats,
  setConflictState,
  setDeletedExternally,
  setChapterStats,
  recomputeSessionNetWords,
  recordTypingForDoc,
  notify,
  tr,
}: UseChapterManuscriptGitParams) {
  const [gitSnapshot, setGitSnapshot] = useState<ManuscriptRepoSnapshot | null>(null);
  const [gitLoading, setGitLoading] = useState(false);
  const [gitBusy, setGitBusy] = useState(false);
  const [gitDrawerOpen, setGitDrawerOpen] = useState(false);
  const [gitModalMode, setGitModalMode] = useState<ManuscriptModalMode | null>(null);

  // Derive real-time Git dirty state from in-memory body (zero disk IO during typing)
  const effectiveGitSnapshot = useMemo<ManuscriptRepoSnapshot | null>(() => {
    if (!gitSnapshot) return null;
    const isDirty = gitSnapshot.initialized && body !== gitSnapshot.headContent;
    return {
      ...gitSnapshot,
      isDirty,
      workingContent: body,
      branches: gitSnapshot.branches.map((b) =>
        b.isCurrent ? { ...b, hasDraft: isDirty } : b
      ),
    };
  }, [gitSnapshot, body]);

  // Apply manuscript body produced by single-chapter Git operations losslessly back to editor & .md file
  const applyBodyFromGit = useCallback(
    async (nextBody: string): Promise<void> => {
      clearSaveTimers();
      clearWordStatsTimer();
      const doc = docRef.current;
      const nextStats = analyzeManuscriptWords(nextBody);
      if (!doc) {
        setBody(nextBody);
        setWordStats(nextStats);
        return;
      }

      const oldWc = countManuscriptWords(doc.body);
      const newWc = nextStats.total;

      doc.body = nextBody;
      doc.dirty = true;
      doc.conflict = null;
      doc.deletedExternally = false;

      setBody(nextBody);
      setWordStats(nextStats);
      setConflictState(null);
      setDeletedExternally(false);

      const sessionKey = `${doc.projectKey}::${doc.chapterId}`;
      const prevBase = sessionBaselineRef.current.get(sessionKey);
      if (prevBase !== undefined) {
        sessionBaselineRef.current.set(sessionKey, prevBase + (newWc - oldWc));
      } else {
        sessionBaselineRef.current.set(sessionKey, newWc);
      }
      sessionCurrentRef.current.set(sessionKey, newWc);
      recomputeSessionNetWords(doc.projectKey);
      pendingChangeSourceRef.current = 'typing';
      recordTypingForDoc(doc, newWc, 'programmatic');

      setChapterStats((prev) => ({
        ...prev,
        [doc.chapterId]: {
          exists: prev[doc.chapterId]?.exists ?? doc.fileExistsOnDisk,
          mtime: prev[doc.chapterId]?.mtime ?? doc.syncedMtime,
          wordCount: newWc,
        },
      }));

      await flushNow({ forceOverwrite: true, explicitManual: true });
    },
    [
      clearSaveTimers,
      clearWordStatsTimer,
      docRef,
      flushNow,
      pendingChangeSourceRef,
      recomputeSessionNetWords,
      recordTypingForDoc,
      sessionBaselineRef,
      sessionCurrentRef,
      setBody,
      setChapterStats,
      setConflictState,
      setDeletedExternally,
      setWordStats,
    ]
  );

  const handleGitCommit = useCallback(
    async (message: string) => {
      if (!chapterGitRepoDir) return;
      setGitBusy(true);
      try {
        await flushNow();
        const currentBody = docRef.current?.body ?? body;
        const wc = countManuscriptWords(currentBody);
        const res = await manuscriptGitRef.current.commit(
          chapterGitRepoDir,
          message,
          currentBody,
          wc
        );
        setGitSnapshot(res.snapshot);
        if (res.skipped) {
          notify(
            tr(
              '当前正文与最新提交一致，无需重复提交',
              'Manuscript matches the latest commit; no new version needed'
            ),
            'info'
          );
        } else {
          notify(tr('已存为新版本', 'Committed as new version'), 'success');
        }
      } finally {
        setGitBusy(false);
      }
    },
    [body, chapterGitRepoDir, docRef, flushNow, manuscriptGitRef, notify, tr]
  );

  const handleGitCreateBranch = useCallback(
    async (branchName: string, fromRef?: string, commitCurrentFirst?: boolean) => {
      if (!chapterGitRepoDir) return;
      setGitBusy(true);
      try {
        await flushNow();
        const currentBody = docRef.current?.body ?? body;
        const wc = countManuscriptWords(currentBody);
        const snapshot = await manuscriptGitRef.current.createBranch(
          chapterGitRepoDir,
          branchName,
          fromRef,
          currentBody,
          {
            commitCurrentFirstMessage: commitCurrentFirst
              ? tr(
                  `创建分支「${branchName}」前自动提交`,
                  `Auto-commit before creating branch "${branchName}"`
                )
              : undefined,
            wordCount: wc,
          }
        );
        if (snapshot.workingContent !== currentBody) {
          await applyBodyFromGit(snapshot.workingContent);
        }
        setGitSnapshot(snapshot);
        notify(
          tr(
            `已创建并切换到单章分支「${branchName}」`,
            `Created and switched to branch "${branchName}"`
          ),
          'success'
        );
      } finally {
        setGitBusy(false);
      }
    },
    [applyBodyFromGit, body, chapterGitRepoDir, docRef, flushNow, manuscriptGitRef, notify, tr]
  );

  const handleGitCheckoutBranch = useCallback(
    async (branchName: string) => {
      if (!chapterGitRepoDir) return;
      setGitBusy(true);
      try {
        await flushNow();
        const currentBody = docRef.current?.body ?? body;
        const snapshot = await manuscriptGitRef.current.checkoutBranch(
          chapterGitRepoDir,
          branchName,
          currentBody
        );
        await applyBodyFromGit(snapshot.workingContent);
        setGitSnapshot(snapshot);
        const displayName = branchName === 'main' ? tr('主稿', 'Main') : branchName;
        notify(
          tr(
            `已切换到单章分支「${displayName}」`,
            `Switched to chapter branch "${displayName}"`
          ),
          'success'
        );
      } finally {
        setGitBusy(false);
      }
    },
    [applyBodyFromGit, body, chapterGitRepoDir, docRef, flushNow, manuscriptGitRef, notify, tr]
  );

  const handleGitDeleteBranch = useCallback(
    async (branchName: string) => {
      if (!chapterGitRepoDir) return;
      setGitBusy(true);
      try {
        const currentBody = docRef.current?.body ?? body;
        const snapshot = await manuscriptGitRef.current.deleteBranch(
          chapterGitRepoDir,
          branchName,
          currentBody
        );
        setGitSnapshot(snapshot);
        notify(
          tr(`已删除单章分支「${branchName}」`, `Deleted chapter branch "${branchName}"`),
          'info'
        );
      } finally {
        setGitBusy(false);
      }
    },
    [body, chapterGitRepoDir, manuscriptGitRef, notify, tr]
  );

  const handleGitRenameBranch = useCallback(
    async (oldName: string, newName: string) => {
      if (!chapterGitRepoDir) return;
      setGitBusy(true);
      try {
        const currentBody = docRef.current?.body ?? body;
        const snapshot = await manuscriptGitRef.current.renameBranch(
          chapterGitRepoDir,
          oldName,
          newName,
          currentBody
        );
        setGitSnapshot(snapshot);
        notify(
          tr(
            `已将分支「${oldName}」重命名为「${newName}」`,
            `Renamed branch "${oldName}" to "${newName}"`
          ),
          'success'
        );
      } finally {
        setGitBusy(false);
      }
    },
    [body, chapterGitRepoDir, manuscriptGitRef, notify, tr]
  );

  const handleGitRestoreCommit = useCallback(
    async (ref: string) => {
      if (!chapterGitRepoDir) return;
      setGitBusy(true);
      try {
        await flushNow();
        const currentBody = docRef.current?.body ?? body;
        const wc = countManuscriptWords(currentBody);
        const res = await manuscriptGitRef.current.restoreCommitToWorking(
          chapterGitRepoDir,
          ref,
          currentBody,
          wc
        );
        await applyBodyFromGit(res.snapshot.workingContent);
        setGitSnapshot(res.snapshot);
        if (res.autoBackedUp) {
          notify(
            tr(
              '已恢复该版本，原未提交改动已自动存档备份',
              'Restored version; previous uncommitted edits were automatically backed up'
            ),
            'success'
          );
        } else {
          notify(tr('已恢复该版本正文', 'Restored version to working draft'), 'success');
        }
      } finally {
        setGitBusy(false);
      }
    },
    [applyBodyFromGit, body, chapterGitRepoDir, docRef, flushNow, manuscriptGitRef, notify, tr]
  );

  const handleGitCompareRef = useCallback((leftRef: string, rightRef?: string) => {
    setGitModalMode({
      kind: 'compare',
      leftRef,
      rightRef: rightRef ?? '__working__',
    });
  }, []);

  const handleGitMergeBranch = useCallback(
    async (sourceBranch: string) => {
      if (!chapterGitRepoDir) return;
      setGitBusy(true);
      try {
        await flushNow();
        const currentBody = docRef.current?.body ?? body;
        const mergePrep = await manuscriptGitRef.current.prepareMerge(
          chapterGitRepoDir,
          sourceBranch,
          currentBody
        );
        setGitModalMode({
          kind: 'merge',
          sourceBranch,
          mergePrep,
        });
      } finally {
        setGitBusy(false);
      }
    },
    [body, chapterGitRepoDir, docRef, flushNow, manuscriptGitRef]
  );

  const handleGitConfirmMerge = useCallback(
    async (sourceBranch: string, mergedContent: string, commitMessage: string) => {
      if (!chapterGitRepoDir) return;
      setGitBusy(true);
      try {
        const snapshot = await manuscriptGitRef.current.completeMerge(
          chapterGitRepoDir,
          sourceBranch,
          mergedContent,
          countManuscriptWords(mergedContent),
          commitMessage
        );
        await applyBodyFromGit(snapshot.workingContent);
        setGitSnapshot(snapshot);
        setGitModalMode(null);
        notify(
          tr(
            '分支合并完成并已存为新版本',
            'Branch merged and committed as new version'
          ),
          'success'
        );
      } finally {
        setGitBusy(false);
      }
    },
    [applyBodyFromGit, chapterGitRepoDir, manuscriptGitRef, notify, tr]
  );

  const handleReadGitRefContent = useCallback(
    async (ref: string): Promise<string> => {
      if (!chapterGitRepoDir) return '';
      return manuscriptGitRef.current.readRefContent(chapterGitRepoDir, ref);
    },
    [chapterGitRepoDir, manuscriptGitRef]
  );

  const handleGitInsertSnippet = useCallback(
    (text: string) => {
      editorRef.current?.insertAtCursor(text);
      notify(tr('已插入到当前光标处', 'Inserted at current cursor'), 'info');
    },
    [editorRef, notify, tr]
  );

  return {
    gitSnapshot,
    setGitSnapshot,
    gitLoading,
    setGitLoading,
    gitBusy,
    gitDrawerOpen,
    setGitDrawerOpen,
    gitModalMode,
    setGitModalMode,
    effectiveGitSnapshot,
    handleGitCommit,
    handleGitCreateBranch,
    handleGitCheckoutBranch,
    handleGitDeleteBranch,
    handleGitRenameBranch,
    handleGitRestoreCommit,
    handleGitCompareRef,
    handleGitMergeBranch,
    handleGitConfirmMerge,
    handleReadGitRefContent,
    handleGitInsertSnippet,
  };
}
