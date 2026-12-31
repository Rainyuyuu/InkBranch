import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Image as ImageIcon,
  Map as MapIcon,
  Pencil,
  Search,
  Tag,
} from 'lucide-react';
import { getEntityPresenceByAct, getWorldStateTimeline } from '../../lib/storyAnalytics';
import type { StoryTimelineSnapshot } from '../../lib/storyTimelineSnapshot';
import { useI18n } from '../../store/SettingsContext';
import type { InspectorTarget, NovelData, PlotCard } from '../../types/novel';
import { MentionRichText } from '../MentionField';

const CAT_COLORS = ['#2B4C7E', '#B84333', '#436E5A', '#A87124', '#735D78', '#2E6F7E'];
const MAX_VISIBLE_LINKED_PLOTS = 6;
const WORLD_LIST_PAGE_SIZE = 60;
const EMPTY_PLOTS: PlotCard[] = [];

export interface WorldCodexListProps {
  data: NovelData;
  catFilter: string;
  onCatFilterChange: (cat: string) => void;
  timelineSnapshot?: StoryTimelineSnapshot | null;
  inspector: InspectorTarget;
  setInspector: (target: InspectorTarget) => void;
  resolveAssetUrl: (ref?: string) => string;
  onOpenEntryMap: (entryId: string) => void;
}

