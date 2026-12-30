import React, { useEffect, useState } from 'react';
import { GitCommitHorizontal, Plus, Trash2, X } from 'lucide-react';
import { makeId } from '../../lib/id';
import { useI18n } from '../../store/SettingsContext';
import type {
  CharacterRelation,
  FactionRelation,
  NovelData,
  RelationStage,
} from '../../types/novel';

export interface RelationStagesPopoverProps {
  open: boolean;
  title: string;
  relation: CharacterRelation | FactionRelation;
  data: NovelData;
  onUpdate: (patch: {
    startActId?: string;
    directed?: boolean;
    stages?: RelationStage[];
  }) => void;
  onClose: () => void;
}

const STAGE_COLORS = ['#2B4C7E', '#436E5A', '#B84333', '#A87124', '#735D78'];

export const RelationStagesPopover: React.FC<RelationStagesPopoverProps> = ({
  open,
  title,
  relation,
  data,
  onUpdate,
  onClose,
}) => {
  const { tr } = useI18n();
  const [anchorValue, setAnchorValue] = useState('');
  const [label, setLabel] = useState('');
  const [color, setColor] = useState(relation.color || '#2B4C7E');
  const [dashed, setDashed] = useState(Boolean(relation.dashed));
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) return;
    setColor(relation.color || '#2B4C7E');
    setDashed(Boolean(relation.dashed));
    setLabel('');
    setNote('');
    setAnchorValue('');
  }, [open, relation.id, relation.color, relation.dashed]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  const sortedActs = [...data.acts].sort((a, b) => a.order - b.order);
  const actNameById = new Map(sortedActs.map((a) => [a.id, a.name]));
  const plotById = new Map(data.plotCards.map((p) => [p.id, p]));
  const stages = relation.stages ?? [];

  const inputStyle: React.CSSProperties = {
    background: 'var(--bg-input)',
    border: '1px solid var(--border-input)',
    color: 'var(--text-ink)',
  };

  const handleAddStage = () => {
    const trimmed = label.trim();
    if (!trimmed) return;
    const nextStage: RelationStage = {
      id: makeId('rst'),
      label: trimmed,
      color,
      dashed,
      ...(note.trim() ? { note: note.trim() } : {}),
    };
    if (anchorValue.startsWith('act:')) {
      nextStage.actId = anchorValue.slice(4);
    } else if (anchorValue.startsWith('plot:')) {
      const pid = anchorValue.slice(5);
      nextStage.sceneId = pid;
      const plot = plotById.get(pid);
      if (plot?.actId) nextStage.actId = plot.actId;
    } else if (sortedActs[0]) {
      nextStage.actId = sortedActs[0].id;
    }
    onUpdate({ stages: [...stages, nextStage] });
    setLabel('');
    setNote('');
  };

  const handleDeleteStage = (stageId: string) => {
    onUpdate({ stages: stages.filter((s) => s.id !== stageId) });
  };

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/35 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tr('关系演变阶段', 'Relation evolution stages')}
        onClick={(e) => e.stopPropagation()}
        className="paper-elevated rounded-2xl w-full max-w-lg overflow-hidden border"
        style={{ borderColor: 'var(--border-strong)' }}
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-2"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <GitCommitHorizontal
              className="w-4 h-4 shrink-0"
              style={{ color: 'var(--accent-indigo)' }}
            />
            <span className="font-semibold text-sm truncate">
              {title} · {tr('关系演变', 'Evolution')}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 text-xs max-h-[72vh] overflow-y-auto">
          {/* Base visibility / start act & direction */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label
                className="block mb-1 text-[11px] font-medium"
                style={{ color: 'var(--text-muted)' }}
              >
                {tr('起始生效卷（此前进度不显示）', 'Starts in act')}
              </label>
              <select
                value={relation.startActId ?? ''}
                onChange={(e) =>
                  onUpdate({ startActId: e.target.value || undefined })
                }
                className="w-full px-2.5 py-1.5 rounded-lg outline-none"
                style={inputStyle}
              >
                <option value="">{tr('开篇即存在', 'From beginning')}</option>
                {sortedActs.map((act) => (
                  <option key={act.id} value={act.id}>
                    {act.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                className="block mb-1 text-[11px] font-medium"
                style={{ color: 'var(--text-muted)' }}
              >
                {tr('箭头方向', 'Line direction')}
              </label>
              <button
                type="button"
                onClick={() => onUpdate({ directed: !relation.directed })}
                className="w-full px-2.5 py-1.5 rounded-lg font-medium cursor-pointer transition text-left"
                style={
                  relation.directed
                    ? {
                        background: 'var(--accent-indigo-soft)',
                        color: 'var(--accent-indigo)',
                        border: '1px solid color-mix(in srgb, var(--accent-indigo) 38%, transparent)',
                      }
                    : { ...inputStyle, color: 'var(--text-muted)' }
                }
              >
                {relation.directed
                  ? tr('单向箭头（起点 → 终点）', 'Directed (source → target)')
                  : tr('双向 / 无箭头', 'Undirected')}
              </button>
            </div>
          </div>

          {/* Initial Baseline */}
          <div
            className="px-3 py-2 rounded-lg flex items-center gap-2 border"
            style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
          >
            <span
              className="text-[10.5px] px-1.5 py-0.2 rounded font-medium shrink-0"
              style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
            >
              {tr('初始', 'Base')}
            </span>
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ background: relation.color || '#2B4C7E' }}
            />
            <span className="font-semibold">{relation.label}</span>
            <span className="text-[10.5px] ml-auto" style={{ color: 'var(--text-faint)' }}>
              {relation.dashed ? tr('虚线', 'Dashed') : tr('实线', 'Solid')}
            </span>
          </div>

          {/* Existing Stages */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
              {tr(`演变节点 (${stages.length})`, `Evolution stages (${stages.length})`)}
            </div>
            {stages.length === 0 ? (
              <p
                className="text-[11px] py-3 text-center rounded-lg border border-dashed"
                style={{ color: 'var(--text-faint)', borderColor: 'var(--border-ink)' }}
              >
                {tr(
                  '暂无阶段演变。拖动进度条时将始终显示上方初始关系。',
                  'No evolution stages yet. The base relation applies across the story.'
                )}
              </p>
            ) : (
              stages.map((st) => {
                const plot = st.sceneId ? plotById.get(st.sceneId) : undefined;
                const actName = st.actId ? actNameById.get(st.actId) : '';
                const anchorText = plot
                  ? `${actName ? `${actName} · ` : ''}${plot.title}`
                  : actName || tr('未指定进度', 'Unanchored');
                return (
                  <div
                    key={st.id}
                    className="px-2.5 py-2 rounded-lg border flex items-start justify-between gap-2"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-ink)' }}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ background: st.color || relation.color || '#2B4C7E' }}
                        />
                        <span className="font-semibold">{st.label}</span>
                        <span
                          className="text-[10px] px-1.5 py-0.2 rounded"
                          style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                        >
                          {anchorText}
                        </span>
                        <span className="text-[10px]" style={{ color: 'var(--text-faint)' }}>
                          {st.dashed ? tr('虚线', 'Dashed') : tr('实线', 'Solid')}
                        </span>
                      </div>
                      {st.note && (
                        <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {st.note}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteStage(st.id)}
                      className="p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--text-faint)] hover:text-[var(--accent-vermilion)] cursor-pointer shrink-0"
                      title={tr('删除此阶段', 'Remove stage')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* Add New Stage Form */}
          <div
            className="p-3 rounded-xl border space-y-2"
            style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
          >
            <div className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
              {tr('新增演变节点', 'Add evolution stage')}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={anchorValue}
                onChange={(e) => setAnchorValue(e.target.value)}
                className="px-2 py-1.5 rounded-lg outline-none"
                style={inputStyle}
              >
                <option value="">{tr('选择生效卷 / 情节…', 'Select act or plot…')}</option>
                <optgroup label={tr('按卷生效', 'By act')}>
                  {sortedActs.map((act) => (
                    <option key={act.id} value={`act:${act.id}`}>
                      {act.name}
                    </option>
                  ))}
                </optgroup>
                {data.plotCards.length > 0 && (
                  <optgroup label={tr('按转折情节生效', 'By plot node')}>
                    {data.plotCards.map((p) => (
                      <option key={p.id} value={`plot:${p.id}`}>
                        {p.title}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && label.trim()) {
                    e.preventDefault();
                    handleAddStage();
                  }
                }}
                placeholder={tr('新关系标签（如：彻底决裂）', 'New label (e.g., Betrayed)')}
                className="px-2.5 py-1.5 rounded-lg outline-none"
                style={inputStyle}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                {STAGE_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className="w-4 h-4 rounded-full cursor-pointer transition-transform hover:scale-110"
                    style={{
                      background: c,
                      outline: color === c ? '2px solid var(--text-ink)' : 'none',
                      outlineOffset: '1.5px',
                    }}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => setDashed((v) => !v)}
                className="px-2 py-0.5 rounded text-[10.5px] cursor-pointer"
                style={{
                  background: dashed ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
                  color: dashed ? 'var(--accent-indigo)' : 'var(--text-muted)',
                }}
              >
                {dashed ? tr('虚线', 'Dashed') : tr('实线', 'Solid')}
              </button>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={tr('备注（选填）', 'Note (optional)')}
                className="flex-1 min-w-[120px] px-2 py-1 rounded-md outline-none text-[11px]"
                style={inputStyle}
              />
              <button
                type="button"
                disabled={!label.trim()}
                onClick={handleAddStage}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-white cursor-pointer disabled:opacity-40"
                style={{ background: 'var(--accent-indigo)' }}
              >
                <Plus className="w-3 h-3" />
                {tr('添加', 'Add')}
              </button>
            </div>
          </div>
        </div>

        <div
          className="px-4 py-2.5 border-t flex justify-end"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer"
            style={{ background: 'var(--accent-indigo)' }}
          >
            {tr('完成', 'Done')}
          </button>
        </div>
      </div>
    </div>
  );
};
