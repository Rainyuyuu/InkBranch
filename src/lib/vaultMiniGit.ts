import { generateOutlineMarkdown } from './markdownExport';
import { validateAndNormalizeNovelData } from './novelSchema';
import { semanticMergeNovelData } from './semanticMerge';
import { VaultTrashStore } from './vaultTrash';
import type {
  EvaluationMap,
  GitBranchInfo,
  GitCommit,
  MergeResult,
  NovelData,
  RepoSnapshot,
} from '../types/novel';
import type { ChapterExternalAssetRefs } from '../types/trash';

export interface VaultAdapterStat {
  mtime: number;
  ctime?: number;
  size?: number;
}

/**
 * 与 Obsidian `app.vault.adapter` 兼容的最小异步文件系统接口（纯 JS，桌面/手机全端兼容，也便于单测注入内存实现）
 */
export interface VaultAdapterLike {
  exists(normalizedPath: string): Promise<boolean>;
  read(normalizedPath: string): Promise<string>;
  write(normalizedPath: string, data: string): Promise<void>;
  writeBinary(normalizedPath: string, data: ArrayBuffer): Promise<void>;
  mkdir(normalizedPath: string): Promise<void>;
  list(normalizedPath: string): Promise<{ files: string[]; folders: string[] }>;
  remove(normalizedPath: string): Promise<void>;
  rename?(normalizedPath: string, normalizedNewPath: string): Promise<void>;
  stat?(normalizedPath: string): Promise<VaultAdapterStat | null>;
  getResourcePath(normalizedPath: string): string;
}

export const EXTERNAL_SYNC_CONFLICT_CODE = 'EXTERNAL_SYNC_CONFLICT' as const;

export interface ExternalSyncConflictDetails {
  code: typeof EXTERNAL_SYNC_CONFLICT_CODE;
  bookDir: string;
  backupPath: string;
  localData: NovelData;
  externalData: NovelData | null;
  externalRaw?: string;
  detectedAt: string;
}

export class ExternalSyncConflictError extends Error {
  readonly code = EXTERNAL_SYNC_CONFLICT_CODE;
  readonly bookDir: string;
  readonly backupPath: string;
  readonly localData: NovelData;
  readonly externalData: NovelData | null;
  readonly externalRaw?: string;
  readonly detectedAt: string;

  constructor(details: Omit<ExternalSyncConflictDetails, 'code'>) {
    super(
      `检测到外部同步修改了大纲文件（working.json），已阻止静默覆盖并将本地改动备份至 ${details.backupPath}`
    );
    this.name = 'ExternalSyncConflictError';
    this.bookDir = details.bookDir;
    this.backupPath = details.backupPath;
    this.localData = details.localData;
    this.externalData = details.externalData;
    this.externalRaw = details.externalRaw;
    this.detectedAt = details.detectedAt;
  }
}

export function isExternalSyncConflictError(err: unknown): err is ExternalSyncConflictError {
  return (
    err instanceof ExternalSyncConflictError ||
    (Boolean(err) &&
      typeof err === 'object' &&
      (err as { code?: unknown }).code === EXTERNAL_SYNC_CONFLICT_CODE)
  );
}

export interface SaveWorkingDataOptions {
  force?: boolean;
}

export interface SaveWorkingDataResult {
  isDirty: boolean;
  externalBackupPath?: string;
}

export type ExternalSyncResolveStrategy = 'load-external' | 'keep-local' | 'auto-merge';

export interface ExternalSyncResolveResult {
  ok: boolean;
  strategy: ExternalSyncResolveStrategy;
  snapshot: RepoSnapshot;
  externalBackupPath?: string;
  conflictLabels?: string[];
  message: string;
}

export interface ExternalSyncHostAPIExtension {
  saveWorkingData: (
    dirPath: string,
    data: NovelData,
    options?: SaveWorkingDataOptions
  ) => Promise<SaveWorkingDataResult>;
  resolveExternalSyncConflict?: (
    dirPath: string,
    strategy: ExternalSyncResolveStrategy,
    localData: NovelData
  ) => Promise<ExternalSyncResolveResult>;
}

interface StoredCommitMeta {
  hash: string;
  shortHash: string;
  parents: string[];
  message: string;
  date: string;
}

interface MiniGitMetaFile {
  schemaVersion: 1;
  bookTitle?: string;
  currentBranch: string;
  headHash: string;
  branches: Record<string, string>;
  commits: Record<string, StoredCommitMeta>;
  evaluations: EvaluationMap;
}

const META_FILE = 'meta.json';
const META_BACKUP_FILE = 'meta.bak.json';
const WORKING_FILE = 'working.json';
const WORKING_BACKUP_FILE = 'working.bak.json';
const OUTLINE_FILE = 'OUTLINE.md';
const COMMITS_DIR = 'commits';
const DRAFTS_DIR = 'drafts';
const ASSETS_DIR = 'assets';
const WORKING_BACKUP_INTERVAL_MS = 30_000;
const HEAD_FINGERPRINT_CACHE_MAX = 256;

function getCommitCacheLimit(): number {
  return typeof window !== 'undefined' && window.innerWidth < 768 ? 8 : 24;
}

export function computeContentFingerprint(raw: string): string {
  return `${raw.length}:${stableHashHex(raw)}`;
}

function computeNormalizedFingerprint(compactNormalizedJson: string): string {
  return computeContentFingerprint(compactNormalizedJson);
}

export function formatBackupStamp(date = new Date()): string {
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  return [
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`,
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`,
    pad(date.getMilliseconds(), 3),
  ].join('-');
}

export function normalizeVaultPath(p: string): string {
  return p
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/')
    .replace(/^\/+|\/+$/g, '');
}

export function joinVaultPath(...parts: string[]): string {
  return normalizeVaultPath(parts.filter(Boolean).join('/'));
}

export function baseNameVault(p: string): string {
  const norm = normalizeVaultPath(p);
  const idx = norm.lastIndexOf('/');
  return idx >= 0 ? norm.slice(idx + 1) : norm;
}

