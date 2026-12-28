import React, { useRef } from 'react';
import {
  BookText,
  Check,
  Database,
  Download,
  ExternalLink,
  Globe,
  Keyboard,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import { useConfirm } from './ConfirmDialog';
import { isRunningInObsidian } from '../lib/hostBridge';
import type { LanguagePref } from '../lib/i18n';
import { repoClient } from '../lib/repoClient';
import { useInspirations } from '../store/InspirationContext';
import { useNovel } from '../store/NovelContext';
import {
  ACCENT_SWATCHES,
  THEME_PRESETS,
  useI18n,
  useSettings,
  type FontStyle,
  type RadiusStyle,
  type SettingsTab,
  type TimelineDensity,
} from '../store/SettingsContext';
import type { NovelData, SceneSubView, ViewMode } from '../types/novel';

const TABS: {
  id: SettingsTab;
  label: string;
  enLabel: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'appearance', label: '外观与语言', enLabel: 'Appearance & Language', icon: Palette },
  { id: 'novel', label: '当前作品信息', enLabel: 'Novel Metadata', icon: BookText },
  { id: 'editor', label: '编辑与习惯', enLabel: 'Preferences', icon: SlidersHorizontal },
  { id: 'data', label: '本地数据与 Git', enLabel: 'Data & Versioning', icon: Database },
  { id: 'shortcuts', label: '快捷键与关于', enLabel: 'Shortcuts & About', icon: Keyboard },
];

const SHORTCUTS: { keys: string[]; desc: string }[] = [
  { keys: ['Ctrl', 'Shift', 'N'], desc: '随时弹出「随手记灵感」浮窗（跨所有作品与分支共享）' },
  { keys: ['Ctrl', 'K'], desc: '打开全局命令面板（搜索灵感、场景、角色、设定、伏笔或快速新建）' },
  { keys: ['Ctrl', '\\'], desc: '展开 / 收起左侧工作区侧边栏' },
  { keys: ['Ctrl', 'Z'], desc: '撤销上一步大纲改动（最多 60 步）' },
  { keys: ['Ctrl', 'Y'], desc: '重做已撤销的大纲改动' },
  { keys: ['Ctrl', ','], desc: '打开设置中心' },
  { keys: ['Ctrl', 'S'], desc: '快速弹出提交快照（Git Commit）窗口' },
  { keys: ['@', '或 [['], desc: '在场景细纲/备注中瞬时引用角色或设定（自动关联）' },
  { keys: ['Ctrl', '1'], desc: '切换到「全局灵感库」视图' },
  { keys: ['Ctrl', '2'], desc: '切换到「场景」核心工作区（列表 / 场景线 / 画布）' },
  { keys: ['Ctrl', '3'], desc: '切换到「章节编排」视图' },
  { keys: ['Ctrl', '4'], desc: '切换到「角色关系」视图' },
  { keys: ['Ctrl', '5'], desc: '切换到「设定地图」视图' },
  { keys: ['Ctrl', '6'], desc: '切换到「伏笔坑位」视图' },
  { keys: ['Ctrl', '7'], desc: '切换到「剧情分支与挑拣合并」视图' },
  { keys: ['Esc'], desc: '关闭当前弹窗 / 场景工作台 / 取消画布连线模式' },
];

