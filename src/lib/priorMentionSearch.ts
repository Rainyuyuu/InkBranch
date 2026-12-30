import { splitFrontmatter } from './frontmatter';

export interface PriorMentionSnippet {
  before: string;
  match: string;
  after: string;
}

export interface PriorMentionChapterResult {
  chapterId: string;
  chapterTitle: string;
  chapterOrder: number;
  isPrior: boolean;
  totalHits: number;
  snippets: PriorMentionSnippet[];
}

export interface PriorMentionSearchChapter {
  id: string;
  title: string;
  order: number;
  content: string;
}

const SENTENCE_BOUNDARY_RE = /[。！？!?\n]/;

/**
 * 从选区位置向前后扩展到最近的句界或换行符，提取完整语境句。
 */
export function extractContextSentence(
  fullText: string,
  start: number,
  end: number,
  maxLen = 160
): string {
  const len = fullText.length;
  if (len === 0) return '';
  const safeStart = Math.max(0, Math.min(len, start));
  const safeEnd = Math.max(safeStart, Math.min(len, end));

  let left = safeStart;
  while (left > 0 && !SENTENCE_BOUNDARY_RE.test(fullText[left - 1])) {
    left -= 1;
  }
  let right = safeEnd;
  while (right < len && !SENTENCE_BOUNDARY_RE.test(fullText[right])) {
    right += 1;
  }
  if (right < len && fullText[right] !== '\n') {
    right += 1;
  }

  const raw = fullText.slice(left, right).replace(/\s+/g, ' ').trim();
  if (!raw) return fullText.slice(safeStart, safeEnd).replace(/\s+/g, ' ').trim();
  if (raw.length <= maxLen) return raw;

  const selCenter = Math.floor((safeStart + safeEnd) / 2) - left;
  const half = Math.floor((maxLen - 2) / 2);
  let sliceStart = Math.max(0, selCenter - half);
  let sliceEnd = Math.min(raw.length, sliceStart + (maxLen - 2));
  if (sliceEnd - sliceStart < maxLen - 2) {
    sliceStart = Math.max(0, sliceEnd - (maxLen - 2));
  }
  const prefix = sliceStart > 0 ? '…' : '';
  const suffix = sliceEnd < raw.length ? '…' : '';
  return `${prefix}${raw.slice(sliceStart, sliceEnd).trim()}${suffix}`;
}

/**
 * 检索指定词条在其他章节（优先前文，按最近章节倒序）中的所有出现片段。
 * 自动剥离 YAML Frontmatter。
 */
export function searchPriorMentions(
  term: string,
  chapters: PriorMentionSearchChapter[],
  currentChapterOrder: number,
  maxSnippetsPerChapter = 3
): PriorMentionChapterResult[] {
  const trimmed = term.trim();
  if (!trimmed) return [];
  const needle = trimmed.toLowerCase();
  const needleLen = needle.length;
  const results: PriorMentionChapterResult[] = [];

  for (const ch of chapters) {
    const raw = ch.content ?? '';
    if (!raw) continue;
    const body = splitFrontmatter(raw).body;
    if (!body) continue;

    const lowerBody = body.toLowerCase();
    let idx = lowerBody.indexOf(needle);
    if (idx === -1) continue;

    const snippets: PriorMentionSnippet[] = [];
    let totalHits = 0;

    while (idx !== -1) {
      totalHits += 1;
      if (snippets.length < maxSnippetsPerChapter) {
        const beforeRaw = body.slice(Math.max(0, idx - 36), idx).replace(/\s+/g, ' ');
        const matchRaw = body.slice(idx, idx + needleLen);
        const afterRaw = body
          .slice(idx + needleLen, Math.min(body.length, idx + needleLen + 44))
          .replace(/\s+/g, ' ');

        snippets.push({
          before: idx > 36 ? `…${beforeRaw.trimStart()}` : beforeRaw.trimStart(),
          match: matchRaw,
          after:
            idx + needleLen + 44 < body.length
              ? `${afterRaw.trimEnd()}…`
              : afterRaw.trimEnd(),
        });
      }
      idx = lowerBody.indexOf(needle, idx + Math.max(1, needleLen));
    }

    if (totalHits > 0) {
      results.push({
        chapterId: ch.id,
        chapterTitle: ch.title,
        chapterOrder: ch.order,
        isPrior: ch.order < currentChapterOrder,
        totalHits,
        snippets,
      });
    }
  }

  results.sort((a, b) => {
    if (a.isPrior !== b.isPrior) return a.isPrior ? -1 : 1;
    if (a.isPrior) return b.chapterOrder - a.chapterOrder;
    return a.chapterOrder - b.chapterOrder;
  });

  return results;
}
