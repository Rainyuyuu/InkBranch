import type { InspirationItem } from '../types/inspiration';
import type {
  Chapter,
  ChapterSceneDirective,
  Character,
  CharacterRelation,
  ForeshadowingMilestone,
  ForeshadowingThread,
  MapPin,
  NovelData,
  PlotCard,
  PlotEdge,
  WorldEntry,
} from '../types/novel';
import type {
  BookTrashRecord,
  ChapterTrashRecord,
  CharacterTrashRecord,
  DetachedCharacterStateChange,
  DetachedForeshadowingMilestone,
  DetachedMapPinLink,
  DetachedWorldStateChange,
  ForeshadowingTrashRecord,
  InspirationTrashRecord,
  PlotChapterPlacement,
  PlotTrashRecord,
  PlotVariantDetachedInfo,
  RestoreConflictStrategy,
  RestorePreview,
  RestoreResult,
  TrashRecordBase,
  TrashSidecarFile,
  WorldTrashRecord,
} from '../types/trash';
import { makeId } from './id';
import {
  joinVaultPath,
  normalizeVaultPath,
  type VaultAdapterLike,
} from './vaultMiniGit';

const TRASH_FILE = 'trash.json';
const TRASH_BACKUP_FILE = 'trash.bak.json';

function cloneDeep<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function dedupeMediaRefs(refs: Array<string | undefined | null>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of refs) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function buildPreviewText(
  parts: Array<string | undefined | null>,
  maxLen = 120
): string {
  for (const raw of parts) {
    if (typeof raw !== 'string') continue;
    const compact = raw.replace(/\s+/g, ' ').trim();
    if (!compact) continue;
    if (compact.length <= maxLen) return compact;
    return `${compact.slice(0, maxLen - 1)}…`;
  }
  return '';
}

function isValidTrashRecord(item: unknown): item is TrashRecordBase {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  const rec = item as Partial<TrashRecordBase>;
  return (
    typeof rec.trashId === 'string' &&
    rec.trashId.trim().length > 0 &&
    typeof rec.entityId === 'string' &&
    rec.entityId.trim().length > 0
  );
}

/**
 * 纯 JS 废稿箱侧车存储（基于 VaultAdapterLike）：
 * - 单目录紧凑 JSON：`trash.json` + 写前影子备份 `trash.bak.json`
 * - 零 `.md` 文件、零 Node 依赖，桌面 / 手机 / Web 全端通用
 * - 单目录串行锁防并发写竞争；主文件损坏时自动从 `trash.bak.json` 自愈
 */
export class VaultTrashStore {
  private readonly adapter: VaultAdapterLike;
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(adapter: VaultAdapterLike) {
    this.adapter = adapter;
  }