export const SettingsModal: React.FC = () => {
  const confirm = useConfirm();
  const { isEn, tr } = useI18n();
  const {
    settings,
    updateSettings,
    resetSettings,
    settingsOpen,
    setSettingsOpen,
    settingsTab: activeTab,
    setSettingsTab: setActiveTab,
  } = useSettings();
  const {
    repo,
    updateNovel,
    updateAxisLabels,
    exportCurrentMarkdown,
    revealVaultFolder,
    notify,
  } = useNovel();
  const { storageDir: inspStorageDir, items: inspItems, revealFolder: revealInspFolder } =
    useInspirations();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!settingsOpen || !repo) return null;

  const { data } = repo;
  const colLabel = data.axisLabels?.columnLabel || '卷 / 篇章';
  const rowLabel = data.axisLabels?.rowLabel || '线索 / 视角';

  const inputStyle: React.CSSProperties = {
    background: 'var(--bg-input)',
    border: '1px solid var(--border-input)',
    boxShadow: 'var(--shadow-input)',
    color: 'var(--text-ink)',
  };

  const handleExportJson = () => {
    const safeName = (data.meta.title || 'inkbranch-novel').replace(/[\\/:*?"<>|]/g, '_');
    const fileName = `${safeName}-${repo.currentBranch.replace(/\//g, '-')}.json`;
    void repoClient
      .exportTextFile(repo.projectPath, JSON.stringify(data, null, 2), fileName)
      .then((savedPath) => {
        notify(
          savedPath ? `已导出当前分支 JSON 备份：${savedPath}` : '已导出当前分支 JSON 备份文件',
          'success'
        );
      })
      .catch((err: unknown) => {
        notify(`导出失败：${err instanceof Error ? err.message : String(err)}`, 'error');
      });
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as NovelData;
        if (!parsed || !parsed.meta || !Array.isArray(parsed.plotCards)) {
          throw new Error('文件格式不是有效的墨枝大纲 JSON');
        }
        void confirm({
          title: '导入覆盖当前分支大纲',
          message: `确定用「${file.name}」覆盖当前分支的工作区大纲内容吗？（可通过 Git 还原）`,
          confirmText: '覆盖导入',
          danger: true,
        }).then((ok) => {
          if (!ok) return;
          updateNovel(() => ({
            ...parsed,
            schemaVersion: 1,
            chapters: parsed.chapters ?? [],
          }));
          notify('已导入 JSON 大纲数据（记得提交一次快照保存到 Git）', 'success');
        });
      } catch (err) {
        notify(`导入失败：${err instanceof Error ? err.message : String(err)}`, 'error');
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={() => setSettingsOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="paper-elevated rounded-2xl w-full max-w-[860px] h-[600px] overflow-hidden flex flex-col sm:flex-row"
      >
        {/* Left Navigation */}
        <aside
          className="w-full sm:w-[220px] shrink-0 border-b sm:border-b-0 sm:border-r p-3 flex flex-col gap-1"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
        >
          <div className="px-2.5 pt-1 pb-2.5 flex items-center justify-between">
            <span className="font-serif-editorial font-bold text-sm tracking-wide">
              {tr('设置', 'Settings')}
            </span>
            <kbd className="font-mono-code text-[10px] px-1.5 py-0.5 rounded" style={{ background: 'var(--bg-subtle)', color: 'var(--text-faint)' }}>
              Ctrl+,
            </kbd>
          </div>

          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer transition text-left"
                style={{
                  background: active ? 'var(--accent-indigo-soft)' : 'transparent',
                  color: active ? 'var(--accent-indigo)' : 'var(--text-muted)',
                }}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{isEn ? tab.enLabel : tab.label}</span>
              </button>
            );
          })}

          <div className="mt-auto pt-3 border-t px-2" style={{ borderColor: 'var(--border-ink)' }}>
            <button
              onClick={() => {
                void confirm({
                  title: tr('恢复默认设置', 'Reset Settings'),
                  message: tr('确定恢复所有外观与偏好为默认设置？', 'Reset all appearance and preferences to defaults?'),
                  confirmText: tr('恢复默认', 'Reset'),
                  danger: true,
                }).then((ok) => {
                  if (ok) {
                    resetSettings();
                    notify(tr('已恢复默认设置', 'Settings reset to defaults'), 'info');
                  }
                });
              }}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)] transition"
              style={{ color: 'var(--text-muted)' }}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {tr('恢复默认设置', 'Reset Defaults')}
            </button>
          </div>
        </aside>

        {/* Right Content */}
        <div className="flex-1 flex flex-col overflow-hidden" style={{ background: 'var(--bg-elevated)' }}>
          <div
            className="px-6 py-4 border-b flex items-center justify-between"
            style={{ borderColor: 'var(--border-ink)' }}
          >
            <h2 className="font-serif-editorial font-semibold text-base">
              {(() => {
                const found = TABS.find((t) => t.id === activeTab);
                return found ? (isEn ? found.enLabel : found.label) : '';
              })()}
            </h2>
            <button
              onClick={() => setSettingsOpen(false)}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
              title={tr('关闭设置 (Esc)', 'Close Settings (Esc)')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
            {/* TAB 1: APPEARANCE & LANGUAGE */}
            {activeTab === 'appearance' && (
              <>
                {/* Bilingual Language Switcher */}
                <section className="space-y-2.5">
                  <div>
                    <div className="font-semibold text-sm flex items-center gap-1.5">
                      <Globe className="w-4 h-4" style={{ color: 'var(--accent-indigo)' }} />
                      {tr('界面语言 / Language', 'Interface Language / 界面语言')}
                    </div>
                    <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {tr(
                        '默认自动跟随 Obsidian / 系统语言，也可手动切换中文或 English',
                        'Automatically follows Obsidian / OS language by default, or pick Chinese / English manually'
                      )}
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'auto', label: tr('跟随系统 (Auto)', 'Auto (Follow Obsidian)') },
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
                    <div className="font-semibold text-sm">主题风格</div>
                    <p className="text-[11.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      提供清爽现代与温润手稿共 4 套浅/深色配色，实时生效
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {THEME_PRESETS.filter((p) => !p.obsidianOnly || isRunningInObsidian()).map((preset) => {
                      const active = settings.themePreset === preset.id;
                      return (
                        <button
                          key={preset.id}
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
                            <div className="font-semibold text-xs">{preset.name}</div>
                            <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                              {preset.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="space-y-2.5">
                  <div className="font-semibold text-sm">主题强调色</div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    {ACCENT_SWATCHES.map((s) => {
                      const active = settings.accentColor.toLowerCase() === s.color.toLowerCase();
                      return (
                        <button
                          key={s.color}
                          onClick={() => updateSettings({ accentColor: s.color })}
                          className="flex items-center gap-2 px-3 py-1.5 rounded-full cursor-pointer transition"
                          style={{
                            background: active ? 'var(--accent-indigo-soft)' : 'var(--bg-canvas)',
                            border: active ? `1.5px solid ${s.color}` : '1px solid var(--border-ink)',
                          }}
                        >
                          <span className="w-3.5 h-3.5 rounded-full" style={{ background: s.color }} />
                          <span>{s.name}</span>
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
                      <span>自定义</span>
                    </label>
                  </div>
                </section>

                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-sm">排版风格与字号精调</div>
                      <p className="text-[11.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        独立微调界面缩放、写作正文宇号与行距，下方实时预览效果
                      </p>
                    </div>
                    {(settings.fontSize !== 14 ||
                      settings.editorFontSize !== 16 ||
                      settings.editorLineHeight !== 1.85) && (
                      <button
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
                        恢复标准字号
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
                        { id: 'editorial', label: '衬线文学', sample: '墨' },
                        { id: 'sans', label: '现代无衬线', sample: 'Aa' },
                        { id: 'mono', label: '等宽手记', sample: '01' },
                      ] as { id: FontStyle; label: string; sample: string }[]
                    ).map((opt) => {
                      const active = settings.fontStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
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
                            <span className="font-medium">界面全局字号</span>
                            <div className="flex items-center gap-1.5">
                              <button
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
                            <span className="text-[11px] font-serif-editorial" style={{ color: 'var(--text-faint)' }}>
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
                            <span className="text-base font-serif-editorial font-semibold" style={{ color: 'var(--text-muted)' }}>
                              A
                            </span>
                          </div>
                        </div>
                      );
                    })()}

                    {/* 2. Editor / Manuscript Font Size & Line Height */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t" style={{ borderColor: 'var(--border-ink)' }}>
                      {(() => {
                        const val = settings.editorFontSize || 16;
                        const pct = ((val - 13) / (24 - 13)) * 100;
                        return (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="font-medium">正文 / 写作字号</span>
                              <span className="font-mono-code text-[11px] font-semibold" style={{ color: 'var(--accent-indigo)' }}>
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
                              <span className="font-medium">正文行距</span>
                              <span className="font-mono-code text-[11px] font-semibold" style={{ color: 'var(--accent-indigo)' }}>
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
                          实时排版预览
                        </span>
                        <span className="text-[10.5px] font-mono-code" style={{ color: 'var(--text-faint)' }}>
                          写作区 {settings.editorFontSize || 16}px / 行距 {(settings.editorLineHeight || 1.85).toFixed(2)}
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
                        霜月朔夜的大潮比往年更沉，海潮主钟在雾港上空罕见地停摆了三秒。
                      </p>
                    </div>
                  </div>
                </section>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <section className="space-y-2">
                    <div className="font-semibold text-sm">卡片圆角风格</div>
                    <div className="flex gap-1.5">
                      {(
                        [
                          { id: 'sharp', label: '利落' },
                          { id: 'normal', label: '标准' },
                          { id: 'round', label: '柔和圆润' },
                        ] as { id: RadiusStyle; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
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
                    <div className="font-semibold text-sm">画布点阵背景</div>
                    <label
                      className="flex items-center justify-between px-3.5 py-2 rounded-lg cursor-pointer"
                      style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                    >
                      <span>在场景画布与角色关系网显示点阵网格</span>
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
            )}

            {/* TAB 2: CURRENT NOVEL METADATA */}
            {activeTab === 'novel' && (
              <div className="space-y-4">
                <p style={{ color: 'var(--text-muted)' }}>
                  以下信息属于当前作品分支（<span className="font-mono-code font-semibold">{repo.currentBranch}</span>），修改后会自动写入本地作品文件。
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
                      作品书名
                    </label>
                    <input
                      value={data.meta.title}
                      onChange={(e) =>
                        updateNovel((d) => ({ ...d, meta: { ...d.meta, title: e.target.value } }))
                      }
                      className="w-full px-3 py-2 rounded-lg text-sm font-serif-editorial font-semibold outline-none"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
                      副标题（可选）
                    </label>
                    <input
                      value={data.meta.subtitle}
                      onChange={(e) =>
                        updateNovel((d) => ({ ...d, meta: { ...d.meta, subtitle: e.target.value } }))
                      }
                      className="w-full px-3 py-2 rounded-lg outline-none"
                      style={inputStyle}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
                      作者笔名
                    </label>
                    <input
                      value={data.meta.author}
                      onChange={(e) =>
                        updateNovel((d) => ({ ...d, meta: { ...d.meta, author: e.target.value } }))
                      }
                      className="w-full px-3 py-2 rounded-lg outline-none"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
                      题材 / 标签
                    </label>
                    <input
                      value={data.meta.genre}
                      onChange={(e) =>
                        updateNovel((d) => ({ ...d, meta: { ...d.meta, genre: e.target.value } }))
                      }
                      placeholder="例如：奇幻悬疑 / 都市异能 / 仙侠连载"
                      className="w-full px-3 py-2 rounded-lg outline-none"
                      style={inputStyle}
                    />
                  </div>
                </div>

                <div>
                  <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
                    一句话核心梗概
                  </label>
                  <textarea
                    rows={3}
                    value={data.meta.logline}
                    onChange={(e) =>
                      updateNovel((d) => ({ ...d, meta: { ...d.meta, logline: e.target.value } }))
                    }
                    className="w-full px-3 py-2 rounded-lg outline-none resize-y leading-relaxed"
                    style={inputStyle}
                  />
                </div>

                <div
                  className="pt-4 border-t grid grid-cols-1 md:grid-cols-2 gap-3.5"
                  style={{ borderColor: 'var(--border-ink)' }}
                >
                  <div>
                    <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
                      场景线横轴维度名称
                    </label>
                    <input
                      value={colLabel}
                      onChange={(e) => updateAxisLabels({ columnLabel: e.target.value })}
                      placeholder="如：卷、大副本、年代"
                      className="w-full px-3 py-2 rounded-lg outline-none"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
                      场景线纵轴维度名称
                    </label>
                    <input
                      value={rowLabel}
                      onChange={(e) => updateAxisLabels({ rowLabel: e.target.value })}
                      placeholder="如：线索、POV人物、地点"
                      className="w-full px-3 py-2 rounded-lg outline-none"
                      style={inputStyle}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: EDITOR & WORKFLOW */}
            {activeTab === 'editor' && (
              <div className="space-y-5">
                <section className="space-y-2">
                  <div className="font-semibold text-sm">场景线默认显示密度</div>
                  <p className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                    打开场景线时默认采用的卡片紧凑度，长篇连载推荐「紧凑」或「极简行」
                  </p>
                  <div className="flex gap-2">
                    {(
                      [
                        { id: 'line', label: '极简行（一屏最多）' },
                        { id: 'compact', label: '紧凑（平衡）' },
                        { id: 'full', label: '完整卡片' },
                      ] as { id: TimelineDensity; label: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        onClick={() => updateSettings({ defaultTimelineDensity: m.id })}
                        className="flex-1 py-2 rounded-lg font-medium cursor-pointer transition"
                        style={{
                          background:
                            settings.defaultTimelineDensity === m.id
                              ? 'var(--accent-indigo)'
                              : 'var(--bg-canvas)',
                          color: settings.defaultTimelineDensity === m.id ? '#fff' : 'var(--text-ink)',
                          border: '1px solid var(--border-ink)',
                        }}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </section>

                <section className="space-y-2">
                  <div className="font-semibold text-sm">启动默认进入视图</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg">
                    <select
                      value={settings.defaultStartView}
                      onChange={(e) =>
                        updateSettings({ defaultStartView: e.target.value as 'last' | ViewMode })
                      }
                      className="px-3 py-2 rounded-lg outline-none cursor-pointer"
                      style={inputStyle}
                    >
                      <option value="scenes">场景（核心工作区）</option>
                      <option value="inspirations">灵感库（跨项目全局）</option>
                      <option value="chapters">章节编排（场景组章）</option>
                      <option value="characters">角色关系与状态演变</option>
                      <option value="world">设定百科与交互地图</option>
                      <option value="foreshadowing">伏笔与坑位追踪</option>
                      <option value="branches">剧情分支与挑拣合并</option>
                    </select>
                    <select
                      value={settings.defaultSceneSubView}
                      onChange={(e) =>
                        updateSettings({ defaultSceneSubView: e.target.value as SceneSubView })
                      }
                      className="px-3 py-2 rounded-lg outline-none cursor-pointer"
                      style={inputStyle}
                      title="进入「场景」时的默认子视图"
                    >
                      <option value="list">场景默认子视图：场景库 · 列表</option>
                      <option value="timeline">场景默认子视图：场景线 · 网格</option>
                      <option value="canvas">场景默认子视图：场景画布 · 连线</option>
                    </select>
                  </div>
                </section>

                <section className="space-y-2">
                  <div className="font-semibold text-sm">自动存盘频率</div>
                  <div className="flex gap-2 max-w-md">
                    {[
                      { ms: 200, label: '即时（0.2秒）' },
                      { ms: 600, label: '平衡（0.6秒）' },
                      { ms: 1500, label: '低频（1.5秒）' },
                    ].map((opt) => (
                      <button
                        key={opt.ms}
                        onClick={() => updateSettings({ autoSaveDelayMs: opt.ms })}
                        className="flex-1 py-2 rounded-lg font-medium cursor-pointer transition"
                        style={{
                          background:
                            settings.autoSaveDelayMs === opt.ms
                              ? 'var(--accent-indigo)'
                              : 'var(--bg-canvas)',
                          color: settings.autoSaveDelayMs === opt.ms ? '#fff' : 'var(--text-ink)',
                          border: '1px solid var(--border-ink)',
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </section>

                <section className="space-y-2">
                  <div className="font-semibold text-sm">安全保护</div>
                  <label
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-lg cursor-pointer"
                    style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                  >
                    <span>切换分支或丢弃未提交改动前弹出二次确认</span>
                    <input
                      type="checkbox"
                      checked={settings.confirmBeforeDiscard}
                      onChange={(e) => updateSettings({ confirmBeforeDiscard: e.target.checked })}
                      className="w-4 h-4 accent-[var(--accent-indigo)] cursor-pointer"
                    />
                  </label>
                </section>
              </div>
            )}

            {/* TAB 4: DATA, BACKUP & GIT */}
            {activeTab === 'data' && (
              <div className="space-y-5">
                <div
                  className="rounded-xl p-4 space-y-2"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">当前作品库目录</span>
                    {repo.projectPath && repo.isElectron && (
                      <button
                        onClick={() => void revealVaultFolder(repo.projectPath!)}
                        className="flex items-center gap-1 text-xs hover:underline cursor-pointer"
                        style={{ color: 'var(--accent-indigo)' }}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        在资源管理器中打开
                      </button>
                    )}
                  </div>
                  <div className="font-mono-code text-[11.5px] break-all" style={{ color: 'var(--text-muted)' }}>
                    {repo.projectPath || '浏览器本地缓存模式'}
                  </div>
                </div>

                <div
                  className="rounded-xl p-4 space-y-2"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">
                      全局灵感库目录（跨所有项目与分支共享 · {inspItems.length} 条）
                    </span>
                    {inspStorageDir && (
                      <button
                        onClick={() => void revealInspFolder()}
                        className="flex items-center gap-1 text-xs hover:underline cursor-pointer"
                        style={{ color: 'var(--accent-indigo)' }}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        打开目录
                      </button>
                    )}
                  </div>
                  <div className="font-mono-code text-[11.5px] break-all" style={{ color: 'var(--text-muted)' }}>
                    {inspStorageDir || '浏览器本地缓存模式'}
                  </div>
                </div>

                {/* Stats grid */}
                <div className="grid grid-cols-3 sm:grid-cols-7 gap-2">
                  {[
                    { label: '分支', val: repo.branches.length },
                    { label: '快照', val: repo.commits.length },
                    { label: '场景', val: data.plotCards.length },
                    { label: '章节', val: (data.chapters ?? []).length },
                    { label: '伏笔', val: (data.foreshadowings ?? []).length },
                    { label: '角色', val: data.characters.length },
                    { label: '设定', val: data.worldEntries.length },
                  ].map((s) => (
                    <div
                      key={s.label}
                      className="rounded-xl p-3 text-center"
                      style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                    >
                      <div className="text-lg font-mono-code font-bold" style={{ color: 'var(--accent-indigo)' }}>
                        {s.val}
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {s.label}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-2.5">
                  <div className="font-semibold text-sm">导入与导出</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <button
                      onClick={() => { void exportCurrentMarkdown(); }}
                      className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-medium cursor-pointer transition hover:bg-[var(--bg-hover)]"
                      style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                    >
                      <Download className="w-4 h-4" style={{ color: 'var(--accent-indigo)' }} />
                      导出 Markdown 大纲
                    </button>

                    <button
                      onClick={handleExportJson}
                      className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-medium cursor-pointer transition hover:bg-[var(--bg-hover)]"
                      style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                    >
                      <Download className="w-4 h-4" style={{ color: 'var(--accent-sage)' }} />
                      导出 JSON 备份
                    </button>

                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-medium cursor-pointer transition hover:bg-[var(--bg-hover)]"
                      style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                    >
                      <Upload className="w-4 h-4" style={{ color: 'var(--accent-amber)' }} />
                      导入 JSON 覆盖
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={handleImportJson}
                      className="hidden"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: SHORTCUTS & ABOUT */}
            {activeTab === 'shortcuts' && (
              <div className="space-y-5">
                <div className="space-y-1.5">
                  {SHORTCUTS.map((sc, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between px-3.5 py-2 rounded-lg"
                      style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                    >
                      <span>{sc.desc}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        {sc.keys.map((k) => (
                          <kbd
                            key={k}
                            className="px-2 py-0.5 rounded font-mono-code text-[11px] font-semibold"
                            style={{
                              background: 'var(--bg-elevated)',
                              border: '1px solid var(--border-strong)',
                            }}
                          >
                            {k}
                          </kbd>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <div
                  className="rounded-xl p-4 text-center space-y-1"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                >
                  <div className="font-serif-editorial font-bold text-sm">墨枝 InkBranch v1.2</div>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    个人定制长篇小说大纲、场景编排与多剧情线 Git 创作工作台
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
