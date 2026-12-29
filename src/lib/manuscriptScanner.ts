import type { NovelData } from '../types/novel';

export interface ManuscriptEntityScanResult {
  characterIds: string[];
  worldIds: string[];
  characterHits: Record<string, number>;
  worldHits: Record<string, number>;
}

const ALIAS_SPLIT_RE = /[,，、/／]+/;

function countOccurrences(haystack: string, needle: string): number {
  const step = needle.length;
  if (step === 0 || haystack.length < step) return 0;
  let count = 0;
  let pos = 0;
  const limit = haystack.length - step;
  while (pos <= limit) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) break;
    count += 1;
    pos = idx + step;
  }
  return count;
}

/**
 * 纯 JS 高性能正文实体扫描（纯 indexOf，无巨型正则，万字章节 < 2ms）。
 * 用于写作版块右侧「防吃设定雷达」自动识别本章节正文中提及的角色与世界观设定词条。
 */
export function scanManuscriptEntities(
  body: string,
  data: NovelData
): ManuscriptEntityScanResult {
  const characterHits: Record<string, number> = {};
  const worldHits: Record<string, number> = {};

  if (!body) {
    return {
      characterIds: [],
      worldIds: [],
      characterHits,
      worldHits,
    };
  }

  const lowerBody = body.toLowerCase();
  const matchedCharacterIds: string[] = [];

  for (const ch of data.characters) {
    const terms = new Set<string>();
    const name = ch.name.trim();
    if (name.length > 0) {
      terms.add(name.toLowerCase());
    }
    if (ch.alias) {
      const parts = ch.alias.split(ALIAS_SPLIT_RE);
      for (const rawPart of parts) {
        const alias = rawPart.trim();
        if (alias.length >= 2) {
          terms.add(alias.toLowerCase());
        }
      }
    }

    let hits = 0;
    for (const term of terms) {
      hits += countOccurrences(lowerBody, term);
    }
    if (hits > 0) {
      characterHits[ch.id] = hits;
      matchedCharacterIds.push(ch.id);
    }
  }

  matchedCharacterIds.sort((a, b) => characterHits[b] - characterHits[a]);

  const matchedWorldIds: string[] = [];
  for (const entry of data.worldEntries) {
    const title = entry.title.trim();
    if (title.length < 2) continue;
    const hits = countOccurrences(lowerBody, title.toLowerCase());
    if (hits > 0) {
      worldHits[entry.id] = hits;
      matchedWorldIds.push(entry.id);
    }
  }

  matchedWorldIds.sort((a, b) => worldHits[b] - worldHits[a]);

  return {
    characterIds: matchedCharacterIds,
    worldIds: matchedWorldIds,
    characterHits,
    worldHits,
  };
}
