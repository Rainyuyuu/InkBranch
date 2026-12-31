import React, { useMemo, useState } from 'react';
import { Dices, Link2, List, Network, Plus, Shield } from 'lucide-react';
import { collectFactionSuggestions } from '../lib/characterGraphLayout';
import type { StoryTimelineSnapshot } from '../lib/storyTimelineSnapshot';
import { useNovelCore, useWorkbenchUI } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import type { Character } from '../types/novel';
import { CharacterGraphCanvas } from './characters/CharacterGraphCanvas';
import { CharacterNameGeneratorModal } from './characters/CharacterNameGeneratorModal';
import { CharacterProfileGrid } from './characters/CharacterProfileGrid';
import { CharacterStateEvolutionModal } from './characters/CharacterStateEvolutionModal';
import { FactionRelationModal } from './characters/FactionRelationModal';
import { RelationEditorModal } from './characters/RelationEditorModal';

export interface CharactersViewProps {
  forcedMode?: 'graph' | 'cards';
  headerSwitcher?: React.ReactNode;
  topBanner?: React.ReactNode;
  timelineSnapshot?: StoryTimelineSnapshot | null;
}

export const CharactersView: React.FC<CharactersViewProps> = ({
  forcedMode,
  headerSwitcher,
  topBanner,
  timelineSnapshot,
}) => {
  const { tr } = useI18n();
  const {
    repo,
    addCharacter,
    updateCharacter,
    deleteCharacter,
    addRelation,
    updateRelation,
    deleteRelation,
    batchUpdateCharacterPositions,
    addFactionRelation,
    updateFactionRelation,
    deleteFactionRelation,
    resolveAssetUrl,
  } = useNovelCore();
  const { inspector, setInspector, notify } = useWorkbenchUI();

  const [mode, setMode] = useState<'graph' | 'cards'>('graph');
  const activeMode = forcedMode ?? mode;
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');

  const [relModalOpen, setRelModalOpen] = useState(false);
  const [relInitSource, setRelInitSource] = useState('');
  const [relInitTarget, setRelInitTarget] = useState('');

  const [factionRelModalOpen, setFactionRelModalOpen] = useState(false);
  const [factionInitSource, setFactionInitSource] = useState('');
  const [factionInitTarget, setFactionInitTarget] = useState('');

  const [stateModalCharId, setStateModalCharId] = useState<string | null>(null);
  const [nameGenOpen, setNameGenOpen] = useState(false);

  const data = repo?.data;

  const charMap = useMemo(
    () => new Map((data?.characters ?? []).map((c) => [c.id, c])),
    [data?.characters]
  );

  const factionOptions = useMemo(
    () =>
      data ? collectFactionSuggestions(data.characters, data.worldEntries) : [],
    [data]
  );

  // Dynamically collect all custom roles defined by the author
  const uniqueRoles = useMemo(() => {
    if (!data) return [];
    const set = new Set<string>();
    for (const c of data.characters) {
      if (c.role.trim()) set.add(c.role.trim());
    }
    return Array.from(set);
  }, [data]);

  const draftCount = useMemo(
    () => (data?.characters ?? []).filter((c) => (c.tags ?? []).includes('待完善')).length,
    [data?.characters]
  );

  const filteredChars = useMemo(() => {
    if (!data) return [];
    return data.characters.filter((c) => {
      if (roleFilter === '__draft__') {
        if (!(c.tags ?? []).includes('待完善')) return false;
      } else if (roleFilter !== 'all' && c.role.trim() !== roleFilter) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          c.name.toLowerCase().includes(q) ||
          c.alias.toLowerCase().includes(q) ||
          c.role.toLowerCase().includes(q) ||
          c.faction.toLowerCase().includes(q) ||
          c.summary.toLowerCase().includes(q) ||
          c.notes.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data, roleFilter, search]);

  if (!data) return null;

  const stateModalChar: Character | null = stateModalCharId
    ? (charMap.get(stateModalCharId) ?? null)
    : null;

  const openRelationModal = (sourceId?: string, targetId?: string) => {
    const fallbackSrc = sourceId || data.characters[0]?.id || '';
    const fallbackDst =
      targetId ||
      data.characters.find((c) => c.id !== fallbackSrc)?.id ||
      data.characters[1]?.id ||
      '';
    setRelInitSource(fallbackSrc);
    setRelInitTarget(fallbackDst);
    setRelModalOpen(true);
  };

  const openFactionRelationModal = (sourceFaction?: string, targetFaction?: string) => {
    const fallbackSrc = sourceFaction || factionOptions[0] || '';
    const fallbackDst =
      targetFaction || factionOptions.find((f) => f !== fallbackSrc) || '';
    setFactionInitSource(fallbackSrc);
    setFactionInitTarget(fallbackDst);
    setFactionRelModalOpen(true);
  };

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
              className="flex rounded-xl p-0.5 text-xs shrink-0"
              style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
            >
              <button
                type="button"
                onClick={() => setMode('graph')}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition whitespace-nowrap shrink-0"
                style={{
                  background: activeMode === 'graph' ? 'var(--bg-elevated)' : 'transparent',
                  color: activeMode === 'graph' ? 'var(--text-ink)' : 'var(--text-muted)',
                  boxShadow: activeMode === 'graph' ? 'var(--shadow-card)' : 'none',
                }}
              >
                <Network
                  className="w-3.5 h-3.5 shrink-0"
                  style={{ color: activeMode === 'graph' ? 'var(--accent-indigo)' : 'var(--text-faint)' }}
                />
                {tr('关系网', 'Graph')}
              </button>
              <button
                type="button"
                onClick={() => setMode('cards')}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition whitespace-nowrap shrink-0"
                style={{
                  background: activeMode === 'cards' ? 'var(--bg-elevated)' : 'transparent',
                  color: activeMode === 'cards' ? 'var(--text-ink)' : 'var(--text-muted)',
                  boxShadow: activeMode === 'cards' ? 'var(--shadow-card)' : 'none',
                }}
              >
                <List
                  className="w-3.5 h-3.5 shrink-0"
                  style={{ color: activeMode === 'cards' ? 'var(--accent-indigo)' : 'var(--text-faint)' }}
                />
                {tr('角色档案', 'Profiles')}
              </button>
            </div>
          )}
          <span className="text-xs hidden lg:inline truncate" style={{ color: 'var(--text-faint)' }}>
            {activeMode === 'graph'
              ? tr(
                  '拖拽编排关系 · 双击人物打开档案 · 点击连线改名与配色',
                  'Drag nodes & pinch-zoom · Double-tap to edit profile · Click line to style'
                )
              : tr(
                  '点击展开角色详情 · 支持多角色同屏对照 · 点击编辑打开完整档案',
                  'Click a row to expand details · Compare multiple profiles · Click edit for full sheet'
                )}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeMode === 'graph' && (
            <>
              <button
                type="button"
                onClick={() => openRelationModal()}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
                style={{
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-ink)',
                }}
              >
                <Link2 className="w-3.5 h-3.5 shrink-0" />
                {tr('新增关系', 'Add link')}
              </button>

              <button
                type="button"
                onClick={() => openFactionRelationModal()}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
                style={{
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--accent-vermilion)',
                }}
              >
                <Shield className="w-3.5 h-3.5 shrink-0" />
                {tr('势力关系', 'Faction link')}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setNameGenOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-ink)',
              color: 'var(--accent-indigo)',
            }}
          >
            <Dices className="w-3.5 h-3.5 shrink-0" />
            {tr('随机起名', 'Random name')}
          </button>

          <button
            type="button"
            onClick={() => addCharacter()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer shadow-xs whitespace-nowrap shrink-0"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            {tr('新建角色', 'New character')}
          </button>
        </div>
      </header>

      {topBanner}

      {/* Main Content */}
      {activeMode === 'graph' ? (
        <CharacterGraphCanvas
          data={data}
          currentBranch={repo?.currentBranch ?? ''}
          charMap={charMap}
          selectedCharId={inspector?.kind === 'character' ? inspector.id : null}
          resolveAssetUrl={resolveAssetUrl}
          onInspectCharacter={(charId) => setInspector({ kind: 'character', id: charId })}
          onInspectWorld={(worldId) => setInspector({ kind: 'world', id: worldId })}
          onUpdateCharacterPosition={(charId, position) => updateCharacter(charId, { position })}
          onBatchUpdateCharacterPositions={batchUpdateCharacterPositions}
          onDeleteCharacter={deleteCharacter}
          onUpdateRelation={updateRelation}
          onDeleteRelation={deleteRelation}
          onUpdateFactionRelation={updateFactionRelation}
          onDeleteFactionRelation={deleteFactionRelation}
          onOpenRelationModal={(sourceId, targetId) => openRelationModal(sourceId, targetId)}
          onOpenFactionRelationModal={(sourceFaction, targetFaction) =>
            openFactionRelationModal(sourceFaction, targetFaction)
          }
          onOpenStateEvolution={(ch) => setStateModalCharId(ch.id)}
          timelineSnapshot={timelineSnapshot}
        />
      ) : (
        <CharacterProfileGrid
          data={data}
          currentBranch={repo?.currentBranch ?? ''}
          filteredChars={filteredChars}
          uniqueRoles={uniqueRoles}
          draftCount={draftCount}
          search={search}
          roleFilter={roleFilter}
          onSearchChange={setSearch}
          onRoleFilterChange={setRoleFilter}
          resolveAssetUrl={resolveAssetUrl}
          onInspectCharacter={(charId) => setInspector({ kind: 'character', id: charId })}
          onOpenStateEvolution={(ch) => setStateModalCharId(ch.id)}
          onAddCharacter={() => addCharacter()}
          timelineSnapshot={timelineSnapshot}
        />
      )}

      {/* Custom Relation Modal */}
      <RelationEditorModal
        open={relModalOpen}
        characters={data.characters}
        initialSourceId={relInitSource}
        initialTargetId={relInitTarget}
        onClose={() => setRelModalOpen(false)}
        onValidationError={(msg) => notify(msg, 'error')}
        onSubmit={({ sourceId, targetId, label, color, dashed, description }) => {
          addRelation(sourceId, targetId, label, color, dashed, description);
          setRelModalOpen(false);
          notify(tr('已添加角色关系', 'Character relation added'), 'success');
        }}
      />

      {/* Faction Relation Modal */}
      <FactionRelationModal
        open={factionRelModalOpen}
        factionOptions={factionOptions}
        initialSourceFaction={factionInitSource}
        initialTargetFaction={factionInitTarget}
        onClose={() => setFactionRelModalOpen(false)}
        onValidationError={(msg) => notify(msg, 'error')}
        onSubmit={({ sourceFaction, targetFaction, label, color, dashed, description }) => {
          addFactionRelation(sourceFaction, targetFaction, label, color, dashed, description);
          setFactionRelModalOpen(false);
          notify(tr('已添加势力关系', 'Faction relation added'), 'success');
        }}
      />

      {/* Character State Evolution Timeline Modal */}
      <CharacterStateEvolutionModal
        character={stateModalChar}
        data={data}
        resolveAssetUrl={resolveAssetUrl}
        onClose={() => setStateModalCharId(null)}
        onInspectScene={(sceneId) => setInspector({ kind: 'plot', id: sceneId })}
        onInspectCharacter={(charId) => setInspector({ kind: 'character', id: charId })}
      />

      {/* Random Name Generator Modal */}
      <CharacterNameGeneratorModal
        open={nameGenOpen}
        mode="create"
        bookId={data.meta.id}
        existingCharacters={data.characters}
        onClose={() => setNameGenOpen(false)}
        onCreateCharacters={(items) => {
          const created = items
            .map((item) =>
              addCharacter({
                name: item.name,
                ...(item.applyAlias && item.alias ? { alias: item.alias } : {}),
                ...(item.faction ? { faction: item.faction } : {}),
              })
            )
            .filter((c): c is Character => Boolean(c));
          if (created.length > 0) {
            setInspector({ kind: 'character', id: created[0].id });
          }
          if (created.length > 1) {
            notify(
              tr(`已创建 ${created.length} 个新角色`, `Created ${created.length} new characters`),
              'success'
            );
          }
        }}
      />
    </div>
  );
};
