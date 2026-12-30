import React, { useCallback, useEffect, useState } from 'react';
import { Check, GitCompare, GripVertical, Plus, Search } from 'lucide-react';
import { getPlotTreeIndex } from '../../lib/plotTree';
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
import { ActFilterDropdown } from '../ActFilterDropdown';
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
  leafOnly?: boolean;
  onToggleLeafOnly?: () => void;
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
  leafOnly = false,
  onToggleLeafOnly,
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
  const treeIndex = getPlotTreeIndex(data);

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
      <div className="px-3 py-2.5 border-b space-y-2" style={{ borderColor: 'var(--border-ink)' }}>
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold">{tr('情节池', 'Plot pool')}</span>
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
            {tr(`全部情节 (${data.plotCards.length})`, `All plots (${data.plotCards.length})`)}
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
              placeholder={tr('搜索情节…', 'Search plots…')}
              className="w-full pl-8 pr-2.5 py-1.5 rounded-md text-xs outline-none"
              style={{
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-ink)',
              }}
            />
          </div>
          <ActFilterDropdown
            acts={data.acts}
            value={actFilter}
            onChange={onChangeActFilter}
            allLabel={tr('全部分卷', 'All acts')}
            align="right"
            compact
          />
        </div>

        {onToggleLeafOnly && (
          <label className="flex items-center gap-1.5 text-[11px] cursor-pointer select-none" style={{ color: 'var(--text-muted)' }}>
            <input
              type="checkbox"
              checked={leafOnly}
              onChange={onToggleLeafOnly}
              className="rounded cursor-pointer"
            />
            <span>{tr('仅看最细层（叶子情节）', 'Leaf plots only')}</span>
          </label>
        )}
      </div>

      <div onScroll={handlePoolScroll} className="flex-1 overflow-y-auto p-2 space-y-1">
        {poolScenes.length === 0 ? (
          <div className="text-center py-10 text-xs" style={{ color: 'var(--text-faint)' }}>
            {poolFilter === 'unassigned'
              ? tr(
                  '所有情节都已编入章节，可切到「全部情节」将其继续加入更多章节',
                  'All scenes are assigned. Switch to "All scenes" to add them to more chapters.'
                )
              : tr('没有匹配的情节', 'No matching plots')}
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
                  className="rounded-lg px-2 py-1.5 flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing transition group hover:bg-[var(--bg-hover)]"
                  style={{
                    background: 'var(--bg-elevated)',
                    border: isSelected
                      ? '1.5px solid var(--accent-indigo)'
                      : '1px solid var(--border-ink)',
                    borderStyle: isOffscreen ? 'dashed' : 'solid',
                    borderLeft: `3px solid ${track?.color ?? '#2B4C7E'}`,
                    borderLeftStyle: 'solid',
                  }}
                >
                  <div className="flex items-center gap-1 min-w-0 flex-1">
                    <span
                      className="shrink-0 inline-flex"
                      title={tr(
                        '拖拽到右侧任意章节（可同时出现在多个章节）· 双击编辑详情',
                        'Drag into any chapter on the right · Double-click to edit'
                      )}
                    >
                      <GripVertical className="w-3 h-3 opacity-35" />
                    </span>
                    <span
                      className="font-serif-editorial font-medium text-xs truncate"
                      title={sc.title}
                    >
                      {sc.title}
                    </span>
                    {sc.parentId && treeIndex.cardById.get(sc.parentId) && (
                      <span
                        className="hidden xl:inline shrink-0 text-[10px] truncate max-w-[72px]"
                        style={{ color: 'var(--text-faint)' }}
                        title={tr(
                          `上级：${treeIndex.cardById.get(sc.parentId)!.title}`,
                          `Parent: ${treeIndex.cardById.get(sc.parentId)!.title}`
                        )}
                      >
                        ({treeIndex.cardById.get(sc.parentId)!.title})
                      </span>
                    )}
                    {isOffscreen && (
                      <span
                        className="shrink-0 whitespace-nowrap px-1 py-0.2 rounded text-[9.5px] font-medium"
                        style={{
                          background: OFFSCREEN_NODE_STYLE.softBg,
                          color: OFFSCREEN_NODE_STYLE.color,
                        }}
                        title={tr(
                          '幕后发生、不直接写进正文，仍参与因果与伏笔追踪',
                          'Happens offscreen; still tracked for causality and clues'
                        )}
                      >
                        {tr('暗线', 'Off')}
                      </span>
                    )}
                    {variantMembers.length >= 2 && sc.variantGroupId && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (sc.variantGroupId) onOpenVariantCompare(sc.variantGroupId, sc.id);
                        }}
                        className="shrink-0 inline-flex items-center gap-0.5 px-1 py-0.2 rounded text-[9.5px] font-medium cursor-pointer hover:opacity-85 transition"
                        style={{
                          background: 'var(--accent-amber-soft)',
                          color: 'var(--accent-amber)',
                        }}
                        title={tr(
                          `平行情节（共 ${variantMembers.length} 版）· 点击平行对比`,
                          `Parallel versions (${variantMembers.length}) · Click to compare`
                        )}
                      >
                        <GitCompare className="w-2.5 h-2.5" />
                        <span>{tr('平行', 'Var')}</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {assignedChapters.length > 0 ? (
                      <span
                        className="px-1.5 py-0.2 rounded text-[10px] font-mono-code shrink-0"
                        style={{
                          background: 'var(--accent-indigo-soft)',
                          color: 'var(--accent-indigo)',
                        }}
                        title={assignedChapters.map((c) => c.title).join('、')}
                      >
                        {tr(`${assignedChapters.length}章`, `${assignedChapters.length}c`)}
                      </span>
                    ) : act ? (
                      <span
                        className="text-[10px] truncate max-w-[48px] shrink-0"
                        style={{ color: 'var(--text-faint)' }}
                        title={act.name}
                      >
                        {act.name.split('·')[0].trim()}
                      </span>
                    ) : null}

                    {targetChapter &&
                      (alreadyInTarget ? (
                        <span
                          className="shrink-0 p-0.5 rounded inline-flex items-center justify-center"
                          style={{
                            background: 'var(--accent-sage-soft)',
                            color: 'var(--accent-sage)',
                          }}
                          title={tr(
                            `已加入当前选中章节「${targetChapter.title}」`,
                            `Already in "${targetChapter.title}"`
                          )}
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onAddSceneToChapter(sc.id, targetChapter.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 shrink-0 p-0.5 rounded inline-flex items-center justify-center cursor-pointer transition"
                          style={{
                            background: 'var(--accent-indigo-soft)',
                            color: 'var(--accent-indigo)',
                          }}
                          title={tr(
                            `加入「${targetChapter.title}」（不影响已有章节）`,
                            `Add to "${targetChapter.title}" (keeps existing chapters)`
                          )}
                          aria-label={tr('加入本章', 'Add to chapter')}
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      ))}
                  </div>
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
                `加载更多情节（剩余 ${remainingCount} 条）`,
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
