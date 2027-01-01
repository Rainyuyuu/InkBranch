import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  getObsidianHost,
  getTrashBridge,
  registerBeforeUnloadFlush,
} from '../lib/hostBridge';
import { makeId } from '../lib/id';
import { inspirationClient } from '../lib/inspirationClient';
import { createInspirationTrashRecord } from '../lib/vaultTrash';
import { useSettings } from './SettingsContext';
import { useWorkbenchUIActions } from './WorkbenchUIContext';
import type {
  InspirationAdoption,
  InspirationItem,
  InspirationKind,
  InspirationLink,
  OrphanMediaEntry,
  VaultNoteRef,
} from '../types/inspiration';
import type { InspirationTrashRecord } from '../types/trash';

export interface QuickCaptureSeed {
  kind?: InspirationKind;
  title?: string;
  content?: string;
  tags?: string[];
  bookScope?: string;
}

interface InspirationContextValue {
  items: InspirationItem[];
  storageDir: string | null;
  materialsDir: string | null;
  loading: boolean;
  quickModalOpen: boolean;
  quickSeed: QuickCaptureSeed | null;
  openQuickCapture: (seed?: QuickCaptureSeed) => void;
  closeQuickCapture: () => void;

  addInspiration: (partial: {
    kind?: InspirationKind;
    title?: string;
    content: string;
    tags?: string[];
    images?: string[];
    links?: InspirationLink[];
    vaultNotes?: VaultNoteRef[];
    bookScope?: string;
    pinned?: boolean;
  }) => InspirationItem;
  updateInspiration: (id: string, patch: Partial<InspirationItem>) => void;
  deleteInspiration: (id: string) => void;
  togglePin: (id: string) => void;
  toggleArchive: (id: string) => void;
  recordAdoption: (id: string, adoption: Omit<InspirationAdoption, 'id' | 'adoptedAt'>) => void;

  uploadImage: (file: File, kind?: InspirationKind) => Promise<string | null>;
  cleanupUnusedMedia: (candidateRefs: string[]) => Promise<string[]>;
  scanOrphanMedia: () => Promise<OrphanMediaEntry[]>;
  removeOrphanMedia: (paths: string[]) => Promise<string[]>;
  resolveMediaUrl: (ref?: string) => string;
  openExternalLink: (url: string) => Promise<void>;
  listVaultMarkdownNotes: () => { path: string; basename: string }[];
  openVaultNote: (notePath: string) => Promise<boolean>;
  revealFolder: () => Promise<void>;

  inspirationTrashRecords: InspirationTrashRecord[];
  restoreInspirationTrashRecord: (trashId: string) => Promise<void>;
  permanentlyDeleteInspirationTrashRecord: (trashId: string) => Promise<void>;
  clearInspirationTrash: () => Promise<void>;
}

const InspirationContext = createContext<InspirationContextValue | null>(null);

