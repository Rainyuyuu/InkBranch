import {
  detectLinkPlatform,
  type InspirationItem,
  type InspirationKind,
} from '../../types/inspiration';

export type ScopeFilter = 'active' | 'general' | 'current-book' | 'archived' | 'all';
export type KindFilter = 'all' | InspirationKind;
export type MediaFilter = 'all' | 'images' | 'notes' | 'links';
export type ViewLayout = 'cards' | 'moodboard';

export interface MoodboardPhoto {
  url: string;
  item: InspirationItem;
  idx: number;
}

export interface VaultNoteCandidate {
  path: string;
  basename: string;
}

export interface PendingLinkDraft {
  url: string;
  title: string;
  note: string;
}

const EN_PLATFORM_MAP: Record<string, string> = {
  B站视频: 'Bilibili',
  抖音: 'Douyin',
  小红书: 'Xiaohongshu',
  微博: 'Weibo',
  知乎: 'Zhihu',
  维基百科: 'Wikipedia',
  百度百科: 'Baidu Baike',
  萌娘百科: 'Moegirl',
  豆瓣: 'Douban',
  花瓣: 'Huaban',
  网页链接: 'Web link',
};

export function formatLinkPlatform(url: string, isEn: boolean): string {
  const detected = detectLinkPlatform(url);
  if (!isEn) return detected;
  return EN_PLATFORM_MAP[detected] ?? detected;
}

export function formatShortDate(isoDate: string, isEn: boolean): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(isEn ? 'en-US' : 'zh-CN');
}
