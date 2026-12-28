import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  CircleDashed,
  ClipboardCheck,
  Download,
  ExternalLink,
  Flag,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  computeForeshadowingStats,
  generatePreWritingChecklistMarkdown,
  generateStoryBibleMarkdown,
} from '../lib/markdownExport';
import { repoClient } from '../lib/repoClient';
import { analyzeForeshadowing, getChronologicalScenes } from '../lib/storyAnalytics';
import { useNovel } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import type { ForeshadowingKind, ForeshadowingStatus } from '../types/novel';
import { useConfirm } from './ConfirmDialog';
import { MentionTextarea } from './MentionField';

const STATUS_META: Record<ForeshadowingStatus, { label: string; color: string; bg: string }> = {
  open: { label: '待回收', color: 'var(--accent-vermilion)', bg: 'var(--accent-vermilion-soft)' },
  resolved: { label: '已回收', color: 'var(--accent-sage)', bg: 'var(--accent-sage-soft)' },
  dropped: { label: '已废弃', color: 'var(--text-faint)', bg: 'var(--bg-subtle)' },
};

const KIND_META: Record<ForeshadowingKind, { label: string; color: string; bg: string }> = {
  plant: { label: '埋坑', color: '#B84333', bg: 'rgba(184, 67, 51, 0.12)' },
  hint: { label: '推进', color: '#A87124', bg: 'rgba(168, 113, 36, 0.14)' },
  payoff: { label: '回收', color: '#436E5A', bg: 'rgba(67, 110, 90, 0.14)' },
};

const THREAD_COLORS = ['#B84333', '#A87124', '#2B4C7E', '#436E5A', '#735D78', '#2E6F7E'];

