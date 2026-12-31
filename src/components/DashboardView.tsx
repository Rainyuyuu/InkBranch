import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Feather,
  Flag,
  Flame,
  GitBranch,
  Layers,
  PenLine,
  RefreshCw,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  UserX,
  Users,
  Zap,
} from 'lucide-react';
import { getManuscriptBridge } from '../lib/hostBridge';
import {
  computeBookDashboardStats,
  type DashboardActChapterItem,
} from '../lib/storyAnalytics';
import { formatBranchDisplayName, getPlotStatusLabel } from '../lib/storyConstants';
import { normalizeVaultPath } from '../lib/vaultMiniGit';
import {
  loadWritingHistory,
  syncWritingHistoryWithVault,
  type DailyTrendPoint,
  type WritingDailyLogEntry,
} from '../lib/writingMetrics';
import { useInspirations } from '../store/InspirationContext';
import { useNovelCore, useNovelTrash, useWorkbenchUI } from '../store/NovelContext';
import { useI18n, useSettings } from '../store/SettingsContext';
import type { Chapter, RepoSnapshot } from '../types/novel';

function formatActiveDuration(ms: number, isEn: boolean): string {
  const totalMinutes = Math.floor(Math.max(0, ms) / 60_000);
  if (totalMinutes <= 0) return isEn ? '0m' : '0 分钟';
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return isEn ? `${minutes}m` : `${minutes} 分钟`;
  if (minutes === 0) return isEn ? `${hours}h` : `${hours} 小时`;
  return isEn ? `${hours}h ${minutes}m` : `${hours} 小时 ${minutes} 分`;
}

function formatCompactWords(value: number, isEn: boolean): string {
  if (value >= 10_000) {
    return isEn
      ? `${(value / 1000).toFixed(1)}k`
      : `${(value / 10_000).toFixed(value >= 100_000 ? 1 : 2).replace(/\.?0+$/, '')}万`;
  }
  if (value >= 1000 && isEn) {
    return `${(value / 1000).toFixed(1)}k`;
  }
  return value.toLocaleString();
}

function resolveChapterManuscriptPath(
  chap: Chapter,
  currentRepo: RepoSnapshot,
  bridge: ReturnType<typeof getManuscriptBridge>
): string {
  const linked = chap.linkedNotePath?.trim();
  if (linked) return normalizeVaultPath(linked);
  const bookTitle = currentRepo.data.meta.title.trim() || currentRepo.projectName || '未命名作品';
  return normalizeVaultPath(
    bridge.resolveDefaultChapterPath({
      bookTitle,
      chapterTitle: chap.title || '未命名章节',
    })
  );
}

interface WritingTrendChartProps {
  series: DailyTrendPoint[];
  dailyGoal: number;
  todayKey: string;
  isEn: boolean;
  tr: (zh: string, en: string) => string;
}

