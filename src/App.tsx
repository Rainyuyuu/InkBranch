import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  BookOpen,
  ChevronsUpDown,
  Command,
  Download,
  Feather,
  Flag,
  FolderKanban,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  Layers,
  Loader2,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Redo2,
  Search,
  Settings,
  Sparkles,
  Sun,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import { BranchesView } from './components/BranchesView';
import { ChaptersView } from './components/ChaptersView';
import { CharactersView } from './components/CharactersView';
import { ConfirmDialogProvider, useConfirm } from './components/ConfirmDialog';
import { ContextMenuProvider } from './components/ContextMenu';
import { ForeshadowingView } from './components/ForeshadowingView';
import { InspectorDrawer } from './components/InspectorDrawer';
import { InspirationsView } from './components/InspirationsView';
import { QuickInspirationModal } from './components/QuickInspirationModal';
import { ScenesHubView } from './components/ScenesHubView';
import { SceneWorkbenchModal } from './components/SceneWorkbenchModal';
import { SettingsModal } from './components/SettingsModal';
import { VaultSwitcherModal } from './components/VaultSwitcherModal';
import { WorldView } from './components/WorldView';
import { getObsidianHost, isRunningInObsidian } from './lib/hostBridge';
import { generateStoryBibleMarkdown } from './lib/markdownExport';
import { repoClient } from './lib/repoClient';
import { isSceneUnassigned } from './lib/storyAnalytics';
import { InspirationProvider, useInspirations } from './store/InspirationContext';
import { NovelProvider, useNovel } from './store/NovelContext';
import { SettingsProvider, useI18n, useSettings } from './store/SettingsContext';
import type { ViewMode } from './types/novel';

interface NavItemDef {
  id: ViewMode;
  label: string;
  enLabel: string;
  shortZh: string;
  shortEn: string;
  desc: string;
  enDesc: string;
  shortcut: string;
  section: 'create' | 'world' | 'git';
  icon: React.FC<{ className?: string; style?: React.CSSProperties }>;
}

const NAV_ITEMS: NavItemDef[] = [
  { id: 'inspirations', label: '灵感素材库', enLabel: 'Inspirations & Materials', shortZh: '灵感素材', shortEn: 'Materials', desc: '跨项目灵感碎片、考据素材、库内笔记与情绪板', enDesc: 'Global sparks, reference materials, Vault notes & moodboard', shortcut: 'Ctrl+1', section: 'create', icon: Sparkles },
  { id: 'scenes', label: '场景', enLabel: 'Scenes', shortZh: '场景', shortEn: 'Scenes', desc: '核心工作区：列表 / 场景线 / 画布', enDesc: 'Scene library, matrix timeline & freeform canvas', shortcut: 'Ctrl+2', section: 'create', icon: Layers },
  { id: 'chapters', label: '章节编排', enLabel: 'Chapters', shortZh: '章节', shortEn: 'Chapters', desc: '把场景拼成章并复制细纲', enDesc: 'Assemble scenes into chapters and copy writing briefs', shortcut: 'Ctrl+3', section: 'create', icon: BookMarked },
  { id: 'characters', label: '角色关系', enLabel: 'Characters', shortZh: '角色', shortEn: 'Characters', desc: '档案与随剧情状态演变', enDesc: 'Character profiles, relationship graph & state evolution', shortcut: 'Ctrl+4', section: 'world', icon: Users },
  { id: 'world', label: '设定地图', enLabel: 'Worldbuilding', shortZh: '设定', shortEn: 'World', desc: '百科图集与交互地图钉点', enDesc: 'Wiki codex, galleries & interactive map pins', shortcut: 'Ctrl+5', section: 'world', icon: BookOpen },
  { id: 'foreshadowing', label: '伏笔坑位', enLabel: 'Foreshadowing', shortZh: '伏笔', shortEn: 'Threads', desc: '埋坑、推进与回收追踪', enDesc: 'Track plants, hints, payoffs & recovery rate', shortcut: 'Ctrl+6', section: 'world', icon: Flag },
  { id: 'branches', label: '剧情分支', enLabel: 'Branches', shortZh: '分支', shortEn: 'Branches', desc: 'Git 分支与挑拣合并', enDesc: 'Multi-branch story DAG, semantic diff & selective merge', shortcut: 'Ctrl+7', section: 'git', icon: GitBranch },
];

const NAV_SECTIONS: { id: NavItemDef['section']; label: string; enLabel: string }[] = [
  { id: 'create', label: '创作空间', enLabel: 'Workspace' },
  { id: 'world', label: '世界与脉络', enLabel: 'Story Codex' },
  { id: 'git', label: '平行演化', enLabel: 'Branching' },
];

