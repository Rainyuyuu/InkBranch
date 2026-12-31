import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Flag,
  History,
  Plus,
  Radar,
  Search,
  Shield,
  UserPlus,
} from 'lucide-react';
import {
  FORESHADOWING_KIND_MAP,
  getForeshadowingKindLabel,
} from '../../../lib/storyConstants';
import { useI18n } from '../../../store/SettingsContext';
import type { InspectorTarget, WorldEntry } from '../../../types/novel';
import { MentionRichText } from '../../MentionField';
import { PrompterNextLookaheadCard } from './PrompterNextLookaheadCard';
import {
  toggleSetId,
  type ChapterContinuityResult,
  type ForeshadowingItem,
  type MergedCharStateEntry,
  type RadarCharacterItem,
  type RadarFactionItem,
} from './prompterShared';

export interface PrompterCastTabProps {
  chapterId: string;
  continuity: ChapterContinuityResult | null;
  mergedCharStates: MergedCharStateEntry[];
  chapterForeshadowings: ForeshadowingItem[];
  currentForeshadowingCount: number;
  openForeshadowingCount: number;
  foreshadowPlantChapterMap: Map<string, string>;
  radarCharacters: RadarCharacterItem[];
  radarFactions: RadarFactionItem[];
  proseCharCount: number;
  worldMap: Map<string, WorldEntry>;
  nextLookaheadOpen: boolean;
  onToggleNextLookahead: () => void;
  onSelectChapter: (chapterId: string) => void;
  onSetInspector: (target: InspectorTarget) => void;
  onInsertText: (text: string) => void;
  onSearchPriorMentions?: (term: string) => void;
}

