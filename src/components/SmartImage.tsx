import React, { useEffect, useState } from 'react';
import { ExternalLink, ImageOff } from 'lucide-react';
import { isExternalImageUrl } from '../types/inspiration';

interface SmartImageProps {
  src: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  compact?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  onOpenExternal?: (url: string) => void;
}

/**
 * 统一图片展示组件：
 * - 外链图片自动附加 `referrerPolicy="no-referrer"`，绕过常见图床防盗链
 * - 加载失败（断网/防盗链/原链失效）时展示干净占位符与一键打开原链入口
 */
export const SmartImage: React.FC<SmartImageProps> = ({
  src,
  alt,
  className = '',
  style,
  compact = false,
  onClick,
  onOpenExternal,
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const external = isExternalImageUrl(src);

  if (!src || failed) {
    return (
      <div
        onClick={onClick}
        className={`flex flex-col items-center justify-center gap-1 text-center select-none ${className}`}
        style={{
          background: 'var(--bg-subtle)',
          color: 'var(--text-faint)',
          ...style,
        }}
        title={external ? `外链图片加载失败：${src}` : '图片无法显示'}
      >
        <ImageOff className={compact ? 'w-4 h-4 opacity-70' : 'w-5 h-5 opacity-70'} />
        {!compact && (
          <span className="text-[10.5px] px-2 leading-tight">
            {external ? '外链图加载失败' : '图片无法读取'}
          </span>
        )}
        {external && !compact && onOpenExternal && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenExternal(src);
            }}
            className="mt-0.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] cursor-pointer hover:underline"
            style={{
              background: 'var(--bg-elevated)',
              color: 'var(--accent-indigo)',
              border: '1px solid var(--border-ink)',
            }}
          >
            <ExternalLink className="w-2.5 h-2.5" /> 打开原图
          </button>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      style={style}
      loading="lazy"
      referrerPolicy={external ? 'no-referrer' : undefined}
      onClick={onClick}
      onError={() => setFailed(true)}
    />
  );
};
