import React from 'react';
import {
  Filter,
  FolderPlus,
  LayoutGrid,
  Maximize2,
  Network,
  Plus,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import type { Character } from '../../types/novel';

export type CanvasSubMode = 'canvas' | 'board';

export interface CanvasHeaderBarProps {
  embedded: boolean;
  subMode: CanvasSubMode;
  colLabel: string;
  characters: Character[];
  filterCharId: string;
  onFilterCharChange: (charId: string) => void;
  onSubModeChange: (mode: CanvasSubMode) => void;
}

export const CanvasHeaderBar: React.FC<CanvasHeaderBarProps> = ({
  embedded,
  subMode,
  colLabel,
  characters,
  filterCharId,
  onFilterCharChange,
  onSubModeChange,
}) => {
  const { tr } = useI18n();

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2.5 px-5 ${embedded ? 'py-2' : 'py-3'} border-b shrink-0`}
      style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
    >
      <div className="flex items-center gap-2.5 flex-wrap">
        {!embedded && (
          <div className="mr-2">
            <h2 className="font-serif-editorial text-lg font-semibold">
              {tr('场景自由画布与分栏', 'Scene canvas & board')}
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {tr(
                '从卡片边缘圆点直接拖拽到另一张卡片即可连线 · 双击卡片打开场景工作台',
                'Drag from a card edge dot to another card to connect · Double-click a card to inspect'
              )}
            </p>
          </div>
        )}

        <div
          className="flex rounded-lg p-0.5"
          style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
        >
          <button
            type="button"
            onClick={() => onSubModeChange('canvas')}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition whitespace-nowrap"
            style={{
              background: subMode === 'canvas' ? 'var(--bg-elevated)' : 'transparent',
              color: subMode === 'canvas' ? 'var(--text-ink)' : 'var(--text-muted)',
              boxShadow: subMode === 'canvas' ? 'var(--shadow-card)' : 'none',
            }}
          >
            <Network
              className="w-3.5 h-3.5"
              style={{ color: subMode === 'canvas' ? 'var(--accent-indigo)' : undefined }}
            />
            {tr('自由画布', 'Canvas')}
          </button>
          <button
            type="button"
            onClick={() => onSubModeChange('board')}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition whitespace-nowrap"
            style={{
              background: subMode === 'board' ? 'var(--bg-elevated)' : 'transparent',
              color: subMode === 'board' ? 'var(--text-ink)' : 'var(--text-muted)',
              boxShadow: subMode === 'board' ? 'var(--shadow-card)' : 'none',
            }}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            {tr(`按${colLabel}分栏`, `Board by ${colLabel}`)}
          </button>
        </div>

        {subMode === 'canvas' && (
          <div
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
          >
            <Filter
              className="w-3 h-3 shrink-0"
              style={{
                color: filterCharId !== 'all' ? 'var(--accent-indigo)' : 'var(--text-faint)',
              }}
            />
            <select
              value={filterCharId}
              onChange={(e) => onFilterCharChange(e.target.value)}
              className="bg-transparent text-xs outline-none cursor-pointer border-0 shadow-none"
              style={{
                color: filterCharId !== 'all' ? 'var(--accent-indigo)' : 'var(--text-muted)',
              }}
              aria-label={tr('聚焦人物', 'Focus character')}
            >
              <option value="all">{tr('聚焦人物…', 'Focus character…')}</option>
              {characters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {embedded && (
        <p className="text-xs hidden lg:block" style={{ color: 'var(--text-faint)' }}>
          {subMode === 'canvas'
            ? tr(
                '拖边缘圆点连线 · 拖空白处平移 · Ctrl+滚轮缩放',
                'Drag edge dots to link · Drag background to pan · Ctrl+scroll to zoom'
              )
            : tr(
                `按「${colLabel}」分栏纵览 · 点击卡片打开场景工作台`,
                `Grouped by ${colLabel} · Click a card to open scene workbench`
              )}
        </p>
      )}
    </div>
  );
};

export interface CanvasFloatingDocksProps {
  colLabel: string;
  rowLabel: string;
  hasSelectedEdge: boolean;
  onAddScene: () => void;
  onAddFrame: () => void;
  newEdgeColor: string;
  onNewEdgeColorChange: (color: string) => void;
  newEdgeDashed: boolean;
  onToggleNewEdgeDashed: () => void;
  onAutoLayout: () => void;
  zoom: number;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onResetView: () => void;
}

export const CanvasFloatingDocks: React.FC<CanvasFloatingDocksProps> = ({
  colLabel,
  rowLabel,
  hasSelectedEdge,
  onAddScene,
  onAddFrame,
  newEdgeColor,
  onNewEdgeColorChange,
  newEdgeDashed,
  onToggleNewEdgeDashed,
  onAutoLayout,
  zoom,
  onZoomOut,
  onZoomIn,
  onResetView,
}) => {
  const { tr } = useI18n();

  return (
    <>
      {/* Bottom-Center Frosted Floating Tool Dock */}
      {!hasSelectedEdge && (
        <div
          data-canvas-dock="1"
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 px-2 py-1.5 rounded-2xl ink-floating-dock text-xs max-w-[calc(100%-24px)] overflow-x-auto"
        >
          <button
            type="button"
            onClick={onAddScene}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl font-medium text-white cursor-pointer transition hover:opacity-95 whitespace-nowrap"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            {tr('新场景', 'New scene')}
          </button>
          <button
            type="button"
            onClick={onAddFrame}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap"
            style={{ color: 'var(--text-ink)' }}
            title={tr(
              '新建事件区域分组框（拖动框会连带移动框内场景卡）',
              'Add a group frame (dragging moves enclosed scenes together)'
            )}
          >
            <FolderPlus className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
            {tr('分组框', 'Frame')}
          </button>

          <div className="h-4 w-px mx-1 shrink-0" style={{ background: 'var(--border-ink)' }} />

          <div
            className="flex items-center gap-1.5 px-1.5 py-1 rounded-xl shrink-0"
            title={tr('新连线默认颜色与线型', 'Default color & style for new connections')}
          >
            <input
              type="color"
              value={newEdgeColor}
              onChange={(e) => onNewEdgeColorChange(e.target.value)}
              className="w-4 h-4 rounded-full cursor-pointer border-0 bg-transparent"
              aria-label={tr('默认连线颜色', 'Default line color')}
            />
            <button
              type="button"
              onClick={onToggleNewEdgeDashed}
              className="px-2 py-0.5 rounded-lg text-[11px] cursor-pointer transition hover:bg-[var(--bg-hover)]"
              style={{
                background: newEdgeDashed ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
                color: newEdgeDashed ? 'var(--accent-indigo)' : 'var(--text-muted)',
              }}
            >
              {newEdgeDashed ? tr('虚线', 'Dashed') : tr('实线', 'Solid')}
            </button>
          </div>

          <div className="h-4 w-px mx-1 shrink-0" style={{ background: 'var(--border-ink)' }} />

          <button
            type="button"
            onClick={onAutoLayout}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap"
            style={{ color: 'var(--text-ink)' }}
            title={tr(
              `按${colLabel}与${rowLabel}自动排布卡片`,
              `Auto-layout cards by ${colLabel} and ${rowLabel}`
            )}
          >
            <Wand2 className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
            {tr('自动排布', 'Auto layout')}
          </button>
        </div>
      )}

      {/* Bottom-Right Frosted Zoom Capsule */}
      <div
        data-canvas-dock="1"
        onPointerDown={(e) => e.stopPropagation()}
        className="hidden sm:flex absolute bottom-4 right-4 z-30 items-center rounded-xl p-1 ink-floating-dock text-xs"
      >
        <button
          type="button"
          onClick={onZoomOut}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
          title={tr('缩小', 'Zoom out')}
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <span
          className="px-2 text-[11px] font-mono-code min-w-[44px] text-center"
          style={{ color: 'var(--text-muted)' }}
        >
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={onZoomIn}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
          title={tr('放大', 'Zoom in')}
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <div className="h-3.5 w-px mx-0.5" style={{ background: 'var(--border-ink)' }} />
        <button
          type="button"
          onClick={onResetView}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
          title={tr('重置视角', 'Reset view')}
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </>
  );
};
