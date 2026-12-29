import React, { useEffect, useState } from 'react';
import { useI18n } from '../../store/SettingsContext';
import type { Character } from '../../types/novel';
import { AutoResizeTextarea } from '../AutoResizeTextarea';

export interface RelationEditorModalProps {
  open: boolean;
  characters: Character[];
  initialSourceId: string;
  initialTargetId: string;
  onClose: () => void;
  onSubmit: (payload: {
    sourceId: string;
    targetId: string;
    label: string;
    color: string;
    dashed: boolean;
    description: string;
  }) => void;
  onValidationError: (message: string) => void;
}

export const RelationEditorModal: React.FC<RelationEditorModalProps> = ({
  open,
  characters,
  initialSourceId,
  initialTargetId,
  onClose,
  onSubmit,
  onValidationError,
}) => {
  const { tr } = useI18n();
  const [sourceId, setSourceId] = useState(initialSourceId);
  const [targetId, setTargetId] = useState(initialTargetId);
  const [label, setLabel] = useState('');
  const [color, setColor] = useState('#2B4C7E');
  const [dashed, setDashed] = useState(false);
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (!open) return;
    setSourceId(initialSourceId || characters[0]?.id || '');
    setTargetId(
      initialTargetId ||
        characters.find((c) => c.id !== (initialSourceId || characters[0]?.id))?.id ||
        characters[0]?.id ||
        ''
    );
    setLabel('');
    setColor('#2B4C7E');
    setDashed(false);
    setDescription('');
  }, [open, initialSourceId, initialTargetId, characters]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceId || !targetId || sourceId === targetId) {
      onValidationError(
        tr('请选择两个不同的角色建立关系', 'Please select two different characters to link.')
      );
      return;
    }
    onSubmit({
      sourceId,
      targetId,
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
        <h3 className="font-serif-editorial text-base font-semibold">
          {tr('自定义角色关系', 'Custom character relation')}
        </h3>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs block mb-1" style={{ color: 'var(--text-muted)' }}>
              {tr('角色 A', 'Character A')}
            </label>
            <select
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg text-xs outline-none"
              style={{
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-ink)',
              }}
            >
              {characters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs block mb-1" style={{ color: 'var(--text-muted)' }}>
              {tr('角色 B', 'Character B')}
            </label>
            <select
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg text-xs outline-none"
              style={{
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-ink)',
              }}
            >
              {characters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-12 gap-2.5 items-end">
          <div className="col-span-7">
            <label className="text-xs block mb-1" style={{ color: 'var(--text-muted)' }}>
              {tr('关系称谓（自由填写）', 'Relation label')}
            </label>
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={tr('任意输入，如：发小、债主、死对头…', 'e.g. Childhood friend, rival, mentor…')}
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

        <div>
          <label className="text-xs block mb-1" style={{ color: 'var(--text-muted)' }}>
            {tr('关系补充说明（可选）', 'Notes (optional)')}
          </label>
          <AutoResizeTextarea
            minRows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={tr('写下两人关系的来龙去脉…', 'Describe the history or tension between them…')}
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
            style={{ background: 'var(--accent-indigo)' }}
          >
            {tr('确认连接', 'Create link')}
          </button>
        </div>
      </form>
    </div>
  );
};
