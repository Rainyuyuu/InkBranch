import { splitFrontmatter } from './frontmatter';
import { loadVaultStorage, saveVaultStorage } from './storage';

export interface SensitiveWordEntry {
  term: string;
  replacement?: string;
}

export interface SensitiveWordHit {
  term: string;
  replacement?: string;
  start: number;
  end: number;
  paragraphIndex: number; // 1-based non-empty paragraph index
  snippet: string;
}

export interface UnmatchedQuoteIssue {
  paragraphIndex: number;
  quoteChar: string;
  reason: 'unclosed' | 'extra-closing' | 'odd-straight';
  start: number;
  end: number;
  snippet: string;
}

export interface PunctuationNormalizeResult {
  text: string;
  changeCount: number;
  details: { punctuation: number; quotes: number; ellipsis: number };
}

export interface StoredSensitiveWordBank {
  text: string;
  notePath: string;
}

const SENSITIVE_WORDS_STORAGE_KEY = 'inkbranch_sensitive_words_v1';

// CJK ideographs, extensions, and common fullwidth Chinese punctuation
const CJK_OR_CN_PUNCT_RE =
  /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\u3000-\u303F\uFF01-\uFF60]/;
const CJK_CHAR_RE = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;
const ASCII_DIGIT_RE = /[0-9]/;
const ASCII_WORD_RE = /[A-Za-z0-9]/;

