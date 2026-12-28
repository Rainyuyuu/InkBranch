import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ExternalLink,
  FileText,
  Globe,
  ImagePlus,
  Link2,
  Pin,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { isRunningInObsidian } from '../lib/hostBridge';
import { useInspirations } from '../store/InspirationContext';
import { useNovel } from '../store/NovelContext';
import {
  detectLinkPlatform,
  getInspirationKind,
  isExternalImageUrl,
  normalizeUrl,
  type InspirationItem,
  type InspirationKind,
  type InspirationLink,
  type VaultNoteRef,
} from '../types/inspiration';
import { SmartImage } from './SmartImage';

interface QuickInspirationModalProps {
  editingItem?: InspirationItem | null;
  onCloseEdit?: () => void;
}

export const QuickInspirationModal: React.FC<QuickInspirationModalProps> = ({
  editingItem,
  onCloseEdit,
}) => {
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
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkNote, setLinkNote] = useState('');
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [showExtImgForm, setShowExtImgForm] = useState(false);
  const [extImgUrl, setExtImgUrl] = useState('');
  const [showNotePicker, setShowNotePicker] = useState(false);
  const [noteQuery, setNoteQuery] = useState('');
  const [vaultNoteCandidates, setVaultNoteCandidates] = useState<
    { path: string; basename: string }[]
  >([]);
  const [uploading, setUploading] = useState(false);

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

  const filteredVaultNotes = useMemo(() => {
    const q = noteQuery.trim().toLowerCase();
    const attached = new Set(vaultNotes.map((n) => n.path));
    return vaultNoteCandidates
      .filter((n) => !attached.has(n.path))
      .filter((n) => !q || n.basename.toLowerCase().includes(q) || n.path.toLowerCase().includes(q))
      .slice(0, 30);
  }, [vaultNoteCandidates, noteQuery, vaultNotes]);

  useEffect(() => {
    if (!isOpen) return;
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
      setShowLinkForm(false);
      setShowExtImgForm(false);
      setShowNotePicker(false);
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
      setShowLinkForm(false);
      setShowExtImgForm(false);
      setShowNotePicker(false);
    }
    sessionUploadsRef.current = [];
    setTagInput('');
    setLinkUrl('');
    setLinkTitle('');
    setLinkNote('');
    setExtImgUrl('');
    setNoteQuery('');
    if (inObsidian) {
      setVaultNoteCandidates(listVaultMarkdownNotes());
    }
    window.setTimeout(() => textareaRef.current?.focus(), 40);
  }, [isOpen, editingItem, quickSeed, inObsidian, listVaultMarkdownNotes]);

  if (!isOpen) return null;

  const currentBookTitle = repo?.data.meta.title || '';
  const isMaterial = kind === 'material';

  const handleClose = (saved = false) => {
    if (!saved && sessionUploadsRef.current.length > 0) {
      const orphanedUploads = [...sessionUploadsRef.current];
      sessionUploadsRef.current = [];
      void cleanupUnusedMedia(orphanedUploads);
    } else {
      sessionUploadsRef.current = [];
    }
    if (isEditMode && onCloseEdit) {
      onCloseEdit();
    } else {
      closeQuickCapture();
    }
  };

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
      notify('请输入有效的 http:// 或 https:// 图片直链', 'info');
      return;
    }
    if (!images.includes(normalized)) {
      setImages((prev) => [...prev, normalized]);
    }
    setExtImgUrl('');
    setShowExtImgForm(false);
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
    const normalized = normalizeUrl(linkUrl);
    if (!normalized) return;
    const item: InspirationLink = {
      id: `lnk-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      url: normalized,
      title: linkTitle.trim() || detectLinkPlatform(normalized),
      note: linkNote.trim() || undefined,
    };
    setLinks((prev) => [...prev, item]);
    setLinkUrl('');
    setLinkTitle('');
    setLinkNote('');
    setShowLinkForm(false);
  };

  const handleAttachVaultNote = (candidate: { path: string; basename: string }) => {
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
    setNoteQuery('');
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const pendingTag = tagInput.replace(/^#/, '').trim();
    const finalTags = pendingTag && !tags.includes(pendingTag) ? [...tags, pendingTag] : tags;

    let finalLinks = links;
    if (linkUrl.trim()) {
      const normalized = normalizeUrl(linkUrl);
      if (normalized) {
        finalLinks = [
          ...links,
          {
            id: `lnk-${Date.now()}`,
            url: normalized,
            title: linkTitle.trim() || detectLinkPlatform(normalized),
            note: linkNote.trim() || undefined,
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
      notify('写一句内容、关联库内笔记、贴一张图或加一个链接再保存吧', 'info');
      return;
    }

    // 清理本次弹窗中刚上传但又被手动移出列表的临时图片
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
      notify(isMaterial ? '素材已更新' : '灵感已更新', 'success');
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
      notify(isMaterial ? '已存入灵感素材库（参考素材）' : '已存入灵感素材库（灵感碎片）', 'success');
    }
    handleClose(true);
  };

  const inputStyle: React.CSSProperties = {
    background: 'var(--bg-input)',
    border: '1px solid var(--border-input)',
    boxShadow: 'var(--shadow-input)',
    color: 'var(--text-ink)',
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={() => handleClose(false)}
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
                  {isEditMode ? (isMaterial ? '编辑素材' : '编辑灵感') : '灵感素材随手记'}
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
                    灵感碎片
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
                    参考素材
                  </button>
                </div>
              </div>
              <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                支持粘贴截图、关联库内笔记、添加网页/视频链接 · Ctrl+Enter 保存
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
              title={pinned ? '取消置顶' : '置顶'}
            >
              <Pin className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleClose(false)}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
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
                ? '素材标题（如：明代官职考据 / 雾港建筑参考图 / 角色起名备选）'
                : '一句话标题（可留空，直接写灵感碎片也行）'
            }
            className="w-full px-3 py-2 rounded-xl text-sm font-medium outline-none"
            style={inputStyle}
          />

          <textarea
            ref={textareaRef}
            rows={5}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={
              isMaterial
                ? '摘录行业知识、历史考据、好词好句、起名表或情绪氛围说明…\n（随时 Ctrl+V 可直接贴入参考图）'
                : '记下一句台词、一个反转脑洞、一种画面感、人物点子或设定灵感…\n（随时 Ctrl+V 可直接贴入截图）'
            }
            className="w-full px-3 py-2.5 rounded-xl text-xs leading-relaxed outline-none"
            style={inputStyle}
          />

          {/* Attached Obsidian Vault Notes */}
          {vaultNotes.length > 0 && (
            <div className="space-y-1.5">
              {vaultNotes.map((vn) => (
                <div
                  key={vn.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs"
                  style={{
                    background: 'var(--accent-sage-soft)',
                    border: '1px solid var(--border-ink)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      void openVaultNote(vn.path);
                    }}
                    className="flex items-center gap-2 min-w-0 text-left cursor-pointer hover:underline"
                    style={{ color: 'var(--accent-sage)' }}
                    title={`点击分屏打开：${vn.path}`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span className="font-medium truncate">{vn.title}</span>
                    <span
                      className="text-[10.5px] font-mono-code truncate opacity-75"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {vn.path}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVaultNotes((prev) => prev.filter((x) => x.id !== vn.id))}
                    className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Attached Images */}
          {images.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {images.map((img, idx) => {
                const external = isExternalImageUrl(img);
                return (
                  <div
                    key={`${img}-${idx}`}
                    className="relative group w-20 h-20 rounded-xl overflow-hidden border"
                    style={{ borderColor: 'var(--border-ink)' }}
                  >
                    <SmartImage
                      src={resolveMediaUrl(img)}
                      alt="参考附图"
                      compact
                      className="w-full h-full object-cover"
                    />
                    {external && (
                      <span
                        className="absolute bottom-1 left-1 px-1 py-0.5 rounded text-[9px] font-medium bg-black/65 text-white"
                        title={img}
                      >
                        外链
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/65 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition cursor-pointer"
                      title="移除图片"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Attached Links */}
          {links.length > 0 && (
            <div className="space-y-1.5">
              {links.map((lk) => (
                <div
                  key={lk.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs"
                  style={{
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-ink)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      void openExternalLink(lk.url);
                    }}
                    className="flex items-center gap-2 min-w-0 text-left cursor-pointer hover:underline"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span className="font-medium truncate">{lk.title || lk.url}</span>
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded shrink-0"
                      style={{
                        background: 'var(--bg-elevated)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {detectLinkPlatform(lk.url)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLinks((prev) => prev.filter((x) => x.id !== lk.id))}
                    className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Media, Vault Note & Link Quick Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) void handleFiles(e.target.files);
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
                  ? `图片将保存至专用素材文件夹：${materialsDir}`
                  : '上传或粘贴本地参考图片'
              }
            >
              <ImagePlus className="w-3.5 h-3.5" />
              {uploading ? '正在保存图片…' : '本地参考图'}
            </button>

            <button
              type="button"
              onClick={() => {
                setShowExtImgForm((v) => !v);
                setShowLinkForm(false);
                setShowNotePicker(false);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition hover:bg-[var(--bg-hover)]"
              style={{
                background: showExtImgForm ? 'var(--accent-amber-soft)' : 'var(--bg-subtle)',
                border: `1px solid ${showExtImgForm ? 'var(--accent-amber)' : 'var(--border-ink)'}`,
                color: showExtImgForm ? 'var(--accent-amber)' : 'var(--text-ink)',
              }}
              title="粘贴网络图片直链，不占本地同步空间"
            >
              <Globe className="w-3.5 h-3.5" />
              外链图片
            </button>

            {inObsidian && (
              <button
                type="button"
                onClick={() => {
                  setVaultNoteCandidates(listVaultMarkdownNotes());
                  setShowNotePicker((v) => !v);
                  setShowLinkForm(false);
                  setShowExtImgForm(false);
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition hover:bg-[var(--bg-hover)]"
                style={{
                  background: showNotePicker ? 'var(--accent-sage-soft)' : 'var(--bg-subtle)',
                  border: `1px solid ${showNotePicker ? 'var(--accent-sage)' : 'var(--border-ink)'}`,
                  color: showNotePicker ? 'var(--accent-sage)' : 'var(--text-ink)',
                }}
              >
                <FileText className="w-3.5 h-3.5" />
                关联库内笔记
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setShowLinkForm((v) => !v);
                setShowNotePicker(false);
                setShowExtImgForm(false);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition hover:bg-[var(--bg-hover)]"
              style={{
                background: showLinkForm ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
                border: `1px solid ${showLinkForm ? 'var(--accent-indigo)' : 'var(--border-ink)'}`,
                color: showLinkForm ? 'var(--accent-indigo)' : 'var(--text-ink)',
              }}
            >
              <Link2 className="w-3.5 h-3.5" />
              网页 / 视频链接
            </button>
          </div>

          {/* Inline External Image URL Adder */}
          {showExtImgForm && (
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
                  onChange={(e) => setExtImgUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.stopPropagation();
                      handleAddExternalImage();
                    }
                  }}
                  placeholder="粘贴图片直链（https://...jpg / png / webp），不占用仓库同步空间"
                  className="flex-1 px-2.5 py-1.5 rounded-lg text-xs outline-none"
                  style={inputStyle}
                  autoFocus
                />
                <button
                  type="button"
                  onClick={handleAddExternalImage}
                  className="px-3 py-1.5 rounded-lg text-xs text-white cursor-pointer shrink-0"
                  style={{ background: 'var(--accent-amber)' }}
                >
                  加入图片
                </button>
              </div>
              <div className="text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
                外链图会直接渲染在卡片与图墙中（已自动配置无来源头以减少图床防盗链），不会下载到本地。
              </div>
            </div>
          )}

          {/* Inline Obsidian Vault Note Picker */}
          {showNotePicker && inObsidian && (
            <div
              className="p-3 rounded-xl space-y-2"
              style={{
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-ink)',
              }}
            >
              <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg" style={inputStyle}>
                <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
                <input
                  value={noteQuery}
                  onChange={(e) => setNoteQuery(e.target.value)}
                  placeholder="搜索当前库里的 Markdown 笔记（按名称或路径）…"
                  className="flex-1 bg-transparent text-xs outline-none border-0"
                  style={{ color: 'var(--text-ink)' }}
                  autoFocus
                />
              </div>
              <div className="max-h-40 overflow-y-auto space-y-1">
                {filteredVaultNotes.length === 0 ? (
                  <div className="py-4 text-center text-xs" style={{ color: 'var(--text-faint)' }}>
                    未找到匹配的 Markdown 笔记
                  </div>
                ) : (
                  filteredVaultNotes.map((cand) => (
                    <button
                      key={cand.path}
                      type="button"
                      onClick={() => handleAttachVaultNote(cand)}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs hover:bg-[var(--bg-hover)] cursor-pointer transition"
                    >
                      <span className="flex items-center gap-1.5 min-w-0 font-medium truncate">
                        <FileText className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-sage)' }} />
                        <span className="truncate">{cand.basename}</span>
                      </span>
                      <span
                        className="text-[10.5px] font-mono-code truncate max-w-[50%]"
                        style={{ color: 'var(--text-faint)' }}
                      >
                        {cand.path}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Inline Link Adder */}
          {showLinkForm && (
            <div
              className="p-3 rounded-xl space-y-2"
              style={{
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-ink)',
              }}
            >
              <input
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="粘贴视频或网页链接（如 https://www.bilibili.com/video/...）"
                className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
                style={inputStyle}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  value={linkTitle}
                  onChange={(e) => setLinkTitle(e.target.value)}
                  placeholder="显示名称（选填，如：雨夜长镜头打戏）"
                  className="px-2.5 py-1.5 rounded-lg text-xs outline-none"
                  style={inputStyle}
                />
                <input
                  value={linkNote}
                  onChange={(e) => setLinkNote(e.target.value)}
                  placeholder="看点备注（选填，如：01:20 处转场）"
                  className="px-2.5 py-1.5 rounded-lg text-xs outline-none"
                  style={inputStyle}
                />
              </div>
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowLinkForm(false)}
                  className="px-2.5 py-1 rounded-lg text-xs cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleAddLink}
                  className="px-3 py-1 rounded-lg text-xs text-white cursor-pointer"
                  style={{ background: 'var(--accent-indigo)' }}
                >
                  加入链接
                </button>
              </div>
            </div>
          )}

          {/* Custom Tags */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              <Tag className="w-3 h-3" />
              <span>自定义标签（回车添加，无固定分类限制）</span>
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
                placeholder="输入标签按回车…"
                className="px-2.5 py-1 rounded-lg text-xs outline-none min-w-[130px] flex-1"
                style={inputStyle}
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
              归属倾向（跨项目始终可见，仅方便筛选）：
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
                全作品通用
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
                      bookScope === currentBookTitle ? 'var(--accent-indigo)' : 'var(--border-ink)'
                    }`,
                  }}
                >
                  标记给《{currentBookTitle}》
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
            所有作品与分支均可随时调用
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleClose(false)}
              className="px-3.5 py-1.5 rounded-xl text-xs cursor-pointer"
              style={{ background: 'var(--bg-subtle)' }}
            >
              取消
            </button>
            <button
              type="submit"
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-medium text-white cursor-pointer shadow-sm"
              style={{ background: isMaterial ? 'var(--accent-sage)' : 'var(--accent-indigo)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              {isEditMode ? '保存修改' : isMaterial ? '存入素材库' : '存入灵感库'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
