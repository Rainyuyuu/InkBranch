import React, { useEffect, useMemo } from 'react';
import { Plus } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import type { Character, PlotCard, TimelineAct, TimelineTrack, WorldEntry } from '../../types/novel';
import { TimelineSceneCard } from './TimelineSceneCard';
import type { DensityMode, SceneForeInfo } from './types';

export interface TimelineMatrixCellProps {
  act: TimelineAct;
  track: TimelineTrack;
  cards: PlotCard[];
  density: DensityMode;
  isColCollapsed: boolean;
  isRowCollapsed: boolean;
  isDropTarget: boolean;
  selectedPlotId: string | null;
  sceneChapterMap: Map<string, string>;
  sceneForeMap: Map<string, SceneForeInfo>;
  charMap: Map<string, Character>;
  worldMap: Map<string, WorldEntry>;
  onExpandCollapsed: (actId: string, trackId: string, colCollapsed: boolean, rowCollapsed: boolean) => void;
  onCellContextMenu: (e: React.MouseEvent, act: TimelineAct, track: TimelineTrack) => void;
  onDragOverCell: (cellKey: string) => void;
  onDragLeaveCell: (cellKey: string) => void;
  onDropToCell: (actId: string, trackId: string) => void;
  onAddSceneInCell: (actId: string, trackId: string) => void;
  onDragStartCard: (cardId: string) => void;
  onDragEndCard: () => void;
  onSelectCard: (cardId: string) => void;
  onCardContextMenu: (e: React.MouseEvent, card: PlotCard) => void;
  onForkWhatIf: (card: PlotCard) => void;
  onMoveCardInCell: (actId: string, trackId: string, cardId: string, dir: -1 | 1) => void;
}

const TimelineMatrixCellInner: React.FC<TimelineMatrixCellProps> = ({
  act,
  track,
  cards,
  density,
  isColCollapsed,
  isRowCollapsed,
  isDropTarget,
  selectedPlotId,
  sceneChapterMap,
  sceneForeMap,
  charMap,
  worldMap,
  onExpandCollapsed,
  onCellContextMenu,
  onDragOverCell,
  onDragLeaveCell,
  onDropToCell,
  onAddSceneInCell,
  onDragStartCard,
  onDragEndCard,
  onSelectCard,
  onCardContextMenu,
  onForkWhatIf,
  onMoveCardInCell,
}) => {
  const { tr } = useI18n();
  const cellKey = `${act.id}::${track.id}`;

  // Cache per-card move callbacks so React.memo on TimelineSceneCard stays intact
  const moveHandlerCache = useMemo(
    () => new Map<string, (dir: -1 | 1) => void>(),
    [act.id, track.id, onMoveCardInCell]
  );

  useEffect(() => {
    if (moveHandlerCache.size <= cards.length + 16) return;
    const activeIds = new Set(cards.map((c) => c.id));
    for (const key of moveHandlerCache.keys()) {
      if (!activeIds.has(key)) moveHandlerCache.delete(key);
    }
  }, [cards, moveHandlerCache]);

  const getMoveInCellHandler = (cardId: string) => {
    let handler = moveHandlerCache.get(cardId);
    if (!handler) {
      handler = (dir: -1 | 1) => onMoveCardInCell(act.id, track.id, cardId, dir);
      moveHandlerCache.set(cardId, handler);
    }
    return handler;
  };

  if (isColCollapsed || isRowCollapsed) {
    return (
      <div
        onClick={() => onExpandCollapsed(act.id, track.id, isColCollapsed, isRowCollapsed)}
        className="px-2 py-2 border-b border-r flex items-center justify-center cursor-pointer hover:bg-[var(--bg-hover)] transition"
        style={{ borderColor: 'var(--border-ink)' }}
        title={tr(`点击展开（${cards.length} 个场景）`, `Click to expand (${cards.length} scenes)`)}
      >
        {cards.length > 0 ? (
          <span
            className="px-2 py-0.5 rounded-full text-[10.5px] font-mono-code font-medium"
            style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
          >
            {cards.length}
          </span>
        ) : (
          <span className="text-[10px]" style={{ color: 'var(--text-faint)' }}>
            ·
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      onContextMenu={(e) => onCellContextMenu(e, act, track)}
      onDragOver={(e) => {
        e.preventDefault();
        onDragOverCell(cellKey);
      }}
      onDragLeave={() => onDragLeaveCell(cellKey)}
      onDrop={(e) => {
        e.preventDefault();
        onDropToCell(act.id, track.id);
      }}
      className={`p-2.5 border-b border-r flex flex-col transition-colors relative group/cell ${
        density === 'line' ? 'gap-1.5 min-h-[96px]' : 'gap-2 min-h-[128px]'
      }`}
      style={{
        borderColor: 'var(--border-ink)',
        background: isDropTarget ? 'var(--accent-indigo-soft)' : 'transparent',
      }}
    >
      {cards.map((card, idx) => (
        <TimelineSceneCard
          key={card.id}
          card={card}
          density={density}
          trackColor={track.color}
          isSelected={selectedPlotId === card.id}
          canMoveUp={idx > 0}
          canMoveDown={idx < cards.length - 1}
          chapTitle={sceneChapterMap.get(card.id)}
          foreCount={sceneForeMap.get(card.id)?.total ?? 0}
          charMap={charMap}
          worldMap={worldMap}
          onDragStart={onDragStartCard}
          onDragEnd={onDragEndCard}
          onSelect={onSelectCard}
          onContextMenu={onCardContextMenu}
          onForkWhatIf={onForkWhatIf}
          onMoveInCell={getMoveInCellHandler(card.id)}
        />
      ))}

      <button
        type="button"
        onClick={() => onAddSceneInCell(act.id, track.id)}
        className="mt-auto py-1 rounded-md border border-dashed text-xs flex items-center justify-center gap-1 opacity-45 hover:opacity-100 transition cursor-pointer"
        style={{
          borderColor: 'var(--border-strong)',
          color: 'var(--text-muted)',
        }}
      >
        <Plus className="w-3.5 h-3.5" />
        {tr('添加场景', 'Add scene')}
      </button>
    </div>
  );
};

export const TimelineMatrixCell = React.memo(TimelineMatrixCellInner);
