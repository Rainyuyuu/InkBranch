import React, { useMemo, useState } from 'react';
import { BookOpen, Clock, History, Map as MapIcon, Network, Users } from 'lucide-react';
import {
  computeStoryTimelineSnapshot,
  type StoryTimelineCursor,
} from '../lib/storyTimelineSnapshot';
import { useNovelCore, useWorkbenchUI } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import type { WorldSubView } from '../types/novel';
import { CharactersView } from './CharactersView';
import { CodexTimelineOverview } from './codex/CodexTimelineOverview';
import { CodexTimelineScrubber } from './codex/CodexTimelineScrubber';
import { WorldView } from './WorldView';

export const CodexHubView: React.FC = () => {
  const { tr } = useI18n();
  const { repo, addWorldEntry } = useNovelCore();
  const { worldSubView, setWorldSubView, setInspector } = useWorkbenchUI();

  const [timelineCursor, setTimelineCursor] = useState<StoryTimelineCursor>({
    mode: 'plot',
    targetId: null,
  });
  const [scrubberOpen, setScrubberOpen] = useState(false);
  const [requestedMapEntryId, setRequestedMapEntryId] = useState<string | null>(null);

  const data = repo?.data;

  const timelineSnapshot = useMemo(
    () => (data ? computeStoryTimelineSnapshot(data, timelineCursor) : null),
    [data, timelineCursor]
  );

  if (!data || !timelineSnapshot) return null;

  const mapCount = data.worldEntries.filter((w) => Boolean(w.mapImage)).length;
  const isSliced = !timelineSnapshot.isLatest;
  const showCompactBar = scrubberOpen || isSliced;

  const tabs: {
    id: WorldSubView;
    label: string;
    count?: number;
    icon: React.FC<{ className?: string; style?: React.CSSProperties }>;
  }[] = [
    { id: 'characters', label: tr('角色', 'Cast'), count: data.characters.length, icon: Users },
    { id: 'codex', label: tr('词条', 'Codex'), count: data.worldEntries.length, icon: BookOpen },
    { id: 'graph', label: tr('关系网', 'Graph'), icon: Network },
    { id: 'map', label: tr('地图', 'Maps'), count: mapCount > 0 ? mapCount : undefined, icon: MapIcon },
    { id: 'overview', label: tr('进度总览', 'Timeline'), icon: History },
  ];

  const handleOpenMap = (mapEntryId: string) => {
    setRequestedMapEntryId(mapEntryId);
    setWorldSubView('map');
  };

  const tabSwitcher = (
    <div className="flex items-center gap-2 shrink-0 min-w-0">
      <div
        className="flex rounded-xl p-0.5 text-xs shrink-0"
        style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = worldSubView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setWorldSubView(tab.id)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition whitespace-nowrap shrink-0"
              style={{
                background: active ? 'var(--bg-elevated)' : 'transparent',
                color: active ? 'var(--text-ink)' : 'var(--text-muted)',
                boxShadow: active ? 'var(--shadow-card)' : 'none',
              }}
            >
              <Icon
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: active ? 'var(--accent-indigo)' : 'var(--text-faint)' }}
              />
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className="text-[10px] font-mono-code tabular-nums"
                  style={{ color: active ? 'var(--accent-indigo)' : 'var(--text-faint)' }}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {worldSubView !== 'overview' && (
        <button
          type="button"
          onClick={() => setScrubberOpen((v) => !v)}
          className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition whitespace-nowrap shrink-0"
          style={
            isSliced
              ? {
                  background: 'var(--accent-amber-soft)',
                  color: 'var(--accent-amber)',
                  border: '1px solid color-mix(in srgb, var(--accent-amber) 45%, transparent)',
                }
              : scrubberOpen
                ? {
                    background: 'var(--accent-indigo-soft)',
                    color: 'var(--accent-indigo)',
                    border: '1px solid color-mix(in srgb, var(--accent-indigo) 35%, transparent)',
                  }
                : {
                    background: 'var(--bg-canvas)',
                    color: 'var(--text-muted)',
                    border: '1px solid var(--border-ink)',
                  }
          }
          title={tr('展开/收起共享故事进度条', 'Toggle shared story timeline scrubber')}
        >
          <Clock className="w-3 h-3 shrink-0" />
          <span className="truncate max-w-[110px]">
            {isSliced ? timelineSnapshot.activeLabel : tr('进度', 'Timeline')}
          </span>
        </button>
      )}
    </div>
  );

  const compactScrubberBar =
    showCompactBar && worldSubView !== 'overview' ? (
      <CodexTimelineScrubber
        stops={timelineSnapshot.stops}
        cursor={timelineCursor}
        onChangeCursor={setTimelineCursor}
        variant="compact"
        onClose={() => {
          setScrubberOpen(false);
          setTimelineCursor((prev) => ({ mode: prev.mode, targetId: null }));
        }}
      />
    ) : null;

  if (worldSubView === 'overview') {
    return (
      <CodexTimelineOverview
        data={data}
        headerSwitcher={tabSwitcher}
        snapshot={timelineSnapshot}
        cursor={timelineCursor}
        onChangeCursor={setTimelineCursor}
        onInspect={setInspector}
        onOpenMap={handleOpenMap}
        onNewWorldEntry={() => addWorldEntry({})}
      />
    );
  }

  if (worldSubView === 'characters' || worldSubView === 'graph') {
    return (
      <CharactersView
        forcedMode={worldSubView === 'graph' ? 'graph' : 'cards'}
        headerSwitcher={tabSwitcher}
        topBanner={compactScrubberBar}
        timelineSnapshot={timelineSnapshot}
      />
    );
  }

  return (
    <WorldView
      forcedSubMode={worldSubView === 'map' ? 'map' : 'cards'}
      onChangeSubMode={(sub) => setWorldSubView(sub === 'map' ? 'map' : 'codex')}
      headerSwitcher={tabSwitcher}
      topBanner={compactScrubberBar}
      timelineSnapshot={timelineSnapshot}
      requestedMapEntryId={requestedMapEntryId}
      onConsumeRequestedMapEntry={() => setRequestedMapEntryId(null)}
    />
  );
};
