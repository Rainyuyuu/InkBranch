import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Copy,
  FileText,
  History,
  Lightbulb,
  Pin,
  Plus,
  Quote,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useInspirations } from '../../../store/InspirationContext';
import { useI18n } from '../../../store/SettingsContext';
import type { Chapter, InspectorTarget } from '../../../types/novel';
import { MentionRichText } from '../../MentionField';
import {
  toggleSetId,
  type ChapterContinuityResult,
  type MergedWorldStateEntry,
  type RadarWorldItem,
} from './prompterShared';

export interface PrompterLoreTabProps {
  chapter: Chapter;
  continuity: ChapterContinuityResult | null;
  mergedWorldStates: MergedWorldStateEntry[];
  radarWorlds: RadarWorldItem[];
  proseWorldCount: number;
  hasDraftExcerpt: boolean;
  draftWordCount: number;
  onInsertText: (text: string) => void;
  onSetInspector: (target: InspectorTarget) => void;
  onSearchPriorMentions?: (term: string) => void;
}

export const PrompterLoreTab: React.FC<PrompterLoreTabProps> = ({
  chapter,
  continuity,
  mergedWorldStates,
  radarWorlds,
  proseWorldCount,
  hasDraftExcerpt,
  draftWordCount,
  onInsertText,
  onSetInspector,
  onSearchPriorMentions,
}) => {
  const { tr } = useI18n();
  const { items: inspirationItems, loading: inspirationsLoading } = useInspirations();

  const [beforeWorldStatesOpen, setBeforeWorldStatesOpen] = useState(false);
  const [showOtherBeforeWorlds, setShowOtherBeforeWorlds] = useState(false);
  const [expandedHistoryKeys, setExpandedHistoryKeys] = useState<Record<string, boolean>>({});
  const [expandedWorldIds, setExpandedWorldIds] = useState<Set<string>>(() => new Set());
  const [expandedInspIds, setExpandedInspIds] = useState<Set<string>>(() => new Set());
  const [draftExcerptOpen, setDraftExcerptOpen] = useState(false);
  const [inspQuery, setInspQuery] = useState('');

  useEffect(() => {
    setBeforeWorldStatesOpen(false);
    setShowOtherBeforeWorlds(false);
    setExpandedHistoryKeys({});
    setExpandedWorldIds(new Set());
    setExpandedInspIds(new Set());
    setDraftExcerptOpen(false);
  }, [chapter.id]);

  const toggleHistoryKey = useCallback((key: string) => {
    setExpandedHistoryKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const filteredInspirations = useMemo(() => {
    const active = inspirationItems
      .filter((it) => !it.archived)
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });

    const q = inspQuery.trim().toLowerCase();
    if (!q) return active.slice(0, 5);

    return active
      .filter((it) => {
        if (it.title.toLowerCase().includes(q)) return true;
        if (it.content.toLowerCase().includes(q)) return true;
        if (it.bookScope.toLowerCase().includes(q)) return true;
        return it.tags.some((t) => t.toLowerCase().includes(q));
      })
      .slice(0, 20);
  }, [inspQuery, inspirationItems]);

  return (
            <div className="space-y-4">
              {/* Unified World State Evolution: Before → Current Chapter (Default Collapsed) */}
              {continuity && (
                <section
                  className="rounded-xl border overflow-hidden"
                  style={{
                    background: 'var(--bg-canvas)',
                    borderColor:
                      continuity.current.worldStateChanges.length > 0
                        ? 'color-mix(in srgb, var(--accent-amber) 36%, var(--border-ink))'
                        : 'var(--border-ink)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setBeforeWorldStatesOpen((v) => !v)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--bg-hover)] transition"
                  >
                    <div
                      className="text-[0.9em] font-semibold flex items-center gap-1.5 min-w-0"
                      style={{ color: 'var(--accent-amber)' }}
                    >
                      <Activity className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {tr('设定状态 · 进章前 → 本章变', 'Lore state · Before → This ch.')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className="text-[0.78em] font-mono-code px-1.5 py-0.5 rounded"
                        style={{
                          background: 'var(--bg-subtle)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {continuity.current.worldStateChanges.length > 0
                          ? tr(
                              `${mergedWorldStates.length} 项 · 变 ${continuity.current.worldStateChanges.length}`,
                              `${mergedWorldStates.length} · Δ${continuity.current.worldStateChanges.length}`
                            )
                          : mergedWorldStates.length}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 transition-transform ${
                          beforeWorldStatesOpen ? 'rotate-180' : ''
                        }`}
                        style={{ color: 'var(--text-muted)' }}
                      />
                    </div>
                  </button>

                  {beforeWorldStatesOpen && (
                    <div
                      className="px-3 pb-3 pt-2.5 border-t space-y-2"
                      style={{ borderColor: 'var(--border-ink)' }}
                    >
                      {mergedWorldStates.length === 0 ? (
                        <p className="text-[0.9em]" style={{ color: 'var(--text-faint)' }}>
                          {tr(
                            '前置章节与本章暂无记录设定词条演变。可在情节详情或正文中选中文字点「变动」快速记录。',
                            'No lore state changes recorded yet. Log them in a plot or from selected prose.'
                          )}
                        </p>
                      ) : (
                        (() => {
                          const priorityWorlds = mergedWorldStates.filter(
                            (ws) =>
                              ws.inCurrentChapter ||
                              ws.inNextChapter ||
                              ws.currentChanges.length > 0
                          );
                          const otherWorlds = mergedWorldStates.filter(
                            (ws) =>
                              !ws.inCurrentChapter &&
                              !ws.inNextChapter &&
                              ws.currentChanges.length === 0
                          );
                          const visibleWorlds =
                            priorityWorlds.length > 0
                              ? showOtherBeforeWorlds
                                ? mergedWorldStates
                                : priorityWorlds
                              : mergedWorldStates;

                          return (
                            <>
                              {visibleWorlds.map((ws) => (
                                <div
                                  key={ws.worldId}
                                  className="rounded-lg border overflow-hidden"
                                  style={{
                                    background: 'var(--bg-surface)',
                                    borderColor:
                                      ws.currentChanges.length > 0
                                        ? 'color-mix(in srgb, var(--accent-amber) 38%, var(--border-ink))'
                                        : 'var(--border-ink)',
                                  }}
                                >
                                  <div className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onSetInspector({ kind: 'world', id: ws.worldId })
                                      }
                                      className="flex items-center gap-1.5 min-w-0 cursor-pointer hover:underline text-left"
                                    >
                                      <BookOpen
                                        className="w-3 h-3 shrink-0"
                                        style={{ color: 'var(--accent-amber)' }}
                                      />
                                      <span className="font-semibold text-[0.95em] truncate">
                                        {ws.worldTitle}
                                      </span>
                                      {ws.worldCategory && (
                                        <span
                                          className="px-1.5 py-0.2 rounded text-[0.72em] leading-none shrink-0 whitespace-nowrap"
                                          style={{
                                            background: 'var(--bg-subtle)',
                                            color: 'var(--text-muted)',
                                          }}
                                        >
                                          {ws.worldCategory}
                                        </span>
                                      )}
                                    </button>
                                    <div className="flex items-center gap-1 shrink-0">
                                      {ws.currentChanges.length > 0 && (
                                        <span
                                          className="px-1.5 py-0.2 rounded-full text-[0.74em] font-semibold"
                                          style={{
                                            background: 'var(--accent-amber-soft)',
                                            color: 'var(--accent-amber)',
                                          }}
                                        >
                                          {tr(
                                            `本章变动 ${ws.currentChanges.length}`,
                                            `Δ ${ws.currentChanges.length}`
                                          )}
                                        </span>
                                      )}
                                      {ws.inCurrentChapter && ws.currentChanges.length === 0 && (
                                        <span
                                          className="px-1.5 py-0.2 rounded-full text-[0.74em] font-semibold"
                                          style={{
                                            background: 'var(--bg-subtle)',
                                            color: 'var(--text-muted)',
                                          }}
                                        >
                                          {tr('本章关联', 'In chapter')}
                                        </span>
                                      )}
                                      {!ws.inCurrentChapter && ws.inNextChapter && (
                                        <span
                                          className="px-1.5 py-0.2 rounded-full text-[0.74em] font-medium"
                                          style={{
                                            background: 'var(--accent-amber-soft)',
                                            color: 'var(--accent-amber)',
                                          }}
                                        >
                                          {tr('下章关联', 'Next ch.')}
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {ws.priorCategories.length > 0 && (
                                    <div
                                      className="px-2.5 py-1.5 border-t space-y-1"
                                      style={{ borderColor: 'var(--border-ink)' }}
                                    >
                                      <div
                                        className="text-[0.72em] font-semibold tracking-wide"
                                        style={{ color: 'var(--text-faint)' }}
                                      >
                                        {tr('进章前', 'Before')}
                                      </div>
                                      {ws.priorCategories.map((cat) => {
                                        const histKey = `world::${ws.worldId}::${cat.category}`;
                                        const isHistExpanded = Boolean(expandedHistoryKeys[histKey]);
                                        return (
                                          <div key={histKey} className="space-y-1">
                                            <div className="flex items-start gap-1.5 text-[0.9em] leading-relaxed">
                                              <span
                                                className="px-1.5 py-0.2 rounded text-[0.8em] font-medium shrink-0 mt-0.5"
                                                style={{
                                                  background: 'var(--bg-subtle)',
                                                  color: 'var(--text-muted)',
                                                }}
                                              >
                                                {cat.category}
                                              </span>
                                              <span className="flex-1 min-w-0 break-words">
                                                <MentionRichText text={cat.latestDetail} />
                                              </span>
                                              {cat.historyCount > 1 && (
                                                <button
                                                  type="button"
                                                  onClick={() => toggleHistoryKey(histKey)}
                                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[0.76em] font-medium shrink-0 cursor-pointer transition hover:opacity-85 mt-0.5"
                                                  style={{
                                                    background: 'var(--bg-subtle)',
                                                    color: 'var(--text-muted)',
                                                  }}
                                                  title={tr('展开/收起历史轨迹', 'Toggle history')}
                                                >
                                                  <History className="w-2.5 h-2.5" />
                                                  <span>{cat.historyCount}</span>
                                                </button>
                                              )}
                                            </div>

                                            {isHistExpanded && cat.historyCount > 1 && (
                                              <div
                                                className="ml-3 pl-2.5 border-l space-y-1 py-0.5"
                                                style={{ borderColor: 'var(--border-strong)' }}
                                              >
                                                {cat.history.map((h, hIdx) => (
                                                  <div
                                                    key={`${h.changeId}-${hIdx}`}
                                                    className="text-[0.84em] leading-relaxed space-y-0.5"
                                                  >
                                                    <div
                                                      className="text-[0.88em] flex items-center gap-1 flex-wrap"
                                                      style={{ color: 'var(--text-faint)' }}
                                                    >
                                                      <span>{h.chapterTitle || tr('前置章节', 'Earlier')}</span>
                                                      {h.sceneTitle && (
                                                        <>
                                                          <span>·</span>
                                                          <button
                                                            type="button"
                                                            onClick={() =>
                                                              onSetInspector({
                                                                kind: 'plot',
                                                                id: h.sceneId,
                                                              })
                                                            }
                                                            className="hover:underline cursor-pointer"
                                                            style={{ color: 'var(--accent-indigo)' }}
                                                          >
                                                            {h.sceneTitle}
                                                          </button>
                                                        </>
                                                      )}
                                                    </div>
                                                    <div
                                                      className="break-words"
                                                      style={{ color: 'var(--text-muted)' }}
                                                    >
                                                      <MentionRichText text={h.detail} />
                                                    </div>
                                                  </div>
                                                ))}
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}

                                  {ws.currentChanges.length > 0 && (
                                    <div
                                      className="px-2.5 py-1.5 border-t space-y-1"
                                      style={{
                                        borderColor: 'var(--border-ink)',
                                        background:
                                          'color-mix(in srgb, var(--accent-amber-soft) 32%, var(--bg-surface))',
                                      }}
                                    >
                                      <div
                                        className="text-[0.72em] font-semibold tracking-wide"
                                        style={{ color: 'var(--accent-amber)' }}
                                      >
                                        {tr('本章变', 'This chapter')}
                                      </div>
                                      {ws.currentChanges.map((wsc) => (
                                        <div
                                          key={wsc.changeId}
                                          className="flex items-start gap-1.5 text-[0.9em] leading-relaxed"
                                        >
                                          <span
                                            className="px-1.5 py-0.2 rounded text-[0.8em] font-medium shrink-0 mt-0.5"
                                            style={{
                                              background: 'var(--accent-amber-soft)',
                                              color: 'var(--accent-amber)',
                                            }}
                                          >
                                            {wsc.category}
                                          </span>
                                          <span className="flex-1 min-w-0 break-words">
                                            <MentionRichText text={wsc.detail} />
                                          </span>
                                          {wsc.sceneTitle && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                onSetInspector({ kind: 'plot', id: wsc.sceneId })
                                              }
                                              className="text-[0.78em] hover:underline cursor-pointer truncate max-w-[9em] shrink-0 mt-0.5"
                                              style={{ color: 'var(--text-faint)' }}
                                              title={wsc.sceneTitle}
                                            >
                                              {wsc.sceneTitle}
                                            </button>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              ))}

                              {priorityWorlds.length > 0 && otherWorlds.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setShowOtherBeforeWorlds((v) => !v)}
                                  className="w-full py-1.5 rounded-lg text-[0.84em] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] text-center"
                                  style={{ color: 'var(--accent-amber)' }}
                                >
                                  {showOtherBeforeWorlds
                                    ? tr('收起其他前文设定', 'Hide other prior lore')
                                    : tr(
                                        `展开其余 ${otherWorlds.length} 项前文设定状态`,
                                        `Show ${otherWorlds.length} more prior lore states`
                                      )}
                                </button>
                              )}
                            </>
                          );
                        })()
                      )}
                    </div>
                  )}
                </section>
              )}

              {/* Linked & Mentioned Worldbuilding (Collapsible Compact List) */}
              <section className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <div
                    className="text-[0.86em] font-semibold flex items-center gap-1.5"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    {tr('关联与提及的设定', 'Linked & mentioned lore')}
                  </div>
                  <span
                    className="font-mono-code text-[0.82em]"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {radarWorlds.length}
                  </span>
                </div>

                {radarWorlds.length === 0 ? (
                  <p
                    className="text-center py-5 px-4 rounded-xl border border-dashed text-[0.92em] leading-relaxed"
                    style={{
                      color: 'var(--text-faint)',
                      borderColor: 'var(--border-ink)',
                    }}
                  >
                    {tr(
                      '本章暂未关联世界观设定，正文中也未提及词条。',
                      'No worldbuilding linked or mentioned in prose yet.'
                    )}
                  </p>
                ) : (
                  <div
                    className="rounded-xl border overflow-hidden divide-y"
                    style={{
                      background: 'var(--bg-canvas)',
                      borderColor: 'var(--border-ink)',
                    }}
                  >
                    {radarWorlds.map(({ entry: w, proseHits, inScene }) => {
                      const isExpanded = expandedWorldIds.has(w.id);
                      return (
                        <div key={w.id} style={{ borderColor: 'var(--border-ink)' }}>
                          <div
                            role="button"
                            tabIndex={0}
                            aria-expanded={isExpanded}
                            onClick={() => toggleSetId(setExpandedWorldIds, w.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                toggleSetId(setExpandedWorldIds, w.id);
                              }
                            }}
                            className="min-h-[38px] px-2.5 py-1.5 flex items-center gap-1.5 cursor-pointer hover:bg-[var(--bg-hover)] transition select-none"
                          >
                            {isExpanded ? (
                              <ChevronDown
                                className="w-3 h-3 shrink-0"
                                style={{ color: 'var(--accent-indigo)' }}
                              />
                            ) : (
                              <ChevronRight
                                className="w-3 h-3 shrink-0"
                                style={{ color: 'var(--text-faint)' }}
                              />
                            )}
                            <span className="font-semibold text-[0.94em] truncate">
                              {w.title}
                            </span>
                            {w.category && (
                              <span
                                className="whitespace-nowrap shrink-0 px-1.5 py-0.5 rounded text-[0.72em] leading-none"
                                style={{
                                  background: 'var(--bg-subtle)',
                                  color: 'var(--text-muted)',
                                }}
                              >
                                {w.category}
                              </span>
                            )}
                            {w.tags?.includes('待完善') && (
                              <span
                                className="px-1.5 py-0.5 rounded text-[0.72em] leading-none font-medium shrink-0 whitespace-nowrap"
                                style={{
                                  background: 'var(--accent-amber-soft)',
                                  color: 'var(--accent-amber)',
                                }}
                              >
                                {tr('待完善', 'Draft')}
                              </span>
                            )}
                            {proseHits > 0 && (
                              <span
                                className="px-1.5 py-0.5 rounded-full text-[0.72em] leading-none font-semibold shrink-0 font-mono-code"
                                style={{
                                  background: 'var(--accent-indigo-soft)',
                                  color: 'var(--accent-indigo)',
                                }}
                                title={tr(`正文提及 ${proseHits} 次`, `Mentioned in prose ${proseHits} times`)}
                              >
                                ×{proseHits}
                              </span>
                            )}

                            <span className="flex-1" />

                            <div className="shrink-0 flex items-center gap-0.5">
                              {onSearchPriorMentions && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onSearchPriorMentions(w.title);
                                  }}
                                  className="p-1 rounded-md cursor-pointer transition hover:bg-[var(--bg-subtle)]"
                                  style={{ color: 'var(--text-muted)' }}
                                  title={tr(`查前文：「${w.title}」`, `Search prior chapters for "${w.title}"`)}
                                  aria-label={tr('查前文', 'Search history')}
                                >
                                  <Search className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onInsertText(w.title);
                                }}
                                className="p-1 rounded-md cursor-pointer transition hover:opacity-85"
                                style={{
                                  background: 'var(--accent-indigo-soft)',
                                  color: 'var(--accent-indigo)',
                                }}
                                title={tr(
                                  `插入「${w.title}」到正文光标处`,
                                  `Insert "${w.title}" at cursor`
                                )}
                                aria-label={tr('插入', 'Insert')}
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div
                              className="px-3 py-2 border-t space-y-1.5 text-[0.9em]"
                              style={{
                                background: 'var(--bg-surface)',
                                borderColor: 'var(--border-ink)',
                              }}
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {proseHits > 0 ? (
                                    <span
                                      className="px-1.5 py-0.2 rounded-full text-[0.78em] font-semibold"
                                      style={{
                                        background: 'var(--accent-indigo-soft)',
                                        color: 'var(--accent-indigo)',
                                      }}
                                    >
                                      {tr(`正文提及 ${proseHits} 次`, `In prose ×${proseHits}`)}
                                    </span>
                                  ) : (
                                    <span
                                      className="px-1.5 py-0.2 rounded-full text-[0.78em]"
                                      style={{
                                        background: 'var(--bg-subtle)',
                                        color: 'var(--text-muted)',
                                      }}
                                    >
                                      {tr('本章关联', 'Linked')}
                                    </span>
                                  )}
                                  {proseHits > 0 && inScene && (
                                    <span
                                      className="px-1.5 py-0.2 rounded-full text-[0.78em]"
                                      style={{
                                        background: 'var(--bg-subtle)',
                                        color: 'var(--text-muted)',
                                      }}
                                    >
                                      {tr('本章关联', 'Linked')}
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => onSetInspector({ kind: 'world', id: w.id })}
                                  className="text-[0.82em] font-medium hover:underline cursor-pointer shrink-0 whitespace-nowrap"
                                  style={{ color: 'var(--accent-indigo)' }}
                                >
                                  {tr('打开词条 ↗', 'Entry ↗')}
                                </button>
                              </div>

                              {w.summary?.trim() && (
                                <p
                                  className="text-[0.92em] leading-relaxed break-words"
                                  style={{ color: 'var(--text-ink)' }}
                                >
                                  <MentionRichText text={w.summary.trim()} />
                                </p>
                              )}

                              {w.details?.trim() && (
                                <p
                                  className="text-[0.88em] leading-relaxed whitespace-pre-wrap break-words"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  <MentionRichText text={w.details.trim()} />
                                </p>
                              )}

                              {w.attributes.length > 0 && (
                                <div
                                  className="p-2 rounded-lg space-y-1 text-[0.84em]"
                                  style={{
                                    background: 'var(--bg-canvas)',
                                    border: '1px solid var(--border-ink)',
                                  }}
                                >
                                  {w.attributes.map((attr, idx) => (
                                    <div key={idx} className="flex items-start gap-1.5 min-w-0">
                                      <span
                                        className="font-semibold shrink-0"
                                        style={{ color: 'var(--text-muted)' }}
                                      >
                                        {attr.key}
                                        {tr('：', ':')}
                                      </span>
                                      <span className="break-words" style={{ color: 'var(--text-ink)' }}>
                                        <MentionRichText text={attr.value} />
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Chapter Key Lines / Excerpts (Default Collapsed) */}
              {hasDraftExcerpt && (
                <section>
                  <div
                    className="rounded-xl border overflow-hidden"
                    style={{
                      background:
                        'color-mix(in srgb, var(--accent-amber-soft) 40%, var(--bg-canvas))',
                      borderColor:
                        'color-mix(in srgb, var(--accent-amber) 28%, var(--border-ink))',
                    }}
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={draftExcerptOpen}
                      onClick={() => setDraftExcerptOpen((v) => !v)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setDraftExcerptOpen((v) => !v);
                        }
                      }}
                      className="px-3 py-2 flex items-center justify-between gap-2 cursor-pointer hover:bg-[var(--bg-hover)] transition select-none"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        {draftExcerptOpen ? (
                          <ChevronDown
                            className="w-3 h-3 shrink-0"
                            style={{ color: 'var(--accent-amber)' }}
                          />
                        ) : (
                          <ChevronRight
                            className="w-3 h-3 shrink-0"
                            style={{ color: 'var(--accent-amber)' }}
                          />
                        )}
                        <Quote
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: 'var(--accent-amber)' }}
                        />
                        <span
                          className="text-[0.86em] font-semibold truncate"
                          style={{ color: 'var(--accent-amber)' }}
                        >
                          {tr('关键台词 / 摘录', 'Key lines / excerpts')}
                        </span>
                        <span
                          className="font-mono-code text-[0.78em] shrink-0"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {tr(`${draftWordCount} 字`, `${draftWordCount}`)}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInsertText(chapter.draft ?? '');
                        }}
                        className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[0.78em] font-medium cursor-pointer transition hover:opacity-85 whitespace-nowrap"
                        style={{
                          background: 'var(--accent-amber)',
                          color: '#ffffff',
                        }}
                      >
                        {tr('插入光标处', 'Insert')}
                      </button>
                    </div>

                    {draftExcerptOpen && (
                      <div
                        className="px-3 pb-2.5 pt-2 border-t max-h-56 overflow-y-auto text-[0.94em] font-serif-editorial leading-relaxed whitespace-pre-wrap break-words"
                        style={{
                          color: 'var(--text-ink)',
                          borderColor:
                            'color-mix(in srgb, var(--accent-amber) 22%, var(--border-ink))',
                        }}
                      >
                        <MentionRichText text={chapter.draft?.trim() ?? ''} />
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* Cross-book Inspiration Quick Lookup (Collapsible Compact List) */}
              <section className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <div
                    className="text-[0.86em] font-semibold flex items-center gap-1.5"
                    style={{ color: 'var(--accent-sage)' }}
                  >
                    <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                    {tr('跨作品灵感速查', 'Inspiration lookup')}
                  </div>
                  <span
                    className="font-mono-code text-[0.82em]"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {filteredInspirations.length}
                  </span>
                </div>

                <div
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border"
                  style={{
                    background: 'var(--bg-input)',
                    borderColor: 'var(--border-input)',
                  }}
                >
                  <Search
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: 'var(--text-faint)' }}
                  />
                  <input
                    type="text"
                    value={inspQuery}
                    onChange={(e) => setInspQuery(e.target.value)}
                    placeholder={tr(
                      '搜索灵感标题、正文、书名或标签…',
                      'Search title, content, book, or tags…'
                    )}
                    className="flex-1 min-w-0 bg-transparent text-[0.92em] outline-none"
                    style={{ color: 'var(--text-ink)' }}
                  />
                  {inspQuery && (
                    <button
                      type="button"
                      onClick={() => setInspQuery('')}
                      className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                      style={{ color: 'var(--text-faint)' }}
                      aria-label={tr('清空搜索', 'Clear search')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {inspirationsLoading ? (
                  <p
                    className="text-center py-4 text-[0.92em]"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {tr('正在加载灵感库…', 'Loading inspirations…')}
                  </p>
                ) : filteredInspirations.length === 0 ? (
                  <p
                    className="text-center py-5 px-4 rounded-xl border border-dashed text-[0.92em] leading-relaxed"
                    style={{
                      color: 'var(--text-faint)',
                      borderColor: 'var(--border-ink)',
                    }}
                  >
                    {inspQuery.trim()
                      ? tr('未找到匹配的灵感条目', 'No matching inspirations found')
                      : tr('暂无未归档的灵感条目', 'No active inspirations yet')}
                  </p>
                ) : (
                  <div
                    className="rounded-xl border overflow-hidden divide-y"
                    style={{
                      background: 'var(--bg-canvas)',
                      borderColor: 'var(--border-ink)',
                    }}
                  >
                    {filteredInspirations.map((item) => {
                      const isExpanded = expandedInspIds.has(item.id);
                      const insertPayload = item.content.trim() || item.title.trim();
                      return (
                        <div key={item.id} style={{ borderColor: 'var(--border-ink)' }}>
                          <div
                            role="button"
                            tabIndex={0}
                            aria-expanded={isExpanded}
                            onClick={() => toggleSetId(setExpandedInspIds, item.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                toggleSetId(setExpandedInspIds, item.id);
                              }
                            }}
                            className="min-h-[36px] px-2.5 py-1.5 flex items-center gap-1.5 cursor-pointer hover:bg-[var(--bg-hover)] transition select-none"
                          >
                            {isExpanded ? (
                              <ChevronDown
                                className="w-3 h-3 shrink-0"
                                style={{ color: 'var(--accent-sage)' }}
                              />
                            ) : (
                              <ChevronRight
                                className="w-3 h-3 shrink-0"
                                style={{ color: 'var(--text-faint)' }}
                              />
                            )}
                            {item.pinned && (
                              <Pin
                                className="w-3 h-3 shrink-0"
                                style={{ color: 'var(--accent-amber)' }}
                              />
                            )}
                            <span className="font-semibold text-[0.92em] truncate flex-1 min-w-0">
                              {item.title || tr('无标题灵感', 'Untitled inspiration')}
                            </span>
                            {insertPayload && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onInsertText(insertPayload);
                                }}
                                className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-md text-[0.76em] font-medium cursor-pointer transition hover:opacity-85 whitespace-nowrap"
                                style={{
                                  background: 'var(--accent-indigo-soft)',
                                  color: 'var(--accent-indigo)',
                                }}
                                title={tr('插入正文内容到光标处', 'Insert content at cursor')}
                              >
                                {tr('插入', 'Insert')}
                              </button>
                            )}
                          </div>

                          {isExpanded && (
                            <div
                              className="px-3 py-2 border-t space-y-1.5 text-[0.9em]"
                              style={{
                                background: 'var(--bg-surface)',
                                borderColor: 'var(--border-ink)',
                              }}
                            >
                              {item.content?.trim() && (
                                <p
                                  className="text-[0.92em] leading-relaxed whitespace-pre-wrap break-words"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  <MentionRichText text={item.content.trim()} />
                                </p>
                              )}
                              {(item.bookScope || item.tags.length > 0) && (
                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                  {item.bookScope && (
                                    <span
                                      className="px-1.5 py-0.5 rounded text-[0.78em]"
                                      style={{
                                        background: 'var(--accent-sage-soft)',
                                        color: 'var(--accent-sage)',
                                      }}
                                    >
                                      {item.bookScope}
                                    </span>
                                  )}
                                  {item.tags.slice(0, 4).map((tag) => (
                                    <span
                                      key={tag}
                                      className="px-1.5 py-0.5 rounded text-[0.78em]"
                                      style={{
                                        background: 'var(--bg-subtle)',
                                        color: 'var(--text-muted)',
                                      }}
                                    >
                                      #{tag}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
  );
};
