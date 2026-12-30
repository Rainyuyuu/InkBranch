import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Eye,
  EyeOff,
  Filter,
  Focus,
  FolderPlus,
  Layers,
  LayoutGrid,
  Maximize2,
  Network,
  Plus,
  RotateCcw,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import type { Character, TimelineTrack } from '../../types/novel';

export type CanvasSubMode = 'canvas' | 'board';

export interface CanvasHeaderBarProps {
  embedded: boolean;
  subMode: CanvasSubMode;
  colLabel: string;
  rowLabel: string;
  characters: Character[];
  tracks: TimelineTrack[];
  filterCharId: string;
  hiddenTrackIds: ReadonlySet<string>;
  onFilterCharChange: (charId: string) => void;
  onToggleTrackDim: (trackId: string, solo?: boolean) => void;
  onRestoreAllTracks: () => void;
  onSubModeChange: (mode: CanvasSubMode) => void;
}

export const CanvasHeaderBar: React.FC<CanvasHeaderBarProps> = ({
  embedded,
  subMode,
  colLabel,
  rowLabel,
  characters,
  tracks,
  filterCharId,
  hiddenTrackIds,
  onFilterCharChange,
  onToggleTrackDim,
  onRestoreAllTracks,
  onSubModeChange,
}) => {
  const { tr } = useI18n();
  const [trackMenuOpen, setTrackMenuOpen] = useState(false);
  const trackMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!trackMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (trackMenuRef.current && !trackMenuRef.current.contains(e.target as Node)) {
        setTrackMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [trackMenuOpen]);

  const dimmedTrackCount = tracks.reduce(
    (acc, t) => acc + (hiddenTrackIds.has(t.id) ? 1 : 0),
    0
  );
  const hasAnyDimmed = dimmedTrackCount > 0 || hiddenTrackIds.size > 0;
  const useInlinePills = tracks.length > 0 && tracks.length <= 4;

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
          <>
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

            {tracks.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                {useInlinePills ? (
                  <div
                    className="flex items-center gap-1 px-1.5 py-0.5 rounded-lg"
                    style={{
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-ink)',
                    }}
                    role="group"
                    aria-label={tr(`${rowLabel}淡化聚焦`, `${rowLabel} focus & dim`)}
                  >
                    {tracks.map((track) => {
                      const isDimmed = hiddenTrackIds.has(track.id);
                      const isSoloed =
                        !isDimmed &&
                        tracks.length > 1 &&
                        dimmedTrackCount === tracks.length - 1;

                      return (
                        <div
                          key={track.id}
                          className="group/track inline-flex items-center rounded-md transition"
                          style={{
                            background: isDimmed
                              ? 'transparent'
                              : isSoloed
                                ? `color-mix(in srgb, ${track.color} 15%, var(--bg-elevated))`
                                : 'var(--bg-elevated)',
                            border: isDimmed
                              ? '1px dashed var(--border-ink)'
                              : isSoloed
                                ? `1px solid ${track.color}`
                                : '1px solid var(--border-ink)',
                            opacity: isDimmed ? 0.55 : 1,
                          }}
                        >
                          <button
                            type="button"
                            onClick={(e) => onToggleTrackDim(track.id, e.altKey)}
                            className="inline-flex items-center gap-1.5 pl-2 pr-1.5 py-0.5 text-[11px] font-medium cursor-pointer transition whitespace-nowrap"
                            style={{
                              color: isDimmed ? 'var(--text-faint)' : 'var(--text-ink)',
                              textDecoration: isDimmed ? 'line-through' : 'none',
                            }}
                            title={tr(
                              `点击${isDimmed ? '恢复高亮' : '淡化'}「${track.name}」 · Alt+点击仅看此线`,
                              `Click to ${isDimmed ? 'highlight' : 'dim'} "${track.name}" · Alt+click to solo`
                            )}
                          >
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ background: track.color }}
                            />
                            <span className="max-w-[96px] truncate">{track.name}</span>
                            {isDimmed ? (
                              <EyeOff className="w-3 h-3 shrink-0 opacity-75" />
                            ) : (
                              <Eye className="w-3 h-3 shrink-0 opacity-50 group-hover/track:opacity-100" />
                            )}
                          </button>
                          {tracks.length > 1 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleTrackDim(track.id, true);
                              }}
                              className={`pr-1.5 pl-0.5 py-0.5 cursor-pointer transition ${
                                isSoloed
                                  ? 'opacity-100'
                                  : 'opacity-0 group-hover/track:opacity-80 hover:!opacity-100'
                              }`}
                              style={{
                                color: isSoloed ? track.color : 'var(--text-faint)',
                              }}
                              title={
                                isSoloed
                                  ? tr('取消仅看此线（恢复全部）', 'Exit solo (restore all)')
                                  : tr('仅看此线 (Alt+点击)', 'Solo this track (Alt+click)')
                              }
                              aria-label={tr(`仅看${track.name}`, `Solo ${track.name}`)}
                            >
                              <Focus className="w-2.5 h-2.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div ref={trackMenuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setTrackMenuOpen((v) => !v)}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs cursor-pointer transition whitespace-nowrap"
                      style={{
                        background: hasAnyDimmed
                          ? 'var(--accent-indigo-soft)'
                          : 'var(--bg-subtle)',
                        border: hasAnyDimmed
                          ? '1px solid var(--accent-indigo)'
                          : '1px solid var(--border-ink)',
                        color: hasAnyDimmed ? 'var(--accent-indigo)' : 'var(--text-muted)',
                      }}
                      title={tr(
                        `切换${rowLabel}淡化与高亮状态`,
                        `Toggle ${rowLabel} focus & dim`
                      )}
                    >
                      <Layers className="w-3 h-3 shrink-0" />
                      <span>{rowLabel}</span>
                      {dimmedTrackCount > 0 && (
                        <span
                          className="px-1.5 py-0.2 rounded-full text-[10px] font-semibold"
                          style={{
                            background: 'var(--accent-indigo)',
                            color: '#fff',
                          }}
                        >
                          {tr(`已淡化 ${dimmedTrackCount}`, `${dimmedTrackCount} dimmed`)}
                        </span>
                      )}
                      <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
                    </button>

                    {trackMenuOpen && (
                      <div
                        className="absolute left-0 mt-1.5 z-40 w-64 rounded-xl p-2 paper-elevated shadow-lg border"
                        style={{ borderColor: 'var(--border-ink)' }}
                      >
                        <div className="flex items-center justify-between px-2 py-1 mb-1">
                          <span
                            className="text-[11px] font-medium"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {tr(`${rowLabel}淡化聚焦`, `${rowLabel} focus & dim`)}
                          </span>
                          {hasAnyDimmed && (
                            <button
                              type="button"
                              onClick={onRestoreAllTracks}
                              className="inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer hover:underline"
                              style={{ color: 'var(--accent-indigo)' }}
                            >
                              <RotateCcw className="w-3 h-3" />
                              {tr('恢复全部', 'Restore all')}
                            </button>
                          )}
                        </div>
                        <div className="max-h-60 overflow-y-auto space-y-0.5">
                          {tracks.map((track) => {
                            const isDimmed = hiddenTrackIds.has(track.id);
                            const isSoloed =
                              !isDimmed &&
                              tracks.length > 1 &&
                              dimmedTrackCount === tracks.length - 1;

                            return (
                              <div
                                key={track.id}
                                className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] transition"
                              >
                                <button
                                  type="button"
                                  onClick={(e) => onToggleTrackDim(track.id, e.altKey)}
                                  className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer text-xs"
                                  style={{
                                    color: isDimmed ? 'var(--text-faint)' : 'var(--text-ink)',
                                    opacity: isDimmed ? 0.65 : 1,
                                  }}
                                >
                                  <span
                                    className="w-2.5 h-2.5 rounded-full shrink-0"
                                    style={{ background: track.color }}
                                  />
                                  <span
                                    className="truncate flex-1"
                                    style={{
                                      textDecoration: isDimmed ? 'line-through' : 'none',
                                    }}
                                  >
                                    {track.name}
                                  </span>
                                  {isDimmed ? (
                                    <EyeOff className="w-3.5 h-3.5 shrink-0" />
                                  ) : (
                                    <Eye
                                      className="w-3.5 h-3.5 shrink-0"
                                      style={{ color: 'var(--accent-indigo)' }}
                                    />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onToggleTrackDim(track.id, true)}
                                  className="px-1.5 py-0.5 rounded text-[10.5px] font-medium cursor-pointer transition shrink-0"
                                  style={{
                                    background: isSoloed
                                      ? 'var(--accent-indigo)'
                                      : 'var(--bg-subtle)',
                                    color: isSoloed ? '#fff' : 'var(--text-muted)',
                                  }}
                                >
                                  {isSoloed ? tr('已仅看', 'Solo') : tr('仅看此线', 'Solo')}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                        <p
                          className="mt-1.5 pt-1.5 px-2 text-[10.5px] border-t"
                          style={{
                            borderColor: 'var(--border-ink)',
                            color: 'var(--text-faint)',
                          }}
                        >
                          {tr(
                            '提示：Alt+点击任意线可快速仅看此线',
                            'Tip: Alt+click any track to solo it quickly'
                          )}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {hasAnyDimmed && (
                  <button
                    type="button"
                    onClick={onRestoreAllTracks}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition whitespace-nowrap hover:opacity-90"
                    style={{
                      background: 'var(--accent-indigo-soft)',
                      color: 'var(--accent-indigo)',
                    }}
                    title={tr('恢复全部场景线高亮显示', 'Restore all tracks to full highlight')}
                  >
                    <RotateCcw className="w-3 h-3" />
                    {tr(
                      `恢复全部 (${dimmedTrackCount || hiddenTrackIds.size})`,
                      `Restore all (${dimmedTrackCount || hiddenTrackIds.size})`
                    )}
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {embedded && (
        <p className="text-xs hidden xl:block" style={{ color: 'var(--text-faint)' }}>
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
