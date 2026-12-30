import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, GitBranch, GitCompare, GitFork, Link2 } from 'lucide-react';
import {
  getPlotStatusLabel,
  isOffscreenPlotCard,
  OFFSCREEN_NODE_STYLE,
  PLOT_STATUS_MAP,
} from '../../lib/storyConstants';
import { useI18n } from '../../store/SettingsContext';
import type { Character, NovelData, PlotCard } from '../../types/novel';
import { MentionRichText } from '../MentionField';
import { useSceneHoverPreview } from '../scenes/SceneHoverPreviewCard';
import { CARD_H, CARD_LAYOUT_H, CARD_W, type RadiateDirection } from './canvasGeometry';

export interface CanvasCardNodeProps {
  card: PlotCard;
  data: NovelData;
  effX: number;
  effY: number;
  measuredHeight?: number;
  trackColor: string;
  actLabel: string;
  isUnassignedAct: boolean;
  isSelected: boolean;
  isDragging?: boolean;
  isPanning?: boolean;
  isConnecting?: boolean;
  isAnyDragging?: boolean;
  isConnectSrc: boolean;
  isConnectTargetHover: boolean;
  isDimmed: boolean;
  connectModeActive: boolean;
  variantCount: number;
  charMap: Map<string, Character>;
  onHeightChange?: (cardId: string, height: number) => void;
  onOpenScene?: (cardId: string) => void;
  onNavigateEntity?: (target: { kind: 'character' | 'world'; id: string }) => void;
  onOpenVariantCompare?: (groupId: string, sceneId: string) => void;
  onMouseEnter: (cardId: string) => void;
  onMouseLeave: (cardId: string) => void;
  onCardPointerDown: (e: React.PointerEvent, card: PlotCard) => void;
  onCardClick: (card: PlotCard) => void;
  onCardDoubleClick: (cardId: string) => void;
  onCardContextMenu: (e: React.MouseEvent, card: PlotCard) => void;
  onPortPointerDown: (
    e: React.PointerEvent,
    card: PlotCard,
    portX: number,
    portY: number
  ) => void;
  onToggleConnect: (card: PlotCard) => void;
  onForkWhatIf: (card: PlotCard) => void;
  isEditingTitle?: boolean;
  onCommitInlineTitle?: (cardId: string, title: string, nextAction?: 'none' | 'after') => void;
  onCancelInlineTitle?: () => void;
  onRadiate?: (card: PlotCard, direction: RadiateDirection) => void;
}

const PORT_COMMON_CLS =
  'absolute w-3.5 h-3.5 rounded-full border-2 border-white transition-transform cursor-crosshair z-20 hover:scale-125';

