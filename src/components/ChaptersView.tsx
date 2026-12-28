import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookMarked,
  BookOpen,
  Check,
  Copy,
  Download,
  FilePenLine,
  Flag,
  GripVertical,
  LayoutList,
  PenTool,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { getObsidianHost } from '../lib/hostBridge';
import { repoClient } from '../lib/repoClient';
import {
  countManuscriptWords,
  formatChapterOutlineForWriting,
  getCharacterStateUpToScene,
} from '../lib/storyAnalytics';
import { useNovel } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import type { PlotStatus } from '../types/novel';
import { useConfirm } from './ConfirmDialog';
import { useContextMenu } from './ContextMenu';
import { MentionRichText, MentionTextarea } from './MentionField';

const STATUS_META: Record<PlotStatus, { label: string; cls: string }> = {
  idea: { label: '待构思', cls: 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]' },
  draft: { label: '细纲', cls: 'bg-[var(--accent-indigo-soft)] text-[var(--accent-indigo)]' },
  locked: { label: '已写完', cls: 'bg-[var(--accent-sage-soft)] text-[var(--accent-sage)]' },
  cut: { label: '弃稿', cls: 'bg-[var(--bg-subtle)] text-[var(--text-faint)] line-through' },
};

const FORE_KIND_CN: Record<string, { text: string; color: string }> = {
  plant: { text: '埋坑', color: '#B84333' },
  hint: { text: '推进', color: '#A87124' },
  payoff: { text: '回收', color: '#436E5A' },
};

