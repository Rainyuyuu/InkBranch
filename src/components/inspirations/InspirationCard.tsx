import React from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Flag,
  Layers,
  Link2,
  Pencil,
  Pin,
  Plus,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import {
  getInspirationKind,
  isExternalImageUrl,
  type InspirationItem,
} from '../../types/inspiration';
import { useContextMenu } from '../ContextMenu';
import { SmartImage } from '../SmartImage';
import { formatLinkPlatform, formatShortDate } from './types';

interface InspirationCardProps {
  item: InspirationItem;
  currentBookTitle: string;
  isCopied: boolean;
  adoptMenuOpen: boolean;
  isDropTarget: boolean;
  resolveMediaUrl: (ref?: string) => string;
  onToggleAdoptMenu: (id: string | null) => void;
  onDragEnterCard: (id: string) => void;
  onDragLeaveCard: (id: string) => void;
  onDropOnCard: (e: React.DragEvent, item: InspirationItem) => void;
  onEdit: (item: InspirationItem) => void;
  onCopy: (item: InspirationItem) => void;
  onToggleKind: (item: InspirationItem) => void;
  onTogglePin: (id: string) => void;
  onToggleArchive: (id: string) => void;
  onDelete: (item: InspirationItem) => void;
  onSelectTag: (tag: string) => void;
  onPreviewImage: (url: string) => void;
  onOpenVaultNote: (path: string) => void;
  onOpenExternalLink: (url: string) => void;
  onAdoptNewScene: (item: InspirationItem) => void;
  onAdoptAppendScene: (item: InspirationItem) => void;
  onAdoptForeshadowing: (item: InspirationItem) => void;
  onAdoptWorld: (item: InspirationItem) => void;
  onAdoptCharacter: (item: InspirationItem) => void;
}

