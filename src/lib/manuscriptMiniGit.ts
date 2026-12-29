import {
  threeWayMergeParagraphs,
  type ThreeWayParagraphMergeResult,
} from './textDiff';
import {
  assertValidMiniBranchName,
  joinVaultPath,
  normalizeVaultPath,
  type VaultAdapterLike,
} from './vaultMiniGit';

export interface ManuscriptCommitMeta {
  hash: string;
  shortHash: string;
  parents: string[];
  message: string;
  date: string;
  wordCount: number;
}

export interface ManuscriptCommit extends ManuscriptCommitMeta {
  branches: string[];
  isHead: boolean;
}

export interface ManuscriptBranchInfo {
  name: string;
  commitHash: string;
  isCurrent: boolean;
  hasDraft: boolean;
}

export interface ManuscriptRepoSnapshot {
  repoDir: string;
  initialized: boolean;
  currentBranch: string;
  headHash: string;
  isDirty: boolean;
  branches: ManuscriptBranchInfo[];
  commits: ManuscriptCommit[];
  headContent: string;
  workingContent: string;
}

export interface CommitManuscriptResult {
  snapshot: ManuscriptRepoSnapshot;
  skipped: boolean;
  commitHash: string;
}

export interface CreateManuscriptBranchOptions {
  /** 创建分支前先将当前分支未提交改动自动生成提交的提交说明 */
  commitCurrentFirstMessage?: string;
  /** 可选字数统计，缺省时由正文自动计算 */
  wordCount?: number;
  /**
   * 当基于当前分支直接新建分支且存在未提交改动（未传 commitCurrentFirstMessage）时：
   * - true（默认，类 git checkout -b）：将未提交工作稿无缝带入新分支，原分支保持干净 headContent；
   * - false：将未提交工作稿暂存到原分支 drafts/，新分支从 headContent 干净起步。
   */
  carryWorkingChanges?: boolean;
}

export interface RestoreManuscriptCommitResult {
  snapshot: ManuscriptRepoSnapshot;
  autoBackedUp: boolean;
  backupCommitHash?: string;
}

export interface PrepareManuscriptMergeResult {
  sourceBranch: string;
  targetBranch: string;
  baseHash: string | null;
  sourceHash: string;
  headHash: string;
  baseContent: string;
  oursContent: string;
  sourceContent: string;
  mergeResult: ThreeWayParagraphMergeResult;
  alreadyUpToDate: boolean;
  canFastForward: boolean;
}

interface ManuscriptMetaFile {
  schemaVersion: 1;
  currentBranch: string;
  headHash: string;
  branches: Record<string, string>;
  commits: Record<string, ManuscriptCommitMeta>;
}

const META_FILE = 'meta.json';
const META_BACKUP_FILE = 'meta.bak.json';
const COMMITS_DIR = 'commits';
const DRAFTS_DIR = 'drafts';
const DEFAULT_BRANCH = 'main';