export function sanitizeFolderSegment(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .slice(0, 64);
  return cleaned || '未命名作品';
}

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export function assertValidMiniBranchName(branchName: string): string {
  const safe = branchName.trim().replace(/\s+/g, '-');
  if (!safe) throw new Error('分支名称不能为空');
  if (safe.startsWith('-')) throw new Error('分支名称不能以 "-" 开头');
  if (
    safe === 'HEAD' ||
    safe === '@' ||
    safe.startsWith('/') ||
    safe.endsWith('/') ||
    safe.endsWith('.') ||
    safe.endsWith('.lock') ||
    safe.includes('..') ||
    safe.includes('//') ||
    hasControlChar(safe) ||
    /[\s:\\?*[\]@{~^]/.test(safe)
  ) {
    throw new Error(`无效的分支名称：${safe}`);
  }
  return safe;
}

function stableHashHex(input: string): string {
  // 纯 JS 双路 FNV-1a + 混淆生成 16 位十六进制 hash（不依赖 Node crypto，移动端 WebView 100% 兼容）
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  h1 ^= h1 >>> 16;
  h2 ^= h2 >>> 13;
  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${p1}${p2}`;
}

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
 * 纯 JS 跨端轻量 Git 引擎（基于 Obsidian Vault 文件存储）：
 * - 每次提交写入不可变对象 commits/<hash>.json，坚果云 / Remotely Save 增量同步永不冲突
 * - 完整支持分支、任意历史分叉、DAG 拓扑排序、LCA 共同祖先三方语义合并、挑拣合并
 * - 零 Node.js / git.exe 依赖，桌面端与手机端 100% 通用
 */
export class VaultMiniGit {
  private readonly adapter: VaultAdapterLike;
  private rootFolder: string;
  private readonly commitCache = new Map<string, NovelData>();
  private readonly headFingerprintCache = new Map<string, string>();
  private readonly metaCache = new Map<string, { meta: MiniGitMetaFile; mtime?: number; size?: number }>();
  private readonly lastWorkingJson = new Map<string, string>();
  private readonly knownWorkingFingerprintMap = new Map<string, string>();
  private readonly knownWorkingMtimeMap = new Map<string, number>();
  private readonly knownWorkingSizeMap = new Map<string, number>();
  private readonly locks = new Map<string, Promise<unknown>>();
  private readonly lastWorkingBackupAt = new Map<string, number>();

  constructor(adapter: VaultAdapterLike, rootFolder = 'InkBranch') {
    this.adapter = adapter;
    this.rootFolder = normalizeVaultPath(rootFolder) || 'InkBranch';
  }

  getRootFolder(): string {
    return this.rootFolder;
  }

  setRootFolder(folder: string): void {
    this.rootFolder = normalizeVaultPath(folder) || 'InkBranch';
  }

  getDefaultDemoPath(): string {
    return joinVaultPath(this.rootFolder, '潮汐钟表匠');
  }

  private withBookLock<T>(bookDir: string, task: () => Promise<T>): Promise<T> {
    const key = normalizeVaultPath(bookDir).toLowerCase();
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

  private async safeStat(filePath: string): Promise<VaultAdapterStat | null> {
    if (typeof this.adapter.stat !== 'function') return null;
    try {
      const st = await this.adapter.stat(filePath);
      if (st && typeof st.mtime === 'number' && Number.isFinite(st.mtime)) {
        return st;
      }
      return null;
    } catch {
      return null;
    }
  }

  private async recordKnownWorking(bookDir: string, rawContent: string): Promise<void> {
    const normDir = normalizeVaultPath(bookDir);
    const bookKey = normDir.toLowerCase();
    const workingPath = joinVaultPath(normDir, WORKING_FILE);
    this.lastWorkingJson.set(bookKey, rawContent);
    this.knownWorkingFingerprintMap.set(bookKey, computeContentFingerprint(rawContent));
    const st = await this.safeStat(workingPath);
    if (st) {
      this.knownWorkingMtimeMap.set(bookKey, st.mtime);
      if (typeof st.size === 'number' && Number.isFinite(st.size)) {
        this.knownWorkingSizeMap.set(bookKey, st.size);
      } else {
        this.knownWorkingSizeMap.delete(bookKey);
      }
    } else {
      this.knownWorkingMtimeMap.delete(bookKey);
      this.knownWorkingSizeMap.delete(bookKey);
    }
  }

  private clearKnownWorking(bookDir: string): void {
    const bookKey = normalizeVaultPath(bookDir).toLowerCase();
    this.lastWorkingJson.delete(bookKey);
    this.knownWorkingFingerprintMap.delete(bookKey);
    this.knownWorkingMtimeMap.delete(bookKey);
    this.knownWorkingSizeMap.delete(bookKey);
    this.lastWorkingBackupAt.delete(bookKey);
  }

  private async buildUniqueBackupPath(bookDir: string, prefix: string): Promise<string> {
    const normDir = normalizeVaultPath(bookDir);
    const stamp = formatBackupStamp();
    let candidate = joinVaultPath(normDir, `${prefix}-${stamp}.json`);
    let seq = 2;
    while (await this.adapter.exists(candidate)) {
      candidate = joinVaultPath(normDir, `${prefix}-${stamp}-${seq}.json`);
      seq += 1;
    }
    return candidate;
  }

  private async detectExternalWorkingModification(
    bookDir: string
  ): Promise<{ modified: false } | { modified: true; diskRaw: string; externalData: NovelData | null }> {
    const normDir = normalizeVaultPath(bookDir);
    const bookKey = normDir.toLowerCase();
    const knownFp = this.knownWorkingFingerprintMap.get(bookKey);
    if (knownFp === undefined) {
      return { modified: false };
    }
    const workingPath = joinVaultPath(normDir, WORKING_FILE);
    if (!(await this.adapter.exists(workingPath))) {
      return { modified: false };
    }

    const currentStat = await this.safeStat(workingPath);
    const knownMtime = this.knownWorkingMtimeMap.get(bookKey);
    const knownSize = this.knownWorkingSizeMap.get(bookKey);
    if (
      currentStat &&
      knownMtime !== undefined &&
      currentStat.mtime === knownMtime &&
      (knownSize === undefined || currentStat.size === undefined || currentStat.size === knownSize)
    ) {
      return { modified: false };
    }

    let diskRaw = '';
    try {
      diskRaw = await this.adapter.read(workingPath);
    } catch {
      return { modified: false };
    }

    const diskFp = computeContentFingerprint(diskRaw);
    if (diskFp === knownFp) {
      if (currentStat) {
        this.knownWorkingMtimeMap.set(bookKey, currentStat.mtime);
        if (typeof currentStat.size === 'number' && Number.isFinite(currentStat.size)) {
          this.knownWorkingSizeMap.set(bookKey, currentStat.size);
        }
      }
      return { modified: false };
    }

    let externalData: NovelData | null = null;
    try {
      if (diskRaw.trim()) {
        externalData = validateAndNormalizeNovelData(JSON.parse(diskRaw));
      }
    } catch {
      externalData = null;
    }

    return { modified: true, diskRaw, externalData };
  }

  private async backupExternalWorkingIfPresent(
    bookDir: string,
    skipIfEqualsRaw?: string
  ): Promise<string | undefined> {
    const normDir = normalizeVaultPath(bookDir);
    const workingPath = joinVaultPath(normDir, WORKING_FILE);
    if (!(await this.adapter.exists(workingPath))) return undefined;
    try {
      const diskRaw = await this.adapter.read(workingPath);
      if (!diskRaw.trim()) return undefined;
      if (skipIfEqualsRaw !== undefined && diskRaw === skipIfEqualsRaw) return undefined;
      const backupPath = await this.buildUniqueBackupPath(normDir, 'working.external-backup');
      await this.adapter.write(backupPath, diskRaw);
      return backupPath;
    } catch {
      return undefined;
    }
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

  private commitFilePath(bookDir: string, hash: string): string {
    return joinVaultPath(bookDir, COMMITS_DIR, `${hash}.json`);
  }

  private branchDraftFilePath(bookDir: string, branchName: string): string {
    return joinVaultPath(bookDir, DRAFTS_DIR, `${stableHashHex(`branch:${branchName}`)}.json`);
  }

  private async writeBranchDraft(
    bookDir: string,
    branchName: string,
    data: NovelData
  ): Promise<void> {
    const normalized = validateAndNormalizeNovelData(data);
    await this.ensureDir(joinVaultPath(bookDir, DRAFTS_DIR));
    await this.adapter.write(
      this.branchDraftFilePath(bookDir, branchName),
      JSON.stringify(normalized)
    );
  }

  private async readBranchDraft(bookDir: string, branchName: string): Promise<NovelData | null> {
    const p = this.branchDraftFilePath(bookDir, branchName);
    if (!(await this.adapter.exists(p))) return null;
    try {
      const raw = await this.adapter.read(p);
      return validateAndNormalizeNovelData(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  private async removeBranchDraft(bookDir: string, branchName: string): Promise<void> {
    const p = this.branchDraftFilePath(bookDir, branchName);
    if (await this.adapter.exists(p)) {
      await this.adapter.remove(p);
    }
  }

  private async hasBranchDraft(bookDir: string, branchName: string): Promise<boolean> {
    return this.adapter.exists(this.branchDraftFilePath(bookDir, branchName));
  }

  private cacheKey(bookDir: string, hash: string): string {
    return `${normalizeVaultPath(bookDir).toLowerCase()}::${hash}`;
  }

  private setCommitCache(bookDir: string, hash: string, data: NovelData): void {
    const key = this.cacheKey(bookDir, hash);
    if (this.commitCache.has(key)) this.commitCache.delete(key);
    this.commitCache.set(key, data);
    const limit = getCommitCacheLimit();
    while (this.commitCache.size > limit) {
      const oldest = this.commitCache.keys().next().value;
      if (oldest !== undefined) this.commitCache.delete(oldest);
      else break;
    }
  }

  private setHeadFingerprint(bookDir: string, hash: string, fingerprint: string): void {
    if (!hash) return;
    const key = this.cacheKey(bookDir, hash);
    if (this.headFingerprintCache.has(key)) this.headFingerprintCache.delete(key);
    this.headFingerprintCache.set(key, fingerprint);
    while (this.headFingerprintCache.size > HEAD_FINGERPRINT_CACHE_MAX) {
      const oldest = this.headFingerprintCache.keys().next().value;
      if (oldest !== undefined) this.headFingerprintCache.delete(oldest);
      else break;
    }
  }

  private async getHeadFingerprint(
    bookDir: string,
    hash: string,
    normalizedHeadHint?: NovelData
  ): Promise<string> {
    const key = this.cacheKey(bookDir, hash);
    const cached = this.headFingerprintCache.get(key);
    if (cached !== undefined) return cached;
    const headData = normalizedHeadHint ?? (await this.readCommitData(bookDir, hash));
    const fp = computeNormalizedFingerprint(JSON.stringify(headData));
    this.setHeadFingerprint(bookDir, hash, fp);
    return fp;
  }

  private parseMetaRaw(raw: string, filePath: string): MiniGitMetaFile {
    const parsed = JSON.parse(raw) as Partial<MiniGitMetaFile>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.branches ||
      typeof parsed.branches !== 'object' ||
      !parsed.commits ||
      typeof parsed.commits !== 'object' ||
      Object.keys(parsed.branches).length === 0
    ) {
      throw new Error(`作品库元数据损坏：${filePath}`);
    }
    const branchNames = Object.keys(parsed.branches);
    const currentBranch =
      parsed.currentBranch && parsed.branches[parsed.currentBranch]
        ? parsed.currentBranch
        : branchNames.includes('main')
          ? 'main'
          : branchNames[0];
    const headHash =
      parsed.headHash && parsed.commits[parsed.headHash]
        ? parsed.headHash
        : parsed.branches[currentBranch] || '';
    const bookTitle =
      typeof parsed.bookTitle === 'string' && parsed.bookTitle.trim()
        ? parsed.bookTitle.trim()
        : undefined;
    return {
      schemaVersion: 1,
      ...(bookTitle ? { bookTitle } : {}),
      currentBranch,
      headHash,
      branches: parsed.branches,
      commits: parsed.commits,
      evaluations: parsed.evaluations ?? {},
    };
  }

  private async backupCorruptFile(
    bookDir: string,
    fileName: string,
    raw: string
  ): Promise<void> {
    if (!raw || !raw.trim()) return;
    try {
      const base = fileName.replace(/\.json$/i, '');
      const corruptPath = joinVaultPath(bookDir, `${base}.corrupt-${Date.now()}.json`);
      await this.adapter.write(corruptPath, raw);
    } catch {
      // Best-effort preservation of corrupt content
    }
  }

  private async hasAnyExistingBookData(bookDir: string): Promise<boolean> {
    const normDir = normalizeVaultPath(bookDir);
    for (const f of [META_FILE, META_BACKUP_FILE, WORKING_FILE, WORKING_BACKUP_FILE]) {
      if (await this.adapter.exists(joinVaultPath(normDir, f))) {
        return true;
      }
    }
    const commitsDir = joinVaultPath(normDir, COMMITS_DIR);
    if (await this.adapter.exists(commitsDir)) {
      try {
        const listed = await this.adapter.list(commitsDir);
        if (listed.files.some((file) => file.endsWith('.json'))) {
          return true;
        }
      } catch {
        // ignore
      }
    }
    return false;
  }

  private async tryReadValidNovelFile(filePath: string): Promise<NovelData | null> {
    if (!(await this.adapter.exists(filePath))) return null;
    try {
      const raw = await this.adapter.read(filePath);
      if (!raw.trim()) return null;
      return validateAndNormalizeNovelData(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  private async reconstructMetaFromDisk(bookDir: string): Promise<MiniGitMetaFile | null> {
    const normDir = normalizeVaultPath(bookDir);
    let recoveredData =
      (await this.tryReadValidNovelFile(joinVaultPath(normDir, WORKING_FILE))) ??
      (await this.tryReadValidNovelFile(joinVaultPath(normDir, WORKING_BACKUP_FILE)));

    if (!recoveredData) {
      const commitsDir = joinVaultPath(normDir, COMMITS_DIR);
      if (await this.adapter.exists(commitsDir)) {
        try {
          const listed = await this.adapter.list(commitsDir);
          for (const commitFile of listed.files) {
            if (!commitFile.endsWith('.json')) continue;
            const candidate = await this.tryReadValidNovelFile(commitFile);
            if (candidate) {
              recoveredData = candidate;
              break;
            }
          }
        } catch {
          // ignore
        }
      }
    }

    if (!recoveredData) return null;

    const date = new Date().toISOString();
    const recoveredJson = JSON.stringify(recoveredData);
    const hash = stableHashHex(`recover|${date}|${Math.random()}|${recoveredJson.length}`);
    const shortHash = hash.slice(0, 7);
    await this.writeImmutableCommit(normDir, hash, recoveredData, recoveredJson);
    await this.ensureDir(normDir);
    await this.adapter.write(joinVaultPath(normDir, WORKING_FILE), recoveredJson);
    await this.recordKnownWorking(normDir, recoveredJson);

    const rebuilt: MiniGitMetaFile = {
      schemaVersion: 1,
      ...(recoveredData.meta?.title?.trim()
        ? { bookTitle: recoveredData.meta.title.trim() }
        : {}),
      currentBranch: 'main',
      headHash: hash,
      branches: { main: hash },
      commits: {
        [hash]: {
          hash,
          shortHash,
          parents: [],
          message: '自动修复恢复的作品快照',
          date,
        },
      },
      evaluations: {},
    };
    await this.adapter.write(joinVaultPath(normDir, META_FILE), JSON.stringify(rebuilt, null, 2));
    return rebuilt;
  }

  private invalidateMetaCache(bookDir: string): void {
    this.metaCache.delete(normalizeVaultPath(bookDir).toLowerCase());
  }

  private async readMeta(bookDir: string): Promise<MiniGitMetaFile> {
    const normDir = normalizeVaultPath(bookDir);
    const bookKey = normDir.toLowerCase();
    const p = joinVaultPath(normDir, META_FILE);

    // Fast path: when adapter supports stat(), reuse parsed meta.json if mtime & size match
    if (typeof this.adapter.stat === 'function') {
      const cached = this.metaCache.get(bookKey);
      if (cached && cached.mtime !== undefined && cached.mtime > 0) {
        const st = await this.safeStat(p);
        if (st && st.mtime === cached.mtime && (cached.size === undefined || st.size === cached.size)) {
          return {
            ...cached.meta,
            branches: { ...cached.meta.branches },
            commits: { ...cached.meta.commits },
            evaluations: { ...cached.meta.evaluations },
          };
        }
      }
    }

    if (await this.adapter.exists(p)) {
      let raw = '';
      try {
        raw = await this.adapter.read(p);
        const parsed = this.parseMetaRaw(raw, p);
        const st = await this.safeStat(p);
        this.metaCache.set(bookKey, {
          meta: parsed,
          mtime: st?.mtime,
          size: st?.size,
        });
        return {
          ...parsed,
          branches: { ...parsed.branches },
          commits: { ...parsed.commits },
          evaluations: { ...parsed.evaluations },
        };
      } catch {
        this.metaCache.delete(bookKey);
        await this.backupCorruptFile(normDir, META_FILE, raw);
      }
    }

    const bakPath = joinVaultPath(normDir, META_BACKUP_FILE);
    if (await this.adapter.exists(bakPath)) {
      try {
        const bakRaw = await this.adapter.read(bakPath);
        const restored = this.parseMetaRaw(bakRaw, bakPath);
        await this.adapter.write(p, JSON.stringify(restored, null, 2));
        const st = await this.safeStat(p);
        this.metaCache.set(bookKey, { meta: restored, mtime: st?.mtime, size: st?.size });
        return {
          ...restored,
          branches: { ...restored.branches },
          commits: { ...restored.commits },
          evaluations: { ...restored.evaluations },
        };
      } catch {
        // fall through to disk reconstruction
      }
    }

    const rebuilt = await this.reconstructMetaFromDisk(normDir);
    if (rebuilt) {
      const st = await this.safeStat(p);
      this.metaCache.set(bookKey, { meta: rebuilt, mtime: st?.mtime, size: st?.size });
      return rebuilt;
    }

    this.metaCache.delete(bookKey);
    throw new Error(`作品库元数据损坏或缺失：${p}`);
  }

  private async writeMeta(bookDir: string, meta: MiniGitMetaFile): Promise<void> {
    const normDir = normalizeVaultPath(bookDir);
    const bookKey = normDir.toLowerCase();
    await this.ensureDir(normDir);
    const metaPath = joinVaultPath(normDir, META_FILE);
    const backupPath = joinVaultPath(normDir, META_BACKUP_FILE);
    const nextRaw = JSON.stringify(meta, null, 2);
    // 1. 先确保旧版本有效元数据已在备份中，防止写入主文件瞬间断电/同步中断损坏
    if ((await this.adapter.exists(metaPath)) && !(await this.adapter.exists(backupPath))) {
      try {
        const prevRaw = await this.adapter.read(metaPath);
        this.parseMetaRaw(prevRaw, metaPath);
        await this.adapter.write(backupPath, prevRaw);
      } catch {
        // Do not overwrite good backup with corrupt meta
      }
    }
    // 2. 写入主元数据文件
    await this.adapter.write(metaPath, nextRaw);
    // 3. 主文件成功落盘后，同步刷新影子备份，确保备份始终包含最新里程碑与分支指针
    await this.adapter.write(backupPath, nextRaw);
    // 4. Refresh meta cache (only store stat-validated entry when adapter exposes stat())
    const st = await this.safeStat(metaPath);
    if (st && st.mtime > 0) {
      this.metaCache.set(bookKey, {
        meta: {
          ...meta,
          branches: { ...meta.branches },
          commits: { ...meta.commits },
          evaluations: { ...meta.evaluations },
        },
        mtime: st.mtime,
        size: st.size,
      });
    } else {
      this.metaCache.delete(bookKey);
    }
  }

  private async writeWorking(
    bookDir: string,
    data: NovelData,
    forceBackup = false,
    preNormalized?: { data: NovelData; json: string }
  ): Promise<{ data: NovelData; json: string }> {
    const normDir = normalizeVaultPath(bookDir);
    const normalized = preNormalized?.data ?? validateAndNormalizeNovelData(data);
    const nextRaw = preNormalized?.json ?? JSON.stringify(normalized);
    await this.ensureDir(normDir);

    const workingPath = joinVaultPath(normDir, WORKING_FILE);
    const backupPath = joinVaultPath(normDir, WORKING_BACKUP_FILE);
    const bookKey = normDir.toLowerCase();
    const now = Date.now();
    const lastBackupAt = this.lastWorkingBackupAt.get(bookKey) ?? 0;

    if (await this.adapter.exists(workingPath)) {
      const shouldBackup =
        forceBackup ||
        now - lastBackupAt >= WORKING_BACKUP_INTERVAL_MS ||
        !(await this.adapter.exists(backupPath));
      if (shouldBackup) {
        try {
          const cachedPrevRaw = this.lastWorkingJson.get(bookKey);
          if (cachedPrevRaw !== undefined) {
            if (cachedPrevRaw && cachedPrevRaw !== nextRaw) {
              await this.adapter.write(backupPath, cachedPrevRaw);
              this.lastWorkingBackupAt.set(bookKey, now);
            }
          } else {
            const prevRaw = await this.adapter.read(workingPath);
            if (prevRaw && prevRaw !== nextRaw) {
              validateAndNormalizeNovelData(JSON.parse(prevRaw));
              await this.adapter.write(backupPath, prevRaw);
              this.lastWorkingBackupAt.set(bookKey, now);
            }
          }
        } catch {
          // Never overwrite a valid backup with corrupted working.json
        }
      }
    }

    await this.adapter.write(workingPath, nextRaw);
    await this.recordKnownWorking(normDir, nextRaw);
    return { data: normalized, json: nextRaw };
  }

  private async readWorking(bookDir: string, metaHint?: MiniGitMetaFile): Promise<NovelData> {
    const normDir = normalizeVaultPath(bookDir);
    const workingPath = joinVaultPath(normDir, WORKING_FILE);
    if (await this.adapter.exists(workingPath)) {
      let raw = '';
      try {
        raw = await this.adapter.read(workingPath);
        const normalized = validateAndNormalizeNovelData(JSON.parse(raw));
        await this.recordKnownWorking(normDir, raw);
        return normalized;
      } catch {
        this.clearKnownWorking(normDir);
        await this.backupCorruptFile(normDir, WORKING_FILE, raw);
      }
    }

    const candidates: { data: NovelData; priority: number }[] = [];
    const fromBackup = await this.tryReadValidNovelFile(joinVaultPath(normDir, WORKING_BACKUP_FILE));
    if (fromBackup) candidates.push({ data: fromBackup, priority: 3 });

    const meta = metaHint ?? (await this.readMeta(normDir));
    const fromDraft = await this.readBranchDraft(normDir, meta.currentBranch);
    if (fromDraft) candidates.push({ data: fromDraft, priority: 2 });

    if (meta.headHash) {
      try {
        const fromHead = await this.readCommitData(normDir, meta.headHash);
        candidates.push({ data: fromHead, priority: 1 });
      } catch {
        // ignore unreadable head commit if other recovery candidates exist
      }
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => {
        const ta = Date.parse(a.data.meta.updatedAt) || 0;
        const tb = Date.parse(b.data.meta.updatedAt) || 0;
        if (tb !== ta) return tb - ta;
        return b.priority - a.priority;
      });
      const best = candidates[0].data;
      const bestJson = JSON.stringify(best);
      await this.adapter.write(workingPath, bestJson);
      await this.recordKnownWorking(normDir, bestJson);
      return best;
    }

    throw new Error(`工作区文件损坏且无法恢复：${workingPath}`);
  }

  private async writeOutline(bookDir: string, data: NovelData, branchName: string): Promise<void> {
    await this.ensureDir(bookDir);
    await this.adapter.write(
      joinVaultPath(bookDir, OUTLINE_FILE),
      generateOutlineMarkdown(data, branchName)
    );
  }

  private async writeImmutableCommit(
    bookDir: string,
    hash: string,
    data: NovelData,
    preNormalizedJson?: string
  ): Promise<NovelData> {
    const normalized = preNormalizedJson ? data : validateAndNormalizeNovelData(data);
    const json = preNormalizedJson ?? JSON.stringify(normalized);
    await this.ensureDir(joinVaultPath(bookDir, COMMITS_DIR));
    const p = this.commitFilePath(bookDir, hash);
    if (!(await this.adapter.exists(p))) {
      await this.adapter.write(p, json);
    }
    this.setCommitCache(bookDir, hash, normalized);
    this.setHeadFingerprint(bookDir, hash, computeNormalizedFingerprint(json));
    return normalized;
  }

  private async readCommitData(bookDir: string, hash: string): Promise<NovelData> {
    const cached = this.commitCache.get(this.cacheKey(bookDir, hash));
    if (cached) return cached;
    const raw = await this.adapter.read(this.commitFilePath(bookDir, hash));
    const parsed = validateAndNormalizeNovelData(JSON.parse(raw));
    this.setCommitCache(bookDir, hash, parsed);
    return parsed;
  }

  private resolveRefToHash(meta: MiniGitMetaFile, ref: string): string {
    const trimmed = ref.trim();
    if (!trimmed) throw new Error('版本引用不能为空');

    // 支持 HEAD~N 语法（例如初始化演示库时用 HEAD~1 分叉）
    const tildeMatch = /^(.+)~(\d+)$/.exec(trimmed);
    if (tildeMatch) {
      let curHash = this.resolveRefToHash(meta, tildeMatch[1]);
      const steps = Number(tildeMatch[2]);
      for (let i = 0; i < steps; i++) {
        const node = meta.commits[curHash];
        if (!node || node.parents.length === 0) {
          throw new Error(`无法回溯历史引用：${trimmed}`);
        }
        curHash = node.parents[0];
      }
      return curHash;
    }

    if (trimmed === 'HEAD') {
      if (!meta.headHash) throw new Error('当前仓库尚未有任何提交');
      return meta.headHash;
    }

    if (meta.branches[trimmed]) {
      return meta.branches[trimmed];
    }

    if (meta.commits[trimmed]) {
      return trimmed;
    }

    // 支持短 hash 前缀匹配
    const prefixMatch = Object.keys(meta.commits).find((h) => h.startsWith(trimmed));
    if (prefixMatch) return prefixMatch;

    throw new Error(`找不到指定的剧情线或快照：${trimmed}`);
  }

  /**
   * 拓扑排序（子提交排在父提交前，同级按时间倒序），保证 DAG 图形展示和真实 Git log --topo-order 一致
   */
  private buildOrderedCommits(meta: MiniGitMetaFile): GitCommit[] {
    const branchByHash = new Map<string, string[]>();
    for (const [bName, cHash] of Object.entries(meta.branches)) {
      const list = branchByHash.get(cHash) ?? [];
      list.push(bName);
      branchByHash.set(cHash, list);
    }

    // 仅展示从各分支可达的提交
    const reachable = new Set<string>();
    const stack = Object.values(meta.branches);
    if (meta.headHash) stack.push(meta.headHash);
    while (stack.length > 0) {
      const h = stack.pop()!;
      if (!h || reachable.has(h) || !meta.commits[h]) continue;
      reachable.add(h);
      for (const p of meta.commits[h].parents) {
        if (!reachable.has(p)) stack.push(p);
      }
    }

    // 计算入度（有多少子提交指向自己）
    const inDegree = new Map<string, number>();
    for (const h of reachable) inDegree.set(h, 0);
    for (const h of reachable) {
      for (const p of meta.commits[h].parents) {
        if (reachable.has(p)) {
          inDegree.set(p, (inDegree.get(p) ?? 0) + 1);
        }
      }
    }

    const ready = Array.from(reachable).filter((h) => (inDegree.get(h) ?? 0) === 0);
    const sortByDateDesc = (a: string, b: string) =>
      (Date.parse(meta.commits[b].date) || 0) - (Date.parse(meta.commits[a].date) || 0);
    ready.sort(sortByDateDesc);

    const ordered: GitCommit[] = [];
    while (ready.length > 0) {
      const h = ready.shift()!;
      const c = meta.commits[h];
      ordered.push({
        hash: c.hash,
        shortHash: c.shortHash,
        parents: c.parents,
        message: c.message,
        date: c.date,
        branches: branchByHash.get(c.hash) ?? [],
        isHead: c.hash === meta.headHash,
      });
      for (const p of c.parents) {
        if (!reachable.has(p)) continue;
        const deg = (inDegree.get(p) ?? 1) - 1;
        inDegree.set(p, deg);
        if (deg === 0) {
          ready.push(p);
          ready.sort(sortByDateDesc);
        }
      }
    }

    return ordered;
  }

  private findLowestCommonAncestor(
    meta: MiniGitMetaFile,
    hashA: string,
    hashB: string
  ): string | null {
    const distA = new Map<string, number>();
    const qA: { h: string; d: number }[] = [{ h: hashA, d: 0 }];
    while (qA.length > 0) {
      const { h, d } = qA.shift()!;
      if (distA.has(h)) continue;
      distA.set(h, d);
      const node = meta.commits[h];
      if (node) {
        for (const p of node.parents) qA.push({ h: p, d: d + 1 });
      }
    }

    let bestHash: string | null = null;
    let bestScore = Infinity;
    const visitedB = new Set<string>();
    const qB: { h: string; d: number }[] = [{ h: hashB, d: 0 }];
    while (qB.length > 0) {
      const { h, d } = qB.shift()!;
      if (visitedB.has(h)) continue;
      visitedB.add(h);
      if (distA.has(h)) {
        const score = (distA.get(h) ?? 0) + d;
        if (score < bestScore) {
          bestScore = score;
          bestHash = h;
        }
      }
      const node = meta.commits[h];
      if (node) {
        for (const p of node.parents) qB.push({ h: p, d: d + 1 });
      }
    }
    return bestHash;
  }

  private async buildSnapshot(
    bookDir: string,
    meta: MiniGitMetaFile,
    workingData?: NovelData,
    headDataOverride?: NovelData
  ): Promise<RepoSnapshot> {
    const normDir = normalizeVaultPath(bookDir);
    const data = workingData ?? (await this.readWorking(normDir, meta));
    const headData =
      headDataOverride ??
      (meta.headHash ? await this.readCommitData(normDir, meta.headHash) : data);
    let isDirty = false;
    if (data !== headData) {
      if (meta.headHash) {
        const headFp = await this.getHeadFingerprint(normDir, meta.headHash, headData);
        const workingFp = computeNormalizedFingerprint(JSON.stringify(data));
        isDirty = workingFp !== headFp;
      } else {
        isDirty = JSON.stringify(data) !== JSON.stringify(headData);
      }
    }

    const branches: GitBranchInfo[] = await Promise.all(
      Object.entries(meta.branches).map(async ([name, commitHash]) => ({
        name,
        commitHash,
        isCurrent: name === meta.currentBranch,
        hasDraft:
          name === meta.currentBranch ? isDirty : await this.hasBranchDraft(normDir, name),
      }))
    );

    return {
      projectPath: normDir,
      projectName: baseNameVault(normDir),
      hasHostBackend: true,
      currentBranch: meta.currentBranch,
      headHash: meta.headHash,
      isDirty,
      branches,
      commits: this.buildOrderedCommits(meta),
      data,
      headData,
      evaluations: meta.evaluations ?? {},
    };
  }

  async listBooks(): Promise<{ path: string; name: string }[]> {
    await this.ensureDir(this.rootFolder);
    const listing = await this.adapter.list(this.rootFolder);
    const books: { path: string; name: string }[] = [];
    for (const folder of listing.folders) {
      const norm = normalizeVaultPath(folder);
      const base = baseNameVault(norm);
      if (base.toLowerCase() === 'inspirations' || base.startsWith('.')) continue;
      if (
        (await this.adapter.exists(joinVaultPath(norm, META_FILE))) ||
        (await this.adapter.exists(joinVaultPath(norm, META_BACKUP_FILE))) ||
        (await this.adapter.exists(joinVaultPath(norm, WORKING_FILE))) ||
        (await this.adapter.exists(joinVaultPath(norm, WORKING_BACKUP_FILE)))
      ) {
        let displayName = base;
        let resolvedFromMeta = false;
        for (const metaFile of [META_FILE, META_BACKUP_FILE]) {
          const mp = joinVaultPath(norm, metaFile);
          if (!(await this.adapter.exists(mp))) continue;
          try {
            const parsed = JSON.parse(await this.adapter.read(mp)) as Partial<MiniGitMetaFile>;
            if (typeof parsed?.bookTitle === 'string' && parsed.bookTitle.trim()) {
              displayName = parsed.bookTitle.trim();
              resolvedFromMeta = true;
              break;
            }
          } catch {
            // fallback to backup meta or legacy working.json
          }
        }
        if (!resolvedFromMeta) {
          try {
            const w =
              (await this.tryReadValidNovelFile(joinVaultPath(norm, WORKING_FILE))) ??
              (await this.tryReadValidNovelFile(joinVaultPath(norm, WORKING_BACKUP_FILE)));
            if (w?.meta?.title) displayName = w.meta.title;
          } catch {
            // fallback to folder name
          }
        }
        books.push({ path: norm, name: displayName });
      }
    }
    return books;
  }

  private async createProjectUnlocked(
    bookDir: string,
    initialData: NovelData,
    initialEvaluations?: EvaluationMap
  ): Promise<RepoSnapshot> {
    const normDir = normalizeVaultPath(bookDir);
    if (await this.hasAnyExistingBookData(normDir)) {
      throw new Error(
        `作品目录「${normDir}」已存在数据，为防止覆盖原有内容已取消新建。请直接打开已有作品，或换一个作品名称。`
      );
    }
    await this.ensureDir(normDir);
    await this.ensureDir(joinVaultPath(normDir, COMMITS_DIR));
    await this.ensureDir(joinVaultPath(normDir, ASSETS_DIR));

    const normalized = validateAndNormalizeNovelData(initialData);
    const normalizedJson = JSON.stringify(normalized);
    const date = new Date().toISOString();
    const hash = stableHashHex(`init|${date}|${Math.random()}|${normalizedJson.length}`);
    const shortHash = hash.slice(0, 7);

    await this.writeImmutableCommit(normDir, hash, normalized, normalizedJson);
    await this.writeWorking(normDir, normalized, false, { data: normalized, json: normalizedJson });
    await this.writeOutline(normDir, normalized, 'main');

    const meta: MiniGitMetaFile = {
      schemaVersion: 1,
      ...(normalized.meta?.title?.trim() ? { bookTitle: normalized.meta.title.trim() } : {}),
      currentBranch: 'main',
      headHash: hash,
      branches: { main: hash },
      commits: {
        [hash]: {
          hash,
          shortHash,
          parents: [],
          message: '初始化长篇小说大纲',
          date,
        },
      },
      evaluations: initialEvaluations ?? {},
    };
    await this.writeMeta(normDir, meta);
    return this.buildSnapshot(normDir, meta, normalized, normalized);
  }

  createProject(
    bookDir: string,
    initialData: NovelData,
    initialEvaluations?: EvaluationMap
  ): Promise<RepoSnapshot> {
    return this.withBookLock(bookDir, () =>
      this.createProjectUnlocked(bookDir, initialData, initialEvaluations)
    );
  }

  createProjectInParent(
    parentDir: string,
    folderName: string,
    initialData: NovelData
  ): Promise<RepoSnapshot> {
    const base = parentDir ? normalizeVaultPath(parentDir) : this.rootFolder;
    const targetDir = joinVaultPath(base, sanitizeFolderSegment(folderName));
    return this.createProject(targetDir, initialData, {});
  }

  openOrSeedProject(bookDir: string, seedData?: NovelData): Promise<RepoSnapshot> {
    return this.withBookLock(bookDir, async () => {
      const normDir = normalizeVaultPath(bookDir);
      const hasExisting = await this.hasAnyExistingBookData(normDir);
      if (!hasExisting) {
        if (!seedData) {
          throw new Error(`未在「${normDir}」找到墨枝作品库，请先新建作品或切换到已有作品库。`);
        }
        return this.createProjectUnlocked(normDir, seedData);
      }
      const meta = await this.readMeta(normDir);
      const working = await this.readWorking(normDir, meta);
      return this.buildSnapshot(normDir, meta, working);
    });
  }

  /**
   * 重命名作品库：同步重命名 Vault 目录，并更新 working.json 的 meta.title 与 OUTLINE.md
   */
  renameProject(
    bookDir: string,
    newTitle: string
  ): Promise<{ newPath: string; snapshot: RepoSnapshot }> {
    return this.withBookLock(bookDir, async () => {
      const cleanTitle = newTitle.trim();
      if (!cleanTitle) {
        throw new Error('作品名称不能为空');
      }
      const oldDir = normalizeVaultPath(bookDir);
      if (!(await this.adapter.exists(joinVaultPath(oldDir, META_FILE)))) {
        throw new Error(`未找到作品库：${oldDir}`);
      }

      const slashIdx = oldDir.lastIndexOf('/');
      const parentDir = slashIdx >= 0 ? oldDir.slice(0, slashIdx) : '';
      const safeFolder = sanitizeFolderSegment(cleanTitle);
      const targetDir = joinVaultPath(parentDir, safeFolder);

      let finalDir = oldDir;
      if (targetDir !== oldDir) {
        if (await this.adapter.exists(targetDir)) {
          throw new Error(`目录「${targetDir}」已存在，请换一个作品名称`);
        }
        if (!this.adapter.rename) {
          throw new Error('当前环境不支持重命名目录');
        }
        await this.adapter.rename(oldDir, targetDir);
        this.clearKnownWorking(oldDir);
        this.invalidateMetaCache(oldDir);
        finalDir = targetDir;
      }

      const meta = await this.readMeta(finalDir);
      const working = await this.readWorking(finalDir, meta);
      const updatedData: NovelData = {
        ...working,
        meta: {
          ...working.meta,
          title: cleanTitle,
          updatedAt: new Date().toISOString(),
        },
      };
      const { data: normalizedUpdated } = await this.writeWorking(finalDir, updatedData, true);
      if (meta.bookTitle !== cleanTitle) {
        meta.bookTitle = cleanTitle;
        await this.writeMeta(finalDir, meta);
      }
      await this.writeOutline(finalDir, normalizedUpdated, meta.currentBranch);

      const snapshot = await this.buildSnapshot(finalDir, meta, normalizedUpdated);
      return { newPath: finalDir, snapshot };
    });
  }

  getRepoState(bookDir: string): Promise<RepoSnapshot> {
    return this.withBookLock(bookDir, async () => {
      const normDir = normalizeVaultPath(bookDir);
      const meta = await this.readMeta(normDir);
      return this.buildSnapshot(normDir, meta);
    });
  }

  saveWorkingData(
    bookDir: string,
    data: NovelData,
    options?: SaveWorkingDataOptions
  ): Promise<SaveWorkingDataResult> {
    return this.withBookLock(bookDir, async () => {
      const normDir = normalizeVaultPath(bookDir);
      const normalizedInput = validateAndNormalizeNovelData(data);
      const nextInputRaw = JSON.stringify(normalizedInput);

      let externalBackupPath: string | undefined;
      if (!options?.force) {
        const externalCheck = await this.detectExternalWorkingModification(normDir);
        if (externalCheck.modified) {
          await this.ensureDir(normDir);
          const backupPath = await this.buildUniqueBackupPath(normDir, 'working.local-backup');
          await this.adapter.write(backupPath, nextInputRaw);
          throw new ExternalSyncConflictError({
            bookDir: normDir,
            backupPath,
            localData: normalizedInput,
            externalData: externalCheck.externalData,
            externalRaw: externalCheck.diskRaw,
            detectedAt: new Date().toISOString(),
          });
        }
      } else {
        const externalCheck = await this.detectExternalWorkingModification(normDir);
        if (externalCheck.modified) {
          externalBackupPath = await this.backupExternalWorkingIfPresent(normDir, nextInputRaw);
        }
      }

      const meta = await this.readMeta(normDir);
      const { data: normalized, json: nextRaw } = await this.writeWorking(
        normDir,
        normalizedInput,
        Boolean(options?.force),
        { data: normalizedInput, json: nextInputRaw }
      );
      const nextTitle = normalized.meta?.title?.trim();
      if (nextTitle && meta.bookTitle !== nextTitle) {
        meta.bookTitle = nextTitle;
        await this.writeMeta(normDir, meta);
      }
      if (!meta.headHash) {
        return {
          isDirty: false,
          ...(externalBackupPath ? { externalBackupPath } : {}),
        };
      }
      const headFp = await this.getHeadFingerprint(normDir, meta.headHash);
      const workingFp = computeNormalizedFingerprint(nextRaw);
      return {
        isDirty: workingFp !== headFp,
        ...(externalBackupPath ? { externalBackupPath } : {}),
      };
    });
  }

  resolveExternalSyncConflict(
    bookDir: string,
    strategy: ExternalSyncResolveStrategy,
    localData: NovelData
  ): Promise<ExternalSyncResolveResult> {
    return this.withBookLock(bookDir, async () => {
      const normDir = normalizeVaultPath(bookDir);
      const meta = await this.readMeta(normDir);

      if (strategy === 'load-external') {
        const externalWorking = await this.readWorking(normDir, meta);
        const snapshot = await this.buildSnapshot(normDir, meta, externalWorking);
        return {
          ok: true,
          strategy,
          snapshot,
          message: '已加载外部最新大纲（本地未同步改动已保留在备份文件中）。',
        };
      }

      const normalizedLocal = validateAndNormalizeNovelData(localData);
      const localJson = JSON.stringify(normalizedLocal);

      if (strategy === 'keep-local') {
        const externalBackupPath = await this.backupExternalWorkingIfPresent(normDir, localJson);
        const { data: savedData } = await this.writeWorking(normDir, normalizedLocal, true, {
          data: normalizedLocal,
          json: localJson,
        });
        const nextTitle = savedData.meta?.title?.trim();
        if (nextTitle && meta.bookTitle !== nextTitle) {
          meta.bookTitle = nextTitle;
          await this.writeMeta(normDir, meta);
        }
        const snapshot = await this.buildSnapshot(normDir, meta, savedData);
        return {
          ok: true,
          strategy,
          snapshot,
          ...(externalBackupPath ? { externalBackupPath } : {}),
          message: externalBackupPath
            ? `已保留本地大纲覆盖外部文件，外部版本已自动备份至 ${externalBackupPath}。`
            : '已保留本地大纲并恢复自动保存。',
        };
      }

      // strategy === 'auto-merge'
      const workingPath = joinVaultPath(normDir, WORKING_FILE);
      const externalData = await this.tryReadValidNovelFile(workingPath);
      if (!externalData) {
        const externalBackupPath = await this.backupExternalWorkingIfPresent(normDir);
        const headData = meta.headHash
          ? await this.readCommitData(normDir, meta.headHash)
          : normalizedLocal;
        const snapshot = await this.buildSnapshot(normDir, meta, normalizedLocal, headData);
        return {
          ok: false,
          strategy,
          snapshot,
          ...(externalBackupPath ? { externalBackupPath } : {}),
          message:
            '外部大纲文件无法解析（可能仍在云端同步中或已损坏），无法自动合并。建议选择「保留本地（自动备份云端）」。',
        };
      }

      const baseData = meta.headHash
        ? await this.readCommitData(normDir, meta.headHash)
        : externalData;
      const { merged, conflicts } = semanticMergeNovelData(
        baseData,
        normalizedLocal,
        externalData
      );

      if (conflicts.length > 0) {
        const externalBackupPath = await this.backupExternalWorkingIfPresent(normDir);
        const labels = conflicts.slice(0, 4).map((c) => `${c.section}「${c.label}」`);
        const headData = meta.headHash
          ? await this.readCommitData(normDir, meta.headHash)
          : normalizedLocal;
        const snapshot = await this.buildSnapshot(normDir, meta, normalizedLocal, headData);
        return {
          ok: false,
          strategy,
          snapshot,
          ...(externalBackupPath ? { externalBackupPath } : {}),
          conflictLabels: labels,
          message: `三方自动合并发现 ${conflicts.length} 处同条目冲突（${labels.join('、')}${
            conflicts.length > 4 ? ' 等' : ''
          }），已保留本地与外部双份备份，请选择「加载云端最新」或「保留本地（自动备份云端）」。`,
        };
      }

      const externalBackupPath = await this.backupExternalWorkingIfPresent(normDir);
      const mergedNormalized = validateAndNormalizeNovelData(merged);
      const mergedJson = JSON.stringify(mergedNormalized);
      await this.writeWorking(normDir, mergedNormalized, true, {
        data: mergedNormalized,
        json: mergedJson,
      });
      const nextTitle = mergedNormalized.meta?.title?.trim();
      if (nextTitle && meta.bookTitle !== nextTitle) {
        meta.bookTitle = nextTitle;
        await this.writeMeta(normDir, meta);
      }
      const snapshot = await this.buildSnapshot(normDir, meta, mergedNormalized);
      return {
        ok: true,
        strategy,
        snapshot,
        ...(externalBackupPath ? { externalBackupPath } : {}),
        message: externalBackupPath
          ? `已无损自动合并本地与外部修改并落盘，原外部版本已备份至 ${externalBackupPath}。`
          : '已无损自动合并本地与外部修改并落盘。',
      };
    });
  }

  saveEvaluations(bookDir: string, evaluations: EvaluationMap): Promise<void> {
    return this.withBookLock(bookDir, async () => {
      const normDir = normalizeVaultPath(bookDir);
      const meta = await this.readMeta(normDir);
      meta.evaluations = evaluations;
      await this.writeMeta(normDir, meta);
    });
  }

  private async commitUnlocked(
    bookDir: string,
    message: string,
    data: NovelData,
    extraParents: string[] = []
  ): Promise<RepoSnapshot> {
    const normDir = normalizeVaultPath(bookDir);
    const meta = await this.readMeta(normDir);
    const normalized = validateAndNormalizeNovelData(data);
    const normalizedJson = JSON.stringify(normalized);
    const workingFp = computeNormalizedFingerprint(normalizedJson);

    const headFp = meta.headHash ? await this.getHeadFingerprint(normDir, meta.headHash) : null;
    const isSameAsHead =
      headFp !== null && extraParents.length === 0 && workingFp === headFp;

    if (isSameAsHead) {
      const headData = await this.readCommitData(normDir, meta.headHash);
      await this.writeWorking(normDir, normalized, true, { data: normalized, json: normalizedJson });
      await this.removeBranchDraft(normDir, meta.currentBranch);
      const nextTitle = normalized.meta?.title?.trim();
      if (nextTitle && meta.bookTitle !== nextTitle) {
        meta.bookTitle = nextTitle;
        await this.writeMeta(normDir, meta);
      }
      return this.buildSnapshot(normDir, meta, normalized, headData);
    }

    const parents = [meta.headHash, ...extraParents].filter(Boolean);
    const date = new Date().toISOString();
    const msg = message.trim() || '保存大纲里程碑';
    const hash = stableHashHex(
      `${parents.join(',')}|${date}|${msg}|${Math.random()}|${normalizedJson.length}`
    );
    const shortHash = hash.slice(0, 7);

    await this.writeImmutableCommit(normDir, hash, normalized, normalizedJson);
    await this.writeWorking(normDir, normalized, true, { data: normalized, json: normalizedJson });
    await this.adapter.write(joinVaultPath(normDir, WORKING_BACKUP_FILE), normalizedJson);
    this.lastWorkingBackupAt.set(normDir.toLowerCase(), Date.now());
    await this.removeBranchDraft(normDir, meta.currentBranch);
    await this.writeOutline(normDir, normalized, meta.currentBranch);

    const nextTitle = normalized.meta?.title?.trim();
    if (nextTitle) {
      meta.bookTitle = nextTitle;
    }
    meta.commits[hash] = {
      hash,
      shortHash,
      parents,
      message: msg,
      date,
    };
    meta.headHash = hash;
    meta.branches[meta.currentBranch] = hash;
    await this.writeMeta(normDir, meta);

    return this.buildSnapshot(normDir, meta, normalized, normalized);
  }

  commit(bookDir: string, message: string, data: NovelData): Promise<RepoSnapshot> {
    return this.withBookLock(bookDir, () => this.commitUnlocked(bookDir, message, data));
  }

  createBranch(
    bookDir: string,
    branchName: string,
    fromRef?: string,
    dataToCommit?: { data: NovelData; message: string }
  ): Promise<RepoSnapshot> {
    return this.withBookLock(bookDir, async () => {
      const normDir = normalizeVaultPath(bookDir);
      const safeName = assertValidMiniBranchName(branchName);
      if (dataToCommit) {
        await this.commitUnlocked(normDir, dataToCommit.message, dataToCommit.data);
      }
      const meta = await this.readMeta(normDir);
      if (meta.branches[safeName]) {
        throw new Error(`剧情分支「${safeName}」已存在`);
      }

      // 若原分支存在未打快照的草稿，在切往新分支前自动为原分支保留独立草稿，避免丢失
      if (!dataToCommit && meta.headHash && (await this.adapter.exists(joinVaultPath(normDir, WORKING_FILE)))) {
        const curWorking = await this.readWorking(normDir);
        const curHeadFp = await this.getHeadFingerprint(normDir, meta.headHash);
        if (computeNormalizedFingerprint(JSON.stringify(curWorking)) !== curHeadFp) {
          await this.writeBranchDraft(normDir, meta.currentBranch, curWorking);
        } else {
          await this.removeBranchDraft(normDir, meta.currentBranch);
        }
      }

      const startHash = fromRef ? this.resolveRefToHash(meta, fromRef) : meta.headHash;
      const startData = await this.readCommitData(normDir, startHash);

      meta.branches[safeName] = startHash;
      meta.currentBranch = safeName;
      meta.headHash = startHash;
      await this.writeMeta(normDir, meta);
      await this.writeWorking(normDir, startData, true);
      await this.writeOutline(normDir, startData, safeName);

      return this.buildSnapshot(normDir, meta, startData, startData);
    });
  }

  checkoutBranch(
    bookDir: string,
    branchName: string,
    discardChanges = false
  ): Promise<RepoSnapshot> {
    return this.withBookLock(bookDir, async () => {
      const normDir = normalizeVaultPath(bookDir);
      const safeName = assertValidMiniBranchName(branchName);
      const meta = await this.readMeta(normDir);
      const targetHash = meta.branches[safeName];
      if (!targetHash) {
        throw new Error(`找不到剧情分支：${safeName}`);
      }

      if (meta.currentBranch === safeName) {
        return this.buildSnapshot(normDir, meta);
      }

      // 切换离开当前分支：默认自动按分支暂存草稿（零丢稿）；仅当显式 discardChanges=true 时清理当前草稿
      if (discardChanges) {
        await this.removeBranchDraft(normDir, meta.currentBranch);
      } else if (meta.headHash && (await this.adapter.exists(joinVaultPath(normDir, WORKING_FILE)))) {
        const curWorking = await this.readWorking(normDir);
        const curHeadFp = await this.getHeadFingerprint(normDir, meta.headHash);
        if (computeNormalizedFingerprint(JSON.stringify(curWorking)) !== curHeadFp) {
          await this.writeBranchDraft(normDir, meta.currentBranch, curWorking);
        } else {
          await this.removeBranchDraft(normDir, meta.currentBranch);
        }
      }

      const targetHeadData = await this.readCommitData(normDir, targetHash);
      const savedDraft = await this.readBranchDraft(normDir, safeName);
      const targetWorkingData = savedDraft ?? targetHeadData;
      if (savedDraft) {
        const targetHeadFp = await this.getHeadFingerprint(normDir, targetHash, targetHeadData);
        if (computeNormalizedFingerprint(JSON.stringify(savedDraft)) === targetHeadFp) {
          await this.removeBranchDraft(normDir, safeName);
        }
      }

      meta.currentBranch = safeName;
      meta.headHash = targetHash;
      await this.writeMeta(normDir, meta);
      await this.writeWorking(normDir, targetWorkingData, true);
      await this.writeOutline(normDir, targetWorkingData, safeName);

      return this.buildSnapshot(normDir, meta, targetWorkingData, targetHeadData);
    });
  }

  deleteBranch(bookDir: string, branchName: string): Promise<RepoSnapshot> {
    return this.withBookLock(bookDir, async () => {
      const normDir = normalizeVaultPath(bookDir);
      const safeName = assertValidMiniBranchName(branchName);
      const meta = await this.readMeta(normDir);
      if (meta.currentBranch === safeName) {
        throw new Error('不能删除当前所在分支，请先切换到其他分支。');
      }
      if (!meta.branches[safeName]) {
        throw new Error(`找不到剧情分支：${safeName}`);
      }
      delete meta.branches[safeName];
      await this.removeBranchDraft(normDir, safeName);
      await this.writeMeta(normDir, meta);
      return this.buildSnapshot(normDir, meta);
    });
  }

  discardChanges(bookDir: string): Promise<RepoSnapshot> {
    return this.withBookLock(bookDir, async () => {
      const normDir = normalizeVaultPath(bookDir);
      const meta = await this.readMeta(normDir);
      const headData = await this.readCommitData(normDir, meta.headHash);
      await this.removeBranchDraft(normDir, meta.currentBranch);
      await this.writeWorking(normDir, headData, true);
      await this.writeOutline(normDir, headData, meta.currentBranch);
      return this.buildSnapshot(normDir, meta, headData, headData);
    });
  }

  readRefData(bookDir: string, ref: string): Promise<NovelData> {
    return this.withBookLock(bookDir, async () => {
      const normDir = normalizeVaultPath(bookDir);
      const meta = await this.readMeta(normDir);
      const hash = this.resolveRefToHash(meta, ref);
      return this.readCommitData(normDir, hash);
    });
  }

  mergeBranch(
    bookDir: string,
    sourceBranch: string
  ): Promise<{ result: MergeResult; snapshot: RepoSnapshot }> {
    return this.withBookLock(bookDir, async () => {
      const normDir = normalizeVaultPath(bookDir);
      const safeSource = assertValidMiniBranchName(sourceBranch);
      const meta = await this.readMeta(normDir);

      if (meta.currentBranch === safeSource) {
        return {
          result: { ok: false, message: '不能将分支合并到自身。' },
          snapshot: await this.buildSnapshot(normDir, meta),
        };
      }

      const sourceHash = meta.branches[safeSource];
      if (!sourceHash) {
        return {
          result: { ok: false, message: `找不到目标剧情分支：${safeSource}` },
          snapshot: await this.buildSnapshot(normDir, meta),
        };
      }

      const working = await this.readWorking(normDir);
      const oursData = await this.readCommitData(normDir, meta.headHash);
      const oursFp = await this.getHeadFingerprint(normDir, meta.headHash, oursData);
      if (computeNormalizedFingerprint(JSON.stringify(working)) !== oursFp) {
        return {
          result: {
            ok: false,
            message: '当前分支存在未提交的大纲改动，请先「提交快照」或「放弃改动」后再合并。',
          },
          snapshot: await this.buildSnapshot(normDir, meta, working, oursData),
        };
      }

      if (sourceHash === meta.headHash) {
        return {
          result: { ok: true, message: `「${safeSource}」与当前分支内容一致，无需合并。` },
          snapshot: await this.buildSnapshot(normDir, meta, working, oursData),
        };
      }

      const lcaHash = this.findLowestCommonAncestor(meta, meta.headHash, sourceHash);
      const theirsData = await this.readCommitData(normDir, sourceHash);
      const baseData = lcaHash ? await this.readCommitData(normDir, lcaHash) : oursData;

      const { merged, conflicts } = semanticMergeNovelData(baseData, oursData, theirsData);
      if (conflicts.length > 0) {
        const labels = conflicts.slice(0, 4).map((c) => `${c.section}「${c.label}」`);
        return {
          result: {
            ok: false,
            hadConflicts: true,
            needsSelectiveMerge: true,
            conflictLabels: labels,
            message: `发现 ${conflicts.length} 处双方同时修改的冲突（${labels.join('、')}${
              conflicts.length > 4 ? ' 等' : ''
            }），已取消静默覆盖，请在「挑拣合并」中手动决定保留哪一版。`,
          },
          snapshot: await this.buildSnapshot(normDir, meta, working, oursData),
        };
      }

      const snap = await this.commitUnlocked(
        normDir,
        `合并剧情线 "${safeSource}" 至 "${meta.currentBranch}"`,
        merged,
        [sourceHash]
      );
      return {
        result: {
          ok: true,
          hadConflicts: false,
          message: `已成功将「${safeSource}」无损合并到「${meta.currentBranch}」`,
        },
        snapshot: snap,
      };
    });
  }

  async saveAsset(bookDir: string, fileName: string, dataBase64: string): Promise<string> {
    const normDir = normalizeVaultPath(bookDir);
    const assetsDir = joinVaultPath(normDir, ASSETS_DIR);
    await this.ensureDir(assetsDir);

    const dotIdx = fileName.lastIndexOf('.');
    const ext = dotIdx >= 0 ? fileName.slice(dotIdx).toLowerCase() : '.png';
    const rawBase = dotIdx >= 0 ? fileName.slice(0, dotIdx) : fileName;
    const base =
      rawBase
        .replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, '_')
        .slice(0, 40) || 'img';
    const uniqueName = `${Date.now().toString(36)}-${base}${ext}`;
    const fullPath = joinVaultPath(assetsDir, uniqueName);
    await this.adapter.writeBinary(fullPath, base64ToArrayBuffer(dataBase64));
    return `${ASSETS_DIR}/${uniqueName}`;
  }

  resolveAssetUrl(bookDir: string, ref: string): string {
    if (!ref) return '';
    if (
      ref.startsWith('data:') ||
      ref.startsWith('http://') ||
      ref.startsWith('https://') ||
      ref.startsWith('blob:')
    ) {
      return ref;
    }
    if (ref.startsWith('vault:')) {
      const vaultRel = normalizeVaultPath(ref.slice('vault:'.length));
      return vaultRel ? this.adapter.getResourcePath(vaultRel) : ref;
    }
    if (ref.startsWith('media/')) {
      const cleanRel = normalizeVaultPath(ref.slice('media/'.length));
      const fullPath = joinVaultPath(this.rootFolder, 'inspirations', 'media', cleanRel);
      return this.adapter.getResourcePath(fullPath);
    }
    const cleanRel = normalizeVaultPath(ref.replace(/^assets[\\/]/i, ''));
    const fullPath = joinVaultPath(bookDir, ASSETS_DIR, cleanRel);
    return this.adapter.getResourcePath(fullPath);
  }

  /**
   * 收集所有作品工作区与历史分支快照中引用的图片路径，供孤儿素材清理防误删使用。
   */
  async collectAllBookMediaRefs(): Promise<string[]> {
    const out = new Set<string>();
    const extractFromNovel = (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const data = raw as Partial<NovelData>;
      for (const p of data.plotCards ?? []) {
        for (const img of p.images ?? []) {
          if (typeof img === 'string' && img.trim()) out.add(img.trim());
        }
      }
      for (const c of data.characters ?? []) {
        if (typeof c.avatar === 'string' && c.avatar.trim()) out.add(c.avatar.trim());
        for (const img of c.images ?? []) {
          if (typeof img === 'string' && img.trim()) out.add(img.trim());
        }
      }
      for (const w of data.worldEntries ?? []) {
        if (typeof w.mapImage === 'string' && w.mapImage.trim()) out.add(w.mapImage.trim());
        for (const img of w.images ?? []) {
          if (typeof img === 'string' && img.trim()) out.add(img.trim());
        }
      }
    };

    const trashStore = new VaultTrashStore(this.adapter);
    const books = await this.listBooks();
    for (const book of books) {
      const workingPath = joinVaultPath(book.path, WORKING_FILE);
      if (await this.adapter.exists(workingPath)) {
        try {
          extractFromNovel(JSON.parse(await this.adapter.read(workingPath)) as unknown);
        } catch {
          // Ignore malformed working file
        }
      }
      // 仅扫描所有活跃分支 tip 指向的不可变快照（去重），避免遍历上百个历史提交重复解析数百 MB JSON
      try {
        const meta = await this.readMeta(book.path);
        const tipHashes = new Set<string>();
        for (const commitHash of Object.values(meta.branches)) {
          if (commitHash) tipHashes.add(commitHash);
        }
        if (meta.headHash) tipHashes.add(meta.headHash);
        for (const hash of tipHashes) {
          const cached = this.commitCache.get(this.cacheKey(book.path, hash));
          if (cached) {
            extractFromNovel(cached);
            continue;
          }
          const commitPath = this.commitFilePath(book.path, hash);
          if (!(await this.adapter.exists(commitPath))) continue;
          try {
            extractFromNovel(JSON.parse(await this.adapter.read(commitPath)) as unknown);
          } catch {
            // Ignore malformed commit snapshot
          }
        }
      } catch {
        // Ignore unreadable meta
      }
      const draftsDir = joinVaultPath(book.path, DRAFTS_DIR);
      if (await this.adapter.exists(draftsDir)) {
        try {
          const listed = await this.adapter.list(draftsDir);
          for (const draftFile of listed.files) {
            if (!draftFile.endsWith('.json')) continue;
            try {
              extractFromNovel(JSON.parse(await this.adapter.read(draftFile)) as unknown);
            } catch {
              // Ignore malformed draft file
            }
          }
        } catch {
          // Ignore unreadable drafts dir
        }
      }
      // 保护废稿箱侧车（trash.json）内引用的图片，避免被孤儿素材清理误删
      try {
        const trashRefs = await trashStore.collectMediaRefs(book.path);
        for (const ref of trashRefs) {
          if (ref.trim()) out.add(ref.trim());
        }
      } catch {
        // Ignore unreadable trash file
      }
    }

    return Array.from(out);
  }

  /**
   * 扫描当前工作区、各分支暂存草稿与所有活跃分支 tip 提交，检测某章节的外部正文文件与单章小 Git 引用情况，
   * 供废稿箱彻底删除章节时防止误删仍被其他分支或未提交历史引用的资产。
   */
  checkChapterExternalAssetRefs(
    bookDir: string,
    chapterId: string,
    linkedNotePath?: string,
    manuscriptGitId?: string
  ): Promise<ChapterExternalAssetRefs> {
    return this.withBookLock(bookDir, async () => {
      const normBookDir = normalizeVaultPath(bookDir);
      const normNotePath = linkedNotePath?.trim()
        ? normalizeVaultPath(linkedNotePath.trim())
        : undefined;
      const effectiveGitId = manuscriptGitId?.trim() || chapterId.trim();
      const safeGitId = effectiveGitId ? sanitizeFolderSegment(effectiveGitId) : '';

      const noteExists = normNotePath ? await this.adapter.exists(normNotePath) : false;
      const gitMetaPath = safeGitId
        ? joinVaultPath(normBookDir, 'manuscript-git', safeGitId, META_FILE)
        : '';
      const gitMetaBakPath = safeGitId
        ? joinVaultPath(normBookDir, 'manuscript-git', safeGitId, META_BACKUP_FILE)
        : '';
      const gitDirExists =
        Boolean(safeGitId) &&
        ((await this.adapter.exists(gitMetaPath)) || (await this.adapter.exists(gitMetaBakPath)));

      const noteRefBranches = new Set<string>();
      const gitRefBranches = new Set<string>();

      const inspectNovelChapters = (raw: unknown, branchName: string) => {
        if (!raw || typeof raw !== 'object') return;
        const chapters = (raw as Partial<NovelData>).chapters;
        if (!Array.isArray(chapters)) return;
        for (const ch of chapters) {
          if (!ch || typeof ch !== 'object') continue;
          if (normNotePath && typeof ch.linkedNotePath === 'string' && ch.linkedNotePath.trim()) {
            if (normalizeVaultPath(ch.linkedNotePath.trim()) === normNotePath) {
              noteRefBranches.add(branchName);
            }
          }
          if (effectiveGitId) {
            const chGitId =
              (typeof ch.manuscriptGitId === 'string' && ch.manuscriptGitId.trim()) ||
              (typeof ch.id === 'string' ? ch.id.trim() : '');
            if (
              chGitId &&
              (chGitId === effectiveGitId || sanitizeFolderSegment(chGitId) === safeGitId)
            ) {
              gitRefBranches.add(branchName);
            }
          }
        }
      };

      const workingPath = joinVaultPath(normBookDir, WORKING_FILE);
      let parsedWorking: unknown = null;
      if (await this.adapter.exists(workingPath)) {
        try {
          parsedWorking = JSON.parse(await this.adapter.read(workingPath)) as unknown;
        } catch {
          // Ignore malformed working file
        }
      }

      try {
        const meta = await this.readMeta(normBookDir);
        for (const [branchName, commitHash] of Object.entries(meta.branches)) {
          if (commitHash) {
            const cached = this.commitCache.get(this.cacheKey(normBookDir, commitHash));
            if (cached) {
              inspectNovelChapters(cached, branchName);
            } else {
              const commitPath = this.commitFilePath(normBookDir, commitHash);
              if (await this.adapter.exists(commitPath)) {
                try {
                  inspectNovelChapters(
                    JSON.parse(await this.adapter.read(commitPath)) as unknown,
                    branchName
                  );
                } catch {
                  // Ignore malformed commit snapshot
                }
              }
            }
          }

          if (branchName === meta.currentBranch && parsedWorking) {
            inspectNovelChapters(parsedWorking, branchName);
          }

          const draftPath = this.branchDraftFilePath(normBookDir, branchName);
          if (await this.adapter.exists(draftPath)) {
            try {
              inspectNovelChapters(
                JSON.parse(await this.adapter.read(draftPath)) as unknown,
                branchName
              );
            } catch {
              // Ignore malformed draft file
            }
          }
        }
      } catch {
        if (parsedWorking) {
          inspectNovelChapters(parsedWorking, 'main');
        }
      }

      return {
        ...(normNotePath ? { linkedNotePath: normNotePath } : {}),
        noteExists,
        noteReferencedByBranches: Array.from(noteRefBranches),
        manuscriptGitId: effectiveGitId,
        gitDirExists,
        gitReferencedByBranches: Array.from(gitRefBranches),
      };
    });
  }

  async exportMarkdownToVault(
    bookDir: string | null,
    markdown: string,
    suggestedName: string
  ): Promise<string> {
    const safeName = sanitizeFolderSegment(suggestedName.replace(/\.md$/i, '')) + '.md';
    const targetDir = bookDir ? normalizeVaultPath(bookDir) : this.rootFolder;
    await this.ensureDir(targetDir);
    const outPath = joinVaultPath(targetDir, safeName);
    await this.adapter.write(outPath, markdown);
    return outPath;
  }
}