export const InspirationCard: React.FC<InspirationCardProps> = React.memo(
  ({
    item,
    currentBookTitle,
    isCopied,
    adoptMenuOpen,
    isDropTarget,
    resolveMediaUrl,
    onToggleAdoptMenu,
    onDragEnterCard,
    onDragLeaveCard,
    onDropOnCard,
    onEdit,
    onCopy,
    onToggleKind,
    onTogglePin,
    onToggleArchive,
    onDelete,
    onSelectTag,
    onPreviewImage,
    onOpenVaultNote,
    onOpenExternalLink,
    onAdoptNewScene,
    onAdoptAppendScene,
    onAdoptForeshadowing,
    onAdoptWorld,
    onAdoptCharacter,
  }) => {
    const { tr, isEn } = useI18n();
    const { openContextMenu } = useContextMenu();

    const isMat = getInspirationKind(item) === 'material';
    const vaultNotes = item.vaultNotes ?? [];

    const handleContextMenu = (e: React.MouseEvent) => {
      const kindLabel = isMat ? tr('素材', 'Material') : tr('灵感', 'Spark');
      openContextMenu(
        e,
        [
          {
            label: isMat ? tr('编辑素材', 'Edit material') : tr('编辑灵感', 'Edit spark'),
            icon: <Pencil className="w-3.5 h-3.5" />,
            onClick: () => onEdit(item),
          },
          {
            label: tr('复制内容', 'Copy text'),
            icon: <Copy className="w-3.5 h-3.5" />,
            onClick: () => onCopy(item),
          },
          {
            label: isMat
              ? tr('转为灵感碎片', 'Convert to spark')
              : tr('转为参考素材', 'Convert to material'),
            icon: isMat ? (
              <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />
            ) : (
              <Archive className="w-3.5 h-3.5" style={{ color: 'var(--accent-sage)' }} />
            ),
            onClick: () => onToggleKind(item),
          },
          {
            label: item.pinned ? tr('取消置顶', 'Unpin') : tr('置顶', 'Pin'),
            icon: <Pin className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
            onClick: () => onTogglePin(item.id),
          },
          { type: 'divider' },
          {
            label: tr(
              `转为《${currentBookTitle}》的新场景`,
              `Create scene in "${currentBookTitle}"`
            ),
            icon: <Layers className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
            onClick: () => onAdoptNewScene(item),
          },
          {
            label: tr('塞进已有场景…', 'Append to existing scene…'),
            icon: <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-sage)' }} />,
            onClick: () => onAdoptAppendScene(item),
          },
          {
            label: tr('转为伏笔坑位', 'Create foreshadowing thread'),
            icon: <Flag className="w-3.5 h-3.5" style={{ color: 'var(--accent-vermilion)' }} />,
            onClick: () => onAdoptForeshadowing(item),
          },
          {
            label: tr('转为设定词条', 'Create world entry'),
            icon: <BookOpen className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
            onClick: () => onAdoptWorld(item),
          },
          {
            label: tr('转为新角色', 'Create character'),
            icon: <Users className="w-3.5 h-3.5" />,
            onClick: () => onAdoptCharacter(item),
          },
          { type: 'divider' },
          {
            label: item.archived ? tr('移回可用列表', 'Restore from archive') : tr('归档', 'Archive'),
            icon: item.archived ? (
              <ArchiveRestore className="w-3.5 h-3.5" />
            ) : (
              <Archive className="w-3.5 h-3.5" />
            ),
            onClick: () => onToggleArchive(item.id),
          },
          {
            label: tr('删除', 'Delete'),
            danger: true,
            icon: <Trash2 className="w-3.5 h-3.5" />,
            onClick: () => onDelete(item),
          },
        ],
        item.title
          ? `${kindLabel}: ${item.title}`
          : isMat
            ? tr('参考素材', 'Reference material')
            : tr('灵感碎片', 'Spark')
      );
    };

    return (
      <article
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onDragEnterCard(item.id);
        }}
        onDragLeave={(e) => {
          e.stopPropagation();
          onDragLeaveCard(item.id);
        }}
        onDrop={(e) => onDropOnCard(e, item)}
        onContextMenu={handleContextMenu}
        className="paper-card rounded-2xl p-4 flex flex-col gap-3 relative transition"
        style={{
          borderColor: isDropTarget
            ? 'var(--accent-sage)'
            : item.pinned
              ? 'var(--accent-amber)'
              : 'var(--border-ink)',
          boxShadow: isDropTarget ? '0 0 0 3px var(--accent-sage-soft)' : undefined,
        }}
      >
        {/* Card Top Meta */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            {item.title && (
              <h3 className="font-serif-editorial font-semibold text-sm leading-snug">
                {item.title}
              </h3>
            )}
            <div className="flex flex-wrap items-center gap-1.5 mt-1">
              <span
                className="text-[10.5px] px-1.5 py-0.5 rounded-md font-medium"
                style={{
                  background: isMat ? 'var(--accent-sage-soft)' : 'var(--accent-amber-soft)',
                  color: isMat ? 'var(--accent-sage)' : 'var(--accent-amber)',
                }}
              >
                {isMat ? tr('素材', 'Material') : tr('灵感', 'Spark')}
              </span>
              <span
                className="text-[10.5px] px-1.5 py-0.5 rounded-md"
                style={{
                  background: item.bookScope ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
                  color: item.bookScope ? 'var(--accent-indigo)' : 'var(--text-faint)',
                }}
              >
                {item.bookScope
                  ? isEn
                    ? item.bookScope
                    : `《${item.bookScope}》`
                  : tr('全作品通用', 'All projects')}
              </span>
              <span className="text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
                {formatShortDate(item.updatedAt, isEn)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onCopy(item)}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
              style={{
                color: isCopied ? 'var(--accent-sage)' : 'var(--text-faint)',
              }}
              title={tr('一键复制内容', 'Copy text')}
            >
              {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => onTogglePin(item.id)}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
              style={{
                color: item.pinned ? 'var(--accent-amber)' : 'var(--text-faint)',
              }}
              title={item.pinned ? tr('取消置顶', 'Unpin') : tr('置顶', 'Pin')}
            >
              <Pin className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onEdit(item)}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
              style={{ color: 'var(--text-faint)' }}
              title={tr('编辑', 'Edit')}
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Text Content */}
        {item.content && (
          <div
            className="text-xs leading-relaxed whitespace-pre-wrap break-words"
            style={{ color: 'var(--text-ink)' }}
          >
            {item.content}
          </div>
        )}

        {/* Linked Obsidian Vault Notes */}
        {vaultNotes.length > 0 && (
          <div className="space-y-1.5">
            {vaultNotes.map((vn) => (
              <button
                key={vn.id}
                type="button"
                onClick={() => onOpenVaultNote(vn.path)}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left text-xs cursor-pointer transition hover:opacity-90"
                style={{
                  background: 'var(--accent-sage-soft)',
                  border: '1px solid var(--border-ink)',
                }}
                title={tr(
                  `点击在 Obsidian 分屏打开笔记：${vn.path}`,
                  `Open note in Obsidian split pane: ${vn.path}`
                )}
              >
                <div className="min-w-0 flex-1">
                  <div
                    className="flex items-center gap-1.5 font-medium truncate"
                    style={{ color: 'var(--accent-sage)' }}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{vn.title}</span>
                  </div>
                  <div
                    className="text-[10.5px] font-mono-code truncate mt-0.5 opacity-80"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {vn.path}
                  </div>
                </div>
                <span
                  className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded shrink-0"
                  style={{
                    background: 'var(--bg-elevated)',
                    color: 'var(--accent-sage)',
                  }}
                >
                  {tr('分屏阅读', 'Split view')}
                  <ArrowUpRight className="w-2.5 h-2.5" />
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Images */}
        {item.images.length > 0 && (
          <div className="grid grid-cols-3 gap-1.5">
            {item.images.map((img, idx) => {
              const url = resolveMediaUrl(img);
              const external = isExternalImageUrl(img);
              return (
                <button
                  key={`${img}-${idx}`}
                  type="button"
                  onClick={() => onPreviewImage(url)}
                  className="relative aspect-square rounded-xl overflow-hidden border cursor-pointer hover:opacity-90 transition"
                  style={{ borderColor: 'var(--border-ink)' }}
                >
                  <SmartImage
                    src={url}
                    alt={tr('参考附图', 'Reference image')}
                    compact
                    className="w-full h-full object-cover"
                  />
                  {external && (
                    <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded text-[9px] font-medium bg-black/60 text-white">
                      {tr('外链', 'URL')}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Clickable Web / Video Links */}
        {item.links.length > 0 && (
          <div className="space-y-1.5">
            {item.links.map((lk) => (
              <button
                key={lk.id}
                type="button"
                onClick={() => onOpenExternalLink(lk.url)}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left text-xs cursor-pointer transition hover:border-[var(--accent-indigo)]"
                style={{
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-ink)',
                }}
                title={tr(`点击在浏览器打开：${lk.url}`, `Open in browser: ${lk.url}`)}
              >
                <div className="min-w-0 flex-1">
                  <div
                    className="flex items-center gap-1.5 font-medium truncate"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    <Link2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{lk.title || lk.url}</span>
                  </div>
                  {lk.note && (
                    <div
                      className="text-[11px] truncate mt-0.5"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {lk.note}
                    </div>
                  )}
                </div>
                <span
                  className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded shrink-0"
                  style={{
                    background: 'var(--bg-elevated)',
                    color: 'var(--text-muted)',
                  }}
                >
                  {formatLinkPlatform(lk.url, isEn)}
                  <ExternalLink className="w-2.5 h-2.5" />
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Custom Tags */}
        {item.tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {item.tags.map((tg) => (
              <button
                key={tg}
                type="button"
                onClick={() => onSelectTag(tg)}
                className="text-[11px] px-2 py-0.5 rounded-full cursor-pointer transition hover:opacity-80"
                style={{
                  background: 'var(--bg-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                #{tg}
              </button>
            ))}
          </div>
        )}

        {/* Adoption History */}
        {(item.adoptions ?? []).length > 0 && (
          <div className="pt-2 border-t space-y-1" style={{ borderColor: 'var(--border-ink)' }}>
            {item.adoptions.slice(0, 2).map((ad) => (
              <div
                key={ad.id}
                className="flex items-center gap-1.5 text-[11px]"
                style={{ color: 'var(--accent-sage)' }}
              >
                <Check className="w-3 h-3 shrink-0" />
                <span className="truncate">
                  {tr(
                    `已用于《${ad.projectName}》· ${ad.targetTitle}`,
                    `Used in ${ad.projectName} · ${ad.targetTitle}`
                  )}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Card Footer: Adopt into Current Novel + Archive/Delete */}
        <div
          className="pt-2.5 border-t flex items-center justify-between gap-2 relative"
          style={{ borderColor: 'var(--border-ink)' }}
        >
          <div className="relative">
            <button
              type="button"
              onClick={() => onToggleAdoptMenu(adoptMenuOpen ? null : item.id)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition"
              style={{
                background: 'var(--accent-indigo-soft)',
                color: 'var(--accent-indigo)',
              }}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              {tr('用到当前作品', 'Use in project')}
            </button>

            {adoptMenuOpen && (
              <div
                className="absolute left-0 bottom-9 w-56 paper-elevated rounded-xl p-1.5 z-30 space-y-0.5"
                onMouseLeave={() => onToggleAdoptMenu(null)}
              >
                <div
                  className="px-2.5 py-1 text-[10.5px] font-medium truncate"
                  style={{ color: 'var(--text-faint)' }}
                >
                  {tr(`转化为《${currentBookTitle}》的内容`, `Send to "${currentBookTitle}"`)}
                </div>
                <button
                  type="button"
                  onClick={() => onAdoptNewScene(item)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
                  {tr('转为新场景（进待安排池）', 'Create new scene (inbox)')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onToggleAdoptMenu(null);
                    onAdoptAppendScene(item);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-sage)' }} />
                  {tr('塞进已有场景…', 'Append to existing scene…')}
                </button>
                <button
                  type="button"
                  onClick={() => onAdoptForeshadowing(item)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-vermilion)' }} />
                  {tr('转为伏笔坑位', 'Create foreshadowing thread')}
                </button>
                <button
                  type="button"
                  onClick={() => onAdoptWorld(item)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-amber)' }} />
                  {tr('转为设定词条', 'Create world entry')}
                </button>
                <button
                  type="button"
                  onClick={() => onAdoptCharacter(item)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
                  {tr('转为新角色', 'Create character')}
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleArchive(item.id)}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
              style={{ color: 'var(--text-faint)' }}
              title={item.archived ? tr('移回可用列表', 'Restore from archive') : tr('归档', 'Archive')}
            >
              {item.archived ? (
                <ArchiveRestore className="w-3.5 h-3.5" />
              ) : (
                <Archive className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onDelete(item)}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
              style={{ color: 'var(--text-faint)' }}
              title={tr('删除', 'Delete')}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </article>
    );
  }
);

InspirationCard.displayName = 'InspirationCard';
