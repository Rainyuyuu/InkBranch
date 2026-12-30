import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { TRACK_COLORS } from '../lib/storyConstants';
import { useI18n } from '../store/SettingsContext';
import type { TimelineAct } from '../types/novel';

export interface ActFilterDropdownProps {
  acts: TimelineAct[];
  value: string;
  onChange: (next: string) => void;
  totalCount?: number;
  actCounts?: Map<string, number>;
  unassignedCount?: number;
  allLabel?: string;
  unassignedValue?: string;
  align?: 'left' | 'right';
  compact?: boolean;
  className?: string;
}

export const ActFilterDropdown: React.FC<ActFilterDropdownProps> = ({
  acts,
  value,
  onChange,
  totalCount,
  actCounts,
  unassignedCount = 0,
  allLabel,
  unassignedValue = '__unassigned__',
  align = 'right',
  compact = false,
  className = '',
}) => {
  const { tr } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const sortedActs = useMemo(
    () => [...acts].sort((a, b) => a.order - b.order),
    [acts]
  );

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const resolvedAllLabel = allLabel ?? tr('全部分卷', 'All volumes');
  const selectedActIdx = sortedActs.findIndex((a) => a.id === value);
  const selectedAct = selectedActIdx >= 0 ? sortedActs[selectedActIdx] : null;
  const selectedColor = selectedActIdx >= 0 ? TRACK_COLORS[selectedActIdx % TRACK_COLORS.length] : null;
  const isUnassigned = value === unassignedValue;

  const triggerText = selectedAct
    ? selectedAct.name
    : isUnassigned
      ? tr('未分卷', 'Unassigned')
      : resolvedAllLabel;

  const triggerCount = selectedAct
    ? actCounts?.get(selectedAct.id)
    : isUnassigned
      ? unassignedCount
      : totalCount;

  const handleSelect = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className={`relative shrink-0 ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={tr('筛选分卷', 'Filter volume')}
        className={`inline-flex items-center gap-1.5 rounded-lg text-xs font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] ${
          compact ? 'px-2 py-1 max-w-[140px]' : 'px-2.5 py-1 max-w-[190px]'
        }`}
        style={{
          background: open ? 'var(--bg-elevated)' : 'var(--bg-subtle)',
          border: `1px solid ${open ? 'var(--border-strong)' : 'var(--border-ink)'}`,
          color: 'var(--text-ink)',
          boxShadow: open ? 'var(--shadow-card)' : 'none',
        }}
      >
        {selectedColor && (
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ background: selectedColor }}
          />
        )}
        <span className="truncate">{triggerText}</span>
        {triggerCount !== undefined && (
          <span
            className="text-[11px] font-mono-code tabular-nums shrink-0"
            style={{ color: 'var(--text-faint)' }}
          >
            {triggerCount}
          </span>
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
          style={{ color: 'var(--text-faint)' }}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className={`absolute ${
            align === 'right' ? 'right-0' : 'left-0'
          } top-full mt-1.5 z-50 min-w-[180px] max-w-[260px] max-h-64 overflow-y-auto rounded-xl border p-1 space-y-0.5`}
          style={{
            background: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
            boxShadow: 'var(--shadow-float)',
          }}
        >
          <button
            type="button"
            role="option"
            aria-selected={value === 'all'}
            onClick={() => handleSelect('all')}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left cursor-pointer transition hover:bg-[var(--bg-hover)]"
            style={{
              background: value === 'all' ? 'var(--accent-indigo-soft)' : 'transparent',
              color: value === 'all' ? 'var(--accent-indigo)' : 'var(--text-ink)',
              fontWeight: value === 'all' ? 600 : 400,
            }}
          >
            <span className="truncate">{resolvedAllLabel}</span>
            <span className="flex items-center gap-1.5 shrink-0">
              {totalCount !== undefined && (
                <span
                  className="text-[11px] font-mono-code tabular-nums"
                  style={{
                    color: value === 'all' ? 'var(--accent-indigo)' : 'var(--text-faint)',
                  }}
                >
                  {totalCount}
                </span>
              )}
              {value === 'all' && <Check className="w-3.5 h-3.5 shrink-0" />}
            </span>
          </button>

          {sortedActs.map((act, idx) => {
            const active = value === act.id;
            const color = TRACK_COLORS[idx % TRACK_COLORS.length];
            const count = actCounts?.get(act.id);
            return (
              <button
                key={act.id}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => handleSelect(act.id)}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left cursor-pointer transition hover:bg-[var(--bg-hover)]"
                style={{
                  background: active ? 'var(--accent-indigo-soft)' : 'transparent',
                  color: active ? 'var(--accent-indigo)' : 'var(--text-ink)',
                  fontWeight: active ? 600 : 400,
                }}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: color }}
                  />
                  <span className="truncate">{act.name}</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {count !== undefined && (
                    <span
                      className="text-[11px] font-mono-code tabular-nums"
                      style={{
                        color: active ? 'var(--accent-indigo)' : 'var(--text-faint)',
                      }}
                    >
                      {count}
                    </span>
                  )}
                  {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                </span>
              </button>
            );
          })}

          {unassignedCount > 0 && (
            <button
              type="button"
              role="option"
              aria-selected={isUnassigned}
              onClick={() => handleSelect(unassignedValue)}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left cursor-pointer transition hover:bg-[var(--bg-hover)]"
              style={{
                background: isUnassigned ? 'var(--accent-indigo-soft)' : 'transparent',
                color: isUnassigned ? 'var(--accent-indigo)' : 'var(--text-muted)',
                fontWeight: isUnassigned ? 600 : 400,
              }}
            >
              <span className="truncate">{tr('未分卷', 'Unassigned')}</span>
              <span className="flex items-center gap-1.5 shrink-0">
                <span
                  className="text-[11px] font-mono-code tabular-nums"
                  style={{
                    color: isUnassigned ? 'var(--accent-indigo)' : 'var(--text-faint)',
                  }}
                >
                  {unassignedCount}
                </span>
                {isUnassigned && <Check className="w-3.5 h-3.5 shrink-0" />}
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
