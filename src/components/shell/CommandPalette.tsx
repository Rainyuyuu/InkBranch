import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookmarkCheck,
  BookMarked,
  BookOpen,
  Command,
  Download,
  Flag,
  FolderKanban,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  Sparkles,
  Trash2,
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

interface PaletteEntry {
  key: string;
  section: string;
  run: () => void;
  render: (active: boolean) => React.ReactNode;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  collapsed,
  onOpenCommitModal,
}) => {
  const { locale, isEn, tr } = useI18n();
  const { toggleSidebar, setSettingsOpen } = useSettings();
  const { items: inspirations, inspirationTrashRecords, openQuickCapture } = useInspirations();
  const {
    repo,
    addPlotCard,
    addChapter,
    addCharacter,
    addWorldEntry,
    addForeshadowing,
    bookTrashRecords,
  } = useNovelData();
  const {
    setViewMode,
    openScenesView,
    setInspector,
    focusViewItem,
    setVaultModalOpen,
    setTrashModalOpen,
    notify,
  } = useWorkbenchUI();

  const [searchQuery, setSearchQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (!open) {
      setSearchQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  const data = repo?.data;
  const q = searchQuery.trim().toLowerCase();
  const totalTrashCount = bookTrashRecords.length + inspirationTrashRecords.length;

  const entries = useMemo<PaletteEntry[]>(() => {
    if (!repo || !data) return [];
    const list: PaletteEntry[] = [];

    const quickCommands = [
      {
        id: 'cmd-dashboard',
        label: tr('打开全书统计看板', 'Open book analytics dashboard'),
        hint: 'Ctrl+9',
        keywords: '统计 看板 仪表盘 字数 进度 趋势 打卡 dashboard stats analytics progress',
        icon: BarChart3,
        run: () => setViewMode('dashboard'),
      },
      {
        id: 'cmd-quick-insp',
        label: tr('随手记一条灵感（跨作品全局）', 'Quick capture inspiration (global)'),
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
            title: tr('新待安排情节', 'New unassigned plot'),
          });
        },
      },
      {
        id: 'cmd-new-scene',
        label: tr('新建情节卡', 'New plot card'),
        hint: tr('剧情画布', 'Plot canvas'),
        icon: Layers,
        run: () => {
          openScenesView('canvas');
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
        label: tr('保存历史里程碑快照', 'Save milestone snapshot'),
        hint: 'Ctrl+Shift+S',
        icon: BookmarkCheck,
        run: onOpenCommitModal,
      },
      {
        id: 'cmd-vault',
        label: tr('切换 / 管理我的作品（书架）', 'Switch / manage books'),
        hint: tr('书架', 'Books'),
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
        id: 'cmd-trash',
        label: tr('打开废稿箱', 'Open Trash & Scraps'),
        hint:
          totalTrashCount > 0
            ? tr(`${totalTrashCount} 条废稿`, `${totalTrashCount} items`)
            : tr('废稿箱', 'Trash'),
        keywords: '废稿箱 回收站 恢复 还原 trash scraps recycle restore',
        icon: Trash2,
        run: () => setTrashModalOpen(true),
      },
      {
        id: 'cmd-settings',
        label: tr('打开设置中心', 'Open settings'),
        hint: 'Ctrl+,',
        icon: Settings,
        run: () => setSettingsOpen(true),
      },
    ].filter(
      (c) =>
        !q ||
        c.label.toLowerCase().includes(q) ||
        c.hint.toLowerCase().includes(q) ||
        ('keywords' in c && typeof c.keywords === 'string' && c.keywords.toLowerCase().includes(q))
    );

    const cmdSection = tr('快捷命令', 'Quick commands');
    for (const cmd of quickCommands) {
      const Icon = cmd.icon;
      list.push({
        key: cmd.id,
        section: cmdSection,
        run: cmd.run,
        render: () => (
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="flex items-center gap-2.5 font-medium truncate">
              <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
              <span className="truncate">{cmd.label}</span>
            </span>
            <span className="font-mono-code text-[10.5px] shrink-0" style={{ color: 'var(--text-faint)' }}>
              {cmd.hint}
            </span>
          </div>
        ),
      });
    }

    if (q) {
      const plotSection = tr('场景', 'Scenes');
      for (const p of data.plotCards) {
        if (p.title.toLowerCase().includes(q) || p.summary.toLowerCase().includes(q)) {
          list.push({
            key: `plot-${p.id}`,
            section: plotSection,
            run: () => {
              openScenesView();
              setInspector({ kind: 'plot', id: p.id });
            },
            render: () => (
              <div className="w-full text-left">
                <div className="font-semibold truncate">{p.title}</div>
                {p.summary && (
                  <div className="truncate" style={{ color: 'var(--text-muted)' }}>
                    {p.summary}
                  </div>
                )}
              </div>
            ),
          });
        }
      }

      const inspSection = tr('全局灵感库（跨作品）', 'Global inspirations (cross-book)');
      let inspHitCount = 0;
      for (const insp of inspirations) {
        if (inspHitCount >= 8) break;
        if (
          !insp.archived &&
          (insp.title.toLowerCase().includes(q) ||
            insp.content.toLowerCase().includes(q) ||
            insp.tags.some((t) => t.toLowerCase().includes(q)))
        ) {
          inspHitCount++;
          list.push({
            key: `insp-${insp.id}`,
            section: inspSection,
            run: () => {
              setViewMode('inspirations');
              focusViewItem('inspiration', insp.id);
            },
            render: () => (
              <div className="w-full text-left">
                <div className="font-semibold truncate">
                  {insp.title || insp.content.slice(0, 24)}
                </div>
                <div className="truncate" style={{ color: 'var(--text-muted)' }}>
                  {insp.content}
                </div>
              </div>
            ),
          });
        }
      }

      const charSection = tr('角色', 'Characters');
      for (const c of data.characters) {
        if (c.name.toLowerCase().includes(q) || c.alias.toLowerCase().includes(q)) {
          list.push({
            key: `char-${c.id}`,
            section: charSection,
            run: () => {
              setViewMode('characters');
              setInspector({ kind: 'character', id: c.id });
            },
            render: () => (
              <div className="flex items-center gap-2 w-full text-left">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: c.color }} />
                <span className="font-semibold">{c.name}</span>
                <span className="truncate" style={{ color: 'var(--text-muted)' }}>
                  {c.alias}
                </span>
              </div>
            ),
          });
        }
      }

      const worldSection = tr('世界观设定', 'Worldbuilding');
      for (const w of data.worldEntries) {
        if (w.title.toLowerCase().includes(q) || w.summary.toLowerCase().includes(q)) {
          list.push({
            key: `world-${w.id}`,
            section: worldSection,
            run: () => {
              setViewMode('world');
              setInspector({ kind: 'world', id: w.id });
            },
            render: () => (
              <div className="w-full text-left">
                <div className="font-semibold truncate">{w.title}</div>
                {w.summary && (
                  <div className="truncate" style={{ color: 'var(--text-muted)' }}>
                    {w.summary}
                  </div>
                )}
              </div>
            ),
          });
        }
      }

      const foreSection = tr('伏笔与坑位', 'Foreshadowing threads');
      for (const f of data.foreshadowings ?? []) {
        if (f.title.toLowerCase().includes(q) || f.summary.toLowerCase().includes(q)) {
          list.push({
            key: `fore-${f.id}`,
            section: foreSection,
            run: () => {
              setViewMode('foreshadowing');
              focusViewItem('foreshadowing', f.id);
            },
            render: () => (
              <div className="flex items-center gap-2 w-full text-left">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: f.color }} />
                <span className="font-semibold shrink-0">{f.title}</span>
                <span className="truncate" style={{ color: 'var(--text-muted)' }}>
                  {f.summary}
                </span>
              </div>
            ),
          });
        }
      }
    }

    return list;
  }, [
    addChapter,
    addCharacter,
    addForeshadowing,
    addPlotCard,
    addWorldEntry,
    collapsed,
    data,
    focusViewItem,
    inspirations,
    isEn,
    locale,
    notify,
    onOpenCommitModal,
    openQuickCapture,
    openScenesView,
    q,
    repo,
    setInspector,
    setSettingsOpen,
    setTrashModalOpen,
    setVaultModalOpen,
    setViewMode,
    toggleSidebar,
    totalTrashCount,
    tr,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [q, open]);

  useEffect(() => {
    const el = itemRefs.current[activeIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex]);

  if (!open || !repo) return null;

  const executeEntry = (entry: PaletteEntry | undefined) => {
    if (!entry) return;
    onClose();
    setSearchQuery('');
    entry.run();
  };

  // Group entries preserving global flat index
  const groupedSections: { title: string; items: { entry: PaletteEntry; idx: number }[] }[] = [];
  entries.forEach((entry, idx) => {
    const last = groupedSections[groupedSections.length - 1];
    if (last && last.title === entry.section) {
      last.items.push({ entry, idx });
    } else {
      groupedSections.push({ title: entry.section, items: [{ entry, idx }] });
    }
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 pt-16 sm:pt-20 p-4 backdrop-blur-[3px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={tr('全局搜索与命令面板', 'Global search and command palette')}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="paper-elevated rounded-2xl w-full max-w-xl max-h-[82vh] flex flex-col overflow-hidden"
      >
        <div
          className="flex items-center gap-2.5 px-4 py-3.5 border-b shrink-0"
          style={{ borderColor: 'var(--border-ink)' }}
        >
          <Command className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (entries.length === 0) return;
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => (i + 1) % entries.length);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => (i - 1 + entries.length) % entries.length);
              } else if (e.key === 'Enter') {
                e.preventDefault();
                executeEntry(entries[activeIndex] ?? entries[0]);
              }
            }}
            placeholder={tr(
              '输入关键词检索灵感、场景、角色、设定、伏笔，或用 ↑↓ / Enter 执行命令…',
              'Search inspirations, scenes, characters, world, clues, or use ↑↓ / Enter…'
            )}
            className="flex-1 bg-transparent text-sm outline-none border-0 shadow-none"
            autoFocus
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
            title={tr('关闭', 'Close')}
            aria-label={tr('关闭', 'Close')}
          >
            <X className="w-4 h-4" style={{ color: 'var(--text-faint)' }} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-3 text-xs">
          {groupedSections.map((sec) => (
            <div key={sec.title}>
              <div
                className="px-2 py-1 text-[10.5px] font-semibold"
                style={{ color: 'var(--text-faint)' }}
              >
                {sec.title}
              </div>
              <div className="space-y-0.5">
                {sec.items.map(({ entry, idx }) => {
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={entry.key}
                      ref={(el) => {
                        itemRefs.current[idx] = el;
                      }}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => executeEntry(entry)}
                      className="w-full flex items-center px-3 py-2 rounded-xl cursor-pointer transition"
                      style={{
                        background: isActive ? 'var(--accent-indigo-soft)' : 'transparent',
                        color: isActive ? 'var(--accent-text)' : 'var(--text-ink)',
                      }}
                    >
                      {entry.render(isActive)}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {q && entries.length === 0 && (
            <p className="text-center py-6" style={{ color: 'var(--text-faint)' }}>
              {tr(
                `未找到与「${searchQuery}」相关的内容或命令`,
                `No matching items or commands for "${searchQuery}"`
              )}
            </p>
          )}
        </div>

        <div
          className="px-4 py-2 border-t flex items-center justify-between text-[10.5px] shrink-0"
          style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
        >
          <span>{tr('↑ / ↓ 选择 · Enter 执行 · Esc 关闭', '↑ / ↓ Navigate · Enter Run · Esc Close')}</span>
          <span>{tr(`${entries.length} 项匹配`, `${entries.length} results`)}</span>
        </div>
      </div>
    </div>
  );
};
