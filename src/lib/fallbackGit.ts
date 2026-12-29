import {
  DEMO_BASE_NOVEL,
  DEMO_EVALUATIONS,
  buildDarkBranchData,
  buildMainBranchData,
  buildRebellionBranchData,
} from '../data/demoNovel';
import type {
  EvaluationMap,
  MergeResult,
  NovelData,
  RepoSnapshot,
} from '../types/novel';
import { generateOutlineMarkdown } from './markdownExport';
import { MemoryVaultAdapter } from './memoryVaultAdapter';
import { validateAndNormalizeNovelData } from './novelSchema';
import { loadVaultStorage } from './storage';
import { VaultMiniGit } from './vaultMiniGit';

const STORAGE_KEY = 'inkbranch_virtual_git_v6';
const VIRTUAL_ROOT = 'InkBranch';
const VIRTUAL_BOOK_DIR = 'InkBranch/潮汐钟表匠';

const adapter = new MemoryVaultAdapter(STORAGE_KEY);
let miniGit = new VaultMiniGit(adapter, VIRTUAL_ROOT);
let initPromise: Promise<void> | null = null;

function wrapSnapshot(snap: RepoSnapshot): RepoSnapshot {
  const title = snap.data.meta.title?.trim();
  return {
    ...snap,
    projectPath: null,
    projectName: title ? `${title}（演示库）` : snap.projectName,
    hasHostBackend: false,
  };
}

async function seedDemoIntoAdapter(): Promise<RepoSnapshot> {
  adapter.clear();
  miniGit = new VaultMiniGit(adapter, VIRTUAL_ROOT);

  await miniGit.createProject(VIRTUAL_BOOK_DIR, DEMO_BASE_NOVEL, DEMO_EVALUATIONS);
  await miniGit.commit(
    VIRTUAL_BOOK_DIR,
    '主线终局：逆摆共鸣打破抽时阀，救赎收束',
    buildMainBranchData()
  );
  await miniGit.createBranch(VIRTUAL_BOOK_DIR, 'alt/dark-clockwork', 'HEAD~1');
  await miniGit.commit(
    VIRTUAL_BOOK_DIR,
    '暗黑线尝试：引入活体锚点与四十年闭环悲剧',
    buildDarkBranchData()
  );
  await miniGit.createBranch(VIRTUAL_BOOK_DIR, 'alt/rebellion', 'HEAD~1');
  await miniGit.commit(
    VIRTUAL_BOOK_DIR,
    '群像反叛线：锈锚起义毁钟，开启外海续篇',
    buildRebellionBranchData()
  );
  const snap = await miniGit.checkoutBranch(VIRTUAL_BOOK_DIR, 'main', true);
  return wrapSnapshot(snap);
}

interface LegacyVirtualCommit {
  hash: string;
  parents?: string[];
  message?: string;
  date?: string;
  data: NovelData;
}

interface LegacyVirtualRepoState {
  projectName?: string;
  currentBranch?: string;
  branches?: Record<string, string>;
  commits?: Record<string, LegacyVirtualCommit>;
  workingData?: NovelData;
  evaluations?: EvaluationMap;
}

/**
 * 兼容迁移 v1.2.1 及更早版本的浏览器本地缓存格式（VirtualRepoState -> MemoryVaultAdapter），
 * 防止版本升级时因格式变更导致旧数据被静默忽略并重置为演示作品。
 */
export async function migrateLegacyVirtualRepoToAdapter(
  targetAdapter: MemoryVaultAdapter,
  bookDir: string,
  rawJson: string | null
): Promise<boolean> {
  if (!rawJson) return false;
  try {
    const parsed = JSON.parse(rawJson) as LegacyVirtualRepoState & { v?: number };
    if (!parsed || typeof parsed !== 'object' || parsed.v === 1) return false;
    if (!parsed.workingData || !parsed.branches || !parsed.commits) return false;

    const working = validateAndNormalizeNovelData(parsed.workingData);
    const branchEntries = Object.entries(parsed.branches).filter(
      ([name, hash]) => Boolean(name) && Boolean(hash)
    );
    if (branchEntries.length === 0) return false;

    const currentBranch =
      parsed.currentBranch && parsed.branches[parsed.currentBranch]
        ? parsed.currentBranch
        : branchEntries[0][0];
    const headHash = parsed.branches[currentBranch] || branchEntries[0][1];

    const storedCommits: Record<
      string,
      { hash: string; shortHash: string; parents: string[]; message: string; date: string }
    > = {};

    for (const [hash, commit] of Object.entries(parsed.commits)) {
      if (!commit || !commit.data) continue;
      const normalizedCommitData = validateAndNormalizeNovelData(commit.data);
      await targetAdapter.write(
        `${bookDir}/commits/${hash}.json`,
        JSON.stringify(normalizedCommitData, null, 2)
      );
      storedCommits[hash] = {
        hash,
        shortHash: hash.slice(0, 7),
        parents: Array.isArray(commit.parents) ? commit.parents : [],
        message: commit.message || '历史快照',
        date: commit.date || new Date().toISOString(),
      };
    }

    if (!storedCommits[headHash]) return false;

    const meta = {
      schemaVersion: 1 as const,
      currentBranch,
      headHash,
      branches: Object.fromEntries(branchEntries),
      commits: storedCommits,
      evaluations: parsed.evaluations ?? {},
    };
    await targetAdapter.write(`${bookDir}/meta.json`, JSON.stringify(meta, null, 2));
    await targetAdapter.write(`${bookDir}/working.json`, JSON.stringify(working, null, 2));
    await targetAdapter.write(
      `${bookDir}/OUTLINE.md`,
      generateOutlineMarkdown(working, currentBranch)
    );
    return true;
  } catch {
    return false;
  }
}

