import type {
  Chapter,
  ChapterSceneDirective,
  Character,
  CharacterFactionChange,
  CharacterRelation,
  FactionRelation,
  NovelData,
  PlotCard,
  RelationStage,
  WorldStateChange,
} from '../types/novel';

/**
 * 所有 NovelData 顶层字段清单（用于合并完整性校验和 schema 规范化）
 */
export const NOVEL_DATA_TOP_LEVEL_KEYS: readonly (keyof NovelData)[] = [
  'schemaVersion',
  'meta',
  'axisLabels',
  'acts',
  'tracks',
  'plotCards',
  'plotEdges',
  'canvasFrames',
  'chapters',
  'foreshadowings',
  'characters',
  'relations',
  'factionRelations',
  'worldEntries',
] as const;

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function dedupeById<T extends { id?: unknown }>(list: unknown[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of list) {
    if (!isRecord(item) || typeof item.id !== 'string' || !item.id.trim()) continue;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item as T);
  }
  return out;
}

export function stripLegacyWikiBrackets(text: string): string {
  if (!text.includes('[[')) return text;
  return text.replace(/\[\[([^[\]]+)\]\]/g, (_, inner: string) => {
    const pipeIdx = inner.indexOf('|');
    return (pipeIdx >= 0 ? inner.slice(pipeIdx + 1) : inner).trim();
  });
}

