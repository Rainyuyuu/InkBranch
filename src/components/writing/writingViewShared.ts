import type { ManuscriptEntityScanResult } from '../../lib/manuscriptScanner';
import type { PriorMentionChapterResult } from '../../lib/priorMentionSearch';
import type { ManuscriptWordStats } from '../../lib/storyAnalytics';
import {
  joinVaultPath,
  normalizeVaultPath,
  sanitizeFolderSegment,
} from '../../lib/vaultMiniGit';
import type { WebNovelCopyStyle } from '../../lib/webnovelFormat';
import type { RepoSnapshot } from '../../types/novel';

export type SaveIndicatorState = 'saved' | 'saving' | 'unsaved' | 'conflict' | 'error';

export interface ConflictInfo {
  diskContent: string;
  diskMtime: number;
}

export interface LoadedDocState {
  chapterId: string;
  projectKey: string;
  bookTitle: string;
  path: string;
  gitRepoDir: string;
  linkedNotePathBound: boolean;
  frontmatter: string;
  body: string;
  syncedFullContent: string;
  syncedMtime: number;
  fileExistsOnDisk: boolean;
  dirty: boolean;
  conflict: ConflictInfo | null;
  deletedExternally: boolean;
}

export interface FlushOptions {
  forceOverwrite?: boolean;
  explicitManual?: boolean;
  snapshotOverride?: LoadedDocState;
}

export interface StateCaptureDraft {
  targetKind: 'world' | 'character';
  entityId: string;
  category: string;
  detail: string;
  sceneId: string;
}

export interface PrevChapterTail {
  chapterId: string;
  chapterTitle: string;
  tailText: string;
  hook?: string;
}

export interface PriorSearchState {
  query: string;
  loading: boolean;
  results: PriorMentionChapterResult[];
}

export interface WebNovelCopyStyleOption {
  value: WebNovelCopyStyle;
  shortZh: string;
  shortEn: string;
  labelZh: string;
  labelEn: string;
  descZh: string;
  descEn: string;
}

export const DEBOUNCE_SAVE_MS = 1000;
export const MAX_DIRTY_WAIT_MS = 5000;
export const WORD_STATS_THROTTLE_MS = 120;
export const ENTITY_SCAN_DEBOUNCE_MS = 300;
export const TODAY_PROGRESS_SAVE_DEBOUNCE_MS = 1500;
export const SPEED_TICK_INTERVAL_MS = 5000;
export const DEFAULT_CHAPTER_TARGET_WORDS = 3000;
export const STAT_PRIORITY_NEIGHBORS = 20;
export const STAT_BATCH_SIZE = 30;
export const DROPDOWN_CHAPTER_PAGE_SIZE = 80;

export const EMPTY_WORD_STATS: ManuscriptWordStats = {
  total: 0,
  withoutPunctuation: 0,
  cjk: 0,
  punctuation: 0,
  englishWords: 0,
  numberGroups: 0,
  nonWhitespaceChars: 0,
};

export const EMPTY_SCAN_RESULT: ManuscriptEntityScanResult = {
  characterIds: [],
  worldIds: [],
  characterHits: {},
  worldHits: {},
};

export const WEB_NOVEL_COPY_STYLE_OPTIONS: readonly WebNovelCopyStyleOption[] = [
  {
    value: 'indent-tight',
    shortZh: '段首空两格',
    shortEn: 'First-line indent',
    labelZh: '段首空两格（起点/番茄）',
    labelEn: 'First-line indent (Qidian/Fanqie)',
    descZh: '段首全角空两格，段间紧凑无空行',
    descEn: 'Two fullwidth spaces per paragraph, tight spacing',
  },
  {
    value: 'blank-line',
    shortZh: '段间空一行',
    shortEn: 'Blank line',
    labelZh: '段间空一行',
    labelEn: 'Blank line between paragraphs',
    descZh: '无首行缩进，段与段之间留一空行',
    descEn: 'No indent, one blank line between paragraphs',
  },
  {
    value: 'indent-blank',
    shortZh: '空两格+空行',
    shortEn: 'Indent + blank line',
    labelZh: '空两格+空行',
    labelEn: 'Indent + blank line',
    descZh: '段首全角空两格，且段间留一空行',
    descEn: 'Fullwidth indent plus one blank line',
  },
];

export async function writeTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy fallback
    }
  }
  if (typeof document !== 'undefined') {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.className = 'fixed -left-[9999px] -top-[9999px] opacity-0 pointer-events-none';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      document.body.removeChild(ta);
    }
  }
  return false;
}

export function computeDropdownChapterWindow(
  total: number,
  activeIdx: number,
  pageSize: number
): { start: number; end: number } {
  if (total <= pageSize) return { start: 0, end: total };
  const safeIdx = activeIdx >= 0 && activeIdx < total ? activeIdx : 0;
  if (safeIdx < pageSize) {
    return { start: 0, end: pageSize };
  }
  const half = Math.floor(pageSize / 2);
  let start = Math.max(0, safeIdx - half);
  let end = Math.min(total, start + pageSize);
  if (end - start < pageSize) {
    start = Math.max(0, end - pageSize);
  }
  return { start, end };
}

export function formatConflictStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

export function splitPathStem(normPath: string): { stem: string; ext: string } {
  const dotIdx = normPath.lastIndexOf('.');
  const slashIdx = normPath.lastIndexOf('/');
  if (dotIdx > slashIdx) {
    return { stem: normPath.slice(0, dotIdx), ext: normPath.slice(dotIdx) };
  }
  return { stem: normPath, ext: '.md' };
}

export function buildRenamedChapterPath(oldPath: string, newTitle: string): string {
  const normOld = normalizeVaultPath(oldPath);
  const slashIdx = normOld.lastIndexOf('/');
  const parentDir = slashIdx >= 0 ? normOld.slice(0, slashIdx) : '';
  const fileName = slashIdx >= 0 ? normOld.slice(slashIdx + 1) : normOld;
  const { stem, ext } = splitPathStem(fileName);
  const branchSuffixMatch = stem.match(/( \[[^[\]]+\])(?: \(\d+\))?$/);
  const branchTag = branchSuffixMatch ? branchSuffixMatch[1] : '';
  const safeTitle = sanitizeFolderSegment(newTitle.trim() || '未命名章节');
  const nextFileName = `${safeTitle}${branchTag}${ext || '.md'}`;
  return parentDir
    ? joinVaultPath(parentDir, nextFileName)
    : normalizeVaultPath(nextFileName);
}

export function makeProjectKey(repo: RepoSnapshot | null): string {
  if (!repo) return '';
  return `${repo.projectPath ?? '__virtual__'}::${repo.currentBranch}`;
}

export function getBookTitle(repo: RepoSnapshot | null): string {
  if (!repo) return '未命名作品';
  return repo.data.meta.title?.trim() || repo.projectName?.trim() || '未命名作品';
}
