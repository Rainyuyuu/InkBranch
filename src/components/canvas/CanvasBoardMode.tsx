import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { getPlotStatusLabel, PLOT_STATUS_MAP } from '../../lib/storyConstants';
import { useI18n } from '../../store/SettingsContext';
import type { NovelData, PlotCard, TimelineAct, TimelineTrack } from '../../types/novel';
import { SceneHoverPreviewTrigger } from '../scenes/SceneHoverPreviewCard';

const EMPTY_CARDS: PlotCard[] = [];

export interface CanvasBoardModeProps {
  data: NovelData;
  sortedActs: TimelineAct[];
  plotCards: PlotCard[];
  trackMap: Map<string, TimelineTrack>;
  colLabel: string;
  selectedPlotId: string | null;
  onAddSceneInAct: (actId: string) => void;
  onSelectScene: (sceneId: string) => void;
  onNavigateEntity?: (target: { kind: 'character' | 'world'; id: string }) => void;
}

const CanvasBoardModeImpl: React.FC<CanvasBoardModeProps> = ({
  data,
  sortedActs,
  plotCards,
  trackMap,
  colLabel,
  selectedPlotId,
  onAddSceneInAct,
  onSelectScene,
  onNavigateEntity,
}) => {
  const { locale, tr } = useI18n();
  const [draggingCardId, setDraggingCardId] = useState<string | null>(null);

  const cardsByActId = useMemo(() => {
    const grouped = new Map<string, PlotCard[]>();
    for (const card of plotCards) {
      const list = grouped.get(card.actId);
      if (list) list.push(card);
      else grouped.set(card.actId, [card]);
    }
    for (const list of grouped.values()) {
      list.sort((a, b) => a.order - b.order);
    }
    return grouped;
  }, [plotCards]);

  return (
    <div className="flex-1 overflow-x-auto p-6">
      <div className="flex gap-5 items-start min-h-full">
        {sortedActs.map((act) => {
          const cards = cardsByActId.get(act.id) ?? EMPTY_CARDS;

          return (
            <div
              key={act.id}
              className="w-[320px] shrink-0 rounded-xl p-3.5 paper-surface flex flex-col gap-3"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-serif-editorial font-semibold text-sm">{act.name}</h3>
                  <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {act.timeframe ? `${act.timeframe} · ` : ''}
                    {tr(`${cards.length} 个场景`, `${cards.length} scene${cards.length === 1 ? '' : 's'}`)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onAddSceneInAct(act.id)}
                  className="p-1.5 rounded-md hover:bg-[var(--bg-hover)] cursor-pointer"
                  title={tr(`在此${colLabel}新建场景`, `Add scene in this ${colLabel}`)}
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2.5">
                {cards.length === 0 ? (
                  <div
                    className="rounded-lg border border-dashed p-4 text-center text-xs"
                    style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
                  >
                    {tr('暂无场景，点击右上角 + 添加', 'No scenes yet. Click + to add one.')}
                  </div>
                ) : (
                  cards.map((card) => {
                    const track = trackMap.get(card.trackId);
                    const isSelected = selectedPlotId === card.id;
                    const statusMeta = PLOT_STATUS_MAP[card.status];
                    const statusLabel = getPlotStatusLabel(card.status, locale);

                    return (
                      <SceneHoverPreviewTrigger
                        key={card.id}
                        card={card}
                        data={data}
                        disabled={draggingCardId !== null}
                        onOpenScene={onSelectScene}
                        onNavigateEntity={onNavigateEntity}
                      >
                        <div
                          onClick={() => onSelectScene(card.id)}
                          onDragStart={() => setDraggingCardId(card.id)}
                          onDragEnd={() => setDraggingCardId(null)}
                          className="rounded-lg p-3 cursor-pointer transition"
                          style={{
                            background: 'var(--bg-elevated)',
                            border: isSelected
                              ? '1.5px solid var(--accent-indigo)'
                              : '1px solid var(--border-ink)',
                            borderLeft: `4px solid ${track?.color ?? '#2B4C7E'}`,
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            {card.timeLabel ? (
                              <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                                {card.timeLabel}
                              </div>
                            ) : (
                              <span />
                            )}
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-medium shrink-0 ${statusMeta?.badgeClass ?? ''}`}
                            >
                              {statusLabel}
                            </span>
                          </div>
                          <div className="font-serif-editorial font-semibold text-sm mt-0.5">
                            {card.title}
                          </div>
                          {card.summary && (
                            <p
                              className="text-xs mt-1 line-clamp-3"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {card.summary}
                            </p>
                          )}
                          {card.beats.length > 0 && (
                            <ul
                              className="mt-2 space-y-0.5 text-[11px] list-disc list-inside"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {card.beats.slice(0, 2).map((b, i) => (
                                <li key={i} className="truncate">
                                  {b}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </SceneHoverPreviewTrigger>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const CanvasBoardMode = React.memo(CanvasBoardModeImpl);
CanvasBoardMode.displayName = 'CanvasBoardMode';
