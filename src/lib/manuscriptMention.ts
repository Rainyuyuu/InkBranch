import type { Character, WorldEntry } from '../types/novel';

export type ManuscriptMentionTriggerKind = '@' | '[[';

export interface ManuscriptMentionTrigger {
  kind: ManuscriptMentionTriggerKind;
  startOffset: number; // '@' 或 '[[' 的起始下标
  endOffset: number; // 当前光标 selectionStart
  query: string;
}

export interface ManuscriptMentionCandidate {
  kind: 'character' | 'world';
  id: string;
  label: string;
  subLabel: string;
  color: string;
  inChapter: boolean;
}

const BRACKET_TRIGGER_RE = /\[\[([^\]\[\r\n]{0,24})$/;
const AT_TRIGGER_RE = /@([^\s@\[\]\r\n]{0,24})$/;
const EMAIL_PREV_CHAR_RE = /^[A-Za-z0-9._-]$/;
const ALIAS_SPLIT_RE = /[,，、/／]+/;
const DEFAULT_CHARACTER_COLOR = '#2B4C7E';
const DEFAULT_WORLD_COLOR = 'var(--accent-indigo)';

/**
 * 检测光标当前行内是否处于 `[[` 或 `@` 快捷补全触发态。
 * - 仅在当前行内向前回溯（不跨 `\r` / `\n`）
 * - 优先匹配 `[[`
 * - `@` 支持中文正文无空格紧贴触发，仅通过纯切片判断前字符排除邮箱地址（零 lookbehind，兼容全平台 WebView）
 */
export function detectManuscriptMentionTrigger(
  text: string,
  caretOffset: number
): ManuscriptMentionTrigger | null {
  if (!text || caretOffset <= 0) return null;
  const end = Math.min(text.length, Math.floor(caretOffset));
  if (end <= 0) return null;

  const prevIdx = end - 1;
  const lastLf = text.lastIndexOf('\n', prevIdx);
  const lastCr = text.lastIndexOf('\r', prevIdx);
  const lineStart = Math.max(lastLf, lastCr) + 1;
  const lineBeforeCaret = text.slice(lineStart, end);

  if (!lineBeforeCaret) return null;

  const bracketMatch = lineBeforeCaret.match(BRACKET_TRIGGER_RE);
  if (bracketMatch) {
    return {
      kind: '[[',
      startOffset: end - bracketMatch[0].length,
      endOffset: end,
      query: bracketMatch[1],
    };
  }

  const atMatch = lineBeforeCaret.match(AT_TRIGGER_RE);
  if (atMatch) {
    const startOffset = end - atMatch[0].length;
    const prevChar = startOffset > 0 ? text.charAt(startOffset - 1) : '';
    if (!prevChar || !EMAIL_PREV_CHAR_RE.test(prevChar)) {
      return {
        kind: '@',
        startOffset,
        endOffset: end,
        query: atMatch[1],
      };
    }
  }

  return null;
}

interface RankedCandidate {
  candidate: ManuscriptMentionCandidate;
  tier: number;
  subRank: number;
  kindOrder: number;
  originalIndex: number;
}

function splitAliases(rawAlias: string): string[] {
  if (!rawAlias) return [];
  return rawAlias
    .split(ALIAS_SPLIT_RE)
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * 匹配并排序正文快捷补全候选（角色与世界观设定）。
 * 排序权重：
 * - 非空查询：完全匹配 > 名称前缀匹配 > 别名/子串匹配 > 角色定位/势力/分类/标签匹配；同匹配级别下本章出场/提及置顶。
 * - 空查询：优先展示本章出场/提及人物与设定，再补足全书人物与设定。
 */
export function rankManuscriptMentionCandidates(
  query: string,
  characters: readonly Character[],
  worldEntries: readonly WorldEntry[],
  priorityCharIds?: ReadonlySet<string>,
  priorityWorldIds?: ReadonlySet<string>,
  limit = 8
): ManuscriptMentionCandidate[] {
  if (limit <= 0) return [];

  const q = query.trim().toLowerCase();
  const ranked: RankedCandidate[] = [];
  let seq = 0;

  for (const ch of characters) {
    const label = ch.name.trim();
    if (!label) continue;

    const aliases = splitAliases(ch.alias);
    const inChapter = Boolean(priorityCharIds?.has(ch.id));
    const subLabel = [ch.alias.trim(), ch.role.trim(), ch.faction.trim()]
      .filter(Boolean)
      .join(' · ');

    const candidate: ManuscriptMentionCandidate = {
      kind: 'character',
      id: ch.id,
      label,
      subLabel,
      color: ch.color?.trim() || DEFAULT_CHARACTER_COLOR,
      inChapter,
    };

    if (!q) {
      ranked.push({
        candidate,
        tier: 0,
        subRank: 0,
        kindOrder: 0,
        originalIndex: seq++,
      });
      continue;
    }

    const labelLower = label.toLowerCase();
    let tier = -1;
    let subRank = 0;

    if (labelLower === q) {
      tier = 0;
    } else if (labelLower.startsWith(q)) {
      tier = 1;
    } else {
      let aliasExact = false;
      let aliasPrefix = false;
      let aliasIncludes = false;
      for (const alias of aliases) {
        const aliasLower = alias.toLowerCase();
        if (aliasLower === q) {
          aliasExact = true;
          break;
        }
        if (aliasLower.startsWith(q)) {
          aliasPrefix = true;
        } else if (aliasLower.includes(q)) {
          aliasIncludes = true;
        }
      }

      if (aliasExact || aliasPrefix || aliasIncludes || labelLower.includes(q)) {
        tier = 2;
        subRank = aliasExact
          ? 0
          : aliasPrefix
            ? 1
            : labelLower.includes(q)
              ? 2
              : 3;
      } else {
        const roleLower = ch.role.trim().toLowerCase();
        const factionLower = ch.faction.trim().toLowerCase();
        if (
          (roleLower && roleLower.includes(q)) ||
          (factionLower && factionLower.includes(q))
        ) {
          tier = 3;
        }
      }
    }

    if (tier >= 0) {
      ranked.push({
        candidate,
        tier,
        subRank,
        kindOrder: 0,
        originalIndex: seq++,
      });
    }
  }

  for (const w of worldEntries) {
    const label = w.title.trim();
    if (!label) continue;

    const inChapter = Boolean(priorityWorldIds?.has(w.id));
    const category = w.category?.trim() ?? '';
    const tags = Array.isArray(w.tags) ? w.tags : [];
    const subLabel =
      category ||
      tags
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 2)
        .join(' · ');

    const candidate: ManuscriptMentionCandidate = {
      kind: 'world',
      id: w.id,
      label,
      subLabel,
      color: DEFAULT_WORLD_COLOR,
      inChapter,
    };

    if (!q) {
      ranked.push({
        candidate,
        tier: 0,
        subRank: 0,
        kindOrder: 1,
        originalIndex: seq++,
      });
      continue;
    }

    const labelLower = label.toLowerCase();
    let tier = -1;
    let subRank = 0;

    if (labelLower === q) {
      tier = 0;
    } else if (labelLower.startsWith(q)) {
      tier = 1;
    } else if (labelLower.includes(q)) {
      tier = 2;
      subRank = 2;
    } else {
      const catLower = category.toLowerCase();
      const tagHit = tags.some((t) => t.trim().toLowerCase().includes(q));
      if ((catLower && catLower.includes(q)) || tagHit) {
        tier = 3;
      }
    }

    if (tier >= 0) {
      ranked.push({
        candidate,
        tier,
        subRank,
        kindOrder: 1,
        originalIndex: seq++,
      });
    }
  }

  ranked.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.candidate.inChapter !== b.candidate.inChapter) {
      return a.candidate.inChapter ? -1 : 1;
    }
    if (a.subRank !== b.subRank) return a.subRank - b.subRank;
    if (a.kindOrder !== b.kindOrder) return a.kindOrder - b.kindOrder;
    return a.originalIndex - b.originalIndex;
  });

  return ranked.slice(0, limit).map((r) => r.candidate);
}

/**
 * 将选中的候选项写回正文：
 * - `@` 触发：替换为纯文本 `candidate.label`（不污染网文投稿稿）
 * - `[[` 触发：替换为 `[[candidate.label]]`（若紧随 `]]` 则自动合并消费避免重复 `]]]]`）
 */
export function applyManuscriptMentionSelection(
  text: string,
  trigger: ManuscriptMentionTrigger,
  candidate: ManuscriptMentionCandidate
): { nextText: string; nextCaretOffset: number } {
  const start = Math.max(0, Math.min(text.length, trigger.startOffset));
  let end = Math.max(start, Math.min(text.length, trigger.endOffset));

  let inserted: string;
  if (trigger.kind === '[[') {
    inserted = `[[${candidate.label}]]`;
    if (text.slice(end, end + 2) === ']]') {
      end += 2;
    }
  } else {
    inserted = candidate.label;
  }

  const nextText = text.slice(0, start) + inserted + text.slice(end);
  const nextCaretOffset = start + inserted.length;

  return { nextText, nextCaretOffset };
}
