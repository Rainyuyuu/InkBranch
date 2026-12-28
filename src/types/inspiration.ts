export type InspirationKind = 'inspiration' | 'material';

export interface InspirationLink {
  id: string;
  url: string;
  title: string;
  note?: string;
}

export interface VaultNoteRef {
  id: string;
  path: string;
  title: string;
  note?: string;
}

export interface InspirationAdoption {
  id: string;
  projectName: string;
  projectPath?: string | null;
  targetKind: 'scene' | 'scene-append' | 'character' | 'world' | 'foreshadowing';
  targetId?: string;
  targetTitle: string;
  adoptedAt: string;
}

export interface InspirationItem {
  id: string;
  kind?: InspirationKind; // 默认为 'inspiration'（闪念/灵感碎片），可选 'material'（资料/考据/图集/库内笔记素材）
  title: string;
  content: string;
  tags: string[];
  images: string[]; // 'media/...' in vault mode or data URL in preview mode
  links: InspirationLink[];
  vaultNotes?: VaultNoteRef[]; // 关联的 Obsidian Vault 内 Markdown 资料笔记
  bookScope: string; // 空字符串表示「全作品通用」，也可填书名方便筛选
  pinned: boolean;
  archived: boolean;
  adoptions: InspirationAdoption[];
  createdAt: string;
  updatedAt: string;
}

export interface InspirationPayload {
  storageDir: string | null;
  materialsDir?: string | null;
  items: InspirationItem[];
}

export interface OrphanMediaEntry {
  path: string;
  name: string;
  folder: 'materials' | 'inspirations';
}

export function isExternalImageUrl(ref?: string): boolean {
  if (!ref) return false;
  return /^https?:\/\//i.test(ref.trim());
}

export function getInspirationKind(item: Pick<InspirationItem, 'kind'>): InspirationKind {
  return item.kind === 'material' ? 'material' : 'inspiration';
}

export function detectLinkPlatform(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes('bilibili.com') || host.includes('b23.tv')) return 'B站视频';
    if (host.includes('douyin.com')) return '抖音';
    if (host.includes('youtube.com') || host.includes('youtu.be')) return 'YouTube';
    if (host.includes('xiaohongshu.com') || host.includes('xhslink.com')) return '小红书';
    if (host.includes('weibo.com')) return '微博';
    if (host.includes('zhihu.com')) return '知乎';
    if (host.includes('wikipedia.org')) return '维基百科';
    if (host.includes('baike.baidu.com')) return '百度百科';
    if (host.includes('moegirl.org')) return '萌娘百科';
    if (host.includes('douban.com')) return '豆瓣';
    if (host.includes('pinterest.')) return 'Pinterest';
    if (host.includes('huaban.com')) return '花瓣';
    if (host.includes('pixiv.net')) return 'Pixiv';
    if (host.includes('artstation.com')) return 'ArtStation';
    return host.replace(/^www\./, '');
  } catch {
    return '网页链接';
  }
}

export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}
