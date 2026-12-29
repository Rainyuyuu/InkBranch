import {
  DEMO_BASE_NOVEL,
  DEMO_EVALUATIONS,
  buildDarkBranchData,
  buildMainBranchData,
  buildRebellionBranchData,
} from '../data/demoNovel';
import type {
  EvaluationMap,
  InkBranchHostAPI,
  MergeResult,
  NovelData,
  RepoSnapshot,
} from '../types/novel';
import { virtualGit } from './fallbackGit';
import { getHostAPI, getObsidianHost, isRunningInObsidian } from './hostBridge';
import { loadVaultStorage, removeVaultStorage, saveVaultStorage } from './storage';

const LAST_PROJECT_KEY = 'inkbranch_last_project_path';

function detectBackend(): InkBranchHostAPI | null {
  return getHostAPI() ?? null;
}

async function seedLocalDemoRepo(api: InkBranchHostAPI, dirPath: string): Promise<RepoSnapshot> {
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
  hasHostBackend(): boolean {
    return Boolean(getHostAPI()?.hasHostBackend);
  },

  isObsidian(): boolean {
    return isRunningInObsidian();
  },

  async listObsidianBooks(): Promise<{ path: string; name: string }[]> {
    const api = detectBackend();
    if (api?.listVaultBooks) {
      return api.listVaultBooks();
    }
    return [];
  },

  async initialize(): Promise<RepoSnapshot | null> {
    const api = detectBackend();
    if (api) {
      try {
        const lastPath = loadVaultStorage(LAST_PROJECT_KEY);
        if (lastPath) {
          try {
            return await api.openProject(lastPath);
          } catch {
            removeVaultStorage(LAST_PROJECT_KEY);
          }
        }
        if (api.listVaultBooks) {
          const existingBooks = await api.listVaultBooks();
          if (existingBooks.length > 0) {
            const firstSnap = await api.openProject(existingBooks[0].path);
            if (firstSnap.projectPath) saveVaultStorage(LAST_PROJECT_KEY, firstSnap.projectPath);
            return firstSnap;
          }
        }
        // 全新 Vault 不擅自写入示例小说，交由欢迎页让作者决定新建空白作品或主动体验示例
        return null;
      } catch (err) {
        console.error('Vault backend init failed, falling back to virtual git:', err);
      }
    }
    return virtualGit.getState();
  },

  async selectFolder(mode: 'open' | 'create' = 'open'): Promise<string | null> {
    const api = detectBackend();
    if (!api) return null;
    return api.selectFolder(mode);
  },

  async revealFolder(dirPath: string): Promise<void> {
    const api = detectBackend();
    if (api && dirPath) {
      await api.revealFolder(dirPath);
    }
  },

  async openVaultAtPath(dirPath: string, seedIfMissing?: NovelData): Promise<RepoSnapshot> {
    const api = detectBackend();
    if (api) {
      const snap = await api.openProject(dirPath, seedIfMissing);
      if (snap.projectPath) saveVaultStorage(LAST_PROJECT_KEY, snap.projectPath);
      return snap;
    }
    return virtualGit.getState();
  },

  async openDemoVault(): Promise<RepoSnapshot> {
    const api = detectBackend();
    if (!api) return virtualGit.resetToDemo();
    const demoPath = await api.getDefaultDemoPath();
    const snap = await seedLocalDemoRepo(api, demoPath);
    if (snap.projectPath) saveVaultStorage(LAST_PROJECT_KEY, snap.projectPath);
    return snap;
  },

  async openLocalFolder(
    seedFactory?: (folderName: string) => NovelData
  ): Promise<RepoSnapshot | null> {
    const api = detectBackend();
    if (!api) return null;
    const picked = await api.selectFolder('open');
    if (!picked) return null;
    const folderName = picked.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || '未命名作品';
    const seed = seedFactory ? seedFactory(folderName) : undefined;
    const snap = await api.openProject(picked, seed);
    if (snap.projectPath) saveVaultStorage(LAST_PROJECT_KEY, snap.projectPath);
    return snap;
  },

  async createVaultInParent(
    parentDir: string,
    title: string,
    initialData: NovelData
  ): Promise<RepoSnapshot> {
    const api = detectBackend();
    if (api) {
      const snap = api.createProjectInParent
        ? await api.createProjectInParent(parentDir, title, initialData)
        : await api.createProject(`${parentDir.replace(/[\\/]+$/, '')}/${title}`, initialData);
      if (snap.projectPath) saveVaultStorage(LAST_PROJECT_KEY, snap.projectPath);
      return snap;
    }
    return virtualGit.createNewProject(initialData);
  },

  async createNewProject(initialData: NovelData): Promise<RepoSnapshot | null> {
    const api = detectBackend();
    if (api) {
      const picked = await api.selectFolder('create');
      if (!picked) return null;
      const snap = await api.createProject(picked, initialData);
      if (snap.projectPath) saveVaultStorage(LAST_PROJECT_KEY, snap.projectPath);
      return snap;
    }
    return virtualGit.createNewProject(initialData);
  },

  async saveWorkingData(projectPath: string | null, data: NovelData): Promise<{ isDirty: boolean }> {
    const api = detectBackend();
    if (api && projectPath) {
      return api.saveWorkingData(projectPath, data);
    }
    return virtualGit.saveWorkingData(data);
  },

  async renameProject(
    dirPath: string,
    newTitle: string
  ): Promise<{ newPath: string; snapshot: RepoSnapshot } | null> {
    const api = detectBackend();
    if (api?.renameProject) {
      const res = await api.renameProject(dirPath, newTitle);
      const last = loadVaultStorage(LAST_PROJECT_KEY);
      if (last && last.toLowerCase() === dirPath.toLowerCase()) {
        saveVaultStorage(LAST_PROJECT_KEY, res.newPath);
      }
      return res;
    }
    return null;
  },

  async saveEvaluations(projectPath: string | null, evaluations: EvaluationMap): Promise<void> {
    const api = detectBackend();
    if (api && projectPath) {
      return api.saveEvaluations(projectPath, evaluations);
    }
    return virtualGit.saveEvaluations(evaluations);
  },

  async commit(projectPath: string | null, message: string, data: NovelData): Promise<RepoSnapshot> {
    const api = detectBackend();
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
    const api = detectBackend();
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
    const api = detectBackend();
    if (api && projectPath) {
      return api.checkoutBranch(projectPath, branchName, discardChanges);
    }
    return virtualGit.checkoutBranch(branchName, discardChanges);
  },

  async deleteBranch(projectPath: string | null, branchName: string): Promise<RepoSnapshot> {
    const api = detectBackend();
    if (api && projectPath) {
      return api.deleteBranch(projectPath, branchName);
    }
    return virtualGit.deleteBranch(branchName);
  },

  async mergeBranch(
    projectPath: string | null,
    sourceBranch: string
  ): Promise<{ result: MergeResult; snapshot: RepoSnapshot }> {
    const api = detectBackend();
    if (api && projectPath) {
      return api.mergeBranch(projectPath, sourceBranch);
    }
    return virtualGit.mergeBranch(sourceBranch);
  },

  async readRefData(projectPath: string | null, ref: string): Promise<NovelData> {
    const api = detectBackend();
    if (api && projectPath) {
      return api.readRefData(projectPath, ref);
    }
    return virtualGit.readRefData(ref);
  },

  async discardChanges(projectPath: string | null): Promise<RepoSnapshot> {
    const api = detectBackend();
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
    const api = detectBackend();
    if (api) {
      return api.exportMarkdown(projectPath, markdown, suggestedName);
    }
    const obs = getObsidianHost();
    if (obs) {
      return obs.exportTextFile(projectPath, suggestedName, markdown);
    }
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(markdown);
    }
    return suggestedName;
  },

  async exportTextFile(
    projectPath: string | null,
    content: string,
    suggestedName: string
  ): Promise<string | null> {
    const obs = getObsidianHost();
    if (obs) {
      return obs.exportTextFile(projectPath, suggestedName, content);
    }
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(content);
    }
    return suggestedName;
  },

  async saveImageAsset(projectPath: string | null, file: File): Promise<string> {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('读取图片失败'));
      reader.readAsDataURL(file);
    });
    const api = detectBackend();
    if (api && api.saveAsset && projectPath) {
      return api.saveAsset(projectPath, file.name, dataUrl);
    }
    return dataUrl;
  },

  resolveAssetUrl(projectPath: string | null, ref?: string): string {
    if (!ref) return '';
    if (
      ref.startsWith('data:') ||
      ref.startsWith('http://') ||
      ref.startsWith('https://') ||
      ref.startsWith('blob:')
    ) {
      return ref;
    }
    const hostApi = getHostAPI();
    if (projectPath && hostApi?.resolveAssetUrl) {
      return hostApi.resolveAssetUrl(projectPath, ref);
    }
    return ref;
  },
};
