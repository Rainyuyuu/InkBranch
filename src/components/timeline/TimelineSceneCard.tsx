import React, { useCallback, useContext, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  BookMarked,
  BookOpen,
  Flag,
  GitFork,
  GripVertical,
} from 'lucide-react';
import {
  getPlotStatusLabel,
  isOffscreenPlotCard,
  OFFSCREEN_NODE_STYLE,
} from '../../lib/storyConstants';
import { useNovel } from '../../store/NovelContext';
import { useI18n } from '../../store/SettingsContext';
import type { Character, PlotCard, WorldEntry } from '../../types/novel';
import { MentionRichText } from '../MentionField';
import { SceneHoverPreviewTrigger } from '../scenes/SceneHoverPreviewCard';
import { TIMELINE_STATUS_BADGE_CLASS, type DensityMode } from './types';

export interface TimelineDimContextValue {
  dimLocked: boolean;
}

export const TimelineDimContext = React.createContext<TimelineDimContextValue>({
  dimLocked: false,
});

export interface TimelineSceneCardProps {
  card: PlotCard;
  density: DensityMode;
  trackColor: string;
  isSelected: boolean;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  chapTitle: string | undefined;
  foreCount: number;
  charMap: Map<string, Character>;
  worldMap: Map<string, WorldEntry>;
  onDragStart: (cardId: string) => void;
  onDragEnd: () => void;
  onSelect: (cardId: string) => void;
  onContextMenu: (e: React.MouseEvent, card: PlotCard) => void;
  onForkWhatIf: (card: PlotCard) => void;
  onMoveInCell?: (dir: -1 | 1) => void;
}

const COMPACT_CHIP_STYLE: React.CSSProperties = {
  fontSize: '10px',
  padding: '2px 6px',
};

