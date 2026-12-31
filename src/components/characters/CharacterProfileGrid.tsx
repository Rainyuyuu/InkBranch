import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Link2,
  Pencil,
  Plus,
  Search,
  Shield,
} from 'lucide-react';
import { getCharacterStateTimeline, getEntityPresenceByAct } from '../../lib/storyAnalytics';
import type { StoryTimelineSnapshot } from '../../lib/storyTimelineSnapshot';
import { useI18n } from '../../store/SettingsContext';
import type { Character, NovelData } from '../../types/novel';
import { MentionRichText } from '../MentionField';
import { CharacterHoverPreviewTrigger } from './CharacterHoverPreviewCard';

export interface CharacterProfileGridProps {
  data: NovelData;
  currentBranch?: string;
  filteredChars: Character[];
  uniqueRoles: string[];
  draftCount?: number;
  search: string;
  roleFilter: string;
  onSearchChange: (val: string) => void;
  onRoleFilterChange: (role: string) => void;
  resolveAssetUrl: (path?: string) => string;
  onInspectCharacter: (charId: string) => void;
  onOpenStateEvolution: (character: Character) => void;
  onAddCharacter: () => void;
  timelineSnapshot?: StoryTimelineSnapshot | null;
}

export const CharacterProfileGrid: React.FC<CharacterProfileGridProps> = ({
  data,
  currentBranch,
  filteredChars,
  uniqueRoles,
  draftCount = 0,
  search,
  roleFilter,
  onSearchChange,
  onRoleFilterChange,
  resolveAssetUrl,
  onInspectCharacter,
  onOpenStateEvolution,
  onAddCharacter,
  timelineSnapshot,
}) => {
  const { tr } = useI18n();
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [visibleCount, setVisibleCount] = useState(60);

  useEffect(() => {
    setVisibleCount(60);
  }, [search, roleFilter]);

  const rowItems = useMemo(() => {
    const charMap = new Map(data.characters.map((c) => [c.id, c]));
    return filteredChars.map((ch) => {
      const presence = getEntityPresenceByAct('character', ch.id, data);
      const maxActCount = Math.max(1, ...presence.perAct.map((x) => x.count));
      const stateCount = getCharacterStateTimeline(ch.id, data).length;
      const isDraft = (ch.tags ?? []).includes('待完善');
      const previewText = (ch.summary || ch.alias || ch.fateInBranch || '')
        .replace(/\s+/g, ' ')
        .trim();
      const subtitleText = [ch.alias, ch.age].filter(Boolean).join(' · ');

      const charRels = data.relations
        .filter((r) => r.sourceId === ch.id || r.targetId === ch.id)
        .map((r) => {
          const otherId = r.sourceId === ch.id ? r.targetId : r.sourceId;
          const other = charMap.get(otherId);
          return {
            id: r.id,
            otherId,
            otherName: other?.name ?? '?',
            otherColor: other?.color ?? '#6B7280',
            label: r.label,
            color: r.color || '#2B4C7E',
            description: r.description,
          };
        });

      const factionName = ch.faction.trim();
      const factionRels = factionName
        ? (data.factionRelations ?? [])
            .filter(
              (fr) =>
                fr.sourceFaction.trim() === factionName ||
                fr.targetFaction.trim() === factionName
            )
            .map((fr) => ({
              id: fr.id,
              otherFaction:
                fr.sourceFaction.trim() === factionName
                  ? fr.targetFaction.trim()
                  : fr.sourceFaction.trim(),
              label: fr.label,
              color: fr.color || '#B84333',
              description: fr.description,
            }))
        : [];

      const hasDetails = Boolean(
        ch.summary ||
          ch.fateInBranch ||
          ch.motivation ||
          ch.flaw ||
          ch.arc ||
          ch.notes ||
          charRels.length > 0 ||
          factionRels.length > 0
      );

      return {
        ch,
        presence,
        maxActCount,
        stateCount,
        isDraft,
        previewText,
        subtitleText,
        charRels,
        factionRels,
        hasDetails,
      };
    });
  }, [filteredChars, data]);

  const allExpanded =
    rowItems.length > 0 && rowItems.every((item) => expandedIds.has(item.ch.id));

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleExpandAll = () => {
    setExpandedIds((prev) => {
      if (allExpanded) {
        const next = new Set(prev);
        for (const item of rowItems) {
          next.delete(item.ch.id);
        }
        return next;
      }
      const next = new Set(prev);
      for (const item of rowItems) {
        next.add(item.ch.id);
      }
      return next;
    });
  };

  return (
    <div className="flex-1 overflow-y-auto px-5 py-4">
      <div className="max-w-4xl mx-auto">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-[280px]">
            <Search
              className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--text-faint)' }}
            />
            <input
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={tr(
                '搜索角色姓名、称号、定位或阵营…',
                'Search name, alias, role, or faction…'
              )}
              className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs outline-none"
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-ink)',
              }}
            />
          </div>

          {(uniqueRoles.length > 0 || draftCount > 0) && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => onRoleFilterChange('all')}
                className="px-2.5 py-1 rounded-md text-xs cursor-pointer transition whitespace-nowrap"
                style={{
                  background: roleFilter === 'all' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
                  color: roleFilter === 'all' ? '#fff' : 'var(--text-muted)',
                }}
              >
                {tr('全部', 'All')}
              </button>
              {draftCount > 0 && (
                <button
                  type="button"
                  onClick={() => onRoleFilterChange('__draft__')}
                  className="px-2.5 py-1 rounded-md text-xs cursor-pointer transition whitespace-nowrap"
                  style={{
                    background:
                      roleFilter === '__draft__'
                        ? 'var(--accent-amber)'
                        : 'var(--accent-amber-soft)',
                    color: roleFilter === '__draft__' ? '#fff' : 'var(--accent-amber)',
                  }}
                >
                  {tr(`待完善 ${draftCount}`, `Drafts ${draftCount}`)}
                </button>
              )}
              {uniqueRoles.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onRoleFilterChange(r)}
                  className="px-2.5 py-1 rounded-md text-xs cursor-pointer transition whitespace-nowrap"
                  style={{
                    background: roleFilter === r ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
                    color: roleFilter === r ? '#fff' : 'var(--text-muted)',
                  }}
                >
                  {r}
                </button>
              ))}
            </div>
          )}

          <div className="ml-auto flex items-center gap-2 shrink-0">
            {rowItems.length > 0 && (
              <button
                type="button"
                onClick={toggleExpandAll}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap"
                style={{
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--text-muted)',
                }}
              >
                {allExpanded ? (
                  <>
                    <ChevronsDownUp className="w-3 h-3 shrink-0" />
                    <span>{tr('全部收起', 'Collapse all')}</span>
                  </>
                ) : (
                  <>
                    <ChevronsUpDown className="w-3 h-3 shrink-0" />
                    <span>{tr('全部展开', 'Expand all')}</span>
                  </>
                )}
              </button>
            )}
            <span
              className="text-[11px] font-mono-code tabular-nums shrink-0"
              style={{ color: 'var(--text-faint)' }}
            >
              {tr(`共 ${filteredChars.length} 人`, `${filteredChars.length} total`)}
            </span>
          </div>
        </div>

        {rowItems.length === 0 ? (
          <div
            className="paper-surface rounded-xl p-10 text-center space-y-3"
            style={{ color: 'var(--text-muted)' }}
          >
            <p className="text-sm">
              {data.characters.length === 0
                ? tr('还没有创建任何角色', 'No characters created yet')
                : tr('没有匹配当前筛选条件的角色', 'No characters match the current filter')}
            </p>
            {data.characters.length === 0 && (
              <button
                type="button"
                onClick={onAddCharacter}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer"
                style={{ background: 'var(--accent-indigo)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                {tr('新建第一个角色', 'Create first character')}
              </button>
            )}
          </div>
        ) : (
          <div
            className="paper-card rounded-xl overflow-hidden divide-y"
            style={{ borderColor: 'var(--border-ink)' }}
          >
            {rowItems.slice(0, visibleCount).map(
              ({
                ch,
                presence,
                maxActCount,
                stateCount,
                isDraft,
                previewText,
                subtitleText,
                charRels,
                factionRels,
                hasDetails,
              }) => {
                const avatarUrl = resolveAssetUrl(ch.avatar);
                const isExpanded = expandedIds.has(ch.id);
                const isSliced = Boolean(timelineSnapshot && !timelineSnapshot.isLatest);
                const snap = isSliced ? timelineSnapshot?.charSnapshotById.get(ch.id) : undefined;
                const displayStateCount = isSliced
                  ? (snap?.totalChangesUpToCursor ?? 0)
                  : stateCount;
                const hasStepChange = Boolean(isSliced && snap && snap.stepChanges.length > 0);
                const notYetAppeared = Boolean(isSliced && snap && !snap.hasAppeared);

                return (
                  <div
                    key={ch.id}
                    style={{
                      borderColor: 'var(--border-ink)',
                      opacity: notYetAppeared && !isExpanded ? 0.45 : 1,
                    }}
                  >
                    <CharacterHoverPreviewTrigger
                      character={ch}
                      data={data}
                      currentBranch={currentBranch}
                      avatarUrl={avatarUrl || undefined}
                      disabled={isExpanded}
                      onOpenEdit={() => onInspectCharacter(ch.id)}
                      onOpenStateEvolution={() => onOpenStateEvolution(ch)}
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        aria-expanded={isExpanded}
                        onClick={() => toggleExpand(ch.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleExpand(ch.id);
                          }
                        }}
                        className="group flex items-center gap-2.5 px-3.5 h-[44px] cursor-pointer transition hover:bg-[var(--bg-hover)] select-none"
                      >
                        {/* Expand/Collapse chevron */}
                        {isExpanded ? (
                          <ChevronDown
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: 'var(--accent-indigo)' }}
                          />
                        ) : (
                          <ChevronRight
                            className="w-3.5 h-3.5 shrink-0 opacity-50 group-hover:opacity-90 transition"
                            style={{ color: 'var(--text-faint)' }}
                          />
                        )}

                        {/* Avatar */}
                        {avatarUrl ? (
                          <img
                            src={avatarUrl}
                            alt={ch.name}
                            referrerPolicy="no-referrer"
                            className="w-7 h-7 rounded-full object-cover shrink-0 border"
                            style={{ borderColor: ch.color }}
                          />
                        ) : (
                          <div
                            className="w-7 h-7 rounded-full flex items-center justify-center text-white font-serif-editorial text-xs font-bold shrink-0"
                            style={{ background: ch.color }}
                          >
                            {ch.name.slice(0, 1)}
                          </div>
                        )}

                        {/* Name + Role + Draft badge */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className="font-serif-editorial font-semibold text-[13.5px] truncate max-w-[120px]"
                            style={{ color: 'var(--text-ink)' }}
                          >
                            {ch.name}
                          </span>
                          {ch.role && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] leading-none shrink-0"
                              style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                            >
                              {ch.role}
                            </span>
                          )}
                          {isDraft && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] leading-none shrink-0"
                              style={{
                                background: 'var(--accent-amber-soft)',
                                color: 'var(--accent-amber)',
                              }}
                            >
                              {tr('待完善', 'Draft')}
                            </span>
                          )}
                        </div>

                        {/* Faction badge */}
                        {ch.faction && (
                          <span
                            className="hidden sm:inline-block shrink-0 whitespace-nowrap px-1.5 py-0.5 rounded text-[10.5px] leading-none"
                            style={{
                              background: 'var(--bg-canvas)',
                              border: '1px solid var(--border-ink)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {ch.faction}
                          </span>
                        )}

                        {/* Preview (collapsed) or subtle alias/age subtitle (expanded) */}
                        <span
                          className={`flex-1 min-w-0 truncate ${isExpanded ? 'text-[11.5px]' : 'text-xs'}`}
                          style={{ color: isExpanded ? 'var(--text-faint)' : 'var(--text-muted)' }}
                        >
                          {isExpanded ? subtitleText : previewText}
                        </span>

                        {/* Right metrics cluster */}
                        <div className="shrink-0 flex items-center gap-2 text-[11px]">
                          {!isExpanded &&
                            presence.perAct.length > 0 &&
                            presence.perAct.length <= 16 && (
                              <div className="hidden md:flex items-center gap-[2px] w-14 shrink-0">
                                {presence.perAct.map((a) => (
                                  <div
                                    key={a.actId}
                                    className="flex-1 h-1.5 rounded-[2px] transition"
                                    style={{
                                      background: a.count > 0 ? ch.color : 'var(--bg-subtle)',
                                      opacity:
                                        a.count > 0 ? 0.35 + (a.count / maxActCount) * 0.65 : 1,
                                    }}
                                    title={tr(
                                      `${a.actName}：出场 ${a.count} 场`,
                                      `${a.actName}: ${a.count} scene${a.count === 1 ? '' : 's'}`
                                    )}
                                  />
                                ))}
                              </div>
                            )}

                          {presence.isMissingLong && (
                            <span
                              className="inline-flex items-center shrink-0"
                              title={tr(
                                `已连续 ${presence.trailingGapActs} 卷未出场`,
                                `Absent for ${presence.trailingGapActs} act${presence.trailingGapActs === 1 ? '' : 's'}`
                              )}
                            >
                              <AlertCircle
                                className="w-3.5 h-3.5 shrink-0"
                                style={{ color: 'var(--accent-ochre)' }}
                              />
                            </span>
                          )}

                          <span
                            className="font-mono-code tabular-nums text-[11px] min-w-[34px] text-right"
                            style={{ color: 'var(--text-faint)' }}
                          >
                            {tr(`${presence.totalAppearances} 场`, `${presence.totalAppearances}`)}
                          </span>

                          {notYetAppeared && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] leading-none shrink-0 whitespace-nowrap"
                              style={{
                                background: 'var(--bg-subtle)',
                                color: 'var(--text-faint)',
                              }}
                            >
                              {tr('未登场', 'Upcoming')}
                            </span>
                          )}

                          {hasStepChange && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] leading-none font-semibold shrink-0 whitespace-nowrap"
                              style={{
                                background: 'var(--accent-amber-soft)',
                                color: 'var(--accent-amber)',
                              }}
                            >
                              {tr('本步变', 'Now')}
                            </span>
                          )}

                          {displayStateCount > 0 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenStateEvolution(ch);
                              }}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] leading-none font-mono-code tabular-nums cursor-pointer hover:opacity-85 transition"
                              style={{
                                background: hasStepChange
                                  ? 'var(--accent-amber-soft)'
                                  : 'var(--accent-indigo-soft)',
                                color: hasStepChange
                                  ? 'var(--accent-amber)'
                                  : 'var(--accent-indigo)',
                              }}
                              title={tr(
                                `查看该角色的 ${displayStateCount} 条状态演变时间线`,
                                `View ${displayStateCount} state update${displayStateCount === 1 ? '' : 's'}`
                              )}
                            >
                              <Activity className="w-2.5 h-2.5 shrink-0" />
                              <span>{displayStateCount}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onInspectCharacter(ch.id);
                            }}
                            className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] cursor-pointer transition hover:bg-[var(--accent-indigo-soft)] hover:text-[var(--accent-indigo)]"
                            style={{ color: 'var(--text-faint)' }}
                            title={tr('打开完整档案编辑', 'Open full profile editor')}
                          >
                            <Pencil className="w-3 h-3 shrink-0" />
                            <span className="hidden sm:inline">{tr('编辑', 'Edit')}</span>
                          </button>
                        </div>
                      </div>
                    </CharacterHoverPreviewTrigger>

                    {/* Expanded Inline Panel */}
                    {isExpanded && (
                      <div
                        className="px-4 py-3 border-t space-y-2.5 text-xs"
                        style={{
                          background: 'var(--bg-canvas)',
                          borderColor: 'var(--border-ink)',
                        }}
                      >
                        {ch.summary && (
                          <div className="leading-relaxed" style={{ color: 'var(--text-ink)' }}>
                            <MentionRichText text={ch.summary} />
                          </div>
                        )}

                        {snap && snap.latestCategories.length > 0 && (
                          <div
                            className="rounded-lg p-2 flex flex-wrap items-center gap-1.5 border"
                            style={{
                              background: 'color-mix(in srgb, var(--accent-indigo-soft) 24%, var(--bg-elevated))',
                              borderColor: 'color-mix(in srgb, var(--accent-indigo) 26%, var(--border-ink))',
                            }}
                          >
                            <span
                              className="text-[10px] font-semibold shrink-0"
                              style={{ color: 'var(--accent-indigo)' }}
                            >
                              {tr('截至当前进度：', 'At this point:')}
                            </span>
                            {snap.latestCategories.map((cat) => (
                              <span
                                key={cat.category}
                                className="text-[11px] px-1.5 py-0.5 rounded"
                                style={{
                                  background: cat.isStepChange
                                    ? 'var(--accent-amber-soft)'
                                    : 'var(--bg-elevated)',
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

                        {ch.fateInBranch && (
                          <div
                            className="px-2.5 py-1.5 rounded-lg text-[11.5px] leading-relaxed"
                            style={{
                              background: 'var(--accent-vermilion-soft)',
                              border:
                                '1px solid color-mix(in srgb, var(--accent-vermilion) 24%, transparent)',
                            }}
                          >
                            <span
                              className="font-semibold"
                              style={{ color: 'var(--accent-vermilion)' }}
                            >
                              {tr('本分支命运：', 'Branch fate: ')}
                            </span>
                            {currentBranch && (
                              <span
                                className="mr-1.5 px-1.5 py-0.2 rounded text-[10px] font-mono-code"
                                style={{
                                  background: 'var(--bg-elevated)',
                                  color: 'var(--accent-vermilion)',
                                }}
                              >
                                {currentBranch}
                              </span>
                            )}
                            <span style={{ color: 'var(--text-ink)' }}>
                              <MentionRichText text={ch.fateInBranch} />
                            </span>
                          </div>
                        )}

                        {(ch.motivation || ch.flaw || ch.arc) && (
                          <div
                            className="p-2.5 rounded-lg grid grid-cols-1 md:grid-cols-3 gap-2 text-[11.5px]"
                            style={{
                              background: 'var(--bg-elevated)',
                              border: '1px solid var(--border-ink)',
                            }}
                          >
                            {ch.motivation && (
                              <div>
                                <div
                                  className="text-[10px] font-semibold mb-0.5"
                                  style={{ color: 'var(--text-faint)' }}
                                >
                                  {tr('核心动机', 'Motivation')}
                                </div>
                                <div
                                  className="leading-relaxed"
                                  style={{ color: 'var(--text-ink)' }}
                                >
                                  <MentionRichText text={ch.motivation} />
                                </div>
                              </div>
                            )}
                            {ch.flaw && (
                              <div>
                                <div
                                  className="text-[10px] font-semibold mb-0.5"
                                  style={{ color: 'var(--text-faint)' }}
                                >
                                  {tr('致命弱点', 'Flaw')}
                                </div>
                                <div
                                  className="leading-relaxed"
                                  style={{ color: 'var(--text-ink)' }}
                                >
                                  <MentionRichText text={ch.flaw} />
                                </div>
                              </div>
                            )}
                            {ch.arc && (
                              <div>
                                <div
                                  className="text-[10px] font-semibold mb-0.5"
                                  style={{ color: 'var(--text-faint)' }}
                                >
                                  {tr('人物弧光', 'Arc')}
                                </div>
                                <div
                                  className="leading-relaxed"
                                  style={{ color: 'var(--text-ink)' }}
                                >
                                  <MentionRichText text={ch.arc} />
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {presence.perAct.length > 0 && (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[10.5px]">
                              <span style={{ color: 'var(--text-faint)' }}>
                                {tr('跨卷出场分布', 'Appearances by act')}
                              </span>
                              {presence.isMissingLong ? (
                                <span
                                  className="flex items-center gap-1 font-medium"
                                  style={{ color: 'var(--accent-ochre)' }}
                                >
                                  <AlertCircle className="w-3 h-3" />
                                  {tr(
                                    `已连续 ${presence.trailingGapActs} 卷未出场`,
                                    `Absent for ${presence.trailingGapActs} act${presence.trailingGapActs === 1 ? '' : 's'}`
                                  )}
                                </span>
                              ) : (
                                <span style={{ color: 'var(--text-faint)' }}>
                                  {tr(
                                    `共出场 ${presence.totalAppearances} 场`,
                                    `${presence.totalAppearances} appearance${presence.totalAppearances === 1 ? '' : 's'}`
                                  )}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1">
                              {presence.perAct.map((a) => (
                                <div
                                  key={a.actId}
                                  className="flex-1 h-2 rounded-sm transition"
                                  style={{
                                    background: a.count > 0 ? ch.color : 'var(--bg-subtle)',
                                    opacity:
                                      a.count > 0 ? 0.35 + (a.count / maxActCount) * 0.65 : 1,
                                  }}
                                  title={tr(
                                    `${a.actName}：出场 ${a.count} 场`,
                                    `${a.actName}: ${a.count} scene${a.count === 1 ? '' : 's'}`
                                  )}
                                />
                              ))}
                            </div>
                          </div>
                        )}

                        {(charRels.length > 0 || factionRels.length > 0) && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {charRels.map((rel) => (
                              <button
                                key={rel.id}
                                type="button"
                                onClick={() => onInspectCharacter(rel.otherId)}
                                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[11px] cursor-pointer transition hover:opacity-85"
                                style={{
                                  background: 'var(--bg-elevated)',
                                  border: '1px solid var(--border-ink)',
                                }}
                                title={rel.description || undefined}
                              >
                                <Link2
                                  className="w-2.5 h-2.5 shrink-0"
                                  style={{ color: 'var(--text-faint)' }}
                                />
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ background: rel.otherColor }}
                                />
                                <span className="font-medium" style={{ color: 'var(--text-ink)' }}>
                                  {rel.otherName}
                                </span>
                                <span
                                  className="px-1 py-0.2 rounded text-[10px] text-white leading-tight"
                                  style={{ background: rel.color }}
                                >
                                  {rel.label || tr('关系', 'Link')}
                                </span>
                              </button>
                            ))}
                            {factionRels.map((fr) => (
                              <span
                                key={fr.id}
                                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[11px]"
                                style={{
                                  background: 'var(--bg-elevated)',
                                  border: '1px solid var(--border-ink)',
                                }}
                                title={fr.description || undefined}
                              >
                                <Shield
                                  className="w-2.5 h-2.5 shrink-0"
                                  style={{ color: 'var(--accent-vermilion)' }}
                                />
                                <span className="font-medium" style={{ color: 'var(--text-ink)' }}>
                                  {fr.otherFaction}
                                </span>
                                <span
                                  className="px-1 py-0.2 rounded text-[10px] text-white leading-tight"
                                  style={{ background: fr.color }}
                                >
                                  {fr.label || tr('关系', 'Link')}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}

                        {ch.notes && (
                          <div
                            className="px-2.5 py-1.5 rounded-lg text-[11.5px]"
                            style={{
                              background: 'var(--bg-elevated)',
                              border: '1px solid var(--border-ink)',
                            }}
                          >
                            <span
                              className="text-[10.5px] font-semibold mr-1.5"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {tr('备注：', 'Notes: ')}
                            </span>
                            <span className="leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                              <MentionRichText text={ch.notes} />
                            </span>
                          </div>
                        )}

                        {!hasDetails && (
                          <p
                            className="text-[11.5px] py-1"
                            style={{ color: 'var(--text-faint)' }}
                          >
                            {tr(
                              '暂无详细设定，点击下方按钮补充档案',
                              'No details yet — open full profile to add more'
                            )}
                          </p>
                        )}

                        <div
                          className="pt-1 flex items-center justify-between gap-2"
                        >
                          {stateCount > 0 ? (
                            <button
                              type="button"
                              onClick={() => onOpenStateEvolution(ch)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition hover:opacity-85 whitespace-nowrap"
                              style={{
                                background: 'var(--accent-indigo-soft)',
                                color: 'var(--accent-indigo)',
                              }}
                            >
                              <Activity className="w-3 h-3 shrink-0" />
                              <span>
                                {tr(
                                  `状态演变（${stateCount}）`,
                                  `State timeline (${stateCount})`
                                )}
                              </span>
                            </button>
                          ) : (
                            <span />
                          )}

                          <button
                            type="button"
                            onClick={() => onInspectCharacter(ch.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap"
                            style={{ color: 'var(--accent-indigo)' }}
                          >
                            <span>{tr('打开完整档案编辑', 'Open full profile')}</span>
                            <ArrowRight className="w-3 h-3 shrink-0" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              }
            )}
            {rowItems.length > visibleCount && (
              <div className="px-4 py-3 flex items-center justify-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + 60)}
                  className="px-3 py-1.5 rounded-lg border cursor-pointer transition hover:bg-[var(--bg-hover)] font-medium"
                  style={{
                    background: 'var(--bg-elevated)',
                    borderColor: 'var(--border-ink)',
                    color: 'var(--text-ink)',
                  }}
                >
                  {tr(
                    `加载更多角色（剩余 ${rowItems.length - visibleCount} 位）`,
                    `Load more characters (${rowItems.length - visibleCount} remaining)`
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleCount(rowItems.length)}
                  className="px-2.5 py-1.5 rounded-lg cursor-pointer transition hover:bg-[var(--bg-hover)]"
                  style={{ color: 'var(--accent-indigo)' }}
                >
                  {tr(`显示全部 ${rowItems.length} 位`, `Show all ${rowItems.length}`)}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
