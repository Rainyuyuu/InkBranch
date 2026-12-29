import { normalizeVaultPath } from './vaultMiniGit';
import type { VaultAdapterLike } from './vaultMiniGit';

const DEFAULT_DB_NAME = 'inkbranch_manuscript_git_v1';
const STORE_NAME = 'entries';
const DB_VERSION = 1;

interface StoredEntry {
  path: string;
  kind: 'file' | 'folder' | 'binary';
  text?: string;
  binary?: ArrayBuffer;
  updatedAt: number;
}

function parentFolderPaths(normPath: string): string[] {
  const parts = normPath.split('/').filter(Boolean);
  const parents: string[] = [];
  let acc = '';
  for (let i = 0; i < parts.length - 1; i += 1) {
    acc = acc ? `${acc}/${parts[i]}` : parts[i];
    parents.push(acc);
  }
  return parents;
}

function selfAndParentFolderPaths(normPath: string): string[] {
  const parts = normPath.split('/').filter(Boolean);
  const paths: string[] = [];
  let acc = '';
  for (const part of parts) {
    acc = acc ? `${acc}/${part}` : part;
    paths.push(acc);
  }
  return paths;
}

function listFromEntries(
  dirNorm: string,
  entries: Iterable<StoredEntry>
): { files: string[]; folders: string[] } {
  const fileSet = new Set<string>();
  const folderSet = new Set<string>();
  const prefix = dirNorm ? `${dirNorm}/` : '';

  for (const entry of entries) {
    const p = entry.path;
    if (!p || p === dirNorm) continue;
    if (prefix && !p.startsWith(prefix)) continue;

    const rest = prefix ? p.slice(prefix.length) : p;
    if (!rest) continue;

    const slashIdx = rest.indexOf('/');
    if (slashIdx >= 0) {
      const childFolder = prefix ? `${prefix}${rest.slice(0, slashIdx)}` : rest.slice(0, slashIdx);
      folderSet.add(childFolder);
    } else if (entry.kind === 'folder') {
      folderSet.add(p);
    } else {
      fileSet.add(p);
    }
  }

  return {
    files: Array.from(fileSet).sort(),
    folders: Array.from(folderSet).sort(),
  };
}

/**
 * 纯内存 VaultAdapterLike（供单测及 IndexedDB 不可用时的透明降级使用）。
 */
export function createMemoryVaultAdapter(): VaultAdapterLike {
  const store = new Map<string, StoredEntry>();

  const ensureParents = (normPath: string) => {
    for (const dir of parentFolderPaths(normPath)) {
      if (!store.has(dir)) {
        store.set(dir, { path: dir, kind: 'folder', updatedAt: Date.now() });
      }
    }
  };

  return {
    async exists(normalizedPath: string): Promise<boolean> {
      const norm = normalizeVaultPath(normalizedPath);
      if (!norm) return true;
      return store.has(norm);
    },

    async read(normalizedPath: string): Promise<string> {
      const norm = normalizeVaultPath(normalizedPath);
      const entry = store.get(norm);
      if (!entry || entry.kind !== 'file') {
        throw new Error(`文件不存在：${norm}`);
      }
      return entry.text ?? '';
    },

    async write(normalizedPath: string, data: string): Promise<void> {
      const norm = normalizeVaultPath(normalizedPath);
      if (!norm) throw new Error('文件路径不能为空');
      ensureParents(norm);
      store.set(norm, { path: norm, kind: 'file', text: data, updatedAt: Date.now() });
    },

    async writeBinary(normalizedPath: string, data: ArrayBuffer): Promise<void> {
      const norm = normalizeVaultPath(normalizedPath);
      if (!norm) throw new Error('文件路径不能为空');
      ensureParents(norm);
      store.set(norm, {
        path: norm,
        kind: 'binary',
        binary: data.slice(0),
        updatedAt: Date.now(),
      });
    },

    async mkdir(normalizedPath: string): Promise<void> {
      const norm = normalizeVaultPath(normalizedPath);
      if (!norm) return;
      for (const dir of selfAndParentFolderPaths(norm)) {
        if (!store.has(dir)) {
          store.set(dir, { path: dir, kind: 'folder', updatedAt: Date.now() });
        }
      }
    },

    async list(normalizedPath: string): Promise<{ files: string[]; folders: string[] }> {
      const norm = normalizeVaultPath(normalizedPath);
      return listFromEntries(norm, store.values());
    },

    async remove(normalizedPath: string): Promise<void> {
      const norm = normalizeVaultPath(normalizedPath);
      if (!norm) return;
      store.delete(norm);
      const prefix = `${norm}/`;
      for (const key of Array.from(store.keys())) {
        if (key.startsWith(prefix)) store.delete(key);
      }
    },

    async rename(normalizedPath: string, normalizedNewPath: string): Promise<void> {
      const oldNorm = normalizeVaultPath(normalizedPath);
      const newNorm = normalizeVaultPath(normalizedNewPath);
      if (!oldNorm || !newNorm || oldNorm === newNorm) return;

      ensureParents(newNorm);
      const prefix = `${oldNorm}/`;
      const moves: Array<[string, StoredEntry]> = [];
      for (const [key, entry] of store.entries()) {
        if (key === oldNorm) {
          moves.push([newNorm, { ...entry, path: newNorm, updatedAt: Date.now() }]);
        } else if (key.startsWith(prefix)) {
          const nextPath = `${newNorm}/${key.slice(prefix.length)}`;
          moves.push([nextPath, { ...entry, path: nextPath, updatedAt: Date.now() }]);
        }
      }
      if (moves.length === 0) return;

      store.delete(oldNorm);
      for (const key of Array.from(store.keys())) {
        if (key.startsWith(prefix)) store.delete(key);
      }
      for (const [nextPath, entry] of moves) {
        store.set(nextPath, entry);
      }
    },

    getResourcePath(normalizedPath: string): string {
      return normalizeVaultPath(normalizedPath);
    },
  };
}

function idbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function idbTransactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function openIndexedDb(dbName: string): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined' || indexedDB === null) {
    return Promise.resolve(null);
  }
  return new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(dbName, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'path' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export interface IndexedDbVaultAdapterOptions {
  dbName?: string;
}

/**
 * 基于 IndexedDB（默认库 `inkbranch_manuscript_git_v1`）的 `VaultAdapterLike` 实现：
 * - 供 Web 预览模式的 `ManuscriptMiniGit` 持久化单章提交历史、分支与草稿；
 * - 无痕模式 / Node 单测 / IndexedDB 受限时自动无感降级到内存 Map；
 * - 零 localStorage、零 innerHTML、零 Node 依赖。
 */
export function createIndexedDbVaultAdapter(
  options?: IndexedDbVaultAdapterOptions
): VaultAdapterLike {
  const dbName = options?.dbName?.trim() || DEFAULT_DB_NAME;
  const memoryFallback = createMemoryVaultAdapter();
  let dbPromise: Promise<IDBDatabase | null> | null = null;
  let forceMemory = false;

  const getDb = async (): Promise<IDBDatabase | null> => {
    if (forceMemory) return null;
    if (!dbPromise) {
      dbPromise = openIndexedDb(dbName).then((db) => {
        if (!db) forceMemory = true;
        return db;
      });
    }
    return dbPromise;
  };

  const withFallback = async <T>(
    idbOp: (db: IDBDatabase) => Promise<T>,
    memOp: () => Promise<T>
  ): Promise<T> => {
    const db = await getDb();
    if (!db) return memOp();
    try {
      return await idbOp(db);
    } catch (err) {
      // 保留业务语义错误（如“文件不存在”），仅在 IDB 底层失效时降级
      if (err instanceof Error && err.message.startsWith('文件不存在：')) {
        throw err;
      }
      forceMemory = true;
      return memOp();
    }
  };

  const putParentsInTx = (store: IDBObjectStore, dirs: string[]): void => {
    const now = Date.now();
    for (const dir of dirs) {
      const checkReq = store.getKey(dir);
      checkReq.onsuccess = () => {
        if (checkReq.result === undefined) {
          store.put({ path: dir, kind: 'folder', updatedAt: now } satisfies StoredEntry);
        }
      };
    }
  };

  return {
    exists(normalizedPath: string): Promise<boolean> {
      const norm = normalizeVaultPath(normalizedPath);
      if (!norm) return Promise.resolve(true);
      return withFallback(
        async (db) => {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const key = await idbRequest(tx.objectStore(STORE_NAME).getKey(norm));
          return key !== undefined;
        },
        () => memoryFallback.exists(norm)
      );
    },

    read(normalizedPath: string): Promise<string> {
      const norm = normalizeVaultPath(normalizedPath);
      return withFallback(
        async (db) => {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const entry = (await idbRequest(
            tx.objectStore(STORE_NAME).get(norm)
          )) as StoredEntry | undefined;
          if (!entry || entry.kind !== 'file') {
            throw new Error(`文件不存在：${norm}`);
          }
          return entry.text ?? '';
        },
        () => memoryFallback.read(norm)
      );
    },

    write(normalizedPath: string, data: string): Promise<void> {
      const norm = normalizeVaultPath(normalizedPath);
      if (!norm) return Promise.reject(new Error('文件路径不能为空'));
      return withFallback(
        async (db) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          putParentsInTx(store, parentFolderPaths(norm));
          store.put({
            path: norm,
            kind: 'file',
            text: data,
            updatedAt: Date.now(),
          } satisfies StoredEntry);
          await idbTransactionDone(tx);
        },
        () => memoryFallback.write(norm, data)
      );
    },

    writeBinary(normalizedPath: string, data: ArrayBuffer): Promise<void> {
      const norm = normalizeVaultPath(normalizedPath);
      if (!norm) return Promise.reject(new Error('文件路径不能为空'));
      return withFallback(
        async (db) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          putParentsInTx(store, parentFolderPaths(norm));
          store.put({
            path: norm,
            kind: 'binary',
            binary: data.slice(0),
            updatedAt: Date.now(),
          } satisfies StoredEntry);
          await idbTransactionDone(tx);
        },
        () => memoryFallback.writeBinary(norm, data)
      );
    },

    mkdir(normalizedPath: string): Promise<void> {
      const norm = normalizeVaultPath(normalizedPath);
      if (!norm) return Promise.resolve();
      return withFallback(
        async (db) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          putParentsInTx(store, selfAndParentFolderPaths(norm));
          await idbTransactionDone(tx);
        },
        () => memoryFallback.mkdir(norm)
      );
    },

    list(normalizedPath: string): Promise<{ files: string[]; folders: string[] }> {
      const norm = normalizeVaultPath(normalizedPath);
      return withFallback(
        async (db) => {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const all = (await idbRequest(
            tx.objectStore(STORE_NAME).getAll()
          )) as StoredEntry[];
          return listFromEntries(norm, all);
        },
        () => memoryFallback.list(norm)
      );
    },

    remove(normalizedPath: string): Promise<void> {
      const norm = normalizeVaultPath(normalizedPath);
      if (!norm) return Promise.resolve();
      return withFallback(
        async (db) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          const keys = (await idbRequest(store.getAllKeys())) as string[];
          const prefix = `${norm}/`;
          for (const key of keys) {
            if (key === norm || key.startsWith(prefix)) {
              store.delete(key);
            }
          }
          await idbTransactionDone(tx);
        },
        () => memoryFallback.remove(norm)
      );
    },

    rename(normalizedPath: string, normalizedNewPath: string): Promise<void> {
      const oldNorm = normalizeVaultPath(normalizedPath);
      const newNorm = normalizeVaultPath(normalizedNewPath);
      if (!oldNorm || !newNorm || oldNorm === newNorm) return Promise.resolve();
      return withFallback(
        async (db) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          const all = (await idbRequest(store.getAll())) as StoredEntry[];
          const prefix = `${oldNorm}/`;
          const now = Date.now();
          let movedAny = false;
          for (const entry of all) {
            if (entry.path === oldNorm) {
              movedAny = true;
              store.delete(oldNorm);
              store.put({ ...entry, path: newNorm, updatedAt: now } satisfies StoredEntry);
            } else if (entry.path.startsWith(prefix)) {
              movedAny = true;
              const nextPath = `${newNorm}/${entry.path.slice(prefix.length)}`;
              store.delete(entry.path);
              store.put({ ...entry, path: nextPath, updatedAt: now } satisfies StoredEntry);
            }
          }
          if (movedAny) {
            putParentsInTx(store, parentFolderPaths(newNorm));
          }
          await idbTransactionDone(tx);
        },
        () => memoryFallback.rename!(oldNorm, newNorm)
      );
    },

    getResourcePath(normalizedPath: string): string {
      return normalizeVaultPath(normalizedPath);
    },
  };
}
