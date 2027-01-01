import { useCallback, useRef, useState } from 'react';
import { getManuscriptBridge } from '../../lib/hostBridge';
import { makeId } from '../../lib/id';
import { scanManuscriptEntities } from '../../lib/manuscriptScanner';
import { searchPriorMentions } from '../../lib/priorMentionSearch';
import {
  formatChapterOutlineForWriting,
  resolveChapterActId,
} from '../../lib/storyAnalytics';
import { useInspirations } from '../../store/InspirationContext';
import {
  createCharacterEntity,
  createForeshadowingEntity,
  createPlotCardEntity,
  createWorldEntryEntity,
  mutateAddCharacter,
  mutateAddForeshadowing,
  mutateAddPlotCard,
  mutateAddSceneToChapter,
  mutateAddWorldEntry,
} from '../../store/novelMutations';
import type {
  Chapter,
  NovelData,
  PlotCard,
  RepoSnapshot,
} from '../../types/novel';
import type { ManuscriptEditorHandle } from './ManuscriptEditorSurface';
import type {
  PrevChapterTail,
  PriorSearchState,
  StateCaptureDraft,
} from './writingViewShared';

export interface UseWritingQuickCaptureParams {
  repoRef: React.MutableRefObject<RepoSnapshot | null>;
  bridgeRef: React.MutableRefObject<ReturnType<typeof getManuscriptBridge>>;
  editorRef: React.MutableRefObject<ManuscriptEditorHandle | null>;
  activeChapter: Chapter | null;
  activeChapterId: string | null;
  canDockLeft: boolean;
  resolveChapterPath: (chapter: Chapter, repo: RepoSnapshot) => string;
  updateNovel: (updater: (draft: NovelData) => NovelData) => void;
  updatePlotCard: (id: string, patch: Partial<PlotCard>) => void;
  addSceneToChapter: (sceneId: string, chapterId: string) => void;
  addSceneStateChange: (sceneId: string, characterId: string, category: string, detail: string) => void;
  addSceneWorldStateChange: (sceneId: string, worldId: string, category: string, detail: string) => void;
  setInspector: (target: { kind: 'character' | 'world' | 'plot'; id: string } | null) => void;
  focusViewItem: (view: 'foreshadowing', id: string) => void;
  openScenesView: (tab: 'foreshadowing') => void;
  updateSettings: (patch: { writingPrompterOpen?: boolean }) => void;
  setLeftDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  notify: (
    message: string,
    tone?: 'info' | 'success' | 'error',
    action?: { label: string; onClick: () => void }
  ) => void;
  tr: (zh: string, en: string) => string;
}