function stableHashHex(input: string): string {
  // 纯 JS 双路 FNV-1a + 混淆生成 16 位十六进制 hash（零 Node 依赖，桌面/手机/Web 100% 通用）
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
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

function estimateWordCount(text: string): number {
  if (!text) return 0;
  const cjk = text.match(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g)?.length ?? 0;
  const latin = text
    .replace(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g, ' ')
    .match(/[A-Za-z0-9_'-]+/g)?.length ?? 0;
  return cjk + latin;
}

function normalizeWordCount(content: string, provided?: number): number {
  if (typeof provided === 'number' && Number.isFinite(provided) && provided >= 0) {
    return Math.floor(provided);
  }
  return estimateWordCount(content);
}

/**
 * 单章正文独立类 Git 引擎（`ManuscriptMiniGit`）：
 * - 基于 `VaultAdapterLike`，零 Node 依赖，Obsidian 桌面/手机与 Web 预览全端通用；
 * - 绝不写入 `.md` 文件，不污染 Obsidian 笔记索引；
 * - 支持单章提交历史、DAG 演进（直接兼容 `layoutDag`）、任意提交分叉、分分支零丢稿自动草稿、
 *   恢复前自动安全存档、LCA 共同祖先三方段落合并与双亲 merge commit。
 */
export class ManuscriptMiniGit {
  private readonly adapter: VaultAdapterLike;
  private readonly commitCache = new Map<string, string>();
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(adapter: VaultAdapterLike) {
    this.adapter = adapter;
  }

  private withRepoLock<T>(repoDir: string, task: () => Promise<T>): Promise<T> {
    const key = normalizeVaultPath(repoDir).toLowerCase();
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

  private commitFilePath(repoDir: string, hash: string): string {
    return joinVaultPath(repoDir, COMMITS_DIR, `${hash}.txt`);
  }

  private branchDraftFilePath(repoDir: string, branchName: string): string {
    return joinVaultPath(repoDir, DRAFTS_DIR, `${stableHashHex(`ms-branch:${branchName}`)}.txt`);
  }

  private cacheKey(repoDir: string, hash: string): string {
    return `${normalizeVaultPath(repoDir).toLowerCase()}::${hash}`;
  }

  private setCommitCache(repoDir: string, hash: string, content: string): void {
    const key = this.cacheKey(repoDir, hash);
    if (this.commitCache.has(key)) this.commitCache.delete(key);
    this.commitCache.set(key, content);
    if (this.commitCache.size > 128) {
      const oldest = this.commitCache.keys().next().value;
      if (oldest !== undefined) this.commitCache.delete(oldest);
    }
  }

  private async writeImmutableCommit(
    repoDir: string,
    hash: string,
    content: string
  ): Promise<void> {
    await this.ensureDir(joinVaultPath(repoDir, COMMITS_DIR));
    const p = this.commitFilePath(repoDir, hash);
    if (!(await this.adapter.exists(p))) {
      await this.adapter.write(p, content);
    }
    this.setCommitCache(repoDir, hash, content);
  }

  private async readCommitContent(repoDir: string, hash: string): Promise<string> {
    const cached = this.commitCache.get(this.cacheKey(repoDir, hash));
    if (cached !== undefined) return cached;
    const p = this.commitFilePath(repoDir, hash);
    const content = await this.adapter.read(p);
    this.setCommitCache(repoDir, hash, content);
    return content;
  }

  private async writeBranchDraft(
    repoDir: string,
    branchName: string,
    content: string
  ): Promise<void> {
    await this.ensureDir(joinVaultPath(repoDir, DRAFTS_DIR));
    await this.adapter.write(this.branchDraftFilePath(repoDir, branchName), content);
  }

  private async readBranchDraft(repoDir: string, branchName: string): Promise<string | null> {
    const p = this.branchDraftFilePath(repoDir, branchName);
    if (!(await this.adapter.exists(p))) return null;
    try {
      return await this.adapter.read(p);
    } catch {
      return null;
    }
  }

  private async removeBranchDraft(repoDir: string, branchName: string): Promise<void> {
    const p = this.branchDraftFilePath(repoDir, branchName);
    if (await this.adapter.exists(p)) {
      await this.adapter.remove(p);
    }
  }

  private async hasBranchDraft(repoDir: string, branchName: string): Promise<boolean> {
    return this.adapter.exists(this.branchDraftFilePath(repoDir, branchName));
  }

  private parseMetaRaw(raw: string, filePath: string): ManuscriptMetaFile {
    const parsed = JSON.parse(raw) as Partial<ManuscriptMetaFile>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.branches ||
      typeof parsed.branches !== 'object' ||
      !parsed.commits ||
      typeof parsed.commits !== 'object' ||
      Object.keys(parsed.branches).length === 0
    ) {
      throw new Error(`章节版本库元数据损坏：${filePath}`);
    }

    const branchNames = Object.keys(parsed.branches);
    const currentBranch =
      parsed.currentBranch && parsed.branches[parsed.currentBranch]
        ? parsed.currentBranch
        : branchNames.includes(DEFAULT_BRANCH)
          ? DEFAULT_BRANCH
          : branchNames[0];
    const headHash =
      parsed.headHash && parsed.commits[parsed.headHash]
        ? parsed.headHash
        : parsed.branches[currentBranch] || '';

    const normalizedCommits: Record<string, ManuscriptCommitMeta> = {};
    for (const [hash, item] of Object.entries(parsed.commits)) {
      if (!item || typeof item !== 'object') continue;
      normalizedCommits[hash] = {
        hash: item.hash || hash,
        shortHash: item.shortHash || hash.slice(0, 7),
        parents: Array.isArray(item.parents) ? item.parents : [],
        message: typeof item.message === 'string' ? item.message : '',
        date: typeof item.date === 'string' ? item.date : new Date(0).toISOString(),
        wordCount:
          typeof item.wordCount === 'number' && Number.isFinite(item.wordCount)
            ? item.wordCount
            : 0,
      };
    }

    return {
      schemaVersion: 1,
      currentBranch,
      headHash,
      branches: { ...parsed.branches },
      commits: normalizedCommits,
    };
  }

  private async backupCorruptMeta(repoDir: string, raw: string): Promise<void> {
    if (!raw || !raw.trim()) return;
    try {
      const corruptPath = joinVaultPath(repoDir, `meta.corrupt-${Date.now()}.json`);
      await this.adapter.write(corruptPath, raw);
    } catch {
      // Best-effort preservation
    }
  }

  private async isRepoInitialized(repoDir: string): Promise<boolean> {
    const normDir = normalizeVaultPath(repoDir);
    if (await this.adapter.exists(joinVaultPath(normDir, META_FILE))) return true;
    if (await this.adapter.exists(joinVaultPath(normDir, META_BACKUP_FILE))) return true;
    return false;
  }

  private async readMeta(repoDir: string): Promise<ManuscriptMetaFile> {
    const normDir = normalizeVaultPath(repoDir);
    const metaPath = joinVaultPath(normDir, META_FILE);
    if (await this.adapter.exists(metaPath)) {
      let raw = '';
      try {
        raw = await this.adapter.read(metaPath);
        return this.parseMetaRaw(raw, metaPath);
      } catch {
        await this.backupCorruptMeta(normDir, raw);
      }
    }

    const bakPath = joinVaultPath(normDir, META_BACKUP_FILE);
    if (await this.adapter.exists(bakPath)) {
      try {
        const bakRaw = await this.adapter.read(bakPath);
        const restored = this.parseMetaRaw(bakRaw, bakPath);
        await this.adapter.write(metaPath, JSON.stringify(restored, null, 2));
        return restored;
      } catch {
        // fall through
      }
    }

    throw new Error(`章节版本库元数据损坏或缺失：${metaPath}`);
  }

  private async writeMeta(repoDir: string, meta: ManuscriptMetaFile): Promise<void> {
    const normDir = normalizeVaultPath(repoDir);
    await this.ensureDir(normDir);
    const metaPath = joinVaultPath(normDir, META_FILE);
    const backupPath = joinVaultPath(normDir, META_BACKUP_FILE);
    const nextRaw = JSON.stringify(meta, null, 2);

    // 1. 写入主元数据前，若尚无备份先将旧版有效元数据写入 meta.bak.json
    if ((await this.adapter.exists(metaPath)) && !(await this.adapter.exists(backupPath))) {
      try {
        const prevRaw = await this.adapter.read(metaPath);
        this.parseMetaRaw(prevRaw, metaPath);
        await this.adapter.write(backupPath, prevRaw);
      } catch {
        // Do not overwrite good backup with corrupt meta
      }
    }

    // 2. 写入主 meta.json
    await this.adapter.write(metaPath, nextRaw);

    // 3. 主文件落盘后刷新影子备份
    await this.adapter.write(backupPath, nextRaw);
  }

  private generateUniqueHash(
    meta: ManuscriptMetaFile | null,
    seed: string
  ): string {
    let attempt = 0;
    while (true) {
      const candidate = stableHashHex(
        `${seed}|${attempt}|${Math.random().toString(36).slice(2)}`
      );
      if (!meta || !meta.commits[candidate]) return candidate;
      attempt += 1;
    }
  }

  private resolveRefToHash(meta: ManuscriptMetaFile, ref: string): string {
    const trimmed = ref.trim();
    if (!trimmed) throw new Error('版本引用不能为空');

    const tildeMatch = /^(.+)~(\d+)$/.exec(trimmed);
    if (tildeMatch) {
      let curHash = this.resolveRefToHash(meta, tildeMatch[1]);
      const steps = Number(tildeMatch[2]);
      for (let i = 0; i < steps; i += 1) {
        const node = meta.commits[curHash];
        if (!node || node.parents.length === 0) {
          throw new Error(`无法回溯章节历史引用：${trimmed}`);
        }
        curHash = node.parents[0];
      }
      return curHash;
    }

    if (trimmed === 'HEAD') {
      if (!meta.headHash) throw new Error('当前章节尚未有任何提交');
      return meta.headHash;
    }

    if (meta.branches[trimmed]) {
      return meta.branches[trimmed];
    }

    if (meta.commits[trimmed]) {
      return trimmed;
    }

    const prefixMatch = Object.keys(meta.commits).find((h) => h.startsWith(trimmed));
    if (prefixMatch) return prefixMatch;

    throw new Error(`找不到指定的章节分支或提交快照：${trimmed}`);
  }

  /**
   * 拓扑排序（子提交排在父提交前，同级按时间倒序），结果可直接喂给 `layoutDag`
   */
  private buildOrderedCommits(meta: ManuscriptMetaFile): ManuscriptCommit[] {
    const branchByHash = new Map<string, string[]>();
    for (const [bName, cHash] of Object.entries(meta.branches)) {
      const list = branchByHash.get(cHash) ?? [];
      list.push(bName);
      branchByHash.set(cHash, list);
    }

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

    const ordered: ManuscriptCommit[] = [];
    while (ready.length > 0) {
      const h = ready.shift()!;
      const c = meta.commits[h];
      ordered.push({
        hash: c.hash,
        shortHash: c.shortHash,
        parents: c.parents,
        message: c.message,
        date: c.date,
        wordCount: c.wordCount,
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
    meta: ManuscriptMetaFile,
    hashA: string,
    hashB: string
  ): string | null {
    const distA = new Map<string, number>();
    const qA: Array<{ h: string; d: number }> = [{ h: hashA, d: 0 }];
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
    const qB: Array<{ h: string; d: number }> = [{ h: hashB, d: 0 }];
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
    repoDir: string,
    meta: ManuscriptMetaFile,
    liveWorkingContent?: string,
    headContentOverride?: string
  ): Promise<ManuscriptRepoSnapshot> {
    const normDir = normalizeVaultPath(repoDir);
    const headContent =
      headContentOverride !== undefined
        ? headContentOverride
        : meta.headHash
          ? await this.readCommitContent(normDir, meta.headHash)
          : '';
    const workingContent =
      liveWorkingContent !== undefined ? liveWorkingContent : headContent;
    const isDirty = workingContent !== headContent;

    const branches: ManuscriptBranchInfo[] = await Promise.all(
      Object.entries(meta.branches).map(async ([name, commitHash]) => ({
        name,
        commitHash,
        isCurrent: name === meta.currentBranch,
        hasDraft:
          name === meta.currentBranch ? isDirty : await this.hasBranchDraft(normDir, name),
      }))
    );

    return {
      repoDir: normDir,
      initialized: true,
      currentBranch: meta.currentBranch,
      headHash: meta.headHash,
      isDirty,
      branches,
      commits: this.buildOrderedCommits(meta),
      headContent,
      workingContent,
    };
  }

  private async initRepoUnlocked(
    repoDir: string,
    message: string,
    content: string,
    wordCount?: number
  ): Promise<{ meta: ManuscriptMetaFile; hash: string }> {
    const normDir = normalizeVaultPath(repoDir);
    await this.ensureDir(normDir);
    await this.ensureDir(joinVaultPath(normDir, COMMITS_DIR));

    const date = new Date().toISOString();
    const msg = message.trim() || '初始化主稿';
    const wc = normalizeWordCount(content, wordCount);
    const hash = this.generateUniqueHash(null, `init|${date}|${msg}|${content.length}`);
    const shortHash = hash.slice(0, 7);

    await this.writeImmutableCommit(normDir, hash, content);

    const meta: ManuscriptMetaFile = {
      schemaVersion: 1,
      currentBranch: DEFAULT_BRANCH,
      headHash: hash,
      branches: { [DEFAULT_BRANCH]: hash },
      commits: {
        [hash]: {
          hash,
          shortHash,
          parents: [],
          message: msg,
          date,
          wordCount: wc,
        },
      },
    };
    await this.writeMeta(normDir, meta);
    return { meta, hash };
  }

  private async commitUnlocked(
    repoDir: string,
    message: string,
    content: string,
    wordCount?: number,
    extraParents: string[] = []
  ): Promise<CommitManuscriptResult> {
    const normDir = normalizeVaultPath(repoDir);
    const initialized = await this.isRepoInitialized(normDir);

    if (!initialized) {
      const { meta, hash } = await this.initRepoUnlocked(normDir, message, content, wordCount);
      const snapshot = await this.buildSnapshot(normDir, meta, content, content);
      return { snapshot, skipped: false, commitHash: hash };
    }

    const meta = await this.readMeta(normDir);
    const headContent = meta.headHash
      ? await this.readCommitContent(normDir, meta.headHash)
      : '';

    if (extraParents.length === 0 && content === headContent) {
      await this.removeBranchDraft(normDir, meta.currentBranch);
      const snapshot = await this.buildSnapshot(normDir, meta, content, headContent);
      return { snapshot, skipped: true, commitHash: meta.headHash };
    }

    const parents = [meta.headHash, ...extraParents].filter(
      (p, idx, arr) => Boolean(p) && arr.indexOf(p) === idx
    );
    const date = new Date().toISOString();
    const msg = message.trim() || '保存章节快照';
    const wc = normalizeWordCount(content, wordCount);
    const hash = this.generateUniqueHash(
      meta,
      `${parents.join(',')}|${date}|${msg}|${content.length}`
    );
    const shortHash = hash.slice(0, 7);

    await this.writeImmutableCommit(normDir, hash, content);
    await this.removeBranchDraft(normDir, meta.currentBranch);

    meta.commits[hash] = {
      hash,
      shortHash,
      parents,
      message: msg,
      date,
      wordCount: wc,
    };
    meta.headHash = hash;
    meta.branches[meta.currentBranch] = hash;
    await this.writeMeta(normDir, meta);

    const snapshot = await this.buildSnapshot(normDir, meta, content, content);
    return { snapshot, skipped: false, commitHash: hash };
  }

  /**
   * 获取单章版本库快照：
   * 若该章尚未建立版本历史，零磁盘写入直接返回 `initialized: false`。
   */
  getRepoSnapshot(
    repoDir: string,
    liveWorkingContent: string
  ): Promise<ManuscriptRepoSnapshot> {
    return this.withRepoLock(repoDir, async () => {
      const normDir = normalizeVaultPath(repoDir);
      if (!(await this.isRepoInitialized(normDir))) {
        return {
          repoDir: normDir,
          initialized: false,
          currentBranch: DEFAULT_BRANCH,
          headHash: '',
          isDirty: false,
          branches: [],
          commits: [],
          headContent: '',
          workingContent: liveWorkingContent,
        };
      }
      const meta = await this.readMeta(normDir);
      return this.buildSnapshot(normDir, meta, liveWorkingContent);
    });
  }

  /**
   * 提交单章正文快照：
   * - 首次提交自动初始化 `main` 分支；
   * - 若内容与当前分支 HEAD 完全一致则返回 `{ snapshot, skipped: true }`。
   */
  commit(
    repoDir: string,
    message: string,
    content: string,
    wordCount?: number
  ): Promise<CommitManuscriptResult> {
    return this.withRepoLock(repoDir, () =>
      this.commitUnlocked(repoDir, message, content, wordCount)
    );
  }

  /**
   * 创建并切换单章分支（支持从任意历史提交 hash / 分支分叉，零丢稿）
   */
  createBranch(
    repoDir: string,
    branchName: string,
    fromRef: string | undefined,
    liveWorkingContent: string,
    options?: CreateManuscriptBranchOptions
  ): Promise<ManuscriptRepoSnapshot> {
    return this.withRepoLock(repoDir, async () => {
      const normDir = normalizeVaultPath(repoDir);
      const safeName = assertValidMiniBranchName(branchName);
      const initialized = await this.isRepoInitialized(normDir);

      if (!initialized) {
        if (safeName === DEFAULT_BRANCH) {
          throw new Error(`章节分支「${DEFAULT_BRANCH}」已存在`);
        }
        const initMsg = options?.commitCurrentFirstMessage?.trim() || '初始化主稿';
        const { meta, hash } = await this.initRepoUnlocked(
          normDir,
          initMsg,
          liveWorkingContent,
          options?.wordCount
        );
        meta.branches[safeName] = hash;
        meta.currentBranch = safeName;
        meta.headHash = hash;
        await this.writeMeta(normDir, meta);
        return this.buildSnapshot(normDir, meta, liveWorkingContent, liveWorkingContent);
      }

      let meta = await this.readMeta(normDir);
      if (meta.branches[safeName]) {
        throw new Error(`章节分支「${safeName}」已存在`);
      }

      const trimmedRef = fromRef?.trim() || '';
      const isFromCurrent =
        !trimmedRef || trimmedRef === 'HEAD' || trimmedRef === meta.currentBranch;

      let currentHeadContent = meta.headHash
        ? await this.readCommitContent(normDir, meta.headHash)
        : '';
      let isCurrentDirty = liveWorkingContent !== currentHeadContent;

      // 若调用方要求先提交当前未提交改动
      if (options?.commitCurrentFirstMessage && isCurrentDirty) {
        await this.commitUnlocked(
          normDir,
          options.commitCurrentFirstMessage,
          liveWorkingContent,
          options.wordCount
        );
        meta = await this.readMeta(normDir);
        currentHeadContent = liveWorkingContent;
        isCurrentDirty = false;
      }

      const startHash = trimmedRef ? this.resolveRefToHash(meta, trimmedRef) : meta.headHash;
      const startContent = await this.readCommitContent(normDir, startHash);

      let nextWorkingContent = startContent;
      if (isCurrentDirty) {
        const carryToNewBranch = isFromCurrent && options?.carryWorkingChanges !== false;
        if (carryToNewBranch) {
          // 直接基于当前工作区开分支试写：将未提交稿带入新分支，原分支保持干净 headContent
          await this.removeBranchDraft(normDir, meta.currentBranch);
          nextWorkingContent = liveWorkingContent;
        } else {
          // 从历史提交/其他分支分叉，或显式保留原分支草稿：自动暂存原分支工作稿（零丢稿）
          await this.writeBranchDraft(normDir, meta.currentBranch, liveWorkingContent);
          nextWorkingContent = startContent;
        }
      } else {
        await this.removeBranchDraft(normDir, meta.currentBranch);
      }

      meta.branches[safeName] = startHash;
      meta.currentBranch = safeName;
      meta.headHash = startHash;
      await this.writeMeta(normDir, meta);

      return this.buildSnapshot(normDir, meta, nextWorkingContent, startContent);
    });
  }

  /**
   * 切换单章分支（自动暂存当前未提交工作稿，并优先恢复目标分支已暂存草稿，零丢稿）
   */
  checkoutBranch(
    repoDir: string,
    targetBranch: string,
    liveWorkingContent: string
  ): Promise<ManuscriptRepoSnapshot> {
    return this.withRepoLock(repoDir, async () => {
      const normDir = normalizeVaultPath(repoDir);
      const safeTarget = assertValidMiniBranchName(targetBranch);
      const meta = await this.readMeta(normDir);
      const targetHash = meta.branches[safeTarget];
      if (!targetHash) {
        throw new Error(`找不到章节分支：${safeTarget}`);
      }

      if (meta.currentBranch === safeTarget) {
        return this.buildSnapshot(normDir, meta, liveWorkingContent);
      }

      const currentHeadContent = meta.headHash
        ? await this.readCommitContent(normDir, meta.headHash)
        : '';
      if (liveWorkingContent !== currentHeadContent) {
        await this.writeBranchDraft(normDir, meta.currentBranch, liveWorkingContent);
      } else {
        await this.removeBranchDraft(normDir, meta.currentBranch);
      }

      const targetHeadContent = await this.readCommitContent(normDir, targetHash);
      const savedDraft = await this.readBranchDraft(normDir, safeTarget);
      const nextWorkingContent = savedDraft !== null ? savedDraft : targetHeadContent;
      if (savedDraft !== null && savedDraft === targetHeadContent) {
        await this.removeBranchDraft(normDir, safeTarget);
      }

      meta.currentBranch = safeTarget;
      meta.headHash = targetHash;
      await this.writeMeta(normDir, meta);

      return this.buildSnapshot(normDir, meta, nextWorkingContent, targetHeadContent);
    });
  }

  /**
   * 删除非当前、非 `main` 分支及其对应草稿文件
   */
  deleteBranch(
    repoDir: string,
    branchName: string,
    liveWorkingContent?: string
  ): Promise<ManuscriptRepoSnapshot> {
    return this.withRepoLock(repoDir, async () => {
      const normDir = normalizeVaultPath(repoDir);
      const safeName = assertValidMiniBranchName(branchName);
      const meta = await this.readMeta(normDir);

      if (safeName === DEFAULT_BRANCH) {
        throw new Error(`不能删除默认主稿分支「${DEFAULT_BRANCH}」。`);
      }
      if (meta.currentBranch === safeName) {
        throw new Error('不能删除当前所在分支，请先切换到其他分支。');
      }
      if (!meta.branches[safeName]) {
        throw new Error(`找不到章节分支：${safeName}`);
      }

      delete meta.branches[safeName];
      await this.removeBranchDraft(normDir, safeName);
      await this.writeMeta(normDir, meta);
      return this.buildSnapshot(normDir, meta, liveWorkingContent);
    });
  }

  /**
   * 重命名非 `main` 分支，并同步迁移该分支的暂存草稿文件
   */
  renameBranch(
    repoDir: string,
    oldName: string,
    newName: string,
    liveWorkingContent?: string
  ): Promise<ManuscriptRepoSnapshot> {
    return this.withRepoLock(repoDir, async () => {
      const normDir = normalizeVaultPath(repoDir);
      const safeOld = assertValidMiniBranchName(oldName);
      const safeNew = assertValidMiniBranchName(newName);
      const meta = await this.readMeta(normDir);

      if (safeOld === DEFAULT_BRANCH) {
        throw new Error(`默认主稿分支「${DEFAULT_BRANCH}」不支持重命名。`);
      }
      if (!meta.branches[safeOld]) {
        throw new Error(`找不到章节分支：${safeOld}`);
      }
      if (safeOld === safeNew) {
        return this.buildSnapshot(normDir, meta, liveWorkingContent);
      }
      if (meta.branches[safeNew]) {
        throw new Error(`章节分支「${safeNew}」已存在`);
      }

      const commitHash = meta.branches[safeOld];
      meta.branches[safeNew] = commitHash;
      delete meta.branches[safeOld];
      if (meta.currentBranch === safeOld) {
        meta.currentBranch = safeNew;
      }

      const oldDraft = await this.readBranchDraft(normDir, safeOld);
      if (oldDraft !== null) {
        await this.writeBranchDraft(normDir, safeNew, oldDraft);
        await this.removeBranchDraft(normDir, safeOld);
      }

      await this.writeMeta(normDir, meta);
      return this.buildSnapshot(normDir, meta, liveWorkingContent);
    });
  }

  /**
   * 读取任意 commit hash（含短 hash）、分支名或 `HEAD~N` 对应的正文内容
   */
  readRefContent(repoDir: string, ref: string): Promise<string> {
    return this.withRepoLock(repoDir, async () => {
      const normDir = normalizeVaultPath(repoDir);
      const meta = await this.readMeta(normDir);
      const hash = this.resolveRefToHash(meta, ref);
      return this.readCommitContent(normDir, hash);
    });
  }

  /**
   * 将任意历史提交的正文恢复到当前工作区：
   * 若当前工作区存在未提交改动，先自动生成安全提交「恢复前自动存档」，绝不丢字。
   */
  restoreCommitToWorking(
    repoDir: string,
    commitHash: string,
    liveWorkingContent: string,
    autoBackupWordCount?: number
  ): Promise<RestoreManuscriptCommitResult> {
    return this.withRepoLock(repoDir, async () => {
      const normDir = normalizeVaultPath(repoDir);
      let meta = await this.readMeta(normDir);
      const targetHash = this.resolveRefToHash(meta, commitHash);
      let headContent = meta.headHash
        ? await this.readCommitContent(normDir, meta.headHash)
        : '';

      let autoBackedUp = false;
      let backupCommitHash: string | undefined;

      if (liveWorkingContent !== headContent) {
        const backupRes = await this.commitUnlocked(
          normDir,
          '恢复前自动存档',
          liveWorkingContent,
          autoBackupWordCount
        );
        autoBackedUp = !backupRes.skipped;
        backupCommitHash = backupRes.commitHash;
        meta = await this.readMeta(normDir);
        headContent = liveWorkingContent;
      }

      const targetContent = await this.readCommitContent(normDir, targetHash);
      await this.removeBranchDraft(normDir, meta.currentBranch);
      const snapshot = await this.buildSnapshot(normDir, meta, targetContent, headContent);
      return {
        snapshot,
        autoBackedUp,
        backupCommitHash,
      };
    });
  }

  /**
   * 准备将 `sourceBranch` 合并到当前分支：
   * 自动寻找 LCA 共同祖先并执行段落级三方合并，返回完整 hunks 供 UI 无冲突合并或逐段挑拣。
   */
  prepareMerge(
    repoDir: string,
    sourceBranch: string,
    liveWorkingContent: string
  ): Promise<PrepareManuscriptMergeResult> {
    return this.withRepoLock(repoDir, async () => {
      const normDir = normalizeVaultPath(repoDir);
      const safeSource = assertValidMiniBranchName(sourceBranch);
      const meta = await this.readMeta(normDir);

      if (meta.currentBranch === safeSource) {
        throw new Error('不能将分支合并到自身。');
      }
      const sourceHash = meta.branches[safeSource];
      if (!sourceHash) {
        throw new Error(`找不到源章节分支：${safeSource}`);
      }

      const headHash = meta.headHash;
      const headContent = headHash ? await this.readCommitContent(normDir, headHash) : '';
      const sourceContent = await this.readCommitContent(normDir, sourceHash);
      const baseHash = headHash
        ? this.findLowestCommonAncestor(meta, headHash, sourceHash)
        : null;
      const baseContent = baseHash ? await this.readCommitContent(normDir, baseHash) : '';

      const isWorkingClean = liveWorkingContent === headContent;
      const alreadyUpToDate =
        isWorkingClean && (sourceHash === headHash || baseHash === sourceHash);
      const canFastForward = isWorkingClean && baseHash === headHash && sourceHash !== headHash;

      const mergeResult = threeWayMergeParagraphs(
        baseContent,
        liveWorkingContent,
        sourceContent
      );

      return {
        sourceBranch: safeSource,
        targetBranch: meta.currentBranch,
        baseHash,
        sourceHash,
        headHash,
        baseContent,
        oursContent: liveWorkingContent,
        sourceContent,
        mergeResult,
        alreadyUpToDate,
        canFastForward,
      };
    });
  }

  /**
   * 完成合并：将最终合并（或用户逐段挑拣）后的正文写入双亲 merge commit，清理当前草稿。
   */
  completeMerge(
    repoDir: string,
    sourceBranch: string,
    mergedContent: string,
    wordCount?: number,
    message?: string
  ): Promise<ManuscriptRepoSnapshot> {
    return this.withRepoLock(repoDir, async () => {
      const normDir = normalizeVaultPath(repoDir);
      const safeSource = assertValidMiniBranchName(sourceBranch);
      const meta = await this.readMeta(normDir);

      if (meta.currentBranch === safeSource) {
        throw new Error('不能将分支合并到自身。');
      }
      const sourceHash = meta.branches[safeSource];
      if (!sourceHash) {
        throw new Error(`找不到源章节分支：${safeSource}`);
      }

      const mergeMessage =
        message?.trim() || `合并分支 "${safeSource}" 至 "${meta.currentBranch}"`;
      const extraParents = sourceHash !== meta.headHash ? [sourceHash] : [];
      const res = await this.commitUnlocked(
        normDir,
        mergeMessage,
        mergedContent,
        wordCount,
        extraParents
      );
      return res.snapshot;
    });
  }
}
