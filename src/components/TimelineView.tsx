import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookMarked,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  EyeOff,
  Filter,
  Flag,
  GitFork,
  GripVertical,
  Inbox,
  Minimize2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { isSceneUnassigned } from '../lib/storyAnalytics';
import { useNovel } from '../store/NovelContext';
import { useSettings } from '../store/SettingsContext';
import type { PlotCard, PlotStatus } from '../types/novel';
import { useContextMenu, useSceneContextMenu } from './ContextMenu';
import { MentionRichText } from './MentionField';

type DensityMode = 'full' | 'compact' | 'line';

const STATUS_BADGE: Record<PlotCard['status'], { label: string; cls: string }> = {
  idea: { label: '待构思', cls: 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]' },
  draft: { label: '细纲', cls: 'bg-[var(--accent-indigo-soft)] text-[var(--accent-indigo)]' },
  locked: { label: '已写完', cls: 'bg-[var(--accent-sage-soft)] text-[var(--accent-sage)]' },
  cut: { label: '弃稿', cls: 'bg-[var(--bg-subtle)] text-[var(--text-faint)] line-through' },
};

interface TimelineViewProps {
  embedded?: boolean;
  showUnassignedPool?: boolean;
  onCloseUnassignedPool?: () => void;
}

export const TimelineView: React.FC<TimelineViewProps> = ({
  embedded = false,
  showUnassignedPool = false,
  onCloseUnassignedPool,
}) => {
  const {
    repo,
    inspector,
    setInspector,
    updateAxisLabels,
    addAct,
    updateAct,
    moveAct,
    deleteAct,
    addTrack,
    updateTrack,
    moveTrack,
    deleteTrack,
    addPlotCard,
    updatePlotCard,
    openWhatIfModal,
  } = useNovel();

  const { settings } = useSettings();
  const { openContextMenu } = useContextMenu();
  const openSceneMenu = useSceneContextMenu();
  const [density, setDensity] = useState<DensityMode>(settings.defaultTimelineDensity);
  useEffect(() => {
    setDensity(settings.defaultTimelineDensity);
  }, [settings.defaultTimelineDensity]);
  const [hideLocked, setHideLocked] = useState(false);
  const [collapsedCols, setCollapsedCols] = useState<Set<string>>(new Set());
  const [collapsedRows, setCollapsedRows] = useState<Set<string>>(new Set());

  const [dragCardId, setDragCardId] = useState<string | null>(null);
  const [dragOverCell, setDragOverCell] = useState<string | null>(null);
  const [editingAxes, setEditingAxes] = useState(false);
  const [editingActId, setEditingActId] = useState<string | null>(null);
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterCharId, setFilterCharId] = useState<string>('all');
  const [filterWorldId, setFilterWorldId] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | PlotStatus>('all');
  const [filterTag, setFilterTag] = useState<string>('all');
  const [filterChapState, setFilterChapState] = useState<'all' | 'assigned' | 'unassigned'>('all');
  const [filterForeOnly, setFilterForeOnly] = useState(false);

  const data = repo?.data;
  const colLabel = data?.axisLabels?.columnLabel || '卷 / 篇章';
  const rowLabel = data?.axisLabels?.rowLabel || '线索 / 视角';

  const sortedActs = useMemo(() => (data ? [...data.acts].sort((a, b) => a.order - b.order) : []), [data]);
  const sortedTracks = useMemo(() => (data ? [...data.tracks].sort((a, b) => a.order - b.order) : []), [data]);

  const charMap = useMemo(
    () => new Map((data?.characters ?? []).map((c) => [c.id, c])),
    [data?.characters]
  );
  const worldMap = useMemo(
    () => new Map((data?.worldEntries ?? []).map((w) => [w.id, w])),
    [data?.worldEntries]
  );

  // Map sceneId -> assigned chapter title
  const sceneChapterMap = useMemo(() => {
    const map = new Map<string, string>();
    const chapters = [...(data?.chapters ?? [])].sort((a, b) => a.order - b.order);
    for (const ch of chapters) {
      for (const sid of ch.sceneIds) {
        map.set(sid, ch.title);
      }
    }
    return map;
  }, [data?.chapters]);

  // Map sceneId -> foreshadowing count & open count
  const sceneForeMap = useMemo(() => {
    const map = new Map<string, { total: number; open: number }>();
    for (const t of data?.foreshadowings ?? []) {
      for (const m of t.milestones) {
        const cur = map.get(m.sceneId) ?? { total: 0, open: 0 };
        cur.total += 1;
        if (t.status === 'open') cur.open += 1;
        map.set(m.sceneId, cur);
      }
    }
    return map;
  }, [data?.foreshadowings]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const p of data?.plotCards ?? []) {
      for (const tg of p.tags) {
        if (tg.trim()) set.add(tg.trim());
      }
    }
    return Array.from(set);
  }, [data?.plotCards]);

  const activeFilterCount =
    (filterCharId !== 'all' ? 1 : 0) +
    (filterWorldId !== 'all' ? 1 : 0) +
    (filterStatus !== 'all' ? 1 : 0) +
    (filterTag !== 'all' ? 1 : 0) +
    (filterChapState !== 'all' ? 1 : 0) +
    (filterForeOnly ? 1 : 0);

  const resetFilters = () => {
    setFilterCharId('all');
    setFilterWorldId('all');
    setFilterStatus('all');
    setFilterTag('all');
    setFilterChapState('all');
    setFilterForeOnly(false);
  };

  const unassignedScenes = useMemo(() => {
    if (!data) return [];
    return data.plotCards.filter((c) => isSceneUnassigned(c, data));
  }, [data]);

  if (!data) return null;

  const toggleCol = (id: string) => {
    setCollapsedCols((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleRow = (id: string) => {
    setCollapsedRows((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDropToCell = (actId: string, trackId: string) => {
    if (!dragCardId) return;
    const cellCount = data.plotCards.filter(
      (c) => c.actId === actId && c.trackId === trackId && c.id !== dragCardId
    ).length;
    updatePlotCard(dragCardId, { actId, trackId, order: cellCount });
    setDragCardId(null);
    setDragOverCell(null);
  };

  const colTemplate = sortedActs
    .map((a) => (collapsedCols.has(a.id) ? '56px' : 'minmax(255px, 1fr)'))
    .join(' ');

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Sub-header toolbar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 px-6 ${embedded ? 'py-2' : 'py-3'} border-b`}
        style={{ borderColor: 'var(--border-ink)', background: embedded ? 'var(--bg-canvas)' : 'var(--bg-surface)' }}
      >
        {!embedded ? (
          <div>
            <h2 className="font-serif-editorial text-lg font-semibold tracking-wide">
              场景时间线
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              按场景排布故事（章节在「章节编排」页由场景组合而成）· 支持折叠列/行与极简目录视图
            </p>
          </div>
        ) : (
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            按「{colLabel} × {rowLabel}」排布 · 支持拖拽归位、折叠列/行与极简目录视图
          </div>
        )}

        <div className="flex items-center gap-2 flex-wrap">
          {/* Density switcher */}
          <div
            className="flex rounded-lg p-0.5 text-xs shrink-0"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
            title="切换场景显示密度，解决长篇卡片过长问题"
          >
            {(
              [
                { id: 'line', label: '极简行' },
                { id: 'compact', label: '紧凑' },
                { id: 'full', label: '完整' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                onClick={() => setDensity(m.id)}
                className="px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition whitespace-nowrap"
                style={{
                  background: density === m.id ? 'var(--bg-elevated)' : 'transparent',
                  color: density === m.id ? 'var(--text-ink)' : 'var(--text-muted)',
                  boxShadow: density === m.id ? 'var(--shadow-card)' : 'none',
                }}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button
            onClick={() => setHideLocked((v) => !v)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs cursor-pointer transition whitespace-nowrap shrink-0"
            style={{
              background: hideLocked ? 'var(--accent-sage-soft)' : 'var(--bg-canvas)',
              border: `1px solid ${hideLocked ? 'var(--accent-sage)' : 'var(--border-ink)'}`,
              color: hideLocked ? 'var(--accent-sage)' : 'var(--text-muted)',
            }}
            title="隐藏状态为「已写完」的场景"
          >
            <EyeOff className="w-3.5 h-3.5" />
            {hideLocked ? '已隐藏写完' : '隐藏已写完'}
          </button>

          <button
            onClick={() => setFilterOpen((v) => !v)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs cursor-pointer transition whitespace-nowrap shrink-0"
            style={{
              background: filterOpen || activeFilterCount > 0 ? 'var(--accent-indigo-soft)' : 'var(--bg-canvas)',
              border: `1px solid ${filterOpen || activeFilterCount > 0 ? 'var(--accent-indigo)' : 'var(--border-ink)'}`,
              color: filterOpen || activeFilterCount > 0 ? 'var(--accent-indigo)' : 'var(--text-muted)',
            }}
            title="展开多条件组合筛选"
          >
            <Filter className="w-3.5 h-3.5" />
            多维筛选
            {activeFilterCount > 0 && (
              <span
                className="px-1.5 py-0.2 rounded-full text-[10px] font-bold text-white"
                style={{ background: 'var(--accent-indigo)' }}
              >
                {activeFilterCount}
              </span>
            )}
          </button>

          <button
            onClick={() => addTrack()}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0"
            style={{
              background: 'var(--bg-subtle)',
              color: 'var(--text-ink)',
              border: '1px solid var(--border-ink)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            新增{rowLabel}
          </button>

          <button
            onClick={() => addAct()}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0"
            style={{
              background: 'var(--bg-subtle)',
              color: 'var(--text-ink)',
              border: '1px solid var(--border-ink)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            新增{colLabel}
          </button>

          {!embedded && (
            <button
              onClick={() => addPlotCard()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-white transition cursor-pointer shadow-sm whitespace-nowrap shrink-0"
              style={{ background: 'var(--accent-indigo)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              新建场景
            </button>
          )}
        </div>
      </div>

      {/* Multi-Condition Filter Bar */}
      {(filterOpen || activeFilterCount > 0) && (
        <div
          className="px-6 py-2.5 border-b flex flex-wrap items-center gap-2 text-xs shrink-0"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-canvas)' }}
        >
          <span className="flex items-center gap-1 font-medium mr-1" style={{ color: 'var(--text-muted)' }}>
            <Users className="w-3.5 h-3.5" /> 筛选：
          </span>
          <select
            value={filterCharId}
            onChange={(e) => setFilterCharId(e.target.value)}
            className="px-2 py-1 rounded-lg outline-none cursor-pointer"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
          >
            <option value="all">全部人物</option>
            {data.characters.map((ch) => (
              <option key={ch.id} value={ch.id}>
                人物：{ch.name}
              </option>
            ))}
          </select>

          <select
            value={filterWorldId}
            onChange={(e) => setFilterWorldId(e.target.value)}
            className="px-2 py-1 rounded-lg outline-none cursor-pointer"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
          >
            <option value="all">全部设定</option>
            {data.worldEntries.map((w) => (
              <option key={w.id} value={w.id}>
                设定：{w.title}
              </option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as 'all' | PlotStatus)}
            className="px-2 py-1 rounded-lg outline-none cursor-pointer"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
          >
            <option value="all">全部状态</option>
            <option value="idea">待构思</option>
            <option value="draft">细纲</option>
            <option value="locked">已写完</option>
            <option value="cut">弃稿</option>
          </select>

          {allTags.length > 0 && (
            <select
              value={filterTag}
              onChange={(e) => setFilterTag(e.target.value)}
              className="px-2 py-1 rounded-lg outline-none cursor-pointer"
              style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
            >
              <option value="all">全部标签</option>
              {allTags.map((tg) => (
                <option key={tg} value={tg}>
                  #{tg}
                </option>
              ))}
            </select>
          )}

          <select
            value={filterChapState}
            onChange={(e) => setFilterChapState(e.target.value as 'all' | 'assigned' | 'unassigned')}
            className="px-2 py-1 rounded-lg outline-none cursor-pointer"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
          >
            <option value="all">编章不限</option>
            <option value="assigned">已编入章节</option>
            <option value="unassigned">尚未编章</option>
          </select>

          <button
            onClick={() => setFilterForeOnly((v) => !v)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg cursor-pointer transition"
            style={{
              background: filterForeOnly ? 'var(--accent-vermilion-soft)' : 'var(--bg-surface)',
              border: `1px solid ${filterForeOnly ? 'var(--accent-vermilion)' : 'var(--border-ink)'}`,
              color: filterForeOnly ? 'var(--accent-vermilion)' : 'var(--text-muted)',
            }}
          >
            <Flag className="w-3 h-3" /> 仅看含伏笔
          </button>

          {activeFilterCount > 0 && (
            <button
              onClick={resetFilters}
              className="flex items-center gap-1 px-2 py-1 rounded-lg cursor-pointer ml-auto hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--accent-vermilion)' }}
            >
              <RotateCcw className="w-3 h-3" /> 重置筛选
            </button>
          )}
        </div>
      )}

      {/* Main Customizable 2D Matrix + Optional Unassigned Scene Pool Sidebar */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
      <div className="flex-1 overflow-auto p-5">
        <div
          className="inline-grid min-w-full rounded-xl overflow-hidden paper-surface"
          style={{
            gridTemplateColumns: `210px ${colTemplate}`,
          }}
        >
          {/* Top-left corner: editable custom axis names */}
          <div
            className="p-3.5 border-b border-r flex flex-col justify-center sticky left-0 z-20"
            style={{
              borderColor: 'var(--border-ink)',
              background: 'var(--bg-subtle)',
            }}
          >
            {editingAxes ? (
              <div className="space-y-1.5 text-xs">
                <div>
                  <label className="text-[10px] block mb-0.5" style={{ color: 'var(--text-muted)' }}>
                    横轴维度（如：卷、大副本、年代）
                  </label>
                  <input
                    value={colLabel}
                    onChange={(e) => updateAxisLabels({ columnLabel: e.target.value })}
                    className="w-full px-2 py-1 rounded text-xs outline-none"
                    style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-strong)', color: 'var(--text-ink)' }}
                    autoFocus
                  />
                </div>
                <div>
                  <label className="text-[10px] block mb-0.5" style={{ color: 'var(--text-muted)' }}>
                    纵轴维度（如：POV、地点、伏笔线）
                  </label>
                  <input
                    value={rowLabel}
                    onChange={(e) => updateAxisLabels({ rowLabel: e.target.value })}
                    className="w-full px-2 py-1 rounded text-xs outline-none"
                    style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-strong)', color: 'var(--text-ink)' }}
                  />
                </div>
                <button
                  onClick={() => setEditingAxes(false)}
                  className="w-full py-1 rounded text-xs font-medium text-white cursor-pointer flex items-center justify-center gap-1"
                  style={{ background: 'var(--accent-indigo)' }}
                >
                  <Check className="w-3.5 h-3.5" />
                  完成维度命名
                </button>
              </div>
            ) : (
              <div className="group cursor-pointer" onClick={() => setEditingAxes(true)} title="点击自定义横轴与纵轴维度名称">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold truncate">
                    {rowLabel} × {colLabel}
                  </span>
                  <Pencil
                    className="w-3.5 h-3.5 shrink-0 opacity-50 group-hover:opacity-100 transition"
                    style={{ color: 'var(--accent-indigo)' }}
                  />
                </div>
                <span className="text-[10.5px] mt-1 block" style={{ color: 'var(--text-muted)' }}>
                  点击自定义横纵轴名称
                </span>
                <span className="text-[10.5px] mt-0.5 block font-mono-code" style={{ color: 'var(--text-faint)' }}>
                  共 {data.plotCards.length} 个场景
                </span>
              </div>
            )}
          </div>

          {/* Horizontal column headers */}
          {sortedActs.map((act, colIdx) => {
            const isCollapsed = collapsedCols.has(act.id);
            const colSceneCount = data.plotCards.filter((c) => c.actId === act.id).length;

            if (isCollapsed) {
              return (
                <div
                  key={act.id}
                  onClick={() => toggleCol(act.id)}
                  className="p-2 border-b border-r flex flex-col items-center justify-center gap-1.5 cursor-pointer hover:bg-[var(--bg-hover)] transition"
                  style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-subtle)' }}
                  title={`展开「${act.name}」（含 ${colSceneCount} 个场景）`}
                >
                  <ChevronRight className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                  <span
                    className="font-serif-editorial text-xs font-semibold"
                    style={{ writingMode: 'vertical-rl' }}
                  >
                    {act.name}
                  </span>
                  <span className="font-mono-code text-[10px]" style={{ color: 'var(--text-faint)' }}>
                    {colSceneCount}
                  </span>
                </div>
              );
            }

            return (
              <div
                key={act.id}
                className="p-3 border-b border-r group relative"
                style={{
                  borderColor: 'var(--border-ink)',
                  background: 'var(--bg-subtle)',
                }}
              >
                {editingActId === act.id ? (
                  <div className="space-y-1.5">
                    <input
                      value={act.name}
                      onChange={(e) => updateAct(act.id, { name: e.target.value })}
                      placeholder={`${colLabel}名称`}
                      className="w-full px-2 py-1 text-sm font-semibold rounded outline-none"
                      style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-strong)', color: 'var(--text-ink)' }}
                      autoFocus
                    />
                    <input
                      value={act.timeframe}
                      onChange={(e) => updateAct(act.id, { timeframe: e.target.value })}
                      placeholder="时间段 / 备注（可选）"
                      className="w-full px-2 py-1 text-xs rounded outline-none"
                      style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-ink)', color: 'var(--text-ink)' }}
                    />
                    <div className="flex items-center gap-1.5">
                      <input
                        value={act.description}
                        onChange={(e) => updateAct(act.id, { description: e.target.value })}
                        placeholder="简介（可选）"
                        className="flex-1 px-2 py-1 text-xs rounded outline-none"
                        style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-ink)', color: 'var(--text-ink)' }}
                      />
                      <button
                        onClick={() => setEditingActId(null)}
                        className="p-1.5 rounded text-white cursor-pointer"
                        style={{ background: 'var(--accent-indigo)' }}
                        title="完成编辑"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div onDoubleClick={() => setEditingActId(act.id)}>
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="min-w-0">
                        <div
                          className="font-serif-editorial font-semibold text-sm cursor-pointer hover:underline truncate"
                          onClick={() => setEditingActId(act.id)}
                          title="点击编辑名称与时间段"
                        >
                          {act.name}
                        </div>
                        <div className="text-[11px] mt-0.5 flex items-center gap-2" style={{ color: 'var(--text-muted)' }}>
                          {act.timeframe && <span>{act.timeframe}</span>}
                          <span className="font-mono-code" style={{ color: 'var(--text-faint)' }}>
                            {colSceneCount} 场景
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition shrink-0">
                        <button
                          onClick={() => toggleCol(act.id)}
                          className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                          title="折叠此列"
                        >
                          <Minimize2 className="w-3 h-3" />
                        </button>
                        {colIdx > 0 && (
                          <button
                            onClick={() => moveAct(act.id, -1)}
                            className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                            title="向左移动"
                          >
                            <ArrowLeft className="w-3 h-3" />
                          </button>
                        )}
                        {colIdx < sortedActs.length - 1 && (
                          <button
                            onClick={() => moveAct(act.id, 1)}
                            className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                            title="向右移动"
                          >
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                        {sortedActs.length > 1 && (
                          <button
                            onClick={() => deleteAct(act.id)}
                            className="p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
                            title={`删除此${colLabel}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    {density === 'full' && act.description && (
                      <p className="text-[11px] mt-1.5 line-clamp-2" style={{ color: 'var(--text-muted)' }}>
                        {act.description}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* Vertical rows */}
          {sortedTracks.map((track, rowIdx) => {
            const isRowCollapsed = collapsedRows.has(track.id);
            const rowSceneCount = data.plotCards.filter((c) => c.trackId === track.id).length;

            return (
              <React.Fragment key={track.id}>
                {/* Row header cell */}
                <div
                  className={`border-b border-r sticky left-0 z-10 group flex flex-col justify-between ${
                    isRowCollapsed ? 'px-3 py-2' : 'p-3'
                  }`}
                  style={{
                    borderColor: 'var(--border-ink)',
                    background: 'var(--bg-surface)',
                  }}
                >
                  {editingTrackId === track.id ? (
                    <div className="space-y-2">
                      <input
                        value={track.name}
                        onChange={(e) => updateTrack(track.id, { name: e.target.value })}
                        placeholder={`${rowLabel}名称`}
                        className="w-full px-2 py-1 text-xs font-semibold rounded outline-none"
                        style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-strong)', color: 'var(--text-ink)' }}
                        autoFocus
                      />
                      <input
                        value={track.description}
                        onChange={(e) => updateTrack(track.id, { description: e.target.value })}
                        placeholder="说明（可选）"
                        className="w-full px-2 py-1 text-xs rounded outline-none"
                        style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-ink)', color: 'var(--text-ink)' }}
                      />
                      <div className="flex items-center justify-between">
                        <input
                          type="color"
                          value={track.color}
                          onChange={(e) => updateTrack(track.id, { color: e.target.value })}
                          className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
                        />
                        <button
                          onClick={() => setEditingTrackId(null)}
                          className="px-2 py-0.5 rounded text-xs text-white cursor-pointer"
                          style={{ background: 'var(--accent-indigo)' }}
                        >
                          完成
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <button
                            onClick={() => toggleRow(track.id)}
                            className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                            title={isRowCollapsed ? '展开此行' : '折叠此行'}
                          >
                            {isRowCollapsed ? (
                              <ChevronRight className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                            )}
                          </button>
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ background: track.color }}
                          />
                          <span
                            className="font-semibold text-sm hover:underline truncate cursor-pointer"
                            onClick={() => setEditingTrackId(track.id)}
                            title="点击编辑名称与颜色"
                          >
                            {track.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition shrink-0">
                          {rowIdx > 0 && (
                            <button
                              onClick={() => moveTrack(track.id, -1)}
                              className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                              title="向上移动"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                          )}
                          {rowIdx < sortedTracks.length - 1 && (
                            <button
                              onClick={() => moveTrack(track.id, 1)}
                              className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                              title="向下移动"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          )}
                          {sortedTracks.length > 1 && (
                            <button
                              onClick={() => deleteTrack(track.id)}
                              className="p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
                              title={`删除此${rowLabel}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      {!isRowCollapsed && density === 'full' && track.description && (
                        <p className="text-[11px] mt-1.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                          {track.description}
                        </p>
                      )}
                    </div>
                  )}

                  {!isRowCollapsed && (
                    <div
                      className="text-[11px] mt-2 pt-1.5 border-t"
                      style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                    >
                      {rowSceneCount} 个场景
                    </div>
                  )}
                </div>

                {/* Matrix cells */}
                {sortedActs.map((act) => {
                  const cellKey = `${act.id}::${track.id}`;
                  const isColCollapsed = collapsedCols.has(act.id);
                  const cards = data.plotCards
                    .filter((c) => c.actId === act.id && c.trackId === track.id)
                    .filter((c) => !hideLocked || c.status !== 'locked')
                    .filter((c) => filterCharId === 'all' || c.characterIds.includes(filterCharId))
                    .filter((c) => filterWorldId === 'all' || c.worldIds.includes(filterWorldId))
                    .filter((c) => filterStatus === 'all' || c.status === filterStatus)
                    .filter((c) => filterTag === 'all' || c.tags.includes(filterTag))
                    .filter((c) => {
                      if (filterChapState === 'assigned') return sceneChapterMap.has(c.id);
                      if (filterChapState === 'unassigned') return !sceneChapterMap.has(c.id);
                      return true;
                    })
                    .filter((c) => !filterForeOnly || (sceneForeMap.get(c.id)?.total ?? 0) > 0)
                    .sort((a, b) => a.order - b.order);

                  if (isColCollapsed || isRowCollapsed) {
                    return (
                      <div
                        key={cellKey}
                        onClick={() => {
                          if (isColCollapsed) toggleCol(act.id);
                          if (isRowCollapsed) toggleRow(track.id);
                        }}
                        className="px-2 py-2 border-b border-r flex items-center justify-center cursor-pointer hover:bg-[var(--bg-hover)] transition"
                        style={{ borderColor: 'var(--border-ink)' }}
                        title={`点击展开（${cards.length} 个场景）`}
                      >
                        {cards.length > 0 ? (
                          <span
                            className="px-2 py-0.5 rounded-full text-[10.5px] font-mono-code font-medium"
                            style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                          >
                            {cards.length}
                          </span>
                        ) : (
                          <span className="text-[10px]" style={{ color: 'var(--text-faint)' }}>
                            ·
                          </span>
                        )}
                      </div>
                    );
                  }

                  const isDropTarget = dragOverCell === cellKey;

                  return (
                    <div
                      key={cellKey}
                      onContextMenu={(e) =>
                        openContextMenu(
                          e,
                          [
                            {
                              label: `在此格添加场景（${act.name} · ${track.name}）`,
                              icon: <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
                              onClick: () => addPlotCard({ actId: act.id, trackId: track.id }),
                            },
                            {
                              label: '新建待安排场景（进游离池）',
                              icon: <Inbox className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
                              onClick: () =>
                                addPlotCard({ actId: '', trackId: '', title: '新待安排场景' }),
                            },
                            { type: 'divider' },
                            {
                              label: `新增一列「${colLabel}」`,
                              icon: <Plus className="w-3.5 h-3.5" />,
                              onClick: () => addAct(),
                            },
                            {
                              label: `新增一行「${rowLabel}」`,
                              icon: <Plus className="w-3.5 h-3.5" />,
                              onClick: () => addTrack(),
                            },
                          ],
                          `${act.name} · ${track.name}`
                        )
                      }
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOverCell(cellKey);
                      }}
                      onDragLeave={() => setDragOverCell((cur) => (cur === cellKey ? null : cur))}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleDropToCell(act.id, track.id);
                      }}
                      className={`p-2.5 border-b border-r flex flex-col transition-colors relative group/cell ${
                        density === 'line' ? 'gap-1.5 min-h-[96px]' : 'gap-2 min-h-[128px]'
                      }`}
                      style={{
                        borderColor: 'var(--border-ink)',
                        background: isDropTarget ? 'var(--accent-indigo-soft)' : 'transparent',
                      }}
                    >
                      {cards.map((card) => {
                        const isSelected = inspector?.kind === 'plot' && inspector.id === card.id;
                        const badge = STATUS_BADGE[card.status];
                        const chapTitle = sceneChapterMap.get(card.id);

                        /* Mode 1: Ultra-compact single-line directory item */
                        if (density === 'line') {
                          return (
                            <div
                              key={card.id}
                              draggable
                              onDragStart={() => setDragCardId(card.id)}
                              onDragEnd={() => {
                                setDragCardId(null);
                                setDragOverCell(null);
                              }}
                              onClick={() => setInspector({ kind: 'plot', id: card.id })}
                              onContextMenu={(e) => openSceneMenu(e, card)}
                              className="rounded-md px-2 py-1.5 cursor-pointer transition flex items-center gap-1.5 group/card"
                              style={{
                                background: 'var(--bg-elevated)',
                                border: isSelected
                                  ? '1.5px solid var(--accent-indigo)'
                                  : '1px solid var(--border-ink)',
                                borderLeft: `3px solid ${track.color}`,
                              }}
                            >
                              <GripVertical
                                className="w-3 h-3 shrink-0 opacity-30 group-hover/card:opacity-80 cursor-grab"
                                style={{ color: 'var(--text-muted)' }}
                              />
                              <span className="text-xs font-medium truncate flex-1">{card.title}</span>
                              {chapTitle && (
                                <span
                                  className="text-[9.5px] px-1 py-0.2 rounded truncate max-w-[66px] shrink-0"
                                  style={{ background: 'var(--accent-indigo-soft)', color: 'var(--accent-indigo)' }}
                                  title={`已编入：${chapTitle}`}
                                >
                                  {chapTitle.split('·')[0].trim()}
                                </span>
                              )}
                              <span className={`px-1 py-0.2 rounded text-[9.5px] shrink-0 ${badge.cls}`}>
                                {badge.label}
                              </span>
                            </div>
                          );
                        }

                        /* Mode 2: Compact & Mode 3: Full */
                        return (
                          <div
                            key={card.id}
                            draggable
                            onDragStart={() => setDragCardId(card.id)}
                            onDragEnd={() => {
                              setDragCardId(null);
                              setDragOverCell(null);
                            }}
                            onClick={() => setInspector({ kind: 'plot', id: card.id })}
                            onContextMenu={(e) => openSceneMenu(e, card)}
                            className={`rounded-lg cursor-pointer transition-all group/card relative ${
                              density === 'compact' ? 'p-2.5' : 'p-3'
                            }`}
                            style={{
                              background: 'var(--bg-elevated)',
                              border: isSelected
                                ? '1.5px solid var(--accent-indigo)'
                                : '1px solid var(--border-ink)',
                              borderLeft: `4px solid ${track.color}`,
                              boxShadow: isSelected
                                ? '0 0 0 3px var(--accent-indigo-soft)'
                                : 'var(--shadow-card)',
                            }}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-1 min-w-0">
                                <GripVertical
                                  className="w-3.5 h-3.5 shrink-0 opacity-35 group-hover/card:opacity-80 cursor-grab"
                                  style={{ color: 'var(--text-muted)' }}
                                />
                                {card.timeLabel ? (
                                  <span className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                                    {card.timeLabel}
                                  </span>
                                ) : (
                                  <span className="text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
                                    场景
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${badge.cls}`}>
                                  {badge.label}
                                </span>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const slug = `whatif-${card.id.slice(-4)}`;
                                    openWhatIfModal(card.title, `alt/${slug}`);
                                  }}
                                  className="opacity-0 group-hover/card:opacity-100 p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] transition cursor-pointer"
                                  title="从此场景分叉新剧情线 (What-If)"
                                >
                                  <GitFork className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <h4 className="font-serif-editorial font-semibold text-sm mt-1 leading-snug">
                              {card.title}
                            </h4>

                            {card.summary && (
                              <div
                                className={`text-xs mt-1 leading-relaxed ${
                                  density === 'compact' ? 'line-clamp-1' : 'line-clamp-2'
                                }`}
                                style={{ color: 'var(--text-muted)' }}
                              >
                                <MentionRichText text={card.summary} />
                              </div>
                            )}

                            {/* Chapter membership + Foreshadowing + State changes pills */}
                            {(chapTitle || (sceneForeMap.get(card.id)?.total ?? 0) > 0 || (card.stateChanges?.length ?? 0) > 0) && (
                              <div className="mt-1.5 flex items-center gap-1.5 flex-wrap text-[10.5px]">
                                {chapTitle && (
                                  <span className="flex items-center gap-1 truncate max-w-[140px]" style={{ color: 'var(--accent-indigo)' }}>
                                    <BookMarked className="w-3 h-3 shrink-0" />
                                    <span className="truncate">{chapTitle}</span>
                                  </span>
                                )}
                                {(sceneForeMap.get(card.id)?.total ?? 0) > 0 && (
                                  <span
                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded"
                                    style={{
                                      background: 'var(--accent-vermilion-soft)',
                                      color: 'var(--accent-vermilion)',
                                    }}
                                    title="该场景关联了伏笔节点"
                                  >
                                    <Flag className="w-2.5 h-2.5" />
                                    伏笔 {sceneForeMap.get(card.id)?.total}
                                  </span>
                                )}
                                {(card.stateChanges?.length ?? 0) > 0 && (
                                  <span
                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded"
                                    style={{
                                      background: 'var(--accent-indigo-soft)',
                                      color: 'var(--accent-indigo)',
                                    }}
                                    title="该场景记录了人物状态变动"
                                  >
                                    <Activity className="w-2.5 h-2.5" />
                                    状态 {card.stateChanges?.length}
                                  </span>
                                )}
                              </div>
                            )}

                            {density === 'full' && (card.characterIds.length > 0 || card.worldIds.length > 0) && (
                              <div className="mt-2 pt-2 border-t flex items-center gap-1 flex-wrap" style={{ borderColor: 'var(--border-ink)' }}>
                                {card.characterIds.slice(0, 4).map((cid) => {
                                  const ch = charMap.get(cid);
                                  if (!ch) return null;
                                  return (
                                    <span key={cid} className="ink-dot-chip !text-[10px] !py-0.5 !px-1.5">
                                      <span
                                        className="w-1.5 h-1.5 rounded-full shrink-0"
                                        style={{ background: ch.color }}
                                      />
                                      {ch.name}
                                    </span>
                                  );
                                })}
                                {card.characterIds.length > 4 && (
                                  <span className="text-[10px]" style={{ color: 'var(--text-faint)' }}>
                                    +{card.characterIds.length - 4}
                                  </span>
                                )}
                                {card.worldIds.slice(0, 2).map((wid) => {
                                  const w = worldMap.get(wid);
                                  if (!w) return null;
                                  return (
                                    <span
                                      key={wid}
                                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px]"
                                      style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                                    >
                                      <BookOpen className="w-2.5 h-2.5" />
                                      {w.title}
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}

                      <button
                        onClick={() => addPlotCard({ actId: act.id, trackId: track.id })}
                        className="mt-auto py-1 rounded-md border border-dashed text-xs flex items-center justify-center gap-1 opacity-45 hover:opacity-100 transition cursor-pointer"
                        style={{
                          borderColor: 'var(--border-strong)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        添加场景
                      </button>
                    </div>
                  );
                })}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Collapsible Unassigned Scene Pool Sidebar */}
      {showUnassignedPool && (
        <aside
          className="w-72 shrink-0 border-l flex flex-col overflow-hidden"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
        >
          <div
            className="px-3.5 py-2.5 border-b flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--border-ink)' }}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Inbox className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />
              <span>待安排场景池 ({unassignedScenes.length})</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => addPlotCard({ actId: '', trackId: '', title: '新待安排场景' })}
                className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                title="新建待安排场景"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              {onCloseUnassignedPool && (
                <button
                  type="button"
                  onClick={onCloseUnassignedPool}
                  className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                  title="收起待安排池"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {unassignedScenes.length === 0 ? (
              <div
                className="p-4 rounded-xl border border-dashed text-center text-xs space-y-2"
                style={{ borderColor: 'var(--border-strong)', color: 'var(--text-faint)' }}
              >
                <div>目前没有待安排的游离场景</div>
                <div className="text-[11px]">
                  随时新建待安排场景或从全局灵感库转入，想清楚落位后再直接拖进左侧任意格子
                </div>
              </div>
            ) : (
              <>
                <div className="text-[11px] px-0.5" style={{ color: 'var(--text-muted)' }}>
                  拖拽卡片到左侧网格即可排期 · 点击打开场景工作台
                </div>
                {unassignedScenes.map((sc) => (
                  <div
                    key={sc.id}
                    draggable
                    onDragStart={() => setDragCardId(sc.id)}
                    onDragEnd={() => {
                      setDragCardId(null);
                      setDragOverCell(null);
                    }}
                    onClick={() => setInspector({ kind: 'plot', id: sc.id })}
                    onContextMenu={(e) => openSceneMenu(e, sc)}
                    className="p-2.5 rounded-xl cursor-grab active:cursor-grabbing transition hover:border-[var(--accent-indigo)]"
                    style={{
                      background: 'var(--bg-elevated)',
                      border: '1px dashed var(--accent-amber)',
                      boxShadow: 'var(--shadow-card)',
                    }}
                  >
                    <div className="flex items-center gap-1.5">
                      <GripVertical className="w-3.5 h-3.5 shrink-0 opacity-45" />
                      <span className="text-xs font-semibold truncate">{sc.title}</span>
                    </div>
                    {sc.summary && (
                      <p
                        className="text-[11px] mt-1 line-clamp-2 leading-relaxed"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {sc.summary}
                      </p>
                    )}
                    {sc.characterIds.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {sc.characterIds.slice(0, 3).map((cid) => {
                          const ch = charMap.get(cid);
                          if (!ch) return null;
                          return (
                            <span key={cid} className="ink-dot-chip !text-[10px] !py-0.5 !px-1.5">
                              <span
                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                style={{ background: ch.color }}
                              />
                              {ch.name}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}
          </div>
        </aside>
      )}
      </div>
    </div>
  );
};
