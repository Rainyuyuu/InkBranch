import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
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
  generatePreWritingChecklistMarkdown,
  generateStoryBibleMarkdown,
} from '../lib/markdownExport';
import { repoClient } from '../lib/repoClient';
import {
  analyzeForeshadowing,
  getChronologicalScenes,
  type ForeshadowingHealth,
} from '../lib/storyAnalytics';
import {
  FORESHADOWING_KIND_MAP,
  FORESHADOWING_STATUS_MAP,
} from '../lib/storyConstants';
import { useNovelCore, useWorkbenchUI } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import type {
  ForeshadowingKind,
  ForeshadowingStatus,
  ForeshadowingThread,
} from '../types/novel';
import { useConfirm } from './ConfirmDialog';
import { MentionTextarea } from './MentionField';

const KIND_BG: Record<ForeshadowingKind, string> = {
  plant: 'rgba(184, 67, 51, 0.12)',
  hint: 'rgba(168, 113, 36, 0.14)',
  payoff: 'rgba(67, 110, 90, 0.14)',
};

const THREAD_COLORS = ['#B84333', '#A87124', '#2B4C7E', '#436E5A', '#735D78', '#2E6F7E'];

function getLocalizedWarnings(
  thread: ForeshadowingThread,
  health: ForeshadowingHealth,
  tr: (zh: string, en: string) => string
): string[] {
  const result: string[] = [];
  const hasPayoffScene = health.sortedMilestones.some(
    (m) => m.milestone.kind === 'payoff' && m.scene
  );
  if (health.missingSceneIds.length > 0) {
    result.push(
      tr(
        `有 ${health.missingSceneIds.length} 个关联情节已被删除（断头伏笔）`,
        `${health.missingSceneIds.length} linked plot(s) were deleted (orphaned thread)`
      )
    );
  }
  if (health.hasPayoffBeforePlant) {
    result.push(
      tr(
        '回收节点排在埋坑节点之前，请检查时间线顺序',
        'A payoff milestone appears before the plant milestone — check timeline order'
      )
    );
  }
  if (thread.status === 'open' && hasPayoffScene) {
    result.push(
      tr(
        '已有回收节点，可标记为「已回收」',
        'A payoff milestone is linked — consider marking this thread as Resolved'
      )
    );
  }
  if (thread.status === 'resolved' && !hasPayoffScene) {
    result.push(
      tr(
        '状态为已回收，但尚未绑定任何回收情节',
        'Marked as Resolved, but no payoff plot is linked yet'
      )
    );
  }
  return result;
}

