import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  ArrowRight,
  BookMarked,
  BookOpen,
  Clock,
  Flag,
  GitCompare,
  Layers,
  ListChecks,
  StickyNote,
  Users,
} from 'lucide-react';
import {
  FORESHADOWING_KIND_MAP,
  PLOT_STATUS_MAP,
  OFFSCREEN_NODE_STYLE,
  getForeshadowingKindLabel,
  getPlotStatusLabel,
  isOffscreenPlotCard,
} from '../../lib/storyConstants';
import { useI18n } from '../../store/SettingsContext';
import type {
  Chapter,
  Character,
  ForeshadowingKind,
  NovelData,
  PlotCard,
  WorldEntry,
} from '../../types/novel';
import { MentionRichText } from '../MentionField';

const PREVIEW_TARGET_WIDTH = 380;
const PREVIEW_MIN_SIDE_WIDTH = 300;
const PREVIEW_MAX_HEIGHT = 520;
const PREVIEW_GAP = 10;
const PREVIEW_MARGIN = 12;
const DEFAULT_OPEN_DELAY_MS = 340;
const DEFAULT_CLOSE_DELAY_MS = 140;

let activePreviewCloser: (() => void) | null = null;

function isCoarseOrNoHoverDevice(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(hover: none), (pointer: coarse)').matches;
}

export interface SceneHoverPreviewPosition {
  left: number;
  width: number;
  maxHeight: number;
  placement: 'right' | 'left' | 'below' | 'above';
  top?: number;
  bottom?: number;
}

export function computeSceneHoverPreviewPosition(
  rect: DOMRect,
  portalTarget: Element,
  measuredHeight?: number
): SceneHoverPreviewPosition {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isBodyTarget = portalTarget === document.body;
  const containerRect = isBodyTarget ? null : portalTarget.getBoundingClientRect();

  // Compute intersection of browser viewport and `.inkbranch-obsidian-root` (which clips overflow).
  const visibleLeft = containerRect ? Math.max(0, containerRect.left) : 0;
  const visibleTop = containerRect ? Math.max(0, containerRect.top) : 0;
  const visibleRight = containerRect ? Math.min(vw, containerRect.right) : vw;
  const visibleBottom = containerRect ? Math.min(vh, containerRect.bottom) : vh;

  const visibleWidth = Math.max(0, visibleRight - visibleLeft);
  const visibleHeight = Math.max(0, visibleBottom - visibleTop);

  // `.inkbranch-obsidian-root` establishes a containing block for `position: fixed` descendants.
  const originLeft = containerRect ? containerRect.left : 0;
  const originTop = containerRect ? containerRect.top : 0;
  const originBottom = containerRect ? containerRect.bottom : vh;

  const baseWidth = Math.max(0, Math.min(PREVIEW_TARGET_WIDTH, visibleWidth - PREVIEW_MARGIN * 2));
  const maxHeight = Math.max(
    160,
    Math.min(PREVIEW_MAX_HEIGHT, Math.floor(vh * 0.78), visibleHeight - PREVIEW_MARGIN * 2)
  );

  const spaceRight = visibleRight - PREVIEW_MARGIN - (rect.right + PREVIEW_GAP);
  const spaceLeft = rect.left - PREVIEW_GAP - (visibleLeft + PREVIEW_MARGIN);

  const clampSideTop = (effectiveMaxHeight: number): number => {
    const expectedH =
      measuredHeight && measuredHeight > 0
        ? Math.min(measuredHeight, effectiveMaxHeight)
        : Math.min(340, effectiveMaxHeight);
    const minTop = visibleTop + PREVIEW_MARGIN;
    const maxTop = Math.max(minTop, visibleBottom - PREVIEW_MARGIN - expectedH);
    const viewportTop = Math.min(Math.max(rect.top, minTop), maxTop);
    return viewportTop - originTop;
  };

  // Priority 1: Right of card
  if (spaceRight >= baseWidth) {
    return {
      left: rect.right + PREVIEW_GAP - originLeft,
      top: clampSideTop(maxHeight),
      width: baseWidth,
      maxHeight,
      placement: 'right',
    };
  }

  // Priority 2: Left of card
  if (spaceLeft >= baseWidth) {
    return {
      left: rect.left - PREVIEW_GAP - baseWidth - originLeft,
      top: clampSideTop(maxHeight),
      width: baseWidth,
      maxHeight,
      placement: 'left',
    };
  }

  // Priority 3: Narrower side placement if still comfortably readable
  if (spaceRight >= PREVIEW_MIN_SIDE_WIDTH && spaceRight >= spaceLeft) {
    const width = Math.min(baseWidth, spaceRight);
    return {
      left: rect.right + PREVIEW_GAP - originLeft,
      top: clampSideTop(maxHeight),
      width,
      maxHeight,
      placement: 'right',
    };
  }

  if (spaceLeft >= PREVIEW_MIN_SIDE_WIDTH) {
    const width = Math.min(baseWidth, spaceLeft);
    return {
      left: rect.left - PREVIEW_GAP - width - originLeft,
      top: clampSideTop(maxHeight),
      width,
      maxHeight,
      placement: 'left',
    };
  }

  // Priority 4: Fallback below / above
  const minViewportLeft = visibleLeft + PREVIEW_MARGIN;
  const maxViewportLeft = Math.max(minViewportLeft, visibleRight - PREVIEW_MARGIN - baseWidth);
  const viewportLeft = Math.min(Math.max(rect.left, minViewportLeft), maxViewportLeft);
  const left = viewportLeft - originLeft;

  const spaceBelow = Math.max(0, visibleBottom - PREVIEW_MARGIN - (rect.bottom + PREVIEW_GAP));
  const spaceAbove = Math.max(0, rect.top - PREVIEW_GAP - (visibleTop + PREVIEW_MARGIN));

  if (spaceBelow >= 220 || spaceBelow >= spaceAbove) {
    const viewportTop = Math.max(visibleTop + PREVIEW_MARGIN, rect.bottom + PREVIEW_GAP);
    const availBelow = Math.max(120, visibleBottom - PREVIEW_MARGIN - viewportTop);
    return {
      left,
      top: viewportTop - originTop,
      width: baseWidth,
      maxHeight: Math.min(maxHeight, availBelow),
      placement: 'below',
    };
  }

  const viewportBottom = Math.min(visibleBottom - PREVIEW_MARGIN, rect.top - PREVIEW_GAP);
  const availAbove = Math.max(120, viewportBottom - (visibleTop + PREVIEW_MARGIN));
  return {
    left,
    bottom: originBottom - viewportBottom,
    width: baseWidth,
    maxHeight: Math.min(maxHeight, availAbove),
    placement: 'above',
  };
}

