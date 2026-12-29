import React from 'react';
import { useI18n } from '../../store/SettingsContext';

interface ShortcutItem {
  keys: string[];
  zh: string;
  en: string;
}

const SHORTCUTS: ShortcutItem[] = [
  {
    keys: ['Ctrl', 'Shift', 'N'],
    zh: '随时弹出「随手记灵感」浮窗（跨所有作品与分支共享）',
    en: 'Open quick capture modal for global inspirations',
  },
  {
    keys: ['Ctrl', 'K'],
    zh: '打开全局命令面板（搜索灵感、场景、角色、设定、伏笔或快速新建）',
    en: 'Open command palette (search entities or run quick actions)',
  },
  {
    keys: ['Ctrl', '\\'],
    zh: '展开 / 收起左侧工作区侧边栏',
    en: 'Toggle workspace sidebar',
  },
  {
    keys: ['Ctrl', 'Z'],
    zh: '撤销上一步大纲改动（最多 60 步）',
    en: 'Undo outline change (up to 60 steps)',
  },
  {
    keys: ['Ctrl', 'Y'],
    zh: '重做已撤销的大纲改动',
    en: 'Redo outline change',
  },
  {
    keys: ['Ctrl', ','],
    zh: '打开设置中心',
    en: 'Open settings',
  },
  {
    keys: ['Ctrl', 'S'],
    zh: '立即校验并落盘自动保存当前草稿',
    en: 'Flush auto-save immediately and confirm saved',
  },
  {
    keys: ['Ctrl', 'Shift', 'S'],
    zh: '保存命名里程碑快照（便于回看历史版本与双线对比）',
    en: 'Save a named milestone snapshot for history & comparison',
  },
  {
    keys: ['@', '[['],
    zh: '在场景细纲/备注中瞬时引用角色或设定（自动关联）',
    en: 'Mention characters or world entries inline with auto-linking',
  },
  {
    keys: ['Ctrl', '1'],
    zh: '切换到「全局灵感库」视图',
    en: 'Switch to Inspirations view',
  },
  {
    keys: ['Ctrl', '2'],
    zh: '切换到「场景」核心工作区（列表 / 场景线 / 画布）',
    en: 'Switch to Scenes workspace (library / matrix / canvas)',
  },
  {
    keys: ['Ctrl', '3'],
    zh: '切换到「章节编排」视图',
    en: 'Switch to Chapters view',
  },
  {
    keys: ['Ctrl', '4'],
    zh: '切换到「角色关系」视图',
    en: 'Switch to Characters view',
  },
  {
    keys: ['Ctrl', '5'],
    zh: '切换到「设定地图」视图',
    en: 'Switch to Worldbuilding view',
  },
  {
    keys: ['Ctrl', '6'],
    zh: '切换到「伏笔坑位」视图',
    en: 'Switch to Foreshadowing view',
  },
  {
    keys: ['Ctrl', '7'],
    zh: '切换到「剧情分支与挑拣合并」视图',
    en: 'Switch to Branches & selective merge view',
  },
  {
    keys: ['Esc'],
    zh: '关闭当前弹窗 / 场景工作台 / 取消画布连线模式',
    en: 'Close active modal / scene workbench / cancel canvas linking',
  },
];

export const ShortcutsSettingsTab: React.FC = () => {
  const { isEn, tr } = useI18n();

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        {SHORTCUTS.map((sc, i) => (
          <div
            key={i}
            className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-lg"
            style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
          >
            <span>{isEn ? sc.en : sc.zh}</span>
            <div className="flex items-center gap-1 shrink-0">
              {sc.keys.map((k, ki) => (
                <React.Fragment key={k}>
                  {sc.keys[0] === '@' && ki === 1 && (
                    <span className="text-[10.5px] px-0.5" style={{ color: 'var(--text-faint)' }}>
                      {tr('或', 'or')}
                    </span>
                  )}
                  <kbd
                    className="px-2 py-0.5 rounded font-mono-code text-[11px] font-semibold"
                    style={{
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-strong)',
                    }}
                  >
                    {k}
                  </kbd>
                </React.Fragment>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div
        className="rounded-xl p-4 text-center space-y-1"
        style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
      >
        <div className="font-serif-editorial font-bold text-sm">
          {tr('墨枝 InkBranch v1.3', 'InkBranch v1.3')}
        </div>
        <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
          {tr(
            '个人定制长篇小说大纲、场景编排与多剧情线 Git 创作工作台',
            'Long-form novel outliner, scene matrix, worldbuilding codex & multi-branch story workbench'
          )}
        </div>
      </div>
    </div>
  );
};
