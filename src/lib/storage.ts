import { getObsidianHost } from './hostBridge';

const memoryStorage = new Map<string, string>();

/**
 * 优先使用 Obsidian 官方 `app.loadLocalStorage`（按 Vault 独立存储）；
 * 在非 Obsidian 静态网页预览环境下安全退回到内存存储。
 */
export function loadVaultStorage(key: string): string | null {
  try {
    const obs = getObsidianHost();
    if (obs) {
      return obs.loadLocalStorage(key);
    }
    return memoryStorage.get(key) ?? null;
  } catch {
    return null;
  }
}

export function saveVaultStorage(key: string, value: string): void {
  try {
    const obs = getObsidianHost();
    if (obs) {
      obs.saveLocalStorage(key, value);
      return;
    }
    memoryStorage.set(key, value);
  } catch {
    // ignore storage errors
  }
}

export function removeVaultStorage(key: string): void {
  try {
    const obs = getObsidianHost();
    if (obs) {
      obs.saveLocalStorage(key, null);
      return;
    }
    memoryStorage.delete(key);
  } catch {
    // ignore storage errors
  }
}
