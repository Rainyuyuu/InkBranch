import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  BookMarked,
  BookOpen,
  Check,
  ClipboardCopy,
  ClipboardPaste,
  Command,
  Copy,
  FileEdit,
  Flag,
  FolderOpen,
  GitCommitHorizontal,
  GitFork,
  Inbox,
  Layers,
  LayoutList,
  Moon,
  Network,
  Plus,
  Redo2,
  Scissors,
  Settings,
  Sparkles,
  Sun,
  TextSelect,
  Trash2,
  Undo2,
  Users,
} from 'lucide-react';
import { formatSceneOutlineForWriting, isSceneUnassigned } from '../lib/storyAnalytics';
import { useConfirm } from './ConfirmDialog';
import { useInspirations } from '../store/InspirationContext';
import { useNovel } from '../store/NovelContext';
import { useSettings } from '../store/SettingsContext';
import type { PlotCard } from '../types/novel';

export type ContextMenuItem =
  | {
      type: 'divider';
    }
  | {
      type?: 'action';
      label: string;
      shortcut?: string;
      icon?: React.ReactNode;
      danger?: boolean;
      disabled?: boolean;
      active?: boolean;
      onClick: () => void;
    };

interface ContextMenuState {
  x: number;
  y: number;
  header?: string;
  items: ContextMenuItem[];
}

interface ContextMenuContextValue {
  openContextMenu: (
    e: React.MouseEvent,
    items: ContextMenuItem[],
    header?: string
  ) => void;
  closeContextMenu: () => void;
}

const ContextMenuContext = createContext<ContextMenuContextValue | null>(null);