const WritingTrendChart: React.FC<WritingTrendChartProps> = ({
  series,
  dailyGoal,
  todayKey,
  isEn,
  tr,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const chartWidth = 640;
  const chartHeight = 186;
  const padLeft = 46;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 30;
  const plotWidth = chartWidth - padLeft - padRight;
  const plotHeight = chartHeight - padTop - padBottom;

  const maxDataWords = useMemo(
    () => series.reduce((m, p) => Math.max(m, p.netWords), 0),
    [series]
  );

  const yMax = useMemo(() => {
    const rawMax = Math.max(maxDataWords, dailyGoal, 500);
    // Round up neatly for clean grid lines
    const step = rawMax >= 10000 ? 2000 : rawMax >= 3000 ? 1000 : 500;
    return Math.ceil((rawMax * 1.12) / step) * step;
  }, [maxDataWords, dailyGoal]);

  const toY = (val: number) =>
    padTop + plotHeight - Math.min(1, Math.max(0, val / yMax)) * plotHeight;

  const goalY = toY(dailyGoal);
  const count = Math.max(1, series.length);
  const slotWidth = plotWidth / count;
  const barWidth = Math.max(6, Math.min(24, slotWidth * 0.62));
  const labelStride = count <= 14 ? 2 : 5;

  const activePoint =
    hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < series.length
      ? series[hoveredIdx]
      : series[series.length - 1] ?? null;

  return (
    <div className="space-y-2.5">
      {/* Live hover / today readout strip */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs"
        style={{
          background: 'var(--bg-subtle)',
          border: '1px solid var(--border-ink)',
        }}
      >
        {activePoint ? (
          <>
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono-code font-semibold" style={{ color: 'var(--text-ink)' }}>
                {activePoint.date}
              </span>
              {activePoint.date === todayKey && (
                <span
                  className="text-[10.5px] px-1.5 py-0.5 rounded-md font-semibold"
                  style={{
                    background: 'var(--accent-indigo-soft)',
                    color: 'var(--accent-indigo)',
                  }}
                >
                  {tr('今日', 'Today')}
                </span>
              )}
              {activePoint.metGoal && (
                <span
                  className="inline-flex items-center gap-1 text-[10.5px] px-1.5 py-0.5 rounded-md font-medium"
                  style={{
                    background: 'var(--accent-sage-soft)',
                    color: 'var(--accent-sage)',
                  }}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  {tr('达标', 'Goal met')}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
              <span>
                {tr('净增', 'Net')}{' '}
                <strong className="font-mono-code" style={{ color: 'var(--text-ink)' }}>
                  +{activePoint.netWords.toLocaleString()}
                </strong>{' '}
                {tr('字', 'w')}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3 opacity-70" />
                {formatActiveDuration(activePoint.activeMs, isEn)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Zap className="w-3 h-3 opacity-70" />
                <span className="font-mono-code">
                  {activePoint.peakSpeedPerHour.toLocaleString()}
                </span>
                {tr('字/时', '/h')}
              </span>
            </div>
          </>
        ) : (
          <span style={{ color: 'var(--text-faint)' }}>{tr('暂无码字记录', 'No writing records yet')}</span>
        )}
      </div>

      {/* Lightweight responsive SVG chart */}
      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="w-full h-auto max-h-[210px] block select-none"
          role="img"
          aria-label={tr('每日码字趋势柱状图', 'Daily writing words bar chart')}
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {/* Horizontal grid lines: 0, 50%, 100% */}
          {[0, 0.5, 1].map((ratio) => {
            const val = Math.round(yMax * ratio);
            const y = toY(val);
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={chartWidth - padRight}
                  y2={y}
                  stroke="var(--border-ink)"
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize="10"
                  fill="var(--text-faint)"
                  className="font-mono-code"
                >
                  {formatCompactWords(val, isEn)}
                </text>
              </g>
            );
          })}

          {/* Daily goal dashed line */}
          {dailyGoal > 0 && dailyGoal <= yMax && (
            <g>
              <line
                x1={padLeft}
                y1={goalY}
                x2={chartWidth - padRight}
                y2={goalY}
                stroke="var(--accent-amber)"
                strokeWidth={1.25}
                strokeDasharray="4 4"
                opacity={0.85}
              />
              <text
                x={chartWidth - padRight - 2}
                y={Math.max(padTop + 9, goalY - 4)}
                textAnchor="end"
                fontSize="9.5"
                fill="var(--accent-amber)"
                className="font-mono-code"
              >
                {tr(`目标 ${dailyGoal.toLocaleString()}`, `Goal ${dailyGoal.toLocaleString()}`)}
              </text>
            </g>
          )}

          {/* Bars + interactive hover hit columns */}
          {series.map((point, idx) => {
            const centerX = padLeft + idx * slotWidth + slotWidth / 2;
            const barX = centerX - barWidth / 2;
            const barY = toY(point.netWords);
            const rawHeight = padTop + plotHeight - barY;
            const barHeight = point.netWords > 0 ? Math.max(3, rawHeight) : 2;
            const drawY = padTop + plotHeight - barHeight;
            const isHovered = hoveredIdx === idx;
            const isToday = point.date === todayKey;
            const fillColor =
              point.netWords <= 0
                ? 'var(--border-strong)'
                : point.metGoal
                  ? 'var(--accent-sage)'
                  : 'var(--accent-indigo)';

            const showLabel =
              idx === count - 1 || idx === 0 || idx % labelStride === 0;

            return (
              <g
                key={point.date}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onFocus={() => setHoveredIdx(idx)}
                tabIndex={0}
              >
                {/* Hover column highlight */}
                {isHovered && (
                  <rect
                    x={padLeft + idx * slotWidth + 1}
                    y={padTop}
                    width={Math.max(4, slotWidth - 2)}
                    height={plotHeight}
                    rx={4}
                    fill="var(--bg-hover)"
                    opacity={0.7}
                  />
                )}

                {/* Invisible full-height hit target */}
                <rect
                  x={padLeft + idx * slotWidth}
                  y={padTop}
                  width={slotWidth}
                  height={plotHeight + padBottom}
                  fill="transparent"
                />

                {/* Bar */}
                <rect
                  x={barX}
                  y={drawY}
                  width={barWidth}
                  height={barHeight}
                  rx={point.netWords > 0 ? 3.5 : 1}
                  fill={fillColor}
                  opacity={
                    point.netWords <= 0
                      ? isHovered
                        ? 0.65
                        : 0.35
                      : isHovered || isToday
                        ? 1
                        : 0.82
                  }
                />

                {/* Today marker dot beneath bar */}
                {isToday && (
                  <circle
                    cx={centerX}
                    cy={padTop + plotHeight + 6}
                    r={2.2}
                    fill="var(--accent-indigo)"
                  />
                )}

                {/* X-axis tick label */}
                {showLabel && (
                  <text
                    x={centerX}
                    y={chartHeight - 7}
                    textAnchor="middle"
                    fontSize="10"
                    fill={isToday || isHovered ? 'var(--text-ink)' : 'var(--text-faint)'}
                    fontWeight={isToday || isHovered ? 600 : 400}
                    className="font-mono-code"
                  >
                    {point.label}
                  </text>
                )}
              </g>
            );
          })}

          {maxDataWords === 0 && (
            <text
              x={padLeft + plotWidth / 2}
              y={padTop + plotHeight / 2 + 12}
              textAnchor="middle"
              fontSize="11.5"
              fill="var(--text-muted)"
            >
              {tr(
                `暂无近 ${series.length} 天码字记录 · 在「写作」页码字后自动统计每日净增`,
                `No writing records in the last ${series.length} days · tracked automatically while writing`
              )}
            </text>
          )}
        </svg>
      </div>
    </div>
  );
};

export const DashboardView: React.FC = () => {
  const { locale, isEn, tr } = useI18n();
  const { settings } = useSettings();
  const { items: inspirations, inspirationTrashRecords } = useInspirations();
  const { repo } = useNovelCore();
  const { bookTrashRecords } = useNovelTrash();
  const {
    activeWriteChapterId,
    openChapterInWriter,
    setViewMode,
    setInspector,
    focusViewItem,
    setTrashModalOpen,
    notify,
  } = useWorkbenchUI();

  const [chapterWordMap, setChapterWordMap] = useState<Record<string, number>>({});
  const [writingHistory, setWritingHistory] = useState<WritingDailyLogEntry[]>(() =>
    loadWritingHistory()
  );
  const [refreshing, setRefreshing] = useState(false);
  const [trendRange, setTrendRange] = useState<14 | 30>(14);
  const [chapterFilter, setChapterFilter] = useState<'attention' | 'all'>('attention');
  const [expandedActKeys, setExpandedActKeys] = useState<Record<string, boolean>>({});
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const chapters = useMemo(() => repo?.data.chapters ?? [], [repo?.data.chapters]);
  const projectKey = `${repo?.projectPath ?? 'demo'}::${repo?.currentBranch ?? 'main'}`;

  const chapterPathsSig = useMemo(() => {
    if (!repo) return '';
    const bridge = getManuscriptBridge();
    return `${projectKey}::${chapters
      .map((ch) => `${ch.id}=${resolveChapterManuscriptPath(ch, repo, bridge)}`)
      .join('|')}`;
  }, [chapters, projectKey, repo]);

  const refreshDashboardData = useCallback(
    async (showToast = false) => {
      if (!repo) return;
      setRefreshing(true);
      try {
        const bridge = getManuscriptBridge();
        const pairs = (repo.data.chapters ?? []).map((ch) => ({
          id: ch.id,
          path: resolveChapterManuscriptPath(ch, repo, bridge),
        }));
        const uniquePaths = Array.from(new Set(pairs.map((p) => p.path).filter(Boolean)));

        const [statsByPath, syncedHistory] = await Promise.all([
          uniquePaths.length > 0 ? bridge.statManuscripts(uniquePaths) : Promise.resolve({}),
          syncWritingHistoryWithVault(),
        ]);

        if (!mountedRef.current) return;

        const nextWordMap: Record<string, number> = {};
        for (const pair of pairs) {
          const st = (statsByPath as Record<string, { wordCount: number }>)[pair.path];
          nextWordMap[pair.id] = st?.wordCount ?? 0;
        }
        setChapterWordMap(nextWordMap);
        setWritingHistory(syncedHistory);

        if (showToast) {
          notify(tr('已刷新全书字数与码字记录', 'Refreshed word counts & writing log'), 'success');
        }
      } catch {
        if (showToast) {
          notify(tr('刷新统计数据时出现异常', 'Failed to refresh some stats'), 'error');
        }
      } finally {
        if (mountedRef.current) {
          setRefreshing(false);
        }
      }
    },
    [notify, repo, tr]
  );

  // Load stats & sync writing history on mount / book or chapter change (non-blocking)
  useEffect(() => {
    void refreshDashboardData(false);
  }, [chapterPathsSig, refreshDashboardData]);

  // Subscribe to Vault manuscript events so external edits refresh word counts seamlessly
  useEffect(() => {
    const bridge = getManuscriptBridge();
    if (!bridge.subscribeVaultEvents) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = bridge.subscribeVaultEvents(() => {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void refreshDashboardData(false);
      }, 600);
    });
    return () => {
      unsubscribe();
      if (timer !== null) clearTimeout(timer);
    };
  }, [refreshDashboardData]);

  const stats = useMemo(() => {
    if (!repo) return null;
    return computeBookDashboardStats(
      repo.data,
      chapterWordMap,
      writingHistory,
      settings.writingDailyGoal
    );
  }, [chapterWordMap, repo, settings.writingDailyGoal, writingHistory]);

  // Expand first act by default on initial data load
  useEffect(() => {
    if (!stats || stats.actsProgress.length === 0) return;
    setExpandedActKeys((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      const firstKey = stats.actsProgress[0].actId ?? '__unassigned__';
      return { [firstKey]: true };
    });
  }, [stats]);

  if (!repo || !stats) return null;

  const { data } = repo;
  const activeInspCount = inspirations.filter((i) => !i.archived).length;
  const totalTrashCount = bookTrashRecords.length + inspirationTrashRecords.length;

  // Determine the smartest target chapter for "Continue Writing"
  const continueWritingTarget = (() => {
    if (activeWriteChapterId) {
      const found = stats.allChaptersProgress.find((c) => c.chapterId === activeWriteChapterId);
      if (found) return found;
    }
    if (stats.attentionChapters.length > 0) {
      const firstAtt = stats.attentionChapters[0];
      return { chapterId: firstAtt.chapterId, title: firstAtt.title };
    }
    if (stats.allChaptersProgress.length > 0) {
      const last = stats.allChaptersProgress[stats.allChaptersProgress.length - 1];
      return { chapterId: last.chapterId, title: last.title };
    }
    return null;
  })();

  const handleContinueWriting = () => {
    if (continueWritingTarget) {
      openChapterInWriter(continueWritingTarget.chapterId);
    } else {
      setViewMode('chapters');
    }
  };

  const toggleActExpand = (actKey: string) => {
    setExpandedActKeys((prev) => ({ ...prev, [actKey]: !prev[actKey] }));
  };

  const trendSeries = trendRange === 14 ? stats.trend14Days : stats.trend30Days;
  const maxCharAppearances = Math.max(
    1,
    stats.topCharacters[0]?.appearances ?? 1
  );

  const displayedChapters: Array<
    DashboardActChapterItem & { reason?: 'in-progress' | 'empty' | 'below-target' }
  > =
    chapterFilter === 'attention'
      ? stats.attentionChapters.map((att) => {
          const full = stats.allChaptersProgress.find((c) => c.chapterId === att.chapterId);
          return {
            ...(full ?? {
              chapterId: att.chapterId,
              title: att.title,
              order: att.order,
              actId: null,
              actName: att.actName,
              status: att.status,
              wordCount: att.wordCount,
              targetWords: att.targetWords,
              targetPercent: att.targetPercent,
              sceneCount: 0,
              checkedBeats: 0,
              totalBeats: 0,
              hasLinkedNote: false,
            }),
            reason: att.reason,
          };
        })
      : stats.allChaptersProgress;

  return (
    <div
      className="h-full w-full overflow-y-auto"
      style={{ background: 'var(--bg-canvas)', color: 'var(--text-ink)' }}
    >
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5">
        {/* Top Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b" style={{ borderColor: 'var(--border-ink)' }}>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <div
                className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  background: 'var(--accent-indigo-soft)',
                  color: 'var(--accent-text)',
                }}
              >
                <BarChart3 className="w-4 h-4" />
              </div>
              <h1 className="font-serif-editorial text-xl font-bold tracking-tight truncate">
                {data.meta.title}
              </h1>
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium shrink-0"
                style={{
                  background: 'var(--bg-subtle)',
                  color: 'var(--text-muted)',
                  border: '1px solid var(--border-ink)',
                }}
              >
                <GitBranch className="w-3 h-3" style={{ color: 'var(--accent-indigo)' }} />
                {formatBranchDisplayName(repo.currentBranch, locale)}
              </span>
            </div>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {tr(
                '全书创作统计看板 · 正文字数、每日码字趋势、分卷进度与结构健康度一览',
                'Book analytics dashboard · Word counts, daily writing trends, act progress & story health'
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                void refreshDashboardData(true);
              }}
              disabled={refreshing}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] disabled:opacity-60"
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-ink)',
              }}
              title={tr('重新扫描正文文件字数并同步 Vault 码字记录', 'Re-scan manuscript word counts & sync Vault writing log')}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{tr('刷新字数', 'Refresh')}</span>
            </button>

            <button
              type="button"
              onClick={handleContinueWriting}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer transition hover:opacity-95 shadow-xs"
              style={{ background: 'var(--accent-indigo)' }}
              title={
                continueWritingTarget
                  ? tr(
                      `跳转到《${continueWritingTarget.title}》继续写作`,
                      `Jump to "${continueWritingTarget.title}" to continue writing`
                    )
                  : tr('前往章节编排', 'Go to chapters')
              }
            >
              <PenLine className="w-3.5 h-3.5" />
              <span>{tr('继续写作', 'Continue writing')}</span>
            </button>
          </div>
        </header>

        {/* Row 1: 4 KPI Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {/* KPI 1: Total Book Words */}
          <div
            className="paper-card rounded-2xl p-4 flex flex-col justify-between gap-3"
            style={{ background: 'var(--bg-surface)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                {tr('全书正文总字数', 'Total manuscript words')}
              </span>
              <span
                className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                style={{
                  background: 'var(--accent-indigo-soft)',
                  color: 'var(--accent-text)',
                }}
              >
                <Feather className="w-3.5 h-3.5" />
              </span>
            </div>

            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-serif-editorial text-2xl font-bold tracking-tight font-mono-code">
                  {stats.totalWords.toLocaleString()}
                </span>
                <span className="text-xs" style={{ color: 'var(--text-faint)' }}>
                  {tr('字', 'words')}
                </span>
              </div>
              <div className="mt-2 h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--bg-subtle)' }}>
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.min(100, stats.overallTargetPercent)}%`,
                    background:
                      stats.overallTargetPercent >= 100
                        ? 'var(--accent-sage)'
                        : 'var(--accent-indigo)',
                  }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
              <span>
                {tr(
                  `已写 ${stats.writtenChaptersCount}/${stats.totalChaptersCount} 章`,
                  `${stats.writtenChaptersCount}/${stats.totalChaptersCount} chapters`
                )}
              </span>
              <span className="font-mono-code" style={{ color: 'var(--text-faint)' }}>
                {stats.overallTargetPercent}% ·{' '}
                {tr(
                  `均 ${stats.avgWordsPerWrittenChapter.toLocaleString()}`,
                  `avg ${stats.avgWordsPerWrittenChapter.toLocaleString()}`
                )}
              </span>
            </div>
          </div>

          {/* KPI 2: Today's Writing & Streak */}
          <div
            className="paper-card rounded-2xl p-4 flex flex-col justify-between gap-3"
            style={{ background: 'var(--bg-surface)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                {tr('今日码字', "Today's writing")}
              </span>
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
                style={{
                  background:
                    stats.currentStreak > 0 ? 'var(--accent-amber-soft)' : 'var(--bg-subtle)',
                  color: stats.currentStreak > 0 ? 'var(--accent-amber)' : 'var(--text-faint)',
                }}
                title={tr(
                  `历史最长连续打卡 ${stats.longestStreak} 天`,
                  `Longest streak: ${stats.longestStreak} days`
                )}
              >
                <Flame className="w-3 h-3" />
                {tr(`连打 ${stats.currentStreak} 天`, `${stats.currentStreak}d streak`)}
              </span>
            </div>

            <div>
              <div className="flex items-baseline gap-1.5">
                <span
                  className="font-serif-editorial text-2xl font-bold tracking-tight font-mono-code"
                  style={{
                    color:
                      stats.todayGoalPercent >= 100
                        ? 'var(--accent-sage)'
                        : 'var(--text-ink)',
                  }}
                >
                  +{stats.todayNetWords.toLocaleString()}
                </span>
                <span className="text-xs font-mono-code" style={{ color: 'var(--text-faint)' }}>
                  / {stats.dailyGoal.toLocaleString()}
                </span>
              </div>
              <div className="mt-2 h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--bg-subtle)' }}>
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.min(100, stats.todayGoalPercent)}%`,
                    background:
                      stats.todayGoalPercent >= 100
                        ? 'var(--accent-sage)'
                        : 'var(--accent-indigo)',
                  }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
              <span className="inline-flex items-center gap-1">
                <Zap className="w-3 h-3" style={{ color: 'var(--accent-amber)' }} />
                {tr('峰值', 'Peak')}{' '}
                <span className="font-mono-code">
                  {stats.todayPeakSpeedPerHour.toLocaleString()}
                </span>
                {tr('/时', '/h')}
              </span>
              <span className="inline-flex items-center gap-1" style={{ color: 'var(--text-faint)' }}>
                <Clock className="w-3 h-3" />
                {formatActiveDuration(stats.todayActiveMs, isEn)}
              </span>
            </div>
          </div>

          {/* KPI 3: Outline & Beat Completion */}
          <div
            className="paper-card rounded-2xl p-4 flex flex-col justify-between gap-3 cursor-pointer"
            style={{ background: 'var(--bg-surface)' }}
            onClick={() => setViewMode('scenes')}
            title={tr('前往场景工作台', 'Go to scenes workbench')}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                {tr('大纲推进度', 'Outline progress')}
              </span>
              <span
                className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                style={{
                  background: 'var(--accent-sage-soft)',
                  color: 'var(--accent-sage)',
                }}
              >
                <Target className="w-3.5 h-3.5" />
              </span>
            </div>

            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-serif-editorial text-2xl font-bold tracking-tight font-mono-code">
                  {stats.lockedScenesCount}
                </span>
                <span className="text-xs font-mono-code" style={{ color: 'var(--text-faint)' }}>
                  / {stats.totalScenesCount} {tr('场已完稿', 'scenes written')}
                </span>
              </div>
              <div className="mt-2 h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--bg-subtle)' }}>
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.min(100, stats.beatCompletionPercent)}%`,
                    background: 'var(--accent-sage)',
                  }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
              <span>
                {tr(
                  `桥段 ${stats.checkedBeats}/${stats.totalBeats} (${stats.beatCompletionPercent}%)`,
                  `Beats ${stats.checkedBeats}/${stats.totalBeats} (${stats.beatCompletionPercent}%)`
                )}
              </span>
              {(stats.unchapteredScenesCount > 0 || stats.offscreenScenesCount > 0) && (
                <span
                  className="text-right truncate"
                  style={{ color: 'var(--text-faint)' }}
                  title={tr(
                    '尚未编入章节的节点，可待成文阶段再编排；幕后暗线不计入未编章',
                    'Nodes not yet assigned to chapters can be arranged when drafting; offscreen nodes are excluded'
                  )}
                >
                  {stats.unchapteredScenesCount > 0
                    ? tr(
                        `${stats.unchapteredScenesCount} 待编章`,
                        `${stats.unchapteredScenesCount} pending`
                      )
                    : ''}
                  {stats.unchapteredScenesCount > 0 && stats.offscreenScenesCount > 0 ? ' · ' : ''}
                  {stats.offscreenScenesCount > 0
                    ? tr(
                        `${stats.offscreenScenesCount} 幕后`,
                        `${stats.offscreenScenesCount} offscreen`
                      )
                    : ''}
                </span>
              )}
            </div>
          </div>

          {/* KPI 4: Foreshadowing Health */}
          <div
            className="paper-card rounded-2xl p-4 flex flex-col justify-between gap-3 cursor-pointer"
            style={{ background: 'var(--bg-surface)' }}
            onClick={() => setViewMode('foreshadowing')}
            title={tr('前往伏笔与坑位追踪', 'Go to foreshadowing tracker')}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                {tr('伏笔健康度', 'Foreshadowing health')}
              </span>
              <span
                className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                style={{
                  background:
                    stats.foreshadowingStats.warningCount > 0
                      ? 'var(--accent-vermilion-soft)'
                      : 'var(--accent-sage-soft)',
                  color:
                    stats.foreshadowingStats.warningCount > 0
                      ? 'var(--accent-vermilion)'
                      : 'var(--accent-sage)',
                }}
              >
                <Flag className="w-3.5 h-3.5" />
              </span>
            </div>

            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-serif-editorial text-2xl font-bold tracking-tight font-mono-code">
                  {stats.foreshadowingStats.total > 0
                    ? `${stats.foreshadowingStats.recoveryRate}%`
                    : '—'}
                </span>
                <span className="text-xs" style={{ color: 'var(--text-faint)' }}>
                  {tr('回收率', 'recovery rate')}
                </span>
              </div>
              <div className="mt-2 h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--bg-subtle)' }}>
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.min(100, stats.foreshadowingStats.recoveryRate)}%`,
                    background: 'var(--accent-sage)',
                  }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
              <span>
                {tr(
                  `待回收 ${stats.foreshadowingStats.open} · 已收 ${stats.foreshadowingStats.resolved}`,
                  `Open ${stats.foreshadowingStats.open} · Resolved ${stats.foreshadowingStats.resolved}`
                )}
              </span>
              {stats.foreshadowingStats.warningCount > 0 ? (
                <span
                  className="inline-flex items-center gap-0.5 font-medium"
                  style={{ color: 'var(--accent-vermilion)' }}
                >
                  <AlertTriangle className="w-3 h-3" />
                  {tr(`${stats.foreshadowingStats.warningCount} 异常`, `${stats.foreshadowingStats.warningCount} alerts`)}
                </span>
              ) : (
                <span style={{ color: 'var(--accent-sage)' }}>{tr('无异常', 'Healthy')}</span>
              )}
            </div>
          </div>
        </section>

        {/* Row 2: Writing Trend Chart (left) + Per-Act Progress (right) */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Daily Writing Trend */}
          <div
            className="lg:col-span-7 paper-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4"
            style={{ background: 'var(--bg-surface)' }}
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <TrendingUp className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
                  <h2 className="font-serif-editorial text-sm font-bold truncate">
                    {tr('每日码字趋势', 'Daily writing trend')}
                  </h2>
                </div>

                <div
                  className="inline-flex items-center p-0.5 rounded-xl text-xs shrink-0"
                  style={{
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-ink)',
                  }}
                >
                  {([14, 30] as const).map((days) => {
                    const active = trendRange === days;
                    return (
                      <button
                        key={days}
                        type="button"
                        onClick={() => setTrendRange(days)}
                        className="px-2.5 py-1 rounded-lg text-[11.5px] cursor-pointer transition whitespace-nowrap"
                        style={{
                          background: active ? 'var(--bg-elevated)' : 'transparent',
                          color: active ? 'var(--text-ink)' : 'var(--text-muted)',
                          fontWeight: active ? 600 : 500,
                          border: active
                            ? '1px solid var(--border-ink)'
                            : '1px solid transparent',
                          boxShadow: active ? 'var(--shadow-card)' : 'none',
                        }}
                      >
                        {tr(`近 ${days} 天`, `${days}d`)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                <span>
                  {tr('近 7 日', '7d')}:{' '}
                  <strong className="font-mono-code" style={{ color: 'var(--text-ink)' }}>
                    {stats.last7DaysTotalWords.toLocaleString()}
                  </strong>{' '}
                  {tr(`字（日均 ${stats.last7DaysAvgWords.toLocaleString()}）`, `w (avg ${stats.last7DaysAvgWords.toLocaleString()})`)}
                </span>
                <span>
                  {tr('近 30 日', '30d')}:{' '}
                  <strong className="font-mono-code" style={{ color: 'var(--text-ink)' }}>
                    {stats.last30DaysTotalWords.toLocaleString()}
                  </strong>{' '}
                  {tr(`字（日均 ${stats.last30DaysAvgWords.toLocaleString()}）`, `w (avg ${stats.last30DaysAvgWords.toLocaleString()})`)}
                </span>
                <span>
                  {tr(`最长连打 ${stats.longestStreak} 天`, `Best streak ${stats.longestStreak}d`)}
                </span>
              </div>
            </div>

            <WritingTrendChart
              series={trendSeries}
              dailyGoal={stats.dailyGoal}
              todayKey={stats.todayKey}
              isEn={isEn}
              tr={tr}
            />
          </div>

          {/* Right: Per-Act Word & Scene Progress */}
          <div
            className="lg:col-span-5 paper-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3"
            style={{ background: 'var(--bg-surface)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4" style={{ color: 'var(--accent-indigo)' }} />
                <h2 className="font-serif-editorial text-sm font-bold">
                  {tr('各卷字数与进度', 'Progress by act / volume')}
                </h2>
              </div>
              <span className="text-[11px] font-mono-code" style={{ color: 'var(--text-faint)' }}>
                {tr(`${stats.actsProgress.length} 个分卷`, `${stats.actsProgress.length} acts`)}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto max-h-[300px] space-y-2 pr-0.5">
              {stats.actsProgress.length === 0 ? (
                <div className="py-10 text-center text-xs" style={{ color: 'var(--text-faint)' }}>
                  {tr('尚未创建分卷与章节', 'No acts or chapters created yet')}
                </div>
              ) : (
                stats.actsProgress.map((act) => {
                  const actKey = act.actId ?? '__unassigned__';
                  const expanded = Boolean(expandedActKeys[actKey]);
                  return (
                    <div
                      key={actKey}
                      className="rounded-xl overflow-hidden transition"
                      style={{
                        background: 'var(--bg-subtle)',
                        border: '1px solid var(--border-ink)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => toggleActExpand(actKey)}
                        className="w-full flex flex-col items-stretch h-auto whitespace-normal p-3 text-left cursor-pointer hover:bg-[var(--bg-hover)] transition gap-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {expanded ? (
                              <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-60" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-60" />
                            )}
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ background: act.color }}
                            />
                            <span className="font-semibold text-xs truncate">
                              {act.actId === null ? tr('未分卷', 'Unassigned') : act.actName}
                            </span>
                            {act.timeframe && (
                              <span
                                className="text-[10.5px] truncate hidden sm:inline"
                                style={{ color: 'var(--text-faint)' }}
                              >
                                {act.timeframe}
                              </span>
                            )}
                          </div>
                          <span className="font-mono-code text-xs font-semibold shrink-0">
                            {act.totalWords.toLocaleString()}
                            <span className="text-[10.5px] font-normal ml-0.5" style={{ color: 'var(--text-faint)' }}>
                              {tr('字', 'w')}
                            </span>
                          </span>
                        </div>

                        <div className="space-y-1">
                          <div
                            className="h-1.5 rounded-full overflow-hidden"
                            style={{ background: 'var(--bg-surface)' }}
                          >
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${Math.min(100, act.targetPercent)}%`,
                                background: act.color,
                              }}
                            />
                          </div>
                          <div
                            className="flex items-center justify-between gap-2 text-[11px]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <span>
                              {tr(
                                `${act.writtenChaptersCount}/${act.chapterCount} 章已写 · ${act.lockedSceneCount}/${act.sceneCount} 场完稿`,
                                `${act.writtenChaptersCount}/${act.chapterCount} ch · ${act.lockedSceneCount}/${act.sceneCount} scenes`
                              )}
                            </span>
                            <span className="font-mono-code" style={{ color: 'var(--text-faint)' }}>
                              {tr(`桥段 ${act.beatPercent}%`, `Beats ${act.beatPercent}%`)}
                            </span>
                          </div>
                        </div>
                      </button>

                      {expanded && act.chapters.length > 0 && (
                        <div
                          className="border-t px-2 py-1.5 space-y-0.5"
                          style={{
                            borderColor: 'var(--border-ink)',
                            background: 'var(--bg-surface)',
                          }}
                        >
                          {act.chapters.map((ch) => (
                            <button
                              key={ch.chapterId}
                              type="button"
                              onClick={() => openChapterInWriter(ch.chapterId)}
                              className="w-full h-auto flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs hover:bg-[var(--bg-hover)] cursor-pointer transition text-left"
                            >
                              <span className="truncate min-w-0 flex items-center gap-1.5">
                                <PenLine
                                  className="w-3 h-3 shrink-0 opacity-60"
                                  style={{ color: 'var(--accent-indigo)' }}
                                />
                                <span className="truncate">{ch.title}</span>
                              </span>
                              <span
                                className="font-mono-code text-[11px] shrink-0"
                                style={{
                                  color:
                                    ch.wordCount >= ch.targetWords
                                      ? 'var(--accent-sage)'
                                      : ch.wordCount > 0
                                        ? 'var(--text-muted)'
                                        : 'var(--text-faint)',
                                }}
                              >
                                {ch.wordCount.toLocaleString()} / {ch.targetWords.toLocaleString()}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>

        {/* Row 3: Health Alerts + Chapter Progress List + Story Assets */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Panel A: Health Alerts & Top Characters */}
          <div
            className="lg:col-span-4 paper-card rounded-2xl p-4 sm:p-5 flex flex-col gap-4"
            style={{ background: 'var(--bg-surface)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle
                  className="w-4 h-4"
                  style={{
                    color:
                      stats.foreshadowingAlerts.length + stats.missingLongCharacters.length > 0
                        ? 'var(--accent-vermilion)'
                        : 'var(--accent-sage)',
                  }}
                />
                <h2 className="font-serif-editorial text-sm font-bold">
                  {tr('结构健康与角色脉络', 'Story health & cast')}
                </h2>
              </div>
              <span className="text-[11px] font-mono-code" style={{ color: 'var(--text-faint)' }}>
                {stats.foreshadowingAlerts.length + stats.missingLongCharacters.length}{' '}
                {tr('条提醒', 'alerts')}
              </span>
            </div>

            {/* Alerts area */}
            {stats.foreshadowingAlerts.length === 0 &&
            stats.missingLongCharacters.length === 0 ? (
              <div
                className="flex items-center gap-2.5 p-3 rounded-xl text-xs"
                style={{
                  background: 'var(--accent-sage-soft)',
                  color: 'var(--accent-sage)',
                }}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {tr(
                    '结构健康，暂无异常伏笔或长期掉线角色',
                    'Story structure looks healthy — no foreshadowing or cast alerts'
                  )}
                </span>
              </div>
            ) : (
              <div className="space-y-2 max-h-[200px] overflow-y-auto pr-0.5">
                {stats.foreshadowingAlerts.map((alert) => (
                  <button
                    key={alert.threadId}
                    type="button"
                    onClick={() => {
                      setViewMode('foreshadowing');
                      focusViewItem('foreshadowing', alert.threadId);
                    }}
                    className="w-full flex flex-col items-stretch h-auto whitespace-normal p-2.5 rounded-xl text-left cursor-pointer transition hover:opacity-90 gap-1"
                    style={{
                      background: 'var(--accent-vermilion-soft)',
                      border: '1px solid var(--border-ink)',
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ background: alert.color }}
                      />
                      <span className="text-xs font-semibold truncate">{alert.title}</span>
                      <span
                        className="ml-auto text-[10.5px] shrink-0 font-medium"
                        style={{ color: 'var(--accent-vermilion)' }}
                      >
                        {tr('伏笔异常', 'Thread alert')}
                      </span>
                    </div>
                    <p
                      className="text-[11px] leading-snug line-clamp-2"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {alert.warnings.join('；')}
                    </p>
                  </button>
                ))}

                {stats.missingLongCharacters.map((ch) => (
                  <button
                    key={ch.characterId}
                    type="button"
                    onClick={() => setInspector({ kind: 'character', id: ch.characterId })}
                    className="w-full h-auto p-2.5 rounded-xl text-left cursor-pointer transition hover:bg-[var(--bg-hover)] flex items-center justify-between gap-2"
                    style={{
                      background: 'var(--accent-amber-soft)',
                      border: '1px solid var(--border-ink)',
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <UserX
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: 'var(--accent-amber)' }}
                      />
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ background: ch.color }}
                      />
                      <span className="text-xs font-semibold truncate">{ch.name}</span>
                      {ch.role && (
                        <span
                          className="text-[10.5px] truncate"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {ch.role}
                        </span>
                      )}
                    </div>
                    <span
                      className="text-[11px] font-medium shrink-0"
                      style={{ color: 'var(--accent-amber)' }}
                    >
                      {tr(`掉线 ${ch.trailingGapActs} 卷`, `Away ${ch.trailingGapActs} acts`)}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Top Characters Ranking */}
            <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--border-ink)' }}>
              <div className="flex items-center justify-between text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                <span className="font-medium">{tr('角色出场 TOP 排行', 'Top cast appearances')}</span>
                <button
                  type="button"
                  onClick={() => setViewMode('characters')}
                  className="text-[11px] cursor-pointer hover:underline"
                  style={{ color: 'var(--accent-text)' }}
                >
                  {tr('全部角色', 'All cast')}
                </button>
              </div>
              {stats.topCharacters.length === 0 ? (
                <p className="text-xs py-2" style={{ color: 'var(--text-faint)' }}>
                  {tr('尚未创建角色', 'No characters yet')}
                </p>
              ) : (
                <div className="space-y-1.5">
                  {stats.topCharacters.slice(0, 5).map((ch) => {
                    const pct = Math.round((ch.appearances / maxCharAppearances) * 100);
                    return (
                      <button
                        key={ch.characterId}
                        type="button"
                        onClick={() => setInspector({ kind: 'character', id: ch.characterId })}
                        className="w-full h-auto flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition text-left"
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: ch.color }}
                        />
                        <span className="text-xs font-medium truncate w-20 shrink-0">
                          {ch.name}
                        </span>
                        <div
                          className="flex-1 h-1.5 rounded-full overflow-hidden"
                          style={{ background: 'var(--bg-subtle)' }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${pct}%`, background: ch.color }}
                          />
                        </div>
                        <span
                          className="font-mono-code text-[11px] w-10 text-right shrink-0"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {ch.appearances} {tr('场', 'sc')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Panel B: Chapter Word Target Progress Checklist */}
          <div
            className="lg:col-span-5 paper-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3"
            style={{ background: 'var(--bg-surface)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookMarked className="w-4 h-4" style={{ color: 'var(--accent-indigo)' }} />
                <h2 className="font-serif-editorial text-sm font-bold">
                  {tr('章节字数达标清单', 'Chapter word progress')}
                </h2>
              </div>

              <div
                className="inline-flex items-center p-0.5 rounded-xl text-xs"
                style={{
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-ink)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setChapterFilter('attention')}
                  className="px-2 py-0.5 rounded-lg text-[11px] cursor-pointer transition whitespace-nowrap"
                  style={{
                    background: chapterFilter === 'attention' ? 'var(--bg-elevated)' : 'transparent',
                    color:
                      chapterFilter === 'attention' ? 'var(--text-ink)' : 'var(--text-muted)',
                    fontWeight: chapterFilter === 'attention' ? 600 : 500,
                    border:
                      chapterFilter === 'attention'
                        ? '1px solid var(--border-ink)'
                        : '1px solid transparent',
                    boxShadow: chapterFilter === 'attention' ? 'var(--shadow-card)' : 'none',
                  }}
                >
                  {tr(`待推进 (${stats.attentionChapters.length})`, `Focus (${stats.attentionChapters.length})`)}
                </button>
                <button
                  type="button"
                  onClick={() => setChapterFilter('all')}
                  className="px-2 py-0.5 rounded-lg text-[11px] cursor-pointer transition whitespace-nowrap"
                  style={{
                    background: chapterFilter === 'all' ? 'var(--bg-elevated)' : 'transparent',
                    color: chapterFilter === 'all' ? 'var(--text-ink)' : 'var(--text-muted)',
                    fontWeight: chapterFilter === 'all' ? 600 : 500,
                    border:
                      chapterFilter === 'all'
                        ? '1px solid var(--border-ink)'
                        : '1px solid transparent',
                    boxShadow: chapterFilter === 'all' ? 'var(--shadow-card)' : 'none',
                  }}
                >
                  {tr(`全部 (${stats.totalChaptersCount})`, `All (${stats.totalChaptersCount})`)}
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto max-h-[320px] space-y-1.5 pr-0.5">
              {displayedChapters.length === 0 ? (
                <div className="py-10 text-center text-xs" style={{ color: 'var(--text-faint)' }}>
                  {chapterFilter === 'attention'
                    ? tr('太棒了！当前所有章节均已达成字数目标', 'All chapters have met their word targets!')
                    : tr('暂无章节，前往「章节编排」创建第一章', 'No chapters yet')}
                </div>
              ) : (
                displayedChapters.map((ch) => {
                  const met = ch.wordCount >= ch.targetWords;
                  const reasonBadge =
                    ch.reason === 'in-progress'
                      ? {
                          text: tr('继续推进', 'In progress'),
                          bg: 'var(--accent-indigo-soft)',
                          color: 'var(--accent-text)',
                        }
                      : ch.reason === 'empty'
                        ? {
                            text: tr('空正文', 'Empty'),
                            bg: 'var(--accent-amber-soft)',
                            color: 'var(--accent-amber)',
                          }
                        : ch.reason === 'below-target'
                          ? {
                              text: tr('低字数', 'Short'),
                              bg: 'var(--accent-vermilion-soft)',
                              color: 'var(--accent-vermilion)',
                            }
                          : met
                            ? {
                                text: tr('已达标', 'Met'),
                                bg: 'var(--accent-sage-soft)',
                                color: 'var(--accent-sage)',
                              }
                            : {
                                text: getPlotStatusLabel(ch.status, locale),
                                bg: 'var(--bg-subtle)',
                                color: 'var(--text-muted)',
                              };

                  return (
                    <button
                      key={ch.chapterId}
                      type="button"
                      onClick={() => openChapterInWriter(ch.chapterId)}
                      className="w-full flex flex-col items-stretch h-auto whitespace-normal p-2.5 rounded-xl text-left cursor-pointer transition hover:bg-[var(--bg-hover)] gap-1.5"
                      style={{
                        background: 'var(--bg-subtle)',
                        border: '1px solid var(--border-ink)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="font-mono-code text-[10.5px] shrink-0"
                            style={{ color: 'var(--text-faint)' }}
                          >
                            #{ch.order + 1}
                          </span>
                          <span className="text-xs font-semibold truncate">{ch.title}</span>
                          <span
                            className="text-[10.5px] truncate hidden sm:inline"
                            style={{ color: 'var(--text-faint)' }}
                          >
                            {ch.actName}
                          </span>
                        </div>
                        <span
                          className="text-[10.5px] px-1.5 py-0.5 rounded-md font-medium shrink-0"
                          style={{ background: reasonBadge.bg, color: reasonBadge.color }}
                        >
                          {reasonBadge.text}
                        </span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <div
                          className="flex-1 h-1.5 rounded-full overflow-hidden"
                          style={{ background: 'var(--bg-surface)' }}
                        >
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${Math.min(100, ch.targetPercent)}%`,
                              background: met ? 'var(--accent-sage)' : 'var(--accent-indigo)',
                            }}
                          />
                        </div>
                        <span
                          className="font-mono-code text-[11px] shrink-0"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {ch.wordCount.toLocaleString()} / {ch.targetWords.toLocaleString()}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Panel C: Story Assets Overview */}
          <div
            className="lg:col-span-3 paper-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3"
            style={{ background: 'var(--bg-surface)' }}
          >
            <h2 className="font-serif-editorial text-sm font-bold">
              {tr('全局创作资产速览', 'Story assets')}
            </h2>

            <div className="grid grid-cols-2 lg:grid-cols-1 gap-2 flex-1">
              {[
                {
                  key: 'characters',
                  icon: Users,
                  label: tr('角色档案', 'Characters'),
                  value: stats.assetCounts.characters,
                  sub: tr(`${stats.assetCounts.relations} 条关系`, `${stats.assetCounts.relations} links`),
                  accent: 'var(--accent-indigo)',
                  soft: 'var(--accent-indigo-soft)',
                  onClick: () => setViewMode('characters'),
                },
                {
                  key: 'world',
                  icon: BookOpen,
                  label: tr('世界观设定', 'Worldbuilding'),
                  value: stats.assetCounts.worldEntries,
                  sub: tr('设定词条与地图', 'Codex & maps'),
                  accent: 'var(--accent-sage)',
                  soft: 'var(--accent-sage-soft)',
                  onClick: () => setViewMode('world'),
                },
                {
                  key: 'inspirations',
                  icon: Sparkles,
                  label: tr('灵感素材库', 'Inspirations'),
                  value: activeInspCount,
                  sub: tr('跨作品全局可用', 'Cross-book sparks'),
                  accent: 'var(--accent-amber)',
                  soft: 'var(--accent-amber-soft)',
                  onClick: () => setViewMode('inspirations'),
                },
                {
                  key: 'branches',
                  icon: GitBranch,
                  label: tr('剧情分支与里程碑', 'Branches & milestones'),
                  value: repo.branches.length,
                  sub: tr(`${repo.commits.length} 个里程碑`, `${repo.commits.length} milestones`),
                  accent: 'var(--accent-indigo)',
                  soft: 'var(--accent-indigo-soft)',
                  onClick: () => setViewMode('branches'),
                },
                {
                  key: 'trash',
                  icon: Trash2,
                  label: tr('废稿箱', 'Trash & Scraps'),
                  value: totalTrashCount,
                  sub:
                    totalTrashCount > 0
                      ? tr('可随时一键还原', 'Restorable items')
                      : tr('当前为空', 'Empty'),
                  accent: totalTrashCount > 0 ? 'var(--accent-amber)' : 'var(--text-muted)',
                  soft: totalTrashCount > 0 ? 'var(--accent-amber-soft)' : 'var(--bg-subtle)',
                  onClick: () => setTrashModalOpen(true),
                },
              ].map((tile) => {
                const Icon = tile.icon;
                return (
                  <button
                    key={tile.key}
                    type="button"
                    onClick={tile.onClick}
                    className="h-auto whitespace-normal flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl cursor-pointer transition hover:bg-[var(--bg-hover)] text-left"
                    style={{
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-ink)',
                    }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                        style={{ background: tile.soft, color: tile.accent }}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{tile.label}</div>
                        <div
                          className="text-[10.5px] truncate"
                          style={{ color: 'var(--text-faint)' }}
                        >
                          {tile.sub}
                        </div>
                      </div>
                    </div>
                    <span
                      className="font-mono-code text-sm font-bold shrink-0"
                      style={{ color: 'var(--text-ink)' }}
                    >
                      {tile.value}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

export default DashboardView;
