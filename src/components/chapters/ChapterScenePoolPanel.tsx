import React, { useCallback, useEffect, useState } from 'react';
import { Check, GitCompare, GripVertical, Plus, Search } from 'lucide-react';
import { isOffscreenPlotCard, OFFSCREEN_NODE_STYLE } from '../../lib/storyConstants';
import { useNovel } from '../../store/NovelContext';
import { useI18n } from '../../store/SettingsContext';
import type {
  Chapter,
  InspectorTarget,
  NovelData,
  PlotCard,
  TimelineAct,
  TimelineTrack,
} from '../../types/novel';
import { SceneHoverPreviewTrigger } from '../scenes/SceneHoverPreviewCard';

const POOL_PAGE_SIZE = 80;

interface ChapterScenePoolPanelProps {
  mobileVisible?: boolean;
  data: NovelData;
  colLabel: string;
  poolFilter: 'unassigned' | 'all';
  onChangePoolFilter: (filter: 'unassigned' | 'all') => void;
  actFilter: string;
  onChangeActFilter: (actId: string) => void;
  search: string;
  onChangeSearch: (query: string) => void;
  poolScenes: PlotCard[];
  unassignedCount: number;
  sceneChaptersMap: Map<string, Chapter[]>;
  variantGroupMap: Map<string, PlotCard[]>;
  trackMap: Map<string, TimelineTrack>;
  actMap: Map<string, TimelineAct>;
  targetChapter: Chapter | null;
  inspector: InspectorTarget;
  onInspectScene: (sceneId: string) => void;
  onAddSceneToChapter: (sceneId: string, chapterId: string) => void;
  onOpenVariantCompare: (groupId: string, sceneId: string) => void;
  onDragStartPoolScene: (sceneId: string) => void;
  onDragEnd: () => void;
}

