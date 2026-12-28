import type {
  InspirationItem,
  InspirationKind,
  InspirationPayload,
  OrphanMediaEntry,
} from '../types/inspiration';
import {
  joinVaultPath,
  normalizeVaultPath,
  type VaultAdapterLike,
} from './vaultMiniGit';

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i;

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
 * 跨端 Obsidian Vault 全局灵感与素材库存储（纯 JS，桌面与手机端通用，自动随坚果云同步）
 * - 灵感碎片截图保存在 `<rootFolder>/inspirations/media/`（相对引用 `media/...`）
 * - 参考素材图片保存在专用文件夹 `<materialsFolder>/`（默认 `InkBranch/materials`，引用 `vault:...`）
 */
export class VaultInspirations {
  private readonly adapter: VaultAdapterLike;
  private rootFolder: string;
  private materialsFolder: string;

  constructor(
    adapter: VaultAdapterLike,
    rootFolder = 'InkBranch',
    materialsFolder?: string
  ) {
    this.adapter = adapter;
    this.rootFolder = normalizeVaultPath(rootFolder) || 'InkBranch';
    this.materialsFolder =
      normalizeVaultPath(materialsFolder || '') || joinVaultPath(this.rootFolder, 'materials');
  }

  setRootFolder(folder: string): void {
    const prevDefault = joinVaultPath(this.rootFolder, 'materials');
    this.rootFolder = normalizeVaultPath(folder) || 'InkBranch';
    if (!this.materialsFolder || this.materialsFolder === prevDefault) {
      this.materialsFolder = joinVaultPath(this.rootFolder, 'materials');
    }
  }

  setMaterialsFolder(folder: string): void {
    this.materialsFolder =
      normalizeVaultPath(folder) || joinVaultPath(this.rootFolder, 'materials');
  }

  getStorageDir(): string {
    return joinVaultPath(this.rootFolder, 'inspirations');
  }

  getMaterialsDir(): string {
    return this.materialsFolder || joinVaultPath(this.rootFolder, 'materials');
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
    const materialsDir = this.getMaterialsDir();
    const filePath = joinVaultPath(dir, 'inspirations.json');
    if (!(await this.adapter.exists(filePath))) {
      return { storageDir: dir, materialsDir, items: [] };
    }
    try {
      const raw = await this.adapter.read(filePath);
      const parsed = JSON.parse(raw) as { items?: InspirationItem[] } | InspirationItem[];
      const items = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.items)
          ? parsed.items
          : [];
      return { storageDir: dir, materialsDir, items };
    } catch {
      return { storageDir: dir, materialsDir, items: [] };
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

  async saveMedia(
    fileName: string,
    dataBase64: string,
    kind: InspirationKind = 'inspiration'
  ): Promise<string> {
    const dotIdx = fileName.lastIndexOf('.');
    const ext = dotIdx >= 0 ? fileName.slice(dotIdx).toLowerCase() : '.png';
    const rawBase = dotIdx >= 0 ? fileName.slice(0, dotIdx) : fileName;
    const base =
      rawBase
        .replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, '_')
        .slice(0, 40) || 'clip';
    const uniqueName = `${Date.now().toString(36)}-${base}${ext}`;

    if (kind === 'material') {
      const matDir = this.getMaterialsDir();
      await this.ensureDir(matDir);
      const fullPath = joinVaultPath(matDir, uniqueName);
      await this.adapter.writeBinary(fullPath, base64ToArrayBuffer(dataBase64));
      return `vault:${fullPath}`;
    }

    const mediaDir = joinVaultPath(this.getStorageDir(), 'media');
    await this.ensureDir(mediaDir);
    const fullPath = joinVaultPath(mediaDir, uniqueName);
    await this.adapter.writeBinary(fullPath, base64ToArrayBuffer(dataBase64));
    return `media/${uniqueName}`;
  }

  resolveRefToVaultPath(ref?: string): string | null {
    if (!ref) return null;
    const trimmed = ref.trim();
    if (
      !trimmed ||
      trimmed.startsWith('data:') ||
      trimmed.startsWith('http://') ||
      trimmed.startsWith('https://') ||
      trimmed.startsWith('blob:')
    ) {
      return null;
    }
    if (trimmed.startsWith('vault:')) {
      const rel = normalizeVaultPath(trimmed.slice('vault:'.length));
      return rel || null;
    }
    const cleanRel = normalizeVaultPath(trimmed.replace(/^media[\\/]/i, ''));
    if (!cleanRel) return null;
    return joinVaultPath(this.getStorageDir(), 'media', cleanRel);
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
    const fullPath = this.resolveRefToVaultPath(ref);
    if (!fullPath) return ref;
    return this.adapter.getResourcePath(fullPath);
  }

