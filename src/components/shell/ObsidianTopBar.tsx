import React from 'react';
import {
  AlertTriangle,
  ChevronsUpDown,
  Feather,
  GitCommitHorizontal,
  Loader2,
  Redo2,
  Search,
  Settings,
  Sparkles,
  Undo2,
} from 'lucide-react';
import { useInspirations } from '../../store/InspirationContext';
import { useNovelData, useWorkbenchUI } from '../../store/NovelContext';
import { useI18n, useSettings } from '../../store/SettingsContext';
import { BranchSwitcherMenu } from './BranchSwitcherMenu';
import { computeNavBadgeCounts, getNavBadgeCount, NAV_ITEMS } from './navItems';

export interface ObsidianTopBarProps {
  branchMenuOpen: boolean;
  onToggleBranchMenu: () => void;
  onCloseBranchMenu: () => void;
  onOpenCommitModal: () => void;
  onOpenSearch: () => void;
}

export const ObsidianTopBar: React.FC<ObsidianTopBarProps> = ({
  branchMenuOpen,
  onToggleBranchMenu,
  onCloseBranchMenu,
  onOpenCommitModal,
  onOpenSearch,
}) => {
  const { isEn, tr } = useI18n();
  const { setSettingsOpen } = useSettings();
  const { items: inspirations, openQuickCapture } = useInspirations();
  const {
    repo,
    saveStatus,
    saveError,
    retrySave,
    switchingBranch,
    canUndo,
    canRedo,
    undoCount,
    redoCount,
    undo,
    redo,
  } = useNovelData();
  const { viewMode, setViewMode, setVaultModalOpen } = useWorkbenchUI();

  if (!repo) return null;

  const { data } = repo;
  const activeInspCount = inspirations.filter((i) => !i.archived).length;
  const badgeCounts = computeNavBadgeCounts(repo, activeInspCount);

  return (
    <div
      className="h-11 px-3 border-b flex items-center justify-between gap-2 shrink-0 z-30 select-none"
      style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-ink)' }}
    >
      {/* Left: Book switcher + flush inline nav tabs */}
      <div className="flex items-center gap-1 min-w-0">
        <button
          type="button"
          onClick={() => setVaultModalOpen(true)}
          className="flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition shrink-0 max-w-[170px]"
          title={tr('切换或新建作品库', 'Switch or create novel vault')}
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
            const badge = getNavBadgeCount(item.id, badgeCounts);
            const shortLabel = isEn ? item.shortEn : item.shortZh;
            const fullLabel = isEn ? item.enLabel : item.label;
            const fullDesc = isEn ? item.enDesc : item.desc;
            return (
              <button
                key={item.id}
                type="button"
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

      {/* Right: Compact branch switcher + snapshot + quick capture + tools */}
      <div className="flex items-center gap-1 shrink-0">
        {saveStatus === 'error' && (
          <button
            type="button"
            onClick={() => {
              void retrySave();
            }}
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-white cursor-pointer animate-pulse"
            style={{ background: 'var(--accent-vermilion)' }}
            title={saveError || tr('自动保存失败，点击立即重试', 'Auto-save failed, click to retry')}
          >
            <AlertTriangle className="w-3 h-3 shrink-0" />
            <span>{tr('重试保存', 'Retry save')}</span>
          </button>
        )}

        <div className="relative">
          <button
            type="button"
            onClick={onToggleBranchMenu}
            className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11.5px] font-mono-code cursor-pointer hover:bg-[var(--bg-hover)] transition max-w-[140px]"
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-ink)',
              color: 'var(--text-ink)',
            }}
            title={tr('切换平行剧情分支', 'Switch story branch')}
          >
            {switchingBranch ? (
              <Loader2
                className="w-3 h-3 shrink-0 animate-spin"
                style={{ color: 'var(--accent-indigo)' }}
              />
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

          <BranchSwitcherMenu
            open={branchMenuOpen}
            onClose={onCloseBranchMenu}
            align="right"
          />
        </div>

        <button
          type="button"
          onClick={onOpenCommitModal}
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
          type="button"
          onClick={() => openQuickCapture()}
          className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-medium cursor-pointer hover:opacity-90 transition"
          style={{
            background: 'var(--accent-amber-soft)',
            color: 'var(--accent-amber)',
          }}
          title={tr(
            '随手记一条跨项目灵感 (Ctrl+Shift+N)',
            'Quick capture spark or material (Ctrl+Shift+N)'
          )}
        >
          <Sparkles className="w-3 h-3" />
          <span className="hidden xl:inline">{tr('记灵感', 'Spark')}</span>
        </button>

        <div className="w-px h-4 mx-0.5" style={{ background: 'var(--border-ink)' }} />

        <button
          type="button"
          onClick={undo}
          disabled={!canUndo}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-30"
          style={{ color: 'var(--text-muted)' }}
          title={
            canUndo
              ? tr(`撤销 (Ctrl+Z · ${undoCount})`, `Undo (Ctrl+Z · ${undoCount})`)
              : tr('暂无可撤销操作', 'Nothing to undo')
          }
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={!canRedo}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-30"
          style={{ color: 'var(--text-muted)' }}
          title={
            canRedo
              ? tr(`重做 (Ctrl+Y · ${redoCount})`, `Redo (Ctrl+Y · ${redoCount})`)
              : tr('暂无可重做操作', 'Nothing to redo')
          }
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onOpenSearch}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
          title={tr('全局搜索与命令面板 (Ctrl+K)', 'Global search and command palette (Ctrl+K)')}
        >
          <Search className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
          title={tr('墨枝设置 (Ctrl+,)', 'InkBranch settings (Ctrl+,)')}
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