export interface SceneHoverPreviewCardProps {
  card: PlotCard;
  data: NovelData;
  onOpenScene?: (cardId: string) => void;
  onNavigateEntity?: (target: { kind: 'character' | 'world'; id: string }) => void;
  onClose?: () => void;
}

interface LinkedForeshadowingItem {
  id: string;
  threadTitle: string;
  threadColor: string;
  kind: ForeshadowingKind;
  note: string;
}

interface LinkedStateChangeItem {
  id: string;
  kind: 'character' | 'world';
  entityName: string;
  entityColor: string;
  category: string;
  detail: string;
}

export const SceneHoverPreviewCard: React.FC<SceneHoverPreviewCardProps> = ({
  card,
  data,
  onOpenScene,
  onNavigateEntity,
  onClose,
}) => {
  const { locale, tr } = useI18n();

  const resolved = useMemo(() => {
    const act = data.acts.find((a) => a.id === card.actId) ?? null;
    const track = data.tracks.find((t) => t.id === card.trackId) ?? null;
    const isUnassigned = !act || !track;

    const chapters: Chapter[] = [...(data.chapters ?? [])]
      .sort((a, b) => a.order - b.order)
      .filter((ch) => ch.sceneIds.includes(card.id));

    const charMap = new Map<string, Character>(data.characters.map((c) => [c.id, c]));
    const worldMap = new Map<string, WorldEntry>(data.worldEntries.map((w) => [w.id, w]));

    const characters: Character[] = [];
    const seenChars = new Set<string>();
    for (const cid of card.characterIds) {
      if (seenChars.has(cid)) continue;
      const ch = charMap.get(cid);
      if (ch) {
        seenChars.add(cid);
        characters.push(ch);
      }
    }

    const worldEntries: WorldEntry[] = [];
    const seenWorld = new Set<string>();
    for (const wid of card.worldIds) {
      if (seenWorld.has(wid)) continue;
      const w = worldMap.get(wid);
      if (w) {
        seenWorld.add(wid);
        worldEntries.push(w);
      }
    }

    const foreshadowings: LinkedForeshadowingItem[] = [];
    for (const thread of data.foreshadowings ?? []) {
      for (const m of thread.milestones) {
        if (m.sceneId === card.id) {
          foreshadowings.push({
            id: `${thread.id}::${m.id}`,
            threadTitle: thread.title,
            threadColor: thread.color,
            kind: m.kind,
            note: m.note,
          });
        }
      }
    }

    const stateChanges: LinkedStateChangeItem[] = [
      ...(card.stateChanges ?? []).map((sc) => {
        const ch = charMap.get(sc.characterId);
        return {
          id: sc.id,
          kind: 'character' as const,
          entityName: ch?.name ?? tr('未知角色', 'Unknown'),
          entityColor: ch?.color ?? 'var(--text-faint)',
          category: sc.category,
          detail: sc.detail,
        };
      }),
      ...(card.worldStateChanges ?? []).map((wsc) => {
        const w = worldMap.get(wsc.worldId);
        return {
          id: wsc.id,
          kind: 'world' as const,
          entityName: w?.title ?? tr('未知设定', 'Unknown lore'),
          entityColor: 'var(--accent-amber)',
          category: wsc.category,
          detail: wsc.detail,
        };
      }),
    ];

    const beats = card.beats.map((b) => b.trim()).filter(Boolean);
    const tags = card.tags.map((t) => t.trim()).filter(Boolean);

    return {
      act,
      track,
      isUnassigned,
      chapters,
      characters,
      worldEntries,
      foreshadowings,
      stateChanges,
      beats,
      tags,
    };
  }, [card, data, tr]);

  const statusMeta = PLOT_STATUS_MAP[card.status];
  const statusLabel = getPlotStatusLabel(card.status, locale);
  const accentColor = resolved.track?.color || 'var(--accent-amber)';
  const hasSummary = Boolean(card.summary.trim());
  const hasNotes = Boolean(card.notes.trim());
  const isOffscreen = isOffscreenPlotCard(card);
  const hasLinkedInfo =
    resolved.characters.length > 0 ||
    resolved.worldEntries.length > 0 ||
    resolved.foreshadowings.length > 0 ||
    resolved.stateChanges.length > 0;
  const hasAnyBody = hasSummary || resolved.beats.length > 0 || hasNotes || hasLinkedInfo;

  return (
    <div
      className="flex flex-col max-h-[inherit] text-left select-text"
      style={{ color: 'var(--text-ink)' }}
    >
      {/* Track Accent Strip */}
      <div
        className="h-1 w-full shrink-0"
        style={{
          background: accentColor,
          opacity: resolved.isUnassigned ? 0.75 : 1,
        }}
      />

      {/* Header */}
      <div
        className="px-3.5 pt-3 pb-2.5 border-b shrink-0 space-y-2"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-elevated)' }}
      >
        <div className="flex items-start justify-between gap-2">
          <h4
            className={`font-serif-editorial font-bold text-[15px] leading-snug break-words min-w-0 flex-1 ${
              card.status === 'cut' ? 'line-through opacity-60' : ''
            }`}
          >
            {card.title || tr('未命名场景', 'Untitled scene')}
          </h4>
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium shrink-0"
            style={{
              background: 'var(--bg-subtle)',
              color: statusMeta?.dotColor || 'var(--text-muted)',
            }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ background: statusMeta?.dotColor || 'var(--text-muted)' }}
            />
            {statusLabel}
          </span>
        </div>

        {/* Location / Track / Time / Chapter Badges */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {resolved.isUnassigned ? (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-medium"
              style={{
                background: 'var(--bg-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              {tr('自由节点', 'Free node')}
            </span>
          ) : (
            <>
              {resolved.act && (
                <span
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded"
                  style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                >
                  <Layers className="w-2.5 h-2.5 shrink-0" />
                  <span>{resolved.act.name}</span>
                </span>
              )}
              {resolved.track && (
                <span
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded"
                  style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: resolved.track.color }}
                  />
                  <span>{resolved.track.name}</span>
                </span>
              )}
            </>
          )}

          {isOffscreen && (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-medium whitespace-nowrap shrink-0"
              style={{
                background: OFFSCREEN_NODE_STYLE.softBg,
                color: OFFSCREEN_NODE_STYLE.color,
              }}
              title={tr(
                '幕后发生、不直接写进正文，仍参与因果与伏笔追踪',
                'Happens offscreen; still tracked for causality and clues'
              )}
            >
              <span>{tr('幕后暗线', 'Offscreen')}</span>
            </span>
          )}

          {card.timeLabel && (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded"
              style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
            >
              <Clock className="w-2.5 h-2.5 shrink-0" />
              <span>{card.timeLabel}</span>
            </span>
          )}

          {card.variantLabel && (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-medium"
              style={{
                background: 'var(--accent-amber-soft)',
                color: 'var(--accent-amber)',
              }}
            >
              <GitCompare className="w-2.5 h-2.5 shrink-0" />
              <span>{card.variantLabel}</span>
            </span>
          )}

          {resolved.chapters.map((ch) => (
            <span
              key={ch.id}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-medium"
              style={{
                background: 'var(--accent-indigo-soft)',
                color: 'var(--accent-indigo)',
              }}
            >
              <BookMarked className="w-2.5 h-2.5 shrink-0" />
              <span>{ch.title}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 py-3 space-y-3">
        {!hasAnyBody && (
          <div className="text-xs italic py-2" style={{ color: 'var(--text-faint)' }}>
            {tr(
              '暂无细纲、桥段或关联设定，可打开场景工作台补充内容。',
              'No summary, beats, or links yet. Open the scene workbench to add details.'
            )}
          </div>
        )}

        {/* Full Summary (unclamped) */}
        {hasSummary && (
          <section className="space-y-1">
            <div
              className="text-[10.5px] font-semibold tracking-wide uppercase"
              style={{ color: 'var(--text-faint)' }}
            >
              {tr('细纲概要', 'Summary')}
            </div>
            <div
              className="text-[12.5px] leading-relaxed whitespace-pre-wrap break-words"
              style={{ color: 'var(--text-ink)' }}
            >
              <MentionRichText text={card.summary} />
            </div>
          </section>
        )}

        {/* Full Beats List */}
        {resolved.beats.length > 0 && (
          <section
            className={`space-y-1.5 ${hasSummary ? 'pt-2.5 border-t' : ''}`}
            style={{ borderColor: 'var(--border-ink)' }}
          >
            <div
              className="flex items-center gap-1 text-[10.5px] font-semibold tracking-wide uppercase"
              style={{ color: 'var(--text-faint)' }}
            >
              <ListChecks className="w-3 h-3" />
              <span>
                {tr(`关键桥段 (${resolved.beats.length})`, `Beats (${resolved.beats.length})`)}
              </span>
            </div>
            <ol className="space-y-1.5">
              {resolved.beats.map((beat, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 text-[12px] leading-relaxed"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span
                    className="font-mono-code text-[10.5px] font-semibold px-1.5 py-0.2 rounded shrink-0 mt-0.5"
                    style={{ background: 'var(--bg-subtle)', color: 'var(--text-faint)' }}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                    <MentionRichText text={beat} />
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* Notes */}
        {hasNotes && (
          <section
            className={`space-y-1 ${hasSummary || resolved.beats.length > 0 ? 'pt-2.5 border-t' : ''}`}
            style={{ borderColor: 'var(--border-ink)' }}
          >
            <div
              className="flex items-center gap-1 text-[10.5px] font-semibold tracking-wide uppercase"
              style={{ color: 'var(--text-faint)' }}
            >
              <StickyNote className="w-3 h-3" />
              <span>{tr('备注', 'Notes')}</span>
            </div>
            <div
              className="text-[12px] leading-relaxed whitespace-pre-wrap break-words rounded-lg px-2.5 py-2"
              style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
            >
              <MentionRichText text={card.notes} />
            </div>
          </section>
        )}

        {/* Linked Info: Characters, World Entries, Foreshadowings, State Changes */}
        {hasLinkedInfo && (
          <section
            className={`space-y-2.5 ${
              hasSummary || resolved.beats.length > 0 || hasNotes ? 'pt-2.5 border-t' : ''
            }`}
            style={{ borderColor: 'var(--border-ink)' }}
          >
            {/* Characters */}
            {resolved.characters.length > 0 && (
              <div className="space-y-1">
                <div
                  className="flex items-center gap-1 text-[10.5px] font-semibold"
                  style={{ color: 'var(--text-faint)' }}
                >
                  <Users className="w-3 h-3" />
                  <span>
                    {tr(
                      `出场人物 (${resolved.characters.length})`,
                      `Characters (${resolved.characters.length})`
                    )}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {resolved.characters.map((ch) =>
                    onNavigateEntity ? (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onClose?.();
                          onNavigateEntity({ kind: 'character', id: ch.id });
                        }}
                        className="ink-dot-chip cursor-pointer hover:opacity-85 transition"
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: ch.color }}
                        />
                        <span>{ch.name}</span>
                      </button>
                    ) : (
                      <span key={ch.id} className="ink-dot-chip">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: ch.color }}
                        />
                        <span>{ch.name}</span>
                      </span>
                    )
                  )}
                </div>
              </div>
            )}

            {/* World Entries */}
            {resolved.worldEntries.length > 0 && (
              <div className="space-y-1">
                <div
                  className="flex items-center gap-1 text-[10.5px] font-semibold"
                  style={{ color: 'var(--text-faint)' }}
                >
                  <BookOpen className="w-3 h-3" />
                  <span>
                    {tr(
                      `关联设定 (${resolved.worldEntries.length})`,
                      `World entries (${resolved.worldEntries.length})`
                    )}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {resolved.worldEntries.map((w) =>
                    onNavigateEntity ? (
                      <button
                        key={w.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onClose?.();
                          onNavigateEntity({ kind: 'world', id: w.id });
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] cursor-pointer hover:opacity-85 transition"
                        style={{ background: 'var(--bg-subtle)', color: 'var(--text-ink)' }}
                      >
                        <BookOpen className="w-2.5 h-2.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
                        <span>{w.title}</span>
                      </button>
                    ) : (
                      <span
                        key={w.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px]"
                        style={{ background: 'var(--bg-subtle)', color: 'var(--text-ink)' }}
                      >
                        <BookOpen className="w-2.5 h-2.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
                        <span>{w.title}</span>
                      </span>
                    )
                  )}
                </div>
              </div>
            )}

            {/* Foreshadowings */}
            {resolved.foreshadowings.length > 0 && (
              <div className="space-y-1">
                <div
                  className="flex items-center gap-1 text-[10.5px] font-semibold"
                  style={{ color: 'var(--accent-vermilion)' }}
                >
                  <Flag className="w-3 h-3" />
                  <span>
                    {tr(
                      `关联伏笔 (${resolved.foreshadowings.length})`,
                      `Foreshadowing (${resolved.foreshadowings.length})`
                    )}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {resolved.foreshadowings.map((f) => {
                    const kindMeta = FORESHADOWING_KIND_MAP[f.kind];
                    const kindLabel = getForeshadowingKindLabel(f.kind, locale);
                    return (
                      <div
                        key={f.id}
                        className="text-[11.5px] leading-relaxed rounded-lg px-2 py-1.5"
                        style={{ background: 'var(--bg-subtle)' }}
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className="px-1.5 py-0.2 rounded text-[10px] font-semibold text-white shrink-0"
                            style={{ background: kindMeta?.color || 'var(--accent-vermilion)' }}
                          >
                            {kindLabel}
                          </span>
                          <span className="font-medium break-words">{f.threadTitle}</span>
                        </div>
                        {f.note && (
                          <div
                            className="text-[11px] mt-0.5 whitespace-pre-wrap break-words"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {f.note}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* State Changes */}
            {resolved.stateChanges.length > 0 && (
              <div className="space-y-1">
                <div
                  className="flex items-center gap-1 text-[10.5px] font-semibold"
                  style={{ color: 'var(--accent-indigo)' }}
                >
                  <Activity className="w-3 h-3" />
                  <span>
                    {tr(
                      `本场状态变动 (${resolved.stateChanges.length})`,
                      `State changes (${resolved.stateChanges.length})`
                    )}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {resolved.stateChanges.map((sc) => (
                    <div
                      key={sc.id}
                      className="text-[11.5px] leading-relaxed rounded-lg px-2 py-1.5"
                      style={{ background: 'var(--bg-subtle)' }}
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {sc.kind === 'world' ? (
                          <BookOpen
                            className="w-2.5 h-2.5 shrink-0"
                            style={{ color: 'var(--accent-amber)' }}
                          />
                        ) : (
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ background: sc.entityColor }}
                          />
                        )}
                        <span className="font-medium">{sc.entityName}</span>
                        <span
                          className="px-1.5 py-0.2 rounded text-[10px] font-medium"
                          style={{
                            background:
                              sc.kind === 'world'
                                ? 'var(--accent-amber-soft)'
                                : 'var(--accent-indigo-soft)',
                            color:
                              sc.kind === 'world'
                                ? 'var(--accent-amber)'
                                : 'var(--accent-indigo)',
                          }}
                        >
                          {sc.category}
                        </span>
                      </div>
                      {sc.detail && (
                        <div
                          className="text-[11px] mt-0.5 whitespace-pre-wrap break-words"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {sc.detail}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Tags */}
        {resolved.tags.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-1">
            {resolved.tags.map((tag) => (
              <span
                key={tag}
                className="text-[10.5px] px-1.5 py-0.5 rounded"
                style={{ background: 'var(--bg-subtle)', color: 'var(--text-faint)' }}
              >
                #{tag}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Quiet Footer Action Bar */}
      {onOpenScene && (
        <div
          className="px-3 py-2 border-t shrink-0"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-elevated)' }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose?.();
              onOpenScene(card.id);
            }}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-xs font-medium cursor-pointer transition hover:opacity-90"
            style={{ background: 'var(--bg-subtle)', color: 'var(--accent-indigo)' }}
          >
            <span>{tr('打开场景工作台编辑', 'Open in scene workbench')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

export interface UseSceneHoverPreviewOptions {
  card: PlotCard;
  data: NovelData | null | undefined;
  disabled?: boolean;
  openDelay?: number;
  closeDelay?: number;
  onOpenScene?: (cardId: string) => void;
  onNavigateEntity?: (target: { kind: 'character' | 'world'; id: string }) => void;
}

export interface SceneHoverPreviewController {
  isOpen: boolean;
  open: (anchorEl?: Element | null) => void;
  close: () => void;
  handleMouseEnter: (e?: React.MouseEvent<HTMLElement>) => void;
  handleMouseLeave: () => void;
  triggerProps: {
    ref: React.RefCallback<HTMLElement>;
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => void;
    onMouseLeave: () => void;
    onDragStart: () => void;
    onDragEnd: () => void;
    onPointerDown: () => void;
  };
  portal: React.ReactPortal | null;
}

interface PortalState {
  anchorEl: Element;
  container: Element;
  position: SceneHoverPreviewPosition;
}

export function useSceneHoverPreview({
  card,
  data,
  disabled = false,
  openDelay = DEFAULT_OPEN_DELAY_MS,
  closeDelay = DEFAULT_CLOSE_DELAY_MS,
  onOpenScene,
  onNavigateEntity,
}: UseSceneHoverPreviewOptions): SceneHoverPreviewController {
  const triggerElRef = useRef<HTMLElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const pendingScrollCleanupRef = useRef<(() => void) | null>(null);
  const isDraggingRef = useRef(false);
  const [portalState, setPortalState] = useState<PortalState | null>(null);

  const clearOpenTimer = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (pendingScrollCleanupRef.current) {
      pendingScrollCleanupRef.current();
      pendingScrollCleanupRef.current = null;
    }
  }, []);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const closeImmediately = useCallback(() => {
    clearOpenTimer();
    clearCloseTimer();
    setPortalState(null);
    if (activePreviewCloser === closeImmediately) {
      activePreviewCloser = null;
    }
  }, [clearCloseTimer, clearOpenTimer]);

  const openForElement = useCallback(
    (anchorEl?: Element | null) => {
      if (disabled || !data || isDraggingRef.current || isCoarseOrNoHoverDevice()) {
        return;
      }
      const el = anchorEl ?? triggerElRef.current;
      if (!el || !el.isConnected) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;
      clearOpenTimer();
      clearCloseTimer();
      if (activePreviewCloser && activePreviewCloser !== closeImmediately) {
        activePreviewCloser();
      }
      activePreviewCloser = closeImmediately;
      const container = el.closest('.inkbranch-obsidian-root') ?? document.body;
      const position = computeSceneHoverPreviewPosition(rect, container);
      setPortalState({ anchorEl: el, container, position });
    },
    [clearCloseTimer, clearOpenTimer, closeImmediately, data, disabled]
  );

  const scheduleOpen = useCallback(
    (anchorEl?: Element | null) => {
      if (disabled || !data || isDraggingRef.current || isCoarseOrNoHoverDevice()) {
        return;
      }
      clearCloseTimer();
      if (portalState !== null) {
        return;
      }
      clearOpenTimer();
      const targetEl = anchorEl ?? triggerElRef.current;
      const cancelOnPendingInterrupt = () => {
        clearOpenTimer();
      };
      window.addEventListener('scroll', cancelOnPendingInterrupt, { capture: true, passive: true });
      window.addEventListener('wheel', cancelOnPendingInterrupt, { capture: true, passive: true });
      window.addEventListener('dragstart', cancelOnPendingInterrupt, true);
      pendingScrollCleanupRef.current = () => {
        window.removeEventListener('scroll', cancelOnPendingInterrupt, true);
        window.removeEventListener('wheel', cancelOnPendingInterrupt, true);
        window.removeEventListener('dragstart', cancelOnPendingInterrupt, true);
      };
      openTimerRef.current = window.setTimeout(() => {
        clearOpenTimer();
        openForElement(targetEl);
      }, openDelay);
    },
    [clearCloseTimer, clearOpenTimer, data, disabled, openDelay, openForElement, portalState]
  );

  const scheduleClose = useCallback(() => {
    clearOpenTimer();
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setPortalState(null);
      if (activePreviewCloser === closeImmediately) {
        activePreviewCloser = null;
      }
    }, closeDelay);
  }, [clearCloseTimer, clearOpenTimer, closeDelay, closeImmediately]);

  // Close immediately when disabled or card changes
  useEffect(() => {
    if (disabled) {
      closeImmediately();
    }
  }, [disabled, closeImmediately]);

  useEffect(() => {
    return () => {
      clearOpenTimer();
      clearCloseTimer();
      if (activePreviewCloser === closeImmediately) {
        activePreviewCloser = null;
      }
    };
  }, [clearCloseTimer, clearOpenTimer, closeImmediately]);

  // Measure actual card height on mount and refine vertical clamping for side placements
  useLayoutEffect(() => {
    if (!portalState || !cardRef.current) return;
    if (portalState.position.placement !== 'right' && portalState.position.placement !== 'left') {
      return;
    }
    const measuredHeight = cardRef.current.getBoundingClientRect().height;
    if (!measuredHeight) return;
    const refined = computeSceneHoverPreviewPosition(
      portalState.anchorEl.getBoundingClientRect(),
      portalState.container,
      measuredHeight
    );
    const prev = portalState.position;
    if (
      refined.placement === prev.placement &&
      Math.abs((refined.top ?? 0) - (prev.top ?? 0)) > 1
    ) {
      setPortalState((cur) => (cur ? { ...cur, position: refined } : null));
    }
  }, [portalState, card.id]);

  // Global dismissal listeners while open
  const isOpen = portalState !== null;
  useEffect(() => {
    if (!isOpen) return;

    const handleScroll = (event: Event) => {
      if (
        cardRef.current &&
        event.target instanceof Node &&
        cardRef.current.contains(event.target)
      ) {
        return;
      }
      closeImmediately();
    };

    const handlePointerDown = (event: Event) => {
      if (
        cardRef.current &&
        event.target instanceof Node &&
        cardRef.current.contains(event.target)
      ) {
        return;
      }
      closeImmediately();
    };

    const handleResize = () => {
      closeImmediately();
    };

    const handleDragStart = () => {
      closeImmediately();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeImmediately();
      }
    };

    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('wheel', handleScroll, { capture: true, passive: true });
    window.addEventListener('resize', handleResize);
    window.addEventListener('dragstart', handleDragStart, true);
    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('wheel', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('dragstart', handleDragStart, true);
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, closeImmediately]);

  const setTriggerEl = useCallback((el: HTMLElement | null) => {
    triggerElRef.current = el;
  }, []);

  const handleMouseEnter = useCallback(
    (e?: React.MouseEvent<HTMLElement>) => {
      scheduleOpen(e?.currentTarget ?? triggerElRef.current);
    },
    [scheduleOpen]
  );

  const handleMouseLeave = useCallback(() => {
    scheduleClose();
  }, [scheduleClose]);

  const handleTriggerDragStart = useCallback(() => {
    isDraggingRef.current = true;
    closeImmediately();
  }, [closeImmediately]);

  const handleTriggerDragEnd = useCallback(() => {
    isDraggingRef.current = false;
  }, []);

  const handleTriggerPointerDown = useCallback(() => {
    closeImmediately();
  }, [closeImmediately]);

  const triggerProps = useMemo(
    () => ({
      ref: setTriggerEl,
      onMouseEnter: handleMouseEnter,
      onMouseLeave: handleMouseLeave,
      onDragStart: handleTriggerDragStart,
      onDragEnd: handleTriggerDragEnd,
      onPointerDown: handleTriggerPointerDown,
    }),
    [
      setTriggerEl,
      handleMouseEnter,
      handleMouseLeave,
      handleTriggerDragStart,
      handleTriggerDragEnd,
      handleTriggerPointerDown,
    ]
  );

  const portal =
    portalState && data
      ? createPortal(
          <div
            ref={cardRef}
            role="dialog"
            aria-label={card.title}
            className="fixed z-[110] paper-elevated rounded-xl shadow-2xl pointer-events-auto overflow-hidden flex flex-col max-w-[calc(100vw-24px)]"
            style={{
              left: portalState.position.left,
              ...(portalState.position.placement === 'above'
                ? { bottom: portalState.position.bottom }
                : { top: portalState.position.top }),
              width: portalState.position.width,
              maxHeight: portalState.position.maxHeight,
              border: '1px solid var(--border-strong)',
              boxShadow: 'var(--shadow-float)',
            }}
            onMouseEnter={clearCloseTimer}
            onMouseLeave={scheduleClose}
            onWheel={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <SceneHoverPreviewCard
              card={card}
              data={data}
              onOpenScene={onOpenScene}
              onNavigateEntity={onNavigateEntity}
              onClose={closeImmediately}
            />
          </div>,
          portalState.container
        )
      : null;

  return {
    isOpen,
    open: openForElement,
    close: closeImmediately,
    handleMouseEnter,
    handleMouseLeave,
    triggerProps,
    portal,
  };
}

export interface SceneHoverPreviewTriggerProps {
  card: PlotCard;
  data: NovelData;
  disabled?: boolean;
  onOpenScene?: (cardId: string) => void;
  onNavigateEntity?: (target: { kind: 'character' | 'world'; id: string }) => void;
  className?: string;
  children: React.ReactNode;
}

export const SceneHoverPreviewTrigger: React.FC<SceneHoverPreviewTriggerProps> = ({
  card,
  data,
  disabled = false,
  onOpenScene,
  onNavigateEntity,
  className,
  children,
}) => {
  const { triggerProps, portal } = useSceneHoverPreview({
    card,
    data,
    disabled,
    onOpenScene,
    onNavigateEntity,
  });

  return (
    <>
      <div className={className} {...triggerProps}>
        {children}
      </div>
      {portal}
    </>
  );
};
