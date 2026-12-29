import React from 'react';
import { X } from 'lucide-react';
import { PLOT_STATUS_LIST } from '../../lib/storyConstants';
import { useI18n } from '../../store/SettingsContext';
import type { Chapter, PlotCard, PlotStatus, TimelineAct, TimelineTrack } from '../../types/novel';
import { MentionTextarea } from '../MentionField';

export interface ScenePlacementRowProps {
  card: PlotCard;
  acts: TimelineAct[];
  tracks: TimelineTrack[];
  chapters: Chapter[];
  assignedChapterIds: string[];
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
  colLabel,
  rowLabel,
  inputStyle,
  onUpdateCard,
  onAddToChapter,
  onRemoveFromChapter,
  onMentionEntity,
}) => {
  const { locale, tr } = useI18n();

  const sortedActs = acts.slice().sort((a, b) => a.order - b.order);
  const sortedTracks = tracks.slice().sort((a, b) => a.order - b.order);
  const sortedChapters = chapters.slice().sort((a, b) => a.order - b.order);
  const assignedSet = new Set(assignedChapterIds);
  const assignedChapters = sortedChapters.filter((ch) => assignedSet.has(ch.id));
  const availableChapters = sortedChapters.filter((ch) => !assignedSet.has(ch.id));

  return (
    <>
      {/* Compact Placement & Status Row */}
      <div
        className="p-3.5 rounded-xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5"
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
            <option value="">{tr('待安排（游离池）', 'Unassigned (pool)')}</option>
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
            <option value="">{tr('待安排（游离池）', 'Unassigned (pool)')}</option>
            {sortedTracks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
            {tr('场景状态', 'Scene status')}
          </label>
          <select
            value={card.status}
            onChange={(e) => onUpdateCard({ status: e.target.value as PlotStatus })}
            className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
            style={inputStyle}
          >
            {PLOT_STATUS_LIST.map((st) => (
              <option key={st.id} value={st.id}>
                {locale === 'en' ? st.en : st.zh}
              </option>
            ))}
          </select>
        </div>

        {/* Multi-chapter assignment row */}
        <div className="sm:col-span-2 xl:col-span-3 space-y-1.5">
          <label className="block text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {tr('所属章节（支持多选）', 'Chapters (multiple allowed)')}
          </label>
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

            {availableChapters.length > 0 ? (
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
            ) : assignedChapters.length === 0 ? (
              <span className="text-xs" style={{ color: 'var(--text-faint)' }}>
                {tr('暂无章节，可前往「章节编排」新建', 'No chapters yet. Create one in Chapters.')}
              </span>
            ) : null}
          </div>
        </div>

        <div className="sm:col-span-2 xl:col-span-3">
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
      </div>

      {/* Scene Summary / Outline */}
      <section className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold">
            {tr('场景细纲 / 发生了什么', 'Scene outline / what happens')}
          </label>
          <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
            {tr('输入 @ 或 [[ 快速关联人物与设定', 'Type @ or [[ to link characters and world entries')}
          </span>
        </div>
        <MentionTextarea
          rows={4}
          value={card.summary}
          onChange={(v) => onUpdateCard({ summary: v })}
          onMentionEntity={onMentionEntity}
          placeholder={tr(
            '写清这场戏的核心事件、人物目的、碰撞与收尾钩子…',
            'Outline the core event, character goals, conflict, and closing hook...'
          )}
          className="w-full px-3.5 py-2.5 rounded-xl text-xs leading-relaxed outline-none"
          style={inputStyle}
        />
      </section>
    </>
  );
};
