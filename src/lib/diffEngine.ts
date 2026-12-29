import type {
  Chapter,
  ChapterSceneDirective,
  Character,
  CharacterRelation,
  ForeshadowingThread,
  NovelData,
  PlotCard,
  WorldEntry,
} from '../types/novel';
import type { Locale } from './i18n';
import { getForeshadowingStatusLabel, getPlotStatusLabel } from './storyConstants';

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

function diffFields<T extends object>(
  before: T,
  after: T,
  fields: { key: keyof T; label: string; format?: (v: unknown) => string }[],
  emptyLabel: string,
  listSeparator: string
): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const f of fields) {
    const bv: unknown = before[f.key];
    const av: unknown = after[f.key];
    const bs = f.format
      ? f.format(bv)
      : Array.isArray(bv)
        ? bv.join(listSeparator)
        : String(bv ?? '');
    const as = f.format
      ? f.format(av)
      : Array.isArray(av)
        ? av.join(listSeparator)
        : String(av ?? '');
    if (bs !== as) {
      changes.push({
        field: String(f.key),
        label: f.label,
        before: bs || emptyLabel,
        after: as || emptyLabel,
      });
    }
  }
  return changes;
}

export function computeSemanticDiff(
  base: NovelData,
  compare: NovelData,
  locale: Locale = 'zh'
): SemanticNovelDiff {
  const isEn = locale === 'en';
  const t = (zh: string, en: string) => (isEn ? en : zh);
  const emptyLabel = t('（空）', '(Empty)');
  const listSep = t('；', '; ');

  const baseActName = new Map(base.acts.map((a) => [a.id, a.name]));
  const compActName = new Map(compare.acts.map((a) => [a.id, a.name]));
  const baseTrackName = new Map(base.tracks.map((tr) => [tr.id, tr.name]));
  const compTrackName = new Map(compare.tracks.map((tr) => [tr.id, tr.name]));

  const colLabel =
    compare.axisLabels?.columnLabel || base.axisLabels?.columnLabel || t('横轴分组', 'Column');
  const rowLabel =
    compare.axisLabels?.rowLabel || base.axisLabels?.rowLabel || t('纵轴分组', 'Row');
  const plotDiff: EntityDiff<PlotCard> = { added: [], removed: [], modified: [] };
  const basePlotMap = new Map(base.plotCards.map((p) => [p.id, p]));
  const compPlotMap = new Map(compare.plotCards.map((p) => [p.id, p]));

  for (const p of compare.plotCards) {
    const bp = basePlotMap.get(p.id);
    if (!bp) {
      plotDiff.added.push(p);
    } else {
      const changes = diffFields(
        bp,
        p,
        [
          { key: 'title', label: t('场景标题', 'Scene title') },
          { key: 'variantLabel', label: t('平行版本标注', 'Parallel version label') },
          { key: 'timeLabel', label: t('时间/地点', 'Time / location') },
          { key: 'summary', label: t('场景概要', 'Summary') },
          {
            key: 'status',
            label: t('状态', 'Status'),
            format: (v) => getPlotStatusLabel(String(v), locale),
          },
          {
            key: 'actId',
            label: isEn ? colLabel : `所属${colLabel}`,
            format: (v) => compActName.get(String(v)) ?? baseActName.get(String(v)) ?? String(v),
          },
          {
            key: 'trackId',
            label: isEn ? rowLabel : `所属${rowLabel}`,
            format: (v) =>
              compTrackName.get(String(v)) ?? baseTrackName.get(String(v)) ?? String(v),
          },
          { key: 'beats', label: t('关键桥段', 'Key beats') },
          { key: 'notes', label: t('备注', 'Notes') },
        ],
        emptyLabel,
        listSep
      );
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
      const changes = diffFields(
        bc,
        c,
        [
          { key: 'name', label: t('姓名', 'Name') },
          { key: 'role', label: t('定位', 'Role') },
          { key: 'faction', label: t('阵营', 'Faction') },
          { key: 'fateInBranch', label: t('本线去向 / 结局', 'Branch fate / ending') },
          { key: 'summary', label: t('人物简介', 'Bio') },
          { key: 'notes', label: t('备注', 'Notes') },
        ],
        emptyLabel,
        listSep
      );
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
      const changes = diffFields(
        br,
        r,
        [
          { key: 'label', label: t('关系名称', 'Relation label') },
          { key: 'description', label: t('关系说明', 'Description') },
        ],
        emptyLabel,
        listSep
      );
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
      const changes = diffFields(
        bw,
        w,
        [
          { key: 'title', label: t('词条名称', 'Entry title') },
          { key: 'summary', label: t('核心摘要', 'Summary') },
          { key: 'details', label: t('详细设定', 'Details') },
        ],
        emptyLabel,
        listSep
      );
      if (changes.length > 0) {
        worldDiff.modified.push({ id: w.id, before: bw, after: w, changes });
      }
    }
  }
  for (const bw of base.worldEntries) {
    if (!compWorldMap.has(bw.id)) worldDiff.removed.push(bw);
  }

  // Chapters diff
  const formatDirectives = (
    raw: unknown,
    sceneLookup: Map<string, PlotCard>
  ): string => {
    if (!raw || typeof raw !== 'object') return '';
    const entries = Object.entries(raw as Record<string, ChapterSceneDirective>)
      .map(([sid, dir]) => {
        if (!dir) return null;
        const note = dir.note?.trim() ?? '';
        const trans = dir.transitionOut?.trim() ?? '';
        if (!note && !trans) return null;
        const title = sceneLookup.get(sid)?.title ?? compPlotMap.get(sid)?.title ?? basePlotMap.get(sid)?.title ?? sid;
        const parts: string[] = [];
        if (note) parts.push(isEn ? `Note "${note}"` : `备注「${note}」`);
        if (trans) parts.push(`${t('转场', 'Transition')}「${trans}」`);
        return { sid, text: `${title}：${parts.join(' / ')}` };
      })
      .filter((x): x is { sid: string; text: string } => Boolean(x))
      .sort((a, b) => a.sid.localeCompare(b.sid));
    return entries.map((e) => e.text).join(listSep);
  };

  const formatExcerptSummary = (raw: string | undefined, diffIdx: number): string => {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed) return emptyLabel;
    const count = trimmed.replace(/\s+/g, '').length;
    const compact = trimmed.replace(/\s+/g, ' ');
    const maxLen = 68;
    let snippet = compact;
    if (compact.length > maxLen) {
      const start = Math.max(0, Math.min(diffIdx - 18, compact.length - maxLen));
      snippet = `${start > 0 ? '…' : ''}${compact.slice(start, start + maxLen)}${
        start + maxLen < compact.length ? '…' : ''
      }`;
    }
    return isEn ? `${snippet} (${count} chars)` : `${snippet}（共 ${count} 字）`;
  };

  const chapDiff: EntityDiff<Chapter> = { added: [], removed: [], modified: [] };
  const baseChapMap = new Map((base.chapters ?? []).map((c) => [c.id, c]));
  const compChapMap = new Map((compare.chapters ?? []).map((c) => [c.id, c]));
  for (const ch of compare.chapters ?? []) {
    const bch = baseChapMap.get(ch.id);
    if (!bch) {
      chapDiff.added.push(ch);
    } else {
      const changes = diffFields(
        bch,
        ch,
        [
          { key: 'title', label: t('章节标题', 'Chapter title') },
          {
            key: 'status',
            label: t('状态', 'Status'),
            format: (v) => getPlotStatusLabel(String(v), locale),
          },
          {
            key: 'sceneIds',
            label: t('包含场景数', 'Scene count'),
            format: (v) => {
              const count = Array.isArray(v) ? v.length : 0;
              return isEn ? `${count} scene(s)` : `${count} 场`;
            },
          },
          { key: 'notes', label: t('备注', 'Notes') },
          { key: 'hook', label: t('补充备注', 'Additional notes') },
        ],
        emptyLabel,
        listSep
      );

      const beforeDirStr = formatDirectives(bch.sceneDirectives, basePlotMap);
      const afterDirStr = formatDirectives(ch.sceneDirectives, compPlotMap);
      if (beforeDirStr !== afterDirStr) {
        changes.push({
          field: 'sceneDirectives',
          label: t('场景备注与转场', 'Scene notes & transitions'),
          before: beforeDirStr || emptyLabel,
          after: afterDirStr || emptyLabel,
        });
      }

      const beforeDraft = String(bch.draft ?? '').trim();
      const afterDraft = String(ch.draft ?? '').trim();
      if (beforeDraft !== afterDraft) {
        let diffIdx = 0;
        const minLen = Math.min(beforeDraft.length, afterDraft.length);
        while (diffIdx < minLen && beforeDraft[diffIdx] === afterDraft[diffIdx]) {
          diffIdx += 1;
        }
        changes.push({
          field: 'draft',
          label: t('关键台词 / 片段摘录', 'Key lines / excerpts'),
          before: formatExcerptSummary(beforeDraft, diffIdx),
          after: formatExcerptSummary(afterDraft, diffIdx),
        });
      }

      if (changes.length > 0) {
        chapDiff.modified.push({ id: ch.id, before: bch, after: ch, changes });
      }
    }
  }
  for (const bch of base.chapters ?? []) {
    if (!compChapMap.has(bch.id)) chapDiff.removed.push(bch);
  }

  // Foreshadowings diff
  const foreDiff: EntityDiff<ForeshadowingThread> = { added: [], removed: [], modified: [] };
  const baseForeMap = new Map((base.foreshadowings ?? []).map((f) => [f.id, f]));
  const compForeMap = new Map((compare.foreshadowings ?? []).map((f) => [f.id, f]));
  for (const f of compare.foreshadowings ?? []) {
    const bf = baseForeMap.get(f.id);
    if (!bf) {
      foreDiff.added.push(f);
    } else {
      const changes = diffFields(
        bf,
        f,
        [
          { key: 'title', label: t('伏笔名称', 'Thread title') },
          {
            key: 'status',
            label: t('回收状态', 'Status'),
            format: (v) => getForeshadowingStatusLabel(String(v), locale),
          },
          { key: 'summary', label: t('伏笔说明', 'Summary') },
          { key: 'authorNote', label: t('备注', 'Notes') },
          {
            key: 'milestones',
            label: t('节点数', 'Milestones'),
            format: (v) => {
              const count = Array.isArray(v) ? v.length : 0;
              return isEn ? `${count} milestone(s)` : `${count} 个节点`;
            },
          },
        ],
        emptyLabel,
        listSep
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
