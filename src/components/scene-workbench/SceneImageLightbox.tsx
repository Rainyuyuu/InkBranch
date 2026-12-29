import React, { useEffect } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import { isExternalImageUrl } from '../../types/inspiration';
import { SmartImage } from '../SmartImage';

export interface SceneImageLightboxProps {
  url: string | null;
  onClose: () => void;
  onOpenExternal: (url: string) => Promise<void>;
}

export const SceneImageLightbox: React.FC<SceneImageLightboxProps> = ({
  url,
  onClose,
  onOpenExternal,
}) => {
  const { tr } = useI18n();

  useEffect(() => {
    if (!url) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [url, onClose]);

  if (!url) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-3 bg-black/80 p-6 cursor-pointer"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={tr('参考图大图预览', 'Reference image preview')}
    >
      <div
        className="max-w-full max-h-[85vh] flex items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        <SmartImage
          src={url}
          alt={tr('参考图大图', 'Reference image preview')}
          className="max-w-full max-h-[85vh] rounded-2xl shadow-2xl object-contain min-w-[200px] min-h-[140px]"
          onOpenExternal={(ext) => {
            void onOpenExternal(ext);
          }}
        />
      </div>
      <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
        {isExternalImageUrl(url) && (
          <button
            type="button"
            onClick={() => {
              void onOpenExternal(url);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs bg-white/15 text-white hover:bg-white/25 cursor-pointer transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {tr('在浏览器打开原图', 'Open original image in browser')}
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs bg-white/15 text-white hover:bg-white/25 cursor-pointer transition"
        >
          <X className="w-3.5 h-3.5" />
          {tr('关闭预览', 'Close preview')}
        </button>
      </div>
    </div>
  );
};
