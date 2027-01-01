import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Plus, Search, Users, X } from 'lucide-react';
import { scanManuscriptEntities } from '../../lib/manuscriptScanner';
import { getCharacterStateTimeline, getWorldStateTimeline } from '../../lib/storyAnalytics';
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

const ALIAS_SPLIT_RE = /[,，、/／]+/;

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
  const [dismissedAutoChars, setDismissedAutoChars] = useState<Set<string>>(() => new Set());
  const [dismissedAutoWorlds, setDismissedAutoWorlds] = useState<Set<string>>(() => new Set());
  const [charPickerOpen, setCharPickerOpen] = useState(false);
  const [worldPickerOpen, setWorldPickerOpen] = useState(false);
  const [charQuery, setCharQuery] = useState('');
  const [worldQuery, setWorldQuery] = useState('');
  const charPickerRef = useRef<HTMLDivElement | null>(null);
  const worldPickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDismissedAutoChars(new Set());
    setDismissedAutoWorlds(new Set());
    setCharPickerOpen(false);
    setWorldPickerOpen(false);
    setCharQuery('');
    setWorldQuery('');
  }, [card.id]);

  useEffect(() => {
    if (!charPickerOpen && !worldPickerOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (charPickerOpen && charPickerRef.current && !charPickerRef.current.contains(e.target as Node)) {
        setCharPickerOpen(false);
      }
      if (worldPickerOpen && worldPickerRef.current && !worldPickerRef.current.contains(e.target as Node)) {
        setWorldPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [charPickerOpen, worldPickerOpen]);

  // Debounced combined text for zero-jank entity scanning
  const rawCombinedText = useMemo(
    () => [card.title, card.summary, ...card.beats, card.notes].join('\n'),
    [card.beats, card.notes, card.summary, card.title]
  );
  const [debouncedText, setDebouncedText] = useState(rawCombinedText);

  useEffect(() => {
    setDebouncedText((prev) => (prev === rawCombinedText ? prev : prev));
    const timer = window.setTimeout(() => {
      setDebouncedText(rawCombinedText);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [rawCombinedText]);

  // Sync immediately when switching cards
  useEffect(() => {
    setDebouncedText(rawCombinedText);
    // Intentionally syncs immediately only when the active card changes.
  }, [card.id]);

  const charById = useMemo(
    () => new Map(data.characters.map((c) => [c.id, c])),
    [data.characters]
  );
  const worldById = useMemo(
    () => new Map(data.worldEntries.map((w) => [w.id, w])),
    [data.worldEntries]
  );

  // Auto-detect characters & world entries from title + summary + beats + notes (min 2 chars to avoid noise)
  const { autoCharIds, autoWorldIds } = useMemo(() => {
    if (!debouncedText.trim()) {
      return { autoCharIds: [] as string[], autoWorldIds: [] as string[] };
    }
    const scan = scanManuscriptEntities(debouncedText, data);
    const lowerText = debouncedText.toLowerCase();

    const filteredChars = scan.characterIds.filter((cid) => {
      const ch = charById.get(cid);
      if (!ch) return false;
      if (ch.name.trim().length >= 2) return true;
      if (ch.alias) {
        return ch.alias
          .split(ALIAS_SPLIT_RE)
          .map((a) => a.trim().toLowerCase())
          .some((a) => a.length >= 2 && lowerText.includes(a));
      }
      return false;
    });

    return {
      autoCharIds: filteredChars,
      autoWorldIds: scan.worldIds,
    };
  }, [charById, data, debouncedText]);

  const manualCharSet = useMemo(() => new Set(card.characterIds), [card.characterIds]);
  const manualWorldSet = useMemo(() => new Set(card.worldIds), [card.worldIds]);

  const activeCharIds = useMemo(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const cid of card.characterIds) {
      if (charById.has(cid) && !seen.has(cid)) {
        seen.add(cid);
        out.push(cid);
      }
    }
    for (const cid of autoCharIds) {
      if (!seen.has(cid) && !dismissedAutoChars.has(cid)) {
        seen.add(cid);
        out.push(cid);
      }
    }
    return out;
  }, [autoCharIds, card.characterIds, charById, dismissedAutoChars]);

  const activeWorldIds = useMemo(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const wid of card.worldIds) {
      if (worldById.has(wid) && !seen.has(wid)) {
        seen.add(wid);
        out.push(wid);
      }
    }
    for (const wid of autoWorldIds) {
      if (!seen.has(wid) && !dismissedAutoWorlds.has(wid)) {
        seen.add(wid);
        out.push(wid);
      }
    }
    return out;
  }, [autoWorldIds, card.worldIds, dismissedAutoWorlds, worldById]);

  const activeCharSet = useMemo(() => new Set(activeCharIds), [activeCharIds]);
  const activeWorldSet = useMemo(() => new Set(activeWorldIds), [activeWorldIds]);

  const charSearchResults = useMemo(() => {
    const q = charQuery.trim().toLowerCase();
    return data.characters
      .filter((c) => !activeCharSet.has(c.id))
      .filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.alias.toLowerCase().includes(q) ||
          c.role.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [activeCharSet, charQuery, data.characters]);

  const worldSearchResults = useMemo(() => {
    const q = worldQuery.trim().toLowerCase();
    return data.worldEntries
      .filter((w) => !activeWorldSet.has(w.id))
      .filter(
        (w) =>
          !q ||
          w.title.toLowerCase().includes(q) ||
          w.category.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [activeWorldSet, data.worldEntries, worldQuery]);

  const handleRemoveChar = (cid: string) => {
    if (manualCharSet.has(cid)) {
      onToggleCharacter(cid);
    } else {
      setDismissedAutoChars((prev) => new Set(prev).add(cid));
    }
  };

  const handleAddChar = (cid: string) => {
    setDismissedAutoChars((prev) => {
      if (!prev.has(cid)) return prev;
      const next = new Set(prev);
      next.delete(cid);
      return next;
    });
    if (!manualCharSet.has(cid)) {
      onToggleCharacter(cid);
    }
    setCharQuery('');
    setCharPickerOpen(false);
  };

  const handleRemoveWorld = (wid: string) => {
    if (manualWorldSet.has(wid)) {
      onToggleWorldEntry(wid);
    } else {
      setDismissedAutoWorlds((prev) => new Set(prev).add(wid));
    }
  };

  const handleAddWorld = (wid: string) => {
    setDismissedAutoWorlds((prev) => {
      if (!prev.has(wid)) return prev;
      const next = new Set(prev);
      next.delete(wid);
      return next;
    });
    if (!manualWorldSet.has(wid)) {
      onToggleWorldEntry(wid);
    }
    setWorldQuery('');
    setWorldPickerOpen(false);
  };

  return (
    <aside
      className="md:col-span-5 xl:col-span-4 border-t md:border-t-0 md:border-l overflow-y-auto p-5 space-y-5"
      style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-canvas)' }}
    >
      {/* Characters & Pre-Scene Cumulative State (Auto-detected + Searchable Picker) */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold min-w-0">
            <Users className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
            <span className="truncate">
              {tr('出场人物 & 状态速览', 'Characters & prior state')}
            </span>
            {activeCharIds.length > 0 && (
              <span className="text-[11px] font-normal" style={{ color: 'var(--text-faint)' }}>
                {activeCharIds.length}
              </span>
            )}
          </div>

          <div ref={charPickerRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setWorldPickerOpen(false);
                setCharPickerOpen((v) => !v);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)]"
              style={{
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-muted)',
              }}
            >
              <Plus className="w-3 h-3" />
              {tr('补充', 'Add')}
            </button>

            {charPickerOpen && (
              <div
                className="absolute right-0 top-full mt-1.5 w-60 rounded-xl border p-1.5 z-40 space-y-1"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border-strong)',
                  boxShadow: 'var(--shadow-float)',
                }}
              >
                <div
                  className="flex items-center gap-1.5 px-2 py-1 rounded-lg"
                  style={{ background: 'var(--bg-input)', border: '1px solid var(--border-input)' }}
                >
                  <Search className="w-3 h-3 shrink-0" style={{ color: 'var(--text-faint)' }} />
                  <input
                    value={charQuery}
                    onChange={(e) => setCharQuery(e.target.value)}
                    placeholder={tr('搜索角色姓名/别名…', 'Search name/alias…')}
                    className="w-full bg-transparent text-xs outline-none border-0 shadow-none"
                    autoFocus
                  />
                </div>
                <div className="max-h-48 overflow-y-auto space-y-0.5">
                  {charSearchResults.length === 0 ? (
                    <div className="px-2 py-3 text-center text-[11px]" style={{ color: 'var(--text-faint)' }}>
                      {tr('没有可补充的角色', 'No more characters')}
                    </div>
                  ) : (
                    charSearchResults.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => handleAddChar(ch.id)}
                        className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)] text-left"
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ background: ch.color }}
                          />
                          <span className="truncate font-medium">{ch.name}</span>
                        </span>
                        {ch.role && (
                          <span className="text-[10px] shrink-0" style={{ color: 'var(--text-faint)' }}>
                            {ch.role}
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

        {activeCharIds.length === 0 ? (
          <p className="text-[11px] leading-relaxed px-1" style={{ color: 'var(--text-faint)' }}>
            {tr(
              '在细纲里直接写人物名会自动识别，也可点右上角「+ 补充」。',
              'Characters mentioned in the outline appear automatically, or click "+ Add".'
            )}
          </p>
        ) : (
          <div className="space-y-2">
            {activeCharIds.map((cid) => {
              const ch = charById.get(cid);
              if (!ch) return null;
              const isAuto = !manualCharSet.has(cid);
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
                      {isAuto && (
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded shrink-0"
                          style={{ background: 'var(--bg-subtle)', color: 'var(--text-faint)' }}
                          title={tr('从文本中自动识别', 'Auto-detected from text')}
                        >
                          {tr('自动', 'Auto')}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onInspectCharacter(ch.id)}
                        className="text-[11px] hover:underline cursor-pointer"
                        style={{ color: 'var(--accent-indigo)' }}
                      >
                        {tr('档案', 'Profile')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveChar(ch.id)}
                        className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{ color: 'var(--text-faint)' }}
                        title={isAuto ? tr('忽略此自动识别', 'Dismiss auto-detected') : tr('移出本情节', 'Remove')}
                        aria-label={tr('移除角色', 'Remove character')}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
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
                      {tr('此前暂无状态变动记录', 'No prior state changes')}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Linked World Entries (Auto-detected + Searchable Picker) */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold min-w-0">
            <BookOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-amber)' }} />
            <span className="truncate">{tr('关联设定速览', 'Linked world entries')}</span>
            {activeWorldIds.length > 0 && (
              <span className="text-[11px] font-normal" style={{ color: 'var(--text-faint)' }}>
                {activeWorldIds.length}
              </span>
            )}
          </div>

          <div ref={worldPickerRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setCharPickerOpen(false);
                setWorldPickerOpen((v) => !v);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)]"
              style={{
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-muted)',
              }}
            >
              <Plus className="w-3 h-3" />
              {tr('补充', 'Add')}
            </button>

            {worldPickerOpen && (
              <div
                className="absolute right-0 top-full mt-1.5 w-60 rounded-xl border p-1.5 z-40 space-y-1"
                style={{
                  background: 'var(--bg-elevated)',
                  borderColor: 'var(--border-strong)',
                  boxShadow: 'var(--shadow-float)',
                }}
              >
                <div
                  className="flex items-center gap-1.5 px-2 py-1 rounded-lg"
                  style={{ background: 'var(--bg-input)', border: '1px solid var(--border-input)' }}
                >
                  <Search className="w-3 h-3 shrink-0" style={{ color: 'var(--text-faint)' }} />
                  <input
                    value={worldQuery}
                    onChange={(e) => setWorldQuery(e.target.value)}
                    placeholder={tr('搜索设定词条…', 'Search world entry…')}
                    className="w-full bg-transparent text-xs outline-none border-0 shadow-none"
                    autoFocus
                  />
                </div>
                <div className="max-h-48 overflow-y-auto space-y-0.5">
                  {worldSearchResults.length === 0 ? (
                    <div className="px-2 py-3 text-center text-[11px]" style={{ color: 'var(--text-faint)' }}>
                      {tr('没有可补充的设定', 'No more entries')}
                    </div>
                  ) : (
                    worldSearchResults.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => handleAddWorld(w.id)}
                        className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)] text-left"
                      >
                        <span className="truncate font-medium">{w.title}</span>
                        {w.category && (
                          <span className="text-[10px] shrink-0" style={{ color: 'var(--text-faint)' }}>
                            {w.category}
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

        {activeWorldIds.length === 0 ? (
          <p className="text-[11px] leading-relaxed px-1" style={{ color: 'var(--text-faint)' }}>
            {tr(
              '在细纲里直接写设定名会自动识别，也可点右上角「+ 补充」。',
              'World entries mentioned in the outline appear automatically, or click "+ Add".'
            )}
          </p>
        ) : (
          <div className="space-y-1.5">
            {activeWorldIds.map((wid) => {
              const w = worldById.get(wid);
              if (!w) return null;
              const isAuto = !manualWorldSet.has(wid);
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
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs font-semibold truncate">{w.title}</span>
                      {isAuto && (
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded shrink-0"
                          style={{ background: 'var(--bg-subtle)', color: 'var(--text-faint)' }}
                          title={tr('从文本中自动识别', 'Auto-detected from text')}
                        >
                          {tr('自动', 'Auto')}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onInspectWorldEntry(w.id)}
                        className="text-[11px] hover:underline cursor-pointer"
                        style={{ color: 'var(--accent-indigo)' }}
                      >
                        {tr('详情', 'Details')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveWorld(w.id)}
                        className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{ color: 'var(--text-faint)' }}
                        title={isAuto ? tr('忽略此自动识别', 'Dismiss auto-detected') : tr('移出本情节', 'Remove')}
                        aria-label={tr('移除设定', 'Remove entry')}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  {w.summary && (
                    <p
                      className="text-[11px] leading-relaxed"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {w.summary}
                    </p>
                  )}
                  {(() => {
                    const priorWorldStates =
                      curChronoIdx < 0
                        ? []
                        : getWorldStateTimeline(wid, data).filter(
                            (item) => item.chronoIndex < curChronoIdx
                          );
                    if (priorWorldStates.length === 0) return null;
                    const latestByCat = new Map<string, string>();
                    for (const st of priorWorldStates) {
                      latestByCat.set(st.change.category, st.change.detail);
                    }
                    return (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {Array.from(latestByCat.entries()).map(([k, v]) => (
                          <span
                            key={k}
                            className="text-[11px] px-2 py-0.5 rounded-md"
                            style={{
                              background: 'var(--accent-amber-soft)',
                              color: 'var(--text-ink)',
                            }}
                          >
                            <strong style={{ color: 'var(--accent-amber)' }}>
                              {k}
                              {tr('：', ': ')}
                            </strong>
                            {v}
                          </span>
                        ))}
                      </div>
                    );
                  })()}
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
