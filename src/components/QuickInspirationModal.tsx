import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  FileText,
  Globe,
  ImagePlus,
  Link2,
  Pin,
  Plus,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { isRunningInObsidian } from '../lib/hostBridge';
import { useInspirations } from '../store/InspirationContext';
import { useNovel } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import {
  getInspirationKind,
  isExternalImageUrl,
  normalizeUrl,
  type InspirationItem,
  type InspirationKind,
  type InspirationLink,
  type VaultNoteRef,
} from '../types/inspiration';
import { AutoResizeTextarea } from './AutoResizeTextarea';
import { ImageLightbox } from './inspirations/ImageLightbox';
import {
  QuickCaptureLinkForm,
  QuickCaptureLinksList,
} from './inspirations/QuickCaptureLinksSection';
import {
  QuickCaptureExternalImageForm,
  QuickCaptureImageList,
} from './inspirations/QuickCaptureMediaSection';
import {
  QuickCaptureVaultNotePicker,
  QuickCaptureVaultNotesList,
} from './inspirations/QuickCaptureVaultNotesSection';
import {
  formatLinkPlatform,
  type PendingLinkDraft,
  type VaultNoteCandidate,
} from './inspirations/types';

interface QuickInspirationModalProps {
  editingItem?: InspirationItem | null;
  onCloseEdit?: () => void;
}

type ActiveToolPanel = 'none' | 'ext-image' | 'vault-note' | 'link';

const EMPTY_LINK_DRAFT: PendingLinkDraft = { url: '', title: '', note: '' };

const INPUT_STYLE: React.CSSProperties = {
  background: 'var(--bg-input)',
  border: '1px solid var(--border-input)',
  boxShadow: 'var(--shadow-input)',
  color: 'var(--text-ink)',
};