export const ChaptersView: React.FC = () => {
  const confirm = useConfirm();
  const { tr } = useI18n();
  const {
    repo,
    inspector,
    setInspector,
    addChapter,
    updateChapter,
    moveChapter,
    deleteChapter,
    assignSceneToChapter,
    reorderSceneInChapter,
    addPlotCard,
    notify,
  } = useNovel();

  const [subMode, setSubMode] = useState<'compose' | 'write'>('compose');
  const [poolFilter, setPoolFilter] = useState<'unassigned' | 'all'>('unassigned');
  const [actFilter, setActFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);
  const [dragSceneId, setDragSceneId] = useState<string | null>(null);
  const [dragOverChapId, setDragOverChapId] = useState<string | null>(null);
  const [refTab, setRefTab] = useState<'scenes' | 'chars' | 'world'>('scenes');
  const [copiedChapId, setCopiedChapId] = useState<string | null>(null);
  const { openContextMenu } = useContextMenu();

  const data = repo?.data;
  const colLabel = data?.axisLabels?.columnLabel || '卷 / 篇章';

  const chapters = useMemo(
    () => [...(data?.chapters ?? [])].sort((a, b) => a.order - b.order),
    [data?.chapters]
  );

  const sceneMap = useMemo(
    () => new Map((data?.plotCards ?? []).map((p) => [p.id, p])),
    [data?.plotCards]
  );
  const trackMap = useMemo(
    () => new Map((data?.tracks ?? []).map((t) => [t.id, t])),
    [data?.tracks]
  );
  const actMap = useMemo(
    () => new Map((data?.acts ?? []).map((a) => [a.id, a])),
    [data?.acts]
  );
  const charMap = useMemo(
    () => new Map((data?.characters ?? []).map((c) => [c.id, c])),
    [data?.characters]
  );
  const worldMap = useMemo(
    () => new Map((data?.worldEntries ?? []).map((w) => [w.id, w])),
    [data?.worldEntries]
  );

  const assignedSceneToChapter = useMemo(() => {
    const map = new Map<string, string>();
    for (const ch of chapters) {
      for (const sid of ch.sceneIds) {
        map.set(sid, ch.title);
      }
    }
    return map;
  }, [chapters]);

  const poolScenes = useMemo(() => {
    if (!data) return [];
    return data.plotCards.filter((sc) => {
      if (poolFilter === 'unassigned' && assignedSceneToChapter.has(sc.id)) return false;
      if (actFilter !== 'all' && sc.actId !== actFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          sc.title.toLowerCase().includes(q) ||
          sc.summary.toLowerCase().includes(q) ||
          sc.timeLabel.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data, poolFilter, actFilter, search, assignedSceneToChapter]);

  if (!data) return null;

  const targetChapter =
    chapters.find((c) => c.id === activeChapterId) ?? chapters[0] ?? null;

  const unassignedCount = data.plotCards.filter((s) => !assignedSceneToChapter.has(s.id)).length;
  const totalDraftWords = chapters.reduce((acc, ch) => acc + countManuscriptWords(ch.draft || ''), 0);

  const exportChapterDraft = async (chap: NonNullable<typeof targetChapter>) => {
    const content = `# ${chap.title}\n\n${chap.notes ? `> 备注：${chap.notes}\n\n` : ''}${chap.draft || ''}`;
    const safeName = `${chap.title.replace(/[\\/:*?"<>|]/g, '_')}.md`;
    const saved = await repoClient.exportMarkdown(repo?.projectPath ?? null, content, safeName);
    if (saved) notify(`已导出章节草稿至 ${saved}`, 'success');
  };

  const copyChapterBrief = async (
    e: React.MouseEvent,
    chap: NonNullable<typeof targetChapter>
  ) => {
    e.stopPropagation();
    const text = formatChapterOutlineForWriting(chap, data);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedChapId(chap.id);
      notify(`已复制「${chap.title}」整章细纲单，可直接粘贴到写作软件`, 'success');
      window.setTimeout(
        () => setCopiedChapId((cur) => (cur === chap.id ? null : cur)),
        2000
      );
    } catch {
      notify('复制失败，请检查剪贴板权限', 'error');
    }
  };

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
      {/* Sleek Single-Row 48px Header */}
      <header
        className="h-12 px-5 border-b flex items-center justify-between gap-3 shrink-0"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="font-serif-editorial text-[15px] font-semibold tracking-tight shrink-0">
            {tr('章节编排', 'Chapters')}
          </h2>
          <span className="text-xs hidden lg:inline truncate" style={{ color: 'var(--text-faint)' }}>
            {tr(
              '把场景拖进章节拼成目录 · 一键复制整章细纲去外部写作软件码字',
              'Assemble scenes into chapters & copy writing briefs'
            )}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Sub-mode switcher */}
          <div
            className="flex rounded-xl p-0.5 text-xs"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
          >
            <button
              onClick={() => setSubMode('compose')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium cursor-pointer transition"
              style={{
                background: subMode === 'compose' ? 'var(--bg-elevated)' : 'transparent',
                color: subMode === 'compose' ? 'var(--text-ink)' : 'var(--text-muted)',
                boxShadow: subMode === 'compose' ? 'var(--shadow-card)' : 'none',
              }}
            >
              <LayoutList className="w-3.5 h-3.5" />
              {tr('场景组章', 'Compose')}
            </button>
            <button
              onClick={() => setSubMode('write')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium cursor-pointer transition"
              style={{
                background: subMode === 'write' ? 'var(--bg-elevated)' : 'transparent',
                color: subMode === 'write' ? 'var(--accent-indigo)' : 'var(--text-muted)',
                boxShadow: subMode === 'write' ? 'var(--shadow-card)' : 'none',
              }}
              title={tr('可选：留存章节摘录或临时片段', 'Optional chapter excerpts or snippets')}
            >
              <PenTool className="w-3.5 h-3.5" />
              {tr('摘录', 'Excerpts')}
              {totalDraftWords > 0 ? ` (${totalDraftWords})` : ''}
            </button>
          </div>

          <button
            onClick={() => addPlotCard()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer"
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-ink)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            {tr('新建场景', 'New Scene')}
          </button>
          <button
            onClick={() => {
              const created = addChapter();
              if (created) setActiveChapterId(created.id);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer shadow-xs"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            {tr('新建章节', 'New Chapter')}
          </button>
        </div>
      </header>

      {/* MODE A: SPLIT-SCREEN WRITING */}
      {subMode === 'write' ? (
        <div className="flex-1 flex overflow-hidden">
          {!targetChapter ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center p-8">
              <PenTool className="w-9 h-9 opacity-30" />
              <p className="font-serif-editorial text-sm">请先新建一个章节再进入分屏写作</p>
              <button
                onClick={() => {
                  const created = addChapter('第一章');
                  if (created) setActiveChapterId(created.id);
                }}
                className="px-4 py-2 rounded-xl text-xs text-white font-medium cursor-pointer"
                style={{ background: 'var(--accent-indigo)' }}
              >
                + 新建第一章
              </button>
            </div>
          ) : (
            (() => {
              const chapScenes = targetChapter.sceneIds
                .map((sid) => sceneMap.get(sid))
                .filter((s): s is NonNullable<typeof s> => Boolean(s));
              const lastSceneId = chapScenes[chapScenes.length - 1]?.id;

              const chapCharIds = Array.from(
                new Set(chapScenes.flatMap((s) => s.characterIds))
              );
              const chapWorldIds = Array.from(
                new Set(chapScenes.flatMap((s) => s.worldIds))
              );
              const chapForeshadowings = (data.foreshadowings ?? []).flatMap((t) =>
                t.milestones
                  .filter((m) => targetChapter.sceneIds.includes(m.sceneId))
                  .map((m) => ({ thread: t, milestone: m }))
              );

              const wordCount = countManuscriptWords(targetChapter.draft || '');
              const targetWords = targetChapter.targetWords || 3000;
              const pct = Math.min(100, Math.round((wordCount / Math.max(1, targetWords)) * 100));

              return (
                <>
                  {/* Left Reference Pane: Chapter Selector + Scene Outlines + Characters/World */}
                  <aside
                    className="w-[380px] shrink-0 border-r flex flex-col overflow-hidden"
                    style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
                  >
                    {/* Chapter dropdown picker */}
                    <div
                      className="p-3 border-b space-y-2"
                      style={{ borderColor: 'var(--border-ink)' }}
                    >
                      <select
                        value={targetChapter.id}
                        onChange={(e) => setActiveChapterId(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl text-xs font-serif-editorial font-semibold outline-none cursor-pointer"
                        style={{
                          background: 'var(--bg-canvas)',
                          border: '1px solid var(--border-ink)',
                          color: 'var(--text-ink)',
                        }}
                      >
                        {chapters.map((ch) => (
                          <option key={ch.id} value={ch.id}>
                            {ch.title}（{countManuscriptWords(ch.draft || '')} 字）
                          </option>
                        ))}
                      </select>

                      <div
                        className="flex rounded-lg p-0.5 text-[11px]"
                        style={{ background: 'var(--bg-subtle)' }}
                      >
                        <button
                          onClick={() => setRefTab('scenes')}
                          className="flex-1 py-1 rounded-md font-medium cursor-pointer transition"
                          style={{
                            background: refTab === 'scenes' ? 'var(--bg-elevated)' : 'transparent',
                            color: refTab === 'scenes' ? 'var(--accent-indigo)' : 'var(--text-muted)',
                          }}
                        >
                          本章场景 ({chapScenes.length})
                        </button>
                        <button
                          onClick={() => setRefTab('chars')}
                          className="flex-1 py-1 rounded-md font-medium cursor-pointer transition"
                          style={{
                            background: refTab === 'chars' ? 'var(--bg-elevated)' : 'transparent',
                            color: refTab === 'chars' ? 'var(--accent-indigo)' : 'var(--text-muted)',
                          }}
                        >
                          人物状态 ({chapCharIds.length})
                        </button>
                        <button
                          onClick={() => setRefTab('world')}
                          className="flex-1 py-1 rounded-md font-medium cursor-pointer transition"
                          style={{
                            background: refTab === 'world' ? 'var(--bg-elevated)' : 'transparent',
                            color: refTab === 'world' ? 'var(--accent-indigo)' : 'var(--text-muted)',
                          }}
                        >
                          设定/伏笔 ({chapWorldIds.length + chapForeshadowings.length})
                        </button>
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
                      {refTab === 'scenes' && (
                        <>
                          {chapScenes.length === 0 ? (
                            <p className="text-center py-8" style={{ color: 'var(--text-faint)' }}>
                              本章尚未编入场景，可切回「编排模式」拖入场景卡。
                            </p>
                          ) : (
                            chapScenes.map((sc, idx) => (
                              <div
                                key={sc.id}
                                onClick={() => setInspector({ kind: 'plot', id: sc.id })}
                                className="p-3 rounded-xl border space-y-1.5 cursor-pointer hover:border-[var(--accent-indigo)] transition"
                                style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-serif-editorial font-semibold text-xs">
                                    {idx + 1}. {sc.title}
                                  </span>
                                  {sc.timeLabel && (
                                    <span className="text-[10px]" style={{ color: 'var(--text-faint)' }}>
                                      {sc.timeLabel}
                                    </span>
                                  )}
                                </div>
                                {sc.summary && (
                                  <div className="text-[11.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                                    <MentionRichText text={sc.summary} />
                                  </div>
                                )}
                                {sc.beats.length > 0 && (
                                  <ul className="space-y-1 pt-1 border-t" style={{ borderColor: 'var(--border-ink)' }}>
                                    {sc.beats.map((b, bi) => (
                                      <li key={bi} className="text-[11px] flex gap-1.5">
                                        <span style={{ color: 'var(--accent-indigo)' }}>•</span>
                                        <MentionRichText text={b} />
                                      </li>
                                    ))}
                                  </ul>
                                )}
                                {sc.notes && (
                                  <div
                                    className="text-[10.5px] p-2 rounded-lg mt-1"
                                    style={{ background: 'var(--bg-surface)', color: 'var(--text-muted)' }}
                                  >
                                    备注：{sc.notes}
                                  </div>
                                )}
                              </div>
                            ))
                          )}
                        </>
                      )}

                      {refTab === 'chars' && (
                        <>
                          {chapCharIds.length === 0 ? (
                            <p className="text-center py-8" style={{ color: 'var(--text-faint)' }}>
                              本章场景暂无标记出场人物。
                            </p>
                          ) : (
                            chapCharIds.map((cid) => {
                              const ch = charMap.get(cid);
                              if (!ch) return null;
                              const statesUpTo = lastSceneId
                                ? getCharacterStateUpToScene(cid, lastSceneId, data)
                                : [];
                              return (
                                <div
                                  key={cid}
                                  onClick={() => setInspector({ kind: 'character', id: cid })}
                                  className="p-3 rounded-xl border space-y-2 cursor-pointer hover:border-[var(--accent-indigo)] transition"
                                  style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
                                >
                                  <div className="flex items-center gap-2">
                                    <span
                                      className="w-2.5 h-2.5 rounded-full shrink-0"
                                      style={{ background: ch.color }}
                                    />
                                    <span className="font-semibold">{ch.name}</span>
                                    <span className="text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
                                      {ch.alias || ch.role}
                                    </span>
                                  </div>
                                  {ch.summary && (
                                    <p className="text-[11px] line-clamp-2" style={{ color: 'var(--text-muted)' }}>
                                      {ch.summary}
                                    </p>
                                  )}
                                  {statesUpTo.length > 0 && (
                                    <div className="pt-1.5 border-t space-y-1" style={{ borderColor: 'var(--border-ink)' }}>
                                      <div className="text-[10px] font-semibold flex items-center gap-1" style={{ color: 'var(--accent-indigo)' }}>
                                        <Activity className="w-3 h-3" /> 截至本章的累积状态
                                      </div>
                                      {statesUpTo.slice(-4).map((st) => (
                                        <div key={st.change.id} className="text-[11px]">
                                          <span
                                            className="px-1 py-0.2 rounded text-[9.5px] mr-1"
                                            style={{ background: 'var(--accent-indigo-soft)', color: 'var(--accent-indigo)' }}
                                          >
                                            {st.change.category}
                                          </span>
                                          <span>{st.change.detail}</span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </>
                      )}

                      {refTab === 'world' && (
                        <div className="space-y-3">
                          {chapForeshadowings.length > 0 && (
                            <div className="space-y-2">
                              <div className="text-[11px] font-semibold flex items-center gap-1" style={{ color: 'var(--accent-vermilion)' }}>
                                <Flag className="w-3.5 h-3.5" /> 本章伏笔提醒
                              </div>
                              {chapForeshadowings.map(({ thread, milestone }) => {
                                const km = FORE_KIND_CN[milestone.kind];
                                return (
                                  <div
                                    key={milestone.id}
                                    className="p-2.5 rounded-xl border space-y-1"
                                    style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
                                  >
                                    <div className="flex items-center gap-1.5">
                                      <span
                                        className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-white"
                                        style={{ background: km?.color }}
                                      >
                                        {km?.text}
                                      </span>
                                      <span className="font-semibold">{thread.title}</span>
                                    </div>
                                    {milestone.note && (
                                      <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                        {milestone.note}
                                      </p>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {chapWorldIds.length > 0 && (
                            <div className="space-y-2">
                              <div className="text-[11px] font-semibold flex items-center gap-1" style={{ color: 'var(--accent-indigo)' }}>
                                <BookOpen className="w-3.5 h-3.5" /> 本章关联设定
                              </div>
                              {chapWorldIds.map((wid) => {
                                const w = worldMap.get(wid);
                                if (!w) return null;
                                return (
                                  <div
                                    key={wid}
                                    onClick={() => setInspector({ kind: 'world', id: wid })}
                                    className="p-2.5 rounded-xl border cursor-pointer hover:border-[var(--accent-indigo)] transition space-y-1"
                                    style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
                                  >
                                    <div className="font-semibold">{w.title}</div>
                                    <p className="text-[11px] line-clamp-3" style={{ color: 'var(--text-muted)' }}>
                                      {w.summary || w.details}
                                    </p>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {chapForeshadowings.length === 0 && chapWorldIds.length === 0 && (
                            <p className="text-center py-8" style={{ color: 'var(--text-faint)' }}>
                              本章暂未关联设定或伏笔。
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </aside>

                  {/* Right Distraction-Free Drafting / Detailed Outline Pane */}
                  <section className="flex-1 flex flex-col overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
                    <div
                      className="px-8 py-3 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
                      style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
                    >
                      <input
                        value={targetChapter.title}
                        onChange={(e) => updateChapter(targetChapter.id, { title: e.target.value })}
                        className="font-serif-editorial font-bold text-lg bg-transparent outline-none flex-1 min-w-[200px]"
                      />
                      <div className="flex items-center gap-3 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-code font-semibold" style={{ color: 'var(--accent-indigo)' }}>
                            {wordCount.toLocaleString()} 字
                          </span>
                          <span style={{ color: 'var(--text-faint)' }}>/</span>
                          <input
                            type="number"
                            min={200}
                            step={500}
                            value={targetWords}
                            onChange={(e) =>
                              updateChapter(targetChapter.id, {
                                targetWords: Math.max(200, Number(e.target.value) || 3000),
                              })
                            }
                            className="w-16 px-1.5 py-0.5 rounded text-xs font-mono-code text-center outline-none"
                            style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                            title="本章目标字数"
                          />
                          <div className="w-20 h-2 rounded-full overflow-hidden" style={{ background: 'var(--bg-subtle)' }}>
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${pct}%`,
                                background: pct >= 100 ? 'var(--accent-sage)' : 'var(--accent-indigo)',
                              }}
                            />
                          </div>
                        </div>

                        <button
                          onClick={() => { void exportChapterDraft(targetChapter); }}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)]"
                          style={{ border: '1px solid var(--border-ink)' }}
                          title="导出本章细纲 / 正文草稿"
                        >
                          <Download className="w-3.5 h-3.5" /> 导出本章
                        </button>
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto px-8 py-6">
                      <div className="max-w-3xl mx-auto space-y-4">
                        <input
                          value={targetChapter.notes}
                          onChange={(e) => updateChapter(targetChapter.id, { notes: e.target.value })}
                          placeholder="备注（章末卡点、爽点或情绪目标…）"
                          className="w-full px-3.5 py-2 rounded-xl text-xs outline-none"
                          style={{
                            background: 'var(--bg-surface)',
                            border: '1px solid var(--border-ink)',
                            color: 'var(--text-muted)',
                          }}
                        />

                        <MentionTextarea
                          value={targetChapter.draft || ''}
                          onChange={(v) => updateChapter(targetChapter.id, { draft: v })}
                          rows={22}
                          placeholder="在这里直接展开本章细纲或写正文草稿… 输入 @ 或 [[ 可随时引用并悬停速查角色/设定"
                          className="w-full px-6 py-5 rounded-2xl font-serif-editorial outline-none min-h-[460px]"
                          style={{
                            background: 'var(--bg-input)',
                            border: '1px solid var(--border-input)',
                            color: 'var(--text-ink)',
                            boxShadow: 'var(--shadow-card)',
                            fontSize: 'var(--editor-font-size, 16px)',
                            lineHeight: 'var(--editor-line-height, 1.85)',
                          }}
                        />
                      </div>
                    </div>
                  </section>
                </>
              );
            })()
          )}
        </div>
      ) : (
        /* MODE B: COMPOSE CHAPTERS FROM SCENES */
        <div className="flex-1 flex overflow-hidden">
          {/* LEFT: Scene Pool */}
          <div
            className="w-[340px] shrink-0 border-r flex flex-col overflow-hidden"
            style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
          >
            <div className="p-3.5 border-b space-y-2.5" style={{ borderColor: 'var(--border-ink)' }}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">场景库</span>
                <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  待编章 {unassignedCount} / 共 {data.plotCards.length}
                </span>
              </div>

              <div
                className="flex rounded-lg p-0.5 text-xs"
                style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
              >
                <button
                  onClick={() => setPoolFilter('unassigned')}
                  className="flex-1 py-1 rounded-md text-xs font-medium cursor-pointer transition"
                  style={{
                    background: poolFilter === 'unassigned' ? 'var(--bg-elevated)' : 'transparent',
                    color: poolFilter === 'unassigned' ? 'var(--text-ink)' : 'var(--text-muted)',
                  }}
                >
                  未编入章节 ({unassignedCount})
                </button>
                <button
                  onClick={() => setPoolFilter('all')}
                  className="flex-1 py-1 rounded-md text-xs font-medium cursor-pointer transition"
                  style={{
                    background: poolFilter === 'all' ? 'var(--bg-elevated)' : 'transparent',
                    color: poolFilter === 'all' ? 'var(--text-ink)' : 'var(--text-muted)',
                  }}
                >
                  全部场景 ({data.plotCards.length})
                </button>
              </div>

              <div className="flex gap-1.5">
                <div className="relative flex-1">
                  <Search
                    className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--text-faint)' }}
                  />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="搜索场景…"
                    className="w-full pl-8 pr-2.5 py-1.5 rounded-md text-xs outline-none"
                    style={{
                      background: 'var(--bg-canvas)',
                      border: '1px solid var(--border-ink)',
                      color: 'var(--text-ink)',
                    }}
                  />
                </div>
                <select
                  value={actFilter}
                  onChange={(e) => setActFilter(e.target.value)}
                  className="px-2 py-1.5 rounded-md text-xs outline-none cursor-pointer max-w-[120px]"
                  style={{
                    background: 'var(--bg-canvas)',
                    border: '1px solid var(--border-ink)',
                    color: 'var(--text-ink)',
                  }}
                  title={`按${colLabel}筛选`}
                >
                  <option value="all">全部{colLabel}</option>
                  {data.acts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {poolScenes.length === 0 ? (
                <div className="text-center py-10 text-xs" style={{ color: 'var(--text-faint)' }}>
                  {poolFilter === 'unassigned'
                    ? '所有场景都已编入章节！'
                    : '没有匹配的场景'}
                </div>
              ) : (
                poolScenes.map((sc) => {
                  const track = trackMap.get(sc.trackId);
                  const act = actMap.get(sc.actId);
                  const assignedChap = assignedSceneToChapter.get(sc.id);
                  const isSelected = inspector?.kind === 'plot' && inspector.id === sc.id;

                  return (
                    <div
                      key={sc.id}
                      draggable
                      onDragStart={() => setDragSceneId(sc.id)}
                      onDragEnd={() => {
                        setDragSceneId(null);
                        setDragOverChapId(null);
                      }}
                      onDoubleClick={() => setInspector({ kind: 'plot', id: sc.id })}
                      className="rounded-lg p-2.5 cursor-grab active:cursor-grabbing transition group"
                      style={{
                        background: 'var(--bg-elevated)',
                        border: isSelected
                          ? '1.5px solid var(--accent-indigo)'
                          : '1px solid var(--border-ink)',
                        borderLeft: `4px solid ${track?.color ?? '#2B4C7E'}`,
                      }}
                      title="拖拽到右侧任意章节 · 双击编辑场景详情"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1 min-w-0">
                          <GripVertical className="w-3.5 h-3.5 shrink-0 opacity-40" />
                          <span className="font-serif-editorial font-semibold text-xs truncate">
                            {sc.title}
                          </span>
                        </div>
                        {targetChapter && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              assignSceneToChapter(sc.id, targetChapter.id);
                            }}
                            className="opacity-0 group-hover:opacity-100 shrink-0 px-1.5 py-0.5 rounded text-[10px] font-medium flex items-center gap-0.5 cursor-pointer transition"
                            style={{
                              background: 'var(--accent-indigo-soft)',
                              color: 'var(--accent-indigo)',
                            }}
                            title={`编入「${targetChapter.title}」`}
                          >
                            编入
                            <ArrowRight className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>

                      <div className="mt-1 flex items-center gap-1.5 flex-wrap text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                        {act && <span>{act.name.split('·')[0].trim()}</span>}
                        {sc.timeLabel && <span>· {sc.timeLabel}</span>}
                      </div>

                      {sc.summary && (
                        <p className="text-[11px] mt-1 line-clamp-2" style={{ color: 'var(--text-muted)' }}>
                          {sc.summary}
                        </p>
                      )}

                      {assignedChap && (
                        <div className="mt-1.5 text-[10px] font-medium" style={{ color: 'var(--accent-indigo)' }}>
                          当前属于：{assignedChap}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* RIGHT: Chapters List */}
          <div className="flex-1 overflow-y-auto p-6">
            {chapters.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-center paper-surface rounded-xl p-8">
                <BookMarked className="w-10 h-10 mb-3 opacity-35" style={{ color: 'var(--accent-indigo)' }} />
                <p className="font-serif-editorial font-semibold">还没有编排任何章节</p>
                <p className="text-xs mt-1 mb-4" style={{ color: 'var(--text-muted)' }}>
                  点击「新建章节」，然后把左侧写好的场景拖进章节里组合成正文目录
                </p>
                <button
                  onClick={() => {
                    const created = addChapter('第一章');
                    if (created) setActiveChapterId(created.id);
                  }}
                  className="px-4 py-2 rounded-lg text-xs text-white font-medium cursor-pointer"
                  style={{ background: 'var(--accent-indigo)' }}
                >
                  + 新建第一章
                </button>
              </div>
            ) : (
              <div className="max-w-4xl mx-auto space-y-4">
                {chapters.map((chap, chapIdx) => {
                  const isSelectedChap = targetChapter?.id === chap.id;
                  const isDropTarget = dragOverChapId === chap.id;
                  const scenes = chap.sceneIds
                    .map((sid) => sceneMap.get(sid))
                    .filter((s): s is NonNullable<typeof s> => Boolean(s));
                  const chapWords = countManuscriptWords(chap.draft || '');

                  return (
                    <div
                      key={chap.id}
                      onClick={() => setActiveChapterId(chap.id)}
                      onContextMenu={(e) =>
                        openContextMenu(
                          e,
                          [
                            {
                              label: '复制整章细纲去写作软件',
                              icon: <Copy className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
                              onClick: () => void copyChapterBrief(e, chap),
                            },
                            { type: 'divider' },
                            {
                              label: '上移一章',
                              disabled: chapIdx === 0,
                              icon: <ArrowUp className="w-3.5 h-3.5" />,
                              onClick: () => moveChapter(chap.id, -1),
                            },
                            {
                              label: '下移一章',
                              disabled: chapIdx === chapters.length - 1,
                              icon: <ArrowDown className="w-3.5 h-3.5" />,
                              onClick: () => moveChapter(chap.id, 1),
                            },
                            {
                              label: '新建章节',
                              icon: <Plus className="w-3.5 h-3.5" />,
                              onClick: () => {
                                const created = addChapter();
                                if (created) setActiveChapterId(created.id);
                              },
                            },
                            { type: 'divider' },
                            {
                              label: '删除章节（保留内部场景）',
                              danger: true,
                              icon: <Trash2 className="w-3.5 h-3.5" />,
                              onClick: () => {
                                void confirm({
                                  title: '删除章节',
                                  message: `确定删除章节「${chap.title}」吗？（场景不会被删除）`,
                                  confirmText: '删除',
                                  danger: true,
                                }).then((ok) => {
                                  if (ok) deleteChapter(chap.id);
                                });
                              },
                            },
                          ],
                          `章节：${chap.title}`
                        )
                      }
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOverChapId(chap.id);
                      }}
                      onDragLeave={() => setDragOverChapId((cur) => (cur === chap.id ? null : cur))}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragSceneId) {
                          assignSceneToChapter(dragSceneId, chap.id);
                          setActiveChapterId(chap.id);
                        }
                        setDragSceneId(null);
                        setDragOverChapId(null);
                      }}
                      className="paper-surface rounded-xl p-4 transition-all space-y-3"
                      style={{
                        border: isDropTarget
                          ? '2px dashed var(--accent-indigo)'
                          : isSelectedChap
                            ? '1.5px solid var(--accent-indigo)'
                            : '1px solid var(--border-ink)',
                        background: isDropTarget ? 'var(--accent-indigo-soft)' : 'var(--bg-surface)',
                      }}
                    >
                      {/* Chapter Header */}
                      <div className="flex flex-wrap items-center gap-2.5 justify-between">
                        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                          <BookMarked
                            className="w-4 h-4 shrink-0"
                            style={{ color: isSelectedChap ? 'var(--accent-indigo)' : 'var(--text-muted)' }}
                          />
                          <input
                            value={chap.title}
                            onChange={(e) => updateChapter(chap.id, { title: e.target.value })}
                            className="font-serif-editorial font-semibold text-base bg-transparent outline-none flex-1 border-b border-transparent focus:border-[var(--border-strong)]"
                            style={{ color: 'var(--text-ink)' }}
                          />
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[11px] font-mono-code mr-1" style={{ color: 'var(--text-faint)' }}>
                            {scenes.length} 场{chapWords > 0 ? ` · ${chapWords} 字` : ''}
                          </span>
                          {getObsidianHost() && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                void (async () => {
                                  try {
                                    const obsHost = getObsidianHost();
                                    if (!obsHost) return;
                                    const brief = formatChapterOutlineForWriting(chap, data);
                                    const notePath =
                                      await obsHost.openOrCreateDraftNote({
                                        bookTitle: data.meta.title || repo.projectName,
                                        title: chap.title || '未命名章节',
                                        existingPath: chap.linkedNotePath,
                                        initialContent: `---\ninkbranch_chapter: "${chap.id}"\nbook: "${data.meta.title}"\n---\n\n# ${chap.title}\n\n> [!abstract] 本章场景细纲（由墨枝生成）\n${brief
                                          .split('\n')
                                          .map((line) => `> ${line}`)
                                          .join('\n')}\n\n`,
                                      });
                                    if (notePath && notePath !== chap.linkedNotePath) {
                                      updateChapter(chap.id, { linkedNotePath: notePath });
                                    }
                                  } catch (err) {
                                    notify(
                                      `打开正文笔记失败：${err instanceof Error ? err.message : String(err)}`,
                                      'error'
                                    );
                                  }
                                })();
                              }}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 cursor-pointer transition"
                              style={{
                                background: 'var(--accent-sage-soft)',
                                color: 'var(--accent-sage)',
                              }}
                              title={
                                chap.linkedNotePath
                                  ? `在 Obsidian 右侧分屏打开：${chap.linkedNotePath}`
                                  : '在 Obsidian 右侧分屏新建或打开本章 Markdown 正文'
                              }
                            >
                              <FilePenLine className="w-3 h-3" />
                              {chap.linkedNotePath ? '打开正文' : '分屏写正文'}
                            </button>
                          )}
                          <button
                            onClick={(e) => void copyChapterBrief(e, chap)}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 cursor-pointer transition"
                            style={{
                              background:
                                copiedChapId === chap.id
                                  ? 'var(--accent-sage-soft)'
                                  : 'var(--accent-indigo-soft)',
                              color:
                                copiedChapId === chap.id
                                  ? 'var(--accent-sage)'
                                  : 'var(--accent-indigo)',
                            }}
                            title="复制本章全部场景细纲、人物状态与伏笔提醒到剪贴板，方便去写作软件码字"
                          >
                            {copiedChapId === chap.id ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            {copiedChapId === chap.id ? '已复制细纲' : '复制整章细纲'}
                          </button>
                          <select
                            value={chap.status}
                            onChange={(e) => updateChapter(chap.id, { status: e.target.value as PlotStatus })}
                            className={`px-2 py-0.5 rounded text-[11px] font-medium outline-none cursor-pointer ${STATUS_META[chap.status].cls}`}
                          >
                            <option value="idea">待构思</option>
                            <option value="draft">细纲</option>
                            <option value="locked">已写完</option>
                            <option value="cut">弃稿</option>
                          </select>
                          {chapIdx > 0 && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                moveChapter(chap.id, -1);
                              }}
                              className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                              title="章序上移"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {chapIdx < chapters.length - 1 && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                moveChapter(chap.id, 1);
                              }}
                              className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                              title="章序下移"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              void confirm({
                                title: '删除章节',
                                message: `确定删除章节「${chap.title}」？（里面的场景不会丢失，会回到场景库）`,
                                confirmText: '删除',
                                danger: true,
                              }).then((ok) => {
                                if (ok) deleteChapter(chap.id);
                              });
                            }}
                            className="p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
                            title="删除章节（场景保留）"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Composed Scenes inside this Chapter */}
                      <div className="space-y-2">
                        {scenes.length === 0 ? (
                          <div
                            className="py-4 px-3 rounded-lg border border-dashed text-center text-xs"
                            style={{ borderColor: 'var(--border-strong)', color: 'var(--text-faint)' }}
                          >
                            将左侧场景拖拽到此处，组成本章内容
                          </div>
                        ) : (
                          scenes.map((sc, sIdx) => {
                            const track = trackMap.get(sc.trackId);
                            return (
                              <div
                                key={sc.id}
                                draggable
                                onDragStart={() => setDragSceneId(sc.id)}
                                onDragEnd={() => {
                                  setDragSceneId(null);
                                  setDragOverChapId(null);
                                }}
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  setInspector({ kind: 'plot', id: sc.id });
                                }}
                                className="rounded-lg px-3 py-2.5 flex items-start gap-2.5 group/sc cursor-pointer"
                                style={{
                                  background: 'var(--bg-elevated)',
                                  border:
                                    inspector?.kind === 'plot' && inspector.id === sc.id
                                      ? '1.5px solid var(--accent-indigo)'
                                      : '1px solid var(--border-ink)',
                                  borderLeft: `4px solid ${track?.color ?? '#2B4C7E'}`,
                                }}
                                title="双击在右侧编辑场景详情"
                              >
                                <span
                                  className="font-mono-code text-[11px] font-semibold mt-0.5 w-5 shrink-0 text-center"
                                  style={{ color: 'var(--text-faint)' }}
                                >
                                  {sIdx + 1}
                                </span>

                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-serif-editorial font-semibold text-sm">
                                      {sc.title}
                                    </span>
                                    {sc.timeLabel && (
                                      <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                        {sc.timeLabel}
                                      </span>
                                    )}
                                    <div className="flex items-center gap-1 ml-auto">
                                      {sc.characterIds.slice(0, 3).map((cid) => {
                                        const ch = charMap.get(cid);
                                        if (!ch) return null;
                                        return (
                                          <span
                                            key={cid}
                                            className="px-1.5 py-0.2 rounded text-[10px] text-white"
                                            style={{ background: ch.color }}
                                          >
                                            {ch.name}
                                          </span>
                                        );
                                      })}
                                    </div>
                                  </div>
                                  {sc.summary && (
                                    <div className="text-xs mt-1 line-clamp-2" style={{ color: 'var(--text-muted)' }}>
                                      <MentionRichText text={sc.summary} />
                                    </div>
                                  )}
                                </div>

                                <div className="flex items-center gap-0.5 opacity-0 group-hover/sc:opacity-100 transition shrink-0">
                                  {sIdx > 0 && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        reorderSceneInChapter(chap.id, sc.id, -1);
                                      }}
                                      className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                                      title="场景上移"
                                    >
                                      <ArrowUp className="w-3 h-3" />
                                    </button>
                                  )}
                                  {sIdx < scenes.length - 1 && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        reorderSceneInChapter(chap.id, sc.id, 1);
                                      }}
                                      className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                                      title="场景下移"
                                    >
                                      <ArrowDown className="w-3 h-3" />
                                    </button>
                                  )}
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      assignSceneToChapter(sc.id, null);
                                    }}
                                    className="p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
                                    title="移出本章（回到场景库）"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>

                      {/* Chapter Author's Note */}
                      <input
                        value={chap.notes}
                        onChange={(e) => updateChapter(chap.id, { notes: e.target.value })}
                        placeholder="备注（记一下本章节奏、章末卡点或修改想法…）"
                        className="w-full px-3 py-1.5 rounded-lg text-xs outline-none"
                        style={{
                          background: 'var(--bg-canvas)',
                          border: '1px solid var(--border-ink)',
                          color: 'var(--text-ink)',
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