export const ForeshadowingView: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const confirm = useConfirm();
  const { locale, isEn, tr } = useI18n();
  const {
    repo,
    addForeshadowing,
    updateForeshadowing,
    deleteForeshadowing,
    addForeshadowingMilestone,
    updateForeshadowingMilestone,
    deleteForeshadowingMilestone,
  } = useNovelCore();
  const {
    setInspector,
    setViewMode,
    focusedItem,
    clearFocusedItem,
    notify,
  } = useWorkbenchUI();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<'list' | 'detail'>('list');
  const [statusFilter, setStatusFilter] = useState<'all' | ForeshadowingStatus | 'warning'>('all');
  const [search, setSearch] = useState('');
  const [noteColorOpenOverrides, setNoteColorOpenOverrides] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (focusedItem?.kind === 'foreshadowing') {
      setStatusFilter('all');
      setSearch('');
      setSelectedId(focusedItem.id);
      const target = repo?.data.foreshadowings?.find((t) => t.id === focusedItem.id);
      if (target) {
        setNewKind(target.milestones.some((m) => m.kind === 'plant') ? 'hint' : 'plant');
      }
      setMobilePane('detail');
      clearFocusedItem();
    }
  }, [focusedItem, clearFocusedItem, repo?.data.foreshadowings]);

  // Add milestone quick state
  const [newSceneId, setNewSceneId] = useState('');
  const [newKind, setNewKind] = useState<ForeshadowingKind>('plant');
  const [newNote, setNewNote] = useState('');

  const data = repo?.data;
  const threads = data?.foreshadowings ?? [];
  const defaultActiveId = selectedId ?? threads[0]?.id ?? '';

  useEffect(() => {
    if (!defaultActiveId) return;
    const t = (repo?.data.foreshadowings ?? []).find((x) => x.id === defaultActiveId);
    if (t) {
      setNewKind(t.milestones.some((m) => m.kind === 'plant') ? 'hint' : 'plant');
    }
    // Intentionally resets the suggested milestone kind only when switching threads.
  }, [defaultActiveId]);

  const chronoScenes = useMemo(() => (data ? getChronologicalScenes(data) : []), [data]);
  const actMap = useMemo(() => new Map((data?.acts ?? []).map((a) => [a.id, a.name])), [data]);

  const analyzedMap = useMemo(() => {
    const map = new Map<string, ForeshadowingHealth>();
    if (!data) return map;
    for (const t of threads) {
      map.set(t.id, analyzeForeshadowing(t, data));
    }
    return map;
  }, [data, threads]);

  const stats = useMemo(() => {
    const total = threads.length;
    let open = 0;
    let resolved = 0;
    let dropped = 0;
    let warningCount = 0;
    for (const t of threads) {
      if (t.status === 'open') open += 1;
      else if (t.status === 'resolved') resolved += 1;
      else if (t.status === 'dropped') dropped += 1;
      if ((analyzedMap.get(t.id)?.warnings.length ?? 0) > 0) {
        warningCount += 1;
      }
    }
    const activeTotal = total - dropped;
    const recoveryRate = activeTotal > 0 ? Math.round((resolved / activeTotal) * 100) : 0;
    return { total, open, resolved, dropped, warningCount, recoveryRate };
  }, [threads, analyzedMap]);

  if (!data) return null;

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
            'Copied pre-writing checklist & character reminders to clipboard'
          ),
          'success'
        );
      })
      .catch(() => {
        notify(
          tr('复制失败，请检查剪贴板权限', 'Copy failed — check clipboard permissions'),
          'error'
        );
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
            ? tr(`已导出整书设定集与出场节奏复盘：${savedPath}`, `Exported story bible: ${savedPath}`)
            : tr('已导出整书设定集 Markdown', 'Exported story bible Markdown'),
          'success'
        );
      })
      .catch(() => {
        notify(tr('导出设定集失败', 'Failed to export story bible'), 'error');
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

  const activeHealth = activeThread ? (analyzedMap.get(activeThread.id) ?? null) : null;
  const activeWarnings =
    activeThread && activeHealth ? getLocalizedWarnings(activeThread, activeHealth, tr) : [];
  const hasPayoffWhileOpen = Boolean(
    activeThread &&
      activeHealth &&
      activeThread.status === 'open' &&
      activeHealth.sortedMilestones.some((m) => m.milestone.kind === 'payoff' && m.scene)
  );
  const suggestedKind: ForeshadowingKind =
    activeThread && activeThread.milestones.some((m) => m.kind === 'plant')
      ? 'hint'
      : 'plant';
  const isNoteColorOpen = activeThread
    ? (noteColorOpenOverrides[activeThread.id] ?? Boolean(activeThread.authorNote.trim()))
    : false;

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Top Bar */}
      <header
        className={`${embedded ? 'h-10 px-4' : 'h-12 px-5'} border-b flex items-center justify-between gap-3 shrink-0`}
        style={{
          borderColor: 'var(--border-ink)',
          background: embedded ? 'var(--bg-canvas)' : 'var(--bg-surface)',
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {!embedded && (
            <h2 className="font-serif-editorial font-semibold text-[15px] tracking-tight flex items-center gap-2 shrink-0">
              <Flag className="w-4 h-4" style={{ color: 'var(--accent-vermilion)' }} />
              {tr('伏笔与坑位', 'Foreshadowing')}
            </h2>
          )}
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
              type="button"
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
              type="button"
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
              type="button"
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
                type="button"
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
              className="bg-transparent outline-none w-32 text-xs border-0 shadow-none"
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
            <span className="hidden lg:inline">{tr('复制未填坑速览', 'Copy checklist')}</span>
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
              'Export story bible Markdown (recovery rate, character pacing matrix, codex & threads)'
            )}
          >
            <Download className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
            <span className="hidden xl:inline">{tr('导出整书设定集', 'Export story bible')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const created = addForeshadowing();
              if (created) {
                setSelectedId(created.id);
                setNewKind('plant');
              }
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer transition hover:opacity-95 shadow-xs"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <Plus className="w-3.5 h-3.5" /> {tr('新建伏笔', 'New thread')}
          </button>
        </div>
      </header>

      {/* Narrow/mobile pane switcher */}
      <div
        className="md:hidden px-4 py-2 border-b flex gap-1.5 shrink-0"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <button
          type="button"
          onClick={() => setMobilePane('list')}
          className="flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
          style={{
            background: mobilePane === 'list' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
            color: mobilePane === 'list' ? '#fff' : 'var(--text-muted)',
          }}
        >
          {tr(`伏笔列表 (${filteredThreads.length})`, `Threads (${filteredThreads.length})`)}
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('detail')}
          className="flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
          style={{
            background: mobilePane === 'detail' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
            color: mobilePane === 'detail' ? '#fff' : 'var(--text-muted)',
          }}
        >
          {tr('详情与回收链', 'Details & chain')}
        </button>
      </div>

      {/* Split Workspace */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
        {/* Left: Thread List */}
        <aside
          className={`${
            mobilePane === 'list' ? 'block' : 'hidden md:block'
          } w-full md:w-72 xl:w-80 shrink-0 md:border-r overflow-y-auto p-3 space-y-2 flex-1 md:flex-none`}
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-canvas)' }}
        >
          {filteredThreads.length === 0 ? (
            <div className="text-center py-12 px-4 space-y-2">
              <CircleDashed className="w-7 h-7 mx-auto opacity-30" />
              <p className="text-xs" style={{ color: 'var(--text-faint)' }}>
                {tr('暂无符合条件的伏笔记录', 'No matching foreshadowing threads')}
              </p>
            </div>
          ) : (
            filteredThreads.map((t) => {
              const health = analyzedMap.get(t.id);
              const localWarnings = health ? getLocalizedWarnings(t, health, tr) : [];
              const meta = FORESHADOWING_STATUS_MAP[t.status];
              const isSelected = activeThread?.id === t.id;
              const plantCount = t.milestones.filter((m) => m.kind === 'plant').length;
              const hintCount = t.milestones.filter((m) => m.kind === 'hint').length;
              const payoffCount = t.milestones.filter((m) => m.kind === 'payoff').length;

              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(t.id);
                    setNewKind(t.milestones.some((m) => m.kind === 'plant') ? 'hint' : 'plant');
                    setMobilePane('detail');
                  }}
                  className="block w-full text-left px-3 py-2 rounded-xl border transition cursor-pointer space-y-1 relative overflow-hidden"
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
                  <div className="flex items-center justify-between gap-2 pl-1.5">
                    <span className="font-serif-editorial font-semibold text-xs leading-snug min-w-0 truncate">
                      {t.title}
                    </span>
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0 font-medium leading-none"
                      style={{ background: meta.bg, color: meta.color }}
                    >
                      {isEn ? meta.en : meta.zh}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[10.5px] pl-1.5">
                    <span style={{ color: 'var(--text-faint)' }}>
                      {tr(
                        `埋 ${plantCount} · 推 ${hintCount} · 收 ${payoffCount}`,
                        `P ${plantCount} · H ${hintCount} · R ${payoffCount}`
                      )}
                    </span>
                    {localWarnings.length > 0 && (
                      <span
                        className="flex items-center gap-0.5 font-medium"
                        style={{ color: 'var(--accent-ochre)' }}
                        title={localWarnings.join(isEn ? '; ' : '；')}
                      >
                        <AlertTriangle className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </aside>

        {/* Right: Active Thread Editor & Timeline Chain */}
        <section
          className={`${
            mobilePane === 'detail' ? 'block' : 'hidden md:block'
          } flex-1 overflow-y-auto p-4 sm:p-6 min-w-0`}
        >
          {!activeThread || !activeHealth ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-center">
              <Sparkles className="w-8 h-8 opacity-30" />
              <p className="text-sm font-serif-editorial" style={{ color: 'var(--text-muted)' }}>
                {tr(
                  '点击右上角「新建伏笔」，开始追踪你的埋坑与回收链条',
                  'Click "New thread" above to start tracking plants, hints, and payoffs'
                )}
              </p>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-5">
              {/* Warnings Banner */}
              {activeWarnings.length > 0 && (
                <div
                  className="p-3.5 rounded-xl border flex items-start gap-2.5 text-xs"
                  style={{
                    background: 'rgba(181, 123, 44, 0.1)',
                    borderColor: 'rgba(181, 123, 44, 0.35)',
                    color: 'var(--accent-ochre)',
                  }}
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="font-semibold">{tr('连贯性提醒', 'Continuity alert')}</div>
                    {activeWarnings.map((w, i) => (
                      <div key={i}>• {w}</div>
                    ))}
                  </div>
                  {hasPayoffWhileOpen && (
                    <button
                      type="button"
                      onClick={() => updateForeshadowing(activeThread.id, { status: 'resolved' })}
                      className="shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition hover:opacity-90 whitespace-nowrap self-center"
                      style={{
                        background: 'var(--accent-sage)',
                        color: '#ffffff',
                      }}
                    >
                      {tr('标为已回收', 'Mark resolved')}
                    </button>
                  )}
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
                    placeholder={tr('伏笔 / 悬念标题', 'Foreshadowing / mystery title')}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void confirm({
                        title: tr('删除伏笔', 'Delete thread'),
                        message: tr(
                          `确定删除伏笔「${activeThread.title}」吗？`,
                          `Delete foreshadowing thread "${activeThread.title}"?`
                        ),
                        confirmText: tr('删除', 'Delete'),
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
                    title={tr('删除伏笔', 'Delete thread')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Status */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['open', 'resolved', 'dropped'] as ForeshadowingStatus[]).map((st) => {
                    const m = FORESHADOWING_STATUS_MAP[st];
                    const active = activeThread.status === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => updateForeshadowing(activeThread.id, { status: st })}
                        className="px-3 py-1 rounded-full text-xs font-medium cursor-pointer transition"
                        style={{
                          background: active ? m.color : m.bg,
                          color: active ? '#fff' : m.color,
                        }}
                      >
                        {isEn ? m.en : m.zh}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                    {tr(
                      '伏笔内容说明（支持 @ / [[ 引用角色或设定）',
                      'Thread description (supports @ or [[ to mention characters or world entries)'
                    )}
                  </label>
                  <MentionTextarea
                    value={activeThread.summary}
                    onChange={(v) => updateForeshadowing(activeThread.id, { summary: v })}
                    rows={3}
                    placeholder={tr(
                      '这个坑埋的是什么？背后真正的答案是什么？',
                      'What mystery or clue is planted here, and what is the true payoff?'
                    )}
                    className="w-full px-3 py-2 rounded-xl text-xs leading-relaxed outline-none"
                    style={{
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-input)',
                      boxShadow: 'var(--shadow-input)',
                      color: 'var(--text-ink)',
                    }}
                  />
                </div>

                {/* Collapsible Author Note & Color */}
                <div
                  className="rounded-xl border overflow-hidden"
                  style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-canvas)' }}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setNoteColorOpenOverrides((prev) => ({
                        ...prev,
                        [activeThread.id]: !isNoteColorOpen,
                      }))
                    }
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer hover:bg-[var(--bg-hover)] transition"
                    aria-expanded={isNoteColorOpen}
                  >
                    <span className="flex items-center gap-1.5 font-medium shrink-0" style={{ color: 'var(--text-ink)' }}>
                      {isNoteColorOpen ? (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                      )}
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ background: activeThread.color }}
                      />
                      <span>{tr('备注与标记色', 'Note & color')}</span>
                    </span>
                    <span className="text-[10.5px] truncate" style={{ color: 'var(--text-faint)' }}>
                      {activeThread.authorNote.trim() || tr('可选', 'Optional')}
                    </span>
                  </button>

                  {isNoteColorOpen && (
                    <div
                      className="p-3 pt-2.5 border-t space-y-3"
                      style={{ borderColor: 'var(--border-ink)' }}
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                          {tr('标记色：', 'Color:')}
                        </span>
                        {THREAD_COLORS.map((col) => (
                          <button
                            key={col}
                            type="button"
                            onClick={() => updateForeshadowing(activeThread.id, { color: col })}
                            className="w-5 h-5 rounded-full cursor-pointer transition"
                            style={{
                              background: col,
                              outline:
                                activeThread.color === col ? '2px solid var(--text-ink)' : 'none',
                              outlineOffset: '2px',
                            }}
                          />
                        ))}
                      </div>
                      <div className="space-y-1.5">
                        <label
                          className="text-[11px] font-medium"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {tr('备注', 'Author note')}
                        </label>
                        <MentionTextarea
                          value={activeThread.authorNote}
                          onChange={(v) => updateForeshadowing(activeThread.id, { authorNote: v })}
                          rows={2}
                          placeholder={tr(
                            '随手记一句提醒，比如打算在第几卷收网、哪条分支怎么处理…',
                            'Quick reminder, e.g. planned volume for payoff or how alternate branches handle it…'
                          )}
                          className="w-full px-3 py-2 rounded-xl text-xs leading-relaxed outline-none"
                          style={{
                            background: 'var(--bg-input)',
                            border: '1px solid var(--border-input)',
                            boxShadow: 'var(--shadow-input)',
                            color: 'var(--text-ink)',
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Chronological Milestone Chain */}
              <div className="paper-card rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-serif-editorial font-semibold text-sm flex items-center gap-2">
                    <BookmarkCheck className="w-4 h-4" style={{ color: activeThread.color }} />
                    {tr(
                      '埋坑 → 推进 → 回收 节点链（自动按时间线排序）',
                      'Plant → Hint → Payoff chain (auto-sorted by timeline)'
                    )}
                  </h3>
                  <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                    {tr(
                      `共 ${activeHealth.sortedMilestones.length} 个关联情节`,
                      `${activeHealth.sortedMilestones.length} linked plots`
                    )}
                  </span>
                </div>

                {activeHealth.sortedMilestones.length === 0 ? (
                  <p className="text-xs py-4 text-center" style={{ color: 'var(--text-faint)' }}>
                    {tr(
                      '尚未绑定任何情节，请在下方选择一个情节作为「埋坑」或「回收」节点。',
                      'No plots linked yet. Choose a plot below to add a plant, hint, or payoff milestone.'
                    )}
                  </p>
                ) : (
                  <div className="relative pl-5 space-y-3">
                    <div
                      className="absolute left-2 top-2 bottom-2 w-0.5 rounded-full"
                      style={{ background: 'var(--border-ink)' }}
                    />
                    {activeHealth.sortedMilestones.map(({ milestone, scene, actName }) => {
                      const km = FORESHADOWING_KIND_MAP[milestone.kind];
                      const kmBg = KIND_BG[milestone.kind];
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
                                style={{ background: kmBg, color: km.color }}
                              >
                                {(['plant', 'hint', 'payoff'] as ForeshadowingKind[]).map((k) => {
                                  const meta = FORESHADOWING_KIND_MAP[k];
                                  return (
                                    <option key={k} value={k}>
                                      {isEn ? meta.en : meta.zh}
                                    </option>
                                  );
                                })}
                              </select>
                              <span className="text-xs font-semibold truncate">
                                {scene
                                  ? scene.title
                                  : tr('（关联情节已被删除）', '(Linked plot was deleted)')}
                              </span>
                              <span className="text-[10.5px] shrink-0" style={{ color: 'var(--text-faint)' }}>
                                {scene ? actName : tr('已删除情节', 'Deleted plot')}
                                {scene?.timeLabel ? ` · ${scene.timeLabel}` : ''}
                              </span>
                            </div>

                            <div className="flex items-center gap-1">
                              {scene && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setViewMode('scenes');
                                    setInspector({ kind: 'plot', id: scene.id });
                                  }}
                                  className="px-2 py-1 rounded-lg text-[11px] flex items-center gap-1 hover:bg-[var(--bg-hover)] cursor-pointer"
                                  style={{ color: 'var(--accent-indigo)' }}
                                >
                                  {tr('打开工作台', 'Open scene')} <ExternalLink className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => deleteForeshadowingMilestone(activeThread.id, milestone.id)}
                                className="p-1 rounded-lg hover:bg-[var(--accent-vermilion-soft)] cursor-pointer"
                                style={{ color: 'var(--accent-vermilion)' }}
                                title={tr('移除此节点', 'Remove milestone')}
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
                            placeholder={tr(
                              '记录这一场里具体怎么埋、怎么推进或怎么收网…',
                              'Describe how this scene plants, hints at, or pays off the thread…'
                            )}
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
                    {(['plant', 'hint', 'payoff'] as ForeshadowingKind[]).map((k) => {
                      const meta = FORESHADOWING_KIND_MAP[k];
                      return (
                        <option key={k} value={k}>
                          {isEn ? meta.en : meta.zh}
                        </option>
                      );
                    })}
                  </select>
                  <select
                    value={newSceneId}
                    onChange={(e) => setNewSceneId(e.target.value)}
                    className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-xl text-xs outline-none"
                    style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                  >
                    <option value="">{tr('选择要关联的情节…', 'Select a plot to link…')}</option>
                    {chronoScenes.map((s) => (
                      <option key={s.id} value={s.id}>
                        [{actMap.get(s.actId) || tr('未分组', 'Unassigned')}] {s.title}
                      </option>
                    ))}
                  </select>
                  <input
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                    placeholder={tr('节点说明（可选）', 'Milestone note (optional)')}
                    className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-xl text-xs outline-none"
                    style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                  />
                  <button
                    type="button"
                    disabled={!newSceneId}
                    onClick={() => {
                      if (!newSceneId) return;
                      addForeshadowingMilestone(activeThread.id, newSceneId, newKind, newNote.trim());
                      setNewSceneId('');
                      setNewNote('');
                      if (newKind === 'plant' || suggestedKind === 'hint') {
                        setNewKind('hint');
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-medium text-white cursor-pointer disabled:opacity-40 flex items-center gap-1"
                    style={{ background: 'var(--accent-indigo)' }}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> {tr('绑定节点', 'Link milestone')}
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
