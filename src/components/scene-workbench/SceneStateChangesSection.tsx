import React, { useEffect, useState } from 'react';
import { Activity, BookOpen, Plus, Users, X } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import type {
  Character,
  CharacterStateChange,
  WorldEntry,
  WorldStateChange,
} from '../../types/novel';

export interface SceneStateChangesSectionProps {
  cardId?: string;
  stateChanges: CharacterStateChange[];
  worldStateChanges?: WorldStateChange[];
  characters: Character[];
  worldEntries?: WorldEntry[];
  existingCategories: string[];
  existingWorldCategories?: string[];
  inputStyle: React.CSSProperties;
  onAddStateChange: (characterId: string, category: string, detail: string) => void;
  onDeleteStateChange: (changeId: string) => void;
  onAddWorldStateChange?: (worldId: string, category: string, detail: string) => void;
  onDeleteWorldStateChange?: (changeId: string) => void;
}

const QUICK_CATS_ZH = ['境界', '持有物', '伤势', '关系', '秘密'] as const;
const QUICK_CATS_EN = ['Realm', 'Item', 'Injury', 'Bond', 'Secret'] as const;
const WORLD_QUICK_CATS_ZH = ['状态', '归属', '能力', '势力格局', '规则揭露', '损毁'] as const;
const WORLD_QUICK_CATS_EN = ['Status', 'Owner', 'Ability', 'Faction', 'Rule', 'Damaged'] as const;

