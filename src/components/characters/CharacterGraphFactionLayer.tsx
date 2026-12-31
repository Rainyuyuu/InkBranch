import React from 'react';
import { BookOpen, ChevronDown, ChevronRight, Link2 } from 'lucide-react';
import type {
  CharacterGraphFocus,
  FactionCluster,
} from '../../lib/characterGraphLayout';
import type { Character } from '../../types/novel';

export interface CharacterGraphFactionLayerProps {
  factionClusters: FactionCluster[];
  focus: CharacterGraphFocus;
  focusActive: boolean;
  highlightedFactionNames: Set<string>;
  collapsedFactions: Set<string>;
  charMap: Map<string, Character>;
  onToggleCollapseFaction: (name: string) => void;
  onInspectWorld: (worldId: string) => void;
  onOpenFactionRelationModal: (sourceFaction?: string, targetFaction?: string) => void;
  onStartFactionDrag: (e: React.PointerEvent, cluster: FactionCluster) => void;
  tr: (zh: string, en: string) => string;
}

export const CharacterGraphFactionLayer: React.FC<CharacterGraphFactionLayerProps> = ({
  factionClusters,
  focus,
  focusActive,
  highlightedFactionNames,
  collapsedFactions,
  charMap,
  onToggleCollapseFaction,
  onInspectWorld,
  onOpenFactionRelationModal,
  onStartFactionDrag,
  tr,
}) => {
  return (
    <>
      {factionClusters.map((cluster) => {
        const dimmed = focusActive && !highlightedFactionNames.has(cluster.name);
        const isFocused = focus.kind === 'faction' && focus.faction === cluster.name;
        const isCollapsed = collapsedFactions.has(cluster.name);

        return (
          <div
            key={cluster.name}
            data-faction-box="1"
            className="absolute rounded-2xl transition-opacity duration-200 overflow-hidden"
            style={{
              left: cluster.x,
              top: cluster.y,
              width: cluster.width,
              height: cluster.height,
              background: isCollapsed ? 'var(--bg-elevated)' : `${cluster.color}0D`,
              border: `${isFocused || isCollapsed ? 2 : 1.5}px ${isCollapsed ? 'solid' : 'dashed'} ${cluster.color}${isFocused ? 'CC' : isCollapsed ? '99' : '55'}`,
              boxShadow: isCollapsed ? 'var(--shadow-card)' : undefined,
              opacity: dimmed ? 0.2 : 1,
              pointerEvents: 'none',
            }}
          >
            <div
              data-faction-drag="1"
              onPointerDown={(e) => onStartFactionDrag(e, cluster)}
              onClick={(e) => e.stopPropagation()}
              className={`pointer-events-auto flex items-center justify-between gap-2 px-2.5 py-1.5 cursor-move ${
                isCollapsed ? '' : 'rounded-t-2xl'
              }`}
              style={{ background: `${cluster.color}14` }}
              title={tr(
                '拖拽标题栏整组移动该势力成员 · 单击聚焦此势力',
                'Drag header to move group · Click to focus faction'
              )}
            >
              <div className="flex items-center gap-1 min-w-0">
                <button
                  type="button"
                  data-faction-action="1"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleCollapseFaction(cluster.name);
                  }}
                  className="p-0.5 rounded hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                  style={{ color: cluster.color }}
                  title={
                    isCollapsed
                      ? tr('展开此势力成员', 'Expand faction members')
                      : tr('折叠为紧凑枢纽卡', 'Collapse into hub card')
                  }
                >
                  {isCollapsed ? (
                    <ChevronRight className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: cluster.color }}
                />
                <span
                  className="text-xs font-serif-editorial font-semibold truncate"
                  style={{ color: cluster.color }}
                >
                  {cluster.name}
                </span>
                <span
                  className="text-[10.5px] shrink-0 px-1.5 py-0.2 rounded-full"
                  style={{
                    background: 'var(--bg-elevated)',
                    color: 'var(--text-muted)',
                  }}
                >
                  {cluster.characterIds.length}
                </span>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                {cluster.linkedWorldId && (
                  <button
                    type="button"
                    data-faction-action="1"
                    onClick={(e) => {
                      e.stopPropagation();
                      onInspectWorld(cluster.linkedWorldId!);
                    }}
                    className="p-1 rounded-md hover:bg-[var(--bg-elevated)] cursor-pointer transition"
                    style={{ color: cluster.color }}
                    title={tr('打开同名世界观设定', 'Open linked lore entry')}
                  >
                    <BookOpen className="w-3 h-3" />
                  </button>
                )}
                <button
                  type="button"
                  data-faction-action="1"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenFactionRelationModal(cluster.name);
                  }}
                  className="p-1 rounded-md hover:bg-[var(--bg-elevated)] cursor-pointer transition"
                  style={{ color: cluster.color }}
                  title={tr('从此势力新建势力关系', 'New faction relation')}
                >
                  <Link2 className="w-3 h-3" />
                </button>
              </div>
            </div>

            {isCollapsed && (
              <div className="px-3 py-2 flex items-center justify-between gap-2 text-[10.5px]">
                <div className="flex items-center -space-x-1">
                  {cluster.characterIds.slice(0, 5).map((cid) => {
                    const mc = charMap.get(cid);
                    if (!mc) return null;
                    return (
                      <span
                        key={cid}
                        className="w-5 h-5 rounded-full flex items-center justify-center text-[9.5px] font-bold text-white border"
                        style={{
                          background: mc.color,
                          borderColor: 'var(--bg-elevated)',
                        }}
                        title={mc.name}
                      >
                        {mc.name.slice(0, 1)}
                      </span>
                    );
                  })}
                  {cluster.characterIds.length > 5 && (
                    <span
                      className="pl-2 text-[10px]"
                      style={{ color: 'var(--text-faint)' }}
                    >
                      +{cluster.characterIds.length - 5}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  data-faction-action="1"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleCollapseFaction(cluster.name);
                  }}
                  className="pointer-events-auto text-[10.5px] font-medium cursor-pointer hover:underline shrink-0"
                  style={{ color: cluster.color }}
                >
                  {tr('展开', 'Expand')}
                </button>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
};