const TimelineSceneCardInner: React.FC<TimelineSceneCardProps> = ({
  card,
  density,
  trackColor,
  isSelected,
  canMoveUp = false,
  canMoveDown = false,
  chapTitle,
  foreCount,
  charMap,
  worldMap,
  onDragStart,
  onDragEnd,
  onSelect,
  onContextMenu,
  onForkWhatIf,
  onMoveInCell,
}) => {
  const { locale, tr } = useI18n();
  const { repo, setInspector } = useNovel();
  const { dimLocked } = useContext(TimelineDimContext);
  const [isDragging, setIsDragging] = useState(false);

  const data = repo?.data;
  const statusLabel = getPlotStatusLabel(card.status, locale);
  const statusCls = TIMELINE_STATUS_BADGE_CLASS[card.status];
  const isOffscreen = isOffscreenPlotCard(card);
  const isDimmedLocked = dimLocked && card.status === 'locked';
  const dimClass = isDimmedLocked
    ? 'opacity-25 saturate-50 hover:opacity-85 transition-opacity'
    : '';

  const handleNavigateEntity = useCallback(
    (target: { kind: 'character' | 'world'; id: string }) => setInspector(target),
    [setInspector]
  );

  const handleDragStart = useCallback(() => {
    setIsDragging(true);
    onDragStart(card.id);
  }, [card.id, onDragStart]);

  const handleDragEnd = useCallback(() => {
    setIsDragging(false);
    onDragEnd();
  }, [onDragEnd]);

  const wrapWithPreview = (node: React.ReactNode) => {
    if (!data) return node;
    return (
      <SceneHoverPreviewTrigger
        card={card}
        data={data}
        disabled={isDragging}
        onOpenScene={onSelect}
        onNavigateEntity={handleNavigateEntity}
      >
        {node}
      </SceneHoverPreviewTrigger>
    );
  };

  /* Mode 1: Ultra-compact single-line directory item */
  if (density === 'line') {
    return wrapWithPreview(
      <div
        draggable
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onClick={() => onSelect(card.id)}
        onContextMenu={(e) => onContextMenu(e, card)}
        className={`rounded-md px-2 py-1.5 cursor-pointer transition flex items-center gap-1.5 group/card ${dimClass}`}
        style={{
          background: 'var(--bg-elevated)',
          border: isSelected
            ? '1.5px solid var(--accent-indigo)'
            : '1px solid var(--border-ink)',
          borderStyle: isOffscreen ? 'dashed' : 'solid',
          borderLeft: `3px solid ${trackColor}`,
          borderLeftStyle: 'solid',
        }}
      >
        <GripVertical
          className="w-3 h-3 shrink-0 opacity-30 group-hover/card:opacity-80 cursor-grab"
          style={{ color: 'var(--text-muted)' }}
        />
        <span className="text-xs font-medium truncate flex-1">{card.title}</span>
        {isOffscreen && (
          <span
            className="text-[9.5px] px-1 py-0.2 rounded whitespace-nowrap shrink-0"
            style={{
              background: OFFSCREEN_NODE_STYLE.softBg,
              color: OFFSCREEN_NODE_STYLE.color,
            }}
          >
            {tr('幕后暗线', 'Offscreen')}
          </span>
        )}
        {chapTitle && (
          <span
            className="text-[9.5px] px-1 py-0.2 rounded truncate max-w-[66px] shrink-0"
            style={{
              background: 'var(--accent-indigo-soft)',
              color: 'var(--accent-indigo)',
            }}
            title={tr(`已编入：${chapTitle}`, `In chapter: ${chapTitle}`)}
          >
            {chapTitle.split('·')[0].trim()}
          </span>
        )}
        <span className={`px-1 py-0.2 rounded text-[9.5px] shrink-0 ${statusCls}`}>
          {statusLabel}
        </span>
      </div>
    );
  }

  /* Mode 2: Compact & Mode 3: Full */
  const stateChangeCount = card.stateChanges?.length ?? 0;

  return wrapWithPreview(
    <div
      draggable
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onClick={() => onSelect(card.id)}
      onContextMenu={(e) => onContextMenu(e, card)}
      className={`rounded-lg cursor-pointer transition-all group/card relative ${
        density === 'compact' ? 'p-2.5' : 'p-3'
      } ${dimClass}`}
      style={{
        background: 'var(--bg-elevated)',
        border: isSelected
          ? '1.5px solid var(--accent-indigo)'
          : '1px solid var(--border-ink)',
        borderStyle: isOffscreen ? 'dashed' : 'solid',
        borderLeft: `4px solid ${trackColor}`,
        borderLeftStyle: 'solid',
        boxShadow: isSelected
          ? '0 0 0 3px var(--accent-indigo-soft)'
          : 'var(--shadow-card)',
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1 min-w-0">
          <GripVertical
            className="w-3.5 h-3.5 shrink-0 opacity-35 group-hover/card:opacity-80 cursor-grab"
            style={{ color: 'var(--text-muted)' }}
          />
          {card.timeLabel ? (
            <span className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
              {card.timeLabel}
            </span>
          ) : (
            <span className="text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
              {tr('场景', 'Scene')}
            </span>
          )}
          {isOffscreen && (
            <span
              className="px-1.5 py-0.2 rounded text-[9.5px] font-medium whitespace-nowrap shrink-0"
              style={{
                background: OFFSCREEN_NODE_STYLE.softBg,
                color: OFFSCREEN_NODE_STYLE.color,
              }}
            >
              {tr('幕后暗线', 'Offscreen')}
            </span>
          )}
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          {onMoveInCell && canMoveUp && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onMoveInCell(-1);
              }}
              className="opacity-0 group-hover/card:opacity-100 p-1 rounded hover:bg-[var(--bg-hover)] transition cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
              title={tr('在当前格内上移', 'Move scene up in cell')}
              aria-label={tr('上移场景', 'Move up')}
            >
              <ArrowUp className="w-3 h-3" />
            </button>
          )}
          {onMoveInCell && canMoveDown && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onMoveInCell(1);
              }}
              className="opacity-0 group-hover/card:opacity-100 p-1 rounded hover:bg-[var(--bg-hover)] transition cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
              title={tr('在当前格内下移', 'Move scene down in cell')}
              aria-label={tr('下移场景', 'Move down')}
            >
              <ArrowDown className="w-3 h-3" />
            </button>
          )}
          <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${statusCls}`}>
            {statusLabel}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onForkWhatIf(card);
            }}
            className="opacity-0 group-hover/card:opacity-100 p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] transition cursor-pointer"
            title={tr('从此场景分叉新剧情线 (What-If)', 'Fork parallel plotline from this scene (What-If)')}
            aria-label={tr('分叉剧情线', 'Fork branch')}
          >
            <GitFork className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <h4 className="font-serif-editorial font-semibold text-sm mt-1 leading-snug">
        {card.title}
      </h4>

      {card.summary && (
        <div
          className={`text-xs mt-1 leading-relaxed ${
            density === 'compact' ? 'line-clamp-1' : 'line-clamp-2'
          }`}
          style={{ color: 'var(--text-muted)' }}
        >
          <MentionRichText text={card.summary} />
        </div>
      )}

      {/* Chapter membership + Foreshadowing + State changes pills */}
      {(chapTitle || foreCount > 0 || stateChangeCount > 0) && (
        <div className="mt-1.5 flex items-center gap-1.5 flex-wrap text-[10.5px]">
          {chapTitle && (
            <span
              className="flex items-center gap-1 truncate max-w-[140px]"
              style={{ color: 'var(--accent-indigo)' }}
            >
              <BookMarked className="w-3 h-3 shrink-0" />
              <span className="truncate">{chapTitle}</span>
            </span>
          )}
          {foreCount > 0 && (
            <span
              className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded"
              style={{
                background: 'var(--accent-vermilion-soft)',
                color: 'var(--accent-vermilion)',
              }}
              title={tr('该场景关联了伏笔节点', 'Linked to foreshadowing milestones')}
            >
              <Flag className="w-2.5 h-2.5" />
              {tr(`伏笔 ${foreCount}`, `Clues ${foreCount}`)}
            </span>
          )}
          {stateChangeCount > 0 && (
            <span
              className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded"
              style={{
                background: 'var(--accent-indigo-soft)',
                color: 'var(--accent-indigo)',
              }}
              title={tr('该场景记录了人物状态变动', 'Records character state changes')}
            >
              <Activity className="w-2.5 h-2.5" />
              {tr(`状态 ${stateChangeCount}`, `States ${stateChangeCount}`)}
            </span>
          )}
        </div>
      )}

      {density === 'full' && (card.characterIds.length > 0 || card.worldIds.length > 0) && (
        <div
          className="mt-2 pt-2 border-t flex items-center gap-1 flex-wrap"
          style={{ borderColor: 'var(--border-ink)' }}
        >
          {card.characterIds.slice(0, 4).map((cid) => {
            const ch = charMap.get(cid);
            if (!ch) return null;
            return (
              <span key={cid} className="ink-dot-chip" style={COMPACT_CHIP_STYLE}>
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ background: ch.color }}
                />
                {ch.name}
              </span>
            );
          })}
          {card.characterIds.length > 4 && (
            <span className="text-[10px]" style={{ color: 'var(--text-faint)' }}>
              +{card.characterIds.length - 4}
            </span>
          )}
          {card.worldIds.slice(0, 2).map((wid) => {
            const w = worldMap.get(wid);
            if (!w) return null;
            return (
              <span
                key={wid}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px]"
                style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
              >
                <BookOpen className="w-2.5 h-2.5" />
                {w.title}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const TimelineSceneCard = React.memo(TimelineSceneCardInner);
