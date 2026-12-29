import React from 'react';
import { Check, Globe } from 'lucide-react';
import { isRunningInObsidian } from '../../lib/hostBridge';
import type { LanguagePref } from '../../lib/i18n';
import {
  ACCENT_SWATCHES,
  THEME_PRESETS,
  useI18n,
  useSettings,
  type FontStyle,
  type RadiusStyle,
  type ThemePreset,
} from '../../store/SettingsContext';

const PRESET_EN: Record<ThemePreset, { name: string; desc: string }> = {
  'obsidian-native': {
    name: 'Follow Obsidian theme (recommended)',
    desc: 'Inherits Obsidian / Maple colors, radius, and fonts automatically in light & dark mode',
  },
  'modern-light': {
    name: 'Modern light',
    desc: 'Crisp neutral grays with high contrast for focused outlining',
  },
  paper: {
    name: 'Manuscript paper',
    desc: 'Warm cream paper tone for an editorial manuscript feel',
  },
  'obsidian-dark': {
    name: 'Midnight obsidian',
    desc: 'Deep cool dark palette designed for long-form plotting',
  },
  'study-dark': {
    name: 'Night study',
    desc: 'Warm charcoal with soft golden accents for comfortable night reading',
  },
};

const SWATCH_EN: Record<string, string> = {
  '#2b4c7e': 'Indigo',
  '#2563eb': 'Cobalt',
  '#0f766e': 'Teal',
  '#6d28d9': 'Violet',
  '#b84333': 'Vermilion',
  '#b45309': 'Amber',
};

