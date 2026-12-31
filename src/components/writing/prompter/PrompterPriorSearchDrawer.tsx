import React from 'react';
import { Loader2, Search, X } from 'lucide-react';
import type { PriorMentionChapterResult } from '../../../lib/priorMentionSearch';
import { useI18n } from '../../../store/SettingsContext';

export interface PrompterPriorSearchDrawerProps {
  priorSearch: {
    query: string;
    loading: boolean;
    results: PriorMentionChapterResult[];
  };
  onClearPriorSearch?: () => void;
  onSelectChapter: (chapterId: string) => void;
}

export const PrompterPriorSearchDrawer: React.FC<PrompterPriorSearchDrawerProps> = ({
  priorSearch,
  onClearPriorSearch,
  onSelectChapter,
}) => {
  const { tr } = useI18n();
  return (
        <div
          className="border-b px-3.5 py-2.5 space-y-2 max-h-64 overflow-y-auto shrink-0"
          style={{
            borderColor: 'var(--border-strong)',
            background: 'var(--bg-canvas)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 text-[0.9em] font-semibold">
              <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
              <span className="truncate">
                {tr(`前文速查：「${priorSearch.query}」`, `History: "${priorSearch.query}"`)}
              </span>
              {!priorSearch.loading && (
                <span
                  className="text-[0.82em] font-mono-code shrink-0"
                  style={{ color: 'var(--text-faint)' }}
                >
                  {priorSearch.results.length}
                </span>
              )}
            </div>
            {onClearPriorSearch && (
              <button
                type="button"
                onClick={onClearPriorSearch}
                className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                style={{ color: 'var(--text-muted)' }}
                aria-label={tr('关闭前文速查', 'Close history search')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {priorSearch.loading ? (
            <div className="py-3 flex items-center justify-center gap-1.5 text-[0.88em]" style={{ color: 'var(--text-faint)' }}>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{tr('正在检索其他章节…', 'Searching chapters…')}</span>
            </div>
          ) : priorSearch.results.length === 0 ? (
            <p className="py-2 text-[0.88em] text-center" style={{ color: 'var(--text-faint)' }}>
              {tr(`前文暂未提及「${priorSearch.query}」`, `No mentions of "${priorSearch.query}" found`)}
            </p>
          ) : (
            <div className="space-y-2">
              {priorSearch.results.map((res) => (
                <div
                  key={res.chapterId}
                  className="p-2 rounded-lg border space-y-1.5"
                  style={{
                    background: 'var(--bg-surface)',
                    borderColor: 'var(--border-ink)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectChapter(res.chapterId)}
                      className="text-[0.88em] font-semibold truncate cursor-pointer hover:underline text-left"
                      style={{ color: 'var(--accent-indigo)' }}
                    >
                      {res.chapterTitle}
                    </button>
                    <span className="flex items-center gap-1 shrink-0">
                      {!res.isPrior && (
                        <span
                          className="px-1.5 py-0.2 rounded text-[0.75em]"
                          style={{ background: 'var(--bg-subtle)', color: 'var(--text-faint)' }}
                        >
                          {tr('后续', 'Later')}
                        </span>
                      )}
                      <span
                        className="text-[0.78em] font-mono-code"
                        style={{ color: 'var(--text-faint)' }}
                      >
                        ×{res.totalHits}
                      </span>
                    </span>
                  </div>
                  <div className="space-y-1">
                    {res.snippets.map((sn, si) => (
                      <p
                        key={si}
                        className="text-[0.84em] leading-relaxed break-words"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {sn.before}
                        <mark
                          className="px-0.5 rounded font-semibold"
                          style={{
                            background: 'var(--accent-amber-soft)',
                            color: 'var(--text-ink)',
                          }}
                        >
                          {sn.match}
                        </mark>
                        {sn.after}
                      </p>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
  );
};