export const ForeshadowingView: React.FC = () => {
  const confirm = useConfirm();
  const { locale, tr } = useI18n();
  const {
    repo,
    addForeshadowing,
    updateForeshadowing,
    deleteForeshadowing,
    addForeshadowingMilestone,
    updateForeshadowingMilestone,
    deleteForeshadowingMilestone,
    setInspector,
    setViewMode,
    notify,
  } = useNovel();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | ForeshadowingStatus | 'warning'>('all');
  const [search, setSearch] = useState('');

  // Add milestone quick state
  const [newSceneId, setNewSceneId] = useState('');
  const [newKind, setNewKind] = useState<ForeshadowingKind>('plant');
  const [newNote, setNewNote] = useState('');

  const data = repo?.data;
  const threads = data?.foreshadowings ?? [];

  const chronoScenes = useMemo(() => (data ? getChronologicalScenes(data) : []), [data]);
  const actMap = useMemo(() => new Map((data?.acts ?? []).map((a) => [a.id, a.name])), [data]);

  const analyzedMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof analyzeForeshadowing>>();
    if (!data) return map;
    for (const t of threads) {
      map.set(t.id, analyzeForeshadowing(t, data));
    }
    return map;
  }, [data, threads]);

  if (!data) return null;

  const stats = computeForeshadowingStats(data);
  const openCount = stats.open;
  const resolvedCount = stats.resolved;
  const warningCount = stats.warningCount;

  const handleCopyChecklist = () => {
    const md = generatePreWritingChecklistMarkdown(data, repo?.currentBranch || 'main', locale);
    void navigator.clipboard
      .writeText(md)
      .then(() => {
        notify(
          tr(
            '已复制「写前未填坑速览 & 人物防掉线提醒」到剪贴板',
            'Copied Pre-Writing Checklist & Character Reminders to clipboard'
          ),
          'success'
        );
      })
      .catch(() => {
        notify(tr('复制失败，请检查剪贴板权限', 'Copy failed — check clipboard permissions'), 'error');
      });
  };

  const handleExportStoryBible = () => {
    const md = generateStoryBibleMarkdown(data, repo?.currentBranch || 'main', locale);
    const filename =
      locale === 'en'
        ? `${data.meta.title || 'Novel'}-StoryBible.md`
        : `${data.meta.title || '未命名作品'}-设定集与写前复盘.md`;
    void repoClient
      .exportMarkdown(repo?.projectPath ?? null, md, filename)
      .then((savedPath) => {
        notify(
          savedPath
            ? tr(`已导出整书设定集与出场节奏复盘：${savedPath}`, `Exported Story Bible: ${savedPath}`)
            : tr('已导出整书设定集 Markdown', 'Exported Story Bible Markdown'),
          'success'
        );
      })
      .catch(() => {
        notify(tr('导出设定集失败', 'Failed to export Story Bible'), 'error');
      });
  };

  const q = search.trim().toLowerCase();
  const filteredThreads = threads.filter((t) => {
    const health = analyzedMap.get(t.id);
    if (statusFilter === 'warning') {
      if (!health || health.warnings.length === 0) return false;
    } else if (statusFilter !== 'all' && t.status !== statusFilter) {
      return false;
    }
    if (q) {
      const hit =
        t.title.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q) ||
        t.authorNote.toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });

  const activeThread =
    filteredThreads.find((t) => t.id === selectedId) ??
    threads.find((t) => t.id === selectedId) ??
    filteredThreads[0] ??
    null;

  const activeHealth = activeThread ? analyzedMap.get(activeThread.id) ?? null : null;

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Top Bar */}
      <header
        className="h-12 px-5 border-b flex items-center justify-between gap-3 shrink-0"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="font-serif-editorial font-semibold text-[15px] tracking-tight flex items-center gap-2 shrink-0">
            <Flag className="w-4 h-4" style={{ color: 'var(--accent-vermilion)' }} />
            {tr('伏笔与坑位', 'Foreshadowing')}
          </h2>
          {stats.total - stats.dropped > 0 && (
            <span
              className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0"
              style={{
                background: 'var(--accent-sage-soft)',
                color: 'var(--accent-sage)',
              }}
              title={tr(
                `有效伏笔 ${stats.total - stats.dropped} 条，已回收 ${stats.resolved} 条`,
                `${stats.resolved} of ${stats.total - stats.dropped} active threads resolved`
              )}
            >
              {tr(`回收率 ${stats.recoveryRate}%`, `Resolved ${stats.recoveryRate}%`)}
            </span>
          )}
          <div className="flex items-center gap-1 text-xs">
            <button
              onClick={() => setStatusFilter('all')}
              className="px-2.5 py-1 rounded-lg cursor-pointer transition"
              style={{
                background: statusFilter === 'all' ? 'var(--bg-subtle)' : 'transparent',
                color: statusFilter === 'all' ? 'var(--text-ink)' : 'var(--text-muted)',
                fontWeight: statusFilter === 'all' ? 600 : 400,
              }}
            >
              {tr(`全部 ${threads.length}`, `All ${threads.length}`)}
            </button>
            <button
              onClick={() => setStatusFilter('open')}
              className="px-2.5 py-1 rounded-lg cursor-pointer transition"
              style={{
                background: statusFilter === 'open' ? 'var(--accent-vermilion-soft)' : 'transparent',
                color: statusFilter === 'open' ? 'var(--accent-vermilion)' : 'var(--text-muted)',
                fontWeight: statusFilter === 'open' ? 600 : 400,
              }}
            >
              {tr(`待回收 ${openCount}`, `Open ${openCount}`)}
            </button>
            <button
              onClick={() => setStatusFilter('resolved')}
              className="px-2.5 py-1 rounded-lg cursor-pointer transition"
              style={{
                background: statusFilter === 'resolved' ? 'var(--accent-sage-soft)' : 'transparent',
                color: statusFilter === 'resolved' ? 'var(--accent-sage)' : 'var(--text-muted)',
                fontWeight: statusFilter === 'resolved' ? 600 : 400,
              }}
            >
              {tr(`已回收 ${resolvedCount}`, `Resolved ${resolvedCount}`)}
            </button>
            {warningCount > 0 && (
              <button
                onClick={() => setStatusFilter('warning')}
                className="px-2.5 py-1 rounded-lg cursor-pointer transition flex items-center gap-1"
                style={{
                  background: statusFilter === 'warning' ? 'var(--accent-amber-soft)' : 'transparent',
                  color: 'var(--accent-amber)',
                  fontWeight: statusFilter === 'warning' ? 600 : 500,
                }}
              >
                <AlertTriangle className="w-3 h-3" /> {tr(`异常 ${warningCount}`, `Alerts ${warningCount}`)}
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs"
            style={{ background: 'var(--bg-subtle)' }}
          >
            <Search className="w-3.5 h-3.5" style={{ color: 'var(--text-faint)' }} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr('搜索伏笔…', 'Search threads…')}
              className="bg-transparent outline-none w-32 text-xs border-0 !shadow-none"
            />
          </div>
          <button
            type="button"
            onClick={handleCopyChecklist}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition hover:bg-[var(--bg-hover)]"
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-ink)',
              color: 'var(--text-ink)',
            }}
            title={tr(
              '一键复制「待回收伏笔 + 异常预警 + 人物掉线提醒」写前速览',
              'Copy unresolved threads & character absence checklist'
            )}
          >
            <ClipboardCheck className="w-3.5 h-3.5" style={{ color: 'var(--accent-sage)' }} />
            <span className="hidden lg:inline">{tr('复制未填坑速览', 'Copy Checklist')}</span>
          </button>
          <button
            type="button"
            onClick={handleExportStoryBible}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition hover:bg-[var(--bg-hover)]"
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-ink)',
              color: 'var(--text-ink)',
            }}
            title={tr(
              '导出整书设定集 Markdown（含伏笔回收率、人物出场节奏矩阵、角色档案与世界观百科）',
              'Export Story Bible Markdown (recovery rate, character pacing matrix, codex & threads)'
            )}
          >
            <Download className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
            <span className="hidden xl:inline">{tr('导出整书设定集', 'Export Story Bible')}</span>
          </button>
          <button
            onClick={() => {
              const created = addForeshadowing();
              if (created) setSelectedId(created.id);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer transition hover:opacity-95 shadow-xs"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <Plus className="w-3.5 h-3.5" /> {tr('新建伏笔', 'New Thread')}
          </button>
        </div>
      </header>

      {/* Split Workspace */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: Thread List */}
        <aside
          className="w-80 shrink-0 border-r overflow-y-auto p-3 space-y-2"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-canvas)' }}
        >
          {filteredThreads.length === 0 ? (
            <div className="text-center py-12 px-4 space-y-2">
              <CircleDashed className="w-7 h-7 mx-auto opacity-30" />
              <p className="text-xs" style={{ color: 'var(--text-faint)' }}>
                暂无符合条件的伏笔记录
              </p>
            </div>
          ) : (
            filteredThreads.map((t) => {
              const health = analyzedMap.get(t.id);
              const meta = STATUS_META[t.status];
              const isSelected = activeThread?.id === t.id;
              const plantCount = t.milestones.filter((m) => m.kind === 'plant').length;
              const payoffCount = t.milestones.filter((m) => m.kind === 'payoff').length;

              return (
                <button
                  key={t.id}
                  onClick={() => setSelectedId(t.id)}
                  className="w-full text-left p-3 rounded-xl border transition cursor-pointer space-y-1.5 relative overflow-hidden"
                  style={{
                    background: isSelected ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                    borderColor: isSelected ? t.color : 'var(--border-ink)',
                    boxShadow: isSelected ? '0 4px 14px rgba(0,0,0,0.06)' : 'none',
                  }}
                >
                  <div
                    className="absolute left-0 top-0 bottom-0 w-1"
                    style={{ background: t.color }}
                  />
                  <div className="flex items-start justify-between gap-2 pl-1.5">
                    <span className="font-serif-editorial font-semibold text-xs leading-snug">
                      {t.title}
                    </span>
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0 font-medium"
                      style={{ background: meta.bg, color: meta.color }}
                    >
                      {meta.label}
                    </span>
                  </div>
                  {t.summary && (
                    <p
                      className="text-[11px] line-clamp-2 pl-1.5 leading-relaxed"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {t.summary}
                    </p>
                  )}
                  <div className="flex items-center justify-between text-[10.5px] pl-1.5 pt-0.5">
                    <span style={{ color: 'var(--text-faint)' }}>
                      埋坑 {plantCount} · 推进 {t.milestones.filter((m) => m.kind === 'hint').length} · 回收 {payoffCount}
                    </span>
                    {health && health.warnings.length > 0 && (
                      <span
                        className="flex items-center gap-0.5 font-medium"
                        style={{ color: 'var(--accent-ochre)' }}
                        title={health.warnings.join('；')}
                      >
                        <AlertTriangle className="w-3 h-3" /> 提醒
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </aside>

        {/* Right: Active Thread Editor & Timeline Chain */}
        <section className="flex-1 overflow-y-auto p-6">
          {!activeThread || !activeHealth ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-center">
              <Sparkles className="w-8 h-8 opacity-30" />
              <p className="text-sm font-serif-editorial" style={{ color: 'var(--text-muted)' }}>
                点击左上角「新建伏笔 / 坑位」，开始追踪你的埋坑与回收链条
              </p>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-5">
              {/* Warnings Banner */}
              {activeHealth.warnings.length > 0 && (
                <div
                  className="p-3.5 rounded-xl border flex items-start gap-2.5 text-xs"
                  style={{
                    background: 'rgba(181, 123, 44, 0.1)',
                    borderColor: 'rgba(181, 123, 44, 0.35)',
                    color: 'var(--accent-ochre)',
                  }}
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-semibold">连贯性提醒</div>
                    {activeHealth.warnings.map((w, i) => (
                      <div key={i}>• {w}</div>
                    ))}
                  </div>
                </div>
              )}

              {/* Core Info Card */}
              <div className="paper-card rounded-2xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <input
                    value={activeThread.title}
                    onChange={(e) => updateForeshadowing(activeThread.id, { title: e.target.value })}
                    className="flex-1 font-serif-editorial font-bold text-lg bg-transparent outline-none border-b pb-1"
                    style={{ borderColor: 'var(--border-ink)' }}
                    placeholder="伏笔 / 悬念标题"
                  />
                  <button
                    onClick={() => {
                      void confirm({
                        title: '删除伏笔',
                        message: `确定删除伏笔「${activeThread.title}」吗？`,
                        confirmText: '删除',
                        danger: true,
                      }).then((ok) => {
                        if (ok) {
                          deleteForeshadowing(activeThread.id);
                          setSelectedId(null);
                        }
                      });
                    }}
                    className="p-1.5 rounded-lg hover:bg-[var(--accent-vermilion-soft)] cursor-pointer transition"
                    style={{ color: 'var(--accent-vermilion)' }}
                    title="删除伏笔"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Status & Color */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5">
                    {(['open', 'resolved', 'dropped'] as ForeshadowingStatus[]).map((st) => {
                      const m = STATUS_META[st];
                      const active = activeThread.status === st;
                      return (
                        <button
                          key={st}
                          onClick={() => updateForeshadowing(activeThread.id, { status: st })}
                          className="px-3 py-1 rounded-full text-xs font-medium cursor-pointer transition"
                          style={{
                            background: active ? m.color : m.bg,
                            color: active ? '#fff' : m.color,
                          }}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                      标记色：
                    </span>
                    {THREAD_COLORS.map((col) => (
                      <button
                        key={col}
                        onClick={() => updateForeshadowing(activeThread.id, { color: col })}
                        className="w-5 h-5 rounded-full cursor-pointer transition"
                        style={{
                          background: col,
                          outline: activeThread.color === col ? '2px solid var(--text-ink)' : 'none',
                          outlineOffset: '2px',
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                    伏笔内容说明（支持 @ / [[ 引用角色或设定）
                  </label>
                  <MentionTextarea
                    value={activeThread.summary}
                    onChange={(v) => updateForeshadowing(activeThread.id, { summary: v })}
                    rows={3}
                    placeholder="这个坑埋的是什么？背后真正的答案是什么？"
                    className="w-full px-3 py-2 rounded-xl text-xs outline-none"
                    style={{
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-input)',
                      boxShadow: 'var(--shadow-input)',
                      color: 'var(--text-ink)',
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                    备注
                  </label>
                  <MentionTextarea
                    value={activeThread.authorNote}
                    onChange={(v) => updateForeshadowing(activeThread.id, { authorNote: v })}
                    rows={2}
                    placeholder="随手记一句提醒，比如打算在第几卷收网、哪条分支怎么处理…"
                    className="w-full px-3 py-2 rounded-xl text-xs outline-none"
                    style={{
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-input)',
                      boxShadow: 'var(--shadow-input)',
                      color: 'var(--text-ink)',
                    }}
                  />
                </div>
              </div>

              {/* Chronological Milestone Chain */}
              <div className="paper-card rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-serif-editorial font-semibold text-sm flex items-center gap-2">
                    <BookmarkCheck className="w-4 h-4" style={{ color: activeThread.color }} />
                    埋坑 → 推进 → 回收 节点链（自动按时间线排序）
                  </h3>
                  <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                    共 {activeHealth.sortedMilestones.length} 个关联场景
                  </span>
                </div>

                {activeHealth.sortedMilestones.length === 0 ? (
                  <p className="text-xs py-4 text-center" style={{ color: 'var(--text-faint)' }}>
                    尚未绑定任何场景，请在下方选择一个场景作为「埋坑」或「回收」节点。
                  </p>
                ) : (
                  <div className="relative pl-5 space-y-3">
                    <div
                      className="absolute left-2 top-2 bottom-2 w-0.5 rounded-full"
                      style={{ background: 'var(--border-ink)' }}
                    />
                    {activeHealth.sortedMilestones.map(({ milestone, scene, actName }) => {
                      const km = KIND_META[milestone.kind];
                      return (
                        <div
                          key={milestone.id}
                          className="relative p-3.5 rounded-xl border space-y-2"
                          style={{
                            background: 'var(--bg-canvas)',
                            borderColor: scene ? 'var(--border-ink)' : 'var(--accent-vermilion)',
                          }}
                        >
                          <span
                            className="absolute -left-[18px] top-4 w-3 h-3 rounded-full border-2"
                            style={{
                              background: km.color,
                              borderColor: 'var(--bg-surface)',
                            }}
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <select
                                value={milestone.kind}
                                onChange={(e) =>
                                  updateForeshadowingMilestone(activeThread.id, milestone.id, {
                                    kind: e.target.value as ForeshadowingKind,
                                  })
                                }
                                className="text-[11px] font-semibold px-2 py-0.5 rounded-lg outline-none cursor-pointer"
                                style={{ background: km.bg, color: km.color }}
                              >
                                <option value="plant">埋坑</option>
                                <option value="hint">推进</option>
                                <option value="payoff">回收</option>
                              </select>
                              <span className="text-xs font-semibold truncate">
                                {scene ? scene.title : '（关联场景已被删除）'}
                              </span>
                              <span className="text-[10.5px] shrink-0" style={{ color: 'var(--text-faint)' }}>
                                {actName}
                                {scene?.timeLabel ? ` · ${scene.timeLabel}` : ''}
                              </span>
                            </div>

                            <div className="flex items-center gap-1">
                              {scene && (
                                <button
                                  onClick={() => {
                                    setViewMode('scenes');
                                    setInspector({ kind: 'plot', id: scene.id });
                                  }}
                                  className="px-2 py-1 rounded-lg text-[11px] flex items-center gap-1 hover:bg-[var(--bg-hover)] cursor-pointer"
                                  style={{ color: 'var(--accent-indigo)' }}
                                >
                                  打开工作台 <ExternalLink className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                onClick={() => deleteForeshadowingMilestone(activeThread.id, milestone.id)}
                                className="p-1 rounded-lg hover:bg-[var(--accent-vermilion-soft)] cursor-pointer"
                                style={{ color: 'var(--accent-vermilion)' }}
                                title="移除此节点"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <input
                            value={milestone.note}
                            onChange={(e) =>
                              updateForeshadowingMilestone(activeThread.id, milestone.id, {
                                note: e.target.value,
                              })
                            }
                            placeholder="记录这一场里具体怎么埋、怎么推进或怎么收网…"
                            className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
                            style={{
                              background: 'var(--bg-surface)',
                              border: '1px solid var(--border-ink)',
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Add Milestone Row */}
                <div
                  className="pt-3 border-t flex flex-wrap items-center gap-2"
                  style={{ borderColor: 'var(--border-ink)' }}
                >
                  <select
                    value={newKind}
                    onChange={(e) => setNewKind(e.target.value as ForeshadowingKind)}
                    className="px-2.5 py-1.5 rounded-xl text-xs outline-none"
                    style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                  >
                    <option value="plant">埋坑</option>
                    <option value="hint">推进</option>
                    <option value="payoff">回收</option>
                  </select>
                  <select
                    value={newSceneId}
                    onChange={(e) => setNewSceneId(e.target.value)}
                    className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-xl text-xs outline-none"
                    style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                  >
                    <option value="">选择要关联的场景…</option>
                    {chronoScenes.map((s) => (
                      <option key={s.id} value={s.id}>
                        [{actMap.get(s.actId) || '未分组'}] {s.title}
                      </option>
                    ))}
                  </select>
                  <input
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                    placeholder="节点说明（可选）"
                    className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-xl text-xs outline-none"
                    style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                  />
                  <button
                    disabled={!newSceneId}
                    onClick={() => {
                      if (!newSceneId) return;
                      addForeshadowingMilestone(activeThread.id, newSceneId, newKind, newNote.trim());
                      setNewSceneId('');
                      setNewNote('');
                    }}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-medium text-white cursor-pointer disabled:opacity-40 flex items-center gap-1"
                    style={{ background: 'var(--accent-indigo)' }}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> 绑定节点
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
