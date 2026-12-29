import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BookMarked,
  CopyPlus,
  ExternalLink,
  GitCompare,
  Layers,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { getPlotStatusLabel, PLOT_STATUS_MAP } from '../lib/storyConstants';
import { computeInlineTextDiff, type TextDiffSegment } from '../lib/textDiff';
import { useNovel } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import type { Chapter, Character, PlotCard } from '../types/novel';

function renderDiffText(segments: TextDiffSegment[], side: 'left' | 'right'): React.ReactNode {
  return segments.map((seg, idx) => {
    if (seg.kind === 'equal') {
      return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
    }
    if (side === 'left' && seg.kind === 'removed') {
      return (
        <mark
          key={idx}
          className="rounded px-0.5"
          style={{
            background: 'var(--accent-indigo-soft)',
            color: 'var(--accent-indigo)',
            textDecoration: 'underline',
            textDecorationStyle: 'dotted',
          }}
        >
          {seg.text}
        </mark>
      );
    }
    if (side === 'right' && seg.kind === 'added') {
      return (
        <mark
          key={idx}
          className="rounded px-0.5"
          style={{
            background: 'var(--accent-vermilion-soft)',
            color: 'var(--accent-vermilion)',
            fontWeight: 600,
          }}
        >
          {seg.text}
        </mark>
      );
    }
    return null;
  });
}

