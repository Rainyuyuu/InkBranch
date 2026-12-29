import { loadVaultStorage, saveVaultStorage } from './storage';
import { normalizeVaultPath, type VaultAdapterLike } from './vaultMiniGit';

interface PersistedMemoryVault {
  v: 1;
  files: Record<string, string>;
  dirs: string[];
  binaries?: Record<string, string>;
}

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  bmp: 'image/bmp',
};

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function guessMimeType(path: string): string {
  const dotIdx = path.lastIndexOf('.');
  if (dotIdx < 0) return 'application/octet-stream';
  const ext = path.slice(dotIdx + 1).toLowerCase();
  return MIME_BY_EXT[ext] ?? 'application/octet-stream';
}

/**
 * 纯内存异步 VaultAdapterLike 实现（可选通过 Vault 存储持久化），
 * 供浏览器演示模式（fallbackGit）及跨端单元测试复用同一套 VaultMiniGit 引擎。
 */
export class MemoryVaultAdapter implements VaultAdapterLike {
  private readonly files = new Map<string, string>();
  private readonly binaries = new Map<string, Uint8Array>();
  private readonly dirs = new Set<string>();
  private readonly storageKey?: string;

  constructor(storageKey?: string) {
    this.storageKey = storageKey;
    if (storageKey) {
      this.hydrate(storageKey);
    }
  }

  private hydrate(key: string): void {
    try {
      const raw = loadVaultStorage(key);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<PersistedMemoryVault>;
      if (!parsed || typeof parsed !== 'object' || parsed.v !== 1 || !parsed.files) {
        return;
      }
      if (Array.isArray(parsed.dirs)) {
        for (const d of parsed.dirs) {
          if (typeof d === 'string') {
            const norm = normalizeVaultPath(d);
            if (norm) this.ensureAncestors(norm, true);
          }
        }
      }
      for (const [k, v] of Object.entries(parsed.files)) {
        if (typeof v === 'string') {
          const norm = normalizeVaultPath(k);
          if (norm) {
            this.ensureAncestors(norm, false);
            this.files.set(norm, v);
          }
        }
      }
      if (parsed.binaries && typeof parsed.binaries === 'object') {
        for (const [k, b64] of Object.entries(parsed.binaries)) {
          if (typeof b64 === 'string') {
            const norm = normalizeVaultPath(k);
            if (norm) {
              this.ensureAncestors(norm, false);
              this.binaries.set(norm, base64ToUint8Array(b64));
            }
          }
        }
      }
    } catch {
      // Ignore corrupt or legacy storage format; caller will re-seed cleanly.
    }
  }

  private persist(): void {
    if (!this.storageKey) return;
    const filesObj: Record<string, string> = {};
    for (const [k, v] of this.files.entries()) {
      filesObj[k] = v;
    }
    const binariesObj: Record<string, string> = {};
    for (const [k, bytes] of this.binaries.entries()) {
      binariesObj[k] = uint8ArrayToBase64(bytes);
    }
    const payload: PersistedMemoryVault = {
      v: 1,
      files: filesObj,
      dirs: Array.from(this.dirs),
      ...(Object.keys(binariesObj).length > 0 ? { binaries: binariesObj } : {}),
    };
    try {
      saveVaultStorage(this.storageKey, JSON.stringify(payload));
    } catch {
      // If binary blobs exceed storage quota, fall back to persisting text files only.
      try {
        const textOnly: PersistedMemoryVault = {
          v: 1,
          files: filesObj,
          dirs: Array.from(this.dirs),
        };
        saveVaultStorage(this.storageKey, JSON.stringify(textOnly));
      } catch {
        // Storage unavailable or full; keep operating in memory.
      }
    }
  }

  private ensureAncestors(normPath: string, includeSelf: boolean): void {
    const parts = normPath.split('/').filter(Boolean);
    const limit = includeSelf ? parts.length : parts.length - 1;
    let acc = '';
    for (let i = 0; i < limit; i++) {
      acc = acc ? `${acc}/${parts[i]}` : parts[i];
      this.dirs.add(acc);
    }
  }

  clear(): void {
    this.files.clear();
    this.binaries.clear();
    this.dirs.clear();
    this.persist();
  }

  async exists(normalizedPath: string): Promise<boolean> {
    const norm = normalizeVaultPath(normalizedPath);
    if (!norm) return true;
    return this.files.has(norm) || this.binaries.has(norm) || this.dirs.has(norm);
  }

  async read(normalizedPath: string): Promise<string> {
    const norm = normalizeVaultPath(normalizedPath);
    const content = this.files.get(norm);
    if (content === undefined) {
      throw new Error(`ENOENT: ${norm}`);
    }
    return content;
  }

  async write(normalizedPath: string, data: string): Promise<void> {
    const norm = normalizeVaultPath(normalizedPath);
    if (!norm) throw new Error('Cannot write to empty path');
    this.ensureAncestors(norm, false);
    this.binaries.delete(norm);
    this.files.set(norm, data);
    this.persist();
  }

