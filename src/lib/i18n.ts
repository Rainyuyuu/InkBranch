export type LanguagePref = 'auto' | 'zh' | 'en';
export type Locale = 'zh' | 'en';

/**
 * 探测宿主（Obsidian / 浏览器）当前界面语言：
 * - 不直接触碰 window.localStorage（符合 Obsidian 社区商店规范）
 * - 优先读取 document.documentElement.lang，其次 navigator.language
 */
export function detectHostLanguage(): string {
  if (typeof document !== 'undefined' && document.documentElement?.lang) {
    return document.documentElement.lang;
  }
  if (typeof navigator !== 'undefined' && navigator.language) {
    return navigator.language;
  }
  return 'zh-CN';
}

export function resolveLocale(pref: LanguagePref = 'auto', hostLang?: string): Locale {
  if (pref === 'zh') return 'zh';
  if (pref === 'en') return 'en';
  const raw = (hostLang ?? detectHostLanguage()).trim().toLowerCase();
  return raw.startsWith('zh') ? 'zh' : 'en';
}

export function createTranslator(locale: Locale) {
  return (zh: string, en: string): string => (locale === 'en' ? en : zh);
}
