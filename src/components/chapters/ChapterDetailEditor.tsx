import React, { useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FilePenLine,
  Flag,
  LayoutList,
  PenLine,
  PenTool,
  Plus,
} from 'lucide-react';
import { isRunningInObsidian } from '../../lib/hostBridge';
import {
  countManuscriptWords,
  getCharacterStateUpToScene,
} from '../../lib/storyAnalytics';
import {
  FORESHADOWING_KIND_MAP,
  getForeshadowingKindLabel,
} from '../../lib/storyConstants';
import { useI18n } from '../../store/SettingsContext';
import type { ToastMessage } from '../../store/WorkbenchUIContext';
import type {
  Chapter,
  ChapterSceneDirective,
  Character,
  InspectorTarget,
  NovelData,
  PlotCard,
  TimelineTrack,
  WorldEntry,
} from '../../types/novel';
import { MentionTextarea } from '../MentionField';
import { ChapterOutlineSceneCard } from './ChapterOutlineSceneCard';

interface ChapterDetailEditorProps {
  data: NovelData;
  chapters: Chapter[];
  targetChapter: Chapter | null;
  sceneMap: Map<string, PlotCard>;
  trackMap: Map<string, TimelineTrack>;
  charMap: Map<string, Character>;
  worldMap: Map<string, WorldEntry>;
  sceneChaptersMap: Map<string, Chapter[]>;
  variantGroupMap: Map<string, PlotCard[]>;
  copiedChapId: string | null;
  onSelectChapter: (chapterId: string) => void;
  onAddChapter: (title?: string) => void;
  onSwitchToCompose: () => void;
  onCreateSceneInChapter: (chapterId: string) => void;
  onUpdateChapter: (chapterId: string, patch: Partial<Chapter>) => void;
  onUpdatePlotCard: (sceneId: string, patch: Partial<PlotCard>) => void;
  onForkAndUpdateSceneInChapter: (
    chapterId: string,
    slotIndex: number,
    sceneId: string,
    patch: Partial<PlotCard>,
    variantLabel?: string
  ) => PlotCard | null;
  onOpenVariantCompare: (groupId: string, sceneId: string) => void;
  onSetInspector: (target: InspectorTarget) => void;
  onCopyChapterBrief: (chap: Chapter) => Promise<void>;
  onOpenInWriter: (chapterId: string) => void;
  onOpenObsidianDraft: (chap: Chapter) => Promise<void>;
  onExportChapterDraft: (chap: Chapter) => Promise<void>;
  notify: (text: string, tone?: ToastMessage['tone']) => void;
}

