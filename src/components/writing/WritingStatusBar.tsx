import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { ManuscriptWordStats } from '../../lib/storyAnalytics';
import { useI18n } from '../../store/SettingsContext';

export interface WritingStatusBarProps {
  wordStats: ManuscriptWordStats;
  targetWords: number;
  sessionNetWords: number;
  todayNetWords: number;
  dailyGoal: number;
  speedPerHour: number;
  peakSpeedPerHour: number;
  activeSeconds: number;
  isActivelyTyping: boolean;
  compact?: boolean;
  placement?: 'top' | 'bottom';
  dashboardOpen: boolean;
  onToggleDashboard: () => void;
  onCloseDashboard: () => void;
  onChangeTargetWords: (nextTarget: number) => void;
  onChangeDailyGoal: (nextGoal: number) => void;
}

const GAUGE_MAX_SPEED = 3000;
const GAUGE_HIGH_SPEED = 2000;
const GAUGE_RADIUS = 86;
const GAUGE_ARC_LENGTH = Math.PI * GAUGE_RADIUS;
const GOAL_MIN = 100;
const GOAL_MAX = 1_000_000;

function formatSignedWords(n: number): string {
  const rounded = Math.round(n);
  if (rounded > 0) return `+${rounded.toLocaleString()}`;
  return rounded.toLocaleString();
}

function formatActiveDuration(
  activeSeconds: number,
  tr: (zh: string, en: string) => string
): string {
  const safe = Math.max(0, Math.floor(activeSeconds));
  if (safe === 0) return tr('0 分钟', '0m');
  if (safe < 60) return tr(`${safe} 秒`, `${safe}s`);
  const totalMinutes = Math.floor(safe / 60);
  if (totalMinutes < 60) {
    return tr(`${totalMinutes} 分钟`, `${totalMinutes}m`);
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (minutes === 0) {
    return tr(`${hours} 小时`, `${hours}h`);
  }
  return tr(`${hours} 小时 ${minutes} 分`, `${hours}h ${minutes}m`);
}

function formatCompactDuration(
  activeSeconds: number,
  tr: (zh: string, en: string) => string
): string {
  const safe = Math.max(0, Math.floor(activeSeconds));
  if (safe < 60) return tr(`${safe}秒`, `${safe}s`);
  const totalMinutes = Math.floor(safe / 60);
  if (totalMinutes < 60) {
    return tr(`${totalMinutes}分钟`, `${totalMinutes}m`);
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (minutes === 0) return tr(`${hours}小时`, `${hours}h`);
  return tr(`${hours}h${minutes}m`, `${hours}h${minutes}m`);
}

interface InlineGoalEditorProps {
  value: number;
  ariaLabel: string;
  title: string;
  onCommit: (nextValue: number) => void;
  onEditingChange?: (editing: boolean) => void;
}

const InlineGoalEditor: React.FC<InlineGoalEditorProps> = ({
  value,
  ariaLabel,
  title,
  onCommit,
  onEditingChange,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cancelledRef = useRef(false);

  const startEditing = useCallback(() => {
    cancelledRef.current = false;
    setDraft(String(Math.max(0, Math.round(value))));
    setEditing(true);
    onEditingChange?.(true);
  }, [value, onEditingChange]);

  useEffect(() => {
    if (!editing) return;
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.select();
  }, [editing]);

  const finishCommit = useCallback(() => {
    setEditing(false);
    onEditingChange?.(false);
    if (cancelledRef.current) {
      cancelledRef.current = false;
      return;
    }
    const cleaned = draft.replace(/[^\d]/g, '');
    const parsed = Number.parseInt(cleaned, 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      const clamped = Math.min(GOAL_MAX, Math.max(GOAL_MIN, parsed));
      if (clamped !== value) {
        onCommit(clamped);
      }
    }
  }, [draft, onCommit, onEditingChange, value]);

  const cancelEditing = useCallback(() => {
    cancelledRef.current = true;
    setEditing(false);
    onEditingChange?.(false);
  }, [onEditingChange]);

  if (editing) {
    return (
      <input
        ref={inputRef}
        type="text"
        inputMode="numeric"
        aria-label={ariaLabel}
        value={draft}
        onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, ''))}
        onBlur={finishCommit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') {
            e.preventDefault();
            finishCommit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            cancelEditing();
          }
        }}
        className="w-16 h-5 px-1.5 rounded border text-[11.5px] font-mono-code tabular-nums text-center focus:outline-none"
        style={{
          background: 'var(--bg-input)',
          borderColor: 'var(--accent-indigo)',
          color: 'var(--text-ink)',
        }}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={startEditing}
      title={title}
      aria-label={ariaLabel}
      className="px-1 py-0.5 -mx-0.5 rounded cursor-pointer transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-indigo)] underline decoration-dotted underline-offset-2"
      style={{
        color: 'var(--text-muted)',
        textDecorationColor: 'var(--border-strong)',
      }}
    >
      {Math.max(0, Math.round(value)).toLocaleString()}
    </button>
  );
};

