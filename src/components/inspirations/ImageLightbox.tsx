import React, { useEffect } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import { isExternalImageUrl } from '../../types/inspiration';
import { SmartImage } from '../SmartImage';

interface ImageLightboxProps {
  src: string | null;
  onClose: () => void;
  onOpenExternal: (url: string) => void;
}

export const ImageLightbox: React.FC<ImageLightboxProps> = ({
  src,
  onClose,
  onOpenExternal,
}) => {
  const { tr } = useI18n();

  useEffect(() => {
    if (!src) return;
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
  }, [src, onClose]);

  if (!src) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-3 bg-black/80 p-6 backdrop-blur-xs cursor-pointer"
      onClick={onClose}
    >
      <div
        className="max-w-full max-h-[85vh] flex items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        <SmartImage
          src={src}
          alt={tr('参考图大图预览', 'Reference image preview')}
          className="max-w-full max-h-[85vh] rounded-2xl shadow-2xl object-contain min-w-[200px] min-h-[140px]"
          onOpenExternal={onOpenExternal}
        />
      </div>
      <div
        className="flex items-center gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        {isExternalImageUrl(src) && (
          <button
            type="button"
            onClick={() => onOpenExternal(src)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs bg-white/15 text-white hover:bg-white/25 cursor-pointer transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {tr('在浏览器打开原图', 'Open original in browser')}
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
