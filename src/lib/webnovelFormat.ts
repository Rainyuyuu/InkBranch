import { splitFrontmatter } from './frontmatter';
import { countManuscriptWords } from './storyAnalytics';
import {
  applySensitiveWordReplacements,
  normalizeChinesePunctuation,
  type SensitiveWordEntry,
} from './webnovelProofread';

export type WebNovelCopyStyle = 'indent-tight' | 'blank-line' | 'indent-blank';

export interface WebNovelFormatOptions {
  style: WebNovelCopyStyle;
  normalizeQuotes?: boolean;
  normalizePunctuation?: boolean;
  sensitiveEntries?: readonly SensitiveWordEntry[];
  replaceSensitiveWords?: boolean;
}

export interface WebNovelFormatResult {
  text: string;
  wordCount: number;
  paragraphCount: number;
  punctuationChanges?: number;
  sensitiveReplacedCount?: number;
}

export interface TextMatchRange {
  start: number;
  end: number;
}

const ZERO_WIDTH_CONTROL_RE = /[\u200B-\u200D\u2060\uFEFF\u00AD]/g;
const FULLWIDTH_INDENT = '\u3000\u3000';

/**
 * 将单段内的英文直双引号按交替配对规范为中文弯引号，并将连续 3 个以上英文句点规范为中文省略号。
 */
function normalizeParagraphTypography(paragraph: string): string {
  let isOpening = true;
  const quoted = paragraph.replace(/"/g, () => {
    const quote = isOpening ? '\u201C' : '\u201D';
    isOpening = !isOpening;
    return quote;
  });
  return quoted.replace(/\.{3,}/g, '\u2026\u2026');
}

/**
 * 将 Markdown / Obsidian 章节草稿清洗并重排为可直接粘贴至起点、番茄、晋江等网文后台的纯文本。
 */
