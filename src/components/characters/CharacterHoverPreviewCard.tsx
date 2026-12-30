import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Activity, ArrowRight, Link2, Shield, Sparkles } from 'lucide-react';
import { getCharacterStateTimeline } from '../../lib/storyAnalytics';
import { useI18n } from '../../store/SettingsContext';
import type { Character, NovelData } from '../../types/novel';
import { MentionRichText } from '../MentionField';
import {
  computeSceneHoverPreviewPosition,
  type SceneHoverPreviewPosition,
} from '../scenes/SceneHoverPreviewCard';

const OPEN_DELAY_MS = 300;
const CLOSE_DELAY_MS = 140;

let activeCharPreviewCloser: (() => void) | null = null;

function isCoarseOrNoHoverDevice(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(hover: none), (pointer: coarse)').matches;
}

export interface CharacterHoverPreviewTriggerProps {
  character: Character;
  data: NovelData;
  currentBranch?: string;
  avatarUrl?: string;
  disabled?: boolean;
  onOpenEdit?: () => void;
  onOpenStateEvolution?: () => void;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

export const CharacterHoverPreviewTrigger: React.FC<CharacterHoverPreviewTriggerProps> = ({
  character: ch,
  data,
  currentBranch,
  avatarUrl,
  disabled = false,
  onOpenEdit,
  onOpenStateEvolution,
  className,
  style,
  children,
}) => {
  const { tr } = useI18n();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<SceneHoverPreviewPosition | null>(null);
  const [portalTarget, setPortalTarget] = useState<Element | null>(null);

  const clearTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const closeImmediately = useCallback(() => {
    clearTimers();
    setOpen(false);
    setPosition(null);
    if (activeCharPreviewCloser === closeImmediately) {
      activeCharPreviewCloser = null;
    }
  }, [clearTimers]);

  const computeAndSetPosition = useCallback((measuredHeight?: number) => {
    const el = wrapperRef.current;
    if (!el) return;
    const target = el.closest('.inkbranch-obsidian-root') ?? document.body;
    setPortalTarget(target);
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;
    setPosition(computeSceneHoverPreviewPosition(rect, target, measuredHeight));
  }, []);

  const scheduleOpen = useCallback(() => {
    if (disabled || isCoarseOrNoHoverDevice()) return;
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (open) return;
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
    }
    openTimerRef.current = window.setTimeout(() => {
      openTimerRef.current = null;
      if (activeCharPreviewCloser && activeCharPreviewCloser !== closeImmediately) {
        activeCharPreviewCloser();
      }
      activeCharPreviewCloser = closeImmediately;
      computeAndSetPosition();
      setOpen(true);
    }, OPEN_DELAY_MS);
  }, [closeImmediately, computeAndSetPosition, disabled, open]);