export const PrompterCastTab: React.FC<PrompterCastTabProps> = ({
  chapterId,
  continuity,
  mergedCharStates,
  chapterForeshadowings,
  currentForeshadowingCount,
  openForeshadowingCount,
  foreshadowPlantChapterMap,
  radarCharacters,
  radarFactions,
  proseCharCount,
  worldMap,
  nextLookaheadOpen,
  onToggleNextLookahead,
  onSelectChapter,
  onSetInspector,
  onInsertText,
  onSearchPriorMentions,
}) => {
  const { locale, tr } = useI18n();
  const [beforeStatesOpen, setBeforeStatesOpen] = useState(false);
  const [currentChangesOpen, setCurrentChangesOpen] = useState(false);
  const [showOtherBeforeChars, setShowOtherBeforeChars] = useState(false);
  const [expandedHistoryKeys, setExpandedHistoryKeys] = useState<Record<string, boolean>>({});
  const [expandedCastIds, setExpandedCastIds] = useState<Set<string>>(() => new Set());
  const [expandedFactionNames, setExpandedFactionNames] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setExpandedHistoryKeys({});
    setShowOtherBeforeChars(false);
    setExpandedCastIds(new Set());
    setExpandedFactionNames(new Set());
  }, [chapterId]);

  const toggleHistoryKey = useCallback((key: string) => {
    setExpandedHistoryKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  return (
            <div className="space-y-4">
              {/* Unified Character States: Before (top) -> Current Chapter Changes (bottom) */}
              {continuity && (
                <section
                  className="rounded-xl border overflow-hidden"
                  style={{
                    background: 'var(--bg-canvas)',
                    borderColor: 'var(--border-ink)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setBeforeStatesOpen((v) => !v)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--bg-hover)] transition"
                  >
                    <div
                      className="text-[0.9em] font-semibold flex items-center gap-1.5 min-w-0"
                      style={{ color: 'var(--accent-indigo)' }}
                    >
                      <Activity className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {tr('角色状态 · 进章前 → 本章变', 'Character states · Before → Now')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className="font-mono-code text-[0.8em] px-1.5 py-0.5 rounded"
                        style={{
                          background: 'var(--bg-subtle)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {continuity.current.stateChanges.length > 0
                          ? tr(
                              `${mergedCharStates.length} 人 · 变 ${continuity.current.stateChanges.length}`,
                              `${mergedCharStates.length} · Δ${continuity.current.stateChanges.length}`
                            )
                          : mergedCharStates.length}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 transition-transform ${
                          beforeStatesOpen ? 'rotate-180' : ''
                        }`}
                        style={{ color: 'var(--text-muted)' }}
                      />
                    </div>
                  </button>

                  {beforeStatesOpen && (
                    <div
                      className="px-3 pb-3 pt-2.5 border-t space-y-2"
                      style={{ borderColor: 'var(--border-ink)' }}
                    >
                      {mergedCharStates.length === 0 ? (
                        <p className="text-[0.9em]" style={{ color: 'var(--text-faint)' }}>
                          {tr(
                            '前置章节与本章暂无记录角色状态变化。',
                            'No character state changes recorded yet.'
                          )}
                        </p>
                      ) : (
                        (() => {
                          const priorityChars = mergedCharStates.filter(
                            (cs) =>
                              cs.inCurrentChapter ||
                              cs.inNextChapter ||
                              cs.currentChanges.length > 0
                          );
                          const otherChars = mergedCharStates.filter(
                            (cs) =>
                              !cs.inCurrentChapter &&
                              !cs.inNextChapter &&
                              cs.currentChanges.length === 0
                          );
                          const visibleChars =
                            priorityChars.length > 0
                              ? showOtherBeforeChars
                                ? mergedCharStates
                                : priorityChars
                              : mergedCharStates;

                          return (
                            <>
                              {visibleChars.map((cs) => (
                                <div
                                  key={cs.characterId}
                                  className="rounded-lg border overflow-hidden"
                                  style={{
                                    background: 'var(--bg-surface)',
                                    borderColor:
                                      cs.currentChanges.length > 0
                                        ? 'color-mix(in srgb, var(--accent-indigo) 36%, var(--border-ink))'
                                        : 'var(--border-ink)',
                                  }}
                                >
                                  {/* Character Header */}
                                  <div className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onSetInspector({ kind: 'character', id: cs.characterId })
                                      }
                                      className="flex items-center gap-1.5 min-w-0 cursor-pointer hover:underline text-left"
                                    >
                                      <span
                                        className="w-2.5 h-2.5 rounded-full shrink-0"
                                        style={{ background: cs.characterColor }}
                                      />
                                      <span className="font-semibold text-[0.95em] truncate">
                                        {cs.characterName}
                                      </span>
                                    </button>
                                    <div className="flex items-center gap-1 shrink-0">
                                      {cs.currentChanges.length > 0 && (
                                        <span
                                          className="px-1.5 py-0.2 rounded-full text-[0.74em] font-semibold"
                                          style={{
                                            background: 'var(--accent-indigo-soft)',
                                            color: 'var(--accent-indigo)',
                                          }}
                                        >
                                          {tr(
                                            `本章变动 ${cs.currentChanges.length}`,
                                            `Δ ${cs.currentChanges.length}`
                                          )}
                                        </span>
                                      )}
                                      {cs.inCurrentChapter && cs.currentChanges.length === 0 && (
                                        <span
                                          className="px-1.5 py-0.2 rounded-full text-[0.74em] font-semibold"
                                          style={{
                                            background: 'var(--bg-subtle)',
                                            color: 'var(--text-muted)',
                                          }}
                                        >
                                          {tr('本章出场', 'In chapter')}
                                        </span>
                                      )}
                                      {!cs.inCurrentChapter && cs.inNextChapter && (
                                        <span
                                          className="px-1.5 py-0.2 rounded-full text-[0.74em] font-medium"
                                          style={{
                                            background: 'var(--accent-amber-soft)',
                                            color: 'var(--accent-amber)',
                                          }}
                                        >
                                          {tr('下章出场', 'Next ch.')}
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Top Band: Before This Chapter */}
                                  {cs.priorCategories.length > 0 && (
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
                                      {cs.priorCategories.map((cat) => {
                                        const histKey = `${cs.characterId}::${cat.category}`;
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

                                  {/* Bottom Band: Changes in Current Chapter */}
                                  {cs.currentChanges.length > 0 && (
                                    <div
                                      className="px-2.5 py-1.5 border-t space-y-1"
                                      style={{
                                        borderColor: 'var(--border-ink)',
                                        background:
                                          'color-mix(in srgb, var(--accent-indigo-soft) 28%, var(--bg-surface))',
                                      }}
                                    >
                                      <div
                                        className="text-[0.72em] font-semibold tracking-wide"
                                        style={{ color: 'var(--accent-indigo)' }}
                                      >
                                        {tr('本章变', 'This chapter')}
                                      </div>
                                      {cs.currentChanges.map((sc) => (
                                        <div
                                          key={sc.changeId}
                                          className="flex items-start gap-1.5 text-[0.9em] leading-relaxed"
                                        >
                                          <span
                                            className="px-1.5 py-0.2 rounded text-[0.8em] font-medium shrink-0 mt-0.5"
                                            style={{
                                              background: 'var(--accent-indigo-soft)',
                                              color: 'var(--accent-indigo)',
                                            }}
                                          >
                                            {sc.category}
                                          </span>
                                          <span className="flex-1 min-w-0 break-words">
                                            <MentionRichText text={sc.detail} />
                                          </span>
                                          {sc.sceneTitle && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                onSetInspector({ kind: 'plot', id: sc.sceneId })
                                              }
                                              className="text-[0.78em] hover:underline cursor-pointer truncate max-w-[9em] shrink-0 mt-0.5"
                                              style={{ color: 'var(--text-faint)' }}
                                              title={sc.sceneTitle}
                                            >
                                              {sc.sceneTitle}
                                            </button>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              ))}

                              {priorityChars.length > 0 && otherChars.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setShowOtherBeforeChars((v) => !v)}
                                  className="w-full py-1.5 rounded-lg text-[0.84em] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] text-center"
                                  style={{ color: 'var(--accent-indigo)' }}
                                >
                                  {showOtherBeforeChars
                                    ? tr('收起其他前文角色', 'Hide other prior characters')
                                    : tr(
                                        `展开其余 ${otherChars.length} 位前文角色状态`,
                                        `Show ${otherChars.length} more prior characters`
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

              {/* Unified Foreshadowings: Current Chapter Milestones + Open Unresolved */}
              {continuity &&
                (continuity.current.foreshadowingMilestones.length > 0 ||
                  openForeshadowingCount > 0) && (
                  <section
                    className="rounded-xl border overflow-hidden"
                    style={{
                      background:
                        'color-mix(in srgb, var(--accent-amber-soft) 22%, var(--bg-canvas))',
                      borderColor:
                        'color-mix(in srgb, var(--accent-amber) 26%, var(--border-ink))',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setCurrentChangesOpen((v) => !v)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--bg-hover)] transition"
                    >
                      <div
                        className="text-[0.9em] font-semibold flex items-center gap-1.5 min-w-0"
                        style={{ color: 'var(--accent-vermilion)' }}
                      >
                        <Flag className="w-4 h-4 shrink-0" />
                        <span className="truncate">
                          {tr('伏笔 · 本章与在途', 'Foreshadowings · Chapter & Open')}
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
                          {[
                            continuity.current.foreshadowingMilestones.length > 0
                              ? tr(
                                  `本章 ${continuity.current.foreshadowingMilestones.length}`,
                                  `Ch ${continuity.current.foreshadowingMilestones.length}`
                                )
                              : '',
                            openForeshadowingCount > 0
                              ? tr(`在途 ${openForeshadowingCount}`, `Open ${openForeshadowingCount}`)
                              : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                        <ChevronDown
                          className={`w-4 h-4 transition-transform ${
                            currentChangesOpen ? 'rotate-180' : ''
                          }`}
                          style={{ color: 'var(--text-muted)' }}
                        />
                      </div>
                    </button>

                    {currentChangesOpen && (
                      <div
                        className="px-3 pb-3 pt-2.5 border-t space-y-3"
                        style={{
                          borderColor:
                            'color-mix(in srgb, var(--accent-amber) 22%, var(--border-ink))',
                        }}
                      >
                        {continuity.current.foreshadowingMilestones.length > 0 && (
                          <div className="space-y-1.5">
                            <div
                              className="text-[0.8em] font-semibold"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {tr(
                                `本章伏笔节点 (${continuity.current.foreshadowingMilestones.length})`,
                                `In this chapter (${continuity.current.foreshadowingMilestones.length})`
                              )}
                            </div>
                            {continuity.current.foreshadowingMilestones.map((m) => {
                              const kindMeta = FORESHADOWING_KIND_MAP[m.kind];
                              return (
                                <div
                                  key={m.milestoneId}
                                  className="p-2.5 rounded-lg border space-y-1"
                                  style={{
                                    background: 'var(--bg-surface)',
                                    borderColor: 'var(--border-ink)',
                                  }}
                                >
                                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                                    <span
                                      className="px-1.5 py-0.2 rounded text-[0.78em] font-semibold text-white shrink-0"
                                      style={{
                                        background:
                                          kindMeta?.color ?? 'var(--accent-vermilion)',
                                      }}
                                    >
                                      {getForeshadowingKindLabel(m.kind, locale)}
                                    </span>
                                    <span className="font-semibold text-[0.94em] break-words">
                                      {m.threadTitle}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5 text-[0.82em]">
                                    <span style={{ color: 'var(--text-faint)' }}>
                                      {tr('对应情节：', 'Plot: ')}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onSetInspector({ kind: 'plot', id: m.sceneId })
                                      }
                                      className="truncate hover:underline cursor-pointer font-medium"
                                      style={{ color: 'var(--accent-indigo)' }}
                                    >
                                      {m.sceneTitle || tr('未命名情节', 'Untitled plot')}
                                    </button>
                                  </div>
                                  {m.note.trim() && (
                                    <p
                                      className="text-[0.9em] leading-relaxed break-words"
                                      style={{ color: 'var(--text-muted)' }}
                                    >
                                      <MentionRichText text={m.note.trim()} />
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {openForeshadowingCount > 0 && (
                          <div className="space-y-1.5">
                            <div
                              className="text-[0.8em] font-semibold flex items-center gap-1"
                              style={{ color: 'var(--accent-amber)' }}
                            >
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {tr(
                                  `在途未回收伏笔 (${openForeshadowingCount})`,
                                  `Open unresolved (${openForeshadowingCount})`
                                )}
                              </span>
                            </div>
                            {continuity.before.openForeshadowings.map((f) => {
                              const isOverdue = f.chaptersElapsed >= 3;
                              const clueText = f.latestNote.trim() || f.summary.trim();
                              return (
                                <div
                                  key={f.threadId}
                                  className="p-2.5 rounded-lg border space-y-1"
                                  style={{
                                    background: 'var(--bg-surface)',
                                    borderColor: 'var(--border-ink)',
                                  }}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                      <span
                                        className="w-2 h-2 rounded-full shrink-0"
                                        style={{
                                          background: f.threadColor || 'var(--accent-vermilion)',
                                        }}
                                      />
                                      <span className="font-semibold text-[0.92em] break-words">
                                        {f.threadTitle}
                                      </span>
                                    </div>
                                    <span
                                      className="px-1.5 py-0.2 rounded-full text-[0.74em] font-semibold shrink-0"
                                      style={{
                                        background: isOverdue
                                          ? 'var(--accent-vermilion-soft)'
                                          : 'var(--accent-amber-soft)',
                                        color: isOverdue
                                          ? 'var(--accent-vermilion)'
                                          : 'var(--accent-amber)',
                                      }}
                                    >
                                      {tr(
                                        `已跨 ${f.chaptersElapsed} 章`,
                                        `${f.chaptersElapsed} ch.`
                                      )}
                                    </span>
                                  </div>
                                  <div
                                    className="text-[0.8em] flex items-center gap-1 flex-wrap"
                                    style={{ color: 'var(--text-faint)' }}
                                  >
                                    <span>{tr('埋坑：', 'Planted: ')}</span>
                                    <span>{f.plantedChapterTitle}</span>
                                    {f.plantedSceneTitle && (
                                      <>
                                        <span>·</span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onSetInspector({ kind: 'plot', id: f.plantedSceneId })
                                          }
                                          className="hover:underline cursor-pointer font-medium"
                                          style={{ color: 'var(--accent-indigo)' }}
                                        >
                                          {f.plantedSceneTitle}
                                        </button>
                                      </>
                                    )}
                                  </div>
                                  {clueText && (
                                    <div
                                      className="text-[0.88em] leading-relaxed break-words"
                                      style={{ color: 'var(--text-muted)' }}
                                    >
                                      <MentionRichText text={clueText} />
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                )}

              {/* Anti-retcon Character Radar (Collapsible Compact List) */}
              <section className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <div
                    className="text-[0.86em] font-semibold flex items-center gap-1.5"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    <Radar className="w-3.5 h-3.5 shrink-0" />
                    {tr('出场与提及人物', 'Cast Radar')}
                  </div>
                  <span
                    className="font-mono-code text-[0.82em]"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {radarCharacters.length}
                  </span>
                </div>

                {radarCharacters.length === 0 ? (
                  <p
                    className="text-center py-5 px-4 rounded-xl border border-dashed text-[0.92em] leading-relaxed"
                    style={{
                      color: 'var(--text-faint)',
                      borderColor: 'var(--border-ink)',
                    }}
                  >
                    {tr(
                      '本章情节暂无标记出场人物，正文中也暂未提及角色。',
                      'No characters tagged in scenes or mentioned in prose yet.'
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
                    {radarCharacters.map(({ character: ch, proseHits, inScene }) => {
                      const isExpanded = expandedCastIds.has(ch.id);
                      const subMeta = [ch.alias, ch.role, ch.faction].filter(Boolean).join(' · ');

                      return (
                        <div key={ch.id} style={{ borderColor: 'var(--border-ink)' }}>
                          <div
                            role="button"
                            tabIndex={0}
                            aria-expanded={isExpanded}
                            onClick={() => toggleSetId(setExpandedCastIds, ch.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                toggleSetId(setExpandedCastIds, ch.id);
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
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ background: ch.color }}
                            />
                            <span className="font-semibold text-[0.94em] truncate">
                              {ch.name}
                            </span>
                            {ch.role && (
                              <span
                                className="whitespace-nowrap shrink-0 px-1.5 py-0.5 rounded text-[0.72em] leading-none"
                                style={{
                                  background: 'var(--bg-subtle)',
                                  color: 'var(--text-muted)',
                                }}
                              >
                                {ch.role}
                              </span>
                            )}
                            {ch.tags?.includes('待完善') && (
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
                                    onSearchPriorMentions(ch.name);
                                  }}
                                  className="p-1 rounded-md cursor-pointer transition hover:bg-[var(--bg-subtle)]"
                                  style={{ color: 'var(--text-muted)' }}
                                  title={tr(`查前文：「${ch.name}」`, `Search prior chapters for "${ch.name}"`)}
                                  aria-label={tr('查前文', 'Search history')}
                                >
                                  <Search className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onInsertText(ch.name);
                                }}
                                className="p-1 rounded-md cursor-pointer transition hover:opacity-85"
                                style={{
                                  background: 'var(--accent-indigo-soft)',
                                  color: 'var(--accent-indigo)',
                                }}
                                title={tr(
                                  `插入「${ch.name}」到正文光标处`,
                                  `Insert "${ch.name}" at cursor`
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
                                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                  {subMeta && (
                                    <span
                                      className="text-[0.86em]"
                                      style={{ color: 'var(--text-muted)' }}
                                    >
                                      {subMeta}
                                    </span>
                                  )}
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
                                      {tr('本章出场', 'In scene')}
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
                                      {tr('本章出场', 'In scene')}
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSetInspector({ kind: 'character', id: ch.id })
                                  }
                                  className="text-[0.82em] font-medium hover:underline cursor-pointer shrink-0 whitespace-nowrap"
                                  style={{ color: 'var(--accent-indigo)' }}
                                >
                                  {tr('打开档案 ↗', 'Profile ↗')}
                                </button>
                              </div>

                              {ch.fateInBranch?.trim() && (
                                <div
                                  className="px-2.5 py-1.5 rounded-lg text-[0.92em] leading-relaxed break-words"
                                  style={{
                                    background: 'var(--accent-vermilion-soft)',
                                    color: 'var(--accent-vermilion)',
                                  }}
                                >
                                  <span className="font-semibold mr-1">
                                    {tr('分支命运：', 'Branch fate: ')}
                                  </span>
                                  <MentionRichText text={ch.fateInBranch.trim()} />
                                </div>
                              )}

                              {ch.summary?.trim() && (
                                <p
                                  className="text-[0.92em] leading-relaxed break-words"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  <MentionRichText text={ch.summary.trim()} />
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Automatic Faction Intelligence (Collapsible Compact List) */}
              {radarFactions.length > 0 && (
                <section className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <div
                      className="text-[0.86em] font-semibold flex items-center gap-1.5"
                      style={{ color: 'var(--accent-amber)' }}
                    >
                      <Shield className="w-3.5 h-3.5 shrink-0" />
                      {tr('涉及势力与阵营关系', 'Factions & relations')}
                    </div>
                    <span
                      className="font-mono-code text-[0.82em]"
                      style={{ color: 'var(--text-faint)' }}
                    >
                      {radarFactions.length}
                    </span>
                  </div>

                  <div
                    className="rounded-xl border overflow-hidden divide-y"
                    style={{
                      background: 'var(--bg-canvas)',
                      borderColor: 'var(--border-ink)',
                    }}
                  >
                    {radarFactions.map((fac) => {
                      const isExpanded = expandedFactionNames.has(fac.name);
                      return (
                        <div key={fac.name} style={{ borderColor: 'var(--border-ink)' }}>
                          <div
                            role="button"
                            tabIndex={0}
                            aria-expanded={isExpanded}
                            onClick={() => toggleSetId(setExpandedFactionNames, fac.name)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                toggleSetId(setExpandedFactionNames, fac.name);
                              }
                            }}
                            className="min-h-[36px] px-2.5 py-1.5 flex items-center gap-1.5 cursor-pointer hover:bg-[var(--bg-hover)] transition select-none"
                          >
                            {isExpanded ? (
                              <ChevronDown
                                className="w-3 h-3 shrink-0"
                                style={{ color: 'var(--accent-amber)' }}
                              />
                            ) : (
                              <ChevronRight
                                className="w-3 h-3 shrink-0"
                                style={{ color: 'var(--text-faint)' }}
                              />
                            )}
                            <span className="font-semibold text-[0.9em] shrink-0 whitespace-nowrap">
                              {fac.name}
                            </span>
                            <div className="flex-1 min-w-0 flex items-center gap-1 overflow-hidden">
                              {fac.members.slice(0, 4).map((m) => (
                                <span
                                  key={m.id}
                                  className="inline-flex items-center gap-1 text-[0.76em] shrink-0"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  <span
                                    className="w-1.5 h-1.5 rounded-full shrink-0"
                                    style={{ background: m.color }}
                                  />
                                  <span>{m.name}</span>
                                </span>
                              ))}
                              {fac.members.length > 4 && (
                                <span
                                  className="text-[0.74em] shrink-0"
                                  style={{ color: 'var(--text-faint)' }}
                                >
                                  +{fac.members.length - 4}
                                </span>
                              )}
                            </div>
                            {fac.relations.length > 0 && (
                              <span
                                className="text-[0.76em] font-mono-code shrink-0 whitespace-nowrap"
                                style={{ color: 'var(--text-faint)' }}
                              >
                                {tr(`${fac.relations.length} 关系`, `${fac.relations.length}`)}
                              </span>
                            )}
                            {fac.worldEntry && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSetInspector({ kind: 'world', id: fac.worldEntry!.id });
                                }}
                                className="text-[0.78em] font-medium cursor-pointer hover:underline shrink-0 whitespace-nowrap"
                                style={{ color: 'var(--accent-indigo)' }}
                              >
                                {tr('词条 ↗', 'Lore ↗')}
                              </button>
                            )}
                          </div>

                          {isExpanded && (
                            <div
                              className="px-3 py-2 border-t space-y-1.5 text-[0.88em]"
                              style={{
                                background: 'var(--bg-surface)',
                                borderColor: 'var(--border-ink)',
                              }}
                            >
                              {fac.worldEntry?.summary?.trim() && (
                                <p
                                  className="leading-relaxed break-words"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {fac.worldEntry.summary.trim()}
                                </p>
                              )}

                              {fac.members.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1">
                                  {fac.members.map((m) => (
                                    <button
                                      key={m.id}
                                      type="button"
                                      onClick={() =>
                                        onSetInspector({ kind: 'character', id: m.id })
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[0.82em] cursor-pointer hover:opacity-85"
                                      style={{
                                        background: 'var(--bg-subtle)',
                                        color: 'var(--text-ink)',
                                      }}
                                    >
                                      <span
                                        className="w-2 h-2 rounded-full shrink-0"
                                        style={{ background: m.color }}
                                      />
                                      <span>{m.name}</span>
                                    </button>
                                  ))}
                                </div>
                              )}

                              {fac.relations.length > 0 && (
                                <div
                                  className="pt-1.5 border-t space-y-1"
                                  style={{ borderColor: 'var(--border-ink)' }}
                                >
                                  {fac.relations.map((rel) => {
                                    const isOut = rel.sourceFaction.trim() === fac.name;
                                    const other = isOut ? rel.targetFaction : rel.sourceFaction;
                                    return (
                                      <div
                                        key={rel.id}
                                        className="flex items-center gap-1.5 text-[0.86em] flex-wrap"
                                        style={{ color: 'var(--text-muted)' }}
                                      >
                                        <span
                                          className="w-1.5 h-1.5 rounded-full shrink-0"
                                          style={{ background: rel.color }}
                                        />
                                        <span
                                          className="font-medium"
                                          style={{ color: 'var(--text-ink)' }}
                                        >
                                          {other}
                                        </span>
                                        <span
                                          className="px-1.5 py-0.2 rounded text-[0.88em]"
                                          style={{
                                            background: `color-mix(in srgb, ${rel.color} 14%, transparent)`,
                                            color: rel.color,
                                          }}
                                        >
                                          {rel.label}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* STAGE 3: Next Chapter Lookahead Card */}
              <PrompterNextLookaheadCard
                continuity={continuity}
                nextLookaheadOpen={nextLookaheadOpen}
                onToggleOpen={onToggleNextLookahead}
                onSelectChapter={onSelectChapter}
                onSetInspector={onSetInspector}
              />
            </div>
  );
};
