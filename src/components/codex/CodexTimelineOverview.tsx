import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Flag,
  LayoutGrid,
  Map as MapIcon,
  MapPin as MapPinIcon,
  Plus,
  Search,
  Table2,
  Users,
  X,
} from 'lucide-react';
import {
  FORESHADOWING_KIND_MAP,
  getForeshadowingKindLabel,
} from '../../lib/storyConstants';
import {
  buildStoryEvolutionMatrix,
  type EvolutionMatrixRowKind,
  type StoryTimelineCursor,
  type StoryTimelineSnapshot,
  type TimelineMapPinSnapshot,
} from '../../lib/storyTimelineSnapshot';
import { useI18n } from '../../store/SettingsContext';
import type { InspectorTarget, NovelData } from '../../types/novel';
import { MentionRichText } from '../MentionField';
import { CodexTimelineScrubber } from './CodexTimelineScrubber';

type OverviewMode = 'board' | 'matrix';
type SnapshotSectionFilter = 'all' | 'characters' | 'world' | 'maps' | 'foreshadowings';
type MatrixKindFilter = 'all' | EvolutionMatrixRowKind;

export interface CodexTimelineOverviewProps {
  data: NovelData;
  headerSwitcher: React.ReactNode;
  snapshot: StoryTimelineSnapshot;
  cursor: StoryTimelineCursor;
  onChangeCursor: (next: StoryTimelineCursor) => void;
  onInspect: (target: InspectorTarget) => void;
  onOpenMap: (mapEntryId: string) => void;
  onNewWorldEntry: () => void;
}

