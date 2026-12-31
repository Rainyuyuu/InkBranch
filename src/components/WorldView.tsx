import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  List,
  Map as MapIcon,
  MapPin as MapPinIcon,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { getEntityPresenceByAct, getWorldStateTimeline } from '../lib/storyAnalytics';
import type { StoryTimelineSnapshot } from '../lib/storyTimelineSnapshot';
import { useNovelCore, useWorkbenchUI } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import type { MapPin, PlotCard } from '../types/novel';
import { AutoResizeTextarea } from './AutoResizeTextarea';
import { EditorialSelect, type EditorialSelectGroup } from './EditorialSelect';
import { MentionRichText } from './MentionField';

const CAT_COLORS = ['#2B4C7E', '#B84333', '#436E5A', '#A87124', '#735D78', '#2E6F7E'];
const PIN_COLORS = ['#B84333', '#2B4C7E', '#436E5A', '#A87124', '#735D78'];
const MAX_VISIBLE_LINKED_PLOTS = 6;
const WORLD_LIST_PAGE_SIZE = 60;
const EMPTY_PLOTS: PlotCard[] = [];

export interface WorldViewProps {
  forcedSubMode?: 'cards' | 'map';
  onChangeSubMode?: (sub: 'cards' | 'map') => void;
  headerSwitcher?: React.ReactNode;
  topBanner?: React.ReactNode;
  timelineSnapshot?: StoryTimelineSnapshot | null;
  requestedMapEntryId?: string | null;
  onConsumeRequestedMapEntry?: () => void;
}

