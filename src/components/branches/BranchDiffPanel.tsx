import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Feather,
  Loader2,
  MinusCircle,
  PlusCircle,
} from 'lucide-react';
import type { SemanticNovelDiff } from '../../lib/diffEngine';
import { useI18n } from '../../store/SettingsContext';
import type { BranchEvaluation } from '../../types/novel';

interface BranchDiffPanelProps {
  diff: SemanticNovelDiff | null;
  baseRef: string;
  compareRef: string;
  evalBase: BranchEvaluation;
  evalCompare: BranchEvaluation;
  onOpenNotesTab: () => void;
}

export const BranchDiffPanel: React.FC<BranchDiffPanelProps> = ({
  diff,
  baseRef,
  compareRef,
  evalBase,
  evalCompare,
  onOpenNotesTab,
}) => {
  const { tr } = useI18n();

  if (!diff) {
    return (
      <div
        key="tab-diff-loading"
        className="paper-surface rounded-xl p-10 text-center flex flex-col items-center justify-center gap-2"
      >
        <Loader2 className="w-5 h-5 animate-spin" style={{ color: 'var(--accent-indigo)' }} />
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          {tr('正在加载分支对比数据…', 'Loading branch diff…')}
        </p>
      </div>
    );
  }

  const sceneChangesCount =
    diff.plotCards.added.length + diff.plotCards.removed.length + diff.plotCards.modified.length;
  const charRelChangesCount =
    diff.characters.modified.length +
    diff.characters.added.length +
    diff.characters.removed.length +
    diff.relations.modified.length +
    diff.relations.added.length +
    diff.relations.removed.length;
  const worldChangesCount =
    diff.worldEntries.added.length +
    diff.worldEntries.removed.length +
    diff.worldEntries.modified.length;
  const chapterChangesCount =
    diff.chapters.added.length + diff.chapters.removed.length + diff.chapters.modified.length;
  const foreshadowChangesCount =
    diff.foreshadowings.added.length +
    diff.foreshadowings.removed.length +
    diff.foreshadowings.modified.length;

  return (
    <div key="tab-diff" className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-5 min-w-0 paper-surface rounded-xl p-4 flex flex-col justify-between">
          <div>
            <div className="text-xs font-semibold flex items-center justify-between gap-2">
              <span>{tr('差异总览', 'Diff overview')}</span>
              <span className="font-mono-code" style={{ color: 'var(--accent-indigo)' }}>
                {tr(`共 ${diff.totalChanges} 处结构分歧`, `${diff.totalChanges} changes`)}
              </span>
            </div>
            <p className="text-[11.5px] mt-1" style={{ color: 'var(--text-muted)' }}>
              {tr('展示从 ', 'Showing all story, character, and worldbuilding differences from ')}
              <span className="font-mono-code font-semibold">{baseRef}</span>
              {tr(' 演变为 ', ' to ')}
              <span className="font-mono-code font-semibold">{compareRef}</span>
              {tr(' 的全部情节、人物与世界观差异', '')}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 mt-4">
            <div className="p-2.5 rounded-lg text-center" style={{ background: 'var(--bg-canvas)' }}>
              <div className="text-lg font-mono-code font-bold" style={{ color: 'var(--accent-indigo)' }}>
                {sceneChangesCount}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {tr('场景变动', 'Scenes')}
              </div>
            </div>
            <div className="p-2.5 rounded-lg text-center" style={{ background: 'var(--bg-canvas)' }}>
              <div className="text-lg font-mono-code font-bold" style={{ color: 'var(--accent-vermilion)' }}>
                {charRelChangesCount}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {tr('人物与关系变化', 'Cast & relations')}
              </div>
            </div>
            <div className="p-2.5 rounded-lg text-center" style={{ background: 'var(--bg-canvas)' }}>
              <div className="text-lg font-mono-code font-bold" style={{ color: 'var(--accent-sage)' }}>
                {worldChangesCount}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {tr('世界观设定分歧', 'Worldbuilding')}
              </div>
            </div>
          </div>
        </div>

        {/* Side-by-side Author's Notes quick preview */}
        <div className="xl:col-span-7 min-w-0 paper-surface rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold flex items-center gap-1.5">
              <Feather className="w-3.5 h-3.5" style={{ color: 'var(--accent-vermilion)' }} />
              {tr('双线备注速览', 'Branch notes preview')}
            </span>
            <button
              onClick={onOpenNotesTab}
              className="text-[11px] font-medium hover:underline cursor-pointer"
              style={{ color: 'var(--accent-indigo)' }}
            >
              {tr('展开编辑 →', 'Edit notes →')}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg space-y-1" style={{ background: 'var(--accent-indigo-soft)' }}>
              <div className="font-mono-code text-[11px] font-semibold" style={{ color: 'var(--accent-indigo)' }}>
                {baseRef}
              </div>
              <p className="line-clamp-4 leading-relaxed font-serif-editorial" style={{ color: 'var(--text-ink)' }}>
                {evalBase.authorNote ||
                  tr(
                    '暂无备注，可点击右上角记录你对这一版的想法…',
                    'No notes yet. Click Notes in the top right to record your thoughts…'
                  )}
              </p>
            </div>

            <div className="p-3 rounded-lg space-y-1" style={{ background: 'var(--accent-vermilion-soft)' }}>
              <div className="font-mono-code text-[11px] font-semibold" style={{ color: 'var(--accent-vermilion)' }}>
                {compareRef}
              </div>
              <p className="line-clamp-4 leading-relaxed font-serif-editorial" style={{ color: 'var(--text-ink)' }}>
                {evalCompare.authorNote ||
                  tr(
                    '暂无备注，可点击右上角记录你对这一版的想法…',
                    'No notes yet. Click Notes in the top right to record your thoughts…'
                  )}
              </p>
            </div>
          </div>
        </div>
      </div>

      {diff.totalChanges === 0 ? (
        <div className="paper-surface rounded-xl p-10 text-center">
          <CheckCircle2 className="w-8 h-8 mx-auto mb-2" style={{ color: 'var(--accent-sage)' }} />
          <p className="font-serif-editorial font-semibold">
            {tr('两条剧情线内容完全一致', 'Both story branches are identical')}
          </p>
          <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
            {tr(
              '请选择两个不同的分支进行对比，或在当前分支修改大纲后再回来查看差异',
              'Select two different branches to compare, or edit the current outline and check back.'
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* 1. Plot Cards Diff */}
          {sceneChangesCount > 0 && (
            <section className="paper-surface rounded-xl p-5 space-y-3">
              <h3 className="font-serif-editorial font-semibold text-sm flex items-center justify-between">
                <span>{tr('一、场景走向差异', '1. Scene differences')}</span>
                <span className="text-xs font-mono-code" style={{ color: 'var(--text-muted)' }}>
                  +{diff.plotCards.added.length} / -{diff.plotCards.removed.length} / ~
                  {diff.plotCards.modified.length}
                </span>
              </h3>

              {(diff.plotCards.removed.length > 0 || diff.plotCards.added.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                  <div className="space-y-3 min-w-0">
                    {diff.plotCards.removed.length > 0 ? (
                      diff.plotCards.removed.map((card) => (
                        <div
                          key={`rem-${card.id}`}
                          className="p-3.5 rounded-lg space-y-1"
                          style={{
                            background: 'var(--accent-indigo-soft)',
                            border: '1px solid var(--accent-indigo)',
                          }}
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span
                              className="inline-flex items-center gap-1 font-semibold"
                              style={{ color: 'var(--accent-indigo)' }}
                            >
                              <MinusCircle className="w-3.5 h-3.5" />
                              {tr(`仅存在于「${baseRef}」`, `Only in "${baseRef}"`)}
                            </span>
                            <span className="font-mono-code" style={{ color: 'var(--text-muted)' }}>
                              {card.timeLabel}
                            </span>
                          </div>
                          <div className="font-serif-editorial font-semibold text-sm">{card.title}</div>
                          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                            {card.summary}
                          </p>
                        </div>
                      ))
                    ) : (
                      <div
                        className="p-3.5 rounded-lg text-xs text-center border border-dashed"
                        style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                      >
                        {tr(`「${baseRef}」无独有场景`, `No exclusive scenes in "${baseRef}"`)}
                      </div>
                    )}
                  </div>

                  <div className="space-y-3 min-w-0">
                    {diff.plotCards.added.length > 0 ? (
                      diff.plotCards.added.map((card) => (
                        <div
                          key={`add-${card.id}`}
                          className="p-3.5 rounded-lg space-y-1"
                          style={{
                            background: 'var(--accent-vermilion-soft)',
                            border: '1px solid var(--accent-vermilion)',
                          }}
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span
                              className="inline-flex items-center gap-1 font-semibold"
                              style={{ color: 'var(--accent-vermilion)' }}
                            >
                              <PlusCircle className="w-3.5 h-3.5" />
                              {tr(`仅存在于「${compareRef}」`, `Only in "${compareRef}"`)}
                            </span>
                            <span className="font-mono-code" style={{ color: 'var(--text-muted)' }}>
                              {card.timeLabel}
                            </span>
                          </div>
                          <div className="font-serif-editorial font-semibold text-sm">{card.title}</div>
                          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                            {card.summary}
                          </p>
                        </div>
                      ))
                    ) : (
                      <div
                        className="p-3.5 rounded-lg text-xs text-center border border-dashed"
                        style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                      >
                        {tr(`「${compareRef}」无新增场景`, `No added scenes in "${compareRef}"`)}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {diff.plotCards.modified.map((mod) => (
                <div
                  key={`mod-${mod.id}`}
                  className="p-3.5 rounded-lg space-y-2"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                >
                  <div className="font-serif-editorial font-semibold text-sm">
                    {tr(`改动场景：${mod.after.title}`, `Modified scene: ${mod.after.title}`)}
                  </div>
                  <div className="space-y-1.5 text-xs">
                    {mod.changes.map((ch) => (
                      <div key={ch.field} className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <div className="p-2 rounded" style={{ background: 'var(--accent-indigo-soft)' }}>
                          <span
                            className="font-semibold text-[10.5px] block mb-0.5"
                            style={{ color: 'var(--accent-indigo)' }}
                          >
                            {tr(`${ch.label}（${baseRef}）`, `${ch.label} (${baseRef})`)}
                          </span>
                          {ch.before}
                        </div>
                        <div className="p-2 rounded" style={{ background: 'var(--accent-vermilion-soft)' }}>
                          <span
                            className="font-semibold text-[10.5px] block mb-0.5"
                            style={{ color: 'var(--accent-vermilion)' }}
                          >
                            {tr(`${ch.label}（${compareRef}）`, `${ch.label} (${compareRef})`)}
                          </span>
                          {ch.after}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* 2. Characters & Relations Diff */}
          {charRelChangesCount > 0 && (
            <section className="paper-surface rounded-xl p-5 space-y-3">
              <h3 className="font-serif-editorial font-semibold text-sm">
                {tr('二、角色命运结局与关系分歧', '2. Characters & relation differences')}
              </h3>
              <div className="space-y-3">
                {(diff.characters.added.length > 0 || diff.characters.removed.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                    <div className="space-y-3 min-w-0">
                      {diff.characters.removed.length > 0 ? (
                        diff.characters.removed.map((c) => (
                          <div
                            key={`char-rem-${c.id}`}
                            className="p-3.5 rounded-lg"
                            style={{
                              background: 'var(--accent-indigo-soft)',
                              border: '1px solid var(--accent-indigo)',
                            }}
                          >
                            <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-indigo)' }}>
                              {tr(`- 仅「${baseRef}」保留角色`, `- Only in "${baseRef}"`)}
                            </div>
                            <div className="font-serif-editorial font-semibold text-sm mt-1">{c.name}</div>
                            {c.summary && (
                              <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                                {c.summary}
                              </p>
                            )}
                          </div>
                        ))
                      ) : (
                        <div
                          className="p-3.5 rounded-lg text-xs text-center border border-dashed"
                          style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                        >
                          {tr(`「${baseRef}」无独有角色`, `No exclusive characters in "${baseRef}"`)}
                        </div>
                      )}
                    </div>
                    <div className="space-y-3 min-w-0">
                      {diff.characters.added.length > 0 ? (
                        diff.characters.added.map((c) => (
                          <div
                            key={`char-add-${c.id}`}
                            className="p-3.5 rounded-lg"
                            style={{
                              background: 'var(--accent-vermilion-soft)',
                              border: '1px solid var(--accent-vermilion)',
                            }}
                          >
                            <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-vermilion)' }}>
                              {tr(`+ 「${compareRef}」新增角色`, `+ Added in "${compareRef}"`)}
                            </div>
                            <div className="font-serif-editorial font-semibold text-sm mt-1">{c.name}</div>
                            {c.summary && (
                              <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                                {c.summary}
                              </p>
                            )}
                          </div>
                        ))
                      ) : (
                        <div
                          className="p-3.5 rounded-lg text-xs text-center border border-dashed"
                          style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                        >
                          {tr(`「${compareRef}」无新增角色`, `No added characters in "${compareRef}"`)}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {diff.characters.modified.map((mod) => (
                  <div
                    key={mod.id}
                    className="p-3.5 rounded-lg space-y-2"
                    style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-6 h-6 rounded-full flex items-center justify-center text-white text-xs font-bold"
                        style={{ background: mod.after.color }}
                      >
                        {mod.after.name.slice(0, 1)}
                      </span>
                      <span className="font-serif-editorial font-semibold text-sm">{mod.after.name}</span>
                    </div>
                    {mod.changes.map((ch) => (
                      <div key={ch.field} className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                        <div className="p-2.5 rounded-lg" style={{ background: 'var(--accent-indigo-soft)' }}>
                          <div
                            className="text-[10.5px] font-semibold mb-0.5"
                            style={{ color: 'var(--accent-indigo)' }}
                          >
                            {ch.label} · {baseRef}
                          </div>
                          <div className="leading-relaxed">{ch.before}</div>
                        </div>
                        <div className="p-2.5 rounded-lg" style={{ background: 'var(--accent-vermilion-soft)' }}>
                          <div
                            className="text-[10.5px] font-semibold mb-0.5"
                            style={{ color: 'var(--accent-vermilion)' }}
                          >
                            {ch.label} · {compareRef}
                          </div>
                          <div className="leading-relaxed">{ch.after}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                ))}

                {diff.relations.modified.map((rm) => (
                  <div
                    key={rm.id}
                    className="p-3 rounded-lg text-xs space-y-1.5"
                    style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                  >
                    <div className="font-semibold">{tr('人物关系变动', 'Relation change')}</div>
                    {rm.changes.map((ch) => (
                      <div key={ch.field} className="flex items-center gap-2 flex-wrap">
                        <span style={{ color: 'var(--text-muted)' }}>
                          {ch.label}
                          {tr('：', ': ')}
                        </span>
                        <span className="px-2 py-0.5 rounded" style={{ background: 'var(--accent-indigo-soft)' }}>
                          {ch.before}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5" />
                        <span className="px-2 py-0.5 rounded" style={{ background: 'var(--accent-vermilion-soft)' }}>
                          {ch.after}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 3. Worldbuilding Diff */}
          {worldChangesCount > 0 && (
            <section className="paper-surface rounded-xl p-5 space-y-3">
              <h3 className="font-serif-editorial font-semibold text-sm">
                {tr('三、世界观与设定变动', '3. Worldbuilding differences')}
              </h3>
              {(diff.worldEntries.added.length > 0 || diff.worldEntries.removed.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                  <div className="space-y-3 min-w-0">
                    {diff.worldEntries.removed.length > 0 ? (
                      diff.worldEntries.removed.map((w) => (
                        <div
                          key={`w-rem-${w.id}`}
                          className="p-3.5 rounded-lg"
                          style={{
                            background: 'var(--accent-indigo-soft)',
                            border: '1px solid var(--accent-indigo)',
                          }}
                        >
                          <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-indigo)' }}>
                            {tr(`- 仅「${baseRef}」保留设定`, `- Only in "${baseRef}"`)}
                          </div>
                          <div className="font-serif-editorial font-semibold text-sm mt-1">{w.title}</div>
                          <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                            {w.summary}
                          </p>
                        </div>
                      ))
                    ) : (
                      <div
                        className="p-3.5 rounded-lg text-xs text-center border border-dashed"
                        style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                      >
                        {tr(`「${baseRef}」无独有设定`, `No exclusive entries in "${baseRef}"`)}
                      </div>
                    )}
                  </div>
                  <div className="space-y-3 min-w-0">
                    {diff.worldEntries.added.length > 0 ? (
                      diff.worldEntries.added.map((w) => (
                        <div
                          key={`w-add-${w.id}`}
                          className="p-3.5 rounded-lg"
                          style={{
                            background: 'var(--accent-vermilion-soft)',
                            border: '1px solid var(--accent-vermilion)',
                          }}
                        >
                          <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-vermilion)' }}>
                            {tr(`+ 「${compareRef}」新增设定`, `+ Added in "${compareRef}"`)}
                          </div>
                          <div className="font-serif-editorial font-semibold text-sm mt-1">{w.title}</div>
                          <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                            {w.summary}
                          </p>
                        </div>
                      ))
                    ) : (
                      <div
                        className="p-3.5 rounded-lg text-xs text-center border border-dashed"
                        style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                      >
                        {tr(`「${compareRef}」无新增设定`, `No added entries in "${compareRef}"`)}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {diff.worldEntries.modified.map((mod) => (
                <div
                  key={`wmod-${mod.id}`}
                  className="p-3.5 rounded-lg space-y-2"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                >
                  <div className="font-serif-editorial font-semibold text-sm">{mod.after.title}</div>
                  <div className="space-y-1.5 text-xs">
                    {mod.changes.map((ch) => (
                      <div key={ch.field} className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <div className="p-2 rounded" style={{ background: 'var(--accent-indigo-soft)' }}>
                          <span
                            className="font-semibold text-[10.5px] block mb-0.5"
                            style={{ color: 'var(--accent-indigo)' }}
                          >
                            {tr(`${ch.label}（${baseRef}）`, `${ch.label} (${baseRef})`)}
                          </span>
                          {ch.before}
                        </div>
                        <div className="p-2 rounded" style={{ background: 'var(--accent-vermilion-soft)' }}>
                          <span
                            className="font-semibold text-[10.5px] block mb-0.5"
                            style={{ color: 'var(--accent-vermilion)' }}
                          >
                            {tr(`${ch.label}（${compareRef}）`, `${ch.label} (${compareRef})`)}
                          </span>
                          {ch.after}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* 4. Chapters Diff */}
          {chapterChangesCount > 0 && (
            <section className="paper-surface rounded-xl p-5 space-y-3">
              <h3 className="font-serif-editorial font-semibold text-sm flex items-center justify-between">
                <span>{tr('四、章节编排变动', '4. Chapter differences')}</span>
                <span className="text-xs font-mono-code" style={{ color: 'var(--text-muted)' }}>
                  +{diff.chapters.added.length} / -{diff.chapters.removed.length} / ~
                  {diff.chapters.modified.length}
                </span>
              </h3>
              {(diff.chapters.removed.length > 0 || diff.chapters.added.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                  <div className="space-y-3 min-w-0">
                    {diff.chapters.removed.length > 0 ? (
                      diff.chapters.removed.map((ch) => (
                        <div
                          key={`ch-rem-${ch.id}`}
                          className="p-3.5 rounded-lg"
                          style={{
                            background: 'var(--accent-indigo-soft)',
                            border: '1px solid var(--accent-indigo)',
                          }}
                        >
                          <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-indigo)' }}>
                            {tr(`- 仅「${baseRef}」保留章节`, `- Only in "${baseRef}"`)}
                          </div>
                          <div className="font-serif-editorial font-semibold text-sm mt-1">{ch.title}</div>
                        </div>
                      ))
                    ) : (
                      <div
                        className="p-3.5 rounded-lg text-xs text-center border border-dashed"
                        style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                      >
                        {tr(`「${baseRef}」无独有章节`, `No exclusive chapters in "${baseRef}"`)}
                      </div>
                    )}
                  </div>
                  <div className="space-y-3 min-w-0">
                    {diff.chapters.added.length > 0 ? (
                      diff.chapters.added.map((ch) => (
                        <div
                          key={`ch-add-${ch.id}`}
                          className="p-3.5 rounded-lg"
                          style={{
                            background: 'var(--accent-vermilion-soft)',
                            border: '1px solid var(--accent-vermilion)',
                          }}
                        >
                          <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-vermilion)' }}>
                            {tr(`+ 「${compareRef}」新增章节`, `+ Added in "${compareRef}"`)}
                          </div>
                          <div className="font-serif-editorial font-semibold text-sm mt-1">{ch.title}</div>
                        </div>
                      ))
                    ) : (
                      <div
                        className="p-3.5 rounded-lg text-xs text-center border border-dashed"
                        style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                      >
                        {tr(`「${compareRef}」无新增章节`, `No added chapters in "${compareRef}"`)}
                      </div>
                    )}
                  </div>
                </div>
              )}
              {diff.chapters.modified.map((mod) => (
                <div
                  key={`ch-mod-${mod.id}`}
                  className="p-3.5 rounded-lg space-y-2"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                >
                  <div className="font-serif-editorial font-semibold text-sm">{mod.after.title}</div>
                  <div className="space-y-1.5 text-xs">
                    {mod.changes.map((c) => (
                      <div key={c.field} className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <div className="p-2 rounded" style={{ background: 'var(--accent-indigo-soft)' }}>
                          <span
                            className="font-semibold text-[10.5px] block mb-0.5"
                            style={{ color: 'var(--accent-indigo)' }}
                          >
                            {tr(`${c.label}（${baseRef}）`, `${c.label} (${baseRef})`)}
                          </span>
                          {c.before}
                        </div>
                        <div className="p-2 rounded" style={{ background: 'var(--accent-vermilion-soft)' }}>
                          <span
                            className="font-semibold text-[10.5px] block mb-0.5"
                            style={{ color: 'var(--accent-vermilion)' }}
                          >
                            {tr(`${c.label}（${compareRef}）`, `${c.label} (${compareRef})`)}
                          </span>
                          {c.after}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* 5. Foreshadowings Diff */}
          {foreshadowChangesCount > 0 && (
            <section className="paper-surface rounded-xl p-5 space-y-3">
              <h3 className="font-serif-editorial font-semibold text-sm flex items-center justify-between">
                <span>{tr('五、伏笔 / 坑位变动', '5. Foreshadowing differences')}</span>
                <span className="text-xs font-mono-code" style={{ color: 'var(--text-muted)' }}>
                  +{diff.foreshadowings.added.length} / -{diff.foreshadowings.removed.length} / ~
                  {diff.foreshadowings.modified.length}
                </span>
              </h3>
              {(diff.foreshadowings.removed.length > 0 || diff.foreshadowings.added.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                  <div className="space-y-3 min-w-0">
                    {diff.foreshadowings.removed.length > 0 ? (
                      diff.foreshadowings.removed.map((f) => (
                        <div
                          key={`f-rem-${f.id}`}
                          className="p-3.5 rounded-lg"
                          style={{
                            background: 'var(--accent-indigo-soft)',
                            border: '1px solid var(--accent-indigo)',
                          }}
                        >
                          <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-indigo)' }}>
                            {tr(`- 仅「${baseRef}」保留伏笔`, `- Only in "${baseRef}"`)}
                          </div>
                          <div className="font-serif-editorial font-semibold text-sm mt-1">{f.title}</div>
                        </div>
                      ))
                    ) : (
                      <div
                        className="p-3.5 rounded-lg text-xs text-center border border-dashed"
                        style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                      >
                        {tr(`「${baseRef}」无独有伏笔`, `No exclusive threads in "${baseRef}"`)}
                      </div>
                    )}
                  </div>
                  <div className="space-y-3 min-w-0">
                    {diff.foreshadowings.added.length > 0 ? (
                      diff.foreshadowings.added.map((f) => (
                        <div
                          key={`f-add-${f.id}`}
                          className="p-3.5 rounded-lg"
                          style={{
                            background: 'var(--accent-vermilion-soft)',
                            border: '1px solid var(--accent-vermilion)',
                          }}
                        >
                          <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-vermilion)' }}>
                            {tr(`+ 「${compareRef}」新增伏笔`, `+ Added in "${compareRef}"`)}
                          </div>
                          <div className="font-serif-editorial font-semibold text-sm mt-1">{f.title}</div>
                        </div>
                      ))
                    ) : (
                      <div
                        className="p-3.5 rounded-lg text-xs text-center border border-dashed"
                        style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                      >
                        {tr(`「${compareRef}」无新增伏笔`, `No added threads in "${compareRef}"`)}
                      </div>
                    )}
                  </div>
                </div>
              )}
              {diff.foreshadowings.modified.map((mod) => (
                <div
                  key={`f-mod-${mod.id}`}
                  className="p-3.5 rounded-lg space-y-2"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                >
                  <div className="font-serif-editorial font-semibold text-sm">{mod.after.title}</div>
                  <div className="space-y-1.5 text-xs">
                    {mod.changes.map((c) => (
                      <div key={c.field} className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <div className="p-2 rounded" style={{ background: 'var(--accent-indigo-soft)' }}>
                          <span
                            className="font-semibold text-[10.5px] block mb-0.5"
                            style={{ color: 'var(--accent-indigo)' }}
                          >
                            {tr(`${c.label}（${baseRef}）`, `${c.label} (${baseRef})`)}
                          </span>
                          {c.before}
                        </div>
                        <div className="p-2 rounded" style={{ background: 'var(--accent-vermilion-soft)' }}>
                          <span
                            className="font-semibold text-[10.5px] block mb-0.5"
                            style={{ color: 'var(--accent-vermilion)' }}
                          >
                            {tr(`${c.label}（${compareRef}）`, `${c.label} (${compareRef})`)}
                          </span>
                          {c.after}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          )}
        </div>
      )}
    </div>
  );
};
