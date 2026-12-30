import React from 'react';
import { Activity, AlertCircle, Plus, Search } from 'lucide-react';
import { getCharacterStateTimeline, getEntityPresenceByAct } from '../../lib/storyAnalytics';
import { useI18n } from '../../store/SettingsContext';
import type { Character, NovelData } from '../../types/novel';
import { CharacterHoverPreviewTrigger } from './CharacterHoverPreviewCard';

export interface CharacterProfileGridProps {
  data: NovelData;
  currentBranch?: string;
  filteredChars: Character[];
  uniqueRoles: string[];
  search: string;
  roleFilter: string;
  onSearchChange: (val: string) => void;
  onRoleFilterChange: (role: string) => void;
  resolveAssetUrl: (path?: string) => string;
  onInspectCharacter: (charId: string) => void;
  onOpenStateEvolution: (character: Character) => void;
  onAddCharacter: () => void;
}

export const CharacterProfileGrid: React.FC<CharacterProfileGridProps> = ({
  data,
  currentBranch,
  filteredChars,
  uniqueRoles,
  search,
  roleFilter,
  onSearchChange,
  onRoleFilterChange,
  resolveAssetUrl,
  onInspectCharacter,
  onOpenStateEvolution,
  onAddCharacter,
}) => {
  const { tr } = useI18n();

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <div className="relative flex-1 min-w-[220px] max-w-[360px]">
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

        {uniqueRoles.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => onRoleFilterChange('all')}
              className="px-2.5 py-1 rounded-md text-xs cursor-pointer transition"
              style={{
                background: roleFilter === 'all' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
                color: roleFilter === 'all' ? '#fff' : 'var(--text-muted)',
              }}
            >
              {tr('全部', 'All')}
            </button>
            {uniqueRoles.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onRoleFilterChange(r)}
                className="px-2.5 py-1 rounded-md text-xs cursor-pointer transition"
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
      </div>

      {filteredChars.length === 0 ? (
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
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredChars.map((ch) => {
            const appearances = data.plotCards.filter((p) => p.characterIds.includes(ch.id));
            const presence = getEntityPresenceByAct('character', ch.id, data);
            const maxActCount = Math.max(1, ...presence.perAct.map((x) => x.count));
            const stateCount = getCharacterStateTimeline(ch.id, data).length;
            const avatarUrl = resolveAssetUrl(ch.avatar);

            return (
              <CharacterHoverPreviewTrigger
                key={ch.id}
                character={ch}
                data={data}
                currentBranch={currentBranch}
                avatarUrl={avatarUrl || undefined}
                onOpenEdit={() => onInspectCharacter(ch.id)}
                onOpenStateEvolution={() => onOpenStateEvolution(ch)}
                className="flex flex-col"
              >
              <div
                onClick={() => onInspectCharacter(ch.id)}
                className="paper-surface rounded-xl p-4 cursor-pointer hover:border-[var(--accent-indigo)] transition flex flex-col gap-2.5 flex-1"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {avatarUrl ? (
                      <img
                        src={avatarUrl}
                        alt={ch.name}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-full object-cover shrink-0 border-2"
                        style={{ borderColor: ch.color }}
                      />
                    ) : (
                      <div
                        className="w-11 h-11 rounded-full flex items-center justify-center text-white font-serif-editorial text-lg font-bold shrink-0"
                        style={{ background: ch.color }}
                      >
                        {ch.name.slice(0, 1)}
                      </div>
                    )}
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-serif-editorial font-semibold text-base">{ch.name}</h3>
                        {ch.role && (
                          <span
                            className="px-1.5 py-0.5 rounded text-[10px]"
                            style={{ background: 'var(--bg-subtle)', color: 'var(--text-ink)' }}
                          >
                            {ch.role}
                          </span>
                        )}
                      </div>
                      <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        {[ch.alias, ch.age, ch.faction].filter(Boolean).join(' · ') ||
                          tr('点击编辑详细信息', 'Click to edit details')}
                      </div>
                    </div>
                  </div>
                </div>

                {ch.summary && (
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-ink)' }}>
                    {ch.summary}
                  </p>
                )}

                {/* Cross-Act Appearance Heatmap + Long Missing Alert */}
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
                          <AlertCircle className="w-3 h-3" />{' '}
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
                            opacity: a.count > 0 ? 0.35 + (a.count / maxActCount) * 0.65 : 1,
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

                {ch.notes && (
                  <div className="p-2.5 rounded-lg text-[11.5px]" style={{ background: 'var(--bg-canvas)' }}>
                    <div className="text-[10px] font-semibold mb-0.5" style={{ color: 'var(--text-faint)' }}>
                      {tr('备注', 'Notes')}
                    </div>
                    <div className="line-clamp-2 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {ch.notes}
                    </div>
                  </div>
                )}

                <div
                  className="p-2.5 rounded-lg text-xs"
                  style={{
                    background: 'var(--accent-vermilion-soft)',
                    border: '1px solid var(--border-ink)',
                  }}
                >
                  <span
                    className="text-[10.5px] font-semibold"
                    style={{ color: 'var(--accent-vermilion)' }}
                  >
                    {tr('本分支命运：', 'Branch fate: ')}
                  </span>
                  <span style={{ color: 'var(--text-ink)' }}>
                    {ch.fateInBranch || tr('待定', 'TBD')}
                  </span>
                </div>

                <div
                  className="mt-auto pt-2 border-t flex items-center justify-between text-[11px]"
                  style={{ borderColor: 'var(--border-ink)', color: 'var(--text-muted)' }}
                >
                  <span className="flex items-center gap-2">
                    <span>
                      {tr(
                        `出场 ${appearances.length} 场`,
                        `${appearances.length} scene${appearances.length === 1 ? '' : 's'}`
                      )}
                    </span>
                    {stateCount > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenStateEvolution(ch);
                        }}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] cursor-pointer hover:opacity-85 transition"
                        style={{
                          background: 'var(--accent-indigo-soft)',
                          color: 'var(--accent-indigo)',
                        }}
                        title={tr('查看该角色的状态演变时间线', 'View character state evolution timeline')}
                      >
                        <Activity className="w-2.5 h-2.5" />{' '}
                        {tr(
                          `${stateCount} 条状态演变`,
                          `${stateCount} state update${stateCount === 1 ? '' : 's'}`
                        )}
                      </button>
                    )}
                  </span>
                  <span>{tr('点击查看档案 →', 'View profile →')}</span>
                </div>
              </div>
              </CharacterHoverPreviewTrigger>
            );
          })}
        </div>
      )}
    </div>
  );
};
