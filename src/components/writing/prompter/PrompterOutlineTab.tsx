import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUpRight,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Copy,
  Flag,
  LayoutList,
  Pencil,
  Plus,
  Quote,
  Search,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import {
  FORESHADOWING_KIND_MAP,
  getForeshadowingKindLabel,
  getPlotStatusLabel,
  PLOT_STATUS_MAP,
} from '../../../lib/storyConstants';
import { useI18n } from '../../../store/SettingsContext';
import type {
  Chapter,
  InspectorTarget,
  NovelData,
  PlotCard,
  TimelineTrack,
} from '../../../types/novel';
import { MentionRichText } from '../../MentionField';
import { PrompterNextLookaheadCard } from './PrompterNextLookaheadCard';
import type { ChapterContinuityResult, ForeshadowingItem } from './prompterShared';

export interface PrompterOutlineTabProps {
  data: NovelData;
  chapters: Chapter[];
  chapter: Chapter;
  chapScenes: PlotCard[];
  trackMap: Map<string, TimelineTrack>;
  checkedBeatSet: Set<string>;
  beatStats: { total: number; checked: number; percent: number; allDone: boolean };
  sceneForeshadowingMap: Map<string, ForeshadowingItem[]>;
  foreshadowPlantChapterMap: Map<string, string>;
  hasChapterNotes: boolean;
  prevChapterTail: {
    chapterId: string;
    chapterTitle: string;
    tailText: string;
    hook?: string;
  } | null;
  continuity: ChapterContinuityResult | null;
  nextLookaheadOpen: boolean;
  onToggleNextLookahead: () => void;
  onSelectChapter: (chapterId: string) => void;
  onToggleBeatKey: (beatKey: string) => void;
  onInsertText: (text: string) => void;
  onSetInspector: (target: InspectorTarget) => void;
  onJumpToChapters?: () => void;
  onUpdatePlotCard?: (sceneId: string, patch: Partial<PlotCard>) => void;
  onAttachPlotToChapter?: (sceneId: string) => void;
  onCreatePlotInChapter?: (title: string) => void;
  onCopyChapterBrief?: () => void;
}

