import React from 'react';
import { X } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import { isExternalImageUrl } from '../../types/inspiration';
import { SmartImage } from '../SmartImage';

interface QuickCaptureImageListProps {
  images: string[];
  resolveMediaUrl: (ref?: string) => string;
  onRemoveImage: (index: number) => void;
  onPreviewImage: (url: string) => void;
}

export const QuickCaptureImageList: React.FC<QuickCaptureImageListProps> = ({
  images,
  resolveMediaUrl,
  onRemoveImage,
  onPreviewImage,
}) => {
  const { tr } = useI18n();

  if (images.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {images.map((img, idx) => {
        const external = isExternalImageUrl(img);
        const resolvedUrl = resolveMediaUrl(img);
        return (
          <div
            key={`${img}-${idx}`}
            className="relative group w-20 h-20 rounded-xl overflow-hidden border"
            style={{ borderColor: 'var(--border-ink)' }}
          >
            <button
              type="button"
              onClick={() => onPreviewImage(resolvedUrl)}
              className="w-full h-full block cursor-pointer"
              title={tr('点击查看大图', 'Click to preview')}
            >
              <SmartImage
                src={resolvedUrl}
                alt={tr('参考附图', 'Reference image')}
                compact
                className="w-full h-full object-cover"
              />
            </button>
            {external && (
              <span
                className="absolute bottom-1 left-1 px-1 py-0.5 rounded text-[9px] font-medium bg-black/65 text-white pointer-events-none"
                title={img}
              >
                {tr('外链', 'URL')}
              </span>
            )}
            <button
              type="button"
              onClick={() => onRemoveImage(idx)}
              className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/65 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition cursor-pointer"
              title={tr('移除图片', 'Remove image')}
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

interface QuickCaptureExternalImageFormProps {
  extImgUrl: string;
  onExtImgUrlChange: (url: string) => void;
  onAddExternalImage: () => void;
  inputStyle: React.CSSProperties;
}

export const QuickCaptureExternalImageForm: React.FC<QuickCaptureExternalImageFormProps> = ({
  extImgUrl,
  onExtImgUrlChange,
  onAddExternalImage,
  inputStyle,
}) => {
  const { tr } = useI18n();

  return (
    <div
      className="p-3 rounded-xl space-y-2"
      style={{
        background: 'var(--bg-subtle)',
        border: '1px solid var(--border-ink)',
      }}
    >
      <div className="flex items-center gap-2">
        <input
          value={extImgUrl}
          onChange={(e) => onExtImgUrlChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              onAddExternalImage();
            }
          }}
          placeholder={tr(
            '粘贴图片直链（https://...jpg / png / webp），不占用仓库同步空间',
            'Paste direct image URL (https://...jpg / png / webp) without using Vault storage'
          )}
          className="flex-1 px-2.5 py-1.5 rounded-lg text-xs outline-none"
          style={inputStyle}
          autoFocus
        />
        <button
          type="button"
          onClick={onAddExternalImage}
          className="px-3 py-1.5 rounded-lg text-xs text-white cursor-pointer shrink-0"
          style={{ background: 'var(--accent-amber)' }}
        >
          {tr('加入图片', 'Add image')}
        </button>
      </div>
      <div className="text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
        {tr(
          '外链图会直接渲染在卡片与图墙中（已自动配置无来源头以减少图床防盗链），不会下载到本地。',
          'External images render directly in cards and moodboard (with no-referrer to reduce hotlink blocking) without downloading locally.'
        )}
      </div>
    </div>
  );
};