export const WorldCodexList: React.FC<WorldCodexListProps> = ({
  data,
  catFilter,
  onCatFilterChange: setCatFilter,
  timelineSnapshot,
  inspector,
  setInspector,
  resolveAssetUrl,
  onOpenEntryMap,
}) => {
  const { tr } = useI18n();
  const [search, setSearch] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [expandedLinkedIds, setExpandedLinkedIds] = useState<Set<string>>(() => new Set());
  const [visibleCount, setVisibleCount] = useState(WORLD_LIST_PAGE_SIZE);

  useEffect(() => {
    setVisibleCount(WORLD_LIST_PAGE_SIZE);
  }, [catFilter, search]);

  const { categories, categoryCountMap } = useMemo(() => {
    const counts = new Map<string, number>();
    for (const w of data.worldEntries) {
      const cat = w.category.trim();
      if (cat) counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    return { categories: Array.from(counts.keys()), categoryCountMap: counts };
  }, [data.worldEntries]);

  const worldLinkedPlotsMap = useMemo(() => {
    const map = new Map<string, PlotCard[]>();
    for (const p of data.plotCards) {
      if (p.worldIds.length === 0) continue;
      const wids = p.worldIds.length > 1 ? new Set(p.worldIds) : p.worldIds;
      for (const wid of wids) {
        let list = map.get(wid);
        if (!list) {
          list = [];
          map.set(wid, list);
        }
        list.push(p);
      }
    }
    return map;
  }, [data.plotCards]);

  const catColorMap = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach((c, idx) => map.set(c, CAT_COLORS[idx % CAT_COLORS.length]));
    return map;
  }, [categories]);

  const draftCount = useMemo(
    () => data.worldEntries.filter((w) => (w.tags ?? []).includes('待完善')).length,
    [data.worldEntries]
  );

  const filtered = useMemo(() => {
    return data.worldEntries.filter((w) => {
      if (catFilter === '__draft__') {
        if (!(w.tags ?? []).includes('待完善')) return false;
      } else if (catFilter !== 'all' && w.category.trim() !== catFilter) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          w.title.toLowerCase().includes(q) ||
          w.category.toLowerCase().includes(q) ||
          w.summary.toLowerCase().includes(q) ||
          w.details.toLowerCase().includes(q) ||
          w.tags.some((t) => t.toLowerCase().includes(q)) ||
          w.attributes.some(
            (a) => a.key.toLowerCase().includes(q) || a.value.toLowerCase().includes(q)
          )
        );
      }
      return true;
    });
  }, [data.worldEntries, catFilter, search]);

  const rowItems = useMemo(() => {
    return filtered.map((entry) => {
      const catName = entry.category.trim();
      const color = catColorMap.get(catName) ?? '#2B4C7E';
      const linkedPlots = worldLinkedPlotsMap.get(entry.id) ?? EMPTY_PLOTS;
      const stateTimeline = getWorldStateTimeline(entry.id, data);
      const presence = getEntityPresenceByAct('world', entry.id, data);
      const maxActCount = Math.max(1, ...presence.perAct.map((x) => x.count));
      const isDraft = (entry.tags ?? []).includes('待完善');
      const previewText = (entry.summary || entry.details || '')
        .replace(/\s+/g, ' ')
        .trim();
      const visibleTags = (entry.tags ?? []).filter((t) => t !== '待完善');
      return {
        entry,
        catName,
        color,
        linkedPlots,
        stateTimeline,
        presence,
        maxActCount,
        isDraft,
        previewText,
        visibleTags,
      };
    });
  }, [filtered, data, worldLinkedPlotsMap, catColorMap]);

  const allExpanded =
    rowItems.length > 0 && rowItems.every((item) => expandedIds.has(item.entry.id));

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleExpandAll = () => {
    setExpandedIds((prev) => {
      if (allExpanded) {
        const next = new Set(prev);
        for (const item of rowItems) next.delete(item.entry.id);
        return next;
      }
      const next = new Set(prev);
      for (const item of rowItems) next.add(item.entry.id);
      return next;
    });
  };

  return (
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="max-w-4xl mx-auto">
            {/* Search & Dynamic Category Filter Bar */}
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px] max-w-[280px]">
                <Search
                  className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--text-faint)' }}
                />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={tr('检索设定名称、分类、属性或正文…', 'Search title, category, attributes…')}
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs outline-none"
                  style={{
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-ink)',
                    color: 'var(--text-ink)',
                  }}
                />
              </div>

              {(categories.length > 0 || draftCount > 0) && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setCatFilter('all')}
                    className="px-2.5 py-1 rounded-md text-xs cursor-pointer transition whitespace-nowrap"
                    style={{
                      background: catFilter === 'all' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
                      color: catFilter === 'all' ? '#fff' : 'var(--text-muted)',
                    }}
                  >
                    {tr('全部', 'All')}
                  </button>
                  {draftCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setCatFilter('__draft__')}
                      className="px-2.5 py-1 rounded-md text-xs cursor-pointer transition whitespace-nowrap"
                      style={{
                        background:
                          catFilter === '__draft__'
                            ? 'var(--accent-amber)'
                            : 'var(--accent-amber-soft)',
                        color: catFilter === '__draft__' ? '#fff' : 'var(--accent-amber)',
                      }}
                    >
                      {tr(`待完善 ${draftCount}`, `Drafts ${draftCount}`)}
                    </button>
                  )}
                  {categories.map((cat) => {
                    const color = catColorMap.get(cat) ?? '#2B4C7E';
                    const count = categoryCountMap.get(cat) ?? 0;
                    const active = catFilter === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCatFilter(cat)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs cursor-pointer transition whitespace-nowrap"
                        style={{
                          background: active ? color : 'var(--bg-subtle)',
                          color: active ? '#fff' : 'var(--text-muted)',
                        }}
                      >
                        <Tag className="w-2.5 h-2.5 shrink-0" />
                        <span>
                          {cat} ({count})
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="ml-auto flex items-center gap-2 shrink-0">
                {rowItems.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleExpandAll}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap"
                    style={{
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-ink)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    {allExpanded ? (
                      <>
                        <ChevronsDownUp className="w-3 h-3 shrink-0" />
                        <span>{tr('全部收起', 'Collapse all')}</span>
                      </>
                    ) : (
                      <>
                        <ChevronsUpDown className="w-3 h-3 shrink-0" />
                        <span>{tr('全部展开', 'Expand all')}</span>
                      </>
                    )}
                  </button>
                )}
                <span
                  className="text-[11px] font-mono-code tabular-nums shrink-0"
                  style={{ color: 'var(--text-faint)' }}
                >
                  {tr(`共 ${filtered.length} 条`, `${filtered.length} total`)}
                </span>
              </div>
            </div>

            {rowItems.length === 0 ? (
              <div
                className="paper-surface rounded-xl p-10 text-center space-y-2"
                style={{ color: 'var(--text-muted)' }}
              >
                <BookOpen className="w-8 h-8 mx-auto opacity-30" />
                <p className="text-sm font-medium">
                  {tr('暂无匹配的设定词条', 'No matching world entries')}
                </p>
                <p className="text-xs" style={{ color: 'var(--text-faint)' }}>
                  {tr(
                    '点击右上角「新建设定」自由创建分类与内容',
                    'Click "New entry" in the top right to create custom categories and lore'
                  )}
                </p>
              </div>
            ) : (
              <div
                className="paper-card rounded-xl overflow-hidden divide-y"
                style={{ borderColor: 'var(--border-ink)' }}
              >
                {rowItems.slice(0, visibleCount).map(
                  ({
                    entry,
                    catName,
                    color,
                    linkedPlots,
                    stateTimeline,
                    presence,
                    maxActCount,
                    isDraft,
                    previewText,
                    visibleTags,
                  }) => {
                    const isExpanded = expandedIds.has(entry.id);
                    const isSelected = inspector?.kind === 'world' && inspector.id === entry.id;
                    const isLinkedExpanded = expandedLinkedIds.has(entry.id);
                    const visibleLinkedPlots =
                      isLinkedExpanded || linkedPlots.length <= MAX_VISIBLE_LINKED_PLOTS
                        ? linkedPlots
                        : linkedPlots.slice(0, MAX_VISIBLE_LINKED_PLOTS);
                    const hiddenLinkedCount = linkedPlots.length - visibleLinkedPlots.length;
                    const coverUrl = resolveAssetUrl(entry.mapImage || entry.images?.[0]);
                    const hasDetails = Boolean(
                      coverUrl ||
                        entry.summary ||
                        entry.details ||
                        entry.attributes.length > 0 ||
                        stateTimeline.length > 0 ||
                        linkedPlots.length > 0 ||
                        visibleTags.length > 0
                    );

                    return (
                      <div
                        key={entry.id}
                        style={{
                          borderColor: 'var(--border-ink)',
                          boxShadow: isSelected ? `inset 3px 0 0 ${color}` : undefined,
                        }}
                      >
                        {/* Collapsed / Header Row */}
                        <div
                          role="button"
                          tabIndex={0}
                          aria-expanded={isExpanded}
                          onClick={() => toggleExpand(entry.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              toggleExpand(entry.id);
                            }
                          }}
                          className="group flex items-center gap-2.5 px-3.5 h-[44px] cursor-pointer transition hover:bg-[var(--bg-hover)] select-none"
                        >
                          {isExpanded ? (
                            <ChevronDown
                              className="w-3.5 h-3.5 shrink-0"
                              style={{ color: 'var(--accent-indigo)' }}
                            />
                          ) : (
                            <ChevronRight
                              className="w-3.5 h-3.5 shrink-0 opacity-50 group-hover:opacity-90 transition"
                              style={{ color: 'var(--text-faint)' }}
                            />
                          )}

                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ background: color }}
                          />

                          <span
                            className="font-serif-editorial font-semibold text-[13.5px] shrink-0 whitespace-nowrap"
                            style={{ color: 'var(--text-ink)' }}
                          >
                            {entry.title}
                          </span>

                          {catName && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] leading-none shrink-0 whitespace-nowrap font-medium text-white"
                              style={{ background: color }}
                            >
                              {catName}
                            </span>
                          )}

                          {isDraft && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] leading-none shrink-0 whitespace-nowrap"
                              style={{
                                background: 'var(--accent-amber-soft)',
                                color: 'var(--accent-amber)',
                              }}
                            >
                              {tr('待完善', 'Draft')}
                            </span>
                          )}

                          <span
                            className="flex-1 min-w-0 truncate text-xs"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {isExpanded ? '' : previewText}
                          </span>

                          <div className="shrink-0 flex items-center gap-2 text-[11px]">
                            {entry.mapImage && (
                              <button
                                type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenEntryMap(entry.id);
                                  }}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] leading-none cursor-pointer transition hover:opacity-85 whitespace-nowrap"
                                style={{
                                  background: 'var(--accent-indigo-soft)',
                                  color: 'var(--accent-indigo)',
                                }}
                                title={tr('打开此词条的交互地图', 'Open interactive map')}
                              >
                                <MapIcon className="w-2.5 h-2.5 shrink-0" />
                                <span>{(entry.mapPins ?? []).length}</span>
                              </button>
                            )}

                            {(entry.images?.length ?? 0) > 0 && !entry.mapImage && (
                              <span
                                className="inline-flex items-center gap-0.5 text-[10.5px]"
                                style={{ color: 'var(--text-faint)' }}
                              >
                                <ImageIcon className="w-3 h-3 shrink-0" />
                                <span>{entry.images?.length}</span>
                              </span>
                            )}

                            {!isExpanded &&
                              presence.perAct.length > 0 &&
                              presence.perAct.length <= 16 && (
                                <div className="hidden md:flex items-center gap-[2px] w-14 shrink-0">
                                  {presence.perAct.map((a) => (
                                    <div
                                      key={a.actId}
                                      className="flex-1 h-1.5 rounded-[2px] transition"
                                      style={{
                                        background: a.count > 0 ? color : 'var(--bg-subtle)',
                                        opacity:
                                          a.count > 0 ? 0.35 + (a.count / maxActCount) * 0.65 : 1,
                                      }}
                                      title={tr(
                                        `${a.actName}：引用 ${a.count} 场`,
                                        `${a.actName}: ${a.count} plot${a.count === 1 ? '' : 's'}`
                                      )}
                                    />
                                  ))}
                                </div>
                              )}

                            {presence.isMissingLong && (
                              <span
                                className="inline-flex items-center shrink-0"
                                title={tr(
                                  `已连续 ${presence.trailingGapActs} 卷未提及`,
                                  `Absent for ${presence.trailingGapActs} act${presence.trailingGapActs === 1 ? '' : 's'}`
                                )}
                              >
                                <AlertCircle
                                  className="w-3.5 h-3.5 shrink-0"
                                  style={{ color: 'var(--accent-ochre)' }}
                                />
                              </span>
                            )}

                            <span
                              className="font-mono-code tabular-nums text-[11px] min-w-[34px] text-right"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {tr(`${linkedPlots.length} 场`, `${linkedPlots.length}`)}
                            </span>

                            {(() => {
                              const isSlicedCodex = Boolean(timelineSnapshot && !timelineSnapshot.isLatest);
                              const wSnap = isSlicedCodex
                                ? timelineSnapshot?.worldSnapshotById.get(entry.id)
                                : undefined;
                              const countToShow = isSlicedCodex
                                ? (wSnap?.totalChangesUpToCursor ?? 0)
                                : stateTimeline.length;
                              const hasStepChange = Boolean(
                                isSlicedCodex && wSnap && wSnap.stepChanges.length > 0
                              );
                              return (
                                <>
                                  {hasStepChange && (
                                    <span
                                      className="px-1.5 py-0.5 rounded text-[10px] leading-none font-semibold shrink-0 whitespace-nowrap"
                                      style={{
                                        background: 'var(--accent-amber-soft)',
                                        color: 'var(--accent-amber)',
                                      }}
                                    >
                                      {tr('本步变', 'Now')}
                                    </span>
                                  )}
                                  {countToShow > 0 && (
                                    <span
                                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] leading-none font-mono-code shrink-0 whitespace-nowrap"
                                      style={{
                                        background: 'var(--accent-amber-soft)',
                                        color: 'var(--accent-amber)',
                                      }}
                                      title={tr(
                                        `${countToShow} 条剧情演变记录`,
                                        `${countToShow} evolution record(s)`
                                      )}
                                    >
                                      <Activity className="w-2.5 h-2.5 shrink-0" />
                                      <span>{countToShow}</span>
                                    </span>
                                  )}
                                </>
                              );
                            })()}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setInspector({ kind: 'world', id: entry.id });
                              }}
                              className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] cursor-pointer transition hover:bg-[var(--accent-indigo-soft)] hover:text-[var(--accent-indigo)]"
                              style={{ color: 'var(--text-faint)' }}
                              title={tr('打开完整设定编辑', 'Open full entry editor')}
                            >
                              <Pencil className="w-3 h-3 shrink-0" />
                              <span className="hidden sm:inline">{tr('编辑', 'Edit')}</span>
                            </button>
                          </div>
                        </div>

                        {/* Expanded Inline Drawer */}
                        {isExpanded && (
                          <div
                            className="px-4 py-3 border-t space-y-2.5 text-xs"
                            style={{
                              background: 'var(--bg-canvas)',
                              borderColor: 'var(--border-ink)',
                            }}
                          >
                            {coverUrl && (
                              <div
                                className="rounded-lg overflow-hidden border max-h-40 inline-block max-w-full"
                                style={{ borderColor: 'var(--border-ink)' }}
                              >
                                <img
                                  src={coverUrl}
                                  alt={entry.title}
                                  referrerPolicy="no-referrer"
                                  className="max-h-40 w-auto object-cover block"
                                />
                              </div>
                            )}

                            {entry.summary && (
                              <div
                                className="font-medium leading-relaxed"
                                style={{ color: 'var(--text-ink)' }}
                              >
                                <MentionRichText text={entry.summary} />
                              </div>
                            )}

                            {entry.details && (
                              <div
                                className="whitespace-pre-wrap leading-relaxed"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                <MentionRichText text={entry.details} />
                              </div>
                            )}

                            {entry.attributes.length > 0 && (
                              <div
                                className="rounded-lg p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-[11.5px]"
                                style={{
                                  background: 'var(--bg-elevated)',
                                  border: '1px solid var(--border-ink)',
                                }}
                              >
                                {entry.attributes.map((attr, idx) => (
                                  <div key={idx} className="flex items-start gap-1.5 min-w-0">
                                    <span
                                      className="font-semibold shrink-0"
                                      style={{ color: 'var(--text-muted)' }}
                                    >
                                      {attr.key}
                                      {tr('：', ':')}
                                    </span>
                                    <span
                                      className="leading-relaxed break-words"
                                      style={{ color: 'var(--text-ink)' }}
                                    >
                                      <MentionRichText text={attr.value} />
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}

                            {stateTimeline.length > 0 && (
                              <div
                                className="rounded-lg p-2.5 space-y-1.5 border"
                                style={{
                                  background:
                                    'color-mix(in srgb, var(--accent-amber-soft) 22%, var(--bg-elevated))',
                                  borderColor:
                                    'color-mix(in srgb, var(--accent-amber) 28%, var(--border-ink))',
                                }}
                              >
                                <div
                                  className="text-[11px] font-semibold flex items-center gap-1"
                                  style={{ color: 'var(--accent-amber)' }}
                                >
                                  <Activity className="w-3 h-3 shrink-0" />
                                  <span>
                                    {tr(
                                      `剧情演变轨迹 (${stateTimeline.length})`,
                                      `Plot evolution timeline (${stateTimeline.length})`
                                    )}
                                  </span>
                                </div>
                                <div
                                  className="space-y-1.5 pl-2.5 border-l"
                                  style={{ borderColor: 'color-mix(in srgb, var(--accent-amber) 35%, var(--border-ink))' }}
                                >
                                  {stateTimeline.map((item) => {
                                    const isSlicedCodex = Boolean(
                                      timelineSnapshot && !timelineSnapshot.isLatest
                                    );
                                    const isFutureItem =
                                      isSlicedCodex &&
                                      item.chronoIndex > (timelineSnapshot?.cutoffChronoIndex ?? Infinity);
                                    const isCurrentStepItem =
                                      isSlicedCodex &&
                                      Boolean(timelineSnapshot?.currentStopSceneIds.has(item.scene.id));
                                    return (
                                    <div
                                      key={item.change.id}
                                      className="space-y-0.5 text-[11.5px] rounded px-1.5 py-0.5"
                                      style={{
                                        opacity: isFutureItem ? 0.4 : 1,
                                        background: isCurrentStepItem
                                          ? 'color-mix(in srgb, var(--accent-amber-soft) 55%, transparent)'
                                          : 'transparent',
                                      }}
                                    >
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span
                                          className="px-1.5 py-0.2 rounded text-[10px] font-medium shrink-0"
                                          style={{
                                            background: 'var(--accent-amber-soft)',
                                            color: 'var(--accent-amber)',
                                          }}
                                        >
                                          {item.change.category}
                                        </span>
                                        {isCurrentStepItem && (
                                          <span
                                            className="px-1 py-0.2 rounded text-[9.5px] font-semibold"
                                            style={{
                                              background: 'var(--accent-amber)',
                                              color: '#fff',
                                            }}
                                          >
                                            {tr('当前进度', 'Current')}
                                          </span>
                                        )}
                                        {isFutureItem && (
                                          <span
                                            className="px-1 py-0.2 rounded text-[9.5px]"
                                            style={{
                                              background: 'var(--bg-subtle)',
                                              color: 'var(--text-faint)',
                                            }}
                                          >
                                            {tr('后续剧情', 'Later')}
                                          </span>
                                        )}
                                        {item.actName && (
                                          <span
                                            className="text-[10.5px]"
                                            style={{ color: 'var(--text-faint)' }}
                                          >
                                            {item.actName}
                                          </span>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setInspector({ kind: 'plot', id: item.scene.id })
                                          }
                                          className="text-[10.5px] font-medium hover:underline cursor-pointer"
                                          style={{ color: 'var(--accent-indigo)' }}
                                        >
                                          ↗ {item.scene.title}
                                        </button>
                                      </div>
                                      <div
                                        className="leading-relaxed break-words"
                                        style={{ color: 'var(--text-ink)' }}
                                      >
                                        <MentionRichText text={item.change.detail} />
                                      </div>
                                    </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {presence.perAct.length > 0 && (
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[10.5px]">
                                  <span style={{ color: 'var(--text-faint)' }}>
                                    {tr('跨卷出场分布', 'Presence across acts')}
                                  </span>
                                  {presence.isMissingLong ? (
                                    <span
                                      className="flex items-center gap-1 font-medium"
                                      style={{ color: 'var(--accent-ochre)' }}
                                    >
                                      <AlertCircle className="w-3 h-3" />
                                      {tr(
                                        `连续 ${presence.trailingGapActs} 卷未提及`,
                                        `Absent for ${presence.trailingGapActs} act${presence.trailingGapActs === 1 ? '' : 's'}`
                                      )}
                                    </span>
                                  ) : (
                                    <span style={{ color: 'var(--text-faint)' }}>
                                      {tr(
                                        `共引用 ${presence.totalAppearances} 场`,
                                        `${presence.totalAppearances} plot${presence.totalAppearances === 1 ? '' : 's'}`
                                      )}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1">
                                  {presence.perAct.map((a) => (
                                    <div
                                      key={a.actId}
                                      className="flex-1 h-2 rounded-sm transition"
                                      style={{
                                        background: a.count > 0 ? color : 'var(--bg-subtle)',
                                        opacity:
                                          a.count > 0 ? 0.35 + (a.count / maxActCount) * 0.65 : 1,
                                      }}
                                      title={tr(
                                        `${a.actName}：引用 ${a.count} 场`,
                                        `${a.actName}: ${a.count} plot${a.count === 1 ? '' : 's'}`
                                      )}
                                    />
                                  ))}
                                </div>
                              </div>
                            )}

                            {linkedPlots.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {visibleLinkedPlots.map((p) => (
                                  <button
                                    key={p.id}
                                    type="button"
                                    onClick={() => setInspector({ kind: 'plot', id: p.id })}
                                    className="px-2 py-0.5 rounded text-[11px] hover:underline cursor-pointer"
                                    style={{
                                      background: 'var(--accent-indigo-soft)',
                                      color: 'var(--accent-indigo)',
                                    }}
                                  >
                                    ↗ {p.title}
                                  </button>
                                ))}
                                {hiddenLinkedCount > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setExpandedLinkedIds((prev) => {
                                        const next = new Set(prev);
                                        next.add(entry.id);
                                        return next;
                                      });
                                    }}
                                    className="px-2 py-0.5 rounded-full text-[10.5px] font-medium cursor-pointer transition hover:opacity-85"
                                    style={{
                                      background: 'var(--bg-subtle)',
                                      color: 'var(--text-muted)',
                                    }}
                                    title={tr(
                                      `点击展开其余 ${hiddenLinkedCount} 个关联情节`,
                                      `Click to expand ${hiddenLinkedCount} more linked plots`
                                    )}
                                  >
                                    {tr(`+${hiddenLinkedCount} 场`, `+${hiddenLinkedCount} plots`)}
                                  </button>
                                )}
                                {isLinkedExpanded && linkedPlots.length > MAX_VISIBLE_LINKED_PLOTS && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setExpandedLinkedIds((prev) => {
                                        const next = new Set(prev);
                                        next.delete(entry.id);
                                        return next;
                                      });
                                    }}
                                    className="px-2 py-0.5 rounded-full text-[10.5px] font-medium cursor-pointer transition hover:opacity-85"
                                    style={{
                                      background: 'var(--bg-subtle)',
                                      color: 'var(--text-faint)',
                                    }}
                                  >
                                    {tr('收起', 'Collapse')}
                                  </button>
                                )}
                              </div>
                            )}

                            {visibleTags.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {visibleTags.map((tag) => (
                                  <span
                                    key={tag}
                                    className="px-1.5 py-0.5 rounded text-[10.5px]"
                                    style={{
                                      background: 'var(--bg-subtle)',
                                      color: 'var(--text-muted)',
                                    }}
                                  >
                                    #{tag}
                                  </span>
                                ))}
                              </div>
                            )}

                            {!hasDetails && (
                              <p
                                className="text-[11.5px] py-1"
                                style={{ color: 'var(--text-faint)' }}
                              >
                                {tr(
                                  '暂无详细设定，点击下方按钮补充词条',
                                  'No details yet — open full entry to add more'
                                )}
                              </p>
                            )}

                            <div className="pt-1 flex items-center justify-between gap-2">
                              {entry.mapImage ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onOpenEntryMap(entry.id);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition hover:opacity-85 whitespace-nowrap"
                                  style={{
                                    background: 'var(--accent-indigo-soft)',
                                    color: 'var(--accent-indigo)',
                                  }}
                                >
                                  <MapIcon className="w-3 h-3 shrink-0" />
                                  <span>
                                    {tr(
                                      `打开交互地图（${(entry.mapPins ?? []).length} 钉点）`,
                                      `Open map (${(entry.mapPins ?? []).length} pins)`
                                    )}
                                  </span>
                                </button>
                              ) : (
                                <span />
                              )}

                              <button
                                type="button"
                                onClick={() => setInspector({ kind: 'world', id: entry.id })}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap"
                                style={{ color: 'var(--accent-indigo)' }}
                              >
                                <span>{tr('打开完整设定编辑', 'Open full entry')}</span>
                                <ArrowRight className="w-3 h-3 shrink-0" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  }
                )}
                {rowItems.length > visibleCount && (
                  <div className="px-4 py-3 flex items-center justify-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((c) => c + WORLD_LIST_PAGE_SIZE)}
                      className="px-3 py-1.5 rounded-lg border cursor-pointer transition hover:bg-[var(--bg-hover)] font-medium"
                      style={{
                        background: 'var(--bg-elevated)',
                        borderColor: 'var(--border-ink)',
                        color: 'var(--text-ink)',
                      }}
                    >
                      {tr(
                        `加载更多词条（剩余 ${rowItems.length - visibleCount} 条）`,
                        `Load more entries (${rowItems.length - visibleCount} remaining)`
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisibleCount(rowItems.length)}
                      className="px-2.5 py-1.5 rounded-lg cursor-pointer transition hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--accent-indigo)' }}
                    >
                      {tr(`显示全部 ${rowItems.length} 条`, `Show all ${rowItems.length}`)}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
  );
};