export const WorldView: React.FC<WorldViewProps> = ({
  forcedSubMode,
  onChangeSubMode,
  headerSwitcher,
  topBanner,
  timelineSnapshot,
  requestedMapEntryId,
  onConsumeRequestedMapEntry,
}) => {
  const { tr } = useI18n();
  const {
    repo,
    addWorldEntry,
    updateWorldEntry,
    uploadAsset,
    resolveAssetUrl,
  } = useNovelCore();
  const { inspector, setInspector } = useWorkbenchUI();

  const [subMode, setSubMode] = useState<'cards' | 'map'>('cards');
  const activeSubMode = forcedSubMode ?? subMode;
  const switchSubMode = (next: 'cards' | 'map') => {
    if (onChangeSubMode) {
      onChangeSubMode(next);
    } else {
      setSubMode(next);
    }
  };
  const [mobileMapPane, setMobileMapPane] = useState<'canvas' | 'pins'>('canvas');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [activeMapEntryId, setActiveMapEntryId] = useState<string | null>(null);
  const [mapBreadcrumb, setMapBreadcrumb] = useState<string[]>([]);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [isPlacingPin, setIsPlacingPin] = useState(false);
  const [editingPinId, setEditingPinId] = useState<string | null>(null);

  useEffect(() => {
    if (!requestedMapEntryId) return;
    setMapBreadcrumb([]);
    setActiveMapEntryId(requestedMapEntryId);
    setSelectedPinId(null);
    setEditingPinId(null);
    setIsPlacingPin(false);
    setMobileMapPane('canvas');
    onConsumeRequestedMapEntry?.();
  }, [requestedMapEntryId, onConsumeRequestedMapEntry]);

  useEffect(() => {
    if (!isPlacingPin && !editingPinId && mapBreadcrumb.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (editingPinId) {
        e.stopPropagation();
        setEditingPinId(null);
      } else if (isPlacingPin) {
        e.stopPropagation();
        setIsPlacingPin(false);
      } else if (mapBreadcrumb.length > 0 && activeSubMode === 'map') {
        e.stopPropagation();
        const prevId = mapBreadcrumb[mapBreadcrumb.length - 1];
        setMapBreadcrumb((prev) => prev.slice(0, -1));
        setActiveMapEntryId(prevId);
        setSelectedPinId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isPlacingPin, editingPinId, mapBreadcrumb, activeSubMode]);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [expandedLinkedIds, setExpandedLinkedIds] = useState<Set<string>>(() => new Set());
  const [visibleCount, setVisibleCount] = useState(WORLD_LIST_PAGE_SIZE);

  useEffect(() => {
    setVisibleCount(WORLD_LIST_PAGE_SIZE);
  }, [catFilter, search, activeSubMode]);
  const [draggingPin, setDraggingPin] = useState<{
    id: string;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);
  const suppressNextMapClickRef = useRef(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapUploadRef = useRef<HTMLInputElement | null>(null);

  const data = repo?.data;

  const { categories, categoryCountMap } = useMemo(() => {
    const counts = new Map<string, number>();
    if (!data) return { categories: [] as string[], categoryCountMap: counts };
    for (const w of data.worldEntries) {
      const cat = w.category.trim();
      if (cat) counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    return { categories: Array.from(counts.keys()), categoryCountMap: counts };
  }, [data?.worldEntries]);

  const worldLinkedPlotsMap = useMemo(() => {
    const map = new Map<string, PlotCard[]>();
    if (!data) return map;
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
  }, [data?.plotCards]);

  const catColorMap = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach((c, idx) => map.set(c, CAT_COLORS[idx % CAT_COLORS.length]));
    return map;
  }, [categories]);

  const draftCount = useMemo(
    () => (data?.worldEntries ?? []).filter((w) => (w.tags ?? []).includes('待完善')).length,
    [data?.worldEntries]
  );

  const filtered = useMemo(() => {
    if (!data) return [];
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
  }, [data, catFilter, search]);

  const rowItems = useMemo(() => {
    if (!data) return [];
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

  if (!data) return null;

  const allExpanded =
    rowItems.length > 0 && rowItems.every((item) => expandedIds.has(item.entry.id));

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleExpandAll = () => {
    setExpandedIds((prev) => {
      if (allExpanded) {
        const next = new Set(prev);
        for (const item of rowItems) {
          next.delete(item.entry.id);
        }
        return next;
      }
      const next = new Set(prev);
      for (const item of rowItems) {
        next.add(item.entry.id);
      }
      return next;
    });
  };

  const mapEntries = data.worldEntries.filter((w) => Boolean(w.mapImage));
  const entriesWithoutMap = data.worldEntries.filter((w) => !w.mapImage);
  const worldEntryMap = new Map(data.worldEntries.map((w) => [w.id, w]));
  const activeMapEntry =
    data.worldEntries.find((w) => w.id === activeMapEntryId) ??
    mapEntries[0] ??
    data.worldEntries[0] ??
    null;

  const activePins = activeMapEntry?.mapPins ?? [];
  const selectedPin = activePins.find((p) => p.id === selectedPinId) ?? null;
  const editingPin = activePins.find((p) => p.id === editingPinId) ?? null;

  const getPinSubMapTarget = (pin: MapPin) => {
    if (pin.targetKind !== 'world' || !pin.targetId) return null;
    if (pin.targetId === activeMapEntry?.id) return null;
    const target = worldEntryMap.get(pin.targetId);
    if (!target) return null;
    return { entry: target, hasMap: Boolean(target.mapImage) };
  };

  const drillIntoMap = (targetEntryId: string) => {
    if (!activeMapEntry || activeMapEntry.id === targetEntryId) return;
    setMapBreadcrumb((prev) => {
      const existingIdx = prev.indexOf(targetEntryId);
      if (existingIdx >= 0) {
        return prev.slice(0, existingIdx);
      }
      return [...prev, activeMapEntry.id];
    });
    setActiveMapEntryId(targetEntryId);
    setSelectedPinId(null);
    setEditingPinId(null);
    setIsPlacingPin(false);
    setMobileMapPane('canvas');
  };

  const jumpToBreadcrumb = (index: number) => {
    const targetId = mapBreadcrumb[index];
    if (!targetId) return;
    setMapBreadcrumb((prev) => prev.slice(0, index));
    setActiveMapEntryId(targetId);
    setSelectedPinId(null);
    setEditingPinId(null);
    setIsPlacingPin(false);
  };

  const selectTopLevelMap = (entryId: string) => {
    setMapBreadcrumb([]);
    setActiveMapEntryId(entryId);
    setSelectedPinId(null);
    setEditingPinId(null);
    setIsPlacingPin(false);
  };

  const updatePin = (pinId: string, patch: Partial<MapPin>) => {
    if (!activeMapEntry) return;
    updateWorldEntry(activeMapEntry.id, {
      mapPins: activePins.map((p) => (p.id === pinId ? { ...p, ...patch } : p)),
    });
  };

  const deletePin = (pinId: string) => {
    if (!activeMapEntry) return;
    updateWorldEntry(activeMapEntry.id, {
      mapPins: activePins.filter((p) => p.id !== pinId),
    });
    if (selectedPinId === pinId) setSelectedPinId(null);
    if (editingPinId === pinId) setEditingPinId(null);
  };

  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressNextMapClickRef.current) {
      suppressNextMapClickRef.current = false;
      return;
    }
    if (!activeMapEntry || !activeMapEntry.mapImage || draggingPin) return;
    if (!isPlacingPin) {
      setSelectedPinId(null);
      return;
    }
    const rect = mapContainerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const x = Math.max(2, Math.min(98, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(2, Math.min(98, ((e.clientY - rect.top) / rect.height) * 100));
    const newPin: MapPin = {
      id: `pin-${Date.now()}`,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      label: tr(`地标 ${activePins.length + 1}`, `Landmark ${activePins.length + 1}`),
      color: PIN_COLORS[activePins.length % PIN_COLORS.length],
    };
    updateWorldEntry(activeMapEntry.id, { mapPins: [...activePins, newPin] });
    setSelectedPinId(newPin.id);
    setEditingPinId(newPin.id);
    setIsPlacingPin(false);
  };

  const handlePinPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingPin || !activeMapEntry) return;
    const rect = mapContainerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const x = Math.round(Math.max(2, Math.min(98, ((e.clientX - rect.left) / rect.width) * 100)) * 10) / 10;
    const y = Math.round(Math.max(2, Math.min(98, ((e.clientY - rect.top) / rect.height) * 100)) * 10) / 10;
    setDraggingPin((prev) =>
      prev ? { ...prev, x, y, moved: prev.moved || prev.x !== x || prev.y !== y } : null
    );
  };

  const commitPinDrag = (e?: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingPin) return;
    if (e) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
    }
    if (draggingPin.moved) {
      suppressNextMapClickRef.current = true;
      updatePin(draggingPin.id, { x: draggingPin.x, y: draggingPin.y });
    }
    setDraggingPin(null);
  };

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
      {/* Sleek Single-Row 48px Header */}
      <header
        className="h-12 px-5 border-b flex items-center justify-between gap-3 shrink-0"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-3 min-w-0">
          {headerSwitcher ?? (
            <div
              className="flex rounded-xl p-0.5 text-xs"
              style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
            >
              <button
                type="button"
                onClick={() => switchSubMode('cards')}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium cursor-pointer transition"
                style={{
                  background: activeSubMode === 'cards' ? 'var(--bg-elevated)' : 'transparent',
                  color: activeSubMode === 'cards' ? 'var(--text-ink)' : 'var(--text-muted)',
                  boxShadow: activeSubMode === 'cards' ? 'var(--shadow-card)' : 'none',
                }}
              >
                <List
                  className="w-3.5 h-3.5"
                  style={{ color: activeSubMode === 'cards' ? 'var(--accent-indigo)' : 'var(--text-faint)' }}
                />
                {tr('设定百科', 'Codex')}
              </button>
              <button
                type="button"
                onClick={() => switchSubMode('map')}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium cursor-pointer transition"
                style={{
                  background: activeSubMode === 'map' ? 'var(--bg-elevated)' : 'transparent',
                  color: activeSubMode === 'map' ? 'var(--text-ink)' : 'var(--text-muted)',
                  boxShadow: activeSubMode === 'map' ? 'var(--shadow-card)' : 'none',
                }}
              >
                <MapIcon
                  className="w-3.5 h-3.5"
                  style={{ color: activeSubMode === 'map' ? 'var(--accent-indigo)' : 'var(--text-faint)' }}
                />
                {tr(`交互地图 (${mapEntries.length})`, `Maps (${mapEntries.length})`)}
              </button>
            </div>
          )}
          <span className="text-xs hidden lg:inline truncate" style={{ color: 'var(--text-faint)' }}>
            {activeSubMode === 'cards'
              ? tr(
                  '点击展开设定详情 · 支持多词条同屏对照 · 点击编辑打开完整词条',
                  'Click a row to expand details · Compare multiple entries · Click edit for full sheet'
                )
              : tr(
                  '点击「添加钉点」落点 · 双击含子图的钉点可下钻进入子地图 · 支持多张地图层级切换',
                  'Click "Add pin" to place · Double-click pins with sub-maps to drill down'
                )}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              addWorldEntry({
                category: catFilter === 'all' || catFilter === '__draft__' ? '' : catFilter,
              })
            }
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer shadow-xs"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            {tr('新建设定', 'New entry')}
          </button>
        </div>
      </header>

      {topBanner}

      {/* INTERACTIVE MAP MODE */}
      {activeSubMode === 'map' ? (
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          <div
            className="md:hidden px-4 py-2 border-b flex gap-1.5 shrink-0"
            style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
          >
            <button
              type="button"
              onClick={() => setMobileMapPane('canvas')}
              className="flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
              style={{
                background:
                  mobileMapPane === 'canvas' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
                color: mobileMapPane === 'canvas' ? '#fff' : 'var(--text-muted)',
              }}
            >
              {tr('地图画布', 'Map canvas')}
            </button>
            <button
              type="button"
              onClick={() => setMobileMapPane('pins')}
              className="flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
              style={{
                background:
                  mobileMapPane === 'pins' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
                color: mobileMapPane === 'pins' ? '#fff' : 'var(--text-muted)',
              }}
            >
              {tr(`钉点管理 (${activePins.length})`, `Pins (${activePins.length})`)}
            </button>
          </div>

          {/* Left Map Selector & Pin Editor */}
          <aside
            className={`${
              mobileMapPane === 'pins' ? 'flex' : 'hidden md:flex'
            } w-full md:w-72 xl:w-80 shrink-0 md:border-r flex-col overflow-hidden flex-1 md:flex-none`}
            style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
          >
            <div className="p-3.5 border-b space-y-2.5 relative z-20" style={{ borderColor: 'var(--border-ink)' }}>
              <label className="text-[11px] font-semibold block" style={{ color: 'var(--text-muted)' }}>
                {tr('选择要挂载地图的词条', 'Select entry for map')}
              </label>
              <EditorialSelect
                value={activeMapEntry?.id ?? ''}
                onChange={selectTopLevelMap}
                groups={[
                  ...(mapEntries.length > 0
                    ? ([
                        {
                          label: tr(`已有地图 (${mapEntries.length})`, `Maps (${mapEntries.length})`),
                          options: mapEntries.map((w) => ({
                            value: w.id,
                            label: w.title,
                            meta: tr(
                              `${(w.mapPins ?? []).length} 钉点`,
                              `${(w.mapPins ?? []).length} pins`
                            ),
                            dotColor: catColorMap.get(w.category.trim()) ?? '#2B4C7E',
                          })),
                        },
                      ] satisfies EditorialSelectGroup[])
                    : []),
                  ...(entriesWithoutMap.length > 0
                    ? ([
                        {
                          label: tr('其他词条（可上传底图）', 'Other entries'),
                          options: entriesWithoutMap.map((w) => ({
                            value: w.id,
                            label: w.title,
                            meta: tr('未传图', 'No map'),
                            muted: true,
                          })),
                        },
                      ] satisfies EditorialSelectGroup[])
                    : []),
                ]}
                searchable={data.worldEntries.length > 8}
                searchPlaceholder={tr('搜索词条…', 'Search entries…')}
                emptyText={tr('无匹配词条', 'No matching entries')}
                ariaLabel={tr('选择要挂载地图的词条', 'Select entry for map')}
              />

              {mapEntries.length > 1 && (
                <div className="flex flex-wrap gap-1">
                  {mapEntries.map((w) => {
                    const active = activeMapEntry?.id === w.id;
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => selectTopLevelMap(w.id)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition whitespace-nowrap"
                        style={{
                          background: active ? 'var(--accent-indigo-soft)' : 'var(--bg-canvas)',
                          color: active ? 'var(--accent-indigo)' : 'var(--text-muted)',
                          border: `1px solid ${active ? 'color-mix(in srgb, var(--accent-indigo) 45%, transparent)' : 'var(--border-ink)'}`,
                        }}
                      >
                        <MapIcon className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate max-w-[120px]">{w.title}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <input
                ref={mapUploadRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file || !activeMapEntry) return;
                  const targetId = activeMapEntry.id;
                  void uploadAsset(file).then((ref) => {
                    if (ref) updateWorldEntry(targetId, { mapImage: ref });
                  });
                }}
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!activeMapEntry}
                  onClick={() => mapUploadRef.current?.click()}
                  className="flex-1 py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 transition hover:bg-[var(--bg-hover)]"
                  style={{
                    background: 'var(--bg-canvas)',
                    border: '1px solid var(--border-ink)',
                    color: 'var(--text-ink)',
                  }}
                >
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {activeMapEntry?.mapImage
                      ? tr('更换底图', 'Replace map')
                      : tr('上传地图', 'Upload map')}
                  </span>
                </button>

                {activeMapEntry?.mapImage && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlacingPin((v) => !v);
                      setMobileMapPane('canvas');
                    }}
                    className="flex-1 py-2 rounded-xl text-xs font-medium text-white flex items-center justify-center gap-1.5 cursor-pointer transition hover:opacity-90"
                    style={{
                      background: isPlacingPin ? 'var(--accent-amber)' : 'var(--accent-indigo)',
                    }}
                  >
                    {isPlacingPin ? (
                      <>
                        <X className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{tr('取消放点', 'Cancel')}</span>
                      </>
                    ) : (
                      <>
                        <MapPinIcon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{tr('添加钉点', 'Add pin')}</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-2 text-xs">
              <div className="text-[11px] font-semibold flex items-center justify-between" style={{ color: 'var(--text-faint)' }}>
                <span>{tr(`当前地图钉点 (${activePins.length})`, `Map pins (${activePins.length})`)}</span>
                {activePins.length > 0 && (
                  <span className="font-normal text-[10px]">
                    {tr('双击编辑', 'Double-click to edit')}
                  </span>
                )}
              </div>

              {activePins.length === 0 ? (
                <p className="text-[11px] leading-relaxed py-4 text-center rounded-xl border border-dashed" style={{ color: 'var(--text-faint)', borderColor: 'var(--border-ink)' }}>
                  {tr(
                    '暂无钉点。点击上方「添加钉点」，再在地图上点选位置即可放置。',
                    'No pins yet. Click "Add pin" above, then click on the map to place one.'
                  )}
                </p>
              ) : (
                <div className="space-y-1.5">
                  {activePins.map((pin) => {
                    const subMap = getPinSubMapTarget(pin);
                    const pinSnap =
                      timelineSnapshot && activeMapEntry
                        ? timelineSnapshot.pinStateByKey.get(`${activeMapEntry.id}::${pin.id}`)
                        : undefined;
                    const isSlicedMap = Boolean(timelineSnapshot && !timelineSnapshot.isLatest);
                    const isUpcoming = isSlicedMap && pinSnap?.status === 'upcoming';
                    const isTriggeredNow = isSlicedMap && pinSnap?.status === 'triggered-now';
                    const isBroken = pinSnap?.status === 'broken';
                    return (
                    <div
                      key={pin.id}
                      onClick={() => setSelectedPinId(pin.id)}
                      onDoubleClick={() => {
                        if (subMap?.hasMap) {
                          drillIntoMap(subMap.entry.id);
                        } else {
                          setSelectedPinId(pin.id);
                          setEditingPinId(pin.id);
                        }
                      }}
                      className="group flex items-center gap-2 px-2.5 py-2 rounded-lg text-left cursor-pointer transition hover:bg-[var(--bg-hover)]"
                      style={{
                        background:
                          selectedPinId === pin.id
                            ? 'var(--accent-indigo-soft)'
                            : isTriggeredNow
                              ? 'color-mix(in srgb, var(--accent-amber-soft) 38%, var(--bg-canvas))'
                              : 'var(--bg-canvas)',
                        border:
                          selectedPinId === pin.id
                            ? '1px solid color-mix(in srgb, var(--accent-indigo) 45%, transparent)'
                            : isTriggeredNow
                              ? '1px solid color-mix(in srgb, var(--accent-amber) 45%, transparent)'
                              : '1px solid var(--border-ink)',
                        opacity: isUpcoming ? 0.45 : 1,
                      }}
                    >
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: pin.color }} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="font-medium truncate">{pin.label}</span>
                          {isTriggeredNow && (
                            <span
                              className="px-1 py-0.2 rounded text-[9.5px] font-semibold shrink-0 whitespace-nowrap"
                              style={{
                                background: 'var(--accent-amber-soft)',
                                color: 'var(--accent-amber)',
                              }}
                            >
                              {tr('本步', 'Now')}
                            </span>
                          )}
                          {isBroken && (
                            <AlertCircle
                              className="w-3 h-3 shrink-0"
                              style={{ color: 'var(--accent-vermilion)' }}
                            />
                          )}
                        </div>
                        {(pinSnap?.latestStateSummary || pin.note?.trim()) && (
                          <div className="text-[10.5px] truncate mt-0.5" style={{ color: 'var(--text-faint)' }}>
                            {isSlicedMap && pinSnap?.latestStateSummary
                              ? pinSnap.latestStateSummary
                              : pin.note?.trim()}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        {subMap?.hasMap && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              drillIntoMap(subMap.entry.id);
                            }}
                            className="p-1 rounded-md cursor-pointer transition hover:bg-[var(--bg-elevated)]"
                            style={{ color: 'var(--accent-indigo)' }}
                            title={tr(`进入「${subMap.entry.title}」子地图`, `Open sub-map "${subMap.entry.title}"`)}
                          >
                            <Layers className="w-3 h-3" />
                          </button>
                        )}
                        {pin.targetKind && pin.targetId && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setInspector({
                                kind: pin.targetKind!,
                                id: pin.targetId!,
                              });
                            }}
                            className="p-1 rounded-md cursor-pointer transition hover:bg-[var(--bg-elevated)]"
                            style={{ color: 'var(--text-muted)' }}
                            title={tr('打开关联档案', 'Open linked entry')}
                          >
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedPinId(pin.id);
                            setEditingPinId(pin.id);
                          }}
                          className="p-1 rounded-md cursor-pointer transition hover:bg-[var(--bg-elevated)] hover:text-[var(--accent-indigo)]"
                          style={{ color: 'var(--text-muted)' }}
                          title={tr('编辑钉点', 'Edit pin')}
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>

          {/* Right Map Viewport */}
          <div
            className={`${
              mobileMapPane === 'canvas' ? 'flex' : 'hidden md:flex'
            } relative flex-1 overflow-auto p-4 sm:p-6 items-center justify-center canvas-dot-grid select-none min-w-0`}
          >
            {/* Sub-map breadcrumb dock */}
            {mapBreadcrumb.length > 0 && activeMapEntry && (
              <div
                className="absolute top-3 left-3 z-30 ink-floating-dock rounded-xl px-2.5 py-1.5 flex items-center gap-1.5 text-xs max-w-[calc(100%-24px)]"
              >
                <button
                  type="button"
                  onClick={() => jumpToBreadcrumb(mapBreadcrumb.length - 1)}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg cursor-pointer transition hover:bg-[var(--bg-hover)] font-medium shrink-0"
                  style={{ color: 'var(--accent-indigo)' }}
                >
                  <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                  <span>{tr('返回上一层', 'Back')}</span>
                </button>
                <div className="h-3.5 w-px shrink-0" style={{ background: 'var(--border-ink)' }} />
                <div className="flex items-center gap-1 min-w-0 overflow-x-auto no-scrollbar">
                  {mapBreadcrumb.map((aid, idx) => {
                    const anc = worldEntryMap.get(aid);
                    if (!anc) return null;
                    return (
                      <React.Fragment key={`${aid}-${idx}`}>
                        <button
                          type="button"
                          onClick={() => jumpToBreadcrumb(idx)}
                          className="hover:underline cursor-pointer truncate max-w-[140px] shrink-0"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {anc.title}
                        </button>
                        <ChevronRight className="w-3 h-3 shrink-0" style={{ color: 'var(--text-faint)' }} />
                      </React.Fragment>
                    );
                  })}
                  <span className="font-semibold truncate max-w-[180px]" style={{ color: 'var(--text-ink)' }}>
                    {activeMapEntry.title}
                  </span>
                </div>
              </div>
            )}

            {/* Placement mode banner */}
            {isPlacingPin && (
              <div
                className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium text-white shadow-lg"
                style={{ background: 'var(--accent-amber)' }}
              >
                <MapPinIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{tr('点击地图任意位置放置新钉点', 'Click anywhere on the map to place a pin')}</span>
                <button
                  type="button"
                  onClick={() => setIsPlacingPin(false)}
                  className="ml-1 px-2 py-0.5 rounded-full text-[11px] bg-white/20 hover:bg-white/30 cursor-pointer"
                >
                  {tr('取消', 'Cancel')}
                </button>
              </div>
            )}

            {/* Selected pin floating action pill */}
            {selectedPin && !editingPin && (() => {
              const subMap = getPinSubMapTarget(selectedPin);
              const selPinSnap =
                timelineSnapshot && activeMapEntry
                  ? timelineSnapshot.pinStateByKey.get(`${activeMapEntry.id}::${selectedPin.id}`)
                  : undefined;
              return (
              <div
                className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 paper-elevated rounded-xl px-3 py-1.5 text-xs flex items-center gap-2 max-w-[calc(100%-32px)]"
              >
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: selectedPin.color }} />
                <span className="font-semibold shrink-0 whitespace-nowrap">{selectedPin.label}</span>
                {selPinSnap?.latestStateSummary ? (
                  <span
                    className="hidden sm:inline truncate max-w-[210px] px-1.5 py-0.5 rounded text-[10.5px]"
                    style={{ background: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}
                    title={selPinSnap.latestStateSummary}
                  >
                    {selPinSnap.latestStateSummary}
                  </span>
                ) : selectedPin.note?.trim() ? (
                  <span className="hidden sm:inline truncate max-w-[160px]" style={{ color: 'var(--text-muted)' }}>
                    {selectedPin.note.trim()}
                  </span>
                ) : null}
                {subMap && (
                  <button
                    type="button"
                    onClick={() => drillIntoMap(subMap.entry.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer shrink-0 whitespace-nowrap transition hover:opacity-90"
                    style={
                      subMap.hasMap
                        ? { background: 'var(--accent-indigo)', color: '#fff' }
                        : {
                            background: 'var(--bg-subtle)',
                            color: 'var(--text-ink)',
                            border: '1px solid var(--border-ink)',
                          }
                    }
                  >
                    <Layers className="w-3 h-3 shrink-0" />
                    {subMap.hasMap
                      ? tr('进入子地图', 'Enter sub-map')
                      : tr('创建子地图', 'Add sub-map')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditingPinId(selectedPin.id)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer shrink-0 whitespace-nowrap transition hover:opacity-85"
                  style={{ background: 'var(--accent-indigo-soft)', color: 'var(--accent-indigo)' }}
                >
                  <Pencil className="w-3 h-3 shrink-0" />
                  {tr('编辑钉点', 'Edit')}
                </button>
                {selectedPin.targetKind && selectedPin.targetId && (
                  <button
                    type="button"
                    onClick={() =>
                      setInspector({
                        kind: selectedPin.targetKind!,
                        id: selectedPin.targetId!,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer shrink-0 whitespace-nowrap transition hover:bg-[var(--bg-hover)]"
                    style={{ color: 'var(--text-ink)', border: '1px solid var(--border-ink)' }}
                  >
                    <ExternalLink className="w-3 h-3 shrink-0" />
                    {tr('打开档案', 'Open')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedPinId(null)}
                  className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                  style={{ color: 'var(--text-faint)' }}
                  aria-label={tr('关闭', 'Close')}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              );
            })()}

            {!activeMapEntry || !activeMapEntry.mapImage ? (
              <div className="text-center space-y-3 p-10 paper-surface rounded-2xl max-w-md">
                <MapIcon className="w-10 h-10 mx-auto opacity-30" style={{ color: 'var(--accent-indigo)' }} />
                <h3 className="font-serif-editorial font-semibold text-base">
                  {activeMapEntry
                    ? tr(`「${activeMapEntry.title}」还没有上传地图`, `"${activeMapEntry.title}" has no map yet`)
                    : tr('请先新建设定词条', 'Create a world entry first')}
                </h3>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {tr(
                    '上传任意世界地图、城市平面图或势力分布图，即可通过「添加钉点」把情节和地点设定关联到真实空间坐标。',
                    'Upload any world map, city plan, or faction chart to place interactive pins linked directly to plots, characters, and locations.'
                  )}
                </p>
                {activeMapEntry && (
                  <button
                    type="button"
                    onClick={() => mapUploadRef.current?.click()}
                    className="px-4 py-2 rounded-xl text-xs font-medium text-white cursor-pointer"
                    style={{ background: 'var(--accent-indigo)' }}
                  >
                    {tr('上传本地地图图片', 'Upload map image')}
                  </button>
                )}
              </div>
            ) : (
              <div
                ref={mapContainerRef}
                onClick={handleMapClick}
                onPointerMove={handlePinPointerMove}
                onPointerUp={commitPinDrag}
                onPointerCancel={commitPinDrag}
                className={`relative inline-block max-w-full max-h-full rounded-2xl overflow-hidden shadow-xl border touch-none ${
                  isPlacingPin ? 'cursor-crosshair' : 'cursor-default'
                }`}
                style={{
                  borderColor: isPlacingPin ? 'var(--accent-amber)' : 'var(--border-ink)',
                }}
              >
                <img
                  src={resolveAssetUrl(activeMapEntry.mapImage)}
                  alt={activeMapEntry.title}
                  draggable={false}
                  className="block max-w-[920px] max-h-[72vh] object-contain"
                />
                {activePins.map((pin) => {
                  const isSel = selectedPinId === pin.id;
                  const livePos = draggingPin?.id === pin.id ? draggingPin : pin;
                  const subMap = getPinSubMapTarget(pin);
                  const pinSnap =
                    timelineSnapshot && activeMapEntry
                      ? timelineSnapshot.pinStateByKey.get(`${activeMapEntry.id}::${pin.id}`)
                      : undefined;
                  const isSlicedMap = Boolean(timelineSnapshot && !timelineSnapshot.isLatest);
                  const isUpcoming = isSlicedMap && pinSnap?.status === 'upcoming';
                  const isTriggeredNow = isSlicedMap && pinSnap?.status === 'triggered-now';
                  const isBroken = pinSnap?.status === 'broken';
                  return (
                    <div
                      key={pin.id}
                      onPointerDown={(e) => {
                        if (e.pointerType === 'mouse' && e.button !== 0) return;
                        e.stopPropagation();
                        setSelectedPinId(pin.id);
                        setDraggingPin({ id: pin.id, x: pin.x, y: pin.y, moved: false });
                        try {
                          mapContainerRef.current?.setPointerCapture(e.pointerId);
                        } catch {
                          // ignore
                        }
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedPinId(pin.id);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        if (subMap?.hasMap) {
                          drillIntoMap(subMap.entry.id);
                        } else if (pin.targetKind && pin.targetId) {
                          setInspector({ kind: pin.targetKind, id: pin.targetId });
                        } else {
                          setEditingPinId(pin.id);
                        }
                      }}
                      className="absolute -translate-x-1/2 -translate-y-full cursor-grab active:cursor-grabbing group touch-none transition-opacity"
                      style={{
                        left: `${livePos.x}%`,
                        top: `${livePos.y}%`,
                        opacity: isUpcoming && !isSel ? 0.35 : 1,
                        zIndex: isSel ? 20 : isTriggeredNow ? 15 : 10,
                      }}
                      title={`${pin.label}${
                        isUpcoming ? tr('（尚未发生于当前进度）', ' (upcoming)') : ''
                      }${
                        pinSnap?.latestStateSummary
                          ? tr(` · ${pinSnap.latestStateSummary}`, ` · ${pinSnap.latestStateSummary}`)
                          : pin.note
                            ? tr(`：${pin.note}`, `: ${pin.note}`)
                            : ''
                      }${
                        subMap?.hasMap
                          ? tr('（双击进入子地图）', ' (double-click to open sub-map)')
                          : pin.targetId
                            ? tr('（双击跳转关联档案）', ' (double-click to open linked entry)')
                            : ''
                      }`}
                    >
                      <div
                        className="px-2 py-0.5 rounded-full text-[11px] font-semibold text-white whitespace-nowrap shadow-md flex items-center gap-1 transition-transform"
                        style={{
                          background: pin.color,
                          transform: isSel ? 'scale(1.12)' : isTriggeredNow ? 'scale(1.06)' : 'scale(1)',
                          outline: isSel
                            ? '2px solid #fff'
                            : isTriggeredNow
                              ? '2.5px solid var(--accent-amber)'
                              : 'none',
                          outlineOffset: isTriggeredNow && !isSel ? '2px' : undefined,
                        }}
                      >
                        <MapPinIcon className="w-3 h-3 shrink-0" />
                        <span>{pin.label}</span>
                        {isBroken && <AlertCircle className="w-3 h-3 shrink-0 text-white" />}
                        {subMap?.hasMap && (
                          <Layers className="w-3 h-3 shrink-0 opacity-90 ml-0.5" />
                        )}
                      </div>
                      <div
                        className="w-2 h-2 rotate-45 mx-auto -mt-1"
                        style={{ background: pin.color }}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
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
                                  setActiveMapEntryId(entry.id);
                                  switchSubMode('map');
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
                                    setActiveMapEntryId(entry.id);
                                    switchSubMode('map');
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
      )}

      {/* Map Pin Editor Modal */}
      {editingPin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-[1px]"
          onClick={() => setEditingPinId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={tr('编辑钉点', 'Edit pin')}
            onClick={(e) => e.stopPropagation()}
            className="paper-elevated rounded-2xl w-full max-w-md border"
            style={{ borderColor: 'var(--border-strong)' }}
          >
            <div
              className="px-4 py-3 border-b rounded-t-2xl flex items-center justify-between gap-2"
              style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <MapPinIcon className="w-4 h-4 shrink-0" style={{ color: editingPin.color }} />
                <span className="font-semibold text-sm">{tr('编辑钉点', 'Edit pin')}</span>
                <span
                  className="text-[11px] font-mono-code px-1.5 py-0.5 rounded"
                  style={{ background: 'var(--bg-subtle)', color: 'var(--text-faint)' }}
                >
                  {Math.round(editingPin.x)}%, {Math.round(editingPin.y)}%
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEditingPinId(null)}
                className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
                aria-label={tr('关闭', 'Close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium block mb-1" style={{ color: 'var(--text-muted)' }}>
                  {tr('地标名称', 'Landmark name')}
                </label>
                <input
                  autoFocus
                  value={editingPin.label}
                  onChange={(e) => updatePin(editingPin.id, { label: e.target.value })}
                  placeholder={tr('输入地标名称…', 'Landmark name…')}
                  className="w-full px-3 py-2 rounded-lg outline-none font-medium"
                  style={{
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-input)',
                    color: 'var(--text-ink)',
                  }}
                />
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  {tr('钉点颜色：', 'Color:')}
                </span>
                {PIN_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => updatePin(editingPin.id, { color: c })}
                    className="w-5 h-5 rounded-full cursor-pointer transition-transform hover:scale-110"
                    style={{
                      background: c,
                      outline: editingPin.color === c ? '2px solid var(--text-ink)' : 'none',
                      outlineOffset: '2px',
                    }}
                  />
                ))}
              </div>

              <div>
                <label className="text-[11px] font-medium block mb-1" style={{ color: 'var(--text-muted)' }}>
                  {tr('备注', 'Notes')}
                </label>
                <AutoResizeTextarea
                  minRows={3}
                  value={editingPin.note ?? ''}
                  onChange={(e) => updatePin(editingPin.id, { note: e.target.value })}
                  placeholder={tr(
                    '备注（如：这里发生过什么、地形特点…）',
                    'Notes (e.g. key events, terrain details…)'
                  )}
                  className="w-full px-3 py-2 rounded-lg outline-none leading-relaxed"
                  style={{
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-input)',
                    color: 'var(--text-ink)',
                  }}
                />
              </div>

              <div>
                <label className="text-[11px] font-medium block mb-1" style={{ color: 'var(--text-muted)' }}>
                  {tr('关联情节 / 词条 / 角色（双击钉点直达）', 'Link to plot / entry / character')}
                </label>
                <EditorialSelect
                  value={editingPin.targetId ? `${editingPin.targetKind}:${editingPin.targetId}` : ''}
                  onChange={(val) => {
                    if (!val) {
                      updatePin(editingPin.id, { targetKind: undefined, targetId: undefined });
                    } else {
                      const [k, id] = val.split(':');
                      updatePin(editingPin.id, {
                        targetKind: k as 'plot' | 'world' | 'character',
                        targetId: id,
                      });
                    }
                  }}
                  options={[{ value: '', label: tr('不关联', 'Not linked'), muted: true }]}
                  groups={[
                    ...(data.plotCards.length > 0
                      ? ([
                          {
                            label: tr('情节', 'Plots'),
                            options: data.plotCards.map((p) => ({
                              value: `plot:${p.id}`,
                              label: p.title,
                              badge: tr('情节', 'Plot'),
                            })),
                          },
                        ] satisfies EditorialSelectGroup[])
                      : []),
                    ...(data.worldEntries.length > 0
                      ? ([
                          {
                            label: tr('世界观设定', 'Worldbuilding'),
                            options: data.worldEntries.map((w) => ({
                              value: `world:${w.id}`,
                              label: w.title,
                              badge: tr('设定', 'World'),
                              meta: w.mapImage ? tr('含子图', 'Map') : undefined,
                            })),
                          },
                        ] satisfies EditorialSelectGroup[])
                      : []),
                    ...(data.characters.length > 0
                      ? ([
                          {
                            label: tr('角色', 'Characters'),
                            options: data.characters.map((c) => ({
                              value: `character:${c.id}`,
                              label: c.name,
                              badge: tr('角色', 'Char'),
                            })),
                          },
                        ] satisfies EditorialSelectGroup[])
                      : []),
                  ]}
                  searchable={
                    data.plotCards.length + data.worldEntries.length + data.characters.length > 8
                  }
                  searchPlaceholder={tr('搜索情节、词条或角色…', 'Search plots, entries, characters…')}
                  emptyText={tr('无匹配项', 'No matches')}
                  menuPlacement="auto"
                  ariaLabel={tr('关联情节 / 词条 / 角色', 'Link to plot / entry / character')}
                  triggerStyle={{
                    background: 'var(--bg-input)',
                    borderColor: 'var(--border-input)',
                  }}
                />
              </div>

              {editingPin.targetKind && editingPin.targetId && (() => {
                const subMap = getPinSubMapTarget(editingPin);
                return (
                  <div className="flex items-center gap-2">
                    {subMap && (
                      <button
                        type="button"
                        onClick={() => drillIntoMap(subMap.entry.id)}
                        className="flex-1 py-1.5 rounded-lg text-[11.5px] font-medium flex items-center justify-center gap-1 cursor-pointer transition hover:opacity-90"
                        style={
                          subMap.hasMap
                            ? { background: 'var(--accent-indigo)', color: '#fff' }
                            : {
                                background: 'var(--bg-subtle)',
                                color: 'var(--text-ink)',
                                border: '1px solid var(--border-ink)',
                              }
                        }
                      >
                        <Layers className="w-3 h-3 shrink-0" />
                        {subMap.hasMap
                          ? tr('进入子地图', 'Enter sub-map')
                          : tr('挂载子地图', 'Attach sub-map')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const kind = editingPin.targetKind!;
                        const id = editingPin.targetId!;
                        setEditingPinId(null);
                        setInspector({ kind, id });
                      }}
                      className="flex-1 py-1.5 rounded-lg text-[11.5px] font-medium flex items-center justify-center gap-1 cursor-pointer transition hover:opacity-85"
                      style={{ background: 'var(--accent-indigo-soft)', color: 'var(--accent-indigo)' }}
                    >
                      {tr('打开关联档案', 'Open linked entry')} <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                );
              })()}
            </div>

            <div
              className="px-4 py-3 border-t rounded-b-2xl flex items-center justify-between gap-2"
              style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
            >
              <button
                type="button"
                onClick={() => deletePin(editingPin.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition hover:bg-[var(--accent-vermilion-soft)]"
                style={{ color: 'var(--accent-vermilion)' }}
              >
                <Trash2 className="w-3.5 h-3.5" />
                {tr('删除钉点', 'Delete pin')}
              </button>

              <button
                type="button"
                onClick={() => setEditingPinId(null)}
                className="px-4 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer transition hover:opacity-90"
                style={{ background: 'var(--accent-indigo)' }}
              >
                {tr('完成', 'Done')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
