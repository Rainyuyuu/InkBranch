declare global {
  interface HTMLElement {
    empty(): void;
    addClass(...classes: string[]): void;
    removeClass(...classes: string[]): void;
    createDiv(opts?: { cls?: string | string[]; text?: string }): HTMLDivElement;
  }
}

declare module 'obsidian' {
  export function normalizePath(path: string): string;

  export interface DataAdapter {
    exists(normalizedPath: string, sensitive?: boolean): Promise<boolean>;
    read(normalizedPath: string): Promise<string>;
    write(normalizedPath: string, data: string): Promise<void>;
    writeBinary(normalizedPath: string, data: ArrayBuffer): Promise<void>;
    mkdir(normalizedPath: string): Promise<void>;
    list(normalizedPath: string): Promise<{ files: string[]; folders: string[] }>;
    remove(normalizedPath: string): Promise<void>;
    rmdir?(normalizedPath: string, recursive: boolean): Promise<void>;
    rename(normalizedPath: string, normalizedNewPath: string): Promise<void>;
    getResourcePath(normalizedPath: string): string;
  }

  export abstract class TAbstractFile {
    vault: Vault;
    path: string;
    name: string;
  }

  export interface FileStats {
    ctime: number;
    mtime: number;
    size: number;
  }

  export class TFile extends TAbstractFile {
    basename: string;
    extension: string;
    stat: FileStats;
  }

  export class TFolder extends TAbstractFile {
    children: TAbstractFile[];
  }

  export class Vault {
    adapter: DataAdapter;
    getAbstractFileByPath(path: string): TAbstractFile | null;
    getMarkdownFiles(): TFile[];
    create(path: string, data: string): Promise<TFile>;
    createFolder(path: string): Promise<TFolder>;
    modify(file: TFile, data: string): Promise<void>;
    read(file: TFile): Promise<string>;
    trash(file: TAbstractFile, system: boolean): Promise<void>;
    on(name: 'modify', callback: (file: TAbstractFile) => unknown): EventRef;
    on(name: 'delete', callback: (file: TAbstractFile) => unknown): EventRef;
    on(name: 'rename', callback: (file: TAbstractFile, oldPath: string) => unknown): EventRef;
  }

  export class WorkspaceLeaf {
    view: View;
    setViewState(viewState: { type: string; active?: boolean }): Promise<void>;
    openFile(file: TFile): Promise<void>;
  }

  export class Workspace {
    getLeavesOfType(type: string): WorkspaceLeaf[];
    getActiveViewOfType<T extends View>(type: new (...args: never[]) => T): T | null;
    getLeaf(newLeaf?: boolean | 'tab' | 'split' | 'window', direction?: 'vertical' | 'horizontal'): WorkspaceLeaf;
    revealLeaf(leaf: WorkspaceLeaf): void;
    on(name: 'css-change', callback: () => unknown): EventRef;
  }

  export interface EventRef {
    readonly __obsidianEventRefBrand?: 'EventRef';
  }

  export class App {
    vault: Vault;
    workspace: Workspace;
    loadLocalStorage(key: string): unknown;
    saveLocalStorage(key: string, data: unknown): void;
  }

  export class Notice {
    constructor(message: string, timeout?: number);
  }

  export abstract class View {
    app: App;
    leaf: WorkspaceLeaf;
    containerEl: HTMLElement;
    constructor(leaf: WorkspaceLeaf);
    abstract getViewType(): string;
    abstract getDisplayText(): string;
    getIcon(): string;
    onOpen(): Promise<void>;
    onClose(): Promise<void>;
  }

  export abstract class ItemView extends View {
    contentEl: HTMLElement;
  }

  export class Setting {
    constructor(containerEl: HTMLElement);
    setName(name: string): this;
    setDesc(desc: string): this;
    setHeading(): this;
    addText(cb: (text: TextComponent) => unknown): this;
    addToggle(cb: (toggle: ToggleComponent) => unknown): this;
    addButton(cb: (btn: ButtonComponent) => unknown): this;
  }

  export interface TextComponent {
    setPlaceholder(placeholder: string): this;
    setValue(value: string): this;
    onChange(cb: (value: string) => unknown): this;
  }

  export interface ToggleComponent {
    setValue(value: boolean): this;
    onChange(cb: (value: boolean) => unknown): this;
  }

  export interface ButtonComponent {
    setButtonText(name: string): this;
    setCta(): this;
    onClick(cb: () => unknown): this;
  }

  export abstract class PluginSettingTab {
    app: App;
    plugin: Plugin;
    containerEl: HTMLElement;
    constructor(app: App, plugin: Plugin);
    abstract display(): void;
  }

  export interface PluginManifest {
    id: string;
    name: string;
    version: string;
    minAppVersion: string;
    description: string;
    author: string;
    isDesktopOnly: boolean;
  }

  export abstract class Plugin {
    app: App;
    manifest: PluginManifest;
    constructor(app: App, manifest: PluginManifest);
    loadData(): Promise<unknown>;
    saveData(data: unknown): Promise<void>;
    registerView(type: string, viewCreator: (leaf: WorkspaceLeaf) => View): void;
    addRibbonIcon(icon: string, title: string, callback: (evt: MouseEvent) => unknown): HTMLElement;
    addCommand(command: {
      id: string;
      name: string;
      callback?: () => unknown;
    }): void;
    addSettingTab(settingTab: PluginSettingTab): void;
    registerEvent(eventRef: EventRef): void;
    onload(): Promise<void> | void;
    onunload(): void;
  }
}
