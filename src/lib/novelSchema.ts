import type {
  Chapter,
  ChapterSceneDirective,
  NovelData,
  PlotCard,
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

function normalizePlotCards(list: unknown[]): PlotCard[] {
  const deduped = dedupeById<PlotCard>(list);
  return deduped.map((raw) => {
    const rec = raw as unknown as Record<string, unknown>;
    const normalized: PlotCard = { ...raw };

    if (rec.isOffscreen === true) {
      normalized.isOffscreen = true;
    } else {
      delete normalized.isOffscreen;
    }

    return normalized;
  });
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
    characters: Array.isArray(raw.characters) ? dedupeById(raw.characters) : [],
    relations: Array.isArray(raw.relations) ? dedupeById(raw.relations) : [],
    factionRelations: Array.isArray(raw.factionRelations)
      ? dedupeById(raw.factionRelations)
      : [],
    worldEntries: Array.isArray(raw.worldEntries) ? dedupeById(raw.worldEntries) : [],
  };
}
