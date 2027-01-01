import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface EditorialSelectOption {
  value: string;
  label: string;
  meta?: string;
  badge?: string;
  dotColor?: string;
  muted?: boolean;
}

export interface EditorialSelectGroup {
  label: string;
  options: EditorialSelectOption[];
}

export interface EditorialSelectProps {
  value: string;
  onChange: (next: string) => void;
  options?: EditorialSelectOption[];
  groups?: EditorialSelectGroup[];
  placeholder?: string;
  ariaLabel?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  menuPlacement?: 'bottom' | 'top' | 'auto';
  triggerStyle?: React.CSSProperties;
  className?: string;
  disabled?: boolean;
}

export const EditorialSelect: React.FC<EditorialSelectProps> = ({
  value,
  onChange,
  options,
  groups,
  placeholder,
  ariaLabel,
  searchable = false,
  searchPlaceholder,
  emptyText,
  menuPlacement = 'auto',
  triggerStyle,
  className = '',
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [resolvedPlacement, setResolvedPlacement] = useState<'bottom' | 'top'>('bottom');
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const allOptions = useMemo(() => {
    const list: EditorialSelectOption[] = [];
    if (options) {
      for (const opt of options) list.push(opt);
    }
    if (groups) {
      for (const group of groups) {
        for (const opt of group.options) list.push(opt);
      }
    }
    return list;
  }, [options, groups]);

  const selectedOption = useMemo(
    () => allOptions.find((opt) => opt.value === value) ?? null,
    [allOptions, value]
  );

  const normalizedQuery = query.trim().toLowerCase();

  const matchesQuery = (opt: EditorialSelectOption): boolean => {
    if (!normalizedQuery) return true;
    return (
      opt.label.toLowerCase().includes(normalizedQuery) ||
      (opt.meta ? opt.meta.toLowerCase().includes(normalizedQuery) : false) ||
      (opt.badge ? opt.badge.toLowerCase().includes(normalizedQuery) : false)
    );
  };

  const filteredOptions = useMemo(
    () => (options ?? []).filter(matchesQuery),
    [options, normalizedQuery]
  );

  const filteredGroups = useMemo(() => {
    if (!groups) return [];
    return groups
      .map((group) => ({
        label: group.label,
        options: group.options.filter(matchesQuery),
      }))
      .filter((group) => group.options.length > 0);
  }, [groups, normalizedQuery]);

  const hasAnyResults = filteredOptions.length > 0 || filteredGroups.length > 0;

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }

    if (menuPlacement === 'auto') {
      const rect = rootRef.current?.getBoundingClientRect();
      if (rect) {
        const spaceBelow = window.innerHeight - rect.bottom;
        const spaceAbove = rect.top;
        setResolvedPlacement(spaceBelow < 240 && spaceAbove > spaceBelow ? 'top' : 'bottom');
      } else {
        setResolvedPlacement('bottom');
      }
    } else {
      setResolvedPlacement(menuPlacement);
    }

    if (searchable) {
      window.requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
    }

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
  }, [open, menuPlacement, searchable]);

  const handleSelect = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  const renderOptionRow = (opt: EditorialSelectOption) => {
    const active = opt.value === value;
    return (
      <button
        key={opt.value}
        type="button"
        role="option"
        aria-selected={active}
        onClick={() => handleSelect(opt.value)}
        className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left cursor-pointer transition hover:bg-[var(--bg-hover)]"
        style={{
          background: active ? 'var(--accent-indigo-soft)' : 'transparent',
          color: active
            ? 'var(--accent-indigo)'
            : opt.muted
              ? 'var(--text-muted)'
              : 'var(--text-ink)',
          fontWeight: active ? 600 : 400,
        }}
      >
        <span className="flex items-center gap-2 min-w-0">
          {opt.dotColor && (
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ background: opt.dotColor }}
            />
          )}
          {opt.badge && (
            <span
              className="px-1.5 py-0.5 rounded text-[10px] leading-none font-medium shrink-0 whitespace-nowrap"
              style={{
                background: active
                  ? 'color-mix(in srgb, var(--accent-indigo) 14%, transparent)'
                  : 'var(--bg-subtle)',
                color: active ? 'var(--accent-indigo)' : 'var(--text-muted)',
              }}
            >
              {opt.badge}
            </span>
          )}
          <span className="truncate">{opt.label}</span>
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          {opt.meta && (
            <span
              className="text-[11px] font-mono-code tabular-nums whitespace-nowrap"
              style={{ color: active ? 'var(--accent-indigo)' : 'var(--text-faint)' }}
            >
              {opt.meta}
            </span>
          )}
          {active && <Check className="w-3.5 h-3.5 shrink-0" />}
        </span>
      </button>
    );
  };

  return (
    <div ref={rootRef} className={`relative w-full ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (!disabled) setOpen((v) => !v);
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left cursor-pointer transition hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
        style={
          open
            ? {
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-ink)',
                boxShadow: 'var(--shadow-card)',
              }
            : {
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-ink)',
                color: selectedOption?.muted ? 'var(--text-muted)' : 'var(--text-ink)',
                boxShadow: 'none',
                ...triggerStyle,
              }
        }
      >
        <span className="flex items-center gap-1.5 min-w-0">
          {selectedOption?.dotColor && (
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ background: selectedOption.dotColor }}
            />
          )}
          {selectedOption?.badge && (
            <span
              className="px-1.5 py-0.5 rounded text-[10px] leading-none font-medium shrink-0 whitespace-nowrap"
              style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
            >
              {selectedOption.badge}
            </span>
          )}
          <span className="truncate font-medium">
            {selectedOption ? selectedOption.label : placeholder ?? ''}
          </span>
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          {selectedOption?.meta && (
            <span
              className="text-[11px] font-mono-code tabular-nums whitespace-nowrap"
              style={{ color: 'var(--text-faint)' }}
            >
              {selectedOption.meta}
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
            style={{ color: 'var(--text-faint)' }}
          />
        </span>
      </button>

      {open && (
        <div
          role="listbox"
          className={`absolute left-0 right-0 z-50 rounded-xl border p-1 ${
            resolvedPlacement === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          }`}
          style={{
            background: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
            boxShadow: 'var(--shadow-float)',
          }}
        >
          {searchable && (
            <div className="relative px-1 pt-1 pb-1.5">
              <Search
                className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-[55%] pointer-events-none"
                style={{ color: 'var(--text-faint)' }}
              />
              <input
                ref={searchInputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder ?? ''}
                className="w-full pl-7 pr-2.5 py-1 rounded-lg text-xs outline-none"
                style={{
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-input)',
                  color: 'var(--text-ink)',
                }}
              />
            </div>
          )}

          <div className="max-h-64 overflow-y-auto space-y-0.5">
            {!hasAnyResults ? (
              <div
                className="px-2.5 py-3 text-center text-[11px]"
                style={{ color: 'var(--text-faint)' }}
              >
                {emptyText ?? ''}
              </div>
            ) : (
              <>
                {filteredOptions.map(renderOptionRow)}

                {filteredGroups.map((group, groupIdx) => {
                  const showDivider = groupIdx > 0 || filteredOptions.length > 0;
                  return (
                    <div
                      key={group.label}
                      className={showDivider ? 'pt-1 mt-1 border-t space-y-0.5' : 'space-y-0.5'}
                      style={showDivider ? { borderColor: 'var(--border-ink)' } : undefined}
                    >
                      <div
                        className="px-2.5 pt-1 pb-0.5 text-[10.5px] font-semibold select-none"
                        style={{ color: 'var(--text-faint)' }}
                      >
                        {group.label}
                      </div>
                      {group.options.map(renderOptionRow)}
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
