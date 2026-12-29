import React, { useState } from 'react';
import { Activity, BookOpen, Download, Flag, PenTool } from 'lucide-react';
import {
  countManuscriptWords,
  getCharacterStateUpToScene,
} from '../../lib/storyAnalytics';
import {
  FORESHADOWING_KIND_MAP,
  getForeshadowingKindLabel,
} from '../../lib/storyConstants';
import { useI18n } from '../../store/SettingsContext';
import type {
  Chapter,
  Character,
  InspectorTarget,
  NovelData,
  PlotCard,
  WorldEntry,
} from '../../types/novel';
import { MentionRichText, MentionTextarea } from '../MentionField';

interface ChapterDetailEditorProps {
  data: NovelData;
  chapters: Chapter[];
  targetChapter: Chapter | null;
  sceneMap: Map<string, PlotCard>;
  charMap: Map<string, Character>;
  worldMap: Map<string, WorldEntry>;
  onSelectChapter: (chapterId: string) => void;
  onAddChapter: (title?: string) => void;
  onUpdateChapter: (chapterId: string, patch: Partial<Chapter>) => void;
  onSetInspector: (target: InspectorTarget) => void;
  onExportChapterDraft: (chap: Chapter) => Promise<void>;
}

export const ChapterDetailEditor: React.FC<ChapterDetailEditorProps> = ({
  data,
  chapters,
  targetChapter,
  sceneMap,
  charMap,
  worldMap,
  onSelectChapter,
  onAddChapter,
  onUpdateChapter,
  onSetInspector,
  onExportChapterDraft,
}) => {
  const { locale, tr } = useI18n();
  const [refTab, setRefTab] = useState<'scenes' | 'chars' | 'world'>('scenes');
  const [mobilePane, setMobilePane] = useState<'draft' | 'ref'>('draft');

  if (!targetChapter) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center p-8">
        <PenTool className="w-9 h-9 opacity-30" />
        <p className="font-serif-editorial text-sm">
          {tr('请先新建一个章节再进入分屏写作', 'Create a chapter first to start split-screen drafting')}
        </p>
        <button
          onClick={() => onAddChapter(tr('第一章', 'Chapter 1'))}
          className="px-4 py-2 rounded-xl text-xs text-white font-medium cursor-pointer"
          style={{ background: 'var(--accent-indigo)' }}
        >
          {tr('+ 新建第一章', '+ New chapter 1')}
        </button>
      </div>
    );
  }

  const chapScenes = targetChapter.sceneIds
    .map((sid) => sceneMap.get(sid))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));
  const lastSceneId = chapScenes[chapScenes.length - 1]?.id;

  const chapCharIds = Array.from(new Set(chapScenes.flatMap((s) => s.characterIds)));
  const chapWorldIds = Array.from(new Set(chapScenes.flatMap((s) => s.worldIds)));
  const chapForeshadowings = (data.foreshadowings ?? []).flatMap((t) =>
    t.milestones
      .filter((m) => targetChapter.sceneIds.includes(m.sceneId))
      .map((m) => ({ thread: t, milestone: m }))
  );

  const wordCount = countManuscriptWords(targetChapter.draft || '');
  const targetWords = targetChapter.targetWords || 3000;
  const pct = Math.min(100, Math.round((wordCount / Math.max(1, targetWords)) * 100));

  return (
    <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
      {/* Narrow/mobile switcher between draft and outline reference */}
      <div
        className="md:hidden px-4 py-2 border-b flex gap-1.5 shrink-0"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <button
          type="button"
          onClick={() => setMobilePane('draft')}
          className="flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
          style={{
            background: mobilePane === 'draft' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
            color: mobilePane === 'draft' ? '#fff' : 'var(--text-muted)',
          }}
        >
          {tr('细纲与草稿', 'Outline & draft')}
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('ref')}
          className="flex-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
          style={{
            background: mobilePane === 'ref' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
            color: mobilePane === 'ref' ? '#fff' : 'var(--text-muted)',
          }}
        >
          {tr(`参考栏 (${chapScenes.length})`, `Reference (${chapScenes.length})`)}
        </button>
      </div>

      {/* Left Reference Pane: Chapter Selector + Scene Outlines + Characters/World */}
      <aside
        className={`${
          mobilePane === 'ref' ? 'flex' : 'hidden md:flex'
        } w-full md:w-[320px] xl:w-[380px] shrink-0 md:border-r flex-col overflow-hidden flex-1 md:flex-none`}
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        {/* Chapter dropdown picker */}
        <div className="p-3 border-b space-y-2" style={{ borderColor: 'var(--border-ink)' }}>
          <select
            value={targetChapter.id}
            onChange={(e) => onSelectChapter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl text-xs font-serif-editorial font-semibold outline-none cursor-pointer"
            style={{
              background: 'var(--bg-canvas)',
              border: '1px solid var(--border-ink)',
              color: 'var(--text-ink)',
            }}
          >
            {chapters.map((ch) => {
              const count = countManuscriptWords(ch.draft || '');
              return (
                <option key={ch.id} value={ch.id}>
                  {tr(`${ch.title}（${count} 字）`, `${ch.title} (${count} chars)`)}
                </option>
              );
            })}
          </select>

          <div
            className="flex rounded-lg p-0.5 text-[11px]"
            style={{ background: 'var(--bg-subtle)' }}
          >
            <button
              onClick={() => setRefTab('scenes')}
              className="flex-1 py-1 rounded-md font-medium cursor-pointer transition"
              style={{
                background: refTab === 'scenes' ? 'var(--bg-elevated)' : 'transparent',
                color: refTab === 'scenes' ? 'var(--accent-indigo)' : 'var(--text-muted)',
              }}
            >
              {tr(`本章场景 (${chapScenes.length})`, `Scenes (${chapScenes.length})`)}
            </button>
            <button
              onClick={() => setRefTab('chars')}
              className="flex-1 py-1 rounded-md font-medium cursor-pointer transition"
              style={{
                background: refTab === 'chars' ? 'var(--bg-elevated)' : 'transparent',
                color: refTab === 'chars' ? 'var(--accent-indigo)' : 'var(--text-muted)',
              }}
            >
              {tr(`人物状态 (${chapCharIds.length})`, `Cast (${chapCharIds.length})`)}
            </button>
            <button
              onClick={() => setRefTab('world')}
              className="flex-1 py-1 rounded-md font-medium cursor-pointer transition"
              style={{
                background: refTab === 'world' ? 'var(--bg-elevated)' : 'transparent',
                color: refTab === 'world' ? 'var(--accent-indigo)' : 'var(--text-muted)',
              }}
            >
              {tr(
                `设定/伏笔 (${chapWorldIds.length + chapForeshadowings.length})`,
                `Lore / clues (${chapWorldIds.length + chapForeshadowings.length})`
              )}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
          {refTab === 'scenes' && (
            <>
              {chapScenes.length === 0 ? (
                <p className="text-center py-8" style={{ color: 'var(--text-faint)' }}>
                  {tr(
                    '本章尚未编入场景，可切回「编排模式」拖入场景卡。',
                    'No scenes assigned to this chapter yet. Switch to Compose mode to drag scenes in.'
                  )}
                </p>
              ) : (
                chapScenes.map((sc, idx) => (
                  <div
                    key={sc.id}
                    onClick={() => onSetInspector({ kind: 'plot', id: sc.id })}
                    className="p-3 rounded-xl border space-y-1.5 cursor-pointer hover:border-[var(--accent-indigo)] transition"
                    style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-serif-editorial font-semibold text-xs">
                        {idx + 1}. {sc.title}
                      </span>
                      {sc.timeLabel && (
                        <span className="text-[10px]" style={{ color: 'var(--text-faint)' }}>
                          {sc.timeLabel}
                        </span>
                      )}
                    </div>
                    {sc.summary && (
                      <div
                        className="text-[11.5px] leading-relaxed"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <MentionRichText text={sc.summary} />
                      </div>
                    )}
                    {sc.beats.length > 0 && (
                      <ul
                        className="space-y-1 pt-1 border-t"
                        style={{ borderColor: 'var(--border-ink)' }}
                      >
                        {sc.beats.map((b, bi) => (
                          <li key={bi} className="text-[11px] flex gap-1.5">
                            <span style={{ color: 'var(--accent-indigo)' }}>•</span>
                            <MentionRichText text={b} />
                          </li>
                        ))}
                      </ul>
                    )}
                    {sc.notes && (
                      <div
                        className="text-[10.5px] p-2 rounded-lg mt-1"
                        style={{ background: 'var(--bg-surface)', color: 'var(--text-muted)' }}
                      >
                        {tr(`备注：${sc.notes}`, `Notes: ${sc.notes}`)}
                      </div>
                    )}
                  </div>
                ))
              )}
            </>
          )}

          {refTab === 'chars' && (
            <>
              {chapCharIds.length === 0 ? (
                <p className="text-center py-8" style={{ color: 'var(--text-faint)' }}>
                  {tr('本章场景暂无标记出场人物。', 'No characters tagged in this chapter yet.')}
                </p>
              ) : (
                chapCharIds.map((cid) => {
                  const ch = charMap.get(cid);
                  if (!ch) return null;
                  const statesUpTo = lastSceneId
                    ? getCharacterStateUpToScene(cid, lastSceneId, data)
                    : [];
                  return (
                    <div
                      key={cid}
                      onClick={() => onSetInspector({ kind: 'character', id: cid })}
                      className="p-3 rounded-xl border space-y-2 cursor-pointer hover:border-[var(--accent-indigo)] transition"
                      style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ background: ch.color }}
                        />
                        <span className="font-semibold">{ch.name}</span>
                        <span className="text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
                          {ch.alias || ch.role}
                        </span>
                      </div>
                      {ch.summary && (
                        <p className="text-[11px] line-clamp-2" style={{ color: 'var(--text-muted)' }}>
                          {ch.summary}
                        </p>
                      )}
                      {statesUpTo.length > 0 && (
                        <div
                          className="pt-1.5 border-t space-y-1"
                          style={{ borderColor: 'var(--border-ink)' }}
                        >
                          <div
                            className="text-[10px] font-semibold flex items-center gap-1"
                            style={{ color: 'var(--accent-indigo)' }}
                          >
                            <Activity className="w-3 h-3" />{' '}
                            {tr('截至本章的累积状态', 'Cumulative state up to this chapter')}
                          </div>
                          {statesUpTo.slice(-4).map((st) => (
                            <div key={st.change.id} className="text-[11px]">
                              <span
                                className="px-1 py-0.2 rounded text-[9.5px] mr-1"
                                style={{
                                  background: 'var(--accent-indigo-soft)',
                                  color: 'var(--accent-indigo)',
                                }}
                              >
                                {st.change.category}
                              </span>
                              <span>{st.change.detail}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </>
          )}

          {refTab === 'world' && (
            <div className="space-y-3">
              {chapForeshadowings.length > 0 && (
                <div className="space-y-2">
                  <div
                    className="text-[11px] font-semibold flex items-center gap-1"
                    style={{ color: 'var(--accent-vermilion)' }}
                  >
                    <Flag className="w-3.5 h-3.5" />{' '}
                    {tr('本章伏笔提醒', 'Foreshadowing reminders')}
                  </div>
                  {chapForeshadowings.map(({ thread, milestone }) => {
                    const kindMeta = FORESHADOWING_KIND_MAP[milestone.kind];
                    return (
                      <div
                        key={milestone.id}
                        className="p-2.5 rounded-xl border space-y-1"
                        style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-white"
                            style={{ background: kindMeta?.color }}
                          >
                            {getForeshadowingKindLabel(milestone.kind, locale)}
                          </span>
                          <span className="font-semibold">{thread.title}</span>
                        </div>
                        {milestone.note && (
                          <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            {milestone.note}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {chapWorldIds.length > 0 && (
                <div className="space-y-2">
                  <div
                    className="text-[11px] font-semibold flex items-center gap-1"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    <BookOpen className="w-3.5 h-3.5" />{' '}
                    {tr('本章关联设定', 'Linked worldbuilding')}
                  </div>
                  {chapWorldIds.map((wid) => {
                    const w = worldMap.get(wid);
                    if (!w) return null;
                    return (
                      <div
                        key={wid}
                        onClick={() => onSetInspector({ kind: 'world', id: wid })}
                        className="p-2.5 rounded-xl border cursor-pointer hover:border-[var(--accent-indigo)] transition space-y-1"
                        style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
                      >
                        <div className="font-semibold">{w.title}</div>
                        <p className="text-[11px] line-clamp-3" style={{ color: 'var(--text-muted)' }}>
                          {w.summary || w.details}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}

              {chapForeshadowings.length === 0 && chapWorldIds.length === 0 && (
                <p className="text-center py-8" style={{ color: 'var(--text-faint)' }}>
                  {tr('本章暂未关联设定或伏笔。', 'No linked worldbuilding or foreshadowing yet.')}
                </p>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Right Distraction-Free Drafting / Detailed Outline Pane */}
      <section
        className={`${
          mobilePane === 'draft' ? 'flex' : 'hidden md:flex'
        } flex-1 flex-col overflow-hidden min-w-0`}
        style={{ background: 'var(--bg-canvas)' }}
      >
        <div
          className="px-8 py-3 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
        >
          <input
            value={targetChapter.title}
            onChange={(e) => onUpdateChapter(targetChapter.id, { title: e.target.value })}
            className="font-serif-editorial font-bold text-lg bg-transparent outline-none flex-1 min-w-[200px]"
          />
          <div className="flex items-center gap-3 text-xs">
            <div className="flex items-center gap-2">
              <span
                className="font-mono-code font-semibold"
                style={{ color: 'var(--accent-indigo)' }}
              >
                {tr(`${wordCount.toLocaleString()} 字`, `${wordCount.toLocaleString()} chars`)}
              </span>
              <span style={{ color: 'var(--text-faint)' }}>/</span>
              <input
                type="number"
                min={200}
                step={500}
                value={targetWords}
                onChange={(e) =>
                  onUpdateChapter(targetChapter.id, {
                    targetWords: Math.max(200, Number(e.target.value) || 3000),
                  })
                }
                className="w-16 px-1.5 py-0.5 rounded text-xs font-mono-code text-center outline-none"
                style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                title={tr('本章目标字数', 'Chapter target length')}
              />
              <div
                className="w-20 h-2 rounded-full overflow-hidden"
                style={{ background: 'var(--bg-subtle)' }}
              >
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${pct}%`,
                    background: pct >= 100 ? 'var(--accent-sage)' : 'var(--accent-indigo)',
                  }}
                />
              </div>
            </div>

            <button
              onClick={() => {
                void onExportChapterDraft(targetChapter);
              }}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)]"
              style={{ border: '1px solid var(--border-ink)' }}
              title={tr('导出本章细纲 / 正文草稿', 'Export chapter outline / draft')}
            >
              <Download className="w-3.5 h-3.5" /> {tr('导出本章', 'Export chapter')}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-5 sm:py-6">
          <div className="max-w-3xl mx-auto space-y-3.5">
            <div
              className="px-3.5 py-2 rounded-xl text-[11.5px] leading-relaxed"
              style={{
                background: 'var(--bg-surface)',
                border: '1px dashed var(--border-strong)',
                color: 'var(--text-muted)',
              }}
            >
              {tr(
                '这里适合展开本章细纲、关键台词与试写片段；若要在 Obsidian 中撰写完整长篇正文，推荐回到「章节编排」点「分屏写正文」联动独立 Markdown 稿件。',
                'Great for chapter beats, key lines, and quick excerpts. For full prose in Obsidian, use "Write in split pane" in Chapters to link a dedicated Markdown note.'
              )}
            </div>
            <input
              value={targetChapter.notes}
              onChange={(e) => onUpdateChapter(targetChapter.id, { notes: e.target.value })}
              placeholder={tr(
                '备注（章末卡点、爽点或情绪目标…）',
                'Notes (cliffhanger, pacing, or emotional arc…)'
              )}
              className="w-full px-3.5 py-2 rounded-xl text-xs outline-none"
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-muted)',
              }}
            />

            <MentionTextarea
              value={targetChapter.draft || ''}
              onChange={(v) => onUpdateChapter(targetChapter.id, { draft: v })}
              rows={22}
              placeholder={tr(
                '在这里直接展开本章细纲或写正文草稿… 输入 @ 或 [[ 可随时引用并悬停速查角色/设定',
                'Expand this chapter outline or write draft excerpts here… Type @ or [[ to reference characters and worldbuilding.'
              )}
              className="w-full px-6 py-5 rounded-2xl font-serif-editorial outline-none min-h-[460px]"
              style={{
                background: 'var(--bg-input)',
                border: '1px solid var(--border-input)',
                color: 'var(--text-ink)',
                boxShadow: 'var(--shadow-card)',
                fontSize: 'var(--editor-font-size, 16px)',
                lineHeight: 'var(--editor-line-height, 1.85)',
              }}
            />
          </div>
        </div>
      </section>
    </div>
  );
};
