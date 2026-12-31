import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Crosshair,
  EyeOff,
  LayoutGrid,
  Layers,
  Link2,
  Maximize2,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { clampZoom } from '../../lib/canvasTouch';
import type { CharacterGraphFocus } from '../../lib/characterGraphLayout';
import { useI18n } from '../../store/SettingsContext';
import type { Character, Point2D } from '../../types/novel';
import { GRAPH_MAX_ZOOM, GRAPH_MIN_ZOOM } from './characterGraphShared';

export interface CharacterGraphToolbarProps {
  showFactions: boolean;
  onToggleShowFactions: () => void;
  allFactionNames: string[];
  allFactionsCollapsed: boolean;
  onToggleCollapseAllFactions: () => void;
  onAutoArrange: () => void;
  hideIsolated: boolean;
  isolatedCount: number;
  onToggleHideIsolated: () => void;
  focus: CharacterGraphFocus;
  onSetFocus: (next: CharacterGraphFocus) => void;
  factionMemberCountMap: Map<string, number>;
  effectiveCharacters: Character[];
  charMap: Map<string, Character>;
  onFocusAndCenterCharacter: (ch: Character) => void;
  connectSourceId: string | null;
  graphZoom: number;
  onSetGraphZoom: React.Dispatch<React.SetStateAction<number>>;
  onSetGraphPan: React.Dispatch<React.SetStateAction<Point2D>>;
}