export const WritingStatusBar: React.FC<WritingStatusBarProps> = React.memo(
  ({
    wordStats,
    targetWords,
    sessionNetWords,
    todayNetWords,
    dailyGoal,
    speedPerHour,
    peakSpeedPerHour,
    activeSeconds,
    isActivelyTyping,
    compact = false,
    placement = 'bottom',
    dashboardOpen,
    onToggleDashboard,
    onCloseDashboard,
    onChangeTargetWords,
    onChangeDailyGoal,
  }) => {
    const { tr } = useI18n();
    const isTop = placement === 'top';
    const popoverRef = useRef<HTMLDivElement | null>(null);
    const triggerRef = useRef<HTMLButtonElement | null>(null);
    const editingGoalRef = useRef(false);

    const handleGoalEditingChange = useCallback((editing: boolean) => {
      editingGoalRef.current = editing;
    }, []);

    useEffect(() => {
      if (!dashboardOpen) return;

      const handleMouseDown = (event: MouseEvent) => {
        const target = event.target as Node | null;
        if (!target) return;
        if (popoverRef.current?.contains(target)) return;
        if (triggerRef.current?.contains(target)) return;
        onCloseDashboard();
      };

      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape' && !editingGoalRef.current) {
          event.preventDefault();
          onCloseDashboard();
        }
      };

      document.addEventListener('mousedown', handleMouseDown);
      document.addEventListener('keydown', handleKeyDown);
      return () => {
        document.removeEventListener('mousedown', handleMouseDown);
        document.removeEventListener('keydown', handleKeyDown);
      };
    }, [dashboardOpen, onCloseDashboard]);

    const safeTarget = Math.max(1, Math.round(targetWords));
    const safeDailyGoal = Math.max(1, Math.round(dailyGoal));
    const chapterRawPct = Math.round((wordStats.total / safeTarget) * 100);
    const chapterBarPct = Math.min(100, Math.max(0, (wordStats.total / safeTarget) * 100));
    const chapterReached = wordStats.total >= safeTarget;

    const dailyRawPct = Math.max(0, Math.round((todayNetWords / safeDailyGoal) * 100));
    const dailyBarPct = Math.min(100, Math.max(0, (todayNetWords / safeDailyGoal) * 100));
    const dailyReached = todayNetWords >= safeDailyGoal;

    const safeSpeed = Math.max(0, Math.round(speedPerHour));
    const safePeak = Math.max(0, Math.round(peakSpeedPerHour));
    const isHighSpeed = safeSpeed >= GAUGE_HIGH_SPEED;
    const gaugeRatio = Math.min(1, Math.max(0, safeSpeed / GAUGE_MAX_SPEED));
    const gaugeDashOffset = GAUGE_ARC_LENGTH * (1 - gaugeRatio);
    const gaugeStrokeColor = isHighSpeed ? 'var(--accent-sage)' : 'var(--accent-indigo)';

    const latinAndNumbers = wordStats.englishWords + wordStats.numberGroups;

    return (
      <div className="relative shrink-0 select-none">
        {/* Speed Dashboard Card (expands downward when placement="top", upward when placement="bottom") */}
        {dashboardOpen && (
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={tr('码字速度仪表盘', 'Typing Speed Dashboard')}
            className={`absolute w-[312px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-96px)] overflow-y-auto rounded-2xl border p-4 space-y-3.5 text-xs select-none ${
              isTop
                ? 'top-full mt-2 right-0 mr-3 z-40'
                : 'bottom-full mb-2 right-3 z-[60]'
            }`}
            style={{
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              boxShadow: 'var(--shadow-float)',
              color: 'var(--text-ink)',
            }}
          >
            {/* Section 1: Paper-ink minimalist semi-circular speed gauge */}
            <div className="space-y-2.5">
              <div className="relative mx-auto w-[220px] h-[120px] flex flex-col items-center justify-end">
                <svg
                  viewBox="0 0 220 120"
                  className="w-full h-full overflow-visible"
                  aria-hidden="true"
                >
                  {/* Background rail */}
                  <path
                    d="M 24 104 A 86 86 0 0 1 196 104"
                    fill="none"
                    stroke="var(--bg-subtle)"
                    strokeWidth="10"
                    strokeLinecap="round"
                  />
                  {/* Hairline inner framing arc */}
                  <path
                    d="M 36 104 A 74 74 0 0 1 184 104"
                    fill="none"
                    stroke="var(--border-ink)"
                    strokeWidth="1"
                    strokeDasharray="2 5"
                  />
                  {/* Active speed arc */}
                  <path
                    d="M 24 104 A 86 86 0 0 1 196 104"
                    fill="none"
                    stroke={gaugeStrokeColor}
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={GAUGE_ARC_LENGTH}
                    strokeDashoffset={gaugeDashOffset}
                    style={{
                      opacity: safeSpeed > 0 ? 1 : 0,
                      transition:
                        'stroke-dashoffset 450ms cubic-bezier(0.22, 1, 0.36, 1), stroke 300ms ease, opacity 200ms ease',
                    }}
                  />
                </svg>

                {/* Centered speed readout */}
                <div className="absolute inset-x-0 bottom-2 flex flex-col items-center pointer-events-none">
                  <span
                    className="font-mono-code tabular-nums text-[28px] font-semibold leading-none tracking-tight transition-colors duration-300"
                    style={{
                      color: isHighSpeed
                        ? 'var(--accent-sage)'
                        : safeSpeed > 0
                          ? 'var(--text-ink)'
                          : 'var(--text-muted)',
                    }}
                  >
                    {safeSpeed.toLocaleString()}
                  </span>
                  <span
                    className="text-[11px] mt-1 tracking-wide"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {tr('字 / 小时', 'chars / hr')}
                  </span>
                </div>
              </div>

              {/* Three minimalist metric cards */}
              <div className="grid grid-cols-3 gap-1.5">
                <div
                  className="rounded-xl px-1.5 py-2 border text-center space-y-1"
                  style={{
                    background: 'var(--bg-subtle)',
                    borderColor: 'var(--border-ink)',
                  }}
                >
                  <div
                    className="text-[10px] leading-none"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {tr('实时状态', 'Status')}
                  </div>
                  <div className="inline-flex items-center justify-center gap-1.5 text-[11.5px] font-medium leading-tight">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        isActivelyTyping ? 'animate-pulse' : ''
                      }`}
                      style={{
                        background: isActivelyTyping
                          ? 'var(--accent-sage)'
                          : 'var(--text-faint)',
                      }}
                    />
                    <span
                      style={{
                        color: isActivelyTyping
                          ? 'var(--accent-sage)'
                          : 'var(--text-muted)',
                      }}
                    >
                      {isActivelyTyping
                        ? tr('码字中', 'Typing')
                        : tr('已暂停', 'Paused')}
                    </span>
                  </div>
                </div>

                <div
                  className="rounded-xl px-1.5 py-2 border text-center space-y-1"
                  style={{
                    background: 'var(--bg-subtle)',
                    borderColor: 'var(--border-ink)',
                  }}
                >
                  <div
                    className="text-[10px] leading-none"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {tr('今日峰值', 'Peak')}
                  </div>
                  <div
                    className="font-mono-code tabular-nums text-[11.5px] font-semibold leading-tight whitespace-nowrap"
                    style={{ color: 'var(--text-ink)' }}
                  >
                    {safePeak > 0 ? (
                      <>
                        {safePeak.toLocaleString()}
                        <span
                          className="text-[9.5px] font-normal ml-0.5"
                          style={{ color: 'var(--text-faint)' }}
                        >
                          {tr('字/时', '/h')}
                        </span>
                      </>
                    ) : (
                      <span style={{ color: 'var(--text-faint)' }}>—</span>
                    )}
                  </div>
                </div>

                <div
                  className="rounded-xl px-1.5 py-2 border text-center space-y-1"
                  style={{
                    background: 'var(--bg-subtle)',
                    borderColor: 'var(--border-ink)',
                  }}
                >
                  <div
                    className="text-[10px] leading-none"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {tr('活跃用时', 'Active')}
                  </div>
                  <div
                    className="font-mono-code tabular-nums text-[11.5px] font-semibold leading-tight whitespace-nowrap"
                    style={{ color: 'var(--text-ink)' }}
                  >
                    {formatActiveDuration(activeSeconds, tr)}
                  </div>
                </div>
              </div>

              {/* Subtle footnote */}
              <p
                className="text-[10.5px] text-center leading-snug m-0"
                style={{ color: 'var(--text-faint)' }}
              >
                {tr(
                  '停手超 1 分钟自动暂停计时 · 自动过滤粘贴',
                  'Auto-pauses after 1 min idle · Pastes excluded'
                )}
              </p>
            </div>

            {/* Section 2: Daily writing goal progress */}
            <div
              className="pt-3 border-t space-y-2"
              style={{ borderColor: 'var(--border-ink)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <div
                  className="inline-flex items-center gap-1 text-[11.5px] font-mono-code tabular-nums min-w-0"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span className="font-sans" style={{ color: 'var(--text-muted)' }}>
                    {tr('今日净增', 'Today')}
                  </span>
                  <span
                    className="font-semibold"
                    style={{
                      color: dailyReached
                        ? 'var(--accent-sage)'
                        : 'var(--text-ink)',
                    }}
                  >
                    {todayNetWords.toLocaleString()}
                  </span>
                  <span style={{ color: 'var(--text-faint)' }}>/</span>
                  <InlineGoalEditor
                    value={safeDailyGoal}
                    ariaLabel={tr('编辑今日码字目标', 'Edit daily writing goal')}
                    title={tr('点击修改今日码字目标', 'Click to edit daily goal')}
                    onCommit={onChangeDailyGoal}
                    onEditingChange={handleGoalEditingChange}
                  />
                  <span className="font-sans" style={{ color: 'var(--text-faint)' }}>
                    {tr('字', 'chars')}
                  </span>
                </div>

                <span
                  className="font-mono-code tabular-nums text-[11px] font-semibold shrink-0"
                  style={{
                    color: dailyReached
                      ? 'var(--accent-sage)'
                      : 'var(--accent-indigo)',
                  }}
                >
                  {dailyRawPct}%
                </span>
              </div>

              <div
                className="w-full h-1.5 rounded-full overflow-hidden"
                style={{ background: 'var(--bg-subtle)' }}
              >
                <div
                  className="h-full rounded-full transition-[width,background-color] duration-300 ease-out"
                  style={{
                    width: `${dailyBarPct}%`,
                    background: dailyReached
                      ? 'var(--accent-sage)'
                      : 'var(--accent-indigo)',
                  }}
                />
              </div>
            </div>

            {/* Section 3: Current chapter word count breakdown (web-novel standard) */}
            <div
              className="pt-3 border-t space-y-2"
              style={{ borderColor: 'var(--border-ink)' }}
            >
              <div className="flex items-center justify-between">
                <span
                  className="text-[11px] font-medium"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {tr('本章字数构成', 'Chapter breakdown')}
                </span>
                <span
                  className="text-[10px]"
                  style={{ color: 'var(--text-faint)' }}
                >
                  {tr('网文标准', 'Web-novel std')}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <div
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border"
                  style={{
                    background: 'var(--bg-subtle)',
                    borderColor: 'var(--border-ink)',
                  }}
                >
                  <span
                    className="text-[11px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {tr('不含标点', 'No punct.')}
                  </span>
                  <span
                    className="font-mono-code tabular-nums text-[11.5px] font-medium"
                    style={{ color: 'var(--text-ink)' }}
                  >
                    {wordStats.withoutPunctuation.toLocaleString()}
                  </span>
                </div>

                <div
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border"
                  style={{
                    background: 'var(--bg-subtle)',
                    borderColor: 'var(--border-ink)',
                  }}
                >
                  <span
                    className="text-[11px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {tr('汉字', 'CJK')}
                  </span>
                  <span
                    className="font-mono-code tabular-nums text-[11.5px] font-medium"
                    style={{ color: 'var(--text-ink)' }}
                  >
                    {wordStats.cjk.toLocaleString()}
                  </span>
                </div>

                <div
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border"
                  style={{
                    background: 'var(--bg-subtle)',
                    borderColor: 'var(--border-ink)',
                  }}
                >
                  <span
                    className="text-[11px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {tr('标点', 'Punct.')}
                  </span>
                  <span
                    className="font-mono-code tabular-nums text-[11.5px] font-medium"
                    style={{ color: 'var(--text-ink)' }}
                  >
                    {wordStats.punctuation.toLocaleString()}
                  </span>
                </div>

                <div
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border"
                  style={{
                    background: 'var(--bg-subtle)',
                    borderColor: 'var(--border-ink)',
                  }}
                >
                  <span
                    className="text-[11px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {tr('英文/数字', 'Latin/Num')}
                  </span>
                  <span
                    className="font-mono-code tabular-nums text-[11.5px] font-medium"
                    style={{ color: 'var(--text-ink)' }}
                  >
                    {latinAndNumbers.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Status Bar (32px / h-8, container-query responsive for split panes) */}
        <div
          className={`@container h-8 min-h-[32px] ${
            isTop ? 'border-b' : 'border-t'
          } flex items-center justify-between gap-1.5 @[560px]:gap-2 text-[12px] font-mono-code tabular-nums whitespace-nowrap ${
            compact ? 'px-2.5' : 'px-2.5 @[560px]:px-3.5'
          }`}
          style={{
            background: isTop
              ? 'color-mix(in srgb, var(--bg-surface) 72%, var(--bg-canvas))'
              : 'var(--bg-surface)',
            borderColor: 'var(--border-ink)',
            color: 'var(--text-muted)',
          }}
        >
          {/* Left: chapter word count, editable target, ultra-thin progress bar, today/session net */}
          <div className="flex items-center gap-1.5 @[560px]:gap-2 min-w-0 flex-1 overflow-hidden">
            <div className="inline-flex items-center gap-1 shrink-0">
              <span
                className="font-medium"
                style={{
                  color: chapterReached
                    ? 'var(--accent-sage)'
                    : 'var(--text-ink)',
                }}
              >
                {wordStats.total.toLocaleString()}
              </span>
              <span style={{ color: 'var(--text-faint)' }}>/</span>
              <InlineGoalEditor
                value={safeTarget}
                ariaLabel={tr('编辑本章目标字数', 'Edit chapter word target')}
                title={tr('点击修改本章目标字数', 'Click to edit chapter word goal')}
                onCommit={onChangeTargetWords}
              />
              <span
                className="font-sans text-[11px]"
                style={{ color: 'var(--text-faint)' }}
              >
                {tr('字', 'w')}
              </span>
            </div>

            {/* 4px rounded progress bar */}
            <div
              className={`${
                compact
                  ? 'hidden @[320px]:block w-9'
                  : 'hidden @[340px]:block w-8 @[460px]:w-10 @[600px]:w-12 @[700px]:w-16'
              } h-1 rounded-full overflow-hidden shrink-0`}
              style={{ background: 'var(--bg-subtle)' }}
              title={tr(
                `本章完成度 ${chapterRawPct}%`,
                `Chapter progress ${chapterRawPct}%`
              )}
              aria-hidden="true"
            >
              <div
                className="h-full rounded-full transition-[width,background-color] duration-300 ease-out"
                style={{
                  width: `${chapterBarPct}%`,
                  background: chapterReached
                    ? 'var(--accent-sage)'
                    : 'var(--accent-indigo)',
                }}
              />
            </div>

            {/* Today & session net words — gracefully revealed by container width */}
            {!compact && (
              <div className="hidden @[480px]:inline-flex items-center gap-2 @[640px]:gap-2.5 min-w-0 truncate">
                <span
                  className="h-3 w-px shrink-0"
                  style={{ background: 'var(--border-ink)' }}
                  aria-hidden="true"
                />

                <span
                  className="inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  title={tr(
                    `今日净增 ${todayNetWords.toLocaleString()} 字`,
                    `Today's net words: ${todayNetWords.toLocaleString()}`
                  )}
                >
                  <span
                    className="font-sans text-[11px]"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {tr('今日', 'Today')}
                  </span>
                  <span
                    className={todayNetWords > 0 ? 'font-medium' : ''}
                    style={{
                      color:
                        todayNetWords > 0
                          ? 'var(--accent-sage)'
                          : 'var(--text-muted)',
                    }}
                  >
                    {formatSignedWords(todayNetWords)}
                  </span>
                </span>

                {sessionNetWords !== 0 && (
                  <span
                    className="hidden @[590px]:inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    title={tr(
                      `本次写作净增 ${sessionNetWords.toLocaleString()} 字`,
                      `Session net words: ${sessionNetWords.toLocaleString()}`
                    )}
                  >
                    <span
                      className="font-sans text-[11px]"
                      style={{ color: 'var(--text-faint)' }}
                    >
                      {tr('本次', 'Session')}
                    </span>
                    <span
                      style={{
                        color:
                          sessionNetWords > 0
                            ? 'var(--text-ink)'
                            : 'var(--text-faint)',
                      }}
                    >
                      {formatSignedWords(sessionNetWords)}
                    </span>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Right: live speed + active time + dashboard trigger capsule */}
          <button
            ref={triggerRef}
            type="button"
            onClick={onToggleDashboard}
            aria-expanded={dashboardOpen}
            aria-haspopup="dialog"
            title={tr('打开码字速度仪表盘', 'Toggle typing speed dashboard')}
            className="h-6 px-2 rounded-full inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-indigo)]"
            style={
              dashboardOpen
                ? {
                    background: 'var(--accent-indigo-soft)',
                    color: 'var(--accent-indigo)',
                  }
                : {
                    background: 'transparent',
                    color: 'var(--text-muted)',
                  }
            }
          >
            {/* Status dot */}
            <span
              aria-hidden="true"
              className={`w-1.5 h-1.5 rounded-full shrink-0 transition-colors duration-300 ${
                isActivelyTyping ? 'animate-pulse' : ''
              }`}
              style={{
                background: isActivelyTyping
                  ? 'var(--accent-sage)'
                  : 'var(--text-faint)',
                boxShadow: isActivelyTyping
                  ? '0 0 0 2.5px var(--accent-sage-soft)'
                  : 'none',
                opacity: isActivelyTyping ? 1 : 0.65,
              }}
            />

            {/* Speed text */}
            {safeSpeed > 0 ? (
              <span
                className="font-medium whitespace-nowrap"
                style={{
                  color: dashboardOpen
                    ? 'var(--accent-indigo)'
                    : isHighSpeed
                      ? 'var(--accent-sage)'
                      : 'var(--text-ink)',
                }}
              >
                {safeSpeed.toLocaleString()}{' '}
                <span
                  className="font-sans text-[11px] font-normal"
                  style={{
                    color: dashboardOpen
                      ? 'var(--accent-indigo)'
                      : 'var(--text-muted)',
                  }}
                >
                  {tr('字/时', 'c/h')}
                </span>
              </span>
            ) : (
              <span
                className="font-sans text-[11.5px] whitespace-nowrap"
                style={{
                  color: dashboardOpen
                    ? 'var(--accent-indigo)'
                    : 'var(--text-faint)',
                }}
              >
                {tr('待命', 'Idle')}
              </span>
            )}

            {/* Active duration */}
            {activeSeconds > 0 && !compact && (
              <>
                <span
                  className="hidden @[420px]:inline text-[10px]"
                  style={{ color: 'var(--text-faint)' }}
                  aria-hidden="true"
                >
                  ·
                </span>
                <span
                  className="hidden @[420px]:inline text-[11px] whitespace-nowrap"
                  style={{
                    color: dashboardOpen
                      ? 'var(--accent-indigo)'
                      : 'var(--text-faint)',
                  }}
                >
                  {formatCompactDuration(activeSeconds, tr)}
                </span>
              </>
            )}

            {isTop ? (
              <ChevronDown
                className={`w-3 h-3 shrink-0 transition-transform duration-200 ${
                  dashboardOpen ? 'rotate-180' : ''
                }`}
                style={{
                  color: dashboardOpen
                    ? 'var(--accent-indigo)'
                    : 'var(--text-faint)',
                }}
              />
            ) : (
              <ChevronUp
                className={`w-3 h-3 shrink-0 transition-transform duration-200 ${
                  dashboardOpen ? 'rotate-180' : ''
                }`}
                style={{
                  color: dashboardOpen
                    ? 'var(--accent-indigo)'
                    : 'var(--text-faint)',
                }}
              />
            )}
          </button>
        </div>
      </div>
    );
  }
);

WritingStatusBar.displayName = 'WritingStatusBar';
