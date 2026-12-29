import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getObsidianHost, registerBeforeUnloadFlush } from '../lib/hostBridge';
import { inspirationClient } from '../lib/inspirationClient';
import type {
  InspirationAdoption,
  InspirationItem,
  InspirationKind,
  InspirationLink,
  OrphanMediaEntry,
  VaultNoteRef,
} from '../types/inspiration';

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
}

const InspirationContext = createContext<InspirationContextValue | null>(null);

export const InspirationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<InspirationItem[]>([]);
  const [storageDir, setStorageDir] = useState<string | null>(null);
  const [materialsDir, setMaterialsDir] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [quickModalOpen, setQuickModalOpen] = useState(false);
  const [quickSeed, setQuickSeed] = useState<QuickCaptureSeed | null>(null);

  const itemsRef = useRef<InspirationItem[]>([]);
  itemsRef.current = items;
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
    const unregisterHostFlush = registerBeforeUnloadFlush(() => flushPendingSave());
    return () => {
      unregisterHostFlush();
      mountedRef.current = false;
      void flushPendingSave();
    };
  }, [flushPendingSave]);

  useEffect(() => {
    let active = true;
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
      mutate(
        (prev) => prev.filter((item) => item.id !== id),
        (prev) => {
          const target = prev.find((item) => item.id === id);
          return target ? [...target.images] : [];
        }
      );
    },
    [mutate]
  );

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
          reader.onload = () => resolve(String(reader.result));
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
