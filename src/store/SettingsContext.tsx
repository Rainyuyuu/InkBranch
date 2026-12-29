import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getObsidianHost } from '../lib/hostBridge';
import {
  createTranslator,
  resolveLocale,
  type LanguagePref,
  type Locale,
} from '../lib/i18n';
import { loadVaultStorage, saveVaultStorage } from '../lib/storage';
import type { SceneSubView, ViewMode } from '../types/novel';

export type ThemePreset = 'obsidian-native' | 'paper' | 'modern-light' | 'study-dark' | 'obsidian-dark';
export type FontStyle = 'editorial' | 'sans' | 'mono';
export type RadiusStyle = 'sharp' | 'normal' | 'round';
export type TimelineDensity = 'line' | 'compact' | 'full';

export interface AppSettings {
  language: LanguagePref;
  themePreset: ThemePreset;
  accentColor: string;
  fontStyle: FontStyle;
  fontSize: number; // 12..20px
  editorFontSize: number; // 13..24px
  editorLineHeight: number; // 1.5..2.2
  radiusStyle: RadiusStyle;
  showCanvasGrid: boolean;
  defaultTimelineDensity: TimelineDensity;
  defaultStartView: 'last' | ViewMode;
  defaultSceneSubView: SceneSubView;
  autoSaveDelayMs: number;
  confirmBeforeDiscard: boolean;
  sidebarCollapsed: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'auto',
  themePreset: 'modern-light',
  accentColor: '#2B4C7E',
  fontStyle: 'editorial',
  fontSize: 14,
  editorFontSize: 16,
  editorLineHeight: 1.85,
  radiusStyle: 'normal',
  showCanvasGrid: true,
  defaultTimelineDensity: 'compact',
  defaultStartView: 'scenes',
  defaultSceneSubView: 'timeline',
  autoSaveDelayMs: 200,
  confirmBeforeDiscard: true,
  sidebarCollapsed: false,
};

export const THEME_PRESETS: {
  id: ThemePreset;
  name: string;
  desc: string;
  isDark: boolean;
  obsidianOnly?: boolean;
  swatches: [string, string, string];
}[] = [
  {
    id: 'obsidian-native',
    name: '跟随 Obsidian 主题（推荐）',
    desc: '原生继承 Obsidian / Maple 配色、圆角与字体，自动跟随明暗模式',
    isDark: false,
    obsidianOnly: true,
    swatches: ['#F6F6F6', '#FFFFFF', '#7C3AED'],
  },
  {
    id: 'modern-light',
    name: '现代极简',
    desc: '清爽中性白灰，高对比度现代工作台',
    isDark: false,
    swatches: ['#F8F9FB', '#FFFFFF', '#2B4C7E'],
  },
  {
    id: 'paper',
    name: '宣纸手稿',
    desc: '温润米白纸感，沉浸式编辑部手稿风',
    isDark: false,
    swatches: ['#F6F1E7', '#FFFDF9', '#B84333'],
  },
  {
    id: 'obsidian-dark',
    name: '午夜曜石',
    desc: '深邃冷灰暗夜模式，聚焦长篇构思',
    isDark: true,
    swatches: ['#111318', '#1A1D24', '#6B96E8'],
  },
  {
    id: 'study-dark',
    name: '夜灯书房',
    desc: '暖炭黑与柔金光感，夜间护眼阅读',
    isDark: true,
    swatches: ['#161411', '#211E1A', '#739CD8'],
  },
];

export const ACCENT_SWATCHES = [
  { name: '靛青', color: '#2B4C7E' },
  { name: '钴蓝', color: '#2563EB' },
  { name: '松石', color: '#0F766E' },
  { name: '紫罗兰', color: '#6D28D9' },
  { name: '朱砂', color: '#B84333' },
  { name: '琥珀', color: '#B45309' },
];

const SETTINGS_KEY = 'inkbranch_settings_v1';

const OBS_NATIVE_INIT_KEY = 'inkbranch_obs_native_v1';

function loadSettings(): AppSettings {
  const isObs = Boolean(getObsidianHost());
  const obsDefault: AppSettings = isObs
    ? { ...DEFAULT_SETTINGS, themePreset: 'obsidian-native' }
    : DEFAULT_SETTINGS;
  try {
    const raw = loadVaultStorage(SETTINGS_KEY);
    if (!raw) {
      if (isObs) saveVaultStorage(OBS_NATIVE_INIT_KEY, '1');
      return obsDefault;
    }
    const parsed = JSON.parse(raw) as Partial<AppSettings> & { defaultStartView?: string };
    let startView: string | undefined = parsed.defaultStartView;
    let sceneSubView = parsed.defaultSceneSubView ?? DEFAULT_SETTINGS.defaultSceneSubView;
    if (startView === 'timeline') {
      startView = 'scenes';
      sceneSubView = 'timeline';
    } else if (startView === 'canvas') {
      startView = 'scenes';
      sceneSubView = 'canvas';
    }

    // 首次升级到 Obsidian 原生外观模式时，自动切至 obsidian-native 融入当前主题
    let preset: ThemePreset =
      parsed.themePreset && (isObs || parsed.themePreset !== 'obsidian-native')
        ? parsed.themePreset
        : obsDefault.themePreset;
    if (isObs && loadVaultStorage(OBS_NATIVE_INIT_KEY) !== '1') {
      preset = 'obsidian-native';
      saveVaultStorage(OBS_NATIVE_INIT_KEY, '1');
    }

    return {
      ...obsDefault,
      ...parsed,
      themePreset: preset,
      defaultStartView: (startView as AppSettings['defaultStartView']) ?? DEFAULT_SETTINGS.defaultStartView,
      defaultSceneSubView: sceneSubView,
    };
  } catch {
    return obsDefault;
  }
}

