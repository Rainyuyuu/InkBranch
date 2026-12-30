import React, { useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import { AutoResizeTextarea } from '../AutoResizeTextarea';

const QUICK_LABELS_ZH = ['敌对', '同盟', '附属', '暗中渗透', '贸易往来', '宿怨', '冷战'];
const QUICK_LABELS_EN = ['Hostile', 'Allied', 'Vassal', 'Infiltrated', 'Trade', 'Feud', 'Cold war'];

const QUICK_COLORS = ['#B84333', '#0F766E', '#2B4C7E', '#B45309', '#6D597A', '#457B9D'];

export interface FactionRelationModalProps {
  open: boolean;
  factionOptions: string[];
  initialSourceFaction: string;
  initialTargetFaction: string;
  onClose: () => void;
  onSubmit: (payload: {
    sourceFaction: string;
    targetFaction: string;
    label: string;
    color: string;
    dashed: boolean;
    description: string;
  }) => void;
  onValidationError: (message: string) => void;
}

export const FactionRelationModal: React.FC<FactionRelationModalProps> = ({
  open,
  factionOptions,
  initialSourceFaction,
  initialTargetFaction,
  onClose,
  onSubmit,
  onValidationError,
}) => {
  const { tr, isEn } = useI18n();
  const [sourceFaction, setSourceFaction] = useState(initialSourceFaction);
  const [targetFaction, setTargetFaction] = useState(initialTargetFaction);
  const [label, setLabel] = useState('');
  const [color, setColor] = useState('#B84333');
  const [dashed, setDashed] = useState(false);
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (!open) return;
    const defSrc = initialSourceFaction || factionOptions[0] || '';
    const defDst =
      initialTargetFaction ||
      factionOptions.find((f) => f !== defSrc) ||
      '';
    setSourceFaction(defSrc);
    setTargetFaction(defDst);
    setLabel('');
    setColor('#B84333');
    setDashed(false);
    setDescription('');
  }, [open, initialSourceFaction, initialTargetFaction, factionOptions]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const quickLabels = isEn ? QUICK_LABELS_EN : QUICK_LABELS_ZH;
  const listId = 'inkbranch-faction-options';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const src = sourceFaction.trim();
    const dst = targetFaction.trim();
    if (!src || !dst) {
      onValidationError(
        tr('请填写双方势力名称', 'Please enter both faction names.')
      );
      return;
    }
    if (src === dst) {
      onValidationError(
        tr('请选择两个不同的势力建立关系', 'Please select two different factions to link.')
      );
      return;
    }
    onSubmit({
      sourceFaction: src,
      targetFaction: dst,
      label: label.trim() || tr('关系', 'Relation'),
      color,
      dashed,
      description: description.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="paper-elevated rounded-xl w-full max-w-md p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-vermilion)' }} />
          <h3 className="font-serif-editorial text-base font-semibold">
            {tr('新增势力关系', 'Add faction relation')}
          </h3>
        </div>

        <datalist id={listId}>
          {factionOptions.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs block mb-1" style={{ color: 'var(--text-muted)' }}>
              {tr('势力 A（可选或手输）', 'Faction A')}
            </label>
            <input
              list={listId}
              value={sourceFaction}
              onChange={(e) => setSourceFaction(e.target.value)}
              placeholder={tr('如：钟楼议会', 'e.g. Clocktower Council')}
              className="w-full px-2.5 py-2 rounded-lg text-xs outline-none"
              style={{
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-ink)',
              }}
            />
          </div>
          <div>
            <label className="text-xs block mb-1" style={{ color: 'var(--text-muted)' }}>
              {tr('势力 B（可选或手输）', 'Faction B')}
            </label>
            <input
              list={listId}
              value={targetFaction}
              onChange={(e) => setTargetFaction(e.target.value)}
              placeholder={tr('如：雾港下城区', 'e.g. Lower Docks')}
              className="w-full px-2.5 py-2 rounded-lg text-xs outline-none"
              style={{
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-ink)',
              }}
            />
          </div>
        </div>

        {factionOptions.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {factionOptions.slice(0, 10).map((name) => {
              const isSrc = sourceFaction.trim() === name;
              const isDst = targetFaction.trim() === name;
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    if (!sourceFaction.trim() || isSrc) {
                      setSourceFaction(name);
                    } else if (sourceFaction.trim() !== name) {
                      setTargetFaction(name);
                    }
                  }}
                  className="px-2 py-0.5 rounded-full text-[11px] cursor-pointer transition border"
                  style={{
                    background: isSrc
                      ? 'var(--accent-indigo-soft)'
                      : isDst
                        ? 'var(--accent-vermilion-soft)'
                        : 'var(--bg-subtle)',
                    borderColor: isSrc
                      ? 'var(--accent-indigo)'
                      : isDst
                        ? 'var(--accent-vermilion)'
                        : 'var(--border-ink)',
                    color: 'var(--text-ink)',
                  }}
                  title={tr('点击快速填入势力 A / B', 'Click to fill Faction A / B')}
                >
                  {name}
                </button>
              );
            })}
          </div>
        )}

        <div className="space-y-2">
          <div className="grid grid-cols-12 gap-2.5 items-end">
            <div className="col-span-7">
              <label className="text-xs block mb-1" style={{ color: 'var(--text-muted)' }}>
                {tr('关系标签', 'Relation label')}
              </label>
              <input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={tr('如：敌对、同盟、暗中渗透…', 'e.g. Hostile, Allied…')}
                className="w-full px-2.5 py-2 rounded-lg text-xs outline-none"
                style={{
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--text-ink)',
                }}
                autoFocus
              />
            </div>
            <div className="col-span-2">
              <label className="text-xs block mb-1" style={{ color: 'var(--text-muted)' }}>
                {tr('颜色', 'Color')}
              </label>
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-full h-9 rounded-lg cursor-pointer p-0.5"
                style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
              />
            </div>
            <div className="col-span-3">
              <label className="text-xs block mb-1" style={{ color: 'var(--text-muted)' }}>
                {tr('线型', 'Style')}
              </label>
              <button
                type="button"
                onClick={() => setDashed((v) => !v)}
                className="w-full h-9 rounded-lg text-xs cursor-pointer"
                style={{
                  background: dashed ? 'var(--accent-indigo-soft)' : 'var(--bg-canvas)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--text-ink)',
                }}
              >
                {dashed ? tr('虚线', 'Dashed') : tr('实线', 'Solid')}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {quickLabels.map((ql) => (
              <button
                key={ql}
                type="button"
                onClick={() => setLabel(ql)}
                className="px-2 py-0.5 rounded-md text-[11px] cursor-pointer transition hover:bg-[var(--bg-hover)]"
                style={{
                  background: label === ql ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
                  border: '1px solid var(--border-ink)',
                  color: label === ql ? 'var(--accent-indigo)' : 'var(--text-muted)',
                }}
              >
                {ql}
              </button>
            ))}
            <div className="flex items-center gap-1 ml-auto">
              {QUICK_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className="w-4 h-4 rounded-full cursor-pointer border"
                  style={{
                    background: c,
                    borderColor: color === c ? 'var(--text-ink)' : 'transparent',
                  }}
                  aria-label={c}
                />
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="text-xs block mb-1" style={{ color: 'var(--text-muted)' }}>
            {tr('补充说明（可选）', 'Notes (optional)')}
          </label>
          <AutoResizeTextarea
            minRows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={tr('记录双方势力的合作条件、冲突起因或暗线…', 'Describe alliances, conflicts, or hidden agendas…')}
            className="w-full px-2.5 py-2 rounded-lg text-xs leading-relaxed outline-none"
            style={{
              background: 'var(--bg-canvas)',
              border: '1px solid var(--border-ink)',
              color: 'var(--text-ink)',
            }}
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg text-xs cursor-pointer"
            style={{ background: 'var(--bg-subtle)' }}
          >
            {tr('取消', 'Cancel')}
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 rounded-lg text-xs text-white font-medium cursor-pointer"
            style={{ background: 'var(--accent-vermilion)' }}
          >
            {tr('创建势力关系', 'Create link')}
          </button>
        </div>
      </form>
    </div>
  );
};
