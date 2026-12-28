import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { inspirationClient } from '../lib/inspirationClient';
import type {
  InspirationAdoption,
  InspirationItem,
  InspirationLink,
} from '../types/inspiration';

export interface QuickCaptureSeed {
  title?: string;
  content?: string;
  tags?: string[];
  bookScope?: string;
}

interface InspirationContextValue {
  items: InspirationItem[];
  storageDir: string | null;
  loading: boolean;
  quickModalOpen: boolean;
  quickSeed: QuickCaptureSeed | null;
  openQuickCapture: (seed?: QuickCaptureSeed) => void;
  closeQuickCapture: () => void;

  addInspiration: (partial: {
    title?: string;
    content: string;
    tags?: string[];
    images?: string[];
    links?: InspirationLink[];
    bookScope?: string;
    pinned?: boolean;
  }) => InspirationItem;
  updateInspiration: (id: string, patch: Partial<InspirationItem>) => void;
  deleteInspiration: (id: string) => void;
  togglePin: (id: string) => void;
  toggleArchive: (id: string) => void;
  recordAdoption: (id: string, adoption: Omit<InspirationAdoption, 'id' | 'adoptedAt'>) => void;

  uploadImage: (file: File) => Promise<string | null>;
  resolveMediaUrl: (ref?: string) => string;
  openExternalLink: (url: string) => Promise<void>;
  revealFolder: () => Promise<void>;
}

const InspirationContext = createContext<InspirationContextValue | null>(null);

export const InspirationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<InspirationItem[]>([]);
  const [storageDir, setStorageDir] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [quickModalOpen, setQuickModalOpen] = useState(false);
  const [quickSeed, setQuickSeed] = useState<QuickCaptureSeed | null>(null);

  const saveTimerRef = useRef<number | null>(null);

  const persistItems = useCallback((next: InspirationItem[]) => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      inspirationClient
        .save(next)
        .then((dir) => {
          if (dir) setStorageDir(dir);
        })
        .catch((err) => console.error('Failed to save global inspirations', err));
    }, 180);
  }, []);

  useEffect(() => {
    let active = true;
    inspirationClient
      .load()
      .then((payload) => {
        if (!active) return;
        setStorageDir(payload.storageDir);
        setItems(payload.items);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });

    const onReload = () => {
      void inspirationClient
        .load()
        .then((payload) => {
          if (!active) return;
          setStorageDir(payload.storageDir);
          setItems(payload.items);
        })
        .catch(() => {});
    };
    window.addEventListener('inkbranch:reload-inspirations', onReload);
    return () => {
      active = false;
      window.removeEventListener('inkbranch:reload-inspirations', onReload);
    };
  }, [persistItems]);

  const mutate = useCallback(
    (updater: (prev: InspirationItem[]) => InspirationItem[]) => {
      setItems((prev) => {
        const next = updater(prev);
        persistItems(next);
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
      title?: string;
      content: string;
      tags?: string[];
      images?: string[];
      links?: InspirationLink[];
      bookScope?: string;
      pinned?: boolean;
    }): InspirationItem => {
      const now = new Date().toISOString();
      const created: InspirationItem = {
        id: `insp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        title: (partial.title || '').trim(),
        content: partial.content,
        tags: (partial.tags ?? []).map((t) => t.trim()).filter(Boolean),
        images: partial.images ?? [],
        links: partial.links ?? [],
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
      mutate((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch, updatedAt: now } : item))
      );
    },
    [mutate]
  );

  const deleteInspiration = useCallback(
    (id: string) => {
      mutate((prev) => prev.filter((item) => item.id !== id));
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

  const uploadImage = useCallback(async (file: File): Promise<string | null> => {
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('读取图片失败'));
        reader.readAsDataURL(file);
      });
      return await inspirationClient.saveMedia(file.name || 'paste.png', dataBase64);
    } catch {
      return null;
    }
  }, []);

  const resolveMediaUrl = useCallback(
    (ref?: string) => inspirationClient.resolveMediaUrl(ref),
    []
  );

  const openExternalLink = useCallback(async (url: string) => {
    await inspirationClient.openExternal(url);
  }, []);

  const revealFolder = useCallback(async () => {
    await inspirationClient.revealFolder();
  }, []);

  return (
    <InspirationContext.Provider
      value={{
        items,
        storageDir,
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
        resolveMediaUrl,
        openExternalLink,
        revealFolder,
      }}
    >
      {children}
    </InspirationContext.Provider>
  );
};

export function useInspirations(): InspirationContextValue {
  const ctx = useContext(InspirationContext);
  if (!ctx) throw new Error('useInspirations must be used within InspirationProvider');
  return ctx;
}
