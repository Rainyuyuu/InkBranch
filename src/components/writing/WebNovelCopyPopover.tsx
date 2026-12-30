import React, { useMemo } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import type { WebNovelCopyStyle } from '../../lib/webnovelFormat';
import {
  detectUnmatchedQuotes,
  normalizeChinesePunctuation,
  scanSensitiveWords,
  type SensitiveWordEntry,
} from '../../lib/webnovelProofread';
import { useI18n } from '../../store/SettingsContext';

export interface WebNovelCopyStyleOption {
  value: WebNovelCopyStyle;
  shortZh: string;
  shortEn: string;
  labelZh: string;
  labelEn: string;
  descZh: string;
  descEn: string;
}

export interface WebNovelCopyPopoverProps {
  popoverRef: React.RefObject<HTMLDivElement>;
  alignUltraCompactRight: boolean;
  body: string;
  copyStyle: WebNovelCopyStyle;
  styleOptions: readonly WebNovelCopyStyleOption[];
  fixPunctuation: boolean;
  preCopyCheck: boolean;
  sensitiveEntries: readonly SensitiveWordEntry[];
  onClose: () => void;
  onSelectStyle: (style: WebNovelCopyStyle) => void;
  onToggleFixPunctuation: () => void;
  onTogglePreCopyCheck: () => void;
  onOpenSensitiveWords: () => void;
  onJumpToRange: (start: number, end: number) => void;
  onApplyPunctuationToBody: (nextText: string, changeCount: number) => void;
  onCopy: (opts: { forceCopy: boolean; replaceSensitiveWords: boolean }) => void;
}