export const CharacterGraphToolbar: React.FC<CharacterGraphToolbarProps> = ({
  showFactions,
  onToggleShowFactions,
  allFactionNames,
  allFactionsCollapsed,
  onToggleCollapseAllFactions,
  onAutoArrange,
  hideIsolated,
  isolatedCount,
  onToggleHideIsolated,
  focus,
  onSetFocus,
  factionMemberCountMap,
  effectiveCharacters,
  charMap,
  onFocusAndCenterCharacter,
  connectSourceId,
  graphZoom,
  onSetGraphZoom,
  onSetGraphPan,
}) => {
  const { tr } = useI18n();
  const [factionMenuOpen, setFactionMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const factionMenuRef = useRef<HTMLDivElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!factionMenuOpen && !searchOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (factionMenuOpen) {
          e.preventDefault();
          e.stopImmediatePropagation();
          setFactionMenuOpen(false);
        } else if (searchOpen) {
          e.preventDefault();
          e.stopImmediatePropagation();
          setSearchOpen(false);
          setSearchQuery('');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [factionMenuOpen, searchOpen]);

  useEffect(() => {
    if (!factionMenuOpen && !searchOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        factionMenuOpen &&
        factionMenuRef.current &&
        !factionMenuRef.current.contains(e.target as Node)
      ) {
        setFactionMenuOpen(false);
      }
      if (
        searchOpen &&
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [factionMenuOpen, searchOpen]);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return effectiveCharacters.slice(0, 8);
    return effectiveCharacters
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.alias.toLowerCase().includes(q) ||
          c.faction.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [effectiveCharacters, searchQuery]);

  const handlePickCharacter = (targetChar: Character) => {
    setSearchOpen(false);
    setSearchQuery('');
    onFocusAndCenterCharacter(targetChar);
  };

  const activeFocusLabel =
    focus.kind === 'faction'
      ? tr(`聚焦势力：${focus.faction}`, `Faction: ${focus.faction}`)
      : focus.kind === 'character'
        ? tr(
            `聚焦人物：${charMap.get(focus.characterId)?.name ?? ''}`,
            `Character: ${charMap.get(focus.characterId)?.name ?? ''}`
          )
        : '';

  return (
    <>
      {/* Top-Left Single-Row Compact Control & Faction Focus Dock */}
      <div
        data-graph-dock="1"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="absolute top-3 left-3 z-30 flex flex-wrap items-center gap-1.5 max-w-[calc(100%-24px)]"
      >
        <div className="inline-flex items-center gap-1 rounded-xl p-1 ink-floating-dock text-xs whitespace-nowrap">
          <button
            type="button"
            onClick={onToggleShowFactions}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition whitespace-nowrap shrink-0"
            style={{
              background: showFactions ? 'var(--accent-indigo-soft)' : 'transparent',
              color: showFactions ? 'var(--accent-indigo)' : 'var(--text-muted)',
            }}
            title={tr('显示或隐藏势力分区底框与势力连线', 'Show or hide faction zones and links')}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>{tr('势力分区', 'Factions')}</span>
          </button>

          {showFactions && allFactionNames.length > 0 && (
            <button
              type="button"
              onClick={onToggleCollapseAllFactions}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
              style={{
                background: allFactionsCollapsed ? 'var(--accent-amber-soft)' : 'transparent',
                color: allFactionsCollapsed ? 'var(--accent-amber)' : 'var(--text-muted)',
              }}
              title={
                allFactionsCollapsed
                  ? tr('展开全部势力框', 'Expand all factions')
                  : tr('折叠全部势力为紧凑枢纽卡（宏观格局视图）', 'Collapse all factions into hub cards')
              }
            >
              {allFactionsCollapsed ? (
                <ChevronsUpDown className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <ChevronsDownUp className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {allFactionsCollapsed ? tr('展开势力', 'Expand') : tr('折叠势力', 'Collapse')}
              </span>
            </button>
          )}

          <div className="h-3.5 w-px mx-0.5 shrink-0" style={{ background: 'var(--border-ink)' }} />
          <button
            type="button"
            onClick={onAutoArrange}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
            style={{ color: 'var(--text-ink)' }}
            title={
              showFactions && allFactionNames.length > 0
                ? tr('按势力自动分群排布并居中', 'Auto-arrange grouped by faction')
                : tr('按关系中心度自动排布并居中', 'Auto-arrange by relationship degree')
            }
          >
            <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">{tr('一键整理', 'Auto layout')}</span>
          </button>

          <button
            type="button"
            onClick={onToggleHideIsolated}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition whitespace-nowrap shrink-0"
            style={{
              background: hideIsolated ? 'var(--accent-indigo-soft)' : 'transparent',
              color: hideIsolated ? 'var(--accent-indigo)' : 'var(--text-muted)',
            }}
            title={tr('隐藏当前无连线的孤立/路人角色', 'Hide characters with zero visible relations')}
          >
            <EyeOff className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">
              {hideIsolated && isolatedCount > 0
                ? tr(`已藏 ${isolatedCount}`, `Hidden ${isolatedCount}`)
                : tr('藏孤立', 'Declutter')}
            </span>
          </button>

          {/* Editorial Custom Faction Filter Dropdown */}
          {allFactionNames.length > 0 && (
            <>
              <div className="h-3.5 w-px mx-0.5 shrink-0" style={{ background: 'var(--border-ink)' }} />
              <div ref={factionMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setFactionMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition max-w-[160px]"
                  style={{
                    background:
                      focus.kind === 'faction' ? 'var(--accent-indigo-soft)' : 'transparent',
                    color:
                      focus.kind === 'faction' ? 'var(--accent-indigo)' : 'var(--text-muted)',
                  }}
                >
                  <span className="truncate">
                    {focus.kind === 'faction' ? focus.faction : tr('全部势力', 'All factions')}
                  </span>
                  <ChevronDown className="w-3 h-3 shrink-0" />
                </button>

                {factionMenuOpen && (
                  <div
                    className="absolute left-0 top-full mt-1.5 min-w-[180px] rounded-xl border p-1 z-50 space-y-0.5"
                    style={{
                      background: 'var(--bg-elevated)',
                      borderColor: 'var(--border-strong)',
                      boxShadow: 'var(--shadow-float)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSetFocus({ kind: 'none' });
                        setFactionMenuOpen(false);
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] cursor-pointer hover:bg-[var(--bg-hover)] text-left"
                      style={{
                        color: focus.kind === 'none' ? 'var(--accent-indigo)' : 'var(--text-ink)',
                        fontWeight: focus.kind === 'none' ? 600 : 400,
                      }}
                    >
                      <span>{tr('全部势力', 'All factions')}</span>
                      {focus.kind === 'none' && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                    {allFactionNames.map((name) => {
                      const active = focus.kind === 'faction' && focus.faction === name;
                      const count = factionMemberCountMap.get(name) ?? 0;
                      return (
                        <button
                          key={name}
                          type="button"
                          onClick={() => {
                            onSetFocus({ kind: 'faction', faction: name });
                            setFactionMenuOpen(false);
                          }}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] cursor-pointer hover:bg-[var(--bg-hover)] text-left"
                          style={{
                            background: active ? 'var(--accent-indigo-soft)' : 'transparent',
                            color: active ? 'var(--accent-indigo)' : 'var(--text-ink)',
                            fontWeight: active ? 600 : 400,
                          }}
                        >
                          <span className="truncate">{name}</span>
                          <span
                            className="text-[10px] font-mono-code shrink-0"
                            style={{ color: 'var(--text-faint)' }}
                          >
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {/* Quick Character Search & Locate */}
          <div className="h-3.5 w-px mx-0.5 shrink-0" style={{ background: 'var(--border-ink)' }} />
          <div ref={searchBoxRef} className="relative">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)]"
              style={{
                background: searchOpen ? 'var(--accent-indigo-soft)' : 'transparent',
                color: searchOpen ? 'var(--accent-indigo)' : 'var(--text-muted)',
              }}
              title={tr('搜人名快速定位并聚焦', 'Find & focus character')}
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
            </button>

            {searchOpen && (
              <div
                className="absolute right-0 top-full mt-1.5 w-56 rounded-xl border p-1.5 z-50 space-y-1"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border-strong)',
                  boxShadow: 'var(--shadow-float)',
                }}
              >
                <input
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && searchMatches[0]) {
                      e.preventDefault();
                      handlePickCharacter(searchMatches[0]);
                    }
                  }}
                  placeholder={tr('搜姓名、别名或势力…', 'Search name or faction…')}
                  className="w-full px-2.5 py-1 rounded-lg text-xs outline-none"
                  style={{
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-input)',
                    color: 'var(--text-ink)',
                  }}
                />
                <div className="max-h-48 overflow-y-auto space-y-0.5">
                  {searchMatches.length === 0 ? (
                    <div className="py-2 text-center text-[11px]" style={{ color: 'var(--text-faint)' }}>
                      {tr('无匹配角色', 'No match')}
                    </div>
                  ) : (
                    searchMatches.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handlePickCharacter(c)}
                        className="w-full flex items-center gap-2 px-2 py-1 rounded-lg text-xs hover:bg-[var(--bg-hover)] cursor-pointer text-left"
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: c.color }}
                        />
                        <span className="font-medium truncate flex-1">{c.name}</span>
                        {c.faction && (
                          <span
                            className="text-[10px] truncate max-w-[78px]"
                            style={{ color: 'var(--text-faint)' }}
                          >
                            {c.faction}
                          </span>
                        )}
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {focus.kind === 'character' && (
          <button
            type="button"
            onClick={() => onSetFocus({ kind: 'none' })}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium cursor-pointer ink-floating-dock whitespace-nowrap shrink-0"
            style={{ color: 'var(--accent-indigo)' }}
            title={tr('清除聚焦（Esc）', 'Clear focus (Esc)')}
          >
            <Crosshair className="w-3 h-3 shrink-0" />
            <span>{activeFocusLabel}</span>
            <X className="w-3 h-3 shrink-0" />
          </button>
        )}
      </div>

      {/* Active port drag-connect banner */}
      {connectSourceId && (
        <div
          className="absolute top-14 left-1/2 -translate-x-1/2 z-30 px-4 py-1.5 rounded-full text-xs font-medium text-white shadow-lg flex items-center gap-2"
          style={{ background: 'var(--accent-indigo)' }}
        >
          <Link2 className="w-3.5 h-3.5 shrink-0" />
          <span>
            {tr(
              `拖到目标角色上松手以建立关系（起点：${charMap.get(connectSourceId)?.name ?? ''}）`,
              `Release over a target character to link (from: ${charMap.get(connectSourceId)?.name ?? ''})`
            )}
          </span>
        </div>
      )}

      {/* Bottom-Right Zoom Controls */}
      <div
        data-graph-dock="1"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="absolute bottom-4 right-4 z-30 flex items-center rounded-xl p-1 ink-floating-dock text-xs"
      >
        <button
          type="button"
          onClick={() => onSetGraphZoom((z) => clampZoom(z - 0.1, GRAPH_MIN_ZOOM, GRAPH_MAX_ZOOM))}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
          title={tr('缩小', 'Zoom out')}
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <span
          className="px-2 text-[11px] font-mono-code min-w-[44px] text-center"
          style={{ color: 'var(--text-muted)' }}
        >
          {Math.round(graphZoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => onSetGraphZoom((z) => clampZoom(z + 0.1, GRAPH_MIN_ZOOM, GRAPH_MAX_ZOOM))}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
          title={tr('放大', 'Zoom in')}
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <div className="h-3.5 w-px mx-0.5" style={{ background: 'var(--border-ink)' }} />
        <button
          type="button"
          onClick={() => {
            onSetGraphZoom(1);
            onSetGraphPan({ x: 0, y: 0 });
          }}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
          title={tr('重置视角', 'Reset view')}
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </>
  );
};
