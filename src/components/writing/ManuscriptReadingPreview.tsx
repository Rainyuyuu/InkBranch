import React, { useCallback, useMemo, useState } from 'react';
import { AlignLeft, BookOpen, Indent, PencilLine } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import { MentionRichText } from '../MentionField';

export interface ManuscriptReadingPreviewProps {
  title: string;
  body: string;
  maxWidth?: number; // 默认 760
  onBackToEdit: () => void;
}

type ReadingLayoutMode = 'indent' | 'spaced';

type ReadingBlock =
  | { kind: 'divider' }
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'blockquote'; lines: string[] }
  | { kind: 'paragraph'; text: string };

const DIVIDER_LINE_RE = /^(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;
const HEADING_LINE_RE = /^(#{1,3})\s+(.+)$/;
const BLOCKQUOTE_LINE_RE = /^>\s?(.*)$/;

/**
 * 纯文本段落解析（零 innerHTML）：
 * - 自动剥离 Obsidian 注释 (%%...%%) 与 HTML 注释 (<!--...-->)
 * - 识别分割线、# ~ ### 标题、> 引用块与普通正文段
 * - 剥离普通段落段首的全角/半角空格，防止与 CSS text-indent: 2em 叠加缩进
 */
function parseManuscriptBlocks(rawBody: string): ReadingBlock[] {
  if (!rawBody) return [];

  const cleanedSource = rawBody
    .replace(/\r\n?/g, '\n')
    .replace(/%%[\s\S]*?%%/g, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  const lines = cleanedSource.split('\n');
  const blocks: ReadingBlock[] = [];
  let pendingQuoteLines: string[] | null = null;

  const flushQuote = () => {
    if (!pendingQuoteLines) return;
    // Trim leading/trailing empty lines inside a blockquote group
    let start = 0;
    let end = pendingQuoteLines.length;
    while (start < end && pendingQuoteLines[start] === '') start++;
    while (end > start && pendingQuoteLines[end - 1] === '') end--;
    if (end > start) {
      blocks.push({
        kind: 'blockquote',
        lines: pendingQuoteLines.slice(start, end),
      });
    }
    pendingQuoteLines = null;
  };

  for (const line of lines) {
    const trimmed = line.trim();

    if (!trimmed) {
      flushQuote();
      continue;
    }

    const quoteMatch = BLOCKQUOTE_LINE_RE.exec(trimmed);
    if (quoteMatch) {
      const inner = quoteMatch[1].trim();
      if (!pendingQuoteLines) {
        pendingQuoteLines = [];
      }
      pendingQuoteLines.push(inner);
      continue;
    }

    flushQuote();

    if (DIVIDER_LINE_RE.test(trimmed)) {
      blocks.push({ kind: 'divider' });
      continue;
    }

    const headingMatch = HEADING_LINE_RE.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3;
      const text = headingMatch[2].replace(/\s+#+\s*$/, '').trim();
      if (text) {
        blocks.push({ kind: 'heading', level, text });
      }
      continue;
    }

    const cleanedPara = line.replace(/^[\u3000\s]+/, '').replace(/[\u3000\s]+$/, '');
    if (cleanedPara) {
      blocks.push({ kind: 'paragraph', text: cleanedPara });
    }
  }

  flushQuote();
  return blocks;
}

const HEADING_STYLE_BY_LEVEL: Record<1 | 2 | 3, string> = {
  1: 'text-[1.35em] font-bold tracking-tight mt-8 mb-4',
  2: 'text-[1.18em] font-semibold tracking-tight mt-7 mb-3',
  3: 'text-[1.05em] font-semibold mt-6 mb-2.5',
};

const ManuscriptReadingPreviewBase: React.FC<ManuscriptReadingPreviewProps> = ({
  title,
  body,
  maxWidth = 760,
  onBackToEdit,
}) => {
  const { tr } = useI18n();
  const [layoutMode, setLayoutMode] = useState<ReadingLayoutMode>('indent');

  const resolvedMaxWidth =
    typeof maxWidth === 'number' && Number.isFinite(maxWidth) && maxWidth > 0
      ? maxWidth
      : 760;

  const blocks = useMemo(() => parseManuscriptBlocks(body), [body]);
  const trimmedTitle = title.trim();

  const handleArticleDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, a')) return;
      onBackToEdit();
    },
    [onBackToEdit]
  );

  const horizontalPadding = `max(clamp(16px, 4.5%, 24px), calc((100% - ${resolvedMaxWidth}px) / 2))`;

  return (
    <div
      className="h-full w-full overflow-y-auto relative"
      style={{ background: 'var(--bg-surface)', color: 'var(--text-ink)' }}
    >
      {/* 顶部柔和阅读栏 */}
      <div
        className="sticky top-0 z-10 glass-bar border-b"
        style={{ borderColor: 'var(--border-ink)' }}
      >
        <div
          className="py-2 flex items-center justify-between gap-2.5"
          style={{ paddingInline: horizontalPadding }}
        >
          {/* 排版模式切换：首行缩进 vs 段间留白 */}
          <div
            role="group"
            aria-label={tr('段落排版模式', 'Paragraph layout mode')}
            className="inline-flex items-center p-0.5 rounded-lg border shrink-0"
            style={{
              background: 'var(--bg-subtle)',
              borderColor: 'var(--border-ink)',
            }}
          >
            <button
              type="button"
              onClick={() => setLayoutMode('indent')}
              aria-pressed={layoutMode === 'indent'}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors"
              style={
                layoutMode === 'indent'
                  ? {
                      background: 'var(--bg-surface)',
                      color: 'var(--accent-indigo)',
                      boxShadow: 'var(--shadow-card)',
                    }
                  : { color: 'var(--text-muted)' }
              }
            >
              <Indent className="w-3.5 h-3.5 shrink-0" />
              <span>{tr('首行缩进', 'First-line indent')}</span>
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('spaced')}
              aria-pressed={layoutMode === 'spaced'}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors"
              style={
                layoutMode === 'spaced'
                  ? {
                      background: 'var(--bg-surface)',
                      color: 'var(--accent-indigo)',
                      boxShadow: 'var(--shadow-card)',
                    }
                  : { color: 'var(--text-muted)' }
              }
            >
              <AlignLeft className="w-3.5 h-3.5 shrink-0" />
              <span>{tr('段间留白', 'Spaced paragraphs')}</span>
            </button>
          </div>

          {/* 中间提示文案（窄屏自动隐藏以保证按钮空间） */}
          <span
            className="hidden md:inline-block text-xs truncate select-none"
            style={{ color: 'var(--text-faint)' }}
          >
            {tr(
              '阅读预览模式 · 双击正文或点击返回编辑',
              'Reading preview · Double-click text or click to edit'
            )}
          </span>

          {/* 返回编辑主色轻按钮 */}
          <button
            type="button"
            onClick={onBackToEdit}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition hover:opacity-90 shrink-0"
            style={{
              background: 'var(--accent-indigo-soft)',
              color: 'var(--accent-indigo)',
              border: '1px solid color-mix(in srgb, var(--accent-indigo) 24%, transparent)',
            }}
          >
            <PencilLine className="w-3.5 h-3.5 shrink-0" />
            <span>{tr('返回编辑', 'Back to edit')}</span>
          </button>
        </div>
      </div>

      {/* 居中书页正文容器 */}
      <article
        onDoubleClick={handleArticleDoubleClick}
        className="w-full font-serif-editorial"
        style={{
          paddingTop: '36px',
          paddingBottom: '24vh',
          paddingInline: horizontalPadding,
          fontSize: 'var(--editor-font-size, 16px)',
          lineHeight: 'var(--editor-line-height, 1.85)',
          color: 'var(--text-ink)',
        }}
      >
        {trimmedTitle && (
          <header
            className="mb-8 pb-5 border-b"
            style={{ borderColor: 'var(--border-ink)' }}
          >
            <h1
              className="text-[1.5em] font-bold leading-snug tracking-tight"
              style={{ color: 'var(--text-ink)' }}
            >
              {trimmedTitle}
            </h1>
          </header>
        )}

        {blocks.length === 0 ? (
          <div className="py-16 px-4 flex flex-col items-center justify-center text-center">
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center mb-3.5"
              style={{
                background: 'var(--bg-subtle)',
                color: 'var(--text-faint)',
                border: '1px solid var(--border-ink)',
              }}
            >
              <BookOpen className="w-5 h-5" />
            </div>
            <p
              className="text-sm font-medium mb-1.5"
              style={{ color: 'var(--text-muted)', lineHeight: 1.5 }}
            >
              {tr('本章尚无正文内容', 'This chapter has no prose yet')}
            </p>
            <p
              className="text-xs mb-5 max-w-xs"
              style={{ color: 'var(--text-faint)', lineHeight: 1.6 }}
            >
              {tr(
                '回到编辑模式落笔成篇后，可随时切回此处以成书视角检视节奏与对话韵律。',
                'Switch back to edit and start writing, then return anytime to review pacing and dialogue flow.'
              )}
            </p>
            <button
              type="button"
              onClick={onBackToEdit}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition hover:opacity-90"
              style={{
                background: 'var(--accent-indigo-soft)',
                color: 'var(--accent-indigo)',
                border: '1px solid color-mix(in srgb, var(--accent-indigo) 24%, transparent)',
              }}
            >
              <PencilLine className="w-3.5 h-3.5 shrink-0" />
              <span>{tr('返回编辑', 'Back to edit')}</span>
            </button>
          </div>
        ) : (
          <div className="break-words">
            {blocks.map((block, idx) => {
              if (block.kind === 'divider') {
                return (
                  <div
                    key={`div-${idx}`}
                    role="separator"
                    aria-hidden="true"
                    className="my-8 text-center select-none tracking-[0.65em] text-[0.95em]"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    · · ·
                  </div>
                );
              }

              if (block.kind === 'heading') {
                const headingClass = HEADING_STYLE_BY_LEVEL[block.level];
                if (block.level === 1) {
                  return (
                    <h2
                      key={`h-${idx}`}
                      className={headingClass}
                      style={{ color: 'var(--text-ink)', textIndent: 0 }}
                    >
                      <MentionRichText text={block.text} />
                    </h2>
                  );
                }
                if (block.level === 2) {
                  return (
                    <h3
                      key={`h-${idx}`}
                      className={headingClass}
                      style={{ color: 'var(--text-ink)', textIndent: 0 }}
                    >
                      <MentionRichText text={block.text} />
                    </h3>
                  );
                }
                return (
                  <h4
                    key={`h-${idx}`}
                    className={headingClass}
                    style={{ color: 'var(--text-ink)', textIndent: 0 }}
                  >
                    <MentionRichText text={block.text} />
                  </h4>
                );
              }

              if (block.kind === 'blockquote') {
                return (
                  <blockquote
                    key={`bq-${idx}`}
                    className="my-5 pl-4 py-1 border-l-2 space-y-1.5"
                    style={{
                      borderColor: 'color-mix(in srgb, var(--accent-indigo) 42%, var(--border-strong))',
                      color: 'var(--text-muted)',
                      textIndent: 0,
                    }}
                  >
                    {block.lines.map((lineText, lineIdx) =>
                      lineText ? (
                        <p key={`bql-${lineIdx}`} className="m-0">
                          <MentionRichText text={lineText} />
                        </p>
                      ) : (
                        <div key={`bql-${lineIdx}`} className="h-2" />
                      )
                    )}
                  </blockquote>
                );
              }

              return (
                <p
                  key={`p-${idx}`}
                  className="m-0"
                  style={{
                    textIndent: layoutMode === 'indent' ? '2em' : '0',
                    marginBottom: layoutMode === 'indent' ? '0.45em' : '1.15em',
                  }}
                >
                  <MentionRichText text={block.text} />
                </p>
              );
            })}
          </div>
        )}
      </article>
    </div>
  );
};

ManuscriptReadingPreviewBase.displayName = 'ManuscriptReadingPreview';

export const ManuscriptReadingPreview = React.memo(ManuscriptReadingPreviewBase);
