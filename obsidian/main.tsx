import {
  ItemView,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  TFile,
  normalizePath,
  type WorkspaceLeaf,
} from 'obsidian';
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../src/App';
import { countBodyWords } from '../src/lib/frontmatter';
import {
  clearHostBridges,
  flushRegisteredHostHandlers,
  setHostBridges,
} from '../src/lib/hostBridge';
import { ManuscriptMiniGit } from '../src/lib/manuscriptMiniGit';
import { VaultTrashStore } from '../src/lib/vaultTrash';
import type { InspirationItem } from '../src/types/inspiration';
import type {
  InkBranchHostAPI,
  InkBranchManuscriptBridge,
  ManuscriptVaultEvent,
  ObsidianHostBridge,
} from '../src/types/novel';
import type { BookTrashRecord, InkBranchTrashBridge } from '../src/types/trash';
import { VaultInspirations } from './vaultInspirations';
import { VaultMiniGit, joinVaultPath, sanitizeFolderSegment } from './vaultMiniGit';

export const VIEW_TYPE_INKBRANCH = 'inkbranch-workbench';

interface ManuscriptStatCacheEntry {
  mtime: number;
  wordCount: number;
}

interface InkBranchPluginSettings {
  rootFolder: string;
  materialsFolder: string;
  draftsFolder: string;
  followObsidianTheme: boolean;
  manuscriptStatCache?: Record<string, ManuscriptStatCacheEntry>;
}

const DEFAULT_PLUGIN_SETTINGS: InkBranchPluginSettings = {
  rootFolder: 'InkBranch',
  materialsFolder: 'InkBranch/materials',
  draftsFolder: '小说正文',
  followObsidianTheme: true,
};

const SELF_WRITE_ECHO_WINDOW_MS = 1500;
const MANUSCRIPT_STAT_CACHE_MAX_ENTRIES = 1500;
const MANUSCRIPT_STAT_SAVE_DEBOUNCE_MS = 1500;
const MANUSCRIPT_STAT_BATCH_SIZE = 16;

function toSafeVaultPath(raw: string): string {
  const trimmed = (raw ?? '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!trimmed) return '';
  const norm = normalizePath(trimmed);
  return norm === '/' || norm === '.' ? '' : norm;
}

class InkBranchView extends ItemView {
  private reactRoot: Root | null = null;
  private mountEl: HTMLDivElement | null = null;

  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE_INKBRANCH;
  }

  getDisplayText(): string {
    return '墨枝 InkBranch';
  }

  getIcon(): string {
    return 'feather';
  }

  async onOpen(): Promise<void> {
    const container = this.contentEl;
    container.empty();
    container.addClass('inkbranch-obsidian-leaf-content');

    const mount = container.createDiv({ cls: 'inkbranch-obsidian-root' });
    this.mountEl = mount;

    this.reactRoot = createRoot(mount);
    this.reactRoot.render(React.createElement(App));
  }

  async onClose(): Promise<void> {
    await flushRegisteredHostHandlers();
    if (this.reactRoot) {
      this.reactRoot.unmount();
      this.reactRoot = null;
    }
    if (this.mountEl) {
      this.mountEl.remove();
      this.mountEl = null;
    }
    this.contentEl.removeClass('inkbranch-obsidian-leaf-content');
  }
}

class InkBranchSettingTab extends PluginSettingTab {
  private readonly pluginRef: InkBranchObsidianPlugin;

  constructor(plugin: InkBranchObsidianPlugin) {
    super(plugin.app, plugin);
    this.pluginRef = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl).setName('墨枝 InkBranch · 长篇小说大纲与多线创作台').setHeading();

