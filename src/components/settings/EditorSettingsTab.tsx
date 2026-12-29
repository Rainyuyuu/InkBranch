import React from 'react';
import {
  useI18n,
  useSettings,
  type TimelineDensity,
} from '../../store/SettingsContext';
import type { SceneSubView, ViewMode } from '../../types/novel';

const INPUT_STYLE: React.CSSProperties = {
  background: 'var(--bg-input)',
  border: '1px solid var(--border-input)',
  boxShadow: 'var(--shadow-input)',
  color: 'var(--text-ink)',
};

export const EditorSettingsTab: React.FC = () => {
  const { tr } = useI18n();
  const { settings, updateSettings } = useSettings();

  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <div className="font-semibold text-sm">
          {tr('场景线默认显示密度', 'Default matrix card density')}
        </div>
        <p className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
          {tr(
            '打开场景线时默认采用的卡片紧凑度，长篇连载推荐「紧凑」或「极简行」',
            'Default card density when opening the scene matrix. Compact or minimal rows work best for long novels.'
          )}
        </p>
        <div className="flex gap-2">
          {(
            [
              { id: 'line', label: tr('极简行（一屏最多）', 'Minimal rows (most per screen)') },
              { id: 'compact', label: tr('紧凑（平衡）', 'Compact (balanced)') },
              { id: 'full', label: tr('完整卡片', 'Full cards') },
            ] as { id: TimelineDensity; label: string }[]
          ).map((m) => (
            <button
              key={m.id}
              type="button"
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
        <div className="font-semibold text-sm">{tr('启动默认进入视图', 'Default start view')}</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg">
          <select
            value={settings.defaultStartView}
            onChange={(e) =>
              updateSettings({ defaultStartView: e.target.value as 'last' | ViewMode })
            }
            className="px-3 py-2 rounded-lg outline-none cursor-pointer"
            style={INPUT_STYLE}
          >
            <option value="scenes">{tr('场景（核心工作区）', 'Scenes (main workspace)')}</option>
            <option value="inspirations">
              {tr('灵感库（跨项目全局）', 'Inspirations (global library)')}
            </option>
            <option value="chapters">{tr('章节编排（场景组章）', 'Chapters (scene assembly)')}</option>
            <option value="write">
              {tr('写作（沉浸正文工作台）', 'Write (Manuscript studio)')}
            </option>
            <option value="characters">
              {tr('角色关系与状态演变', 'Characters & state evolution')}
            </option>
            <option value="world">{tr('设定百科与交互地图', 'Worldbuilding & maps')}</option>
            <option value="foreshadowing">
              {tr('伏笔与坑位追踪', 'Foreshadowing threads')}
            </option>
            <option value="branches">
              {tr('剧情分支与挑拣合并', 'Story branches & merge')}
            </option>
          </select>
          <select
            value={settings.defaultSceneSubView}
            onChange={(e) =>
              updateSettings({ defaultSceneSubView: e.target.value as SceneSubView })
            }
            className="px-3 py-2 rounded-lg outline-none cursor-pointer"
            style={INPUT_STYLE}
            title={tr('进入「场景」时的默认子视图', 'Default sub-view when opening Scenes')}
          >
            <option value="list">
              {tr('场景默认子视图：场景库 · 列表', 'Default scenes view: Library list')}
            </option>
            <option value="timeline">
              {tr('场景默认子视图：场景线 · 网格', 'Default scenes view: Matrix grid')}
            </option>
            <option value="canvas">
              {tr('场景默认子视图：场景画布 · 连线', 'Default scenes view: Freeform canvas')}
            </option>
          </select>
        </div>
      </section>

      <section className="space-y-2">
        <div className="font-semibold text-sm">{tr('自动存盘频率', 'Auto-save interval')}</div>
        <div className="flex gap-2 max-w-md">
          {[
            { ms: 200, label: tr('即时（0.2秒）', 'Instant (0.2s)') },
            { ms: 600, label: tr('平衡（0.6秒）', 'Balanced (0.6s)') },
            { ms: 1500, label: tr('低频（1.5秒）', 'Relaxed (1.5s)') },
          ].map((opt) => (
            <button
              key={opt.ms}
              type="button"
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
        <div className="font-semibold text-sm">{tr('安全保护', 'Safety confirmation')}</div>
        <label
          className="flex items-center justify-between px-3.5 py-2.5 rounded-lg cursor-pointer"
          style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
        >
          <span>
            {tr(
              '切换分支或丢弃未提交改动前弹出二次确认',
              'Ask for confirmation before switching branches or discarding uncommitted changes'
            )}
          </span>
          <input
            type="checkbox"
            checked={settings.confirmBeforeDiscard}
            onChange={(e) => updateSettings({ confirmBeforeDiscard: e.target.checked })}
            className="w-4 h-4 accent-[var(--accent-indigo)] cursor-pointer"
          />
        </label>
      </section>
    </div>
  );
};