export const ChapterDetailEditor: React.FC<ChapterDetailEditorProps> = ({
  data,
  chapters,
  targetChapter,
  sceneMap,
  trackMap,
  charMap,
  worldMap,
  sceneChaptersMap,
  variantGroupMap,
  copiedChapId,
  onSelectChapter,
  onAddChapter,
  onSwitchToCompose,
  onCreateSceneInChapter,
  onUpdateChapter,
  onUpdatePlotCard,
  onForkAndUpdateSceneInChapter,
  onOpenVariantCompare,
  onSetInspector,
  onCopyChapterBrief,
  onOpenInWriter,
  onOpenObsidianDraft,
  onExportChapterDraft,
  notify,
}) => {
  const { locale, tr } = useI18n();
  const [refTab, setRefTab] = useState<'chars' | 'world'>('chars');
  const [mobilePane, setMobilePane] = useState<'draft' | 'ref'>('draft');
  const [excerptsOpen, setExcerptsOpen] = useState(() =>
    Boolean(targetChapter?.draft?.trim())
  );

  const inObsidian = isRunningInObsidian();

  useEffect(() => {
    setExcerptsOpen(Boolean(targetChapter?.draft?.trim()));
    // Only sync default collapsed/expanded state when switching chapters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetChapter?.id]);

  if (!targetChapter) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center p-8">
        <PenTool className="w-9 h-9 opacity-30" />
        <p className="font-serif-editorial text-sm">
          {tr('请先新建一个章节再进入细纲台', 'Create a chapter first to open the outline desk')}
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

  const currentChapterIdx = chapters.findIndex((c) => c.id === targetChapter.id);
  const prevChapter = currentChapterIdx > 0 ? chapters[currentChapterIdx - 1] : null;
  const nextChapter =
    currentChapterIdx >= 0 && currentChapterIdx < chapters.length - 1
      ? chapters[currentChapterIdx + 1]
      : null;

  const chapSlots = targetChapter.sceneIds
    .map((sid, slotIndex) => {
      const scene = sceneMap.get(sid);
      return scene ? { slotIndex, scene } : null;
    })
    .filter((x): x is { slotIndex: number; scene: PlotCard } => Boolean(x));

  const chapScenes = chapSlots.map((s) => s.scene);
  const lastSceneId = chapScenes[chapScenes.length - 1]?.id;

  const chapCharIds = Array.from(new Set(chapScenes.flatMap((s) => s.characterIds)));
  const chapWorldIds = Array.from(new Set(chapScenes.flatMap((s) => s.worldIds)));
  const chapForeshadowings = (data.foreshadowings ?? []).flatMap((t) =>
    t.milestones
      .filter((m) => targetChapter.sceneIds.includes(m.sceneId))
      .map((m) => ({ thread: t, milestone: m }))
  );

  const excerptWordCount = countManuscriptWords(targetChapter.draft || '');

  const handleUpdateDirective = (
    sceneId: string,
    patch: Partial<ChapterSceneDirective>
  ) => {
    const prevMap = targetChapter.sceneDirectives ?? {};
    const prevDir = prevMap[sceneId] ?? {};
    const merged: ChapterSceneDirective = { ...prevDir, ...patch };
    const nextMap: Record<string, ChapterSceneDirective> = { ...prevMap };
    const hasNote = typeof merged.note === 'string' && merged.note.length > 0;
    const hasTrans =
      typeof merged.transitionOut === 'string' && merged.transitionOut.length > 0;

    if (!hasNote && !hasTrans) {
      delete nextMap[sceneId];
    } else {
      nextMap[sceneId] = {
        ...(hasNote ? { note: merged.note } : {}),
        ...(hasTrans ? { transitionOut: merged.transitionOut } : {}),
      };
    }

    onUpdateChapter(targetChapter.id, {
      sceneDirectives: Object.keys(nextMap).length > 0 ? nextMap : undefined,
    });
  };

  return (
    <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
      {/* Mobile switcher between Outline Flow and Cast/Foreshadowing */}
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
          {tr('细纲流', 'Outline')}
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
          {tr('人物与伏笔', 'Cast & clues')}
        </button>
      </div>

      {/* Left Focused Reference Pane: Chapter Selector + Prev/Next + Cast & Lore/Clues */}
      <aside
        className={`${
          mobilePane === 'ref' ? 'flex' : 'hidden md:flex'
        } w-full md:w-[300px] xl:w-[350px] shrink-0 md:border-r flex-col overflow-hidden flex-1 md:flex-none`}
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div className="p-3 border-b space-y-2" style={{ borderColor: 'var(--border-ink)' }}>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!prevChapter}
              onClick={() => prevChapter && onSelectChapter(prevChapter.id)}
              className="p-1.5 rounded-lg cursor-pointer hover:bg-[var(--bg-hover)] disabled:opacity-30 disabled:cursor-not-allowed shrink-0"
              style={{ border: '1px solid var(--border-ink)', color: 'var(--text-muted)' }}
              title={
                prevChapter
                  ? tr(`上一章：${prevChapter.title}`, `Previous: ${prevChapter.title}`)
                  : tr('已是第一章', 'First chapter')
              }
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            <select
              value={targetChapter.id}
              onChange={(e) => onSelectChapter(e.target.value)}
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl text-xs font-serif-editorial font-semibold outline-none cursor-pointer"
              style={{
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-ink)',
              }}
            >
              {chapters.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {tr(
                    `${ch.title}（${ch.sceneIds.length} 场）`,
                    `${ch.title} (${ch.sceneIds.length} scenes)`
                  )}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={!nextChapter}
              onClick={() => nextChapter && onSelectChapter(nextChapter.id)}
              className="p-1.5 rounded-lg cursor-pointer hover:bg-[var(--bg-hover)] disabled:opacity-30 disabled:cursor-not-allowed shrink-0"
              style={{ border: '1px solid var(--border-ink)', color: 'var(--text-muted)' }}
              title={
                nextChapter
                  ? tr(`下一章：${nextChapter.title}`, `Next: ${nextChapter.title}`)
                  : tr('已是最后一章', 'Last chapter')
              }
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div
            className="flex rounded-lg p-0.5 text-[11px]"
            style={{ background: 'var(--bg-subtle)' }}
          >
            <button
              type="button"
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
              type="button"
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

      {/* Right Main Pane: Chained Scene Outline Flow */}
      <section
        className={`${
          mobilePane === 'draft' ? 'flex' : 'hidden md:flex'
        } flex-1 flex-col overflow-hidden min-w-0`}
        style={{ background: 'var(--bg-canvas)' }}
      >
        {/* Top Bar: Editable Chapter Title + Action Buttons */}
        <div
          className="px-4 sm:px-8 py-3 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
        >
          <input
            value={targetChapter.title}
            onChange={(e) => onUpdateChapter(targetChapter.id, { title: e.target.value })}
            className="font-serif-editorial font-bold text-lg bg-transparent outline-none flex-1 min-w-[180px]"
            style={{ color: 'var(--text-ink)' }}
          />
          <div className="flex items-center gap-2 text-xs flex-wrap">
            <button
              type="button"
              onClick={() => onOpenInWriter(targetChapter.id)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer transition hover:opacity-90 shadow-xs"
              style={{ background: 'var(--accent-indigo)' }}
              title={tr(
                '直达原生写作版块撰写本章正文，边看提词边码字',
                'Open this chapter in the native Manuscript studio to write prose'
              )}
            >
              <PenLine className="w-3.5 h-3.5" />
              {tr('去写正文', 'Write prose')}
            </button>

            <button
              type="button"
              onClick={() => {
                void onCopyChapterBrief(targetChapter);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition"
              style={{
                background:
                  copiedChapId === targetChapter.id
                    ? 'var(--accent-sage-soft)'
                    : 'var(--accent-indigo-soft)',
                color:
                  copiedChapId === targetChapter.id
                    ? 'var(--accent-sage)'
                    : 'var(--accent-indigo)',
              }}
              title={tr(
                '复制整章细纲、场间转场与关键摘录到剪贴板',
                'Copy full chapter outline, transitions, and excerpts to clipboard'
              )}
            >
              {copiedChapId === targetChapter.id ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedChapId === targetChapter.id
                ? tr('已复制细纲', 'Brief copied')
                : tr('复制整章细纲', 'Copy brief')}
            </button>

            {inObsidian && (
              <button
                type="button"
                onClick={() => {
                  void onOpenObsidianDraft(targetChapter);
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition"
                style={{
                  background: 'var(--accent-sage-soft)',
                  color: 'var(--accent-sage)',
                }}
                title={
                  targetChapter.linkedNotePath
                    ? tr(
                        `在 Obsidian 右侧分屏打开：${targetChapter.linkedNotePath}`,
                        `Open in Obsidian split pane: ${targetChapter.linkedNotePath}`
                      )
                    : tr(
                        '在 Obsidian 右侧分屏新建或打开本章 Markdown 正文',
                        'Open or create chapter Markdown manuscript in Obsidian split pane'
                      )
                }
              >
                <FilePenLine className="w-3.5 h-3.5" />
                {targetChapter.linkedNotePath
                  ? tr('打开正文', 'Open draft')
                  : tr('分屏写正文', 'Split-pane draft')}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                void onExportChapterDraft(targetChapter);
              }}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)] transition"
              style={{ border: '1px solid var(--border-ink)', color: 'var(--text-ink)' }}
              title={tr('导出本章结构化细纲 Markdown', 'Export structured chapter outline Markdown')}
            >
              <Download className="w-3.5 h-3.5" />
              {tr('导出本章', 'Export chapter')}
            </button>
          </div>
        </div>

        {/* Scrollable Chained Outline Content */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-5 sm:py-6">
          <div className="max-w-3xl mx-auto space-y-5">
            {/* Chapter Notes (+ lossless legacy Chapter.hook compatibility when non-empty) */}
            <div className="space-y-2">
              <div
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl"
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-ink)',
                }}
              >
                <span
                  className="text-[11px] font-medium shrink-0 select-none"
                  style={{ color: 'var(--text-faint)' }}
                >
                  {tr('备注', 'Notes')}
                </span>
                <input
                  value={targetChapter.notes}
                  onChange={(e) => onUpdateChapter(targetChapter.id, { notes: e.target.value })}
                  placeholder={tr(
                    '本章备注（目标、情绪节奏、章末卡点或写作注意点…）',
                    'Chapter notes (goal, pacing, cliffhanger, or writing reminders…)'
                  )}
                  className="flex-1 min-w-0 bg-transparent text-xs outline-none"
                  style={{ color: 'var(--text-ink)' }}
                />
              </div>

              {Boolean(targetChapter.hook?.trim()) && (
                <div
                  className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl"
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-ink)',
                  }}
                >
                  <span
                    className="text-[11px] font-medium shrink-0 select-none"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {tr('补充备注', 'Additional notes')}
                  </span>
                  <input
                    value={targetChapter.hook ?? ''}
                    onChange={(e) => onUpdateChapter(targetChapter.id, { hook: e.target.value })}
                    placeholder={tr(
                      '清空后自动隐藏…',
                      'Hides automatically when cleared…'
                    )}
                    className="flex-1 min-w-0 bg-transparent text-xs outline-none"
                    style={{ color: 'var(--text-ink)' }}
                  />
                </div>
              )}
            </div>

            {/* Chained Scene Outline Cards */}
            {chapSlots.length === 0 ? (
              <div
                className="paper-surface rounded-2xl p-8 text-center space-y-3"
                style={{ border: '1px dashed var(--border-strong)' }}
              >
                <p className="font-serif-editorial font-semibold text-sm">
                  {tr('本章还没有串联任何场景', 'No scenes in this chapter yet')}
                </p>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {tr(
                    '回到「场景组章」从场景库拖入已有场景，或直接新建一场加入本章开始细化。',
                    'Return to "Compose" to drag scenes from the pool, or create a new scene right here.'
                  )}
                </p>
                <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
                  <button
                    type="button"
                    onClick={onSwitchToCompose}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                    style={{
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-ink)',
                      color: 'var(--text-ink)',
                    }}
                  >
                    <LayoutList className="w-3.5 h-3.5" />
                    {tr('前往「场景组章」拖入场景', 'Go to Compose')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onCreateSceneInChapter(targetChapter.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-medium text-white cursor-pointer"
                    style={{ background: 'var(--accent-indigo)' }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {tr('一键新建场景并加入本章', 'Create & add scene')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col">
                {chapSlots.map(({ slotIndex, scene }, idx) => {
                  const linkedChaps = sceneChaptersMap.get(scene.id) ?? [];
                  const isShared = linkedChaps.length >= 2;
                  const variantMembers = scene.variantGroupId
                    ? (variantGroupMap.get(scene.variantGroupId) ?? [])
                    : [];
                  const track = trackMap.get(scene.trackId);
                  const directive = targetChapter.sceneDirectives?.[scene.id];
                  const sceneForeItems = (data.foreshadowings ?? []).flatMap((t) =>
                    t.milestones
                      .filter((m) => m.sceneId === scene.id)
                      .map((m) => ({ thread: t, milestone: m }))
                  );
                  const isLast = idx === chapSlots.length - 1;
                  const showTransition = !isLast || Boolean(directive?.transitionOut);

                  return (
                    <ChapterOutlineSceneCard
                      key={`${targetChapter.id}-slot-${slotIndex}`}
                      chapterId={targetChapter.id}
                      displayIndex={idx + 1}
                      scene={scene}
                      trackColor={track?.color}
                      linkedChaptersCount={linkedChaps.length}
                      linkedChapterTitles={linkedChaps.map((c) => c.title)}
                      variantMembersCount={variantMembers.length}
                      foreshadowingItems={sceneForeItems}
                      directive={directive}
                      showTransitionConnector={showTransition}
                      onEditScene={(patch) => {
                        if (isShared) {
                          onForkAndUpdateSceneInChapter(
                            targetChapter.id,
                            slotIndex,
                            scene.id,
                            patch,
                            targetChapter.title
                          );
                          notify(
                            tr(
                              `已为「${targetChapter.title}」自动派生平行版本，原场景保持不变`,
                              `Auto-forked parallel version for "${targetChapter.title}"; original scene unchanged`
                            ),
                            'info'
                          );
                        } else {
                          onUpdatePlotCard(scene.id, patch);
                        }
                      }}
                      onUpdateDirective={(patch) => handleUpdateDirective(scene.id, patch)}
                      onOpenVariantCompare={() => {
                        if (scene.variantGroupId) {
                          onOpenVariantCompare(scene.variantGroupId, scene.id);
                        }
                      }}
                      onOpenWorkbench={() => onSetInspector({ kind: 'plot', id: scene.id })}
                    />
                  );
                })}
              </div>
            )}

            {/* Bottom Collapsible Key Lines / Excerpts (Lossless Chapter.draft) */}
            <div
              className="rounded-2xl overflow-hidden"
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-ink)',
              }}
            >
              <button
                type="button"
                onClick={() => setExcerptsOpen((v) => !v)}
                className="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-xs cursor-pointer hover:bg-[var(--bg-hover)] transition"
                style={{ color: 'var(--text-muted)' }}
              >
                <span className="flex items-center gap-1.5 font-medium">
                  {excerptsOpen ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                  {tr('关键台词 / 片段摘录（可选）', 'Key lines / excerpts (optional)')}
                </span>
                {excerptWordCount > 0 && (
                  <span className="font-mono-code text-[11px]" style={{ color: 'var(--text-faint)' }}>
                    {tr(`${excerptWordCount.toLocaleString()} 字`, `${excerptWordCount.toLocaleString()} chars`)}
                  </span>
                )}
              </button>

              {excerptsOpen && (
                <div className="px-4 pb-4 pt-1">
                  <MentionTextarea
                    value={targetChapter.draft || ''}
                    onChange={(v) => onUpdateChapter(targetChapter.id, { draft: v })}
                    rows={6}
                    placeholder={tr(
                      '记录本章灵感金句、关键对话或试写片段… 输入 @ 或 [[ 可随时引用角色/设定',
                      'Jot down key lines, dialogue beats, or rough excerpts… Type @ or [[ to mention cast & lore.'
                    )}
                    className="w-full px-4 py-3 rounded-xl font-serif-editorial text-sm leading-relaxed outline-none min-h-[150px]"
                    style={{
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-input)',
                      color: 'var(--text-ink)',
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
