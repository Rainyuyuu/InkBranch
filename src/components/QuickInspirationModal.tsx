import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  ImagePlus,
  Link2,
  Pin,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useInspirations } from '../store/InspirationContext';
import { useNovel } from '../store/NovelContext';
import {
  detectLinkPlatform,
  normalizeUrl,
  type InspirationItem,
  type InspirationLink,
} from '../types/inspiration';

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
    resolveMediaUrl,
    openExternalLink,
  } = useInspirations();
  const { repo, notify } = useNovel();

  const isEditMode = Boolean(editingItem);
  const isOpen = isEditMode || quickModalOpen;

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [bookScope, setBookScope] = useState('');
  const [pinned, setPinned] = useState(false);
  const [images, setImages] = useState<string[]>([]);
  const [links, setLinks] = useState<InspirationLink[]>([]);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkNote, setLinkNote] = useState('');
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [uploading, setUploading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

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
    if (!isOpen) return;
    if (editingItem) {
      setTitle(editingItem.title);
      setContent(editingItem.content);
      setTags([...editingItem.tags]);
      setBookScope(editingItem.bookScope || '');
      setPinned(editingItem.pinned);
      setImages([...editingItem.images]);
      setLinks([...editingItem.links]);
      setShowLinkForm(false);
    } else {
      setTitle(quickSeed?.title || '');
      setContent(quickSeed?.content || '');
      setTags(quickSeed?.tags ? [...quickSeed.tags] : []);
      setBookScope(quickSeed?.bookScope || '');
      setPinned(false);
      setImages([]);
      setLinks([]);
      setShowLinkForm(false);
    }
    setTagInput('');
    setLinkUrl('');
    setLinkTitle('');
    setLinkNote('');
    window.setTimeout(() => textareaRef.current?.focus(), 40);
  }, [isOpen, editingItem, quickSeed]);

  if (!isOpen) return null;

  const currentBookTitle = repo?.data.meta.title || '';

  const handleClose = () => {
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
        const saved = await uploadImage(file);
        if (saved) {
          setImages((prev) => [...prev, saved]);
        }
      }
    } finally {
      setUploading(false);
    }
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

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const pendingTag = tagInput.replace(/^#/, '').trim();
    const finalTags = pendingTag && !tags.includes(pendingTag) ? [...tags, pendingTag] : tags;

    // Also include pending link if user typed URL without clicking "确认添加"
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

    if (!content.trim() && !title.trim() && images.length === 0 && finalLinks.length === 0) {
      notify('写一句灵感、贴一张图或加一个链接再保存吧', 'info');
      return;
    }

    if (editingItem) {
      updateInspiration(editingItem.id, {
        title: title.trim(),
        content: content.trim(),
        tags: finalTags,
        bookScope: bookScope.trim(),
        pinned,
        images,
        links: finalLinks,
      });
      notify('灵感已更新', 'success');
    } else {
      addInspiration({
        title: title.trim(),
        content: content.trim(),
        tags: finalTags,
        bookScope: bookScope.trim(),
        pinned,
        images,
        links: finalLinks,
      });
      notify('已存入跨项目全局灵感库', 'success');
    }
    handleClose();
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
      onClick={handleClose}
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
        {/* Header */}
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between gap-3"
          style={{ borderColor: 'var(--border-ink)' }}
        >
          <div className="flex items-center gap-2">
            <div
              className="w-7 h-7 rounded-lg flex items-center justify-center text-white"
              style={{ background: 'var(--accent-amber)' }}
            >
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-serif-editorial font-semibold text-sm">
                {isEditMode ? '编辑灵感' : '随手记灵感（跨项目全局共享）'}
              </h3>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                支持直接 Ctrl+V 粘贴截图、添加视频/网页链接 · Ctrl+Enter 快速保存
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPinned((v) => !v)}
              className="p-1.5 rounded-lg cursor-pointer transition"
              style={{
                background: pinned ? 'var(--accent-amber-soft)' : 'transparent',
                color: pinned ? 'var(--accent-amber)' : 'var(--text-muted)',
              }}
              title={pinned ? '取消置顶' : '置顶该灵感'}
            >
              <Pin className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleClose}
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
            placeholder="一句话标题（可留空，直接写正文碎片也行）"
            className="w-full px-3 py-2 rounded-xl text-sm font-medium outline-none"
            style={inputStyle}
          />

          <textarea
            ref={textareaRef}
            rows={5}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="记下一句台词、一个反转脑洞、一种画面感、人物点子或设定灵感…&#10;（随时 Ctrl+V 可直接贴入截图）"
            className="w-full px-3 py-2.5 rounded-xl text-xs leading-relaxed outline-none"
            style={inputStyle}
          />

          {/* Attached Images */}
          {images.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {images.map((img, idx) => (
                <div
                  key={`${img}-${idx}`}
                  className="relative group w-20 h-20 rounded-xl overflow-hidden border"
                  style={{ borderColor: 'var(--border-ink)' }}
                >
                  <img
                    src={resolveMediaUrl(img)}
                    alt="灵感附图"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                    className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/65 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition cursor-pointer"
                    title="移除图片"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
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
                    onClick={() => { void openExternalLink(lk.url); }}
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

          {/* Media & Link Quick Toolbar */}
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
            >
              <ImagePlus className="w-3.5 h-3.5" />
              {uploading ? '正在保存图片…' : '添加参考图'}
            </button>

            <button
              type="button"
              onClick={() => setShowLinkForm((v) => !v)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition hover:bg-[var(--bg-hover)]"
              style={{
                background: showLinkForm ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
                border: `1px solid ${showLinkForm ? 'var(--accent-indigo)' : 'var(--border-ink)'}`,
                color: showLinkForm ? 'var(--accent-indigo)' : 'var(--text-ink)',
              }}
            >
              <Link2 className="w-3.5 h-3.5" />
              添加视频 / 网页链接
            </button>
          </div>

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
              onClick={handleClose}
              className="px-3.5 py-1.5 rounded-xl text-xs cursor-pointer"
              style={{ background: 'var(--bg-subtle)' }}
            >
              取消
            </button>
            <button
              type="submit"
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-medium text-white cursor-pointer shadow-sm"
              style={{ background: 'var(--accent-indigo)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              {isEditMode ? '保存修改' : '存入灵感库'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
