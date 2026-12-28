import React, { useMemo, useState } from 'react';
import {
  Activity,
  BookMarked,
  Check,
  Copy,
  Flag,
  Inbox,
  Layers,
  LayoutList,
  Link2,
  Network,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { formatSceneOutlineForWriting, isSceneUnassigned } from '../lib/storyAnalytics';
import { useNovel } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import type { PlotCard, PlotStatus, SceneSubView } from '../types/novel';
import { useSceneContextMenu } from './ContextMenu';
import { MentionRichText } from './MentionField';
import { PlotCanvasView } from './PlotCanvasView';
import { TimelineView } from './TimelineView';

const STATUS_DOT: Record<PlotStatus, { label: string; color: string; strike?: boolean }> = {
  idea: { label: '待构思', color: 'var(--accent-amber)' },
  draft: { label: '细纲', color: 'var(--accent-indigo)' },
  locked: { label: '已写完', color: 'var(--accent-sage)' },
  cut: { label: '弃稿', color: 'var(--text-faint)', strike: true },
};

const SceneLibraryList: React.FC = () => {
  const { repo, setInspector, addPlotCard, updatePlotCard, notify } = useNovel();
  const openSceneMenu = useSceneContextMenu();
  const [search, setSearch] = useState('');
  const [assignFilter, setAssignFilter] = useState<'all' | 'unassigned' | 'assigned'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PlotStatus>('all');
  const [charFilter, setCharFilter] = useState<string>('all');
  const [foreOnly, setForeOnly] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const data = repo?.data;

  const actMap = useMemo(() => new Map((data?.acts ?? []).map((a) => [a.id, a])), [data?.acts]);
  const trackMap = useMemo(
    () => new Map((data?.tracks ?? []).map((t) => [t.id, t])),
    [data?.tracks]
  );
  const charMap = useMemo(
    () => new Map((data?.characters ?? []).map((c) => [c.id, c])),
    [data?.characters]
  );

  const sceneChapterMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const ch of data?.chapters ?? []) {
      for (const sid of ch.sceneIds) map.set(sid, ch.title);
    }
    return map;
  }, [data?.chapters]);

  const sceneForeCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of data?.foreshadowings ?? []) {
      for (const m of t.milestones) {
        map.set(m.sceneId, (map.get(m.sceneId) ?? 0) + 1);
      }
    }
    return map;
  }, [data?.foreshadowings]);

  const filteredScenes = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.plotCards
      .filter((sc) => {
        const unass = isSceneUnassigned(sc, data);
        if (assignFilter === 'unassigned' && !unass) return false;
        if (assignFilter === 'assigned' && unass) return false;
        if (statusFilter !== 'all' && sc.status !== statusFilter) return false;
        if (charFilter !== 'all' && !sc.characterIds.includes(charFilter)) return false;
        if (foreOnly && !(sceneForeCountMap.get(sc.id) ?? 0)) return false;
        if (q) {
          const hay = [sc.title, sc.summary, sc.notes, sc.timeLabel, ...sc.tags, ...sc.beats]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ua = isSceneUnassigned(a, data) ? 0 : 1;
        const ub = isSceneUnassigned(b, data) ? 0 : 1;
        if (ua !== ub) return ua - ub;
        const ao = (actMap.get(a.actId)?.order ?? 999) - (actMap.get(b.actId)?.order ?? 999);
        if (ao !== 0) return ao;
        return a.order - b.order;
      });
  }, [data, search, assignFilter, statusFilter, charFilter, foreOnly, sceneForeCountMap, actMap]);

  if (!data) return null;

  const unassignedCount = data.plotCards.filter((s) => isSceneUnassigned(s, data)).length;
  const colLabel = data.axisLabels?.columnLabel || '卷 / 篇章';

  const copyBrief = async (e: React.MouseEvent, sc: PlotCard) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(formatSceneOutlineForWriting(sc, data));
      setCopiedId(sc.id);
      notify(`已复制「${sc.title}」细纲单，可直接粘贴到写作软件`, 'success');
      window.setTimeout(() => setCopiedId((cur) => (cur === sc.id ? null : cur)), 1800);
    } catch {
      notify('复制失败，请检查剪贴板权限', 'error');
    }
  };

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
      {/* Clean, Minimal Inline Filter Bar */}
      <div
        className="px-5 py-2 border-b flex flex-wrap items-center gap-2 shrink-0"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div
          className="flex items-center gap-2 px-2.5 py-1 rounded-lg flex-1 min-w-[180px] max-w-xs"
          style={{ background: 'var(--bg-subtle)', border: '1px solid transparent' }}
        >
          <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="筛选场景标题、细纲、桥段…"
            className="w-full bg-transparent text-xs outline-none border-0 !shadow-none"
            style={{ color: 'var(--text-ink)' }}
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="cursor-pointer opacity-55 hover:opacity-100"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 text-xs">
          {(
            [
              { id: 'all', label: `全部 ${data.plotCards.length}` },
              { id: 'unassigned', label: `待安排 ${unassignedCount}` },
              { id: 'assigned', label: `已排期 ${data.plotCards.length - unassignedCount}` },
            ] as const
          ).map((t) => {
            const active = assignFilter === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setAssignFilter(t.id)}
                className="px-2.5 py-1 rounded-lg text-xs cursor-pointer transition whitespace-nowrap"
                style={{
                  background: active ? 'var(--bg-subtle)' : 'transparent',
                  color: active
                    ? t.id === 'unassigned'
                      ? 'var(--accent-amber)'
                      : 'var(--text-ink)'
                    : 'var(--text-muted)',
                  fontWeight: active ? 600 : 400,
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="h-3.5 w-px hidden sm:block" style={{ background: 'var(--border-ink)' }} />

        <select
          value={charFilter}
          onChange={(e) => setCharFilter(e.target.value)}
          className="px-2 py-1 rounded-lg text-xs outline-none cursor-pointer"
          style={{
            background: 'transparent',
            border: '1px solid var(--border-ink)',
            color: 'var(--text-muted)',
          }}
        >
          <option value="all">全部人物</option>
          {data.characters.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | PlotStatus)}
          className="px-2 py-1 rounded-lg text-xs outline-none cursor-pointer"
          style={{
            background: 'transparent',
            border: '1px solid var(--border-ink)',
            color: 'var(--text-muted)',
          }}
        >
          <option value="all">全部状态</option>
          <option value="idea">待构思</option>
          <option value="draft">细纲</option>
          <option value="locked">已写完</option>
          <option value="cut">弃稿</option>
        </select>

        <button
          onClick={() => setForeOnly((v) => !v)}
          className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs cursor-pointer transition"
          style={{
            background: foreOnly ? 'var(--accent-vermilion-soft)' : 'transparent',
            color: foreOnly ? 'var(--accent-vermilion)' : 'var(--text-muted)',
            border: `1px solid ${foreOnly ? 'var(--accent-vermilion)' : 'var(--border-ink)'}`,
          }}
        >
          <Flag className="w-3 h-3" />
          含伏笔
        </button>
      </div>

      {/* Linear / Heptabase De-noised Scene Card Grid */}
      <div className="flex-1 overflow-y-auto p-5">
        {filteredScenes.length === 0 ? (
          <div className="max-w-sm mx-auto mt-16 text-center space-y-3">
            <div
              className="w-11 h-11 rounded-2xl mx-auto flex items-center justify-center"
              style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
            >
              <Sparkles className="w-5 h-5" />
            </div>
            <h3 className="font-serif-editorial text-sm font-semibold">暂无符合条件的场景</h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              先建一张待安排场景把这场戏写透，随时再拖进时间线或画布。
            </p>
            <button
              onClick={() => addPlotCard({ actId: '', trackId: '', title: '新待安排场景' })}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-medium text-white cursor-pointer"
              style={{ background: 'var(--accent-indigo)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              新建待安排场景
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 items-start">
            {filteredScenes.map((sc) => {
              const unass = isSceneUnassigned(sc, data);
              const act = actMap.get(sc.actId);
              const track = trackMap.get(sc.trackId);
              const chapTitle = sceneChapterMap.get(sc.id);
              const foreCount = sceneForeCountMap.get(sc.id) ?? 0;
              const stateCount = (sc.stateChanges ?? []).length;
              const linkCount = (sc.links ?? []).length;
              const statusDot = STATUS_DOT[sc.status];

              return (
                <article
                  key={sc.id}
                  onClick={() => setInspector({ kind: 'plot', id: sc.id })}
                  onContextMenu={(e) => openSceneMenu(e, sc)}
                  className="paper-card group p-4 flex flex-col gap-2.5 cursor-pointer relative"
                  style={{
                    borderStyle: unass ? 'dashed' : 'solid',
                    borderColor: unass ? 'var(--accent-amber)' : undefined,
                  }}
                >
                  {/* Top Quiet Metadata Row */}
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 min-w-0 truncate">
                      {unass ? (
                        <span
                          className="font-medium flex items-center gap-1"
                          style={{ color: 'var(--accent-amber)' }}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ background: 'var(--accent-amber)' }}
                          />
                          待安排 · 游离池
                        </span>
                      ) : (
                        <span
                          className="truncate flex items-center gap-1.5"
                          style={{ color: 'var(--text-faint)' }}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ background: track?.color || 'var(--accent-indigo)' }}
                          />
                          <span className="truncate">{act?.name?.split('·')[0].trim()}</span>
                          {chapTitle && (
                            <>
                              <span>·</span>
                              <span
                                className="inline-flex items-center gap-0.5 truncate"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                <BookMarked className="w-2.5 h-2.5 shrink-0" />
                                {chapTitle.split('·')[0].trim()}
                              </span>
                            </>
                          )}
                        </span>
                      )}
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 shrink-0 text-[11px] ${
                        statusDot.strike ? 'line-through' : ''
                      }`}
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ background: statusDot.color }}
                      />
                      {statusDot.label}
                    </span>
                  </div>

                  {/* Title & Optional Time/Place */}
                  <div>
                    <h3
                      className={`font-serif-editorial font-semibold text-[15px] tracking-tight leading-snug ${
                        sc.status === 'cut' ? 'line-through opacity-55' : ''
                      }`}
                    >
                      {sc.title}
                    </h3>
                    {sc.timeLabel && (
                      <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-faint)' }}>
                        {sc.timeLabel}
                      </div>
                    )}
                  </div>

                  {/* Summary */}
                  {sc.summary ? (
                    <div
                      className="text-xs leading-relaxed line-clamp-3"
                      style={{ color: 'var(--text-muted)' }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <MentionRichText text={sc.summary} />
                    </div>
                  ) : (
                    <div className="text-xs italic" style={{ color: 'var(--text-faint)' }}>
                      点击打开场景工作台，补充细纲与关键桥段…
                    </div>
                  )}

                  {/* Restrained Linear Dot-Chips + Quiet Inline Counters */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {sc.characterIds.slice(0, 4).map((cid) => {
                      const ch = charMap.get(cid);
                      if (!ch) return null;
                      return (
                        <span key={cid} className="ink-dot-chip">
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ background: ch.color }}
                          />
                          {ch.name}
                        </span>
                      );
                    })}
                    {sc.characterIds.length > 4 && (
                      <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                        +{sc.characterIds.length - 4}
                      </span>
                    )}

                    {(foreCount > 0 || stateCount > 0 || linkCount > 0) && (
                      <div
                        className="flex items-center gap-2 ml-auto text-[11px] font-mono-code"
                        style={{ color: 'var(--text-faint)' }}
                      >
                        {foreCount > 0 && (
                          <span
                            className="inline-flex items-center gap-0.5"
                            style={{ color: 'var(--accent-vermilion)' }}
                            title={`关联 ${foreCount} 个伏笔节点`}
                          >
                            <Flag className="w-3 h-3" />
                            {foreCount}
                          </span>
                        )}
                        {stateCount > 0 && (
                          <span
                            className="inline-flex items-center gap-0.5"
                            title={`${stateCount} 条人物状态变动`}
                          >
                            <Activity className="w-3 h-3" />
                            {stateCount}
                          </span>
                        )}
                        {linkCount > 0 && (
                          <span
                            className="inline-flex items-center gap-0.5"
                            title={`${linkCount} 条参考链接`}
                          >
                            <Link2 className="w-3 h-3" />
                            {linkCount}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Quiet Footer (Hover-Revealed Primary Action) */}
                  <div
                    className="pt-2 mt-0.5 flex items-center justify-between gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {unass ? (
                      <select
                        value=""
                        onChange={(e) => {
                          const targetActId = e.target.value;
                          if (!targetActId) return;
                          const defaultTrack = data.tracks[0]?.id ?? '';
                          updatePlotCard(sc.id, {
                            actId: targetActId,
                            trackId: sc.trackId || defaultTrack,
                          });
                          notify(`已将「${sc.title}」排入时间线`, 'success');
                        }}
                        className="text-[11px] px-2 py-1 rounded-lg outline-none max-w-[155px] cursor-pointer"
                        style={{
                          background: 'var(--bg-subtle)',
                          border: '1px solid var(--border-ink)',
                          color: 'var(--text-ink)',
                        }}
                      >
                        <option value="">排入{colLabel}…</option>
                        {data.acts
                          .slice()
                          .sort((a, b) => a.order - b.order)
                          .map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                      </select>
                    ) : (
                      <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                        {sc.beats.length > 0 ? `桥段 ${sc.beats.length} 条` : '点击打开工作台'}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={(e) => void copyBrief(e, sc)}
                      className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition ${
                        copiedId === sc.id
                          ? 'opacity-100'
                          : 'opacity-80 group-hover:opacity-100 hover:bg-[var(--bg-subtle)]'
                      }`}
                      style={{
                        color:
                          copiedId === sc.id ? 'var(--accent-sage)' : 'var(--accent-text)',
                      }}
                      title="复制本场细纲单去写作软件"
                    >
                      {copiedId === sc.id ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      {copiedId === sc.id ? '已复制' : '复制细纲'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export const ScenesHubView: React.FC = () => {
  const { tr } = useI18n();
  const { repo, sceneSubView, setSceneSubView, addPlotCard } = useNovel();
  const [poolDrawerOpen, setPoolDrawerOpen] = useState(true);

  const data = repo?.data;
  const unassignedCount = useMemo(() => {
    if (!data) return 0;
    return data.plotCards.filter((s) => isSceneUnassigned(s, data)).length;
  }, [data]);

  if (!data) return null;

  const tabs: {
    id: SceneSubView;
    label: string;
    desc: string;
    icon: React.FC<{ className?: string; style?: React.CSSProperties }>;
  }[] = [
    { id: 'list', label: tr('场景库', 'Library'), desc: tr('全部与待安排场景总表', 'All & unassigned scenes'), icon: LayoutList },
    { id: 'timeline', label: tr('场景线', 'Matrix'), desc: tr('按卷 × 故事线排顺序', 'Arrange scenes on custom axes'), icon: Layers },
    { id: 'canvas', label: tr('画布', 'Canvas'), desc: tr('无边画布、因果连线与分组', 'Freeform canvas, links & frames'), icon: Network },
  ];

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Sleek Single-Row 48px Scene Hub Header */}
      <header
        className="h-12 px-5 border-b flex items-center justify-between gap-3 shrink-0"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="flex items-center rounded-xl p-0.5 text-xs"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
          >
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = sceneSubView === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setSceneSubView(t.id)}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs cursor-pointer transition whitespace-nowrap"
                  style={{
                    background: active ? 'var(--bg-elevated)' : 'transparent',
                    color: active ? 'var(--text-ink)' : 'var(--text-muted)',
                    fontWeight: active ? 600 : 450,
                    boxShadow: active ? 'var(--shadow-card)' : 'none',
                  }}
                  title={t.desc}
                >
                  <Icon
                    className="w-3.5 h-3.5"
                    style={{ color: active ? 'var(--accent-indigo)' : 'var(--text-faint)' }}
                  />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <span className="text-xs hidden lg:inline truncate" style={{ color: 'var(--text-faint)' }}>
            {tr(
              `共 ${data.plotCards.length} 场 · 双击或点击卡片打开工作台`,
              `${data.plotCards.length} scenes · Click or double-tap to open workbench`
            )}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {sceneSubView === 'timeline' && (
            <button
              onClick={() => setPoolDrawerOpen((v) => !v)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition"
              style={{
                background:
                  unassignedCount > 0 && poolDrawerOpen
                    ? 'var(--accent-amber-soft)'
                    : 'var(--bg-subtle)',
                color: unassignedCount > 0 ? 'var(--accent-amber)' : 'var(--text-muted)',
                border: `1px solid ${
                  unassignedCount > 0 && poolDrawerOpen
                    ? 'var(--accent-amber)'
                    : 'var(--border-ink)'
                }`,
              }}
              title={tr('展开/收起待安排场景池，支持直接拖入时间线格子', 'Toggle unassigned scene pool')}
            >
              <Inbox className="w-3.5 h-3.5" />
              <span>{tr(`待安排 ${unassignedCount}`, `Inbox ${unassignedCount}`)}</span>
            </button>
          )}

          <button
            onClick={() =>
              addPlotCard({ actId: '', trackId: '', title: tr('新待安排场景', 'New Unassigned Scene') })
            }
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition hover:bg-[var(--bg-hover)]"
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-ink)',
              color: 'var(--text-ink)',
            }}
            title={tr('先不选卷与线，直接新建待安排场景', 'Create an unassigned scene')}
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{tr('待安排', 'Inbox')}</span>
          </button>

          <button
            onClick={() => addPlotCard()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer shadow-xs transition hover:opacity-95"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{tr('新建场景', 'New Scene')}</span>
          </button>
        </div>
      </header>

      {/* Active Scene Sub-View */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {sceneSubView === 'list' && <SceneLibraryList />}
        {sceneSubView === 'timeline' && (
          <TimelineView
            embedded
            showUnassignedPool={poolDrawerOpen}
            onCloseUnassignedPool={() => setPoolDrawerOpen(false)}
          />
        )}
        {sceneSubView === 'canvas' && <PlotCanvasView embedded />}
      </div>
    </div>
  );
};
