import { isExternalImageUrl } from '../types/inspiration';

export type DroppedPayloadItem =
  | { kind: 'vault-note'; path: string; title: string }
  | { kind: 'vault-image'; path: string; title: string }
  | { kind: 'ext-image'; url: string; title: string }
  | { kind: 'web-link'; url: string; title: string };

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|svg|avif)(?:[?#].*)?$/i;

function normalizeSlash(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').trim();
}

function baseNameNoExt(p: string): string {
  const seg = normalizeSlash(p).split('/').pop() || p;
  return seg.replace(/\.[a-zA-Z0-9]+$/, '') || seg;
}

/**
 * 解析从 Obsidian 文件树、笔记正文或浏览器拖入素材库的文本负载：
 * - `obsidian://open?vault=...&file=...` -> 识别为库内 `.md` 笔记或库内图片
 * - `![[path/img.png]]` -> 识别为库内图片
 * - `[[path/note|别名]]` -> 识别为库内笔记
 * - `https://...` -> 识别为外链图片直链或普通网页/视频链接
 */
export function parseObsidianDropPayload(rawText: string): DroppedPayloadItem[] {
  if (!rawText || !rawText.trim()) return [];
  const results: DroppedPayloadItem[] = [];
  const seen = new Set<string>();

  const pushUnique = (key: string, item: DroppedPayloadItem) => {
    if (seen.has(key)) return;
    seen.add(key);
    results.push(item);
  };

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    // 1. Obsidian URI (dragged from Obsidian File Explorer)
    if (/^obsidian:\/\/open\?/i.test(line)) {
      try {
        const parsed = new URL(line);
        const fileParam = parsed.searchParams.get('file');
        if (fileParam) {
          const decoded = normalizeSlash(decodeURIComponent(fileParam));
          if (decoded) {
            if (IMAGE_EXT_RE.test(decoded)) {
              pushUnique(`vimg:${decoded}`, {
                kind: 'vault-image',
                path: decoded,
                title: baseNameNoExt(decoded),
              });
            } else {
              const mdPath = decoded.toLowerCase().endsWith('.md') ? decoded : `${decoded}.md`;
              pushUnique(`vnote:${mdPath}`, {
                kind: 'vault-note',
                path: mdPath,
                title: baseNameNoExt(mdPath),
              });
            }
          }
        }
      } catch {
        // Ignore malformed URI
      }
      continue;
    }

    // 2. Wikilinks ![[...]] or [[...]]
    const wikiMatches = Array.from(line.matchAll(/(!)?\[\[([^\]]+)\]\]/g));
    if (wikiMatches.length > 0) {
      for (const m of wikiMatches) {
        const isEmbed = Boolean(m[1]);
        const inner = m[2].trim();
        const [rawTarget, alias] = inner.split('|').map((s) => s.trim());
        const target = normalizeSlash(rawTarget.split('#')[0] || '');
        if (!target) continue;
        if (isEmbed || IMAGE_EXT_RE.test(target)) {
          if (IMAGE_EXT_RE.test(target)) {
            pushUnique(`vimg:${target}`, {
              kind: 'vault-image',
              path: target,
              title: alias || baseNameNoExt(target),
            });
            continue;
          }
        }
        const mdPath = target.toLowerCase().endsWith('.md') ? target : `${target}.md`;
        pushUnique(`vnote:${mdPath}`, {
          kind: 'vault-note',
          path: mdPath,
          title: alias || baseNameNoExt(mdPath),
        });
      }
      continue;
    }

    // 3. Direct HTTP(S) URL
    if (isExternalImageUrl(line)) {
      try {
        const u = new URL(line);
        if (IMAGE_EXT_RE.test(u.pathname)) {
          pushUnique(`eimg:${line}`, {
            kind: 'ext-image',
            url: line,
            title: baseNameNoExt(u.pathname) || u.hostname,
          });
        } else {
          pushUnique(`link:${line}`, {
            kind: 'web-link',
            url: line,
            title: u.hostname.replace(/^www\./, ''),
          });
        }
      } catch {
        // Ignore malformed URL
      }
    }
  }

  return results;
}