export const SceneVariantCompareModal: React.FC = () => {
  const { locale, tr } = useI18n();
  const {
    repo,
    variantCompare,
    closeVariantCompare,
    setInspector,
    updatePlotCard,
    createSceneVariant,
  } = useNovel();

  const [leftId, setLeftId] = useState<string>('');
  const [rightId, setRightId] = useState<string>('');
  const [highlightDiff, setHighlightDiff] = useState(true);

  const data = repo?.data;

  const groupCards = useMemo<PlotCard[]>(() => {
    if (!data || !variantCompare) return [];
    return data.plotCards.filter((c) => c.variantGroupId === variantCompare.groupId);
  }, [data, variantCompare]);

  useEffect(() => {
    if (!variantCompare || groupCards.length === 0) return;
    const validIds = new Set(groupCards.map((c) => c.id));
    const preferredLeft =
      variantCompare.leftId && validIds.has(variantCompare.leftId)
        ? variantCompare.leftId
        : groupCards[0].id;
    const preferredRight =
      variantCompare.rightId &&
      validIds.has(variantCompare.rightId) &&
      variantCompare.rightId !== preferredLeft
        ? variantCompare.rightId
        : (groupCards.find((c) => c.id !== preferredLeft)?.id ?? preferredLeft);
    setLeftId(preferredLeft);
    setRightId(preferredRight);
  }, [variantCompare, groupCards]);

  useEffect(() => {
    if (!variantCompare) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        closeVariantCompare();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [variantCompare, closeVariantCompare]);

  const actMap = useMemo(() => new Map((data?.acts ?? []).map((a) => [a.id, a])), [data?.acts]);
  const trackMap = useMemo(
    () => new Map((data?.tracks ?? []).map((t) => [t.id, t])),
    [data?.tracks]
  );
  const charMap = useMemo(
    () => new Map((data?.characters ?? []).map((c) => [c.id, c])),
    [data?.characters]
  );
  const sceneChaptersMap = useMemo(() => {
    const map = new Map<string, Chapter[]>();
    const sortedChaps = [...(data?.chapters ?? [])].sort((a, b) => a.order - b.order);
    for (const ch of sortedChaps) {
      for (const sid of ch.sceneIds) {
        const list = map.get(sid);
        if (list) list.push(ch);
        else map.set(sid, [ch]);
      }
    }
    return map;
  }, [data?.chapters]);

  if (!variantCompare || !data || groupCards.length < 2) return null;

  const leftCard = groupCards.find((c) => c.id === leftId) ?? groupCards[0];
  const rightCard =
    groupCards.find((c) => c.id === rightId) ??
    groupCards.find((c) => c.id !== leftCard.id) ??
    groupCards[0];

  const leftChapters = sceneChaptersMap.get(leftCard.id) ?? [];
  const rightChapters = sceneChaptersMap.get(rightCard.id) ?? [];

  const summarySegments = computeInlineTextDiff(leftCard.summary, rightCard.summary);
  const notesSegments = computeInlineTextDiff(leftCard.notes, rightCard.notes);

  const summaryDiffers = leftCard.summary !== rightCard.summary;
  const notesDiffers = leftCard.notes !== rightCard.notes;

  const leftBeatsSet = new Set(leftCard.beats);
  const rightBeatsSet = new Set(rightCard.beats);
  const maxBeats = Math.max(leftCard.beats.length, rightCard.beats.length);

  const leftCharSet = new Set(leftCard.characterIds);
  const rightCharSet = new Set(rightCard.characterIds);
  const leftChars = leftCard.characterIds
    .map((id) => charMap.get(id))
    .filter((c): c is Character => Boolean(c));
  const rightChars = rightCard.characterIds
    .map((id) => charMap.get(id))
    .filter((c): c is Character => Boolean(c));

  const formatPlacement = (card: PlotCard): string => {
    const act = actMap.get(card.actId)?.name;
    const track = trackMap.get(card.trackId)?.name;
    if (!act && !track) return tr('待安排（游离池）', 'Unassigned (pool)');
    return [act, track].filter(Boolean).join(' · ');
  };

  const handleOpenEdit = (sceneId: string) => {
    closeVariantCompare();
    setInspector({ kind: 'plot', id: sceneId });
  };

  const handleSwap = () => {
    setLeftId(rightCard.id);
    setRightId(leftCard.id);
  };

  const handleCreateAnother = () => {
    const created = createSceneVariant(leftCard.id, { openAfterCreate: false });
    if (created) {
      setRightId(created.id);
    }
  };

  const leftStatusMeta = PLOT_STATUS_MAP[leftCard.status] ?? PLOT_STATUS_MAP.idea;
  const rightStatusMeta = PLOT_STATUS_MAP[rightCard.status] ?? PLOT_STATUS_MAP.idea;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/50 p-3 sm:p-6 backdrop-blur-[3px]"
      onClick={closeVariantCompare}
      role="dialog"
      aria-modal="true"
      aria-label={tr('平行场景对照台', 'Parallel scene comparator')}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="paper-elevated rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div
          className="px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{
                background: 'var(--accent-indigo-soft)',
                color: 'var(--accent-indigo)',
              }}
            >
              <GitCompare className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-serif-editorial font-bold text-sm sm:text-base truncate">
                  {tr('平行场景对照台', 'Parallel scene comparator')}
                </h2>
                <span
                  className="px-2 py-0.5 rounded-full text-[11px] font-medium"
                  style={{
                    background: 'var(--accent-amber-soft)',
                    color: 'var(--accent-amber)',
                  }}
                >
                  {tr(`共 ${groupCards.length} 个平行版本`, `${groupCards.length} parallel versions`)}
                </span>
              </div>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {tr(
                  '同一场戏的多个平行版本并排对照 · 自动高亮细纲、桥段、人物与状态变动中的细微差别',
                  'Side-by-side view of parallel scene versions with inline highlight of subtle differences'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setHighlightDiff((v) => !v)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition"
              style={{
                background: highlightDiff ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
                color: highlightDiff ? 'var(--accent-indigo)' : 'var(--text-muted)',
              }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {highlightDiff
                ? tr('细微差异高亮：开', 'Inline diff: On')
                : tr('细微差异高亮：关', 'Inline diff: Off')}
            </button>

            <button
              type="button"
              onClick={handleCreateAnother}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer transition hover:opacity-90"
              style={{
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-ink)',
              }}
              title={tr('基于左侧场景再派生一个平行版本', 'Fork another parallel version from left scene')}
            >
              <CopyPlus className="w-3.5 h-3.5" />
              {tr('派生平行版', 'Fork parallel version')}
            </button>

            <button
              type="button"
              onClick={closeVariantCompare}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
              title={tr('关闭 (Esc)', 'Close (Esc)')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* All Variants Strip + Left/Right Selector */}
        <div
          className="px-5 py-3 border-b space-y-2.5 shrink-0"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-canvas)' }}
        >
          {groupCards.length > 2 && (
            <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
              <span style={{ color: 'var(--text-faint)' }}>
                {tr('同组平行版本：', 'Parallel versions in group:')}
              </span>
              {groupCards.map((c) => {
                const isL = c.id === leftCard.id;
                const isR = c.id === rightCard.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      if (!isL && !isR) setRightId(c.id);
                    }}
                    className="px-2 py-0.5 rounded-full font-medium cursor-pointer transition"
                    style={{
                      background: isL
                        ? 'var(--accent-indigo-soft)'
                        : isR
                          ? 'var(--accent-vermilion-soft)'
                          : 'var(--bg-surface)',
                      color: isL
                        ? 'var(--accent-indigo)'
                        : isR
                          ? 'var(--accent-vermilion)'
                          : 'var(--text-muted)',
                      border: '1px solid var(--border-ink)',
                    }}
                  >
                    {c.variantLabel || c.title}
                    {isL ? tr('（左）', ' (L)') : isR ? tr('（右）', ' (R)') : ''}
                  </button>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-2.5 items-center">
            {/* Left Picker */}
            <div
              className="p-2.5 rounded-xl flex items-center gap-2"
              style={{
                background: 'var(--accent-indigo-soft)',
                border: '1px solid var(--accent-indigo)',
              }}
            >
              <span
                className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded shrink-0"
                style={{ background: 'var(--accent-indigo)', color: '#fff' }}
              >
                {tr('左侧', 'Left')}
              </span>
              <select
                value={leftCard.id}
                onChange={(e) => setLeftId(e.target.value)}
                className="flex-1 min-w-0 bg-transparent text-xs font-semibold outline-none cursor-pointer"
                style={{ color: 'var(--text-ink)' }}
              >
                {groupCards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.variantLabel ? `[${c.variantLabel}] ${c.title}` : c.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => handleOpenEdit(leftCard.id)}
                className="px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0 hover:bg-black/5"
                style={{ color: 'var(--accent-indigo)' }}
              >
                <ExternalLink className="w-3 h-3" />
                {tr('编辑', 'Edit')}
              </button>
            </div>

            {/* Swap */}
            <button
              type="button"
              onClick={handleSwap}
              className="p-2 rounded-xl hover:bg-[var(--bg-hover)] cursor-pointer justify-self-center"
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-muted)',
              }}
              title={tr('交换左右对照', 'Swap left and right')}
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>

            {/* Right Picker */}
            <div
              className="p-2.5 rounded-xl flex items-center gap-2"
              style={{
                background: 'var(--accent-vermilion-soft)',
                border: '1px solid var(--accent-vermilion)',
              }}
            >
              <span
                className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded shrink-0"
                style={{ background: 'var(--accent-vermilion)', color: '#fff' }}
              >
                {tr('右侧', 'Right')}
              </span>
              <select
                value={rightCard.id}
                onChange={(e) => setRightId(e.target.value)}
                className="flex-1 min-w-0 bg-transparent text-xs font-semibold outline-none cursor-pointer"
                style={{ color: 'var(--text-ink)' }}
              >
                {groupCards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.variantLabel ? `[${c.variantLabel}] ${c.title}` : c.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => handleOpenEdit(rightCard.id)}
                className="px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0 hover:bg-black/5"
                style={{ color: 'var(--accent-vermilion)' }}
              >
                <ExternalLink className="w-3 h-3" />
                {tr('编辑', 'Edit')}
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Comparison Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5" style={{ background: 'var(--bg-canvas)' }}>
          {/* 1. Variant Label & Placement Meta */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {[
              {
                card: leftCard,
                chapters: leftChapters,
                statusMeta: leftStatusMeta,
                accent: 'var(--accent-indigo)',
              },
              {
                card: rightCard,
                chapters: rightChapters,
                statusMeta: rightStatusMeta,
                accent: 'var(--accent-vermilion)',
              },
            ].map(({ card, chapters, statusMeta, accent }, idx) => (
              <div
                key={`${idx}-${card.id}`}
                className="paper-surface rounded-xl p-3.5 space-y-2 text-xs"
                style={{ borderTop: `3px solid ${accent}` }}
              >
                <div className="flex items-center gap-2">
                  <Layers className="w-3.5 h-3.5 shrink-0" style={{ color: accent }} />
                  <input
                    value={card.variantLabel ?? ''}
                    onChange={(e) =>
                      updatePlotCard(card.id, { variantLabel: e.target.value })
                    }
                    placeholder={tr(
                      '输入平行版本标注（如：初次循环 / 沈砚视角…）',
                      'Parallel version label (e.g., First loop / POV B…)'
                    )}
                    className="flex-1 px-2 py-1 rounded-md text-xs font-semibold outline-none"
                    style={{
                      background: 'var(--bg-canvas)',
                      border: '1px solid var(--border-ink)',
                      color: 'var(--text-ink)',
                    }}
                  />
                  <span
                    className={`px-2 py-0.5 rounded text-[10.5px] font-medium shrink-0 ${statusMeta.badgeClass}`}
                  >
                    {getPlotStatusLabel(card.status, locale)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  <span>{formatPlacement(card)}</span>
                  {card.timeLabel && <span>· {card.timeLabel}</span>}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <BookMarked className="w-3 h-3 shrink-0" style={{ color: 'var(--text-faint)' }} />
                  {chapters.length > 0 ? (
                    chapters.map((ch) => (
                      <span
                        key={ch.id}
                        className="px-1.5 py-0.5 rounded text-[10.5px] font-medium"
                        style={{
                          background: 'var(--bg-subtle)',
                          color: 'var(--text-ink)',
                        }}
                      >
                        {ch.title}
                      </span>
                    ))
                  ) : (
                    <span style={{ color: 'var(--text-faint)' }}>
                      {tr('尚未编入章节', 'Not assigned to any chapter')}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </section>

          {/* 2. Summary Inline Diff */}
          <section className="paper-surface rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="font-serif-editorial font-semibold text-xs">
                {tr('场景细纲对照', 'Scene outline comparison')}
              </h3>
              <span
                className="text-[11px] font-medium"
                style={{
                  color: summaryDiffers ? 'var(--accent-vermilion)' : 'var(--accent-sage)',
                }}
              >
                {summaryDiffers
                  ? tr('存在细微差异', 'Differences detected')
                  : tr('细纲完全一致', 'Identical')}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div
                className="p-3 rounded-lg whitespace-pre-wrap leading-relaxed"
                style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
              >
                {leftCard.summary ? (
                  highlightDiff && summaryDiffers ? (
                    renderDiffText(summarySegments, 'left')
                  ) : (
                    leftCard.summary
                  )
                ) : (
                  <span style={{ color: 'var(--text-faint)' }}>{tr('（空）', '(Empty)')}</span>
                )}
              </div>
              <div
                className="p-3 rounded-lg whitespace-pre-wrap leading-relaxed"
                style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
              >
                {rightCard.summary ? (
                  highlightDiff && summaryDiffers ? (
                    renderDiffText(summarySegments, 'right')
                  ) : (
                    rightCard.summary
                  )
                ) : (
                  <span style={{ color: 'var(--text-faint)' }}>{tr('（空）', '(Empty)')}</span>
                )}
              </div>
            </div>
          </section>

          {/* 3. Key Beats Side-by-Side */}
          {maxBeats > 0 && (
            <section className="paper-surface rounded-xl p-4 space-y-2.5">
              <h3 className="font-serif-editorial font-semibold text-xs">
                {tr('关键桥段对照', 'Key beats comparison')}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="space-y-1.5">
                  {leftCard.beats.length === 0 ? (
                    <div className="p-2.5 rounded-lg text-center" style={{ color: 'var(--text-faint)', background: 'var(--bg-canvas)' }}>
                      {tr('暂无桥段', 'No beats')}
                    </div>
                  ) : (
                    leftCard.beats.map((b, i) => {
                      const unique = !rightBeatsSet.has(b);
                      return (
                        <div
                          key={i}
                          className="p-2 rounded-lg flex items-start gap-2"
                          style={{
                            background:
                              highlightDiff && unique
                                ? 'var(--accent-indigo-soft)'
                                : 'var(--bg-canvas)',
                            border:
                              highlightDiff && unique
                                ? '1px solid var(--accent-indigo)'
                                : '1px solid var(--border-ink)',
                          }}
                        >
                          <span className="font-mono-code text-[10.5px] opacity-60">{i + 1}.</span>
                          <span className="flex-1 leading-relaxed">{b}</span>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="space-y-1.5">
                  {rightCard.beats.length === 0 ? (
                    <div className="p-2.5 rounded-lg text-center" style={{ color: 'var(--text-faint)', background: 'var(--bg-canvas)' }}>
                      {tr('暂无桥段', 'No beats')}
                    </div>
                  ) : (
                    rightCard.beats.map((b, i) => {
                      const unique = !leftBeatsSet.has(b);
                      return (
                        <div
                          key={i}
                          className="p-2 rounded-lg flex items-start gap-2"
                          style={{
                            background:
                              highlightDiff && unique
                                ? 'var(--accent-vermilion-soft)'
                                : 'var(--bg-canvas)',
                            border:
                              highlightDiff && unique
                                ? '1px solid var(--accent-vermilion)'
                                : '1px solid var(--border-ink)',
                          }}
                        >
                          <span className="font-mono-code text-[10.5px] opacity-60">{i + 1}.</span>
                          <span className="flex-1 leading-relaxed">{b}</span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </section>
          )}

          {/* 4. Characters & State Changes */}
          {(leftChars.length > 0 ||
            rightChars.length > 0 ||
            (leftCard.stateChanges ?? []).length > 0 ||
            (rightCard.stateChanges ?? []).length > 0) && (
            <section className="paper-surface rounded-xl p-4 space-y-2.5">
              <h3 className="font-serif-editorial font-semibold text-xs flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
                {tr('出场人物与状态变动对照', 'Characters & state changes')}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {[
                  {
                    chars: leftChars,
                    otherSet: rightCharSet,
                    changes: leftCard.stateChanges ?? [],
                    highlightBg: 'var(--accent-indigo-soft)',
                    highlightColor: 'var(--accent-indigo)',
                  },
                  {
                    chars: rightChars,
                    otherSet: leftCharSet,
                    changes: rightCard.stateChanges ?? [],
                    highlightBg: 'var(--accent-vermilion-soft)',
                    highlightColor: 'var(--accent-vermilion)',
                  },
                ].map((side, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-lg space-y-2"
                    style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                  >
                    <div className="flex flex-wrap gap-1.5">
                      {side.chars.length === 0 ? (
                        <span style={{ color: 'var(--text-faint)' }}>
                          {tr('未标记出场人物', 'No characters linked')}
                        </span>
                      ) : (
                        side.chars.map((ch) => {
                          const unique = !side.otherSet.has(ch.id);
                          return (
                            <span
                              key={ch.id}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
                              style={{
                                background:
                                  highlightDiff && unique ? side.highlightBg : 'var(--bg-surface)',
                                color:
                                  highlightDiff && unique ? side.highlightColor : 'var(--text-ink)',
                                border:
                                  highlightDiff && unique
                                    ? `1px solid ${side.highlightColor}`
                                    : '1px solid var(--border-ink)',
                              }}
                            >
                              <span
                                className="w-2 h-2 rounded-full"
                                style={{ background: ch.color }}
                              />
                              {ch.name}
                              {unique && highlightDiff ? tr('（独有）', ' (only)') : ''}
                            </span>
                          );
                        })
                      )}
                    </div>

                    {side.changes.length > 0 && (
                      <div className="space-y-1 pt-1.5 border-t" style={{ borderColor: 'var(--border-ink)' }}>
                        {side.changes.map((sc) => {
                          const ch = charMap.get(sc.characterId);
                          return (
                            <div key={sc.id} className="text-[11px]">
                              <span className="font-semibold">{ch?.name ?? '?'}</span>
                              <span className="mx-1 opacity-60">[{sc.category}]</span>
                              <span style={{ color: 'var(--text-muted)' }}>{sc.detail}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 5. Author Notes Inline Diff */}
          {(leftCard.notes || rightCard.notes) && (
            <section className="paper-surface rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-serif-editorial font-semibold text-xs">
                  {tr('作者备注对照', 'Author notes comparison')}
                </h3>
                <span
                  className="text-[11px] font-medium"
                  style={{
                    color: notesDiffers ? 'var(--accent-vermilion)' : 'var(--accent-sage)',
                  }}
                >
                  {notesDiffers ? tr('存在差异', 'Differs') : tr('一致', 'Identical')}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div
                  className="p-3 rounded-lg whitespace-pre-wrap leading-relaxed"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                >
                  {leftCard.notes ? (
                    highlightDiff && notesDiffers ? (
                      renderDiffText(notesSegments, 'left')
                    ) : (
                      leftCard.notes
                    )
                  ) : (
                    <span style={{ color: 'var(--text-faint)' }}>{tr('（空）', '(Empty)')}</span>
                  )}
                </div>
                <div
                  className="p-3 rounded-lg whitespace-pre-wrap leading-relaxed"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                >
                  {rightCard.notes ? (
                    highlightDiff && notesDiffers ? (
                      renderDiffText(notesSegments, 'right')
                    ) : (
                      rightCard.notes
                    )
                  ) : (
                    <span style={{ color: 'var(--text-faint)' }}>{tr('（空）', '(Empty)')}</span>
                  )}
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
