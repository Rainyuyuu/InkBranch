import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  Image as ImageIcon,
  LayoutGrid,
  Map as MapIcon,
  MapPin as MapPinIcon,
  Plus,
  Search,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import { getEntityPresenceByAct } from '../lib/storyAnalytics';
import { useNovel } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import type { MapPin, PlotCard } from '../types/novel';
import { AutoResizeTextarea } from './AutoResizeTextarea';
import { MentionRichText } from './MentionField';

const CAT_COLORS = ['#2B4C7E', '#B84333', '#436E5A', '#A87124', '#735D78', '#2E6F7E'];
const PIN_COLORS = ['#B84333', '#2B4C7E', '#436E5A', '#A87124', '#735D78'];
const MAX_VISIBLE_LINKED_PLOTS = 6;
const EMPTY_PLOTS: PlotCard[] = [];

export const WorldView: React.FC = () => {
  const { tr } = useI18n();
  const {
    repo,
    inspector,
    setInspector,
    addWorldEntry,
    updateWorldEntry,
    uploadAsset,
    resolveAssetUrl,
  } = useNovel();

  const [subMode, setSubMode] = useState<'cards' | 'map'>('cards');
  const [mobileMapPane, setMobileMapPane] = useState<'canvas' | 'pins'>('canvas');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [activeMapEntryId, setActiveMapEntryId] = useState<string | null>(null);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [expandedLinkedIds, setExpandedLinkedIds] = useState<Set<string>>(() => new Set());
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

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.worldEntries.filter((w) => {
      if (catFilter !== 'all' && w.category.trim() !== catFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          w.title.toLowerCase().includes(q) ||
          w.category.toLowerCase().includes(q) ||
          w.summary.toLowerCase().includes(q) ||
          w.details.toLowerCase().includes(q) ||
          w.tags.some((t) => t.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [data, catFilter, search]);

  if (!data) return null;

  const mapEntries = data.worldEntries.filter((w) => Boolean(w.mapImage));
  const activeMapEntry =
    data.worldEntries.find((w) => w.id === activeMapEntryId) ??
    mapEntries[0] ??
    data.worldEntries[0] ??
    null;

  const activePins = activeMapEntry?.mapPins ?? [];
  const selectedPin = activePins.find((p) => p.id === selectedPinId) ?? null;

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
  };

  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressNextMapClickRef.current) {
      suppressNextMapClickRef.current = false;
      return;
    }
    if (!activeMapEntry || !activeMapEntry.mapImage || draggingPin) return;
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
          <div
            className="flex rounded-xl p-0.5 text-xs"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
          >
            <button
              type="button"
              onClick={() => setSubMode('cards')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium cursor-pointer transition"
              style={{
                background: subMode === 'cards' ? 'var(--bg-elevated)' : 'transparent',
                color: subMode === 'cards' ? 'var(--text-ink)' : 'var(--text-muted)',
                boxShadow: subMode === 'cards' ? 'var(--shadow-card)' : 'none',
              }}
            >
              <LayoutGrid
                className="w-3.5 h-3.5"
                style={{ color: subMode === 'cards' ? 'var(--accent-indigo)' : 'var(--text-faint)' }}
              />
              {tr('设定百科', 'Codex')}
            </button>
            <button
              type="button"
              onClick={() => setSubMode('map')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium cursor-pointer transition"
              style={{
                background: subMode === 'map' ? 'var(--bg-elevated)' : 'transparent',
                color: subMode === 'map' ? 'var(--text-ink)' : 'var(--text-muted)',
                boxShadow: subMode === 'map' ? 'var(--shadow-card)' : 'none',
              }}
            >
              <MapIcon
                className="w-3.5 h-3.5"
                style={{ color: subMode === 'map' ? 'var(--accent-indigo)' : 'var(--text-faint)' }}
              />
              {tr(`交互地图 (${mapEntries.length})`, `Maps (${mapEntries.length})`)}
            </button>
          </div>
          <span className="text-xs hidden lg:inline truncate" style={{ color: 'var(--text-faint)' }}>
            {tr(
              '完全自定义分类与属性 · 跨卷出场热力分布 · 支持地图自由钉点',
              'Custom categories & attributes · Presence heatmap · Interactive map pins'
            )}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {subMode === 'cards' && (
            <div
              className="flex items-center gap-2 px-2.5 py-1 rounded-lg w-48"
              style={{ background: 'var(--bg-subtle)' }}
            >
              <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr('检索设定词条…', 'Search world entries…')}
                className="w-full bg-transparent text-xs outline-none border-0 shadow-none"
                style={{ color: 'var(--text-ink)' }}
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => addWorldEntry({ category: catFilter === 'all' ? '' : catFilter })}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer shadow-xs"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            {tr('新建设定', 'New entry')}
          </button>
        </div>
      </header>

      {/* INTERACTIVE MAP MODE */}
      {subMode === 'map' ? (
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
            <div className="p-3.5 border-b space-y-2.5" style={{ borderColor: 'var(--border-ink)' }}>
              <label className="text-[11px] font-semibold block" style={{ color: 'var(--text-muted)' }}>
                {tr('选择要挂载地图的词条', 'Select entry for map')}
              </label>
              <select
                value={activeMapEntry?.id ?? ''}
                onChange={(e) => {
                  setActiveMapEntryId(e.target.value);
                  setSelectedPinId(null);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
                style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
              >
                {data.worldEntries.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.title}{' '}
                    {w.mapImage
                      ? tr(`（${(w.mapPins ?? []).length} 钉点）`, `(${(w.mapPins ?? []).length} pins)`)
                      : tr('（未传图）', '(no map)')}
                  </option>
                ))}
              </select>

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
              <button
                type="button"
                disabled={!activeMapEntry}
                onClick={() => mapUploadRef.current?.click()}
                className="w-full py-2 rounded-xl text-xs font-medium text-white flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                style={{ background: 'var(--accent-indigo)' }}
              >
                <Upload className="w-3.5 h-3.5" />
                {activeMapEntry?.mapImage
                  ? tr('更换当前词条地图底图', 'Replace map image')
                  : tr('上传本地地图图片', 'Upload map image')}
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
              {selectedPin ? (
                <div
                  className="p-3 rounded-xl border space-y-2.5"
                  style={{ background: 'var(--bg-canvas)', borderColor: 'var(--accent-indigo)' }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="font-semibold flex items-center gap-1"
                      style={{ color: 'var(--accent-indigo)' }}
                    >
                      <MapPinIcon className="w-3.5 h-3.5" /> {tr('编辑钉点', 'Edit pin')}
                    </span>
                    <button
                      type="button"
                      onClick={() => deletePin(selectedPin.id)}
                      className="p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
                      title={tr('删除钉点', 'Delete pin')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    value={selectedPin.label}
                    onChange={(e) => updatePin(selectedPin.id, { label: e.target.value })}
                    placeholder={tr('地标名称', 'Landmark name')}
                    className="w-full px-2.5 py-1.5 rounded-lg outline-none font-medium"
                    style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
                  />
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                      {tr('颜色：', 'Color:')}
                    </span>
                    {PIN_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => updatePin(selectedPin.id, { color: c })}
                        className="w-5 h-5 rounded-full cursor-pointer"
                        style={{
                          background: c,
                          outline: selectedPin.color === c ? '2px solid var(--text-ink)' : 'none',
                          outlineOffset: '2px',
                        }}
                      />
                    ))}
                  </div>
                  <AutoResizeTextarea
                    minRows={2}
                    value={selectedPin.note ?? ''}
                    onChange={(e) => updatePin(selectedPin.id, { note: e.target.value })}
                    placeholder={tr(
                      '备注（如：这里发生过什么、地形特点…）',
                      'Notes (e.g. key events, terrain details…)'
                    )}
                    className="w-full px-2.5 py-1.5 rounded-lg outline-none leading-relaxed"
                    style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
                  />
                  <div>
                    <label className="text-[11px] block mb-1" style={{ color: 'var(--text-muted)' }}>
                      {tr('关联场景 / 词条 / 角色（点击直达）', 'Link to scene / entry / character')}
                    </label>
                    <select
                      value={selectedPin.targetId ? `${selectedPin.targetKind}:${selectedPin.targetId}` : ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (!val) {
                          updatePin(selectedPin.id, { targetKind: undefined, targetId: undefined });
                        } else {
                          const [k, id] = val.split(':');
                          updatePin(selectedPin.id, {
                            targetKind: k as 'plot' | 'world' | 'character',
                            targetId: id,
                          });
                        }
                      }}
                      className="w-full px-2 py-1.5 rounded-lg outline-none"
                      style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
                    >
                      <option value="">{tr('不关联', 'Not linked')}</option>
                      <optgroup label={tr('场景', 'Scenes')}>
                        {data.plotCards.map((p) => (
                          <option key={p.id} value={`plot:${p.id}`}>
                            {tr('[场景]', '[Scene]')} {p.title}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label={tr('世界观设定', 'Worldbuilding')}>
                        {data.worldEntries.map((w) => (
                          <option key={w.id} value={`world:${w.id}`}>
                            {tr('[设定]', '[World]')} {w.title}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label={tr('角色', 'Characters')}>
                        {data.characters.map((c) => (
                          <option key={c.id} value={`character:${c.id}`}>
                            {tr('[角色]', '[Character]')} {c.name}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>

                  {selectedPin.targetKind && selectedPin.targetId && (
                    <button
                      type="button"
                      onClick={() =>
                        setInspector({
                          kind: selectedPin.targetKind!,
                          id: selectedPin.targetId!,
                        })
                      }
                      className="w-full py-1.5 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                      style={{ background: 'var(--accent-indigo-soft)', color: 'var(--accent-indigo)' }}
                    >
                      {tr('打开关联档案', 'Open linked entry')} <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ) : (
                <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {tr(
                    '点击右侧地图任意位置即可放置新钉点；拖动钉点可微调位置；点击钉点可在左侧编辑名称、备注和关联场景/设定。',
                    'Click anywhere on the map to place a pin. Drag pins to reposition, or click a pin to edit its label, notes, and linked entry.'
                  )}
                </p>
              )}

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold" style={{ color: 'var(--text-faint)' }}>
                  {tr(`当前地图钉点列表 (${activePins.length})`, `Map pins (${activePins.length})`)}
                </div>
                {activePins.map((pin) => (
                  <button
                    key={pin.id}
                    type="button"
                    onClick={() => setSelectedPinId(pin.id)}
                    className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left cursor-pointer transition hover:bg-[var(--bg-hover)]"
                    style={{
                      background: selectedPinId === pin.id ? 'var(--accent-indigo-soft)' : 'var(--bg-canvas)',
                      border: '1px solid var(--border-ink)',
                    }}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: pin.color }} />
                      <span className="font-medium truncate">{pin.label}</span>
                    </span>
                    <span className="font-mono-code text-[10px]" style={{ color: 'var(--text-faint)' }}>
                      {Math.round(pin.x)}%,{Math.round(pin.y)}%
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </aside>

          {/* Right Map Viewport */}
          <div
            className={`${
              mobileMapPane === 'canvas' ? 'flex' : 'hidden md:flex'
            } flex-1 overflow-auto p-4 sm:p-6 items-center justify-center canvas-dot-grid select-none min-w-0`}
          >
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
                    '上传任意世界地图、城市平面图或势力分布图，即可直接在图上点击添加钉点，把场景卡和地点设定关联到真实空间坐标。',
                    'Upload any world map, city plan, or faction chart to place interactive pins linked directly to scenes, characters, and locations.'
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
                className="relative inline-block max-w-full max-h-full rounded-2xl overflow-hidden shadow-xl border cursor-crosshair touch-none"
                style={{ borderColor: 'var(--border-ink)' }}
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
                        if (pin.targetKind && pin.targetId) {
                          setInspector({ kind: pin.targetKind, id: pin.targetId });
                        }
                      }}
                      className="absolute -translate-x-1/2 -translate-y-full cursor-grab active:cursor-grabbing group touch-none"
                      style={{ left: `${livePos.x}%`, top: `${livePos.y}%` }}
                      title={`${pin.label}${pin.note ? tr(`：${pin.note}`, `: ${pin.note}`) : ''}${
                        pin.targetId ? tr('（双击跳转关联档案）', ' (double-click to open linked entry)') : ''
                      }`}
                    >
                      <div
                        className="px-2 py-0.5 rounded-full text-[11px] font-semibold text-white whitespace-nowrap shadow-md flex items-center gap-1 transition-transform"
                        style={{
                          background: pin.color,
                          transform: isSel ? 'scale(1.12)' : 'scale(1)',
                          outline: isSel ? '2px solid #fff' : 'none',
                        }}
                      >
                        <MapPinIcon className="w-3 h-3 shrink-0" />
                        {pin.label}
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
        <>
          {/* Dynamic custom category tabs */}
          {categories.length > 0 && (
            <div
              className="px-6 py-2.5 border-b flex items-center gap-2 overflow-x-auto"
              style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-canvas)' }}
            >
              <button
                type="button"
                onClick={() => setCatFilter('all')}
                className="px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition shrink-0"
                style={{
                  background: catFilter === 'all' ? 'var(--accent-indigo)' : 'var(--bg-surface)',
                  color: catFilter === 'all' ? '#fff' : 'var(--text-muted)',
                  border: '1px solid var(--border-ink)',
                }}
              >
                {tr(`全部词条 (${data.worldEntries.length})`, `All entries (${data.worldEntries.length})`)}
              </button>
              {categories.map((cat) => {
                const color = catColorMap.get(cat) ?? '#2B4C7E';
                const count = categoryCountMap.get(cat) ?? 0;
                const active = catFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCatFilter(cat)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition shrink-0"
                    style={{
                      background: active ? color : 'var(--bg-surface)',
                      color: active ? '#fff' : 'var(--text-muted)',
                      border: '1px solid var(--border-ink)',
                    }}
                  >
                    <Tag className="w-3 h-3" />
                    {cat} ({count})
                  </button>
                );
              })}
            </div>
          )}

          {/* Entries Grid */}
          <div className="flex-1 overflow-y-auto p-6">
            {filtered.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-center">
                <BookOpen className="w-10 h-10 mb-3 opacity-30" />
                <p className="text-sm font-medium">
                  {tr('暂无匹配的设定词条', 'No matching world entries')}
                </p>
                <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                  {tr(
                    '点击右上角「新建设定」自由创建分类与内容',
                    'Click "New entry" in the top right to create custom categories and lore'
                  )}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filtered.map((entry) => {
                  const catName = entry.category.trim();
                  const color = catColorMap.get(catName) ?? '#2B4C7E';
                  const linkedPlots = worldLinkedPlotsMap.get(entry.id) ?? EMPTY_PLOTS;
                  const isLinkedExpanded = expandedLinkedIds.has(entry.id);
                  const visibleLinkedPlots =
                    isLinkedExpanded || linkedPlots.length <= MAX_VISIBLE_LINKED_PLOTS
                      ? linkedPlots
                      : linkedPlots.slice(0, MAX_VISIBLE_LINKED_PLOTS);
                  const hiddenLinkedCount = linkedPlots.length - visibleLinkedPlots.length;
                  const presence = getEntityPresenceByAct('world', entry.id, data);
                  const maxActCount = Math.max(1, ...presence.perAct.map((x) => x.count));
                  const isSelected = inspector?.kind === 'world' && inspector.id === entry.id;
                  const coverUrl = resolveAssetUrl(entry.mapImage || entry.images?.[0]);

                  return (
                    <div
                      key={entry.id}
                      onClick={() => setInspector({ kind: 'world', id: entry.id })}
                      className="paper-surface rounded-xl p-4 cursor-pointer transition flex flex-col gap-2.5"
                      style={{
                        border: isSelected ? `1.5px solid ${color}` : '1px solid var(--border-ink)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        {catName ? (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium text-white"
                            style={{ background: color }}
                          >
                            <Tag className="w-2.5 h-2.5" />
                            {catName}
                          </span>
                        ) : (
                          <span className="text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
                            {tr('未分类', 'Uncategorized')}
                          </span>
                        )}
                        <div className="flex items-center gap-2">
                          {entry.mapImage && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveMapEntryId(entry.id);
                                setSubMode('map');
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium cursor-pointer"
                              style={{ background: 'var(--accent-indigo-soft)', color: 'var(--accent-indigo)' }}
                            >
                              <MapIcon className="w-3 h-3" />{' '}
                              {tr(`地图 (${(entry.mapPins ?? []).length})`, `Map (${(entry.mapPins ?? []).length})`)}
                            </button>
                          )}
                          {(entry.images?.length ?? 0) > 0 && !entry.mapImage && (
                            <span
                              className="inline-flex items-center gap-0.5 text-[10.5px]"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              <ImageIcon className="w-3 h-3" /> {entry.images?.length}
                            </span>
                          )}
                          <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                            {tr(`引用 ${linkedPlots.length} 场`, `${linkedPlots.length} scenes`)}
                          </span>
                        </div>
                      </div>

                      {coverUrl && (
                        <div className="rounded-lg overflow-hidden border h-28" style={{ borderColor: 'var(--border-ink)' }}>
                          <img
                            src={coverUrl}
                            alt={entry.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}

                      <h3 className="font-serif-editorial text-base font-semibold">{entry.title}</h3>

                      {entry.summary && (
                        <div className="text-xs font-medium leading-relaxed" style={{ color: 'var(--text-ink)' }}>
                          <MentionRichText text={entry.summary} />
                        </div>
                      )}

                      {entry.details && (
                        <div
                          className="text-xs line-clamp-3 leading-relaxed"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <MentionRichText text={entry.details} />
                        </div>
                      )}

                      {/* Cross-Act Presence Heatmap */}
                      {presence.perAct.length > 0 && (
                        <div className="space-y-1 pt-1">
                          <div className="flex items-center justify-between text-[10px]" style={{ color: 'var(--text-faint)' }}>
                            <span>{tr('跨卷出场分布', 'Presence across acts')}</span>
                            {presence.isMissingLong && (
                              <span style={{ color: 'var(--accent-ochre)' }}>
                                {tr(
                                  `连续 ${presence.trailingGapActs} 卷未提及`,
                                  `Absent for ${presence.trailingGapActs} acts`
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
                                  opacity: a.count > 0 ? 0.35 + (a.count / maxActCount) * 0.65 : 1,
                                }}
                                title={tr(`${a.actName}：引用 ${a.count} 场`, `${a.actName}: ${a.count} scenes`)}
                              />
                            ))}
                          </div>
                        </div>
                      )}

                      {entry.attributes.length > 0 && (
                        <div
                          className="rounded-lg p-2.5 space-y-1 text-[11.5px]"
                          style={{ background: 'var(--bg-canvas)' }}
                        >
                          {entry.attributes.slice(0, 3).map((attr, idx) => (
                            <div key={idx} className="flex items-start gap-2">
                              <span className="font-semibold shrink-0" style={{ color: 'var(--text-muted)' }}>
                                {attr.key}
                                {tr('：', ':')}
                              </span>
                              <span className="truncate">{attr.value}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {linkedPlots.length > 0 && (
                        <div className="mt-auto pt-2 border-t flex flex-wrap gap-1.5" style={{ borderColor: 'var(--border-ink)' }}>
                          {visibleLinkedPlots.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setInspector({ kind: 'plot', id: p.id });
                              }}
                              className="px-2 py-0.5 rounded text-[10.5px] hover:underline cursor-pointer"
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
                              onClick={(e) => {
                                e.stopPropagation();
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
                                `点击展开其余 ${hiddenLinkedCount} 个关联场景`,
                                `Click to expand ${hiddenLinkedCount} more linked scenes`
                              )}
                            >
                              {tr(`+${hiddenLinkedCount} 场`, `+${hiddenLinkedCount} scenes`)}
                            </button>
                          )}
                          {isLinkedExpanded && linkedPlots.length > MAX_VISIBLE_LINKED_PLOTS && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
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
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
