import React from 'react';
import { Minus, Plus, RotateCcw, X } from 'lucide-react';
import type { AppSettings } from '../../store/SettingsContext';

export const WRITING_TYPOGRAPHY_DEFAULTS = {
  editorFontSize: 16,
  writingPrompterFontSize: 14,
  editorLineHeight: 1.85,
  writingMaxWidth: 760,
  writingTypewriterMode: false,
  writingAutoIndent: false,
  writingShowStatusBar: true,
  writingHighlightEntities: true,
} as const;

const FONT_SIZE_MIN = 13;
const FONT_SIZE_MAX = 24;

const PROMPTER_FONT_SIZE_MIN = 12;
const PROMPTER_FONT_SIZE_MAX = 20;

const LINE_HEIGHT_MIN = 1.5;
const LINE_HEIGHT_MAX = 2.2;
const LINE_HEIGHT_STEP = 0.05;

const LINE_HEIGHT_PRESETS: readonly { value: number; zh: string; en: string }[] = [
  { value: 1.6, zh: '紧凑 1.6', en: 'Tight 1.6' },
  { value: 1.85, zh: '舒适 1.85', en: 'Comfy 1.85' },
  { value: 2.05, zh: '宽松 2.05', en: 'Relaxed 2.05' },
];

const WIDTH_OPTIONS: readonly { value: number; zh: string; en: string }[] = [
  { value: 680, zh: '窄 · 680', en: 'S · 680' },
  { value: 760, zh: '中 · 760', en: 'M · 760' },
  { value: 860, zh: '宽 · 860', en: 'L · 860' },
];

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function roundLineHeight(val: number): number {
  return Math.round(clamp(val, LINE_HEIGHT_MIN, LINE_HEIGHT_MAX) * 100) / 100;
}

interface EditorialSliderProps {
  value: number;
  min: number;
  max: number;
  step: number;
  ariaLabel: string;
  valueText?: string;
  onChange: (value: number) => void;
}

const EditorialSlider: React.FC<EditorialSliderProps> = ({
  value,
  min,
  max,
  step,
  ariaLabel,
  valueText,
  onChange,
}) => {
  const clamped = clamp(value, min, max);
  const ratio = max > min ? (clamped - min) / (max - min) : 0;
  const thumbCenter = `calc(8px + (100% - 16px) * ${ratio})`;

  return (
    <div className="relative flex-1 h-7 flex items-center">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={clamped}
        aria-label={ariaLabel}
        aria-valuetext={valueText}
        onChange={(e) => onChange(Number(e.target.value))}
        className="peer absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 m-0 p-0"
        style={{
          WebkitAppearance: 'none',
          appearance: 'none',
          margin: 0,
          padding: 0,
        }}
      />

      {/* Explicit rounded rail + filled progress (never invisible under any Obsidian theme) */}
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
  );
};

interface EditorialSwitchRowProps {
  title: string;
  subtitle: string;
  checked: boolean;
  onToggle: (next: boolean) => void;
}

const EditorialSwitchRow: React.FC<EditorialSwitchRowProps> = ({
  title,
  subtitle,
  checked,
  onToggle,
}) => {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onToggle(!checked)}
      className="w-full flex items-center justify-between gap-3 py-1.5 px-2 -mx-2 rounded-xl text-left cursor-pointer transition hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-indigo)]"
    >
      <span className="min-w-0 flex-1 space-y-0.5">
        <span
          className="block text-[12px] font-medium leading-tight"
          style={{ color: 'var(--text-ink)' }}
        >
          {title}
        </span>
        <span
          className="block text-[10.5px] leading-snug"
          style={{ color: 'var(--text-faint)' }}
        >
          {subtitle}
        </span>
      </span>

      <span
        aria-hidden="true"
        className="relative inline-flex items-center shrink-0 w-9 h-5 rounded-full transition-colors duration-200"
        style={{
          background: checked ? 'var(--accent-indigo)' : 'var(--border-strong)',
        }}
      >
        <span
          className="block w-4 h-4 rounded-full bg-white shadow-sm transition-transform duration-200 ease-out"
          style={{
            transform: checked ? 'translateX(18px)' : 'translateX(2px)',
          }}
        />
      </span>
    </button>
  );
};

