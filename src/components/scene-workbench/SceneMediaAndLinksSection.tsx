import React, { useRef, useState } from 'react';
import { ExternalLink, ImagePlus, Link2, Sparkles, X } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import {
  detectLinkPlatform,
  isExternalImageUrl,
  normalizeUrl,
  type InspirationItem,
} from '../../types/inspiration';
import type { SceneReferenceLink } from '../../types/novel';
import { SmartImage } from '../SmartImage';
import { SceneInspirationPickerPanel } from './SceneInspirationPickerPanel';

export interface SceneMediaAndLinksSectionProps {
  images: string[];
  links: SceneReferenceLink[];
  inspirations: InspirationItem[];
  inputStyle: React.CSSProperties;
  resolveAssetUrl: (ref: string) => string;
  onUploadImages: (files: FileList | null) => Promise<void>;
  onRemoveImage: (idx: number) => void;
  onAddLink: (link: SceneReferenceLink) => void;
  onRemoveLink: (linkId: string) => void;
  onOpenExternalLink: (url: string) => Promise<void>;
  onPullInspiration: (inspirationId: string) => void;
  onOpenLightbox: (url: string) => void;
}

export const SceneMediaAndLinksSection: React.FC<SceneMediaAndLinksSectionProps> = ({
  images,
  links,
  inspirations,
  inputStyle,
  resolveAssetUrl,
  onUploadImages,
  onRemoveImage,
  onAddLink,
  onRemoveLink,
  onOpenExternalLink,
  onPullInspiration,
  onOpenLightbox,
}) => {
  const { tr } = useI18n();
  const [showLinkAdder, setShowLinkAdder] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkNote, setLinkNote] = useState('');
  const [inspPickerOpen, setInspPickerOpen] = useState(false);

  const imgInputRef = useRef<HTMLInputElement | null>(null);

  const handleSaveLink = () => {
    const url = normalizeUrl(linkUrl);
    if (!url) return;
    onAddLink({
      id: `slnk-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      url,
      title: linkTitle.trim() || detectLinkPlatform(url),
      note: linkNote.trim() || undefined,
    });
    setLinkUrl('');
    setLinkTitle('');
    setLinkNote('');
    setShowLinkAdder(false);
  };

  return (
    <section className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-semibold">
          {tr(
            '参考素材（配图、视频/网页链接或引入灵感）',
            'Reference media (images, links, or inspirations)'
          )}
        </label>
        <div className="flex items-center gap-1.5">
          <input
            ref={imgInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = e.target.files;
              void onUploadImages(files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => imgInputRef.current?.click()}
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] cursor-pointer hover:bg-[var(--bg-hover)]"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
          >
            <ImagePlus className="w-3 h-3" />
            {tr('配图', 'Image')}
          </button>
          <button
            type="button"
            onClick={() => setShowLinkAdder((v) => !v)}
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] cursor-pointer hover:bg-[var(--bg-hover)]"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
          >
            <Link2 className="w-3 h-3" />
            {tr('加链接', 'Add link')}
          </button>
          <button
            type="button"
            onClick={() => setInspPickerOpen((v) => !v)}
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] cursor-pointer"
            style={{
              background: 'var(--accent-amber-soft)',
              color: 'var(--accent-amber)',
            }}
          >
            <Sparkles className="w-3 h-3" />
            {tr('从灵感素材库引入', 'Insert from library')}
          </button>
        </div>
      </div>

      {showLinkAdder && (
        <div
          className="p-3 rounded-xl space-y-2"
          style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
        >
          <input
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder={tr('粘贴参考视频或网页 URL…', 'Paste a reference video or web URL...')}
            className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
            style={inputStyle}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              value={linkTitle}
              onChange={(e) => setLinkTitle(e.target.value)}
              placeholder={tr('链接名称（选填）', 'Link title (optional)')}
              className="px-2.5 py-1.5 rounded-lg text-xs outline-none"
              style={inputStyle}
            />
            <input
              value={linkNote}
              onChange={(e) => setLinkNote(e.target.value)}
              placeholder={tr('备注（选填）', 'Note (optional)')}
              className="px-2.5 py-1.5 rounded-lg text-xs outline-none"
              style={inputStyle}
            />
          </div>
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setShowLinkAdder(false)}
              className="px-2.5 py-1 rounded-lg text-xs cursor-pointer"
            >
              {tr('取消', 'Cancel')}
            </button>
            <button
              type="button"
              onClick={handleSaveLink}
              className="px-3 py-1 rounded-lg text-xs text-white cursor-pointer"
              style={{ background: 'var(--accent-indigo)' }}
            >
              {tr('保存链接', 'Save link')}
            </button>
          </div>
        </div>
      )}

      {inspPickerOpen && (
        <SceneInspirationPickerPanel
          inspirations={inspirations}
          inputStyle={inputStyle}
          onSelectInspiration={(inspId) => {
            onPullInspiration(inspId);
            setInspPickerOpen(false);
          }}
          onClose={() => setInspPickerOpen(false)}
        />
      )}

      {images.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {images.map((img, idx) => {
            const url = resolveAssetUrl(img);
            const external = isExternalImageUrl(img);
            return (
              <div
                key={`${img}-${idx}`}
                className="relative group w-24 h-20 rounded-xl overflow-hidden border"
                style={{ borderColor: 'var(--border-ink)' }}
              >
                <SmartImage
                  src={url}
                  alt={tr('场景参考图', 'Scene reference image')}
                  compact
                  onClick={() => onOpenLightbox(url)}
                  className="w-full h-full object-cover cursor-pointer"
                />
                {external && (
                  <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded text-[9px] font-medium bg-black/60 text-white">
                    {tr('外链', 'External')}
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
      )}

      {links.length > 0 && (
        <div className="space-y-1.5">
          {links.map((lk) => (
            <div
              key={lk.id}
              className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-xs"
              style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
            >
              <button
                type="button"
                onClick={() => {
                  void onOpenExternalLink(lk.url);
                }}
                className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer hover:underline"
                style={{ color: 'var(--accent-indigo)' }}
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span className="font-medium truncate">{lk.title || lk.url}</span>
                <span
                  className="text-[10px] px-1.5 py-0.5 rounded shrink-0"
                  style={{ background: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
                >
                  {detectLinkPlatform(lk.url)}
                </span>
                {lk.note && (
                  <span
                    className="text-[11px] truncate"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    · {lk.note}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => onRemoveLink(lk.id)}
                className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                style={{ color: 'var(--text-faint)' }}
                title={tr('移除链接', 'Remove link')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
