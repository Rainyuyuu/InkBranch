import React, { useEffect, useRef } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Replace,
  Search,
  X,
} from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';

export interface WritingFindReplaceBarProps {
  open: boolean;
  showReplace: boolean;
  query: string;
  replacement: string;
  caseSensitive: boolean;
  matchCount: number;
  activeMatchIndex: number; // 0-based，无匹配时 -1
  onChangeQuery: (q: string) => void;
  onChangeReplacement: (r: string) => void;
  onToggleShowReplace: () => void;
  onToggleCaseSensitive: () => void;
  onPrevMatch: () => void;
  onNextMatch: () => void;
  onReplaceCurrent: () => void;
  onReplaceAll: () => void;
  onClose: () => void;
  focusTrigger?: number; // 递增时重新聚焦查找框并全选
}

export const WritingFindReplaceBar: React.FC<WritingFindReplaceBarProps> = ({
  open,
  showReplace,
  query,
  replacement,
  caseSensitive,
  matchCount,
  activeMatchIndex,
  onChangeQuery,
  onChangeReplacement,
  onToggleShowReplace,
  onToggleCaseSensitive,
  onPrevMatch,
  onNextMatch,
  onReplaceCurrent,
  onReplaceAll,
  onClose,
  focusTrigger,
}) => {
  const { tr } = useI18n();
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const findComposingRef = useRef(false);
  const replaceComposingRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    const input = findInputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, [open, focusTrigger]);

  if (!open) {
    return null;
  }

  const hasQuery = query.length > 0;
  const hasMatches = hasQuery && matchCount > 0;
  const displayActiveIndex =
    hasMatches && activeMatchIndex >= 0
      ? Math.min(activeMatchIndex + 1, matchCount)
      : 0;
  const matchCountLabel = hasMatches
    ? `${displayActiveIndex} / ${matchCount}`
    : '0 / 0';

  const handleFindKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }

    const isComposing =
      findComposingRef.current || e.nativeEvent.isComposing || e.key === 'Process';
    if (isComposing) return;

    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        onPrevMatch();
      } else {
        onNextMatch();
      }
    }
  };

  const handleReplaceKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }

    const isComposing =
      replaceComposingRef.current ||
      e.nativeEvent.isComposing ||
      e.key === 'Process';
    if (isComposing) return;

    if (e.key === 'Enter') {
      e.preventDefault();
      onReplaceCurrent();
    }
  };

  const handleContainerKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  const iconBtnClass =
    'inline-flex items-center justify-center w-7 h-7 rounded-lg border border-transparent shrink-0 cursor-pointer transition hover:bg-[var(--bg-hover)] disabled:opacity-35 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-indigo)]';

  return (
    <div
      role="region"
      aria-label={tr('章内查找与替换', 'Find and replace in chapter')}
      onKeyDown={handleContainerKeyDown}
      className="shrink-0 w-full border-b px-3 py-2 text-[13px] select-none"
      style={{
        background: 'var(--bg-elevated)',
        borderColor: 'var(--border-ink)',
        color: 'var(--text-ink)',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      <div className="mx-auto max-w-[860px] flex flex-col gap-1.5">
        {/* Find row */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Expand/Collapse Replace toggle */}
          <button
            type="button"
            onClick={onToggleShowReplace}
            aria-expanded={showReplace}
            aria-label={
              showReplace
                ? tr('收起替换栏', 'Hide replace bar')
                : tr('展开替换栏', 'Show replace bar')
            }
            title={
              showReplace
                ? tr('收起替换栏', 'Hide replace')
                : tr('展开替换栏', 'Show replace')
            }
            className={iconBtnClass}
            style={{ color: 'var(--text-muted)' }}
          >
            {showReplace ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronRight className="w-4 h-4" />
            )}
          </button>

          {/* Find input + inline count pill */}
          <div
            className="flex-1 min-w-[180px] flex items-center gap-1.5 h-8 px-2.5 rounded-lg border transition-colors focus-within:ring-2 focus-within:ring-[var(--accent-indigo-soft)] focus-within:border-[var(--accent-indigo)]"
            style={{
              background: 'var(--bg-input)',
              borderColor:
                hasQuery && !hasMatches
                  ? 'color-mix(in srgb, var(--accent-vermilion) 55%, var(--border-input))'
                  : 'var(--border-input)',
              boxShadow: 'var(--shadow-input)',
            }}
          >
            <Search
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: 'var(--text-faint)' }}
              aria-hidden="true"
            />
            <input
              ref={findInputRef}
              type="text"
              value={query}
              onChange={(e) => onChangeQuery(e.target.value)}
              onKeyDown={handleFindKeyDown}
              onCompositionStart={() => {
                findComposingRef.current = true;
              }}
              onCompositionEnd={() => {
                findComposingRef.current = false;
              }}
              placeholder={tr('在当前章节中查找…', 'Find in chapter...')}
              aria-label={tr('查找内容', 'Find text')}
              className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[13px] leading-snug placeholder:text-[var(--text-faint)]"
              style={{ color: 'var(--text-ink)' }}
            />

            {hasQuery && (
              <button
                type="button"
                onClick={() => {
                  onChangeQuery('');
                  findInputRef.current?.focus();
                }}
                aria-label={tr('清空查找词', 'Clear search query')}
                title={tr('清空查找词', 'Clear search')}
                className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer transition shrink-0"
                style={{ color: 'var(--text-faint)' }}
              >
                <X className="w-3 h-3" />
              </button>
            )}

            {hasQuery && (
              <span
                aria-live="polite"
                className="font-mono-code text-[11.5px] font-medium px-1.5 py-0.5 rounded-md shrink-0 leading-none tabular-nums"
                style={
                  hasMatches
                    ? {
                        background: 'var(--bg-subtle)',
                        color: 'var(--text-muted)',
                      }
                    : {
                        background: 'var(--accent-vermilion-soft)',
                        color: 'var(--accent-vermilion)',
                      }
                }
              >
                {matchCountLabel}
              </span>
            )}
          </div>

          {/* Case sensitivity toggle (Aa) */}
          <button
            type="button"
            onClick={onToggleCaseSensitive}
            aria-pressed={caseSensitive}
            aria-label={tr('区分大小写', 'Match case')}
            title={tr('区分大小写', 'Match case')}
            className="inline-flex items-center justify-center h-7 px-2 rounded-lg border font-mono-code text-[12px] font-semibold shrink-0 cursor-pointer transition hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-indigo)]"
            style={
              caseSensitive
                ? {
                    background: 'var(--accent-indigo-soft)',
                    borderColor:
                      'color-mix(in srgb, var(--accent-indigo) 45%, transparent)',
                    color: 'var(--accent-indigo)',
                  }
                : {
                    background: 'var(--bg-subtle)',
                    borderColor: 'var(--border-ink)',
                    color: 'var(--text-muted)',
                  }
            }
          >
            Aa
          </button>

          {/* Match navigation */}
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={onPrevMatch}
              disabled={!hasMatches}
              aria-label={tr('上一个匹配项 (Shift+Enter)', 'Previous match (Shift+Enter)')}
              title={tr('上一个 (Shift+Enter)', 'Previous (Shift+Enter)')}
              className={iconBtnClass}
              style={{ color: 'var(--text-ink)' }}
            >
              <ChevronUp className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onNextMatch}
              disabled={!hasMatches}
              aria-label={tr('下一个匹配项 (Enter)', 'Next match (Enter)')}
              title={tr('下一个 (Enter)', 'Next (Enter)')}
              className={iconBtnClass}
              style={{ color: 'var(--text-ink)' }}
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>

          {/* Close bar */}
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('关闭查找栏 (Esc)', 'Close find bar (Esc)')}
            title={tr('关闭 (Esc)', 'Close (Esc)')}
            className={iconBtnClass}
            style={{ color: 'var(--text-faint)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Replace row */}
        {showReplace && (
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Spacer matching toggle button width */}
            <div className="w-7 h-7 shrink-0 hidden sm:block" aria-hidden="true" />

            {/* Replace input */}
            <div
              className="flex-1 min-w-[180px] flex items-center gap-1.5 h-8 px-2.5 rounded-lg border transition-colors focus-within:ring-2 focus-within:ring-[var(--accent-indigo-soft)] focus-within:border-[var(--accent-indigo)]"
              style={{
                background: 'var(--bg-input)',
                borderColor: 'var(--border-input)',
                boxShadow: 'var(--shadow-input)',
              }}
            >
              <Replace
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: 'var(--text-faint)' }}
                aria-hidden="true"
              />
              <input
                type="text"
                value={replacement}
                onChange={(e) => onChangeReplacement(e.target.value)}
                onKeyDown={handleReplaceKeyDown}
                onCompositionStart={() => {
                  replaceComposingRef.current = true;
                }}
                onCompositionEnd={() => {
                  replaceComposingRef.current = false;
                }}
                placeholder={tr('替换为…', 'Replace with...')}
                aria-label={tr('替换内容', 'Replacement text')}
                className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[13px] leading-snug placeholder:text-[var(--text-faint)]"
                style={{ color: 'var(--text-ink)' }}
              />
            </div>

            {/* Replace actions */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onReplaceCurrent}
                disabled={!hasMatches}
                title={tr('替换当前匹配项 (Enter)', 'Replace current match (Enter)')}
                className="h-8 px-2.5 rounded-lg border text-[13px] font-medium whitespace-nowrap cursor-pointer transition hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-indigo)]"
                style={{
                  background: 'var(--bg-subtle)',
                  borderColor: 'var(--border-input)',
                  color: 'var(--text-ink)',
                }}
              >
                {tr('替换', 'Replace')}
              </button>

              <button
                type="button"
                onClick={onReplaceAll}
                disabled={!hasMatches}
                title={tr('替换本章所有匹配项', 'Replace all matches in chapter')}
                className="h-8 px-2.5 rounded-lg border text-[13px] font-medium whitespace-nowrap cursor-pointer transition hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-indigo)]"
                style={{
                  background: 'var(--accent-indigo-soft)',
                  borderColor:
                    'color-mix(in srgb, var(--accent-indigo) 38%, transparent)',
                  color: 'var(--accent-indigo)',
                }}
              >
                {tr('全部替换', 'Replace all')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
