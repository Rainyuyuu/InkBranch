import {
  DEMO_BASE_NOVEL,
  DEMO_EVALUATIONS,
  buildDarkBranchData,
  buildMainBranchData,
  buildRebellionBranchData,
} from '../data/demoNovel';
import type {
  EvaluationMap,
  GitBranchInfo,
  GitCommit,
  MergeResult,
  NovelData,
  RepoSnapshot,
} from '../types/novel';
import { semanticMergeNovelData } from './semanticMerge';
import { loadVaultStorage, saveVaultStorage } from './storage';

const STORAGE_KEY = 'inkbranch_virtual_git_v6';

interface StoredCommit {
  hash: string;
  parents: string[];
  message: string;
  date: string;
  data: NovelData;
}

interface VirtualRepoState {
  projectName: string;
  currentBranch: string;
  branches: Record<string, string>; // branchName -> commitHash
  commits: Record<string, StoredCommit>;
  commitOrder: string[]; // newest first
  workingData: NovelData;
  evaluations: EvaluationMap;
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function makeHash(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hex = (h >>> 0).toString(16).padStart(8, '0');
  const rand = Math.floor(Math.random() * 0xffffffff)
    .toString(16)
    .padStart(8, '0');
  return `${hex}${rand}`.slice(0, 14);
}

function seedDemoVirtualRepo(): VirtualRepoState {
  const c0Hash = '8f3a1c2d000001';
  const cMainHash = 'c4e9b17a000002';
  const cDarkHash = 'd92f6a4e000003';
  const cRebHash = 'e71b3f8c000004';

  const base = clone(DEMO_BASE_NOVEL);
  const mainData = buildMainBranchData();
  const darkData = buildDarkBranchData();
  const rebData = buildRebellionBranchData();

  return {
    projectName: '潮汐钟表匠（演示库）',
    currentBranch: 'main',
    branches: {
      main: cMainHash,
      'alt/dark-clockwork': cDarkHash,
      'alt/rebellion': cRebHash,
    },
    commits: {
      [c0Hash]: {
        hash: c0Hash,
        parents: [],
        message: '搭建前两卷基础设定与静音钟室分水岭',
        date: '2026-12-20T14:30:00.000Z',
        data: base,
      },
      [cMainHash]: {
        hash: cMainHash,
        parents: [c0Hash],
        message: '主线终局：逆摆共鸣打破抽时阀，救赎收束',
        date: '2026-12-24T10:15:00.000Z',
        data: mainData,
      },
      [cDarkHash]: {
        hash: cDarkHash,
        parents: [c0Hash],
        message: '暗黑线尝试：引入活体锚点与四十年闭环悲剧',
        date: '2026-12-25T21:40:00.000Z',
        data: darkData,
      },
      [cRebHash]: {
        hash: cRebHash,
        parents: [c0Hash],
        message: '群像反叛线：锈锚起义毁钟，开启外海续篇',
        date: '2026-12-26T16:00:00.000Z',
        data: rebData,
      },
    },
    commitOrder: [cRebHash, cDarkHash, cMainHash, c0Hash],
    workingData: clone(mainData),
    evaluations: clone(DEMO_EVALUATIONS),
  };
}

function loadState(): VirtualRepoState {
  try {
    const raw = loadVaultStorage(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as VirtualRepoState;
  } catch {
    // fallback to seed
  }
  const seeded = seedDemoVirtualRepo();
  saveState(seeded);
  return seeded;
}

function saveState(state: VirtualRepoState): void {
  saveVaultStorage(STORAGE_KEY, JSON.stringify(state));
}

function toSnapshot(state: VirtualRepoState): RepoSnapshot {
  const headHash = state.branches[state.currentBranch] ?? '';
  const headCommit = state.commits[headHash];
  const headData = headCommit ? clone(headCommit.data) : clone(state.workingData);
  const isDirty = JSON.stringify(state.workingData) !== JSON.stringify(headData);

  const branches: GitBranchInfo[] = Object.entries(state.branches).map(([name, commitHash]) => ({
    name,
    commitHash,
    isCurrent: name === state.currentBranch,
  }));

  const branchByHash = new Map<string, string[]>();
  for (const b of branches) {
    const arr = branchByHash.get(b.commitHash) ?? [];
    arr.push(b.name);
    branchByHash.set(b.commitHash, arr);
  }

  const commits: GitCommit[] = state.commitOrder
    .map((h) => state.commits[h])
    .filter(Boolean)
    .map((c) => ({
      hash: c.hash,
      shortHash: c.hash.slice(0, 7),
      parents: c.parents,
      message: c.message,
      date: c.date,
      branches: branchByHash.get(c.hash) ?? [],
      isHead: c.hash === headHash,
    }));

  return {
    projectPath: null,
    projectName: state.projectName,
    isElectron: false,
    currentBranch: state.currentBranch,
    headHash,
    isDirty,
    branches,
    commits,
    data: clone(state.workingData),
    headData,
    evaluations: clone(state.evaluations),
  };
}

function findLowestCommonAncestor(
  commits: Record<string, StoredCommit>,
  hashA: string,
  hashB: string
): string | null {
  const ancestorsA = new Set<string>();
  const qA = [hashA];
  while (qA.length) {
    const cur = qA.shift()!;
    if (ancestorsA.has(cur)) continue;
    ancestorsA.add(cur);
    const c = commits[cur];
    if (c) qA.push(...c.parents);
  }
  const qB = [hashB];
  const visitedB = new Set<string>();
  while (qB.length) {
    const cur = qB.shift()!;
    if (ancestorsA.has(cur)) return cur;
    if (visitedB.has(cur)) continue;
    visitedB.add(cur);
    const c = commits[cur];
    if (c) qB.push(...c.parents);
  }
  return null;
}

export const virtualGit = {
  getState(): RepoSnapshot {
    return toSnapshot(loadState());
  },

  resetToDemo(): RepoSnapshot {
    const seeded = seedDemoVirtualRepo();
    saveState(seeded);
    return toSnapshot(seeded);
  },

  createNewProject(initialData: NovelData): RepoSnapshot {
    const hash = makeHash(initialData.meta.title + Date.now());
    const state: VirtualRepoState = {
      projectName: initialData.meta.title || '未命名长篇',
      currentBranch: 'main',
      branches: { main: hash },
      commits: {
        [hash]: {
          hash,
          parents: [],
          message: '初始化长篇小说大纲',
          date: new Date().toISOString(),
          data: clone(initialData),
        },
      },
      commitOrder: [hash],
      workingData: clone(initialData),
      evaluations: {},
    };
    saveState(state);
    return toSnapshot(state);
  },

  saveWorkingData(data: NovelData): { isDirty: boolean } {
    const state = loadState();
    state.workingData = clone(data);
    saveState(state);
    const head = state.commits[state.branches[state.currentBranch]];
    return {
      isDirty: head ? JSON.stringify(head.data) !== JSON.stringify(data) : true,
    };
  },

  saveEvaluations(evaluations: EvaluationMap): void {
    const state = loadState();
    state.evaluations = clone(evaluations);
    saveState(state);
  },

  commit(message: string, data: NovelData): RepoSnapshot {
    const state = loadState();
    const parentHash = state.branches[state.currentBranch];
    const hash = makeHash(message + Date.now());
    state.commits[hash] = {
      hash,
      parents: parentHash ? [parentHash] : [],
      message: message.trim() || '更新大纲快照',
      date: new Date().toISOString(),
      data: clone(data),
    };
    state.commitOrder.unshift(hash);
    state.branches[state.currentBranch] = hash;
    state.workingData = clone(data);
    saveState(state);
    return toSnapshot(state);
  },

  createBranch(
    branchName: string,
    fromRef?: string,
    dataToCommit?: { data: NovelData; message: string }
  ): RepoSnapshot {
    const safeName = branchName.trim().replace(/\s+/g, '-');
    if (!safeName) throw new Error('分支名称不能为空');
    const state = loadState();
    if (state.branches[safeName]) {
      throw new Error(`分支「${safeName}」已存在`);
    }
    if (dataToCommit) {
      const parentHash = state.branches[state.currentBranch];
      const cHash = makeHash(dataToCommit.message + Date.now());
      state.commits[cHash] = {
        hash: cHash,
        parents: parentHash ? [parentHash] : [],
        message: dataToCommit.message,
        date: new Date().toISOString(),
        data: clone(dataToCommit.data),
      };
      state.commitOrder.unshift(cHash);
      state.branches[state.currentBranch] = cHash;
      state.workingData = clone(dataToCommit.data);
    }

    let targetHash = state.branches[state.currentBranch];
    if (fromRef) {
      if (state.branches[fromRef]) targetHash = state.branches[fromRef];
      else if (state.commits[fromRef]) targetHash = fromRef;
    }

    state.branches[safeName] = targetHash;
    state.currentBranch = safeName;
    if (state.commits[targetHash]) {
      state.workingData = clone(state.commits[targetHash].data);
    }
    saveState(state);
    return toSnapshot(state);
  },

  checkoutBranch(branchName: string): RepoSnapshot {
    const state = loadState();
    const targetHash = state.branches[branchName];
    if (!targetHash) throw new Error(`找不到分支「${branchName}」`);
    state.currentBranch = branchName;
    state.workingData = clone(state.commits[targetHash].data);
    saveState(state);
    return toSnapshot(state);
  },

  deleteBranch(branchName: string): RepoSnapshot {
    const state = loadState();
    if (state.currentBranch === branchName) {
      throw new Error('不能删除当前所在分支，请先切换到其他分支。');
    }
    delete state.branches[branchName];
    saveState(state);
    return toSnapshot(state);
  },

  discardChanges(): RepoSnapshot {
    const state = loadState();
    const headHash = state.branches[state.currentBranch];
    if (headHash && state.commits[headHash]) {
      state.workingData = clone(state.commits[headHash].data);
    }
    saveState(state);
    return toSnapshot(state);
  },

  readRefData(ref: string): NovelData {
    const state = loadState();
    const hash = state.branches[ref] ?? (state.commits[ref] ? ref : state.branches[state.currentBranch]);
    return clone(state.commits[hash]?.data ?? state.workingData);
  },

  mergeBranch(sourceBranch: string): { result: MergeResult; snapshot: RepoSnapshot } {
    const state = loadState();
    if (sourceBranch === state.currentBranch) {
      return { result: { ok: false, message: '不能将分支合并到自身。' }, snapshot: toSnapshot(state) };
    }
    const oursHash = state.branches[state.currentBranch];
    const theirsHash = state.branches[sourceBranch];
    if (!theirsHash) {
      return { result: { ok: false, message: `找不到分支「${sourceBranch}」` }, snapshot: toSnapshot(state) };
    }
    const headData = state.commits[oursHash]?.data;
    if (headData && JSON.stringify(state.workingData) !== JSON.stringify(headData)) {
      return {
        result: {
          ok: false,
          message: '当前分支存在未提交的大纲改动，请先「提交快照」或「放弃改动」后再合并。',
        },
        snapshot: toSnapshot(state),
      };
    }

    const lcaHash = findLowestCommonAncestor(state.commits, oursHash, theirsHash);
    const baseData = lcaHash ? state.commits[lcaHash].data : state.commits[oursHash].data;
    const oursData = state.commits[oursHash].data;
    const theirsData = state.commits[theirsHash].data;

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
          }），请在「挑拣合并」中手动决定保留哪一版。`,
        },
        snapshot: toSnapshot(state),
      };
    }

    const newHash = makeHash(`merge-${sourceBranch}-${Date.now()}`);
    state.commits[newHash] = {
      hash: newHash,
      parents: [oursHash, theirsHash],
      message: `合并剧情线「${sourceBranch}」至「${state.currentBranch}」`,
      date: new Date().toISOString(),
      data: merged,
    };
    state.commitOrder.unshift(newHash);
    state.branches[state.currentBranch] = newHash;
    state.workingData = clone(merged);
    saveState(state);

    return {
      result: { ok: true, message: `已智能合并「${sourceBranch}」到「${state.currentBranch}」` },
      snapshot: toSnapshot(state),
    };
  },
};
