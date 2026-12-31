import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart2,
  Check,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  Filter,
  Flag,
  GitCompare,
  Layers,
  LayoutList,
  Network,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { getPlotTreeIndex, isPlotCardEffectivelyCompleted } from '../lib/plotTree';
import { formatSceneOutlineForWriting } from '../lib/storyAnalytics';
import { isOffscreenPlotCard, PLOT_STATUS_LIST, PLOT_STATUS_MAP } from '../lib/storyConstants';
import { buildVariantGroupMap } from '../lib/textDiff';
import { useNovelCore } from '../store/NovelContext';
import { mutateAddChildPlotCard } from '../store/novelMutations';
import { useI18n } from '../store/SettingsContext';
import { useWorkbenchUI, useWorkbenchUIActions } from '../store/WorkbenchUIContext';
import type { PlotCard, PlotStatus } from '../types/novel';
import { useSceneContextMenu } from './ContextMenu';
import { ForeshadowingView } from './ForeshadowingView';
import { PlotCanvasView, type CompletedDisplayMode } from './PlotCanvasView';
import { SceneHoverPreviewTrigger } from './scenes/SceneHoverPreviewCard';
import { PlotGanttView } from './timeline/PlotGanttView';
import { TrackManagerPopover } from './timeline/TrackManagerPopover';

const SCENE_LIST_PAGE_SIZE = 80;

