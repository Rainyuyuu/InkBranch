import {
  DEMO_BASE_NOVEL,
  DEMO_EVALUATIONS,
  buildDarkBranchData,
  buildMainBranchData,
  buildRebellionBranchData,
} from '../data/demoNovel';
import type {
  EvaluationMap,
  InkBranchElectronAPI,
  MergeResult,
  NovelData,
  RepoSnapshot,
} from '../types/novel';
import { virtualGit } from './fallbackGit';
import { getHostAPI, isRunningInObsidian } from './hostBridge';

const LAST_PROJECT_KEY = 'inkbranch_last_project_path';

function getApiToken(): string {
  return (window as unknown as { __INKBRANCH_TOKEN__?: string }).__INKBRANCH_TOKEN__ || '';
}

function buildAuthHeaders(includeJson = true): Record<string, string> {
  const headers: Record<string, string> = {};
  if (includeJson) headers['Content-Type'] = 'application/json';
  const token = getApiToken();
  if (token) headers['X-InkBranch-Token'] = token;
  return headers;
}

async function apiPost<T>(endpoint: string, body: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: buildAuthHeaders(true),
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json?.error || `HTTP ${res.status}`);
  }
  return json as T;
}

function createHttpLocalAPI(defaultDemoPath: string): InkBranchElectronAPI {
  return {
    isElectron: true,
    getDefaultDemoPath: async () => defaultDemoPath,
    selectFolder: async (mode) => {
      const r = await apiPost<{ path: string | null }>('/api/selectFolder', { mode });
      return r.path;
    },
    revealFolder: async (dirPath) => {
      await apiPost('/api/revealFolder', { dirPath });
    },
    openProject: (dirPath, seedData) => apiPost('/api/openProject', { dirPath, seedData }),
    createProject: (dirPath, initialData, initialEvaluations) =>
      apiPost('/api/createProject', { dirPath, initialData, initialEvaluations }),
    createProjectInParent: (parentDir, folderName, initialData) =>
      apiPost('/api/createProjectInParent', { parentDir, folderName, initialData }),
    getRepoState: (dirPath) => apiPost('/api/getRepoState', { dirPath }),
    saveWorkingData: (dirPath, data) => apiPost('/api/saveWorkingData', { dirPath, data }),
    saveEvaluations: async (dirPath, evaluations) => {
      await apiPost('/api/saveEvaluations', { dirPath, evaluations });
    },
    commit: (dirPath, message, data) => apiPost('/api/commit', { dirPath, message, data }),
    createBranch: (dirPath, branchName, fromRef, dataToCommit) =>
      apiPost('/api/createBranch', { dirPath, branchName, fromRef, dataToCommit }),
    checkoutBranch: (dirPath, branchName, discardChanges) =>
      apiPost('/api/checkoutBranch', { dirPath, branchName, discardChanges }),
    deleteBranch: (dirPath, branchName) => apiPost('/api/deleteBranch', { dirPath, branchName }),
    mergeBranch: (dirPath, sourceBranch) => apiPost('/api/mergeBranch', { dirPath, sourceBranch }),
    readRefData: (dirPath, ref) => apiPost('/api/readRefData', { dirPath, ref }),
    discardChanges: (dirPath) => apiPost('/api/discardChanges', { dirPath }),
    exportMarkdown: async (dirPath, markdown, suggestedName) => {
      const r = await apiPost<{ path: string | null }>('/api/exportMarkdown', {
        dirPath,
        markdown,
        suggestedName,
      });
      return r.path;
    },
    saveAsset: async (dirPath, fileName, dataBase64) => {
      const r = await apiPost<{ relativePath: string }>('/api/saveAsset', {
        dirPath,
        fileName,
        dataBase64,
      });
      return r.relativePath;
    },
  };
}

let activeBackend: InkBranchElectronAPI | null = null;

async function detectBackend(): Promise<InkBranchElectronAPI | null> {
  const hostApi = getHostAPI();
  if (hostApi) {
    activeBackend = hostApi;
    return activeBackend;
  }
  if (activeBackend) return activeBackend;
  try {
    const res = await fetch('/api/health', {
      cache: 'no-store',
      headers: buildAuthHeaders(false),
    });
    if (res.ok) {
      const info = (await res.json()) as { ok?: boolean; defaultDemoPath?: string };
      if (info.ok && info.defaultDemoPath) {
        activeBackend = createHttpLocalAPI(info.defaultDemoPath);
        return activeBackend;
      }
    }
  } catch {
    // Pure static preview without local backend
  }
  return null;
}

