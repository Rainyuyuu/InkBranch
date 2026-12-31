import React, { useState } from 'react';
import {
  ArrowRight,
  GitCommitHorizontal,
  Shield,
  Trash2,
} from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import type {
  Character,
  CharacterRelation,
  FactionRelation,
  NovelData,
} from '../../types/novel';
import { RelationStagesPopover } from './RelationStagesPopover';
import type { StagesTarget } from './characterGraphShared';

export interface CharacterGraphRelationBarProps {
  data: NovelData;
  charMap: Map<string, Character>;
  factionRelations: FactionRelation[];
  selectedRel: CharacterRelation | null;
  selectedFactionRel: FactionRelation | null;
  onUpdateRelation: (relId: string, patch: Partial<CharacterRelation>) => void;
  onDeleteRelation: (relId: string) => void;
  onClearSelectedRel: () => void;
  onUpdateFactionRelation: (relId: string, patch: Partial<FactionRelation>) => void;
  onDeleteFactionRelation: (relId: string) => void;
  onClearSelectedFactionRel: () => void;
}

export const CharacterGraphRelationBar: React.FC<CharacterGraphRelationBarProps> = ({
  data,
  charMap,
  factionRelations,
  selectedRel,
  selectedFactionRel,
  onUpdateRelation,
  onDeleteRelation,
  onClearSelectedRel,
  onUpdateFactionRelation,
  onDeleteFactionRelation,
  onClearSelectedFactionRel,
}) => {
  const { tr } = useI18n();
  const [stagesTarget, setStagesTarget] = useState<StagesTarget | null>(null);

  return (
    <>
      {/* Floating character relation quick editor */}
      {selectedRel && (
        <div
          data-graph-dock="1"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-4 left-4 z-30 inline-flex flex-wrap items-center gap-2.5 paper-elevated rounded-xl px-3.5 py-2 text-xs max-w-[calc(100%-32px)]"
        >
          <span className="font-medium" style={{ color: 'var(--text-muted)' }}>
            {charMap.get(selectedRel.sourceId)?.name} — {charMap.get(selectedRel.targetId)?.name}
          </span>
          <input
            value={selectedRel.label}
            onChange={(e) => onUpdateRelation(selectedRel.id, { label: e.target.value })}
            placeholder={tr('关系文字', 'Relation label')}
            className="w-28 px-2 py-1 rounded-md text-xs outline-none"
            style={{
              background: 'var(--bg-canvas)',
              border: '1px solid var(--border-ink)',
              color: 'var(--text-ink)',
            }}
          />
          <input
            type="color"
            value={selectedRel.color || '#2B4C7E'}
            onChange={(e) => onUpdateRelation(selectedRel.id, { color: e.target.value })}
            className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
            title={tr('自定义连线颜色', 'Custom line color')}
          />
          <button
            type="button"
            onClick={() => onUpdateRelation(selectedRel.id, { dashed: !selectedRel.dashed })}
            className="px-2 py-1 rounded-md text-[11px] cursor-pointer"
            style={{
              background: selectedRel.dashed ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
              color: selectedRel.dashed ? 'var(--accent-indigo)' : 'var(--text-muted)',
            }}
          >
            {selectedRel.dashed ? tr('虚线', 'Dashed') : tr('实线', 'Solid')}
          </button>
          <button
            type="button"
            onClick={() => onUpdateRelation(selectedRel.id, { directed: !selectedRel.directed })}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] cursor-pointer"
            style={{
              background: selectedRel.directed ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
              color: selectedRel.directed ? 'var(--accent-indigo)' : 'var(--text-muted)',
            }}
            title={tr('切换无箭头 / 单向箭头', 'Toggle undirected / directed arrow')}
          >
            <ArrowRight className="w-3 h-3" />
            <span>{selectedRel.directed ? tr('箭头', 'Directed') : tr('无箭头', 'Flat')}</span>
          </button>
          <button
            type="button"
            onClick={() => setStagesTarget({ kind: 'char', id: selectedRel.id })}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer"
            style={{
              background:
                (selectedRel.stages?.length ?? 0) > 0
                  ? 'var(--accent-amber-soft)'
                  : 'var(--bg-subtle)',
              color:
                (selectedRel.stages?.length ?? 0) > 0
                  ? 'var(--accent-amber)'
                  : 'var(--text-ink)',
            }}
            title={tr('设置按卷/情节演变的关系阶段', 'Edit evolution stages')}
          >
            <GitCommitHorizontal className="w-3 h-3" />
            <span>
              {(selectedRel.stages?.length ?? 0) > 0
                ? tr(`演变 ${selectedRel.stages!.length}`, `Stages ${selectedRel.stages!.length}`)
                : tr('演变', 'Stages')}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              onDeleteRelation(selectedRel.id);
              onClearSelectedRel();
            }}
            className="p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
            title={tr('删除此关系', 'Delete relation')}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Floating faction relation quick editor */}
      {!selectedRel && selectedFactionRel && (
        <div
          data-graph-dock="1"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-4 left-4 z-30 inline-flex flex-wrap items-center gap-2.5 paper-elevated rounded-xl px-3.5 py-2 text-xs max-w-[calc(100%-32px)]"
        >
          <Shield className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-vermilion)' }} />
          <span className="font-medium" style={{ color: 'var(--text-muted)' }}>
            {selectedFactionRel.sourceFaction} — {selectedFactionRel.targetFaction}
          </span>
          <input
            value={selectedFactionRel.label}
            onChange={(e) =>
              onUpdateFactionRelation(selectedFactionRel.id, { label: e.target.value })
            }
            placeholder={tr('势力关系', 'Faction relation')}
            className="w-28 px-2 py-1 rounded-md text-xs outline-none"
            style={{
              background: 'var(--bg-canvas)',
              border: '1px solid var(--border-ink)',
              color: 'var(--text-ink)',
            }}
          />
          <input
            type="color"
            value={selectedFactionRel.color || '#B84333'}
            onChange={(e) =>
              onUpdateFactionRelation(selectedFactionRel.id, { color: e.target.value })
            }
            className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
            title={tr('自定义连线颜色', 'Custom line color')}
          />
          <button
            type="button"
            onClick={() =>
              onUpdateFactionRelation(selectedFactionRel.id, {
                dashed: !selectedFactionRel.dashed,
              })
            }
            className="px-2 py-1 rounded-md text-[11px] cursor-pointer"
            style={{
              background: selectedFactionRel.dashed
                ? 'var(--accent-indigo-soft)'
                : 'var(--bg-subtle)',
              color: selectedFactionRel.dashed ? 'var(--accent-indigo)' : 'var(--text-muted)',
            }}
          >
            {selectedFactionRel.dashed ? tr('虚线', 'Dashed') : tr('实线', 'Solid')}
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateFactionRelation(selectedFactionRel.id, {
                directed: !selectedFactionRel.directed,
              })
            }
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] cursor-pointer"
            style={{
              background: selectedFactionRel.directed
                ? 'var(--accent-indigo-soft)'
                : 'var(--bg-subtle)',
              color: selectedFactionRel.directed ? 'var(--accent-indigo)' : 'var(--text-muted)',
            }}
          >
            <ArrowRight className="w-3 h-3" />
            <span>{selectedFactionRel.directed ? tr('箭头', 'Directed') : tr('无箭头', 'Flat')}</span>
          </button>
          <button
            type="button"
            onClick={() => setStagesTarget({ kind: 'faction', id: selectedFactionRel.id })}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer"
            style={{
              background:
                (selectedFactionRel.stages?.length ?? 0) > 0
                  ? 'var(--accent-amber-soft)'
                  : 'var(--bg-subtle)',
              color:
                (selectedFactionRel.stages?.length ?? 0) > 0
                  ? 'var(--accent-amber)'
                  : 'var(--text-ink)',
            }}
          >
            <GitCommitHorizontal className="w-3 h-3" />
            <span>
              {(selectedFactionRel.stages?.length ?? 0) > 0
                ? tr(`演变 ${selectedFactionRel.stages!.length}`, `Stages ${selectedFactionRel.stages!.length}`)
                : tr('演变', 'Stages')}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              onDeleteFactionRelation(selectedFactionRel.id);
              onClearSelectedFactionRel();
            }}
            className="p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
            title={tr('删除此势力关系', 'Delete faction relation')}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Relation Evolution Stages Modal */}
      {stagesTarget &&
        stagesTarget.kind === 'char' &&
        (() => {
          const targetRel = data.relations.find((r) => r.id === stagesTarget.id);
          if (!targetRel) return null;
          const title = `${charMap.get(targetRel.sourceId)?.name ?? '?'} ↔ ${
            charMap.get(targetRel.targetId)?.name ?? '?'
          }`;
          return (
            <RelationStagesPopover
              open
              title={title}
              relation={targetRel}
              data={data}
              onUpdate={(patch) => onUpdateRelation(targetRel.id, patch)}
              onClose={() => setStagesTarget(null)}
            />
          );
        })()}

      {stagesTarget &&
        stagesTarget.kind === 'faction' &&
        (() => {
          const targetRel = factionRelations.find((r) => r.id === stagesTarget.id);
          if (!targetRel) return null;
          return (
            <RelationStagesPopover
              open
              title={`${targetRel.sourceFaction} ↔ ${targetRel.targetFaction}`}
              relation={targetRel}
              data={data}
              onUpdate={(patch) => onUpdateFactionRelation(targetRel.id, patch)}
              onClose={() => setStagesTarget(null)}
            />
          );
        })()}
    </>
  );
};
