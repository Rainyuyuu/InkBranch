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
import {
  clearHostBridges,
  flushRegisteredHostHandlers,
  setHostBridges,
} from '../src/lib/hostBridge';
import type { InspirationItem } from '../src/types/inspiration';
import type { InkBranchHostAPI, ObsidianHostBridge } from '../src/types/novel';
import { VaultInspirations } from './vaultInspirations';
import { VaultMiniGit, joinVaultPath, sanitizeFolderSegment } from './vaultMiniGit';

export const VIEW_TYPE_INKBRANCH = 'inkbranch-workbench';

interface InkBranchPluginSettings {
  rootFolder: string;
  materialsFolder: string;
  draftsFolder: string;
  followObsidianTheme: boolean;
}

const DEFAULT_PLUGIN_SETTINGS: InkBranchPluginSettings = {
  rootFolder: 'InkBranch',
  materialsFolder: 'InkBranch/materials',
  draftsFolder: '小说正文',
  followObsidianTheme: true,
};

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
  private vaultInspirations!: VaultInspirations;
  private readonly bridgeOwner = Symbol('inkbranch-obsidian-plugin');

  async onload(): Promise<void> {
    await this.loadSettings();

    this.miniGit = new VaultMiniGit(this.app.vault.adapter, this.settings.rootFolder);
    this.vaultInspirations = new VaultInspirations(
      this.app.vault.adapter,
      this.settings.rootFolder,
      this.settings.materialsFolder
    );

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
    void flushRegisteredHostHandlers().finally(() => {
      clearHostBridges(owner);
    });
  }

  async loadSettings(): Promise<void> {
    const raw = (await this.loadData()) as Partial<InkBranchPluginSettings> | null;
    this.settings = { ...DEFAULT_PLUGIN_SETTINGS, ...(raw ?? {}) };
  }

  async saveSettings(): Promise<void> {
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
      },
      this.bridgeOwner
    );
  }
}
