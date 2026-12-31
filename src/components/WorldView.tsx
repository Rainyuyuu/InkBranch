import React, { useEffect, useState } from 'react';
import { List, Map as MapIcon, Plus } from 'lucide-react';
import type { StoryTimelineSnapshot } from '../lib/storyTimelineSnapshot';
import { useNovelCore, useWorkbenchUI } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import { WorldCodexList } from './world/WorldCodexList';
import { WorldMapStudio } from './world/WorldMapStudio';

export interface WorldViewProps {
  forcedSubMode?: 'cards' | 'map';
  onChangeSubMode?: (sub: 'cards' | 'map') => void;
  headerSwitcher?: React.ReactNode;
  topBanner?: React.ReactNode;
  timelineSnapshot?: StoryTimelineSnapshot | null;
  requestedMapEntryId?: string | null;
  onConsumeRequestedMapEntry?: () => void;
}

export const WorldView: React.FC<WorldViewProps> = ({
  forcedSubMode,
  onChangeSubMode,
  headerSwitcher,
  topBanner,
  timelineSnapshot,
  requestedMapEntryId,
  onConsumeRequestedMapEntry,
}) => {
  const { tr } = useI18n();
  const { repo, addWorldEntry, updateWorldEntry, uploadAsset, resolveAssetUrl } = useNovelCore();
  const { inspector, setInspector } = useWorkbenchUI();

  const [subMode, setSubMode] = useState<'cards' | 'map'>('cards');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [activeMapEntryId, setActiveMapEntryId] = useState<string | null>(null);

  const activeSubMode = forcedSubMode ?? subMode;
  const switchSubMode = (next: 'cards' | 'map') => {
    if (onChangeSubMode) {
      onChangeSubMode(next);
    } else {
      setSubMode(next);
    }
  };

  useEffect(() => {
    if (!requestedMapEntryId) return;
    setActiveMapEntryId(requestedMapEntryId);
    onConsumeRequestedMapEntry?.();
  }, [requestedMapEntryId, onConsumeRequestedMapEntry]);

  const data = repo?.data;
  if (!data) return null;

  const mapCount = data.worldEntries.filter((w) => Boolean(w.mapImage)).length;

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
      {/* Sleek Single-Row 48px Header */}
      <header
        className="h-12 px-5 border-b flex items-center justify-between gap-3 shrink-0"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-3 min-w-0">
          {headerSwitcher ?? (
            <div
              className="flex rounded-xl p-0.5 text-xs"
              style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
            >
              <button
                type="button"
                onClick={() => switchSubMode('cards')}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium cursor-pointer transition"
                style={{
                  background: activeSubMode === 'cards' ? 'var(--bg-elevated)' : 'transparent',
                  color: activeSubMode === 'cards' ? 'var(--text-ink)' : 'var(--text-muted)',
                  boxShadow: activeSubMode === 'cards' ? 'var(--shadow-card)' : 'none',
                }}
              >
                <List
                  className="w-3.5 h-3.5"
                  style={{ color: activeSubMode === 'cards' ? 'var(--accent-indigo)' : 'var(--text-faint)' }}
                />
                {tr('设定百科', 'Codex')}
              </button>
              <button
                type="button"
                onClick={() => switchSubMode('map')}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium cursor-pointer transition"
                style={{
                  background: activeSubMode === 'map' ? 'var(--bg-elevated)' : 'transparent',
                  color: activeSubMode === 'map' ? 'var(--text-ink)' : 'var(--text-muted)',
                  boxShadow: activeSubMode === 'map' ? 'var(--shadow-card)' : 'none',
                }}
              >
                <MapIcon
                  className="w-3.5 h-3.5"
                  style={{ color: activeSubMode === 'map' ? 'var(--accent-indigo)' : 'var(--text-faint)' }}
                />
                {tr(`交互地图 (${mapCount})`, `Maps (${mapCount})`)}
              </button>
            </div>
          )}
          <span className="text-xs hidden lg:inline truncate" style={{ color: 'var(--text-faint)' }}>
            {activeSubMode === 'cards'
              ? tr(
                  '点击展开设定详情 · 支持多词条同屏对照 · 点击编辑打开完整词条',
                  'Click a row to expand details · Compare multiple entries · Click edit for full sheet'
                )
              : tr(
                  '点击「添加钉点」落点 · 双击含子图的钉点可下钻进入子地图 · 支持多张地图层级切换',
                  'Click "Add pin" to place · Double-click pins with sub-maps to drill down'
                )}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              addWorldEntry({
                category: catFilter === 'all' || catFilter === '__draft__' ? '' : catFilter,
              })
            }
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer shadow-xs"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            {tr('新建设定', 'New entry')}
          </button>
        </div>
      </header>

      {topBanner}

      {activeSubMode === 'map' ? (
        <WorldMapStudio
          data={data}
          activeMapEntryId={activeMapEntryId}
          onSelectMapEntryId={setActiveMapEntryId}
          timelineSnapshot={timelineSnapshot}
          setInspector={setInspector}
          updateWorldEntry={updateWorldEntry}
          uploadAsset={uploadAsset}
          resolveAssetUrl={resolveAssetUrl}
        />
      ) : (
        <WorldCodexList
          data={data}
          catFilter={catFilter}
          onCatFilterChange={setCatFilter}
          timelineSnapshot={timelineSnapshot}
          inspector={inspector}
          setInspector={setInspector}
          resolveAssetUrl={resolveAssetUrl}
          onOpenEntryMap={(entryId) => {
            setActiveMapEntryId(entryId);
            switchSubMode('map');
          }}
        />
      )}
    </div>
  );
};