const WorkbenchShell: React.FC = () => {
  const confirm = useConfirm();
  const { locale, isEn, tr } = useI18n();
  const {
    settings,
    isDark,
    cycleLightDark,
    toggleSidebar,
    setSettingsOpen,
  } = useSettings();
  const {
    items: inspirations,
    openQuickCapture,
    closeQuickCapture,
  } = useInspirations();
  const {
    repo,
    loading,
    viewMode,
    setViewMode,
    openScenesView,
    setInspector,
    toast,
    saveStatus,
    saveError,
    retrySave,
    addPlotCard,
    addChapter,
    addCharacter,
    addWorldEntry,
    addForeshadowing,
    canUndo,
    canRedo,
    undoCount,
    redoCount,
    undo,
    redo,
    switchingBranch,
    commitSnapshot,
    createBranch,
    checkoutBranch,
    createVaultInParent,
    openDemoVault,
    setVaultModalOpen,
    exportCurrentMarkdown,
    whatIfSeed,
    closeWhatIfModal,
    notify,
  } = useNovel();

  const [commitModalOpen, setCommitModalOpen] = useState(false);
  const [commitMessage, setCommitMessage] = useState('');
  const [whatIfBranchName, setWhatIfBranchName] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [isCompact, setIsCompact] = useState(false);
  const [welcomeTitle, setWelcomeTitle] = useState('');
  const [welcomeBusy, setWelcomeBusy] = useState(false);
  const shellRef = useRef<HTMLDivElement | null>(null);

  const isObsidian = isRunningInObsidian();
  const collapsed = !isCompact && settings.sidebarCollapsed;

  // 自适应检测容器宽度（Obsidian 下 < 880px 切精简抽屉，独立桌面版 < 768px 切精简抽屉）
  useEffect(() => {
    const el = shellRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const threshold = isObsidian ? 880 : 768;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width ?? window.innerWidth;
      setIsCompact(w < threshold);
      if (w >= threshold) setMobileDrawerOpen(false);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [loading, isObsidian]);

  // 响应 Obsidian 命令面板的「随手记灵感」事件
  useEffect(() => {
    const onObsQuick = () => openQuickCapture();
    window.addEventListener('inkbranch:open-quick-inspiration', onObsQuick);
    return () => window.removeEventListener('inkbranch:open-quick-inspiration', onObsQuick);
  }, [openQuickCapture]);

  useEffect(() => {
    if (whatIfSeed) {
      setWhatIfBranchName(whatIfSeed.suggestedBranch);
    }
  }, [whatIfSeed]);

  // Modern Desktop Keyboard Shortcuts: Ctrl+Shift+N, Ctrl+K, Ctrl+\, Ctrl+,, Ctrl+S, Ctrl+Z/Y, Ctrl+1..7, Esc
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (mod && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        openQuickCapture();
      } else if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (mod && e.key === '\\') {
        e.preventDefault();
        toggleSidebar();
      } else if (mod && e.key === ',') {
        e.preventDefault();
        setSettingsOpen(true);
      } else if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setCommitModalOpen(true);
      } else if (mod && !isTextInput && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (
        mod &&
        !isTextInput &&
        (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))
      ) {
        e.preventDefault();
        redo();
      } else if (mod && e.key >= '1' && e.key <= '7') {
        const idx = Number(e.key) - 1;
        if (NAV_ITEMS[idx]) {
          e.preventDefault();
          setViewMode(NAV_ITEMS[idx].id);
        }
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setBranchMenuOpen(false);
        setSettingsOpen(false);
        setVaultModalOpen(false);
        setCommitModalOpen(false);
        closeQuickCapture();
        setInspector(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    closeQuickCapture,
    openQuickCapture,
    redo,
    setInspector,
    setSettingsOpen,
    setVaultModalOpen,
    setViewMode,
    toggleSidebar,
    undo,
  ]);

  if (loading) {
    return (
      <div className="h-full min-h-[320px] flex flex-col items-center justify-center gap-3">
        <Feather className="w-7 h-7 animate-pulse" style={{ color: 'var(--accent-indigo)' }} />
        <p className="font-serif-editorial text-sm" style={{ color: 'var(--text-muted)' }}>
          正在铺展手稿与剧情分支仓库…
        </p>
      </div>
    );
  }

  if (!repo) {
    const rootFolder = getObsidianHost()?.getRootFolder() || 'InkBranch';
    return (
      <div
        className="h-full w-full flex items-center justify-center p-6 overflow-y-auto"
        style={{ background: 'var(--bg-canvas)' }}
      >
        <div className="paper-elevated w-full max-w-md rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0"
              style={{ background: 'var(--accent-indigo)' }}
            >
              <Feather className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-serif-editorial text-lg font-bold tracking-wide">
                {tr('墨枝 InkBranch', 'InkBranch')}
              </h1>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {tr(
                  '在当前库中创建你的第一部长篇小说大纲',
                  'Create your first long-form novel outline in this vault'
                )}
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const title = welcomeTitle.trim();
              if (!title || welcomeBusy) return;
              void (async () => {
                setWelcomeBusy(true);
                await createVaultInParent(rootFolder, title);
                setWelcomeBusy(false);
              })();
            }}
            className="space-y-3"
          >
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>
                {tr('作品名称', 'Novel Title')}
              </label>
              <input
                value={welcomeTitle}
                onChange={(e) => setWelcomeTitle(e.target.value)}
                placeholder={tr('例如：长夜行 / 苍穹纪事…', 'e.g. Chronicles of the Long Night…')}
                className="w-full px-3.5 py-2.5 rounded-xl text-sm outline-none ink-field"
                autoFocus
              />
              <p className="text-[11px] mt-1.5 font-mono-code" style={{ color: 'var(--text-faint)' }}>
                {tr('将保存至：', 'Saved to: ')}
                {rootFolder}/{welcomeTitle.trim() || tr('作品名', 'BookTitle')}/
              </p>
            </div>

            <button
              type="submit"
              disabled={welcomeBusy || !welcomeTitle.trim()}
              className="w-full py-2.5 rounded-xl text-xs font-medium text-white cursor-pointer disabled:opacity-45 transition"
              style={{ background: 'var(--accent-indigo)' }}
            >
              {welcomeBusy
                ? tr('正在初始化作品库…', 'Initializing novel vault…')
                : tr('创建空白作品并开始构思', 'Create Blank Novel & Start Outlining')}
            </button>
          </form>

          <div
            className="pt-4 border-t flex items-center justify-between gap-3"
            style={{ borderColor: 'var(--border-ink)' }}
          >
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {tr('想先看看多分支与画布怎么玩？', 'Want to explore branching & canvas first?')}
            </span>
            <button
              type="button"
              disabled={welcomeBusy}
              onClick={() => {
                void (async () => {
                  setWelcomeBusy(true);
                  await openDemoVault();
                  setWelcomeBusy(false);
                })();
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer hover:bg-[var(--bg-hover)] transition shrink-0"
              style={{
                background: 'var(--bg-subtle)',
                color: 'var(--accent-text)',
                border: '1px solid var(--border-ink)',
              }}
            >
              {tr('体验演示作品', 'Try Demo Novel')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const { data } = repo;

  // Quick search matches + Command actions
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

  const openForeCount = (data.foreshadowings ?? []).filter((f) => f.status === 'open').length;
  const activeInspCount = inspirations.filter((i) => !i.archived).length;
  const unassignedSceneCount = data.plotCards.filter((s) => isSceneUnassigned(s, data)).length;

  const getBadgeCount = (id: ViewMode): { text: string; tone?: 'amber' | 'vermilion' | 'muted' } | null => {
    switch (id) {
      case 'inspirations':
        return activeInspCount > 0 ? { text: String(activeInspCount), tone: 'amber' } : null;
      case 'scenes':
        return { text: String(data.plotCards.length), tone: 'muted' };
      case 'chapters':
        return (data.chapters ?? []).length > 0
          ? { text: String((data.chapters ?? []).length), tone: 'muted' }
          : null;
      case 'characters':
        return data.characters.length > 0 ? { text: String(data.characters.length), tone: 'muted' } : null;
      case 'world':
        return data.worldEntries.length > 0 ? { text: String(data.worldEntries.length), tone: 'muted' } : null;
      case 'foreshadowing':
        return openForeCount > 0 ? { text: String(openForeCount), tone: 'vermilion' } : null;
      case 'branches':
        return { text: String(repo.branches.length), tone: 'muted' };
      default:
        return null;
    }
  };

  const quickCommands = [
    {
      id: 'cmd-quick-insp',
      label: '随手记一条灵感（跨项目全局）',
      hint: 'Ctrl+Shift+N',
      icon: Sparkles,
      run: () => openQuickCapture(),
    },
    {
      id: 'cmd-new-unassigned-scene',
      label: tr('新建待安排场景（进游离池）', 'New Unassigned Scene'),
      hint: tr('场景库', 'Scenes'),
      icon: Plus,
      run: () => {
        openScenesView('list');
        addPlotCard({ actId: '', trackId: '', title: tr('新待安排场景', 'New Unassigned Scene') });
      },
    },
    {
      id: 'cmd-new-scene',
      label: tr('新建场景卡', 'New Scene Card'),
      hint: tr('场景线', 'Matrix'),
      icon: Layers,
      run: () => {
        openScenesView('timeline');
        addPlotCard();
      },
    },
    {
      id: 'cmd-new-chap',
      label: tr('新建章节', 'New Chapter'),
      hint: tr('章节编排', 'Chapters'),
      icon: BookMarked,
      run: () => {
        setViewMode('chapters');
        addChapter();
      },
    },
    {
      id: 'cmd-new-char',
      label: tr('新建角色', 'New Character'),
      hint: tr('角色关系', 'Characters'),
      icon: Users,
      run: () => {
        setViewMode('characters');
        addCharacter();
      },
    },
    {
      id: 'cmd-new-world',
      label: tr('新建设定词条', 'New World Entry'),
      hint: tr('设定地图', 'World'),
      icon: BookOpen,
      run: () => {
        setViewMode('world');
        addWorldEntry();
      },
    },
    {
      id: 'cmd-new-fore',
      label: tr('新建伏笔 / 坑位', 'New Foreshadowing Thread'),
      hint: tr('伏笔坑位', 'Threads'),
      icon: Flag,
      run: () => {
        setViewMode('foreshadowing');
        addForeshadowing();
      },
    },
    {
      id: 'cmd-export-bible',
      label: tr('导出整书设定集 & 写前未填坑复盘', 'Export Story Bible & Pre-Writing Checklist'),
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
                ? tr(`已导出整书设定集：${savedPath}`, `Exported Story Bible: ${savedPath}`)
                : tr('已导出整书设定集 Markdown', 'Exported Story Bible Markdown'),
              'success'
            );
          })
          .catch(() => notify(tr('导出失败', 'Export failed'), 'error'));
      },
    },
    {
      id: 'cmd-commit',
      label: tr('提交剧情快照（Git Commit）', 'Commit Story Snapshot'),
      hint: 'Ctrl+S',
      icon: GitCommitHorizontal,
      run: () => setCommitModalOpen(true),
    },
    {
      id: 'cmd-vault',
      label: tr('切换 / 管理本地作品库（Vault）', 'Switch / Manage Novels'),
      hint: tr('作品库', 'Novels'),
      icon: FolderKanban,
      run: () => setVaultModalOpen(true),
    },
    {
      id: 'cmd-sidebar',
      label: collapsed
        ? tr('展开左侧工作区栏', 'Expand Sidebar')
        : tr('收起左侧工作区栏', 'Collapse Sidebar'),
      hint: 'Ctrl+\\',
      icon: collapsed ? PanelLeftOpen : PanelLeftClose,
      run: () => toggleSidebar(),
    },
    {
      id: 'cmd-settings',
      label: tr('打开设置中心', 'Open Settings'),
      hint: 'Ctrl+,',
      icon: Settings,
      run: () => setSettingsOpen(true),
    },
  ].filter((c) => !q || c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q));

  return (
    <ContextMenuProvider
      onOpenCommandPalette={() => setSearchOpen(true)}
      onOpenCommitModal={() => setCommitModalOpen(true)}
    >
      <div
        ref={shellRef}
        className={`h-full w-full flex overflow-hidden relative ${
          isObsidian ? 'flex-col' : 'flex-col md:flex-row'
        }`}
        style={{ background: isObsidian ? 'var(--bg-canvas)' : 'var(--bg-shell)' }}
      >
        {/* Obsidian Native Single-Row Flush Top Workspace Bar (Eliminates Double Sidebar) */}
        {isObsidian && !isCompact && (
          <div
            className="h-11 px-3 border-b flex items-center justify-between gap-2 shrink-0 z-30 select-none"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-ink)' }}
          >
            {/* Left: Book Switcher + Flush Inline Nav Tabs */}
            <div className="flex items-center gap-1 min-w-0">
              <button
                onClick={() => setVaultModalOpen(true)}
                className="flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition shrink-0 max-w-[170px]"
                title="切换或新建作品库"
              >
                <Feather className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-text)' }} />
                <span className="font-serif-editorial font-semibold text-[13px] truncate">
                  {data.meta.title}
                </span>
                <ChevronsUpDown className="w-3 h-3 shrink-0 opacity-45" />
              </button>

              <div className="w-px h-4 mx-1 shrink-0" style={{ background: 'var(--border-ink)' }} />

              <nav className="flex items-center gap-0.5 overflow-x-auto no-scrollbar">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = viewMode === item.id;
                  const badge = getBadgeCount(item.id);
                  const shortLabel = isEn ? item.shortEn : item.shortZh;
                  const fullLabel = isEn ? item.enLabel : item.label;
                  const fullDesc = isEn ? item.enDesc : item.desc;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setViewMode(item.id)}
                      className="flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] cursor-pointer transition whitespace-nowrap shrink-0"
                      style={{
                        background: active ? 'var(--accent-indigo-soft)' : 'transparent',
                        color: active ? 'var(--accent-text)' : 'var(--text-muted)',
                        fontWeight: active ? 600 : 450,
                      }}
                      title={`${fullLabel} — ${fullDesc} (${item.shortcut})`}
                    >
                      <Icon
                        className="w-3.5 h-3.5 shrink-0"
                        style={{
                          color: active
                            ? 'var(--accent-text)'
                            : item.id === 'inspirations'
                              ? 'var(--accent-amber)'
                              : 'var(--text-faint)',
                        }}
                      />
                      <span>{shortLabel}</span>
                      {badge && (
                        <span
                          className={`text-[10px] font-mono-code px-1 rounded ${
                            badge.tone === 'vermilion' ? 'inline' : 'hidden 2xl:inline'
                          }`}
                          style={{
                            background:
                              badge.tone === 'vermilion'
                                ? 'var(--accent-vermilion-soft)'
                                : 'transparent',
                            color:
                              badge.tone === 'vermilion'
                                ? 'var(--accent-vermilion)'
                                : active
                                  ? 'var(--accent-text)'
                                  : 'var(--text-faint)',
                          }}
                        >
                          {badge.text}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Right: Compact Branch Switcher + Snapshot + Quick Capture + Tools */}
            <div className="flex items-center gap-1 shrink-0">
              <div className="relative">
                <button
                  onClick={() => setBranchMenuOpen((v) => !v)}
                  className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11.5px] font-mono-code cursor-pointer hover:bg-[var(--bg-hover)] transition max-w-[140px]"
                  style={{
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-ink)',
                    color: 'var(--text-ink)',
                  }}
                  title="切换平行剧情分支"
                >
                  {switchingBranch ? (
                    <Loader2 className="w-3 h-3 shrink-0 animate-spin" style={{ color: 'var(--accent-indigo)' }} />
                  ) : (
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{
                        background: repo.isDirty ? 'var(--accent-vermilion)' : 'var(--accent-sage)',
                      }}
                    />
                  )}
                  <span className="truncate">{switchingBranch || repo.currentBranch}</span>
                </button>

                {branchMenuOpen && (
                  <div
                    className="absolute top-9 right-0 w-60 paper-elevated rounded-xl p-2 z-50 space-y-1"
                    onMouseLeave={() => setBranchMenuOpen(false)}
                  >
                    <div className="px-2 py-1 text-[10.5px] font-semibold" style={{ color: 'var(--text-faint)' }}>
                      快速切换平行剧情线
                    </div>
                    {repo.branches.map((b) => (
                      <button
                        key={b.name}
                        onClick={() => {
                          void (async () => {
                            setBranchMenuOpen(false);
                            if (b.isCurrent) return;
                            if (repo.isDirty) {
                              if (settings.confirmBeforeDiscard) {
                                const ok = await confirm({
                                  title: '放弃未提交改动并切换分支',
                                  message: `当前分支有未提交改动，是否放弃改动并切换至「${b.name}」？`,
                                  confirmText: '放弃并切换',
                                  danger: true,
                                });
                                if (!ok) return;
                              }
                              await checkoutBranch(b.name, true);
                            } else {
                              await checkoutBranch(b.name, false);
                            }
                          })();
                        }}
                        className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-mono-code cursor-pointer hover:bg-[var(--bg-hover)]"
                        style={{
                          background: b.isCurrent ? 'var(--accent-indigo-soft)' : 'transparent',
                          color: b.isCurrent ? 'var(--accent-text)' : 'var(--text-ink)',
                        }}
                      >
                        <span className="truncate">{b.name}</span>
                        {b.isCurrent && <span className="text-[10px]">当前</span>}
                      </button>
                    ))}
                    <div className="pt-1 border-t" style={{ borderColor: 'var(--border-ink)' }}>
                      <button
                        onClick={() => {
                          setBranchMenuOpen(false);
                          setViewMode('branches');
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs font-medium text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{ color: 'var(--accent-text)' }}
                      >
                        打开分支对比与挑拣合并 →
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <button
                onClick={() => setCommitModalOpen(true)}
                className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition"
                style={{
                  background: repo.isDirty ? 'var(--accent-vermilion)' : 'var(--bg-subtle)',
                  color: repo.isDirty ? '#fff' : 'var(--text-muted)',
                }}
                title={tr('提交当前大纲快照 (Ctrl+S)', 'Commit outline snapshot (Ctrl+S)')}
              >
                <GitCommitHorizontal className="w-3 h-3" />
                <span>{repo.isDirty ? tr('提交', 'Commit') : tr('已同步', 'Synced')}</span>
              </button>

              <button
                onClick={() => openQuickCapture()}
                className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-medium cursor-pointer hover:opacity-90 transition"
                style={{
                  background: 'var(--accent-amber-soft)',
                  color: 'var(--accent-amber)',
                }}
                title={tr('随手记一条跨项目灵感 (Ctrl+Shift+N)', 'Quick capture spark/material (Ctrl+Shift+N)')}
              >
                <Sparkles className="w-3 h-3" />
                <span className="hidden xl:inline">{tr('记灵感', 'Spark')}</span>
              </button>

              <div className="w-px h-4 mx-0.5" style={{ background: 'var(--border-ink)' }} />

              <button
                onClick={undo}
                disabled={!canUndo}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-30"
                style={{ color: 'var(--text-muted)' }}
                title={canUndo ? `撤销 (Ctrl+Z · ${undoCount})` : '暂无可撤销操作'}
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={redo}
                disabled={!canRedo}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-30"
                style={{ color: 'var(--text-muted)' }}
                title={canRedo ? `重做 (Ctrl+Y · ${redoCount})` : '暂无可重做操作'}
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setSearchOpen(true)}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
                title="全局搜索与命令面板 (Ctrl+K)"
              >
                <Search className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setSettingsOpen(true)}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
                title="墨枝设置 (Ctrl+,)"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Mobile / Narrow Split-Pane Top Bar */}
        {isCompact && (
          <div
            className="h-11 px-2.5 border-b flex items-center justify-between gap-2 shrink-0 z-20 select-none"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-ink)' }}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                onClick={() => setMobileDrawerOpen(true)}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                style={{ color: 'var(--text-ink)' }}
                title="打开导航抽屉"
              >
                <Menu className="w-4 h-4" />
              </button>
              <button
                onClick={() => setVaultModalOpen(true)}
                className="font-serif-editorial font-semibold text-xs truncate cursor-pointer"
                style={{ color: 'var(--text-ink)' }}
              >
                {data.meta.title}
              </button>
              <button
                onClick={() => setViewMode('branches')}
                className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-mono-code shrink-0 cursor-pointer"
                style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                title="查看或切换剧情分支"
              >
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{
                    background: repo.isDirty ? 'var(--accent-vermilion)' : 'var(--accent-sage)',
                  }}
                />
                <span className="max-w-[90px] truncate">{switchingBranch || repo.currentBranch}</span>
              </button>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => openQuickCapture()}
                className="p-1.5 rounded-lg cursor-pointer"
                style={{
                  background: 'var(--accent-amber-soft)',
                  color: 'var(--accent-amber)',
                }}
                title="随手记灵感"
              >
                <Sparkles className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setCommitModalOpen(true)}
                className="px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                style={{
                  background: repo.isDirty ? 'var(--accent-vermilion)' : 'var(--bg-subtle)',
                  color: repo.isDirty ? '#fff' : 'var(--text-muted)',
                }}
                title="提交快照"
              >
                {repo.isDirty ? '提交' : '已同步'}
              </button>
            </div>
          </div>
        )}

        {/* Mobile Drawer Backdrop */}
        {isCompact && mobileDrawerOpen && (
          <div
            className="absolute inset-0 z-40 bg-black/40 backdrop-blur-[1px]"
            onClick={() => setMobileDrawerOpen(false)}
          />
        )}

        {/* ============================================================
            AFFiNE / Linear Collapsible Workspace Sidebar
            (Hidden in Obsidian Desktop mode where flush top bar replaces double sidebar)
           ============================================================ */}
        {(!isObsidian || isCompact) && (
        <aside
          className={
            isCompact
              ? `absolute inset-y-0 left-0 z-50 w-[256px] px-2.5 py-2.5 flex flex-col select-none shadow-2xl transition-transform duration-200 ${
                  mobileDrawerOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'
                }`
              : `shrink-0 h-full flex flex-col z-30 transition-[width] duration-150 select-none ${
                  collapsed ? 'w-[62px] px-2 py-2.5' : 'w-[236px] px-2.5 py-2.5'
                }`
          }
          style={{
            background: 'var(--bg-shell)',
            borderRight: isCompact ? '1px solid var(--border-ink)' : undefined,
          }}
        >
          {/* 1. Workspace / Vault Header */}
          {collapsed ? (
            <div className="flex flex-col items-center gap-1.5 mb-2">
              <button
                onClick={() => setVaultModalOpen(true)}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-white cursor-pointer shadow-sm transition hover:opacity-90"
                style={{ background: 'var(--accent-indigo)' }}
                title={`《${data.meta.title}》· 点击切换作品库`}
              >
                <Feather className="w-4 h-4" />
              </button>
              <button
                onClick={toggleSidebar}
                className="w-9 h-7 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition"
                style={{ color: 'var(--text-muted)' }}
                title="展开侧边栏 (Ctrl+\)"
              >
                <PanelLeftOpen className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1 mb-2">
              <button
                onClick={() => setVaultModalOpen(true)}
                className="flex-1 min-w-0 flex items-center gap-2 px-2 py-1.5 rounded-xl hover:bg-[var(--bg-hover)] transition cursor-pointer text-left"
                title="点击切换或管理本地作品库（Vault）"
              >
                <div
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0 shadow-xs"
                  style={{ background: 'var(--accent-indigo)' }}
                >
                  <Feather className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    <span className="font-serif-editorial font-semibold text-[13px] tracking-tight truncate">
                      {data.meta.title}
                    </span>
                    <ChevronsUpDown className="w-3 h-3 shrink-0 opacity-45" />
                  </div>
                  <div
                    className="text-[10px] truncate"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {repo.projectPath ? repo.projectName : '演示作品库'}
                  </div>
                </div>
              </button>
              <button
                onClick={() => (isCompact ? setMobileDrawerOpen(false) : toggleSidebar())}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition shrink-0"
                style={{ color: 'var(--text-faint)' }}
                title={isCompact ? '关闭抽屉' : '收起侧边栏 (Ctrl+\\)'}
              >
                {isCompact ? <X className="w-4 h-4" /> : <PanelLeftClose className="w-3.5 h-3.5" />}
              </button>
            </div>
          )}

          {/* 2. Git Branch & Snapshot Capsule */}
          {collapsed ? (
            <div className="flex flex-col items-center gap-1 mb-2.5">
              <button
                onClick={() => setCommitModalOpen(true)}
                className="relative w-9 h-9 rounded-xl flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition"
                style={{
                  color: repo.isDirty ? 'var(--accent-vermilion)' : 'var(--accent-indigo)',
                }}
                title={`当前分支 ${repo.currentBranch}${repo.isDirty ? '（有未提交改动，点击提交快照）' : '（已同步）'}`}
              >
                <GitBranch className="w-4 h-4" />
                {repo.isDirty && (
                  <span
                    className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full"
                    style={{ background: 'var(--accent-vermilion)' }}
                  />
                )}
              </button>
              <button
                onClick={() => openQuickCapture()}
                className="w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer transition hover:opacity-90"
                style={{
                  background: 'var(--accent-amber-soft)',
                  color: 'var(--accent-amber)',
                }}
                title="随手记一条跨项目灵感 (Ctrl+Shift+N)"
              >
                <Sparkles className="w-4 h-4" />
              </button>
              <button
                onClick={() => setSearchOpen(true)}
                className="w-9 h-8 rounded-xl flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition"
                style={{ color: 'var(--text-muted)' }}
                title="搜索与命令面板 (Ctrl+K)"
              >
                <Search className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="space-y-1.5 mb-3">
              {/* Branch switcher + Commit */}
              <div
                className="flex items-center justify-between gap-1 rounded-xl p-1 relative"
                style={{
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-ink)',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                <button
                  onClick={() => setBranchMenuOpen((v) => !v)}
                  className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11.5px] font-mono-code font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] min-w-0 flex-1"
                  style={{ color: 'var(--text-ink)' }}
                  title="切换平行剧情分支"
                >
                  {switchingBranch ? (
                    <Loader2
                      className="w-3 h-3 shrink-0 animate-spin"
                      style={{ color: 'var(--accent-indigo)' }}
                    />
                  ) : (
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        background: repo.isDirty
                          ? 'var(--accent-vermilion)'
                          : 'var(--accent-sage)',
                      }}
                    />
                  )}
                  <span className="truncate">{switchingBranch || repo.currentBranch}</span>
                </button>

                <button
                  onClick={() => setCommitModalOpen(true)}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition shrink-0"
                  style={{
                    background: repo.isDirty
                      ? 'var(--accent-vermilion)'
                      : 'var(--bg-subtle)',
                    color: repo.isDirty ? '#fff' : 'var(--text-muted)',
                  }}
                  title="提交当前大纲快照 (Ctrl+S)"
                >
                  <GitCommitHorizontal className="w-3 h-3" />
                  <span>{repo.isDirty ? '提交' : '已同步'}</span>
                </button>

                {branchMenuOpen && (
                  <div
                    className="absolute top-10 left-0 w-64 paper-elevated rounded-xl p-2 z-50 space-y-1"
                    onMouseLeave={() => setBranchMenuOpen(false)}
                  >
                    <div
                      className="px-2 py-1 text-[10.5px] font-semibold"
                      style={{ color: 'var(--text-faint)' }}
                    >
                      快速切换平行剧情线
                    </div>
                    {repo.branches.map((b) => (
                      <button
                        key={b.name}
                        onClick={() => {
                          void (async () => {
                            setBranchMenuOpen(false);
                            if (b.isCurrent) return;
                            if (repo.isDirty) {
                              if (settings.confirmBeforeDiscard) {
                                const ok = await confirm({
                                  title: '放弃未提交改动并切换分支',
                                  message: `当前分支有未提交改动，是否放弃改动并切换至「${b.name}」？`,
                                  confirmText: '放弃并切换',
                                  danger: true,
                                });
                                if (!ok) return;
                              }
                              await checkoutBranch(b.name, true);
                            } else {
                              await checkoutBranch(b.name, false);
                            }
                          })();
                        }}
                        className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-mono-code cursor-pointer hover:bg-[var(--bg-hover)]"
                        style={{
                          background: b.isCurrent ? 'var(--accent-indigo-soft)' : 'transparent',
                          color: b.isCurrent ? 'var(--accent-indigo)' : 'var(--text-ink)',
                        }}
                      >
                        <span className="truncate">{b.name}</span>
                        {b.isCurrent && <span className="text-[10px]">当前</span>}
                      </button>
                    ))}
                    <div
                      className="pt-1 border-t"
                      style={{ borderColor: 'var(--border-ink)' }}
                    >
                      <button
                        onClick={() => {
                          setBranchMenuOpen(false);
                          setViewMode('branches');
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs font-medium text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{ color: 'var(--accent-indigo)' }}
                      >
                        打开分支对比与挑拣合并 →
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Save error warning if disk write failed */}
              {saveStatus === 'error' && (
                <button
                  onClick={() => void retrySave()}
                  className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium text-white cursor-pointer animate-pulse"
                  style={{ background: 'var(--accent-vermilion)' }}
                  title={saveError || '自动保存失败，点击立即重试'}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>未保存 · 点此重试</span>
                </button>
              )}

              {/* Search trigger */}
              <button
                onClick={() => setSearchOpen(true)}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs cursor-pointer transition hover:border-[var(--border-strong)]"
                style={{
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--text-muted)',
                }}
                title="全局搜索与命令面板 (Ctrl+K)"
              >
                <span className="flex items-center gap-2 truncate">
                  <Search className="w-3.5 h-3.5 shrink-0 opacity-70" />
                  <span className="truncate">搜索 / 命令…</span>
                </span>
                <kbd
                  className="font-mono-code text-[10px] px-1.5 py-0.5 rounded shrink-0"
                  style={{ background: 'var(--bg-subtle)', color: 'var(--text-faint)' }}
                >
                  Ctrl+K
                </kbd>
              </button>

              {/* Quick Capture + Undo/Redo compact row */}
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => openQuickCapture()}
                  className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition hover:opacity-90"
                  style={{
                    background: 'var(--accent-amber-soft)',
                    color: 'var(--accent-amber)',
                  }}
                  title="随时记一条跨项目灵感 (Ctrl+Shift+N)"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>记灵感</span>
                </button>

                <div
                  className="flex items-center rounded-xl p-0.5"
                  style={{
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-ink)',
                  }}
                >
                  <button
                    onClick={undo}
                    disabled={!canUndo}
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition disabled:opacity-30 disabled:cursor-not-allowed"
                    title={canUndo ? `撤销 (Ctrl+Z · 可撤销 ${undoCount} 步)` : '暂无可撤销操作'}
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={redo}
                    disabled={!canRedo}
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition disabled:opacity-30 disabled:cursor-not-allowed"
                    title={canRedo ? `重做 (Ctrl+Y · 可重做 ${redoCount} 步)` : '暂无可重做操作'}
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 3. Grouped Navigation Sections */}
          <nav className="flex-1 overflow-y-auto space-y-3 pr-0.5">
            {NAV_SECTIONS.map((sec) => {
              const secItems = NAV_ITEMS.filter((i) => i.section === sec.id);
              return (
                <div key={sec.id} className="space-y-0.5">
                  {!collapsed && (
                    <div
                      className="px-2.5 pb-1 text-[10.5px] font-medium tracking-wider"
                      style={{ color: 'var(--text-faint)' }}
                    >
                      {sec.label}
                    </div>
                  )}
                  {secItems.map((item) => {
                    const Icon = item.icon;
                    const active = viewMode === item.id;
                    const badge = getBadgeCount(item.id);

                    if (collapsed) {
                      return (
                        <button
                          key={item.id}
                          onClick={() => setViewMode(item.id)}
                          className="w-full h-9 rounded-xl flex items-center justify-center cursor-pointer transition relative"
                          style={{
                            background: active ? 'var(--bg-elevated)' : 'transparent',
                            border: active
                              ? '1px solid var(--border-ink)'
                              : '1px solid transparent',
                            boxShadow: active ? 'var(--shadow-card)' : 'none',
                            color: active ? 'var(--accent-indigo)' : 'var(--text-muted)',
                          }}
                          title={`${item.label} — ${item.desc} (${item.shortcut})`}
                        >
                          <Icon className="w-[17px] h-[17px]" />
                          {item.id === 'foreshadowing' && openForeCount > 0 && (
                            <span
                              className="absolute top-1 right-1.5 w-2 h-2 rounded-full"
                              style={{ background: 'var(--accent-vermilion)' }}
                            />
                          )}
                        </button>
                      );
                    }

                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          setViewMode(item.id);
                          if (isCompact) setMobileDrawerOpen(false);
                        }}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-[7px] rounded-xl text-[13px] cursor-pointer transition group"
                        style={{
                          background: active ? 'var(--bg-elevated)' : 'transparent',
                          border: active
                            ? '1px solid var(--border-ink)'
                            : '1px solid transparent',
                          boxShadow: active ? 'var(--shadow-card)' : 'none',
                          color: active ? 'var(--text-ink)' : 'var(--text-muted)',
                          fontWeight: active ? 600 : 450,
                        }}
                        title={`${item.desc} (${item.shortcut})`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className="w-4 h-4 shrink-0 transition-colors"
                            style={{
                              color: active
                                ? 'var(--accent-indigo)'
                                : item.id === 'inspirations'
                                  ? 'var(--accent-amber)'
                                  : 'var(--text-faint)',
                            }}
                          />
                          <span className="truncate">{item.label}</span>
                          {item.id === 'scenes' && unassignedSceneCount > 0 && (
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ background: 'var(--accent-amber)' }}
                              title={`含 ${unassignedSceneCount} 个待安排场景`}
                            />
                          )}
                        </span>
                        {badge && (
                          <span
                            className="text-[10.5px] font-mono-code px-1.5 py-0.5 rounded-md shrink-0"
                            style={{
                              background:
                                badge.tone === 'vermilion'
                                  ? 'var(--accent-vermilion-soft)'
                                  : badge.tone === 'amber'
                                    ? 'var(--accent-amber-soft)'
                                    : 'transparent',
                              color:
                                badge.tone === 'vermilion'
                                  ? 'var(--accent-vermilion)'
                                  : badge.tone === 'amber'
                                    ? 'var(--accent-amber)'
                                    : 'var(--text-faint)',
                            }}
                          >
                            {badge.text}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </nav>

          {/* 4. Bottom Utility Dock */}
          <div
            className={`pt-2.5 mt-2 border-t ${
              collapsed
                ? 'flex flex-col items-center gap-1'
                : 'flex items-center justify-between gap-1'
            }`}
            style={{ borderColor: 'var(--border-ink)' }}
          >
            {collapsed ? (
              <>
                <button
                  onClick={() => setVaultModalOpen(true)}
                  className="w-9 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition"
                  style={{ color: 'var(--text-muted)' }}
                  title="作品库（Vault）"
                >
                  <FolderKanban className="w-4 h-4" />
                </button>
                <button
                  onClick={cycleLightDark}
                  className="w-9 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition"
                  style={{ color: 'var(--text-muted)' }}
                  title={isDark ? '切换浅色主题' : '切换深色主题'}
                >
                  {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
                <button
                  onClick={() => setSettingsOpen(true)}
                  className="w-9 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition"
                  style={{ color: 'var(--text-muted)' }}
                  title="设置中心 (Ctrl+,)"
                >
                  <Settings className="w-4 h-4" />
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => setVaultModalOpen(true)}
                  className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs hover:bg-[var(--bg-hover)] cursor-pointer transition"
                  style={{ color: 'var(--text-muted)' }}
                  title="切换 / 新建本地作品库"
                >
                  <FolderKanban className="w-3.5 h-3.5" />
                  <span>作品库</span>
                </button>
                <div className="flex items-center gap-0.5">
                  <button
                    onClick={() => { void exportCurrentMarkdown(); }}
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
                    style={{ color: 'var(--text-muted)' }}
                    title="导出当前分支大纲为 Markdown"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={cycleLightDark}
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
                    style={{ color: 'var(--text-muted)' }}
                    title={isDark ? '切换浅色主题' : '切换深色主题'}
                  >
                    {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    onClick={() => setSettingsOpen(true)}
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
                    style={{ color: 'var(--text-muted)' }}
                    title="设置中心 (Ctrl+,)"
                  >
                    <Settings className="w-3.5 h-3.5" />
                  </button>
                </div>
              </>
            )}
          </div>
        </aside>
        )}

        {/* ============================================================
            Main Workspace Panel (Flush in Obsidian; Framed in Standalone Desktop)
           ============================================================ */}
        <div
          className={`flex-1 min-w-0 min-h-0 flex overflow-hidden ${
            isObsidian || isCompact ? 'p-0' : 'p-2 pl-0'
          }`}
        >
          <div
            className={`flex-1 min-w-0 flex overflow-hidden relative ${
              isObsidian || isCompact ? 'rounded-none border-0' : 'workspace-frame rounded-2xl'
            }`}
            style={{ background: 'var(--bg-surface)' }}
          >
            <main className="flex-1 min-w-0 overflow-hidden">
              {viewMode === 'inspirations' && <InspirationsView />}
              {viewMode === 'scenes' && <ScenesHubView />}
              {viewMode === 'chapters' && <ChaptersView />}
              {viewMode === 'characters' && <CharactersView />}
              {viewMode === 'world' && <WorldView />}
              {viewMode === 'foreshadowing' && <ForeshadowingView />}
              {viewMode === 'branches' && <BranchesView />}
            </main>

            {/* Slide-over Inspector Drawer (Characters & World) */}
            {viewMode !== 'branches' && <InspectorDrawer />}
          </div>
        </div>

        {/* Spacious Two-Column Scene Workbench Modal */}
        <SceneWorkbenchModal />

        {/* Global Cross-Project Quick Inspiration Capture Modal */}
        <QuickInspirationModal />

        {/* Commit Modal */}
        {commitModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[3px]"
            onClick={() => setCommitModalOpen(false)}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void (async () => {
                  await commitSnapshot(commitMessage || '更新大纲快照');
                  setCommitMessage('');
                  setCommitModalOpen(false);
                })();
              }}
              onClick={(e) => e.stopPropagation()}
              className="paper-elevated rounded-2xl w-full max-w-md p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-serif-editorial font-semibold text-base">
                  提交剧情快照（Git Commit）
                </h3>
                <button
                  type="button"
                  onClick={() => setCommitModalOpen(false)}
                  className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                当前剧情线：
                <span className="font-mono-code font-semibold">{repo.currentBranch}</span>
                。提交后会保存场景、章节、角色、伏笔与设定全量快照，随时可回溯或与其他分支对比。
              </p>
              <input
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                placeholder="例如：重写第三卷高潮，让顾怀章提前亮出底牌"
                className="w-full px-3 py-2 rounded-xl text-xs outline-none ink-field"
                autoFocus
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCommitModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-xl text-xs cursor-pointer"
                  style={{ background: 'var(--bg-subtle)' }}
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl text-xs text-white font-medium cursor-pointer"
                  style={{ background: 'var(--accent-indigo)' }}
                >
                  确认提交快照
                </button>
              </div>
            </form>
          </div>
        )}

        {/* What-If Branch Fork Modal */}
        {whatIfSeed && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[3px]"
            onClick={closeWhatIfModal}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!whatIfBranchName.trim()) return;
                void (async () => {
                  await createBranch(
                    whatIfBranchName.trim(),
                    undefined,
                    repo.isDirty ? `节点「${whatIfSeed.title}」分叉前自动保存` : undefined
                  );
                  closeWhatIfModal();
                })();
              }}
              onClick={(e) => e.stopPropagation()}
              className="paper-elevated rounded-2xl w-full max-w-md p-5 space-y-4"
            >
              <div className="flex items-center gap-2">
                <GitFork className="w-4 h-4" style={{ color: 'var(--accent-vermilion)' }} />
                <h3 className="font-serif-editorial font-semibold text-base">
                  从「{whatIfSeed.title}」分叉平行剧情线
                </h3>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                将基于当前剧情创建一个独立的新分支，你可以大胆尝试截然不同的转折与结局，随时切回原线或在「剧情分支」页并排比较。
              </p>
              <div>
                <label className="block text-xs mb-1" style={{ color: 'var(--text-muted)' }}>
                  新剧情分支名称
                </label>
                <input
                  value={whatIfBranchName}
                  onChange={(e) => setWhatIfBranchName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl text-xs font-mono-code outline-none ink-field"
                  autoFocus
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeWhatIfModal}
                  className="px-3.5 py-1.5 rounded-xl text-xs cursor-pointer"
                  style={{ background: 'var(--bg-subtle)' }}
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl text-xs text-white font-medium cursor-pointer"
                  style={{ background: 'var(--accent-vermilion)' }}
                >
                  创建并进入新世界线
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Obsidian-style Vault Switcher Modal */}
        <VaultSwitcherModal />

        {/* Full Settings Modal */}
        <SettingsModal />

        {/* Modern Command Palette & Global Search (Ctrl+K) */}
        {searchOpen && (
          <div
            className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 pt-20 p-4 backdrop-blur-[3px]"
            onClick={() => setSearchOpen(false)}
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
                  className="flex-1 bg-transparent text-sm outline-none border-0 !shadow-none"
                  autoFocus
                />
                <button
                  onClick={() => setSearchOpen(false)}
                  className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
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
                      {tr('快捷命令', 'Quick Commands')}
                    </div>
                    <div className="space-y-0.5">
                      {quickCommands.map((cmd) => {
                        const Icon = cmd.icon;
                        return (
                          <button
                            key={cmd.id}
                            onClick={() => {
                              setSearchOpen(false);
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
                      场景
                    </div>
                    {plotHits.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => {
                          openScenesView();
                          setInspector({ kind: 'plot', id: p.id });
                          setSearchOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] cursor-pointer"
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
                      全局灵感库（跨项目）
                    </div>
                    {inspHits.slice(0, 8).map((insp) => (
                      <button
                        key={insp.id}
                        onClick={() => {
                          setViewMode('inspirations');
                          setSearchOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] cursor-pointer"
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
                      角色
                    </div>
                    {charHits.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => {
                          setViewMode('characters');
                          setInspector({ kind: 'character', id: c.id });
                          setSearchOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] cursor-pointer flex items-center gap-2"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full"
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
                      世界观设定
                    </div>
                    {worldHits.map((w) => (
                      <button
                        key={w.id}
                        onClick={() => {
                          setViewMode('world');
                          setInspector({ kind: 'world', id: w.id });
                          setSearchOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] cursor-pointer"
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
                      伏笔与坑位
                    </div>
                    {foreHits.map((f) => (
                      <button
                        key={f.id}
                        onClick={() => {
                          setViewMode('foreshadowing');
                          setSearchOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] cursor-pointer flex items-center gap-2"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full"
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

                {q &&
                  quickCommands.length +
                    plotHits.length +
                    inspHits.length +
                    charHits.length +
                    worldHits.length +
                    foreHits.length ===
                    0 && (
                    <p className="text-center py-6" style={{ color: 'var(--text-faint)' }}>
                      未找到与「{searchQuery}」相关的内容或命令
                    </p>
                  )}
              </div>
            </div>
          </div>
        )}

        {/* Toast Notification */}
        {toast && (
          <div
            className="fixed bottom-5 right-5 z-[90] px-4 py-2.5 rounded-xl text-xs font-medium text-white shadow-lg"
            style={{
              background:
                toast.tone === 'error'
                  ? 'var(--accent-vermilion)'
                  : toast.tone === 'success'
                    ? 'var(--accent-sage)'
                    : 'var(--accent-indigo)',
            }}
          >
            {toast.text}
          </div>
        )}
      </div>
    </ContextMenuProvider>
  );
};

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('InkBranch Render Error:', error, info);
  }
  render() {
    if (this.state.error) {
      return (
        <div
          className="min-h-screen flex items-center justify-center p-6"
          style={{ background: 'var(--bg-canvas)', color: 'var(--text-ink)' }}
        >
          <div className="paper-elevated rounded-2xl max-w-xl w-full p-6 space-y-3">
            <h2
              className="font-serif-editorial font-bold text-base"
              style={{ color: 'var(--accent-vermilion)' }}
            >
              页面渲染遇到异常
            </h2>
            <pre
              className="text-xs font-mono-code p-3 rounded-xl overflow-auto max-h-64 whitespace-pre-wrap"
              style={{ background: 'var(--bg-subtle)' }}
            >
              {this.state.error.message}
              {'\n'}
              {this.state.error.stack}
            </pre>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-1.5 rounded-xl text-xs font-medium text-white cursor-pointer"
              style={{ background: 'var(--accent-indigo)' }}
            >
              重新加载页面
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  return (
    <AppErrorBoundary>
      <SettingsProvider>
        <ConfirmDialogProvider>
          <NovelProvider>
            <InspirationProvider>
              <WorkbenchShell />
            </InspirationProvider>
          </NovelProvider>
        </ConfirmDialogProvider>
      </SettingsProvider>
    </AppErrorBoundary>
  );
}

export default App;
