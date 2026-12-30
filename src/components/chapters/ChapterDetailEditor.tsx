import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  Download,
  Flag,
  History,
  LayoutList,
  PenLine,
  PenTool,
  Plus,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import {
  analyzeChapterContinuity,
  countManuscriptWords,
  resolveChapterActId,
} from '../../lib/storyAnalytics';
import {
  FORESHADOWING_KIND_MAP,
  getForeshadowingKindLabel,
  TRACK_COLORS,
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
  TimelineAct,
  TimelineTrack,
  WorldEntry,
} from '../../types/novel';
import { MentionRichText, MentionTextarea } from '../MentionField';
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
  onExportChapterDraft,
  notify,
}) => {
  const { locale, tr } = useI18n();
  const [refTab, setRefTab] = useState<'chars' | 'world'>('chars');
  const [mobilePane, setMobilePane] = useState<'draft' | 'ref'>('draft');
  const [excerptsOpen, setExcerptsOpen] = useState(() =>
    Boolean(targetChapter?.draft?.trim())
  );
  const [expandedHistoryKeys, setExpandedHistoryKeys] = useState<Record<string, boolean>>({});
  const [showOtherBeforeChars, setShowOtherBeforeChars] = useState(false);
  const [nextLookaheadOpen, setNextLookaheadOpen] = useState(true);

  useEffect(() => {
    setExcerptsOpen(Boolean(targetChapter?.draft?.trim()));
    setExpandedHistoryKeys({});
    setShowOtherBeforeChars(false);
    // Only sync default collapsed/expanded state when switching chapters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetChapter?.id]);

  const toggleHistoryKey = useCallback((key: string) => {
    setExpandedHistoryKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const sortedActs = useMemo(
    () => [...data.acts].sort((a, b) => a.order - b.order),
    [data.acts]
  );

  const actMetaMap = useMemo(() => {
    const map = new Map<string, { act: TimelineAct; color: string }>();
    sortedActs.forEach((act, idx) => {
      map.set(act.id, {
        act,
        color: TRACK_COLORS[idx % TRACK_COLORS.length],
      });
    });
    return map;
  }, [sortedActs]);

  const continuity = useMemo(
    () => (targetChapter ? analyzeChapterContinuity(targetChapter.id, data) : null),
    [data, targetChapter]
  );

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
  const chapCharIds = Array.from(new Set(chapScenes.flatMap((s) => s.characterIds)));
  const chapWorldIds = Array.from(new Set(chapScenes.flatMap((s) => s.worldIds)));
  const beforeCharStates = continuity?.before.characterStates ?? [];
  const openForeshadowings = continuity?.before.openForeshadowings ?? [];
  const currentStateChanges = continuity?.current.stateChanges ?? [];
  const currentForeshadowings = continuity?.current.foreshadowingMilestones ?? [];
  const nextLookahead = continuity?.next ?? null;

  const resolvedActId = resolveChapterActId(targetChapter, data);
  const inferredActId = targetChapter.actId
    ? resolveChapterActId({ ...targetChapter, actId: undefined }, data)
    : resolvedActId;
  const resolvedActMeta = resolvedActId ? actMetaMap.get(resolvedActId) : undefined;
  const inferredActMeta = inferredActId ? actMetaMap.get(inferredActId) : undefined;
  const manualActValue =
    targetChapter.actId && actMetaMap.has(targetChapter.actId) ? targetChapter.actId : '';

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
              {tr(
                `人物状态 (${Math.max(chapCharIds.length, beforeCharStates.length)})`,
                `Cast (${Math.max(chapCharIds.length, beforeCharStates.length)})`
              )}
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
                `设定/伏笔 (${chapWorldIds.length + currentForeshadowings.length + openForeshadowings.length})`,
                `Lore / clues (${chapWorldIds.length + currentForeshadowings.length + openForeshadowings.length})`
              )}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 text-xs">
          {refTab === 'chars' && (
            <>
              {/* Before Chapter: Grouped Character States */}
              {beforeCharStates.length > 0 && (
                <div className="space-y-2">
                  <div
                    className="text-[11px] font-semibold flex items-center justify-between gap-1"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    <span className="flex items-center gap-1">
                      <Activity className="w-3.5 h-3.5" />
                      {tr('进入本章前 · 最新状态', 'Before chapter · Latest state')}
                    </span>
                    <span className="font-mono-code text-[10px]" style={{ color: 'var(--text-faint)' }}>
                      {beforeCharStates.length}
                    </span>
                  </div>

                  {(() => {
                    const priorityChars = beforeCharStates.filter(
                      (cs) => cs.inCurrentChapter || cs.inNextChapter
                    );
                    const otherChars = beforeCharStates.filter(
                      (cs) => !cs.inCurrentChapter && !cs.inNextChapter
                    );
                    const visibleChars =
                      priorityChars.length > 0
                        ? showOtherBeforeChars
                          ? beforeCharStates
                          : priorityChars
                        : beforeCharStates;

                    return (
                      <>
                        {visibleChars.map((cs) => (
                          <div
                            key={cs.characterId}
                            className="p-2.5 rounded-xl border space-y-1.5"
                            style={{
                              background: 'var(--bg-canvas)',
                              borderColor: cs.inCurrentChapter
                                ? 'color-mix(in srgb, var(--accent-indigo) 32%, var(--border-ink))'
                                : 'var(--border-ink)',
                            }}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  onSetInspector({ kind: 'character', id: cs.characterId })
                                }
                                className="flex items-center gap-1.5 min-w-0 cursor-pointer hover:underline text-left"
                              >
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ background: cs.characterColor }}
                                />
                                <span className="font-semibold truncate">{cs.characterName}</span>
                              </button>
                              {cs.inCurrentChapter ? (
                                <span
                                  className="px-1.5 py-0.2 rounded-full text-[9.5px] font-semibold shrink-0"
                                  style={{
                                    background: 'var(--accent-indigo-soft)',
                                    color: 'var(--accent-indigo)',
                                  }}
                                >
                                  {tr('本章出场', 'In chapter')}
                                </span>
                              ) : cs.inNextChapter ? (
                                <span
                                  className="px-1.5 py-0.2 rounded-full text-[9.5px] font-medium shrink-0"
                                  style={{
                                    background: 'var(--accent-amber-soft)',
                                    color: 'var(--accent-amber)',
                                  }}
                                >
                                  {tr('下章出场', 'Next ch.')}
                                </span>
                              ) : null}
                            </div>

                            <div className="space-y-1">
                              {cs.categories.map((cat) => {
                                const histKey = `${cs.characterId}::${cat.category}`;
                                const isExpanded = Boolean(expandedHistoryKeys[histKey]);
                                return (
                                  <div key={histKey} className="space-y-1">
                                    <div className="flex items-start gap-1 text-[11px] leading-relaxed">
                                      <span
                                        className="px-1.5 py-0.2 rounded text-[9.5px] font-medium shrink-0 mt-0.5"
                                        style={{
                                          background: 'var(--accent-indigo-soft)',
                                          color: 'var(--accent-indigo)',
                                        }}
                                      >
                                        {cat.category}
                                      </span>
                                      <span className="flex-1 min-w-0 break-words">
                                        <MentionRichText text={cat.latestDetail} />
                                      </span>
                                      {cat.historyCount > 1 && (
                                        <button
                                          type="button"
                                          onClick={() => toggleHistoryKey(histKey)}
                                          className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded text-[9.5px] shrink-0 cursor-pointer hover:opacity-80 mt-0.5"
                                          style={{
                                            background: 'var(--bg-subtle)',
                                            color: 'var(--text-muted)',
                                          }}
                                          title={tr('展开/收起完整历史', 'Toggle history')}
                                        >
                                          <History className="w-2.5 h-2.5" />
                                          <span>{tr(`共 ${cat.historyCount} 条`, `${cat.historyCount}`)}</span>
                                        </button>
                                      )}
                                    </div>
                                    {isExpanded && cat.historyCount > 1 && (
                                      <div
                                        className="ml-2 pl-2 border-l space-y-1 py-0.5"
                                        style={{ borderColor: 'var(--border-strong)' }}
                                      >
                                        {cat.history.map((h, hIdx) => (
                                          <div key={`${h.changeId}-${hIdx}`} className="text-[10.5px]">
                                            <div style={{ color: 'var(--text-faint)' }}>
                                              {h.chapterTitle}
                                              {h.sceneTitle ? ` · ${h.sceneTitle}` : ''}
                                            </div>
                                            <div style={{ color: 'var(--text-muted)' }}>
                                              <MentionRichText text={h.detail} />
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ))}

                        {priorityChars.length > 0 && otherChars.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setShowOtherBeforeChars((v) => !v)}
                            className="w-full py-1 rounded-lg text-[10.5px] font-medium cursor-pointer hover:bg-[var(--bg-hover)] text-center"
                            style={{ color: 'var(--accent-indigo)' }}
                          >
                            {showOtherBeforeChars
                              ? tr('收起其他前文角色', 'Hide other prior characters')
                              : tr(
                                  `展开其余 ${otherChars.length} 位前文角色`,
                                  `Show ${otherChars.length} more prior characters`
                                )}
                          </button>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}

              {/* Current Chapter State Changes */}
              {currentStateChanges.length > 0 && (
                <div className="space-y-1.5">
                  <div
                    className="text-[11px] font-semibold flex items-center justify-between"
                    style={{ color: 'var(--accent-vermilion)' }}
                  >
                    <span>{tr('本章内状态变动', 'Changes in this chapter')}</span>
                    <span className="font-mono-code text-[10px]" style={{ color: 'var(--text-faint)' }}>
                      {currentStateChanges.length}
                    </span>
                  </div>
                  {currentStateChanges.map((sc) => (
                    <div
                      key={sc.changeId}
                      className="p-2 rounded-xl border text-[11px] space-y-0.5"
                      style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: sc.characterColor }}
                        />
                        <span className="font-semibold">{sc.characterName}</span>
                        <span
                          className="px-1 py-0.2 rounded text-[9.5px]"
                          style={{
                            background: 'var(--accent-indigo-soft)',
                            color: 'var(--accent-indigo)',
                          }}
                        >
                          {sc.category}
                        </span>
                        <span
                          className="ml-auto text-[10px] truncate max-w-[110px]"
                          style={{ color: 'var(--text-faint)' }}
                        >
                          {sc.sceneTitle}
                        </span>
                      </div>
                      <div style={{ color: 'var(--text-muted)' }}>
                        <MentionRichText text={sc.detail} />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Characters Appearing in This Chapter */}
              <div className="space-y-2">
                {beforeCharStates.length > 0 && chapCharIds.length > 0 && (
                  <div
                    className="text-[11px] font-semibold"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {tr(`本章出场人物 (${chapCharIds.length})`, `In this chapter (${chapCharIds.length})`)}
                  </div>
                )}

                {chapCharIds.length === 0 && beforeCharStates.length === 0 ? (
                  <p className="text-center py-8" style={{ color: 'var(--text-faint)' }}>
                    {tr('本章场景暂无标记出场人物。', 'No characters tagged in this chapter yet.')}
                  </p>
                ) : (
                  chapCharIds.map((cid) => {
                    const ch = charMap.get(cid);
                    if (!ch) return null;
                    return (
                      <div
                        key={cid}
                        onClick={() => onSetInspector({ kind: 'character', id: cid })}
                        className="p-2.5 rounded-xl border space-y-1.5 cursor-pointer hover:border-[var(--accent-indigo)] transition"
                        style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ background: ch.color }}
                          />
                          <span className="font-semibold">{ch.name}</span>
                          <span className="text-[10.5px] truncate" style={{ color: 'var(--text-faint)' }}>
                            {ch.alias || ch.role}
                          </span>
                        </div>
                        {ch.summary && (
                          <p className="text-[11px] line-clamp-2" style={{ color: 'var(--text-muted)' }}>
                            <MentionRichText text={ch.summary} />
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}

          {refTab === 'world' && (
            <div className="space-y-3.5">
              {/* Open Unresolved Foreshadowings (Cross-Chapter) */}
              {openForeshadowings.length > 0 && (
                <div className="space-y-2">
                  <div
                    className="text-[11px] font-semibold flex items-center justify-between gap-1"
                    style={{ color: 'var(--accent-amber)' }}
                  >
                    <span className="flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {tr('在途未回收伏笔', 'Open foreshadowings')}
                    </span>
                    <span className="font-mono-code text-[10px]">{openForeshadowings.length}</span>
                  </div>
                  {openForeshadowings.map((f) => {
                    const isOverdue = f.chaptersElapsed >= 3;
                    const clue = f.latestNote.trim() || f.summary.trim();
                    return (
                      <div
                        key={f.threadId}
                        className="p-2.5 rounded-xl border space-y-1"
                        style={{
                          background:
                            'color-mix(in srgb, var(--accent-amber-soft) 28%, var(--bg-canvas))',
                          borderColor:
                            'color-mix(in srgb, var(--accent-amber) 32%, var(--border-ink))',
                        }}
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ background: f.threadColor || 'var(--accent-vermilion)' }}
                            />
                            <span className="font-semibold break-words">{f.threadTitle}</span>
                          </div>
                          <span
                            className="px-1.5 py-0.2 rounded-full text-[9.5px] font-semibold shrink-0"
                            style={{
                              background: isOverdue
                                ? 'var(--accent-vermilion-soft)'
                                : 'var(--accent-amber-soft)',
                              color: isOverdue
                                ? 'var(--accent-vermilion)'
                                : 'var(--accent-amber)',
                            }}
                          >
                            {tr(`跨 ${f.chaptersElapsed} 章`, `${f.chaptersElapsed} ch.`)}
                          </span>
                        </div>
                        <div className="text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
                          {tr('埋坑：', 'Planted: ')}
                          {f.plantedChapterTitle}
                          {f.plantedSceneTitle ? (
                            <>
                              {' · '}
                              <button
                                type="button"
                                onClick={() =>
                                  onSetInspector({ kind: 'plot', id: f.plantedSceneId })
                                }
                                className="hover:underline cursor-pointer"
                                style={{ color: 'var(--accent-indigo)' }}
                              >
                                {f.plantedSceneTitle}
                              </button>
                            </>
                          ) : null}
                        </div>
                        {clue && (
                          <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            <MentionRichText text={clue} />
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Current Chapter Foreshadowing Milestones */}
              {currentForeshadowings.length > 0 && (
                <div className="space-y-2">
                  <div
                    className="text-[11px] font-semibold flex items-center gap-1"
                    style={{ color: 'var(--accent-vermilion)' }}
                  >
                    <Flag className="w-3.5 h-3.5" />{' '}
                    {tr('本章伏笔节点', 'Chapter foreshadowings')}
                  </div>
                  {currentForeshadowings.map((m) => {
                    const kindMeta = FORESHADOWING_KIND_MAP[m.kind];
                    return (
                      <div
                        key={m.milestoneId}
                        className="p-2.5 rounded-xl border space-y-1"
                        style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-white"
                            style={{ background: kindMeta?.color }}
                          >
                            {getForeshadowingKindLabel(m.kind, locale)}
                          </span>
                          <span className="font-semibold">{m.threadTitle}</span>
                        </div>
                        {m.sceneTitle && (
                          <button
                            type="button"
                            onClick={() => onSetInspector({ kind: 'plot', id: m.sceneId })}
                            className="text-[10.5px] hover:underline cursor-pointer"
                            style={{ color: 'var(--accent-indigo)' }}
                          >
                            {m.sceneTitle}
                          </button>
                        )}
                        {m.note && (
                          <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            <MentionRichText text={m.note} />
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
                          <MentionRichText text={w.summary || w.details} />
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}

              {openForeshadowings.length === 0 &&
                currentForeshadowings.length === 0 &&
                chapWorldIds.length === 0 && (
                  <p className="text-center py-8" style={{ color: 'var(--text-faint)' }}>
                    {tr('本章暂未关联设定或伏笔。', 'No linked worldbuilding or foreshadowing yet.')}
                  </p>
                )}
            </div>
          )}

          {/* Compact Next Chapter Lookahead Card */}
          {nextLookahead && (
            <div
              className="rounded-xl border overflow-hidden"
              style={{
                background:
                  'color-mix(in srgb, var(--accent-indigo-soft) 32%, var(--bg-canvas))',
                borderColor:
                  'color-mix(in srgb, var(--accent-indigo) 28%, var(--border-ink))',
              }}
            >
              <div className="px-2.5 py-2 flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={() => onSelectChapter(nextLookahead.chapterId)}
                  className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer hover:underline"
                  title={tr(
                    `跳转到下一章细纲：${nextLookahead.chapterTitle}`,
                    `Jump to next chapter: ${nextLookahead.chapterTitle}`
                  )}
                >
                  <Compass
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: 'var(--accent-indigo)' }}
                  />
                  <span
                    className="text-[10.5px] font-semibold shrink-0"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    {tr('下章预告', 'Next')}
                  </span>
                  <span className="font-serif-editorial font-semibold truncate">
                    {nextLookahead.chapterTitle || tr('未命名章节', 'Untitled')}
                  </span>
                  <ArrowRight
                    className="w-3 h-3 shrink-0"
                    style={{ color: 'var(--accent-indigo)' }}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setNextLookaheadOpen((v) => !v)}
                  className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                  style={{ color: 'var(--text-muted)' }}
                  aria-label={tr('展开/收起下章预告', 'Toggle next chapter lookahead')}
                >
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      nextLookaheadOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              </div>

              {nextLookaheadOpen && (
                <div
                  className="px-2.5 pb-2.5 pt-2 border-t space-y-2 text-[11px]"
                  style={{
                    borderColor:
                      'color-mix(in srgb, var(--accent-indigo) 16%, var(--border-ink))',
                  }}
                >
                  {nextLookahead.transitionOut && (
                    <div
                      className="px-2 py-1.5 rounded-lg border border-dashed"
                      style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-strong)' }}
                    >
                      <span
                        className="text-[10px] font-semibold mr-1"
                        style={{ color: 'var(--accent-indigo)' }}
                      >
                        {tr('末场转场', 'Transition')}
                      </span>
                      <MentionRichText text={nextLookahead.transitionOut} />
                    </div>
                  )}

                  {(nextLookahead.notes.trim() || nextLookahead.hook.trim()) && (
                    <div
                      className="px-2 py-1.5 rounded-lg space-y-0.5"
                      style={{ background: 'var(--bg-surface)', color: 'var(--text-muted)' }}
                    >
                      {nextLookahead.notes.trim() && (
                        <div>
                          <span className="font-semibold mr-1" style={{ color: 'var(--text-faint)' }}>
                            {tr('备注', 'Notes')}
                          </span>
                          <MentionRichText text={nextLookahead.notes.trim()} />
                        </div>
                      )}
                      {nextLookahead.hook.trim() && (
                        <div>
                          <span className="font-semibold mr-1" style={{ color: 'var(--text-faint)' }}>
                            {tr('钩子', 'Hook')}
                          </span>
                          <MentionRichText text={nextLookahead.hook.trim()} />
                        </div>
                      )}
                    </div>
                  )}

                  {nextLookahead.scenes[0] && (
                    <div
                      className="px-2 py-1.5 rounded-lg border space-y-0.5"
                      style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-ink)' }}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold truncate">
                          {tr('首场：', 'Opening: ')}
                          {nextLookahead.scenes[0].title}
                        </span>
                        {nextLookahead.scenes.length > 1 && (
                          <span
                            className="font-mono-code text-[10px] shrink-0"
                            style={{ color: 'var(--text-faint)' }}
                          >
                            {tr(`共 ${nextLookahead.scenes.length} 场`, `${nextLookahead.scenes.length} sc.`)}
                          </span>
                        )}
                      </div>
                      {nextLookahead.scenes[0].summary.trim() && (
                        <p className="line-clamp-2" style={{ color: 'var(--text-muted)' }}>
                          <MentionRichText text={nextLookahead.scenes[0].summary.trim()} />
                        </p>
                      )}
                    </div>
                  )}

                  {nextLookahead.upcomingStateChanges.length > 0 && (
                    <div className="space-y-1">
                      <div
                        className="text-[10px] font-semibold flex items-center gap-1"
                        style={{ color: 'var(--accent-indigo)' }}
                      >
                        <Sparkles className="w-3 h-3" />
                        {tr('下章状态预告', 'Upcoming changes')}
                      </div>
                      {nextLookahead.upcomingStateChanges.slice(0, 4).map((sc) => (
                        <div
                          key={sc.changeId}
                          className="px-2 py-1 rounded-lg border"
                          style={{
                            background: sc.isCurrentChapterChar
                              ? 'color-mix(in srgb, var(--accent-amber-soft) 50%, var(--bg-surface))'
                              : 'var(--bg-surface)',
                            borderColor: 'var(--border-ink)',
                          }}
                        >
                          <span className="font-semibold mr-1">{sc.characterName}</span>
                          <span
                            className="px-1 py-0.2 rounded text-[9.5px] mr-1"
                            style={{
                              background: 'var(--accent-indigo-soft)',
                              color: 'var(--accent-indigo)',
                            }}
                          >
                            {sc.category}
                          </span>
                          <MentionRichText text={sc.detail} />
                        </div>
                      ))}
                    </div>
                  )}

                  {nextLookahead.upcomingForeshadowings.length > 0 && (
                    <div className="space-y-1">
                      <div
                        className="text-[10px] font-semibold flex items-center gap-1"
                        style={{ color: 'var(--accent-vermilion)' }}
                      >
                        <Flag className="w-3 h-3" />
                        {tr('下章伏笔预告', 'Upcoming clues')}
                      </div>
                      {nextLookahead.upcomingForeshadowings.slice(0, 4).map((m) => {
                        const kindMeta = FORESHADOWING_KIND_MAP[m.kind];
                        return (
                          <div
                            key={m.milestoneId}
                            className="px-2 py-1 rounded-lg border flex items-center gap-1.5 flex-wrap"
                            style={{
                              background: 'var(--bg-surface)',
                              borderColor: 'var(--border-ink)',
                            }}
                          >
                            <span
                              className="px-1 py-0.2 rounded text-[9.5px] font-semibold text-white shrink-0"
                              style={{ background: kindMeta?.color }}
                            >
                              {m.kind === 'payoff'
                                ? tr('即将回收', 'Payoff')
                                : m.kind === 'hint'
                                  ? tr('即将推进', 'Hint')
                                  : tr('下章埋坑', 'Plant')}
                            </span>
                            <span className="font-medium truncate">{m.threadTitle}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {nextLookahead.characterMovements.length > 0 && (
                    <div className="space-y-1">
                      <div
                        className="text-[10px] font-semibold flex items-center gap-1"
                        style={{ color: 'var(--accent-sage)' }}
                      >
                        <UserPlus className="w-3 h-3" />
                        {tr('下章人物动向', 'Cast movements')}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {nextLookahead.characterMovements.slice(0, 6).map((mv) => (
                          <span
                            key={mv.characterId}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px]"
                            style={{
                              background: 'var(--bg-surface)',
                              borderColor: 'var(--border-ink)',
                            }}
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ background: mv.characterColor }}
                            />
                            <span className="font-medium">{mv.characterName}</span>
                            <span
                              style={{
                                color:
                                  mv.kind === 'debut'
                                    ? 'var(--accent-sage)'
                                    : 'var(--accent-amber)',
                              }}
                            >
                              {mv.kind === 'debut'
                                ? tr('新登场', 'Debut')
                                : tr(`阔别${mv.gapChapters ?? 1}章`, `+${mv.gapChapters ?? 1}ch`)}
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {!nextLookahead.transitionOut &&
                    !nextLookahead.notes.trim() &&
                    !nextLookahead.hook.trim() &&
                    nextLookahead.scenes.length === 0 &&
                    nextLookahead.upcomingStateChanges.length === 0 &&
                    nextLookahead.upcomingForeshadowings.length === 0 &&
                    nextLookahead.characterMovements.length === 0 && (
                      <p style={{ color: 'var(--text-faint)' }}>
                        {tr('下一章暂未编排细纲或备注。', 'No outline or notes in next chapter yet.')}
                      </p>
                    )}
                </div>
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
        {/* Top Bar: Editable Chapter Title + Act Assignment + Action Buttons */}
        <div
          className="px-4 sm:px-8 py-3 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
        >
          <div className="flex items-center gap-2.5 flex-1 min-w-[200px] flex-wrap">
            <input
              value={targetChapter.title}
              onChange={(e) => onUpdateChapter(targetChapter.id, { title: e.target.value })}
              className="font-serif-editorial font-bold text-lg bg-transparent outline-none flex-1 min-w-[160px]"
              style={{ color: 'var(--text-ink)' }}
            />

            {sortedActs.length > 0 && (
              <label
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs shrink-0"
                style={{
                  background: 'var(--bg-canvas)',
                  borderColor: 'var(--border-ink)',
                  color: 'var(--text-muted)',
                }}
                title={
                  manualActValue
                    ? tr(
                        `已手动指定归属卷：${resolvedActMeta?.act.name ?? ''}`,
                        `Manually assigned act: ${resolvedActMeta?.act.name ?? ''}`
                      )
                    : tr(
                        `自动跟随章内场景归属：${inferredActMeta?.act.name ?? '未分卷'}`,
                        `Auto-inferred from scenes: ${inferredActMeta?.act.name ?? 'Unassigned'}`
                      )
                }
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: resolvedActMeta?.color ?? 'var(--text-faint)' }}
                />
                <span className="text-[11px] shrink-0" style={{ color: 'var(--text-faint)' }}>
                  {tr('归属卷', 'Act')}
                </span>
                <select
                  value={manualActValue}
                  onChange={(e) =>
                    onUpdateChapter(targetChapter.id, {
                      actId: e.target.value || undefined,
                    })
                  }
                  className="bg-transparent text-xs font-medium outline-none cursor-pointer max-w-[160px]"
                  style={{ color: 'var(--text-ink)' }}
                >
                  <option value="">
                    {inferredActMeta
                      ? tr(
                          `自动跟随场景（${inferredActMeta.act.name}）`,
                          `Auto from scenes (${inferredActMeta.act.name})`
                        )
                      : tr('自动跟随场景（未分卷）', 'Auto from scenes (Unassigned)')}
                  </option>
                  {sortedActs.map((act) => (
                    <option key={act.id} value={act.id}>
                      {act.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs flex-wrap">
            <button
              type="button"
              onClick={() => onOpenInWriter(targetChapter.id)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer transition hover:opacity-90 shadow-xs"
              style={{ background: 'var(--accent-indigo)' }}
              title={tr(
                '在插件内置写作工作台打开本章正文，边看提词边码字',
                'Open this chapter in the built-in Manuscript studio to write prose'
              )}
            >
              <PenLine className="w-3.5 h-3.5" />
              {targetChapter.linkedNotePath
                ? tr('打开正文', 'Open prose')
                : tr('写正文', 'Write prose')}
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