export function useWritingQuickCapture({
  repoRef,
  bridgeRef,
  editorRef,
  activeChapter,
  activeChapterId,
  canDockLeft,
  resolveChapterPath,
  updateNovel,
  updatePlotCard,
  addSceneToChapter,
  addSceneStateChange,
  addSceneWorldStateChange,
  setInspector,
  focusViewItem,
  openScenesView,
  updateSettings,
  setLeftDrawerOpen,
  notify,
  tr,
}: UseWritingQuickCaptureParams) {
  const { addInspiration } = useInspirations();

  // Zero-interruption silent capture & prior-mention search states
  const [prevChapterTail, setPrevChapterTail] = useState<PrevChapterTail | null>(null);
  const [priorSearch, setPriorSearch] = useState<PriorSearchState | null>(null);
  const priorSearchSeqRef = useRef(0);
  const chapterTextCacheRef = useRef<Map<string, { mtime: number; content: string }>>(new Map());
  const [stateCaptureDraft, setStateCaptureDraft] = useState<StateCaptureDraft | null>(null);

  // Floating selection toolbar callbacks (stable refs for React.memo ManuscriptEditorSurface)
  const handleSaveSelectionToInspiration = useCallback(
    (selectedText: string) => {
      if (!selectedText.trim()) return;
      const currentRepo = repoRef.current;
      const chapTitle =
        activeChapter?.title?.trim() || tr('未命名章节', 'Untitled chapter');
      addInspiration({
        kind: 'inspiration',
        title: `${chapTitle} · ${tr('片段', 'Excerpt')}`,
        content: selectedText,
        bookScope:
          currentRepo?.data.meta.title?.trim() ||
          currentRepo?.projectName?.trim() ||
          '',
        tags: [tr('正文摘录', 'Prose clip')],
      });
      notify(tr('已存入灵感库', 'Saved to Inspirations'), 'success');
    },
    [activeChapter?.title, addInspiration, notify, repoRef, tr]
  );

  const handleCutSelectionToInspiration = useCallback(
    (selectedText: string) => {
      if (!selectedText.trim()) return;
      const currentRepo = repoRef.current;
      const chapTitle =
        activeChapter?.title?.trim() || tr('未命名章节', 'Untitled chapter');
      addInspiration({
        kind: 'inspiration',
        title: `${chapTitle} · ${tr('剪存片段', 'Cut excerpt')}`,
        content: selectedText,
        bookScope:
          currentRepo?.data.meta.title?.trim() ||
          currentRepo?.projectName?.trim() ||
          '',
        tags: [tr('正文废稿', 'Cut prose')],
      });
      notify(
        tr(
          '已剪存到灵感库（可随时 Ctrl+Z 撤销正文删除）',
          'Cut to Inspirations (press Ctrl+Z anytime to undo deletion)'
        ),
        'success'
      );
    },
    [activeChapter?.title, addInspiration, notify, repoRef, tr]
  );

  const handleInspectMatchedEntity = useCallback(
    (target: { kind: 'character' | 'world'; id: string }) => {
      setInspector(target);
    },
    [setInspector]
  );

  const handleQuickCaptureCharacter = useCallback(
    (selectedText: string, contextSentence: string) => {
      const name = selectedText.trim();
      const curData = repoRef.current?.data;
      if (!name || !curData) return;
      const existing = curData.characters.find(
        (c) => c.name.trim().toLowerCase() === name.toLowerCase()
      );
      if (existing) {
        notify(
          tr(`角色「${existing.name}」已存在`, `Character "${existing.name}" already exists`),
          'info',
          {
            label: tr('查看档案', 'View'),
            onClick: () => setInspector({ kind: 'character', id: existing.id }),
          }
        );
        return;
      }
      const created = createCharacterEntity(curData, {
        name,
        role: tr('配角', 'Supporting'),
        summary: contextSentence.trim(),
        tags: [tr('待完善', 'Needs detail')],
      });
      updateNovel((d) => mutateAddCharacter(d, created));
      notify(
        tr(`已静默建角色草稿「${name}」`, `Draft character "${name}" saved`),
        'success',
        {
          label: tr('补详情', 'Edit'),
          onClick: () => setInspector({ kind: 'character', id: created.id }),
        }
      );
    },
    [notify, repoRef, setInspector, tr, updateNovel]
  );

  const handleQuickCaptureWorld = useCallback(
    (selectedText: string, contextSentence: string) => {
      const title = selectedText.trim();
      const curData = repoRef.current?.data;
      if (!title || !curData) return;
      const existing = curData.worldEntries.find(
        (w) => w.title.trim().toLowerCase() === title.toLowerCase()
      );
      if (existing) {
        notify(
          tr(`设定「${existing.title}」已存在`, `Lore entry "${existing.title}" already exists`),
          'info',
          {
            label: tr('查看词条', 'View'),
            onClick: () => setInspector({ kind: 'world', id: existing.id }),
          }
        );
        return;
      }
      const created = createWorldEntryEntity({
        title,
        category: tr('设定', 'Lore'),
        summary: contextSentence.trim(),
        tags: [tr('待完善', 'Needs detail')],
      });
      updateNovel((d) => mutateAddWorldEntry(d, created));
      notify(
        tr(`已静默存设定草稿「${title}」`, `Draft lore "${title}" saved`),
        'success',
        {
          label: tr('补详情', 'Edit'),
          onClick: () => setInspector({ kind: 'world', id: created.id }),
        }
      );
    },
    [notify, repoRef, setInspector, tr, updateNovel]
  );

  const handleQuickCaptureForeshadowing = useCallback(
    (selectedText: string, contextSentence: string) => {
      const curData = repoRef.current?.data;
      const chap = activeChapter;
      if (!curData) return;
      const cleaned = selectedText
        .trim()
        .replace(/^[“”"'「」『』《》【】]+/, '')
        .replace(/[“”"'「」『』《》【】，。！？；：、,.!?;:]+$/, '')
        .trim();
      const titleBase = cleaned || selectedText.trim();
      if (!titleBase) return;
      const title = titleBase.length > 28 ? `${titleBase.slice(0, 28)}…` : titleBase;
      const anchorSceneId = chap?.sceneIds?.[0];
      const created = createForeshadowingEntity(curData, {
        title,
        summary: contextSentence.trim(),
        status: 'open',
        milestones: anchorSceneId
          ? [
              {
                id: makeId('fm'),
                sceneId: anchorSceneId,
                kind: 'plant',
                note: selectedText.trim().slice(0, 120),
              },
            ]
          : [],
      });
      updateNovel((d) => mutateAddForeshadowing(d, created));
      notify(
        tr(`已静默挂入待回收伏笔「${title}」`, `Open clue "${title}" saved`),
        'success',
        {
          label: tr('去伏笔页', 'Open Clues'),
          onClick: () => {
            focusViewItem('foreshadowing', created.id);
            openScenesView('foreshadowing');
          },
        }
      );
    },
    [activeChapter, focusViewItem, notify, openScenesView, repoRef, tr, updateNovel]
  );

  const handleQuickCaptureStateChange = useCallback(
    (selectedText: string, contextSentence: string) => {
      const curData = repoRef.current?.data;
      const chap = activeChapter;
      if (!curData || !chap) return;

      const selScan = scanManuscriptEntities(selectedText, curData);
      const ctxScan = scanManuscriptEntities(contextSentence, curData);

      let targetKind: 'world' | 'character' = 'world';
      let entityId = '';

      if (selScan.worldIds.length > 0) {
        targetKind = 'world';
        entityId = selScan.worldIds[0];
      } else if (selScan.characterIds.length > 0) {
        targetKind = 'character';
        entityId = selScan.characterIds[0];
      } else if (ctxScan.worldIds.length > 0) {
        targetKind = 'world';
        entityId = ctxScan.worldIds[0];
      } else if (ctxScan.characterIds.length > 0) {
        targetKind = 'character';
        entityId = ctxScan.characterIds[0];
      } else {
        const chapFirstWorld = chap.sceneIds
          .map((sid) => curData.plotCards.find((p) => p.id === sid))
          .flatMap((p) => p?.worldIds ?? [])
          .find((wid) => curData.worldEntries.some((w) => w.id === wid));
        if (chapFirstWorld) {
          targetKind = 'world';
          entityId = chapFirstWorld;
        } else if (curData.worldEntries.length > 0) {
          targetKind = 'world';
          entityId = curData.worldEntries[0].id;
        } else if (curData.characters.length > 0) {
          targetKind = 'character';
          entityId = curData.characters[0].id;
        }
      }

      const defaultSceneId =
        chap.sceneIds.length > 0
          ? chap.sceneIds[chap.sceneIds.length - 1]
          : '';

      setStateCaptureDraft({
        targetKind,
        entityId,
        category: tr('状态', 'Status'),
        detail: selectedText.trim(),
        sceneId: defaultSceneId,
      });
    },
    [activeChapter, repoRef, tr]
  );

  const closeStateCaptureDraft = useCallback(() => {
    setStateCaptureDraft(null);
    window.requestAnimationFrame(() => editorRef.current?.focus());
  }, [editorRef]);

  const commitStateCaptureDraft = useCallback(
    (createSceneIfMissing = false) => {
      const draft = stateCaptureDraft;
      const curData = repoRef.current?.data;
      const chap = activeChapter;
      if (!draft || !curData || !chap) return;
      const detail = draft.detail.trim();
      if (!detail || !draft.entityId) return;

      let targetSceneId = draft.sceneId;
      if (!targetSceneId) {
        if (!createSceneIfMissing) return;
        const createdPlot = createPlotCardEntity(curData, {
          title: chap.title.trim() || tr('本章情节', 'Chapter plot'),
          actId: chap.actId ?? '',
        });
        targetSceneId = createdPlot.id;
        updateNovel((d) =>
          mutateAddSceneToChapter(
            mutateAddPlotCard(d, createdPlot),
            createdPlot.id,
            chap.id
          )
        );
      }

      const cat = draft.category.trim() || tr('状态', 'Status');
      if (draft.targetKind === 'world') {
        addSceneWorldStateChange(targetSceneId, draft.entityId, cat, detail);
        const w = curData.worldEntries.find((e) => e.id === draft.entityId);
        notify(
          tr(
            `已记设定变动：「${w?.title || '设定'} · ${cat}」`,
            `Lore change saved: "${w?.title || 'Lore'} · ${cat}"`
          ),
          'success',
          {
            label: tr('查看情节', 'Open plot'),
            onClick: () => setInspector({ kind: 'plot', id: targetSceneId }),
          }
        );
      } else {
        addSceneStateChange(targetSceneId, draft.entityId, cat, detail);
        const ch = curData.characters.find((c) => c.id === draft.entityId);
        notify(
          tr(
            `已记角色变动：「${ch?.name || '角色'} · ${cat}」`,
            `Cast change saved: "${ch?.name || 'Cast'} · ${cat}"`
          ),
          'success',
          {
            label: tr('查看情节', 'Open plot'),
            onClick: () => setInspector({ kind: 'plot', id: targetSceneId }),
          }
        );
      }

      setStateCaptureDraft(null);
      window.requestAnimationFrame(() => editorRef.current?.focus());
    },
    [
      activeChapter,
      addSceneStateChange,
      addSceneWorldStateChange,
      editorRef,
      notify,
      repoRef,
      setInspector,
      stateCaptureDraft,
      tr,
      updateNovel,
    ]
  );

  const handleSearchPriorMentions = useCallback(
    (rawTerm: string) => {
      const term = rawTerm.trim();
      if (!term) return;
      const currentRepo = repoRef.current;
      if (!currentRepo || !activeChapter) return;
      if (canDockLeft) {
        updateSettings({ writingPrompterOpen: true });
      } else {
        setLeftDrawerOpen(true);
      }
      const seq = (priorSearchSeqRef.current += 1);
      setPriorSearch({ query: term, loading: true, results: [] });

      const otherChapters = [...(currentRepo.data.chapters ?? [])]
        .filter((c) => c.id !== activeChapter.id)
        .sort((a, b) => a.order - b.order);
      const curOrder = activeChapter.order;

      void (async () => {
        const loaded: Array<{ id: string; title: string; order: number; content: string }> = [];
        for (const ch of otherChapters) {
          let content = '';
          try {
            const path = resolveChapterPath(ch, currentRepo);
            if (path) {
              const snap = await bridgeRef.current.readManuscript(path);
              if (snap.exists && snap.content) {
                content = snap.content;
                chapterTextCacheRef.current.set(ch.id, { mtime: snap.mtime, content });
              }
            }
          } catch {
            const cached = chapterTextCacheRef.current.get(ch.id);
            if (cached) content = cached.content;
          }
          if (!content.trim() && ch.draft?.trim()) {
            content = ch.draft;
          }
          loaded.push({ id: ch.id, title: ch.title, order: ch.order, content });
        }
        if (priorSearchSeqRef.current !== seq) return;
        const results = searchPriorMentions(term, loaded, curOrder);
        setPriorSearch({ query: term, loading: false, results });
      })();
    },
    [activeChapter, bridgeRef, canDockLeft, repoRef, resolveChapterPath, setLeftDrawerOpen, updateSettings]
  );

  const handleClearPriorSearch = useCallback(() => {
    priorSearchSeqRef.current += 1;
    setPriorSearch(null);
  }, []);

  const handleUpdatePlotCardInPrompter = useCallback(
    (sceneId: string, patch: Partial<PlotCard>) => {
      updatePlotCard(sceneId, patch);
    },
    [updatePlotCard]
  );

  const handleAttachPlotToChapter = useCallback(
    (sceneId: string) => {
      if (!activeChapterId) return;
      addSceneToChapter(sceneId, activeChapterId);
      notify(tr('已挂入本章细纲', 'Attached plot to this chapter'), 'success');
    },
    [activeChapterId, addSceneToChapter, notify, tr]
  );

  const handleCreatePlotInChapter = useCallback(
    (title: string) => {
      const trimmed = title.trim();
      const chap = activeChapter;
      const curData = repoRef.current?.data;
      if (!trimmed || !chap || !curData) return;
      const actId = resolveChapterActId(chap, curData) ?? curData.acts[0]?.id ?? '';
      const created = createPlotCardEntity(curData, { title: trimmed, actId });
      updateNovel((d) => mutateAddSceneToChapter(mutateAddPlotCard(d, created), created.id, chap.id));
      notify(tr(`已新建并挂入情节「${trimmed}」`, `Created and attached "${trimmed}"`), 'success');
    },
    [activeChapter, notify, repoRef, tr, updateNovel]
  );

  const handleCopyChapterBrief = useCallback(() => {
    const curData = repoRef.current?.data;
    if (!activeChapter || !curData) return;
    const text = formatChapterOutlineForWriting(activeChapter, curData);
    void navigator.clipboard
      .writeText(text)
      .then(() => {
        notify(
          tr(
            `已复制「${activeChapter.title}」写作简报，可直接交给写作/代笔参考`,
            `Copied handoff brief for "${activeChapter.title}"`
          ),
          'success'
        );
      })
      .catch(() => {
        notify(tr('复制失败，请检查剪贴板权限', 'Copy failed'), 'error');
      });
  }, [activeChapter, notify, repoRef, tr]);

  return {
    prevChapterTail,
    setPrevChapterTail,
    priorSearch,
    stateCaptureDraft,
    setStateCaptureDraft,
    handleSaveSelectionToInspiration,
    handleCutSelectionToInspiration,
    handleInspectMatchedEntity,
    handleQuickCaptureCharacter,
    handleQuickCaptureWorld,
    handleQuickCaptureForeshadowing,
    handleQuickCaptureStateChange,
    closeStateCaptureDraft,
    commitStateCaptureDraft,
    handleSearchPriorMentions,
    handleClearPriorSearch,
    handleUpdatePlotCardInPrompter,
    handleAttachPlotToChapter,
    handleCreatePlotInChapter,
    handleCopyChapterBrief,
  };
}
