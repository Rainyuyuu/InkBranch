import type {
  InkBranchManuscriptBridge,
  ManuscriptFileSnapshot,
  ManuscriptRenameResult,
  ManuscriptWriteResult,
} from '../types/novel';
import { countBodyWords } from './frontmatter';
import { joinVaultPath, normalizeVaultPath, sanitizeFolderSegment } from './vaultMiniGit';

interface StoredManuscriptRecord {
  path: string;
  content: string;
  mtime: number;
}

const IDB_NAME = 'inkbranch_manuscripts_v1';
const IDB_STORE = 'files';
const IDB_VERSION = 1;
const DEFAULT_DRAFTS_FOLDER = '小说正文';

function splitStemAndExt(normPath: string): { stem: string; ext: string } {
  const dotIdx = normPath.lastIndexOf('.');
  const slashIdx = normPath.lastIndexOf('/');
  if (dotIdx > slashIdx) {
    return { stem: normPath.slice(0, dotIdx), ext: normPath.slice(dotIdx) };
  }
  return { stem: normPath, ext: '' };
}

/**
 * 创建浏览器预览模式的正文桥接实现：
 * - 优先使用 IndexedDB（数据库 `inkbranch_manuscripts_v1`，对象库 `files`）；
 * - 若 IndexedDB 不可用（无痕模式 / Node 单测环境），静默降级为进程内 Map；
 * - 严禁访问 `localStorage`。
 */
