import React from 'react';
import { GitCompare, GitFork, Link2 } from 'lucide-react';
import { getPlotStatusLabel, PLOT_STATUS_MAP } from '../../lib/storyConstants';
import { useI18n } from '../../store/SettingsContext';
import type { Character, PlotCard } from '../../types/novel';
import { MentionRichText } from '../MentionField';
import { CARD_H, CARD_W } from './canvasGeometry';

export interface CanvasCardNodeProps {
  card: PlotCard;
  effX: number;
  effY: number;
  trackColor: string;
  actLabel: string;
  isUnassignedAct: boolean;
  isSelected: boolean;
  isConnectSrc: boolean;
  isConnectTargetHover: boolean;
  isDimmed: boolean;
  connectModeActive: boolean;
  variantCount: number;
  charMap: Map<string, Character>;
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
}

const PORT_COMMON_CLS =
  'absolute w-3.5 h-3.5 rounded-full border-2 border-white transition-transform cursor-crosshair z-20 hover:scale-125';

export const CanvasCardNode: React.FC<CanvasCardNodeProps> = React.memo(
  ({
    card,
    effX,
    effY,
    trackColor,
    actLabel,
    isUnassignedAct,
    isSelected,
    isConnectSrc,
    isConnectTargetHover,
    isDimmed,
    connectModeActive,
    variantCount,
    charMap,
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
  }) => {
    const { locale, tr } = useI18n();
    const statusMeta = PLOT_STATUS_MAP[card.status];
    const statusLabel = getPlotStatusLabel(card.status, locale);
    const portTitle = tr('按住拖到另一张卡片连线', 'Drag to another card to connect');

    return (
      <div
        onMouseEnter={() => onMouseEnter(card.id)}
        onMouseLeave={() => onMouseLeave(card.id)}
        onPointerDown={(e) => onCardPointerDown(e, card)}
        onClick={(e) => {
          e.stopPropagation();
          onCardClick(card);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onCardDoubleClick(card.id);
        }}
        onContextMenu={(e) => onCardContextMenu(e, card)}
        className="absolute rounded-xl p-3.5 transition-shadow group"
        style={{
          left: effX,
          top: effY,
          width: CARD_W,
          minHeight: CARD_H,
          opacity: isDimmed ? 0.25 : 1,
          background: 'var(--bg-elevated)',
          border: isConnectTargetHover
            ? '2.5px solid var(--accent-indigo)'
            : isConnectSrc
              ? '2px solid var(--accent-vermilion)'
              : isSelected
                ? '2px solid var(--accent-indigo)'
                : '1px solid var(--border-ink)',
          borderTop: `4px solid ${trackColor}`,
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
            onPortPointerDown(e, card, effX + CARD_W, effY + CARD_H / 2)
          }
          className={`${PORT_COMMON_CLS} -right-2 top-1/2 -translate-y-1/2 opacity-55 group-hover:opacity-100`}
          style={{ background: 'var(--accent-indigo)' }}
          title={portTitle}
        />
        <div
          data-port="1"
          onPointerDown={(e) =>
            onPortPointerDown(e, card, effX, effY + CARD_H / 2)
          }
          className={`${PORT_COMMON_CLS} -left-2 top-1/2 -translate-y-1/2 opacity-55 group-hover:opacity-100`}
          style={{ background: 'var(--accent-indigo)' }}
          title={portTitle}
        />
        <div
          data-port="1"
          onPointerDown={(e) =>
            onPortPointerDown(e, card, effX + CARD_W / 2, effY + CARD_H)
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
              style={{ color: isUnassignedAct ? 'var(--accent-amber)' : 'var(--text-faint)' }}
            >
              {actLabel}
              {card.timeLabel ? ` · ${card.timeLabel}` : ''}
            </span>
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
          <h4 className="font-serif-editorial font-semibold text-sm leading-snug">
            {card.title}
          </h4>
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
                `同场多版（共 ${variantCount} 版）· 点击并排对比`,
                `Scene variants (${variantCount} versions) · Click to compare`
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
      </div>
    );
  }
);

CanvasCardNode.displayName = 'CanvasCardNode';
