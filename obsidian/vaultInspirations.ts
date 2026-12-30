import type {
  InspirationItem,
  InspirationKind,
  InspirationPayload,
  OrphanMediaEntry,
} from '../src/types/inspiration';
import type { InspirationTrashRecord } from '../src/types/trash';
import { VaultTrashStore } from '../src/lib/vaultTrash';
import {
  computeContentFingerprint,
  formatBackupStamp,
  joinVaultPath,
  normalizeVaultPath,
  type VaultAdapterLike,
} from './vaultMiniGit';

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i;
const INSPIRATIONS_FILE = 'inspirations.json';
const INSPIRATIONS_BACKUP_FILE = 'inspirations.bak.json';
const BACKUP_INTERVAL_MS = 30_000;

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
  private readonly trashStore: VaultTrashStore;
  private rootFolder: string;
  private materialsFolder: string;
  private lastBackupAt = 0;
  private readonly locks = new Map<string, Promise<unknown>>();
  private readonly knownFingerprintByDir = new Map<string, string>();

  constructor(
    adapter: VaultAdapterLike,
    rootFolder = 'InkBranch',
    materialsFolder?: string
  ) {
    this.adapter = adapter;
    this.trashStore = new VaultTrashStore(adapter);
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

  private withDirLock<T>(dirKey: string, task: () => Promise<T>): Promise<T> {
    const key = normalizeVaultPath(dirKey).toLowerCase();
    const prev = this.locks.get(key) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(task);
    const tail = next
      .then(
        () => undefined,
        () => undefined
      )
      .finally(() => {
        if (this.locks.get(key) === tail) {
          this.locks.delete(key);
        }
      });
    this.locks.set(key, tail);
    return next;
  }

  private async buildUniqueExternalBackupPath(dir: string): Promise<string> {
    const normDir = normalizeVaultPath(dir);
    const stamp = formatBackupStamp();
    let candidate = joinVaultPath(normDir, `inspirations.external-backup-${stamp}.json`);
    let seq = 2;
    while (await this.adapter.exists(candidate)) {
      candidate = joinVaultPath(normDir, `inspirations.external-backup-${stamp}-${seq}.json`);
      seq += 1;
    }
    return candidate;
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

  private parseItemsJson(raw: string): InspirationItem[] {
    const parsed = JSON.parse(raw) as { items?: InspirationItem[] } | InspirationItem[];
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.items)) {
      return parsed.items;
    }
    throw new Error('灵感库文件结构无效');
  }

  load(): Promise<InspirationPayload> {
    const dir = this.getStorageDir();
    return this.withDirLock(dir, async () => {
      const dirKey = normalizeVaultPath(dir).toLowerCase();
      const materialsDir = this.getMaterialsDir();
      const filePath = joinVaultPath(dir, INSPIRATIONS_FILE);
      const backupPath = joinVaultPath(dir, INSPIRATIONS_BACKUP_FILE);

      if (await this.adapter.exists(filePath)) {
        let raw = '';
        try {
          raw = await this.adapter.read(filePath);
          const items = this.parseItemsJson(raw);
          this.knownFingerprintByDir.set(dirKey, computeContentFingerprint(raw));
          return { storageDir: dir, materialsDir, items };
        } catch (primaryErr) {
          if (raw.trim()) {
            try {
              await this.adapter.write(
                joinVaultPath(dir, `inspirations.corrupt-${Date.now()}.json`),
                raw
              );
            } catch {
              // best-effort backup of corrupt file
            }
          }
          if (await this.adapter.exists(backupPath)) {
            try {
              const bakRaw = await this.adapter.read(backupPath);
              const items = this.parseItemsJson(bakRaw);
              await this.adapter.write(filePath, bakRaw);
              this.knownFingerprintByDir.set(dirKey, computeContentFingerprint(bakRaw));
              return { storageDir: dir, materialsDir, items };
            } catch {
              // fall through to throw
            }
          }
          throw new Error(
            `灵感库文件读取或解析失败，已阻止空数据覆盖：${
              primaryErr instanceof Error ? primaryErr.message : String(primaryErr)
            }`
          );
        }
      }

      if (await this.adapter.exists(backupPath)) {
        try {
          const bakRaw = await this.adapter.read(backupPath);
          const items = this.parseItemsJson(bakRaw);
          await this.ensureDir(dir);
          await this.adapter.write(filePath, bakRaw);
          this.knownFingerprintByDir.set(dirKey, computeContentFingerprint(bakRaw));
          return { storageDir: dir, materialsDir, items };
        } catch {
          // ignore invalid orphan backup
        }
      }

      this.knownFingerprintByDir.delete(dirKey);
      return { storageDir: dir, materialsDir, items: [] };
    });
  }

  save(items: InspirationItem[]): Promise<string> {
    const dir = this.getStorageDir();
    return this.withDirLock(dir, async () => {
      const dirKey = normalizeVaultPath(dir).toLowerCase();
      await this.ensureDir(dir);
      const filePath = joinVaultPath(dir, INSPIRATIONS_FILE);
      const backupPath = joinVaultPath(dir, INSPIRATIONS_BACKUP_FILE);
      const nextRaw = JSON.stringify(
        { schemaVersion: 1, updatedAt: new Date().toISOString(), items },
        null,
        2
      );

      if (await this.adapter.exists(filePath)) {
        let prevRaw = '';
        try {
          prevRaw = await this.adapter.read(filePath);
        } catch {
          prevRaw = '';
        }

        if (prevRaw) {
          const knownFp = this.knownFingerprintByDir.get(dirKey);
          const diskFp = computeContentFingerprint(prevRaw);
          if (knownFp !== undefined && diskFp !== knownFp && prevRaw !== nextRaw) {
            try {
              const extBackupPath = await this.buildUniqueExternalBackupPath(dir);
              await this.adapter.write(extBackupPath, prevRaw);
            } catch {
              // Best-effort preservation of externally modified inspirations.json
            }
          }

          try {
            const prevItems = this.parseItemsJson(prevRaw);
            const now = Date.now();
            const shouldBackup =
              prevItems.length > 0 &&
              (items.length < prevItems.length ||
                now - this.lastBackupAt >= BACKUP_INTERVAL_MS ||
                !(await this.adapter.exists(backupPath)));
            if (shouldBackup && prevRaw !== nextRaw) {
              await this.adapter.write(backupPath, prevRaw);
              this.lastBackupAt = now;
            }
          } catch {
            // Never overwrite valid backup with corrupt primary file
          }
        }
      }

      await this.adapter.write(filePath, nextRaw);
      this.knownFingerprintByDir.set(dirKey, computeContentFingerprint(nextRaw));
      return dir;
    });
  }

  loadTrash(): Promise<InspirationTrashRecord[]> {
    const dir = this.getStorageDir();
    return this.withDirLock(`${dir}::trash`, () =>
      this.trashStore.loadRecords<InspirationTrashRecord>(dir)
    );
  }

  saveTrash(records: InspirationTrashRecord[]): Promise<void> {
    const dir = this.getStorageDir();
    return this.withDirLock(`${dir}::trash`, () =>
      this.trashStore.saveRecords<InspirationTrashRecord>(dir, records)
    );
  }

  private async collectTrashMediaRefs(): Promise<string[]> {
    return this.trashStore.collectMediaRefs(this.getStorageDir());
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
   * 删除或编辑条目移除图片后，仅清理已不再被任何灵感素材、灵感废稿和任何作品引用的受管本地图片。
   */
  async cleanupUnusedRefs(
    candidateRefs: string[],
    currentItems: InspirationItem[],
    extraRefs: string[] = []
  ): Promise<string[]> {
    if (candidateRefs.length === 0) return [];
    const trashRefs = await this.collectTrashMediaRefs();
    const referenced = this.buildReferencedVaultPaths(currentItems, [
      ...extraRefs,
      ...trashRefs,
    ]);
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
    const trashRefs = await this.collectTrashMediaRefs();
    const referenced = this.buildReferencedVaultPaths(currentItems, [
      ...extraRefs,
      ...trashRefs,
    ]);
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
    const trashRefs = await this.collectTrashMediaRefs();
    const referenced = this.buildReferencedVaultPaths(currentItems, [
      ...extraRefs,
      ...trashRefs,
    ]);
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
