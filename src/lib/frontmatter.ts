import {
  analyzeManuscriptWords,
  countManuscriptWords,
  type ManuscriptWordStats,
} from './storyAnalytics';

/**
 * 匹配文件开头的标准 YAML Frontmatter 块（兼容 \r\n 与 \n），
 * 并可选吸收紧随其后的单个空行作为分隔，确保剥离后正文清爽且拼回时 100% 无损。
 */
const FRONTMATTER_RE = /^(---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$))(\r?\n)?/;

export function splitFrontmatter(raw: string): { frontmatter: string; body: string } {
  if (!raw) {
    return { frontmatter: '', body: '' };
  }
  const match = FRONTMATTER_RE.exec(raw);
  if (!match) {
    return { frontmatter: '', body: raw };
  }
  const fullPrefix = match[0];
  return {
    frontmatter: fullPrefix,
    body: raw.slice(fullPrefix.length),
  };
}

export function joinFrontmatter(frontmatter: string, body: string): string {
  if (!frontmatter) {
    return body;
  }
  if (!body) {
    return frontmatter;
  }
  if (frontmatter.endsWith('\n')) {
    return `${frontmatter}${body}`;
  }
  const eol = frontmatter.includes('\r\n') ? '\r\n' : '\n';
  if (body.startsWith('\r\n') || body.startsWith('\n')) {
    return `${frontmatter}${body}`;
  }
  return `${frontmatter}${eol}${body}`;
}

function escapeYamlDoubleQuoted(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
}

export function buildInitialChapterFrontmatter(params: {
  chapterId: string;
  bookTitle: string;
  branchName?: string;
}): string {
  const lines: string[] = [
    '---',
    `inkbranch_chapter: "${escapeYamlDoubleQuoted(params.chapterId)}"`,
    `book: "${escapeYamlDoubleQuoted(params.bookTitle)}"`,
  ];
  const branch = params.branchName?.trim();
  if (branch) {
    lines.push(`branch: "${escapeYamlDoubleQuoted(branch)}"`);
  }
  lines.push('---');
  return `${lines.join('\n')}\n\n`;
}

export function analyzeBodyWords(rawOrBody: string): ManuscriptWordStats {
  if (!rawOrBody) return analyzeManuscriptWords('');
  const { body } = splitFrontmatter(rawOrBody);
  return analyzeManuscriptWords(body);
}

export function countBodyWords(rawOrBody: string): number {
  if (!rawOrBody) return 0;
  const { body } = splitFrontmatter(rawOrBody);
  return countManuscriptWords(body);
}