  const scheduleClose = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (!open) return;
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      closeImmediately();
    }, CLOSE_DELAY_MS);
  }, [closeImmediately, open]);

  useEffect(() => {
    if (disabled && (open || openTimerRef.current !== null)) {
      closeImmediately();
    }
  }, [closeImmediately, disabled, open]);

  useEffect(() => {
    return () => {
      clearTimers();
      if (activeCharPreviewCloser === closeImmediately) {
        activeCharPreviewCloser = null;
      }
    };
  }, [clearTimers, closeImmediately]);

  useLayoutEffect(() => {
    if (!open || !cardRef.current) return;
    const h = Math.round(cardRef.current.getBoundingClientRect().height);
    if (h > 0) {
      computeAndSetPosition(h);
    }
  }, [computeAndSetPosition, open, ch.id]);

  // Close on external scroll/resize/Escape/pointerdown
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeImmediately();
    };
    const onResize = () => closeImmediately();
    const onScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && cardRef.current?.contains(target)) return;
      closeImmediately();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [closeImmediately, open]);

  const previewData = useMemo(() => {
    if (!open) return null;
    const charMap = new Map(data.characters.map((c) => [c.id, c]));
    const appearanceCount = data.plotCards.filter((p) => p.characterIds.includes(ch.id)).length;
    const stateCount = getCharacterStateTimeline(ch.id, data).length;

    const charRels = data.relations
      .filter((r) => r.sourceId === ch.id || r.targetId === ch.id)
      .map((r) => {
        const otherId = r.sourceId === ch.id ? r.targetId : r.sourceId;
        const other = charMap.get(otherId);
        return {
          id: r.id,
          otherName: other?.name ?? '?',
          otherColor: other?.color ?? '#6B7280',
          label: r.label,
          color: r.color || '#2B4C7E',
          description: r.description,
        };
      });

    const factionName = ch.faction.trim();
    const factionRels = factionName
      ? (data.factionRelations ?? [])
          .filter(
            (fr) =>
              fr.sourceFaction.trim() === factionName ||
              fr.targetFaction.trim() === factionName
          )
          .map((fr) => ({
            id: fr.id,
            otherFaction:
              fr.sourceFaction.trim() === factionName
                ? fr.targetFaction.trim()
                : fr.sourceFaction.trim(),
            label: fr.label,
            color: fr.color || '#B84333',
            description: fr.description,
          }))
      : [];

    return { appearanceCount, stateCount, charRels, factionRels };
  }, [ch.faction, ch.id, data, open]);

  const effectivePortal = portalTarget ?? (typeof document !== 'undefined' ? document.body : null);

  return (
    <div
      ref={wrapperRef}
      className={className}
      style={style}
      onMouseEnter={scheduleOpen}
      onMouseLeave={scheduleClose}
      onPointerDown={() => {
        if (openTimerRef.current !== null) {
          window.clearTimeout(openTimerRef.current);
          openTimerRef.current = null;
        }
      }}
    >
      {children}

      {open && position && previewData && effectivePortal &&
        createPortal(
          <div
            ref={cardRef}
            role="tooltip"
            className="fixed z-[110] rounded-2xl border overflow-hidden flex flex-col overscroll-contain text-left"
            style={{
              left: position.left,
              top: position.top,
              bottom: position.bottom,
              width: position.width,
              maxHeight: position.maxHeight,
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              boxShadow: 'var(--shadow-float)',
              color: 'var(--text-ink)',
            }}
            onMouseEnter={() => {
              if (closeTimerRef.current !== null) {
                window.clearTimeout(closeTimerRef.current);
                closeTimerRef.current = null;
              }
            }}
            onMouseLeave={scheduleClose}
            onWheel={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              className="px-4 py-3 border-b flex items-center gap-3 shrink-0"
              style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={ch.name}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-full object-cover shrink-0 border-2"
                  style={{ borderColor: ch.color }}
                />
              ) : (
                <div
                  className="w-11 h-11 rounded-full flex items-center justify-center text-white font-serif-editorial font-bold text-base shrink-0"
                  style={{ background: ch.color }}
                >
                  {ch.name.slice(0, 1)}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-serif-editorial font-semibold text-sm truncate">
                    {ch.name}
                  </span>
                  {ch.role && (
                    <span
                      className="px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0"
                      style={{ background: 'var(--bg-subtle)', color: 'var(--text-ink)' }}
                    >
                      {ch.role}
                    </span>
                  )}
                </div>
                <div
                  className="text-[11px] mt-0.5 flex items-center gap-1.5 flex-wrap"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {ch.alias && <span className="truncate">{ch.alias}</span>}
                  {ch.age && <span className="truncate">{ch.age}</span>}
                  {ch.faction && (
                    <span
                      className="px-1.5 py-0.2 rounded text-[10px]"
                      style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                    >
                      {ch.faction}
                    </span>
                  )}
                  <span style={{ color: 'var(--text-faint)' }}>
                    {tr(
                      `出场 ${previewData.appearanceCount} 次`,
                      `${previewData.appearanceCount} scene${previewData.appearanceCount === 1 ? '' : 's'}`
                    )}
                  </span>
                </div>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 text-xs overscroll-contain">
              {/* Branch Fate */}
              {ch.fateInBranch && (
                <div
                  className="p-2.5 rounded-xl border space-y-1"
                  style={{
                    background: 'var(--accent-vermilion-soft)',
                    borderColor: 'color-mix(in srgb, var(--accent-vermilion) 28%, transparent)',
                  }}
                >
                  <div
                    className="flex items-center gap-1.5 text-[10.5px] font-semibold"
                    style={{ color: 'var(--accent-vermilion)' }}
                  >
                    <Sparkles className="w-3 h-3 shrink-0" />
                    <span>{tr('本分支命运结局', 'Branch fate')}</span>
                    {currentBranch && (
                      <span
                        className="ml-auto font-mono-code font-normal text-[10px] opacity-80 truncate max-w-[120px]"
                      >
                        {currentBranch}
                      </span>
                    )}
                  </div>
                  <div className="leading-relaxed" style={{ color: 'var(--text-ink)' }}>
                    <MentionRichText text={ch.fateInBranch} />
                  </div>
                </div>
              )}

              {/* Summary */}
              {ch.summary && (
                <div className="space-y-1">
                  <div className="text-[10.5px] font-semibold" style={{ color: 'var(--text-faint)' }}>
                    {tr('人物简介', 'Summary')}
                  </div>
                  <div className="leading-relaxed" style={{ color: 'var(--text-ink)' }}>
                    <MentionRichText text={ch.summary} />
                  </div>
                </div>
              )}

              {/* Motivation / Flaw / Arc */}
              {(ch.motivation || ch.flaw || ch.arc) && (
                <div
                  className="p-2.5 rounded-xl space-y-1.5 text-[11.5px]"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                >
                  {ch.motivation && (
                    <div>
                      <span className="font-semibold" style={{ color: 'var(--text-muted)' }}>
                        {tr('核心动机：', 'Motivation: ')}
                      </span>
                      <MentionRichText text={ch.motivation} />
                    </div>
                  )}
                  {ch.flaw && (
                    <div>
                      <span className="font-semibold" style={{ color: 'var(--text-muted)' }}>
                        {tr('致命弱点：', 'Flaw: ')}
                      </span>
                      <MentionRichText text={ch.flaw} />
                    </div>
                  )}
                  {ch.arc && (
                    <div>
                      <span className="font-semibold" style={{ color: 'var(--text-muted)' }}>
                        {tr('人物弧光：', 'Arc: ')}
                      </span>
                      <MentionRichText text={ch.arc} />
                    </div>
                  )}
                </div>
              )}

              {/* Notes */}
              {ch.notes && (
                <div
                  className="p-2.5 rounded-xl space-y-1 text-[11.5px]"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                >
                  <div className="text-[10.5px] font-semibold" style={{ color: 'var(--text-faint)' }}>
                    {tr('备注', 'Notes')}
                  </div>
                  <div className="leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    <MentionRichText text={ch.notes} />
                  </div>
                </div>
              )}

              {/* Character Relations */}
              {previewData.charRels.length > 0 && (
                <div className="space-y-1.5">
                  <div
                    className="flex items-center gap-1 text-[10.5px] font-semibold"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    <Link2 className="w-3 h-3" />
                    <span>
                      {tr(
                        `人物关系（${previewData.charRels.length}）`,
                        `Relations (${previewData.charRels.length})`
                      )}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {previewData.charRels.map((rel) => (
                      <div
                        key={rel.id}
                        className="flex items-center gap-2 px-2 py-1 rounded-lg text-[11px]"
                        style={{ background: 'var(--bg-subtle)' }}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: rel.otherColor }}
                        />
                        <span className="font-medium shrink-0">{rel.otherName}</span>
                        <span
                          className="px-1.5 py-0.2 rounded text-[10px] text-white shrink-0"
                          style={{ background: rel.color }}
                        >
                          {rel.label || tr('关系', 'Link')}
                        </span>
                        {rel.description && (
                          <span className="truncate text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                            {rel.description}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Faction Relations */}
              {previewData.factionRels.length > 0 && (
                <div className="space-y-1.5">
                  <div
                    className="flex items-center gap-1 text-[10.5px] font-semibold"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    <Shield className="w-3 h-3" />
                    <span>
                      {tr(
                        `所属势力关系（${ch.faction.trim()}）`,
                        `Faction links (${ch.faction.trim()})`
                      )}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {previewData.factionRels.map((fr) => (
                      <div
                        key={fr.id}
                        className="flex items-center gap-2 px-2 py-1 rounded-lg text-[11px]"
                        style={{ background: 'var(--bg-subtle)' }}
                      >
                        <span className="font-medium shrink-0">{fr.otherFaction}</span>
                        <span
                          className="px-1.5 py-0.2 rounded text-[10px] text-white shrink-0"
                          style={{ background: fr.color }}
                        >
                          {fr.label || tr('关系', 'Link')}
                        </span>
                        {fr.description && (
                          <span className="truncate text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                            {fr.description}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {!ch.fateInBranch &&
                !ch.summary &&
                !ch.motivation &&
                !ch.flaw &&
                !ch.arc &&
                !ch.notes &&
                previewData.charRels.length === 0 &&
                previewData.factionRels.length === 0 && (
                  <p className="text-[11px] py-2 text-center" style={{ color: 'var(--text-faint)' }}>
                    {tr('暂无更多档案内容，双击或点击下方按钮编辑', 'No details yet — open profile to edit')}
                  </p>
                )}
            </div>

            {/* Footer actions */}
            {(onOpenEdit || (onOpenStateEvolution && previewData.stateCount > 0)) && (
              <div
                className="px-3 py-2 border-t flex items-center justify-between gap-2 shrink-0"
                style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
              >
                {onOpenStateEvolution && previewData.stateCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      closeImmediately();
                      onOpenStateEvolution();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition hover:opacity-85 whitespace-nowrap"
                    style={{
                      background: 'var(--accent-indigo-soft)',
                      color: 'var(--accent-indigo)',
                    }}
                  >
                    <Activity className="w-3 h-3 shrink-0" />
                    <span>
                      {tr(
                        `状态演变（${previewData.stateCount}）`,
                        `Timeline (${previewData.stateCount})`
                      )}
                    </span>
                  </button>
                ) : (
                  <span />
                )}

                {onOpenEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      closeImmediately();
                      onOpenEdit();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    <span>{tr('打开角色档案编辑', 'Edit profile')}</span>
                    <ArrowRight className="w-3 h-3 shrink-0" />
                  </button>
                )}
              </div>
            )}
          </div>,
          effectivePortal
        )}
    </div>
  );
};
