export interface InspirationLink {
  id: string;
  url: string;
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
  title: string;
  content: string;
  tags: string[];
  images: string[]; // 'media/...' in desktop mode or data URL in browser mode
  links: InspirationLink[];
  bookScope: string; // 空字符串表示「通用灵感」，也可填书名方便筛选
  pinned: boolean;
  archived: boolean;
  adoptions: InspirationAdoption[];
  createdAt: string;
  updatedAt: string;
}

export interface InspirationPayload {
  storageDir: string | null;
  items: InspirationItem[];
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
    if (host.includes('pinterest.')) return 'Pinterest';
    if (host.includes('huaban.com')) return '花瓣';
    if (host.includes('pixiv.net')) return 'Pixiv';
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