export const CodexTimelineOverview: React.FC<CodexTimelineOverviewProps> = ({
  data,
  headerSwitcher,
  snapshot,
  cursor,
  onChangeCursor,
  onInspect,
  onOpenMap,
  onNewWorldEntry,
}) => {
  const { locale, tr } = useI18n();
  const [overviewMode, setOverviewMode] = useState<OverviewMode>('board');
  const [sectionFilter, setSectionFilter] = useState<SnapshotSectionFilter>('all');
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [showQuietChars, setShowQuietChars] = useState(false);
  const [showQuietWorlds, setShowQuietWorlds] = useState(false);
  const [issuesOpen, setIssuesOpen] = useState(true);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    characters: true,
    world: true,
    maps: true,
    foreshadowings: true,
  });

  // Matrix filters
  const [matrixFilter, setMatrixFilter] = useState<MatrixKindFilter>('all');
  const [matrixQuery, setMatrixQuery] = useState('');

  const toggleGroup = (key: string) =>
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));

  const stepTotalCount =
    snapshot.stepCharChanges.length +
    snapshot.stepWorldChanges.length +
    snapshot.stepRelationChanges.length +
    snapshot.stepForeshadowings.length +
    snapshot.stepMapPins.length;

  const warningCount = snapshot.issues.filter((i) => i.severity === 'warning').length;

  const { activeChars, quietChars } = useMemo(() => {
    const sorted = [...snapshot.characters].sort((a, b) => {
      if ((a.stepChanges.length > 0) !== (b.stepChanges.length > 0)) {
        return a.stepChanges.length > 0 ? -1 : 1;
      }
      if (a.totalChangesUpToCursor !== b.totalChangesUpToCursor) {
        return b.totalChangesUpToCursor - a.totalChangesUpToCursor;
      }
      if (a.hasAppeared !== b.hasAppeared) return a.hasAppeared ? -1 : 1;
      return 0;
    });
    return {
      activeChars: sorted.filter(
        (c) => c.stepChanges.length > 0 || c.totalChangesUpToCursor > 0
      ),
      quietChars: sorted.filter(
        (c) => c.stepChanges.length === 0 && c.totalChangesUpToCursor === 0
      ),
    };
  }, [snapshot.characters]);

  const { activeWorlds, quietWorlds } = useMemo(() => {
    const sorted = [...snapshot.worldEntries].sort((a, b) => {
      if ((a.stepChanges.length > 0) !== (b.stepChanges.length > 0)) {
        return a.stepChanges.length > 0 ? -1 : 1;
      }
      if (a.totalChangesUpToCursor !== b.totalChangesUpToCursor) {
        return b.totalChangesUpToCursor - a.totalChangesUpToCursor;
      }
      if (a.hasAppeared !== b.hasAppeared) return a.hasAppeared ? -1 : 1;
      return 0;
    });
    return {
      activeWorlds: sorted.filter(
        (w) => w.stepChanges.length > 0 || w.totalChangesUpToCursor > 0
      ),
      quietWorlds: sorted.filter(
        (w) => w.stepChanges.length === 0 && w.totalChangesUpToCursor === 0
      ),
    };
  }, [snapshot.worldEntries]);

  const unappearedCharCount = useMemo(
    () => snapshot.characters.filter((c) => !c.hasAppeared).length,
    [snapshot.characters]
  );

  const mapGroups = useMemo(() => {
    const map = new Map<
      string,
      { mapEntryId: string; title: string; pins: TimelineMapPinSnapshot[] }
    >();
    for (const ps of snapshot.mapPins) {
      if (
        onlyChanged &&
        ps.status !== 'triggered-now' &&
        ps.status !== 'active' &&
        ps.status !== 'broken'
      ) {
        continue;
      }
      const existing = map.get(ps.mapEntryId) ?? {
        mapEntryId: ps.mapEntryId,
        title: ps.mapEntryTitle,
        pins: [],
      };
      existing.pins.push(ps);
      map.set(ps.mapEntryId, existing);
    }
    return Array.from(map.values());
  }, [onlyChanged, snapshot.mapPins]);

  const visibleForeshadowings = useMemo(() => {
    if (!onlyChanged) return snapshot.foreshadowings;
    return snapshot.foreshadowings.filter((f) => f.stepMilestones.length > 0 || f.isStale);
  }, [onlyChanged, snapshot.foreshadowings]);

  const showGroup = (key: SnapshotSectionFilter) =>
    sectionFilter === 'all' || sectionFilter === key;

  const matrix = useMemo(() => buildStoryEvolutionMatrix(data), [data]);

  const filteredMatrixRows = useMemo(() => {
    const q = matrixQuery.trim().toLowerCase();
    return matrix.rows.filter((row) => {
      if (matrixFilter !== 'all' && row.kind !== matrixFilter) return false;
      if (!q) return true;
      if (
        row.title.toLowerCase().includes(q) ||
        row.subtitle.toLowerCase().includes(q)
      ) {
        return true;
      }
      return Object.values(row.cellsByActId).some((list) =>
        list.some(
          (item) =>
            item.detail.toLowerCase().includes(q) ||
            item.category.toLowerCase().includes(q) ||
            item.sceneTitle.toLowerCase().includes(q)
        )
      );
    });
  }, [matrix.rows, matrixFilter, matrixQuery]);

  const pinStatusBadge = (status: TimelineMapPinSnapshot['status']) => {
    switch (status) {
      case 'triggered-now':
        return {
          label: tr('本步', 'Now'),
          bg: 'var(--accent-amber-soft)',
          color: 'var(--accent-amber)',
        };
      case 'active':
        return {
          label: tr('已触发', 'Active'),
          bg: 'var(--accent-sage-soft)',
          color: 'var(--accent-sage)',
        };
      case 'upcoming':
        return {
          label: tr('未到', 'Later'),
          bg: 'var(--bg-subtle)',
          color: 'var(--text-faint)',
        };
      case 'broken':
        return {
          label: tr('断链', 'Broken'),
          bg: 'var(--accent-vermilion-soft)',
          color: 'var(--accent-vermilion)',
        };
      default:
        return {
          label: tr('地标', 'Pin'),
          bg: 'var(--bg-subtle)',
          color: 'var(--text-muted)',
        };
    }
  };

  const renderCharCard = () => {
    const displayQuiet = !onlyChanged && (activeChars.length === 0 || showQuietChars);
    const rows = displayQuiet ? [...activeChars, ...quietChars] : activeChars;

    return (
      <section className="paper-card rounded-xl overflow-hidden flex flex-col">
        <button
          type="button"
          onClick={() => toggleGroup('characters')}
          className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--bg-hover)] transition"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold min-w-0">
            {openGroups.characters ? (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
            )}
            <Users className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
            <span className="truncate">{tr('人物当前态', 'Characters')}</span>
            <span className="font-mono-code text-[11px] shrink-0" style={{ color: 'var(--text-faint)' }}>
              {activeChars.length}/{snapshot.characters.length}
            </span>
          </div>
          {!snapshot.isLatest && unappearedCharCount > 0 && (
            <span
              className="text-[10px] font-normal px-1.5 py-0.2 rounded shrink-0 whitespace-nowrap"
              style={{ background: 'var(--bg-subtle)', color: 'var(--text-faint)' }}
            >
              {tr(`${unappearedCharCount} 未登场`, `${unappearedCharCount} later`)}
            </span>
          )}
        </button>

        {openGroups.characters && (
          <div className="border-t divide-y" style={{ borderColor: 'var(--border-ink)' }}>
            {rows.length === 0 ? (
              <div className="px-3 py-3 text-xs text-center" style={{ color: 'var(--text-faint)' }}>
                {tr('当前筛选下无变动角色', 'No character changes')}
              </div>
            ) : (
              rows.map((ch) => (
                <div
                  key={ch.characterId}
                  onClick={() => onInspect({ kind: 'character', id: ch.characterId })}
                  className="px-2.5 py-1.5 flex items-start gap-2 text-xs cursor-pointer hover:bg-[var(--bg-hover)] transition"
                  style={{
                    borderColor: 'var(--border-ink)',
                    opacity: ch.hasAppeared ? 1 : 0.45,
                  }}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0 mt-1.5"
                    style={{ background: ch.color }}
                  />
                  <div className="min-w-0 flex-1 leading-snug space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold">{ch.name}</span>
                      {ch.faction && (
                        <span
                          className="px-1 py-0.2 rounded text-[10px] whitespace-nowrap"
                          style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                        >
                          {ch.faction}
                        </span>
                      )}
                      {!ch.hasAppeared && (
                        <span
                          className="px-1 py-0.2 rounded text-[10px]"
                          style={{ background: 'var(--bg-subtle)', color: 'var(--text-faint)' }}
                        >
                          {tr('未登场', 'Later')}
                        </span>
                      )}
                      {ch.stepChanges.length > 0 && (
                        <span
                          className="px-1.5 py-0.2 rounded-full text-[10px] font-semibold"
                          style={{
                            background: 'var(--accent-amber-soft)',
                            color: 'var(--accent-amber)',
                          }}
                        >
                          {tr(`变 ${ch.stepChanges.length}`, `Δ${ch.stepChanges.length}`)}
                        </span>
                      )}
                      {ch.latestCategories.length === 0 && (
                        <span className="text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
                          {tr('暂无变动', 'No changes')}
                        </span>
                      )}
                    </div>
                    {ch.latestCategories.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {ch.latestCategories.map((cat) => (
                          <span
                            key={cat.category}
                            className="text-[10.5px] px-1.5 py-0.5 rounded leading-tight"
                            style={{
                              background: cat.isStepChange
                                ? 'var(--accent-amber-soft)'
                                : 'var(--bg-canvas)',
                              border: '1px solid var(--border-ink)',
                              color: 'var(--text-ink)',
                            }}
                          >
                            <strong
                              style={{
                                color: cat.isStepChange
                                  ? 'var(--accent-amber)'
                                  : 'var(--accent-indigo)',
                              }}
                            >
                              {cat.category}：
                            </strong>
                            {cat.latestDetail}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {!onlyChanged && activeChars.length > 0 && quietChars.length > 0 && (
              <button
                type="button"
                onClick={() => setShowQuietChars((v) => !v)}
                className="w-full px-3 py-1.5 text-[11px] text-center cursor-pointer hover:bg-[var(--bg-hover)] transition"
                style={{ color: 'var(--text-faint)' }}
              >
                {showQuietChars
                  ? tr('收起无变动角色', 'Hide unchanged characters')
                  : tr(
                      `另有 ${quietChars.length} 位角色尚无变动（点击展开）`,
                      `${quietChars.length} more without changes (expand)`
                    )}
              </button>
            )}
          </div>
        )}
      </section>
    );
  };

  const renderWorldCard = () => {
    const displayQuiet = !onlyChanged && (activeWorlds.length === 0 || showQuietWorlds);
    const rows = displayQuiet ? [...activeWorlds, ...quietWorlds] : activeWorlds;

    return (
      <section className="paper-card rounded-xl overflow-hidden flex flex-col">
        <button
          type="button"
          onClick={() => toggleGroup('world')}
          className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--bg-hover)] transition"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold min-w-0">
            {openGroups.world ? (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-amber)' }} />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
            )}
            <BookOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-amber)' }} />
            <span className="truncate">{tr('势力 / 物品 / 地点 / 规则', 'Factions, items & rules')}</span>
            <span className="font-mono-code text-[11px] shrink-0" style={{ color: 'var(--text-faint)' }}>
              {activeWorlds.length}/{snapshot.worldEntries.length}
            </span>
          </div>
        </button>

        {openGroups.world && (
          <div className="border-t divide-y" style={{ borderColor: 'var(--border-ink)' }}>
            {rows.length === 0 ? (
              <div className="px-3 py-3 text-xs text-center" style={{ color: 'var(--text-faint)' }}>
                {tr('当前筛选下无变动词条', 'No lore changes')}
              </div>
            ) : (
              rows.map((w) => (
                <div
                  key={w.worldId}
                  onClick={() => onInspect({ kind: 'world', id: w.worldId })}
                  className="px-2.5 py-1.5 flex items-start gap-2 text-xs cursor-pointer hover:bg-[var(--bg-hover)] transition"
                  style={{
                    borderColor: 'var(--border-ink)',
                    opacity: w.hasAppeared ? 1 : 0.45,
                  }}
                >
                  <BookOpen
                    className="w-3.5 h-3.5 shrink-0 mt-0.5"
                    style={{ color: 'var(--accent-amber)' }}
                  />
                  <div className="min-w-0 flex-1 leading-snug space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold">{w.title}</span>
                      {w.category && (
                        <span
                          className="px-1 py-0.2 rounded text-[10px] whitespace-nowrap"
                          style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                        >
                          {w.category}
                        </span>
                      )}
                      {w.hasMap && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenMap(w.worldId);
                          }}
                          className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded text-[10px] cursor-pointer hover:opacity-85"
                          style={{
                            background: 'var(--accent-indigo-soft)',
                            color: 'var(--accent-indigo)',
                          }}
                        >
                          <MapIcon className="w-2.5 h-2.5" />
                          {tr('图', 'Map')}
                        </button>
                      )}
                      {w.stepChanges.length > 0 && (
                        <span
                          className="px-1.5 py-0.2 rounded-full text-[10px] font-semibold"
                          style={{
                            background: 'var(--accent-amber-soft)',
                            color: 'var(--accent-amber)',
                          }}
                        >
                          {tr(`变 ${w.stepChanges.length}`, `Δ${w.stepChanges.length}`)}
                        </span>
                      )}
                      {w.latestCategories.length === 0 && (
                        <span className="text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
                          {tr('暂无变动', 'No changes')}
                        </span>
                      )}
                    </div>
                    {w.latestCategories.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {w.latestCategories.map((cat) => (
                          <span
                            key={cat.category}
                            className="text-[10.5px] px-1.5 py-0.5 rounded leading-tight"
                            style={{
                              background: cat.isStepChange
                                ? 'var(--accent-amber-soft)'
                                : 'var(--bg-canvas)',
                              border: '1px solid var(--border-ink)',
                              color: 'var(--text-ink)',
                            }}
                          >
                            <strong style={{ color: 'var(--accent-amber)' }}>
                              {cat.category}：
                            </strong>
                            {cat.latestDetail}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {!onlyChanged && activeWorlds.length > 0 && quietWorlds.length > 0 && (
              <button
                type="button"
                onClick={() => setShowQuietWorlds((v) => !v)}
                className="w-full px-3 py-1.5 text-[11px] text-center cursor-pointer hover:bg-[var(--bg-hover)] transition"
                style={{ color: 'var(--text-faint)' }}
              >
                {showQuietWorlds
                  ? tr('收起无变动词条', 'Hide unchanged entries')
                  : tr(
                      `另有 ${quietWorlds.length} 项设定尚无变动（点击展开）`,
                      `${quietWorlds.length} more without changes (expand)`
                    )}
              </button>
            )}
          </div>
        )}
      </section>
    );
  };

  const renderForeshadowingCard = () => (
    <section className="paper-card rounded-xl overflow-hidden flex flex-col">
      <button
        type="button"
        onClick={() => toggleGroup('foreshadowings')}
        className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--bg-hover)] transition"
      >
        <div className="flex items-center gap-1.5 text-xs font-semibold min-w-0">
          {openGroups.foreshadowings ? (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-vermilion)' }} />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
          )}
          <Flag className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-vermilion)' }} />
          <span className="truncate">{tr('伏笔状态', 'Clues')}</span>
          <span className="font-mono-code text-[11px] shrink-0" style={{ color: 'var(--text-faint)' }}>
            {visibleForeshadowings.length}
          </span>
        </div>
      </button>

      {openGroups.foreshadowings && (
        <div className="border-t divide-y" style={{ borderColor: 'var(--border-ink)' }}>
          {visibleForeshadowings.length === 0 ? (
            <div className="px-3 py-3 text-xs text-center" style={{ color: 'var(--text-faint)' }}>
              {tr('截至当前进度暂无已埋下伏笔', 'No clues planted yet')}
            </div>
          ) : (
            visibleForeshadowings.map((f) => (
              <div
                key={f.threadId}
                onClick={() => onInspect({ kind: 'plot', id: f.latestMilestone.sceneId })}
                className="px-2.5 py-1.5 flex items-start justify-between gap-2 text-xs cursor-pointer hover:bg-[var(--bg-hover)] transition"
                style={{ borderColor: 'var(--border-ink)' }}
              >
                <div className="min-w-0 space-y-0.5 leading-snug">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ background: f.color }}
                    />
                    <span className="font-semibold">{f.title}</span>
                    {f.stepMilestones.length > 0 && (
                      <span
                        className="px-1 py-0.2 rounded-full text-[9.5px] font-semibold"
                        style={{
                          background: 'var(--accent-amber-soft)',
                          color: 'var(--accent-amber)',
                        }}
                      >
                        {tr('本步', 'Now')}
                      </span>
                    )}
                  </div>
                  <div className="text-[10.5px] truncate" style={{ color: 'var(--text-muted)' }}>
                    {getForeshadowingKindLabel(f.latestMilestone.kind, locale)} ·{' '}
                    {f.latestMilestone.sceneTitle}
                    {f.latestMilestone.note ? ` — ${f.latestMilestone.note}` : ''}
                  </div>
                </div>
                <span
                  className="px-1.5 py-0.5 rounded-full text-[10px] font-medium shrink-0 whitespace-nowrap"
                  style={{
                    background:
                      f.effectiveStatus === 'resolved'
                        ? 'var(--accent-sage-soft)'
                        : f.isStale
                          ? 'var(--accent-vermilion-soft)'
                          : 'var(--accent-amber-soft)',
                    color:
                      f.effectiveStatus === 'resolved'
                        ? 'var(--accent-sage)'
                        : f.isStale
                          ? 'var(--accent-vermilion)'
                          : 'var(--accent-amber)',
                  }}
                >
                  {f.effectiveStatus === 'resolved'
                    ? tr('已回收', 'Resolved')
                    : f.isStale
                      ? tr(`跨${f.actsElapsed}卷`, `${f.actsElapsed} acts`)
                      : tr('在途', 'Open')}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );

  const renderMapCard = () =>
    mapGroups.length > 0 ? (
      <section className="paper-card rounded-xl overflow-hidden flex flex-col">
        <button
          type="button"
          onClick={() => toggleGroup('maps')}
          className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--bg-hover)] transition"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold min-w-0">
            {openGroups.maps ? (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-sage)' }} />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
            )}
            <MapIcon className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-sage)' }} />
            <span className="truncate">{tr('地图点位', 'Map pins')}</span>
            <span className="font-mono-code text-[11px] shrink-0" style={{ color: 'var(--text-faint)' }}>
              {snapshot.mapPins.length}
            </span>
          </div>
        </button>

        {openGroups.maps && (
          <div className="border-t divide-y" style={{ borderColor: 'var(--border-ink)' }}>
            {mapGroups.map((group) => (
              <div
                key={group.mapEntryId}
                className="px-2.5 py-2 space-y-1"
                style={{ borderColor: 'var(--border-ink)' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] font-semibold truncate">{group.title}</span>
                  <button
                    type="button"
                    onClick={() => onOpenMap(group.mapEntryId)}
                    className="inline-flex items-center gap-0.5 text-[10.5px] font-medium cursor-pointer hover:underline shrink-0"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    {tr('查看', 'Open')}
                    <ArrowRight className="w-2.5 h-2.5" />
                  </button>
                </div>
                <div className="space-y-1">
                  {group.pins.map((ps) => {
                    const badge = pinStatusBadge(ps.status);
                    return (
                      <div
                        key={ps.key}
                        onClick={() => onOpenMap(ps.mapEntryId)}
                        className="px-2 py-1 rounded-md border text-[11px] cursor-pointer hover:bg-[var(--bg-hover)] transition space-y-0.5"
                        style={{
                          background: 'var(--bg-canvas)',
                          borderColor:
                            ps.status === 'triggered-now'
                              ? 'color-mix(in srgb, var(--accent-amber) 45%, var(--border-ink))'
                              : 'var(--border-ink)',
                          opacity: ps.status === 'upcoming' ? 0.5 : 1,
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ background: ps.pin.color }}
                            />
                            <span className="font-medium truncate">{ps.pin.label}</span>
                          </div>
                          <span
                            className="px-1.5 py-0.2 rounded text-[9.5px] shrink-0 whitespace-nowrap font-medium"
                            style={{ background: badge.bg, color: badge.color }}
                          >
                            {badge.label}
                          </span>
                        </div>
                        {ps.latestStateSummary && (
                          <div
                            className="text-[10px] truncate pl-3.5"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {ps.latestStateSummary}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    ) : null;

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
      {/* Single-row 48px Header */}
      <header
        className="h-12 px-4 border-b flex items-center justify-between gap-3 shrink-0"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-3 min-w-0">
          {headerSwitcher}
          <span className="text-xs hidden xl:inline truncate" style={{ color: 'var(--text-faint)' }}>
            {overviewMode === 'board'
              ? tr(
                  '宽屏三栏并排同屏体检 · 默认收起无变动项',
                  '3-column parallel snapshot · Quiet items collapsed'
                )
              : tr(
                  '横轴分卷 × 纵轴实体 · 一眼对比整本书演变轨迹，点击卷头跳转进度',
                  'Acts × Entities · Compare entire evolution arc, click header to jump'
                )}
          </span>
        </div>

        <button
          type="button"
          onClick={onNewWorldEntry}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer shadow-xs shrink-0"
          style={{ background: 'var(--accent-indigo)' }}
        >
          <Plus className="w-3.5 h-3.5" />
          {tr('新建设定', 'New entry')}
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-3">
        <div className="max-w-[1480px] mx-auto space-y-3">
          {/* 1. Timeline Scrubber */}
          <CodexTimelineScrubber
            stops={snapshot.stops}
            cursor={cursor}
            onChangeCursor={onChangeCursor}
            variant="full"
          />

          {/* 2. View Switch + Filters Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex rounded-xl p-0.5 text-xs shrink-0"
                style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
              >
                <button
                  type="button"
                  onClick={() => setOverviewMode('board')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium cursor-pointer transition whitespace-nowrap"
                  style={{
                    background: overviewMode === 'board' ? 'var(--bg-elevated)' : 'transparent',
                    color: overviewMode === 'board' ? 'var(--text-ink)' : 'var(--text-muted)',
                    boxShadow: overviewMode === 'board' ? 'var(--shadow-card)' : 'none',
                  }}
                >
                  <LayoutGrid
                    className="w-3.5 h-3.5"
                    style={{
                      color: overviewMode === 'board' ? 'var(--accent-indigo)' : 'var(--text-faint)',
                    }}
                  />
                  <span>{tr('多栏看板', 'Board')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOverviewMode('matrix')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium cursor-pointer transition whitespace-nowrap"
                  style={{
                    background: overviewMode === 'matrix' ? 'var(--bg-elevated)' : 'transparent',
                    color: overviewMode === 'matrix' ? 'var(--text-ink)' : 'var(--text-muted)',
                    boxShadow: overviewMode === 'matrix' ? 'var(--shadow-card)' : 'none',
                  }}
                >
                  <Table2
                    className="w-3.5 h-3.5"
                    style={{
                      color: overviewMode === 'matrix' ? 'var(--accent-indigo)' : 'var(--text-faint)',
                    }}
                  />
                  <span>{tr('演变矩阵', 'Matrix')}</span>
                </button>
              </div>

              {overviewMode === 'board' ? (
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'all', label: tr('全部三栏', 'All') },
                      {
                        id: 'characters',
                        label: tr(`人物 (${activeChars.length})`, `Cast (${activeChars.length})`),
                      },
                      {
                        id: 'world',
                        label: tr(`设定 (${activeWorlds.length})`, `Lore (${activeWorlds.length})`),
                      },
                      {
                        id: 'foreshadowings',
                        label: tr(
                          `伏笔 (${snapshot.foreshadowings.length})`,
                          `Clues (${snapshot.foreshadowings.length})`
                        ),
                      },
                      {
                        id: 'maps',
                        label: tr(`地图 (${snapshot.mapPins.length})`, `Maps (${snapshot.mapPins.length})`),
                      },
                    ] as { id: SnapshotSectionFilter; label: string }[]
                  ).map((pill) => {
                    const active = sectionFilter === pill.id;
                    return (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setSectionFilter(pill.id)}
                        className="px-2 py-1 rounded-full text-[11px] cursor-pointer transition whitespace-nowrap"
                        style={
                          active
                            ? { background: 'var(--accent-indigo)', color: '#fff', fontWeight: 500 }
                            : {
                                background: 'var(--bg-elevated)',
                                color: 'var(--text-muted)',
                                border: '1px solid var(--border-ink)',
                              }
                        }
                      >
                        {pill.label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'all', label: tr(`全部 (${matrix.rows.length})`, `All (${matrix.rows.length})`) },
                      { id: 'character', label: tr('人物', 'Cast') },
                      { id: 'world', label: tr('势力与设定', 'Lore') },
                      { id: 'foreshadowing', label: tr('伏笔', 'Clues') },
                    ] as { id: MatrixKindFilter; label: string }[]
                  ).map((pill) => {
                    const active = matrixFilter === pill.id;
                    return (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setMatrixFilter(pill.id)}
                        className="px-2 py-1 rounded-full text-[11px] cursor-pointer transition whitespace-nowrap"
                        style={
                          active
                            ? { background: 'var(--accent-indigo)', color: '#fff', fontWeight: 500 }
                            : {
                                background: 'var(--bg-elevated)',
                                color: 'var(--text-muted)',
                                border: '1px solid var(--border-ink)',
                              }
                        }
                      >
                        {pill.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {overviewMode === 'board' ? (
              <div className="flex items-center gap-2">
                {snapshot.issues.length === 0 ? (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium"
                    style={{ background: 'var(--accent-sage-soft)', color: 'var(--accent-sage)' }}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    {tr('无逻辑冲突', 'All clear')}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIssuesOpen((v) => !v)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                    style={{
                      background:
                        warningCount > 0
                          ? 'var(--accent-vermilion-soft)'
                          : 'var(--accent-amber-soft)',
                      color:
                        warningCount > 0 ? 'var(--accent-vermilion)' : 'var(--accent-amber)',
                    }}
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    {tr(`体检 ${snapshot.issues.length}`, `Issues ${snapshot.issues.length}`)}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setOnlyChanged((v) => !v)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition whitespace-nowrap"
                  style={
                    onlyChanged
                      ? {
                          background: 'var(--accent-amber-soft)',
                          color: 'var(--accent-amber)',
                          border:
                            '1px solid color-mix(in srgb, var(--accent-amber) 40%, transparent)',
                        }
                      : {
                          background: 'var(--bg-elevated)',
                          color: 'var(--text-muted)',
                          border: '1px solid var(--border-ink)',
                        }
                  }
                >
                  {tr('只看有变动', 'Only changed')}
                </button>
              </div>
            ) : (
              <div className="relative min-w-[200px] max-w-[280px] flex-1 sm:flex-none">
                <Search
                  className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--text-faint)' }}
                />
                <input
                  value={matrixQuery}
                  onChange={(e) => setMatrixQuery(e.target.value)}
                  placeholder={tr('搜索实体、类别或演变内容…', 'Filter rows or details…')}
                  className="w-full pl-8 pr-7 py-1 rounded-lg text-xs outline-none"
                  style={{
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-ink)',
                    color: 'var(--text-ink)',
                  }}
                />
                {matrixQuery && (
                  <button
                    type="button"
                    onClick={() => setMatrixQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                    style={{ color: 'var(--text-faint)' }}
                    aria-label={tr('清空', 'Clear')}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* ================= MODE A: MULTI-COLUMN BOARD ================= */}
          {overviewMode === 'board' && (
            <div className="space-y-3 pb-6">
              {/* Step changes strip (when scrubbed) */}
              {!snapshot.isLatest && (
                <section
                  className="rounded-xl border p-3 space-y-2"
                  style={{
                    background:
                      'color-mix(in srgb, var(--accent-amber-soft) 18%, var(--bg-surface))',
                    borderColor:
                      'color-mix(in srgb, var(--accent-amber) 34%, var(--border-ink))',
                  }}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <Activity
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: 'var(--accent-amber)' }}
                      />
                      <span>
                        {tr(
                          `本刻度新发生的变化（${stepTotalCount}）`,
                          `Changes at this point (${stepTotalCount})`
                        )}
                      </span>
                    </div>
                    {snapshot.activePlotId && (
                      <button
                        type="button"
                        onClick={() => onInspect({ kind: 'plot', id: snapshot.activePlotId! })}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer hover:opacity-85"
                        style={{
                          background: 'var(--accent-indigo-soft)',
                          color: 'var(--accent-indigo)',
                        }}
                      >
                        <span>{tr('打开此情节', 'Open plot')}</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  {stepTotalCount === 0 ? (
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      {tr(
                        '此进度节点没有新增状态变动、伏笔节点或地图触发。',
                        'No new events at this point.'
                      )}
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2 text-xs">
                      {snapshot.stepCharChanges.map((item) => (
                        <button
                          key={`ch-${item.id}`}
                          type="button"
                          onClick={() => onInspect({ kind: 'plot', id: item.sceneId })}
                          className="text-left px-2.5 py-1.5 rounded-lg border hover:border-[var(--accent-indigo)] cursor-pointer transition space-y-0.5"
                          style={{
                            background: 'var(--bg-elevated)',
                            borderColor: 'var(--border-ink)',
                          }}
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ background: item.entityColor }}
                            />
                            <span className="font-semibold">{item.entityName}</span>
                            <span
                              className="px-1 py-0.2 rounded text-[10px]"
                              style={{
                                background: 'var(--accent-indigo-soft)',
                                color: 'var(--accent-indigo)',
                              }}
                            >
                              {item.category}
                            </span>
                          </div>
                          <div
                            className="text-[11px] leading-snug line-clamp-2"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <MentionRichText text={item.detail} />
                          </div>
                        </button>
                      ))}

                      {snapshot.stepWorldChanges.map((item) => (
                        <button
                          key={`w-${item.id}`}
                          type="button"
                          onClick={() => onInspect({ kind: 'plot', id: item.sceneId })}
                          className="text-left px-2.5 py-1.5 rounded-lg border hover:border-[var(--accent-amber)] cursor-pointer transition space-y-0.5"
                          style={{
                            background: 'var(--bg-elevated)',
                            borderColor: 'var(--border-ink)',
                          }}
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <BookOpen
                              className="w-3 h-3 shrink-0"
                              style={{ color: 'var(--accent-amber)' }}
                            />
                            <span className="font-semibold">{item.entityName}</span>
                            <span
                              className="px-1 py-0.2 rounded text-[10px]"
                              style={{
                                background: 'var(--accent-amber-soft)',
                                color: 'var(--accent-amber)',
                              }}
                            >
                              {item.category}
                            </span>
                          </div>
                          <div
                            className="text-[11px] leading-snug line-clamp-2"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <MentionRichText text={item.detail} />
                          </div>
                        </button>
                      ))}

                      {snapshot.stepForeshadowings.map((m) => {
                        const kindMeta = FORESHADOWING_KIND_MAP[m.kind];
                        return (
                          <button
                            key={`f-${m.milestoneId}`}
                            type="button"
                            onClick={() => onInspect({ kind: 'plot', id: m.sceneId })}
                            className="text-left px-2.5 py-1.5 rounded-lg border hover:border-[var(--accent-vermilion)] cursor-pointer transition space-y-0.5"
                            style={{
                              background: 'var(--bg-elevated)',
                              borderColor: 'var(--border-ink)',
                            }}
                          >
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className="px-1 py-0.2 rounded text-[10px] font-semibold text-white"
                                style={{
                                  background: kindMeta?.color ?? 'var(--accent-vermilion)',
                                }}
                              >
                                {getForeshadowingKindLabel(m.kind, locale)}
                              </span>
                              <span className="font-semibold truncate">{m.threadTitle}</span>
                            </div>
                            {m.note && (
                              <div
                                className="text-[11px] leading-snug line-clamp-2"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                <MentionRichText text={m.note} />
                              </div>
                            )}
                          </button>
                        );
                      })}

                      {snapshot.stepRelationChanges.map((rc) => (
                        <div
                          key={`rc-${rc.id}`}
                          className="text-left px-2.5 py-1.5 rounded-lg border space-y-0.5"
                          style={{
                            background: 'var(--bg-elevated)',
                            borderColor: 'color-mix(in srgb, var(--accent-amber) 35%, var(--border-ink))',
                          }}
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ background: rc.color }}
                            />
                            <span className="font-semibold truncate">{rc.title}</span>
                            <span
                              className="px-1 py-0.2 rounded text-[10px] font-medium"
                              style={{
                                background: 'var(--accent-amber-soft)',
                                color: 'var(--accent-amber)',
                              }}
                            >
                              {rc.label}
                            </span>
                          </div>
                          {rc.note && (
                            <div
                              className="text-[10.5px] line-clamp-2"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {rc.note}
                            </div>
                          )}
                        </div>
                      ))}

                      {snapshot.stepMapPins.map((ps) => (
                        <button
                          key={`m-${ps.key}`}
                          type="button"
                          onClick={() => onOpenMap(ps.mapEntryId)}
                          className="text-left px-2.5 py-1.5 rounded-lg border hover:border-[var(--accent-sage)] cursor-pointer transition space-y-0.5"
                          style={{
                            background: 'var(--bg-elevated)',
                            borderColor: 'var(--border-ink)',
                          }}
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <MapPinIcon
                              className="w-3 h-3 shrink-0"
                              style={{ color: ps.pin.color }}
                            />
                            <span className="font-semibold truncate">{ps.pin.label}</span>
                            <span
                              className="text-[10px] px-1 py-0.2 rounded"
                              style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                            >
                              {ps.mapEntryTitle}
                            </span>
                          </div>
                          {ps.latestStateSummary && (
                            <div
                              className="text-[10.5px] truncate"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {ps.latestStateSummary}
                            </div>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Compact Issues Drawer (only shown when issues exist & open) */}
              {snapshot.issues.length > 0 && issuesOpen && (
                <section className="paper-card rounded-xl overflow-hidden">
                  <div
                    className="px-3 py-1.5 border-b flex items-center justify-between text-xs font-semibold"
                    style={{ borderColor: 'var(--border-ink)' }}
                  >
                    <div className="flex items-center gap-1.5">
                      <AlertTriangle
                        className="w-3.5 h-3.5 shrink-0"
                        style={{
                          color:
                            warningCount > 0 ? 'var(--accent-vermilion)' : 'var(--accent-amber)',
                        }}
                      />
                      <span>
                        {tr(
                          `潜在问题体检（${snapshot.issues.length}）`,
                          `Health check (${snapshot.issues.length})`
                        )}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIssuesOpen(false)}
                      className="text-[11px] font-normal cursor-pointer hover:underline"
                      style={{ color: 'var(--text-faint)' }}
                    >
                      {tr('收起', 'Hide')}
                    </button>
                  </div>
                  <div className="divide-y" style={{ borderColor: 'var(--border-ink)' }}>
                    {snapshot.issues.map((issue) => (
                      <div
                        key={issue.id}
                        className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs"
                        style={{ borderColor: 'var(--border-ink)' }}
                      >
                        <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{
                              background:
                                issue.severity === 'warning'
                                  ? 'var(--accent-vermilion)'
                                  : 'var(--accent-amber)',
                            }}
                          />
                          <span className="font-medium">{issue.title}</span>
                          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            · {issue.detail}
                          </span>
                        </div>
                        {issue.targetKind && issue.targetId && (
                          <button
                            type="button"
                            onClick={() => {
                              if (issue.targetKind === 'map') {
                                onOpenMap(issue.targetId!);
                              } else {
                                onInspect({
                                  kind: issue.targetKind!,
                                  id: issue.targetId!,
                                });
                              }
                            }}
                            className="shrink-0 px-2 py-0.5 rounded-md text-[10.5px] font-medium cursor-pointer hover:opacity-85 whitespace-nowrap"
                            style={{
                              background: 'var(--accent-indigo-soft)',
                              color: 'var(--accent-indigo)',
                            }}
                          >
                            {tr('定位', 'Locate')}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* 3-Column Parallel Snapshot Grid (single column when filtered) */}
              {sectionFilter === 'all' ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-3 items-start">
                  {renderCharCard()}
                  {renderWorldCard()}
                  <div className="space-y-3 lg:col-span-2 xl:col-span-1">
                    {renderForeshadowingCard()}
                    {renderMapCard()}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {showGroup('characters') && renderCharCard()}
                  {showGroup('world') && renderWorldCard()}
                  {showGroup('foreshadowings') && renderForeshadowingCard()}
                  {showGroup('maps') && renderMapCard()}
                </div>
              )}
            </div>
          )}

          {/* ================= MODE B: CROSS-ACT EVOLUTION MATRIX ================= */}
          {overviewMode === 'matrix' && (
            <div className="space-y-2 pb-6">
              {matrix.acts.length === 0 || filteredMatrixRows.length === 0 ? (
                <div
                  className="paper-surface rounded-xl p-10 text-center text-xs"
                  style={{ color: 'var(--text-faint)' }}
                >
                  {matrix.rows.length === 0
                    ? tr(
                        '暂无已记录的人物变动、设定演变或伏笔节点。添加后此处会自动生成跨卷对照矩阵。',
                        'No state changes or clue milestones yet. Add some to populate the cross-act matrix.'
                      )
                    : tr('当前筛选下没有匹配的矩阵行', 'No matching rows')}
                </div>
              ) : (
                <div
                  className="paper-card rounded-xl overflow-hidden border"
                  style={{ borderColor: 'var(--border-ink)' }}
                >
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-xs min-w-[680px]">
                      <thead>
                        <tr
                          className="border-b"
                          style={{
                            borderColor: 'var(--border-ink)',
                            background: 'var(--bg-surface)',
                          }}
                        >
                          <th
                            className="sticky left-0 z-20 px-3 py-2 text-left font-semibold w-[176px] min-w-[176px] border-r"
                            style={{
                              background: 'var(--bg-surface)',
                              borderColor: 'var(--border-ink)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {tr('实体 / 伏笔', 'Entity / Clue')}
                          </th>
                          {matrix.acts.map((act) => {
                            const isCurrentAct =
                              !snapshot.isLatest && snapshot.activeActId === act.id;
                            return (
                              <th
                                key={act.id}
                                className="px-2.5 py-2 text-left font-semibold min-w-[196px] border-r last:border-r-0 align-top"
                                style={{
                                  borderColor: 'var(--border-ink)',
                                  background: isCurrentAct
                                    ? 'color-mix(in srgb, var(--accent-amber-soft) 55%, var(--bg-surface))'
                                    : 'var(--bg-surface)',
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    onChangeCursor({ mode: 'act', targetId: act.id })
                                  }
                                  className="text-left w-full cursor-pointer hover:opacity-80 transition space-y-0.5"
                                  title={tr('点击将进度条切至此卷', 'Jump timeline to this act')}
                                >
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      className="truncate"
                                      style={{
                                        color: isCurrentAct
                                          ? 'var(--accent-amber)'
                                          : 'var(--text-ink)',
                                      }}
                                    >
                                      {act.name}
                                    </span>
                                    {isCurrentAct && (
                                      <span
                                        className="px-1 py-0.2 rounded text-[9.5px] font-semibold shrink-0"
                                        style={{
                                          background: 'var(--accent-amber)',
                                          color: '#fff',
                                        }}
                                      >
                                        {tr('当前', 'Now')}
                                      </span>
                                    )}
                                  </div>
                                  {act.timeframe && (
                                    <div
                                      className="text-[10px] font-normal truncate"
                                      style={{ color: 'var(--text-faint)' }}
                                    >
                                      {act.timeframe}
                                    </div>
                                  )}
                                </button>
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody className="divide-y" style={{ borderColor: 'var(--border-ink)' }}>
                        {filteredMatrixRows.map((row) => (
                          <tr
                            key={row.rowKey}
                            className="align-top"
                            style={{ borderColor: 'var(--border-ink)' }}
                          >
                            <td
                              className="sticky left-0 z-10 px-3 py-2 border-r"
                              style={{
                                background: 'var(--bg-elevated)',
                                borderColor: 'var(--border-ink)',
                              }}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  if (row.kind === 'character') {
                                    onInspect({ kind: 'character', id: row.entityId });
                                  } else if (row.kind === 'world') {
                                    onInspect({ kind: 'world', id: row.entityId });
                                  }
                                }}
                                className="text-left w-full space-y-0.5 cursor-pointer hover:opacity-80"
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  {row.kind === 'world' ? (
                                    <BookOpen
                                      className="w-3 h-3 shrink-0"
                                      style={{ color: 'var(--accent-amber)' }}
                                    />
                                  ) : row.kind === 'foreshadowing' ? (
                                    <Flag
                                      className="w-3 h-3 shrink-0"
                                      style={{ color: row.color }}
                                    />
                                  ) : (
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0"
                                      style={{ background: row.color }}
                                    />
                                  )}
                                  <span className="font-semibold truncate">{row.title}</span>
                                </div>
                                <div className="flex items-center gap-1 text-[10px]" style={{ color: 'var(--text-faint)' }}>
                                  <span>
                                    {row.kind === 'character'
                                      ? tr('人物', 'Cast')
                                      : row.kind === 'world'
                                        ? row.subtitle || tr('设定', 'Lore')
                                        : tr('伏笔', 'Clue')}
                                  </span>
                                  <span>·</span>
                                  <span className="font-mono-code">{row.totalEvents}</span>
                                </div>
                              </button>
                            </td>

                            {matrix.acts.map((act) => {
                              const items = row.cellsByActId[act.id] ?? [];
                              const isCurrentAct =
                                !snapshot.isLatest && snapshot.activeActId === act.id;
                              return (
                                <td
                                  key={act.id}
                                  className="px-2 py-1.5 border-r last:border-r-0 align-top"
                                  style={{
                                    borderColor: 'var(--border-ink)',
                                    background: isCurrentAct
                                      ? 'color-mix(in srgb, var(--accent-amber-soft) 24%, var(--bg-canvas))'
                                      : 'transparent',
                                  }}
                                >
                                  {items.length === 0 ? (
                                    <span
                                      className="text-[11px] block text-center py-1 select-none"
                                      style={{ color: 'var(--border-strong)' }}
                                    >
                                      —
                                    </span>
                                  ) : (
                                    <div className="space-y-1">
                                      {items.map((item) => {
                                        const isFore = row.kind === 'foreshadowing';
                                        const foreMeta =
                                          isFore && item.kind
                                            ? FORESHADOWING_KIND_MAP[item.kind]
                                            : null;
                                        const badgeColor = isFore
                                          ? (foreMeta?.color ?? 'var(--accent-vermilion)')
                                          : row.kind === 'world'
                                            ? 'var(--accent-amber)'
                                            : 'var(--accent-indigo)';
                                        const badgeLabel =
                                          isFore && item.kind
                                            ? getForeshadowingKindLabel(item.kind, locale)
                                            : item.category;
                                        return (
                                          <button
                                            key={item.id}
                                            type="button"
                                            onClick={() =>
                                              onInspect({ kind: 'plot', id: item.sceneId })
                                            }
                                            title={`${item.sceneTitle}：${item.detail}`}
                                            className="w-full text-left px-1.5 py-1 rounded border hover:border-[var(--accent-indigo)] cursor-pointer transition text-[11px] leading-snug"
                                            style={{
                                              background: 'var(--bg-elevated)',
                                              borderColor: 'var(--border-ink)',
                                            }}
                                          >
                                            <span
                                              className="inline-block px-1 py-0.2 rounded text-[9.5px] font-semibold mr-1 align-middle"
                                              style={{
                                                background: isFore
                                                  ? badgeColor
                                                  : `color-mix(in srgb, ${badgeColor} 14%, transparent)`,
                                                color: isFore ? '#fff' : badgeColor,
                                              }}
                                            >
                                              {badgeLabel}
                                            </span>
                                            <span style={{ color: 'var(--text-ink)' }}>
                                              {item.detail}
                                            </span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {matrix.unassignedCount > 0 && (
                <div className="text-[11px] text-right" style={{ color: 'var(--text-faint)' }}>
                  {tr(
                    `另有 ${matrix.unassignedCount} 条变动属于未分卷情节`,
                    `${matrix.unassignedCount} more event(s) in unassigned plots`
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