export const CanvasCardNode: React.FC<CanvasCardNodeProps> = React.memo(
  ({
    card,
    data,
    effX,
    effY,
    measuredHeight,
    trackColor,
    actLabel,
    isUnassignedAct,
    isSelected,
    isDragging = false,
    isPanning = false,
    isConnecting = false,
    isAnyDragging = false,
    isConnectSrc,
    isConnectTargetHover,
    isDimmed,
    connectModeActive,
    variantCount,
    charMap,
    onHeightChange,
    onOpenScene,
    onNavigateEntity,
    onOpenVariantCompare,
    onMouseEnter,
    onMouseLeave,
    onCardPointerDown,
    onCardClick,
    onCardDoubleClick,
    onCardContextMenu,
    onPortPointerDown,
    onToggleConnect,
    onForkWhatIf,
    isEditingTitle = false,
    onCommitInlineTitle,
    onCancelInlineTitle,
    onRadiate,
  }) => {
    const { locale, tr } = useI18n();
    const cardElRef = useRef<HTMLDivElement | null>(null);
    const lastReportedHeightRef = useRef<number>(0);
    const [draftTitle, setDraftTitle] = useState(card.title);
    const titleInputRef = useRef<HTMLInputElement | null>(null);
    const committedRef = useRef(false);

    useEffect(() => {
      if (!isEditingTitle) return;
      committedRef.current = false;
      setDraftTitle(card.title);
      const raf = requestAnimationFrame(() => {
        titleInputRef.current?.focus();
        titleInputRef.current?.select();
      });
      return () => cancelAnimationFrame(raf);
    }, [isEditingTitle, card.title]);

    const commitTitle = (nextAction: 'none' | 'after' = 'none') => {
      if (committedRef.current) return;
      committedRef.current = true;
      onCommitInlineTitle?.(card.id, draftTitle, nextAction);
    };

    const preview = useSceneHoverPreview({
      card,
      data,
      disabled: Boolean(
        isEditingTitle || isDragging || isPanning || isConnecting || isAnyDragging || connectModeActive
      ),
      onOpenScene,
      onNavigateEntity,
    });

    const setPreviewTriggerRef = preview.triggerProps.ref;
    const setCardRef = useCallback(
      (el: HTMLDivElement | null) => {
        cardElRef.current = el;
        setPreviewTriggerRef(el);
      },
      [setPreviewTriggerRef]
    );

    useEffect(() => {
      const el = cardElRef.current;
      if (!el || !onHeightChange) return;

      const report = () => {
        const nextH = Math.round(el.offsetHeight);
        if (nextH > 0 && Math.abs(nextH - lastReportedHeightRef.current) >= 2) {
          lastReportedHeightRef.current = nextH;
          onHeightChange(card.id, nextH);
        }
      };

      report();
      if (typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(report);
      ro.observe(el);
      return () => ro.disconnect();
    }, [card.id, onHeightChange]);

    const statusMeta = PLOT_STATUS_MAP[card.status];
    const statusLabel = getPlotStatusLabel(card.status, locale);
    const isOffscreen = isOffscreenPlotCard(card);
    const portTitle = tr('按住拖到另一张卡片连线', 'Drag to another card to connect');
    const getPortHeight = () =>
      cardElRef.current?.offsetHeight || measuredHeight || CARD_LAYOUT_H;

    return (
      <>
        <div
          ref={setCardRef}
          onMouseEnter={(e) => {
            onMouseEnter(card.id);
            preview.handleMouseEnter(e);
          }}
          onMouseLeave={() => {
            onMouseLeave(card.id);
            preview.handleMouseLeave();
          }}
          onPointerDown={(e) => {
            preview.triggerProps.onPointerDown();
            onCardPointerDown(e, card);
          }}
          onClick={(e) => {
            e.stopPropagation();
            onCardClick(card);
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onCardDoubleClick(card.id);
          }}
          onContextMenu={(e) => {
            preview.close();
            onCardContextMenu(e, card);
          }}
        className={`absolute rounded-xl p-3.5 group ${
          isDimmed
            ? 'z-0'
            : isSelected || isConnectSrc || isConnectTargetHover
              ? 'z-20'
              : 'z-10'
        }`}
        style={{
          left: effX,
          top: effY,
          width: CARD_W,
          minHeight: CARD_H,
          opacity: isDimmed ? 0.22 : 1,
          filter: isDimmed ? 'saturate(0.3)' : 'none',
          transition: 'opacity 160ms ease, filter 160ms ease, box-shadow 150ms ease',
          background: 'var(--bg-elevated)',
          border: isConnectTargetHover
            ? '2.5px solid var(--accent-indigo)'
            : isConnectSrc
              ? '2px solid var(--accent-vermilion)'
              : isSelected
                ? '2px solid var(--accent-indigo)'
                : '1px solid var(--border-ink)',
          borderStyle: isOffscreen && !isConnectTargetHover && !isConnectSrc ? 'dashed' : 'solid',
          borderTop: `4px solid ${trackColor}`,
          borderTopStyle: 'solid',
          boxShadow: isConnectTargetHover
            ? '0 0 0 5px var(--accent-indigo-soft)'
            : isSelected
              ? 'var(--shadow-float)'
              : 'var(--shadow-card)',
          cursor: connectModeActive ? 'crosshair' : 'move',
        }}
        title={tr(
          '拖拽排布 · 从四边圆点拖出连线 · 双击编辑场景',
          'Drag to move · Drag edge dots to connect · Double-click to edit'
        )}
      >
        {/* 4 Edge Connection Handle Dots (Right, Left, Bottom, Top) */}
        <div
          data-port="1"
          onPointerDown={(e) =>
            onPortPointerDown(e, card, effX + CARD_W, effY + getPortHeight() / 2)
          }
          className={`${PORT_COMMON_CLS} -right-2 top-1/2 -translate-y-1/2 opacity-55 group-hover:opacity-100`}
          style={{ background: 'var(--accent-indigo)' }}
          title={portTitle}
        />
        <div
          data-port="1"
          onPointerDown={(e) =>
            onPortPointerDown(e, card, effX, effY + getPortHeight() / 2)
          }
          className={`${PORT_COMMON_CLS} -left-2 top-1/2 -translate-y-1/2 opacity-55 group-hover:opacity-100`}
          style={{ background: 'var(--accent-indigo)' }}
          title={portTitle}
        />
        <div
          data-port="1"
          onPointerDown={(e) =>
            onPortPointerDown(e, card, effX + CARD_W / 2, effY + getPortHeight())
          }
          className={`${PORT_COMMON_CLS} left-1/2 -bottom-2 -translate-x-1/2 opacity-0 group-hover:opacity-100`}
          style={{ background: 'var(--accent-indigo)' }}
          title={portTitle}
        />
        <div
          data-port="1"
          onPointerDown={(e) =>
            onPortPointerDown(e, card, effX + CARD_W / 2, effY)
          }
          className={`${PORT_COMMON_CLS} left-1/2 -top-2 -translate-x-1/2 opacity-0 group-hover:opacity-100`}
          style={{ background: 'var(--accent-indigo)' }}
          title={portTitle}
        />

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ background: statusMeta?.dotColor ?? 'var(--text-faint)' }}
              title={statusLabel}
            />
            <span
              className="text-[11px] truncate"
              style={{ color: 'var(--text-faint)' }}
            >
              {isUnassignedAct && !card.timeLabel ? tr('自由节点', 'Free node') : actLabel}
              {card.timeLabel ? ` · ${card.timeLabel}` : ''}
            </span>
            {isOffscreen && (
              <span
                className="shrink-0 whitespace-nowrap px-1.5 py-0.2 rounded text-[9.5px] font-medium"
                style={{
                  background: OFFSCREEN_NODE_STYLE.softBg,
                  color: OFFSCREEN_NODE_STYLE.color,
                }}
              >
                {tr('幕后暗线', 'Offscreen')}
              </span>
            )}
          </div>

          <div className="flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleConnect(card);
              }}
              className="px-1.5 py-0.5 rounded-md text-[10.5px] font-medium flex items-center gap-0.5 transition cursor-pointer"
              style={{
                background: isConnectSrc ? 'var(--accent-vermilion)' : 'var(--bg-subtle)',
                color: isConnectSrc ? '#fff' : 'var(--text-muted)',
              }}
              title={tr(
                '点击进入连线模式，再点击目标卡片完成连线',
                'Click to start connecting, then click a target card'
              )}
            >
              <Link2 className="w-3 h-3" />
              {tr('连线', 'Link')}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onForkWhatIf(card);
              }}
              className="p-1 rounded-md transition cursor-pointer hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)]"
              title={tr('从此场景分叉平行剧情线', 'Fork a What-If branch from this scene')}
            >
              <GitFork className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="flex items-start justify-between gap-1.5 mt-1.5">
          {isEditingTitle ? (
            <input
              ref={titleInputRef}
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  commitTitle('none');
                } else if (e.key === 'Tab') {
                  e.preventDefault();
                  e.stopPropagation();
                  commitTitle(e.shiftKey ? 'none' : 'after');
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  committedRef.current = true;
                  onCancelInlineTitle?.();
                }
              }}
              onBlur={() => {
                if (!committedRef.current) {
                  commitTitle('none');
                }
              }}
              placeholder={tr('输入情节标题…', 'Enter plot title…')}
              className="font-serif-editorial font-semibold text-sm leading-snug w-full px-1.5 py-0.5 rounded outline-none"
              style={{
                background: 'var(--bg-input)',
                border: '1px solid var(--accent-indigo)',
                color: 'var(--text-ink)',
              }}
            />
          ) : (
            <h4 className="font-serif-editorial font-semibold text-sm leading-snug">
              {card.title}
            </h4>
          )}
          {variantCount >= 2 && card.variantGroupId && onOpenVariantCompare && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (card.variantGroupId) onOpenVariantCompare(card.variantGroupId, card.id);
              }}
              className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer hover:opacity-85 transition"
              style={{
                background: 'var(--accent-amber-soft)',
                color: 'var(--accent-amber)',
              }}
              title={tr(
                `平行场景（共 ${variantCount} 版）· 点击平行对比`,
                `Parallel versions (${variantCount}) · Click to compare`
              )}
            >
              <GitCompare className="w-2.5 h-2.5" />
              {card.variantLabel || `×${variantCount}`}
            </button>
          )}
        </div>

        <div
          className="text-xs mt-1 line-clamp-2 leading-relaxed"
          style={{ color: 'var(--text-muted)' }}
        >
          {card.summary ? (
            <MentionRichText text={card.summary} />
          ) : (
            tr('双击打开场景工作台补充概要…', 'Double-click to open scene workbench and add a summary…')
          )}
        </div>

        {card.characterIds.length > 0 && (
          <div className="mt-2.5 flex items-center gap-1 flex-wrap">
            {card.characterIds.slice(0, 4).map((cid) => {
              const ch = charMap.get(cid);
              if (!ch) return null;
              return (
                <span
                  key={cid}
                  className="ink-dot-chip"
                  style={{ fontSize: '10.5px', padding: '2px 6px' }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ background: ch.color }}
                  />
                  {ch.name}
                </span>
              );
            })}
          </div>
        )}
        {isSelected &&
          !isEditingTitle &&
          !isDragging &&
          !isAnyDragging &&
          !connectModeActive &&
          !isDimmed &&
          onRadiate && (
            <div
              data-radiate="1"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              className="absolute left-1/2 -translate-x-1/2 -bottom-9 z-30 rounded-full p-0.5 flex items-center gap-0.5 shadow-md"
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-ink)',
              }}
            >
              <button
                type="button"
                onClick={() => onRadiate(card, 'before')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-muted)' }}
                title={tr('向前长出前因节点 (Shift+Tab)', 'Add preceding cause (Shift+Tab)')}
              >
                <ArrowLeft className="w-3 h-3 shrink-0" />
                {tr('前因', 'Cause')}
              </button>
              <button
                type="button"
                onClick={() => onRadiate(card, 'after')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition hover:opacity-90"
                style={{
                  background: 'var(--accent-indigo-soft)',
                  color: 'var(--accent-indigo)',
                }}
                title={tr('向后长出后续节点 (Tab)', 'Add consequence (Tab)')}
              >
                {tr('后果', 'Next')}
                <ArrowRight className="w-3 h-3 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => onRadiate(card, 'branch')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-muted)' }}
                title={tr('拉出一条虚线分叉节点', 'Branch out a dashed alternate node')}
              >
                <GitBranch className="w-3 h-3 shrink-0" />
                {tr('分叉', 'Branch')}
              </button>
            </div>
          )}
        </div>
        {preview.portal}
      </>
    );
  }
);

CanvasCardNode.displayName = 'CanvasCardNode';
