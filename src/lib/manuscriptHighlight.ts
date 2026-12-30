import type { Character, WorldEntry } from '../types/novel';

export type EntityUnderlineSegment =
  | { kind: 'text'; text: string }
  | { kind: 'character' | 'world'; text: string; id: string; color: string };

interface EntityMeta {
  kind: 'character' | 'world';
  id: string;
  color: string;
}

export interface CompiledEntityUnderlineMatcher {
  regex: RegExp | null;
  byLabel: Map<string, EntityMeta>;
}

const ALIAS_SPLIT_RE = /[,，、/／]+/;
const MAX_HIGHLIGHT_TEXT_LENGTH = 50_000;

const matcherCache = new WeakMap<
  Character[],
  WeakMap<WorldEntry[], CompiledEntityUnderlineMatcher>
>();

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 编译正文词条波浪线匹配器（按 WeakMap 缓存，避免每次击键重编译正则）。
 * 规则：
 * - 仅匹配长度 >= 2 的词条，避免单字误伤正常正文
 * - 角色名与角色别名（逗号/顿号/斜杠分隔）均参与匹配，角色优先于同名设定
 * - 长词优先匹配（如“双面青铜怀表”优先于“怀表”）
 */
export function compileEntityUnderlineMatcher(
  characters: Character[],
  worldEntries: WorldEntry[]
): CompiledEntityUnderlineMatcher {
  let byWorld = matcherCache.get(characters);
  if (byWorld) {
    const cached = byWorld.get(worldEntries);
    if (cached) return cached;
  } else {
    byWorld = new WeakMap<WorldEntry[], CompiledEntityUnderlineMatcher>();
    matcherCache.set(characters, byWorld);
  }

  const byLabel = new Map<string, EntityMeta>();

  for (const ch of characters) {
    const meta: EntityMeta = {
      kind: 'character',
      id: ch.id,
      color: ch.color || '#2B4C7E',
    };
    const name = ch.name?.trim();
    if (name && name.length >= 2 && !byLabel.has(name)) {
      byLabel.set(name, meta);
    }
    if (ch.alias) {
      const aliases = ch.alias.split(ALIAS_SPLIT_RE);
      for (const raw of aliases) {
        const alias = raw.trim();
        if (alias.length >= 2 && !byLabel.has(alias)) {
          byLabel.set(alias, meta);
        }
      }
    }
  }

  for (const w of worldEntries) {
    const title = w.title?.trim();
    if (title && title.length >= 2 && !byLabel.has(title)) {
      byLabel.set(title, {
        kind: 'world',
        id: w.id,
        color: 'var(--accent-amber)',
      });
    }
  }

  const labels = Array.from(byLabel.keys()).sort((a, b) => b.length - a.length);
  const compiled: CompiledEntityUnderlineMatcher = {
    regex:
      labels.length > 0
        ? new RegExp(labels.map(escapeRegExp).join('|'), 'g')
        : null,
    byLabel,
  };

  byWorld.set(worldEntries, compiled);
  return compiled;
}

/**
 * 将正文切分为普通文本与已识别人物/设定词条片段（供透明背景波浪线层渲染）。
 * 超长文本（> 50k 字符）直接回退纯文本以保障输入流畅度。
 */
export function segmentManuscriptForUnderlines(
  text: string,
  matcher: CompiledEntityUnderlineMatcher | null
): EntityUnderlineSegment[] {
  if (!text) return [];
  if (!matcher || !matcher.regex || text.length > MAX_HIGHLIGHT_TEXT_LENGTH) {
    return [{ kind: 'text', text }];
  }

  const out: EntityUnderlineSegment[] = [];
  matcher.regex.lastIndex = 0;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = matcher.regex.exec(text)) !== null) {
    const matched = match[0];
    if (!matched) {
      matcher.regex.lastIndex += 1;
      continue;
    }
    if (match.index > lastIdx) {
      out.push({ kind: 'text', text: text.slice(lastIdx, match.index) });
    }
    const meta = matcher.byLabel.get(matched);
    if (meta) {
      out.push({
        kind: meta.kind,
        text: matched,
        id: meta.id,
        color: meta.color,
      });
    } else {
      out.push({ kind: 'text', text: matched });
    }
    lastIdx = match.index + matched.length;
  }

  if (lastIdx < text.length) {
    out.push({ kind: 'text', text: text.slice(lastIdx) });
  }

  return out;
}