export type SettingsTab = 'appearance' | 'novel' | 'editor' | 'data' | 'shortcuts';

interface SettingsContextValue {
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => void;
  resetSettings: () => void;
  settingsOpen: boolean;
  setSettingsOpen: (v: boolean) => void;
  settingsTab: SettingsTab;
  setSettingsTab: (tab: SettingsTab) => void;
  openSettingsAtTab: (tab: SettingsTab) => void;
  cycleLightDark: () => void;
  toggleSidebar: () => void;
  isDark: boolean;
  locale: Locale;
  isEn: boolean;
  tr: (zh: string, en: string) => string;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('appearance');

  const openSettingsAtTab = useCallback((tab: SettingsTab) => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  }, []);

  const [obsDarkNow, setObsDarkNow] = useState<boolean>(() => {
    const obsHost = getObsidianHost();
    return obsHost ? obsHost.isObsidianDark() : false;
  });

  const isDark =
    settings.themePreset === 'obsidian-native'
      ? obsDarkNow
      : settings.themePreset === 'study-dark' || settings.themePreset === 'obsidian-dark';

  const locale = useMemo(() => resolveLocale(settings.language), [settings.language]);
  const tr = useMemo(() => createTranslator(locale), [locale]);
  const isEn = locale === 'en';

  // 在 Obsidian 宿主中：绝不污染全局 html 样式，实时监听 Obsidian 主题明暗变化
  useEffect(() => {
    const obsHost = getObsidianHost();
    if (!obsHost) return;
    const syncObsTheme = () => {
      const obsDark = obsHost.isObsidianDark();
      setObsDarkNow(obsDark);
      if (!obsHost.shouldFollowObsidianTheme()) return;
      setSettings((prev) => {
        if (prev.themePreset === 'obsidian-native') return prev;
        const curDark = prev.themePreset === 'obsidian-dark' || prev.themePreset === 'study-dark';
        if (obsDark === curDark) return prev;
        return {
          ...prev,
          themePreset: obsDark
            ? prev.themePreset === 'paper'
              ? 'study-dark'
              : 'obsidian-dark'
            : prev.themePreset === 'study-dark'
              ? 'paper'
              : 'modern-light',
        };
      });
    };
    syncObsTheme();
    window.addEventListener('inkbranch:obsidian-theme-change', syncObsTheme);
    return () => window.removeEventListener('inkbranch:obsidian-theme-change', syncObsTheme);
  }, []);

  useEffect(() => {
    const obsHost = Boolean(getObsidianHost());
    const targets: HTMLElement[] = obsHost
      ? Array.from(document.querySelectorAll<HTMLElement>('.inkbranch-obsidian-root'))
      : [document.documentElement];

    for (const target of targets) {
      target.classList.add('ink-theme-switching');
      target.dataset.theme = settings.themePreset;
      target.dataset.font = settings.fontStyle;
      target.dataset.radius = settings.radiusStyle;
      target.dataset.grid = settings.showCanvasGrid ? 'on' : 'off';
      target.classList.toggle('dark', isDark);
      if (settings.themePreset === 'obsidian-native') {
        target.style.removeProperty('--accent-brand');
      } else {
        target.style.setProperty('--accent-brand', settings.accentColor);
      }
      target.style.setProperty('--font-size-base', `${settings.fontSize}px`);
      target.style.setProperty('--editor-font-size', `${settings.editorFontSize || 16}px`);
      target.style.setProperty('--editor-line-height', String(settings.editorLineHeight || 1.85));
      void target.offsetHeight;
      target.classList.remove('ink-theme-switching');
    }

    saveVaultStorage(SETTINGS_KEY, JSON.stringify(settings));
  }, [settings, isDark]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
  }, []);

  const cycleLightDark = useCallback(() => {
    setSettings((prev) => {
      if (prev.themePreset === 'modern-light') return { ...prev, themePreset: 'obsidian-dark' };
      if (prev.themePreset === 'paper') return { ...prev, themePreset: 'study-dark' };
      if (prev.themePreset === 'obsidian-dark') return { ...prev, themePreset: 'modern-light' };
      return { ...prev, themePreset: 'paper' };
    });
  }, []);

  const toggleSidebar = useCallback(() => {
    setSettings((prev) => ({ ...prev, sidebarCollapsed: !prev.sidebarCollapsed }));
  }, []);

  const value = useMemo<SettingsContextValue>(
    () => ({
      settings,
      updateSettings,
      resetSettings,
      settingsOpen,
      setSettingsOpen,
      settingsTab,
      setSettingsTab,
      openSettingsAtTab,
      cycleLightDark,
      toggleSidebar,
      isDark,
      locale,
      isEn,
      tr,
    }),
    [
      settings,
      updateSettings,
      resetSettings,
      settingsOpen,
      settingsTab,
      openSettingsAtTab,
      cycleLightDark,
      toggleSidebar,
      isDark,
      locale,
      isEn,
      tr,
    ]
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
};

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used within SettingsProvider');
  return ctx;
}

export function useI18n() {
  const { locale, isEn, tr } = useSettings();
  return useMemo(() => ({ locale, isEn, tr }), [locale, isEn, tr]);
}
