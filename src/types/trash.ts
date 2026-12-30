import type { InspirationItem } from './inspiration';
import type {
  Chapter,
  ChapterSceneDirective,
  Character,
  CharacterRelation,
  CharacterStateChange,
  ForeshadowingMilestone,
  ForeshadowingThread,
  NovelData,
  PlotCard,
  PlotEdge,
  WorldEntry,
  WorldStateChange,
} from './novel';

export type BookTrashKind = 'plot' | 'chapter' | 'character' | 'world' | 'foreshadowing';

export type TrashKind = BookTrashKind | 'inspiration';

export interface TrashRecordBase {
  trashId: string;
  entityId: string;
  title: string;
  previewText: string;
  deletedAt: string;
  sourceBranch: string;
  sourceBranchCommitHash?: string;
  mediaRefs: string[];
}

export interface TrashSidecarFile<T extends TrashRecordBase> {
  schemaVersion: 1;
  updatedAt: string;
  records: T[];
}

export interface PlotChapterPlacement {
  chapterId: string;
  chapterTitle: string;
  /** 原始场景在 chapter.sceneIds 中出现的索引位置（按升序记录） */
  indices: number[];
  /** 原来在该章的 sceneDirectives[plotId] */
  directive?: ChapterSceneDirective;
  /** 原来在该章的 checkedBeatKeys 中属于该场景的条目（`${plotId}::*`） */
  checkedBeatKeys: string[];
}

export interface DetachedForeshadowingMilestone {
  threadId: string;
  threadTitle: string;
  milestone: ForeshadowingMilestone;
}

export interface DetachedMapPinLink {
  worldEntryId: string;
  worldEntryTitle: string;
  pinId: string;
  pinLabel: string;
  targetKind: 'plot' | 'world' | 'character';
}

export interface PlotVariantDetachedInfo {
  variantGroupId: string;
  variantLabel?: string;
  siblingIds: string[];
  /** 删除该场景后若因只剩 1 个兄弟导致该兄弟被清理平行组，记录其原始标签以便还原时完整复原 */
  clearedSingletonSibling?: {
    id: string;
    variantLabel?: string;
  };
}

export interface PlotTrashDetached {
  edges: PlotEdge[];
  chapterPlacements: PlotChapterPlacement[];
  foreshadowingMilestones: DetachedForeshadowingMilestone[];
  mapPinLinks: DetachedMapPinLink[];
  variantInfo?: PlotVariantDetachedInfo;
  actNameSnapshot?: string;
  trackNameSnapshot?: string;
}

export interface PlotTrashRecord extends TrashRecordBase {
  entityKind: 'plot';
  entity: PlotCard;
  detached: PlotTrashDetached;
}

export interface ChapterTrashDetached {
  originalOrder: number;
  sceneTitlesSnapshot: Record<string, string>;
}

export interface ChapterTrashRecord extends TrashRecordBase {
  entityKind: 'chapter';
  entity: Chapter;
  detached: ChapterTrashDetached;
}

export interface DetachedCharacterStateChange {
  sceneId: string;
  sceneTitle: string;
  stateChange: CharacterStateChange;
}

export interface CharacterTrashDetached {
  relations: CharacterRelation[];
  sceneIds: string[];
  sceneTitlesSnapshot: Record<string, string>;
  stateChanges: DetachedCharacterStateChange[];
  mapPinLinks: DetachedMapPinLink[];
}

export interface CharacterTrashRecord extends TrashRecordBase {
  entityKind: 'character';
  entity: Character;
  detached: CharacterTrashDetached;
}

export interface DetachedWorldStateChange {
  sceneId: string;
  sceneTitle: string;
  stateChange: WorldStateChange;
}

export interface WorldTrashDetached {
  sceneIds: string[];
  sceneTitlesSnapshot: Record<string, string>;
  worldStateChanges?: DetachedWorldStateChange[];
  mapPinLinks: DetachedMapPinLink[];
}

export interface WorldTrashRecord extends TrashRecordBase {
  entityKind: 'world';
  entity: WorldEntry;
  detached: WorldTrashDetached;
}

export interface ForeshadowingTrashDetached {
  sceneTitlesSnapshot: Record<string, string>;
}

export interface ForeshadowingTrashRecord extends TrashRecordBase {
  entityKind: 'foreshadowing';
  entity: ForeshadowingThread;
  detached: ForeshadowingTrashDetached;
}

export type BookTrashRecord =
  | PlotTrashRecord
  | ChapterTrashRecord
  | CharacterTrashRecord
  | WorldTrashRecord
  | ForeshadowingTrashRecord;

export interface InspirationTrashRecord extends TrashRecordBase {
  entityKind: 'inspiration';
  entity: InspirationItem;
}

export type AnyTrashRecord = BookTrashRecord | InspirationTrashRecord;

export type RestoreConflictStrategy = 'duplicate' | 'replace';

export interface RestorePreview {
  hasIdConflict: boolean;
  existingTitle?: string;
  restorableItems: string[];
  skippedItems: string[];
}

export interface RestoreResult {
  nextData: NovelData;
  restoredId: string;
  summaryZh: string;
  summaryEn: string;
}

export interface ChapterExternalAssetRefs {
  linkedNotePath?: string;
  noteExists: boolean;
  noteReferencedByBranches: string[];
  manuscriptGitId: string;
  gitDirExists: boolean;
  gitReferencedByBranches: string[];
}

export interface InkBranchTrashBridge {
  loadBookTrash: (bookDir: string) => Promise<BookTrashRecord[]>;
  saveBookTrash: (bookDir: string, records: BookTrashRecord[]) => Promise<void>;
  loadInspirationTrash: () => Promise<InspirationTrashRecord[]>;
  saveInspirationTrash: (records: InspirationTrashRecord[]) => Promise<void>;
  checkChapterAssetRefs: (
    bookDir: string,
    chapterId: string,
    linkedNotePath?: string,
    manuscriptGitId?: string
  ) => Promise<ChapterExternalAssetRefs>;
  /** 将关联正文移入系统回收站（Obsidian app.vault.trash(file, true)，Web 模式从 browserManuscriptBridge 删除） */
  trashManuscriptFile?: (notePath: string) => Promise<boolean>;
  /** 删除未被引用的单章小 Git 目录 */
  removeChapterGitDir?: (bookDir: string, manuscriptGitId: string) => Promise<boolean>;
}
