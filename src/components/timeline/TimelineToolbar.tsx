import React from 'react';
import { EyeOff, Filter, Flag, Plus, RotateCcw, Users } from 'lucide-react';
import { PLOT_STATUS_LIST } from '../../lib/storyConstants';
import { useI18n } from '../../store/SettingsContext';
import type { Character, PlotStatus, WorldEntry } from '../../types/novel';
import type { ChapterFilterState, DensityMode, TimelineFilterState } from './types';

export interface TimelineToolbarProps {
  embedded: boolean;
  colLabel: string;
  rowLabel: string;
  density: DensityMode;
  hideLocked: boolean;
  filterOpen: boolean;
  activeFilterCount: number;
  filters: TimelineFilterState;
  characters: Character[];
  worldEntries: WorldEntry[];
  allTags: string[];
  onChangeDensity: (mode: DensityMode) => void;
  onToggleHideLocked: () => void;
  onToggleFilterOpen: () => void;
  onUpdateFilters: (patch: Partial<TimelineFilterState>) => void;
  onResetFilters: () => void;
  onAddTrack: () => void;
  onAddAct: () => void;
  onAddScene: () => void;
}

export const TimelineToolbar: React.FC<TimelineToolbarProps> = ({
  embedded,
  colLabel,
  rowLabel,
  density,
  hideLocked,
  filterOpen,
  activeFilterCount,
  filters,
  characters,
  worldEntries,
  allTags,
  onChangeDensity,
  onToggleHideLocked,
  onToggleFilterOpen,
  onUpdateFilters,
  onResetFilters,
  onAddTrack,
  onAddAct,
  onAddScene,
}) => {
  const { locale, tr } = useI18n();

  const densityModes: readonly { id: DensityMode; label: string }[] = [
    { id: 'line', label: tr('极简行', 'Line') },
    { id: 'compact', label: tr('紧凑', 'Compact') },
    { id: 'full', label: tr('完整', 'Full') },
  ];

  return (
    <>
      {/* Sub-header toolbar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 px-6 ${
          embedded ? 'py-2' : 'py-3'
        } border-b`}
        style={{
          borderColor: 'var(--border-ink)',
          background: embedded ? 'var(--bg-canvas)' : 'var(--bg-surface)',
        }}
      >
        {!embedded ? (
          <div>
            <h2 className="font-serif-editorial text-lg font-semibold tracking-wide">
              {tr('场景时间线', 'Scene timeline')}
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {tr(
                '按场景排布故事（章节在「章节编排」页由场景组合而成）· 支持折叠列/行与极简目录视图',
                'Arrange scenes across the matrix (chapters assemble scenes in Chapters view) · Supports collapsible columns/rows and compact directory mode'
              )}
            </p>
          </div>
        ) : (
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {tr(
              `按「${colLabel} × ${rowLabel}」排布 · 支持拖拽归位、折叠列/行与极简目录视图`,
              `Matrix: ${colLabel} × ${rowLabel} · Drag cards to assign, collapse rows/columns, or switch density`
            )}
          </div>
        )}

        <div className="flex items-center gap-2 flex-wrap">
          {/* Density switcher */}
          <div
            className="flex rounded-lg p-0.5 text-xs shrink-0"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
            title={tr(
              '切换场景显示密度，解决长篇卡片过长问题',
              'Switch card density for long-form outlines'
            )}
          >
            {densityModes.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeDensity(m.id)}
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
            type="button"
            onClick={onToggleHideLocked}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs cursor-pointer transition whitespace-nowrap shrink-0"
            style={{
              background: hideLocked ? 'var(--accent-sage-soft)' : 'var(--bg-canvas)',
              border: `1px solid ${hideLocked ? 'var(--accent-sage)' : 'var(--border-ink)'}`,
              color: hideLocked ? 'var(--accent-sage)' : 'var(--text-muted)',
            }}
            title={tr('隐藏状态为「已写完」的场景', 'Hide scenes marked as Written')}
          >
            <EyeOff className="w-3.5 h-3.5" />
            {hideLocked ? tr('已隐藏写完', 'Written hidden') : tr('隐藏已写完', 'Hide written')}
          </button>

          <button
            type="button"
            onClick={onToggleFilterOpen}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs cursor-pointer transition whitespace-nowrap shrink-0"
            style={{
              background:
                filterOpen || activeFilterCount > 0
                  ? 'var(--accent-indigo-soft)'
                  : 'var(--bg-canvas)',
              border: `1px solid ${
                filterOpen || activeFilterCount > 0 ? 'var(--accent-indigo)' : 'var(--border-ink)'
              }`,
              color:
                filterOpen || activeFilterCount > 0
                  ? 'var(--accent-indigo)'
                  : 'var(--text-muted)',
            }}
            title={tr('展开多条件组合筛选', 'Toggle multi-criteria filters')}
          >
            <Filter className="w-3.5 h-3.5" />
            {tr('多维筛选', 'Filters')}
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
            type="button"
            onClick={onAddTrack}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0"
            style={{
              background: 'var(--bg-subtle)',
              color: 'var(--text-ink)',
              border: '1px solid var(--border-ink)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            {tr(`新增${rowLabel}`, `Add ${rowLabel}`)}
          </button>

          <button
            type="button"
            onClick={onAddAct}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0"
            style={{
              background: 'var(--bg-subtle)',
              color: 'var(--text-ink)',
              border: '1px solid var(--border-ink)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            {tr(`新增${colLabel}`, `Add ${colLabel}`)}
          </button>

          {!embedded && (
            <button
              type="button"
              onClick={onAddScene}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-white transition cursor-pointer shadow-sm whitespace-nowrap shrink-0"
              style={{ background: 'var(--accent-indigo)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              {tr('新建场景', 'New scene')}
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
          <span
            className="flex items-center gap-1 font-medium mr-1"
            style={{ color: 'var(--text-muted)' }}
          >
            <Users className="w-3.5 h-3.5" /> {tr('筛选：', 'Filter:')}
          </span>
          <select
            value={filters.charId}
            onChange={(e) => onUpdateFilters({ charId: e.target.value })}
            className="px-2 py-1 rounded-lg outline-none cursor-pointer"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
          >
            <option value="all">{tr('全部人物', 'All characters')}</option>
            {characters.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {tr(`人物：${ch.name}`, `Character: ${ch.name}`)}
              </option>
            ))}
          </select>

          <select
            value={filters.worldId}
            onChange={(e) => onUpdateFilters({ worldId: e.target.value })}
            className="px-2 py-1 rounded-lg outline-none cursor-pointer"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
          >
            <option value="all">{tr('全部设定', 'All world entries')}</option>
            {worldEntries.map((w) => (
              <option key={w.id} value={w.id}>
                {tr(`设定：${w.title}`, `World: ${w.title}`)}
              </option>
            ))}
          </select>

          <select
            value={filters.status}
            onChange={(e) => onUpdateFilters({ status: e.target.value as 'all' | PlotStatus })}
            className="px-2 py-1 rounded-lg outline-none cursor-pointer"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
          >
            <option value="all">{tr('全部状态', 'All statuses')}</option>
            {PLOT_STATUS_LIST.map((st) => (
              <option key={st.id} value={st.id}>
                {locale === 'en' ? st.en : st.zh}
              </option>
            ))}
          </select>

          {allTags.length > 0 && (
            <select
              value={filters.tag}
              onChange={(e) => onUpdateFilters({ tag: e.target.value })}
              className="px-2 py-1 rounded-lg outline-none cursor-pointer"
              style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
            >
              <option value="all">{tr('全部标签', 'All tags')}</option>
              {allTags.map((tg) => (
                <option key={tg} value={tg}>
                  #{tg}
                </option>
              ))}
            </select>
          )}

          <select
            value={filters.chapState}
            onChange={(e) =>
              onUpdateFilters({ chapState: e.target.value as ChapterFilterState })
            }
            className="px-2 py-1 rounded-lg outline-none cursor-pointer"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
          >
            <option value="all">{tr('编章不限', 'Any chapter')}</option>
            <option value="assigned">{tr('已编入章节', 'In a chapter')}</option>
            <option value="unassigned">{tr('尚未编章', 'Not in chapter')}</option>
          </select>

          <button
            type="button"
            onClick={() => onUpdateFilters({ foreOnly: !filters.foreOnly })}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg cursor-pointer transition"
            style={{
              background: filters.foreOnly
                ? 'var(--accent-vermilion-soft)'
                : 'var(--bg-surface)',
              border: `1px solid ${
                filters.foreOnly ? 'var(--accent-vermilion)' : 'var(--border-ink)'
              }`,
              color: filters.foreOnly ? 'var(--accent-vermilion)' : 'var(--text-muted)',
            }}
          >
            <Flag className="w-3 h-3" /> {tr('仅看含伏笔', 'Foreshadowing only')}
          </button>

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={onResetFilters}
              className="flex items-center gap-1 px-2 py-1 rounded-lg cursor-pointer ml-auto hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--accent-vermilion)' }}
            >
              <RotateCcw className="w-3 h-3" /> {tr('重置筛选', 'Reset filters')}
            </button>
          )}
        </div>
      )}
    </>
  );
};