export function formatForWebNovelCopy(
  rawOrBody: string,
  options: WebNovelFormatOptions
): WebNovelFormatResult {
  if (!rawOrBody) {
    return { text: '', wordCount: 0, paragraphCount: 0 };
  }

  // 1. 剥离 YAML frontmatter
  const { body } = splitFrontmatter(rawOrBody);
  if (!body) {
    return { text: '', wordCount: 0, paragraphCount: 0 };
  }

  let s = body.replace(/\r\n?/g, '\n');
  s = s.replace(ZERO_WIDTH_CONTROL_RE, '');

  // 2. 移除 HTML 注释、Obsidian 私有注释、代码块围栏行、Obsidian 嵌入与 Markdown 图片
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/%%[\s\S]*?%%/g, '');
  s = s.replace(/^[ \t]*(?:`{3,}|~{3,})[^\n]*$/gm, '');
  s = s.replace(/!\[\[[^\]]*\]\]/g, '');
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, '');

  // 3. 还原 Obsidian 双链与 Markdown 链接为可读文字
  s = s.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2');
  s = s.replace(/\[\[([^\]]+)\]\]/g, '$1');
  s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');

  // 4. 去除独占一行的 ASCII 分割线（--- / *** / ___），绝不影响中文破折号 ——
  s = s.replace(
    /^[ \t]*(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/gm,
    ''
  );

  // 5. 去除行首引用、任务复选框、列表前缀与 # 标题前缀
  s = s.replace(/^[ \t]*(?:>[ \t]?)+/gm, '');
  s = s.replace(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+\[[ xX]\](?:[ \t]+|$)/gm, '');
  s = s.replace(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/gm, '');
  s = s.replace(/^[ \t]*#{1,6}(?:[ \t]+|$)/gm, '');

  // 6. 剥离行内成对格式标记并移除零宽字符
  s = s.replace(/``([^`\n]+)``/g, '$1');
  s = s.replace(/`([^`\n]+)`/g, '$1');
  s = s.replace(/\*\*\*([^\n]+?)\*\*\*/g, '$1');
  s = s.replace(/\*\*([^\n]+?)\*\*/g, '$1');
  s = s.replace(/___([^\n]+?)___/g, '$1');
  s = s.replace(/__([^\n]+?)__/g, '$1');
  s = s.replace(/~~([^\n]+?)~~/g, '$1');
  s = s.replace(/==([^\n]+?)==/g, '$1');
  s = s.replace(/\*([^\s*\n](?:[^\n]*?[^\s*\n])?)\*/g, '$1');
  s = s.replace(ZERO_WIDTH_CONTROL_RE, '');

  // 7. 按行拆分段落，清理首尾半角空白与全角空格，过滤空段
  let paragraphs = s
    .split('\n')
    .map((line) => line.replace(/^[ \t\u3000]+|[ \t\u3000]+$/g, ''))
    .filter((line) => line.length > 0);

  // 8. 可选规整中英文标点 / 引号 / 省略号
  let punctuationChanges = 0;
  if (options.normalizePunctuation) {
    paragraphs = paragraphs.map((p) => {
      const res = normalizeChinesePunctuation(p);
      punctuationChanges += res.changeCount;
      return res.text;
    });
  } else if (options.normalizeQuotes) {
    paragraphs = paragraphs.map(normalizeParagraphTypography);
  }

  // 8.5 可选按敏感词替换表执行脱敏替换
  let sensitiveReplacedCount = 0;
  if (options.replaceSensitiveWords && options.sensitiveEntries && options.sensitiveEntries.length > 0) {
    paragraphs = paragraphs.map((p) => {
      const res = applySensitiveWordReplacements(p, options.sensitiveEntries ?? []);
      sensitiveReplacedCount += res.replacedCount;
      return res.text;
    });
  }

  // 9. 按目标版式拼装段落
  let text: string;
  switch (options.style) {
    case 'indent-tight':
      text = paragraphs.map((p) => `${FULLWIDTH_INDENT}${p}`).join('\n');
      break;
    case 'blank-line':
      text = paragraphs.join('\n\n');
      break;
    case 'indent-blank':
      text = paragraphs.map((p) => `${FULLWIDTH_INDENT}${p}`).join('\n\n');
      break;
  }

  // 10. 返回排版结果与精确网文字数、段落数（仅在启用对应选项时附带额外计数，保持旧返回结构 100% 兼容）
  const result: WebNovelFormatResult = {
    text,
    wordCount: countManuscriptWords(text),
    paragraphCount: paragraphs.length,
  };
  if (options.normalizePunctuation) {
    result.punctuationChanges = punctuationChanges;
  }
  if (options.replaceSensitiveWords) {
    result.sensitiveReplacedCount = sensitiveReplacedCount;
  }
  return result;
}

/**
 * 纯 indexOf 非重叠顺序查找所有匹配区间（零正则、无注入风险）。
 */
export function findAllMatches(
  text: string,
  query: string,
  caseSensitive = false
): TextMatchRange[] {
  if (!text || !query) return [];

  const haystack = caseSensitive ? text : text.toLowerCase();
  const needle = caseSensitive ? query : query.toLowerCase();
  const step = needle.length;
  if (step === 0) return [];

  const matches: TextMatchRange[] = [];
  let fromIndex = 0;

  while (fromIndex <= haystack.length - step) {
    const idx = haystack.indexOf(needle, fromIndex);
    if (idx === -1) break;
    const end = idx + step;
    matches.push({ start: idx, end });
    fromIndex = end;
  }

  return matches;
}

/**
 * 按非重叠匹配顺序一次性替换全部命中项，避免 String.replace 中 `$&` / `$1` 等特殊替身符误触发。
 */
export function replaceAllMatches(
  text: string,
  query: string,
  replacement: string,
  caseSensitive = false
): { nextText: string; count: number } {
  if (!text || !query) {
    return { nextText: text, count: 0 };
  }

  const matches = findAllMatches(text, query, caseSensitive);
  if (matches.length === 0) {
    return { nextText: text, count: 0 };
  }

  const parts: string[] = [];
  let cursor = 0;

  for (const match of matches) {
    parts.push(text.slice(cursor, match.start), replacement);
    cursor = match.end;
  }
  parts.push(text.slice(cursor));

  return {
    nextText: parts.join(''),
    count: matches.length,
  };
}
