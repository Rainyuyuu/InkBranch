import React, { useCallback, useState } from 'react';
import { GripVertical, Inbox, Plus, X } from 'lucide-react';
import { useNovel } from '../../store/NovelContext';
import { useI18n } from '../../store/SettingsContext';
import type { Character, PlotCard } from '../../types/novel';
import { SceneHoverPreviewTrigger } from '../scenes/SceneHoverPreviewCard';

export interface TimelineUnassignedDrawerProps {
  unassignedScenes: PlotCard[];
  charMap: Map<string, Character>;
  onAddUnassignedScene: () => void;
  onClose?: () => void;
  onDragStartCard: (cardId: string) => void;
  onDragEndCard: () => void;
  onSelectCard: (cardId: string) => void;
  onCardContextMenu: (e: React.MouseEvent, card: PlotCard) => void;
}

const COMPACT_CHIP_STYLE: React.CSSProperties = {
  fontSize: '10px',
  padding: '2px 6px',
};

export const TimelineUnassignedDrawer: React.FC<TimelineUnassignedDrawerProps> = ({
  unassignedScenes,
  charMap,
  onAddUnassignedScene,
  onClose,
  onDragStartCard,
  onDragEndCard,
  onSelectCard,
  onCardContextMenu,
}) => {
  const { tr } = useI18n();
  const { repo, setInspector } = useNovel();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const data = repo?.data;

  const handleNavigateEntity = useCallback(
    (target: { kind: 'character' | 'world'; id: string }) => setInspector(target),
    [setInspector]
  );

  return (
    <aside
      className="w-72 shrink-0 border-l flex flex-col overflow-hidden"
      style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
    >
      <div
        className="px-3.5 py-2.5 border-b flex items-center justify-between gap-2"
        style={{ borderColor: 'var(--border-ink)' }}
      >
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          <Inbox className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />
          <span>
            {tr(
              `待安排场景池 (${unassignedScenes.length})`,
              `Unassigned scenes (${unassignedScenes.length})`
            )}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onAddUnassignedScene}
            className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
            title={tr('新建待安排场景', 'New unassigned scene')}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
              title={tr('收起待安排池', 'Close unassigned pool')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {unassignedScenes.length === 0 ? (
          <div
            className="p-4 rounded-xl border border-dashed text-center text-xs space-y-2"
            style={{ borderColor: 'var(--border-strong)', color: 'var(--text-faint)' }}
          >
            <div>{tr('目前没有待安排的游离场景', 'No unassigned scenes yet')}</div>
            <div className="text-[11px]">
              {tr(
                '随时新建待安排场景或从全局灵感库转入，想清楚落位后再直接拖进左侧任意格子',
                'Create unassigned scenes or promote inspirations here, then drag them into any cell on the left'
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="text-[11px] px-0.5" style={{ color: 'var(--text-muted)' }}>
              {tr(
                '拖拽卡片到左侧网格即可排期 · 点击打开场景工作台',
                'Drag cards onto the grid to schedule · Click to open scene workbench'
              )}
            </div>
            {unassignedScenes.map((sc) => {
              const cardNode = (
                <div
                  draggable
                  onDragStart={() => {
                    setDraggingId(sc.id);
                    onDragStartCard(sc.id);
                  }}
                  onDragEnd={() => {
                    setDraggingId(null);
                    onDragEndCard();
                  }}
                  onClick={() => onSelectCard(sc.id)}
                  onContextMenu={(e) => onCardContextMenu(e, sc)}
                  className="p-2.5 rounded-xl cursor-grab active:cursor-grabbing transition hover:border-[var(--accent-indigo)]"
                  style={{
                    background: 'var(--bg-elevated)',
                    border: '1px dashed var(--accent-amber)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <GripVertical className="w-3.5 h-3.5 shrink-0 opacity-45" />
                    <span className="text-xs font-semibold truncate">{sc.title}</span>
                  </div>
                  {sc.summary && (
                    <p
                      className="text-[11px] mt-1 line-clamp-2 leading-relaxed"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {sc.summary}
                    </p>
                  )}
                  {sc.characterIds.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {sc.characterIds.slice(0, 3).map((cid) => {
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
                    </div>
                  )}
                </div>
              );

              if (!data) {
                return <React.Fragment key={sc.id}>{cardNode}</React.Fragment>;
              }

              return (
                <SceneHoverPreviewTrigger
                  key={sc.id}
                  card={sc}
                  data={data}
                  disabled={draggingId === sc.id}
                  onOpenScene={onSelectCard}
                  onNavigateEntity={handleNavigateEntity}
                >
                  {cardNode}
                </SceneHoverPreviewTrigger>
              );
            })}
          </>
        )}
      </div>
    </aside>
  );
};