  async writeBinary(normalizedPath: string, data: ArrayBuffer): Promise<void> {
    const norm = normalizeVaultPath(normalizedPath);
    if (!norm) throw new Error('Cannot write binary to empty path');
    this.ensureAncestors(norm, false);
    this.files.delete(norm);
    this.binaries.set(norm, new Uint8Array(data.slice(0)));
    this.persist();
  }

  async mkdir(normalizedPath: string): Promise<void> {
    const norm = normalizeVaultPath(normalizedPath);
    if (!norm) return;
    this.ensureAncestors(norm, true);
    this.persist();
  }

  async list(normalizedPath: string): Promise<{ files: string[]; folders: string[] }> {
    const norm = normalizeVaultPath(normalizedPath);
    const prefix = norm ? `${norm}/` : '';
    const files = new Set<string>();
    const folders = new Set<string>();

    const collectFile = (fullPath: string) => {
      if (prefix && !fullPath.startsWith(prefix)) return;
      const rel = prefix ? fullPath.slice(prefix.length) : fullPath;
      if (!rel) return;
      const slashIdx = rel.indexOf('/');
      if (slashIdx === -1) {
        files.add(fullPath);
      } else {
        folders.add(`${prefix}${rel.slice(0, slashIdx)}`);
      }
    };

    for (const p of this.files.keys()) collectFile(p);
    for (const p of this.binaries.keys()) collectFile(p);

    for (const d of this.dirs) {
      if (prefix && !d.startsWith(prefix)) continue;
      const rel = prefix ? d.slice(prefix.length) : d;
      if (!rel) continue;
      const slashIdx = rel.indexOf('/');
      if (slashIdx === -1) {
        folders.add(d);
      } else {
        folders.add(`${prefix}${rel.slice(0, slashIdx)}`);
      }
    }

    return {
      files: Array.from(files).sort(),
      folders: Array.from(folders).sort(),
    };
  }

  async remove(normalizedPath: string): Promise<void> {
    const norm = normalizeVaultPath(normalizedPath);
    if (!norm) return;
    const prefix = `${norm}/`;

    this.files.delete(norm);
    this.binaries.delete(norm);
    this.dirs.delete(norm);

    for (const key of Array.from(this.files.keys())) {
      if (key.startsWith(prefix)) this.files.delete(key);
    }
    for (const key of Array.from(this.binaries.keys())) {
      if (key.startsWith(prefix)) this.binaries.delete(key);
    }
    for (const d of Array.from(this.dirs)) {
      if (d.startsWith(prefix)) this.dirs.delete(d);
    }
    this.persist();
  }

  async rename(normalizedPath: string, normalizedNewPath: string): Promise<void> {
    const oldNorm = normalizeVaultPath(normalizedPath);
    const newNorm = normalizeVaultPath(normalizedNewPath);
    if (!oldNorm || !newNorm || oldNorm === newNorm) return;

    const oldPrefix = `${oldNorm}/`;

    if (this.files.has(oldNorm)) {
      const content = this.files.get(oldNorm)!;
      this.files.delete(oldNorm);
      this.ensureAncestors(newNorm, false);
      this.files.set(newNorm, content);
      this.persist();
      return;
    }

    if (this.binaries.has(oldNorm)) {
      const bytes = this.binaries.get(oldNorm)!;
      this.binaries.delete(oldNorm);
      this.ensureAncestors(newNorm, false);
      this.binaries.set(newNorm, bytes);
      this.persist();
      return;
    }

    if (this.dirs.has(oldNorm)) {
      this.dirs.delete(oldNorm);
      this.ensureAncestors(newNorm, true);
    }

    for (const [k, v] of Array.from(this.files.entries())) {
      if (k.startsWith(oldPrefix)) {
        this.files.delete(k);
        const mapped = `${newNorm}/${k.slice(oldPrefix.length)}`;
        this.ensureAncestors(mapped, false);
        this.files.set(mapped, v);
      }
    }

    for (const [k, v] of Array.from(this.binaries.entries())) {
      if (k.startsWith(oldPrefix)) {
        this.binaries.delete(k);
        const mapped = `${newNorm}/${k.slice(oldPrefix.length)}`;
        this.ensureAncestors(mapped, false);
        this.binaries.set(mapped, v);
      }
    }

    for (const d of Array.from(this.dirs)) {
      if (d.startsWith(oldPrefix)) {
        this.dirs.delete(d);
        this.ensureAncestors(`${newNorm}/${d.slice(oldPrefix.length)}`, true);
      }
    }

    this.persist();
  }

  getResourcePath(normalizedPath: string): string {
    const norm = normalizeVaultPath(normalizedPath);
    const bytes = this.binaries.get(norm);
    if (bytes) {
      return `data:${guessMimeType(norm)};base64,${uint8ArrayToBase64(bytes)}`;
    }
    return `memory://${norm}`;
  }
}
