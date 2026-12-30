import React, { useState } from 'react';
import { ChevronDown, ChevronUp, SlidersHorizontal, X } from 'lucide-react';
import {
  isOffscreenPlotCard,
  OFFSCREEN_NODE_STYLE,
  PLOT_STATUS_LIST,
} from '../../lib/storyConstants';
import { useI18n } from '../../store/SettingsContext';
import type { Chapter, PlotCard, PlotStatus, TimelineAct, TimelineTrack } from '../../types/novel';
import { MentionTextarea } from '../MentionField';

export interface ScenePlacementRowProps {
  card: PlotCard;
  acts: TimelineAct[];
  tracks: TimelineTrack[];
  chapters: Chapter[];
  assignedChapterIds: string[];
  parentCandidates?: PlotCard[];
  onReparentCard?: (parentId: string | null) => void;
  colLabel: string;
  rowLabel: string;
  inputStyle: React.CSSProperties;
  onUpdateCard: (patch: Partial<PlotCard>) => void;
  onAddToChapter: (chapterId: string) => void;
  onRemoveFromChapter: (chapterId: string) => void;
  onMentionEntity: (kind: 'character' | 'world', id: string) => void;
}

export const ScenePlacementRow: React.FC<ScenePlacementRowProps> = ({
  card,
  acts,
  tracks,
  chapters,
  assignedChapterIds,
  parentCandidates,
  onReparentCard,
  colLabel,
  rowLabel,
  inputStyle,
  onUpdateCard,
  onAddToChapter,
  onRemoveFromChapter,
  onMentionEntity,
}) => {
  const { locale, tr } = useI18n();
  const [placementOpen, setPlacementOpen] = useState(false);

  const sortedActs = acts.slice().sort((a, b) => a.order - b.order);
  const sortedTracks = tracks.slice().sort((a, b) => a.order - b.order);
  const sortedChapters = chapters.slice().sort((a, b) => a.order - b.order);
  const assignedSet = new Set(assignedChapterIds);
  const assignedChapters = sortedChapters.filter((ch) => assignedSet.has(ch.id));
  const availableChapters = sortedChapters.filter((ch) => !assignedSet.has(ch.id));

  const isOffscreen = isOffscreenPlotCard(card);
  const currentAct = sortedActs.find((a) => a.id === card.actId);
  const currentTrack = sortedTracks.find((t) => t.id === card.trackId);

  const chapterSummary =
    !isOffscreen && assignedChapters.length > 0
      ? assignedChapters.length > 1
        ? `${assignedChapters[0].title} +${assignedChapters.length - 1}`
        : assignedChapters[0].title
      : '';

  const summaryParts = [
    currentAct?.name,
    currentTrack?.name,
    chapterSummary,
    card.timeLabel.trim(),
  ].filter(Boolean) as string[];

  const placementSummary =
    summaryParts.length > 0
      ? summaryParts.join(' · ')
      : tr('自由节点 · 归档设置', 'Free node · Organize');

  const showChaptersRow = !isOffscreen || assignedChapters.length > 0;

  return (
    <>
      {/* Lightweight single-row status & mode bar */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            {/* 明线 / 幕后暗线 segmented toggle */}
            <div
              className="inline-flex items-center rounded-lg p-0.5 text-xs"
              style={{
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-ink)',
              }}
              role="group"
              aria-label={tr('明线或幕后暗线', 'Onscreen or offscreen')}
            >
              <button
                type="button"
                onClick={() => onUpdateCard({ isOffscreen: undefined })}
                className="px-2.5 py-1 rounded-md text-xs whitespace-nowrap shrink-0 cursor-pointer transition"
                style={
                  !isOffscreen
                    ? {
                        background: 'var(--bg-elevated)',
                        color: 'var(--text-ink)',
                        border: '1px solid var(--border-ink)',
                        fontWeight: 600,
                      }
                    : {
                        background: 'transparent',
                        color: 'var(--text-muted)',
                        border: '1px solid transparent',
                      }
                }
              >
                {tr('明线', 'Onscreen')}
              </button>
              <button
                type="button"
                onClick={() => onUpdateCard({ isOffscreen: true })}
                className="px-2.5 py-1 rounded-md text-xs whitespace-nowrap shrink-0 cursor-pointer transition"
                style={
                  isOffscreen
                    ? {
                        background: OFFSCREEN_NODE_STYLE.softBg,
                        color: OFFSCREEN_NODE_STYLE.color,
                        border: `1px solid ${OFFSCREEN_NODE_STYLE.color}40`,
                        fontWeight: 600,
                      }
                    : {
                        background: 'transparent',
                        color: 'var(--text-muted)',
                        border: '1px solid transparent',
                      }
                }
                title={tr(
                  '幕后暗线不在正文直接呈现，仍参与时间线、因果连线、伏笔与人物状态追踪',
                  'Offscreen nodes stay out of chapters while remaining tracked on timeline, clues, and character states'
                )}
              >
                {tr('幕后暗线', 'Offscreen')}
              </button>
            </div>

            {/* Compact inline status selector */}
            <select
              value={card.status}
              onChange={(e) => onUpdateCard({ status: e.target.value as PlotStatus })}
              className="px-2 py-1 rounded-lg text-xs outline-none cursor-pointer"
              style={inputStyle}
              aria-label={tr('节点状态', 'Node status')}
            >
              {PLOT_STATUS_LIST.map((st) => (
                <option key={st.id} value={st.id}>
                  {locale === 'en' ? st.en : st.zh}
                </option>
              ))}
            </select>
          </div>

          {/* Collapsible placement summary pill */}
          <button
            type="button"
            onClick={() => setPlacementOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs max-w-full cursor-pointer transition hover:bg-[var(--bg-hover)]"
            style={{
              background: placementOpen ? 'var(--bg-elevated)' : 'var(--bg-surface)',
              border: placementOpen
                ? '1px solid var(--accent-indigo)'
                : '1px solid var(--border-ink)',
              color: placementOpen ? 'var(--text-ink)' : 'var(--text-muted)',
            }}
            aria-expanded={placementOpen}
            title={tr('展开或收起归属与编排信息', 'Expand or collapse placement & organization')}
          >
            <SlidersHorizontal className="w-3 h-3 shrink-0 opacity-75" />
            <span className="truncate max-w-[300px] sm:max-w-[360px]">{placementSummary}</span>
            {placementOpen ? (
              <ChevronUp className="w-3.5 h-3.5 shrink-0 opacity-70" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
            )}
          </button>
        </div>

        {/* Collapsible Placement & Archive Drawer */}
        {placementOpen && (
          <div
            className="p-3.5 rounded-xl grid grid-cols-1 sm:grid-cols-2 gap-2.5"
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-ink)',
            }}
          >
            <div>
              <label className="block text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
                {colLabel}
              </label>
              <select
                value={card.actId}
                onChange={(e) => onUpdateCard({ actId: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
                style={inputStyle}
              >
                <option value="">{tr('自由节点（未归卷）', 'Free node (no act)')}</option>
                {sortedActs.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
                {rowLabel}
              </label>
              <select
                value={card.trackId}
                onChange={(e) => onUpdateCard({ trackId: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
                style={inputStyle}
              >
                <option value="">{tr('自由节点（未归线）', 'Free node (no track)')}</option>
                {sortedTracks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            {parentCandidates && onReparentCard && (
              <div className="sm:col-span-2">
                <label className="block text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
                  {tr('所属上级情节', 'Parent plot')}
                </label>
                <select
                  value={card.parentId ?? ''}
                  onChange={(e) => onReparentCard(e.target.value || null)}
                  className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none cursor-pointer"
                  style={inputStyle}
                >
                  <option value="">{tr('顶层情节（无上级）', 'Top-level plot (no parent)')}</option>
                  {parentCandidates.map((pc) => (
                    <option key={pc.id} value={pc.id}>
                      {pc.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="sm:col-span-2">
              <input
                value={card.timeLabel}
                onChange={(e) => onUpdateCard({ timeLabel: e.target.value })}
                placeholder={tr(
                  '时间 / 地点标注（例如：霜月朔夜 · 锈锚广场，选填）',
                  'Time / location tag (e.g., New Moon · Rust Anchor Plaza, optional)'
                )}
                className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
                style={inputStyle}
              />
            </div>

            {showChaptersRow && (
              <div className="sm:col-span-2 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {tr('所属章节（支持多选）', 'Chapters (multiple allowed)')}
                  </label>
                  {isOffscreen && (
                    <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                      {tr(
                        '幕后暗线通常无需编入章节，可点下方 × 移出',
                        'Offscreen nodes need no chapters; click × to detach'
                      )}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {assignedChapters.map((ch) => (
                    <span
                      key={ch.id}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium"
                      style={{
                        background: 'var(--accent-indigo-soft)',
                        color: 'var(--accent-indigo)',
                      }}
                    >
                      <span>{ch.title}</span>
                      <button
                        type="button"
                        onClick={() => onRemoveFromChapter(ch.id)}
                        className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                        title={tr(`从「${ch.title}」移出`, `Remove from "${ch.title}"`)}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}

                  {!isOffscreen && availableChapters.length > 0 ? (
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) onAddToChapter(e.target.value);
                      }}
                      className="px-2.5 py-1 rounded-lg text-xs outline-none cursor-pointer"
                      style={inputStyle}
                    >
                      <option value="">
                        {assignedChapters.length === 0
                          ? tr('+ 编入章节…', '+ Assign to chapter…')
                          : tr('+ 同时加入更多章节…', '+ Add to another chapter…')}
                      </option>
                      {availableChapters.map((ch) => (
                        <option key={ch.id} value={ch.id}>
                          {ch.title}
                        </option>
                      ))}
                    </select>
                  ) : !isOffscreen && assignedChapters.length === 0 ? (
                    <span className="text-xs" style={{ color: 'var(--text-faint)' }}>
                      {tr(
                        '暂无章节，可前往「章节编排」新建',
                        'No chapters yet. Create one in Chapters.'
                      )}
                    </span>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Plot Outline (front and center) */}
      <section className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold">
            {isOffscreen
              ? tr('幕后发生了什么', 'What happens offscreen')
              : tr('情节细纲 / 发生了什么', 'Plot outline / what happens')}
          </label>
          <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
            {tr(
              '输入 @ 快速联想人物与设定',
              'Type @ to link characters and world entries'
            )}
          </span>
        </div>
        <MentionTextarea
          rows={5}
          value={card.summary}
          onChange={(v) => onUpdateCard({ summary: v })}
          onMentionEntity={onMentionEntity}
          placeholder={
            isOffscreen
              ? tr(
                  '记录幕后暗中推动的阴谋、行动或信息差，方便后续伏笔与人物状态衔接…',
                  'Capture behind-the-scenes events or schemes that affect continuity and clues...'
                )
              : tr(
                  '写清这段剧情的核心事件、人物目的、碰撞与收尾钩子…',
                  'Outline the core event, character goals, conflict, and closing hook...'
                )
          }
          className="w-full px-3.5 py-2.5 rounded-xl text-xs leading-relaxed outline-none"
          style={inputStyle}
        />
      </section>
    </>
  );
};
