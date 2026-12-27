import type {
  Chapter,
  Character,
  CharacterRelation,
  ForeshadowingThread,
  NovelData,
  PlotCard,
  WorldEntry,
} from '../types/novel';

export interface FieldChange {
  field: string;
  label: string;
  before: string;
  after: string;
}

export interface EntityDiff<T> {
  added: T[];
  removed: T[];
  modified: {
    id: string;
    before: T;
    after: T;
    changes: FieldChange[];
  }[];
}

export interface SemanticNovelDiff {
  plotCards: EntityDiff<PlotCard>;
  chapters: EntityDiff<Chapter>;
  characters: EntityDiff<Character>;
  relations: EntityDiff<CharacterRelation>;
  worldEntries: EntityDiff<WorldEntry>;
  foreshadowings: EntityDiff<ForeshadowingThread>;
  totalChanges: number;
}

function diffFields<T extends Record<string, unknown>>(
  before: T,
  after: T,
  fields: { key: keyof T; label: string; format?: (v: unknown) => string }[]
): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const f of fields) {
    const bv = before[f.key];
    const av = after[f.key];
    const bs = f.format ? f.format(bv) : Array.isArray(bv) ? bv.join('；') : String(bv ?? '');
    const as = f.format ? f.format(av) : Array.isArray(av) ? av.join('；') : String(av ?? '');
    if (bs !== as) {
      changes.push({
        field: String(f.key),
        label: f.label,
        before: bs || '（空）',
        after: as || '（空）',
      });
    }
  }
  return changes;
}

const STATUS_CN: Record<string, string> = {
  idea: '待构思',
  draft: '细纲',
  locked: '已写完',
  cut: '弃稿',
};