  private withDirLock<T>(dir: string, task: () => Promise<T>): Promise<T> {
    const key = normalizeVaultPath(dir).toLowerCase();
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

  private parseRecordsRaw<T extends TrashRecordBase>(raw: string): T[] {
    const parsed = JSON.parse(raw) as Partial<TrashSidecarFile<T>> | T[];
    let list: unknown;
    if (Array.isArray(parsed)) {
      list = parsed;
    } else if (parsed && typeof parsed === 'object' && Array.isArray(parsed.records)) {
      list = parsed.records;
    } else {
      throw new Error('废稿箱文件格式无效');
    }
    const items = list as unknown[];
    for (const item of items) {
      if (!isValidTrashRecord(item)) {
        throw new Error('废稿箱记录结构损坏');
      }
    }
    return items as T[];
  }

  private async readAndHealFromBackup<T extends TrashRecordBase>(
    primaryPath: string,
    backupPath: string
  ): Promise<T[] | null> {
    if (!(await this.adapter.exists(backupPath))) return null;
    try {
      const bakRaw = await this.adapter.read(backupPath);
      const records = this.parseRecordsRaw<T>(bakRaw);
      try {
        await this.adapter.write(primaryPath, bakRaw);
      } catch {
        // Best-effort self-heal
      }
      return records;
    } catch {
      return null;
    }
  }

  loadRecords<T extends TrashRecordBase>(dir: string): Promise<T[]> {
    return this.withDirLock(dir, async () => {
      const normDir = normalizeVaultPath(dir);
      const primaryPath = joinVaultPath(normDir, TRASH_FILE);
      const backupPath = joinVaultPath(normDir, TRASH_BACKUP_FILE);

      if (await this.adapter.exists(primaryPath)) {
        try {
          const raw = await this.adapter.read(primaryPath);
          return this.parseRecordsRaw<T>(raw);
        } catch {
          const healed = await this.readAndHealFromBackup<T>(primaryPath, backupPath);
          return healed ?? [];
        }
      }

      const healed = await this.readAndHealFromBackup<T>(primaryPath, backupPath);
      return healed ?? [];
    });
  }

  saveRecords<T extends TrashRecordBase>(dir: string, records: T[]): Promise<void> {
    return this.withDirLock(dir, async () => {
      const normDir = normalizeVaultPath(dir);
      await this.ensureDir(normDir);
      const primaryPath = joinVaultPath(normDir, TRASH_FILE);
      const backupPath = joinVaultPath(normDir, TRASH_BACKUP_FILE);

      const payload: TrashSidecarFile<T> = {
        schemaVersion: 1,
        updatedAt: new Date().toISOString(),
        records,
      };
      const nextRaw = JSON.stringify(payload);

      if (await this.adapter.exists(primaryPath)) {
        try {
          const prevRaw = await this.adapter.read(primaryPath);
          this.parseRecordsRaw<T>(prevRaw);
          if (prevRaw !== nextRaw) {
            await this.adapter.write(backupPath, prevRaw);
          }
        } catch {
          // Do not overwrite a potentially healthy backup with corrupted primary data
        }
      }

      await this.adapter.write(primaryPath, nextRaw);

      if (!(await this.adapter.exists(backupPath))) {
        await this.adapter.write(backupPath, nextRaw);
      }
    });
  }

  async collectMediaRefs(dir: string): Promise<string[]> {
    try {
      const records = await this.loadRecords<TrashRecordBase>(dir);
      const refs: string[] = [];
      for (const rec of records) {
        if (Array.isArray(rec.mediaRefs)) {
          for (const ref of rec.mediaRefs) {
            refs.push(ref);
          }
        }
      }
      return dedupeMediaRefs(refs);
    } catch {
      return [];
    }
  }
}

// ============================================================================
// 纯函数实体软删除提取引擎（同时修补孤儿引用残留）
// ============================================================================

function cleanupSingletonVariantGroupWithReport(
  cards: PlotCard[],
  groupId?: string
): {
  cards: PlotCard[];
  clearedSingleton?: { id: string; variantLabel?: string };
} {
  const gid = groupId?.trim();
  if (!gid) return { cards };
  const members = cards.filter((c) => c.variantGroupId === gid);
  if (members.length !== 1) return { cards };
  const lone = members[0];
  return {
    cards: cards.map((c) =>
      c.id === lone.id ? { ...c, variantGroupId: undefined, variantLabel: undefined } : c
    ),
    clearedSingleton: {
      id: lone.id,
      ...(lone.variantLabel ? { variantLabel: lone.variantLabel } : {}),
    },
  };
}

function clearMapPinTargets(
  worldEntries: WorldEntry[],
  targetKind: 'plot' | 'world' | 'character',
  targetId: string,
  excludeWorldEntryId?: string
): { nextWorldEntries: WorldEntry[]; detachedPins: DetachedMapPinLink[] } {
  const detachedPins: DetachedMapPinLink[] = [];
  let changedAny = false;

  const nextWorldEntries = worldEntries.map((entry) => {
    if (excludeWorldEntryId && entry.id === excludeWorldEntryId) return entry;
    if (!entry.mapPins || entry.mapPins.length === 0) return entry;
    let entryChanged = false;
    const nextPins = entry.mapPins.map((pin) => {
      if (pin.targetKind === targetKind && pin.targetId === targetId) {
        entryChanged = true;
        changedAny = true;
        detachedPins.push({
          worldEntryId: entry.id,
          worldEntryTitle: entry.title,
          pinId: pin.id,
          pinLabel: pin.label,
          targetKind,
        });
        const cleaned: MapPin = { ...pin };
        delete cleaned.targetKind;
        delete cleaned.targetId;
        return cleaned;
      }
      return pin;
    });
    return entryChanged ? { ...entry, mapPins: nextPins } : entry;
  });

  return {
    nextWorldEntries: changedAny ? nextWorldEntries : worldEntries,
    detachedPins,
  };
}

export function extractPlotCardForTrash(
  data: NovelData,
  plotId: string,
  sourceBranch: string,
  commitHash?: string
): { nextData: NovelData; record: PlotTrashRecord } | null {
  const card = data.plotCards.find((c) => c.id === plotId);
  if (!card) return null;

  const entity = cloneDeep(card);

  // 1. 提取平行场景组信息，并清理剩余孤立单卡平行组
  const gid = card.variantGroupId?.trim();
  const siblingIds = gid
    ? data.plotCards
        .filter((c) => c.id !== plotId && c.variantGroupId === gid)
        .map((c) => c.id)
    : [];
  const { cards: remainingCards, clearedSingleton } = cleanupSingletonVariantGroupWithReport(
    data.plotCards.filter((c) => c.id !== plotId),
    gid
  );
  const variantInfo: PlotVariantDetachedInfo | undefined = gid
    ? {
        variantGroupId: gid,
        ...(card.variantLabel ? { variantLabel: card.variantLabel } : {}),
        siblingIds,
        ...(clearedSingleton ? { clearedSingletonSibling: clearedSingleton } : {}),
      }
    : undefined;

  // 2. 提取并移除关联连线
  const detachedEdges: PlotEdge[] = [];
  const remainingEdges: PlotEdge[] = [];
  for (const edge of data.plotEdges) {
    if (edge.sourceId === plotId || edge.targetId === plotId) {
      detachedEdges.push(cloneDeep(edge));
    } else {
      remainingEdges.push(edge);
    }
  }

  // 3. 提取并清理章节中的 sceneIds、sceneDirectives[plotId]、checkedBeatKeys (`${plotId}::*`)
  const beatKeyPrefix = `${plotId}::`;
  const chapterPlacements: PlotChapterPlacement[] = [];
  const nextChapters: Chapter[] = (data.chapters ?? []).map((ch) => {
    const indices: number[] = [];
    ch.sceneIds.forEach((sid, idx) => {
      if (sid === plotId) indices.push(idx);
    });

    const hasDirective = Boolean(
      ch.sceneDirectives && Object.prototype.hasOwnProperty.call(ch.sceneDirectives, plotId)
    );
    const directive = hasDirective ? cloneDeep(ch.sceneDirectives![plotId]) : undefined;

    const matchedBeatKeys = (ch.checkedBeatKeys ?? []).filter((k) => k.startsWith(beatKeyPrefix));

    if (indices.length === 0 && !hasDirective && matchedBeatKeys.length === 0) {
      return ch;
    }

    chapterPlacements.push({
      chapterId: ch.id,
      chapterTitle: ch.title,
      indices,
      ...(directive ? { directive } : {}),
      checkedBeatKeys: matchedBeatKeys,
    });

    const nextChapter: Chapter = {
      ...ch,
      sceneIds: ch.sceneIds.filter((sid) => sid !== plotId),
    };

    if (hasDirective && ch.sceneDirectives) {
      const nextDirectives: Record<string, ChapterSceneDirective> = { ...ch.sceneDirectives };
      delete nextDirectives[plotId];
      if (Object.keys(nextDirectives).length > 0) {
        nextChapter.sceneDirectives = nextDirectives;
      } else {
        delete nextChapter.sceneDirectives;
      }
    }

    if (matchedBeatKeys.length > 0 && ch.checkedBeatKeys) {
      const remainingKeys = ch.checkedBeatKeys.filter((k) => !k.startsWith(beatKeyPrefix));
      if (remainingKeys.length > 0) {
        nextChapter.checkedBeatKeys = remainingKeys;
      } else {
        delete nextChapter.checkedBeatKeys;
      }
    }

    return nextChapter;
  });

  // 4. 提取并清理伏笔里程碑中指向该场景的节点
  const detachedMilestones: DetachedForeshadowingMilestone[] = [];
  const nextForeshadowings: ForeshadowingThread[] = (data.foreshadowings ?? []).map((thread) => {
    const matched = thread.milestones.filter((m) => m.sceneId === plotId);
    if (matched.length === 0) return thread;
    for (const m of matched) {
      detachedMilestones.push({
        threadId: thread.id,
        threadTitle: thread.title,
        milestone: cloneDeep(m),
      });
    }
    return {
      ...thread,
      milestones: thread.milestones.filter((m) => m.sceneId !== plotId),
    };
  });

  // 5. 提取并清空世界观地图钉点中指向该场景的目标（保留钉点坐标与标题）
  const { nextWorldEntries, detachedPins } = clearMapPinTargets(
    data.worldEntries,
    'plot',
    plotId
  );

  const actNameSnapshot = card.actId
    ? data.acts.find((a) => a.id === card.actId)?.name
    : undefined;
  const trackNameSnapshot = card.trackId
    ? data.tracks.find((t) => t.id === card.trackId)?.name
    : undefined;

  const record: PlotTrashRecord = {
    trashId: makeId('trash'),
    entityKind: 'plot',
    entityId: card.id,
    title: card.title?.trim() || '未命名场景',
    previewText: buildPreviewText([
      card.summary,
      card.beats?.length ? card.beats.join(' / ') : '',
      card.notes,
    ]),
    deletedAt: new Date().toISOString(),
    sourceBranch,
    ...(commitHash ? { sourceBranchCommitHash: commitHash } : {}),
    mediaRefs: dedupeMediaRefs([...(card.images ?? [])]),
    entity,
    detached: {
      edges: detachedEdges,
      chapterPlacements,
      foreshadowingMilestones: detachedMilestones,
      mapPinLinks: detachedPins,
      ...(variantInfo ? { variantInfo } : {}),
      ...(actNameSnapshot ? { actNameSnapshot } : {}),
      ...(trackNameSnapshot ? { trackNameSnapshot } : {}),
    },
  };

  const nextData: NovelData = {
    ...data,
    plotCards: remainingCards,
    plotEdges: remainingEdges,
    chapters: nextChapters,
    foreshadowings: nextForeshadowings,
    worldEntries: nextWorldEntries,
  };

  return { nextData, record };
}

export function extractChapterForTrash(
  data: NovelData,
  chapterId: string,
  sourceBranch: string,
  commitHash?: string
): { nextData: NovelData; record: ChapterTrashRecord } | null {
  const existingChapters = data.chapters ?? [];
  const chapter = existingChapters.find((ch) => ch.id === chapterId);
  if (!chapter) return null;

  const sorted = [...existingChapters].sort((a, b) => a.order - b.order);
  const sortedIdx = sorted.findIndex((ch) => ch.id === chapterId);
  const originalOrder = sortedIdx >= 0 ? sortedIdx : chapter.order;

  const sceneTitleMap = new Map<string, string>();
  for (const card of data.plotCards) {
    sceneTitleMap.set(card.id, card.title);
  }
  const sceneTitlesSnapshot: Record<string, string> = {};
  for (const sid of chapter.sceneIds) {
    const title = sceneTitleMap.get(sid);
    if (title !== undefined) {
      sceneTitlesSnapshot[sid] = title;
    }
  }

  const record: ChapterTrashRecord = {
    trashId: makeId('trash'),
    entityKind: 'chapter',
    entityId: chapter.id,
    title: chapter.title?.trim() || '未命名章节',
    previewText: buildPreviewText([
      chapter.hook,
      chapter.notes,
      chapter.sceneIds
        .map((sid) => sceneTitlesSnapshot[sid])
        .filter(Boolean)
        .join(' · '),
    ]),
    deletedAt: new Date().toISOString(),
    sourceBranch,
    ...(commitHash ? { sourceBranchCommitHash: commitHash } : {}),
    mediaRefs: [],
    entity: cloneDeep(chapter),
    detached: {
      originalOrder,
      sceneTitlesSnapshot,
    },
  };

  // 不动任何场景，绝不动磁盘 .md 与单章小 Git
  const nextData: NovelData = {
    ...data,
    chapters: existingChapters.filter((ch) => ch.id !== chapterId),
  };

  return { nextData, record };
}

export function extractCharacterForTrash(
  data: NovelData,
  charId: string,
  sourceBranch: string,
  commitHash?: string
): { nextData: NovelData; record: CharacterTrashRecord } | null {
  const character = data.characters.find((c) => c.id === charId);
  if (!character) return null;

  // 1. 提取并移除关联人物关系
  const detachedRelations: CharacterRelation[] = [];
  const remainingRelations: CharacterRelation[] = [];
  for (const rel of data.relations) {
    if (rel.sourceId === charId || rel.targetId === charId) {
      detachedRelations.push(cloneDeep(rel));
    } else {
      remainingRelations.push(rel);
    }
  }

  // 2. 提取并移除场景中的 characterIds 与 stateChanges
  const sceneIds: string[] = [];
  const sceneTitlesSnapshot: Record<string, string> = {};
  const detachedStateChanges: DetachedCharacterStateChange[] = [];

  const nextPlotCards = data.plotCards.map((card) => {
    const hasChar = card.characterIds.includes(charId);
    const matchedChanges = (card.stateChanges ?? []).filter((sc) => sc.characterId === charId);
    if (!hasChar && matchedChanges.length === 0) return card;

    if (hasChar) {
      sceneIds.push(card.id);
      sceneTitlesSnapshot[card.id] = card.title;
    }
    for (const sc of matchedChanges) {
      detachedStateChanges.push({
        sceneId: card.id,
        sceneTitle: card.title,
        stateChange: cloneDeep(sc),
      });
    }

    return {
      ...card,
      characterIds: hasChar ? card.characterIds.filter((cid) => cid !== charId) : card.characterIds,
      ...(card.stateChanges
        ? {
            stateChanges: card.stateChanges.filter((sc) => sc.characterId !== charId),
          }
        : {}),
    };
  });

  // 3. 提取并清空地图钉点指向该角色的目标
  const { nextWorldEntries, detachedPins } = clearMapPinTargets(
    data.worldEntries,
    'character',
    charId
  );

  const record: CharacterTrashRecord = {
    trashId: makeId('trash'),
    entityKind: 'character',
    entityId: character.id,
    title: character.name?.trim() || '未命名角色',
    previewText: buildPreviewText([
      character.summary,
      [character.role, character.faction, character.archetype].filter(Boolean).join(' · '),
      character.motivation,
      character.notes,
    ]),
    deletedAt: new Date().toISOString(),
    sourceBranch,
    ...(commitHash ? { sourceBranchCommitHash: commitHash } : {}),
    mediaRefs: dedupeMediaRefs([character.avatar, ...(character.images ?? [])]),
    entity: cloneDeep(character),
    detached: {
      relations: detachedRelations,
      sceneIds,
      sceneTitlesSnapshot,
      stateChanges: detachedStateChanges,
      mapPinLinks: detachedPins,
    },
  };

  const nextData: NovelData = {
    ...data,
    characters: data.characters.filter((c) => c.id !== charId),
    relations: remainingRelations,
    plotCards: nextPlotCards,
    worldEntries: nextWorldEntries,
  };

  return { nextData, record };
}

export function extractWorldEntryForTrash(
  data: NovelData,
  worldId: string,
  sourceBranch: string,
  commitHash?: string
): { nextData: NovelData; record: WorldTrashRecord } | null {
  const entry = data.worldEntries.find((w) => w.id === worldId);
  if (!entry) return null;

  // 1. 提取并移除场景中的 worldIds 与 worldStateChanges
  const sceneIds: string[] = [];
  const sceneTitlesSnapshot: Record<string, string> = {};
  const detachedWorldStateChanges: DetachedWorldStateChange[] = [];
  const nextPlotCards = data.plotCards.map((card) => {
    const hasWorld = card.worldIds.includes(worldId);
    const matchedChanges = (card.worldStateChanges ?? []).filter((sc) => sc.worldId === worldId);
    if (!hasWorld && matchedChanges.length === 0) return card;
    if (hasWorld) {
      sceneIds.push(card.id);
    }
    sceneTitlesSnapshot[card.id] = card.title;
    for (const sc of matchedChanges) {
      detachedWorldStateChanges.push({
        sceneId: card.id,
        sceneTitle: card.title,
        stateChange: cloneDeep(sc),
      });
    }
    return {
      ...card,
      worldIds: card.worldIds.filter((wid) => wid !== worldId),
      ...(card.worldStateChanges
        ? { worldStateChanges: card.worldStateChanges.filter((sc) => sc.worldId !== worldId) }
        : {}),
    };
  });

  // 2. 提取并清空其他设定词条地图钉点指向该设定的目标
  const { nextWorldEntries: cleanedWorldEntries, detachedPins } = clearMapPinTargets(
    data.worldEntries,
    'world',
    worldId,
    worldId
  );

  const record: WorldTrashRecord = {
    trashId: makeId('trash'),
    entityKind: 'world',
    entityId: entry.id,
    title: entry.title?.trim() || '未命名设定',
    previewText: buildPreviewText([entry.summary, entry.details, entry.category]),
    deletedAt: new Date().toISOString(),
    sourceBranch,
    ...(commitHash ? { sourceBranchCommitHash: commitHash } : {}),
    mediaRefs: dedupeMediaRefs([entry.mapImage, ...(entry.images ?? [])]),
    entity: cloneDeep(entry),
    detached: {
      sceneIds,
      sceneTitlesSnapshot,
      ...(detachedWorldStateChanges.length > 0
        ? { worldStateChanges: detachedWorldStateChanges }
        : {}),
      mapPinLinks: detachedPins,
    },
  };

  const nextData: NovelData = {
    ...data,
    worldEntries: cleanedWorldEntries.filter((w) => w.id !== worldId),
    plotCards: nextPlotCards,
  };

  return { nextData, record };
}

export function extractForeshadowingForTrash(
  data: NovelData,
  threadId: string,
  sourceBranch: string,
  commitHash?: string
): { nextData: NovelData; record: ForeshadowingTrashRecord } | null {
  const existing = data.foreshadowings ?? [];
  const thread = existing.find((f) => f.id === threadId);
  if (!thread) return null;

  const sceneTitleMap = new Map<string, string>();
  for (const card of data.plotCards) {
    sceneTitleMap.set(card.id, card.title);
  }
  const sceneTitlesSnapshot: Record<string, string> = {};
  for (const ms of thread.milestones) {
    const title = sceneTitleMap.get(ms.sceneId);
    if (title !== undefined) {
      sceneTitlesSnapshot[ms.sceneId] = title;
    }
  }

  const record: ForeshadowingTrashRecord = {
    trashId: makeId('trash'),
    entityKind: 'foreshadowing',
    entityId: thread.id,
    title: thread.title?.trim() || '未命名伏笔',
    previewText: buildPreviewText([thread.summary, thread.authorNote]),
    deletedAt: new Date().toISOString(),
    sourceBranch,
    ...(commitHash ? { sourceBranchCommitHash: commitHash } : {}),
    mediaRefs: [],
    entity: cloneDeep(thread),
    detached: {
      sceneTitlesSnapshot,
    },
  };

  const nextData: NovelData = {
    ...data,
    foreshadowings: existing.filter((f) => f.id !== threadId),
  };

  return { nextData, record };
}

export function createInspirationTrashRecord(item: InspirationItem): InspirationTrashRecord {
  return {
    trashId: makeId('trash'),
    entityKind: 'inspiration',
    entityId: item.id,
    title: item.title?.trim() || '未命名灵感',
    previewText: buildPreviewText([item.content, item.tags?.join(' · ')]),
    deletedAt: new Date().toISOString(),
    sourceBranch: '__global__',
    mediaRefs: dedupeMediaRefs([...(item.images ?? [])]),
    entity: cloneDeep(item),
  };
}

// ============================================================================
// 优雅还原预估与还原引擎
// ============================================================================

function findSurvivingPin(
  worldEntries: WorldEntry[],
  link: DetachedMapPinLink,
  allowedTargetId?: string
): { exists: boolean; available: boolean } {
  const entry = worldEntries.find((w) => w.id === link.worldEntryId);
  if (!entry) return { exists: false, available: false };
  const pin = (entry.mapPins ?? []).find((p) => p.id === link.pinId);
  if (!pin) return { exists: false, available: false };
  const available = !pin.targetId || (allowedTargetId !== undefined && pin.targetId === allowedTargetId);
  return { exists: true, available };
}

function formatCountList(items: string[], locale: 'zh' | 'en'): string {
  return items.join(locale === 'en' ? ', ' : '、');
}

export function previewRestoreBookRecord(
  data: NovelData,
  record: BookTrashRecord,
  locale: 'zh' | 'en' = 'zh'
): RestorePreview {
  const isEn = locale === 'en';
  const restorableItems: string[] = [];
  const skippedItems: string[] = [];

  if (record.entityKind === 'plot') {
    const existing = data.plotCards.find((c) => c.id === record.entity.id);
    const plotIdSet = new Set(data.plotCards.map((c) => c.id));
    const charIdSet = new Set(data.characters.map((c) => c.id));
    const worldIdSet = new Set(data.worldEntries.map((w) => w.id));
    const chapterMap = new Map((data.chapters ?? []).map((ch) => [ch.id, ch]));
    const foreMap = new Map((data.foreshadowings ?? []).map((f) => [f.id, f]));

    // Act / Track check
    if (record.entity.actId) {
      const actExists = data.acts.some((a) => a.id === record.entity.actId);
      if (actExists) {
        const actName =
          data.acts.find((a) => a.id === record.entity.actId)?.name ||
          record.detached.actNameSnapshot ||
          record.entity.actId;
        restorableItems.push(isEn ? `Column "${actName}"` : `横轴位置「${actName}」`);
      } else {
        skippedItems.push(
          isEn
            ? `Missing column "${record.detached.actNameSnapshot || record.entity.actId}" (will move to unassigned pool)`
            : `原横轴「${record.detached.actNameSnapshot || record.entity.actId}」已不存在（将进入游离场景池）`
        );
      }
    }
    if (record.entity.trackId) {
      const trackExists = data.tracks.some((t) => t.id === record.entity.trackId);
      if (trackExists) {
        const trackName =
          data.tracks.find((t) => t.id === record.entity.trackId)?.name ||
          record.detached.trackNameSnapshot ||
          record.entity.trackId;
        restorableItems.push(isEn ? `Track "${trackName}"` : `纵轴线索「${trackName}」`);
      } else {
        skippedItems.push(
          isEn
            ? `Missing track "${record.detached.trackNameSnapshot || record.entity.trackId}" (will move to unassigned pool)`
            : `原纵轴「${record.detached.trackNameSnapshot || record.entity.trackId}」已不存在（将进入游离场景池）`
        );
      }
    }

    // Characters / World refs on card
    const keptChars = record.entity.characterIds.filter((cid) => charIdSet.has(cid)).length;
    const droppedChars = record.entity.characterIds.length - keptChars;
    if (keptChars > 0) {
      restorableItems.push(isEn ? `${keptChars} character link(s)` : `${keptChars} 位出场角色`);
    }
    if (droppedChars > 0) {
      skippedItems.push(isEn ? `${droppedChars} missing character(s)` : `${droppedChars} 位已不存在的角色`);
    }

    const keptWorlds = record.entity.worldIds.filter((wid) => worldIdSet.has(wid)).length;
    const droppedWorlds = record.entity.worldIds.length - keptWorlds;
    if (keptWorlds > 0) {
      restorableItems.push(isEn ? `${keptWorlds} world entry link(s)` : `${keptWorlds} 条关联设定`);
    }
    if (droppedWorlds > 0) {
      skippedItems.push(isEn ? `${droppedWorlds} missing world entry(ies)` : `${droppedWorlds} 条已不存在的设定`);
    }

    // Edges
    let keptEdges = 0;
    let skippedEdges = 0;
    for (const edge of record.detached.edges) {
      const otherId = edge.sourceId === record.entity.id ? edge.targetId : edge.sourceId;
      if (otherId !== record.entity.id && plotIdSet.has(otherId)) keptEdges += 1;
      else skippedEdges += 1;
    }
    if (keptEdges > 0) {
      restorableItems.push(isEn ? `${keptEdges} scene edge(s)` : `${keptEdges} 条场景连线`);
    }
    if (skippedEdges > 0) {
      skippedItems.push(isEn ? `${skippedEdges} edge(s) with missing endpoint` : `${skippedEdges} 条对端场景已不存在的连线`);
    }

    // Chapter placements
    let keptChapters = 0;
    let skippedChapters = 0;
    for (const pl of record.detached.chapterPlacements) {
      if (chapterMap.has(pl.chapterId)) keptChapters += 1;
      else skippedChapters += 1;
    }
    if (keptChapters > 0) {
      restorableItems.push(isEn ? `${keptChapters} chapter placement(s)` : `${keptChapters} 处章节编排与批注`);
    }
    if (skippedChapters > 0) {
      skippedItems.push(isEn ? `${skippedChapters} missing chapter(s)` : `${skippedChapters} 个已不存在的章节`);
    }

    // Foreshadowing milestones
    let keptMilestones = 0;
    let skippedMilestones = 0;
    for (const item of record.detached.foreshadowingMilestones) {
      if (foreMap.has(item.threadId)) keptMilestones += 1;
      else skippedMilestones += 1;
    }
    if (keptMilestones > 0) {
      restorableItems.push(
        isEn ? `${keptMilestones} foreshadowing milestone(s)` : `${keptMilestones} 个伏笔节点`
      );
    }
    if (skippedMilestones > 0) {
      skippedItems.push(
        isEn ? `${skippedMilestones} missing foreshadowing thread(s)` : `${skippedMilestones} 条已不存在的伏笔`
      );
    }

    // Map pins
    let keptPins = 0;
    let skippedPins = 0;
    for (const link of record.detached.mapPinLinks) {
      const check = findSurvivingPin(data.worldEntries, link, existing ? undefined : record.entity.id);
      if (check.exists && check.available) keptPins += 1;
      else skippedPins += 1;
    }
    if (keptPins > 0) {
      restorableItems.push(isEn ? `${keptPins} map pin link(s)` : `${keptPins} 个地图钉点指向`);
    }
    if (skippedPins > 0) {
      skippedItems.push(isEn ? `${skippedPins} unavailable map pin(s)` : `${skippedPins} 个已失效或占用的地图钉点`);
    }

    // Variant group
    if (record.detached.variantInfo) {
      const vi = record.detached.variantInfo;
      const hasGroupSibling = data.plotCards.some(
        (c) => c.id !== record.entity.id && c.variantGroupId === vi.variantGroupId
      );
      const clearedAlive =
        vi.clearedSingletonSibling &&
        data.plotCards.some(
          (c) => c.id === vi.clearedSingletonSibling!.id && !c.variantGroupId?.trim()
        );
      const freeSiblingAlive = vi.siblingIds.some((sid) =>
        data.plotCards.some((c) => c.id === sid && !c.variantGroupId?.trim())
      );
      if (hasGroupSibling || clearedAlive || freeSiblingAlive) {
        restorableItems.push(isEn ? 'Parallel scene variant group' : '平行场景组关联');
      } else {
        skippedItems.push(
          isEn
            ? 'Parallel variant siblings no longer available'
            : '原平行场景组兄弟已不存在或已归属他组'
        );
      }
    }

    return {
      hasIdConflict: Boolean(existing),
      ...(existing ? { existingTitle: existing.title } : {}),
      restorableItems,
      skippedItems,
    };
  }

  if (record.entityKind === 'chapter') {
    const existing = (data.chapters ?? []).find((ch) => ch.id === record.entity.id);
    const plotIdSet = new Set(data.plotCards.map((c) => c.id));
    const keptScenes = record.entity.sceneIds.filter((sid) => plotIdSet.has(sid)).length;
    const droppedScenes = record.entity.sceneIds.length - keptScenes;

    if (keptScenes > 0) {
      restorableItems.push(isEn ? `${keptScenes} scene reference(s)` : `${keptScenes} 个场景编排`);
    }
    if (droppedScenes > 0) {
      skippedItems.push(isEn ? `${droppedScenes} missing scene(s)` : `${droppedScenes} 个已不存在的场景`);
    }
    if (record.entity.linkedNotePath) {
      restorableItems.push(
        isEn
          ? `Manuscript link (${record.entity.linkedNotePath})`
          : `正文关联路径（${record.entity.linkedNotePath}）`
      );
    }
    if (record.entity.manuscriptGitId) {
      restorableItems.push(
        isEn
          ? `Chapter mini-Git binding (${record.entity.manuscriptGitId})`
          : `单章版本库绑定（${record.entity.manuscriptGitId}）`
      );
    }

    return {
      hasIdConflict: Boolean(existing),
      ...(existing ? { existingTitle: existing.title } : {}),
      restorableItems,
      skippedItems,
    };
  }

  if (record.entityKind === 'character') {
    const existing = data.characters.find((c) => c.id === record.entity.id);
    const charIdSet = new Set(data.characters.map((c) => c.id));
    const plotIdSet = new Set(data.plotCards.map((c) => c.id));

    let keptRels = 0;
    let skippedRels = 0;
    for (const rel of record.detached.relations) {
      const otherId = rel.sourceId === record.entity.id ? rel.targetId : rel.sourceId;
      if (otherId !== record.entity.id && charIdSet.has(otherId)) keptRels += 1;
      else skippedRels += 1;
    }
    if (keptRels > 0) {
      restorableItems.push(isEn ? `${keptRels} character relation(s)` : `${keptRels} 条人物关系`);
    }
    if (skippedRels > 0) {
      skippedItems.push(
        isEn ? `${skippedRels} relation(s) with missing character` : `${skippedRels} 条对端角色已不存在的关系`
      );
    }

    const keptScenes = record.detached.sceneIds.filter((sid) => plotIdSet.has(sid)).length;
    const droppedScenes = record.detached.sceneIds.length - keptScenes;
    if (keptScenes > 0) {
      restorableItems.push(isEn ? `${keptScenes} scene appearance(s)` : `${keptScenes} 个场景出场关联`);
    }
    if (droppedScenes > 0) {
      skippedItems.push(isEn ? `${droppedScenes} missing scene(s)` : `${droppedScenes} 个已不存在的场景`);
    }

    const keptChanges = record.detached.stateChanges.filter((sc) => plotIdSet.has(sc.sceneId)).length;
    const droppedChanges = record.detached.stateChanges.length - keptChanges;
    if (keptChanges > 0) {
      restorableItems.push(isEn ? `${keptChanges} state change record(s)` : `${keptChanges} 条状态演变记录`);
    }
    if (droppedChanges > 0) {
      skippedItems.push(
        isEn ? `${droppedChanges} state change(s) on missing scenes` : `${droppedChanges} 条所属场景已不存在的状态演变`
      );
    }

    let keptPins = 0;
    let skippedPins = 0;
    for (const link of record.detached.mapPinLinks) {
      const check = findSurvivingPin(data.worldEntries, link, existing ? undefined : record.entity.id);
      if (check.exists && check.available) keptPins += 1;
      else skippedPins += 1;
    }
    if (keptPins > 0) {
      restorableItems.push(isEn ? `${keptPins} map pin link(s)` : `${keptPins} 个地图钉点指向`);
    }
    if (skippedPins > 0) {
      skippedItems.push(isEn ? `${skippedPins} unavailable map pin(s)` : `${skippedPins} 个已失效或占用的地图钉点`);
    }

    return {
      hasIdConflict: Boolean(existing),
      ...(existing ? { existingTitle: existing.name } : {}),
      restorableItems,
      skippedItems,
    };
  }

  if (record.entityKind === 'world') {
    const existing = data.worldEntries.find((w) => w.id === record.entity.id);
    const plotIdSet = new Set(data.plotCards.map((c) => c.id));

    const keptScenes = record.detached.sceneIds.filter((sid) => plotIdSet.has(sid)).length;
    const droppedScenes = record.detached.sceneIds.length - keptScenes;
    if (keptScenes > 0) {
      restorableItems.push(isEn ? `${keptScenes} scene link(s)` : `${keptScenes} 个场景引用`);
    }
    if (droppedScenes > 0) {
      skippedItems.push(isEn ? `${droppedScenes} missing scene(s)` : `${droppedScenes} 个已不存在的场景`);
    }

    const worldChanges = record.detached.worldStateChanges ?? [];
    if (worldChanges.length > 0) {
      const keptWsc = worldChanges.filter((sc) => plotIdSet.has(sc.sceneId)).length;
      const droppedWsc = worldChanges.length - keptWsc;
      if (keptWsc > 0) {
        restorableItems.push(
          isEn ? `${keptWsc} lore change record(s)` : `${keptWsc} 条设定演变记录`
        );
      }
      if (droppedWsc > 0) {
        skippedItems.push(
          isEn
            ? `${droppedWsc} lore change(s) on missing scenes`
            : `${droppedWsc} 条所属场景已不存在的设定演变`
        );
      }
    }

    let keptPins = 0;
    let skippedPins = 0;
    for (const link of record.detached.mapPinLinks) {
      const check = findSurvivingPin(data.worldEntries, link, existing ? undefined : record.entity.id);
      if (check.exists && check.available) keptPins += 1;
      else skippedPins += 1;
    }
    if (keptPins > 0) {
      restorableItems.push(isEn ? `${keptPins} map pin link(s)` : `${keptPins} 个地图钉点指向`);
    }
    if (skippedPins > 0) {
      skippedItems.push(isEn ? `${skippedPins} unavailable map pin(s)` : `${skippedPins} 个已失效或占用的地图钉点`);
    }

    return {
      hasIdConflict: Boolean(existing),
      ...(existing ? { existingTitle: existing.title } : {}),
      restorableItems,
      skippedItems,
    };
  }

  // foreshadowing
  const existing = (data.foreshadowings ?? []).find((f) => f.id === record.entity.id);
  const plotIdSet = new Set(data.plotCards.map((c) => c.id));
  const keptMilestones = record.entity.milestones.filter((m) => plotIdSet.has(m.sceneId)).length;
  const droppedMilestones = record.entity.milestones.length - keptMilestones;

  if (keptMilestones > 0) {
    restorableItems.push(
      isEn ? `${keptMilestones} foreshadowing milestone(s)` : `${keptMilestones} 个伏笔节点`
    );
  }
  if (droppedMilestones > 0) {
    skippedItems.push(
      isEn
        ? `${droppedMilestones} milestone(s) on missing scenes`
        : `${droppedMilestones} 个所属场景已不存在的节点`
    );
  }

  return {
    hasIdConflict: Boolean(existing),
    ...(existing ? { existingTitle: existing.title } : {}),
    restorableItems,
    skippedItems,
  };
}

function reattachMapPinLinks(
  worldEntries: WorldEntry[],
  links: DetachedMapPinLink[],
  targetKind: 'plot' | 'world' | 'character',
  restoredId: string,
  allowExistingSameTarget: boolean
): { nextWorldEntries: WorldEntry[]; reattached: number; skipped: number } {
  if (links.length === 0) {
    return { nextWorldEntries: worldEntries, reattached: 0, skipped: 0 };
  }
  let reattached = 0;
  let skipped = 0;

  const linksByWorld = new Map<string, DetachedMapPinLink[]>();
  for (const link of links) {
    const arr = linksByWorld.get(link.worldEntryId) ?? [];
    arr.push(link);
    linksByWorld.set(link.worldEntryId, arr);
  }

  const worldIdSet = new Set(worldEntries.map((w) => w.id));
  for (const [wid, list] of linksByWorld.entries()) {
    if (!worldIdSet.has(wid)) {
      skipped += list.length;
    }
  }

  const nextWorldEntries = worldEntries.map((entry) => {
    const list = linksByWorld.get(entry.id);
    if (!list || list.length === 0) return entry;
    const pins = entry.mapPins ?? [];
    const pinMap = new Map(pins.map((p) => [p.id, p]));
    const updatePinIds = new Set<string>();

    for (const link of list) {
      const pin = pinMap.get(link.pinId);
      if (!pin) {
        skipped += 1;
        continue;
      }
      const canAttach =
        !pin.targetId || (allowExistingSameTarget && pin.targetId === restoredId);
      if (!canAttach) {
        skipped += 1;
        continue;
      }
      updatePinIds.add(pin.id);
      reattached += 1;
    }

    if (updatePinIds.size === 0) return entry;
    return {
      ...entry,
      mapPins: pins.map((pin) =>
        updatePinIds.has(pin.id)
          ? { ...pin, targetKind, targetId: restoredId }
          : pin
      ),
    };
  });

  return { nextWorldEntries, reattached, skipped };
}

export function restoreBookRecord(
  data: NovelData,
  record: BookTrashRecord,
  strategy: RestoreConflictStrategy = 'duplicate'
): RestoreResult {
  if (record.entityKind === 'plot') {
    return restorePlotRecord(data, record, strategy);
  }
  if (record.entityKind === 'chapter') {
    return restoreChapterRecord(data, record, strategy);
  }
  if (record.entityKind === 'character') {
    return restoreCharacterRecord(data, record, strategy);
  }
  if (record.entityKind === 'world') {
    return restoreWorldRecord(data, record, strategy);
  }
  return restoreForeshadowingRecord(data, record, strategy);
}

function restorePlotRecord(
  data: NovelData,
  record: PlotTrashRecord,
  strategy: RestoreConflictStrategy
): RestoreResult {
  const origId = record.entity.id;
  const existing = data.plotCards.find((c) => c.id === origId);
  const hasConflict = Boolean(existing);
  const isDuplicate = hasConflict && strategy === 'duplicate';
  const isReplace = hasConflict && strategy === 'replace';
  const restoredId = isDuplicate ? makeId('plot') : origId;

  const charIdSet = new Set(data.characters.map((c) => c.id));
  const worldIdSet = new Set(data.worldEntries.map((w) => w.id));
  const actExists = Boolean(record.entity.actId && data.acts.some((a) => a.id === record.entity.actId));
  const trackExists = Boolean(
    record.entity.trackId && data.tracks.some((t) => t.id === record.entity.trackId)
  );
  const lostAct = Boolean(record.entity.actId && !actExists);
  const lostTrack = Boolean(record.entity.trackId && !trackExists);
  const movedToPool = lostAct || lostTrack;

  const restoredCard: PlotCard = cloneDeep(record.entity);
  restoredCard.id = restoredId;
  restoredCard.actId = actExists ? record.entity.actId : '';
  restoredCard.trackId = trackExists ? record.entity.trackId : '';
  restoredCard.characterIds = restoredCard.characterIds.filter((cid) => charIdSet.has(cid));
  restoredCard.worldIds = restoredCard.worldIds.filter((wid) => worldIdSet.has(wid));
  if (restoredCard.stateChanges) {
    restoredCard.stateChanges = restoredCard.stateChanges
      .filter((sc) => charIdSet.has(sc.characterId))
      .map((sc) => (isDuplicate ? { ...sc, id: makeId('sc') } : sc));
  }
  if (restoredCard.worldStateChanges) {
    restoredCard.worldStateChanges = restoredCard.worldStateChanges
      .filter((sc) => worldIdSet.has(sc.worldId))
      .map((sc) => (isDuplicate ? { ...sc, id: makeId('wsc') } : sc));
  }
  if (restoredCard.links && isDuplicate) {
    restoredCard.links = restoredCard.links.map((lk) => ({ ...lk, id: makeId('lnk') }));
  }

  let skippedCount = 0;
  const reattachedZh: string[] = [];
  const reattachedEn: string[] = [];

  if (lostAct) skippedCount += 1;
  if (lostTrack) skippedCount += 1;
  skippedCount += record.entity.characterIds.length - restoredCard.characterIds.length;
  skippedCount += record.entity.worldIds.length - restoredCard.worldIds.length;

  // 平行场景组恢复（防止产生孤立单卡组）
  let basePlotCards = isReplace
    ? data.plotCards.map((c) => (c.id === origId ? restoredCard : c))
    : [...data.plotCards, restoredCard];

  const vi = record.detached.variantInfo;
  if (vi) {
    const otherCards = basePlotCards.filter((c) => c.id !== restoredId);
    const hasGroupSibling = otherCards.some((c) => c.variantGroupId === vi.variantGroupId);
    if (hasGroupSibling) {
      restoredCard.variantGroupId = vi.variantGroupId;
      if (vi.variantLabel) restoredCard.variantLabel = vi.variantLabel;
      reattachedZh.push('平行场景组');
      reattachedEn.push('variant group');
    } else if (
      vi.clearedSingletonSibling &&
      otherCards.some(
        (c) => c.id === vi.clearedSingletonSibling!.id && !c.variantGroupId?.trim()
      )
    ) {
      const siblingId = vi.clearedSingletonSibling.id;
      const siblingLabel = vi.clearedSingletonSibling.variantLabel;
      restoredCard.variantGroupId = vi.variantGroupId;
      if (vi.variantLabel) restoredCard.variantLabel = vi.variantLabel;
      basePlotCards = basePlotCards.map((c) =>
        c.id === siblingId
          ? {
              ...c,
              variantGroupId: vi.variantGroupId,
              ...(siblingLabel && !c.variantLabel ? { variantLabel: siblingLabel } : {}),
            }
          : c
      );
      reattachedZh.push('平行场景组');
      reattachedEn.push('variant group');
    } else {
      const freeSiblingIds = vi.siblingIds.filter((sid) =>
        otherCards.some((c) => c.id === sid && !c.variantGroupId?.trim())
      );
      if (freeSiblingIds.length > 0) {
        const freeSet = new Set(freeSiblingIds);
        restoredCard.variantGroupId = vi.variantGroupId;
        if (vi.variantLabel) restoredCard.variantLabel = vi.variantLabel;
        basePlotCards = basePlotCards.map((c) =>
          freeSet.has(c.id) ? { ...c, variantGroupId: vi.variantGroupId } : c
        );
        reattachedZh.push('平行场景组');
        reattachedEn.push('variant group');
      } else {
        delete restoredCard.variantGroupId;
        delete restoredCard.variantLabel;
        skippedCount += 1;
      }
    }
  } else {
    delete restoredCard.variantGroupId;
    delete restoredCard.variantLabel;
  }

  // 确保 basePlotCards 中持有最新 restoredCard
  basePlotCards = basePlotCards.map((c) => (c.id === restoredId ? restoredCard : c));
  const survivingPlotIdSet = new Set(basePlotCards.map((c) => c.id));

  // 接回连线
  const existingEdgeIds = new Set(data.plotEdges.map((e) => e.id));
  const existingEdgePairs = new Set(data.plotEdges.map((e) => `${e.sourceId}->${e.targetId}`));
  const restoredEdges: PlotEdge[] = [];
  let reattachedEdgeCount = 0;

  for (const edge of record.detached.edges) {
    const sourceId = edge.sourceId === origId ? restoredId : edge.sourceId;
    const targetId = edge.targetId === origId ? restoredId : edge.targetId;
    if (
      sourceId === targetId ||
      !survivingPlotIdSet.has(sourceId) ||
      !survivingPlotIdSet.has(targetId)
    ) {
      skippedCount += 1;
      continue;
    }
    const pairKey = `${sourceId}->${targetId}`;
    if (existingEdgePairs.has(pairKey)) continue;
    existingEdgePairs.add(pairKey);
    const edgeId = isDuplicate || existingEdgeIds.has(edge.id) ? makeId('edge') : edge.id;
    existingEdgeIds.add(edgeId);
    restoredEdges.push({
      ...cloneDeep(edge),
      id: edgeId,
      sourceId,
      targetId,
    });
    reattachedEdgeCount += 1;
  }
  if (reattachedEdgeCount > 0) {
    reattachedZh.push(`${reattachedEdgeCount} 条连线`);
    reattachedEn.push(`${reattachedEdgeCount} edge(s)`);
  }

  // 接回章节排位 + sceneDirectives + checkedBeatKeys
  const placementByChapter = new Map(
    record.detached.chapterPlacements.map((pl) => [pl.chapterId, pl])
  );
  const existingChapterIds = new Set((data.chapters ?? []).map((ch) => ch.id));
  let reattachedChapterCount = 0;
  for (const pl of record.detached.chapterPlacements) {
    if (!existingChapterIds.has(pl.chapterId)) {
      skippedCount += 1;
    }
  }

  const nextChapters = (data.chapters ?? []).map((ch) => {
    const pl = placementByChapter.get(ch.id);
    if (!pl) return ch;
    reattachedChapterCount += 1;

    const nextSceneIds = [...ch.sceneIds];
    if (pl.indices.length > 0 && !(isReplace && nextSceneIds.includes(restoredId))) {
      const sortedIndices = [...pl.indices].sort((a, b) => a - b);
      for (const origIdx of sortedIndices) {
        const clamped = Math.max(0, Math.min(origIdx, nextSceneIds.length));
        nextSceneIds.splice(clamped, 0, restoredId);
      }
    }

    const nextChapter: Chapter = {
      ...ch,
      sceneIds: nextSceneIds,
    };

    if (pl.directive) {
      nextChapter.sceneDirectives = {
        ...(ch.sceneDirectives ?? {}),
        [restoredId]: cloneDeep(pl.directive),
      };
    }

    if (pl.checkedBeatKeys.length > 0) {
      const prefix = `${origId}::`;
      const remapped = pl.checkedBeatKeys.map((k) =>
        k.startsWith(prefix) ? `${restoredId}::${k.slice(prefix.length)}` : k
      );
      const merged = Array.from(new Set([...(ch.checkedBeatKeys ?? []), ...remapped]));
      if (merged.length > 0) {
        nextChapter.checkedBeatKeys = merged;
      }
    }

    return nextChapter;
  });

  if (reattachedChapterCount > 0) {
    reattachedZh.push(`${reattachedChapterCount} 处章节排位`);
    reattachedEn.push(`${reattachedChapterCount} chapter placement(s)`);
  }

  // 接回伏笔里程碑
  const milestonesByThread = new Map<string, ForeshadowingMilestone[]>();
  for (const item of record.detached.foreshadowingMilestones) {
    const list = milestonesByThread.get(item.threadId) ?? [];
    list.push(item.milestone);
    milestonesByThread.set(item.threadId, list);
  }
  const existingThreadIds = new Set((data.foreshadowings ?? []).map((f) => f.id));
  for (const [tid, list] of milestonesByThread.entries()) {
    if (!existingThreadIds.has(tid)) {
      skippedCount += list.length;
    }
  }
  let reattachedMilestoneCount = 0;
  const nextForeshadowings = (data.foreshadowings ?? []).map((thread) => {
    const list = milestonesByThread.get(thread.id);
    if (!list || list.length === 0) return thread;
    const existingMsIds = new Set(thread.milestones.map((m) => m.id));
    const added: ForeshadowingMilestone[] = [];
    for (const ms of list) {
      if (
        isReplace &&
        thread.milestones.some(
          (m) => m.sceneId === restoredId && m.kind === ms.kind && m.note === ms.note
        )
      ) {
        continue;
      }
      const msId = isDuplicate || existingMsIds.has(ms.id) ? makeId('fm') : ms.id;
      existingMsIds.add(msId);
      added.push({
        ...cloneDeep(ms),
        id: msId,
        sceneId: restoredId,
      });
      reattachedMilestoneCount += 1;
    }
    return added.length > 0
      ? { ...thread, milestones: [...thread.milestones, ...added] }
      : thread;
  });

  if (reattachedMilestoneCount > 0) {
    reattachedZh.push(`${reattachedMilestoneCount} 个伏笔节点`);
    reattachedEn.push(`${reattachedMilestoneCount} foreshadowing milestone(s)`);
  }

  // 接回地图钉点
  const pinResult = reattachMapPinLinks(
    data.worldEntries,
    record.detached.mapPinLinks,
    'plot',
    restoredId,
    !isDuplicate
  );
  skippedCount += pinResult.skipped;
  if (pinResult.reattached > 0) {
    reattachedZh.push(`${pinResult.reattached} 个地图钉点`);
    reattachedEn.push(`${pinResult.reattached} map pin(s)`);
  }

  const nextData: NovelData = {
    ...data,
    plotCards: basePlotCards,
    plotEdges: [...data.plotEdges, ...restoredEdges],
    chapters: nextChapters,
    foreshadowings: nextForeshadowings,
    worldEntries: pinResult.nextWorldEntries,
  };

  const detailZh: string[] = [];
  const detailEn: string[] = [];
  if (reattachedZh.length > 0) {
    detailZh.push(`接回 ${formatCountList(reattachedZh, 'zh')}`);
    detailEn.push(`reattached ${formatCountList(reattachedEn, 'en')}`);
  }
  if (movedToPool) {
    detailZh.push('原位置轴线已不存在，已放入游离场景池');
    detailEn.push('moved to unassigned pool');
  }
  if (skippedCount > 0) {
    detailZh.push(`跳过 ${skippedCount} 项已不存在的关联`);
    detailEn.push(`skipped ${skippedCount} missing link(s)`);
  }

  const modePrefixZh = isDuplicate
    ? '已作为副本还原场景'
    : isReplace
      ? '已覆盖还原场景'
      : '已还原场景';
  const modePrefixEn = isDuplicate
    ? 'Restored scene as copy'
    : isReplace
      ? 'Restored scene (replaced existing)'
      : 'Restored scene';

  const summaryZh = `${modePrefixZh}「${restoredCard.title}」${
    detailZh.length > 0 ? `（${detailZh.join('；')}）` : ''
  }`;
  const summaryEn = `${modePrefixEn} "${restoredCard.title}"${
    detailEn.length > 0 ? ` (${detailEn.join('; ')})` : ''
  }`;

  return { nextData, restoredId, summaryZh, summaryEn };
}

function restoreChapterRecord(
  data: NovelData,
  record: ChapterTrashRecord,
  strategy: RestoreConflictStrategy
): RestoreResult {
  const existingChapters = data.chapters ?? [];
  const origId = record.entity.id;
  const existing = existingChapters.find((ch) => ch.id === origId);
  const hasConflict = Boolean(existing);
  const isDuplicate = hasConflict && strategy === 'duplicate';
  const isReplace = hasConflict && strategy === 'replace';
  const restoredId = isDuplicate ? makeId('chap') : origId;

  const validSceneIds = new Set(data.plotCards.map((c) => c.id));
  const restoredChapter: Chapter = cloneDeep(record.entity);
  restoredChapter.id = restoredId;
  // 保留 linkedNotePath 与 manuscriptGitId，并过滤掉当前分支不存在的 sceneIds
  const origSceneCount = restoredChapter.sceneIds.length;
  restoredChapter.sceneIds = restoredChapter.sceneIds.filter((sid) => validSceneIds.has(sid));
  const skippedScenes = origSceneCount - restoredChapter.sceneIds.length;

  if (restoredChapter.sceneDirectives) {
    const cleanedDirectives: Record<string, ChapterSceneDirective> = {};
    for (const [sid, val] of Object.entries(restoredChapter.sceneDirectives)) {
      if (validSceneIds.has(sid)) {
        cleanedDirectives[sid] = val;
      }
    }
    if (Object.keys(cleanedDirectives).length > 0) {
      restoredChapter.sceneDirectives = cleanedDirectives;
    } else {
      delete restoredChapter.sceneDirectives;
    }
  }

  if (restoredChapter.checkedBeatKeys) {
    const cleanedKeys = restoredChapter.checkedBeatKeys.filter((k) => {
      const sep = k.indexOf('::');
      return sep > 0 && validSceneIds.has(k.slice(0, sep));
    });
    if (cleanedKeys.length > 0) {
      restoredChapter.checkedBeatKeys = cleanedKeys;
    } else {
      delete restoredChapter.checkedBeatKeys;
    }
  }

  let nextChapters: Chapter[];
  if (isReplace) {
    nextChapters = existingChapters.map((ch) =>
      ch.id === origId ? { ...restoredChapter, order: ch.order } : ch
    );
  } else {
    const sorted = [...existingChapters].sort((a, b) => a.order - b.order);
    const insertAt = Math.max(0, Math.min(record.detached.originalOrder, sorted.length));
    sorted.splice(insertAt, 0, restoredChapter);
    nextChapters = sorted.map((ch, idx) => ({ ...ch, order: idx }));
  }

  const nextData: NovelData = {
    ...data,
    chapters: nextChapters,
  };

  const detailZh: string[] = [];
  const detailEn: string[] = [];
  if (restoredChapter.sceneIds.length > 0) {
    detailZh.push(`保留 ${restoredChapter.sceneIds.length} 个场景编排`);
    detailEn.push(`kept ${restoredChapter.sceneIds.length} scene(s)`);
  }
  if (restoredChapter.linkedNotePath) {
    detailZh.push('已保留正文文件关联');
    detailEn.push('preserved manuscript link');
  }
  if (skippedScenes > 0) {
    detailZh.push(`跳过 ${skippedScenes} 个已不存在的场景`);
    detailEn.push(`skipped ${skippedScenes} missing scene(s)`);
  }

  const modePrefixZh = isDuplicate
    ? '已作为副本还原章节'
    : isReplace
      ? '已覆盖还原章节'
      : '已还原章节';
  const modePrefixEn = isDuplicate
    ? 'Restored chapter as copy'
    : isReplace
      ? 'Restored chapter (replaced existing)'
      : 'Restored chapter';

  return {
    nextData,
    restoredId,
    summaryZh: `${modePrefixZh}「${restoredChapter.title}」${
      detailZh.length > 0 ? `（${detailZh.join('；')}）` : ''
    }`,
    summaryEn: `${modePrefixEn} "${restoredChapter.title}"${
      detailEn.length > 0 ? ` (${detailEn.join('; ')})` : ''
    }`,
  };
}

function restoreCharacterRecord(
  data: NovelData,
  record: CharacterTrashRecord,
  strategy: RestoreConflictStrategy
): RestoreResult {
  const origId = record.entity.id;
  const existing = data.characters.find((c) => c.id === origId);
  const hasConflict = Boolean(existing);
  const isDuplicate = hasConflict && strategy === 'duplicate';
  const isReplace = hasConflict && strategy === 'replace';
  const restoredId = isDuplicate ? makeId('char') : origId;

  const restoredChar: Character = cloneDeep(record.entity);
  restoredChar.id = restoredId;

  const nextCharacters = isReplace
    ? data.characters.map((c) => (c.id === origId ? restoredChar : c))
    : [...data.characters, restoredChar];

  const survivingCharIdSet = new Set(nextCharacters.map((c) => c.id));
  const existingRelIds = new Set(data.relations.map((r) => r.id));
  const addedRelations: CharacterRelation[] = [];
  let skippedCount = 0;
  const reattachedZh: string[] = [];
  const reattachedEn: string[] = [];

  for (const rel of record.detached.relations) {
    const sourceId = rel.sourceId === origId ? restoredId : rel.sourceId;
    const targetId = rel.targetId === origId ? restoredId : rel.targetId;
    if (
      sourceId === targetId ||
      !survivingCharIdSet.has(sourceId) ||
      !survivingCharIdSet.has(targetId)
    ) {
      skippedCount += 1;
      continue;
    }
    if (
      isReplace &&
      data.relations.some(
        (r) => r.sourceId === sourceId && r.targetId === targetId && r.label === rel.label
      )
    ) {
      continue;
    }
    const relId = isDuplicate || existingRelIds.has(rel.id) ? makeId('rel') : rel.id;
    existingRelIds.add(relId);
    addedRelations.push({
      ...cloneDeep(rel),
      id: relId,
      sourceId,
      targetId,
    });
  }
  if (addedRelations.length > 0) {
    reattachedZh.push(`${addedRelations.length} 条人物关系`);
    reattachedEn.push(`${addedRelations.length} relation(s)`);
  }

  // 接回场景 characterIds 与 stateChanges
  const sceneIdSet = new Set(record.detached.sceneIds);
  const existingPlotIds = new Set(data.plotCards.map((c) => c.id));
  for (const sid of record.detached.sceneIds) {
    if (!existingPlotIds.has(sid)) skippedCount += 1;
  }

  const changesByScene = new Map<string, DetachedCharacterStateChange[]>();
  for (const sc of record.detached.stateChanges) {
    if (!existingPlotIds.has(sc.sceneId)) {
      skippedCount += 1;
      continue;
    }
    const list = changesByScene.get(sc.sceneId) ?? [];
    list.push(sc);
    changesByScene.set(sc.sceneId, list);
  }

  let reattachedSceneCount = 0;
  let reattachedChangeCount = 0;
  const nextPlotCards = data.plotCards.map((card) => {
    const wantsChar = sceneIdSet.has(card.id);
    const changes = changesByScene.get(card.id);
    if (!wantsChar && (!changes || changes.length === 0)) return card;

    let nextCharIds = card.characterIds;
    if ((wantsChar || (changes && changes.length > 0)) && !card.characterIds.includes(restoredId)) {
      nextCharIds = [...card.characterIds, restoredId];
      if (wantsChar) reattachedSceneCount += 1;
    }

    let nextStateChanges = card.stateChanges;
    if (changes && changes.length > 0) {
      const existingChanges = card.stateChanges ?? [];
      const existingScIds = new Set(existingChanges.map((sc) => sc.id));
      const appended = [...existingChanges];
      for (const item of changes) {
        if (
          isReplace &&
          existingChanges.some(
            (sc) =>
              sc.characterId === restoredId &&
              sc.category === item.stateChange.category &&
              sc.detail === item.stateChange.detail
          )
        ) {
          continue;
        }
        const scId =
          isDuplicate || existingScIds.has(item.stateChange.id)
            ? makeId('sc')
            : item.stateChange.id;
        existingScIds.add(scId);
        appended.push({
          ...cloneDeep(item.stateChange),
          id: scId,
          characterId: restoredId,
        });
        reattachedChangeCount += 1;
      }
      nextStateChanges = appended;
    }

    return {
      ...card,
      characterIds: nextCharIds,
      ...(nextStateChanges !== undefined ? { stateChanges: nextStateChanges } : {}),
    };
  });

  if (reattachedSceneCount > 0) {
    reattachedZh.push(`${reattachedSceneCount} 个场景出场`);
    reattachedEn.push(`${reattachedSceneCount} scene(s)`);
  }
  if (reattachedChangeCount > 0) {
    reattachedZh.push(`${reattachedChangeCount} 条状态演变`);
    reattachedEn.push(`${reattachedChangeCount} state change(s)`);
  }

  // 接回地图钉点
  const pinResult = reattachMapPinLinks(
    data.worldEntries,
    record.detached.mapPinLinks,
    'character',
    restoredId,
    !isDuplicate
  );
  skippedCount += pinResult.skipped;
  if (pinResult.reattached > 0) {
    reattachedZh.push(`${pinResult.reattached} 个地图钉点`);
    reattachedEn.push(`${pinResult.reattached} map pin(s)`);
  }

  const nextData: NovelData = {
    ...data,
    characters: nextCharacters,
    relations: [...data.relations, ...addedRelations],
    plotCards: nextPlotCards,
    worldEntries: pinResult.nextWorldEntries,
  };

  const detailZh: string[] = [];
  const detailEn: string[] = [];
  if (reattachedZh.length > 0) {
    detailZh.push(`接回 ${formatCountList(reattachedZh, 'zh')}`);
    detailEn.push(`reattached ${formatCountList(reattachedEn, 'en')}`);
  }
  if (skippedCount > 0) {
    detailZh.push(`跳过 ${skippedCount} 项已不存在的关联`);
    detailEn.push(`skipped ${skippedCount} missing link(s)`);
  }

  const modePrefixZh = isDuplicate
    ? '已作为副本还原角色'
    : isReplace
      ? '已覆盖还原角色'
      : '已还原角色';
  const modePrefixEn = isDuplicate
    ? 'Restored character as copy'
    : isReplace
      ? 'Restored character (replaced existing)'
      : 'Restored character';

  return {
    nextData,
    restoredId,
    summaryZh: `${modePrefixZh}「${restoredChar.name}」${
      detailZh.length > 0 ? `（${detailZh.join('；')}）` : ''
    }`,
    summaryEn: `${modePrefixEn} "${restoredChar.name}"${
      detailEn.length > 0 ? ` (${detailEn.join('; ')})` : ''
    }`,
  };
}

function restoreWorldRecord(
  data: NovelData,
  record: WorldTrashRecord,
  strategy: RestoreConflictStrategy
): RestoreResult {
  const origId = record.entity.id;
  const existing = data.worldEntries.find((w) => w.id === origId);
  const hasConflict = Boolean(existing);
  const isDuplicate = hasConflict && strategy === 'duplicate';
  const isReplace = hasConflict && strategy === 'replace';
  const restoredId = isDuplicate ? makeId('world') : origId;

  const restoredEntry: WorldEntry = cloneDeep(record.entity);
  restoredEntry.id = restoredId;

  const plotIdSet = new Set(data.plotCards.map((c) => c.id));
  const charIdSet = new Set(data.characters.map((c) => c.id));
  const worldIdSet = new Set(data.worldEntries.map((w) => w.id));
  worldIdSet.add(restoredId);

  let skippedCount = 0;
  const reattachedZh: string[] = [];
  const reattachedEn: string[] = [];

  // 清理被还原词条自身 mapPins 中失效的目标引用（保留钉点本身）
  if (restoredEntry.mapPins && restoredEntry.mapPins.length > 0) {
    restoredEntry.mapPins = restoredEntry.mapPins.map((pin) => {
      const nextPin: MapPin = isDuplicate ? { ...pin, id: makeId('pin') } : { ...pin };
      if (!nextPin.targetKind || !nextPin.targetId) return nextPin;
      if (nextPin.targetKind === 'world' && nextPin.targetId === origId) {
        nextPin.targetId = restoredId;
        return nextPin;
      }
      const alive =
        (nextPin.targetKind === 'plot' && plotIdSet.has(nextPin.targetId)) ||
        (nextPin.targetKind === 'character' && charIdSet.has(nextPin.targetId)) ||
        (nextPin.targetKind === 'world' && worldIdSet.has(nextPin.targetId));
      if (!alive) {
        delete nextPin.targetKind;
        delete nextPin.targetId;
        skippedCount += 1;
      }
      return nextPin;
    });
  }

  // 接回场景 worldIds 与 worldStateChanges
  const sceneIdSet = new Set(record.detached.sceneIds);
  for (const sid of record.detached.sceneIds) {
    if (!plotIdSet.has(sid)) skippedCount += 1;
  }

  const changesByScene = new Map<string, DetachedWorldStateChange[]>();
  for (const sc of record.detached.worldStateChanges ?? []) {
    if (!plotIdSet.has(sc.sceneId)) {
      skippedCount += 1;
      continue;
    }
    const list = changesByScene.get(sc.sceneId) ?? [];
    list.push(sc);
    changesByScene.set(sc.sceneId, list);
  }

  let reattachedSceneCount = 0;
  let reattachedChangeCount = 0;
  const nextPlotCards = data.plotCards.map((card) => {
    const wantsWorld = sceneIdSet.has(card.id);
    const changes = changesByScene.get(card.id);
    if (!wantsWorld && (!changes || changes.length === 0)) return card;

    let nextWorldIds = card.worldIds;
    if ((wantsWorld || (changes && changes.length > 0)) && !card.worldIds.includes(restoredId)) {
      nextWorldIds = [...card.worldIds, restoredId];
      if (wantsWorld) reattachedSceneCount += 1;
    }

    let nextWorldStateChanges = card.worldStateChanges;
    if (changes && changes.length > 0) {
      const existingChanges = card.worldStateChanges ?? [];
      const existingIds = new Set(existingChanges.map((sc) => sc.id));
      const appended = [...existingChanges];
      for (const item of changes) {
        if (
          isReplace &&
          existingChanges.some(
            (sc) =>
              sc.worldId === restoredId &&
              sc.category === item.stateChange.category &&
              sc.detail === item.stateChange.detail
          )
        ) {
          continue;
        }
        const wscId =
          isDuplicate || existingIds.has(item.stateChange.id)
            ? makeId('wsc')
            : item.stateChange.id;
        existingIds.add(wscId);
        appended.push({
          ...cloneDeep(item.stateChange),
          id: wscId,
          worldId: restoredId,
        });
        reattachedChangeCount += 1;
      }
      nextWorldStateChanges = appended;
    }

    return {
      ...card,
      worldIds: nextWorldIds,
      ...(nextWorldStateChanges !== undefined ? { worldStateChanges: nextWorldStateChanges } : {}),
    };
  });
  if (reattachedSceneCount > 0) {
    reattachedZh.push(`${reattachedSceneCount} 个场景关联`);
    reattachedEn.push(`${reattachedSceneCount} scene link(s)`);
  }
  if (reattachedChangeCount > 0) {
    reattachedZh.push(`${reattachedChangeCount} 条设定演变`);
    reattachedEn.push(`${reattachedChangeCount} lore change(s)`);
  }

  // 合并词条自身，并接回其他词条的 mapPinLinks
  const baseWorldEntries = isReplace
    ? data.worldEntries.map((w) => (w.id === origId ? restoredEntry : w))
    : [...data.worldEntries, restoredEntry];

  const pinResult = reattachMapPinLinks(
    baseWorldEntries,
    record.detached.mapPinLinks,
    'world',
    restoredId,
    !isDuplicate
  );
  skippedCount += pinResult.skipped;
  if (pinResult.reattached > 0) {
    reattachedZh.push(`${pinResult.reattached} 个地图钉点`);
    reattachedEn.push(`${pinResult.reattached} map pin(s)`);
  }

  const nextData: NovelData = {
    ...data,
    worldEntries: pinResult.nextWorldEntries,
    plotCards: nextPlotCards,
  };

  const detailZh: string[] = [];
  const detailEn: string[] = [];
  if (reattachedZh.length > 0) {
    detailZh.push(`接回 ${formatCountList(reattachedZh, 'zh')}`);
    detailEn.push(`reattached ${formatCountList(reattachedEn, 'en')}`);
  }
  if (skippedCount > 0) {
    detailZh.push(`跳过 ${skippedCount} 项已不存在的关联`);
    detailEn.push(`skipped ${skippedCount} missing link(s)`);
  }

  const modePrefixZh = isDuplicate
    ? '已作为副本还原设定'
    : isReplace
      ? '已覆盖还原设定'
      : '已还原设定';
  const modePrefixEn = isDuplicate
    ? 'Restored world entry as copy'
    : isReplace
      ? 'Restored world entry (replaced existing)'
      : 'Restored world entry';

  return {
    nextData,
    restoredId,
    summaryZh: `${modePrefixZh}「${restoredEntry.title}」${
      detailZh.length > 0 ? `（${detailZh.join('；')}）` : ''
    }`,
    summaryEn: `${modePrefixEn} "${restoredEntry.title}"${
      detailEn.length > 0 ? ` (${detailEn.join('; ')})` : ''
    }`,
  };
}

function restoreForeshadowingRecord(
  data: NovelData,
  record: ForeshadowingTrashRecord,
  strategy: RestoreConflictStrategy
): RestoreResult {
  const existingList = data.foreshadowings ?? [];
  const origId = record.entity.id;
  const existing = existingList.find((f) => f.id === origId);
  const hasConflict = Boolean(existing);
  const isDuplicate = hasConflict && strategy === 'duplicate';
  const isReplace = hasConflict && strategy === 'replace';
  const restoredId = isDuplicate ? makeId('fore') : origId;

  const validSceneIds = new Set(data.plotCards.map((c) => c.id));
  const restoredThread: ForeshadowingThread = cloneDeep(record.entity);
  restoredThread.id = restoredId;
  const origCount = restoredThread.milestones.length;
  restoredThread.milestones = restoredThread.milestones
    .filter((m) => validSceneIds.has(m.sceneId))
    .map((m) => (isDuplicate ? { ...m, id: makeId('fm') } : m));
  const skippedCount = origCount - restoredThread.milestones.length;

  const nextForeshadowings = isReplace
    ? existingList.map((f) => (f.id === origId ? restoredThread : f))
    : [...existingList, restoredThread];

  const nextData: NovelData = {
    ...data,
    foreshadowings: nextForeshadowings,
  };

  const detailZh: string[] = [];
  const detailEn: string[] = [];
  if (restoredThread.milestones.length > 0) {
    detailZh.push(`保留 ${restoredThread.milestones.length} 个伏笔节点`);
    detailEn.push(`kept ${restoredThread.milestones.length} milestone(s)`);
  }
  if (skippedCount > 0) {
    detailZh.push(`跳过 ${skippedCount} 个所属场景已不存在的节点`);
    detailEn.push(`skipped ${skippedCount} milestone(s) on missing scenes`);
  }

  const modePrefixZh = isDuplicate
    ? '已作为副本还原伏笔'
    : isReplace
      ? '已覆盖还原伏笔'
      : '已还原伏笔';
  const modePrefixEn = isDuplicate
    ? 'Restored foreshadowing as copy'
    : isReplace
      ? 'Restored foreshadowing (replaced existing)'
      : 'Restored foreshadowing';

  return {
    nextData,
    restoredId,
    summaryZh: `${modePrefixZh}「${restoredThread.title}」${
      detailZh.length > 0 ? `（${detailZh.join('；')}）` : ''
    }`,
    summaryEn: `${modePrefixEn} "${restoredThread.title}"${
      detailEn.length > 0 ? ` (${detailEn.join('; ')})` : ''
    }`,
  };
}
