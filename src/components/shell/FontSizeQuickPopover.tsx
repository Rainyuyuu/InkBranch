import React, { useEffect, useRef } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { DEFAULT_SETTINGS, useSettings } from '../../store/SettingsContext';

const UI_FONT_SIZE_MIN = 12;
const UI_FONT_SIZE_MAX = 20;
const UI_FONT_SIZE_DEFAULT = DEFAULT_SETTINGS.fontSize;

function clampFontSize(value: number): number {
  if (!Number.isFinite(value)) return UI_FONT_SIZE_DEFAULT;
  return Math.min(UI_FONT_SIZE_MAX, Math.max(UI_FONT_SIZE_MIN, Math.round(value)));
}

export interface FontSizeQuickPopoverProps {
  open: boolean;
  onClose: () => void;
  triggerRef?: React.RefObject<HTMLElement | null>;
  placement?: 'bottom-right' | 'bottom-right-inset' | 'top-left' | 'top-right';
  className?: string;
}

export const FontSizeQuickPopover: React.FC<FontSizeQuickPopoverProps> = ({
  open,
  onClose,
  triggerRef,
  placement = 'bottom-right',
  className = '',
}) => {
  const { settings, updateSettings, tr } = useSettings();
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent | PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (triggerRef?.current?.contains(target)) return;
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, onClose, triggerRef]);

  if (!open) return null;

  const safeFontSize = clampFontSize(settings.fontSize);
  const isModified = safeFontSize !== UI_FONT_SIZE_DEFAULT;
  const ratio =
    UI_FONT_SIZE_MAX > UI_FONT_SIZE_MIN
      ? (safeFontSize - UI_FONT_SIZE_MIN) / (UI_FONT_SIZE_MAX - UI_FONT_SIZE_MIN)
      : 0;
  const thumbCenter = `calc(8px + (100% - 16px) * ${ratio})`;

  const placementClass =
    placement === 'top-left'
      ? 'bottom-full mb-2 left-0'
      : placement === 'top-right'
        ? 'bottom-full mb-2 right-0'
        : placement === 'bottom-right-inset'
          ? 'top-full mt-1.5 right-2'
          : 'top-full mt-2 right-0';

  const setFontSize = (next: number) => {
    updateSettings({ fontSize: clampFontSize(next) });
  };

  const stepperBtnClass =
    'w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer transition hover:bg-[var(--bg-hover)] disabled:opacity-35 disabled:cursor-not-allowed';

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={tr('界面内容字号', 'Interface Font Size')}
      className={`absolute ${placementClass} w-[296px] max-w-[calc(100vw-20px)] rounded-2xl border p-3.5 space-y-3 z-50 text-xs select-none ink-shell-fixed-font ${className}`}
      style={{
        background: 'var(--bg-elevated)',
        borderColor: 'var(--border-strong)',
        boxShadow: 'var(--shadow-float)',
        color: 'var(--text-ink)',
      }}
    >
      {/* Header: title + current value + reset + close */}
      <div
        className="flex items-center justify-between gap-2 pb-2.5 border-b"
        style={{ borderColor: 'var(--border-ink)' }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="font-serif-editorial font-semibold text-[13px] tracking-tight truncate"
            style={{ color: 'var(--text-ink)' }}
          >
            {tr('界面内容字号', 'Interface Font Size')}
          </span>
          <span
            className="font-mono-code font-semibold text-[11px] px-2 py-0.5 rounded-full leading-none shrink-0"
            style={{
              background: 'var(--accent-indigo-soft)',
              color: 'var(--accent-indigo)',
            }}
          >
            {safeFontSize}px
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={!isModified}
            onClick={() => setFontSize(UI_FONT_SIZE_DEFAULT)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium cursor-pointer transition hover:opacity-85 disabled:opacity-40 disabled:cursor-not-allowed"
            style={
              isModified
                ? {
                    background: 'var(--accent-indigo-soft)',
                    color: 'var(--accent-indigo)',
                  }
                : {
                    background: 'var(--bg-subtle)',
                    color: 'var(--text-faint)',
                  }
            }
            title={tr(
              `恢复默认字号 (${UI_FONT_SIZE_DEFAULT}px)`,
              `Reset to default (${UI_FONT_SIZE_DEFAULT}px)`
            )}
          >
            <RotateCcw className="w-3 h-3" />
            <span>{tr('恢复默认', 'Reset')}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
            style={{ color: 'var(--text-faint)' }}
            aria-label={tr('关闭字号面板', 'Close font size panel')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Stepper + custom track slider */}
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={safeFontSize <= UI_FONT_SIZE_MIN}
            onClick={() => setFontSize(safeFontSize - 1)}
            className={`${stepperBtnClass} font-serif-editorial text-[11px] font-semibold`}
            style={{
              background: 'var(--bg-subtle)',
              borderColor: 'var(--border-ink)',
              color: 'var(--text-ink)',
            }}
            aria-label={tr('减小界面内容字号', 'Decrease interface font size')}
            title={tr('减小字号 (-1px)', 'Decrease font size (-1px)')}
          >
            A-
          </button>

          <div className="relative flex-1 h-7 flex items-center">
            <input
              type="range"
              min={UI_FONT_SIZE_MIN}
              max={UI_FONT_SIZE_MAX}
              step={1}
              value={safeFontSize}
              aria-label={tr('界面内容字号', 'Interface Font Size')}
              aria-valuetext={`${safeFontSize}px`}
              onChange={(e) => setFontSize(Number(e.target.value))}
              className="peer absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 m-0 p-0"
              style={{
                WebkitAppearance: 'none',
                appearance: 'none',
                margin: 0,
                padding: 0,
              }}
            />

            {/* Explicit rounded rail + filled progress (never hidden by Obsidian theme styles) */}
            <div
              aria-hidden="true"
              className="relative w-full h-1.5 rounded-full overflow-hidden pointer-events-none"
              style={{
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-ink)',
                boxShadow: 'inset 0 1px 1.5px rgba(0, 0, 0, 0.08)',
              }}
            >
              <div
                className="absolute inset-y-0 left-0 rounded-full"
                style={{
                  width: thumbCenter,
                  background: 'var(--accent-indigo)',
                }}
              />
            </div>

            {/* Crisp centered thumb dot */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-white border-2 shadow-sm transition-transform duration-150 peer-hover:scale-110 peer-active:scale-115 peer-focus-visible:scale-110 peer-focus-visible:ring-4 peer-focus-visible:ring-[var(--accent-indigo-soft)]"
              style={{
                left: thumbCenter,
                borderColor: 'var(--accent-indigo)',
                boxShadow: '0 1px 3px rgba(15, 23, 42, 0.22)',
              }}
            />
          </div>

          <button
            type="button"
            disabled={safeFontSize >= UI_FONT_SIZE_MAX}
            onClick={() => setFontSize(safeFontSize + 1)}
            className={`${stepperBtnClass} font-serif-editorial text-[11.5px] font-semibold`}
            style={{
              background: 'var(--bg-subtle)',
              borderColor: 'var(--border-ink)',
              color: 'var(--text-ink)',
            }}
            aria-label={tr('增大界面内容字号', 'Increase interface font size')}
            title={tr('增大字号 (+1px)', 'Increase font size (+1px)')}
          >
            A+
          </button>
        </div>

        <div
          className="flex items-center justify-between px-9 text-[10px] font-mono-code"
          style={{ color: 'var(--text-faint)' }}
        >
          <span>{UI_FONT_SIZE_MIN}px</span>
          <span>
            {UI_FONT_SIZE_DEFAULT}px {tr('默认', 'Default')}
          </span>
          <span>{UI_FONT_SIZE_MAX}px</span>
        </div>
      </div>

      {/* Scope note */}
      <p
        className="text-[11px] leading-relaxed pt-2.5 border-t"
        style={{
          borderColor: 'var(--border-ink)',
          color: 'var(--text-muted)',
        }}
      >
        {tr(
          '适用于场景、设定、角色、细纲、伏笔与灵感等页面；正文与作战台字号可在写作页 Aa 中单独调节。',
          'Applies to Scenes, World, Characters, Outlines, Foreshadowing, and Sparks; editor & prompter sizes can be tuned separately via Writing Aa.'
        )}
      </p>
    </div>
  );
};
