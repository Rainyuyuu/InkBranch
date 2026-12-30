import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';

export interface SceneBeatsSectionProps {
  cardId?: string;
  beats: string[];
  inputStyle: React.CSSProperties;
  onChangeBeats: (beats: string[]) => void;
}

export const SceneBeatsSection: React.FC<SceneBeatsSectionProps> = ({
  cardId,
  beats,
  inputStyle,
  onChangeBeats,
}) => {
  const { tr } = useI18n();
  const [newBeat, setNewBeat] = useState('');
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setExpanded(false);
    setNewBeat('');
  }, [cardId]);

  const moveBeat = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= beats.length) return;
    const next = [...beats];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    onChangeBeats(next);
  };

  const handleAddBeat = () => {
    const trimmed = newBeat.trim();
    if (!trimmed) return;
    onChangeBeats([...beats, trimmed]);
    setNewBeat('');
  };

  if (beats.length === 0 && !expanded) {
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
        <span>{tr('拆成逐条关键桥段（可选）', 'Break down into ordered beats (optional)')}</span>
      </button>
    );
  }

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-xs font-semibold">
          {tr('关键桥段', 'Key beats')}
        </label>
        <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
          {tr(`共 ${beats.length} 条`, `${beats.length} total`)}
        </span>
      </div>
      <div className="space-y-1.5">
        {beats.map((beat, idx) => (
          <div
            key={idx}
            className="flex items-center gap-1.5 p-1.5 rounded-xl"
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-ink)',
            }}
          >
            <span
              className="w-5 h-5 rounded-md flex items-center justify-center text-[11px] font-mono-code shrink-0"
              style={{
                background: 'var(--bg-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              {idx + 1}
            </span>
            <input
              value={beat}
              onChange={(e) => {
                const next = [...beats];
                next[idx] = e.target.value;
                onChangeBeats(next);
              }}
              className="flex-1 bg-transparent text-xs outline-none px-1"
              style={{ color: 'var(--text-ink)' }}
            />
            <button
              type="button"
              disabled={idx === 0}
              onClick={() => moveBeat(idx, -1)}
              className="p-1 rounded hover:bg-[var(--bg-hover)] disabled:opacity-30 cursor-pointer"
              title={tr('上移', 'Move up')}
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              disabled={idx === beats.length - 1}
              onClick={() => moveBeat(idx, 1)}
              className="p-1 rounded hover:bg-[var(--bg-hover)] disabled:opacity-30 cursor-pointer"
              title={tr('下移', 'Move down')}
            >
              <ArrowDown className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onChangeBeats(beats.filter((_, i) => i !== idx))}
              className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: 'var(--text-faint)' }}
              title={tr('删除桥段', 'Remove beat')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
        <div className="flex items-center gap-2">
          <input
            value={newBeat}
            onChange={(e) => setNewBeat(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && newBeat.trim()) {
                e.preventDefault();
                handleAddBeat();
              }
            }}
            placeholder={tr(
              '添加一条关键桥段 / 转折 / 结尾钩子，回车确认…',
              'Add a key beat, turn, or closing hook, then press Enter...'
            )}
            className="flex-1 px-3 py-1.5 rounded-xl text-xs outline-none"
            style={inputStyle}
            autoFocus={beats.length === 0}
          />
          <button
            type="button"
            onClick={handleAddBeat}
            className="px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-ink)',
            }}
          >
            {tr('+ 添加', '+ Add')}
          </button>
        </div>
      </div>
    </section>
  );
};