async function ensureReady(): Promise<void> {
  if (await adapter.exists(`${VIRTUAL_BOOK_DIR}/meta.json`)) {
    return;
  }
  if (!initPromise) {
    initPromise = (async () => {
      const migrated = await migrateLegacyVirtualRepoToAdapter(
        adapter,
        VIRTUAL_BOOK_DIR,
        loadVaultStorage(STORAGE_KEY)
      );
      if (migrated) {
        miniGit = new VaultMiniGit(adapter, VIRTUAL_ROOT);
        return;
      }
      await seedDemoIntoAdapter();
    })().finally(() => {
      initPromise = null;
    });
  }
  await initPromise;
}

export const virtualGit = {
  async getState(): Promise<RepoSnapshot> {
    await ensureReady();
    try {
      const snap = await miniGit.getRepoState(VIRTUAL_BOOK_DIR);
      return wrapSnapshot(snap);
    } catch {
      return seedDemoIntoAdapter();
    }
  },

  async resetToDemo(): Promise<RepoSnapshot> {
    initPromise = null;
    return seedDemoIntoAdapter();
  },

  async createNewProject(initialData: NovelData): Promise<RepoSnapshot> {
    initPromise = null;
    adapter.clear();
    miniGit = new VaultMiniGit(adapter, VIRTUAL_ROOT);
    const snap = await miniGit.createProject(VIRTUAL_BOOK_DIR, initialData, {});
    return wrapSnapshot(snap);
  },

  async saveWorkingData(data: NovelData): Promise<{ isDirty: boolean }> {
    await ensureReady();
    return miniGit.saveWorkingData(VIRTUAL_BOOK_DIR, data);
  },

  async saveEvaluations(evaluations: EvaluationMap): Promise<void> {
    await ensureReady();
    await miniGit.saveEvaluations(VIRTUAL_BOOK_DIR, evaluations);
  },

  async commit(message: string, data: NovelData): Promise<RepoSnapshot> {
    await ensureReady();
    const snap = await miniGit.commit(VIRTUAL_BOOK_DIR, message, data);
    return wrapSnapshot(snap);
  },

  async createBranch(
    branchName: string,
    fromRef?: string,
    dataToCommit?: { data: NovelData; message: string }
  ): Promise<RepoSnapshot> {
    await ensureReady();
    const snap = await miniGit.createBranch(VIRTUAL_BOOK_DIR, branchName, fromRef, dataToCommit);
    return wrapSnapshot(snap);
  },

  async checkoutBranch(branchName: string, discardChanges = false): Promise<RepoSnapshot> {
    await ensureReady();
    const snap = await miniGit.checkoutBranch(VIRTUAL_BOOK_DIR, branchName, discardChanges);
    return wrapSnapshot(snap);
  },

  async deleteBranch(branchName: string): Promise<RepoSnapshot> {
    await ensureReady();
    const snap = await miniGit.deleteBranch(VIRTUAL_BOOK_DIR, branchName);
    return wrapSnapshot(snap);
  },

  async discardChanges(): Promise<RepoSnapshot> {
    await ensureReady();
    const snap = await miniGit.discardChanges(VIRTUAL_BOOK_DIR);
    return wrapSnapshot(snap);
  },

  async readRefData(ref: string): Promise<NovelData> {
    await ensureReady();
    return miniGit.readRefData(VIRTUAL_BOOK_DIR, ref);
  },

  async mergeBranch(sourceBranch: string): Promise<{ result: MergeResult; snapshot: RepoSnapshot }> {
    await ensureReady();
    const { result, snapshot } = await miniGit.mergeBranch(VIRTUAL_BOOK_DIR, sourceBranch);
    return { result, snapshot: wrapSnapshot(snapshot) };
  },
};
