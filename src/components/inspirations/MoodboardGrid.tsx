import React from 'react';
import { Image as ImageIcon, Pencil, Plus } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import { isExternalImageUrl, type InspirationItem } from '../../types/inspiration';
import { SmartImage } from '../SmartImage';
import type { MoodboardPhoto } from './types';

interface MoodboardGridProps {
  photos: MoodboardPhoto[];
  onPreviewImage: (url: string) => void;
  onEditItem: (item: InspirationItem) => void;
  onOpenExternalLink: (url: string) => void;
  onAddImageMaterial: () => void;
}

export const MoodboardGrid: React.FC<MoodboardGridProps> = React.memo(
  ({
    photos,
    onPreviewImage,
    onEditItem,
    onOpenExternalLink,
    onAddImageMaterial,
  }) => {
    const { tr } = useI18n();

    if (photos.length === 0) {
      return (
        <div className="max-w-md mx-auto mt-14 text-center space-y-3">
          <div
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
            style={{
              background: 'var(--accent-sage-soft)',
              color: 'var(--accent-sage)',
            }}
          >
            <ImageIcon className="w-6 h-6" />
          </div>
          <h3 className="font-serif-editorial text-base font-semibold">
            {tr('情绪板还没有参考图', 'No reference images on moodboard yet')}
          </h3>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {tr('新建素材或灵感时，直接 ', 'When creating a material or spark, press ')}
            <kbd className="font-mono-code px-1.5 py-0.5 rounded bg-[var(--bg-subtle)]">
              Ctrl+V
            </kbd>
            {tr(
              ' 粘贴截图或上传氛围图、服装/建筑参考图，这里会自动汇集成情绪板。',
              ' to paste screenshots or upload mood, costume, or architecture references. They appear here automatically.'
            )}
          </p>
          <button
            type="button"
            onClick={onAddImageMaterial}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium text-white cursor-pointer"
            style={{ background: 'var(--accent-sage)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            {tr('存入带图素材', 'Add image material')}
          </button>
        </div>
      );
    }

    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5">
        {photos.map(({ url, item, idx }) => (
          <div
            key={`${item.id}-${idx}`}
            className="group relative rounded-2xl overflow-hidden border paper-card flex flex-col"
            style={{ borderColor: 'var(--border-ink)' }}
          >
            <button
              type="button"
              onClick={() => onPreviewImage(url)}
              className="relative aspect-[4/3] w-full overflow-hidden cursor-pointer block"
            >
              <SmartImage
                src={url}
                alt={item.title || tr('参考图', 'Reference image')}
                className="w-full h-full object-cover group-hover:scale-[1.03] transition duration-200"
                onOpenExternal={onOpenExternalLink}
              />
              {isExternalImageUrl(url) && (
                <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded text-[10px] font-medium bg-black/60 text-white">
                  {tr('外链', 'URL')}
                </span>
              )}
            </button>
            <div className="px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-medium truncate">
                  {item.title || item.content.slice(0, 18) || tr('未命名参考图', 'Untitled reference')}
                </div>
                {item.tags.length > 0 && (
                  <div
                    className="text-[10.5px] truncate mt-0.5"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {item.tags.map((t) => `#${t}`).join(' ')}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => onEditItem(item)}
                className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                style={{ color: 'var(--text-faint)' }}
                title={tr('编辑所属条目', 'Edit parent item')}
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    );
  }
);

MoodboardGrid.displayName = 'MoodboardGrid';