export function computeSemanticDiff(base: NovelData, compare: NovelData): SemanticNovelDiff {
  const baseActName = new Map(base.acts.map((a) => [a.id, a.name]));
  const compActName = new Map(compare.acts.map((a) => [a.id, a.name]));
  const baseTrackName = new Map(base.tracks.map((t) => [t.id, t.name]));
  const compTrackName = new Map(compare.tracks.map((t) => [t.id, t.name]));

  const colLabel = compare.axisLabels?.columnLabel || base.axisLabels?.columnLabel || '横轴分组';
  const rowLabel = compare.axisLabels?.rowLabel || base.axisLabels?.rowLabel || '纵轴分组';
  const plotDiff: EntityDiff<PlotCard> = { added: [], removed: [], modified: [] };
  const basePlotMap = new Map(base.plotCards.map((p) => [p.id, p]));
  const compPlotMap = new Map(compare.plotCards.map((p) => [p.id, p]));

  for (const p of compare.plotCards) {
    const bp = basePlotMap.get(p.id);
    if (!bp) {
      plotDiff.added.push(p);
    } else {
      const changes = diffFields(bp as unknown as Record<string, unknown>, p as unknown as Record<string, unknown>, [
        { key: 'title', label: '场景标题' },
        { key: 'timeLabel', label: '时间/地点' },
        { key: 'summary', label: '场景概要' },
        { key: 'status', label: '状态', format: (v) => STATUS_CN[String(v)] ?? String(v) },
        {
          key: 'actId',
          label: `所属${colLabel}`,
          format: (v) => compActName.get(String(v)) ?? baseActName.get(String(v)) ?? String(v),
        },
        {
          key: 'trackId',
          label: `所属${rowLabel}`,
          format: (v) => compTrackName.get(String(v)) ?? baseTrackName.get(String(v)) ?? String(v),
        },
        { key: 'beats', label: '关键桥段' },
        { key: 'notes', label: '备注' },
      ]);
      if (changes.length > 0) {
        plotDiff.modified.push({ id: p.id, before: bp, after: p, changes });
      }
    }
  }
  for (const bp of base.plotCards) {
    if (!compPlotMap.has(bp.id)) plotDiff.removed.push(bp);
  }

  // Characters diff
  const charDiff: EntityDiff<Character> = { added: [], removed: [], modified: [] };
  const baseCharMap = new Map(base.characters.map((c) => [c.id, c]));
  const compCharMap = new Map(compare.characters.map((c) => [c.id, c]));

  for (const c of compare.characters) {
    const bc = baseCharMap.get(c.id);
    if (!bc) {
      charDiff.added.push(c);
    } else {
      const changes = diffFields(bc as unknown as Record<string, unknown>, c as unknown as Record<string, unknown>, [
        { key: 'name', label: '姓名' },
        { key: 'role', label: '定位' },
        { key: 'faction', label: '阵营' },
        { key: 'fateInBranch', label: '本线去向 / 结局' },
        { key: 'summary', label: '人物简介' },
        { key: 'notes', label: '备注' },
      ]);
      if (changes.length > 0) {
        charDiff.modified.push({ id: c.id, before: bc, after: c, changes });
      }
    }
  }
  for (const bc of base.characters) {
    if (!compCharMap.has(bc.id)) charDiff.removed.push(bc);
  }

  // Relations diff
  const relDiff: EntityDiff<CharacterRelation> = { added: [], removed: [], modified: [] };
  const baseRelMap = new Map(base.relations.map((r) => [r.id, r]));
  const compRelMap = new Map(compare.relations.map((r) => [r.id, r]));
  for (const r of compare.relations) {
    const br = baseRelMap.get(r.id);
    if (!br) {
      relDiff.added.push(r);
    } else {
      const changes = diffFields(br as unknown as Record<string, unknown>, r as unknown as Record<string, unknown>, [
        { key: 'label', label: '关系名称' },
        { key: 'description', label: '关系说明' },
      ]);
      if (changes.length > 0) {
        relDiff.modified.push({ id: r.id, before: br, after: r, changes });
      }
    }
  }
  for (const br of base.relations) {
    if (!compRelMap.has(br.id)) relDiff.removed.push(br);
  }

  // Worldbuilding diff
  const worldDiff: EntityDiff<WorldEntry> = { added: [], removed: [], modified: [] };
  const baseWorldMap = new Map(base.worldEntries.map((w) => [w.id, w]));
  const compWorldMap = new Map(compare.worldEntries.map((w) => [w.id, w]));
  for (const w of compare.worldEntries) {
    const bw = baseWorldMap.get(w.id);
    if (!bw) {
      worldDiff.added.push(w);
    } else {
      const changes = diffFields(bw as unknown as Record<string, unknown>, w as unknown as Record<string, unknown>, [
        { key: 'title', label: '词条名称' },
        { key: 'summary', label: '核心摘要' },
        { key: 'details', label: '详细设定' },
      ]);
      if (changes.length > 0) {
        worldDiff.modified.push({ id: w.id, before: bw, after: w, changes });
      }
    }
  }
  for (const bw of base.worldEntries) {
    if (!compWorldMap.has(bw.id)) worldDiff.removed.push(bw);
  }

  // Chapters diff
  const chapDiff: EntityDiff<Chapter> = { added: [], removed: [], modified: [] };
  const baseChapMap = new Map((base.chapters ?? []).map((c) => [c.id, c]));
  const compChapMap = new Map((compare.chapters ?? []).map((c) => [c.id, c]));
  for (const ch of compare.chapters ?? []) {
    const bch = baseChapMap.get(ch.id);
    if (!bch) {
      chapDiff.added.push(ch);
    } else {
      const changes = diffFields(
        bch as unknown as Record<string, unknown>,
        ch as unknown as Record<string, unknown>,
        [
          { key: 'title', label: '章节标题' },
          { key: 'status', label: '状态', format: (v) => STATUS_CN[String(v)] ?? String(v) },
          { key: 'sceneIds', label: '包含场景数', format: (v) => `${Array.isArray(v) ? v.length : 0} 场` },
          { key: 'notes', label: '备注' },
          { key: 'draft', label: '细纲/正文草稿', format: (v) => `${String(v ?? '').replace(/\s/g, '').length} 字` },
        ]
      );
      if (changes.length > 0) {
        chapDiff.modified.push({ id: ch.id, before: bch, after: ch, changes });
      }
    }
  }
  for (const bch of base.chapters ?? []) {
    if (!compChapMap.has(bch.id)) chapDiff.removed.push(bch);
  }

  // Foreshadowings diff
  const FORE_STATUS_CN: Record<string, string> = {
    open: '待回收',
    resolved: '已回收',
    dropped: '已废弃',
  };
  const foreDiff: EntityDiff<ForeshadowingThread> = { added: [], removed: [], modified: [] };
  const baseForeMap = new Map((base.foreshadowings ?? []).map((f) => [f.id, f]));
  const compForeMap = new Map((compare.foreshadowings ?? []).map((f) => [f.id, f]));
  for (const f of compare.foreshadowings ?? []) {
    const bf = baseForeMap.get(f.id);
    if (!bf) {
      foreDiff.added.push(f);
    } else {
      const changes = diffFields(
        bf as unknown as Record<string, unknown>,
        f as unknown as Record<string, unknown>,
        [
          { key: 'title', label: '伏笔名称' },
          { key: 'status', label: '回收状态', format: (v) => FORE_STATUS_CN[String(v)] ?? String(v) },
          { key: 'summary', label: '伏笔说明' },
          { key: 'authorNote', label: '备注' },
          {
            key: 'milestones',
            label: '节点数',
            format: (v) => `${Array.isArray(v) ? v.length : 0} 个节点`,
          },
        ]
      );
      if (changes.length > 0) {
        foreDiff.modified.push({ id: f.id, before: bf, after: f, changes });
      }
    }
  }
  for (const bf of base.foreshadowings ?? []) {
    if (!compForeMap.has(bf.id)) foreDiff.removed.push(bf);
  }

  const totalChanges =
    plotDiff.added.length +
    plotDiff.removed.length +
    plotDiff.modified.length +
    chapDiff.added.length +
    chapDiff.removed.length +
    chapDiff.modified.length +
    charDiff.added.length +
    charDiff.removed.length +
    charDiff.modified.length +
    relDiff.added.length +
    relDiff.removed.length +
    relDiff.modified.length +
    worldDiff.added.length +
    worldDiff.removed.length +
    worldDiff.modified.length +
    foreDiff.added.length +
    foreDiff.removed.length +
    foreDiff.modified.length;

  return {
    plotCards: plotDiff,
    chapters: chapDiff,
    characters: charDiff,
    relations: relDiff,
    worldEntries: worldDiff,
    foreshadowings: foreDiff,
    totalChanges,
  };
}
