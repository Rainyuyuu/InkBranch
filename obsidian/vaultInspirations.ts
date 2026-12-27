import type { InspirationItem, InspirationPayload } from '../src/types/inspiration';
import {
  joinVaultPath,
  normalizeVaultPath,
  type VaultAdapterLike,
} from './vaultMiniGit';

function base64ToArrayBuffer(dataBase64: string): ArrayBuffer {
  const pure = dataBase64.includes(',') ? dataBase64.split(',').pop() || '' : dataBase64;
  const binary = atob(pure);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * 跨端 Obsidian Vault 全局灵感库存储（纯 JS，桌面与手机端通用，自动随坚果云同步）
 */
export class VaultInspirations {
  private readonly adapter: VaultAdapterLike;
  private rootFolder: string;

  constructor(adapter: VaultAdapterLike, rootFolder = 'InkBranch') {
    this.adapter = adapter;
    this.rootFolder = normalizeVaultPath(rootFolder) || 'InkBranch';
  }

  setRootFolder(folder: string): void {
    this.rootFolder = normalizeVaultPath(folder) || 'InkBranch';
  }

  getStorageDir(): string {
    return joinVaultPath(this.rootFolder, 'inspirations');
  }

  private async ensureDir(dirPath: string): Promise<void> {
    const norm = normalizeVaultPath(dirPath);
    if (!norm) return;
    const parts = norm.split('/');
    let acc = '';
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part;
      if (!(await this.adapter.exists(acc))) {
        await this.adapter.mkdir(acc);
      }
    }
  }

  async load(): Promise<InspirationPayload> {
    const dir = this.getStorageDir();
    const filePath = joinVaultPath(dir, 'inspirations.json');
    if (!(await this.adapter.exists(filePath))) {
      return { storageDir: dir, items: [] };
    }
    try {
      const raw = await this.adapter.read(filePath);
      const parsed = JSON.parse(raw) as { items?: InspirationItem[] } | InspirationItem[];
      const items = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.items)
          ? parsed.items
          : [];
      return { storageDir: dir, items };
    } catch {
      return { storageDir: dir, items: [] };
    }
  }

  async save(items: InspirationItem[]): Promise<string> {
    const dir = this.getStorageDir();
    await this.ensureDir(dir);
    const filePath = joinVaultPath(dir, 'inspirations.json');
    await this.adapter.write(
      filePath,
      JSON.stringify({ schemaVersion: 1, updatedAt: new Date().toISOString(), items }, null, 2)
    );
    return dir;
  }

  async saveMedia(fileName: string, dataBase64: string): Promise<string> {
    const mediaDir = joinVaultPath(this.getStorageDir(), 'media');
    await this.ensureDir(mediaDir);

    const dotIdx = fileName.lastIndexOf('.');
    const ext = dotIdx >= 0 ? fileName.slice(dotIdx).toLowerCase() : '.png';
    const rawBase = dotIdx >= 0 ? fileName.slice(0, dotIdx) : fileName;
    const base =
      rawBase
        .replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, '_')
        .slice(0, 40) || 'clip';
    const uniqueName = `${Date.now().toString(36)}-${base}${ext}`;
    const fullPath = joinVaultPath(mediaDir, uniqueName);
    await this.adapter.writeBinary(fullPath, base64ToArrayBuffer(dataBase64));
    return `media/${uniqueName}`;
  }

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
    const cleanRel = normalizeVaultPath(ref.replace(/^media[\\/]/i, ''));
    const fullPath = joinVaultPath(this.getStorageDir(), 'media', cleanRel);
    return this.adapter.getResourcePath(fullPath);
  }
}
