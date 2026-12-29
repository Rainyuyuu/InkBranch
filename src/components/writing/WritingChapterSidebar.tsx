import React, { useMemo } from 'react';
import {
  BookMarked,
  FileText,
  PanelLeftClose,
  Plus,
} from 'lucide-react';
import { getPlotStatusLabel, PLOT_STATUS_MAP } from '../../lib/storyConstants';
import { useI18n } from '../../store/SettingsContext';
import type { Chapter } from '../../types/novel';

export interface ChapterManuscriptStat {
  exists: boolean;
  mtime: number;
  wordCount: number;
}

export interface WritingChapterSidebarProps {
  chapters: Chapter[];
  activeChapterId: string | null;
  chapterStats: Record<string, ChapterManuscriptStat>; // key 为 chapter.id
  dirtyChapterId?: string | null;
  onSelectChapter: (chapterId: string) => void;
  onAddChapter: () => void;
  onCollapse?: () => void;
  className?: string;
}

export const WritingChapterSidebar: React.FC<WritingChapterSidebarProps> = ({
  chapters,
  activeChapterId,
  chapterStats,
  dirtyChapterId = null,
  onSelectChapter,
  onAddChapter,
  onCollapse,
  className = '',
}) => {
  const { locale, tr } = useI18n();

  const totalWordCount = useMemo(() => {
    let sum = 0;
    for (const chap of chapters) {
      const stat = chapterStats[chap.id];
      if (stat && stat.wordCount > 0) {
        sum += stat.wordCount;
      }
    }
    return sum;
  }, [chapters, chapterStats]);

  return (
    <aside
      className={`flex flex-col h-full min-h-0 select-none ${className}`.trim()}
      style={{
        background: 'var(--bg-surface)',
        borderRight: '1px solid var(--border-ink)',
      }}
    >
      {/* Top Header */}
      <div
        className="px-3 py-2.5 flex items-center justify-between gap-1.5 shrink-0 border-b"
        style={{ borderColor: 'var(--border-ink)' }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <BookMarked
            className="w-3.5 h-3.5 shrink-0"
            style={{ color: 'var(--accent-indigo)' }}
          />
          <span
            className="font-serif-editorial font-semibold text-xs tracking-tight truncate"
            style={{ color: 'var(--text-ink)' }}
          >
            {tr('章节目录', 'Chapters')}
          </span>
          <span
            className="font-mono-code text-[10.5px] px-1.5 py-0.5 rounded-md shrink-0"
            style={{
              background: 'var(--bg-subtle)',
              color: 'var(--text-faint)',
            }}
          >
            {chapters.length}
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onAddChapter}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
            style={{ color: 'var(--text-muted)' }}
            title={tr('新建章节', 'New chapter')}
            aria-label={tr('新建章节', 'New chapter')}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
              style={{ color: 'var(--text-faint)' }}
              title={tr('收起章节目录', 'Collapse chapters')}
              aria-label={tr('收起章节目录', 'Collapse chapters')}
            >
              <PanelLeftClose className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Chapter List */}
      <div className="flex-1 min-h-0 overflow-y-auto px-2 py-2 space-y-1">
        {chapters.length === 0 ? (
          <div className="px-3 py-10 flex flex-col items-center justify-center text-center gap-2.5">
            <BookMarked
              className="w-7 h-7 opacity-25"
              style={{ color: 'var(--text-muted)' }}
            />
            <p
              className="text-xs leading-relaxed"
              style={{ color: 'var(--text-muted)' }}
            >
              {tr('还没有章节，新建一章开始落笔', 'No chapters yet. Create one to start writing.')}
            </p>
            <button
              type="button"
              onClick={onAddChapter}
              className="mt-0.5 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer transition hover:opacity-90"
              style={{ background: 'var(--accent-indigo)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              {tr('新建章节', 'New chapter')}
            </button>
          </div>
        ) : (
          chapters.map((chap, idx) => {
            const isActive = chap.id === activeChapterId;
            const isDirty = chap.id === dirtyChapterId;
            const stat = chapterStats[chap.id];
            const wordCount = stat?.wordCount ?? 0;
            const hasLinkedFile = Boolean(chap.linkedNotePath) || Boolean(stat?.exists);
            const statusMeta = PLOT_STATUS_MAP[chap.status] ?? PLOT_STATUS_MAP.draft;
            const statusLabel = getPlotStatusLabel(chap.status, locale);
            const targetWords =
              typeof chap.targetWords === 'number' && chap.targetWords > 0
                ? chap.targetWords
                : 0;
            const progressPct =
              targetWords > 0
                ? Math.min(100, Math.round((wordCount / targetWords) * 100))
                : 0;
            const goalReached = targetWords > 0 && wordCount >= targetWords;
            const indexLabel = String(idx + 1).padStart(2, '0');

            return (
              <button
                key={chap.id}
                type="button"
                onClick={() => onSelectChapter(chap.id)}
                className={`w-full text-left px-2.5 py-2 rounded-xl cursor-pointer transition relative group ${
                  isActive ? '' : 'hover:bg-[var(--bg-hover)]'
                }`}
                style={{
                  background: isActive ? 'var(--accent-indigo-soft)' : undefined,
                  border: isActive
                    ? '1px solid color-mix(in srgb, var(--accent-indigo) 26%, transparent)'
                    : '1px solid transparent',
                }}
              >
                {/* Row 1: Order + Title + Linked file + Dirty indicator */}
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ background: statusMeta.dotColor }}
                    title={statusLabel}
                  />
                  <span
                    className="font-mono-code text-[10.5px] shrink-0"
                    style={{
                      color: isActive ? 'var(--accent-text)' : 'var(--text-faint)',
                    }}
                  >
                    {indexLabel}
                  </span>
                  <span
                    className={`font-serif-editorial text-[13px] truncate flex-1 ${
                      isActive ? 'font-semibold' : 'font-medium'
                    } ${chap.status === 'cut' ? 'line-through opacity-65' : ''}`}
                    style={{
                      color: isActive ? 'var(--text-ink)' : 'var(--text-ink)',
                    }}
                    title={chap.title}
                  >
                    {chap.title || tr('未命名章节', 'Untitled chapter')}
                  </span>

                  <div className="flex items-center gap-1 shrink-0">
                    {hasLinkedFile && (
                      <span
                        className="inline-flex items-center"
                        style={{ color: 'var(--text-faint)' }}
                        title={
                          chap.linkedNotePath
                            ? tr(
                                `已关联正文：${chap.linkedNotePath}`,
                                `Linked manuscript: ${chap.linkedNotePath}`
                              )
                            : tr('已关联正文文件', 'Linked manuscript file')
                        }
                      >
                        <FileText className="w-3 h-3 opacity-60" />
                      </span>
                    )}
                    {isDirty && (
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ background: 'var(--accent-amber)' }}
                        title={tr('有未保存修改', 'Unsaved changes')}
                      />
                    )}
                  </div>
                </div>

                {/* Row 2: Scene count & live word count */}
                <div
                  className="mt-1 pl-3 flex items-center justify-between gap-2 text-[10.5px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span className="truncate">
                    {tr(`${chap.sceneIds.length} 场`, `${chap.sceneIds.length} scenes`)}
                  </span>
                  {wordCount > 0 && (
                    <span
                      className="font-mono-code shrink-0"
                      style={{
                        color: goalReached ? 'var(--accent-sage)' : 'var(--text-muted)',
                      }}
                      title={
                        targetWords > 0
                          ? tr(
                              `当前 ${wordCount.toLocaleString()} / 目标 ${targetWords.toLocaleString()} 字 (${progressPct}%)`,
                              `${wordCount.toLocaleString()} / ${targetWords.toLocaleString()} goal (${progressPct}%)`
                            )
                          : undefined
                      }
                    >
                      {tr(
                        `${wordCount.toLocaleString()} 字`,
                        `${wordCount.toLocaleString()} chars`
                      )}
                    </span>
                  )}
                </div>

                {/* Row 3: Thin 2px target word progress bar */}
                {targetWords > 0 && (
                  <div
                    className="mt-1.5 ml-3 h-[2px] rounded-full overflow-hidden"
                    style={{ background: 'var(--border-ink)' }}
                    title={tr(
                      `写作进度：${wordCount.toLocaleString()} / ${targetWords.toLocaleString()} 字 (${progressPct}%)`,
                      `Progress: ${wordCount.toLocaleString()} / ${targetWords.toLocaleString()} (${progressPct}%)`
                    )}
                  >
                    <div
                      className="h-full rounded-full transition-[width] duration-200"
                      style={{
                        width: `${progressPct}%`,
                        background: goalReached
                          ? 'var(--accent-sage)'
                          : 'var(--accent-indigo)',
                      }}
                    />
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Bottom Summary Bar */}
      <div
        className="px-3 py-2 border-t flex items-center justify-between gap-2 shrink-0 text-[11px]"
        style={{
          borderColor: 'var(--border-ink)',
          background: 'var(--bg-canvas)',
          color: 'var(--text-muted)',
        }}
      >
        <span className="truncate">{tr('全书正文', 'Manuscript total')}</span>
        <span
          className="font-mono-code font-medium shrink-0"
          style={{ color: 'var(--text-ink)' }}
        >
          {tr(
            `${totalWordCount.toLocaleString()} 字`,
            `${totalWordCount.toLocaleString()} chars`
          )}
        </span>
      </div>
    </aside>
  );
};