export function createBrowserManuscriptBridge(options?: {
  forceMemoryOnly?: boolean;
}): InkBranchManuscriptBridge {
  const memoryStore = new Map<string, StoredManuscriptRecord>();
  const fileLocks = new Map<string, Promise<unknown>>();
  let idbDisabled = Boolean(options?.forceMemoryOnly) || typeof indexedDB === 'undefined';
  let dbPromise: Promise<IDBDatabase | null> | null = null;

  const openDb = (): Promise<IDBDatabase | null> => {
    if (idbDisabled) return Promise.resolve(null);
    if (dbPromise) return dbPromise;

    dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE, { keyPath: 'path' });
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onversionchange = () => {
            db.close();
            dbPromise = null;
          };
          resolve(db);
        };
        req.onerror = () => {
          idbDisabled = true;
          dbPromise = null;
          resolve(null);
        };
        req.onblocked = () => {
          idbDisabled = true;
          dbPromise = null;
          resolve(null);
        };
      } catch {
        idbDisabled = true;
        dbPromise = null;
        resolve(null);
      }
    });

    return dbPromise;
  };

  const getRecord = async (normPath: string): Promise<StoredManuscriptRecord | null> => {
    const db = await openDb();
    if (!db) {
      return memoryStore.get(normPath) ?? null;
    }
    return new Promise<StoredManuscriptRecord | null>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const req = store.get(normPath);
        req.onsuccess = () => {
          const res = req.result as StoredManuscriptRecord | undefined;
          resolve(res ?? null);
        };
        req.onerror = () => {
          resolve(memoryStore.get(normPath) ?? null);
        };
      } catch {
        idbDisabled = true;
        dbPromise = null;
        resolve(memoryStore.get(normPath) ?? null);
      }
    });
  };

  const putRecord = async (record: StoredManuscriptRecord): Promise<void> => {
    memoryStore.set(record.path, record);
    const db = await openDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        store.put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        idbDisabled = true;
        dbPromise = null;
        resolve();
      }
    });
  };

  const deleteRecord = async (normPath: string): Promise<void> => {
    memoryStore.delete(normPath);
    const db = await openDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        store.delete(normPath);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        idbDisabled = true;
        dbPromise = null;
        resolve();
      }
    });
  };

  const withFileLock = async <T>(normPath: string, task: () => Promise<T>): Promise<T> => {
    const prev = fileLocks.get(normPath) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chain = prev.then(() => gate);
    fileLocks.set(normPath, chain);
    await prev;
    try {
      return await task();
    } finally {
      release();
      if (fileLocks.get(normPath) === chain) {
        fileLocks.delete(normPath);
      }
    }
  };

  const withFileLocks = async <T>(paths: string[], task: () => Promise<T>): Promise<T> => {
    const sorted = Array.from(new Set(paths.filter(Boolean))).sort();
    const run = (idx: number): Promise<T> => {
      if (idx >= sorted.length) return task();
      return withFileLock(sorted[idx], () => run(idx + 1));
    };
    return run(0);
  };

  const resolveDefaultChapterPath: InkBranchManuscriptBridge['resolveDefaultChapterPath'] = ({
    bookTitle,
    chapterTitle,
    branchSuffix,
  }) => {
    const safeBook = sanitizeFolderSegment(bookTitle?.trim() || '未命名作品');
    const safeChapter = sanitizeFolderSegment(chapterTitle?.trim() || '未命名章节');
    const trimmedSuffix = branchSuffix?.trim();
    const fileName = trimmedSuffix
      ? `${safeChapter} [${sanitizeFolderSegment(trimmedSuffix)}].md`
      : `${safeChapter}.md`;
    return joinVaultPath(DEFAULT_DRAFTS_FOLDER, safeBook, fileName);
  };

  const readManuscript = async (path: string): Promise<ManuscriptFileSnapshot> => {
    const norm = normalizeVaultPath(path);
    if (!norm) {
      return { path: '', content: '', mtime: 0, exists: false };
    }
    const rec = await getRecord(norm);
    if (!rec) {
      return { path: norm, content: '', mtime: 0, exists: false };
    }
    return {
      path: norm,
      content: rec.content,
      mtime: rec.mtime,
      exists: true,
    };
  };

  const writeManuscript: InkBranchManuscriptBridge['writeManuscript'] = async ({
    path,
    content,
    expectedMtime,
    expectedContent,
    forceOverwrite,
  }): Promise<ManuscriptWriteResult> => {
    const norm = normalizeVaultPath(path);
    return withFileLock(norm, async () => {
      const existing = await getRecord(norm);
      if (existing && !forceOverwrite && expectedMtime !== undefined) {
        if (existing.mtime !== expectedMtime) {
          if (expectedContent === undefined || existing.content !== expectedContent) {
            return {
              path: norm,
              mtime: existing.mtime,
              conflict: {
                diskContent: existing.content,
                diskMtime: existing.mtime,
              },
            };
          }
        }
      }
      const nextMtime = Math.max(Date.now(), (existing?.mtime ?? 0) + 1);
      await putRecord({ path: norm, content, mtime: nextMtime });
      return { path: norm, mtime: nextMtime };
    });
  };

  const copyManuscript: InkBranchManuscriptBridge['copyManuscript'] = async (
    sourcePath,
    targetPath,
    fallbackContent
  ): Promise<string> => {
    const normSource = normalizeVaultPath(sourcePath);
    const normTargetBase = normalizeVaultPath(targetPath);
    const srcRec = normSource ? await getRecord(normSource) : null;
    const content = srcRec ? srcRec.content : (fallbackContent ?? '');

    let finalTarget = normTargetBase;
    const { stem, ext } = splitStemAndExt(normTargetBase);
    let counter = 2;
    while (await getRecord(finalTarget)) {
      finalTarget = normalizeVaultPath(`${stem} (${counter})${ext}`);
      counter += 1;
    }

    await withFileLock(finalTarget, async () => {
      const mtime = Date.now();
      await putRecord({ path: finalTarget, content, mtime });
    });

    return finalTarget;
  };

  const renameManuscript: NonNullable<InkBranchManuscriptBridge['renameManuscript']> = async (
    oldPath,
    newPath,
    options
  ): Promise<ManuscriptRenameResult> => {
    const normOld = normalizeVaultPath(oldPath);
    const normNew = normalizeVaultPath(newPath);
    if (!normOld || !normNew) {
      return { ok: false, error: '无效的文件路径' };
    }
    if (normOld === normNew) {
      return { ok: true, path: normNew };
    }

    const allowAutoSuffix = options?.allowAutoSuffix !== false;
    const { stem, ext } = splitStemAndExt(normNew);
    let candidate = normNew;
    let counter = 2;

    for (let attempt = 0; attempt < 1000; attempt += 1) {
      const outcome = await withFileLocks([normOld, candidate], async (): Promise<
        { retry: true } | { retry: false; result: ManuscriptRenameResult }
      > => {
        const srcRec = await getRecord(normOld);
        if (!srcRec) {
          return { retry: false, result: { ok: false, error: 'NOT_FOUND' } };
        }
        const existingTarget = await getRecord(candidate);
        if (existingTarget) {
          if (!allowAutoSuffix) {
            return {
              retry: false,
              result: { ok: false, conflict: true, error: '目标文件已存在' },
            };
          }
          return { retry: true };
        }
        await putRecord({
          path: candidate,
          content: srcRec.content,
          mtime: srcRec.mtime,
        });
        await deleteRecord(normOld);
        return { retry: false, result: { ok: true, path: candidate } };
      });

      if (!outcome.retry) {
        return outcome.result;
      }

      candidate = normalizeVaultPath(`${stem} (${counter})${ext}`);
      counter += 1;
      if (candidate === normOld) {
        return { ok: true, path: normOld };
      }
    }

    return { ok: false, conflict: true, error: '目标文件名冲突次数过多' };
  };

  const statManuscripts: InkBranchManuscriptBridge['statManuscripts'] = async (paths) => {
    const result: Record<string, { exists: boolean; mtime: number; wordCount: number }> = {};
    for (const rawPath of paths) {
      const norm = normalizeVaultPath(rawPath);
      if (!norm) {
        result[rawPath] = { exists: false, mtime: 0, wordCount: 0 };
        continue;
      }
      const rec = await getRecord(norm);
      if (!rec) {
        result[rawPath] = { exists: false, mtime: 0, wordCount: 0 };
        continue;
      }
      result[rawPath] = {
        exists: true,
        mtime: rec.mtime,
        wordCount: countBodyWords(rec.content),
      };
    }
    return result;
  };

  return {
    isPersistentVault: false,
    resolveDefaultChapterPath,
    readManuscript,
    writeManuscript,
    copyManuscript,
    renameManuscript,
    statManuscripts,
  };
}

let browserBridgeSingleton: InkBranchManuscriptBridge | null = null;

export function getBrowserManuscriptBridge(): InkBranchManuscriptBridge {
  if (!browserBridgeSingleton) {
    browserBridgeSingleton = createBrowserManuscriptBridge();
  }
  return browserBridgeSingleton;
}
