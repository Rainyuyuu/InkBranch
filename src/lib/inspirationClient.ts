import type { InspirationItem, InspirationPayload } from '../types/inspiration';
import { getHostInspirations } from './hostBridge';
import { loadVaultStorage, saveVaultStorage } from './storage';

const STORAGE_KEY = 'inkbranch_global_inspirations_v1';

function readLocalFallback(): InspirationItem[] {
  try {
    const raw = loadVaultStorage(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as InspirationItem[]) : [];
  } catch {
    return [];
  }
}

function writeLocalFallback(items: InspirationItem[]): void {
  saveVaultStorage(STORAGE_KEY, JSON.stringify(items));
}

export const inspirationClient = {
  async load(): Promise<InspirationPayload> {
    const hostInsp = getHostInspirations();
    if (hostInsp) {
      const res = await hostInsp.load();
      return {
        storageDir: res.storageDir,
        items: Array.isArray(res.items) ? (res.items as InspirationItem[]) : [],
      };
    }
    return { storageDir: null, items: readLocalFallback() };
  },

  async save(items: InspirationItem[]): Promise<string | null> {
    const hostInsp = getHostInspirations();
    if (hostInsp) {
      return hostInsp.save(items);
    }
    writeLocalFallback(items);
    return null;
  },

  async saveMedia(fileName: string, dataBase64: string): Promise<string> {
    const hostInsp = getHostInspirations();
    if (hostInsp) {
      return hostInsp.saveMedia(fileName, dataBase64);
    }
    return dataBase64;
  },

  resolveMediaUrl(ref?: string): string {
    if (!ref) return '';
    if (
      ref.startsWith('data:') ||
      ref.startsWith('http://') ||
      ref.startsWith('https://') ||
      ref.startsWith('blob:')
    ) {
      return ref;
    }
    const hostInsp = getHostInspirations();
    if (hostInsp) {
      return hostInsp.resolveMediaUrl(ref);
    }
    return ref;
  },

  async revealFolder(): Promise<void> {
    const hostInsp = getHostInspirations();
    if (hostInsp) {
      await hostInsp.revealFolder();
    }
  },

  async openExternal(url: string): Promise<void> {
    if (!/^https?:\/\//i.test(url)) return;
    const hostInsp = getHostInspirations();
    if (hostInsp) {
      await hostInsp.openExternal(url);
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  },
};