function toPlainPreviewLine(raw: string): string {
  return raw
    .replace(/\[\[([^\]]+)\]\]/g, (_, inner: string) => {
      const pipeIdx = inner.indexOf('|');
      return pipeIdx >= 0 ? inner.slice(pipeIdx + 1) : inner;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

const STATUS_DOT_COLOR: Record<PlotStatus, { color: string; strike?: boolean }> = {
  idea: { color: 'var(--accent-amber)' },
  draft: { color: 'var(--accent-indigo)' },
  locked: { color: 'var(--accent-sage)' },
  cut: { color: 'var(--text-faint)', strike: true },
};

const SceneLibraryList: React.FC<{
  completedMode: CompletedDisplayMode;
  onCycleCompletedMode: () => void;
}> = ({ completedMode, onCycleCompletedMode }) => {
  const { isEn, tr } = useI18n();
  const { repo, addPlotCard } = useNovelCore();
  const { setInspector, openVariantCompare, notify } = useWorkbenchUIActions();
  const openSceneMenu = useSceneContextMenu();
  const [search, setSearch] = useState('');
  const [assignFilter, setAssignFilter] = useState<'all' | 'unassigned' | 'assigned'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PlotStatus>('all');
  const [charFilter, setCharFilter] = useState<string>('all');
  const [trackFilter, setTrackFilter] = useState<string>('all');
  const [trackMgrOpen, setTrackMgrOpen] = useState(false);
  const trackMgrRef = useRef<HTMLDivElement | null>(null);
  const [foreOnly, setForeOnly] = useState(false);
  const [variantsOnly, setVariantsOnly] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(SCENE_LIST_PAGE_SIZE);

  useEffect(() => {
    setVisibleCount(SCENE_LIST_PAGE_SIZE);
  }, [search, assignFilter, statusFilter, charFilter, trackFilter, foreOnly, variantsOnly]);

  useEffect(() => {
    if (!trackMgrOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (trackMgrRef.current && !trackMgrRef.current.contains(e.target as Node)) {
        setTrackMgrOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTrackMgrOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [trackMgrOpen]);

  const data = repo?.data;

  const actMap = useMemo(() => new Map((data?.acts ?? []).map((a) => [a.id, a])), [data?.acts]);
  const actIdSet = useMemo(() => new Set((data?.acts ?? []).map((a) => a.id)), [data?.acts]);
  const trackMap = useMemo(
    () => new Map((data?.tracks ?? []).map((t) => [t.id, t])),
    [data?.tracks]
  );
  const sortedTracks = useMemo(
    () => [...(data?.tracks ?? [])].sort((a, b) => a.order - b.order),
    [data?.tracks]
  );
  const trackIdSet = useMemo(() => new Set((data?.tracks ?? []).map((t) => t.id)), [data?.tracks]);
  const charMap = useMemo(
    () => new Map((data?.characters ?? []).map((c) => [c.id, c])),
    [data?.characters]
  );

  const sceneChapterMap = useMemo(() => {
    const map = new Map<string, string[]>();
    const sorted = [...(data?.chapters ?? [])].sort((a, b) => a.order - b.order);
    for (const ch of sorted) {
      for (const sid of ch.sceneIds) {
        const list = map.get(sid);
        if (list) list.push(ch.title);
        else map.set(sid, [ch.title]);
      }
    }
    return map;
  }, [data?.chapters]);

  const variantGroupMap = useMemo(
    () => buildVariantGroupMap(data?.plotCards ?? []),
    [data?.plotCards]
  );

  const sceneForeCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of data?.foreshadowings ?? []) {
      for (const m of t.milestones) {
        map.set(m.sceneId, (map.get(m.sceneId) ?? 0) + 1);
      }
    }
    return map;
  }, [data?.foreshadowings]);

  const isUnassigned = useCallback(
    (sc: PlotCard) =>
      !sc.actId || !sc.trackId || !actIdSet.has(sc.actId) || !trackIdSet.has(sc.trackId),
    [actIdSet, trackIdSet]
  );

  const unassignedCount = useMemo(() => {
    if (!data) return 0;
    let count = 0;
    for (const s of data.plotCards) {
      if (isUnassigned(s)) count += 1;
    }
    return count;
  }, [data, isUnassigned]);

  const filteredScenes = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.plotCards
      .filter((sc) => {
        if (completedMode === 'hide' && isPlotCardEffectivelyCompleted(data, sc.id)) {
          return false;
        }
        const unass = isUnassigned(sc);
        if (assignFilter === 'unassigned' && !unass) return false;
        if (assignFilter === 'assigned' && unass) return false;
        if (statusFilter !== 'all' && sc.status !== statusFilter) return false;
        if (charFilter !== 'all' && !sc.characterIds.includes(charFilter)) return false;
        if (trackFilter !== 'all' && sc.trackId !== trackFilter) return false;
        if (foreOnly && !(sceneForeCountMap.get(sc.id) ?? 0)) return false;
        if (variantsOnly && !(sc.variantGroupId && variantGroupMap.has(sc.variantGroupId))) {
          return false;
        }
        if (q) {
          const hay = [
            sc.title,
            sc.variantLabel ?? '',
            sc.summary,
            sc.notes,
            sc.timeLabel,
            ...sc.tags,
            ...sc.beats,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (variantsOnly) {
          const ga = a.variantGroupId ?? '';
          const gb = b.variantGroupId ?? '';
          if (ga !== gb) return ga.localeCompare(gb);
        }
        const ua = isUnassigned(a) ? 0 : 1;
        const ub = isUnassigned(b) ? 0 : 1;
        if (ua !== ub) return ua - ub;
        const ao = (actMap.get(a.actId)?.order ?? 999) - (actMap.get(b.actId)?.order ?? 999);
        if (ao !== 0) return ao;
        return a.order - b.order;
      });
  }, [
    data,
    search,
    assignFilter,
    statusFilter,
    charFilter,
    trackFilter,
    foreOnly,
    variantsOnly,
    variantGroupMap,
    sceneForeCountMap,
    actMap,
    isUnassigned,
    completedMode,
  ]);

  const treeIndex = useMemo(() => (data ? getPlotTreeIndex(data) : null), [data]);

  const displayedScenes = useMemo(
    () =>
      filteredScenes.length > visibleCount
        ? filteredScenes.slice(0, visibleCount)
        : filteredScenes,
    [filteredScenes, visibleCount]
  );
  const remainingScenes = filteredScenes.length - displayedScenes.length;

  const loadMoreScenes = useCallback(() => {
    setVisibleCount((prev) => Math.min(filteredScenes.length, prev + SCENE_LIST_PAGE_SIZE));
  }, [filteredScenes.length]);

  const handleOpenScene = useCallback(
    (cardId: string) => setInspector({ kind: 'plot', id: cardId }),
    [setInspector]
  );

  const handleNavigateEntity = useCallback(
    (target: { kind: 'character' | 'world'; id: string }) => setInspector(target),
    [setInspector]
  );

  const handleGridScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      if (remainingScenes <= 0) return;
      const el = e.currentTarget;
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 360) {
        loadMoreScenes();
      }
    },
    [remainingScenes, loadMoreScenes]
  );

  if (!data) return null;

  const copyBrief = async (e: React.MouseEvent, sc: PlotCard) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(formatSceneOutlineForWriting(sc, data));
      setCopiedId(sc.id);
      notify(
        tr(
          `已复制「${sc.title}」细纲单，可直接粘贴到写作软件`,
          `Copied outline brief for "${sc.title}"`
        ),
        'success'
      );
      window.setTimeout(() => setCopiedId((cur) => (cur === sc.id ? null : cur)), 1800);
    } catch {
      notify(
        tr('复制失败，请检查剪贴板权限', 'Copy failed — check clipboard permissions'),
        'error'
      );
    }
  };

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
      {/* Clean, Minimal Inline Filter Bar */}
      <div
        className="relative z-10 px-5 py-2 border-b flex flex-wrap items-center gap-2 shrink-0 overflow-visible"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div
          className="flex items-center gap-2 px-2.5 py-1 rounded-lg flex-1 min-w-[180px] max-w-xs"
          style={{ background: 'var(--bg-subtle)', border: '1px solid transparent' }}
        >
          <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr('筛选情节标题、细纲、桥段…', 'Filter plot titles, summaries, beats…')}
            className="w-full bg-transparent text-xs outline-none border-0 shadow-none"
            style={{ color: 'var(--text-ink)' }}
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="cursor-pointer opacity-55 hover:opacity-100"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 text-xs">
          {(
            [
              { id: 'all', label: tr(`全部 ${data.plotCards.length}`, `All ${data.plotCards.length}`) },
              { id: 'unassigned', label: tr(`待安排 ${unassignedCount}`, `Unassigned ${unassignedCount}`) },
              {
                id: 'assigned',
                label: tr(
                  `已排期 ${data.plotCards.length - unassignedCount}`,
                  `Scheduled ${data.plotCards.length - unassignedCount}`
                ),
              },
            ] as const
          ).map((t) => {
            const active = assignFilter === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setAssignFilter(t.id)}
                className="px-2.5 py-1 rounded-lg text-xs cursor-pointer transition whitespace-nowrap"
                style={{
                  background: active ? 'var(--bg-subtle)' : 'transparent',
                  color: active
                    ? t.id === 'unassigned'
                      ? 'var(--accent-amber)'
                      : 'var(--text-ink)'
                    : 'var(--text-muted)',
                  fontWeight: active ? 600 : 400,
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="h-3.5 w-px hidden sm:block" style={{ background: 'var(--border-ink)' }} />

        <select
          value={charFilter}
          onChange={(e) => setCharFilter(e.target.value)}
          className="px-2 py-1 rounded-lg text-xs outline-none cursor-pointer"
          style={{
            background: 'transparent',
            border: '1px solid var(--border-ink)',
            color: 'var(--text-muted)',
          }}
        >
          <option value="all">{tr('全部人物', 'All characters')}</option>
          {data.characters.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={trackFilter}
          onChange={(e) => setTrackFilter(e.target.value)}
          className="px-2 py-1 rounded-lg text-xs outline-none cursor-pointer"
          style={{
            background: 'transparent',
            border: '1px solid var(--border-ink)',
            color: 'var(--text-muted)',
          }}
          aria-label={tr('筛选线索', 'Filter track')}
        >
          <option value="all">{tr('全部线索', 'All tracks')}</option>
          {sortedTracks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>

        <div ref={trackMgrRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setTrackMgrOpen((v) => !v)}
            aria-expanded={trackMgrOpen}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs cursor-pointer transition whitespace-nowrap"
            style={
              trackMgrOpen
                ? {
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-ink)',
                    fontWeight: 500,
                  }
                : {
                    background: 'transparent',
                    border: '1px solid var(--border-ink)',
                    color: 'var(--text-muted)',
                  }
            }
            title={tr('新建、改名、换色、排序或删除线索', 'Create, rename, recolor, reorder, or delete tracks')}
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>{tr('管理线索', 'Tracks')}</span>
          </button>
          {trackMgrOpen && (
            <div className="absolute left-0 top-full mt-1.5 z-50">
              <TrackManagerPopover mode="manage" />
            </div>
          )}
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | PlotStatus)}
          className="px-2 py-1 rounded-lg text-xs outline-none cursor-pointer"
          style={{
            background: 'transparent',
            border: '1px solid var(--border-ink)',
            color: 'var(--text-muted)',
          }}
        >
          <option value="all">{tr('全部状态', 'All statuses')}</option>
          {PLOT_STATUS_LIST.map((st) => (
            <option key={st.id} value={st.id}>
              {isEn ? st.en : st.zh}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setForeOnly((v) => !v)}
          className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs cursor-pointer transition"
          style={{
            background: foreOnly ? 'var(--accent-vermilion-soft)' : 'transparent',
            color: foreOnly ? 'var(--accent-vermilion)' : 'var(--text-muted)',
            border: `1px solid ${foreOnly ? 'var(--accent-vermilion)' : 'var(--border-ink)'}`,
          }}
        >
          <Flag className="w-3 h-3" />
          {tr('含伏笔', 'Has threads')}
        </button>

        <button
          type="button"
          onClick={onCycleCompletedMode}
          className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs cursor-pointer transition whitespace-nowrap"
          style={{
            background: completedMode !== 'show' ? 'var(--bg-elevated)' : 'transparent',
            color: completedMode !== 'show' ? 'var(--text-ink)' : 'var(--text-muted)',
            border: '1px solid var(--border-ink)',
            fontWeight: completedMode !== 'show' ? 600 : 400,
          }}
        >
          {completedMode === 'hide' ? (
            <EyeOff className="w-3 h-3 shrink-0" />
          ) : (
            <Eye className="w-3 h-3 shrink-0" />
          )}
          <span>
            {completedMode === 'show'
              ? tr('已写完：正常', 'Done: Show')
              : completedMode === 'dim'
                ? tr('已写完：淡化', 'Done: Dim')
                : tr('已写完：隐藏', 'Done: Hide')}
          </span>
        </button>

        {variantGroupMap.size > 0 && (
          <button
            type="button"
            onClick={() => setVariantsOnly((v) => !v)}
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs cursor-pointer transition"
            style={{
              background: variantsOnly ? 'var(--accent-amber-soft)' : 'transparent',
              color: variantsOnly ? 'var(--accent-amber)' : 'var(--text-muted)',
              border: `1px solid ${variantsOnly ? 'var(--accent-amber)' : 'var(--border-ink)'}`,
            }}
            title={tr(
              '仅筛选并按组归类显示平行情节',
              'Filter and group parallel plots'
            )}
          >
            <GitCompare className="w-3 h-3" />
            {tr(`平行情节 (${variantGroupMap.size}组)`, `Parallel (${variantGroupMap.size})`)}
          </button>
        )}
      </div>

      {/* High-Density Horizontal Plot Row Table */}
      <div onScroll={handleGridScroll} className="flex-1 overflow-y-auto px-4 py-3 sm:px-5">
        {filteredScenes.length === 0 ? (
          <div className="max-w-sm mx-auto mt-16 text-center space-y-3">
            <div
              className="w-11 h-11 rounded-2xl mx-auto flex items-center justify-center"
              style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
            >
              <Sparkles className="w-5 h-5" />
            </div>
            <h3 className="font-serif-editorial text-sm font-semibold">
              {tr('暂无符合条件的情节', 'No matching plots')}
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {tr(
                '先建一个自由情节把想法记下来，随时再拖进画布或编入章节。',
                'Create a free plot node first, then arrange it on the canvas or into chapters anytime.'
              )}
            </p>
            <button
              type="button"
              onClick={() =>
                addPlotCard({
                  actId: '',
                  trackId: '',
                  title: tr('新情节', 'New plot'),
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-medium text-white cursor-pointer"
              style={{ background: 'var(--accent-indigo)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              {tr('新建自由情节', 'New free plot')}
            </button>
          </div>
        ) : (
          <>
          <div
            className="paper-card rounded-xl overflow-hidden divide-y"
            style={{ borderColor: 'var(--border-ink)' }}
          >
            {displayedScenes.map((sc) => {
              const unass = isUnassigned(sc);
              const offscreen = isOffscreenPlotCard(sc);
              const act = actMap.get(sc.actId);
              const track = trackMap.get(sc.trackId);
              const chapTitles = sceneChapterMap.get(sc.id) ?? [];
              const variantMembers = sc.variantGroupId
                ? (variantGroupMap.get(sc.variantGroupId) ?? [])
                : [];
              const foreCount = sceneForeCountMap.get(sc.id) ?? 0;
              const stateCount =
                (sc.stateChanges ?? []).length + (sc.worldStateChanges ?? []).length;
              const statusMeta = PLOT_STATUS_MAP[sc.status];
              const statusDot = STATUS_DOT_COLOR[sc.status];
              const actShort = act?.name?.split('·')[0].trim() ?? '';
              const chapShort =
                chapTitles.length === 1
                  ? chapTitles[0].split('·')[0].trim()
                  : chapTitles.length > 1
                    ? tr(
                        `${chapTitles[0].split('·')[0].trim()} +${chapTitles.length - 1}`,
                        `${chapTitles[0].split('·')[0].trim()} +${chapTitles.length - 1}`
                      )
                    : '';
              const locationLabel = [actShort, chapShort].filter(Boolean).join(' · ');
              const previewText = toPlainPreviewLine(sc.summary || sc.timeLabel || '');
              const rowProgress = treeIndex?.progressById.get(sc.id);
              const parentAncestors = treeIndex?.ancestorsById.get(sc.id) ?? [];
              const directParent =
                parentAncestors.length > 0 ? parentAncestors[parentAncestors.length - 1] : null;
              const isRowDimmed =
                completedMode === 'dim' && Boolean(rowProgress?.isComplete);

              return (
                <SceneHoverPreviewTrigger
                  key={sc.id}
                  card={sc}
                  data={data}
                  onOpenScene={handleOpenScene}
                  onNavigateEntity={handleNavigateEntity}
                >
                  <div
                    role="row"
                    onClick={() => setInspector({ kind: 'plot', id: sc.id })}
                    onContextMenu={(e) => openSceneMenu(e, sc)}
                    className="group flex items-center gap-3 px-3.5 h-[40px] cursor-pointer transition hover:bg-[var(--bg-hover)]"
                    style={{
                      borderColor: 'var(--border-ink)',
                      opacity: isRowDimmed ? 0.5 : 1,
                    }}
                  >
                    {/* Left: Status dot + optional parent hint + title + offscreen + child progress + single-line outline preview */}
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ background: statusDot.color }}
                        title={isEn ? statusMeta.en : statusMeta.zh}
                      />
                      {directParent && (
                        <span
                          className="hidden md:inline text-[11px] shrink-0 max-w-[96px] truncate"
                          style={{ color: 'var(--text-faint)' }}
                          title={directParent.title}
                        >
                          {directParent.title} ›
                        </span>
                      )}
                      <span
                        className={`font-serif-editorial font-medium text-[13.5px] shrink-0 max-w-[44%] truncate ${
                          sc.status === 'cut' ? 'line-through opacity-55' : ''
                        }`}
                        style={{ color: 'var(--text-ink)' }}
                      >
                        {sc.title}
                      </span>
                      {rowProgress?.hasChildren && (
                        <span
                          className="text-[10px] font-mono-code px-1 py-0.5 rounded shrink-0 leading-none inline-flex items-center gap-0.5"
                          style={
                            rowProgress.isComplete
                              ? {
                                  background: 'var(--accent-sage-soft)',
                                  color: 'var(--accent-sage)',
                                }
                              : {
                                  background: 'var(--bg-subtle)',
                                  color: 'var(--text-muted)',
                                }
                          }
                        >
                          {rowProgress.isComplete && <Check className="w-2.5 h-2.5" />}
                          {rowProgress.done}/{rowProgress.total}
                        </span>
                      )}
                      {offscreen && (
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded shrink-0 leading-none"
                          style={{
                            background: 'var(--bg-subtle)',
                            color: 'var(--text-faint)',
                          }}
                        >
                          {tr('幕后', 'Offscreen')}
                        </span>
                      )}
                      {previewText && (
                        <span
                          className="hidden lg:inline text-[12px] truncate flex-1 min-w-0"
                          style={{ color: 'var(--text-faint)' }}
                        >
                          {previewText}
                        </span>
                      )}
                    </div>

                    {/* Middle-left: Volume · Chapter */}
                    <div
                      className="hidden sm:flex items-center gap-1.5 shrink-0 w-36 text-[11.5px] truncate"
                      style={{ color: unass ? 'var(--text-faint)' : 'var(--text-muted)' }}
                      title={chapTitles.length > 0 ? chapTitles.join(' / ') : undefined}
                    >
                      {!unass && track && (
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ background: track.color }}
                        />
                      )}
                      <span className="truncate">
                        {locationLabel || tr('自由节点', 'Free node')}
                      </span>
                    </div>

                    {/* Middle-right: Up to 3 character dot chips + overflow */}
                    <div className="hidden md:flex items-center gap-1 shrink-0 w-44 overflow-hidden">
                      {sc.characterIds.slice(0, 3).map((cid) => {
                        const ch = charMap.get(cid);
                        if (!ch) return null;
                        return (
                          <span
                            key={cid}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] max-w-[70px] truncate shrink-0"
                            style={{
                              background: 'var(--bg-subtle)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ background: ch.color }}
                            />
                            <span className="truncate">{ch.name}</span>
                          </span>
                        );
                      })}
                      {sc.characterIds.length > 3 && (
                        <span className="text-[10.5px] shrink-0" style={{ color: 'var(--text-faint)' }}>
                          +{sc.characterIds.length - 3}
                        </span>
                      )}
                    </div>

                    {/* Right: Fixed-width aligned counters + status + hover copy */}
                    <div className="flex items-center justify-end gap-2 shrink-0 text-[11px]">
                      <div className="w-[78px] flex items-center justify-end gap-1.5 shrink-0">
                        {variantMembers.length >= 2 && sc.variantGroupId && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (sc.variantGroupId) openVariantCompare(sc.variantGroupId, sc.id);
                            }}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer hover:opacity-85 transition"
                            style={{
                              background: 'var(--accent-amber-soft)',
                              color: 'var(--accent-amber)',
                            }}
                            title={tr(
                              `平行情节（${variantMembers.length} 版）· 点击对比`,
                              `Parallel plots (${variantMembers.length}) · Click to compare`
                            )}
                          >
                            <GitCompare className="w-2.5 h-2.5" />
                            {tr(`×${variantMembers.length}`, `×${variantMembers.length}`)}
                          </button>
                        )}
                        {foreCount > 0 && (
                          <span
                            className="inline-flex items-center gap-0.5 font-mono-code"
                            style={{ color: 'var(--accent-vermilion)' }}
                            title={tr(`关联 ${foreCount} 个伏笔节点`, `${foreCount} linked foreshadowing milestones`)}
                          >
                            <Flag className="w-3 h-3" />
                            {foreCount}
                          </span>
                        )}
                        {stateCount > 0 && (
                          <span
                            className="hidden sm:inline-flex items-center gap-0.5 font-mono-code"
                            style={{ color: 'var(--text-faint)' }}
                            title={tr(`${stateCount} 条人物状态变动`, `${stateCount} character state changes`)}
                          >
                            <Activity className="w-3 h-3" />
                            {stateCount}
                          </span>
                        )}
                      </div>
                      <span
                        className={`hidden sm:inline w-11 text-right shrink-0 ${
                          statusDot.strike ? 'line-through' : ''
                        }`}
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {isEn ? statusMeta.en : statusMeta.zh}
                      </span>
                      <div className="w-6 flex items-center justify-center shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            void copyBrief(e, sc);
                          }}
                          className={`p-1 rounded-md cursor-pointer transition ${
                            copiedId === sc.id
                              ? 'opacity-100'
                              : 'opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-subtle)]'
                          }`}
                          style={{
                            color:
                              copiedId === sc.id ? 'var(--accent-sage)' : 'var(--text-muted)',
                          }}
                          title={tr('复制本情节细纲单', 'Copy plot brief')}
                          aria-label={tr('复制本情节细纲单', 'Copy plot brief')}
                        >
                          {copiedId === sc.id ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </SceneHoverPreviewTrigger>
              );
            })}
          </div>
          {remainingScenes > 0 && (
            <div className="pt-4 pb-2 flex justify-center">
              <button
                type="button"
                onClick={loadMoreScenes}
                className="px-4 py-2 rounded-xl text-xs font-medium cursor-pointer transition hover:bg-[var(--bg-hover)]"
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--text-muted)',
                }}
              >
                {tr(
                  `显示更多情节（剩余 ${remainingScenes} 个）`,
                  `Show more plots (${remainingScenes} remaining)`
                )}
              </button>
            </div>
          )}
          </>
        )}
      </div>
    </div>
  );
};