export const SceneStateChangesSection: React.FC<SceneStateChangesSectionProps> = ({
  cardId,
  stateChanges,
  worldStateChanges = [],
  characters,
  worldEntries = [],
  existingCategories,
  existingWorldCategories = [],
  inputStyle,
  onAddStateChange,
  onDeleteStateChange,
  onAddWorldStateChange,
  onDeleteWorldStateChange,
}) => {
  const { isEn, tr } = useI18n();
  const [targetKind, setTargetKind] = useState<'character' | 'world'>('character');
  const [stateCharId, setStateCharId] = useState('');
  const [stateWorldId, setStateWorldId] = useState('');
  const [stateCat, setStateCat] = useState('');
  const [stateDetail, setStateDetail] = useState('');
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setExpanded(false);
    setStateDetail('');
    setStateCat('');
  }, [cardId]);

  const canLogWorld = Boolean(onAddWorldStateChange && worldEntries.length > 0);
  const effectiveKind = targetKind === 'world' && canLogWorld ? 'world' : 'character';
  const quickCats =
    effectiveKind === 'world'
      ? isEn
        ? WORLD_QUICK_CATS_EN
        : WORLD_QUICK_CATS_ZH
      : isEn
        ? QUICK_CATS_EN
        : QUICK_CATS_ZH;

  const hasAny = stateChanges.length > 0 || worldStateChanges.length > 0;
  const datalistId = effectiveKind === 'world' ? 'wb-world-state-cats' : 'wb-state-cats';
  const activeCatSuggestions =
    effectiveKind === 'world' ? existingWorldCategories : existingCategories;

  const handleRecord = () => {
    const trimmed = stateDetail.trim();
    if (!trimmed) return;
    if (effectiveKind === 'world') {
      if (!stateWorldId || !onAddWorldStateChange) return;
      onAddWorldStateChange(stateWorldId, stateCat.trim() || tr('状态', 'Status'), trimmed);
    } else {
      if (!stateCharId) return;
      onAddStateChange(stateCharId, stateCat.trim() || tr('状态', 'Status'), trimmed);
    }
    setStateDetail('');
  };

  if (!hasAny && !expanded) {
    return (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        className="w-full px-3 py-2 rounded-xl flex items-center gap-1.5 text-xs cursor-pointer transition hover:bg-[var(--bg-hover)] text-left"
        style={{
          background: 'transparent',
          border: '1px dashed var(--border-ink)',
          color: 'var(--text-muted)',
        }}
      >
        <Plus className="w-3.5 h-3.5 shrink-0" />
        <span>
          {canLogWorld
            ? tr('记本场状态变动（人物 / 设定词条）', 'Log state change (character / lore)')
            : tr('记本场人物状态变动', 'Log character state change')}
        </span>
      </button>
    );
  }

  return (
    <section
      className="p-3.5 rounded-xl space-y-2.5"
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border-ink)',
      }}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          <Activity className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
          <span>
            {tr(
              '本场状态变动（同步后续章节与档案时间线）',
              'State changes (syncs to later chapters & entity timelines)'
            )}
          </span>
        </div>

        {canLogWorld && (
          <div
            className="inline-flex rounded-lg p-0.5 text-[10.5px]"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
          >
            <button
              type="button"
              onClick={() => {
                setTargetKind('character');
                setStateCat('');
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium cursor-pointer transition"
              style={
                effectiveKind === 'character'
                  ? {
                      background: 'var(--bg-elevated)',
                      color: 'var(--accent-indigo)',
                      boxShadow: 'var(--shadow-card)',
                    }
                  : { color: 'var(--text-muted)' }
              }
            >
              <Users className="w-3 h-3" />
              {tr('人物', 'Cast')}
            </button>
            <button
              type="button"
              onClick={() => {
                setTargetKind('world');
                setStateCat('');
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium cursor-pointer transition"
              style={
                effectiveKind === 'world'
                  ? {
                      background: 'var(--bg-elevated)',
                      color: 'var(--accent-amber)',
                      boxShadow: 'var(--shadow-card)',
                    }
                  : { color: 'var(--text-muted)' }
              }
            >
              <BookOpen className="w-3 h-3" />
              {tr('设定词条', 'Lore')}
            </button>
          </div>
        )}
      </div>

      {hasAny && (
        <div className="space-y-1.5">
          {stateChanges.map((sc) => {
            const ch = characters.find((c) => c.id === sc.characterId);
            return (
              <div
                key={sc.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs"
                style={{ background: 'var(--bg-subtle)' }}
              >
                <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: ch?.color || 'var(--accent-indigo)' }}
                  />
                  <span className="font-semibold">
                    {ch?.name || tr('未知角色', 'Unknown character')}
                  </span>
                  <span
                    className="text-[10.5px] px-1.5 py-0.5 rounded"
                    style={{
                      background: 'var(--accent-indigo-soft)',
                      color: 'var(--accent-indigo)',
                    }}
                  >
                    {sc.category}
                  </span>
                  <span style={{ color: 'var(--text-ink)' }}>{sc.detail}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteStateChange(sc.id)}
                  className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                  style={{ color: 'var(--text-faint)' }}
                  title={tr('删除记录', 'Delete record')}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}

          {worldStateChanges.map((wsc) => {
            const w = worldEntries.find((e) => e.id === wsc.worldId);
            return (
              <div
                key={wsc.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs"
                style={{ background: 'color-mix(in srgb, var(--accent-amber-soft) 45%, var(--bg-subtle))' }}
              >
                <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                  <BookOpen
                    className="w-3 h-3 shrink-0"
                    style={{ color: 'var(--accent-amber)' }}
                  />
                  <span className="font-semibold">
                    {w?.title || tr('未知设定', 'Unknown lore')}
                  </span>
                  <span
                    className="text-[10.5px] px-1.5 py-0.5 rounded"
                    style={{
                      background: 'var(--accent-amber-soft)',
                      color: 'var(--accent-amber)',
                    }}
                  >
                    {wsc.category}
                  </span>
                  <span style={{ color: 'var(--text-ink)' }}>{wsc.detail}</span>
                </div>
                {onDeleteWorldStateChange && (
                  <button
                    type="button"
                    onClick={() => onDeleteWorldStateChange(wsc.id)}
                    className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                    style={{ color: 'var(--text-faint)' }}
                    title={tr('删除记录', 'Delete record')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 1-click quick category chips */}
      <div className="flex flex-wrap items-center gap-1">
        {quickCats.map((cat) => {
          const active = stateCat === cat;
          const accentBg =
            effectiveKind === 'world' ? 'var(--accent-amber-soft)' : 'var(--accent-indigo-soft)';
          const accentColor =
            effectiveKind === 'world' ? 'var(--accent-amber)' : 'var(--accent-indigo)';
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setStateCat(active ? '' : cat)}
              className="px-2 py-0.5 rounded-md text-[10.5px] cursor-pointer transition"
              style={
                active
                  ? {
                      background: accentBg,
                      color: accentColor,
                      fontWeight: 600,
                    }
                  : {
                      background: 'var(--bg-subtle)',
                      color: 'var(--text-muted)',
                    }
              }
            >
              {cat}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5">
        {effectiveKind === 'world' ? (
          <select
            value={stateWorldId}
            onChange={(e) => setStateWorldId(e.target.value)}
            className="sm:col-span-3 px-2 py-1.5 rounded-lg text-xs outline-none"
            style={inputStyle}
          >
            <option value="">{tr('选择设定词条', 'Select lore')}</option>
            {worldEntries.map((w) => (
              <option key={w.id} value={w.id}>
                {w.category ? `${w.title}（${w.category}）` : w.title}
              </option>
            ))}
          </select>
        ) : (
          <select
            value={stateCharId}
            onChange={(e) => setStateCharId(e.target.value)}
            className="sm:col-span-3 px-2 py-1.5 rounded-lg text-xs outline-none"
            style={inputStyle}
          >
            <option value="">{tr('选择角色', 'Select character')}</option>
            {characters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
        <input
          list={datalistId}
          value={stateCat}
          onChange={(e) => setStateCat(e.target.value)}
          placeholder={tr('类别（选填）', 'Category')}
          className="sm:col-span-3 px-2 py-1.5 rounded-lg text-xs outline-none"
          style={inputStyle}
        />
        <datalist id={datalistId}>
          {activeCatSuggestions.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <input
          value={stateDetail}
          onChange={(e) => setStateDetail(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && stateDetail.trim()) {
              e.preventDefault();
              handleRecord();
            }
          }}
          placeholder={
            effectiveKind === 'world'
              ? tr('具体设定演变内容…', 'Describe the lore evolution...')
              : tr('具体变化内容…', 'Describe the change...')
          }
          className="sm:col-span-4 px-2 py-1.5 rounded-lg text-xs outline-none"
          style={inputStyle}
        />
        <button
          type="button"
          onClick={handleRecord}
          className="sm:col-span-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer"
          style={{
            background: effectiveKind === 'world' ? 'var(--accent-amber)' : 'var(--accent-indigo)',
          }}
        >
          {tr('记录', 'Record')}
        </button>
      </div>
    </section>
  );
};
