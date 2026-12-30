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
  BarChart2,
  BookMarked,
  BookOpen,
  Check,
  ClipboardCopy,
  ClipboardPaste,
  Command,
  Copy,
  CopyPlus,
  FileEdit,
  Flag,
  FolderOpen,
  GitCommitHorizontal,
  GitCompare,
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
import { suggestWhatIfBranchName } from '../lib/storyConstants';
import { getVariantGroupMembers } from '../lib/textDiff';
import { useInspirations } from '../store/InspirationContext';
import { useNovel } from '../store/NovelContext';
import { useI18n, useSettings } from '../store/SettingsContext';
import type { PlotCard } from '../types/novel';
import { useConfirm } from './ConfirmDialog';

function setReactInputValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  nextVal: string
): void {
  const proto =
    el.tagName === 'TEXTAREA'
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
  Reflect.set(proto, 'value', nextVal, el);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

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

  const { tr } = useI18n();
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

  // Clamp position inside the containing viewport (Obsidian root leaf or browser window)
  // and flip upward/leftward when near bottom/right edges so items are never clipped.
  useLayoutEffect(() => {
    if (!menu) return;
    const el = menuRef.current;
    const rootEl = el?.closest('.inkbranch-obsidian-root');
    const rootRect = rootEl ? rootEl.getBoundingClientRect() : null;

    const originX = rootRect ? rootRect.left : 0;
    const originY = rootRect ? rootRect.top : 0;
    const boundW = rootRect ? rootRect.width : window.innerWidth;
    const boundH = rootRect ? rootRect.height : window.innerHeight;

    const localX = menu.x - originX;
    const localY = menu.y - originY;

    const pad = 10;
    const maxH = Math.max(160, boundH - pad * 2);
    const w = el ? el.offsetWidth : 220;
    const h = el ? Math.min(el.offsetHeight, maxH) : 260;

    const preferredLeft = localX + w + pad > boundW ? localX - w : localX;
    const preferredTop = localY + h + pad > boundH ? localY - h : localY;

    const left = Math.max(pad, Math.min(preferredLeft, Math.max(pad, boundW - w - pad)));
    const top = Math.max(pad, Math.min(preferredTop, Math.max(pad, boundH - h - pad)));
    setPos({ left, top });
  }, [menu]);

  // Dismiss on outside click, escape, scroll outside menu, or resize
  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      setMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(null);
    };
    const onWheel = (e: WheelEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      setMenu(null);
    };
    const onDismiss = () => setMenu(null);

    window.addEventListener('mousedown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onDismiss);
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      window.removeEventListener('mousedown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onDismiss);
      window.removeEventListener('wheel', onWheel);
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
            label: tr('剪切', 'Cut'),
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
                  setReactInputValue(inputEl, nextVal);
                  inputEl.setSelectionRange(start, start);
                }
              }
            },
          },
          {
            label: tr('复制', 'Copy'),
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
            label: tr('粘贴', 'Paste'),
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
                    setReactInputValue(inputEl, nextVal);
                    inputEl.setSelectionRange(start + text.length, start + text.length);
                  }
                } catch {
                  // Clipboard read denied
                }
              })();
            },
          },
          {
            label: tr('全选', 'Select all'),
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
              label: tr('将选中内容存为全局灵感', 'Save selection to inspirations'),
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

        setMenu({ x: e.clientX, y: e.clientY, header: tr('文本编辑', 'Text editing'), items });
        return;
      }

      // Case 2: Non-editable text selection on page
      const pageSelection = window.getSelection()?.toString().trim() || '';
      const pageItems: ContextMenuItem[] = [];
      let header = tr('墨枝工作台', 'InkBranch workbench');

      if (pageSelection) {
        pageItems.push(
          {
            label: tr('复制选中文字', 'Copy selected text'),
            shortcut: 'Ctrl+C',
            icon: <ClipboardCopy className="w-3.5 h-3.5" />,
            onClick: () => {
              void navigator.clipboard.writeText(pageSelection).then(() => {
                notify(tr('已复制选中文字', 'Copied selected text'), 'success');
              });
            },
          },
          {
            label: tr('将选中内容存为全局灵感', 'Save selection to inspirations'),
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
        header = tr('全局灵感库', 'Global inspirations');
        pageItems.push({
          label: tr('记一条新灵感', 'Capture new spark'),
          shortcut: 'Ctrl+Shift+N',
          icon: <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
          onClick: () => {
            openQuickCapture();
          },
        });
        if (storageDir) {
          pageItems.push({
            label: tr('在资源管理器中打开灵感目录', 'Reveal inspirations folder'),
            icon: <FolderOpen className="w-3.5 h-3.5" />,
            onClick: () => {
              void revealFolder();
            },
          });
        }
      } else if (viewMode === 'scenes') {
        header = tr('场景工作区', 'Scenes workspace');
        pageItems.push(
          {
            label: tr('新建待安排场景（进游离池）', 'New unassigned scene'),
            icon: <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
            onClick: () => {
              addPlotCard({
                actId: '',
                trackId: '',
                title: tr('新待安排场景', 'New unassigned scene'),
              });
            },
          },
          {
            label: tr('新建场景', 'New scene'),
            icon: <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
            onClick: () => {
              addPlotCard();
            },
          },
          { type: 'divider' },
          {
            label: tr('切换：剧情画布', 'Switch: Plot canvas'),
            active: sceneSubView === 'canvas',
            icon: <Network className="w-3.5 h-3.5" />,
            onClick: () => {
              setSceneSubView('canvas');
            },
          },
          {
            label: tr('切换：情节清单', 'Switch: Plot list'),
            active: sceneSubView === 'list',
            icon: <LayoutList className="w-3.5 h-3.5" />,
            onClick: () => {
              setSceneSubView('list');
            },
          },
          {
            label: tr('切换：剧情进程图', 'Switch: Plot Gantt'),
            active: sceneSubView === 'gantt',
            icon: <BarChart2 className="w-3.5 h-3.5" />,
            onClick: () => {
              setSceneSubView('gantt');
            },
          },
          {
            label: tr('切换：伏笔追踪', 'Switch: Foreshadowing'),
            active: sceneSubView === 'foreshadowing',
            icon: <Flag className="w-3.5 h-3.5" />,
            onClick: () => {
              setSceneSubView('foreshadowing');
            },
          }
        );
      } else if (viewMode === 'chapters') {
        header = tr('章节编排', 'Chapters');
        pageItems.push(
          {
            label: tr('新建章节', 'New chapter'),
            icon: <BookMarked className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
            onClick: () => {
              addChapter();
            },
          },
          {
            label: tr('新建待安排场景', 'New unassigned scene'),
            icon: <Plus className="w-3.5 h-3.5" />,
            onClick: () => {
              addPlotCard({
                actId: '',
                trackId: '',
                title: tr('新待安排场景', 'New unassigned scene'),
              });
            },
          }
        );
      } else if (viewMode === 'characters') {
        header = tr('角色关系', 'Characters');
        pageItems.push({
          label: tr('新建角色', 'New character'),
          icon: <Users className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
          onClick: () => {
            addCharacter();
          },
        });
      } else if (viewMode === 'world') {
        header = tr('设定地图', 'Worldbuilding');
        pageItems.push({
          label: tr('新建设定词条', 'New world entry'),
          icon: <BookOpen className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
          onClick: () => {
            addWorldEntry();
          },
        });
      } else if (viewMode === 'foreshadowing') {
        header = tr('伏笔坑位', 'Foreshadowing');
        pageItems.push({
          label: tr('新建伏笔坑位', 'New thread'),
          icon: <Flag className="w-3.5 h-3.5" style={{ color: 'var(--accent-vermilion)' }} />,
          onClick: () => {
            addForeshadowing();
          },
        });
      } else if (viewMode === 'branches') {
        header = tr('剧情分支', 'Story branches');
        if (onOpenCommitModal) {
          pageItems.push({
            label: tr('提交剧情快照（Git Commit）', 'Commit story snapshot'),
            shortcut: 'Ctrl+S',
            icon: <GitCommitHorizontal className="w-3.5 h-3.5" />,
            onClick: () => {
              onOpenCommitModal();
            },
          });
        }
      }

      // Common workspace shortcuts
      pageItems.push({ type: 'divider' });
      if (viewMode !== 'inspirations') {
        pageItems.push({
          label: tr('随手记一条灵感', 'Quick capture spark'),
          shortcut: 'Ctrl+Shift+N',
          icon: <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
          onClick: () => {
            openQuickCapture();
          },
        });
      }
      pageItems.push(
        {
          label: tr('撤销大纲改动', 'Undo'),
          shortcut: 'Ctrl+Z',
          icon: <Undo2 className="w-3.5 h-3.5" />,
          disabled: !canUndo,
          onClick: () => {
            undo();
          },
        },
        {
          label: tr('重做大纲改动', 'Redo'),
          shortcut: 'Ctrl+Y',
          icon: <Redo2 className="w-3.5 h-3.5" />,
          disabled: !canRedo,
          onClick: () => {
            redo();
          },
        }
      );
      if (onOpenCommandPalette) {
        pageItems.push({
          label: tr('打开全局命令面板', 'Open command palette'),
          shortcut: 'Ctrl+K',
          icon: <Command className="w-3.5 h-3.5" />,
          onClick: () => {
            onOpenCommandPalette();
          },
        });
      }
      pageItems.push(
        { type: 'divider' },
        {
          label: isDark
            ? tr('切换为浅色外观', 'Switch to light theme')
            : tr('切换为深色外观', 'Switch to dark theme'),
          icon: isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />,
          onClick: () => {
            cycleLightDark();
          },
        },
        {
          label: tr('打开设置中心', 'Open settings'),
          shortcut: 'Ctrl+,',
          icon: <Settings className="w-3.5 h-3.5" />,
          onClick: () => {
            setSettingsOpen(true);
          },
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
    tr,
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
          className="fixed z-[100] min-w-[208px] max-w-[280px] max-h-[calc(100%-20px)] overflow-y-auto rounded-xl p-1.5 paper-elevated select-none"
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
  const { locale, tr } = useI18n();
  const { openContextMenu } = useContextMenu();
  const {
    repo,
    setInspector,
    updatePlotCard,
    deletePlotCard,
    createSceneVariant,
    openWhatIfModal,
    openVariantCompare,
    notify,
  } = useNovel();
  const { openQuickCapture } = useInspirations();

  return useCallback(
    (e: React.MouseEvent, card: PlotCard, extraItems?: ContextMenuItem[]) => {
      const data = repo?.data;
      if (!data) return;
      const unassigned = isSceneUnassigned(card, data);
      const variantSiblings = getVariantGroupMembers(data.plotCards, card);

      const items: ContextMenuItem[] = [
        {
          label: tr('打开场景工作台', 'Open scene workbench'),
          icon: <FileEdit className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
          onClick: () => {
            setInspector({ kind: 'plot', id: card.id });
          },
        },
        {
          label: tr('复制细纲去写作软件', 'Copy scene outline brief'),
          icon: <Copy className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
          onClick: () => {
            const text = formatSceneOutlineForWriting(card, data);
            void navigator.clipboard
              .writeText(text)
              .then(() =>
                notify(
                  tr(`已复制「${card.title}」细纲单`, `Copied brief for "${card.title}"`),
                  'success'
                )
              )
              .catch(() =>
                notify(
                  tr('复制失败，请检查剪贴板权限', 'Copy failed — check clipboard permissions'),
                  'error'
                )
              );
          },
        },
        ...(extraItems && extraItems.length > 0 ? [{ type: 'divider' as const }, ...extraItems] : []),
        { type: 'divider' },
        {
          label: tr('状态：待构思', 'Status: Idea'),
          active: card.status === 'idea',
          icon: <Check className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
          onClick: () => {
            updatePlotCard(card.id, { status: 'idea' });
          },
        },
        {
          label: tr('状态：细纲', 'Status: Outline'),
          active: card.status === 'draft',
          icon: <Check className="w-3.5 h-3.5" />,
          onClick: () => {
            updatePlotCard(card.id, { status: 'draft' });
          },
        },
        {
          label: tr('状态：已写完', 'Status: Written'),
          active: card.status === 'locked',
          icon: <Check className="w-3.5 h-3.5" style={{ color: 'var(--accent-sage)' }} />,
          onClick: () => {
            updatePlotCard(card.id, { status: 'locked' });
          },
        },
        ...(!unassigned
          ? [
              {
                label: tr('退回待安排池（取消排期）', 'Move to unassigned inbox'),
                icon: <Inbox className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
                onClick: () => {
                  updatePlotCard(card.id, { actId: '', trackId: '' });
                  notify(
                    tr(`已将「${card.title}」移入待安排池`, `Moved "${card.title}" to inbox`),
                    'info'
                  );
                },
              } as ContextMenuItem,
            ]
          : []),
        { type: 'divider' },
        {
          label: tr('派生平行版', 'Fork parallel version'),
          icon: <CopyPlus className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
          onClick: () => {
            createSceneVariant(card.id);
          },
        },
        ...(variantSiblings.length >= 2 && card.variantGroupId
          ? [
              {
                label: tr(
                  `平行对比（共 ${variantSiblings.length} 版）`,
                  `Compare parallel versions (${variantSiblings.length})`
                ),
                icon: <GitCompare className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
                onClick: () => {
                  if (card.variantGroupId) {
                    openVariantCompare(card.variantGroupId, card.id);
                  }
                },
              } as ContextMenuItem,
            ]
          : []),
        {
          label: tr('从这里分叉平行剧情线', 'Branch alternate timeline from here'),
          icon: <GitFork className="w-3.5 h-3.5" style={{ color: 'var(--accent-vermilion)' }} />,
          onClick: () => {
            openWhatIfModal(card.title, suggestWhatIfBranchName(card.title, locale));
          },
        },
        {
          label: tr('抽存素材到全局灵感库', 'Save excerpt to global inspirations'),
          icon: <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
          onClick: () => {
            openQuickCapture({
              title: card.title,
              content: [card.summary, card.notes].filter(Boolean).join('\n\n'),
              tags: [...card.tags],
              bookScope: data.meta.title,
            });
          },
        },
        { type: 'divider' },
        {
          label: tr('删除场景', 'Delete scene'),
          danger: true,
          icon: <Trash2 className="w-3.5 h-3.5" />,
          onClick: () => {
            void confirm({
              title: tr('删除场景', 'Delete scene'),
              message: tr(`确定删除场景「${card.title}」吗？`, `Delete scene "${card.title}"?`),
              confirmText: tr('删除', 'Delete'),
              danger: true,
            }).then((ok) => {
              if (ok) deletePlotCard(card.id);
            });
          },
        },
      ];

      openContextMenu(e, items, tr(`场景：${card.title}`, `Scene: ${card.title}`));
    },
    [
      confirm,
      createSceneVariant,
      deletePlotCard,
      notify,
      openContextMenu,
      openQuickCapture,
      openVariantCompare,
      openWhatIfModal,
      repo?.data,
      setInspector,
      tr,
      updatePlotCard,
    ]
  );
}