export const InspirationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { tr } = useSettings();
  const { notify, setTrashModalOpen } = useWorkbenchUIActions();
  const trRef = useRef(tr);
  trRef.current = tr;

  const [items, setItems] = useState<InspirationItem[]>([]);
  const [inspirationTrashRecords, setInspirationTrashRecords] = useState<InspirationTrashRecord[]>(
    []
  );
  const [storageDir, setStorageDir] = useState<string | null>(null);
  const [materialsDir, setMaterialsDir] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [quickModalOpen, setQuickModalOpen] = useState(false);
  const [quickSeed, setQuickSeed] = useState<QuickCaptureSeed | null>(null);

  const itemsRef = useRef<InspirationItem[]>([]);
  itemsRef.current = items;
  const inspirationTrashRecordsRef = useRef<InspirationTrashRecord[]>([]);
  inspirationTrashRecordsRef.current = inspirationTrashRecords;
  const trashHydratedRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const pendingSaveRef = useRef<{
    items: InspirationItem[];
    candidateCleanupRefs: string[];
  } | null>(null);
  const mountedRef = useRef(true);
  const hydratedRef = useRef(false);
  const loadFailedRef = useRef(false);
  const preHydrationMutationsRef = useRef<
    Array<{
      updater: (prev: InspirationItem[]) => InspirationItem[];
      getCandidateCleanupRefs?: (prev: InspirationItem[], next: InspirationItem[]) => string[];
    }>
  >([]);

  const flushPendingSave = useCallback(async () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingSaveRef.current;
    if (!pending) return;
    if (!hydratedRef.current || loadFailedRef.current) {
      // 未完成初始加载或初始加载失败时绝不把内存空状态回写覆盖磁盘文件
      pendingSaveRef.current = null;
      return;
    }
    pendingSaveRef.current = null;
    try {
      const dir = await inspirationClient.save(pending.items);
      if (mountedRef.current && dir) setStorageDir(dir);
      if (pending.candidateCleanupRefs.length > 0) {
        await inspirationClient.cleanupUnusedMedia(pending.candidateCleanupRefs, pending.items);
      }
    } catch (err) {
      console.error('Failed to save global inspirations', err);
    }
  }, []);

  const persistItems = useCallback(
    (next: InspirationItem[], candidateCleanupRefs?: string[]) => {
      if (!hydratedRef.current || loadFailedRef.current) return;
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const prevRefs = pendingSaveRef.current?.candidateCleanupRefs ?? [];
      const mergedRefs =
        candidateCleanupRefs && candidateCleanupRefs.length > 0
          ? Array.from(new Set([...prevRefs, ...candidateCleanupRefs]))
          : prevRefs;
      pendingSaveRef.current = { items: next, candidateCleanupRefs: mergedRefs };
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        void flushPendingSave();
      }, 180);
    },
    [flushPendingSave]
  );

  useEffect(() => {
    mountedRef.current = true;
    const flushIfPending = () => {
      if (pendingSaveRef.current) {
        void flushPendingSave();
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushIfPending();
      }
    };
    const unregisterHostFlush = registerBeforeUnloadFlush(() => flushPendingSave());
    window.addEventListener('beforeunload', flushIfPending);
    window.addEventListener('pagehide', flushIfPending);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      unregisterHostFlush();
      window.removeEventListener('beforeunload', flushIfPending);
      window.removeEventListener('pagehide', flushIfPending);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      mountedRef.current = false;
      void flushPendingSave();
    };
  }, [flushPendingSave]);

  useEffect(() => {
    let active = true;
    const loadTrashRecords = () => {
      void getTrashBridge()
        .loadInspirationTrash()
        .then((records) => {
          if (!active) return;
          const diskRecords = Array.isArray(records) ? records : [];
          if (!trashHydratedRef.current && inspirationTrashRecordsRef.current.length > 0) {
            const pendingLocal = inspirationTrashRecordsRef.current;
            const localIds = new Set(pendingLocal.map((r) => r.trashId));
            const merged = [
              ...pendingLocal,
              ...diskRecords.filter((r) => !localIds.has(r.trashId)),
            ];
            trashHydratedRef.current = true;
            inspirationTrashRecordsRef.current = merged;
            setInspirationTrashRecords(merged);
            void getTrashBridge()
              .saveInspirationTrash(merged)
              .catch((err) => console.error('Failed to save inspiration trash', err));
          } else {
            trashHydratedRef.current = true;
            inspirationTrashRecordsRef.current = diskRecords;
            setInspirationTrashRecords(diskRecords);
          }
        })
        .catch((err) => {
          console.error('Failed to load inspiration trash records:', err);
          if (active) trashHydratedRef.current = true;
        });
    };

    loadTrashRecords();

    inspirationClient
      .load()
      .then((payload) => {
        if (!active) return;
        hydratedRef.current = true;
        loadFailedRef.current = false;
        setStorageDir(payload.storageDir);
        setMaterialsDir(payload.materialsDir ?? null);

        const queued = preHydrationMutationsRef.current;
        preHydrationMutationsRef.current = [];
        if (queued.length > 0) {
          let merged = payload.items;
          const cleanupRefs: string[] = [];
          for (const entry of queued) {
            const next = entry.updater(merged);
            if (entry.getCandidateCleanupRefs) {
              cleanupRefs.push(...entry.getCandidateCleanupRefs(merged, next));
            }
            merged = next;
          }
          setItems(merged);
          persistItems(merged, cleanupRefs);
        } else {
          setItems(payload.items);
        }
        setLoading(false);
      })
      .catch((err) => {
        console.error('Failed to load global inspirations (writes paused to protect disk data):', err);
        if (active) {
          loadFailedRef.current = true;
          setLoading(false);
        }
      });

    const onReload = () => {
      loadTrashRecords();
      void inspirationClient
        .load()
        .then((payload) => {
          if (!active) return;
          hydratedRef.current = true;
          loadFailedRef.current = false;
          setStorageDir(payload.storageDir);
          setMaterialsDir(payload.materialsDir ?? null);
          setItems(payload.items);
        })
        .catch((err) => {
          console.error('Failed to reload global inspirations:', err);
        });
    };
    window.addEventListener('inkbranch:reload-inspirations', onReload);
    return () => {
      active = false;
      window.removeEventListener('inkbranch:reload-inspirations', onReload);
    };
  }, [persistItems]);

  const mutate = useCallback(
    (
      updater: (prev: InspirationItem[]) => InspirationItem[],
      getCandidateCleanupRefs?: (prev: InspirationItem[], next: InspirationItem[]) => string[]
    ) => {
      if (loadFailedRef.current) {
        console.warn('Blocked inspiration mutation because initial disk load failed.');
        return;
      }
      if (!hydratedRef.current) {
        preHydrationMutationsRef.current.push({ updater, getCandidateCleanupRefs });
        setItems((prev) => updater(prev));
        return;
      }
      setItems((prev) => {
        const next = updater(prev);
        const candidates = getCandidateCleanupRefs ? getCandidateCleanupRefs(prev, next) : undefined;
        persistItems(next, candidates);
        return next;
      });
    },
    [persistItems]
  );

  const openQuickCapture = useCallback((seed?: QuickCaptureSeed) => {
    setQuickSeed(seed ?? null);
    setQuickModalOpen(true);
  }, []);

  const closeQuickCapture = useCallback(() => {
    setQuickModalOpen(false);
    setQuickSeed(null);
  }, []);

  const addInspiration = useCallback(
    (partial: {
      kind?: InspirationKind;
      title?: string;
      content: string;
      tags?: string[];
      images?: string[];
      links?: InspirationLink[];
      vaultNotes?: VaultNoteRef[];
      bookScope?: string;
      pinned?: boolean;
    }): InspirationItem => {
      const now = new Date().toISOString();
      const created: InspirationItem = {
        id: `insp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        kind: partial.kind === 'material' ? 'material' : 'inspiration',
        title: (partial.title || '').trim(),
        content: partial.content,
        tags: (partial.tags ?? []).map((t) => t.trim()).filter(Boolean),
        images: partial.images ?? [],
        links: partial.links ?? [],
        vaultNotes: partial.vaultNotes ?? [],
        bookScope: (partial.bookScope || '').trim(),
        pinned: Boolean(partial.pinned),
        archived: false,
        adoptions: [],
        createdAt: now,
        updatedAt: now,
      };
      mutate((prev) => [created, ...prev]);
      return created;
    },
    [mutate]
  );

  const updateInspiration = useCallback(
    (id: string, patch: Partial<InspirationItem>) => {
      const now = new Date().toISOString();
      mutate(
        (prev) =>
          prev.map((item) => (item.id === id ? { ...item, ...patch, updatedAt: now } : item)),
        (prev) => {
          if (!patch.images) return [];
          const oldItem = prev.find((it) => it.id === id);
          if (!oldItem) return [];
          const nextSet = new Set(patch.images);
          return oldItem.images.filter((img) => !nextSet.has(img));
        }
      );
    },
    [mutate]
  );

  const deleteInspiration = useCallback(
    (id: string) => {
      if (loadFailedRef.current) {
        console.warn('Blocked inspiration delete because initial disk load failed.');
        return;
      }
      const target = itemsRef.current.find((item) => item.id === id);
      if (!target) return;

      const record = createInspirationTrashRecord(target);
      const nextTrash = [
        record,
        ...inspirationTrashRecordsRef.current.filter((r) => r.trashId !== record.trashId),
      ];
      inspirationTrashRecordsRef.current = nextTrash;
      setInspirationTrashRecords(nextTrash);
      if (trashHydratedRef.current) {
        void getTrashBridge()
          .saveInspirationTrash(nextTrash)
          .catch((err) => console.error('Failed to save inspiration trash', err));
      }

      // 软删除绝不传 candidateCleanupRefs，保护关联图片不被物理删除
      mutate((prev) => prev.filter((item) => item.id !== id));
      notify(
        trRef.current(
          `已移入废稿箱「${record.title}」`,
          `Moved "${record.title}" to Trash`
        ),
        'info',
        {
          label: trRef.current('查看废稿箱', 'Open Trash'),
          onClick: () => setTrashModalOpen(true),
        }
      );
    },
    [mutate, notify, setTrashModalOpen]
  );

  const restoreInspirationTrashRecord = useCallback(
    async (trashId: string) => {
      if (loadFailedRef.current) return;
      const record = inspirationTrashRecordsRef.current.find((r) => r.trashId === trashId);
      if (!record) return;

      const cloned = JSON.parse(JSON.stringify(record.entity)) as InspirationItem;
      const hasConflict = itemsRef.current.some((it) => it.id === cloned.id);
      const restoredItem: InspirationItem = {
        ...cloned,
        id: hasConflict ? makeId('insp') : cloned.id,
        updatedAt: new Date().toISOString(),
      };

      const nextTrash = inspirationTrashRecordsRef.current.filter((r) => r.trashId !== trashId);
      inspirationTrashRecordsRef.current = nextTrash;
      setInspirationTrashRecords(nextTrash);

      if (!hydratedRef.current) {
        mutate((prev) => {
          const conflictInPrev = prev.some((it) => it.id === restoredItem.id);
          const finalItem = conflictInPrev
            ? { ...restoredItem, id: makeId('insp') }
            : restoredItem;
          return [finalItem, ...prev];
        });
        await getTrashBridge()
          .saveInspirationTrash(nextTrash)
          .catch((err) => console.error('Failed to save inspiration trash', err));
      } else {
        const nextItems = [restoredItem, ...itemsRef.current];
        itemsRef.current = nextItems;
        setItems(nextItems);
        persistItems(nextItems);
        await Promise.all([
          flushPendingSave(),
          getTrashBridge()
            .saveInspirationTrash(nextTrash)
            .catch((err) => console.error('Failed to save inspiration trash', err)),
        ]);
      }

      notify(
        trRef.current(
          `已还原灵感「${record.title}」`,
          `Restored inspiration "${record.title}"`
        ),
        'success'
      );
    },
    [flushPendingSave, mutate, notify]
  );

  const permanentlyDeleteInspirationTrashRecord = useCallback(
    async (trashId: string) => {
      const record = inspirationTrashRecordsRef.current.find((r) => r.trashId === trashId);
      if (!record) return;

      const nextTrash = inspirationTrashRecordsRef.current.filter((r) => r.trashId !== trashId);
      inspirationTrashRecordsRef.current = nextTrash;
      setInspirationTrashRecords(nextTrash);

      await getTrashBridge()
        .saveInspirationTrash(nextTrash)
        .catch((err) => console.error('Failed to save inspiration trash', err));

      if (record.mediaRefs.length > 0) {
        await inspirationClient
          .cleanupUnusedMedia(record.mediaRefs, itemsRef.current)
          .catch((err) => console.error('Failed to cleanup deleted inspiration media', err));
      }

      notify(
        trRef.current(
          `已彻底删除「${record.title}」`,
          `Permanently deleted "${record.title}"`
        ),
        'info'
      );
    },
    [notify]
  );

  const clearInspirationTrash = useCallback(async () => {
    const prevTrash = inspirationTrashRecordsRef.current;
    if (prevTrash.length === 0) return;

    const allMediaRefs = Array.from(
      new Set(prevTrash.flatMap((r) => r.mediaRefs).filter((ref) => Boolean(ref?.trim())))
    );
    inspirationTrashRecordsRef.current = [];
    setInspirationTrashRecords([]);

    await getTrashBridge()
      .saveInspirationTrash([])
      .catch((err) => console.error('Failed to clear inspiration trash', err));

    if (allMediaRefs.length > 0) {
      await inspirationClient
        .cleanupUnusedMedia(allMediaRefs, itemsRef.current)
        .catch((err) => console.error('Failed to cleanup cleared inspiration media', err));
    }

    notify(
      trRef.current('已清空灵感废稿箱', 'Cleared inspiration trash'),
      'info'
    );
  }, [notify]);

  const togglePin = useCallback(
    (id: string) => {
      const now = new Date().toISOString();
      mutate((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, pinned: !item.pinned, updatedAt: now } : item
        )
      );
    },
    [mutate]
  );

  const toggleArchive = useCallback(
    (id: string) => {
      const now = new Date().toISOString();
      mutate((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, archived: !item.archived, updatedAt: now } : item
        )
      );
    },
    [mutate]
  );

  const recordAdoption = useCallback(
    (id: string, adoption: Omit<InspirationAdoption, 'id' | 'adoptedAt'>) => {
      const now = new Date().toISOString();
      const entry: InspirationAdoption = {
        ...adoption,
        id: `adopt-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        adoptedAt: now,
      };
      mutate((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, adoptions: [entry, ...(item.adoptions ?? [])], updatedAt: now }
            : item
        )
      );
    },
    [mutate]
  );

  const uploadImage = useCallback(
    async (file: File, kind: InspirationKind = 'inspiration'): Promise<string | null> => {
      try {
        const dataBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
          reader.onerror = () => reject(new Error('读取图片失败'));
          reader.readAsDataURL(file);
        });
        return await inspirationClient.saveMedia(file.name || 'paste.png', dataBase64, kind);
      } catch {
        return null;
      }
    },
    []
  );

  const cleanupUnusedMedia = useCallback(async (candidateRefs: string[]): Promise<string[]> => {
    return inspirationClient.cleanupUnusedMedia(candidateRefs, itemsRef.current);
  }, []);

  const scanOrphanMedia = useCallback(async (): Promise<OrphanMediaEntry[]> => {
    return inspirationClient.scanOrphanMedia(itemsRef.current);
  }, []);

  const removeOrphanMedia = useCallback(async (paths: string[]): Promise<string[]> => {
    return inspirationClient.removeOrphanMedia(paths, itemsRef.current);
  }, []);

  const resolveMediaUrl = useCallback(
    (ref?: string) => inspirationClient.resolveMediaUrl(ref),
    []
  );

  const openExternalLink = useCallback(async (url: string) => {
    await inspirationClient.openExternal(url);
  }, []);

  const listVaultMarkdownNotes = useCallback((): { path: string; basename: string }[] => {
    const obs = getObsidianHost();
    return obs ? obs.listMarkdownNotes() : [];
  }, []);

  const openVaultNote = useCallback(async (notePath: string): Promise<boolean> => {
    const obs = getObsidianHost();
    if (!obs) return false;
    return obs.openVaultNote(notePath);
  }, []);

  const revealFolder = useCallback(async () => {
    await inspirationClient.revealFolder();
  }, []);

  const value = useMemo<InspirationContextValue>(
    () => ({
      items,
      storageDir,
      materialsDir,
      loading,
      quickModalOpen,
      quickSeed,
      openQuickCapture,
      closeQuickCapture,
      addInspiration,
      updateInspiration,
      deleteInspiration,
      togglePin,
      toggleArchive,
      recordAdoption,
      uploadImage,
      cleanupUnusedMedia,
      scanOrphanMedia,
      removeOrphanMedia,
      resolveMediaUrl,
      openExternalLink,
      listVaultMarkdownNotes,
      openVaultNote,
      revealFolder,
      inspirationTrashRecords,
      restoreInspirationTrashRecord,
      permanentlyDeleteInspirationTrashRecord,
      clearInspirationTrash,
    }),
    [
      items,
      storageDir,
      materialsDir,
      loading,
      quickModalOpen,
      quickSeed,
      openQuickCapture,
      closeQuickCapture,
      addInspiration,
      updateInspiration,
      deleteInspiration,
      togglePin,
      toggleArchive,
      recordAdoption,
      uploadImage,
      cleanupUnusedMedia,
      scanOrphanMedia,
      removeOrphanMedia,
      resolveMediaUrl,
      openExternalLink,
      listVaultMarkdownNotes,
      openVaultNote,
      revealFolder,
      inspirationTrashRecords,
      restoreInspirationTrashRecord,
      permanentlyDeleteInspirationTrashRecord,
      clearInspirationTrash,
    ]
  );

  return (
    <InspirationContext.Provider value={value}>{children}</InspirationContext.Provider>
  );
};

export function useInspirations(): InspirationContextValue {
  const ctx = useContext(InspirationContext);
  if (!ctx) throw new Error('useInspirations must be used within InspirationProvider');
  return ctx;
}
