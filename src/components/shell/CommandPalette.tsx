import React, { useEffect, useState } from 'react';
import {
  BookMarked,
  BookOpen,
  Command,
  Download,
  Flag,
  FolderKanban,
  GitCommitHorizontal,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { generateStoryBibleMarkdown } from '../../lib/markdownExport';
import { repoClient } from '../../lib/repoClient';
import { useInspirations } from '../../store/InspirationContext';
import { useNovelData, useWorkbenchUI } from '../../store/NovelContext';
import { useI18n, useSettings } from '../../store/SettingsContext';

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  collapsed: boolean;
  onOpenCommitModal: () => void;
}

interface QuickCommandItem {
  id: string;
  label: string;
  hint: string;
  icon: React.FC<{ className?: string; style?: React.CSSProperties }>;
  run: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  collapsed,
  onOpenCommitModal,
}) => {
  const { locale, isEn, tr } = useI18n();
  const { toggleSidebar, setSettingsOpen } = useSettings();
  const { items: inspirations, openQuickCapture } = useInspirations();
  const {
    repo,
    addPlotCard,
    addChapter,
    addCharacter,
    addWorldEntry,
    addForeshadowing,
  } = useNovelData();
  const {
    setViewMode,
    openScenesView,
    setInspector,
    setVaultModalOpen,
    notify,
  } = useWorkbenchUI();

  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!open) setSearchQuery('');
  }, [open]);

  if (!open || !repo) return null;

  const { data } = repo;
  const q = searchQuery.trim().toLowerCase();

  const plotHits = q
    ? data.plotCards.filter(
        (p) => p.title.toLowerCase().includes(q) || p.summary.toLowerCase().includes(q)
      )
    : [];
  const charHits = q
    ? data.characters.filter(
        (c) => c.name.toLowerCase().includes(q) || c.alias.toLowerCase().includes(q)
      )
    : [];
  const worldHits = q
    ? data.worldEntries.filter(
        (w) => w.title.toLowerCase().includes(q) || w.summary.toLowerCase().includes(q)
      )
    : [];
  const foreHits = q
    ? (data.foreshadowings ?? []).filter(
        (f) => f.title.toLowerCase().includes(q) || f.summary.toLowerCase().includes(q)
      )
    : [];
  const inspHits = q
    ? inspirations.filter(
        (i) =>
          !i.archived &&
          (i.title.toLowerCase().includes(q) ||
            i.content.toLowerCase().includes(q) ||
            i.tags.some((t) => t.toLowerCase().includes(q)))
      )
    : [];

  const quickCommands: QuickCommandItem[] = [
    {
      id: 'cmd-quick-insp',
      label: tr('随手记一条灵感（跨项目全局）', 'Quick capture inspiration (global)'),
      hint: 'Ctrl+Shift+N',
      icon: Sparkles,
      run: () => openQuickCapture(),
    },
    {
      id: 'cmd-new-unassigned-scene',
      label: tr('新建待安排场景（进游离池）', 'New unassigned scene'),
      hint: tr('场景库', 'Scenes'),
      icon: Plus,
      run: () => {
        openScenesView('list');
        addPlotCard({
          actId: '',
          trackId: '',
          title: tr('新待安排场景', 'New unassigned scene'),
        });
      },
    },
    {
      id: 'cmd-new-scene',
      label: tr('新建场景卡', 'New scene card'),
      hint: tr('场景线', 'Matrix'),
      icon: Layers,
      run: () => {
        openScenesView('timeline');
        addPlotCard();
      },
    },
    {
      id: 'cmd-new-chap',
      label: tr('新建章节', 'New chapter'),
      hint: tr('章节编排', 'Chapters'),
      icon: BookMarked,
      run: () => {
        setViewMode('chapters');
        addChapter();
      },
    },
    {
      id: 'cmd-new-char',
      label: tr('新建角色', 'New character'),
      hint: tr('角色关系', 'Characters'),
      icon: Users,
      run: () => {
        setViewMode('characters');
        addCharacter();
      },
    },
    {
      id: 'cmd-new-world',
      label: tr('新建设定词条', 'New world entry'),
      hint: tr('设定地图', 'World'),
      icon: BookOpen,
      run: () => {
        setViewMode('world');
        addWorldEntry();
      },
    },
    {
      id: 'cmd-new-fore',
      label: tr('新建伏笔 / 坑位', 'New foreshadowing thread'),
      hint: tr('伏笔坑位', 'Threads'),
      icon: Flag,
      run: () => {
        setViewMode('foreshadowing');
        addForeshadowing();
      },
    },
    {
      id: 'cmd-export-bible',
      label: tr(
        '导出整书设定集 & 写前未填坑复盘',
        'Export story bible & pre-writing checklist'
      ),
      hint: 'Markdown',
      icon: Download,
      run: () => {
        const md = generateStoryBibleMarkdown(data, repo.currentBranch, locale);
        const filename = isEn
          ? `${data.meta.title || 'Novel'}-StoryBible.md`
          : `${data.meta.title || '未命名作品'}-设定集与写前复盘.md`;
        void repoClient
          .exportMarkdown(repo.projectPath, md, filename)
          .then((savedPath) => {
            notify(
              savedPath
                ? tr(`已导出整书设定集：${savedPath}`, `Exported story bible: ${savedPath}`)
                : tr('已导出整书设定集 Markdown', 'Exported story bible Markdown'),
              'success'
            );
          })
          .catch(() => notify(tr('导出失败', 'Export failed'), 'error'));
      },
    },
    {
      id: 'cmd-commit',
      label: tr('提交剧情快照（Git Commit）', 'Commit story snapshot'),
      hint: 'Ctrl+S',
      icon: GitCommitHorizontal,
      run: onOpenCommitModal,
    },
    {
      id: 'cmd-vault',
      label: tr('切换 / 管理本地作品库（Vault）', 'Switch / manage novels'),
      hint: tr('作品库', 'Novels'),
      icon: FolderKanban,
      run: () => setVaultModalOpen(true),
    },
    {
      id: 'cmd-sidebar',
      label: collapsed
        ? tr('展开左侧工作区栏', 'Expand sidebar')
        : tr('收起左侧工作区栏', 'Collapse sidebar'),
      hint: 'Ctrl+\\',
      icon: collapsed ? PanelLeftOpen : PanelLeftClose,
      run: toggleSidebar,
    },
    {
      id: 'cmd-settings',
      label: tr('打开设置中心', 'Open settings'),
      hint: 'Ctrl+,',
      icon: Settings,
      run: () => setSettingsOpen(true),
    },
  ].filter(
    (c) => !q || c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q)
  );

  const totalMatches =
    quickCommands.length +
    plotHits.length +
    inspHits.length +
    charHits.length +
    worldHits.length +
    foreHits.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 pt-20 p-4 backdrop-blur-[3px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="paper-elevated rounded-2xl w-full max-w-xl overflow-hidden"
      >
        <div
          className="flex items-center gap-2.5 px-4 py-3.5 border-b"
          style={{ borderColor: 'var(--border-ink)' }}
        >
          <Command className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tr(
              '输入关键词检索灵感、场景、角色、设定，或执行快捷命令…',
              'Search materials, scenes, characters, world entries, or run commands…'
            )}
            className="flex-1 bg-transparent text-sm outline-none border-0 shadow-none"
            autoFocus
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
            title={tr('关闭', 'Close')}
          >
            <X className="w-4 h-4" style={{ color: 'var(--text-faint)' }} />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2.5 space-y-3 text-xs">
          {quickCommands.length > 0 && (
            <div>
              <div
                className="px-2 py-1 text-[10.5px] font-semibold"
                style={{ color: 'var(--text-faint)' }}
              >
                {tr('快捷命令', 'Quick commands')}
              </div>
              <div className="space-y-0.5">
                {quickCommands.map((cmd) => {
                  const Icon = cmd.icon;
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        setSearchQuery('');
                        cmd.run();
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] cursor-pointer transition"
                    >
                      <span className="flex items-center gap-2.5 font-medium">
                        <Icon
                          className="w-3.5 h-3.5"
                          style={{ color: 'var(--accent-indigo)' }}
                        />
                        {cmd.label}
                      </span>
                      <span
                        className="font-mono-code text-[10.5px]"
                        style={{ color: 'var(--text-faint)' }}
                      >
                        {cmd.hint}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {q && plotHits.length > 0 && (
            <div>
              <div
                className="px-2 py-1 text-[10.5px] font-semibold"
                style={{ color: 'var(--text-faint)' }}
              >
                {tr('场景', 'Scenes')}
              </div>
              {plotHits.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    openScenesView();
                    setInspector({ kind: 'plot', id: p.id });
                    onClose();
                  }}
                  className="block w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <div className="font-semibold">{p.title}</div>
                  <div className="truncate" style={{ color: 'var(--text-muted)' }}>
                    {p.summary}
                  </div>
                </button>
              ))}
            </div>
          )}

          {q && inspHits.length > 0 && (
            <div>
              <div
                className="px-2 py-1 text-[10.5px] font-semibold"
                style={{ color: 'var(--text-faint)' }}
              >
                {tr('全局灵感库（跨项目）', 'Global inspirations (cross-project)')}
              </div>
              {inspHits.slice(0, 8).map((insp) => (
                <button
                  key={insp.id}
                  type="button"
                  onClick={() => {
                    setViewMode('inspirations');
                    onClose();
                  }}
                  className="block w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <div className="font-semibold">
                    {insp.title || insp.content.slice(0, 24)}
                  </div>
                  <div className="truncate" style={{ color: 'var(--text-muted)' }}>
                    {insp.content}
                  </div>
                </button>
              ))}
            </div>
          )}

          {q && charHits.length > 0 && (
            <div>
              <div
                className="px-2 py-1 text-[10.5px] font-semibold"
                style={{ color: 'var(--text-faint)' }}
              >
                {tr('角色', 'Characters')}
              </div>
              {charHits.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setViewMode('characters');
                    setInspector({ kind: 'character', id: c.id });
                    onClose();
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] cursor-pointer flex items-center gap-2"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ background: c.color }}
                  />
                  <span className="font-semibold">{c.name}</span>
                  <span style={{ color: 'var(--text-muted)' }}>{c.alias}</span>
                </button>
              ))}
            </div>
          )}

          {q && worldHits.length > 0 && (
            <div>
              <div
                className="px-2 py-1 text-[10.5px] font-semibold"
                style={{ color: 'var(--text-faint)' }}
              >
                {tr('世界观设定', 'Worldbuilding')}
              </div>
              {worldHits.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    setViewMode('world');
                    setInspector({ kind: 'world', id: w.id });
                    onClose();
                  }}
                  className="block w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <div className="font-semibold">{w.title}</div>
                  <div className="truncate" style={{ color: 'var(--text-muted)' }}>
                    {w.summary}
                  </div>
                </button>
              ))}
            </div>
          )}

          {q && foreHits.length > 0 && (
            <div>
              <div
                className="px-2 py-1 text-[10.5px] font-semibold"
                style={{ color: 'var(--text-faint)' }}
              >
                {tr('伏笔与坑位', 'Foreshadowing threads')}
              </div>
              {foreHits.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setViewMode('foreshadowing');
                    onClose();
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] cursor-pointer flex items-center gap-2"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ background: f.color }}
                  />
                  <span className="font-semibold">{f.title}</span>
                  <span className="truncate" style={{ color: 'var(--text-muted)' }}>
                    {f.summary}
                  </span>
                </button>
              ))}
            </div>
          )}

          {q && totalMatches === 0 && (
            <p className="text-center py-6" style={{ color: 'var(--text-faint)' }}>
              {tr(
                `未找到与「${searchQuery}」相关的内容或命令`,
                `No matching items or commands for "${searchQuery}"`
              )}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
