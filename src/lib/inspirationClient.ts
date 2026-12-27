import type { InspirationItem, InspirationPayload } from '../types/inspiration';
import { getHostInspirations } from './hostBridge';

const STORAGE_KEY = 'inkbranch_global_inspirations_v1';

let desktopBackend: boolean | null = null;

function getApiToken(): string {
  return (window as unknown as { __INKBRANCH_TOKEN__?: string }).__INKBRANCH_TOKEN__ || '';
}

function buildHeaders(includeJson = true): Record<string, string> {
  const headers: Record<string, string> = {};
  if (includeJson) headers['Content-Type'] = 'application/json';
  const token = getApiToken();
  if (token) headers['X-InkBranch-Token'] = token;
  return headers;
}

async function isDesktopServer(): Promise<boolean> {
  if (desktopBackend !== null) return desktopBackend;
  try {
    const res = await fetch('/api/health', {
      cache: 'no-store',
      headers: buildHeaders(false),
    });
    if (res.ok) {
      const json = (await res.json()) as { ok?: boolean };
      if (json.ok) {
        desktopBackend = true;
        return true;
      }
    }
  } catch {
    // browser fallback
  }
  desktopBackend = false;
  return false;
}

async function postJson<T>(endpoint: string, body: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error((json as { error?: string }).error || `请求失败 (${res.status})`);
  }
  return json as T;
}

function readLocalFallback(): InspirationItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as InspirationItem[]) : [];
  } catch {
    return [];
  }
}

function writeLocalFallback(items: InspirationItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore quota errors
  }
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
    if (await isDesktopServer()) {
      const res = await postJson<{ storageDir: string; items: InspirationItem[] }>(
        '/api/inspirations/load'
      );
      return { storageDir: res.storageDir, items: Array.isArray(res.items) ? res.items : [] };
    }
    return { storageDir: null, items: readLocalFallback() };
  },

  async save(items: InspirationItem[]): Promise<string | null> {
    const hostInsp = getHostInspirations();
    if (hostInsp) {
      return hostInsp.save(items);
    }
    if (await isDesktopServer()) {
      const res = await postJson<{ ok: boolean; storageDir: string }>('/api/inspirations/save', {
        items,
      });
      return res.storageDir;
    }
    writeLocalFallback(items);
    return null;
  },

  async saveMedia(fileName: string, dataBase64: string): Promise<string> {
    const hostInsp = getHostInspirations();
    if (hostInsp) {
      return hostInsp.saveMedia(fileName, dataBase64);
    }
    if (await isDesktopServer()) {
      const res = await postJson<{ relativePath: string }>('/api/inspirations/saveMedia', {
        fileName,
        dataBase64,
      });
      return res.relativePath;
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
    const token = getApiToken();
    const tokenParam = token ? `&token=${encodeURIComponent(token)}` : '';
    return `/api/inspirations/media?file=${encodeURIComponent(ref)}${tokenParam}`;
  },

  async revealFolder(): Promise<void> {
    const hostInsp = getHostInspirations();
    if (hostInsp) {
      await hostInsp.revealFolder();
      return;
    }
    if (await isDesktopServer()) {
      await postJson('/api/inspirations/revealFolder');
    }
  },

  async openExternal(url: string): Promise<void> {
    if (!/^https?:\/\//i.test(url)) return;
    const hostInsp = getHostInspirations();
    if (hostInsp) {
      await hostInsp.openExternal(url);
      return;
    }
    if (await isDesktopServer()) {
      await postJson('/api/openExternal', { url });
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  },
};