async function seedLocalDemoRepo(api: InkBranchElectronAPI, dirPath: string): Promise<RepoSnapshot> {
  try {
    return await api.openProject(dirPath);
  } catch {
    await api.createProject(dirPath, DEMO_BASE_NOVEL, DEMO_EVALUATIONS);
    await api.commit(dirPath, '主线终局：逆摆共鸣打破抽时阀，救赎收束', buildMainBranchData());
    await api.createBranch(dirPath, 'alt/dark-clockwork', 'HEAD~1');
    await api.commit(dirPath, '暗黑线尝试：引入活体锚点与四十年闭环悲剧', buildDarkBranchData());
    await api.createBranch(dirPath, 'alt/rebellion', 'HEAD~1');
    await api.commit(dirPath, '群像反叛线：锈锚起义毁钟，开启外海续篇', buildRebellionBranchData());
    return api.checkoutBranch(dirPath, 'main', true);
  }
}

export const repoClient = {
  isElectron(): boolean {
    return Boolean(activeBackend || getHostAPI()?.isElectron);
  },

  isObsidian(): boolean {
    return isRunningInObsidian();
  },

  async listObsidianBooks(): Promise<{ path: string; name: string }[]> {
    const api = await detectBackend();
    if (api?.listVaultBooks) {
      return api.listVaultBooks();
    }
    return [];
  },

  async initialize(): Promise<RepoSnapshot> {
    const api = await detectBackend();
    if (api) {
      try {
        const lastPath = localStorage.getItem(LAST_PROJECT_KEY);
        if (lastPath) {
          try {
            return await api.openProject(lastPath);
          } catch {
            localStorage.removeItem(LAST_PROJECT_KEY);
          }
        }
        const demoPath = await api.getDefaultDemoPath();
        const snap = await seedLocalDemoRepo(api, demoPath);
        localStorage.setItem(LAST_PROJECT_KEY, demoPath);
        return snap;
      } catch (err) {
        console.error('Local repo initialize failed, falling back to virtual store:', err);
        return { ...virtualGit.getState(), isElectron: true };
      }
    }
    return virtualGit.getState();
  },

  async selectFolder(mode: 'open' | 'create' = 'open'): Promise<string | null> {
    const api = await detectBackend();
    if (!api) return null;
    return api.selectFolder(mode);
  },

  async revealFolder(dirPath: string): Promise<void> {
    const api = await detectBackend();
    if (api) await api.revealFolder(dirPath);
  },

  async openVaultAtPath(dirPath: string, seedIfMissing?: NovelData): Promise<RepoSnapshot> {
    const api = await detectBackend();
    if (!api) throw new Error('当前非本地桌面模式，无法打开本地目录');
    const snap = await api.openProject(dirPath, seedIfMissing);
    localStorage.setItem(LAST_PROJECT_KEY, snap.projectPath ?? dirPath);
    return snap;
  },

  async openDemoVault(): Promise<RepoSnapshot> {
    const api = await detectBackend();
    if (!api) return virtualGit.resetToDemo();
    const demoPath = await api.getDefaultDemoPath();
    const snap = await seedLocalDemoRepo(api, demoPath);
    localStorage.setItem(LAST_PROJECT_KEY, demoPath);
    return snap;
  },

  async openLocalFolder(seedFactory?: (folderName: string) => NovelData): Promise<RepoSnapshot | null> {
    const api = await detectBackend();
    if (!api) return null;
    const folder = await api.selectFolder('open');
    if (!folder) return null;
    const baseName = folder.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || '未命名作品';
    const snap = await api.openProject(folder, seedFactory ? seedFactory(baseName) : undefined);
    localStorage.setItem(LAST_PROJECT_KEY, folder);
    return snap;
  },

  async createVaultInParent(parentDir: string, title: string, initialData: NovelData): Promise<RepoSnapshot> {
    const api = await detectBackend();
    if (api && api.createProjectInParent) {
      const snap = await api.createProjectInParent(parentDir, title, initialData);
      if (snap.projectPath) localStorage.setItem(LAST_PROJECT_KEY, snap.projectPath);
      return snap;
    }
    return virtualGit.createNewProject(initialData);
  },

  async createNewProject(initialData: NovelData): Promise<RepoSnapshot | null> {
    const api = await detectBackend();
    if (api) {
      if (api.isObsidian && api.createProjectInParent) {
        const root = api.getRootFolder ? api.getRootFolder() : 'InkBranch';
        const snap = await api.createProjectInParent(
          root,
          initialData.meta.title || '新作品',
          initialData
        );
        if (snap.projectPath) localStorage.setItem(LAST_PROJECT_KEY, snap.projectPath);
        return snap;
      }
      const folder = await api.selectFolder('create');
      if (!folder) return null;
      const snap = await api.createProject(folder, initialData, {});
      localStorage.setItem(LAST_PROJECT_KEY, folder);
      return snap;
    }
    return virtualGit.createNewProject(initialData);
  },

  async saveWorkingData(projectPath: string | null, data: NovelData): Promise<{ isDirty: boolean }> {
    const api = await detectBackend();
    if (api && projectPath) {
      return api.saveWorkingData(projectPath, data);
    }
    return virtualGit.saveWorkingData(data);
  },

  async saveEvaluations(projectPath: string | null, evaluations: EvaluationMap): Promise<void> {
    const api = await detectBackend();
    if (api && projectPath) {
      return api.saveEvaluations(projectPath, evaluations);
    }
    virtualGit.saveEvaluations(evaluations);
  },

  async commit(projectPath: string | null, message: string, data: NovelData): Promise<RepoSnapshot> {
    const api = await detectBackend();
    if (api && projectPath) {
      return api.commit(projectPath, message, data);
    }
    return virtualGit.commit(message, data);
  },

  async createBranch(
    projectPath: string | null,
    branchName: string,
    fromRef?: string,
    dataToCommit?: { data: NovelData; message: string }
  ): Promise<RepoSnapshot> {
    const api = await detectBackend();
    if (api && projectPath) {
      return api.createBranch(projectPath, branchName, fromRef, dataToCommit);
    }
    return virtualGit.createBranch(branchName, fromRef, dataToCommit);
  },

  async checkoutBranch(
    projectPath: string | null,
    branchName: string,
    discardChanges = false
  ): Promise<RepoSnapshot> {
    const api = await detectBackend();
    if (api && projectPath) {
      return api.checkoutBranch(projectPath, branchName, discardChanges);
    }
    return virtualGit.checkoutBranch(branchName);
  },

  async deleteBranch(projectPath: string | null, branchName: string): Promise<RepoSnapshot> {
    const api = await detectBackend();
    if (api && projectPath) {
      return api.deleteBranch(projectPath, branchName);
    }
    return virtualGit.deleteBranch(branchName);
  },

  async mergeBranch(
    projectPath: string | null,
    sourceBranch: string
  ): Promise<{ result: MergeResult; snapshot: RepoSnapshot }> {
    const api = await detectBackend();
    if (api && projectPath) {
      return api.mergeBranch(projectPath, sourceBranch);
    }
    return virtualGit.mergeBranch(sourceBranch);
  },

  async readRefData(projectPath: string | null, ref: string): Promise<NovelData> {
    const api = await detectBackend();
    if (api && projectPath) {
      return api.readRefData(projectPath, ref);
    }
    return virtualGit.readRefData(ref);
  },

  async discardChanges(projectPath: string | null): Promise<RepoSnapshot> {
    const api = await detectBackend();
    if (api && projectPath) {
      return api.discardChanges(projectPath);
    }
    return virtualGit.discardChanges();
  },

  async exportMarkdown(
    projectPath: string | null,
    markdown: string,
    suggestedName: string
  ): Promise<string | null> {
    const api = await detectBackend();
    if (api) {
      return api.exportMarkdown(projectPath, markdown, suggestedName);
    }
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = suggestedName;
    a.click();
    URL.revokeObjectURL(url);
    return suggestedName;
  },

  async saveImageAsset(projectPath: string | null, file: File): Promise<string> {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('读取图片失败'));
      reader.readAsDataURL(file);
    });
    const api = await detectBackend();
    if (api && api.saveAsset && projectPath) {
      return api.saveAsset(projectPath, file.name, dataUrl);
    }
    return dataUrl;
  },

  resolveAssetUrl(projectPath: string | null, ref?: string): string {
    if (!ref) return '';
    if (ref.startsWith('data:') || ref.startsWith('http://') || ref.startsWith('https://') || ref.startsWith('blob:')) {
      return ref;
    }
    const hostApi = getHostAPI();
    if (projectPath && hostApi?.resolveAssetUrl) {
      return hostApi.resolveAssetUrl(projectPath, ref);
    }
    if (projectPath) {
      const token = getApiToken();
      const tokenParam = token ? `&token=${encodeURIComponent(token)}` : '';
      return `/api/asset?dir=${encodeURIComponent(projectPath)}&file=${encodeURIComponent(ref)}${tokenParam}`;
    }
    return ref;
  },
};