    new Setting(containerEl)
      .setName('大纲与灵感库存放目录')
      .setDesc('存放在当前 Obsidian 库中的相对路径（纯 JSON 不可变快照，天然兼容坚果云同步与手机端）')
      .addText((text) =>
        text
          .setPlaceholder('InkBranch')
          .setValue(this.pluginRef.settings.rootFolder)
          .onChange(async (value) => {
            this.pluginRef.settings.rootFolder = normalizePath(value.trim() || 'InkBranch');
            await this.pluginRef.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName('素材图片专用文件夹')
      .setDesc('「参考素材」的本地图片会专门存放在此目录（可改为如「素材库」等任意库内目录，修改后旧素材图片仍可正常显示）')
      .addText((text) =>
        text
          .setPlaceholder('InkBranch/materials')
          .setValue(this.pluginRef.settings.materialsFolder)
          .onChange(async (value) => {
            this.pluginRef.settings.materialsFolder = normalizePath(
              value.trim() || `${this.pluginRef.settings.rootFolder}/materials`
            );
            await this.pluginRef.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName('正文笔记默认目录')
      .setDesc('在场景工作台或章节编排点击「分屏写正文」时，新建 Markdown 稿件的默认存放目录')
      .addText((text) =>
        text
          .setPlaceholder('小说正文')
          .setValue(this.pluginRef.settings.draftsFolder)
          .onChange(async (value) => {
            this.pluginRef.settings.draftsFolder = normalizePath(value.trim() || '小说正文');
            await this.pluginRef.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName('自动跟随 Obsidian 深浅色主题')
      .setDesc('开启后切换 Obsidian 明暗模式时，墨枝工作台自动同步切换深浅色')
      .addToggle((toggle) =>
        toggle.setValue(this.pluginRef.settings.followObsidianTheme).onChange(async (value) => {
          this.pluginRef.settings.followObsidianTheme = value;
          await this.pluginRef.saveSettings();
          window.dispatchEvent(new Event('inkbranch:obsidian-theme-change'));
        })
      );

    new Setting(containerEl)
      .setName('打开工作台')
      .setDesc('在当前窗口打开墨枝长篇小说大纲工作台标签页')
      .addButton((btn) =>
        btn
          .setButtonText('打开墨枝 InkBranch')
          .setCta()
          .onClick(() => {
            void this.pluginRef.activateView();
          })
      );
  }
}

export default class InkBranchObsidianPlugin extends Plugin {
  settings: InkBranchPluginSettings = { ...DEFAULT_PLUGIN_SETTINGS };
  private miniGit!: VaultMiniGit;
  private manuscriptGit!: ManuscriptMiniGit;
  private trashStore!: VaultTrashStore;
  private vaultInspirations!: VaultInspirations;
  private readonly bridgeOwner = Symbol('inkbranch-obsidian-plugin');
  private readonly manuscriptLocks = new Map<string, Promise<unknown>>();
  private readonly recentSelfWrites = new Map<string, { content: string; mtime: number; at: number }>();
  private readonly manuscriptStatCache = new Map<string, ManuscriptStatCacheEntry>();
  private readonly vaultEventListeners = new Set<(ev: ManuscriptVaultEvent) => void>();
  private statCacheSaveTimer: number | null = null;
  private statCacheDirty = false;

  async onload(): Promise<void> {
    await this.loadSettings();

    this.miniGit = new VaultMiniGit(this.app.vault.adapter, this.settings.rootFolder);
    this.manuscriptGit = new ManuscriptMiniGit(this.app.vault.adapter);
    this.trashStore = new VaultTrashStore(this.app.vault.adapter);
    this.vaultInspirations = new VaultInspirations(
      this.app.vault.adapter,
      this.settings.rootFolder,
      this.settings.materialsFolder
    );

    this.registerManuscriptVaultListeners();
    this.installHostBridges();

    this.registerView(VIEW_TYPE_INKBRANCH, (leaf) => new InkBranchView(leaf));

    this.addRibbonIcon('feather', '打开墨枝 InkBranch 小说大纲工作台', () => {
      void this.activateView();
    });

    this.addCommand({
      id: 'open-workbench',
      name: '打开墨枝小说大纲工作台',
      callback: () => {
        void this.activateView();
      },
    });

    this.addCommand({
      id: 'quick-capture-inspiration',
      name: '随手记一条灵感或素材',
      callback: async () => {
        await this.activateView();
        window.setTimeout(() => {
          window.dispatchEvent(new Event('inkbranch:open-quick-inspiration'));
        }, 120);
      },
    });

    this.addSettingTab(new InkBranchSettingTab(this));

    this.registerEvent(
      this.app.workspace.on('css-change', () => {
        window.dispatchEvent(new Event('inkbranch:obsidian-theme-change'));
      })
    );
  }

  onunload(): void {
    const owner = this.bridgeOwner;
    if (this.statCacheSaveTimer !== null) {
      window.clearTimeout(this.statCacheSaveTimer);
      this.statCacheSaveTimer = null;
    }
    const flushStatPromise = this.statCacheDirty
      ? this.flushPersistStatCache()
      : Promise.resolve();
    this.vaultEventListeners.clear();
    this.recentSelfWrites.clear();
    this.manuscriptStatCache.clear();
    this.manuscriptLocks.clear();
    void Promise.all([flushRegisteredHostHandlers(), flushStatPromise]).finally(() => {
      clearHostBridges(owner);
    });
  }

  private serializeManuscriptStatCache(): Record<string, ManuscriptStatCacheEntry> {
    const out: Record<string, ManuscriptStatCacheEntry> = {};
    const entries = Array.from(this.manuscriptStatCache.entries());
    const start = Math.max(0, entries.length - MANUSCRIPT_STAT_CACHE_MAX_ENTRIES);
    for (let i = start; i < entries.length; i++) {
      const [key, entry] = entries[i];
      out[key] = { mtime: entry.mtime, wordCount: entry.wordCount };
    }
    return out;
  }

  private schedulePersistStatCache(): void {
    this.statCacheDirty = true;
    if (this.statCacheSaveTimer !== null) {
      window.clearTimeout(this.statCacheSaveTimer);
    }
    this.statCacheSaveTimer = window.setTimeout(() => {
      this.statCacheSaveTimer = null;
      void this.flushPersistStatCache();
    }, MANUSCRIPT_STAT_SAVE_DEBOUNCE_MS);
  }

  private async flushPersistStatCache(): Promise<void> {
    if (this.statCacheSaveTimer !== null) {
      window.clearTimeout(this.statCacheSaveTimer);
      this.statCacheSaveTimer = null;
    }
    if (!this.statCacheDirty) return;
    this.statCacheDirty = false;
    this.settings.manuscriptStatCache = this.serializeManuscriptStatCache();
    try {
      await this.saveData(this.settings);
    } catch {
      // Best-effort persistence for manuscript stat cache
    }
  }

  private setManuscriptStatCache(normPath: string, mtime: number, wordCount: number): void {
    const existing = this.manuscriptStatCache.get(normPath);
    const changed =
      !existing || existing.mtime !== mtime || existing.wordCount !== wordCount;
    if (existing) {
      this.manuscriptStatCache.delete(normPath);
    }
    this.manuscriptStatCache.set(normPath, { mtime, wordCount });
    while (this.manuscriptStatCache.size > MANUSCRIPT_STAT_CACHE_MAX_ENTRIES) {
      const oldestKey = this.manuscriptStatCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.manuscriptStatCache.delete(oldestKey);
      } else {
        break;
      }
    }
    if (changed) {
      this.schedulePersistStatCache();
    }
  }

  private deleteManuscriptStatCache(normPath: string): void {
    if (this.manuscriptStatCache.delete(normPath)) {
      this.schedulePersistStatCache();
    }
  }

  private pruneExpiredSelfWrites(now = Date.now()): void {
    for (const [key, entry] of this.recentSelfWrites.entries()) {
      if (now - entry.at > SELF_WRITE_ECHO_WINDOW_MS) {
        this.recentSelfWrites.delete(key);
      }
    }
  }

  private recordSelfWrite(normPath: string, content: string, mtime: number): void {
    const now = Date.now();
    this.pruneExpiredSelfWrites(now);
    this.recentSelfWrites.set(normPath, { content, mtime, at: now });
  }

  private emitVaultEvent(ev: ManuscriptVaultEvent): void {
    for (const listener of Array.from(this.vaultEventListeners)) {
      try {
        listener(ev);
      } catch {
        // Isolate listener failures so other subscribers still receive vault events
      }
    }
  }

  private registerManuscriptVaultListeners(): void {
    this.registerEvent(
      this.app.vault.on('modify', (abstractFile) => {
        if (!(abstractFile instanceof TFile) || abstractFile.extension !== 'md') return;
        const norm = toSafeVaultPath(abstractFile.path);
        if (!norm) return;
        const now = Date.now();
        this.pruneExpiredSelfWrites(now);
        const mtime = abstractFile.stat?.mtime ?? now;
        const selfWrite = this.recentSelfWrites.get(norm);
        if (selfWrite) {
          const age = now - selfWrite.at;
          if (age <= SELF_WRITE_ECHO_WINDOW_MS) {
            if (selfWrite.mtime === mtime) {
              return;
            }
            void this.app.vault
              .read(abstractFile)
              .then((diskContent) => {
                const latestSelf = this.recentSelfWrites.get(norm);
                if (
                  latestSelf &&
                  Date.now() - latestSelf.at <= SELF_WRITE_ECHO_WINDOW_MS &&
                  diskContent === latestSelf.content
                ) {
                  return;
                }
                this.deleteManuscriptStatCache(norm);
                this.emitVaultEvent({
                  kind: 'modify',
                  path: norm,
                  mtime: abstractFile.stat?.mtime ?? mtime,
                });
              })
              .catch(() => {
                this.deleteManuscriptStatCache(norm);
                this.emitVaultEvent({ kind: 'modify', path: norm, mtime });
              });
            return;
          }
          this.recentSelfWrites.delete(norm);
        }
        this.deleteManuscriptStatCache(norm);
        this.emitVaultEvent({ kind: 'modify', path: norm, mtime });
      })
    );

    this.registerEvent(
      this.app.vault.on('rename', (abstractFile, oldPath) => {
        if (!(abstractFile instanceof TFile)) return;
        const normOld = toSafeVaultPath(oldPath);
        const normNew = toSafeVaultPath(abstractFile.path);
        if (normOld) {
          this.deleteManuscriptStatCache(normOld);
          this.recentSelfWrites.delete(normOld);
        }
        if (!normOld || !normNew) return;
        if (abstractFile.extension !== 'md' && !normOld.toLowerCase().endsWith('.md')) return;
        this.emitVaultEvent({ kind: 'rename', oldPath: normOld, newPath: normNew });
      })
    );

    this.registerEvent(
      this.app.vault.on('delete', (abstractFile) => {
        if (!(abstractFile instanceof TFile)) return;
        const norm = toSafeVaultPath(abstractFile.path);
        if (!norm) return;
        this.deleteManuscriptStatCache(norm);
        this.recentSelfWrites.delete(norm);
        if (abstractFile.extension !== 'md') return;
        this.emitVaultEvent({ kind: 'delete', path: norm });
      })
    );
  }

  private async withManuscriptLock<T>(normPath: string, task: () => Promise<T>): Promise<T> {
    const prev = this.manuscriptLocks.get(normPath) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chain = prev.then(() => gate);
    this.manuscriptLocks.set(normPath, chain);
    await prev;
    try {
      return await task();
    } finally {
      release();
      if (this.manuscriptLocks.get(normPath) === chain) {
        this.manuscriptLocks.delete(normPath);
      }
    }
  }

  async loadSettings(): Promise<void> {
    const raw = (await this.loadData()) as Partial<InkBranchPluginSettings> | null;
    this.settings = { ...DEFAULT_PLUGIN_SETTINGS, ...(raw ?? {}) };
    this.manuscriptStatCache.clear();
    const persisted = raw?.manuscriptStatCache;
    if (persisted && typeof persisted === 'object') {
      const entries = Object.entries(persisted);
      const start = Math.max(0, entries.length - MANUSCRIPT_STAT_CACHE_MAX_ENTRIES);
      for (let i = start; i < entries.length; i++) {
        const [rawKey, entry] = entries[i];
        const normKey = toSafeVaultPath(rawKey);
        if (
          normKey &&
          entry &&
          typeof entry === 'object' &&
          typeof entry.mtime === 'number' &&
          Number.isFinite(entry.mtime) &&
          typeof entry.wordCount === 'number' &&
          Number.isFinite(entry.wordCount) &&
          entry.wordCount >= 0
        ) {
          this.manuscriptStatCache.set(normKey, {
            mtime: entry.mtime,
            wordCount: entry.wordCount,
          });
        }
      }
    }
  }

  async saveSettings(): Promise<void> {
    if (this.statCacheSaveTimer !== null) {
      window.clearTimeout(this.statCacheSaveTimer);
      this.statCacheSaveTimer = null;
    }
    this.statCacheDirty = false;
    this.settings.manuscriptStatCache = this.serializeManuscriptStatCache();
    await this.saveData(this.settings);
    this.miniGit?.setRootFolder(this.settings.rootFolder);
    this.vaultInspirations?.setRootFolder(this.settings.rootFolder);
    this.vaultInspirations?.setMaterialsFolder(this.settings.materialsFolder);
  }

  async activateView(): Promise<void> {
    const { workspace } = this.app;
    let leaf: WorkspaceLeaf | null = workspace.getLeavesOfType(VIEW_TYPE_INKBRANCH)[0] ?? null;
    if (!leaf) {
      leaf = workspace.getLeaf('tab');
      await leaf.setViewState({ type: VIEW_TYPE_INKBRANCH, active: true });
    }
    workspace.revealLeaf(leaf);
  }

  private async ensureVaultFolder(folderPath: string): Promise<void> {
    const norm = normalizePath(folderPath);
    if (!norm) return;
    const parts = norm.split('/');
    let acc = '';
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part;
      if (!(await this.app.vault.adapter.exists(acc))) {
        await this.app.vault.createFolder(acc);
      }
    }
  }

  private async removeVaultDirRecursive(dirPath: string): Promise<boolean> {
    const norm = toSafeVaultPath(dirPath);
    if (!norm) return false;
    const adapter = this.app.vault.adapter;
    if (!(await adapter.exists(norm))) return false;
    try {
      const listed = await adapter.list(norm);
      for (const subFolder of listed.folders) {
        await this.removeVaultDirRecursive(subFolder);
      }
      for (const file of listed.files) {
        const normFile = toSafeVaultPath(file);
        if (normFile && (await adapter.exists(normFile))) {
          await adapter.remove(normFile);
        }
      }
    } catch {
      // Directory might be empty or unreadable; attempt directory removal below
    }
    if (typeof adapter.rmdir === 'function') {
      await adapter.rmdir(norm, true);
    } else if (await adapter.exists(norm)) {
      await adapter.remove(norm);
    }
    return true;
  }

  private installHostBridges(): void {
    const miniGit = this.miniGit;
    const vaultInsp = this.vaultInspirations;

    const api: InkBranchHostAPI = {
      hasHostBackend: true,
      isObsidian: true,
      getDefaultDemoPath: async () => miniGit.getDefaultDemoPath(),
      getRootFolder: () => miniGit.getRootFolder(),
      listVaultBooks: () => miniGit.listBooks(),
      selectFolder: async () => null,
      revealFolder: async (dirPath: string) => {
        const outlinePath = joinVaultPath(dirPath, 'OUTLINE.md');
        const abstract = this.app.vault.getAbstractFileByPath(outlinePath);
        if (abstract instanceof TFile) {
          const leaf = this.app.workspace.getLeaf('split', 'vertical');
          await leaf.openFile(abstract);
        } else {
          new Notice(`作品库位置：${dirPath}`);
        }
      },
      openProject: (dirPath, seedData) => miniGit.openOrSeedProject(dirPath, seedData),
      createProject: (dirPath, initialData, initialEvaluations) =>
        miniGit.createProject(dirPath, initialData, initialEvaluations),
      createProjectInParent: (parentDir, folderName, initialData) =>
        miniGit.createProjectInParent(parentDir || miniGit.getRootFolder(), folderName, initialData),
      renameProject: (dirPath, newTitle) => miniGit.renameProject(dirPath, newTitle),
      getRepoState: (dirPath) => miniGit.getRepoState(dirPath),
      saveWorkingData: (dirPath, data) => miniGit.saveWorkingData(dirPath, data),
      saveEvaluations: (dirPath, evaluations) => miniGit.saveEvaluations(dirPath, evaluations),
      commit: (dirPath, message, data) => miniGit.commit(dirPath, message, data),
      createBranch: (dirPath, branchName, fromRef, dataToCommit) =>
        miniGit.createBranch(dirPath, branchName, fromRef, dataToCommit),
      checkoutBranch: (dirPath, branchName, discardChanges) =>
        miniGit.checkoutBranch(dirPath, branchName, discardChanges),
      deleteBranch: (dirPath, branchName) => miniGit.deleteBranch(dirPath, branchName),
      mergeBranch: (dirPath, sourceBranch) => miniGit.mergeBranch(dirPath, sourceBranch),
      readRefData: (dirPath, ref) => miniGit.readRefData(dirPath, ref),
      discardChanges: (dirPath) => miniGit.discardChanges(dirPath),
      exportMarkdown: async (dirPath, markdown, suggestedName) => {
        const savedPath = await miniGit.exportMarkdownToVault(dirPath, markdown, suggestedName);
        new Notice(`已导出 Markdown 至 Vault：${savedPath}`);
        return savedPath;
      },
      saveAsset: (dirPath, fileName, dataBase64) => miniGit.saveAsset(dirPath, fileName, dataBase64),
      resolveAssetUrl: (dirPath, ref) => miniGit.resolveAssetUrl(dirPath, ref),
    };

    const obsBridge: ObsidianHostBridge = {
      isObsidian: true,
      isActiveView: () => Boolean(this.app.workspace.getActiveViewOfType(InkBranchView)),
      getRootFolder: () => this.settings.rootFolder,
      getDraftsFolder: () => this.settings.draftsFolder,
      shouldFollowObsidianTheme: () => this.settings.followObsidianTheme,
      isObsidianDark: () => document.body.classList.contains('theme-dark'),
      loadLocalStorage: (key: string) => {
        const val = this.app.loadLocalStorage(key);
        if (val === null || val === undefined) return null;
        return typeof val === 'string' ? val : JSON.stringify(val);
      },
      saveLocalStorage: (key: string, value: string | null) => {
        this.app.saveLocalStorage(key, value);
      },
      exportTextFile: async (dirPath: string | null, fileName: string, content: string) => {
        const savedPath = await miniGit.exportMarkdownToVault(dirPath, content, fileName);
        new Notice(`已导出至 Vault：${savedPath}`);
        return savedPath;
      },
      listMarkdownNotes: () => {
        const rootPrefix = `${normalizePath(this.settings.rootFolder || 'InkBranch')}/`;
        return this.app.vault
          .getMarkdownFiles()
          .filter((f) => !f.path.startsWith(rootPrefix) || !f.path.endsWith('/OUTLINE.md'))
          .map((f) => ({ path: f.path, basename: f.basename }))
          .sort((a, b) => a.path.localeCompare(b.path, 'zh-CN'));
      },
      openVaultNote: async (notePath: string) => {
        const norm = normalizePath(notePath);
        const file = this.app.vault.getAbstractFileByPath(norm);
        if (!(file instanceof TFile)) {
          new Notice(`未找到笔记：${norm}`);
          return false;
        }
        const isNarrow = window.innerWidth < 860;
        const leaf = isNarrow
          ? this.app.workspace.getLeaf('tab')
          : this.app.workspace.getLeaf('split', 'vertical');
        await leaf.openFile(file);
        return true;
      },
      openOrCreateDraftNote: async (params) => {
        const bookFolder = sanitizeFolderSegment(params.bookTitle || '未命名作品');
        const safeNoteTitle = sanitizeFolderSegment(params.title || '未命名正文');
        const targetPath = normalizePath(
          params.existingPath?.trim()
            ? params.existingPath.trim()
            : joinVaultPath(this.settings.draftsFolder, bookFolder, `${safeNoteTitle}.md`)
        );

        let file = this.app.vault.getAbstractFileByPath(targetPath);
        if (!(file instanceof TFile)) {
          const slashIdx = targetPath.lastIndexOf('/');
          if (slashIdx > 0) {
            await this.ensureVaultFolder(targetPath.slice(0, slashIdx));
          }
          file = await this.app.vault.create(targetPath, params.initialContent || `# ${params.title}\n\n`);
          new Notice(`已创建正文笔记：${targetPath}`);
        }

        const isNarrow = window.innerWidth < 860;
        const leaf = isNarrow
          ? this.app.workspace.getLeaf('tab')
          : this.app.workspace.getLeaf('split', 'vertical');
        await leaf.openFile(file as TFile);
        return targetPath;
      },
    };

    const manuscriptBridge: InkBranchManuscriptBridge = {
      isPersistentVault: true,
      resolveDefaultChapterPath: ({ bookTitle, chapterTitle, branchSuffix }) => {
        const draftsRoot = toSafeVaultPath(this.settings.draftsFolder || '小说正文') || '小说正文';
        const safeBook = sanitizeFolderSegment(bookTitle?.trim() || '未命名作品');
        const safeChapter = sanitizeFolderSegment(chapterTitle?.trim() || '未命名章节');
        const trimmedSuffix = branchSuffix?.trim();
        const fileName = trimmedSuffix
          ? `${safeChapter} [${sanitizeFolderSegment(trimmedSuffix)}].md`
          : `${safeChapter}.md`;
        return toSafeVaultPath(joinVaultPath(draftsRoot, safeBook, fileName));
      },
      readManuscript: async (notePath: string) => {
        const norm = toSafeVaultPath(notePath);
        if (!norm) {
          return { path: '', content: '', mtime: 0, exists: false };
        }
        const abstract = this.app.vault.getAbstractFileByPath(norm);
        if (!(abstract instanceof TFile)) {
          return { path: norm, content: '', mtime: 0, exists: false };
        }
        const content = await this.app.vault.read(abstract);
        const mtime = abstract.stat?.mtime ?? 0;
        this.setManuscriptStatCache(norm, mtime, countBodyWords(content));
        return { path: norm, content, mtime, exists: true };
      },
      writeManuscript: async ({ path: notePath, content, expectedMtime, expectedContent, forceOverwrite }) => {
        const norm = toSafeVaultPath(notePath);
        if (!norm) {
          throw new Error('Invalid manuscript path');
        }
        return this.withManuscriptLock(norm, async () => {
          const existing = this.app.vault.getAbstractFileByPath(norm);
          if (existing instanceof TFile) {
            if (!forceOverwrite && expectedMtime !== undefined) {
              const diskMtime = existing.stat?.mtime ?? 0;
              if (diskMtime !== expectedMtime) {
                const diskContent = await this.app.vault.read(existing);
                if (expectedContent === undefined || diskContent !== expectedContent) {
                  return {
                    path: norm,
                    mtime: diskMtime,
                    conflict: {
                      diskContent,
                      diskMtime,
                    },
                  };
                }
              }
            }
            this.recordSelfWrite(norm, content, existing.stat?.mtime ?? Date.now());
            await this.app.vault.modify(existing, content);
            const newMtime = existing.stat?.mtime ?? Date.now();
            this.recordSelfWrite(norm, content, newMtime);
            this.setManuscriptStatCache(norm, newMtime, countBodyWords(content));
            return { path: norm, mtime: newMtime };
          }

          const slashIdx = norm.lastIndexOf('/');
          if (slashIdx > 0) {
            await this.ensureVaultFolder(norm.slice(0, slashIdx));
          }
          this.recordSelfWrite(norm, content, Date.now());
          const created = await this.app.vault.create(norm, content);
          const newMtime = created.stat?.mtime ?? Date.now();
          this.recordSelfWrite(norm, content, newMtime);
          this.setManuscriptStatCache(norm, newMtime, countBodyWords(content));
          return { path: norm, mtime: newMtime };
        });
      },
      copyManuscript: async (sourcePath: string, targetPath: string, fallbackContent?: string) => {
        const normSource = toSafeVaultPath(sourcePath);
        const normTargetBase = toSafeVaultPath(targetPath);
        if (!normTargetBase) {
          throw new Error('Invalid target manuscript path');
        }
        const srcFile = normSource ? this.app.vault.getAbstractFileByPath(normSource) : null;
        const content =
          srcFile instanceof TFile ? await this.app.vault.read(srcFile) : (fallbackContent ?? '');

        const dotIdx = normTargetBase.lastIndexOf('.');
        const slashIdx = normTargetBase.lastIndexOf('/');
        const hasExt = dotIdx > slashIdx;
        const stem = hasExt ? normTargetBase.slice(0, dotIdx) : normTargetBase;
        const ext = hasExt ? normTargetBase.slice(dotIdx) : '';

        let finalTarget = normTargetBase;
        let counter = 2;
        while (
          this.app.vault.getAbstractFileByPath(finalTarget) ||
          (await this.app.vault.adapter.exists(finalTarget))
        ) {
          finalTarget = toSafeVaultPath(`${stem} (${counter})${ext}`);
          counter += 1;
        }

        return this.withManuscriptLock(finalTarget, async () => {
          const dirIdx = finalTarget.lastIndexOf('/');
          if (dirIdx > 0) {
            await this.ensureVaultFolder(finalTarget.slice(0, dirIdx));
          }
          this.recordSelfWrite(finalTarget, content, Date.now());
          const created = await this.app.vault.create(finalTarget, content);
          const newMtime = created.stat?.mtime ?? Date.now();
          this.recordSelfWrite(finalTarget, content, newMtime);
          this.setManuscriptStatCache(finalTarget, newMtime, countBodyWords(content));
          return finalTarget;
        });
      },
      statManuscripts: async (paths: string[]) => {
        const out: Record<string, { exists: boolean; mtime: number; wordCount: number }> = {};
        const missByNorm = new Map<
          string,
          { rawPaths: string[]; norm: string; file: TFile; mtime: number }
        >();

        for (const rawPath of paths) {
          const norm = toSafeVaultPath(rawPath);
          if (!norm) {
            out[rawPath] = { exists: false, mtime: 0, wordCount: 0 };
            continue;
          }
          const file = this.app.vault.getAbstractFileByPath(norm);
          if (!(file instanceof TFile)) {
            this.deleteManuscriptStatCache(norm);
            out[rawPath] = { exists: false, mtime: 0, wordCount: 0 };
            continue;
          }
          const mtime = file.stat?.mtime ?? 0;
          const cached = this.manuscriptStatCache.get(norm);
          if (cached && cached.mtime === mtime) {
            // 命中缓存时仅刷新 LRU 顺序，不触发磁盘落盘
            this.manuscriptStatCache.delete(norm);
            this.manuscriptStatCache.set(norm, cached);
            out[rawPath] = { exists: true, mtime, wordCount: cached.wordCount };
            continue;
          }
          const existingMiss = missByNorm.get(norm);
          if (existingMiss) {
            existingMiss.rawPaths.push(rawPath);
          } else {
            missByNorm.set(norm, { rawPaths: [rawPath], norm, file, mtime });
          }
        }

        const missList = Array.from(missByNorm.values());
        for (let i = 0; i < missList.length; i += MANUSCRIPT_STAT_BATCH_SIZE) {
          const batch = missList.slice(i, i + MANUSCRIPT_STAT_BATCH_SIZE);
          await Promise.all(
            batch.map(async ({ rawPaths, norm, file, mtime }) => {
              try {
                const content = await this.app.vault.read(file);
                const wordCount = countBodyWords(content);
                this.setManuscriptStatCache(norm, mtime, wordCount);
                for (const rawPath of rawPaths) {
                  out[rawPath] = { exists: true, mtime, wordCount };
                }
              } catch {
                for (const rawPath of rawPaths) {
                  out[rawPath] = { exists: false, mtime: 0, wordCount: 0 };
                }
              }
            })
          );
          if (i + MANUSCRIPT_STAT_BATCH_SIZE < missList.length) {
            await new Promise<void>((resolve) => {
              window.setTimeout(resolve, 0);
            });
          }
        }

        return out;
      },
      subscribeVaultEvents: (listener) => {
        this.vaultEventListeners.add(listener);
        return () => {
          this.vaultEventListeners.delete(listener);
        };
      },
      openInNativePane: (notePath: string) => obsBridge.openVaultNote(notePath),
    };

    const trashBridge: InkBranchTrashBridge = {
      loadBookTrash: (bookDir) => this.trashStore.loadRecords<BookTrashRecord>(bookDir),
      saveBookTrash: (bookDir, records) =>
        this.trashStore.saveRecords<BookTrashRecord>(bookDir, records),
      loadInspirationTrash: () => vaultInsp.loadTrash(),
      saveInspirationTrash: (records) => vaultInsp.saveTrash(records),
      checkChapterAssetRefs: (bookDir, chapterId, linkedNotePath, manuscriptGitId) =>
        miniGit.checkChapterExternalAssetRefs(bookDir, chapterId, linkedNotePath, manuscriptGitId),
      trashManuscriptFile: async (notePath: string) => {
        const norm = toSafeVaultPath(notePath);
        if (!norm) return false;
        const file = this.app.vault.getAbstractFileByPath(norm);
        if (!(file instanceof TFile)) return false;
        await this.app.vault.trash(file, true);
        this.deleteManuscriptStatCache(norm);
        this.recentSelfWrites.delete(norm);
        return true;
      },
      removeChapterGitDir: async (bookDir: string, manuscriptGitId: string) => {
        const normBookDir = toSafeVaultPath(bookDir);
        const rawGitId = manuscriptGitId?.trim();
        if (!normBookDir || !rawGitId) return false;
        const safeGitId = sanitizeFolderSegment(rawGitId);
        const gitRoot = toSafeVaultPath(joinVaultPath(normBookDir, 'manuscript-git'));
        const targetDir = toSafeVaultPath(joinVaultPath(gitRoot, safeGitId));
        if (!gitRoot || !targetDir || !targetDir.startsWith(`${gitRoot}/`)) return false;
        return this.removeVaultDirRecursive(targetDir);
      },
    };

    setHostBridges(
      {
        api,
        inspirations: {
          load: () => vaultInsp.load(),
          save: (items) => vaultInsp.save(items as InspirationItem[]),
          saveMedia: (fileName, dataBase64, kind) =>
            vaultInsp.saveMedia(fileName, dataBase64, kind),
          resolveMediaUrl: (ref) => vaultInsp.resolveMediaUrl(ref),
          getMaterialsDir: () => vaultInsp.getMaterialsDir(),
          cleanupUnusedMedia: async (candidateRefs, currentItems) => {
            const extraRefs = await miniGit.collectAllBookMediaRefs();
            return vaultInsp.cleanupUnusedRefs(
              candidateRefs,
              currentItems as InspirationItem[],
              extraRefs
            );
          },
          scanOrphanMedia: async (currentItems) => {
            const extraRefs = await miniGit.collectAllBookMediaRefs();
            return vaultInsp.scanOrphanMedia(currentItems as InspirationItem[], extraRefs);
          },
          removeOrphanMedia: async (paths, currentItems) => {
            const extraRefs = await miniGit.collectAllBookMediaRefs();
            return vaultInsp.removeOrphanMedia(paths, currentItems as InspirationItem[], extraRefs);
          },
          revealFolder: async () => {
            new Notice(
              `灵感目录：${vaultInsp.getStorageDir()} · 素材专用目录：${vaultInsp.getMaterialsDir()}`
            );
          },
          openExternal: async (url) => {
            if (/^https?:\/\//i.test(url)) {
              window.open(url, '_blank', 'noopener,noreferrer');
            }
          },
        },
        obsidian: obsBridge,
        manuscript: manuscriptBridge,
        manuscriptGit: this.manuscriptGit,
        trash: trashBridge,
      },
      this.bridgeOwner
    );
  }
}
