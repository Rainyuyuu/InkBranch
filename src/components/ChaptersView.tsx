import React, { useMemo, useState } from 'react';
import { LayoutList, PenLine, Plus } from 'lucide-react';
import { getObsidianHost } from '../lib/hostBridge';
import { isLeafPlotCard } from '../lib/plotTree';
import { formatChapterOutlineForWriting } from '../lib/storyAnalytics';
import { buildVariantGroupMap } from '../lib/textDiff';
import { useNovelCore, useWorkbenchUI } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import type { Chapter } from '../types/novel';
import {
  ChapterListSidebar,
  type ChapterDragPayload,
  type ChapterDropIndicator,
  type SceneDropIndicator,
} from './chapters/ChapterListSidebar';
import { ChapterScenePoolPanel } from './chapters/ChapterScenePoolPanel';

export interface ChaptersViewProps {
  embedded?: boolean;
  onSwitchToWrite?: (chapterId?: string) => void;
}

export const ChaptersView: React.FC<ChaptersViewProps> = ({
  embedded = false,
  onSwitchToWrite,
}) => {
  const { tr } = useI18n();
  const {
    repo,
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
    createSceneVariant,
  } = useNovelCore();
  const {
    inspector,
    setInspector,
    openVariantCompare,
    openChapterInWriter,
    notify,
  } = useWorkbenchUI();

  const [mobileComposePane, setMobileComposePane] = useState<'chapters' | 'pool'>('chapters');
  const [poolFilter, setPoolFilter] = useState<'unassigned' | 'all'>('all');
  const [actFilter, setActFilter] = useState<string>('all');
  const [leafOnly, setLeafOnly] = useState(false);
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
      if (leafOnly && !isLeafPlotCard(data, sc.id)) return false;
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
  }, [data, poolFilter, actFilter, leafOnly, search, sceneChaptersMap]);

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

  const copyChapterBrief = async (chap: Chapter) => {
    const text = formatChapterOutlineForWriting(chap, data);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedChapId(chap.id);
      notify(
        tr(
          `已复制「${chap.title}」整章简报，可直接交给写作/代笔参考`,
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
        '本章情节细纲（由墨枝生成）',
        'Chapter plot outline (generated by InkBranch)'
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
        className="h-12 px-4 sm:px-5 border-b flex items-center justify-between gap-3 shrink-0"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-3 min-w-0">
          {embedded ? (
            <div
              className="flex items-center rounded-xl p-0.5 text-xs shrink-0"
              style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
            >
              <button
                type="button"
                onClick={() => {
                  if (onSwitchToWrite) onSwitchToWrite(targetChapter?.id);
                  else if (targetChapter) openChapterInWriter(targetChapter.id);
                }}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium cursor-pointer transition whitespace-nowrap"
                style={{
                  background: 'transparent',
                  color: 'var(--text-muted)',
                }}
              >
                <PenLine className="w-3.5 h-3.5" />
                <span>{tr('正文写作', 'Write')}</span>
              </button>
              <button
                type="button"
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-semibold cursor-default whitespace-nowrap"
                style={{
                  background: 'var(--bg-elevated)',
                  color: 'var(--text-ink)',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                <LayoutList className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
                <span>{tr('章节编排', 'Compose')}</span>
              </button>
            </div>
          ) : (
            <h2 className="font-serif-editorial text-[15px] font-semibold tracking-tight shrink-0">
              {tr('章节编排', 'Chapters')}
            </h2>
          )}
          <span
            className="text-xs hidden lg:inline truncate"
            style={{ color: 'var(--text-faint)' }}
          >
            {tr(
              '支持同一情节编入多个章节 · 拖动情节或章节即可直接调整顺序',
              'Plots can belong to multiple chapters · Drag plots or chapters to reorder'
            )}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => addPlotCard()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap"
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-ink)',
              color: 'var(--text-ink)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            {tr('新建情节', 'New plot')}
          </button>
          <button
            type="button"
            onClick={() => handleAddChapter()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer shadow-xs whitespace-nowrap"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            {tr('新建章节', 'New chapter')}
          </button>
        </div>
      </header>

      {/* Compose Chapters from Plots */}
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
              {tr(`待选情节池 (${poolScenes.length})`, `Plot pool (${poolScenes.length})`)}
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
            leafOnly={leafOnly}
            onToggleLeafOnly={() => setLeafOnly((v) => !v)}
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
            onOpenInWriter={(chapId) => {
              if (onSwitchToWrite) onSwitchToWrite(chapId);
              else openChapterInWriter(chapId);
            }}
            onOpenObsidianDraft={openObsidianDraft}
          />
      </div>
    </div>
  );
};