export const WebNovelCopyPopover: React.FC<WebNovelCopyPopoverProps> = ({
  popoverRef,
  alignUltraCompactRight,
  body,
  copyStyle,
  styleOptions,
  fixPunctuation,
  preCopyCheck,
  sensitiveEntries,
  onClose,
  onSelectStyle,
  onToggleFixPunctuation,
  onTogglePreCopyCheck,
  onOpenSensitiveWords,
  onJumpToRange,
  onApplyPunctuationToBody,
  onCopy,
}) => {
  const { tr } = useI18n();

  const quoteIssues = useMemo(() => detectUnmatchedQuotes(body), [body]);
  const sensitiveHits = useMemo(
    () => scanSensitiveWords(body, sensitiveEntries),
    [body, sensitiveEntries]
  );
  const punctPreview = useMemo(() => normalizeChinesePunctuation(body), [body]);

  const totalIssues = quoteIssues.length + sensitiveHits.length;
  const hasReplaceableSensitiveHit = sensitiveHits.some(
    (h) => typeof h.replacement === 'string'
  );

  const quoteReasonLabel = (reason: 'unclosed' | 'extra-closing' | 'odd-straight') => {
    switch (reason) {
      case 'unclosed':
        return tr('缺少右引号', 'Unclosed quote');
      case 'extra-closing':
        return tr('多余右引号', 'Extra closing quote');
      case 'odd-straight':
        return tr('直引号未配对', 'Odd straight quote');
    }
  };

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={tr('网文排版复制与发稿预检', 'Web-novel copy & pre-publish check')}
      className={`absolute ${
        alignUltraCompactRight ? '-right-16' : 'right-0'
      } top-full mt-2 w-[316px] max-w-[calc(100vw-24px)] rounded-2xl border p-3.5 space-y-3 z-50 text-xs select-none`}
      style={{
        background: 'var(--bg-elevated)',
        borderColor: 'var(--border-strong)',
        boxShadow: 'var(--shadow-float)',
        color: 'var(--text-ink)',
      }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between gap-2 pb-2 border-b"
        style={{ borderColor: 'var(--border-ink)' }}
      >
        <span
          className="font-serif-editorial font-semibold text-[12.5px]"
          style={{ color: 'var(--text-ink)' }}
        >
          {tr('网文复制与发稿预检', 'Copy Format & Pre-flight')}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
          style={{ color: 'var(--text-faint)' }}
          aria-label={tr('关闭', 'Close')}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Layout style options */}
      <div
        role="radiogroup"
        aria-label={tr('段落排版样式', 'Paragraph layout style')}
        className="space-y-1.5"
      >
        {styleOptions.map((opt) => {
          const active = copyStyle === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onSelectStyle(opt.value)}
              className="w-full h-auto whitespace-normal text-left px-2.5 py-2 rounded-xl border transition cursor-pointer flex items-start justify-between gap-2 hover:bg-[var(--bg-hover)]"
              style={
                active
                  ? {
                      background: 'var(--accent-indigo-soft)',
                      borderColor:
                        'color-mix(in srgb, var(--accent-indigo) 40%, transparent)',
                    }
                  : {
                      background: 'var(--bg-subtle)',
                      borderColor: 'var(--border-ink)',
                    }
              }
            >
              <span className="min-w-0 flex-1 space-y-0.5 block">
                <span
                  className="block text-[12px] font-medium leading-tight"
                  style={{
                    color: active ? 'var(--accent-indigo)' : 'var(--text-ink)',
                  }}
                >
                  {tr(opt.labelZh, opt.labelEn)}
                </span>
                <span
                  className="block text-[10.5px] leading-snug"
                  style={{ color: 'var(--text-faint)' }}
                >
                  {tr(opt.descZh, opt.descEn)}
                </span>
              </span>
              {active && (
                <Check
                  className="w-3.5 h-3.5 shrink-0 mt-0.5"
                  style={{ color: 'var(--accent-indigo)' }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Toggles */}
      <div
        className="pt-2.5 border-t space-y-2"
        style={{ borderColor: 'var(--border-ink)' }}
      >
        <button
          type="button"
          role="switch"
          aria-checked={fixPunctuation}
          onClick={onToggleFixPunctuation}
          className="w-full h-auto whitespace-normal flex items-center justify-between gap-2.5 py-1 px-1.5 -mx-1.5 rounded-xl text-left cursor-pointer transition hover:bg-[var(--bg-hover)]"
        >
          <span className="min-w-0 flex-1 space-y-0.5 block">
            <span
              className="block text-[12px] font-medium leading-tight"
              style={{ color: 'var(--text-ink)' }}
            >
              {tr('中英文标点与引号规整', 'Normalize CJK punctuation & quotes')}
            </span>
            <span
              className="block text-[10.5px] leading-snug"
              style={{ color: 'var(--text-faint)' }}
            >
              {tr(
                '中文语境英文标点转全角，"" 转 “”，... 转 ……',
                'Fix ASCII punctuation in CJK context, "" → “”, ... → ……'
              )}
            </span>
          </span>
          <span
            aria-hidden="true"
            className="relative inline-flex items-center shrink-0 w-9 h-5 rounded-full transition-colors duration-200"
            style={{
              background: fixPunctuation ? 'var(--accent-indigo)' : 'var(--border-strong)',
            }}
          >
            <span
              className="block w-4 h-4 rounded-full bg-white shadow-sm transition-transform duration-200 ease-out"
              style={{
                transform: fixPunctuation ? 'translateX(18px)' : 'translateX(2px)',
              }}
            />
          </span>
        </button>

        <div className="space-y-1">
          <button
            type="button"
            role="switch"
            aria-checked={preCopyCheck}
            onClick={onTogglePreCopyCheck}
            className="w-full h-auto whitespace-normal flex items-center justify-between gap-2.5 py-1 px-1.5 -mx-1.5 rounded-xl text-left cursor-pointer transition hover:bg-[var(--bg-hover)]"
          >
            <span className="min-w-0 flex-1 space-y-0.5 block">
              <span
                className="block text-[12px] font-medium leading-tight"
                style={{ color: 'var(--text-ink)' }}
              >
                {tr('复制前预检引号与敏感词', 'Check quotes & sensitive words')}
              </span>
              <span
                className="block text-[10.5px] leading-snug"
                style={{ color: 'var(--text-faint)' }}
              >
                {tr(
                  '仅提醒引号未配对与违禁词，不查错别字',
                  'Only checks unmatched quotes & banned words'
                )}
              </span>
            </span>
            <span
              aria-hidden="true"
              className="relative inline-flex items-center shrink-0 w-9 h-5 rounded-full transition-colors duration-200"
              style={{
                background: preCopyCheck ? 'var(--accent-indigo)' : 'var(--border-strong)',
              }}
            >
              <span
                className="block w-4 h-4 rounded-full bg-white shadow-sm transition-transform duration-200 ease-out"
                style={{
                  transform: preCopyCheck ? 'translateX(18px)' : 'translateX(2px)',
                }}
              />
            </span>
          </button>

          <div className="flex items-center justify-end px-0.5">
            <button
              type="button"
              onClick={onOpenSensitiveWords}
              className="inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer transition hover:underline"
              style={{ color: 'var(--accent-indigo)' }}
            >
              <ShieldAlert className="w-3 h-3" />
              <span>
                {tr(
                  `管理敏感词（${sensitiveEntries.length}）`,
                  `Manage words (${sensitiveEntries.length})`
                )}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Live pre-publish inspection summary */}
      <div
        className="pt-2.5 border-t space-y-2"
        style={{ borderColor: 'var(--border-ink)' }}
      >
        {totalIssues === 0 ? (
          <div
            className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px]"
            style={{
              background: 'color-mix(in srgb, #15803D 10%, transparent)',
              color: '#15803D',
            }}
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              {tr('未检出引号异常与敏感词', 'No quote or sensitive-word issues')}
            </span>
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-medium">
              <span style={{ color: 'var(--accent-vermilion)' }}>
                {tr(
                  `预检发现 ${sensitiveHits.length} 处敏感词 · ${quoteIssues.length} 处引号异常`,
                  `${sensitiveHits.length} sensitive · ${quoteIssues.length} quote issues`
                )}
              </span>
              <span className="text-[10px]" style={{ color: 'var(--text-faint)' }}>
                {tr('点击定位', 'Click to jump')}
              </span>
            </div>
            <div className="max-h-[150px] overflow-y-auto space-y-1 pr-0.5">
              {sensitiveHits.map((hit, idx) => (
                <button
                  key={`sw-${hit.start}-${idx}`}
                  type="button"
                  onClick={() => onJumpToRange(hit.start, hit.end)}
                  className="w-full h-auto whitespace-normal flex flex-col items-start gap-0.5 px-2.5 py-1.5 rounded-lg border text-left cursor-pointer transition hover:bg-[var(--bg-hover)]"
                  style={{
                    background: 'var(--bg-subtle)',
                    borderColor: 'color-mix(in srgb, var(--accent-vermilion) 32%, transparent)',
                  }}
                >
                  <span className="w-full flex items-center gap-1.5 text-[11px]">
                    <span
                      className="px-1.5 py-0.2 rounded text-[10px] font-medium text-white shrink-0"
                      style={{ background: 'var(--accent-vermilion)' }}
                    >
                      {tr('敏感词', 'Banned')}
                    </span>
                    <span className="font-medium truncate">{hit.term}</span>
                    {typeof hit.replacement === 'string' && (
                      <span className="text-[10px] truncate" style={{ color: 'var(--text-faint)' }}>
                        → {hit.replacement}
                      </span>
                    )}
                    <span
                      className="ml-auto text-[10px] font-mono-code shrink-0"
                      style={{ color: 'var(--text-faint)' }}
                    >
                      {tr(`第${hit.paragraphIndex}段`, `P${hit.paragraphIndex}`)}
                    </span>
                  </span>
                  <span
                    className="block w-full text-[10.5px] truncate"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {hit.snippet}
                  </span>
                </button>
              ))}

              {quoteIssues.map((iss, idx) => (
                <button
                  key={`qt-${iss.start}-${idx}`}
                  type="button"
                  onClick={() => onJumpToRange(iss.start, iss.end)}
                  className="w-full h-auto whitespace-normal flex flex-col items-start gap-0.5 px-2.5 py-1.5 rounded-lg border text-left cursor-pointer transition hover:bg-[var(--bg-hover)]"
                  style={{
                    background: 'var(--bg-subtle)',
                    borderColor: 'color-mix(in srgb, #B45309 35%, transparent)',
                  }}
                >
                  <span className="w-full flex items-center gap-1.5 text-[11px]">
                    <span
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-medium text-white shrink-0"
                      style={{ background: '#B45309' }}
                    >
                      <AlertTriangle className="w-2.5 h-2.5" />
                      {tr('引号', 'Quote')}
                    </span>
                    <span className="font-medium truncate">{quoteReasonLabel(iss.reason)}</span>
                    <span
                      className="ml-auto text-[10px] font-mono-code shrink-0"
                      style={{ color: 'var(--text-faint)' }}
                    >
                      {tr(`第${iss.paragraphIndex}段`, `P${iss.paragraphIndex}`)}
                    </span>
                  </span>
                  <span
                    className="block w-full text-[10.5px] truncate"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {iss.snippet}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {punctPreview.changeCount > 0 && (
          <button
            type="button"
            onClick={() => onApplyPunctuationToBody(punctPreview.text, punctPreview.changeCount)}
            className="w-full h-auto whitespace-normal py-1.5 px-2.5 rounded-xl border text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition hover:bg-[var(--bg-hover)]"
            style={{
              background: 'var(--bg-subtle)',
              borderColor: 'var(--border-ink)',
              color: 'var(--text-ink)',
            }}
            title={tr(
              '直接写回当前编辑器（支持 Ctrl+Z 撤销）',
              'Apply directly to current editor (supports Ctrl+Z)'
            )}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
            <span>
              {tr(
                `顺手修正正文标点（${punctPreview.changeCount} 处）`,
                `Fix prose punctuation (${punctPreview.changeCount})`
              )}
            </span>
          </button>
        )}
      </div>

      {/* Copy action buttons */}
      {hasReplaceableSensitiveHit ? (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onCopy({ forceCopy: true, replaceSensitiveWords: true })}
            className="flex-1 py-1.5 px-2 rounded-xl text-[11.5px] font-medium text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition hover:opacity-90"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <Copy className="w-3.5 h-3.5 shrink-0" />
            <span>{tr('脱敏并复制', 'Mask & copy')}</span>
          </button>
          <button
            type="button"
            onClick={() => onCopy({ forceCopy: true, replaceSensitiveWords: false })}
            className="py-1.5 px-2.5 rounded-xl text-[11px] font-medium border cursor-pointer transition hover:bg-[var(--bg-hover)] shrink-0"
            style={{
              background: 'var(--bg-subtle)',
              borderColor: 'var(--border-ink)',
              color: 'var(--text-muted)',
            }}
          >
            {tr('原样复制', 'Copy raw')}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => onCopy({ forceCopy: true, replaceSensitiveWords: false })}
          className="w-full py-1.5 rounded-xl text-[11.5px] font-medium text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition hover:opacity-90"
          style={{ background: 'var(--accent-indigo)' }}
        >
          <Copy className="w-3.5 h-3.5" />
          <span>
            {totalIssues > 0
              ? tr('忽略提醒并复制正文', 'Ignore & copy prose')
              : tr('立即按此格式复制正文', 'Copy manuscript now')}
          </span>
        </button>
      )}
    </div>
  );
};
