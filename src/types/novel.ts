export type PlotStatus = 'idea' | 'draft' | 'locked' | 'cut';

export interface StoryMeta {
  id: string;
  title: string;
  subtitle: string;
  author: string;
  genre: string;
  logline: string;
  createdAt: string;
  updatedAt: string;
}

export interface TimelineAct {
  id: string;
  name: string;
  timeframe: string;
  order: number;
  description: string;
}

export interface TimelineTrack {
  id: string;
  name: string;
  color: string;
  order: number;
  description: string;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface CharacterStateChange {
  id: string;
  characterId: string;
  category: string; // 完全自定义，如：境界、持有物、已知秘密、伤势、立场
  detail: string;
}

export interface WorldStateChange {
  id: string;
  worldId: string;
  category: string; // 完全自定义，如：状态、归属、能力、势力格局、规则揭露、损毁
  detail: string;
}

export interface SceneReferenceLink {
  id: string;
  url: string;
  title: string;
  note?: string;
}

export interface PlotCard {
  id: string;
  title: string;
  summary: string;
  beats: string[];
  notes: string;
  actId: string; // 空字符串表示「待安排 / 游离场景」
  trackId: string; // 空字符串表示「待安排 / 游离场景」
  order: number;
  timeLabel: string;
  status: PlotStatus;
  tension?: number;
  characterIds: string[];
  worldIds: string[];
  tags: string[];
  stateChanges?: CharacterStateChange[];
  worldStateChanges?: WorldStateChange[];
  images?: string[];
  links?: SceneReferenceLink[];
  linkedNotePath?: string; // Obsidian 关联的正文 Markdown 笔记路径
  /** 平行场景组 ID：共享同一 ID 的多个场景互为平行版本，方便组织关联与并排对比 */
  variantGroupId?: string;
  /** 本平行版本的细微差异标注（例如：初次发生 / 二次循环 / 沈砚视角 / 记忆扭曲版） */
  variantLabel?: string;
  /** 幕后暗线：不在正文直接呈现，但仍参与时间线、因果连线、伏笔与人物状态追踪 */
  isOffscreen?: boolean;
  /** 父情节 ID：用于不限深度的剧情层级拆解（为空表示顶层情节） */
  parentId?: string;
  position: Point2D;
}

export interface PlotEdge {
  id: string;
  sourceId: string;
  targetId: string;
  label: string;
  color: string;
  dashed?: boolean;
}

export interface RelationStage {
  id: string;
  actId?: string;
  sceneId?: string;
  label: string;
  color?: string;
  dashed?: boolean;
  note?: string;
}

export interface CharacterFactionChange {
  id: string;
  actId?: string;
  sceneId?: string;
  faction: string;
  note?: string;
}

export interface Character {
  id: string;
  name: string;
  alias: string;
  role: string; // Fully custom author-defined role/label
  color: string;
  avatar?: string; // Local relative path (assets/... / vault:... / media/...) or URL
  images?: string[]; // 角色参考图 / 立绘 / 氛围图
  archetype: string;
  age: string;
  faction: string;
  factionHistory?: CharacterFactionChange[];
  summary: string;
  motivation: string;
  flaw: string;
  arc: string;
  fateInBranch: string;
  notes: string;
  tags: string[];
  position: Point2D;
}

export interface CharacterRelation {
  id: string;
  sourceId: string;
  targetId: string;
  label: string;
  color: string;
  dashed?: boolean;
  directed?: boolean;
  startActId?: string;
  stages?: RelationStage[];
  description: string;
}

export interface FactionRelation {
  id: string;
  sourceFaction: string;
  targetFaction: string;
  label: string;
  color: string;
  dashed?: boolean;
  directed?: boolean;
  startActId?: string;
  stages?: RelationStage[];
  description: string;
}

export interface WorldAttribute {
  key: string;
  value: string;
}

export interface MapPin {
  id: string;
  x: number; // Percentage 0..100
  y: number; // Percentage 0..100
  label: string;
  color: string;
  note?: string;
  targetKind?: 'plot' | 'world' | 'character';
  targetId?: string;
}

export interface WorldEntry {
  id: string;
  title: string;
  category: string; // Fully custom author-defined category
  summary: string;
  details: string;
  attributes: WorldAttribute[];
  tags: string[];
  images?: string[];
  mapImage?: string;
  mapPins?: MapPin[];
}

export type ForeshadowingKind = 'plant' | 'hint' | 'payoff';
export type ForeshadowingStatus = 'open' | 'resolved' | 'dropped';

export interface ForeshadowingMilestone {
  id: string;
  sceneId: string;
  kind: ForeshadowingKind;
  note: string;
}

export interface ForeshadowingThread {
  id: string;
  title: string;
  summary: string;
  status: ForeshadowingStatus;
  color: string;
  authorNote: string;
  milestones: ForeshadowingMilestone[];
}

export interface CanvasFrame {
  id: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
}

export interface AxisLabels {
  columnLabel: string; // 横轴维度名称（如：卷、年代、大副本、章节段）
  rowLabel: string;    // 纵轴维度名称（如：线索、POV人物、地点、势力线）
}

export interface ChapterSceneDirective {
  note?: string;
  transitionOut?: string;
}

export interface Chapter {
  id: string;
  title: string;
  order: number;
  actId?: string; // 章节归属卷 TimelineAct.id；缺省时自动按章内场景推导
  sceneIds: string[];
  status: PlotStatus;
  notes: string;
  hook?: string; // 章末钩子 / 断章点
  sceneDirectives?: Record<string, ChapterSceneDirective>; // 仅属于本章的场景切入批注与场间转场
  draft?: string;
  linkedNotePath?: string; // Obsidian 关联的正文 Markdown 笔记路径
  /** 单章小 Git 仓库标识（默认回退为 chapter.id；派生分支独立稿时分配独立 ID 以隔离版本库） */
  manuscriptGitId?: string;
  targetWords?: number;
  checkedBeatKeys?: string[]; // 写作版块中已勾选完成的桥段 key（如 `${sceneId}::${beatIndex}`）
}

export interface NovelData {
  schemaVersion: 1;
  meta: StoryMeta;
  axisLabels?: AxisLabels;
  acts: TimelineAct[];
  tracks: TimelineTrack[];
  plotCards: PlotCard[]; // 场景卡（Scene）
  plotEdges: PlotEdge[];
  canvasFrames?: CanvasFrame[]; // 场景画布分组框
  chapters?: Chapter[];  // 章节（由多个场景组成）
  foreshadowings?: ForeshadowingThread[]; // 伏笔 / 坑位追踪
  characters: Character[];
  relations: CharacterRelation[];
  factionRelations?: FactionRelation[];
  worldEntries: WorldEntry[];
}

export interface BranchEvaluation {
  branchName: string;
  tagline: string;
  authorNote: string;
  updatedAt: string;
}

export type EvaluationMap = Record<string, BranchEvaluation>;

export interface GitCommit {
  hash: string;
  shortHash: string;
  parents: string[];
  message: string;
  date: string;
  branches: string[];
  isHead: boolean;
}

export interface GitBranchInfo {
  name: string;
  commitHash: string;
  isCurrent: boolean;
  /** Whether this branch currently has an auto-stashed working draft differing from its tip snapshot */
  hasDraft?: boolean;
}

export interface RepoSnapshot {
  projectPath: string | null;
  projectName: string;
  hasHostBackend: boolean;
  currentBranch: string;
  headHash: string;
  isDirty: boolean;
  branches: GitBranchInfo[];
  commits: GitCommit[];
  data: NovelData;
  headData: NovelData;
  evaluations: EvaluationMap;
}

export interface MergeResult {
  ok: boolean;
  message: string;
  hadConflicts?: boolean;
  needsSelectiveMerge?: boolean;
  conflictLabels?: string[];
}

export type SceneSubView = 'canvas' | 'list' | 'gantt' | 'foreshadowing';

export type WorldSubView = 'characters' | 'codex' | 'graph' | 'map' | 'overview';

export type ViewMode =
  | 'inspirations'
  | 'scenes'
  | 'chapters'
  | 'write'
  | 'characters'
  | 'world'
  | 'foreshadowing'
  | 'branches'
  | 'dashboard';

export type InspectorTarget =
  | { kind: 'plot'; id: string }
  | { kind: 'character'; id: string }
  | { kind: 'world'; id: string }
  | null;

export interface VaultRecord {
  path: string;
  name: string;
  lastOpenedAt: string;
}

export interface InkBranchHostAPI {
  hasHostBackend: true;
  isObsidian?: boolean;
  getRootFolder?: () => string;
  listVaultBooks?: () => Promise<{ path: string; name: string }[]>;
  selectFolder: (mode: 'open' | 'create') => Promise<string | null>;
  revealFolder: (dirPath: string) => Promise<void>;
  openProject: (dirPath: string, seedData?: NovelData) => Promise<RepoSnapshot>;
  createProject: (dirPath: string, initialData: NovelData, initialEvaluations?: EvaluationMap) => Promise<RepoSnapshot>;
  createProjectInParent?: (
    parentDir: string,
    folderName: string,
    initialData: NovelData
  ) => Promise<RepoSnapshot>;
  renameProject?: (
    dirPath: string,
    newTitle: string
  ) => Promise<{ newPath: string; snapshot: RepoSnapshot }>;
  getRepoState: (dirPath: string) => Promise<RepoSnapshot>;
  saveWorkingData: (dirPath: string, data: NovelData) => Promise<{ isDirty: boolean }>;
  saveEvaluations: (dirPath: string, evaluations: EvaluationMap) => Promise<void>;
  commit: (dirPath: string, message: string, data: NovelData) => Promise<RepoSnapshot>;
  createBranch: (dirPath: string, branchName: string, fromRef?: string, dataToCommit?: { data: NovelData; message: string }) => Promise<RepoSnapshot>;
  checkoutBranch: (dirPath: string, branchName: string, discardChanges?: boolean) => Promise<RepoSnapshot>;
  deleteBranch: (dirPath: string, branchName: string) => Promise<RepoSnapshot>;
  mergeBranch: (dirPath: string, sourceBranch: string) => Promise<{ result: MergeResult; snapshot: RepoSnapshot }>;
  readRefData: (dirPath: string, ref: string) => Promise<NovelData>;
  discardChanges: (dirPath: string) => Promise<RepoSnapshot>;
  exportMarkdown: (dirPath: string | null, markdown: string, suggestedName: string) => Promise<string | null>;
  saveAsset?: (dirPath: string, fileName: string, dataBase64: string) => Promise<string>;
  resolveAssetUrl?: (dirPath: string, ref: string) => string;
  getDefaultDemoPath: () => Promise<string>;
}

export interface InkBranchInspirationBridge {
  load: () => Promise<{ storageDir: string | null; materialsDir?: string | null; items: unknown[] }>;
  save: (items: unknown[]) => Promise<string | null>;
  saveMedia: (
    fileName: string,
    dataBase64: string,
    kind?: 'inspiration' | 'material'
  ) => Promise<string>;
  resolveMediaUrl: (ref?: string) => string;
  getMaterialsDir?: () => string;
  cleanupUnusedMedia?: (candidateRefs: string[], currentItems: unknown[]) => Promise<string[]>;
  scanOrphanMedia?: (
    currentItems: unknown[]
  ) => Promise<{ path: string; name: string; folder: 'materials' | 'inspirations' }[]>;
  removeOrphanMedia?: (paths: string[], currentItems: unknown[]) => Promise<string[]>;
  revealFolder: () => Promise<void>;
  openExternal: (url: string) => Promise<void>;
}

export interface ObsidianHostBridge {
  isObsidian: true;
  /** Returns true only when InkBranch is the currently active Obsidian view (via getActiveViewOfType) */
  isActiveView?: () => boolean;
  getRootFolder: () => string;
  getDraftsFolder: () => string;
  shouldFollowObsidianTheme: () => boolean;
  isObsidianDark: () => boolean;
  loadLocalStorage: (key: string) => string | null;
  saveLocalStorage: (key: string, value: string | null) => void;
  exportTextFile: (dirPath: string | null, fileName: string, content: string) => Promise<string>;
  listMarkdownNotes: () => { path: string; basename: string }[];
  readVaultNote?: (notePath: string) => Promise<string | null>;
  openVaultNote: (notePath: string) => Promise<boolean>;
  openOrCreateDraftNote: (params: {
    bookTitle: string;
    title: string;
    existingPath?: string;
    initialContent?: string;
  }) => Promise<string>;
}

export interface ManuscriptFileSnapshot {
  path: string;
  content: string;
  mtime: number;
  exists: boolean;
}

export interface ManuscriptWriteResult {
  path: string;
  mtime: number;
  conflict?: {
    diskContent: string;
    diskMtime: number;
  };
}

export interface ManuscriptRenameResult {
  ok: boolean;
  path?: string;
  error?: string;
  conflict?: boolean;
}

export type ManuscriptVaultEvent =
  | { kind: 'modify'; path: string; mtime: number }
  | { kind: 'rename'; oldPath: string; newPath: string }
  | { kind: 'delete'; path: string };

export interface InkBranchManuscriptBridge {
  isPersistentVault: boolean;
  resolveDefaultChapterPath: (params: {
    bookTitle: string;
    chapterTitle: string;
    branchSuffix?: string;
  }) => string;
  readManuscript: (path: string) => Promise<ManuscriptFileSnapshot>;
  writeManuscript: (params: {
    path: string;
    content: string;
    expectedMtime?: number;
    expectedContent?: string;
    forceOverwrite?: boolean;
  }) => Promise<ManuscriptWriteResult>;
  copyManuscript: (
    sourcePath: string,
    targetPath: string,
    fallbackContent?: string
  ) => Promise<string>;
  renameManuscript?: (
    oldPath: string,
    newPath: string,
    options?: { allowAutoSuffix?: boolean }
  ) => Promise<ManuscriptRenameResult>;
  statManuscripts: (
    paths: string[]
  ) => Promise<Record<string, { exists: boolean; mtime: number; wordCount: number }>>;
  subscribeVaultEvents?: (listener: (ev: ManuscriptVaultEvent) => void) => () => void;
  openInNativePane?: (path: string) => Promise<boolean>;
}

export interface WritingDailyLogEntry {
  date: string; // YYYY-MM-DD（本地日期）
  netWords: number; // 当日累计净增字数（>= 0）
  activeMs: number; // 当日累计活跃码字毫秒
  peakSpeedPerHour: number; // 当日峰值时速
  updatedAt?: string; // ISO 时间戳，用于多端同步追溯
}

export interface InkBranchWritingLogBridge {
  load: () => Promise<WritingDailyLogEntry[]>;
  save: (entries: WritingDailyLogEntry[]) => Promise<void>;
}

declare global {
  interface Window {
    inkbranchAPI?: InkBranchHostAPI;
    inkbranchInspirations?: InkBranchInspirationBridge;
    inkbranchObsidian?: ObsidianHostBridge;
  }
}