// Protected spans that must not have punctuation rewritten:
// 1. fenced code blocks
// 2. inline code spans
// 3. Obsidian embeds / wikilinks
// 4. Markdown images / links
// 5. URLs and email addresses
const PROTECTED_SPAN_RE =
  /```[\s\S]*?```|`[^`\n]+`|!\[\[[^\]]*\]\]|\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)|\[[^\]]*\]\([^)]*\)|https?:\/\/[^\s)）>]+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

const PUNCT_MAP: Record<string, string> = {
  ',': '，',
  '?': '？',
  '!': '！',
  ';': '；',
  ':': '：',
};

function makeSnippet(text: string, start: number, end: number, pad = 12): string {
  const s = Math.max(0, start - pad);
  const e = Math.min(text.length, end + pad);
  const prefix = s > 0 ? '…' : '';
  const suffix = e < text.length ? '…' : '';
  return `${prefix}${text.slice(s, e).replace(/\s+/g, ' ').trim()}${suffix}`;
}

function getFrontmatterOffset(raw: string): number {
  const { frontmatter, body } = splitFrontmatter(raw);
  if (!frontmatter) return 0;
  return raw.length - body.length;
}

/**
 * 在保护 URL / 邮箱 / 代码 / Markdown 链接 / 数字小数 / 纯英文短语的前提下，
 * 规整中文语境中误敲的英文标点、省略号与直双引号。
 */
export function normalizeChinesePunctuation(text: string): PunctuationNormalizeResult {
  if (!text) {
    return {
      text: '',
      changeCount: 0,
      details: { punctuation: 0, quotes: 0, ellipsis: 0 },
    };
  }

  let punctuationCount = 0;
  let quotesCount = 0;
  let ellipsisCount = 0;

  // Preserve YAML frontmatter if present
  const fmOffset = getFrontmatterOffset(text);
  const fmPrefix = fmOffset > 0 ? text.slice(0, fmOffset) : '';
  const content = fmOffset > 0 ? text.slice(fmOffset) : text;

  const transformSegment = (segment: string): string => {
    if (!segment) return segment;

    // 1. Convert 3+ consecutive ASCII dots to Chinese ellipsis ……
    //    (skipping lines that look like ASCII horizontal rules already handled elsewhere)
    let working = segment.replace(/\.{3,}/g, () => {
      ellipsisCount++;
      return '……';
    });

    // 2. Convert ASCII parentheses wrapping CJK content to fullwidth （...）
    working = working.replace(/\(([^()\n]*)\)/g, (match, inner: string) => {
      if (CJK_CHAR_RE.test(inner)) {
        punctuationCount += 2;
        return `（${inner}）`;
      }
      return match;
    });

    // 3. Process character-by-character for punctuation & straight double quotes per paragraph
    const chars = Array.from(working);
    const out: string[] = new Array(chars.length);
    let quoteIsOpen = true;

    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      if (ch === '\n' || ch === '\r') {
        quoteIsOpen = true;
        out[i] = ch;
        continue;
      }

      if (ch === '"') {
        out[i] = quoteIsOpen ? '\u201C' : '\u201D';
        quoteIsOpen = !quoteIsOpen;
        quotesCount++;
        continue;
      }

      const prev = i > 0 ? chars[i - 1] : '';
      const next = i + 1 < chars.length ? chars[i + 1] : '';

      if (ch === '.') {
        // Avoid decimals (3.14) and English words/abbreviations (Mr. Smith, v1.2)
        const betweenDigits = ASCII_DIGIT_RE.test(prev) && ASCII_DIGIT_RE.test(next);
        const afterCjk = CJK_CHAR_RE.test(prev);
        if (!betweenDigits && afterCjk) {
          out[i] = '。';
          punctuationCount++;
          continue;
        }
        out[i] = ch;
        continue;
      }

      const mapped = PUNCT_MAP[ch];
      if (mapped) {
        // Avoid numbers like 1,000 or times like 12:30
        if ((ch === ',' || ch === ':') && ASCII_DIGIT_RE.test(prev) && ASCII_DIGIT_RE.test(next)) {
          out[i] = ch;
          continue;
        }
        const prevIsCjk = CJK_OR_CN_PUNCT_RE.test(prev);
        const nextIsCjk = CJK_OR_CN_PUNCT_RE.test(next);
        const prevIsAscii = ASCII_WORD_RE.test(prev);
        const nextIsAscii = ASCII_WORD_RE.test(next);

        if (prevIsCjk || nextIsCjk) {
          // Keep pure English phrase colon/comma only if sandwiched by ASCII on both sides (already excluded)
          out[i] = mapped;
          punctuationCount++;
          continue;
        }

        // Handle e.g. "OK!" or "Hello," immediately followed by space+CJK? Only if strictly next/prev CJK
        if (!prevIsAscii && !nextIsAscii) {
          out[i] = ch;
          continue;
        }
      }

      out[i] = ch;
    }

    return out.join('');
  };

  // Split around protected spans while keeping protected spans verbatim
  const parts: string[] = [];
  let cursor = 0;
  PROTECTED_SPAN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = PROTECTED_SPAN_RE.exec(content)) !== null) {
    if (m.index > cursor) {
      parts.push(transformSegment(content.slice(cursor, m.index)));
    }
    parts.push(m[0]);
    cursor = m.index + m[0].length;
  }
  if (cursor < content.length) {
    parts.push(transformSegment(content.slice(cursor)));
  }

  const nextBody = parts.join('');
  return {
    text: fmPrefix + nextBody,
    changeCount: punctuationCount + quotesCount + ellipsisCount,
    details: {
      punctuation: punctuationCount,
      quotes: quotesCount,
      ellipsis: ellipsisCount,
    },
  };
}

/**
 * 构建需跳过的受保护区间（代码块、行内代码、URL 等），避免引号检测误报。
 */
function buildProtectedMaskRanges(text: string): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = [];
  PROTECTED_SPAN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = PROTECTED_SPAN_RE.exec(text)) !== null) {
    ranges.push({ start: m.index, end: m.index + m[0].length });
  }
  return ranges;
}

function isInsideProtectedRange(
  index: number,
  ranges: readonly { start: number; end: number }[]
): boolean {
  for (const r of ranges) {
    if (index < r.start) break;
    if (index >= r.start && index < r.end) return true;
  }
  return false;
}

/**
 * 逐段检测未配对引号：中文弯引号 “”、直角引号 「」『』、以及单段奇数个直双引号 "。
 * 返回的 start/end 精确对应原始 body 偏移，可直接传给 selectRangeAndScroll。
 */
export function detectUnmatchedQuotes(body: string): UnmatchedQuoteIssue[] {
  if (!body) return [];

  const issues: UnmatchedQuoteIssue[] = [];
  const fmOffset = getFrontmatterOffset(body);
  const protectedRanges = buildProtectedMaskRanges(body);

  let lineStart = fmOffset;
  let paragraphIndex = 0;

  while (lineStart <= body.length) {
    const nextLf = body.indexOf('\n', lineStart);
    const lineEnd = nextLf === -1 ? body.length : nextLf;
    const line = body.slice(lineStart, lineEnd);

    if (line.trim().length > 0) {
      paragraphIndex++;

      const pairs: Array<{ open: string; close: string; stack: number[] }> = [
        { open: '\u201C', close: '\u201D', stack: [] },
        { open: '「', close: '」', stack: [] },
        { open: '『', close: '』', stack: [] },
      ];
      const straightOffsets: number[] = [];

      for (let i = 0; i < line.length; i++) {
        const absIdx = lineStart + i;
        if (isInsideProtectedRange(absIdx, protectedRanges)) continue;
        const ch = line[i];

        if (ch === '"') {
          straightOffsets.push(absIdx);
          continue;
        }

        for (const p of pairs) {
          if (ch === p.open) {
            p.stack.push(absIdx);
          } else if (ch === p.close) {
            if (p.stack.length > 0) {
              p.stack.pop();
            } else {
              issues.push({
                paragraphIndex,
                quoteChar: ch,
                reason: 'extra-closing',
                start: absIdx,
                end: absIdx + 1,
                snippet: makeSnippet(body, absIdx, absIdx + 1),
              });
            }
          }
        }
      }

      for (const p of pairs) {
        for (const openIdx of p.stack) {
          issues.push({
            paragraphIndex,
            quoteChar: p.open,
            reason: 'unclosed',
            start: openIdx,
            end: openIdx + 1,
            snippet: makeSnippet(body, openIdx, openIdx + 1),
          });
        }
      }

      if (straightOffsets.length % 2 === 1) {
        const lastIdx = straightOffsets[straightOffsets.length - 1];
        issues.push({
          paragraphIndex,
          quoteChar: '"',
          reason: 'odd-straight',
          start: lastIdx,
          end: lastIdx + 1,
          snippet: makeSnippet(body, lastIdx, lastIdx + 1),
        });
      }
    }

    if (nextLf === -1) break;
    lineStart = nextLf + 1;
  }

  issues.sort((a, b) => a.start - b.start);
  return issues;
}

/**
 * 解析敏感词表文本（支持 Markdown 笔记格式：自动忽略 YAML frontmatter、注释、# 标题、空行与列表符号）。
 * 每行格式：
 * - `原词`（仅告警）
 * - `原词 替换词` / `原词\t替换词` / `原词 => 替换词` / `原词 -> 替换词`
 */
export function parseSensitiveWordBank(rawText: string): SensitiveWordEntry[] {
  if (!rawText) return [];
  const { body } = splitFrontmatter(rawText);
  if (!body) return [];

  const cleaned = body
    .replace(/\r\n?/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/%%[\s\S]*?%%/g, '');

  const map = new Map<string, SensitiveWordEntry>();
  for (const rawLine of cleaned.split('\n')) {
    let line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('#')) continue;
    if (line.startsWith('//')) continue;

    // Strip optional Markdown bullet / numbered list prefix
    line = line.replace(/^(?:[-*+]|\d+[.)])\s+/, '').trim();
    if (!line) continue;

    let term = '';
    let replacement: string | undefined;

    const arrowMatch = line.match(/^(.+?)\s*(?:=>|->)\s*(.*)$/);
    if (arrowMatch) {
      term = arrowMatch[1].trim();
      const rep = arrowMatch[2].trim();
      replacement = rep.length > 0 ? rep : undefined;
    } else {
      const wsIdx = line.search(/[ \t]+/);
      if (wsIdx > 0) {
        term = line.slice(0, wsIdx).trim();
        const rep = line.slice(wsIdx).trim();
        replacement = rep.length > 0 ? rep : undefined;
      } else {
        term = line;
      }
    }

    if (!term) continue;
    map.set(term, replacement !== undefined ? { term, replacement } : { term });
  }

  return Array.from(map.values()).sort((a, b) => b.term.length - a.term.length);
}

/**
 * 构建 1-based 非空段落起始偏移表，用于快速把字符偏移映射为段落序号。
 */
function buildParagraphStarts(body: string, startOffset: number): number[] {
  const starts: number[] = [];
  let lineStart = startOffset;
  while (lineStart <= body.length) {
    const nextLf = body.indexOf('\n', lineStart);
    const lineEnd = nextLf === -1 ? body.length : nextLf;
    if (body.slice(lineStart, lineEnd).trim().length > 0) {
      starts.push(lineStart);
    }
    if (nextLf === -1) break;
    lineStart = nextLf + 1;
  }
  return starts;
}

function findParagraphIndex(offset: number, starts: readonly number[]): number {
  let lo = 0;
  let hi = starts.length - 1;
  let ans = 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= offset) {
      ans = mid + 1;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/**
 * 最长词优先、非重叠扫描敏感词命中位置。
 */
export function scanSensitiveWords(
  body: string,
  entries: readonly SensitiveWordEntry[]
): SensitiveWordHit[] {
  if (!body || entries.length === 0) return [];

  const sorted = [...entries]
    .filter((e) => e.term.length > 0)
    .sort((a, b) => b.term.length - a.term.length);
  if (sorted.length === 0) return [];

  const fmOffset = getFrontmatterOffset(body);
  const paraStarts = buildParagraphStarts(body, fmOffset);
  const hits: SensitiveWordHit[] = [];

  let cursor = fmOffset;
  const len = body.length;

  while (cursor < len) {
    let matched: SensitiveWordEntry | null = null;
    for (const entry of sorted) {
      if (body.startsWith(entry.term, cursor)) {
        matched = entry;
        break;
      }
    }
    if (matched) {
      const end = cursor + matched.term.length;
      hits.push({
        term: matched.term,
        replacement: matched.replacement,
        start: cursor,
        end,
        paragraphIndex: findParagraphIndex(cursor, paraStarts),
        snippet: makeSnippet(body, cursor, end),
      });
      cursor = end;
    } else {
      cursor++;
    }
  }

  return hits;
}

/**
 * 最长词优先、非重叠地仅对定义了 replacement 的敏感词执行纯切片脱敏替换（无 $&/$1 注入风险）。
 */
export function applySensitiveWordReplacements(
  text: string,
  entries: readonly SensitiveWordEntry[]
): { text: string; replacedCount: number } {
  if (!text || entries.length === 0) {
    return { text, replacedCount: 0 };
  }

  const replaceable = [...entries]
    .filter((e) => e.term.length > 0 && typeof e.replacement === 'string')
    .sort((a, b) => b.term.length - a.term.length);

  if (replaceable.length === 0) {
    return { text, replacedCount: 0 };
  }

  const out: string[] = [];
  let cursor = 0;
  let lastKeep = 0;
  let replacedCount = 0;
  const len = text.length;

  while (cursor < len) {
    let matched: SensitiveWordEntry | null = null;
    for (const entry of replaceable) {
      if (text.startsWith(entry.term, cursor)) {
        matched = entry;
        break;
      }
    }
    if (matched) {
      if (cursor > lastKeep) out.push(text.slice(lastKeep, cursor));
      out.push(matched.replacement ?? '');
      replacedCount++;
      cursor += matched.term.length;
      lastKeep = cursor;
    } else {
      cursor++;
    }
  }

  if (replacedCount === 0) {
    return { text, replacedCount: 0 };
  }

  if (lastKeep < len) out.push(text.slice(lastKeep));
  return { text: out.join(''), replacedCount };
}

export function loadSensitiveWordBank(): StoredSensitiveWordBank {
  try {
    const raw = loadVaultStorage(SENSITIVE_WORDS_STORAGE_KEY);
    if (!raw) return { text: '', notePath: '' };
    const parsed = JSON.parse(raw) as Partial<StoredSensitiveWordBank>;
    return {
      text: typeof parsed.text === 'string' ? parsed.text : '',
      notePath: typeof parsed.notePath === 'string' ? parsed.notePath : '',
    };
  } catch {
    return { text: '', notePath: '' };
  }
}

export function saveSensitiveWordBank(bank: StoredSensitiveWordBank): void {
  saveVaultStorage(
    SENSITIVE_WORDS_STORAGE_KEY,
    JSON.stringify({
      text: bank.text ?? '',
      notePath: bank.notePath ?? '',
    })
  );
}