export const PrompterOutlineTab: React.FC<PrompterOutlineTabProps> = ({
  data,
  chapters,
  chapter,
  chapScenes,
  trackMap,
  checkedBeatSet,
  beatStats,
  sceneForeshadowingMap,
  foreshadowPlantChapterMap,
  hasChapterNotes,
  prevChapterTail,
  continuity,
  nextLookaheadOpen,
  onToggleNextLookahead,
  onSelectChapter,
  onToggleBeatKey,
  onInsertText,
  onSetInspector,
  onJumpToChapters,
  onUpdatePlotCard,
  onAttachPlotToChapter,
  onCreatePlotInChapter,
  onCopyChapterBrief,
}) => {
  const { locale, tr } = useI18n();
  const [prevTailOpen, setPrevTailOpen] = useState(false);
  const [editingPlotId, setEditingPlotId] = useState<string | null>(null);
  const [editingPlotDraft, setEditingPlotDraft] = useState('');
  const [attachPickerOpen, setAttachPickerOpen] = useState(false);
  const [attachQuery, setAttachQuery] = useState('');
  const [newPlotInputOpen, setNewPlotInputOpen] = useState(false);
  const [newPlotTitleDraft, setNewPlotTitleDraft] = useState('');

  useEffect(() => {
    setPrevTailOpen(false);
    setEditingPlotId(null);
    setAttachPickerOpen(false);
    setNewPlotInputOpen(false);
  }, [chapter.id]);

  const attachablePlots = useMemo(() => {
    const attachedSet = new Set(chapter.sceneIds);
    const allAssigned = new Set<string>();
    for (const ch of chapters) {
      for (const sid of ch.sceneIds) allAssigned.add(sid);
    }
    const q = attachQuery.trim().toLowerCase();
    return data.plotCards
      .filter((p) => !attachedSet.has(p.id))
      .filter((p) => {
        if (!q) return true;
        return p.title.toLowerCase().includes(q) || p.summary.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const ua = allAssigned.has(a.id) ? 1 : 0;
        const ub = allAssigned.has(b.id) ? 1 : 0;
        if (ua !== ub) return ua - ub;
        return (a.order ?? 0) - (b.order ?? 0);
      })
      .slice(0, 30);
  }, [attachQuery, chapter.sceneIds, chapters, data.plotCards]);

  return (
            <>
              {/* Previous Chapter Tail Peek (上章接茬) */}
              {prevChapterTail && (prevChapterTail.tailText || prevChapterTail.hook) && (
                <div
                  className="rounded-xl border overflow-hidden"
                  style={{
                    background: 'var(--bg-canvas)',
                    borderColor: 'var(--border-ink)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setPrevTailOpen((v) => !v)}
                    className="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-[0.88em] cursor-pointer hover:bg-[var(--bg-hover)] transition"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      {prevTailOpen ? (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <Quote className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
                      <span className="font-medium truncate">
                        {tr('上章接茬：', 'Prev tail: ')}
                        {prevChapterTail.chapterTitle}
                      </span>
                    </span>
                    <span className="text-[0.82em] shrink-0" style={{ color: 'var(--text-faint)' }}>
                      {prevTailOpen ? tr('收起', 'Hide') : tr('展开', 'Peek')}
                    </span>
                  </button>
                  {prevTailOpen && (
                    <div
                      className="px-3.5 pb-3 pt-2 border-t space-y-2 text-[0.92em]"
                      style={{ borderColor: 'var(--border-ink)' }}
                    >
                      {prevChapterTail.tailText && (
                        <p
                          className="leading-relaxed whitespace-pre-wrap break-words font-serif-editorial"
                          style={{ color: 'var(--text-ink)' }}
                        >
                          {prevChapterTail.tailText}
                        </p>
                      )}
                      {prevChapterTail.hook && (
                        <div
                          className="px-2.5 py-1.5 rounded-lg text-[0.88em] leading-relaxed"
                          style={{
                            background: 'var(--accent-amber-soft)',
                            color: 'var(--text-ink)',
                          }}
                        >
                          <span className="font-semibold mr-1" style={{ color: 'var(--accent-amber)' }}>
                            {tr('章尾钩子：', 'Hook: ')}
                          </span>
                          {prevChapterTail.hook}
                        </div>
                      )}
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => onSelectChapter(prevChapterTail.chapterId)}
                          className="text-[0.84em] font-medium cursor-pointer hover:underline"
                          style={{ color: 'var(--accent-indigo)' }}
                        >
                          {tr('跳去上一章 →', 'Open previous chapter →')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Unified Compact Chapter Brief (合成细纲单) */}
              {chapScenes.length === 0 ? (
                <div className="space-y-2">
                  {(hasChapterNotes) && (
                    <div
                      className="rounded-xl px-3 py-2 border text-[0.9em] leading-snug space-y-1"
                      style={{
                        background: 'var(--bg-canvas)',
                        borderColor: 'var(--border-ink)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {chapter.notes?.trim() && (
                        <div>
                          <span className="text-[0.84em] font-semibold mr-1.5" style={{ color: 'var(--text-faint)' }}>
                            {tr('备注', 'Note')}
                          </span>
                          <MentionRichText text={chapter.notes.trim()} />
                        </div>
                      )}
                      {chapter.hook?.trim() && (
                        <div>
                          <span className="text-[0.84em] font-semibold mr-1.5" style={{ color: 'var(--text-faint)' }}>
                            {tr('钩子', 'Hook')}
                          </span>
                          <MentionRichText text={chapter.hook.trim()} />
                        </div>
                      )}
                    </div>
                  )}
                  <div
                    className="rounded-xl p-5 text-center space-y-2.5"
                    style={{
                      background: 'var(--bg-canvas)',
                      border: '1px dashed var(--border-strong)',
                    }}
                  >
                    <LayoutList
                      className="w-6 h-6 mx-auto opacity-40"
                      style={{ color: 'var(--text-muted)' }}
                    />
                    <div className="space-y-1">
                      <p className="font-serif-editorial font-semibold text-[1em]">
                        {tr('本章尚未编排任何情节', 'No plots assigned to this chapter')}
                      </p>
                      <p
                        className="text-[0.9em] leading-relaxed"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {tr(
                          '可直接挂入已有情节或新建细纲，也可以前往「编排」视图批量拖拽。',
                          'Attach an existing plot or create one below, or switch to Compose to drag and drop.'
                        )}
                      </p>
                    </div>
                    {onJumpToChapters && (
                      <button
                        type="button"
                        onClick={onJumpToChapters}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[0.84em] font-semibold text-white cursor-pointer transition hover:opacity-90"
                        style={{ background: 'var(--accent-indigo)' }}
                      >
                        <LayoutList className="w-3.5 h-3.5" />
                        {tr('前往章节编排', 'Go to Chapters')}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div
                  className="rounded-xl border divide-y overflow-hidden"
                  style={{
                    background: 'var(--bg-canvas)',
                    borderColor: 'var(--border-ink)',
                  }}
                >
                  {/* Slim Top Strip: chapter note + inline mini beat progress */}
                  {(hasChapterNotes || beatStats.total > 0) && (
                    <div
                      className="px-3 py-2 flex items-start justify-between gap-2 text-[0.88em]"
                      style={{
                        background: 'var(--bg-subtle)',
                        borderColor: 'var(--border-ink)',
                      }}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5 leading-snug">
                        {chapter.notes?.trim() && (
                          <div className="break-words" style={{ color: 'var(--text-ink)' }}>
                            <span
                              className="text-[0.84em] font-semibold mr-1.5"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {tr('备注', 'Note')}
                            </span>
                            <MentionRichText text={chapter.notes.trim()} />
                          </div>
                        )}
                        {chapter.hook?.trim() && (
                          <div className="break-words" style={{ color: 'var(--text-muted)' }}>
                            <span
                              className="text-[0.84em] font-semibold mr-1.5"
                              style={{ color: 'var(--accent-amber)' }}
                            >
                              {tr('钩子', 'Hook')}
                            </span>
                            <MentionRichText text={chapter.hook.trim()} />
                          </div>
                        )}
                      </div>

                      {beatStats.total > 0 && (
                        <div
                          className="shrink-0 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[0.82em] font-medium"
                          style={{
                            background: beatStats.allDone
                              ? 'var(--accent-sage-soft)'
                              : 'var(--bg-elevated)',
                            color: beatStats.allDone
                              ? 'var(--accent-sage)'
                              : 'var(--text-muted)',
                            border: '1px solid var(--border-ink)',
                          }}
                        >
                          {beatStats.allDone && <CheckCircle2 className="w-3 h-3 shrink-0" />}
                          <span className="font-mono-code whitespace-nowrap">
                            {beatStats.checked}/{beatStats.total}
                          </span>
                          <span
                            className="w-10 h-1.5 rounded-full overflow-hidden shrink-0"
                            style={{ background: 'var(--bg-subtle)' }}
                          >
                            <span
                              className="block h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${beatStats.percent}%`,
                                background: beatStats.allDone
                                  ? 'var(--accent-sage)'
                                  : 'var(--accent-indigo)',
                              }}
                            />
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Synthesized Continuous Plot Sections */}
                  {chapScenes.map((sc, idx) => {
                    const track = trackMap.get(sc.trackId);
                    const accentColor = track?.color || 'var(--accent-indigo)';
                    const directive = chapter.sceneDirectives?.[sc.id];
                    const sceneForeshadowings = sceneForeshadowingMap.get(sc.id) ?? [];
                    const isLastScene = idx === chapScenes.length - 1;
                    const transitionOut = directive?.transitionOut?.trim();

                    return (
                      <div key={`${sc.id}-${idx}`} className="flex flex-col">
                        <article
                          className="group/sc px-3 py-2 space-y-1 transition-colors hover:bg-[var(--bg-hover)]/45"
                          style={{
                            boxShadow: `inset 3px 0 0 ${accentColor}`,
                            borderColor: 'var(--border-ink)',
                          }}
                        >
                          {/* 1-line Plot Header */}
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="font-mono-code text-[0.82em] font-semibold shrink-0 select-none"
                              style={{ color: accentColor }}
                            >
                              {String(idx + 1).padStart(2, '0')}.
                            </span>
                            <h4 className="font-serif-editorial font-semibold text-[0.98em] leading-snug truncate">
                              {sc.title || tr('未命名情节', 'Untitled plot')}
                            </h4>
                            {sc.timeLabel && (
                              <span
                                className="px-1.5 py-0.2 rounded text-[0.78em] shrink-0 hidden sm:inline truncate max-w-[110px]"
                                style={{
                                  background: 'var(--bg-subtle)',
                                  color: 'var(--text-faint)',
                                }}
                              >
                                {sc.timeLabel}
                              </span>
                            )}
                            <div className="ml-auto flex items-center gap-0.5 shrink-0">
                              {onUpdatePlotCard && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdatePlotCard(sc.id, {
                                      status: sc.status === 'locked' ? 'draft' : 'locked',
                                    })
                                  }
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[0.74em] font-medium cursor-pointer transition hover:opacity-85 whitespace-nowrap"
                                  style={
                                    sc.status === 'locked'
                                      ? {
                                          background: 'var(--accent-sage-soft)',
                                          color: 'var(--accent-sage)',
                                        }
                                      : {
                                          background: 'var(--bg-subtle)',
                                          color: 'var(--text-muted)',
                                        }
                                  }
                                  title={
                                    sc.status === 'locked'
                                      ? tr('已标为写完，点击恢复为细纲', 'Completed — click to mark as draft')
                                      : tr('标为已写完（同步到画布、清单和进程图）', 'Mark written (syncs across Plot views)')
                                  }
                                >
                                  <Check className="w-2.5 h-2.5" />
                                  <span>{sc.status === 'locked' ? tr('已写完', 'Done') : tr('写完', 'Done')}</span>
                                </button>
                              )}
                              {onUpdatePlotCard && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPlotId(sc.id);
                                    setEditingPlotDraft(sc.summary ?? '');
                                  }}
                                  className="p-1 rounded opacity-0 group-hover/sc:opacity-100 focus:opacity-100 cursor-pointer hover:bg-[var(--bg-subtle)] transition shrink-0"
                                  style={{ color: 'var(--text-muted)' }}
                                  title={tr('就地修改细纲', 'Quick edit summary')}
                                  aria-label={tr('就地修改细纲', 'Quick edit summary')}
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onSetInspector({ kind: 'plot', id: sc.id })}
                                className="p-1 rounded opacity-0 group-hover/sc:opacity-100 focus:opacity-100 cursor-pointer hover:bg-[var(--bg-subtle)] transition shrink-0"
                                style={{ color: 'var(--text-muted)' }}
                                title={tr('打开情节工作台 ↗', 'Open Plot Workbench ↗')}
                                aria-label={tr('打开情节工作台', 'Open Plot Workbench')}
                              >
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Compact Plot Summary (inline editable) */}
                          {editingPlotId === sc.id && onUpdatePlotCard ? (
                            <div className="space-y-1 pt-0.5">
                              <textarea
                                value={editingPlotDraft}
                                onChange={(e) => setEditingPlotDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') {
                                    e.preventDefault();
                                    setEditingPlotId(null);
                                  } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                    e.preventDefault();
                                    onUpdatePlotCard(sc.id, { summary: editingPlotDraft.trim() });
                                    setEditingPlotId(null);
                                  }
                                }}
                                rows={3}
                                autoFocus
                                className="w-full px-2.5 py-1.5 rounded-lg text-[0.92em] leading-snug outline-none resize-y"
                                style={{
                                  background: 'var(--bg-input)',
                                  border: '1px solid var(--border-strong)',
                                  color: 'var(--text-ink)',
                                }}
                                placeholder={tr('输入情节细纲…', 'Enter plot summary…')}
                              />
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingPlotId(null)}
                                  className="px-2 py-0.5 rounded-md text-[0.8em] cursor-pointer hover:bg-[var(--bg-hover)]"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {tr('取消', 'Cancel')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onUpdatePlotCard(sc.id, { summary: editingPlotDraft.trim() });
                                    setEditingPlotId(null);
                                  }}
                                  className="px-2 py-0.5 rounded-md text-[0.8em] font-medium text-white cursor-pointer hover:opacity-90"
                                  style={{ background: 'var(--accent-indigo)' }}
                                >
                                  {tr('保存', 'Save')}
                                </button>
                              </div>
                            </div>
                          ) : sc.summary?.trim() ? (
                            <div
                              className="text-[0.94em] leading-snug whitespace-pre-wrap break-words pl-5"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <MentionRichText text={sc.summary.trim()} />
                            </div>
                          ) : null}

                          {/* Tight Checkable Beats */}
                          {sc.beats.length > 0 && (
                            <div className="space-y-0.5 pl-5">
                              {sc.beats.map((beat, bi) => {
                                const beatKey = `${sc.id}::${bi}`;
                                const isChecked = checkedBeatSet.has(beatKey);
                                return (
                                  <div
                                    key={beatKey}
                                    onClick={() => onToggleBeatKey(beatKey)}
                                    className="flex items-start gap-2 px-1.5 py-0.5 -mx-1.5 rounded-md hover:bg-[var(--bg-subtle)] transition cursor-pointer"
                                  >
                                    <button
                                      type="button"
                                      role="checkbox"
                                      aria-checked={isChecked}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onToggleBeatKey(beatKey);
                                      }}
                                      className="mt-0.5 shrink-0 cursor-pointer transition"
                                      style={{
                                        color: isChecked
                                          ? 'var(--accent-sage)'
                                          : 'var(--text-faint)',
                                      }}
                                      aria-label={
                                        isChecked
                                          ? tr('取消完成该桥段', 'Mark beat incomplete')
                                          : tr('勾选完成该桥段', 'Mark beat complete')
                                      }
                                    >
                                      {isChecked ? (
                                        <CheckSquare className="w-3.5 h-3.5" />
                                      ) : (
                                        <Square className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                    <span
                                      className={`flex-1 min-w-0 text-[0.92em] leading-snug break-words transition ${
                                        isChecked ? 'line-through opacity-55' : ''
                                      }`}
                                      style={{
                                        color: isChecked
                                          ? 'var(--text-faint)'
                                          : 'var(--text-ink)',
                                      }}
                                    >
                                      <MentionRichText text={beat} />
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Compact Chapter-specific Note */}
                          {directive?.note?.trim() && (
                            <div
                              className="ml-5 px-2.5 py-1 rounded-md text-[0.88em] leading-snug break-words"
                              style={{
                                background: 'var(--bg-subtle)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              <span
                                className="text-[0.84em] font-semibold mr-1.5"
                                style={{ color: 'var(--text-faint)' }}
                              >
                                {tr('备注', 'Note')}
                              </span>
                              <MentionRichText text={directive.note.trim()} />
                            </div>
                          )}

                          {/* Compact Foreshadowing Badges */}
                          {sceneForeshadowings.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 pl-5 pt-0.5">
                              {sceneForeshadowings.map(({ thread, milestone }) => {
                                const kindMeta = FORESHADOWING_KIND_MAP[milestone.kind];
                                const color = kindMeta?.color ?? 'var(--accent-vermilion)';
                                const plantChapTitle =
                                  milestone.kind !== 'plant'
                                    ? foreshadowPlantChapterMap.get(thread.id)
                                    : undefined;
                                return (
                                  <span
                                    key={milestone.id}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full text-[0.78em] font-medium max-w-full"
                                    style={{
                                      background: `color-mix(in srgb, ${color} 12%, transparent)`,
                                      color,
                                      border: `1px solid color-mix(in srgb, ${color} 24%, transparent)`,
                                    }}
                                    title={
                                      [
                                        milestone.note || thread.summary || thread.title,
                                        plantChapTitle
                                          ? tr(`埋坑于：${plantChapTitle}`, `Planted in: ${plantChapTitle}`)
                                          : '',
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')
                                    }
                                  >
                                    <span className="font-semibold shrink-0">
                                      [{getForeshadowingKindLabel(milestone.kind, locale)}]
                                    </span>
                                    <span className="truncate">{thread.title}</span>
                                    {plantChapTitle && (
                                      <span className="text-[0.82em] opacity-70 shrink-0 hidden sm:inline">
                                        · {plantChapTitle.split('·')[0].trim()}
                                      </span>
                                    )}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </article>

                        {/* Slim Inline Transition Divider */}
                        {!isLastScene && transitionOut && (
                          <div
                            className="flex items-center gap-1.5 px-3 py-1 border-t border-dashed text-[0.84em]"
                            style={{
                              background: 'var(--bg-subtle)',
                              borderColor: 'var(--border-ink)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            <ArrowDown
                              className="w-3 h-3 shrink-0"
                              style={{ color: 'var(--accent-indigo)' }}
                            />
                            <span
                              className="font-semibold shrink-0"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {tr('转场', 'Transition')}
                            </span>
                            <span className="truncate" style={{ color: 'var(--text-ink)' }}>
                              <MentionRichText text={transitionOut} />
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Slim Footer Action Strip inside Unified Card */}
                  {(onAttachPlotToChapter || onCreatePlotInChapter || onCopyChapterBrief) && (
                    <div
                      className="px-3 py-1.5 flex flex-wrap items-center gap-1.5"
                      style={{
                        background: 'var(--bg-subtle)',
                        borderColor: 'var(--border-ink)',
                      }}
                    >
                      {onAttachPlotToChapter && (
                        <button
                          type="button"
                          onClick={() => {
                            setNewPlotInputOpen(false);
                            setAttachQuery('');
                            setAttachPickerOpen((v) => !v);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[0.8em] font-medium cursor-pointer transition hover:opacity-85"
                          style={{
                            background: attachPickerOpen ? 'var(--bg-elevated)' : 'transparent',
                            color: 'var(--text-ink)',
                          }}
                        >
                          <Plus className="w-3 h-3" style={{ color: 'var(--accent-indigo)' }} />
                          <span>{tr('挂入情节', 'Attach plot')}</span>
                        </button>
                      )}
                      {onCreatePlotInChapter && (
                        <button
                          type="button"
                          onClick={() => {
                            setAttachPickerOpen(false);
                            setNewPlotTitleDraft('');
                            setNewPlotInputOpen((v) => !v);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[0.8em] font-medium cursor-pointer transition hover:opacity-85"
                          style={{
                            background: newPlotInputOpen ? 'var(--bg-elevated)' : 'transparent',
                            color: 'var(--text-ink)',
                          }}
                        >
                          <Plus className="w-3 h-3" style={{ color: 'var(--accent-sage)' }} />
                          <span>{tr('新建情节', 'New plot')}</span>
                        </button>
                      )}
                      {onCopyChapterBrief && (
                        <button
                          type="button"
                          onClick={onCopyChapterBrief}
                          className="ml-auto inline-flex items-center gap-1 px-2 py-1 rounded-md text-[0.8em] font-medium cursor-pointer transition hover:bg-[var(--bg-elevated)]"
                          style={{ color: 'var(--text-muted)' }}
                          title={tr(
                            '复制本章可交接简报（含情节细纲、角色状态、伏笔提醒）',
                            'Copy handoff-ready brief for this chapter'
                          )}
                        >
                          <Copy className="w-3 h-3" />
                          <span>{tr('复制简报', 'Copy brief')}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Compact Bottom Action Strip (only when chapter is empty, or inline picker/form open) */}
              {(onAttachPlotToChapter || onCreatePlotInChapter || onCopyChapterBrief) &&
                (chapScenes.length === 0 || attachPickerOpen || newPlotInputOpen) && (
                <div className="space-y-2 pt-0.5">
                  {chapScenes.length === 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {onAttachPlotToChapter && (
                      <button
                        type="button"
                        onClick={() => {
                          setNewPlotInputOpen(false);
                          setAttachQuery('');
                          setAttachPickerOpen((v) => !v);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[0.84em] font-medium cursor-pointer transition hover:opacity-85"
                        style={{
                          background: attachPickerOpen ? 'var(--bg-elevated)' : 'var(--bg-subtle)',
                          border: `1px solid ${attachPickerOpen ? 'var(--border-strong)' : 'var(--border-ink)'}`,
                          color: 'var(--text-ink)',
                        }}
                      >
                        <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
                        <span>{tr('挂入情节', 'Attach plot')}</span>
                      </button>
                    )}
                    {onCreatePlotInChapter && (
                      <button
                        type="button"
                        onClick={() => {
                          setAttachPickerOpen(false);
                          setNewPlotTitleDraft('');
                          setNewPlotInputOpen((v) => !v);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[0.84em] font-medium cursor-pointer transition hover:opacity-85"
                        style={{
                          background: newPlotInputOpen ? 'var(--bg-elevated)' : 'var(--bg-subtle)',
                          border: `1px solid ${newPlotInputOpen ? 'var(--border-strong)' : 'var(--border-ink)'}`,
                          color: 'var(--text-ink)',
                        }}
                      >
                        <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-sage)' }} />
                        <span>{tr('新建本章情节', 'New plot')}</span>
                      </button>
                    )}
                    {onCopyChapterBrief && (
                      <button
                        type="button"
                        onClick={onCopyChapterBrief}
                        className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[0.84em] font-medium cursor-pointer transition hover:opacity-85"
                        style={{
                          background: 'var(--bg-canvas)',
                          border: '1px solid var(--border-ink)',
                          color: 'var(--text-muted)',
                        }}
                        title={tr(
                          '复制本章可交接简报（含情节细纲、角色状态、伏笔提醒）',
                          'Copy handoff-ready brief for this chapter'
                        )}
                      >
                        <Copy className="w-3 h-3" />
                        <span>{tr('复制简报', 'Copy brief')}</span>
                      </button>
                    )}
                  </div>
                  )}

                  {attachPickerOpen && onAttachPlotToChapter && (
                    <div
                      className="p-2.5 rounded-xl border space-y-2"
                      style={{
                        background: 'var(--bg-canvas)',
                        borderColor: 'var(--border-strong)',
                      }}
                    >
                      <input
                        value={attachQuery}
                        onChange={(e) => setAttachQuery(e.target.value)}
                        placeholder={tr('搜索待挂入的情节…', 'Search plots to attach…')}
                        autoFocus
                        className="w-full px-2.5 py-1.5 rounded-lg text-[0.88em] outline-none"
                        style={{
                          background: 'var(--bg-input)',
                          border: '1px solid var(--border-input)',
                          color: 'var(--text-ink)',
                        }}
                      />
                      <div className="max-h-44 overflow-y-auto space-y-1">
                        {attachablePlots.length === 0 ? (
                          <div className="py-2 text-center text-[0.84em]" style={{ color: 'var(--text-faint)' }}>
                            {tr('没有可挂入的情节', 'No matching plots')}
                          </div>
                        ) : (
                          attachablePlots.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                onAttachPlotToChapter(p.id);
                                setAttachPickerOpen(false);
                              }}
                              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left text-[0.88em] cursor-pointer hover:bg-[var(--bg-hover)]"
                            >
                              <span className="truncate font-medium">{p.title}</span>
                              <span className="text-[0.8em] shrink-0" style={{ color: 'var(--accent-indigo)' }}>
                                {tr('+ 挂入', '+ Attach')}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}

                  {newPlotInputOpen && onCreatePlotInChapter && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const t = newPlotTitleDraft.trim();
                        if (!t) return;
                        onCreatePlotInChapter(t);
                        setNewPlotTitleDraft('');
                        setNewPlotInputOpen(false);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        value={newPlotTitleDraft}
                        onChange={(e) => setNewPlotTitleDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setNewPlotInputOpen(false);
                        }}
                        placeholder={tr('输入新情节标题，回车创建并挂入…', 'Plot title, press Enter…')}
                        autoFocus
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-[0.88em] outline-none"
                        style={{
                          background: 'var(--bg-input)',
                          border: '1px solid var(--border-strong)',
                          color: 'var(--text-ink)',
                        }}
                      />
                      <button
                        type="submit"
                        disabled={!newPlotTitleDraft.trim()}
                        className="px-3 py-1.5 rounded-lg text-[0.84em] font-medium text-white cursor-pointer disabled:opacity-40 shrink-0"
                        style={{ background: 'var(--accent-indigo)' }}
                      >
                        {tr('创建', 'Add')}
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* Stage 3: Next Chapter Lookahead Card */}
              <PrompterNextLookaheadCard
                continuity={continuity}
                nextLookaheadOpen={nextLookaheadOpen}
                onToggleOpen={onToggleNextLookahead}
                onSelectChapter={onSelectChapter}
                onSetInspector={onSetInspector}
              />
            </>
  );
};
