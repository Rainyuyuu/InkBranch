import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  Eraser,
  ExternalLink,
  FileText,
  Flag,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Link2,
  Pencil,
  Pin,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { parseObsidianDropPayload } from '../lib/dropParser';
import { useInspirations } from '../store/InspirationContext';
import { useNovel } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import {
  detectLinkPlatform,
  getInspirationKind,
  isExternalImageUrl,
  type InspirationItem,
  type InspirationKind,
  type InspirationLink,
  type VaultNoteRef,
} from '../types/inspiration';
import { useConfirm } from './ConfirmDialog';
import { useContextMenu } from './ContextMenu';
import { QuickInspirationModal } from './QuickInspirationModal';
import { SmartImage } from './SmartImage';

type ScopeFilter = 'active' | 'general' | 'current-book' | 'archived' | 'all';
type KindFilter = 'all' | InspirationKind;
type MediaFilter = 'all' | 'images' | 'notes' | 'links';
type ViewLayout = 'cards' | 'moodboard';

export const InspirationsView: React.FC = () => {
  const confirm = useConfirm();
  const { tr } = useI18n();
  const {
    items,
    storageDir,
    materialsDir,
    openQuickCapture,
    addInspiration,
    updateInspiration,
    deleteInspiration,
    togglePin,
    toggleArchive,
    recordAdoption,
    uploadImage,
    scanOrphanMedia,
    removeOrphanMedia,
    resolveMediaUrl,
    openExternalLink,
    listVaultMarkdownNotes,
    openVaultNote,
    revealFolder,
  } = useInspirations();

  const {
    repo,
    addPlotCard,
    updatePlotCard,
    addCharacter,
    addWorldEntry,
    addForeshadowing,
    setViewMode,
    openScenesView,
    setInspector,
    notify,
  } = useNovel();

  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [scope, setScope] = useState<ScopeFilter>('active');
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
  const [layout, setLayout] = useState<ViewLayout>('cards');
  const [activeTag, setActiveTag] = useState<string>('all');
  const [editingItem, setEditingItem] = useState<InspirationItem | null>(null);
  const [adoptMenuId, setAdoptMenuId] = useState<string | null>(null);
  const [appendTargetItem, setAppendTargetItem] = useState<InspirationItem | null>(null);
  const [appendSceneSearch, setAppendSceneSearch] = useState('');
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [cleaningOrphans, setCleaningOrphans] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [dropCardId, setDropCardId] = useState<string | null>(null);
  const dragDepthRef = useRef(0);
  const { openContextMenu } = useContextMenu();

  const currentBookTitle = repo?.data.meta.title || '当前作品';

  const activeItems = useMemo(() => items.filter((i) => !i.archived), [items]);
  const inspCount = useMemo(
    () => activeItems.filter((i) => getInspirationKind(i) === 'inspiration').length,
    [activeItems]
  );
  const matCount = useMemo(
    () => activeItems.filter((i) => getInspirationKind(i) === 'material').length,
    [activeItems]
  );
  const activeCount = activeItems.length;
  const archivedCount = items.length - activeCount;

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const it of items) {
      if (scope !== 'archived' && scope !== 'all' && it.archived) continue;
      if (kindFilter !== 'all' && getInspirationKind(it) !== kindFilter) continue;
      for (const tg of it.tags) {
        counts.set(tg, (counts.get(tg) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [items, scope, kindFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((it) => {
        if (scope === 'active' && it.archived) return false;
        if (scope === 'archived' && !it.archived) return false;
        if (scope === 'general' && (it.archived || Boolean(it.bookScope))) return false;
        if (
          scope === 'current-book' &&
          (it.archived || it.bookScope !== currentBookTitle)
        ) {
          return false;
        }
        if (kindFilter !== 'all' && getInspirationKind(it) !== kindFilter) return false;
        if (mediaFilter === 'images' && it.images.length === 0) return false;
        if (mediaFilter === 'notes' && (it.vaultNotes ?? []).length === 0) return false;
        if (mediaFilter === 'links' && it.links.length === 0) return false;
        if (activeTag !== 'all' && !it.tags.includes(activeTag)) return false;
        if (q) {
          const hay = [
            it.title,
            it.content,
            it.bookScope,
            ...it.tags,
            ...it.links.map((l) => `${l.title} ${l.url} ${l.note || ''}`),
            ...(it.vaultNotes ?? []).map((n) => `${n.title} ${n.path}`),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [items, scope, kindFilter, mediaFilter, activeTag, search, currentBookTitle]);

  const moodboardPhotos = useMemo(() => {
    const out: { url: string; item: InspirationItem; idx: number }[] = [];
    for (const item of filtered) {
      item.images.forEach((img, idx) => {
        out.push({ url: resolveMediaUrl(img), item, idx });
      });
    }
    return out;
  }, [filtered, resolveMediaUrl]);

  const copyItemText = (item: InspirationItem) => {
    const parts = [
      item.title ? `【${item.title}】` : '',
      item.content,
      ...(item.vaultNotes ?? []).map((n) => `笔记：[[${n.path}]]`),
      ...item.links.map((l) => `${l.title || detectLinkPlatform(l.url)}：${l.url}`),
    ].filter(Boolean);
    const text = parts.join('\n\n');
    if (!text) return;
    void navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopiedId(item.id);
        notify('已复制到剪贴板', 'success');
        window.setTimeout(() => {
          setCopiedId((cur) => (cur === item.id ? null : cur));
        }, 1600);
      })
      .catch(() => {
        notify('复制失败，请检查剪贴板权限', 'error');
      });
  };

  const adoptAsNewScene = (item: InspirationItem) => {
    const firstLine = item.content.split(/\r?\n/).find((l) => l.trim()) || '新场景';
    const title = item.title || firstLine.slice(0, 20);
    const noteRefs = (item.vaultNotes ?? []).map((n) => `参考笔记：[[${n.path}]]`).join('\n');
    const created = addPlotCard({
      title,
      summary: item.content,
      notes: noteRefs,
      actId: '',
      trackId: '',
      tags: [...item.tags],
      images: [...item.images],
      links: item.links.map((l) => ({ ...l })),
    });
    if (created) {
      recordAdoption(item.id, {
        projectName: currentBookTitle,
        projectPath: repo?.projectPath,
        targetKind: 'scene',
        targetId: created.id,
        targetTitle: created.title,
      });
      setAdoptMenuId(null);
      openScenesView('list');
      const imgTip = item.images.length > 0 ? `（含 ${item.images.length} 张参考图）` : '';
      notify(`已转为待安排场景「${created.title}」${imgTip}并打开工作台`, 'success');
    }
  };

  const adoptAppendToScene = (item: InspirationItem, sceneId: string) => {
    const scene = repo?.data.plotCards.find((p) => p.id === sceneId);
    if (!scene) return;
    const isMat = getInspirationKind(item) === 'material';
    const tagPrefix = isMat ? '素材' : '灵感';
    const block = [
      item.title ? `【${tagPrefix}：${item.title}】` : `【引入${tagPrefix}】`,
      item.content,
      ...(item.vaultNotes ?? []).map((n) => `参考笔记：[[${n.path}]]`),
    ]
      .filter(Boolean)
      .join('\n');
    const nextNotes = scene.notes.trim() ? `${scene.notes.trim()}\n\n${block}` : block;
    const existingLinks = scene.links ?? [];
    const mergedLinks = [
      ...existingLinks,
      ...item.links.filter((l) => !existingLinks.some((ex) => ex.url === l.url)),
    ];
    const existingImages = scene.images ?? [];
    const mergedImages = [
      ...existingImages,
      ...item.images.filter((img) => !existingImages.includes(img)),
    ];
    updatePlotCard(scene.id, {
      notes: nextNotes,
      links: mergedLinks,
      images: mergedImages,
    });
    recordAdoption(item.id, {
      projectName: currentBookTitle,
      projectPath: repo?.projectPath,
      targetKind: 'scene-append',
      targetId: scene.id,
      targetTitle: scene.title,
    });
    setAppendTargetItem(null);
    setAppendSceneSearch('');
    setInspector({ kind: 'plot', id: scene.id });
    const addedImgCount = mergedImages.length - existingImages.length;
    const imgTip = addedImgCount > 0 ? `及 ${addedImgCount} 张图片` : '';
    notify(`已追加至场景「${scene.title}」的备注、链接${imgTip}`, 'success');
  };

  const adoptAsWorld = (item: InspirationItem) => {
    const title = item.title || item.content.slice(0, 16) || '新设定';
    const noteRefs = (item.vaultNotes ?? []).map((n) => `参考笔记：[[${n.path}]]`).join('\n');
    const details = [item.content, noteRefs].filter(Boolean).join('\n\n');
    const created = addWorldEntry({
      title,
      summary: item.content.slice(0, 140),
      details,
      tags: [...item.tags],
      images: [...item.images],
    });
    if (created) {
      recordAdoption(item.id, {
        projectName: currentBookTitle,
        projectPath: repo?.projectPath,
        targetKind: 'world',
        targetId: created.id,
        targetTitle: created.title,
      });
      setAdoptMenuId(null);
      setViewMode('world');
      const imgTip = item.images.length > 0 ? `（含 ${item.images.length} 张配图）` : '';
      notify(`已转为设定词条「${created.title}」${imgTip}`, 'success');
    }
  };

  const adoptAsCharacter = (item: InspirationItem) => {
    const name = item.title || '新角色';
    const noteRefs = (item.vaultNotes ?? []).map((n) => `参考笔记：[[${n.path}]]`).join('\n');
    const notes = [item.content, noteRefs].filter(Boolean).join('\n\n');
    const created = addCharacter({
      name,
      summary: item.content.slice(0, 160),
      notes,
      tags: [...item.tags],
      avatar: item.images[0] || undefined,
      images: item.images.length > 1 ? item.images.slice(1) : [],
    });
    if (created) {
      recordAdoption(item.id, {
        projectName: currentBookTitle,
        projectPath: repo?.projectPath,
        targetKind: 'character',
        targetId: created.id,
        targetTitle: created.name,
      });
      setAdoptMenuId(null);
      setViewMode('characters');
      const imgTip =
        item.images.length > 1
          ? `（首图设为头像，其余 ${item.images.length - 1} 张已带入角色参考图）`
          : item.images.length === 1
            ? '（已自动设为角色头像）'
            : '';
      notify(`已转为新角色「${created.name}」${imgTip}`, 'success');
    }
  };

  const handleCleanOrphanMedia = async () => {
    if (cleaningOrphans) return;
    setCleaningOrphans(true);
    try {
      const orphans = await scanOrphanMedia();
      if (orphans.length === 0) {
        notify('素材与灵感图片目录很干净，没有未被引用的孤儿图片', 'success');
        return;
      }
      const previewList = orphans
        .slice(0, 6)
        .map((o) => `• ${o.path}`)
        .join('\n');
      const moreLine = orphans.length > 6 ? `\n… 另有 ${orphans.length - 6} 张未展开` : '';
      const ok = await confirm({
        title: `清理 ${orphans.length} 张孤儿图片`,
        message: `以下图片已不被任何灵感/素材及任何作品（含历史分支）引用，确认从磁盘删除以释放同步空间？\n\n${previewList}${moreLine}`,
        confirmText: `确认清理 (${orphans.length})`,
        danger: true,
      });
      if (!ok) return;
      const removed = await removeOrphanMedia(orphans.map((o) => o.path));
      notify(`已清理 ${removed.length} 张孤儿图片`, 'success');
    } catch {
      notify('扫描孤儿图片时发生错误', 'error');
    } finally {
      setCleaningOrphans(false);
    }
  };

  const adoptAsForeshadowing = (item: InspirationItem) => {
    const title = item.title || item.content.slice(0, 18) || '新伏笔';
    const created = addForeshadowing({
      title,
      summary: item.content,
    });
    if (created) {
      recordAdoption(item.id, {
        projectName: currentBookTitle,
        projectPath: repo?.projectPath,
        targetKind: 'foreshadowing',
        targetId: created.id,
        targetTitle: created.title,
      });
      setAdoptMenuId(null);
      setViewMode('foreshadowing');
      notify(`已转为伏笔坑位「${created.title}」`, 'success');
    }
  };

  const candidateScenes = useMemo(() => {
    const list = repo?.data.plotCards ?? [];
    const q = appendSceneSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) => s.title.toLowerCase().includes(q) || s.summary.toLowerCase().includes(q)
    );
  }, [repo?.data.plotCards, appendSceneSearch]);

  const handleDropIntoLibrary = async (e: React.DragEvent, targetItem?: InspirationItem) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDraggingOver(false);
    setDropCardId(null);

    const addedImages: string[] = [];
    const addedNotes: VaultNoteRef[] = [];
    const addedLinks: InspirationLink[] = [];
    let inferredTitle = '';

    // 1. Dropped local image files from OS file explorer
    const fileList = Array.from(e.dataTransfer.files ?? []).filter((f) =>
      f.type.startsWith('image/')
    );
    if (fileList.length > 0) {
      for (const file of fileList) {
        const ref = await uploadImage(file, 'material');
        if (ref) addedImages.push(ref);
      }
      if (!inferredTitle) {
        inferredTitle =
          fileList.length === 1
            ? fileList[0].name.replace(/\.[a-zA-Z0-9]+$/, '')
            : tr(`图集素材（${fileList.length} 张）`, `Image Set (${fileList.length})`);
      }
    }

    // 2. Dropped Obsidian File Explorer note/image URIs, wikilinks, or web URLs
    const rawText =
      e.dataTransfer.getData('text/plain') || e.dataTransfer.getData('text/uri-list') || '';
    const parsed = parseObsidianDropPayload(rawText);
    if (parsed.length > 0) {
      const vaultNotesList = listVaultMarkdownNotes();
      for (const entry of parsed) {
        if (entry.kind === 'vault-image') {
          const ref = `vault:${entry.path}`;
          if (!addedImages.includes(ref)) addedImages.push(ref);
          if (!inferredTitle) inferredTitle = entry.title;
        } else if (entry.kind === 'ext-image') {
          if (!addedImages.includes(entry.url)) addedImages.push(entry.url);
          if (!inferredTitle) inferredTitle = entry.title;
        } else if (entry.kind === 'vault-note') {
          const matched =
            vaultNotesList.find((n) => n.path.toLowerCase() === entry.path.toLowerCase()) ??
            vaultNotesList.find((n) => n.basename.toLowerCase() === entry.title.toLowerCase());
          const finalPath = matched?.path ?? entry.path;
          const finalTitle = matched?.basename ?? entry.title;
          if (!addedNotes.some((n) => n.path === finalPath)) {
            addedNotes.push({
              id: `vn-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              path: finalPath,
              title: finalTitle,
            });
          }
          if (!inferredTitle) inferredTitle = finalTitle;
        } else if (entry.kind === 'web-link') {
          if (!addedLinks.some((l) => l.url === entry.url)) {
            addedLinks.push({
              id: `lnk-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              url: entry.url,
              title: detectLinkPlatform(entry.url),
            });
          }
          if (!inferredTitle) inferredTitle = entry.title;
        }
      }
    }

    if (addedImages.length === 0 && addedNotes.length === 0 && addedLinks.length === 0) {
      return;
    }

    if (targetItem) {
      const mergedImages = [
        ...targetItem.images,
        ...addedImages.filter((img) => !targetItem.images.includes(img)),
      ];
      const existingNotes = targetItem.vaultNotes ?? [];
      const mergedNotes = [
        ...existingNotes,
        ...addedNotes.filter((n) => !existingNotes.some((ex) => ex.path === n.path)),
      ];
      const mergedLinks = [
        ...targetItem.links,
        ...addedLinks.filter((l) => !targetItem.links.some((ex) => ex.url === l.url)),
      ];
      updateInspiration(targetItem.id, {
        images: mergedImages,
        vaultNotes: mergedNotes,
        links: mergedLinks,
      });
      notify(
        tr(
          `已拖入追加到「${targetItem.title || '该条目'}」`,
          `Dropped attachments into "${targetItem.title || 'item'}"`
        ),
        'success'
      );
      return;
    }

    addInspiration({
      kind: 'material',
      title: inferredTitle || tr('拖入素材', 'Dropped Material'),
      content: '',
      tags: [],
      images: addedImages,
      vaultNotes: addedNotes,
      links: addedLinks,
      bookScope: scope === 'current-book' ? currentBookTitle : '',
    });
    notify(
      tr(
        `已自动存入参考素材「${inferredTitle || '拖入素材'}」`,
        `Saved dropped material "${inferredTitle || 'Dropped Material'}"`
      ),
      'success'
    );
  };

  return (
    <div
      className="flex flex-col h-full overflow-hidden relative"
      style={{ background: 'var(--bg-canvas)' }}
      onDragEnter={(e) => {
        e.preventDefault();
        dragDepthRef.current += 1;
        setIsDraggingOver(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) {
          setIsDraggingOver(false);
          setDropCardId(null);
        }
      }}
      onDrop={(e) => {
        void handleDropIntoLibrary(e);
      }}
    >
      {/* Drag & Drop Frosted Overlay */}
      {isDraggingOver && !dropCardId && (
        <div
          className="pointer-events-none absolute inset-3 z-40 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-2 backdrop-blur-[2px]"
          style={{
            borderColor: 'var(--accent-sage)',
            background: 'color-mix(in srgb, var(--bg-elevated) 86%, transparent)',
          }}
        >
          <div
            className="w-11 h-11 rounded-2xl flex items-center justify-center"
            style={{ background: 'var(--accent-sage-soft)', color: 'var(--accent-sage)' }}
          >
            <Upload className="w-5 h-5" />
          </div>
          <div className="text-sm font-semibold" style={{ color: 'var(--text-ink)' }}>
            {tr('松手即可存入「参考素材」', 'Drop to save as Reference Material')}
          </div>
          <div className="text-xs text-center px-6" style={{ color: 'var(--text-muted)' }}>
            {tr(
              '支持系统多张图片、外链图、或直接从 Obsidian 左侧文件树拖入 .md 笔记 / 库内图片（拖到某张卡片上可直接追加）',
              'Supports local images, image URLs, or dragging Markdown notes / images from Obsidian File Explorer (drop onto a card to append)'
            )}
          </div>
        </div>
      )}

      {/* Single-Row 48px Header */}
      <header
        className="h-12 px-5 border-b flex items-center justify-between gap-3 shrink-0"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <h2 className="font-serif-editorial text-[15px] font-semibold tracking-tight shrink-0">
            {tr('灵感素材库', 'Inspirations & Materials')}
          </h2>
          {/* Kind Segmented Switch */}
          <div
            className="inline-flex items-center rounded-lg p-0.5 text-xs shrink-0"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
          >
            {(
              [
                { id: 'all', label: tr(`全部 ${activeCount}`, `All ${activeCount}`) },
                { id: 'inspiration', label: tr(`灵感 ${inspCount}`, `Sparks ${inspCount}`) },
                { id: 'material', label: tr(`素材 ${matCount}`, `Materials ${matCount}`) },
              ] as const
            ).map((tab) => {
              const active = kindFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setKindFilter(tab.id)}
                  className="px-2 py-0.5 rounded-md text-[11.5px] cursor-pointer transition whitespace-nowrap"
                  style={{
                    background: active ? 'var(--bg-elevated)' : 'transparent',
                    color: active ? 'var(--text-ink)' : 'var(--text-muted)',
                    fontWeight: active ? 600 : 400,
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <span className="text-xs hidden xl:inline truncate" style={{ color: 'var(--text-faint)' }}>
            闪念碎片、考据摘录、库内笔记、参考图与网页链接 · 跨作品随时调用
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Layout Switch: Cards vs Moodboard */}
          <div
            className="inline-flex items-center rounded-lg p-0.5"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
          >
            <button
              type="button"
              onClick={() => setLayout('cards')}
              className="flex items-center gap-1 px-2 py-1 rounded-md text-[11.5px] cursor-pointer transition"
              style={{
                background: layout === 'cards' ? 'var(--bg-elevated)' : 'transparent',
                color: layout === 'cards' ? 'var(--text-ink)' : 'var(--text-muted)',
                fontWeight: layout === 'cards' ? 600 : 400,
              }}
              title={tr('卡片流视图', 'Card Grid View')}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{tr('卡片', 'Cards')}</span>
            </button>
            <button
              type="button"
              onClick={() => setLayout('moodboard')}
              className="flex items-center gap-1 px-2 py-1 rounded-md text-[11.5px] cursor-pointer transition"
              style={{
                background: layout === 'moodboard' ? 'var(--bg-elevated)' : 'transparent',
                color: layout === 'moodboard' ? 'var(--text-ink)' : 'var(--text-muted)',
                fontWeight: layout === 'moodboard' ? 600 : 400,
              }}
              title={tr('参考图情绪板视图', 'Visual Moodboard')}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{tr('图墙', 'Moodboard')}</span>
            </button>
          </div>

          {storageDir && (
            <>
              <button
                type="button"
                disabled={cleaningOrphans}
                onClick={() => {
                  void handleCleanOrphanMedia();
                }}
                className="hidden md:flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs cursor-pointer transition hover:bg-[var(--bg-hover)] disabled:opacity-50"
                style={{
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--text-muted)',
                }}
                title={tr(
                  '扫描并清理素材与灵感目录中未被引用的孤儿图片',
                  'Scan and remove unused orphan images from media folders'
                )}
              >
                <Eraser className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">
                  {cleaningOrphans ? tr('扫描中…', 'Scanning…') : tr('清理孤儿图', 'Clean Orphans')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  void revealFolder();
                }}
                className="hidden md:flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs cursor-pointer transition hover:bg-[var(--bg-hover)]"
                style={{
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--text-muted)',
                }}
                title={`灵感目录：${storageDir}${materialsDir ? `\n素材专用目录：${materialsDir}` : ''}`}
              >
                <FolderOpen className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            onClick={() =>
              openQuickCapture({
                kind: 'material',
                bookScope: scope === 'current-book' ? currentBookTitle : '',
              })
            }
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition hover:opacity-95"
            style={{
              background: 'var(--accent-sage-soft)',
              color: 'var(--accent-sage)',
              border: '1px solid var(--border-ink)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            {tr('存素材', 'Material')}
          </button>

          <button
            onClick={() =>
              openQuickCapture({
                kind: 'inspiration',
                bookScope: scope === 'current-book' ? currentBookTitle : '',
              })
            }
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer shadow-xs transition hover:opacity-95"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            {tr('记灵感', 'Spark')}
          </button>
        </div>
      </header>

      {/* Clean Minimal Filter & Search Bar */}
      <div
        className="px-5 py-2 border-b flex flex-wrap items-center gap-2 shrink-0"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div
          className="flex items-center gap-2 px-2.5 py-1 rounded-lg flex-1 min-w-[180px] max-w-xs"
          style={{
            background: 'var(--bg-subtle)',
            border: '1px solid transparent',
          }}
        >
          <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索标题、正文、笔记、标签或链接…"
            className="w-full bg-transparent text-xs outline-none border-0 !shadow-none"
            style={{ color: 'var(--text-ink)' }}
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="cursor-pointer opacity-60 hover:opacity-100"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Scope tabs */}
        <div className="flex items-center gap-1 text-xs">
          {(
            [
              { id: 'active', label: `全部可用 ${activeCount}` },
              { id: 'general', label: '全作品通用' },
              { id: 'current-book', label: '标给本书' },
              { id: 'archived', label: `已归档 ${archivedCount}` },
            ] as const
          ).map((tab) => {
            const active = scope === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setScope(tab.id)}
                className="px-2 py-1 rounded-lg text-xs cursor-pointer transition whitespace-nowrap"
                style={{
                  background: active ? 'var(--bg-subtle)' : 'transparent',
                  color: active ? 'var(--text-ink)' : 'var(--text-muted)',
                  fontWeight: active ? 600 : 400,
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="w-px h-4 hidden sm:block" style={{ background: 'var(--border-ink)' }} />

        {/* Attachment / Form Quick Filters */}
        <div className="flex items-center gap-1 text-[11.5px]">
          {(
            [
              { id: 'images', label: '含参考图', icon: ImageIcon },
              { id: 'notes', label: '库内笔记', icon: FileText },
              { id: 'links', label: '网页链接', icon: Link2 },
            ] as const
          ).map((mf) => {
            const Icon = mf.icon;
            const active = mediaFilter === mf.id;
            return (
              <button
                key={mf.id}
                onClick={() => setMediaFilter(active ? 'all' : mf.id)}
                className="flex items-center gap-1 px-2 py-1 rounded-lg cursor-pointer transition whitespace-nowrap"
                style={{
                  background: active ? 'var(--accent-indigo-soft)' : 'transparent',
                  color: active ? 'var(--accent-indigo)' : 'var(--text-muted)',
                  fontWeight: active ? 600 : 400,
                }}
              >
                <Icon className="w-3 h-3" />
                {mf.label}
              </button>
            );
          })}
        </div>

        {/* Tag Strip */}
        {allTags.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap w-full pt-0.5">
            <Tag className="w-3 h-3 shrink-0" style={{ color: 'var(--text-faint)' }} />
            <button
              onClick={() => setActiveTag('all')}
              className="px-2 py-0.5 rounded-full text-[11px] cursor-pointer transition"
              style={{
                background: activeTag === 'all' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
                color: activeTag === 'all' ? '#fff' : 'var(--text-muted)',
              }}
            >
              全部标签
            </button>
            {allTags.map(([tg, count]) => (
              <button
                key={tg}
                onClick={() => setActiveTag(activeTag === tg ? 'all' : tg)}
                className="px-2 py-0.5 rounded-full text-[11px] cursor-pointer transition"
                style={{
                  background: activeTag === tg ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
                  color: activeTag === tg ? '#fff' : 'var(--text-muted)',
                }}
              >
                #{tg} <span className="opacity-70">{count}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Area: Cards or Moodboard */}
      <div className="flex-1 overflow-y-auto p-6">
        {layout === 'moodboard' ? (
          moodboardPhotos.length === 0 ? (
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
              <h3 className="font-serif-editorial text-base font-semibold">情绪板还没有参考图</h3>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                新建素材或灵感时，直接 <kbd className="font-mono-code px-1.5 py-0.5 rounded bg-[var(--bg-subtle)]">Ctrl+V</kbd> 粘贴截图或上传氛围图、服装/建筑参考图，这里会自动汇集成情绪板。
              </p>
              <button
                onClick={() => openQuickCapture({ kind: 'material' })}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium text-white cursor-pointer"
                style={{ background: 'var(--accent-sage)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                存入带图素材
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5">
              {moodboardPhotos.map(({ url, item, idx }) => (
                <div
                  key={`${item.id}-${idx}`}
                  className="group relative rounded-2xl overflow-hidden border paper-card flex flex-col"
                  style={{ borderColor: 'var(--border-ink)' }}
                >
                  <button
                    type="button"
                    onClick={() => setLightboxSrc(url)}
                    className="relative aspect-[4/3] w-full overflow-hidden cursor-pointer block"
                  >
                    <SmartImage
                      src={url}
                      alt={item.title || '参考图'}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition duration-200"
                      onOpenExternal={(ext) => {
                        void openExternalLink(ext);
                      }}
                    />
                    {isExternalImageUrl(url) && (
                      <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded text-[10px] font-medium bg-black/60 text-white">
                        外链
                      </span>
                    )}
                  </button>
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">
                        {item.title || item.content.slice(0, 18) || '未命名参考图'}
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
                      onClick={() => setEditingItem(item)}
                      className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                      style={{ color: 'var(--text-faint)' }}
                      title="编辑所属条目"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : filtered.length === 0 ? (
          <div className="max-w-md mx-auto mt-14 text-center space-y-3">
            <div
              className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
              style={{
                background: 'var(--accent-amber-soft)',
                color: 'var(--accent-amber)',
              }}
            >
              <Sparkles className="w-6 h-6" />
            </div>
            <h3 className="font-serif-editorial text-base font-semibold">
              {items.length === 0 ? '灵感素材库还是空的' : '没有匹配的灵感或素材'}
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              随时按 <kbd className="font-mono-code px-1.5 py-0.5 rounded bg-[var(--bg-subtle)]">Ctrl+Shift+N</kbd> 记下灵感碎片，或收藏考据摘录、关联 Obsidian 笔记、氛围参考图与视频链接，所有作品共用。
            </p>
            <div className="flex items-center justify-center gap-2">
              <button
                onClick={() => openQuickCapture({ kind: 'inspiration' })}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium text-white cursor-pointer"
                style={{ background: 'var(--accent-indigo)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                记第一条灵感
              </button>
              <button
                onClick={() => openQuickCapture({ kind: 'material' })}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium cursor-pointer"
                style={{
                  background: 'var(--accent-sage-soft)',
                  color: 'var(--accent-sage)',
                  border: '1px solid var(--border-ink)',
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                存第一条素材
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
            {filtered.map((item) => {
              const menuOpen = adoptMenuId === item.id;
              const isMat = getInspirationKind(item) === 'material';
              const vaultNotes = item.vaultNotes ?? [];
              return (
                <article
                  key={item.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (dropCardId !== item.id) setDropCardId(item.id);
                  }}
                  onDragLeave={(e) => {
                    e.stopPropagation();
                    if (dropCardId === item.id) setDropCardId(null);
                  }}
                  onDrop={(e) => {
                    void handleDropIntoLibrary(e, item);
                  }}
                  onContextMenu={(e) =>
                    openContextMenu(
                      e,
                      [
                        {
                          label: isMat ? '编辑素材' : '编辑灵感',
                          icon: <Pencil className="w-3.5 h-3.5" />,
                          onClick: () => setEditingItem(item),
                        },
                        {
                          label: '复制内容',
                          icon: <Copy className="w-3.5 h-3.5" />,
                          onClick: () => copyItemText(item),
                        },
                        {
                          label: isMat ? '转为灵感碎片' : '转为参考素材',
                          icon: isMat ? (
                            <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />
                          ) : (
                            <Archive className="w-3.5 h-3.5" style={{ color: 'var(--accent-sage)' }} />
                          ),
                          onClick: () =>
                            updateInspiration(item.id, {
                              kind: isMat ? 'inspiration' : 'material',
                            }),
                        },
                        {
                          label: item.pinned ? '取消置顶' : '置顶',
                          icon: <Pin className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
                          onClick: () => togglePin(item.id),
                        },
                        { type: 'divider' },
                        {
                          label: `转为《${currentBookTitle}》的新场景`,
                          icon: <Layers className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
                          onClick: () => adoptAsNewScene(item),
                        },
                        {
                          label: '塞进已有场景…',
                          icon: <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-sage)' }} />,
                          onClick: () => setAppendTargetItem(item),
                        },
                        {
                          label: '转为伏笔坑位',
                          icon: <Flag className="w-3.5 h-3.5" style={{ color: 'var(--accent-vermilion)' }} />,
                          onClick: () => adoptAsForeshadowing(item),
                        },
                        {
                          label: '转为设定词条',
                          icon: <BookOpen className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
                          onClick: () => adoptAsWorld(item),
                        },
                        {
                          label: '转为新角色',
                          icon: <Users className="w-3.5 h-3.5" />,
                          onClick: () => adoptAsCharacter(item),
                        },
                        { type: 'divider' },
                        {
                          label: item.archived ? '移回可用列表' : '归档',
                          icon: item.archived ? (
                            <ArchiveRestore className="w-3.5 h-3.5" />
                          ) : (
                            <Archive className="w-3.5 h-3.5" />
                          ),
                          onClick: () => toggleArchive(item.id),
                        },
                        {
                          label: '删除',
                          danger: true,
                          icon: <Trash2 className="w-3.5 h-3.5" />,
                          onClick: () => {
                            void confirm({
                              title: isMat ? '删除素材' : '删除灵感',
                              message: `确定删除这条${isMat ? '素材' : '灵感'}吗？`,
                              confirmText: '删除',
                              danger: true,
                            }).then((ok) => {
                              if (ok) deleteInspiration(item.id);
                            });
                          },
                        },
                      ],
                      item.title
                        ? `${isMat ? '素材' : '灵感'}：${item.title}`
                        : isMat
                          ? '参考素材'
                          : '灵感碎片'
                    )
                  }
                  className="paper-card rounded-2xl p-4 flex flex-col gap-3 relative transition"
                  style={{
                    borderColor:
                      dropCardId === item.id
                        ? 'var(--accent-sage)'
                        : item.pinned
                          ? 'var(--accent-amber)'
                          : 'var(--border-ink)',
                    boxShadow:
                      dropCardId === item.id ? '0 0 0 3px var(--accent-sage-soft)' : undefined,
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
                            background: isMat
                              ? 'var(--accent-sage-soft)'
                              : 'var(--accent-amber-soft)',
                            color: isMat ? 'var(--accent-sage)' : 'var(--accent-amber)',
                          }}
                        >
                          {isMat ? '素材' : '灵感'}
                        </span>
                        <span
                          className="text-[10.5px] px-1.5 py-0.5 rounded-md"
                          style={{
                            background: item.bookScope
                              ? 'var(--accent-indigo-soft)'
                              : 'var(--bg-subtle)',
                            color: item.bookScope
                              ? 'var(--accent-indigo)'
                              : 'var(--text-faint)',
                          }}
                        >
                          {item.bookScope ? `《${item.bookScope}》` : '全作品通用'}
                        </span>
                        <span className="text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
                          {new Date(item.updatedAt).toLocaleDateString('zh-CN')}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        onClick={() => copyItemText(item)}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
                        style={{
                          color: copiedId === item.id ? 'var(--accent-sage)' : 'var(--text-faint)',
                        }}
                        title="一键复制内容"
                      >
                        {copiedId === item.id ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        onClick={() => togglePin(item.id)}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
                        style={{
                          color: item.pinned ? 'var(--accent-amber)' : 'var(--text-faint)',
                        }}
                        title={item.pinned ? '取消置顶' : '置顶'}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setEditingItem(item)}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
                        style={{ color: 'var(--text-faint)' }}
                        title="编辑"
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
                          onClick={() => {
                            void openVaultNote(vn.path);
                          }}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left text-xs cursor-pointer transition hover:opacity-90"
                          style={{
                            background: 'var(--accent-sage-soft)',
                            border: '1px solid var(--border-ink)',
                          }}
                          title={`点击在 Obsidian 分屏打开笔记：${vn.path}`}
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
                            分屏阅读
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
                            onClick={() => setLightboxSrc(url)}
                            className="relative aspect-square rounded-xl overflow-hidden border cursor-pointer hover:opacity-90 transition"
                            style={{ borderColor: 'var(--border-ink)' }}
                          >
                            <SmartImage
                              src={url}
                              alt="参考附图"
                              compact
                              className="w-full h-full object-cover"
                            />
                            {external && (
                              <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded text-[9px] font-medium bg-black/60 text-white">
                                外链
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
                          onClick={() => {
                            void openExternalLink(lk.url);
                          }}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left text-xs cursor-pointer transition hover:border-[var(--accent-indigo)]"
                          style={{
                            background: 'var(--bg-subtle)',
                            border: '1px solid var(--border-ink)',
                          }}
                          title={`点击在浏览器打开：${lk.url}`}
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
                            {detectLinkPlatform(lk.url)}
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
                          onClick={() => setActiveTag(tg)}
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
                    <div
                      className="pt-2 border-t space-y-1"
                      style={{ borderColor: 'var(--border-ink)' }}
                    >
                      {item.adoptions.slice(0, 2).map((ad) => (
                        <div
                          key={ad.id}
                          className="flex items-center gap-1.5 text-[11px]"
                          style={{ color: 'var(--accent-sage)' }}
                        >
                          <Check className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            已用于《{ad.projectName}》· {ad.targetTitle}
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
                        onClick={() => setAdoptMenuId(menuOpen ? null : item.id)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition"
                        style={{
                          background: 'var(--accent-indigo-soft)',
                          color: 'var(--accent-indigo)',
                        }}
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        用到当前作品
                      </button>

                      {menuOpen && (
                        <div
                          className="absolute left-0 bottom-9 w-56 paper-elevated rounded-xl p-1.5 z-30 space-y-0.5"
                          onMouseLeave={() => setAdoptMenuId(null)}
                        >
                          <div
                            className="px-2.5 py-1 text-[10.5px] font-medium"
                            style={{ color: 'var(--text-faint)' }}
                          >
                            转化为《{currentBookTitle}》的内容
                          </div>
                          <button
                            type="button"
                            onClick={() => adoptAsNewScene(item)}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                          >
                            <Layers className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
                            转为新场景（进待安排池）
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAdoptMenuId(null);
                              setAppendTargetItem(item);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-sage)' }} />
                            塞进已有场景…
                          </button>
                          <button
                            type="button"
                            onClick={() => adoptAsForeshadowing(item)}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                          >
                            <Flag className="w-3.5 h-3.5" style={{ color: 'var(--accent-vermilion)' }} />
                            转为伏笔坑位
                          </button>
                          <button
                            type="button"
                            onClick={() => adoptAsWorld(item)}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                          >
                            <BookOpen className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />
                            转为设定词条
                          </button>
                          <button
                            type="button"
                            onClick={() => adoptAsCharacter(item)}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                          >
                            <Users className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
                            转为新角色
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleArchive(item.id)}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
                        style={{ color: 'var(--text-faint)' }}
                        title={item.archived ? '移回可用列表' : '归档'}
                      >
                        {item.archived ? (
                          <ArchiveRestore className="w-3.5 h-3.5" />
                        ) : (
                          <Archive className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void confirm({
                            title: isMat ? '删除素材' : '删除灵感',
                            message: `确定删除这条${isMat ? '素材' : '灵感'}吗？`,
                            confirmText: '删除',
                            danger: true,
                          }).then((ok) => {
                            if (ok) deleteInspiration(item.id);
                          });
                        }}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
                        style={{ color: 'var(--text-faint)' }}
                        title="删除"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit Modal */}
      {editingItem && (
        <QuickInspirationModal
          editingItem={editingItem}
          onCloseEdit={() => setEditingItem(null)}
        />
      )}

      {/* Append to Existing Scene Picker */}
      {appendTargetItem && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={() => setAppendTargetItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="paper-elevated rounded-2xl w-full max-w-md max-h-[75vh] flex flex-col overflow-hidden"
          >
            <div
              className="px-4 py-3 border-b flex items-center justify-between"
              style={{ borderColor: 'var(--border-ink)' }}
            >
              <h3 className="font-serif-editorial font-semibold text-sm">
                选择要塞入的场景（《{currentBookTitle}》）
              </h3>
              <button
                onClick={() => setAppendTargetItem(null)}
                className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 border-b" style={{ borderColor: 'var(--border-ink)' }}>
              <input
                value={appendSceneSearch}
                onChange={(e) => setAppendSceneSearch(e.target.value)}
                placeholder="搜索场景标题或内容…"
                className="w-full px-3 py-1.5 rounded-xl text-xs outline-none"
                style={{
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-input)',
                  color: 'var(--text-ink)',
                }}
                autoFocus
              />
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {candidateScenes.length === 0 ? (
                <div className="py-8 text-center text-xs" style={{ color: 'var(--text-faint)' }}>
                  暂无匹配场景
                </div>
              ) : (
                candidateScenes.map((sc) => (
                  <button
                    key={sc.id}
                    onClick={() => adoptAppendToScene(appendTargetItem, sc.id)}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] cursor-pointer transition"
                  >
                    <div className="text-xs font-medium">{sc.title}</div>
                    {sc.summary && (
                      <div
                        className="text-[11px] truncate mt-0.5"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {sc.summary}
                      </div>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Image Lightbox */}
      {lightboxSrc && (
        <div
          className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-3 bg-black/80 p-6 backdrop-blur-xs cursor-pointer"
          onClick={() => setLightboxSrc(null)}
        >
          <div
            className="max-w-full max-h-[85vh] flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <SmartImage
              src={lightboxSrc}
              alt="参考图大图预览"
              className="max-w-full max-h-[85vh] rounded-2xl shadow-2xl object-contain min-w-[200px] min-h-[140px]"
              onOpenExternal={(ext) => {
                void openExternalLink(ext);
              }}
            />
          </div>
          <div
            className="flex items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            {isExternalImageUrl(lightboxSrc) && (
              <button
                type="button"
                onClick={() => {
                  void openExternalLink(lightboxSrc);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs bg-white/15 text-white hover:bg-white/25 cursor-pointer transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                在浏览器打开原图
              </button>
            )}
            <button
              type="button"
              onClick={() => setLightboxSrc(null)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs bg-white/15 text-white hover:bg-white/25 cursor-pointer transition"
            >
              <X className="w-3.5 h-3.5" />
              关闭预览
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
