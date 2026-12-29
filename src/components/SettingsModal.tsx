import React from 'react';
import {
  BookText,
  Database,
  Keyboard,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useNovel } from '../store/NovelContext';
import {
  useI18n,
  useSettings,
  type SettingsTab,
} from '../store/SettingsContext';
import { useConfirm } from './ConfirmDialog';
import { AppearanceSettingsTab } from './settings/AppearanceSettingsTab';
import { DataSettingsTab } from './settings/DataSettingsTab';
import { EditorSettingsTab } from './settings/EditorSettingsTab';
import { NovelMetaSettingsTab } from './settings/NovelMetaSettingsTab';
import { ShortcutsSettingsTab } from './settings/ShortcutsSettingsTab';

const TABS: {
  id: SettingsTab;
  label: string;
  enLabel: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'appearance', label: '外观与语言', enLabel: 'Appearance & language', icon: Palette },
  { id: 'novel', label: '当前作品信息', enLabel: 'Novel metadata', icon: BookText },
  { id: 'editor', label: '编辑与习惯', enLabel: 'Preferences', icon: SlidersHorizontal },
  { id: 'data', label: '本地数据与版本', enLabel: 'Data & history', icon: Database },
  { id: 'shortcuts', label: '快捷键与关于', enLabel: 'Shortcuts & about', icon: Keyboard },
];

export const SettingsModal: React.FC = () => {
  const confirm = useConfirm();
  const { isEn, tr } = useI18n();
  const {
    resetSettings,
    settingsOpen,
    setSettingsOpen,
    settingsTab: activeTab,
    setSettingsTab: setActiveTab,
  } = useSettings();
  const { repo, notify } = useNovel();

  if (!settingsOpen || !repo) return null;

  const activeTabDef = TABS.find((t) => t.id === activeTab);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={() => setSettingsOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label={tr('设置中心', 'Settings')}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="paper-elevated rounded-2xl w-full max-w-[860px] h-[600px] max-h-[90vh] overflow-hidden flex flex-col sm:flex-row"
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
            <kbd
              className="font-mono-code text-[10px] px-1.5 py-0.5 rounded"
              style={{ background: 'var(--bg-subtle)', color: 'var(--text-faint)' }}
            >
              Ctrl+,
            </kbd>
          </div>

          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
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
              type="button"
              onClick={() => {
                void confirm({
                  title: tr('恢复默认设置', 'Reset settings'),
                  message: tr(
                    '确定恢复所有外观与偏好为默认设置？',
                    'Reset all appearance and workflow preferences to defaults?'
                  ),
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
              {tr('恢复默认设置', 'Reset defaults')}
            </button>
          </div>
        </aside>

        {/* Right Content */}
        <div
          className="flex-1 flex flex-col overflow-hidden"
          style={{ background: 'var(--bg-elevated)' }}
        >
          <div
            className="px-6 py-4 border-b flex items-center justify-between"
            style={{ borderColor: 'var(--border-ink)' }}
          >
            <h2 className="font-serif-editorial font-semibold text-base">
              {activeTabDef ? (isEn ? activeTabDef.enLabel : activeTabDef.label) : ''}
            </h2>
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
              title={tr('关闭设置 (Esc)', 'Close settings (Esc)')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
            {activeTab === 'appearance' && <AppearanceSettingsTab />}
            {activeTab === 'novel' && <NovelMetaSettingsTab />}
            {activeTab === 'editor' && <EditorSettingsTab />}
            {activeTab === 'data' && <DataSettingsTab />}
            {activeTab === 'shortcuts' && <ShortcutsSettingsTab />}
          </div>
        </div>
      </div>
    </div>
  );
};
