import React, { useEffect, useState } from 'react';
import { Check, SlidersHorizontal, X } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import type { AxisLabels } from '../../types/novel';

export interface AxisConfigModalProps {
  open: boolean;
  columnLabel: string;
  rowLabel: string;
  onSave: (labels: Partial<AxisLabels>) => void;
  onClose: () => void;
}

export const AxisConfigModal: React.FC<AxisConfigModalProps> = ({
  open,
  columnLabel,
  rowLabel,
  onSave,
  onClose,
}) => {
  const { tr } = useI18n();
  const [colDraft, setColDraft] = useState(columnLabel);
  const [rowDraft, setRowDraft] = useState(rowLabel);

  useEffect(() => {
    if (!open) return;
    setColDraft(columnLabel);
    setRowDraft(rowLabel);
  }, [open, columnLabel, rowLabel]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const inputStyle: React.CSSProperties = {
    background: 'var(--bg-input)',
    border: '1px solid var(--border-input)',
    boxShadow: 'var(--shadow-input)',
    color: 'var(--text-ink)',
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      columnLabel: colDraft.trim() || tr('卷 / 篇章', 'Act / Volume'),
      rowLabel: rowDraft.trim() || tr('线索 / 视角', 'Track / POV'),
    });
    onClose();
  };

  const presets = [
    {
      name: tr('卷 × 线索', 'Acts × Tracks'),
      col: tr('卷 / 篇章', 'Act / Volume'),
      row: tr('线索 / 视角', 'Track / POV'),
    },
    {
      name: tr('副本 × POV', 'Arcs × POVs'),
      col: tr('大副本 / 阶段', 'Story arc'),
      row: tr('POV 视角人物', 'POV character'),
    },
    {
      name: tr('年代 × 地点', 'Eras × Locations'),
      col: tr('年代 / 时间段', 'Era / Timeframe'),
      row: tr('地点 / 势力', 'Location / Faction'),
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="paper-elevated w-full max-w-md rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4" style={{ color: 'var(--accent-indigo)' }} />
            <h3 className="font-serif-editorial font-semibold text-sm">
              {tr('自定义时间线横纵轴维度', 'Customize timeline axes')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
            title={tr('关闭', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
              {tr('横轴维度名称（列）', 'Horizontal axis label (columns)')}
            </label>
            <input
              value={colDraft}
              onChange={(e) => setColDraft(e.target.value)}
              placeholder={tr('如：卷、篇章、大副本、年代…', 'e.g., Act, Volume, Arc, Era...')}
              className="w-full px-3 py-2 rounded-lg text-xs outline-none"
              style={inputStyle}
              autoFocus
            />
          </div>

          <div>
            <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
              {tr('纵轴维度名称（行）', 'Vertical axis label (rows)')}
            </label>
            <input
              value={rowDraft}
              onChange={(e) => setRowDraft(e.target.value)}
              placeholder={tr('如：线索、POV、地点、伏笔线…', 'e.g., Track, POV, Location, Subplot...')}
              className="w-full px-3 py-2 rounded-lg text-xs outline-none"
              style={inputStyle}
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
              {tr('常用组合预设：', 'Quick presets:')}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {presets.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => {
                    setColDraft(p.col);
                    setRowDraft(p.row);
                  }}
                  className="px-2.5 py-1 rounded-lg text-[11px] cursor-pointer hover:bg-[var(--bg-hover)] transition"
                  style={{
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-ink)',
                    color: 'var(--text-ink)',
                  }}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer hover:bg-[var(--bg-hover)]"
            style={{ background: 'var(--bg-subtle)', color: 'var(--text-ink)' }}
          >
            {tr('取消', 'Cancel')}
          </button>
          <button
            type="submit"
            className="flex items-center gap-1 px-4 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <Check className="w-3.5 h-3.5" />
            {tr('完成维度命名', 'Save axis labels')}
          </button>
        </div>
      </form>
    </div>
  );
};