export const QuickInspirationModal: React.FC<QuickInspirationModalProps> = ({
  editingItem,
  onCloseEdit,
}) => {
  const { tr, isEn } = useI18n();
  const {
    items,
    quickModalOpen,
    quickSeed,
    closeQuickCapture,
    addInspiration,
    updateInspiration,
    uploadImage,
    cleanupUnusedMedia,
    resolveMediaUrl,
    openExternalLink,
    listVaultMarkdownNotes,
    openVaultNote,
    materialsDir,
  } = useInspirations();
  const { repo, notify } = useNovel();

  const isEditMode = Boolean(editingItem);
  const isOpen = isEditMode || quickModalOpen;
  const inObsidian = isRunningInObsidian();

  const [kind, setKind] = useState<InspirationKind>('inspiration');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [bookScope, setBookScope] = useState('');
  const [pinned, setPinned] = useState(false);
  const [images, setImages] = useState<string[]>([]);
  const [links, setLinks] = useState<InspirationLink[]>([]);
  const [vaultNotes, setVaultNotes] = useState<VaultNoteRef[]>([]);

  const [activePanel, setActivePanel] = useState<ActiveToolPanel>('none');
  const [pendingLink, setPendingLink] = useState<PendingLinkDraft>(EMPTY_LINK_DRAFT);
  const [extImgUrl, setExtImgUrl] = useState('');
  const [vaultNoteCandidates, setVaultNoteCandidates] = useState<VaultNoteCandidate[]>([]);
  const [uploading, setUploading] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const sessionUploadsRef = useRef<string[]>([]);

  const existingTags = useMemo(() => {
    const set = new Set<string>();
    for (const it of items) {
      for (const tg of it.tags) {
        if (tg.trim()) set.add(tg.trim());
      }
    }
    return Array.from(set).slice(0, 16);
  }, [items]);

  useEffect(() => {
    if (!isOpen) {
      if (sessionUploadsRef.current.length > 0) {
        const orphanedUploads = [...sessionUploadsRef.current];
        sessionUploadsRef.current = [];
        void cleanupUnusedMedia(orphanedUploads);
      }
      setLightboxSrc(null);
      return;
    }

    if (editingItem) {
      setKind(getInspirationKind(editingItem));
      setTitle(editingItem.title);
      setContent(editingItem.content);
      setTags([...editingItem.tags]);
      setBookScope(editingItem.bookScope || '');
      setPinned(editingItem.pinned);
      setImages([...editingItem.images]);
      setLinks([...editingItem.links]);
      setVaultNotes([...(editingItem.vaultNotes ?? [])]);
    } else {
      setKind(quickSeed?.kind === 'material' ? 'material' : 'inspiration');
      setTitle(quickSeed?.title || '');
      setContent(quickSeed?.content || '');
      setTags(quickSeed?.tags ? [...quickSeed.tags] : []);
      setBookScope(quickSeed?.bookScope || '');
      setPinned(false);
      setImages([]);
      setLinks([]);
      setVaultNotes([]);
    }

    sessionUploadsRef.current = [];
    setActivePanel('none');
    setTagInput('');
    setPendingLink(EMPTY_LINK_DRAFT);
    setExtImgUrl('');
    setLightboxSrc(null);
    if (inObsidian) {
      setVaultNoteCandidates(listVaultMarkdownNotes());
    }
    const timer = window.setTimeout(() => textareaRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [isOpen, editingItem, quickSeed, inObsidian, listVaultMarkdownNotes, cleanupUnusedMedia]);

  const handleClose = useCallback(
    (saved = false) => {
      if (!saved && sessionUploadsRef.current.length > 0) {
        const orphanedUploads = [...sessionUploadsRef.current];
        sessionUploadsRef.current = [];
        void cleanupUnusedMedia(orphanedUploads);
      } else {
        sessionUploadsRef.current = [];
      }
      setLightboxSrc(null);
      if (isEditMode && onCloseEdit) {
        onCloseEdit();
      } else {
        closeQuickCapture();
      }
    },
    [cleanupUnusedMedia, closeQuickCapture, isEditMode, onCloseEdit]
  );

  // Allow Escape to close edit modal when lightbox is not open
  useEffect(() => {
    if (!isOpen || !isEditMode || lightboxSrc) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isEditMode, lightboxSrc, handleClose]);

  const handleOpenExternal = useCallback(
    (url: string) => {
      void openExternalLink(url);
    },
    [openExternalLink]
  );

  const handleOpenVaultNote = useCallback(
    (notePath: string) => {
      void openVaultNote(notePath);
    },
    [openVaultNote]
  );

  if (!isOpen) return null;

  const currentBookTitle = repo?.data.meta.title || '';
  const isMaterial = kind === 'material';

  const addTag = (raw: string) => {
    const cleaned = raw.replace(/^#/, '').trim();
    if (!cleaned) return;
    if (!tags.includes(cleaned)) {
      setTags((prev) => [...prev, cleaned]);
    }
    setTagInput('');
  };

  const handleFiles = async (files: FileList | File[]) => {
    const arr = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (arr.length === 0) return;
    setUploading(true);
    try {
      for (const file of arr) {
        const saved = await uploadImage(file, kind);
        if (saved) {
          sessionUploadsRef.current.push(saved);
          setImages((prev) => [...prev, saved]);
        }
      }
    } finally {
      setUploading(false);
    }
  };

  const handleAddExternalImage = () => {
    const normalized = normalizeUrl(extImgUrl);
    if (!normalized || !isExternalImageUrl(normalized)) {
      notify(
        tr('请输入有效的 http:// 或 https:// 图片直链', 'Enter a valid http:// or https:// image URL'),
        'info'
      );
      return;
    }
    if (!images.includes(normalized)) {
      setImages((prev) => [...prev, normalized]);
    }
    setExtImgUrl('');
    setActivePanel('none');
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const clipItems = e.clipboardData?.items;
    if (!clipItems) return;
    const imgFiles: File[] = [];
    for (const ci of Array.from(clipItems)) {
      if (ci.kind === 'file' && ci.type.startsWith('image/')) {
        const f = ci.getAsFile();
        if (f) imgFiles.push(f);
      }
    }
    if (imgFiles.length > 0) {
      e.preventDefault();
      void handleFiles(imgFiles);
    }
  };

  const handleAddLink = () => {
    const normalized = normalizeUrl(pendingLink.url);
    if (!normalized) return;
    const item: InspirationLink = {
      id: `lnk-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      url: normalized,
      title: pendingLink.title.trim() || formatLinkPlatform(normalized, isEn),
      note: pendingLink.note.trim() || undefined,
    };
    setLinks((prev) => [...prev, item]);
    setPendingLink(EMPTY_LINK_DRAFT);
    setActivePanel('none');
  };

  const handleAttachVaultNote = (candidate: VaultNoteCandidate) => {
    if (vaultNotes.some((n) => n.path === candidate.path)) return;
    const entry: VaultNoteRef = {
      id: `vn-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      path: candidate.path,
      title: candidate.basename,
    };
    setVaultNotes((prev) => [...prev, entry]);
    if (!title.trim()) {
      setTitle(candidate.basename);
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const pendingTag = tagInput.replace(/^#/, '').trim();
    const finalTags = pendingTag && !tags.includes(pendingTag) ? [...tags, pendingTag] : tags;

    let finalLinks = links;
    if (pendingLink.url.trim()) {
      const normalized = normalizeUrl(pendingLink.url);
      if (normalized) {
        finalLinks = [
          ...links,
          {
            id: `lnk-${Date.now()}`,
            url: normalized,
            title: pendingLink.title.trim() || formatLinkPlatform(normalized, isEn),
            note: pendingLink.note.trim() || undefined,
          },
        ];
      }
    }

    let finalImages = images;
    if (extImgUrl.trim()) {
      const normalizedImg = normalizeUrl(extImgUrl);
      if (normalizedImg && isExternalImageUrl(normalizedImg) && !images.includes(normalizedImg)) {
        finalImages = [...images, normalizedImg];
      }
    }

    if (
      !content.trim() &&
      !title.trim() &&
      finalImages.length === 0 &&
      finalLinks.length === 0 &&
      vaultNotes.length === 0
    ) {
      notify(
        tr(
          '写一句内容、关联库内笔记、贴一张图或加一个链接再保存吧',
          'Add text, a Vault note, an image, or a link before saving'
        ),
        'info'
      );
      return;
    }

    // Clean up temporary images uploaded during this modal session that were removed before saving
    const droppedSessionUploads = sessionUploadsRef.current.filter(
      (ref) => !finalImages.includes(ref)
    );
    if (droppedSessionUploads.length > 0) {
      void cleanupUnusedMedia(droppedSessionUploads);
    }

    if (editingItem) {
      updateInspiration(editingItem.id, {
        kind,
        title: title.trim(),
        content: content.trim(),
        tags: finalTags,
        bookScope: bookScope.trim(),
        pinned,
        images: finalImages,
        links: finalLinks,
        vaultNotes,
      });
      notify(
        isMaterial ? tr('素材已更新', 'Material updated') : tr('灵感已更新', 'Spark updated'),
        'success'
      );
    } else {
      addInspiration({
        kind,
        title: title.trim(),
        content: content.trim(),
        tags: finalTags,
        bookScope: bookScope.trim(),
        pinned,
        images: finalImages,
        links: finalLinks,
        vaultNotes,
      });
      notify(
        isMaterial
          ? tr('已存入灵感素材库（参考素材）', 'Saved to library as reference material')
          : tr('已存入灵感素材库（灵感碎片）', 'Saved to library as spark'),
        'success'
      );
    }
    handleClose(true);
  };

  return (
    <>
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
        onClick={() => handleClose(false)}
        role="dialog"
        aria-modal="true"
        aria-label={tr('灵感素材随手记', 'Quick capture')}
      >
        <form
          onSubmit={handleSubmit}
          onPaste={handlePaste}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              handleSubmit();
            }
          }}
          className="paper-elevated rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden"
        >
          {/* Header with Kind Toggle */}
          <div
            className="px-5 py-3.5 border-b flex items-center justify-between gap-3"
            style={{ borderColor: 'var(--border-ink)' }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0"
                style={{
                  background: isMaterial ? 'var(--accent-sage)' : 'var(--accent-amber)',
                }}
              >
                {isMaterial ? <Archive className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-serif-editorial font-semibold text-sm">
                    {isEditMode
                      ? isMaterial
                        ? tr('编辑素材', 'Edit material')
                        : tr('编辑灵感', 'Edit spark')
                      : tr('灵感素材随手记', 'Quick capture')}
                  </h3>
                  {/* Segmented Kind Switch */}
                  <div
                    className="inline-flex items-center rounded-lg p-0.5 text-[11px]"
                    style={{
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-ink)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setKind('inspiration')}
                      className="px-2 py-0.5 rounded-md cursor-pointer transition"
                      style={{
                        background: !isMaterial ? 'var(--bg-elevated)' : 'transparent',
                        color: !isMaterial ? 'var(--accent-amber)' : 'var(--text-muted)',
                        fontWeight: !isMaterial ? 600 : 400,
                      }}
                    >
                      {tr('灵感碎片', 'Spark')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setKind('material')}
                      className="px-2 py-0.5 rounded-md cursor-pointer transition"
                      style={{
                        background: isMaterial ? 'var(--bg-elevated)' : 'transparent',
                        color: isMaterial ? 'var(--accent-sage)' : 'var(--text-muted)',
                        fontWeight: isMaterial ? 600 : 400,
                      }}
                    >
                      {tr('参考素材', 'Material')}
                    </button>
                  </div>
                </div>
                <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  {tr(
                    '支持粘贴截图、关联库内笔记、添加网页/视频链接 · Ctrl+Enter 保存',
                    'Paste screenshots, link Vault notes, or attach web/video URLs · Ctrl+Enter to save'
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setPinned((v) => !v)}
                className="p-1.5 rounded-lg cursor-pointer transition"
                style={{
                  background: pinned ? 'var(--accent-amber-soft)' : 'transparent',
                  color: pinned ? 'var(--accent-amber)' : 'var(--text-muted)',
                }}
                title={pinned ? tr('取消置顶', 'Unpin') : tr('置顶', 'Pin')}
              >
                <Pin className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleClose(false)}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
                title={tr('关闭', 'Close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                isMaterial
                  ? tr(
                      '素材标题（如：明代官职考据 / 雾港建筑参考图 / 角色起名备选）',
                      'Material title (e.g. Ming dynasty titles / Harbor architecture / Character names)'
                    )
                  : tr(
                      '一句话标题（可留空，直接写灵感碎片也行）',
                      'Short title (optional — jump straight into your note)'
                    )
              }
              className="w-full px-3 py-2 rounded-xl text-sm font-medium outline-none"
              style={INPUT_STYLE}
            />

            <AutoResizeTextarea
              ref={textareaRef}
              minRows={5}
              maxHeight={360}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={
                isMaterial
                  ? tr(
                      '摘录行业知识、历史考据、好词好句、起名表或情绪氛围说明…\n（随时 Ctrl+V 可直接贴入参考图）',
                      'Save research excerpts, quotes, naming lists, or atmosphere notes…\n(Press Ctrl+V anytime to paste reference images)'
                    )
                  : tr(
                      '记下一句台词、一个反转脑洞、一种画面感、人物点子或设定灵感…\n（随时 Ctrl+V 可直接贴入截图）',
                      'Jot down a line of dialogue, a plot twist, a vivid image, or a character idea…\n(Press Ctrl+V anytime to paste screenshots)'
                    )
              }
              className="w-full px-3 py-2.5 rounded-xl text-xs leading-relaxed outline-none"
              style={INPUT_STYLE}
            />

            {/* Attached Obsidian Vault Notes */}
            <QuickCaptureVaultNotesList
              vaultNotes={vaultNotes}
              onOpenVaultNote={handleOpenVaultNote}
              onRemoveVaultNote={(id) =>
                setVaultNotes((prev) => prev.filter((item) => item.id !== id))
              }
            />

            {/* Attached Images */}
            <QuickCaptureImageList
              images={images}
              resolveMediaUrl={resolveMediaUrl}
              onRemoveImage={(idx) =>
                setImages((prev) => prev.filter((_, i) => i !== idx))
              }
              onPreviewImage={(url) => setLightboxSrc(url)}
            />

            {/* Attached Links */}
            <QuickCaptureLinksList
              links={links}
              onOpenExternalLink={handleOpenExternal}
              onRemoveLink={(id) =>
                setLinks((prev) => prev.filter((item) => item.id !== id))
              }
            />

            {/* Media, Vault Note & Link Quick Toolbar */}
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) {
                    void handleFiles(e.target.files);
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition hover:bg-[var(--bg-hover)]"
                style={{
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--text-ink)',
                }}
                title={
                  isMaterial && materialsDir
                    ? tr(
                        `图片将保存至专用素材文件夹：${materialsDir}`,
                        `Images will be saved to materials folder: ${materialsDir}`
                      )
                    : tr('上传或粘贴本地参考图片', 'Upload or paste local reference images')
                }
              >
                <ImagePlus className="w-3.5 h-3.5" />
                {uploading
                  ? tr('正在保存图片…', 'Saving images…')
                  : tr('本地参考图', 'Local image')}
              </button>

              <button
                type="button"
                onClick={() =>
                  setActivePanel((cur) => (cur === 'ext-image' ? 'none' : 'ext-image'))
                }
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition hover:bg-[var(--bg-hover)]"
                style={{
                  background:
                    activePanel === 'ext-image' ? 'var(--accent-amber-soft)' : 'var(--bg-subtle)',
                  border: `1px solid ${
                    activePanel === 'ext-image' ? 'var(--accent-amber)' : 'var(--border-ink)'
                  }`,
                  color: activePanel === 'ext-image' ? 'var(--accent-amber)' : 'var(--text-ink)',
                }}
                title={tr(
                  '粘贴网络图片直链，不占本地同步空间',
                  'Paste an image URL without using local Vault space'
                )}
              >
                <Globe className="w-3.5 h-3.5" />
                {tr('外链图片', 'Image URL')}
              </button>

              {inObsidian && (
                <button
                  type="button"
                  onClick={() => {
                    setVaultNoteCandidates(listVaultMarkdownNotes());
                    setActivePanel((cur) => (cur === 'vault-note' ? 'none' : 'vault-note'));
                  }}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition hover:bg-[var(--bg-hover)]"
                  style={{
                    background:
                      activePanel === 'vault-note' ? 'var(--accent-sage-soft)' : 'var(--bg-subtle)',
                    border: `1px solid ${
                      activePanel === 'vault-note' ? 'var(--accent-sage)' : 'var(--border-ink)'
                    }`,
                    color: activePanel === 'vault-note' ? 'var(--accent-sage)' : 'var(--text-ink)',
                  }}
                >
                  <FileText className="w-3.5 h-3.5" />
                  {tr('关联库内笔记', 'Link Vault note')}
                </button>
              )}

              <button
                type="button"
                onClick={() => setActivePanel((cur) => (cur === 'link' ? 'none' : 'link'))}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition hover:bg-[var(--bg-hover)]"
                style={{
                  background:
                    activePanel === 'link' ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
                  border: `1px solid ${
                    activePanel === 'link' ? 'var(--accent-indigo)' : 'var(--border-ink)'
                  }`,
                  color: activePanel === 'link' ? 'var(--accent-indigo)' : 'var(--text-ink)',
                }}
              >
                <Link2 className="w-3.5 h-3.5" />
                {tr('网页 / 视频链接', 'Web / video link')}
              </button>
            </div>

            {/* Inline External Image URL Adder */}
            {activePanel === 'ext-image' && (
              <QuickCaptureExternalImageForm
                extImgUrl={extImgUrl}
                onExtImgUrlChange={setExtImgUrl}
                onAddExternalImage={handleAddExternalImage}
                inputStyle={INPUT_STYLE}
              />
            )}

            {/* Inline Obsidian Vault Note Picker */}
            {activePanel === 'vault-note' && inObsidian && (
              <QuickCaptureVaultNotePicker
                candidates={vaultNoteCandidates}
                attachedNotes={vaultNotes}
                onAttachNote={handleAttachVaultNote}
                inputStyle={INPUT_STYLE}
              />
            )}

            {/* Inline Link Adder */}
            {activePanel === 'link' && (
              <QuickCaptureLinkForm
                draft={pendingLink}
                onDraftChange={(patch) =>
                  setPendingLink((prev) => ({ ...prev, ...patch }))
                }
                onAddLink={handleAddLink}
                onCancel={() => setActivePanel('none')}
                inputStyle={INPUT_STYLE}
              />
            )}

            {/* Custom Tags */}
            <div className="space-y-1.5">
              <div
                className="flex items-center gap-1.5 text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                <Tag className="w-3 h-3" />
                <span>
                  {tr(
                    '自定义标签（回车添加，无固定分类限制）',
                    'Custom tags (press Enter to add)'
                  )}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {tags.map((tg) => (
                  <span
                    key={tg}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs"
                    style={{
                      background: 'var(--accent-indigo-soft)',
                      color: 'var(--accent-indigo)',
                    }}
                  >
                    #{tg}
                    <button
                      type="button"
                      onClick={() => setTags((prev) => prev.filter((x) => x !== tg))}
                      className="cursor-pointer hover:opacity-75"
                      title={tr('移除标签', 'Remove tag')}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
                <input
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',') {
                      e.preventDefault();
                      e.stopPropagation();
                      if (tagInput.trim()) addTag(tagInput);
                    }
                  }}
                  placeholder={tr('输入标签按回车…', 'Type a tag and press Enter…')}
                  className="px-2.5 py-1 rounded-lg text-xs outline-none min-w-[130px] flex-1"
                  style={INPUT_STYLE}
                />
              </div>
              {existingTags.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {existingTags
                    .filter((tg) => !tags.includes(tg))
                    .slice(0, 10)
                    .map((tg) => (
                      <button
                        key={tg}
                        type="button"
                        onClick={() => addTag(tg)}
                        className="text-[11px] px-2 py-0.5 rounded-full cursor-pointer transition hover:opacity-80"
                        style={{
                          background: 'var(--bg-subtle)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        + #{tg}
                      </button>
                    ))}
                </div>
              )}
            </div>

            {/* Book Scope (optional) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {tr(
                  '归属倾向（跨项目始终可见，仅方便筛选）：',
                  'Project scope (always visible globally; used for filtering):'
                )}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setBookScope('')}
                  className="px-2.5 py-1 rounded-lg text-xs cursor-pointer transition"
                  style={{
                    background: !bookScope ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
                    color: !bookScope ? 'var(--accent-indigo)' : 'var(--text-muted)',
                    border: `1px solid ${!bookScope ? 'var(--accent-indigo)' : 'var(--border-ink)'}`,
                  }}
                >
                  {tr('全作品通用', 'All projects')}
                </button>
                {currentBookTitle && (
                  <button
                    type="button"
                    onClick={() => setBookScope(currentBookTitle)}
                    className="px-2.5 py-1 rounded-lg text-xs cursor-pointer transition max-w-[180px] truncate"
                    style={{
                      background:
                        bookScope === currentBookTitle
                          ? 'var(--accent-indigo-soft)'
                          : 'var(--bg-subtle)',
                      color:
                        bookScope === currentBookTitle
                          ? 'var(--accent-indigo)'
                          : 'var(--text-muted)',
                      border: `1px solid ${
                        bookScope === currentBookTitle
                          ? 'var(--accent-indigo)'
                          : 'var(--border-ink)'
                      }`,
                    }}
                  >
                    {tr(`标记给《${currentBookTitle}》`, `Tag for "${currentBookTitle}"`)}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div
            className="px-5 py-3 border-t flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
          >
            <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
              {tr('所有作品与分支均可随时调用', 'Available across all projects and branches')}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleClose(false)}
                className="px-3.5 py-1.5 rounded-xl text-xs cursor-pointer"
                style={{ background: 'var(--bg-subtle)' }}
              >
                {tr('取消', 'Cancel')}
              </button>
              <button
                type="submit"
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-medium text-white cursor-pointer shadow-sm"
                style={{ background: isMaterial ? 'var(--accent-sage)' : 'var(--accent-indigo)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                {isEditMode
                  ? tr('保存修改', 'Save changes')
                  : isMaterial
                    ? tr('存入素材库', 'Save material')
                    : tr('存入灵感库', 'Save spark')}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Lightbox preview for attached images */}
      <ImageLightbox
        src={lightboxSrc}
        onClose={() => setLightboxSrc(null)}
        onOpenExternal={handleOpenExternal}
      />
    </>
  );
};
