import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Sparkles, Upload } from 'lucide-react';
import { parseObsidianDropPayload } from '../lib/dropParser';
import { useInspirations } from '../store/InspirationContext';
import { useNovel } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import {
  getInspirationKind,
  type InspirationItem,
  type InspirationKind,
  type InspirationLink,
  type VaultNoteRef,
} from '../types/inspiration';
import { useConfirm } from './ConfirmDialog';
import { QuickInspirationModal } from './QuickInspirationModal';
import { AppendToSceneModal } from './inspirations/AppendToSceneModal';
import { ImageLightbox } from './inspirations/ImageLightbox';
import { InspirationCard } from './inspirations/InspirationCard';
import { InspirationsToolbar } from './inspirations/InspirationsToolbar';
import { MoodboardGrid } from './inspirations/MoodboardGrid';
import {
  formatLinkPlatform,
  type KindFilter,
  type MediaFilter,
  type MoodboardPhoto,
  type ScopeFilter,
  type ViewLayout,
} from './inspirations/types';

export const InspirationsView: React.FC = () => {
  const confirm = useConfirm();
  const { tr, isEn } = useI18n();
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
    focusedItem,
    clearFocusedItem,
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
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [cleaningOrphans, setCleaningOrphans] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [dropCardId, setDropCardId] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const dragDepthRef = useRef(0);
  const cardElMapRef = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    if (focusedItem?.kind !== 'inspiration') return;
    const targetId = focusedItem.id;
    setSearch('');
    setKindFilter('all');
    setMediaFilter('all');
    setActiveTag('all');
    setLayout('cards');
    const matched = items.find((i) => i.id === targetId);
    if (matched?.archived) setScope('all');
    else setScope('active');
    setHighlightedId(targetId);
    clearFocusedItem();
    const scrollTimer = window.setTimeout(() => {
      const el = cardElMapRef.current.get(targetId);
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 60);
    const clearTimer = window.setTimeout(() => {
      setHighlightedId((cur) => (cur === targetId ? null : cur));
    }, 2600);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [focusedItem, items, clearFocusedItem]);

  const currentBookTitle = repo?.data.meta.title || tr('当前作品', 'Current project');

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
        if (scope === 'current-book' && (it.archived || it.bookScope !== currentBookTitle)) {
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

  const moodboardPhotos = useMemo<MoodboardPhoto[]>(() => {
    const out: MoodboardPhoto[] = [];
    for (const item of filtered) {
      item.images.forEach((img, idx) => {
        out.push({ url: resolveMediaUrl(img), item, idx });
      });
    }
    return out;
  }, [filtered, resolveMediaUrl]);

  const copyItemText = useCallback(
    (item: InspirationItem) => {
      const notePrefix = tr('笔记：', 'Note: ');
      const parts = [
        item.title ? (isEn ? `[${item.title}]` : `【${item.title}】`) : '',
        item.content,
        ...(item.vaultNotes ?? []).map((n) => `${notePrefix}[[${n.path}]]`),
        ...item.links.map(
          (l) => `${l.title || formatLinkPlatform(l.url, isEn)}${isEn ? ': ' : '：'}${l.url}`
        ),
      ].filter(Boolean);
      const text = parts.join('\n\n');
      if (!text) return;
      void navigator.clipboard
        .writeText(text)
        .then(() => {
          setCopiedId(item.id);
          notify(tr('已复制到剪贴板', 'Copied to clipboard'), 'success');
          window.setTimeout(() => {
            setCopiedId((cur) => (cur === item.id ? null : cur));
          }, 1600);
        })
        .catch(() => {
          notify(
            tr('复制失败，请检查剪贴板权限', 'Copy failed. Check clipboard permissions.'),
            'error'
          );
        });
    },
    [isEn, notify, tr]
  );

  const adoptAsNewScene = useCallback(
    (item: InspirationItem) => {
      const firstLine =
        item.content.split(/\r?\n/).find((l) => l.trim()) || tr('新场景', 'New scene');
      const title = item.title || firstLine.slice(0, 20);
      const refLabel = tr('参考笔记：', 'Reference note: ');
      const noteRefs = (item.vaultNotes ?? []).map((n) => `${refLabel}[[${n.path}]]`).join('\n');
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
        const imgTip =
          item.images.length > 0
            ? tr(`（含 ${item.images.length} 张参考图）`, ` (with ${item.images.length} images)`)
            : '';
        notify(
          tr(
            `已转为待安排场景「${created.title}」${imgTip}并打开工作台`,
            `Created inbox scene "${created.title}"${imgTip}`
          ),
          'success'
        );
      }
    },
    [addPlotCard, currentBookTitle, notify, openScenesView, recordAdoption, repo?.projectPath, tr]
  );

  const adoptAppendToScene = useCallback(
    (item: InspirationItem, sceneId: string) => {
      const scene = repo?.data.plotCards.find((p) => p.id === sceneId);
      if (!scene) return;
      const isMat = getInspirationKind(item) === 'material';
      const tagPrefix = isMat ? tr('素材', 'Material') : tr('灵感', 'Spark');
      const refLabel = tr('参考笔记：', 'Reference note: ');
      const header = item.title
        ? tr(`【${tagPrefix}：${item.title}】`, `[${tagPrefix}: ${item.title}]`)
        : tr(`【引入${tagPrefix}】`, `[Imported ${tagPrefix}]`);
      const block = [
        header,
        item.content,
        ...(item.vaultNotes ?? []).map((n) => `${refLabel}[[${n.path}]]`),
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
      setInspector({ kind: 'plot', id: scene.id });
      const addedImgCount = mergedImages.length - existingImages.length;
      const imgTip =
        addedImgCount > 0
          ? tr(`及 ${addedImgCount} 张图片`, ` and ${addedImgCount} images`)
          : '';
      notify(
        tr(
          `已追加至场景「${scene.title}」的备注、链接${imgTip}`,
          `Appended notes, links${imgTip} to scene "${scene.title}"`
        ),
        'success'
      );
    },
    [currentBookTitle, notify, recordAdoption, repo, setInspector, tr, updatePlotCard]
  );

  const adoptAsWorld = useCallback(
    (item: InspirationItem) => {
      const title = item.title || item.content.slice(0, 16) || tr('新设定', 'New world entry');
      const refLabel = tr('参考笔记：', 'Reference note: ');
      const noteRefs = (item.vaultNotes ?? []).map((n) => `${refLabel}[[${n.path}]]`).join('\n');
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
        const imgTip =
          item.images.length > 0
            ? tr(`（含 ${item.images.length} 张配图）`, ` (with ${item.images.length} images)`)
            : '';
        notify(
          tr(
            `已转为设定词条「${created.title}」${imgTip}`,
            `Created world entry "${created.title}"${imgTip}`
          ),
          'success'
        );
      }
    },
    [addWorldEntry, currentBookTitle, notify, recordAdoption, repo?.projectPath, setViewMode, tr]
  );

  const adoptAsCharacter = useCallback(
    (item: InspirationItem) => {
      const name = item.title || tr('新角色', 'New character');
      const refLabel = tr('参考笔记：', 'Reference note: ');
      const noteRefs = (item.vaultNotes ?? []).map((n) => `${refLabel}[[${n.path}]]`).join('\n');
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
            ? tr(
                `（首图设为头像，其余 ${item.images.length - 1} 张已带入角色参考图）`,
                ` (first image set as avatar, ${item.images.length - 1} more added to gallery)`
              )
            : item.images.length === 1
              ? tr('（已自动设为角色头像）', ' (image set as avatar)')
              : '';
        notify(
          tr(
            `已转为新角色「${created.name}」${imgTip}`,
            `Created character "${created.name}"${imgTip}`
          ),
          'success'
        );
      }
    },
    [addCharacter, currentBookTitle, notify, recordAdoption, repo?.projectPath, setViewMode, tr]
  );

  const adoptAsForeshadowing = useCallback(
    (item: InspirationItem) => {
      const title =
        item.title || item.content.slice(0, 18) || tr('新伏笔', 'New foreshadowing thread');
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
        notify(
          tr(
            `已转为伏笔坑位「${created.title}」`,
            `Created foreshadowing thread "${created.title}"`
          ),
          'success'
        );
      }
    },
    [
      addForeshadowing,
      currentBookTitle,
      notify,
      recordAdoption,
      repo?.projectPath,
      setViewMode,
      tr,
    ]
  );

  const handleCleanOrphanMedia = useCallback(async () => {
    if (cleaningOrphans) return;
    setCleaningOrphans(true);
    try {
      const orphans = await scanOrphanMedia();
      if (orphans.length === 0) {
        notify(
          tr(
            '素材与灵感图片目录很干净，没有未被引用的孤儿图片',
            'Media folders are clean — no unused orphan images found'
          ),
          'success'
        );
        return;
      }
      const previewList = orphans
        .slice(0, 6)
        .map((o) => `• ${o.path}`)
        .join('\n');
      const moreLine =
        orphans.length > 6
          ? tr(
              `\n… 另有 ${orphans.length - 6} 张未展开`,
              `\n… and ${orphans.length - 6} more`
            )
          : '';
      const ok = await confirm({
        title: tr(`清理 ${orphans.length} 张孤儿图片`, `Clean ${orphans.length} orphan images`),
        message: tr(
          `以下图片已不被任何灵感/素材及任何作品（含历史分支）引用，确认从磁盘删除以释放同步空间？\n\n${previewList}${moreLine}`,
          `These images are no longer referenced by any spark, material, or project (including branch history). Delete them from disk to free sync space?\n\n${previewList}${moreLine}`
        ),
        confirmText: tr(`确认清理 (${orphans.length})`, `Delete (${orphans.length})`),
        cancelText: tr('取消', 'Cancel'),
        danger: true,
      });
      if (!ok) return;
      const removed = await removeOrphanMedia(orphans.map((o) => o.path));
      notify(
        tr(`已清理 ${removed.length} 张孤儿图片`, `Removed ${removed.length} orphan images`),
        'success'
      );
    } catch {
      notify(
        tr('扫描孤儿图片时发生错误', 'Failed to scan for orphan images'),
        'error'
      );
    } finally {
      setCleaningOrphans(false);
    }
  }, [cleaningOrphans, confirm, notify, removeOrphanMedia, scanOrphanMedia, tr]);

  const handleDropIntoLibrary = useCallback(
    async (e: React.DragEvent, targetItem?: InspirationItem) => {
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
              : tr(`图集素材（${fileList.length} 张）`, `Image set (${fileList.length})`);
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
                title: formatLinkPlatform(entry.url, isEn),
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

      const fallbackTitle = tr('拖入素材', 'Dropped material');
      const finalTitle = inferredTitle || fallbackTitle;
      addInspiration({
        kind: 'material',
        title: finalTitle,
        content: '',
        tags: [],
        images: addedImages,
        vaultNotes: addedNotes,
        links: addedLinks,
        bookScope: scope === 'current-book' ? currentBookTitle : '',
      });
      notify(
        tr(
          `已自动存入参考素材「${finalTitle}」`,
          `Saved dropped material "${finalTitle}"`
        ),
        'success'
      );
    },
    [
      addInspiration,
      currentBookTitle,
      isEn,
      listVaultMarkdownNotes,
      notify,
      scope,
      tr,
      updateInspiration,
      uploadImage,
    ]
  );

  const handleToggleKind = useCallback(
    (item: InspirationItem) => {
      const isMat = getInspirationKind(item) === 'material';
      updateInspiration(item.id, { kind: isMat ? 'inspiration' : 'material' });
    },
    [updateInspiration]
  );

  const handleDeleteItem = useCallback(
    (item: InspirationItem) => {
      const isMat = getInspirationKind(item) === 'material';
      void confirm({
        title: isMat ? tr('删除素材', 'Delete material') : tr('删除灵感', 'Delete spark'),
        message: isMat
          ? tr('确定删除这条素材吗？', 'Are you sure you want to delete this material?')
          : tr('确定删除这条灵感吗？', 'Are you sure you want to delete this spark?'),
        confirmText: tr('删除', 'Delete'),
        cancelText: tr('取消', 'Cancel'),
        danger: true,
      }).then((ok) => {
        if (ok) deleteInspiration(item.id);
      });
    },
    [confirm, deleteInspiration, tr]
  );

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

  const handleRevealFolder = useCallback(() => {
    void revealFolder();
  }, [revealFolder]);

  const handleTriggerCleanOrphans = useCallback(() => {
    void handleCleanOrphanMedia();
  }, [handleCleanOrphanMedia]);

  const handleQuickCapture = useCallback(
    (kind: InspirationKind) => {
      openQuickCapture({
        kind,
        bookScope: scope === 'current-book' ? currentBookTitle : '',
      });
    },
    [currentBookTitle, openQuickCapture, scope]
  );

  const handleDragEnterCard = useCallback((id: string) => {
    setDropCardId((cur) => (cur === id ? cur : id));
  }, []);

  const handleDragLeaveCard = useCallback((id: string) => {
    setDropCardId((cur) => (cur === id ? null : cur));
  }, []);

  const handleDropOnCard = useCallback(
    (e: React.DragEvent, item: InspirationItem) => {
      void handleDropIntoLibrary(e, item);
    },
    [handleDropIntoLibrary]
  );

  const handleAddImageMaterial = useCallback(() => {
    openQuickCapture({ kind: 'material' });
  }, [openQuickCapture]);

  const handleCloseLightbox = useCallback(() => {
    setLightboxSrc(null);
  }, []);

  const handleCloseAppendModal = useCallback(() => {
    setAppendTargetItem(null);
  }, []);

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
            {tr('松手即可存入「参考素材」', 'Drop to save as reference material')}
          </div>
          <div className="text-xs text-center px-6" style={{ color: 'var(--text-muted)' }}>
            {tr(
              '支持系统多张图片、外链图、或直接从 Obsidian 左侧文件树拖入 .md 笔记 / 库内图片（拖到某张卡片上可直接追加）',
              'Supports local images, image URLs, or dragging Markdown notes / images from Obsidian File Explorer (drop onto a card to append)'
            )}
          </div>
        </div>
      )}

      {/* Header + Filter & Search Toolbar */}
      <InspirationsToolbar
        kindFilter={kindFilter}
        onKindFilterChange={setKindFilter}
        scope={scope}
        onScopeChange={setScope}
        mediaFilter={mediaFilter}
        onMediaFilterChange={setMediaFilter}
        layout={layout}
        onLayoutChange={setLayout}
        search={search}
        onSearchChange={setSearch}
        activeTag={activeTag}
        onActiveTagChange={setActiveTag}
        allTags={allTags}
        activeCount={activeCount}
        inspCount={inspCount}
        matCount={matCount}
        archivedCount={archivedCount}
        storageDir={storageDir}
        materialsDir={materialsDir}
        cleaningOrphans={cleaningOrphans}
        onCleanOrphans={handleTriggerCleanOrphans}
        onRevealFolder={handleRevealFolder}
        onQuickCapture={handleQuickCapture}
      />

      {/* Main Area: Cards or Moodboard */}
      <div className="flex-1 overflow-y-auto p-6">
        {layout === 'moodboard' ? (
          <MoodboardGrid
            photos={moodboardPhotos}
            onPreviewImage={setLightboxSrc}
            onEditItem={setEditingItem}
            onOpenExternalLink={handleOpenExternal}
            onAddImageMaterial={handleAddImageMaterial}
          />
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
              {items.length === 0
                ? tr('灵感素材库还是空的', 'Your library is empty')
                : tr('没有匹配的灵感或素材', 'No matching sparks or materials')}
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {tr('随时按 ', 'Press ')}
              <kbd className="font-mono-code px-1.5 py-0.5 rounded bg-[var(--bg-subtle)]">
                Ctrl+Shift+N
              </kbd>
              {tr(
                ' 记下灵感碎片，或收藏考据摘录、关联 Obsidian 笔记、氛围参考图与视频链接，所有作品共用。',
                ' anytime to capture sparks, research excerpts, Vault notes, reference images, and web links shared across all projects.'
              )}
            </p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => openQuickCapture({ kind: 'inspiration' })}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium text-white cursor-pointer"
                style={{ background: 'var(--accent-indigo)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                {tr('记第一条灵感', 'Create first spark')}
              </button>
              <button
                type="button"
                onClick={() => openQuickCapture({ kind: 'material' })}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium cursor-pointer"
                style={{
                  background: 'var(--accent-sage-soft)',
                  color: 'var(--accent-sage)',
                  border: '1px solid var(--border-ink)',
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                {tr('存第一条素材', 'Save first material')}
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
            {filtered.map((item) => (
              <div
                key={item.id}
                ref={(el) => {
                  if (el) cardElMapRef.current.set(item.id, el);
                  else cardElMapRef.current.delete(item.id);
                }}
                className="rounded-2xl transition-shadow"
                style={{
                  boxShadow:
                    highlightedId === item.id
                      ? '0 0 0 3px var(--accent-indigo), 0 8px 24px rgba(0,0,0,0.12)'
                      : undefined,
                }}
              >
                <InspirationCard
                  item={item}
                  currentBookTitle={currentBookTitle}
                  isCopied={copiedId === item.id}
                  adoptMenuOpen={adoptMenuId === item.id}
                  isDropTarget={dropCardId === item.id}
                  resolveMediaUrl={resolveMediaUrl}
                  onToggleAdoptMenu={setAdoptMenuId}
                  onDragEnterCard={handleDragEnterCard}
                  onDragLeaveCard={handleDragLeaveCard}
                  onDropOnCard={handleDropOnCard}
                  onEdit={setEditingItem}
                  onCopy={copyItemText}
                  onToggleKind={handleToggleKind}
                  onTogglePin={togglePin}
                  onToggleArchive={toggleArchive}
                  onDelete={handleDeleteItem}
                  onSelectTag={setActiveTag}
                  onPreviewImage={setLightboxSrc}
                  onOpenVaultNote={handleOpenVaultNote}
                  onOpenExternalLink={handleOpenExternal}
                  onAdoptNewScene={adoptAsNewScene}
                  onAdoptAppendScene={setAppendTargetItem}
                  onAdoptForeshadowing={adoptAsForeshadowing}
                  onAdoptWorld={adoptAsWorld}
                  onAdoptCharacter={adoptAsCharacter}
                />
              </div>
            ))}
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
      <AppendToSceneModal
        targetItem={appendTargetItem}
        currentBookTitle={currentBookTitle}
        scenes={repo?.data.plotCards ?? []}
        onClose={handleCloseAppendModal}
        onSelectScene={adoptAppendToScene}
      />

      {/* Image Lightbox */}
      <ImageLightbox
        src={lightboxSrc}
        onClose={handleCloseLightbox}
        onOpenExternal={handleOpenExternal}
      />
    </div>
  );
};