export const AppearanceSettingsTab: React.FC = () => {
  const { isEn, tr } = useI18n();
  const { settings, updateSettings } = useSettings();

  return (
    <>
      {/* Bilingual Language Switcher */}
      <section className="space-y-2.5">
        <div>
          <div className="font-semibold text-sm flex items-center gap-1.5">
            <Globe className="w-4 h-4" style={{ color: 'var(--accent-indigo)' }} />
            {tr('界面语言 / Language', 'Interface language / 界面语言')}
          </div>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {tr(
              '默认自动跟随 Obsidian / 系统语言，也可手动切换中文或 English',
              'Follows Obsidian / system language by default, or select Chinese or English manually'
            )}
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: 'auto', label: tr('跟随系统 (Auto)', 'Auto (follow Obsidian)') },
              { id: 'zh', label: '简体中文' },
              { id: 'en', label: 'English' },
            ] as { id: LanguagePref; label: string }[]
          ).map((opt) => {
            const active = (settings.language || 'auto') === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateSettings({ language: opt.id })}
                className="px-3 py-2 rounded-xl text-xs font-medium cursor-pointer transition text-center"
                style={{
                  background: active ? 'var(--accent-indigo-soft)' : 'var(--bg-surface)',
                  color: active ? 'var(--accent-indigo)' : 'var(--text-ink)',
                  border: active
                    ? '1.5px solid var(--accent-indigo)'
                    : '1px solid var(--border-ink)',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </section>

      <section className="space-y-2.5">
        <div>
          <div className="font-semibold text-sm">{tr('主题风格', 'Theme style')}</div>
          <p className="text-[11.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {tr(
              '提供清爽现代与温润手稿共 4 套浅/深色配色，实时生效',
              'Choose between clean modern and warm manuscript palettes, applied immediately'
            )}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {THEME_PRESETS.filter((p) => !p.obsidianOnly || isRunningInObsidian()).map((preset) => {
            const active = settings.themePreset === preset.id;
            const enMeta = PRESET_EN[preset.id];
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => updateSettings({ themePreset: preset.id })}
                className={`rounded-xl p-3.5 text-left cursor-pointer transition flex flex-col gap-2 ${
                  preset.obsidianOnly ? 'col-span-2' : ''
                }`}
                style={{
                  background: 'var(--bg-canvas)',
                  border: active
                    ? '2px solid var(--accent-indigo)'
                    : '1px solid var(--border-ink)',
                }}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    {preset.swatches.map((hex, i) => (
                      <span
                        key={i}
                        className="w-4 h-4 rounded-full border"
                        style={{ background: hex, borderColor: 'var(--border-strong)' }}
                      />
                    ))}
                  </div>
                  {active && (
                    <span
                      className="w-5 h-5 rounded-full flex items-center justify-center text-white"
                      style={{ background: 'var(--accent-indigo)' }}
                    >
                      <Check className="w-3 h-3" />
                    </span>
                  )}
                </div>
                <div>
                  <div className="font-semibold text-xs">
                    {isEn ? enMeta.name : preset.name}
                  </div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {isEn ? enMeta.desc : preset.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="space-y-2.5">
        <div className="font-semibold text-sm">{tr('主题强调色', 'Accent color')}</div>
        <div className="flex items-center gap-2.5 flex-wrap">
          {ACCENT_SWATCHES.map((s) => {
            const active = settings.accentColor.toLowerCase() === s.color.toLowerCase();
            const label = isEn ? SWATCH_EN[s.color.toLowerCase()] || s.name : s.name;
            return (
              <button
                key={s.color}
                type="button"
                onClick={() => updateSettings({ accentColor: s.color })}
                className="flex items-center gap-2 px-3 py-1.5 rounded-full cursor-pointer transition"
                style={{
                  background: active ? 'var(--accent-indigo-soft)' : 'var(--bg-canvas)',
                  border: active ? `1.5px solid ${s.color}` : '1px solid var(--border-ink)',
                }}
              >
                <span className="w-3.5 h-3.5 rounded-full" style={{ background: s.color }} />
                <span>{label}</span>
              </button>
            );
          })}
          <label
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full cursor-pointer"
            style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
          >
            <input
              type="color"
              value={settings.accentColor}
              onChange={(e) => updateSettings({ accentColor: e.target.value })}
              className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent"
            />
            <span>{tr('自定义', 'Custom')}</span>
          </label>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="font-semibold text-sm">
              {tr('排版风格与字号精调', 'Typography & font sizing')}
            </div>
            <p className="text-[11.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {tr(
                '独立微调界面缩放、写作正文字号与行距，下方实时预览效果',
                'Fine-tune interface scale, manuscript font size, and line height with live preview'
              )}
            </p>
          </div>
          {(settings.fontSize !== 14 ||
            settings.editorFontSize !== 16 ||
            settings.editorLineHeight !== 1.85) && (
            <button
              type="button"
              onClick={() =>
                updateSettings({
                  fontSize: 14,
                  editorFontSize: 16,
                  editorLineHeight: 1.85,
                })
              }
              className="text-[11px] px-2 py-1 rounded-lg cursor-pointer hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--accent-indigo)' }}
            >
              {tr('恢复标准字号', 'Reset font sizes')}
            </button>
          )}
        </div>

        {/* Font family segmented bar */}
        <div
          className="grid grid-cols-3 gap-1.5 p-1 rounded-xl"
          style={{ background: 'var(--bg-subtle)' }}
        >
          {(
            [
              { id: 'editorial', label: tr('衬线文学', 'Editorial serif'), sample: tr('墨', 'Ag') },
              { id: 'sans', label: tr('现代无衬线', 'Modern sans'), sample: 'Aa' },
              { id: 'mono', label: tr('等宽手记', 'Monospace'), sample: '01' },
            ] as { id: FontStyle; label: string; sample: string }[]
          ).map((opt) => {
            const active = settings.fontStyle === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateSettings({ fontStyle: opt.id })}
                className="py-2 px-3 rounded-lg font-medium cursor-pointer transition flex items-center justify-center gap-2"
                style={{
                  background: active ? 'var(--bg-elevated)' : 'transparent',
                  color: active ? 'var(--accent-indigo)' : 'var(--text-muted)',
                  boxShadow: active ? 'var(--shadow-card)' : 'none',
                }}
              >
                <span className="text-xs opacity-70">{opt.sample}</span>
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* Sleek Typography Sliders Card */}
        <div
          className="rounded-2xl p-4 space-y-4"
          style={{
            background: 'var(--bg-canvas)',
            border: '1px solid var(--border-ink)',
          }}
        >
          {/* 1. UI Base Font Size */}
          {(() => {
            const pct = ((settings.fontSize - 12) / (20 - 12)) * 100;
            return (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium">{tr('界面全局字号', 'Interface font size')}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateSettings({ fontSize: Math.max(12, settings.fontSize - 1) })
                      }
                      className="w-6 h-6 rounded-md flex items-center justify-center font-mono-code cursor-pointer hover:bg-[var(--bg-hover)]"
                      style={{
                        background: 'var(--bg-elevated)',
                        border: '1px solid var(--border-ink)',
                      }}
                    >
                      -
                    </button>
                    <span
                      className="font-mono-code text-[11.5px] font-semibold px-2.5 py-0.5 rounded-full min-w-[82px] text-center"
                      style={{
                        background: 'var(--accent-indigo-soft)',
                        color: 'var(--accent-indigo)',
                      }}
                    >
                      {settings.fontSize}px · {Math.round((settings.fontSize / 14) * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateSettings({ fontSize: Math.min(20, settings.fontSize + 1) })
                      }
                      className="w-6 h-6 rounded-md flex items-center justify-center font-mono-code cursor-pointer hover:bg-[var(--bg-hover)]"
                      style={{
                        background: 'var(--bg-elevated)',
                        border: '1px solid var(--border-ink)',
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className="text-[11px] font-serif-editorial"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    A
                  </span>
                  <input
                    type="range"
                    min={12}
                    max={20}
                    step={1}
                    value={settings.fontSize}
                    onChange={(e) => updateSettings({ fontSize: Number(e.target.value) })}
                    className="ink-slider flex-1"
                    style={{
                      background: `linear-gradient(to right, var(--accent-indigo) ${pct}%, var(--border-strong) ${pct}%)`,
                    }}
                  />
                  <span
                    className="text-base font-serif-editorial font-semibold"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    A
                  </span>
                </div>
              </div>
            );
          })()}

          {/* 2. Editor / Manuscript Font Size & Line Height */}
          <div
            className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t"
            style={{ borderColor: 'var(--border-ink)' }}
          >
            {(() => {
              const val = settings.editorFontSize || 16;
              const pct = ((val - 13) / (24 - 13)) * 100;
              return (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">
                      {tr('正文 / 写作字号', 'Editor font size')}
                    </span>
                    <span
                      className="font-mono-code text-[11px] font-semibold"
                      style={{ color: 'var(--accent-indigo)' }}
                    >
                      {val}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={13}
                    max={24}
                    step={1}
                    value={val}
                    onChange={(e) => updateSettings({ editorFontSize: Number(e.target.value) })}
                    className="ink-slider w-full"
                    style={{
                      background: `linear-gradient(to right, var(--accent-indigo) ${pct}%, var(--border-strong) ${pct}%)`,
                    }}
                  />
                </div>
              );
            })()}

            {(() => {
              const val = settings.editorLineHeight || 1.85;
              const pct = ((val - 1.5) / (2.2 - 1.5)) * 100;
              return (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{tr('正文行距', 'Line height')}</span>
                    <span
                      className="font-mono-code text-[11px] font-semibold"
                      style={{ color: 'var(--accent-indigo)' }}
                    >
                      {val.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1.5}
                    max={2.2}
                    step={0.05}
                    value={val}
                    onChange={(e) => updateSettings({ editorLineHeight: Number(e.target.value) })}
                    className="ink-slider w-full"
                    style={{
                      background: `linear-gradient(to right, var(--accent-indigo) ${pct}%, var(--border-strong) ${pct}%)`,
                    }}
                  />
                </div>
              );
            })()}
          </div>

          {/* Live Typography Preview Box */}
          <div
            className="rounded-xl p-3.5 border"
            style={{
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border-ink)',
            }}
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10.5px] font-medium" style={{ color: 'var(--text-faint)' }}>
                {tr('实时排版预览', 'Live typography preview')}
              </span>
              <span className="text-[10.5px] font-mono-code" style={{ color: 'var(--text-faint)' }}>
                {tr(
                  `写作区 ${settings.editorFontSize || 16}px / 行距 ${(settings.editorLineHeight || 1.85).toFixed(2)}`,
                  `Editor ${settings.editorFontSize || 16}px / line height ${(settings.editorLineHeight || 1.85).toFixed(2)}`
                )}
              </span>
            </div>
            <p
              className="font-serif-editorial"
              style={{
                fontSize: `${settings.editorFontSize || 16}px`,
                lineHeight: settings.editorLineHeight || 1.85,
                color: 'var(--text-ink)',
              }}
            >
              {tr(
                '霜月朔夜的大潮比往年更沉，海潮主钟在雾港上空罕见地停摆了三秒。',
                'The new-moon tide ran heavier than any year before, and the grand tidal clock above Mistport stopped for three quiet seconds.'
              )}
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="space-y-2">
          <div className="font-semibold text-sm">{tr('卡片圆角风格', 'Card corner style')}</div>
          <div className="flex gap-1.5">
            {(
              [
                { id: 'sharp', label: tr('利落', 'Sharp') },
                { id: 'normal', label: tr('标准', 'Standard') },
                { id: 'round', label: tr('柔和圆润', 'Rounded') },
              ] as { id: RadiusStyle; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateSettings({ radiusStyle: opt.id })}
                className="flex-1 py-2 rounded-lg font-medium cursor-pointer transition"
                style={{
                  background:
                    settings.radiusStyle === opt.id
                      ? 'var(--accent-indigo)'
                      : 'var(--bg-canvas)',
                  color: settings.radiusStyle === opt.id ? '#fff' : 'var(--text-ink)',
                  border: '1px solid var(--border-ink)',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-2">
          <div className="font-semibold text-sm">{tr('画布点阵背景', 'Canvas dot grid')}</div>
          <label
            className="flex items-center justify-between px-3.5 py-2 rounded-lg cursor-pointer"
            style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
          >
            <span>
              {tr(
                '在场景画布与角色关系网显示点阵网格',
                'Show dot grid on scene canvas & character graph'
              )}
            </span>
            <input
              type="checkbox"
              checked={settings.showCanvasGrid}
              onChange={(e) => updateSettings({ showCanvasGrid: e.target.checked })}
              className="w-4 h-4 accent-[var(--accent-indigo)] cursor-pointer"
            />
          </label>
        </section>
      </div>
    </>
  );
};
