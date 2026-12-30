import React, { useMemo, useState } from 'react';
import { LayoutList, PenTool, Plus } from 'lucide-react';
import { getObsidianHost } from '../lib/hostBridge';
import { repoClient } from '../lib/repoClient';
import {
  formatChapterOutlineForWriting,
} from '../lib/storyAnalytics';
import { buildVariantGroupMap } from '../lib/textDiff';
import { useNovel } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import type { Chapter } from '../types/novel';
import { ChapterDetailEditor } from './chapters/ChapterDetailEditor';
import {
  ChapterListSidebar,
  type ChapterDragPayload,
  type ChapterDropIndicator,
  type SceneDropIndicator,
} from './chapters/ChapterListSidebar';
import { ChapterScenePoolPanel } from './chapters/ChapterScenePoolPanel';

export const ChaptersView: React.FC = () => {
  const { tr } = useI18n();
  const {
    repo,
    inspector,
    setInspector,
    addChapter,
    updateChapter,
    moveChapter,
    reorderChapterToIndex,
    deleteChapter,
    addSceneToChapter,
    removeSceneFromChapter,
    moveSceneBetweenChapters,
    reorderSceneInChapter,
    addPlotCard,
    updatePlotCard,
    createSceneVariant,
    forkAndUpdateSceneInChapter,
    openVariantCompare,
    openChapterInWriter,
    notify,
  } = useNovel();

  const [subMode, setSubMode] = useState<'compose' | 'write'>('compose');
  const [mobileComposePane, setMobileComposePane] = useState<'chapters' | 'pool'>('chapters');
  const [poolFilter, setPoolFilter] = useState<'unassigned' | 'all'>('all');
  const [actFilter, setActFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);
  const [dragPayload, setDragPayload] = useState<ChapterDragPayload | null>(null);
  const [sceneDropIndicator, setSceneDropIndicator] = useState<SceneDropIndicator>(null);
  const [chapterDropIndicator, setChapterDropIndicator] = useState<ChapterDropIndicator>(null);
  const [copiedChapId, setCopiedChapId] = useState<string | null>(null);

  const data = repo?.data;
  const colLabel = data?.axisLabels?.columnLabel || tr('卷 / 篇章', 'Act / volume');

  const chapters = useMemo(
    () => [...(data?.chapters ?? [])].sort((a, b) => a.order - b.order),
    [data?.chapters]
  );

  const sceneMap = useMemo(
    () => new Map((data?.plotCards ?? []).map((p) => [p.id, p])),
    [data?.plotCards]
  );
  const trackMap = useMemo(
    () => new Map((data?.tracks ?? []).map((t) => [t.id, t])),
    [data?.tracks]
  );
  const actMap = useMemo(
    () => new Map((data?.acts ?? []).map((a) => [a.id, a])),
    [data?.acts]
  );
  const charMap = useMemo(
    () => new Map((data?.characters ?? []).map((c) => [c.id, c])),
    [data?.characters]
  );
  const worldMap = useMemo(
    () => new Map((data?.worldEntries ?? []).map((w) => [w.id, w])),
    [data?.worldEntries]
  );

  const sceneChaptersMap = useMemo(() => {
    const map = new Map<string, Chapter[]>();
    for (const ch of chapters) {
      for (const sid of ch.sceneIds) {
        const list = map.get(sid);
        if (list) {
          if (!list.some((existing) => existing.id === ch.id)) {
            list.push(ch);
          }
        } else {
          map.set(sid, [ch]);
        }
      }
    }
    return map;
  }, [chapters]);

  const variantGroupMap = useMemo(
    () => buildVariantGroupMap(data?.plotCards ?? []),
    [data?.plotCards]
  );

  const poolScenes = useMemo(() => {
    if (!data) return [];
    return data.plotCards.filter((sc) => {
      if (
        poolFilter === 'unassigned' &&
        (sc.isOffscreen || (sceneChaptersMap.get(sc.id)?.length ?? 0) > 0)
      ) {
        return false;
      }
      if (actFilter !== 'all' && sc.actId !== actFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          sc.title.toLowerCase().includes(q) ||
          sc.summary.toLowerCase().includes(q) ||
          sc.timeLabel.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data, poolFilter, actFilter, search, sceneChaptersMap]);

  if (!data || !repo) return null;

  const targetChapter = chapters.find((c) => c.id === activeChapterId) ?? chapters[0] ?? null;

  const unassignedCount = data.plotCards.filter(
    (s) => !s.isOffscreen && (sceneChaptersMap.get(s.id)?.length ?? 0) === 0
  ).length;

  const clearDragState = () => {
    setDragPayload(null);
    setSceneDropIndicator(null);
    setChapterDropIndicator(null);
  };

  const handleAddChapter = (title?: string) => {
    const created = addChapter(title);
    if (created) setActiveChapterId(created.id);
  };

  const handleDropScene = (
    targetChapterId: string,
    insertIndex: number | undefined,
    copyMode: boolean
  ) => {
    if (!dragPayload || dragPayload.kind === 'chapter') {
      clearDragState();
      return;
    }

    if (dragPayload.kind === 'pool-scene') {
      addSceneToChapter(dragPayload.sceneId, targetChapterId, insertIndex);
      setActiveChapterId(targetChapterId);
    } else if (dragPayload.kind === 'chapter-scene') {
      if (copyMode && dragPayload.fromChapterId !== targetChapterId) {
        addSceneToChapter(dragPayload.sceneId, targetChapterId, insertIndex);
      } else {
        moveSceneBetweenChapters(
          dragPayload.sceneId,
          dragPayload.fromChapterId,
          targetChapterId,
          insertIndex
        );
      }
      setActiveChapterId(targetChapterId);
    }

    clearDragState();
  };

  const handleDropChapter = (insertIndex: number) => {
    if (dragPayload?.kind === 'chapter') {
      reorderChapterToIndex(dragPayload.chapterId, insertIndex);
    }
    clearDragState();
  };

  const exportChapterDraft = async (chap: Chapter) => {
    const lines: string[] = [`# ${chap.title}`, ''];
    if (chap.notes.trim()) {
      lines.push(`${tr('> **备注**：', '> **Notes**: ')}${chap.notes.trim()}`);
    }
    if (chap.hook?.trim()) {
      lines.push(`${tr('> **补充备注**：', '> **Additional Notes**: ')}${chap.hook.trim()}`);
    }
    if (chap.notes.trim() || chap.hook?.trim()) {
      lines.push('');
    }

    const scenes = chap.sceneIds
      .map((sid) => sceneMap.get(sid))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));

    scenes.forEach((sc, idx) => {
      lines.push(`## ${idx + 1}. ${sc.title}${sc.timeLabel ? `（${sc.timeLabel}）` : ''}`);
      lines.push('');
      if (sc.summary.trim()) {
        lines.push(sc.summary.trim());
        lines.push('');
      }
      if (sc.beats.length > 0) {
        lines.push(`**${tr('关键桥段', 'Key Beats')}**`);
        sc.beats.forEach((b, bi) => {
          lines.push(`${bi + 1}. ${b}`);
        });
        lines.push('');
      }
      const directive = chap.sceneDirectives?.[sc.id];
      if (directive?.note?.trim()) {
        lines.push(`${tr('> **备注**：', '> **Note**: ')}${directive.note.trim()}`);
        lines.push('');
      }
      if (directive?.transitionOut?.trim()) {
        lines.push(`> **${tr('场间转场', 'Transition')}**：${directive.transitionOut.trim()}`);
        lines.push('');
      }
    });

    if (chap.draft?.trim()) {
      lines.push(`## ${tr('关键台词 / 片段摘录', 'Key Lines / Excerpts')}`);
      lines.push('');
      lines.push(chap.draft.trim());
      lines.push('');
    }

    const content = lines.join('\n').trimEnd() + '\n';
    const safeName = `${chap.title.replace(/[\\/:*?"<>|]/g, '_')}.md`;
    const saved = await repoClient.exportMarkdown(repo.projectPath ?? null, content, safeName);
    if (saved) {
      notify(
        tr(`已导出本章细纲至 ${saved}`, `Exported chapter outline to ${saved}`),
        'success'
      );
    }
  };

  const copyChapterBrief = async (chap: Chapter) => {
    const text = formatChapterOutlineForWriting(chap, data);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedChapId(chap.id);
      notify(
        tr(
          `已复制「${chap.title}」整章细纲单，可直接粘贴到写作软件`,
          `Copied writing brief for "${chap.title}" to clipboard`
        ),
        'success'
      );
      window.setTimeout(
        () => setCopiedChapId((cur) => (cur === chap.id ? null : cur)),
        2000
      );
    } catch {
      notify(
        tr('复制失败，请检查剪贴板权限', 'Copy failed. Please check clipboard permissions.'),
        'error'
      );
    }
  };

  const openObsidianDraft = async (chap: Chapter) => {
    try {
      const obsHost = getObsidianHost();
      if (!obsHost) return;
      const brief = formatChapterOutlineForWriting(chap, data);
      const calloutHeader = tr(
        '本章场景细纲（由墨枝生成）',
        'Chapter scene outline (generated by InkBranch)'
      );
      const notePath = await obsHost.openOrCreateDraftNote({
        bookTitle: data.meta.title || repo.projectName,
        title: chap.title || tr('未命名章节', 'Untitled chapter'),
        existingPath: chap.linkedNotePath,
        initialContent: `---\ninkbranch_chapter: "${chap.id}"\nbook: "${data.meta.title}"\n---\n\n# ${chap.title}\n\n> [!abstract] ${calloutHeader}\n${brief
          .split('\n')
          .map((line) => `> ${line}`)
          .join('\n')}\n\n`,
      });
      if (notePath && notePath !== chap.linkedNotePath) {
        updateChapter(chap.id, { linkedNotePath: notePath });
      }
    } catch (err) {
      notify(
        tr(
          `打开正文笔记失败：${err instanceof Error ? err.message : String(err)}`,
          `Failed to open manuscript note: ${err instanceof Error ? err.message : String(err)}`
        ),
        'error'
      );
    }
  };

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
      {/* Sleek Single-Row 48px Header */}
      <header
        className="h-12 px-5 border-b flex items-center justify-between gap-3 shrink-0"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="font-serif-editorial text-[15px] font-semibold tracking-tight shrink-0">
            {tr('章节编排', 'Chapters')}
          </h2>
          <span
            className="text-xs hidden lg:inline truncate"
            style={{ color: 'var(--text-faint)' }}
          >
            {tr(
              '支持同一场景编入多个章节 · 拖动场景或章节即可直接调整顺序',
              'Scenes can belong to multiple chapters · Drag scenes or chapters to reorder'
            )}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Sub-mode switcher */}
          <div
            className="flex rounded-xl p-0.5 text-xs"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
          >
            <button
              onClick={() => setSubMode('compose')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium cursor-pointer transition"
              style={{
                background: subMode === 'compose' ? 'var(--bg-elevated)' : 'transparent',
                color: subMode === 'compose' ? 'var(--text-ink)' : 'var(--text-muted)',
                boxShadow: subMode === 'compose' ? 'var(--shadow-card)' : 'none',
              }}
            >
              <LayoutList className="w-3.5 h-3.5" />
              {tr('场景组章', 'Compose')}
            </button>
            <button
              onClick={() => setSubMode('write')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium cursor-pointer transition"
              style={{
                background: subMode === 'write' ? 'var(--bg-elevated)' : 'transparent',
                color: subMode === 'write' ? 'var(--accent-indigo)' : 'var(--text-muted)',
                boxShadow: subMode === 'write' ? 'var(--shadow-card)' : 'none',
              }}
              title={tr('串联编辑本章场景细纲、场间转场与关键摘录', 'Edit chained scene outlines, transitions, and key excerpts')}
            >
              <PenTool className="w-3.5 h-3.5" />
              {tr('细纲台', 'Outline')}
            </button>
          </div>

          <button
            onClick={() => addPlotCard()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer"
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-ink)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            {tr('新建场景', 'New scene')}
          </button>
          <button
            onClick={() => handleAddChapter()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer shadow-xs"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            {tr('新建章节', 'New chapter')}
          </button>
        </div>
      </header>

      {/* MODE A: CHAPTER OUTLINE DESK */}
      {subMode === 'write' ? (
        <ChapterDetailEditor
          data={data}
          chapters={chapters}
          targetChapter={targetChapter}
          sceneMap={sceneMap}
          trackMap={trackMap}
          charMap={charMap}
          worldMap={worldMap}
          sceneChaptersMap={sceneChaptersMap}
          variantGroupMap={variantGroupMap}
          copiedChapId={copiedChapId}
          onSelectChapter={setActiveChapterId}
          onAddChapter={handleAddChapter}
          onSwitchToCompose={() => setSubMode('compose')}
          onCreateSceneInChapter={(chapterId) => {
            const created = addPlotCard({ title: tr('新场景', 'New scene') });
            if (created) addSceneToChapter(created.id, chapterId);
          }}
          onUpdateChapter={updateChapter}
          onUpdatePlotCard={updatePlotCard}
          onForkAndUpdateSceneInChapter={forkAndUpdateSceneInChapter}
          onOpenVariantCompare={(groupId, sceneId) => openVariantCompare(groupId, sceneId)}
          onSetInspector={setInspector}
          onCopyChapterBrief={copyChapterBrief}
          onOpenInWriter={openChapterInWriter}
          onExportChapterDraft={exportChapterDraft}
          notify={notify}
        />
      ) : (
        /* MODE B: COMPOSE CHAPTERS FROM SCENES */
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          <div
            className="md:hidden px-4 py-2 border-b flex gap-1.5 shrink-0"
            style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
          >
            <button
              type="button"
              onClick={() => setMobileComposePane('chapters')}
              className="flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
              style={{
                background:
                  mobileComposePane === 'chapters' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
                color: mobileComposePane === 'chapters' ? '#fff' : 'var(--text-muted)',
              }}
            >
              {tr(`章节目录 (${chapters.length})`, `Chapters (${chapters.length})`)}
            </button>
            <button
              type="button"
              onClick={() => setMobileComposePane('pool')}
              className="flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
              style={{
                background:
                  mobileComposePane === 'pool' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
                color: mobileComposePane === 'pool' ? '#fff' : 'var(--text-muted)',
              }}
            >
              {tr(`待选场景池 (${poolScenes.length})`, `Scene pool (${poolScenes.length})`)}
            </button>
          </div>

          <ChapterScenePoolPanel
            mobileVisible={mobileComposePane === 'pool'}
            data={data}
            colLabel={colLabel}
            poolFilter={poolFilter}
            onChangePoolFilter={setPoolFilter}
            actFilter={actFilter}
            onChangeActFilter={setActFilter}
            search={search}
            onChangeSearch={setSearch}
            poolScenes={poolScenes}
            unassignedCount={unassignedCount}
            sceneChaptersMap={sceneChaptersMap}
            variantGroupMap={variantGroupMap}
            trackMap={trackMap}
            actMap={actMap}
            targetChapter={targetChapter}
            inspector={inspector}
            onInspectScene={(sceneId) => setInspector({ kind: 'plot', id: sceneId })}
            onAddSceneToChapter={(sceneId, chapterId) => addSceneToChapter(sceneId, chapterId)}
            onOpenVariantCompare={(groupId, sceneId) => openVariantCompare(groupId, sceneId)}
            onDragStartPoolScene={(sceneId) => {
              setDragPayload({ kind: 'pool-scene', sceneId });
              setChapterDropIndicator(null);
            }}
            onDragEnd={clearDragState}
          />

          <ChapterListSidebar
            mobileVisible={mobileComposePane === 'chapters'}
            chapters={chapters}
            targetChapter={targetChapter}
            sceneMap={sceneMap}
            sceneChaptersMap={sceneChaptersMap}
            variantGroupMap={variantGroupMap}
            trackMap={trackMap}
            charMap={charMap}
            inspector={inspector}
            dragPayload={dragPayload}
            sceneDropIndicator={sceneDropIndicator}
            chapterDropIndicator={chapterDropIndicator}
            copiedChapId={copiedChapId}
            onSelectChapter={setActiveChapterId}
            onAddChapter={handleAddChapter}
            onUpdateChapter={updateChapter}
            onMoveChapter={moveChapter}
            onDeleteChapter={deleteChapter}
            onAddSceneToChapter={addSceneToChapter}
            onRemoveSceneFromChapter={removeSceneFromChapter}
            onReorderSceneInChapter={reorderSceneInChapter}
            onCreateSceneVariant={(sceneId, targetChapterId, insertIndex) => {
              createSceneVariant(sceneId, {
                targetChapterId,
                insertIndex,
                openAfterCreate: true,
              });
            }}
            onOpenVariantCompare={(groupId, sceneId) => openVariantCompare(groupId, sceneId)}
            onInspectScene={(sceneId) => setInspector({ kind: 'plot', id: sceneId })}
            onDragStartPayload={(payload) => {
              setDragPayload(payload);
              setSceneDropIndicator(null);
              setChapterDropIndicator(null);
            }}
            onDragEnd={clearDragState}
            onSetSceneDropIndicator={setSceneDropIndicator}
            onSetChapterDropIndicator={setChapterDropIndicator}
            onDropScene={handleDropScene}
            onDropChapter={handleDropChapter}
            onCopyChapterBrief={copyChapterBrief}
            onOpenInWriter={openChapterInWriter}
            onOpenObsidianDraft={openObsidianDraft}
          />
        </div>
      )}
    </div>
  );
};