  private getManagedFolderKind(vaultPath: string): 'materials' | 'inspirations' | null {
    const norm = normalizeVaultPath(vaultPath);
    const matDir = this.getMaterialsDir();
    const inspMediaDir = joinVaultPath(this.getStorageDir(), 'media');
    if (matDir && norm.startsWith(`${matDir}/`)) return 'materials';
    if (inspMediaDir && norm.startsWith(`${inspMediaDir}/`)) return 'inspirations';
    return null;
  }

  private buildReferencedVaultPaths(
    items: InspirationItem[],
    extraRefs: string[] = []
  ): Set<string> {
    const referenced = new Set<string>();
    for (const item of items) {
      for (const img of item.images ?? []) {
        const vp = this.resolveRefToVaultPath(img);
        if (vp) referenced.add(vp);
      }
    }
    for (const ref of extraRefs) {
      const vp = this.resolveRefToVaultPath(ref);
      if (vp) referenced.add(vp);
    }
    return referenced;
  }

  /**
   * 删除或编辑条目移除图片后，仅清理已不再被任何灵感素材和任何作品引用的受管本地图片。
   */
  async cleanupUnusedRefs(
    candidateRefs: string[],
    currentItems: InspirationItem[],
    extraRefs: string[] = []
  ): Promise<string[]> {
    if (candidateRefs.length === 0) return [];
    const referenced = this.buildReferencedVaultPaths(currentItems, extraRefs);
    const deleted: string[] = [];
    const seen = new Set<string>();

    for (const ref of candidateRefs) {
      const vp = this.resolveRefToVaultPath(ref);
      if (!vp || seen.has(vp)) continue;
      seen.add(vp);
      if (referenced.has(vp)) continue;
      if (!this.getManagedFolderKind(vp)) continue;
      if (!IMAGE_EXT_RE.test(vp)) continue;
      if (await this.adapter.exists(vp)) {
        await this.adapter.remove(vp);
        deleted.push(vp);
      }
    }
    return deleted;
  }

  /**
   * 扫描专用素材文件夹与灵感媒体文件夹中未被引用的孤儿图片文件（仅扫描图片，绝不触碰笔记等其他文件）。
   */
  async scanOrphanMedia(
    currentItems: InspirationItem[],
    extraRefs: string[] = []
  ): Promise<OrphanMediaEntry[]> {
    const referenced = this.buildReferencedVaultPaths(currentItems, extraRefs);
    const dirs: { path: string; folder: 'materials' | 'inspirations' }[] = [
      { path: this.getMaterialsDir(), folder: 'materials' },
      { path: joinVaultPath(this.getStorageDir(), 'media'), folder: 'inspirations' },
    ];
    const visitedDirs = new Set<string>();
    const orphans: OrphanMediaEntry[] = [];

    for (const entry of dirs) {
      const normDir = normalizeVaultPath(entry.path);
      if (!normDir || visitedDirs.has(normDir)) continue;
      visitedDirs.add(normDir);
      if (!(await this.adapter.exists(normDir))) continue;
      try {
        const listed = await this.adapter.list(normDir);
        for (const f of listed.files) {
          const normFile = normalizeVaultPath(f);
          if (!IMAGE_EXT_RE.test(normFile)) continue;
          if (!referenced.has(normFile)) {
            orphans.push({
              path: normFile,
              name: normFile.split('/').pop() || normFile,
              folder: entry.folder,
            });
          }
        }
      } catch {
        // Ignore unreadable folder
      }
    }

    return orphans.sort((a, b) => a.path.localeCompare(b.path, 'zh-CN'));
  }

  /**
   * 安全删除用户确认的孤儿图片路径列表（删除前再次核验引用与受管目录边界）。
   */
  async removeOrphanMedia(
    paths: string[],
    currentItems: InspirationItem[],
    extraRefs: string[] = []
  ): Promise<string[]> {
    if (paths.length === 0) return [];
    const referenced = this.buildReferencedVaultPaths(currentItems, extraRefs);
    const deleted: string[] = [];
    const seen = new Set<string>();

    for (const rawPath of paths) {
      const vp = normalizeVaultPath(rawPath);
      if (!vp || seen.has(vp)) continue;
      seen.add(vp);
      if (referenced.has(vp)) continue;
      if (!this.getManagedFolderKind(vp)) continue;
      if (!IMAGE_EXT_RE.test(vp)) continue;
      if (await this.adapter.exists(vp)) {
        await this.adapter.remove(vp);
        deleted.push(vp);
      }
    }
    return deleted;
  }
}
