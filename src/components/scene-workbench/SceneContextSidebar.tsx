import React from 'react';
import { BookOpen, Users } from 'lucide-react';
import { getCharacterStateTimeline } from '../../lib/storyAnalytics';
import { useI18n } from '../../store/SettingsContext';
import type { NovelData, PlotCard, PlotEdge } from '../../types/novel';

export interface SceneEdgeLink {
  edge: PlotEdge;
  scene: PlotCard;
}

export interface SceneContextSidebarProps {
  card: PlotCard;
  data: NovelData;
  curChronoIdx: number;
  incomingEdges: SceneEdgeLink[];
  outgoingEdges: SceneEdgeLink[];
  resolveAssetUrl: (ref: string | undefined) => string;
  onToggleCharacter: (characterId: string) => void;
  onToggleWorldEntry: (worldId: string) => void;
  onInspectCharacter: (characterId: string) => void;
  onInspectWorldEntry: (worldId: string) => void;
  onInspectScene: (sceneId: string) => void;
}

export const SceneContextSidebar: React.FC<SceneContextSidebarProps> = ({
  card,
  data,
  curChronoIdx,
  incomingEdges,
  outgoingEdges,
  resolveAssetUrl,
  onToggleCharacter,
  onToggleWorldEntry,
  onInspectCharacter,
  onInspectWorldEntry,
  onInspectScene,
}) => {
  const { tr } = useI18n();

  return (
    <aside
      className="md:col-span-5 xl:col-span-4 border-t md:border-t-0 md:border-l overflow-y-auto p-5 space-y-5"
      style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-canvas)' }}
    >
      {/* Characters & Pre-Scene Cumulative State */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <Users className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
            <span>
              {tr('出场人物 & 本场前状态速览', 'Characters & prior state summary')}
            </span>
          </div>
          <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
            {tr(`已选 ${card.characterIds.length} 人`, `${card.characterIds.length} selected`)}
          </span>
        </div>

        {/* Restrained Linear Dot-Chip Character Picker */}
        <div className="flex flex-wrap gap-1.5">
          {data.characters.map((ch) => {
            const selected = card.characterIds.includes(ch.id);
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => onToggleCharacter(ch.id)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs cursor-pointer transition"
                style={{
                  background: selected ? 'var(--bg-elevated)' : 'var(--bg-subtle)',
                  color: selected ? 'var(--text-ink)' : 'var(--text-muted)',
                  border: selected
                    ? `1px solid ${ch.color}`
                    : '1px solid transparent',
                  boxShadow: selected ? 'var(--shadow-card)' : 'none',
                  fontWeight: selected ? 600 : 400,
                }}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: ch.color, opacity: selected ? 1 : 0.45 }}
                />
                {ch.name}
              </button>
            );
          })}
        </div>

        {/* Cumulative State Cards for Active Characters */}
        {card.characterIds.length > 0 && (
          <div className="space-y-2 pt-1">
            {card.characterIds.map((cid) => {
              const ch = data.characters.find((c) => c.id === cid);
              if (!ch) return null;
              const priorStates = getCharacterStateTimeline(cid, data).filter(
                (item) => curChronoIdx < 0 || item.chronoIndex < curChronoIdx
              );
              const latestByCat = new Map<string, string>();
              for (const st of priorStates) {
                latestByCat.set(st.change.category, st.change.detail);
              }
              return (
                <div
                  key={cid}
                  className="p-3 rounded-xl space-y-1.5"
                  style={{
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-ink)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {ch.avatar ? (
                        <img
                          src={resolveAssetUrl(ch.avatar)}
                          alt={ch.name}
                          className="w-6 h-6 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <span
                          className="w-6 h-6 rounded-full text-[11px] font-bold text-white flex items-center justify-center shrink-0"
                          style={{ background: ch.color }}
                        >
                          {ch.name.slice(0, 1)}
                        </span>
                      )}
                      <span className="text-xs font-semibold truncate">{ch.name}</span>
                      {ch.role && (
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded shrink-0"
                          style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                        >
                          {ch.role}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onInspectCharacter(ch.id)}
                      className="text-[11px] hover:underline cursor-pointer shrink-0"
                      style={{ color: 'var(--accent-indigo)' }}
                    >
                      {tr('档案', 'Profile')}
                    </button>
                  </div>

                  {latestByCat.size > 0 ? (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {Array.from(latestByCat.entries()).map(([k, v]) => (
                        <span
                          key={k}
                          className="text-[11px] px-2 py-0.5 rounded-md"
                          style={{
                            background: 'var(--accent-indigo-soft)',
                            color: 'var(--text-ink)',
                          }}
                        >
                          <strong style={{ color: 'var(--accent-indigo)' }}>
                            {k}
                            {tr('：', ': ')}
                          </strong>
                          {v}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                      {tr('走到本场前暂无状态变动记录', 'No prior state changes before this scene')}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Linked World Entries */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <BookOpen className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />
            <span>{tr('关联设定速览', 'Linked world entries')}</span>
          </div>
          <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
            {tr(`已选 ${card.worldIds.length} 条`, `${card.worldIds.length} selected`)}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {data.worldEntries.map((w) => {
            const selected = card.worldIds.includes(w.id);
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => onToggleWorldEntry(w.id)}
                className="px-2.5 py-1 rounded-full text-xs cursor-pointer transition"
                style={{
                  background: selected ? 'var(--accent-amber-soft)' : 'var(--bg-subtle)',
                  color: selected ? 'var(--accent-amber)' : 'var(--text-muted)',
                  border: `1px solid ${selected ? 'var(--accent-amber)' : 'transparent'}`,
                }}
              >
                {w.title}
              </button>
            );
          })}
        </div>

        {card.worldIds.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {card.worldIds.map((wid) => {
              const w = data.worldEntries.find((e) => e.id === wid);
              if (!w) return null;
              return (
                <div
                  key={wid}
                  className="p-2.5 rounded-xl space-y-1"
                  style={{
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-ink)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{w.title}</span>
                    <button
                      type="button"
                      onClick={() => onInspectWorldEntry(w.id)}
                      className="text-[11px] hover:underline cursor-pointer"
                      style={{ color: 'var(--accent-indigo)' }}
                    >
                      {tr('详情', 'Details')}
                    </button>
                  </div>
                  {w.summary && (
                    <p
                      className="text-[11px] leading-relaxed"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {w.summary}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Causal Connections from Plot Canvas */}
      {(incomingEdges.length > 0 || outgoingEdges.length > 0) && (
        <section className="space-y-2">
          <div className="text-xs font-semibold">
            {tr('画布因果衔接', 'Canvas causal links')}
          </div>
          <div className="space-y-1.5">
            {incomingEdges.map(({ edge, scene }) => (
              <button
                key={edge.id}
                type="button"
                onClick={() => onInspectScene(scene.id)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs cursor-pointer hover:border-[var(--accent-indigo)]"
                style={{
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-ink)',
                }}
              >
                <span className="truncate">
                  <span style={{ color: 'var(--text-faint)' }}>
                    {tr('前置 ← ', 'From ← ')}
                  </span>
                  <span className="font-medium">{scene.title}</span>
                </span>
                {edge.label && (
                  <span
                    className="text-[10px] px-1.5 py-0.5 rounded shrink-0"
                    style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                  >
                    {edge.label}
                  </span>
                )}
              </button>
            ))}
            {outgoingEdges.map(({ edge, scene }) => (
              <button
                key={edge.id}
                type="button"
                onClick={() => onInspectScene(scene.id)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs cursor-pointer hover:border-[var(--accent-indigo)]"
                style={{
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-ink)',
                }}
              >
                <span className="truncate">
                  <span style={{ color: 'var(--text-faint)' }}>
                    {tr('引出 → ', 'Leads to → ')}
                  </span>
                  <span className="font-medium">{scene.title}</span>
                </span>
                {edge.label && (
                  <span
                    className="text-[10px] px-1.5 py-0.5 rounded shrink-0"
                    style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                  >
                    {edge.label}
                  </span>
                )}
              </button>
            ))}
          </div>
        </section>
      )}
    </aside>
  );
};
