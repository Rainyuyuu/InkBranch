import React from 'react';
import {
  Activity,
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Compass,
  Flag,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import {
  FORESHADOWING_KIND_MAP,
  getForeshadowingKindLabel,
} from '../../../lib/storyConstants';
import { useI18n } from '../../../store/SettingsContext';
import type { InspectorTarget } from '../../../types/novel';
import { MentionRichText } from '../../MentionField';
import type { ChapterContinuityResult } from './prompterShared';

export interface PrompterNextLookaheadCardProps {
  continuity: ChapterContinuityResult | null;
  nextLookaheadOpen: boolean;
  onToggleOpen: () => void;
  onSelectChapter: (chapterId: string) => void;
  onSetInspector: (target: InspectorTarget) => void;
}

export const PrompterNextLookaheadCard: React.FC<PrompterNextLookaheadCardProps> = ({
  continuity,
  nextLookaheadOpen,
  onToggleOpen,
  onSelectChapter,
  onSetInspector,
}) => {
  const { locale, tr } = useI18n();
  const setNextLookaheadOpen = (updater: (v: boolean) => boolean) => {
    void updater(nextLookaheadOpen);
    onToggleOpen();
  };
    const next = continuity?.next;
    if (!next) return null;

    const firstNextScene = next.scenes[0] ?? null;
    const hasHandoff = Boolean(
      next.transitionOut || next.notes.trim() || next.hook.trim() || firstNextScene
    );
    const hasChanges = next.upcomingStateChanges.length > 0;
    const hasWorldChanges = next.upcomingWorldStateChanges.length > 0;
    const hasForeshadowings = next.upcomingForeshadowings.length > 0;
    const hasMovements = next.characterMovements.length > 0;
    const hasAnyContent =
      hasHandoff || hasChanges || hasWorldChanges || hasForeshadowings || hasMovements;
    const totalUpcomingChanges =
      next.upcomingStateChanges.length + next.upcomingWorldStateChanges.length;

    return (
      <section
        className="rounded-xl border overflow-hidden"
        style={{
          background:
            'color-mix(in srgb, var(--accent-indigo-soft) 35%, var(--bg-canvas))',
          borderColor:
            'color-mix(in srgb, var(--accent-indigo) 28%, var(--border-ink))',
        }}
      >
        <div
          className="px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-[var(--bg-hover)] transition"
          onClick={() => setNextLookaheadOpen((v) => !v)}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Compass
              className="w-4 h-4 shrink-0"
              style={{ color: 'var(--accent-indigo)' }}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="text-[0.86em] font-semibold shrink-0"
                  style={{ color: 'var(--accent-indigo)' }}
                >
                  {tr('下一章预告', 'Next chapter')}
                </span>
                <span
                  className="text-[0.86em] shrink-0"
                  style={{ color: 'var(--text-faint)' }}
                >
                  ·
                </span>
                <span className="font-serif-editorial text-[0.95em] font-semibold truncate">
                  {next.chapterTitle || tr('未命名章节', 'Untitled chapter')}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!nextLookaheadOpen && (hasForeshadowings || totalUpcomingChanges > 0) && (
              <span
                className="hidden sm:inline text-[0.76em] font-mono-code px-1.5 py-0.5 rounded"
                style={{
                  background: 'var(--bg-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                {[
                  hasForeshadowings ? tr(`伏笔 ${next.upcomingForeshadowings.length}`, `C ${next.upcomingForeshadowings.length}`) : '',
                  totalUpcomingChanges > 0 ? tr(`变动 ${totalUpcomingChanges}`, `S ${totalUpcomingChanges}`) : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectChapter(next.chapterId);
              }}
              className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md text-[0.78em] font-medium cursor-pointer transition hover:opacity-85"
              style={{
                background: 'var(--accent-indigo-soft)',
                color: 'var(--accent-indigo)',
              }}
              title={tr(`切换到下一章：${next.chapterTitle}`, `Switch to ${next.chapterTitle}`)}
            >
              <span>{tr('前往', 'Go')}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
            <ChevronDown
              className={`w-4 h-4 transition-transform ${nextLookaheadOpen ? 'rotate-180' : ''}`}
              style={{ color: 'var(--text-muted)' }}
            />
          </div>
        </div>

        {nextLookaheadOpen && (
          <div
            className="px-3.5 pb-3.5 pt-2.5 border-t space-y-3"
            style={{ borderColor: 'color-mix(in srgb, var(--accent-indigo) 16%, var(--border-ink))' }}
          >
            {!hasAnyContent ? (
              <p className="text-[0.9em]" style={{ color: 'var(--text-faint)' }}>
                {tr(
                  '下一章暂未编排细纲、状态变动或备注。',
                  'No scenes, state changes, or notes planned in the next chapter yet.'
                )}
              </p>
            ) : (
              <>
                {/* Handoff & Opening Scene */}
                {hasHandoff && (
                  <div className="space-y-2">
                    {next.transitionOut && (
                      <div
                        className="px-2.5 py-2 rounded-lg text-[0.92em] leading-relaxed break-words border border-dashed"
                        style={{
                          background: 'var(--bg-surface)',
                          borderColor: 'var(--border-strong)',
                        }}
                      >
                        <span
                          className="text-[0.84em] font-semibold mr-1.5"
                          style={{ color: 'var(--accent-indigo)' }}
                        >
                          {tr('本章末场转场', 'Transition out')}
                        </span>
                        <MentionRichText text={next.transitionOut} />
                      </div>
                    )}

                    {(next.notes.trim() || next.hook.trim()) && (
                      <div
                        className="px-2.5 py-2 rounded-lg text-[0.92em] leading-relaxed break-words space-y-1"
                        style={{ background: 'var(--bg-surface)' }}
                      >
                        {next.notes.trim() && (
                          <div>
                            <span
                              className="text-[0.84em] font-semibold mr-1.5"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {tr('下章备注', 'Next notes')}
                            </span>
                            <MentionRichText text={next.notes.trim()} />
                          </div>
                        )}
                        {next.hook.trim() && (
                          <div style={{ color: 'var(--text-muted)' }}>
                            <span
                              className="text-[0.84em] font-semibold mr-1.5"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {tr('钩子/补充', 'Hook')}
                            </span>
                            <MentionRichText text={next.hook.trim()} />
                          </div>
                        )}
                      </div>
                    )}

                    {firstNextScene && (
                      <div
                        className="px-2.5 py-2 rounded-lg border space-y-1"
                        style={{
                          background: 'var(--bg-surface)',
                          borderColor: 'var(--border-ink)',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <span
                              className="text-[0.8em] font-semibold px-1.5 py-0.5 rounded shrink-0"
                              style={{
                                background: 'var(--bg-subtle)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              {tr('下章首场', 'Opening scene')}
                            </span>
                            <button
                              type="button"
                              onClick={() => onSetInspector({ kind: 'plot', id: firstNextScene.id })}
                              className="font-serif-editorial text-[0.95em] font-semibold truncate hover:underline cursor-pointer text-left"
                              style={{ color: 'var(--text-ink)' }}
                            >
                              {firstNextScene.title || tr('未命名情节', 'Untitled plot')}
                            </button>
                          </div>
                          {next.scenes.length > 1 && (
                            <span
                              className="font-mono-code text-[0.8em] shrink-0"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {tr(`共 ${next.scenes.length} 场`, `${next.scenes.length} scenes`)}
                            </span>
                          )}
                        </div>
                        {firstNextScene.summary.trim() && (
                          <div
                            className="text-[0.9em] leading-relaxed line-clamp-2 break-words"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <MentionRichText text={firstNextScene.summary.trim()} />
                          </div>
                        )}
                        {firstNextScene.firstBeat && (
                          <div
                            className="text-[0.88em] leading-relaxed break-words flex items-start gap-1.5 pt-0.5"
                            style={{ color: 'var(--text-ink)' }}
                          >
                            <span
                              className="text-[0.84em] font-semibold shrink-0"
                              style={{ color: 'var(--accent-indigo)' }}
                            >
                              {tr('首条桥段：', 'Beat 1: ')}
                            </span>
                            <span className="flex-1 min-w-0 line-clamp-2">
                              <MentionRichText text={firstNextScene.firstBeat} />
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Upcoming Character State Changes */}
                {hasChanges && (
                  <div className="space-y-1.5">
                    <div
                      className="text-[0.84em] font-semibold flex items-center gap-1.5"
                      style={{ color: 'var(--accent-indigo)' }}
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      {tr(
                        `下章角色状态预告 (${next.upcomingStateChanges.length})`,
                        `Upcoming state changes (${next.upcomingStateChanges.length})`
                      )}
                    </div>
                    <div className="space-y-1.5">
                      {next.upcomingStateChanges.map((item) => (
                        <div
                          key={item.changeId}
                          className="px-2.5 py-2 rounded-lg border text-[0.92em] leading-relaxed space-y-1"
                          style={{
                            background: item.isCurrentChapterChar
                              ? 'color-mix(in srgb, var(--accent-amber-soft) 55%, var(--bg-surface))'
                              : 'var(--bg-surface)',
                            borderColor: item.isCurrentChapterChar
                              ? 'color-mix(in srgb, var(--accent-amber) 35%, var(--border-ink))'
                              : 'var(--border-ink)',
                          }}
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ background: item.characterColor }}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                onSetInspector({ kind: 'character', id: item.characterId })
                              }
                              className="font-semibold hover:underline cursor-pointer"
                            >
                              {item.characterName}
                            </button>
                            <span
                              className="px-1.5 py-0.2 rounded text-[0.84em] font-medium"
                              style={{
                                background: 'var(--accent-indigo-soft)',
                                color: 'var(--accent-indigo)',
                              }}
                            >
                              {item.category}
                            </span>
                            {item.isCurrentChapterChar && (
                              <span
                                className="px-1.5 py-0.2 rounded-full text-[0.78em] font-semibold"
                                style={{
                                  background: 'var(--accent-amber-soft)',
                                  color: 'var(--accent-amber)',
                                }}
                              >
                                {tr('本章出场 · 可提前铺垫', 'In this ch. · Foreshadow')}
                              </span>
                            )}
                          </div>
                          <div className="break-words" style={{ color: 'var(--text-ink)' }}>
                            <MentionRichText text={item.detail} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Upcoming World State Changes */}
                {hasWorldChanges && (
                  <div className="space-y-1.5">
                    <div
                      className="text-[0.84em] font-semibold flex items-center gap-1.5"
                      style={{ color: 'var(--accent-amber)' }}
                    >
                      <BookOpen className="w-3.5 h-3.5 shrink-0" />
                      {tr(
                        `下章设定状态预告 (${next.upcomingWorldStateChanges.length})`,
                        `Upcoming lore changes (${next.upcomingWorldStateChanges.length})`
                      )}
                    </div>
                    <div className="space-y-1.5">
                      {next.upcomingWorldStateChanges.map((item) => (
                        <div
                          key={item.changeId}
                          className="px-2.5 py-2 rounded-lg border text-[0.92em] leading-relaxed space-y-1"
                          style={{
                            background: item.isCurrentChapterWorld
                              ? 'color-mix(in srgb, var(--accent-amber-soft) 55%, var(--bg-surface))'
                              : 'var(--bg-surface)',
                            borderColor: item.isCurrentChapterWorld
                              ? 'color-mix(in srgb, var(--accent-amber) 35%, var(--border-ink))'
                              : 'var(--border-ink)',
                          }}
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <BookOpen
                              className="w-3 h-3 shrink-0"
                              style={{ color: 'var(--accent-amber)' }}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                onSetInspector({ kind: 'world', id: item.worldId })
                              }
                              className="font-semibold hover:underline cursor-pointer"
                            >
                              {item.worldTitle}
                            </button>
                            <span
                              className="px-1.5 py-0.2 rounded text-[0.84em] font-medium"
                              style={{
                                background: 'var(--accent-amber-soft)',
                                color: 'var(--accent-amber)',
                              }}
                            >
                              {item.category}
                            </span>
                            {item.isCurrentChapterWorld && (
                              <span
                                className="px-1.5 py-0.2 rounded-full text-[0.78em] font-semibold"
                                style={{
                                  background: 'var(--accent-amber-soft)',
                                  color: 'var(--accent-amber)',
                                }}
                              >
                                {tr('本章关联 · 可提前铺垫', 'In this ch. · Foreshadow')}
                              </span>
                            )}
                          </div>
                          <div className="break-words" style={{ color: 'var(--text-ink)' }}>
                            <MentionRichText text={item.detail} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Upcoming Foreshadowings */}
                {hasForeshadowings && (
                  <div className="space-y-1.5">
                    <div
                      className="text-[0.84em] font-semibold flex items-center gap-1.5"
                      style={{ color: 'var(--accent-vermilion)' }}
                    >
                      <Flag className="w-3.5 h-3.5 shrink-0" />
                      {tr(
                        `下章伏笔预告 (${next.upcomingForeshadowings.length})`,
                        `Upcoming foreshadowings (${next.upcomingForeshadowings.length})`
                      )}
                    </div>
                    <div className="space-y-1.5">
                      {next.upcomingForeshadowings.map((m) => {
                        const kindMeta = FORESHADOWING_KIND_MAP[m.kind];
                        const isPriority = m.kind === 'payoff' || m.kind === 'hint';
                        const badgeText =
                          m.kind === 'payoff'
                            ? tr('即将回收', 'Payoff next')
                            : m.kind === 'hint'
                              ? tr('即将推进', 'Hint next')
                              : tr('下章埋坑', 'Plant next');
                        return (
                          <div
                            key={m.milestoneId}
                            className="px-2.5 py-2 rounded-lg border text-[0.92em] leading-relaxed space-y-1"
                            style={{
                              background: isPriority
                                ? `color-mix(in srgb, ${kindMeta?.color ?? '#436E5A'} 10%, var(--bg-surface))`
                                : 'var(--bg-surface)',
                              borderColor: isPriority
                                ? `color-mix(in srgb, ${kindMeta?.color ?? '#436E5A'} 32%, var(--border-ink))`
                                : 'var(--border-ink)',
                            }}
                          >
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className="px-1.5 py-0.5 rounded text-[0.8em] font-semibold text-white shrink-0"
                                style={{ background: kindMeta?.color ?? 'var(--accent-vermilion)' }}
                              >
                                {badgeText}
                              </span>
                              <span className="font-semibold break-words">{m.threadTitle}</span>
                            </div>
                            {m.note.trim() && (
                              <div className="break-words" style={{ color: 'var(--text-muted)' }}>
                                <MentionRichText text={m.note.trim()} />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Character Movements (Debut / Return) */}
                {hasMovements && (
                  <div className="space-y-1.5">
                    <div
                      className="text-[0.84em] font-semibold flex items-center gap-1.5"
                      style={{ color: 'var(--accent-sage)' }}
                    >
                      <UserPlus className="w-3.5 h-3.5 shrink-0" />
                      {tr(
                        `下章人物动向 (${next.characterMovements.length})`,
                        `Upcoming cast movements (${next.characterMovements.length})`
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {next.characterMovements.map((mv) => (
                        <button
                          key={mv.characterId}
                          type="button"
                          onClick={() =>
                            onSetInspector({ kind: 'character', id: mv.characterId })
                          }
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[0.86em] cursor-pointer transition hover:border-[var(--accent-indigo)]"
                          style={{
                            background: 'var(--bg-surface)',
                            borderColor: 'var(--border-ink)',
                          }}
                          title={
                            mv.kind === 'return' && mv.lastSeenChapterTitle
                              ? tr(
                                  `上次出场：${mv.lastSeenChapterTitle}`,
                                  `Last seen: ${mv.lastSeenChapterTitle}`
                                )
                              : mv.characterRole || undefined
                          }
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ background: mv.characterColor }}
                          />
                          <span className="font-medium">{mv.characterName}</span>
                          <span
                            className="px-1.5 py-0.2 rounded-full text-[0.82em] font-semibold"
                            style={{
                              background:
                                mv.kind === 'debut'
                                  ? 'var(--accent-sage-soft)'
                                  : 'var(--accent-amber-soft)',
                              color:
                                mv.kind === 'debut'
                                  ? 'var(--accent-sage)'
                                  : 'var(--accent-amber)',
                            }}
                          >
                            {mv.kind === 'debut'
                              ? tr('新登场', 'Debut')
                              : tr(
                                  `阔别 ${mv.gapChapters ?? 1} 章回归`,
                                  `Returns after ${mv.gapChapters ?? 1} ch.`
                                )}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>
    );
};