function normalizePlotCards(list: unknown[]): PlotCard[] {
  const deduped = dedupeById<PlotCard>(list);
  const validIds = new Set(deduped.map((c) => c.id));

  const normalizedList = deduped.map((raw) => {
    const rec = raw as unknown as Record<string, unknown>;
    const normalized: PlotCard = {
      ...raw,
      summary:
        typeof raw.summary === 'string' ? stripLegacyWikiBrackets(raw.summary) : raw.summary,
      notes: typeof raw.notes === 'string' ? stripLegacyWikiBrackets(raw.notes) : raw.notes,
      beats: Array.isArray(raw.beats)
        ? raw.beats.map((b) => (typeof b === 'string' ? stripLegacyWikiBrackets(b) : b))
        : raw.beats,
    };

    if (rec.isOffscreen === true) {
      normalized.isOffscreen = true;
    } else {
      delete normalized.isOffscreen;
    }

    if (Array.isArray(rec.worldStateChanges)) {
      const cleanedWsc: WorldStateChange[] = [];
      const seenWsc = new Set<string>();
      for (const item of rec.worldStateChanges) {
        if (!isRecord(item)) continue;
        const id = typeof item.id === 'string' ? item.id.trim() : '';
        const worldId = typeof item.worldId === 'string' ? item.worldId.trim() : '';
        const detail =
          typeof item.detail === 'string' ? stripLegacyWikiBrackets(item.detail).trim() : '';
        if (!id || !worldId || !detail || seenWsc.has(id)) continue;
        seenWsc.add(id);
        const category =
          typeof item.category === 'string' && item.category.trim()
            ? item.category.trim()
            : '状态';
        cleanedWsc.push({ id, worldId, category, detail });
      }
      normalized.worldStateChanges = cleanedWsc;
    }

    if (
      typeof rec.parentId === 'string' &&
      rec.parentId.trim() &&
      rec.parentId.trim() !== normalized.id &&
      validIds.has(rec.parentId.trim())
    ) {
      normalized.parentId = rec.parentId.trim();
    } else {
      delete normalized.parentId;
    }

    return normalized;
  });

  // Cycle healing: walk ancestors for each card and sever any cycle-closing link
  const byId = new Map<string, PlotCard>();
  for (const c of normalizedList) {
    byId.set(c.id, c);
  }
  for (const c of normalizedList) {
    if (!c.parentId) continue;
    const visited = new Set<string>([c.id]);
    let cur: PlotCard | undefined = byId.get(c.parentId);
    while (cur) {
      if (visited.has(cur.id)) {
        delete c.parentId;
        break;
      }
      visited.add(cur.id);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
  }

  return normalizedList;
}

function normalizeChapters(list: unknown[]): Chapter[] {
  const deduped = dedupeById<Chapter>(list);
  return deduped.map((raw) => {
    const rec = raw as unknown as Record<string, unknown>;
    const normalized: Chapter = {
      ...raw,
      title: typeof rec.title === 'string' ? rec.title : '未命名章节',
      order: typeof rec.order === 'number' && Number.isFinite(rec.order) ? rec.order : 0,
      sceneIds: Array.isArray(rec.sceneIds)
        ? rec.sceneIds.filter((sid): sid is string => typeof sid === 'string' && sid.trim().length > 0)
        : [],
      notes: typeof rec.notes === 'string' ? rec.notes : '',
    };

    if (typeof rec.actId === 'string' && rec.actId.trim()) {
      normalized.actId = rec.actId.trim();
    } else {
      delete normalized.actId;
    }

    if (typeof rec.hook === 'string') {
      normalized.hook = rec.hook;
    } else {
      delete normalized.hook;
    }

    if (typeof rec.manuscriptGitId === 'string' && rec.manuscriptGitId.trim()) {
      normalized.manuscriptGitId = rec.manuscriptGitId.trim();
    } else {
      delete normalized.manuscriptGitId;
    }

    if (isRecord(rec.sceneDirectives)) {
      const cleaned: Record<string, ChapterSceneDirective> = {};
      for (const [sceneId, val] of Object.entries(rec.sceneDirectives)) {
        if (!sceneId.trim() || !isRecord(val)) continue;
        const note = typeof val.note === 'string' && val.note.trim() ? val.note : undefined;
        const transitionOut =
          typeof val.transitionOut === 'string' && val.transitionOut.trim()
            ? val.transitionOut
            : undefined;
        if (note || transitionOut) {
          cleaned[sceneId] = {
            ...(note ? { note } : {}),
            ...(transitionOut ? { transitionOut } : {}),
          };
        }
      }
      if (Object.keys(cleaned).length > 0) {
        normalized.sceneDirectives = cleaned;
      } else {
        delete normalized.sceneDirectives;
      }
    } else {
      delete normalized.sceneDirectives;
    }

    if (Array.isArray(rec.checkedBeatKeys)) {
      const seenKeys = new Set<string>();
      const cleanedKeys: string[] = [];
      for (const item of rec.checkedBeatKeys) {
        if (typeof item !== 'string') continue;
        const trimmed = item.trim();
        if (!trimmed || seenKeys.has(trimmed)) continue;
        seenKeys.add(trimmed);
        cleanedKeys.push(trimmed);
      }
      if (cleanedKeys.length > 0) {
        normalized.checkedBeatKeys = cleanedKeys;
      } else {
        delete normalized.checkedBeatKeys;
      }
    } else {
      delete normalized.checkedBeatKeys;
    }

    return normalized;
  });
}

function normalizeRelationStages(raw: unknown): RelationStage[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: RelationStage[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const label = typeof item.label === 'string' ? item.label.trim() : '';
    if (!id || !label || seen.has(id)) continue;
    seen.add(id);
    const stage: RelationStage = { id, label };
    if (typeof item.actId === 'string' && item.actId.trim()) stage.actId = item.actId.trim();
    if (typeof item.sceneId === 'string' && item.sceneId.trim()) stage.sceneId = item.sceneId.trim();
    if (typeof item.color === 'string' && item.color.trim()) stage.color = item.color.trim();
    if (item.dashed === true) stage.dashed = true;
    else if (item.dashed === false) stage.dashed = false;
    if (typeof item.note === 'string' && item.note.trim()) stage.note = item.note.trim();
    out.push(stage);
  }
  return out;
}

function normalizeCharacters(list: unknown[]): Character[] {
  return dedupeById<Character>(list).map((raw) => {
    const rec = raw as unknown as Record<string, unknown>;
    const normalized: Character = { ...raw };
    if (Array.isArray(rec.factionHistory)) {
      const cleaned: CharacterFactionChange[] = [];
      const seen = new Set<string>();
      for (const item of rec.factionHistory) {
        if (!isRecord(item)) continue;
        const id = typeof item.id === 'string' ? item.id.trim() : '';
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const entry: CharacterFactionChange = {
          id,
          faction: typeof item.faction === 'string' ? item.faction.trim() : '',
        };
        if (typeof item.actId === 'string' && item.actId.trim()) entry.actId = item.actId.trim();
        if (typeof item.sceneId === 'string' && item.sceneId.trim()) entry.sceneId = item.sceneId.trim();
        if (typeof item.note === 'string' && item.note.trim()) entry.note = item.note.trim();
        cleaned.push(entry);
      }
      normalized.factionHistory = cleaned;
    }
    return normalized;
  });
}

function normalizeRelationList<T extends CharacterRelation | FactionRelation>(list: unknown[]): T[] {
  return dedupeById<T>(list).map((raw) => {
    const rec = raw as unknown as Record<string, unknown>;
    const normalized: T = { ...raw };
    if (typeof rec.startActId === 'string' && rec.startActId.trim()) {
      normalized.startActId = rec.startActId.trim();
    } else {
      delete normalized.startActId;
    }
    if (rec.directed === true) {
      normalized.directed = true;
    } else {
      delete normalized.directed;
    }
    const stages = normalizeRelationStages(rec.stages);
    if (stages !== undefined) {
      normalized.stages = stages;
    } else {
      delete normalized.stages;
    }
    return normalized;
  });
}

/**
 * 校验并规范化从磁盘或 Git 合并读取出的 NovelData：
 * - 防止损坏 JSON 或缺失字段导致整个页面白屏
 * - 过滤重复 id，补齐可选数组与默认值
 * - 未来升级 schemaVersion 可在此直接接入 migrate(v1 -> v2)
 */
export function validateAndNormalizeNovelData(raw: unknown): NovelData {
  if (!isRecord(raw)) {
    throw new Error('大纲文件格式无效：根节点必须是 JSON 对象');
  }
  if (!isRecord(raw.meta)) {
    throw new Error('大纲文件缺少作品元信息（meta）');
  }
  if (!Array.isArray(raw.acts) || !Array.isArray(raw.tracks) || !Array.isArray(raw.plotCards)) {
    throw new Error('大纲文件缺少核心结构字段（acts / tracks / plotCards）');
  }

  const now = new Date().toISOString();
  const metaRaw = raw.meta;

  const axisRaw = isRecord(raw.axisLabels) ? raw.axisLabels : null;

  return {
    schemaVersion: 1,
    meta: {
      id: typeof metaRaw.id === 'string' && metaRaw.id ? metaRaw.id : 'novel-default',
      title: typeof metaRaw.title === 'string' ? metaRaw.title : '未命名作品',
      subtitle: typeof metaRaw.subtitle === 'string' ? metaRaw.subtitle : '',
      author: typeof metaRaw.author === 'string' ? metaRaw.author : '',
      genre: typeof metaRaw.genre === 'string' ? metaRaw.genre : '',
      logline: typeof metaRaw.logline === 'string' ? metaRaw.logline : '',
      createdAt: typeof metaRaw.createdAt === 'string' ? metaRaw.createdAt : now,
      updatedAt: typeof metaRaw.updatedAt === 'string' ? metaRaw.updatedAt : now,
    },
    axisLabels: {
      columnLabel:
        axisRaw && typeof axisRaw.columnLabel === 'string' && axisRaw.columnLabel.trim()
          ? axisRaw.columnLabel
          : '卷 / 篇章',
      rowLabel:
        axisRaw && typeof axisRaw.rowLabel === 'string' && axisRaw.rowLabel.trim()
          ? axisRaw.rowLabel
          : '线索 / 视角',
    },
    acts: dedupeById(raw.acts),
    tracks: dedupeById(raw.tracks),
    plotCards: normalizePlotCards(raw.plotCards),
    plotEdges: Array.isArray(raw.plotEdges) ? dedupeById(raw.plotEdges) : [],
    canvasFrames: Array.isArray(raw.canvasFrames) ? dedupeById(raw.canvasFrames) : [],
    chapters: Array.isArray(raw.chapters) ? normalizeChapters(raw.chapters) : [],
    foreshadowings: Array.isArray(raw.foreshadowings) ? dedupeById(raw.foreshadowings) : [],
    characters: Array.isArray(raw.characters) ? normalizeCharacters(raw.characters) : [],
    relations: Array.isArray(raw.relations) ? normalizeRelationList<CharacterRelation>(raw.relations) : [],
    factionRelations: Array.isArray(raw.factionRelations)
      ? normalizeRelationList<FactionRelation>(raw.factionRelations)
      : [],
    worldEntries: Array.isArray(raw.worldEntries) ? dedupeById(raw.worldEntries) : [],
  };
}