export const ContextMenuProvider: React.FC<{
  children: React.ReactNode;
  onOpenCommandPalette?: () => void;
  onOpenCommitModal?: () => void;
}> = ({ children, onOpenCommandPalette, onOpenCommitModal }) => {
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const menuRef = useRef<HTMLDivElement | null>(null);

  const {
    repo,
    viewMode,
    sceneSubView,
    setSceneSubView,
    addPlotCard,
    addChapter,
    addCharacter,
    addWorldEntry,
    addForeshadowing,
    canUndo,
    canRedo,
    undo,
    redo,
    notify,
  } = useNovel();
  const { openQuickCapture, storageDir, revealFolder } = useInspirations();
  const { isDark, cycleLightDark, setSettingsOpen } = useSettings();

  const closeContextMenu = useCallback(() => {
    setMenu(null);
  }, []);

  const openContextMenu = useCallback(
    (e: React.MouseEvent, items: ContextMenuItem[], header?: string) => {
      e.preventDefault();
      e.stopPropagation();
      if (items.length === 0) return;
      setMenu({
        x: e.clientX,
        y: e.clientY,
        header,
        items,
      });
    },
    []
  );

  // Clamp position inside viewport after render
  useLayoutEffect(() => {
    if (!menu) return;
    const el = menuRef.current;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = el ? el.offsetWidth : 220;
    const h = el ? el.offsetHeight : 260;
    const pad = 10;
    const left = Math.max(pad, Math.min(menu.x, vw - w - pad));
    const top = Math.max(pad, Math.min(menu.y, vh - h - pad));
    setPos({ left, top });
  }, [menu]);

  // Dismiss on outside click, escape, scroll, or resize
  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      setMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(null);
    };
    const onDismiss = () => setMenu(null);

    window.addEventListener('mousedown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onDismiss);
    window.addEventListener('wheel', onDismiss, { passive: true });
    return () => {
      window.removeEventListener('mousedown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onDismiss);
      window.removeEventListener('wheel', onDismiss);
    };
  }, [menu]);

  // Global fallback contextmenu handler so raw browser menu never leaks out
  useEffect(() => {
    const handleGlobalContextMenu = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      e.preventDefault();

      const target = e.target as HTMLElement | null;
      const editable = target?.closest('input, textarea, [contenteditable="true"]') as
        | HTMLInputElement
        | HTMLTextAreaElement
        | HTMLElement
        | null;

      // Case 1: Inside text input / textarea
      if (
        editable &&
        (editable.tagName === 'TEXTAREA' ||
          (editable.tagName === 'INPUT' &&
            !['checkbox', 'radio', 'color', 'range', 'file', 'button', 'submit'].includes(
              (editable as HTMLInputElement).type
            )) ||
          editable.isContentEditable)
      ) {
        const isInputEl = editable.tagName === 'INPUT' || editable.tagName === 'TEXTAREA';
        const inputEl = isInputEl ? (editable as HTMLInputElement | HTMLTextAreaElement) : null;
        const selStart = inputEl?.selectionStart ?? 0;
        const selEnd = inputEl?.selectionEnd ?? 0;
        const selectedText = inputEl
          ? inputEl.value.slice(selStart, selEnd)
          : window.getSelection()?.toString() || '';

        const items: ContextMenuItem[] = [
          {
            label: '剪切',
            shortcut: 'Ctrl+X',
            icon: <Scissors className="w-3.5 h-3.5" />,
            disabled: !selectedText,
            onClick: () => {
              editable.focus();
              if (selectedText) {
                void navigator.clipboard.writeText(selectedText).catch(() => {});
                if (inputEl) {
                  const start = inputEl.selectionStart ?? 0;
                  const end = inputEl.selectionEnd ?? start;
                  const nextVal = inputEl.value.slice(0, start) + inputEl.value.slice(end);
                  const proto =
                    inputEl.tagName === 'TEXTAREA'
                      ? window.HTMLTextAreaElement.prototype
                      : window.HTMLInputElement.prototype;
                  const desc = Object.getOwnPropertyDescriptor(proto, 'value');
                  if (desc?.set) {
                    Reflect.apply(desc.set, inputEl, [nextVal]);
                    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
                    inputEl.setSelectionRange(start, start);
                  }
                }
              }
            },
          },
          {
            label: '复制',
            shortcut: 'Ctrl+C',
            icon: <ClipboardCopy className="w-3.5 h-3.5" />,
            disabled: !selectedText,
            onClick: () => {
              editable.focus();
              if (selectedText) {
                void navigator.clipboard.writeText(selectedText).catch(() => {});
              }
            },
          },
          {
            label: '粘贴',
            shortcut: 'Ctrl+V',
            icon: <ClipboardPaste className="w-3.5 h-3.5" />,
            onClick: () => {
              editable.focus();
              void (async () => {
                try {
                  const text = await navigator.clipboard.readText();
                  if (text && inputEl) {
                    const start = inputEl.selectionStart ?? inputEl.value.length;
                    const end = inputEl.selectionEnd ?? start;
                    const nextVal =
                      inputEl.value.slice(0, start) + text + inputEl.value.slice(end);
                    const proto =
                      inputEl.tagName === 'TEXTAREA'
                        ? window.HTMLTextAreaElement.prototype
                        : window.HTMLInputElement.prototype;
                    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
                    if (desc?.set) {
                      Reflect.apply(desc.set, inputEl, [nextVal]);
                      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
                      inputEl.setSelectionRange(start + text.length, start + text.length);
                    }
                  }
                } catch {
                  // Clipboard read denied
                }
              })();
            },
          },
          {
            label: '全选',
            shortcut: 'Ctrl+A',
            icon: <TextSelect className="w-3.5 h-3.5" />,
            onClick: () => {
              editable.focus();
              if (inputEl) {
                inputEl.select();
              } else {
                const selection = window.getSelection();
                if (selection) {
                  const range = document.createRange();
                  range.selectNodeContents(editable);
                  selection.removeAllRanges();
                  selection.addRange(range);
                }
              }
            },
          },
        ];

        if (selectedText.trim()) {
          items.push(
            { type: 'divider' },
            {
              label: '将选中内容存为全局灵感',
              icon: <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
              onClick: () => {
                openQuickCapture({
                  content: selectedText.trim(),
                  bookScope: repo?.data.meta.title || '',
                });
              },
            }
          );
        }

        setMenu({ x: e.clientX, y: e.clientY, header: '文本编辑', items });
        return;
      }

      // Case 2: Non-editable text selection on page
      const pageSelection = window.getSelection()?.toString().trim() || '';
      const pageItems: ContextMenuItem[] = [];
      let header = '墨枝工作台';

      if (pageSelection) {
        pageItems.push(
          {
            label: '复制选中文字',
            shortcut: 'Ctrl+C',
            icon: <ClipboardCopy className="w-3.5 h-3.5" />,
            onClick: () => {
              void navigator.clipboard.writeText(pageSelection).then(() => {
                notify('已复制选中文字', 'success');
              });
            },
          },
          {
            label: '将选中内容存为全局灵感',
            icon: <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
            onClick: () => {
              openQuickCapture({
                content: pageSelection,
                bookScope: repo?.data.meta.title || '',
              });
            },
          },
          { type: 'divider' }
        );
      }

      // Page-aware primary actions
      if (viewMode === 'inspirations') {
        header = '全局灵感库';
        pageItems.push({
          label: '记一条新灵感',
          shortcut: 'Ctrl+Shift+N',
          icon: <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
          onClick: () => openQuickCapture(),
        });
        if (storageDir) {
          pageItems.push({
            label: '在资源管理器中打开灵感目录',
            icon: <FolderOpen className="w-3.5 h-3.5" />,
            onClick: () => void revealFolder(),
          });
        }
      } else if (viewMode === 'scenes') {
        header = '场景工作区';
        pageItems.push(
          {
            label: '新建待安排场景（进游离池）',
            icon: <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
            onClick: () => addPlotCard({ actId: '', trackId: '', title: '新待安排场景' }),
          },
          {
            label: '新建场景',
            icon: <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
            onClick: () => addPlotCard(),
          },
          { type: 'divider' },
          {
            label: '切换：场景库 · 列表',
            active: sceneSubView === 'list',
            icon: <LayoutList className="w-3.5 h-3.5" />,
            onClick: () => setSceneSubView('list'),
          },
          {
            label: '切换：场景线 · 网格',
            active: sceneSubView === 'timeline',
            icon: <Layers className="w-3.5 h-3.5" />,
            onClick: () => setSceneSubView('timeline'),
          },
          {
            label: '切换：场景画布 · 连线',
            active: sceneSubView === 'canvas',
            icon: <Network className="w-3.5 h-3.5" />,
            onClick: () => setSceneSubView('canvas'),
          }
        );
      } else if (viewMode === 'chapters') {
        header = '章节编排';
        pageItems.push(
          {
            label: '新建章节',
            icon: <BookMarked className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
            onClick: () => addChapter(),
          },
          {
            label: '新建待安排场景',
            icon: <Plus className="w-3.5 h-3.5" />,
            onClick: () => addPlotCard({ actId: '', trackId: '', title: '新待安排场景' }),
          }
        );
      } else if (viewMode === 'characters') {
        header = '角色关系';
        pageItems.push({
          label: '新建角色',
          icon: <Users className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
          onClick: () => addCharacter(),
        });
      } else if (viewMode === 'world') {
        header = '设定地图';
        pageItems.push({
          label: '新建设定词条',
          icon: <BookOpen className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
          onClick: () => addWorldEntry(),
        });
      } else if (viewMode === 'foreshadowing') {
        header = '伏笔坑位';
        pageItems.push({
          label: '新建伏笔坑位',
          icon: <Flag className="w-3.5 h-3.5" style={{ color: 'var(--accent-vermilion)' }} />,
          onClick: () => addForeshadowing(),
        });
      } else if (viewMode === 'branches') {
        header = '剧情分支';
        if (onOpenCommitModal) {
          pageItems.push({
            label: '提交剧情快照（Git Commit）',
            shortcut: 'Ctrl+S',
            icon: <GitCommitHorizontal className="w-3.5 h-3.5" />,
            onClick: onOpenCommitModal,
          });
        }
      }

      // Common workspace shortcuts
      pageItems.push({ type: 'divider' });
      if (viewMode !== 'inspirations') {
        pageItems.push({
          label: '随手记一条灵感',
          shortcut: 'Ctrl+Shift+N',
          icon: <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
          onClick: () => openQuickCapture(),
        });
      }
      pageItems.push(
        {
          label: '撤销大纲改动',
          shortcut: 'Ctrl+Z',
          icon: <Undo2 className="w-3.5 h-3.5" />,
          disabled: !canUndo,
          onClick: undo,
        },
        {
          label: '重做大纲改动',
          shortcut: 'Ctrl+Y',
          icon: <Redo2 className="w-3.5 h-3.5" />,
          disabled: !canRedo,
          onClick: redo,
        }
      );
      if (onOpenCommandPalette) {
        pageItems.push({
          label: '打开全局命令面板',
          shortcut: 'Ctrl+K',
          icon: <Command className="w-3.5 h-3.5" />,
          onClick: onOpenCommandPalette,
        });
      }
      pageItems.push(
        { type: 'divider' },
        {
          label: isDark ? '切换为浅色外观' : '切换为深色外观',
          icon: isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />,
          onClick: cycleLightDark,
        },
        {
          label: '打开设置中心',
          shortcut: 'Ctrl+,',
          icon: <Settings className="w-3.5 h-3.5" />,
          onClick: () => setSettingsOpen(true),
        }
      );

      setMenu({ x: e.clientX, y: e.clientY, header, items: pageItems });
    };

    window.addEventListener('contextmenu', handleGlobalContextMenu);
    return () => window.removeEventListener('contextmenu', handleGlobalContextMenu);
  }, [
    addChapter,
    addCharacter,
    addForeshadowing,
    addPlotCard,
    addWorldEntry,
    canRedo,
    canUndo,
    cycleLightDark,
    isDark,
    notify,
    onOpenCommandPalette,
    onOpenCommitModal,
    openQuickCapture,
    redo,
    repo?.data.meta.title,
    revealFolder,
    sceneSubView,
    setSceneSubView,
    setSettingsOpen,
    storageDir,
    undo,
    viewMode,
  ]);

  return (
    <ContextMenuContext.Provider value={{ openContextMenu, closeContextMenu }}>
      {children}

      {menu && (
        <div
          ref={menuRef}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          className="fixed z-[100] min-w-[208px] max-w-[280px] rounded-xl p-1.5 paper-elevated select-none"
          style={{
            left: pos.left,
            top: pos.top,
          }}
        >
          {menu.header && (
            <div
              className="px-2.5 py-1 text-[10.5px] font-semibold truncate border-b mb-1"
              style={{ color: 'var(--text-faint)', borderColor: 'var(--border-ink)' }}
            >
              {menu.header}
            </div>
          )}

          <div className="space-y-0.5">
            {menu.items.map((item, idx) => {
              if (item.type === 'divider') {
                return (
                  <div
                    key={`div-${idx}`}
                    className="my-1 border-t"
                    style={{ borderColor: 'var(--border-ink)' }}
                  />
                );
              }
              return (
                <button
                  key={`${item.label}-${idx}`}
                  type="button"
                  disabled={item.disabled}
                  onClick={() => {
                    if (item.disabled) return;
                    setMenu(null);
                    item.onClick();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-xs text-left transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed hover:bg-[var(--bg-hover)]"
                  style={{
                    color: item.danger
                      ? 'var(--accent-vermilion)'
                      : item.active
                        ? 'var(--accent-indigo)'
                        : 'var(--text-ink)',
                    background: item.active ? 'var(--accent-indigo-soft)' : undefined,
                    fontWeight: item.active ? 600 : 400,
                  }}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="shrink-0 opacity-85">{item.icon}</span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.shortcut && (
                    <kbd
                      className="font-mono-code text-[10px] shrink-0"
                      style={{ color: 'var(--text-faint)' }}
                    >
                      {item.shortcut}
                    </kbd>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </ContextMenuContext.Provider>
  );
};

export function useContextMenu(): ContextMenuContextValue {
  const ctx = useContext(ContextMenuContext);
  if (!ctx) throw new Error('useContextMenu must be used within ContextMenuProvider');
  return ctx;
}

/**
 * 统一的「场景卡」右键菜单，供场景库、场景线、场景画布、待安排池等所有场景卡片复用
 */
export function useSceneContextMenu() {
  const confirm = useConfirm();
  const { openContextMenu } = useContextMenu();
  const {
    repo,
    setInspector,
    updatePlotCard,
    deletePlotCard,
    openWhatIfModal,
    notify,
  } = useNovel();
  const { openQuickCapture } = useInspirations();

  return useCallback(
    (e: React.MouseEvent, card: PlotCard, extraItems?: ContextMenuItem[]) => {
      const data = repo?.data;
      if (!data) return;
      const unassigned = isSceneUnassigned(card, data);

      const items: ContextMenuItem[] = [
        {
          label: '打开场景工作台',
          icon: <FileEdit className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
          onClick: () => setInspector({ kind: 'plot', id: card.id }),
        },
        {
          label: '复制细纲去写作软件',
          icon: <Copy className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
          onClick: () => {
            const text = formatSceneOutlineForWriting(card, data);
            void navigator.clipboard
              .writeText(text)
              .then(() => notify(`已复制「${card.title}」细纲单`, 'success'))
              .catch(() => notify('复制失败，请检查剪贴板权限', 'error'));
          },
        },
        ...(extraItems && extraItems.length > 0 ? [{ type: 'divider' as const }, ...extraItems] : []),
        { type: 'divider' },
        {
          label: '状态：细纲',
          active: card.status === 'draft',
          icon: <Check className="w-3.5 h-3.5" />,
          onClick: () => updatePlotCard(card.id, { status: 'draft' }),
        },
        {
          label: '状态：已写完',
          active: card.status === 'locked',
          icon: <Check className="w-3.5 h-3.5" style={{ color: 'var(--accent-sage)' }} />,
          onClick: () => updatePlotCard(card.id, { status: 'locked' }),
        },
        {
          label: '状态：弃稿',
          active: card.status === 'cut',
          icon: <Check className="w-3.5 h-3.5" />,
          onClick: () => updatePlotCard(card.id, { status: 'cut' }),
        },
        ...(!unassigned
          ? [
              {
                label: '退回待安排池（取消排期）',
                icon: <Inbox className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
                onClick: () => {
                  updatePlotCard(card.id, { actId: '', trackId: '' });
                  notify(`已将「${card.title}」移入待安排池`, 'info');
                },
              } as ContextMenuItem,
            ]
          : []),
        { type: 'divider' },
        {
          label: '从这里分叉平行剧情线',
          icon: <GitFork className="w-3.5 h-3.5" style={{ color: 'var(--accent-vermilion)' }} />,
          onClick: () =>
            openWhatIfModal(card.title, `alt/${card.title.slice(0, 10) || 'branch'}`),
        },
        {
          label: '抽存素材到全局灵感库',
          icon: <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
          onClick: () =>
            openQuickCapture({
              title: card.title,
              content: [card.summary, card.notes].filter(Boolean).join('\n\n'),
              tags: [...card.tags],
              bookScope: data.meta.title,
            }),
        },
        { type: 'divider' },
        {
          label: '删除场景',
          danger: true,
          icon: <Trash2 className="w-3.5 h-3.5" />,
          onClick: () => {
            void confirm({
              title: '删除场景',
              message: `确定删除场景「${card.title}」吗？`,
              confirmText: '删除',
              danger: true,
            }).then((ok) => {
              if (ok) deletePlotCard(card.id);
            });
          },
        },
      ];

      openContextMenu(e, items, `场景：${card.title}`);
    },
    [
      confirm,
      deletePlotCard,
      notify,
      openContextMenu,
      openQuickCapture,
      openWhatIfModal,
      repo?.data,
      setInspector,
      updatePlotCard,
    ]
  );
}
