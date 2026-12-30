import type {
  InkBranchHostAPI,
  InkBranchInspirationBridge,
  InkBranchManuscriptBridge,
  InkBranchWritingLogBridge,
  ObsidianHostBridge,
} from '../types/novel';
import type {
  BookTrashRecord,
  ChapterExternalAssetRefs,
  InkBranchTrashBridge,
  InspirationTrashRecord,
} from '../types/trash';
import { getBrowserManuscriptBridge } from './browserManuscriptBridge';
import { createIndexedDbVaultAdapter } from './indexedDbVaultAdapter';
import { ManuscriptMiniGit } from './manuscriptMiniGit';
import { joinVaultPath, normalizeVaultPath, sanitizeFolderSegment } from './vaultMiniGit';
import { VaultTrashStore } from './vaultTrash';

interface RegisteredHostBridges {
  api?: InkBranchHostAPI;
  inspirations?: InkBranchInspirationBridge;
  obsidian?: ObsidianHostBridge;
  manuscript?: InkBranchManuscriptBridge;
  manuscriptGit?: ManuscriptMiniGit;
  trash?: InkBranchTrashBridge;
  writingLog?: InkBranchWritingLogBridge;
}

type FlushHandler = () => Promise<void> | void;

let registered: RegisteredHostBridges = {};
let registeredOwner: symbol | null = null;
let browserManuscriptGit: ManuscriptMiniGit | null = null;
let browserTrashBridge: InkBranchTrashBridge | null = null;
const flushHandlers = new Set<FlushHandler>();

const BROWSER_INSPIRATION_TRASH_DIR = 'InkBranch/inspirations';

function createBrowserTrashBridge(): InkBranchTrashBridge {
  const store = new VaultTrashStore(createIndexedDbVaultAdapter());
  return {
    loadBookTrash: (bookDir: string) => store.loadRecords<BookTrashRecord>(bookDir),
    saveBookTrash: (bookDir: string, records: BookTrashRecord[]) =>
      store.saveRecords<BookTrashRecord>(bookDir, records),
    loadInspirationTrash: () =>
      store.loadRecords<InspirationTrashRecord>(BROWSER_INSPIRATION_TRASH_DIR),
    saveInspirationTrash: (records: InspirationTrashRecord[]) =>
      store.saveRecords<InspirationTrashRecord>(BROWSER_INSPIRATION_TRASH_DIR, records),
    checkChapterAssetRefs: async (
      _bookDir: string,
      chapterId: string,
      linkedNotePath?: string,
      manuscriptGitId?: string
    ): Promise<ChapterExternalAssetRefs> => {
      const normNotePath = linkedNotePath?.trim()
        ? normalizeVaultPath(linkedNotePath.trim())
        : undefined;
      const effectiveGitId = manuscriptGitId?.trim() || chapterId.trim();
      return {
        ...(normNotePath ? { linkedNotePath: normNotePath } : {}),
        noteExists: false,
        noteReferencedByBranches: [],
        manuscriptGitId: effectiveGitId,
        gitDirExists: false,
        gitReferencedByBranches: [],
      };
    },
    trashManuscriptFile: async () => false,
    removeChapterGitDir: async () => false,
  };
}

/**
 * 在 Obsidian 插件等宿主环境中注册桥接实例，避免向全局 `window` 对象挂载自定义属性。
 * 可选传入 owner symbol，防止旧插件实例异步卸载时误清空新实例的桥接。
 */
export function setHostBridges(bridges: RegisteredHostBridges, owner?: symbol): void {
  registered = { ...bridges };
  registeredOwner = owner ?? null;
}

export function clearHostBridges(owner?: symbol): void {
  if (owner && registeredOwner && registeredOwner !== owner) {
    return;
  }
  registered = {};
  registeredOwner = null;
}

/**
 * 注册在插件卸载或视图关闭前执行的同步/异步落盘回调，返回注销函数。
 */
export function registerBeforeUnloadFlush(handler: FlushHandler): () => void {
  flushHandlers.add(handler);
  return () => {
    flushHandlers.delete(handler);
  };
}

/**
 * 在宿主桥接注销前，立即触发所有挂起的落盘任务并等待其落盘完成。
 */
export async function flushRegisteredHostHandlers(): Promise<void> {
  const snapshot = Array.from(flushHandlers);
  if (snapshot.length === 0) return;
  await Promise.allSettled(
    snapshot.map(async (fn) => {
      await fn();
    })
  );
}

export function getHostAPI(): InkBranchHostAPI | undefined {
  if (registered.api) return registered.api;
  if (typeof window !== 'undefined' && window.inkbranchAPI) {
    return window.inkbranchAPI;
  }
  return undefined;
}

export function getHostInspirations(): InkBranchInspirationBridge | undefined {
  if (registered.inspirations) return registered.inspirations;
  if (typeof window !== 'undefined' && window.inkbranchInspirations) {
    return window.inkbranchInspirations;
  }
  return undefined;
}

export function getObsidianHost(): ObsidianHostBridge | undefined {
  if (registered.obsidian) return registered.obsidian;
  if (typeof window !== 'undefined' && window.inkbranchObsidian) {
    return window.inkbranchObsidian;
  }
  return undefined;
}

export function getManuscriptBridge(): InkBranchManuscriptBridge {
  if (registered.manuscript) return registered.manuscript;
  return getBrowserManuscriptBridge();
}

export function getManuscriptGit(): ManuscriptMiniGit {
  if (registered.manuscriptGit) return registered.manuscriptGit;
  if (!browserManuscriptGit) {
    browserManuscriptGit = new ManuscriptMiniGit(createIndexedDbVaultAdapter());
  }
  return browserManuscriptGit;
}

export function getTrashBridge(): InkBranchTrashBridge {
  if (registered.trash) return registered.trash;
  if (!browserTrashBridge) {
    browserTrashBridge = createBrowserTrashBridge();
  }
  return browserTrashBridge;
}

export function getWritingLogBridge(): InkBranchWritingLogBridge | undefined {
  return registered.writingLog;
}

export function resolveBookTrashDir(
  projectPath: string | null | undefined,
  bookTitle: string
): string {
  const trimmedProjectPath = projectPath?.trim();
  if (trimmedProjectPath) {
    return trimmedProjectPath;
  }
  return joinVaultPath('InkBranch', sanitizeFolderSegment(bookTitle || '未命名作品'));
}

export function resolveChapterGitRepoDir(
  projectPath: string | null | undefined,
  bookTitle: string,
  chapterId: string
): string {
  const trimmedProjectPath = projectPath?.trim();
  const safeChapterId = sanitizeFolderSegment(chapterId);
  if (trimmedProjectPath) {
    return joinVaultPath(trimmedProjectPath, 'manuscript-git', safeChapterId);
  }
  return joinVaultPath(
    'InkBranch',
    sanitizeFolderSegment(bookTitle || '未命名作品'),
    'manuscript-git',
    safeChapterId
  );
}

export function isRunningInObsidian(): boolean {
  const api = getHostAPI();
  const obs = getObsidianHost();
  return Boolean(api?.isObsidian || obs?.isObsidian);
}

/**
 * In Obsidian, returns true only when InkBranch is the currently active view
 * (checked via the official `workspace.getActiveViewOfType`, never the deprecated `activeLeaf`).
 * Outside Obsidian, returns true.
 */
export function isObsidianViewActive(): boolean {
  const obs = getObsidianHost();
  if (!obs) return true;
  if (typeof obs.isActiveView === 'function') {
    return obs.isActiveView();
  }
  return true;
}
