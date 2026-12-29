import React from 'react';
import {
  Eraser,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  Plus,
  Search,
  Tag,
  X,
} from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import type { InspirationKind } from '../../types/inspiration';
import type { KindFilter, MediaFilter, ScopeFilter, ViewLayout } from './types';

interface InspirationsToolbarProps {
  kindFilter: KindFilter;
  onKindFilterChange: (kind: KindFilter) => void;
  scope: ScopeFilter;
  onScopeChange: (scope: ScopeFilter) => void;
  mediaFilter: MediaFilter;
  onMediaFilterChange: (filter: MediaFilter) => void;
  layout: ViewLayout;
  onLayoutChange: (layout: ViewLayout) => void;
  search: string;
  onSearchChange: (value: string) => void;
  activeTag: string;
  onActiveTagChange: (tag: string) => void;
  allTags: [string, number][];
  activeCount: number;
  inspCount: number;
  matCount: number;
  archivedCount: number;
  storageDir: string | null;
  materialsDir: string | null;
  cleaningOrphans: boolean;
  onCleanOrphans: () => void;
  onRevealFolder: () => void;
  onQuickCapture: (kind: InspirationKind) => void;
}

export const InspirationsToolbar: React.FC<InspirationsToolbarProps> = ({
  kindFilter,
  onKindFilterChange,
  scope,
  onScopeChange,
  mediaFilter,
  onMediaFilterChange,
  layout,
  onLayoutChange,
  search,
  onSearchChange,
  activeTag,
  onActiveTagChange,
  allTags,
  activeCount,
  inspCount,
  matCount,
  archivedCount,
  storageDir,
  materialsDir,
  cleaningOrphans,
  onCleanOrphans,
  onRevealFolder,
  onQuickCapture,
}) => {
  const { tr } = useI18n();

  const folderTooltip = storageDir
    ? `${tr('灵感目录：', 'Inspirations folder: ')}${storageDir}${
        materialsDir ? `\n${tr('素材专用目录：', 'Materials folder: ')}${materialsDir}` : ''
      }`
    : '';

  return (
    <>
      {/* Single-Row 48px Header */}
      <header
        className="h-12 px-5 border-b flex items-center justify-between gap-3 shrink-0"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <h2 className="font-serif-editorial text-[15px] font-semibold tracking-tight shrink-0">
            {tr('灵感素材库', 'Inspirations & materials')}
          </h2>

          {/* Kind Segmented Switch */}
          <div
            className="inline-flex items-center rounded-lg p-0.5 text-xs shrink-0"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
          >
            {(
              [
                { id: 'all', label: tr(`全部 ${activeCount}`, `All ${activeCount}`) },
                { id: 'inspiration', label: tr(`灵感 ${inspCount}`, `Sparks ${inspCount}`) },
                { id: 'material', label: tr(`素材 ${matCount}`, `Materials ${matCount}`) },
              ] as const
            ).map((tab) => {
              const active = kindFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onKindFilterChange(tab.id)}
                  className="px-2 py-0.5 rounded-md text-[11.5px] cursor-pointer transition whitespace-nowrap"
                  style={{
                    background: active ? 'var(--bg-elevated)' : 'transparent',
                    color: active ? 'var(--text-ink)' : 'var(--text-muted)',
                    fontWeight: active ? 600 : 400,
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <span className="text-xs hidden xl:inline truncate" style={{ color: 'var(--text-faint)' }}>
            {tr(
              '闪念碎片、考据摘录、库内笔记、参考图与网页链接 · 跨作品随时调用',
              'Sparks, research excerpts, Vault notes, reference images & links · Shared across projects'
            )}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Layout Switch: Cards vs Moodboard */}
          <div
            className="inline-flex items-center rounded-lg p-0.5"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
          >
            <button
              type="button"
              onClick={() => onLayoutChange('cards')}
              className="flex items-center gap-1 px-2 py-1 rounded-md text-[11.5px] cursor-pointer transition"
              style={{
                background: layout === 'cards' ? 'var(--bg-elevated)' : 'transparent',
                color: layout === 'cards' ? 'var(--text-ink)' : 'var(--text-muted)',
                fontWeight: layout === 'cards' ? 600 : 400,
              }}
              title={tr('卡片流视图', 'Card grid view')}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{tr('卡片', 'Cards')}</span>
            </button>
            <button
              type="button"
              onClick={() => onLayoutChange('moodboard')}
              className="flex items-center gap-1 px-2 py-1 rounded-md text-[11.5px] cursor-pointer transition"
              style={{
                background: layout === 'moodboard' ? 'var(--bg-elevated)' : 'transparent',
                color: layout === 'moodboard' ? 'var(--text-ink)' : 'var(--text-muted)',
                fontWeight: layout === 'moodboard' ? 600 : 400,
              }}
              title={tr('参考图情绪板视图', 'Visual moodboard view')}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{tr('图墙', 'Moodboard')}</span>
            </button>
          </div>

          {storageDir && (
            <>
              <button
                type="button"
                disabled={cleaningOrphans}
                onClick={onCleanOrphans}
                className="hidden md:flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs cursor-pointer transition hover:bg-[var(--bg-hover)] disabled:opacity-50"
                style={{
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--text-muted)',
                }}
                title={tr(
                  '扫描并清理素材与灵感目录中未被引用的孤儿图片',
                  'Scan and remove unused orphan images from media folders'
                )}
              >
                <Eraser className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">
                  {cleaningOrphans ? tr('扫描中…', 'Scanning…') : tr('清理孤儿图', 'Clean orphans')}
                </span>
              </button>

              <button
                type="button"
                onClick={onRevealFolder}
                className="hidden md:flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs cursor-pointer transition hover:bg-[var(--bg-hover)]"
                style={{
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--text-muted)',
                }}
                title={folderTooltip}
              >
                <FolderOpen className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onQuickCapture('material')}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition hover:opacity-95"
            style={{
              background: 'var(--accent-sage-soft)',
              color: 'var(--accent-sage)',
              border: '1px solid var(--border-ink)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            {tr('存素材', 'Material')}
          </button>

          <button
            type="button"
            onClick={() => onQuickCapture('inspiration')}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer shadow-xs transition hover:opacity-95"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            {tr('记灵感', 'Spark')}
          </button>
        </div>
      </header>

      {/* Clean Minimal Filter & Search Bar */}
      <div
        className="px-5 py-2 border-b flex flex-wrap items-center gap-2 shrink-0"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div
          className="flex items-center gap-2 px-2.5 py-1 rounded-lg flex-1 min-w-[180px] max-w-xs"
          style={{
            background: 'var(--bg-subtle)',
            border: '1px solid transparent',
          }}
        >
          <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
          <input
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={tr(
              '搜索标题、正文、笔记、标签或链接…',
              'Search title, content, notes, tags, or links…'
            )}
            className="w-full bg-transparent text-xs outline-none border-0 shadow-none"
            style={{ color: 'var(--text-ink)' }}
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="cursor-pointer opacity-60 hover:opacity-100"
              title={tr('清除搜索', 'Clear search')}
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Scope tabs */}
        <div className="flex items-center gap-1 text-xs">
          {(
            [
              { id: 'active', label: tr(`全部可用 ${activeCount}`, `Active ${activeCount}`) },
              { id: 'general', label: tr('全作品通用', 'All projects') },
              { id: 'current-book', label: tr('标给本书', 'This project') },
              { id: 'archived', label: tr(`已归档 ${archivedCount}`, `Archived ${archivedCount}`) },
            ] as const
          ).map((tab) => {
            const active = scope === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onScopeChange(tab.id)}
                className="px-2 py-1 rounded-lg text-xs cursor-pointer transition whitespace-nowrap"
                style={{
                  background: active ? 'var(--bg-subtle)' : 'transparent',
                  color: active ? 'var(--text-ink)' : 'var(--text-muted)',
                  fontWeight: active ? 600 : 400,
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="w-px h-4 hidden sm:block" style={{ background: 'var(--border-ink)' }} />

        {/* Attachment / Form Quick Filters */}
        <div className="flex items-center gap-1 text-[11.5px]">
          {(
            [
              { id: 'images', label: tr('含参考图', 'Images'), icon: ImageIcon },
              { id: 'notes', label: tr('库内笔记', 'Vault notes'), icon: FileText },
              { id: 'links', label: tr('网页链接', 'Web links'), icon: Link2 },
            ] as const
          ).map((mf) => {
            const Icon = mf.icon;
            const active = mediaFilter === mf.id;
            return (
              <button
                key={mf.id}
                type="button"
                onClick={() => onMediaFilterChange(active ? 'all' : mf.id)}
                className="flex items-center gap-1 px-2 py-1 rounded-lg cursor-pointer transition whitespace-nowrap"
                style={{
                  background: active ? 'var(--accent-indigo-soft)' : 'transparent',
                  color: active ? 'var(--accent-indigo)' : 'var(--text-muted)',
                  fontWeight: active ? 600 : 400,
                }}
              >
                <Icon className="w-3 h-3" />
                {mf.label}
              </button>
            );
          })}
        </div>

        {/* Tag Strip */}
        {allTags.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap w-full pt-0.5">
            <Tag className="w-3 h-3 shrink-0" style={{ color: 'var(--text-faint)' }} />
            <button
              type="button"
              onClick={() => onActiveTagChange('all')}
              className="px-2 py-0.5 rounded-full text-[11px] cursor-pointer transition"
              style={{
                background: activeTag === 'all' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
                color: activeTag === 'all' ? '#fff' : 'var(--text-muted)',
              }}
            >
              {tr('全部标签', 'All tags')}
            </button>
            {allTags.map(([tg, count]) => (
              <button
                key={tg}
                type="button"
                onClick={() => onActiveTagChange(activeTag === tg ? 'all' : tg)}
                className="px-2 py-0.5 rounded-full text-[11px] cursor-pointer transition"
                style={{
                  background: activeTag === tg ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
                  color: activeTag === tg ? '#fff' : 'var(--text-muted)',
                }}
              >
                #{tg} <span className="opacity-70">{count}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
};
