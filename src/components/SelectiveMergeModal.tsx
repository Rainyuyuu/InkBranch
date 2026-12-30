import React, { useMemo, useState } from 'react';
import {
  Check,
  CopyPlus,
  FileText,
  GitFork,
  GitMerge,
  MinusCircle,
  PlusCircle,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  computeSemanticDiff,
  type ChapterManuscriptDiffMeta,
  type FieldChange,
} from '../lib/diffEngine';
import { formatBranchDisplayName } from '../lib/storyConstants';
import { useI18n } from '../store/SettingsContext';
import type { Chapter, NovelData } from '../types/novel';

type ChoiceAdded = 'take' | 'skip';
type ChoiceRemoved = 'keep' | 'delete';
type ChoiceModified = 'current' | 'incoming' | 'both';

interface SelectiveMergeModalProps {
  currentBranch: string;
  sourceBranch: string;
  currentData: NovelData;
  sourceData: NovelData;
  onClose: () => void;
  onConfirm: (mergedData: NovelData, commitMessage: string) => Promise<void>;
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export const SelectiveMergeModal: React.FC<SelectiveMergeModalProps> = ({
  currentBranch,
  sourceBranch,
  currentData,
  sourceData,
  onClose,
  onConfirm,
}) => {
  const { locale, tr } = useI18n();
  const curLabel = formatBranchDisplayName(currentBranch, locale);
  const srcLabel = formatBranchDisplayName(sourceBranch, locale);

  const diff = useMemo(
    () => computeSemanticDiff(currentData, sourceData, locale),
    [currentData, sourceData, locale]
  );

  // Key format: `${section}:${id}`
  const [addedChoice, setAddedChoice] = useState<Record<string, ChoiceAdded>>({});
  const [removedChoice, setRemovedChoice] = useState<Record<string, ChoiceRemoved>>({});
  const [modifiedChoice, setModifiedChoice] = useState<Record<string, ChoiceModified>>({});
  const [commitMsg, setCommitMsg] = useState(() =>
    tr(
      `挑拣合并：从「${srcLabel}」采纳选定剧情至「${curLabel}」`,
      `Selective merge: adopt selected changes from "${srcLabel}" into "${curLabel}"`
    )
  );
  const [submitting, setSubmitting] = useState(false);

  const getAdded = (key: string): ChoiceAdded => addedChoice[key] ?? 'take';
  const getRemoved = (key: string): ChoiceRemoved => removedChoice[key] ?? 'keep';
  const getModified = (key: string): ChoiceModified => modifiedChoice[key] ?? 'incoming';

  const selectAllIncoming = () => {
    const a: Record<string, ChoiceAdded> = {};
    const r: Record<string, ChoiceRemoved> = {};
    const m: Record<string, ChoiceModified> = {};
    const sections = [
      ['plot', diff.plotCards],
      ['chap', diff.chapters],
      ['char', diff.characters],
      ['rel', diff.relations],
      ['world', diff.worldEntries],
      ['fore', diff.foreshadowings],
    ] as const;
    for (const [sec, ed] of sections) {
      for (const item of ed.added) a[`${sec}:${item.id}`] = 'take';
      for (const item of ed.removed) r[`${sec}:${item.id}`] = 'delete';
      for (const item of ed.modified) m[`${sec}:${item.id}`] = 'incoming';
    }
    setAddedChoice(a);
    setRemovedChoice(r);
    setModifiedChoice(m);
  };

  const selectAllCurrent = () => {
    const a: Record<string, ChoiceAdded> = {};
    const r: Record<string, ChoiceRemoved> = {};
    const m: Record<string, ChoiceModified> = {};
    const sections = [
      ['plot', diff.plotCards],
      ['chap', diff.chapters],
      ['char', diff.characters],
      ['rel', diff.relations],
      ['world', diff.worldEntries],
      ['fore', diff.foreshadowings],
    ] as const;
    for (const [sec, ed] of sections) {
      for (const item of ed.added) a[`${sec}:${item.id}`] = 'skip';
      for (const item of ed.removed) r[`${sec}:${item.id}`] = 'keep';
      for (const item of ed.modified) m[`${sec}:${item.id}`] = 'current';
    }
    setAddedChoice(a);
    setRemovedChoice(r);
    setModifiedChoice(m);
  };

  const buildMergedNovel = (): NovelData => {
    const next = clone(currentData);

    // Ensure any referenced act/track from source exists if we bring in plot cards
    const actIds = new Set(next.acts.map((a) => a.id));
    for (const a of sourceData.acts) {
      if (!actIds.has(a.id)) next.acts.push(clone(a));
    }
    const trackIds = new Set(next.tracks.map((t) => t.id));
    for (const t of sourceData.tracks) {
      if (!trackIds.has(t.id)) next.tracks.push(clone(t));
    }

    // 1. PlotCards
    for (const item of diff.plotCards.added) {
      if (getAdded(`plot:${item.id}`) === 'take') {
        next.plotCards.push(clone(item));
      }
    }
    for (const item of diff.plotCards.removed) {
      if (getRemoved(`plot:${item.id}`) === 'delete') {
        next.plotCards = next.plotCards.filter((p) => p.id !== item.id);
      }
    }
    for (const item of diff.plotCards.modified) {
      const ch = getModified(`plot:${item.id}`);
      if (ch === 'incoming') {
        next.plotCards = next.plotCards.map((p) => (p.id === item.id ? clone(item.after) : p));
      } else if (ch === 'both') {
        const dup = clone(item.after);
        dup.id = `${dup.id}-from-${sourceBranch.replace(/[^a-zA-Z0-9]/g, '')}-${Date.now().toString(36)}`;
        dup.title = tr(
          `${dup.title}（来自 ${srcLabel}）`,
          `${dup.title} (from ${srcLabel})`
        );
        dup.position = { x: dup.position.x + 40, y: dup.position.y + 40 };
        next.plotCards.push(dup);
      }
    }

    // Also pull in edges whose both endpoints now exist
    const finalPlotIds = new Set(next.plotCards.map((p) => p.id));
    const curEdgeIds = new Set(next.plotEdges.map((e) => e.id));
    for (const e of sourceData.plotEdges) {
      if (!curEdgeIds.has(e.id) && finalPlotIds.has(e.sourceId) && finalPlotIds.has(e.targetId)) {
        next.plotEdges.push(clone(e));
      }
    }

    // 2. Chapters
    next.chapters = next.chapters ?? [];
    for (const item of diff.chapters.added) {
      if (getAdded(`chap:${item.id}`) === 'take') next.chapters.push(clone(item));
    }
    for (const item of diff.chapters.removed) {
      if (getRemoved(`chap:${item.id}`) === 'delete') {
        next.chapters = next.chapters.filter((c) => c.id !== item.id);
      }
    }
    for (const item of diff.chapters.modified) {
      if (getModified(`chap:${item.id}`) === 'incoming') {
        next.chapters = next.chapters.map((c) => (c.id === item.id ? clone(item.after) : c));
      }
    }

    // 3. Characters
    for (const item of diff.characters.added) {
      if (getAdded(`char:${item.id}`) === 'take') next.characters.push(clone(item));
    }
    for (const item of diff.characters.removed) {
      if (getRemoved(`char:${item.id}`) === 'delete') {
        next.characters = next.characters.filter((c) => c.id !== item.id);
      }
    }
    for (const item of diff.characters.modified) {
      if (getModified(`char:${item.id}`) === 'incoming') {
        next.characters = next.characters.map((c) => (c.id === item.id ? clone(item.after) : c));
      }
    }

    // 4. Relations
    for (const item of diff.relations.added) {
      if (getAdded(`rel:${item.id}`) === 'take') next.relations.push(clone(item));
    }
    for (const item of diff.relations.removed) {
      if (getRemoved(`rel:${item.id}`) === 'delete') {
        next.relations = next.relations.filter((r) => r.id !== item.id);
      }
    }
    for (const item of diff.relations.modified) {
      if (getModified(`rel:${item.id}`) === 'incoming') {
        next.relations = next.relations.map((r) => (r.id === item.id ? clone(item.after) : r));
      }
    }

    // 5. World entries
    for (const item of diff.worldEntries.added) {
      if (getAdded(`world:${item.id}`) === 'take') next.worldEntries.push(clone(item));
    }
    for (const item of diff.worldEntries.removed) {
      if (getRemoved(`world:${item.id}`) === 'delete') {
        next.worldEntries = next.worldEntries.filter((w) => w.id !== item.id);
      }
    }
    for (const item of diff.worldEntries.modified) {
      if (getModified(`world:${item.id}`) === 'incoming') {
        next.worldEntries = next.worldEntries.map((w) => (w.id === item.id ? clone(item.after) : w));
      }
    }

    // 6. Foreshadowings
    next.foreshadowings = next.foreshadowings ?? [];
    for (const item of diff.foreshadowings.added) {
      if (getAdded(`fore:${item.id}`) === 'take') next.foreshadowings.push(clone(item));
    }
    for (const item of diff.foreshadowings.removed) {
      if (getRemoved(`fore:${item.id}`) === 'delete') {
        next.foreshadowings = next.foreshadowings.filter((f) => f.id !== item.id);
      }
    }
    for (const item of diff.foreshadowings.modified) {
      if (getModified(`fore:${item.id}`) === 'incoming') {
        next.foreshadowings = next.foreshadowings.map((f) =>
          f.id === item.id ? clone(item.after) : f
        );
      }
    }

    return next;
  };

  const renderSection = <T extends { id: string }>(
    secKey: string,
    title: string,
    ed: {
      added: T[];
      removed: T[];
      modified: {
        id: string;
        before: T;
        after: T;
        changes: FieldChange[];
        chapterManuscriptMeta?: ChapterManuscriptDiffMeta;
      }[];
    },
    getLabel: (item: T) => string,
    allowBoth = false
  ) => {
    const count = ed.added.length + ed.removed.length + ed.modified.length;
    if (count === 0) return null;

    const getChapterPathHint = (item: T): string | null => {
      if (secKey !== 'chap') return null;
      const p = (item as unknown as Chapter).linkedNotePath?.trim();
      return p || null;
    };

    const isMonoField = (field: string) =>
      field === 'linkedNotePath' || field === 'manuscriptGitId';

    return (
      <div className="space-y-2.5">
        <h4 className="font-serif-editorial font-semibold text-sm flex items-center gap-2">
          <span>{title}</span>
          <span
            className="text-[10.5px] font-mono-code px-1.5 py-0.5 rounded-full"
            style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
          >
            {tr(`${count} 处差异`, `${count} changes`)}
          </span>
        </h4>

        {/* Added in source */}
        {ed.added.map((item) => {
          const k = `${secKey}:${item.id}`;
          const choice = getAdded(k);
          const pathHint = getChapterPathHint(item);
          return (
            <div
              key={`add-${item.id}`}
              className="p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs"
              style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
            >
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                <PlusCircle className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-sage)' }} />
                <span className="font-semibold truncate">{getLabel(item)}</span>
                <span
                  className="text-[10px] px-1.5 py-0.5 rounded"
                  style={{ background: 'var(--accent-sage-soft)', color: 'var(--accent-sage)' }}
                >
                  {tr(`${srcLabel} 新增`, `Added in ${srcLabel}`)}
                </span>
                {pathHint && (
                  <span
                    className="inline-flex items-center gap-1 text-[10px] font-mono-code px-1.5 py-0.5 rounded max-w-[260px] truncate"
                    style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                    title={pathHint}
                  >
                    <FileText className="w-3 h-3 shrink-0" />
                    <span className="truncate">{pathHint}</span>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setAddedChoice((p) => ({ ...p, [k]: 'take' }))}
                  className="px-2.5 py-1 rounded-lg font-medium cursor-pointer transition"
                  style={{
                    background: choice === 'take' ? 'var(--accent-sage)' : 'var(--bg-subtle)',
                    color: choice === 'take' ? '#fff' : 'var(--text-muted)',
                  }}
                >
                  {tr('引入当前线', 'Adopt')}
                </button>
                <button
                  onClick={() => setAddedChoice((p) => ({ ...p, [k]: 'skip' }))}
                  className="px-2.5 py-1 rounded-lg font-medium cursor-pointer transition"
                  style={{
                    background: choice === 'skip' ? 'var(--text-muted)' : 'var(--bg-subtle)',
                    color: choice === 'skip' ? '#fff' : 'var(--text-muted)',
                  }}
                >
                  {tr('跳过不引入', 'Skip')}
                </button>
              </div>
            </div>
          );
        })}

        {/* Modified between current and source */}
        {ed.modified.map((item) => {
          const k = `${secKey}:${item.id}`;
          const choice = getModified(k);
          const msMeta = item.chapterManuscriptMeta;
          return (
            <div
              key={`mod-${item.id}`}
              className="p-3.5 rounded-xl border space-y-2.5 text-xs"
              style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <RefreshCw className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
                  <span className="font-semibold">{getLabel(item.after)}</span>
                  <span
                    className="text-[10px] px-1.5 py-0.5 rounded"
                    style={{
                      background: 'var(--accent-indigo-soft)',
                      color: 'var(--accent-indigo)',
                    }}
                  >
                    {tr('双方有改动', 'Modified in both')}
                  </span>
                  {msMeta?.relation === 'diverged' && (
                    <span
                      className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded"
                      style={{
                        background: 'var(--accent-amber-soft)',
                        color: 'var(--accent-amber)',
                      }}
                    >
                      <GitFork className="w-3 h-3" />
                      {tr('独立稿分叉', 'Diverged manuscript')}
                    </span>
                  )}
                  {msMeta?.relation === 'shared' && (
                    <span
                      className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded"
                      style={{
                        background: 'var(--bg-subtle)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <FileText className="w-3 h-3" />
                      {tr('共用正文', 'Shared manuscript')}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setModifiedChoice((p) => ({ ...p, [k]: 'current' }))}
                    className="px-2.5 py-1 rounded-lg font-medium cursor-pointer transition"
                    style={{
                      background: choice === 'current' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
                      color: choice === 'current' ? '#fff' : 'var(--text-muted)',
                    }}
                  >
                    {tr(`保留 ${curLabel}`, `Keep ${curLabel}`)}
                  </button>
                  <button
                    onClick={() => setModifiedChoice((p) => ({ ...p, [k]: 'incoming' }))}
                    className="px-2.5 py-1 rounded-lg font-medium cursor-pointer transition"
                    style={{
                      background:
                        choice === 'incoming' ? 'var(--accent-vermilion)' : 'var(--bg-subtle)',
                      color: choice === 'incoming' ? '#fff' : 'var(--text-muted)',
                    }}
                  >
                    {tr(`采纳 ${srcLabel}`, `Use ${srcLabel}`)}
                  </button>
                  {allowBoth && (
                    <button
                      onClick={() => setModifiedChoice((p) => ({ ...p, [k]: 'both' }))}
                      className="px-2.5 py-1 rounded-lg font-medium cursor-pointer transition flex items-center gap-1"
                      style={{
                        background: choice === 'both' ? 'var(--accent-amber)' : 'var(--bg-subtle)',
                        color: choice === 'both' ? '#fff' : 'var(--text-muted)',
                      }}
                    >
                      <CopyPlus className="w-3 h-3" /> {tr('两者都留', 'Keep both')}
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                {item.changes.map((c, idx) => {
                  const mono = isMonoField(c.field);
                  return (
                    <div
                      key={`${c.field}-${idx}`}
                      className="grid grid-cols-1 md:grid-cols-2 gap-2 p-2 rounded-lg text-[11px]"
                      style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border-ink)',
                      }}
                    >
                      <div className="min-w-0">
                        <div
                          className="text-[10px] font-semibold mb-0.5"
                          style={{ color: 'var(--accent-indigo)' }}
                        >
                          {tr(
                            `当前（${curLabel}）· ${c.label}`,
                            `Current (${curLabel}) · ${c.label}`
                          )}
                        </div>
                        <div
                          className={
                            mono
                              ? 'font-mono-code text-[10.5px] break-all leading-relaxed'
                              : 'line-clamp-3 leading-relaxed'
                          }
                          style={{ color: 'var(--text-muted)' }}
                          title={c.before}
                        >
                          {c.before}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div
                          className="text-[10px] font-semibold mb-0.5"
                          style={{ color: 'var(--accent-vermilion)' }}
                        >
                          {tr(
                            `对方（${srcLabel}）· ${c.label}`,
                            `Incoming (${srcLabel}) · ${c.label}`
                          )}
                        </div>
                        <div
                          className={
                            mono
                              ? 'font-mono-code text-[10.5px] break-all leading-relaxed'
                              : 'line-clamp-3 leading-relaxed'
                          }
                          style={{ color: 'var(--text-ink)' }}
                          title={c.after}
                        >
                          {c.after}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        {/* Only in current (removed in source) */}
        {ed.removed.map((item) => {
          const k = `${secKey}:${item.id}`;
          const choice = getRemoved(k);
          const pathHint = getChapterPathHint(item);
          return (
            <div
              key={`rem-${item.id}`}
              className="p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs"
              style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
            >
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                <MinusCircle
                  className="w-4 h-4 shrink-0"
                  style={{ color: 'var(--accent-vermilion)' }}
                />
                <span className="font-semibold truncate">{getLabel(item)}</span>
                <span
                  className="text-[10px] px-1.5 py-0.5 rounded"
                  style={{
                    background: 'var(--accent-vermilion-soft)',
                    color: 'var(--accent-vermilion)',
                  }}
                >
                  {tr('仅当前线存在（对方已删）', 'Only in current (deleted in source)')}
                </span>
                {pathHint && (
                  <span
                    className="inline-flex items-center gap-1 text-[10px] font-mono-code px-1.5 py-0.5 rounded max-w-[260px] truncate"
                    style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                    title={pathHint}
                  >
                    <FileText className="w-3 h-3 shrink-0" />
                    <span className="truncate">{pathHint}</span>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setRemovedChoice((p) => ({ ...p, [k]: 'keep' }))}
                  className="px-2.5 py-1 rounded-lg font-medium cursor-pointer transition"
                  style={{
                    background: choice === 'keep' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
                    color: choice === 'keep' ? '#fff' : 'var(--text-muted)',
                  }}
                >
                  {tr('继续保留', 'Keep')}
                </button>
                <button
                  onClick={() => setRemovedChoice((p) => ({ ...p, [k]: 'delete' }))}
                  className="px-2.5 py-1 rounded-lg font-medium cursor-pointer transition"
                  style={{
                    background:
                      choice === 'delete' ? 'var(--accent-vermilion)' : 'var(--bg-subtle)',
                    color: choice === 'delete' ? '#fff' : 'var(--text-muted)',
                  }}
                >
                  {tr('跟随删除', 'Delete')}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="paper-elevated rounded-2xl w-full max-w-4xl max-h-[86vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div
          className="px-6 py-4 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-ink)' }}
        >
          <div>
            <h3 className="font-serif-editorial font-bold text-base flex items-center gap-2">
              <GitMerge className="w-4 h-4" style={{ color: 'var(--accent-sage)' }} />
              {tr(
                `可视化挑拣合并：${srcLabel} → ${curLabel}`,
                `Selective merge: ${srcLabel} → ${curLabel}`
              )}
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {tr(
                `像拼装乐高一样逐条挑选你要保留或采纳的场景、角色命运、设定与伏笔（共发现 ${diff.totalChanges} 处差异）`,
                `Cherry-pick scenes, characters, worldbuilding, and foreshadowing item by item (${diff.totalChanges} changes found)`
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={selectAllIncoming}
              className="px-2.5 py-1 rounded-lg text-xs cursor-pointer"
              style={{ background: 'var(--bg-subtle)' }}
            >
              {tr('全部采纳对方', 'Use all incoming')}
            </button>
            <button
              onClick={selectAllCurrent}
              className="px-2.5 py-1 rounded-lg text-xs cursor-pointer"
              style={{ background: 'var(--bg-subtle)' }}
            >
              {tr('全部保留当前', 'Keep all current')}
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
              title={tr('关闭', 'Close')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {diff.totalChanges === 0 ? (
            <div className="py-16 text-center text-xs" style={{ color: 'var(--text-faint)' }}>
              {tr('两条分支内容完全一致，无需合并。', 'Both branches are identical. Nothing to merge.')}
            </div>
          ) : (
            <>
              {renderSection('plot', tr('场景差异', 'Scene changes'), diff.plotCards, (p) => p.title, true)}
              {renderSection('chap', tr('章节差异', 'Chapter changes'), diff.chapters, (c) => c.title)}
              {renderSection(
                'char',
                tr('角色与命运结局差异', 'Character & fate changes'),
                diff.characters,
                (c) => c.name
              )}
              {renderSection(
                'rel',
                tr('人物关系差异', 'Character relation changes'),
                diff.relations,
                (r) => r.label || tr('人物关系', 'Relation')
              )}
              {renderSection(
                'world',
                tr('世界观设定差异', 'Worldbuilding changes'),
                diff.worldEntries,
                (w) => w.title
              )}
              {renderSection(
                'fore',
                tr('伏笔 / 坑位差异', 'Foreshadowing changes'),
                diff.foreshadowings,
                (f) => f.title
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div
          className="px-6 py-3.5 border-t flex flex-wrap items-center gap-3 justify-between shrink-0"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
        >
          <input
            value={commitMsg}
            onChange={(e) => setCommitMsg(e.target.value)}
            placeholder={tr('合并提交说明…', 'Merge commit message…')}
            className="flex-1 min-w-[240px] px-3 py-1.5 rounded-xl text-xs outline-none"
            style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
          />
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-xl text-xs cursor-pointer"
              style={{ background: 'var(--bg-subtle)' }}
            >
              {tr('取消', 'Cancel')}
            </button>
            <button
              disabled={diff.totalChanges === 0 || submitting}
              onClick={() => {
                void (async () => {
                  setSubmitting(true);
                  try {
                    const merged = buildMergedNovel();
                    await onConfirm(merged, commitMsg);
                    onClose();
                  } finally {
                    setSubmitting(false);
                  }
                })();
              }}
              className="px-4 py-1.5 rounded-xl text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              style={{ background: 'var(--accent-sage)' }}
            >
              <Check className="w-3.5 h-3.5" />
              {submitting
                ? tr('正在合并提交…', 'Applying merge…')
                : tr('应用挑拣结果并提交快照', 'Apply selection & commit')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