export const ScenesHubView: React.FC = () => {
  const { tr } = useI18n();
  const { repo, addPlotCard, updateNovel } = useNovelCore();
  const { sceneSubView, setSceneSubView, canvasParentId, setCanvasParentId } = useWorkbenchUI();
  const [canvasFilterCharId, setCanvasFilterCharId] = useState<string>('all');
  const [canvasActFilterId, setCanvasActFilterId] = useState<string>('all');
  const [completedMode, setCompletedMode] = useState<CompletedDisplayMode>('show');
  const [canvasHiddenTrackIds, setCanvasHiddenTrackIds] = useState<Set<string>>(() => new Set());
  const [canvasHighlightForeId, setCanvasHighlightForeId] = useState<string>('');
  const [openCanvasMenu, setOpenCanvasMenu] = useState<'char' | 'track' | 'fore' | 'act' | null>(null);
  const [charMenuQuery, setCharMenuQuery] = useState('');
  const canvasMenuContainerRef = useRef<HTMLDivElement | null>(null);

  const cycleCompletedMode = useCallback(() => {
    setCompletedMode((cur) => (cur === 'show' ? 'dim' : cur === 'dim' ? 'hide' : 'show'));
  }, []);

  useEffect(() => {
    setOpenCanvasMenu(null);
  }, [sceneSubView]);

  useEffect(() => {
    if (!openCanvasMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        canvasMenuContainerRef.current &&
        !canvasMenuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenCanvasMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenCanvasMenu(null);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openCanvasMenu]);

  const data = repo?.data;
  const sortedTracks = useMemo(
    () => [...(data?.tracks ?? [])].sort((a, b) => a.order - b.order),
    [data?.tracks]
  );

  const openForeCount = useMemo(
    () => (data?.foreshadowings ?? []).filter((f) => f.status === 'open').length,
    [data?.foreshadowings]
  );

  const filteredCharOptions = useMemo(() => {
    const chars = data?.characters ?? [];
    const q = charMenuQuery.trim().toLowerCase();
    if (!q) return chars;
    return chars.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.alias.toLowerCase().includes(q) ||
        c.role.toLowerCase().includes(q)
    );
  }, [charMenuQuery, data?.characters]);

  const handleToggleTrackDim = useCallback(
    (trackId: string, solo = false) => {
      setCanvasHiddenTrackIds((prev) => {
        if (solo) {
          const otherIds = sortedTracks.filter((t) => t.id !== trackId).map((t) => t.id);
          const alreadySoloed =
            !prev.has(trackId) && otherIds.length > 0 && otherIds.every((id) => prev.has(id));
          if (alreadySoloed) return new Set();
          return new Set([...otherIds, '']);
        }
        const next = new Set(prev);
        if (next.has(trackId)) next.delete(trackId);
        else next.add(trackId);
        return next;
      });
    },
    [sortedTracks]
  );

  const handleRestoreAllTracks = useCallback(() => {
    setCanvasHiddenTrackIds(new Set());
  }, []);

  if (!data) return null;

  const isCanvasActive = sceneSubView === 'canvas';
  const isForeActive = sceneSubView === 'foreshadowing';
  const dimmedTrackCount = sortedTracks.reduce(
    (acc, t) => acc + (canvasHiddenTrackIds.has(t.id) ? 1 : 0),
    0
  );
  const selectedAct =
    canvasActFilterId !== 'all'
      ? data.acts.find((a) => a.id === canvasActFilterId) ?? null
      : null;
  const sortedActs = [...data.acts].sort((a, b) => a.order - b.order);
  const selectedChar =
    canvasFilterCharId !== 'all'
      ? data.characters.find((c) => c.id === canvasFilterCharId) ?? null
      : null;
  const selectedFore =
    canvasHighlightForeId
      ? (data.foreshadowings ?? []).find((f) => f.id === canvasHighlightForeId) ?? null
      : null;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Unified Single-Row 48px Plot Hub Header (overflow-visible so dropdowns never clip) */}
      <header
        className="relative z-20 h-12 px-4 border-b flex items-center justify-between gap-2 shrink-0 overflow-visible"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1 overflow-visible">
          {/* Primary 4-tab switcher: 画布 | 清单 | 进程图 | 伏笔 */}
          <div
            className="flex items-center rounded-xl p-0.5 text-xs shrink-0"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
          >
            <button
              type="button"
              onClick={() => setSceneSubView('canvas')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs cursor-pointer transition whitespace-nowrap"
              style={{
                background: isCanvasActive ? 'var(--bg-elevated)' : 'transparent',
                color: isCanvasActive ? 'var(--text-ink)' : 'var(--text-muted)',
                fontWeight: isCanvasActive ? 600 : 450,
                boxShadow: isCanvasActive ? 'var(--shadow-card)' : 'none',
              }}
              title={tr('无边画布、因果连线与伏笔链高亮', 'Freeform canvas, links & clue chains')}
            >
              <Network
                className="w-3.5 h-3.5"
                style={{ color: isCanvasActive ? 'var(--accent-indigo)' : 'var(--text-faint)' }}
              />
              <span>{tr('画布', 'Canvas')}</span>
            </button>
            <button
              type="button"
              onClick={() => setSceneSubView('list')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs cursor-pointer transition whitespace-nowrap"
              style={{
                background: sceneSubView === 'list' ? 'var(--bg-elevated)' : 'transparent',
                color: sceneSubView === 'list' ? 'var(--text-ink)' : 'var(--text-muted)',
                fontWeight: sceneSubView === 'list' ? 600 : 450,
                boxShadow: sceneSubView === 'list' ? 'var(--shadow-card)' : 'none',
              }}
              title={tr('高密度清单检索与筛选', 'Compact plot list & filters')}
            >
              <LayoutList
                className="w-3.5 h-3.5"
                style={{ color: sceneSubView === 'list' ? 'var(--accent-indigo)' : 'var(--text-faint)' }}
              />
              <span>{tr('清单', 'Rows')}</span>
            </button>
            <button
              type="button"
              onClick={() => setSceneSubView('gantt')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs cursor-pointer transition whitespace-nowrap"
              style={{
                background: sceneSubView === 'gantt' ? 'var(--bg-elevated)' : 'transparent',
                color: sceneSubView === 'gantt' ? 'var(--text-ink)' : 'var(--text-muted)',
                fontWeight: sceneSubView === 'gantt' ? 600 : 450,
                boxShadow: sceneSubView === 'gantt' ? 'var(--shadow-card)' : 'none',
              }}
              title={tr('按卷/按章甘特进度与层级拆解', 'Gantt progress by act or chapter')}
            >
              <BarChart2
                className="w-3.5 h-3.5"
                style={{ color: sceneSubView === 'gantt' ? 'var(--accent-indigo)' : 'var(--text-faint)' }}
              />
              <span>{tr('进程图', 'Gantt')}</span>
            </button>
            <button
              type="button"
              onClick={() => setSceneSubView('foreshadowing')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs cursor-pointer transition whitespace-nowrap"
              style={{
                background: isForeActive ? 'var(--bg-elevated)' : 'transparent',
                color: isForeActive ? 'var(--text-ink)' : 'var(--text-muted)',
                fontWeight: isForeActive ? 600 : 450,
                boxShadow: isForeActive ? 'var(--shadow-card)' : 'none',
              }}
              title={tr('伏笔埋坑、推进与回收管理 (Ctrl+7)', 'Foreshadowing & clues (Ctrl+7)')}
            >
              <Flag
                className="w-3.5 h-3.5"
                style={{ color: isForeActive ? 'var(--accent-vermilion)' : 'var(--text-faint)' }}
              />
              <span>{tr('伏笔', 'Clues')}</span>
              {openForeCount > 0 && (
                <span
                  className="text-[10px] font-mono-code px-1 rounded leading-tight"
                  style={{
                    background: 'var(--accent-vermilion-soft)',
                    color: 'var(--accent-vermilion)',
                  }}
                >
                  {openForeCount}
                </span>
              )}
            </button>
          </div>

          {/* 3 Clean Custom Dropdown Pills for Canvas (人物 / 线索 / 伏笔 — zero clipping, unlimited tracks) */}
          {isCanvasActive && (
            <div ref={canvasMenuContainerRef} className="flex items-center gap-1.5 shrink-0">
              <div className="h-4 w-px mx-0.5 shrink-0" style={{ background: 'var(--border-ink)' }} />

              {/* Pill 1: 人物 */}
              <div className="relative shrink-0">
                <div
                  className="inline-flex items-center rounded-lg text-xs transition whitespace-nowrap"
                  style={
                    selectedChar || openCanvasMenu === 'char'
                      ? {
                          background: 'var(--bg-elevated)',
                          border: '1px solid var(--border-strong)',
                          color: 'var(--text-ink)',
                        }
                      : {
                          background: 'var(--bg-subtle)',
                          border: '1px solid var(--border-ink)',
                          color: 'var(--text-muted)',
                        }
                  }
                >
                  <button
                    type="button"
                    onClick={() => {
                      setCharMenuQuery('');
                      setOpenCanvasMenu((cur) => (cur === 'char' ? null : 'char'));
                    }}
                    aria-expanded={openCanvasMenu === 'char'}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 cursor-pointer whitespace-nowrap"
                    title={tr('聚焦人物', 'Focus character')}
                  >
                    {selectedChar ? (
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ background: selectedChar.color }}
                      />
                    ) : (
                      <Filter className="w-3 h-3 shrink-0" style={{ color: 'var(--text-faint)' }} />
                    )}
                    <span className={selectedChar ? 'max-w-[92px] truncate font-medium' : ''}>
                      {selectedChar ? selectedChar.name : tr('人物', 'People')}
                    </span>
                    {!selectedChar && <ChevronDown className="w-3 h-3 shrink-0 opacity-65" />}
                  </button>
                  {selectedChar && (
                    <button
                      type="button"
                      onClick={() => setCanvasFilterCharId('all')}
                      className="pr-1.5 pl-0.5 py-1 cursor-pointer hover:opacity-75"
                      title={tr('清除人物聚焦', 'Clear character focus')}
                      aria-label={tr('清除人物聚焦', 'Clear character focus')}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {openCanvasMenu === 'char' && (
                  <div
                    className="absolute left-0 top-full mt-1.5 w-56 rounded-xl border p-1.5 z-50 space-y-1"
                    style={{
                      background: 'var(--bg-elevated)',
                      borderColor: 'var(--border-strong)',
                      boxShadow: 'var(--shadow-float)',
                    }}
                  >
                    <div
                      className="flex items-center gap-1.5 px-2 py-1 rounded-lg"
                      style={{
                        background: 'var(--bg-input)',
                        border: '1px solid var(--border-input)',
                      }}
                    >
                      <Search className="w-3 h-3 shrink-0" style={{ color: 'var(--text-faint)' }} />
                      <input
                        value={charMenuQuery}
                        onChange={(e) => setCharMenuQuery(e.target.value)}
                        placeholder={tr('搜索人物…', 'Search character…')}
                        className="w-full bg-transparent text-xs outline-none border-0 shadow-none"
                        autoFocus
                      />
                    </div>
                    <div className="max-h-60 overflow-y-auto space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setCanvasFilterCharId('all');
                          setOpenCanvasMenu(null);
                        }}
                        className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)] text-left"
                        style={{
                          background: canvasFilterCharId === 'all' ? 'var(--bg-subtle)' : 'transparent',
                          color: 'var(--text-ink)',
                          fontWeight: canvasFilterCharId === 'all' ? 600 : 400,
                        }}
                      >
                        <span>{tr('全部人物', 'All characters')}</span>
                        {canvasFilterCharId === 'all' && <Check className="w-3 h-3" />}
                      </button>
                      {filteredCharOptions.map((c) => {
                        const active = canvasFilterCharId === c.id;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setCanvasFilterCharId(c.id);
                              setOpenCanvasMenu(null);
                            }}
                            className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)] text-left"
                            style={{
                              background: active ? 'var(--bg-subtle)' : 'transparent',
                              color: 'var(--text-ink)',
                              fontWeight: active ? 600 : 400,
                            }}
                          >
                            <span className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ background: c.color }}
                              />
                              <span className="truncate">{c.name}</span>
                            </span>
                            {c.role && (
                              <span className="text-[10px] shrink-0" style={{ color: 'var(--text-faint)' }}>
                                {c.role}
                              </span>
                            )}
                          </button>
                        );
                      })}
                      {filteredCharOptions.length === 0 && (
                        <div className="px-2 py-3 text-center text-[11px]" style={{ color: 'var(--text-faint)' }}>
                          {tr('没有匹配的人物', 'No matching characters')}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Pill 2: 线索 (supports unlimited main/sub/hidden lines + inline creation) */}
              <div className="relative shrink-0">
                <div
                  className="inline-flex items-center rounded-lg text-xs transition whitespace-nowrap"
                  style={
                    dimmedTrackCount > 0 || openCanvasMenu === 'track'
                      ? {
                          background: 'var(--bg-elevated)',
                          border: '1px solid var(--border-strong)',
                          color: 'var(--text-ink)',
                        }
                      : {
                          background: 'var(--bg-subtle)',
                          border: '1px solid var(--border-ink)',
                          color: 'var(--text-muted)',
                        }
                  }
                >
                  <button
                    type="button"
                    onClick={() => setOpenCanvasMenu((cur) => (cur === 'track' ? null : 'track'))}
                    aria-expanded={openCanvasMenu === 'track'}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 cursor-pointer whitespace-nowrap"
                    title={tr('主线 / 支线 / 暗线显示控制与新建', 'Show/dim or create story tracks')}
                  >
                    <Layers
                      className="w-3 h-3 shrink-0"
                      style={{ color: dimmedTrackCount > 0 ? 'var(--text-ink)' : 'var(--text-faint)' }}
                    />
                    <span className={dimmedTrackCount > 0 ? 'font-medium' : ''}>
                      {dimmedTrackCount > 0
                        ? tr(
                            `线索 (${sortedTracks.length - dimmedTrackCount}/${sortedTracks.length})`,
                            `Tracks (${sortedTracks.length - dimmedTrackCount}/${sortedTracks.length})`
                          )
                        : tr('线索', 'Tracks')}
                    </span>
                    <ChevronDown className="w-3 h-3 shrink-0 opacity-65" />
                  </button>
                  {dimmedTrackCount > 0 && (
                    <button
                      type="button"
                      onClick={handleRestoreAllTracks}
                      className="pr-1.5 pl-0.5 py-1 cursor-pointer hover:opacity-75"
                      title={tr('恢复全部线索高亮', 'Restore all tracks')}
                      aria-label={tr('恢复全部线索高亮', 'Restore all tracks')}
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {openCanvasMenu === 'track' && (
                  <div className="absolute left-0 top-full mt-1.5 z-50">
                    <TrackManagerPopover
                      mode="canvas"
                      hiddenTrackIds={canvasHiddenTrackIds}
                      onToggleTrackDim={handleToggleTrackDim}
                      onRestoreAllTracks={handleRestoreAllTracks}
                    />
                  </div>
                )}
              </div>

              {/* Pill 3: 伏笔 (highlight foreshadowing chain) */}
              {(data.foreshadowings ?? []).length > 0 && (
                <div className="relative shrink-0">
                  <div
                    className="inline-flex items-center rounded-lg text-xs transition whitespace-nowrap"
                    style={
                      selectedFore || openCanvasMenu === 'fore'
                        ? {
                            background: selectedFore
                              ? 'var(--accent-vermilion-soft)'
                              : 'var(--bg-elevated)',
                            border: `1px solid ${
                              selectedFore ? 'var(--accent-vermilion)' : 'var(--border-strong)'
                            }`,
                            color: selectedFore ? 'var(--accent-vermilion)' : 'var(--text-ink)',
                          }
                        : {
                            background: 'var(--bg-subtle)',
                            border: '1px solid var(--border-ink)',
                            color: 'var(--text-muted)',
                          }
                    }
                  >
                    <button
                      type="button"
                      onClick={() => setOpenCanvasMenu((cur) => (cur === 'fore' ? null : 'fore'))}
                      aria-expanded={openCanvasMenu === 'fore'}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 cursor-pointer whitespace-nowrap"
                      title={tr('高亮某条伏笔的埋坑→推进→回收连线', 'Highlight foreshadowing chain')}
                    >
                      {selectedFore ? (
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: selectedFore.color }}
                        />
                      ) : (
                        <Flag className="w-3 h-3 shrink-0" style={{ color: 'var(--text-faint)' }} />
                      )}
                      <span className={selectedFore ? 'max-w-[110px] truncate font-medium' : ''}>
                        {selectedFore ? selectedFore.title : tr('伏笔', 'Clues')}
                      </span>
                      {!selectedFore && <ChevronDown className="w-3 h-3 shrink-0 opacity-65" />}
                    </button>
                    {selectedFore && (
                      <button
                        type="button"
                        onClick={() => setCanvasHighlightForeId('')}
                        className="pr-1.5 pl-0.5 py-1 cursor-pointer hover:opacity-75"
                        title={tr('清除伏笔链高亮', 'Clear clue highlight')}
                        aria-label={tr('清除伏笔链高亮', 'Clear clue highlight')}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  {openCanvasMenu === 'fore' && (
                    <div
                      className="absolute left-0 top-full mt-1.5 w-64 rounded-xl border p-1.5 z-50 space-y-0.5"
                      style={{
                        background: 'var(--bg-elevated)',
                        borderColor: 'var(--border-strong)',
                        boxShadow: 'var(--shadow-float)',
                      }}
                    >
                      {selectedFore && (
                        <button
                          type="button"
                          onClick={() => {
                            setCanvasHighlightForeId('');
                            setOpenCanvasMenu(null);
                          }}
                          className="w-full px-2 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)] text-left"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {tr('清除高亮', 'Clear highlight')}
                        </button>
                      )}
                      <div className="max-h-60 overflow-y-auto space-y-0.5">
                        {(data.foreshadowings ?? []).map((f) => {
                          const active = canvasHighlightForeId === f.id;
                          const p = f.milestones.filter((m) => m.kind === 'plant').length;
                          const h = f.milestones.filter((m) => m.kind === 'hint').length;
                          const r = f.milestones.filter((m) => m.kind === 'payoff').length;
                          return (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => {
                                setCanvasHighlightForeId(active ? '' : f.id);
                                setOpenCanvasMenu(null);
                              }}
                              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)] text-left"
                              style={{
                                background: active ? 'var(--bg-subtle)' : 'transparent',
                                color: 'var(--text-ink)',
                                fontWeight: active ? 600 : 400,
                              }}
                            >
                              <span className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ background: f.color }}
                                />
                                <span className="truncate">{f.title}</span>
                              </span>
                              <span
                                className="text-[10px] font-mono-code shrink-0"
                                style={{ color: 'var(--text-faint)' }}
                              >
                                {p}/{h}/{r}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Pill 4: 分卷筛选 */}
              {sortedActs.length > 0 && (
                <div className="relative shrink-0 hidden md:block">
                  <div
                    className="inline-flex items-center rounded-lg text-xs transition whitespace-nowrap"
                    style={
                      selectedAct || openCanvasMenu === 'act'
                        ? {
                            background: 'var(--bg-elevated)',
                            border: '1px solid var(--border-strong)',
                            color: 'var(--text-ink)',
                          }
                        : {
                            background: 'var(--bg-subtle)',
                            border: '1px solid var(--border-ink)',
                            color: 'var(--text-muted)',
                          }
                    }
                  >
                    <button
                      type="button"
                      onClick={() => setOpenCanvasMenu((cur) => (cur === 'act' ? null : 'act'))}
                      aria-expanded={openCanvasMenu === 'act'}
                      className="inline-flex items-center gap-1 px-2 py-1 cursor-pointer whitespace-nowrap"
                    >
                      <span className={selectedAct ? 'max-w-[84px] truncate font-medium' : ''}>
                        {selectedAct
                          ? selectedAct.name.split('·')[0].trim()
                          : tr('分卷', 'Act')}
                      </span>
                      {!selectedAct && <ChevronDown className="w-3 h-3 shrink-0 opacity-65" />}
                    </button>
                    {selectedAct && (
                      <button
                        type="button"
                        onClick={() => setCanvasActFilterId('all')}
                        className="pr-1.5 pl-0.5 py-1 cursor-pointer hover:opacity-75"
                        aria-label={tr('清除分卷筛选', 'Clear act filter')}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  {openCanvasMenu === 'act' && (
                    <div
                      className="absolute left-0 top-full mt-1.5 w-48 rounded-xl border p-1.5 z-50 space-y-0.5"
                      style={{
                        background: 'var(--bg-elevated)',
                        borderColor: 'var(--border-strong)',
                        boxShadow: 'var(--shadow-float)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setCanvasActFilterId('all');
                          setOpenCanvasMenu(null);
                        }}
                        className="w-full px-2 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)] text-left"
                        style={{
                          background: canvasActFilterId === 'all' ? 'var(--bg-subtle)' : 'transparent',
                          color: 'var(--text-ink)',
                          fontWeight: canvasActFilterId === 'all' ? 600 : 400,
                        }}
                      >
                        {tr('全部分卷', 'All acts')}
                      </button>
                      {sortedActs.map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => {
                            setCanvasActFilterId(a.id);
                            setOpenCanvasMenu(null);
                          }}
                          className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)] text-left truncate"
                          style={{
                            background: canvasActFilterId === a.id ? 'var(--bg-subtle)' : 'transparent',
                            color: 'var(--text-ink)',
                            fontWeight: canvasActFilterId === a.id ? 600 : 400,
                          }}
                        >
                          <span className="truncate">{a.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Pill 5: 已写完情节 3 态切换（正常 / 淡化 / 隐藏） */}
              <button
                type="button"
                onClick={cycleCompletedMode}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs cursor-pointer transition whitespace-nowrap shrink-0"
                style={
                  completedMode !== 'show'
                    ? {
                        background: 'var(--bg-elevated)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-ink)',
                        fontWeight: 500,
                      }
                    : {
                        background: 'var(--bg-subtle)',
                        border: '1px solid var(--border-ink)',
                        color: 'var(--text-muted)',
                      }
                }
                title={tr(
                  '切换已完成情节（含全部子情节已完稿的父情节）：正常 / 淡化 / 隐藏',
                  'Cycle completed plots: Show / Dim / Hide'
                )}
              >
                {completedMode === 'hide' ? (
                  <EyeOff className="w-3 h-3 shrink-0" />
                ) : (
                  <Eye className="w-3 h-3 shrink-0" />
                )}
                <span>
                  {completedMode === 'show'
                    ? tr('已写完', 'Done')
                    : completedMode === 'dim'
                      ? tr('淡化已写完', 'Dim done')
                      : tr('隐藏已写完', 'Hide done')}
                </span>
              </button>
            </div>
          )}

          {!isCanvasActive && !isForeActive && (
            <span className="text-xs hidden xl:inline truncate" style={{ color: 'var(--text-faint)' }}>
              {tr(
                `共 ${data.plotCards.length} 个情节`,
                `${data.plotCards.length} plots`
              )}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isForeActive && (
            <button
              type="button"
              onClick={() => {
                if (isCanvasActive && canvasParentId) {
                  updateNovel(
                    (d) =>
                      mutateAddChildPlotCard(d, canvasParentId, {
                        title: tr('新子情节', 'New sub-plot'),
                      }).data
                  );
                } else {
                  addPlotCard();
                }
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer shadow-xs transition hover:opacity-95 whitespace-nowrap"
              style={{ background: 'var(--accent-indigo)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {isCanvasActive && canvasParentId
                  ? tr('新建子情节', 'New sub-plot')
                  : tr('新建情节', 'New plot')}
              </span>
            </button>
          )}
        </div>
      </header>

      {/* Active Plot Sub-View */}
      <div className="relative z-0 flex-1 min-h-0 overflow-hidden">
        {sceneSubView === 'list' && (
          <SceneLibraryList
            completedMode={completedMode}
            onCycleCompletedMode={cycleCompletedMode}
          />
        )}
        {sceneSubView === 'gantt' && (
          <PlotGanttView
            completedMode={completedMode}
            onCycleCompletedMode={cycleCompletedMode}
          />
        )}
        {sceneSubView === 'canvas' && (
          <PlotCanvasView
            embedded
            filterCharId={canvasFilterCharId}
            onFilterCharChange={setCanvasFilterCharId}
            hiddenTrackIds={canvasHiddenTrackIds}
            onToggleTrackDim={handleToggleTrackDim}
            onRestoreAllTracks={handleRestoreAllTracks}
            highlightForeId={canvasHighlightForeId}
            onHighlightForeChange={setCanvasHighlightForeId}
            activeParentId={canvasParentId}
            onActiveParentChange={setCanvasParentId}
            filterActId={canvasActFilterId}
            completedMode={completedMode}
          />
        )}
        {sceneSubView === 'foreshadowing' && <ForeshadowingView embedded />}
      </div>
    </div>
  );
};