export interface WritingTypographyPopoverProps {
  fontSize: number;
  prompterFontSize: number;
  lineHeight: number;
  maxWidth: number;
  typewriterMode: boolean;
  autoIndent: boolean;
  showStatusBar?: boolean;
  showEntityUnderlines?: boolean;
  onChange: (patch: Partial<AppSettings>) => void;
  onChangePrompterFontSize: (size: number) => void;
  onToggleShowStatusBar?: (v: boolean) => void;
  onToggleEntityUnderlines?: (v: boolean) => void;
  onClose: () => void;
  tr: (zh: string, en: string) => string;
}

export const WritingTypographyPopover = React.forwardRef<
  HTMLDivElement,
  WritingTypographyPopoverProps
>(
  (
    {
      fontSize,
      prompterFontSize,
      lineHeight,
      maxWidth,
      typewriterMode,
      autoIndent,
      showStatusBar = true,
      showEntityUnderlines = true,
      onChange,
      onChangePrompterFontSize,
      onToggleShowStatusBar,
      onToggleEntityUnderlines,
      onClose,
      tr,
    },
    ref
  ) => {
    const safeFontSize = clamp(Math.round(fontSize), FONT_SIZE_MIN, FONT_SIZE_MAX);
    const safePrompterFontSize = clamp(
      Math.round(prompterFontSize),
      PROMPTER_FONT_SIZE_MIN,
      PROMPTER_FONT_SIZE_MAX
    );
    const safeLineHeight = roundLineHeight(lineHeight);

    const isModified =
      safeFontSize !== WRITING_TYPOGRAPHY_DEFAULTS.editorFontSize ||
      safePrompterFontSize !== WRITING_TYPOGRAPHY_DEFAULTS.writingPrompterFontSize ||
      Math.abs(safeLineHeight - WRITING_TYPOGRAPHY_DEFAULTS.editorLineHeight) > 0.001 ||
      maxWidth !== WRITING_TYPOGRAPHY_DEFAULTS.writingMaxWidth ||
      typewriterMode !== WRITING_TYPOGRAPHY_DEFAULTS.writingTypewriterMode ||
      autoIndent !== WRITING_TYPOGRAPHY_DEFAULTS.writingAutoIndent ||
      showStatusBar !== WRITING_TYPOGRAPHY_DEFAULTS.writingShowStatusBar ||
      showEntityUnderlines !== WRITING_TYPOGRAPHY_DEFAULTS.writingHighlightEntities;

    const handleReset = () => {
      onChange({
        editorFontSize: WRITING_TYPOGRAPHY_DEFAULTS.editorFontSize,
        writingPrompterFontSize: WRITING_TYPOGRAPHY_DEFAULTS.writingPrompterFontSize,
        editorLineHeight: WRITING_TYPOGRAPHY_DEFAULTS.editorLineHeight,
        writingMaxWidth: WRITING_TYPOGRAPHY_DEFAULTS.writingMaxWidth,
        writingTypewriterMode: WRITING_TYPOGRAPHY_DEFAULTS.writingTypewriterMode,
        writingAutoIndent: WRITING_TYPOGRAPHY_DEFAULTS.writingAutoIndent,
        writingHighlightEntities: WRITING_TYPOGRAPHY_DEFAULTS.writingHighlightEntities,
      });
      onChangePrompterFontSize(WRITING_TYPOGRAPHY_DEFAULTS.writingPrompterFontSize);
      onToggleShowStatusBar?.(WRITING_TYPOGRAPHY_DEFAULTS.writingShowStatusBar);
      onToggleEntityUnderlines?.(WRITING_TYPOGRAPHY_DEFAULTS.writingHighlightEntities);
    };

    const stepperBtnClass =
      'w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer transition hover:bg-[var(--bg-hover)] disabled:opacity-35 disabled:cursor-not-allowed';

    return (
      <div
        ref={ref}
        role="dialog"
        aria-label={tr('排版与写作体验', 'Typography & Focus')}
        className="absolute right-0 top-full mt-2 w-[308px] max-w-[calc(100vw-24px)] rounded-2xl border p-4 space-y-4 z-50 text-xs select-none"
        style={{
          background: 'var(--bg-elevated)',
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--shadow-float)',
          color: 'var(--text-ink)',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-2 pb-2.5 border-b"
          style={{ borderColor: 'var(--border-ink)' }}
        >
          <span
            className="font-serif-editorial font-semibold text-[13px] tracking-tight"
            style={{ color: 'var(--text-ink)' }}
          >
            {tr('排版与写作体验', 'Typography & Focus')}
          </span>

          <div className="flex items-center gap-1.5 shrink-0">
            {isModified && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium cursor-pointer transition hover:opacity-85"
                style={{
                  background: 'var(--accent-indigo-soft)',
                  color: 'var(--accent-indigo)',
                }}
                title={tr('恢复默认排版设置', 'Reset typography to defaults')}
              >
                <RotateCcw className="w-3 h-3" />
                <span>{tr('恢复默认', 'Reset')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
              style={{ color: 'var(--text-faint)' }}
              aria-label={tr('关闭排版面板', 'Close typography panel')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Font size */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span
              className="text-[11.5px] font-medium"
              style={{ color: 'var(--text-muted)' }}
            >
              {tr('正文字号', 'Font size')}
            </span>
            <span
              className="font-mono-code font-semibold text-[11px] px-2 py-0.5 rounded-full leading-none"
              style={{
                background: 'var(--accent-indigo-soft)',
                color: 'var(--accent-indigo)',
              }}
            >
              {safeFontSize}px
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safeFontSize <= FONT_SIZE_MIN}
              onClick={() =>
                onChange({
                  editorFontSize: clamp(safeFontSize - 1, FONT_SIZE_MIN, FONT_SIZE_MAX),
                })
              }
              className={`${stepperBtnClass} font-serif-editorial text-[11px] font-semibold`}
              style={{
                background: 'var(--bg-subtle)',
                borderColor: 'var(--border-ink)',
                color: 'var(--text-ink)',
              }}
              aria-label={tr('减小正文字号', 'Decrease font size')}
              title={tr('减小字号 (-1px)', 'Decrease font size (-1px)')}
            >
              A-
            </button>

            <EditorialSlider
              value={safeFontSize}
              min={FONT_SIZE_MIN}
              max={FONT_SIZE_MAX}
              step={1}
              ariaLabel={tr('正文字号', 'Font size')}
              valueText={`${safeFontSize}px`}
              onChange={(next) =>
                onChange({
                  editorFontSize: clamp(Math.round(next), FONT_SIZE_MIN, FONT_SIZE_MAX),
                })
              }
            />

            <button
              type="button"
              disabled={safeFontSize >= FONT_SIZE_MAX}
              onClick={() =>
                onChange({
                  editorFontSize: clamp(safeFontSize + 1, FONT_SIZE_MIN, FONT_SIZE_MAX),
                })
              }
              className={`${stepperBtnClass} font-serif-editorial text-[11.5px] font-semibold`}
              style={{
                background: 'var(--bg-subtle)',
                borderColor: 'var(--border-ink)',
                color: 'var(--text-ink)',
              }}
              aria-label={tr('增大正文字号', 'Increase font size')}
              title={tr('增大字号 (+1px)', 'Increase font size (+1px)')}
            >
              A+
            </button>
          </div>
        </div>

        {/* Sidebar / Prompter font size */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span
              className="text-[11.5px] font-medium"
              style={{ color: 'var(--text-muted)' }}
            >
              {tr('左侧作战台字号', 'Sidebar font size')}
            </span>
            <span
              className="font-mono-code font-semibold text-[11px] px-2 py-0.5 rounded-full leading-none"
              style={{
                background: 'var(--accent-indigo-soft)',
                color: 'var(--accent-indigo)',
              }}
            >
              {safePrompterFontSize}px
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePrompterFontSize <= PROMPTER_FONT_SIZE_MIN}
              onClick={() =>
                onChangePrompterFontSize(
                  clamp(
                    safePrompterFontSize - 1,
                    PROMPTER_FONT_SIZE_MIN,
                    PROMPTER_FONT_SIZE_MAX
                  )
                )
              }
              className={`${stepperBtnClass} font-serif-editorial text-[11px] font-semibold`}
              style={{
                background: 'var(--bg-subtle)',
                borderColor: 'var(--border-ink)',
                color: 'var(--text-ink)',
              }}
              aria-label={tr('减小左侧作战台字号', 'Decrease sidebar font size')}
              title={tr('减小侧栏字号 (-1px)', 'Decrease sidebar font size (-1px)')}
            >
              A-
            </button>

            <EditorialSlider
              value={safePrompterFontSize}
              min={PROMPTER_FONT_SIZE_MIN}
              max={PROMPTER_FONT_SIZE_MAX}
              step={1}
              ariaLabel={tr('左侧作战台字号', 'Sidebar font size')}
              valueText={`${safePrompterFontSize}px`}
              onChange={(next) =>
                onChangePrompterFontSize(
                  clamp(Math.round(next), PROMPTER_FONT_SIZE_MIN, PROMPTER_FONT_SIZE_MAX)
                )
              }
            />

            <button
              type="button"
              disabled={safePrompterFontSize >= PROMPTER_FONT_SIZE_MAX}
              onClick={() =>
                onChangePrompterFontSize(
                  clamp(
                    safePrompterFontSize + 1,
                    PROMPTER_FONT_SIZE_MIN,
                    PROMPTER_FONT_SIZE_MAX
                  )
                )
              }
              className={`${stepperBtnClass} font-serif-editorial text-[11.5px] font-semibold`}
              style={{
                background: 'var(--bg-subtle)',
                borderColor: 'var(--border-ink)',
                color: 'var(--text-ink)',
              }}
              aria-label={tr('增大左侧作战台字号', 'Increase sidebar font size')}
              title={tr('增大侧栏字号 (+1px)', 'Increase sidebar font size (+1px)')}
            >
              A+
            </button>
          </div>
        </div>

        {/* Line height */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span
              className="text-[11.5px] font-medium"
              style={{ color: 'var(--text-muted)' }}
            >
              {tr('行高', 'Line height')}
            </span>
            <span
              className="font-mono-code font-semibold text-[11px] px-2 py-0.5 rounded-full leading-none"
              style={{
                background: 'var(--accent-indigo-soft)',
                color: 'var(--accent-indigo)',
              }}
            >
              {safeLineHeight.toFixed(2)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safeLineHeight <= LINE_HEIGHT_MIN + 0.001}
              onClick={() =>
                onChange({
                  editorLineHeight: roundLineHeight(safeLineHeight - LINE_HEIGHT_STEP),
                })
              }
              className={stepperBtnClass}
              style={{
                background: 'var(--bg-subtle)',
                borderColor: 'var(--border-ink)',
                color: 'var(--text-ink)',
              }}
              aria-label={tr('减小行高', 'Decrease line height')}
              title={tr('减小行高 (-0.05)', 'Decrease line height (-0.05)')}
            >
              <Minus className="w-3.5 h-3.5" />
            </button>

            <EditorialSlider
              value={safeLineHeight}
              min={LINE_HEIGHT_MIN}
              max={LINE_HEIGHT_MAX}
              step={LINE_HEIGHT_STEP}
              ariaLabel={tr('行高', 'Line height')}
              valueText={safeLineHeight.toFixed(2)}
              onChange={(next) =>
                onChange({ editorLineHeight: roundLineHeight(next) })
              }
            />

            <button
              type="button"
              disabled={safeLineHeight >= LINE_HEIGHT_MAX - 0.001}
              onClick={() =>
                onChange({
                  editorLineHeight: roundLineHeight(safeLineHeight + LINE_HEIGHT_STEP),
                })
              }
              className={stepperBtnClass}
              style={{
                background: 'var(--bg-subtle)',
                borderColor: 'var(--border-ink)',
                color: 'var(--text-ink)',
              }}
              aria-label={tr('增大行高', 'Increase line height')}
              title={tr('增大行高 (+0.05)', 'Increase line height (+0.05)')}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Quick line-height preset tags */}
          <div className="grid grid-cols-3 gap-1.5 pt-0.5">
            {LINE_HEIGHT_PRESETS.map((preset) => {
              const active = Math.abs(safeLineHeight - preset.value) < 0.005;
              return (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => onChange({ editorLineHeight: preset.value })}
                  className={`py-1 px-1.5 rounded-lg border text-[10.5px] whitespace-nowrap cursor-pointer transition ${
                    active
                      ? 'font-semibold'
                      : 'font-medium hover:text-[var(--text-ink)] hover:bg-[var(--bg-hover)]'
                  }`}
                  style={
                    active
                      ? {
                          background: 'var(--accent-indigo-soft)',
                          borderColor:
                            'color-mix(in srgb, var(--accent-indigo) 40%, transparent)',
                          color: 'var(--accent-indigo)',
                        }
                      : {
                          background: 'var(--bg-subtle)',
                          borderColor: 'var(--border-ink)',
                          color: 'var(--text-muted)',
                        }
                  }
                >
                  {tr(preset.zh, preset.en)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Column width segmented selector */}
        <div className="space-y-1.5">
          <span
            className="text-[11.5px] font-medium block"
            style={{ color: 'var(--text-muted)' }}
          >
            {tr('版心宽度', 'Column width')}
          </span>
          <div
            role="radiogroup"
            aria-label={tr('版心宽度', 'Column width')}
            className="grid grid-cols-3 gap-1 p-1 rounded-xl border"
            style={{
              background: 'var(--bg-subtle)',
              borderColor: 'var(--border-ink)',
            }}
          >
            {WIDTH_OPTIONS.map((opt) => {
              const active = maxWidth === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onChange({ writingMaxWidth: opt.value })}
                  className={`py-1.5 px-1 rounded-lg text-[11px] whitespace-nowrap cursor-pointer transition-all ${
                    active
                      ? 'font-semibold'
                      : 'font-medium hover:text-[var(--text-ink)] hover:bg-[var(--bg-hover)]'
                  }`}
                  style={
                    active
                      ? {
                          background: 'var(--accent-indigo)',
                          color: 'var(--text-on-accent, #ffffff)',
                          boxShadow:
                            '0 2px 6px color-mix(in srgb, var(--accent-indigo) 35%, transparent)',
                        }
                      : {
                          background: 'transparent',
                          color: 'var(--text-muted)',
                        }
                  }
                >
                  {tr(opt.zh, opt.en)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Pill toggle switches */}
        <div
          className="pt-3 border-t space-y-1"
          style={{ borderColor: 'var(--border-ink)' }}
        >
          <EditorialSwitchRow
            title={tr('打字机居中滚动', 'Typewriter scroll')}
            subtitle={tr(
              '输入时保持光标在屏幕中央',
              'Keep cursor centered while typing'
            )}
            checked={typewriterMode}
            onToggle={(next) => onChange({ writingTypewriterMode: next })}
          />

          <EditorialSwitchRow
            title={tr('回车自动首行缩进两格', 'Auto-indent new paragraphs')}
            subtitle={tr('新段落自动空两格', 'Indent new paragraphs automatically')}
            checked={autoIndent}
            onToggle={(next) => onChange({ writingAutoIndent: next })}
          />

          <EditorialSwitchRow
            title={tr(
              '显示底部字数与时速栏',
              'Show bottom word count & speed bar'
            )}
            subtitle={tr(
              '展示本章字数进度与实时码字时速',
              'Show chapter word progress and live typing speed'
            )}
            checked={showStatusBar}
            onToggle={(next) => onToggleShowStatusBar?.(next)}
          />

          <EditorialSwitchRow
            title={tr('正文词条波浪线', 'Entity wavy underlines')}
            subtitle={tr(
              '自动标注正文中出现的人物与设定词条',
              'Underline recognized characters & lore entries in prose'
            )}
            checked={showEntityUnderlines}
            onToggle={(next) => onToggleEntityUnderlines?.(next)}
          />
        </div>
      </div>
    );
  }
);

WritingTypographyPopover.displayName = 'WritingTypographyPopover';