export const ChapterScenePoolPanel: React.FC<ChapterScenePoolPanelProps> = ({
  mobileVisible = true,
  data,
  colLabel,
  poolFilter,
  onChangePoolFilter,
  actFilter,
  onChangeActFilter,
  search,
  onChangeSearch,
  poolScenes,
  unassignedCount,
  sceneChaptersMap,
  variantGroupMap,
  trackMap,
  actMap,
  targetChapter,
  inspector,
  onInspectScene,
  onAddSceneToChapter,
  onOpenVariantCompare,
  onDragStartPoolScene,
  onDragEnd,
}) => {
  const { tr } = useI18n();
  const { setInspector } = useNovel();
  const [visibleCount, setVisibleCount] = useState(POOL_PAGE_SIZE);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const handleNavigateEntity = useCallback(
    (target: { kind: 'character' | 'world'; id: string }) => setInspector(target),
    [setInspector]
  );

  useEffect(() => {
    setVisibleCount(POOL_PAGE_SIZE);
  }, [poolFilter, actFilter, search]);

  const displayedScenes =
    poolScenes.length > visibleCount ? poolScenes.slice(0, visibleCount) : poolScenes;
  const remainingCount = poolScenes.length - displayedScenes.length;

  const loadMoreScenes = useCallback(() => {
    setVisibleCount((prev) => Math.min(poolScenes.length, prev + POOL_PAGE_SIZE));
  }, [poolScenes.length]);

  const handlePoolScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      if (remainingCount <= 0) return;
      const el = e.currentTarget;
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 240) {
        loadMoreScenes();
      }
    },
    [remainingCount, loadMoreScenes]
  );

  return (
    <div
      className={`${
        mobileVisible ? 'flex' : 'hidden md:flex'
      } w-full md:w-[300px] xl:w-[340px] shrink-0 md:border-r flex-col overflow-hidden flex-1 md:flex-none`}
      style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
    >
      <div className="p-3.5 border-b space-y-2.5" style={{ borderColor: 'var(--border-ink)' }}>
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold">{tr('场景库', 'Scene pool')}</span>
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {tr(
              `待编章 ${unassignedCount} / 共 ${data.plotCards.length}`,
              `${unassignedCount} unassigned / ${data.plotCards.length} total`
            )}
          </span>
        </div>

        <div
          className="flex rounded-lg p-0.5 text-xs"
          style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
        >
          <button
            onClick={() => onChangePoolFilter('all')}
            className="flex-1 py-1 rounded-md text-xs font-medium cursor-pointer transition"
            style={{
              background: poolFilter === 'all' ? 'var(--bg-elevated)' : 'transparent',
              color: poolFilter === 'all' ? 'var(--text-ink)' : 'var(--text-muted)',
            }}
          >
            {tr(`全部场景 (${data.plotCards.length})`, `All scenes (${data.plotCards.length})`)}
          </button>
          <button
            onClick={() => onChangePoolFilter('unassigned')}
            className="flex-1 py-1 rounded-md text-xs font-medium cursor-pointer transition"
            style={{
              background: poolFilter === 'unassigned' ? 'var(--bg-elevated)' : 'transparent',
              color: poolFilter === 'unassigned' ? 'var(--text-ink)' : 'var(--text-muted)',
            }}
          >
            {tr(`未编入章节 (${unassignedCount})`, `Unassigned (${unassignedCount})`)}
          </button>
        </div>

        <div className="flex gap-1.5">
          <div className="relative flex-1">
            <Search
              className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--text-faint)' }}
            />
            <input
              value={search}
              onChange={(e) => onChangeSearch(e.target.value)}
              placeholder={tr('搜索场景…', 'Search scenes…')}
              className="w-full pl-8 pr-2.5 py-1.5 rounded-md text-xs outline-none"
              style={{
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-ink)',
              }}
            />
          </div>
          <select
            value={actFilter}
            onChange={(e) => onChangeActFilter(e.target.value)}
            className="px-2 py-1.5 rounded-md text-xs outline-none cursor-pointer max-w-[120px]"
            style={{
              background: 'var(--bg-canvas)',
              border: '1px solid var(--border-ink)',
              color: 'var(--text-ink)',
            }}
            title={tr(`按${colLabel}筛选`, `Filter by ${colLabel}`)}
          >
            <option value="all">{tr(`全部${colLabel}`, `All ${colLabel}`)}</option>
            {data.acts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div onScroll={handlePoolScroll} className="flex-1 overflow-y-auto p-3 space-y-2">
        {poolScenes.length === 0 ? (
          <div className="text-center py-10 text-xs" style={{ color: 'var(--text-faint)' }}>
            {poolFilter === 'unassigned'
              ? tr(
                  '所有场景都已编入章节，可切到「全部场景」将其继续加入更多章节',
                  'All scenes are assigned. Switch to "All scenes" to add them to more chapters.'
                )
              : tr('没有匹配的场景', 'No matching scenes')}
          </div>
        ) : (
          <>
          {displayedScenes.map((sc) => {
            const track = trackMap.get(sc.trackId);
            const act = actMap.get(sc.actId);
            const assignedChapters = sceneChaptersMap.get(sc.id) ?? [];
            const variantMembers = sc.variantGroupId
              ? (variantGroupMap.get(sc.variantGroupId) ?? [])
              : [];
            const alreadyInTarget = Boolean(
              targetChapter && assignedChapters.some((ch) => ch.id === targetChapter.id)
            );
            const isSelected = inspector?.kind === 'plot' && inspector.id === sc.id;
            const isOffscreen = isOffscreenPlotCard(sc);

            return (
              <SceneHoverPreviewTrigger
                key={sc.id}
                card={sc}
                data={data}
                disabled={draggingId === sc.id}
                onOpenScene={onInspectScene}
                onNavigateEntity={handleNavigateEntity}
              >
                <div
                  draggable
                  onDragStart={(e) => {
                    setDraggingId(sc.id);
                    e.dataTransfer.effectAllowed = 'copy';
                    e.dataTransfer.setData('text/plain', sc.id);
                    onDragStartPoolScene(sc.id);
                  }}
                  onDragEnd={() => {
                    setDraggingId(null);
                    onDragEnd();
                  }}
                  onDoubleClick={() => onInspectScene(sc.id)}
                  className="rounded-lg p-2.5 cursor-grab active:cursor-grabbing transition group"
                  style={{
                    background: 'var(--bg-elevated)',
                    border: isSelected
                      ? '1.5px solid var(--accent-indigo)'
                      : '1px solid var(--border-ink)',
                    borderStyle: isOffscreen ? 'dashed' : 'solid',
                    borderLeft: `4px solid ${track?.color ?? '#2B4C7E'}`,
                    borderLeftStyle: 'solid',
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1 min-w-0">
                      <span
                        className="shrink-0 inline-flex"
                        title={tr(
                          '拖拽到右侧任意章节的指定位置（可同时出现在多个章节）· 双击编辑详情',
                          'Drag into any chapter position on the right (can appear in multiple chapters) · Double-click to edit'
                        )}
                      >
                        <GripVertical className="w-3.5 h-3.5 opacity-40" />
                      </span>
                      <span className="font-serif-editorial font-semibold text-xs truncate">
                        {sc.title}
                      </span>
                      {isOffscreen && (
                        <span
                          className="shrink-0 whitespace-nowrap px-1.5 py-0.5 rounded text-[9.5px] font-medium"
                          style={{
                            background: OFFSCREEN_NODE_STYLE.softBg,
                            color: OFFSCREEN_NODE_STYLE.color,
                          }}
                          title={tr(
                            '幕后发生、不直接写进正文，仍参与因果与伏笔追踪',
                            'Happens offscreen; still tracked for causality and clues'
                          )}
                        >
                          {tr('幕后暗线', 'Offscreen')}
                        </span>
                      )}
                    </div>
                  {targetChapter &&
                    (alreadyInTarget ? (
                      <span
                        className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-medium flex items-center gap-0.5"
                        style={{
                          background: 'var(--accent-sage-soft)',
                          color: 'var(--accent-sage)',
                        }}
                        title={tr(
                          `已加入当前选中章节「${targetChapter.title}」`,
                          `Already in "${targetChapter.title}"`
                        )}
                      >
                        <Check className="w-2.5 h-2.5" />
                        {tr('已在本章', 'Added')}
                      </span>
                    ) : (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onAddSceneToChapter(sc.id, targetChapter.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 shrink-0 px-1.5 py-0.5 rounded text-[10px] font-medium flex items-center gap-0.5 cursor-pointer transition"
                        style={{
                          background: 'var(--accent-indigo-soft)',
                          color: 'var(--accent-indigo)',
                        }}
                        title={tr(
                          `加入「${targetChapter.title}」（不影响已有章节）`,
                          `Add to "${targetChapter.title}" (keeps existing chapters)`
                        )}
                      >
                        <Plus className="w-2.5 h-2.5" />
                        {tr('加入', 'Add')}
                      </button>
                    ))}
                </div>

                <div
                  className="mt-1 flex items-center gap-1.5 flex-wrap text-[10.5px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {act && <span>{act.name.split('·')[0].trim()}</span>}
                  {sc.timeLabel && <span>· {sc.timeLabel}</span>}
                </div>

                {sc.summary && (
                  <p className="text-[11px] mt-1 line-clamp-2" style={{ color: 'var(--text-muted)' }}>
                    {sc.summary}
                  </p>
                )}

                {(assignedChapters.length > 0 || variantMembers.length >= 2) && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {variantMembers.length >= 2 && sc.variantGroupId && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (sc.variantGroupId) onOpenVariantCompare(sc.variantGroupId, sc.id);
                        }}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer hover:opacity-85 transition"
                        style={{
                          background: 'var(--accent-amber-soft)',
                          color: 'var(--accent-amber)',
                        }}
                        title={tr(
                          `平行场景（共 ${variantMembers.length} 版）· 点击平行对比`,
                          `Parallel versions (${variantMembers.length}) · Click to compare`
                        )}
                      >
                        <GitCompare className="w-2.5 h-2.5" />
                        <span>
                          {sc.variantLabel
                            ? tr(`平行版·${sc.variantLabel}`, `Parallel·${sc.variantLabel}`)
                            : tr(`平行版 ×${variantMembers.length}`, `Parallel ×${variantMembers.length}`)}
                        </span>
                      </button>
                    )}
                    {assignedChapters.map((ch) => (
                      <span
                        key={ch.id}
                        className="px-1.5 py-0.5 rounded text-[10px] font-medium truncate max-w-[140px]"
                        style={{
                          background: 'var(--accent-indigo-soft)',
                          color: 'var(--accent-indigo)',
                        }}
                        title={ch.title}
                      >
                        {ch.title}
                      </span>
                    ))}
                  </div>
                )}
                </div>
              </SceneHoverPreviewTrigger>
            );
          })}
          {remainingCount > 0 && (
            <button
              type="button"
              onClick={loadMoreScenes}
              className="w-full py-2 rounded-lg text-xs font-medium cursor-pointer transition hover:bg-[var(--bg-hover)]"
              style={{
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-muted)',
              }}
            >
              {tr(
                `加载更多场景（剩余 ${remainingCount} 场）`,
                `Load more scenes (${remainingCount} remaining)`
              )}
            </button>
          )}
          </>
        )}
      </div>
    </div>
  );
};
