import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  RotateCcw,
  X,
} from 'lucide-react';
import type {
  StoryTimelineCursor,
  StoryTimelineStops,
  TimelineCursorMode,
} from '../../lib/storyTimelineSnapshot';
import { useI18n } from '../../store/SettingsContext';

export interface CodexTimelineScrubberProps {
  stops: StoryTimelineStops;
  cursor: StoryTimelineCursor;
  onChangeCursor: (next: StoryTimelineCursor) => void;
  variant?: 'full' | 'compact';
  onClose?: () => void;
}

export const CodexTimelineScrubber: React.FC<CodexTimelineScrubberProps> = ({
  stops,
  cursor,
  onChangeCursor,
  variant = 'full',
  onClose,
}) => {
  const { tr } = useI18n();
  const mode = cursor.mode;
  const items = mode === 'act' ? stops.actStops : stops.plotStops;
  const totalStops = items.length;
  const isLatest = cursor.targetId === null;

  const currentIdx = isLatest
    ? totalStops
    : (() => {
        const found = items.findIndex((s) => s.id === cursor.targetId);
        return found === -1 ? totalStops : found;
      })();

  const activeItem = !isLatest && currentIdx < totalStops ? items[currentIdx] : null;
  const activeLabel = isLatest
    ? tr('全书最新', 'Latest')
    : mode === 'act'
      ? (activeItem as (typeof stops.actStops)[number])?.label || ''
      : (activeItem as (typeof stops.plotStops)[number])?.title || '';

  const activeSub =
    !isLatest && mode === 'plot'
      ? (activeItem as (typeof stops.plotStops)[number])?.actName || ''
      : !isLatest && mode === 'act'
        ? (activeItem as (typeof stops.actStops)[number])?.timeframe || ''
        : '';

  const jumpToIndex = (idx: number) => {
    const clamped = Math.max(0, Math.min(totalStops, idx));
    if (clamped >= totalStops) {
      onChangeCursor({ mode, targetId: null });
    } else {
      onChangeCursor({ mode, targetId: items[clamped].id });
    }
  };

  const switchMode = (nextMode: TimelineCursorMode) => {
    if (nextMode === mode) return;
    if (isLatest) {
      onChangeCursor({ mode: nextMode, targetId: null });
      return;
    }
    if (nextMode === 'act') {
      const plot = stops.plotStops.find((p) => p.id === cursor.targetId);
      const actId = plot?.actId && stops.actStops.some((a) => a.id === plot.actId)
        ? plot.actId
        : null;
      onChangeCursor({ mode: 'act', targetId: actId });
    } else {
      const act = stops.actStops.find((a) => a.id === cursor.targetId);
      if (!act) {
        onChangeCursor({ mode: 'plot', targetId: null });
        return;
      }
      // Pick the last key plot in or before this act
      const candidate = [...stops.plotStops]
        .reverse()
        .find((p) => p.chronoIndex <= act.maxChronoIndex);
      onChangeCursor({ mode: 'plot', targetId: candidate?.id ?? null });
    }
  };

  const isCompact = variant === 'compact';

  return (
    <div
      className={
        isCompact
          ? 'px-4 py-1.5 border-b flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0'
          : 'paper-card rounded-xl px-4 py-3 space-y-2.5'
      }
      style={{
        background: isLatest
          ? 'var(--bg-surface)'
          : 'color-mix(in srgb, var(--accent-amber-soft) 24%, var(--bg-surface))',
        borderColor: isLatest
          ? 'var(--border-ink)'
          : 'color-mix(in srgb, var(--accent-amber) 38%, var(--border-ink))',
      }}
    >
      {/* Left: Mode switch & step buttons */}
      <div className="flex items-center gap-1.5 shrink-0">
        {!isCompact && (
          <Clock
            className="w-4 h-4 shrink-0 mr-0.5"
            style={{ color: isLatest ? 'var(--accent-indigo)' : 'var(--accent-amber)' }}
          />
        )}
        <div
          className="inline-flex rounded-lg p-0.5 text-[11px]"
          style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
        >
          <button
            type="button"
            onClick={() => switchMode('act')}
            className="px-2 py-0.5 rounded-md font-medium cursor-pointer transition whitespace-nowrap"
            style={
              mode === 'act'
                ? {
                    background: 'var(--bg-elevated)',
                    color: 'var(--text-ink)',
                    boxShadow: 'var(--shadow-card)',
                  }
                : { color: 'var(--text-muted)' }
            }
          >
            {tr('按卷', 'By act')}
          </button>
          <button
            type="button"
            onClick={() => switchMode('plot')}
            className="px-2 py-0.5 rounded-md font-medium cursor-pointer transition whitespace-nowrap"
            style={
              mode === 'plot'
                ? {
                    background: 'var(--bg-elevated)',
                    color: 'var(--text-ink)',
                    boxShadow: 'var(--shadow-card)',
                  }
                : { color: 'var(--text-muted)' }
            }
          >
            {tr('关键节点', 'Key beats')}
          </button>
        </div>

        <button
          type="button"
          disabled={currentIdx <= 0}
          onClick={() => jumpToIndex(currentIdx - 1)}
          className="p-1 rounded-md border hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer disabled:cursor-default transition"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-canvas)' }}
          title={tr('上一刻度', 'Previous stop')}
          aria-label={tr('上一刻度', 'Previous stop')}
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={currentIdx >= totalStops}
          onClick={() => jumpToIndex(currentIdx + 1)}
          className="p-1 rounded-md border hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer disabled:cursor-default transition"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-canvas)' }}
          title={tr('下一刻度', 'Next stop')}
          aria-label={tr('下一刻度', 'Next stop')}
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Middle: Range slider + clickable stop ticks */}
      <div className="flex-1 min-w-[140px] flex flex-col justify-center">
        <div className="relative flex items-center h-5">
          <input
            type="range"
            min={0}
            max={totalStops}
            step={1}
            value={currentIdx}
            onChange={(e) => jumpToIndex(Number(e.target.value))}
            disabled={totalStops === 0}
            className="w-full h-1.5 rounded-full appearance-none cursor-pointer disabled:opacity-40"
            style={{
              background:
                totalStops > 0
                  ? `linear-gradient(to right, ${
                      isLatest ? 'var(--accent-indigo)' : 'var(--accent-amber)'
                    } ${(currentIdx / totalStops) * 100}%, var(--bg-subtle) ${
                      (currentIdx / totalStops) * 100
                    }%)`
                  : 'var(--bg-subtle)',
              accentColor: isLatest ? 'var(--accent-indigo)' : 'var(--accent-amber)',
            }}
            aria-label={tr('故事进度切片', 'Story timeline scrubber')}
          />
        </div>

        {/* Clickable stop markers (full mode only, capped for clean density) */}
        {!isCompact && totalStops > 0 && (
          <div className="relative h-5 mt-0.5 flex items-center justify-between px-0.5">
            {items.map((stop, idx) => {
              const isSelected = idx === currentIdx;
              const isPast = idx < currentIdx;
              const titleText =
                mode === 'act'
                  ? `${(stop as (typeof stops.actStops)[number]).label} (${
                      (stop as (typeof stops.actStops)[number]).changeCount
                    })`
                  : `${(stop as (typeof stops.plotStops)[number]).title} (${
                      (stop as (typeof stops.plotStops)[number]).totalEvents
                    })`;
              const shortLabel =
                mode === 'act'
                  ? (stop as (typeof stops.actStops)[number]).label.split('·')[0].trim()
                  : (stop as (typeof stops.plotStops)[number]).title;
              const showLabel = totalStops <= 8;
              return (
                <button
                  key={stop.id}
                  type="button"
                  onClick={() => jumpToIndex(idx)}
                  title={titleText}
                  className="flex flex-col items-center gap-0.5 cursor-pointer group min-w-0"
                  style={{ flex: showLabel ? '1 1 0' : '0 0 auto' }}
                >
                  <span
                    className="rounded-full transition-transform group-hover:scale-125"
                    style={{
                      width: isSelected ? 9 : 6,
                      height: isSelected ? 9 : 6,
                      background: isSelected
                        ? 'var(--accent-amber)'
                        : isPast
                          ? isLatest
                            ? 'var(--accent-indigo)'
                            : 'var(--accent-amber)'
                          : 'var(--border-strong)',
                    }}
                  />
                  {showLabel && (
                    <span
                      className="text-[10px] leading-none truncate max-w-[92px]"
                      style={{
                        color: isSelected ? 'var(--accent-amber)' : 'var(--text-faint)',
                        fontWeight: isSelected ? 600 : 400,
                      }}
                    >
                      {shortLabel}
                    </span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => jumpToIndex(totalStops)}
              title={tr('全书最新状态', 'Latest story state')}
              className="flex flex-col items-center gap-0.5 cursor-pointer group shrink-0"
              style={{ flex: totalStops <= 8 ? '0.6 1 0' : '0 0 auto' }}
            >
              <span
                className="rounded-full transition-transform group-hover:scale-125"
                style={{
                  width: isLatest ? 9 : 6,
                  height: isLatest ? 9 : 6,
                  background: isLatest ? 'var(--accent-indigo)' : 'var(--border-strong)',
                }}
              />
              {totalStops <= 8 && (
                <span
                  className="text-[10px] leading-none whitespace-nowrap"
                  style={{
                    color: isLatest ? 'var(--accent-indigo)' : 'var(--text-faint)',
                    fontWeight: isLatest ? 600 : 400,
                  }}
                >
                  {tr('最新', 'Latest')}
                </span>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Right: Current position badge + reset + close */}
      <div className="flex items-center gap-1.5 shrink-0 ml-auto">
        <div className="text-right min-w-0">
          <div
            className="text-xs font-semibold truncate max-w-[160px] sm:max-w-[200px]"
            style={{ color: isLatest ? 'var(--accent-indigo)' : 'var(--accent-amber)' }}
            title={activeSub ? `${activeSub} · ${activeLabel}` : activeLabel}
          >
            {activeLabel}
          </div>
          {!isCompact && (
            <div className="text-[10.5px] truncate" style={{ color: 'var(--text-faint)' }}>
              {isLatest
                ? tr(
                    `共 ${stops.actStops.length} 卷 · ${stops.plotStops.length} 个关键节点`,
                    `${stops.actStops.length} acts · ${stops.plotStops.length} key beats`
                  )
                : activeSub
                  ? `${activeSub} · ${currentIdx + 1}/${totalStops}`
                  : `${currentIdx + 1}/${totalStops}`}
            </div>
          )}
        </div>

        {!isLatest && (
          <button
            type="button"
            onClick={() => onChangeCursor({ mode, targetId: null })}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition hover:opacity-85 whitespace-nowrap"
            style={{
              background: 'var(--accent-indigo-soft)',
              color: 'var(--accent-indigo)',
            }}
            title={tr('回到全书最新进度', 'Reset to latest')}
          >
            <RotateCcw className="w-3 h-3 shrink-0" />
            <span>{tr('最新', 'Latest')}</span>
          </button>
        )}

        {isCompact && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: 'var(--text-faint)' }}
            title={tr('收起进度条并回到最新', 'Close scrubber & reset')}
            aria-label={tr('收起进度条', 'Close scrubber')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
