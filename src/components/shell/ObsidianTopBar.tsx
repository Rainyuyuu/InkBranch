import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookmarkCheck,
  Check,
  ChevronsUpDown,
  Feather,
  Loader2,
  Redo2,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import { formatBranchDisplayName } from '../../lib/storyConstants';
import { useInspirations } from '../../store/InspirationContext';
import { useNovelData, useWorkbenchUI } from '../../store/NovelContext';
import { DEFAULT_SETTINGS, useI18n, useSettings } from '../../store/SettingsContext';
import { BranchSwitcherMenu } from './BranchSwitcherMenu';
import { FontSizeQuickPopover } from './FontSizeQuickPopover';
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
  const { locale, isEn, tr } = useI18n();
  const { settings, setSettingsOpen } = useSettings();
  const { items: inspirations, inspirationTrashRecords, openQuickCapture } = useInspirations();
  const [fontPopoverOpen, setFontPopoverOpen] = useState(false);
  const fontBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (branchMenuOpen) setFontPopoverOpen(false);
  }, [branchMenuOpen]);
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
    bookTrashRecords,
  } = useNovelData();
  const { viewMode, setViewMode, setVaultModalOpen, setTrashModalOpen } = useWorkbenchUI();

  if (!repo) return null;

  const { data } = repo;
  const activeInspCount = inspirations.filter((i) => !i.archived).length;
  const badgeCounts = computeNavBadgeCounts(repo, activeInspCount);
  const totalTrashCount = bookTrashRecords.length + inspirationTrashRecords.length;
  const isCustomFontSize = settings.fontSize !== DEFAULT_SETTINGS.fontSize;

  return (
    <div
      className="h-11 px-2.5 lg:px-3 border-b flex items-center justify-between gap-1.5 lg:gap-2 shrink-0 z-30 select-none ink-shell-fixed-font"
      style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-ink)' }}
    >
      {/* Left: Book switcher + flush inline nav tabs */}
      <div className="flex items-center gap-1 min-w-0">
        <button
          type="button"
          onClick={() => setVaultModalOpen(true)}
          className="flex items-center gap-1.5 px-1.5 lg:px-2 py-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition shrink-0 max-w-[140px] xl:max-w-[170px]"
          title={tr('切换或新建作品（书架）', 'Switch or create book')}
        >
          <Feather className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-text)' }} />
          <span className="font-serif-editorial font-semibold text-[13px] truncate">
            {data.meta.title}
          </span>
          <ChevronsUpDown className="w-3 h-3 shrink-0 opacity-45" />
        </button>

        <div className="w-px h-4 mx-0.5 lg:mx-1 shrink-0" style={{ background: 'var(--border-ink)' }} />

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
                className="flex items-center gap-1 px-2 lg:px-2.5 py-1 rounded-lg text-[12px] cursor-pointer transition whitespace-nowrap shrink-0"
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

      {/* Right: Auto-save status + branch switcher + milestone + quick capture + tools */}
      <div className="flex items-center gap-1 shrink-0">
        {saveStatus === 'error' ? (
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
        ) : (
          <span
            className="hidden 2xl:inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] shrink-0"
            style={{ color: 'var(--text-faint)' }}
            title={tr(
              '所有编辑实时自动保存到本地文件，按 Ctrl+S 可立即校验落盘',
              'All edits are auto-saved locally. Press Ctrl+S to flush immediately.'
            )}
          >
            {saveStatus === 'saving' ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>{tr('保存中…', 'Saving…')}</span>
              </>
            ) : (
              <>
                <Check className="w-3 h-3" style={{ color: 'var(--accent-sage)' }} />
                <span>{tr('已自动保存', 'Auto-saved')}</span>
              </>
            )}
          </span>
        )}

        <div className="relative">
          <button
            type="button"
            onClick={onToggleBranchMenu}
            className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11.5px] font-medium cursor-pointer hover:bg-[var(--bg-hover)] transition max-w-[120px] xl:max-w-[140px]"
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-ink)',
              color: 'var(--text-ink)',
            }}
            title={tr(
              '切换平行剧情线（各线草稿自动独立保留）',
              'Switch story branch (each branch keeps its own draft automatically)'
            )}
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
                  background: repo.isDirty ? 'var(--accent-amber)' : 'var(--accent-sage)',
                }}
              />
            )}
            <span className="truncate">
              {formatBranchDisplayName(switchingBranch || repo.currentBranch, locale)}
            </span>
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
          className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition hover:opacity-90"
          style={{
            background: repo.isDirty ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
            color: repo.isDirty ? 'var(--accent-text)' : 'var(--text-muted)',
            border: repo.isDirty ? '1px solid var(--accent-indigo)' : '1px solid transparent',
          }}
          title={
            repo.isDirty
              ? tr(
                  '当前草稿已自动保存 · 点击存一个历史里程碑快照以便随时回溯或对比 (Ctrl+Shift+S)',
                  'Draft is auto-saved · Click to save a named milestone snapshot for history/comparison (Ctrl+Shift+S)'
                )
              : tr(
                  '当前内容已存为最新里程碑快照 (Ctrl+Shift+S)',
                  'Current state matches latest milestone snapshot (Ctrl+Shift+S)'
                )
          }
        >
          <BookmarkCheck className="w-3 h-3 shrink-0" />
          <span className="hidden xl:inline">{tr('存里程碑', 'Milestone')}</span>
          {repo.isDirty && (
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ background: 'var(--accent-amber)' }}
            />
          )}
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
            '随手记一条跨作品灵感 (Ctrl+Shift+N)',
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
          onClick={() => setViewMode('dashboard')}
          className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-medium cursor-pointer transition shrink-0 whitespace-nowrap hover:bg-[var(--bg-hover)]"
          style={
            viewMode === 'dashboard'
              ? {
                  background: 'var(--accent-indigo-soft)',
                  color: 'var(--accent-text)',
                  border: '1px solid var(--accent-indigo)',
                }
              : {
                  background: 'var(--bg-subtle)',
                  color: 'var(--text-muted)',
                  border: '1px solid var(--border-ink)',
                }
          }
          title={tr('全书统计看板 (Ctrl+9)', 'Book analytics dashboard (Ctrl+9)')}
          aria-label={tr('全书统计看板', 'Book analytics dashboard')}
          aria-current={viewMode === 'dashboard' ? 'page' : undefined}
        >
          <BarChart3 className="w-3 h-3 shrink-0" />
          <span className="hidden lg:inline">{tr('统计', 'Stats')}</span>
        </button>
        <button
          type="button"
          onClick={() => setTrashModalOpen(true)}
          className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-medium cursor-pointer transition shrink-0 whitespace-nowrap ${
            totalTrashCount > 0 ? 'hover:opacity-90' : 'hover:bg-[var(--bg-hover)]'
          }`}
          style={
            totalTrashCount > 0
              ? {
                  background: 'var(--accent-amber-soft)',
                  color: 'var(--accent-amber)',
                  border: '1px solid var(--border-ink)',
                }
              : {
                  background: 'var(--bg-subtle)',
                  color: 'var(--text-muted)',
                  border: '1px solid var(--border-ink)',
                }
          }
          title={
            totalTrashCount > 0
              ? tr(`废稿箱（${totalTrashCount} 条）`, `Trash & Scraps (${totalTrashCount})`)
              : tr('废稿箱', 'Trash & Scraps')
          }
          aria-label={tr('废稿箱', 'Trash & Scraps')}
        >
          <Trash2 className="w-3 h-3 shrink-0" />
          <span className="hidden lg:inline">{tr('废稿箱', 'Trash')}</span>
          {totalTrashCount > 0 && (
            <span className="text-[10.5px] font-mono-code leading-none">
              {totalTrashCount > 99 ? '99+' : totalTrashCount}
            </span>
          )}
        </button>
        <div className="relative">
          <button
            ref={fontBtnRef}
            type="button"
            onClick={() => {
              if (branchMenuOpen) onCloseBranchMenu();
              setFontPopoverOpen((v) => !v);
            }}
            aria-expanded={fontPopoverOpen}
            aria-haspopup="dialog"
            aria-label={tr('界面内容字号', 'Interface font size')}
            className={`px-1.5 py-1 rounded-lg font-serif-editorial text-[12px] font-semibold leading-none cursor-pointer transition hover:bg-[var(--bg-hover)] ${
              viewMode === 'write' && !fontPopoverOpen && !isCustomFontSize
                ? 'opacity-55 hover:opacity-100'
                : ''
            }`}
            style={
              fontPopoverOpen || isCustomFontSize
                ? {
                    background: 'var(--accent-indigo-soft)',
                    color: 'var(--accent-text)',
                  }
                : {
                    color: 'var(--text-muted)',
                  }
            }
            title={tr(
              `界面内容字号（当前 ${settings.fontSize}px）`,
              `Interface font size (${settings.fontSize}px)`
            )}
          >
            Aa
          </button>
          <FontSizeQuickPopover
            open={fontPopoverOpen}
            onClose={() => setFontPopoverOpen(false)}
            triggerRef={fontBtnRef}
            placement="bottom-right"
          />
        </div>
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
