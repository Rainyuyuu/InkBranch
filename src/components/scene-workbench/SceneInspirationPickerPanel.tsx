import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import { getInspirationKind, type InspirationItem } from '../../types/inspiration';

export interface SceneInspirationPickerPanelProps {
  inspirations: InspirationItem[];
  inputStyle: React.CSSProperties;
  onSelectInspiration: (inspirationId: string) => void;
  onClose: () => void;
}

export const SceneInspirationPickerPanel: React.FC<SceneInspirationPickerPanelProps> = ({
  inspirations,
  inputStyle,
  onSelectInspiration,
  onClose,
}) => {
  const { tr } = useI18n();
  const [query, setQuery] = useState('');

  const filteredInspirations = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inspirations.filter((it) => {
      if (it.archived) return false;
      if (!q) return true;
      return (
        it.title.toLowerCase().includes(q) ||
        it.content.toLowerCase().includes(q) ||
        it.tags.some((t) => t.toLowerCase().includes(q)) ||
        (it.vaultNotes ?? []).some(
          (n) => n.title.toLowerCase().includes(q) || n.path.toLowerCase().includes(q)
        )
      );
    });
  }, [inspirations, query]);

  return (
    <div
      className="p-3 rounded-xl space-y-2"
      style={{ background: 'var(--bg-subtle)', border: '1px solid var(--accent-amber)' }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium">
          {tr(
            '选择一条灵感或参考素材引入到本场景',
            'Select an inspiration or material to insert into this scene'
          )}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer opacity-60 hover:opacity-100"
          title={tr('关闭', 'Close')}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={tr(
          '搜索灵感、素材或关联笔记关键词…',
          'Search inspirations, materials, or linked notes...'
        )}
        className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
        style={inputStyle}
      />
      <div className="max-h-40 overflow-y-auto space-y-1">
        {filteredInspirations.length === 0 ? (
          <div className="text-xs py-3 text-center" style={{ color: 'var(--text-faint)' }}>
            {tr('暂无可用灵感或素材', 'No matching inspirations or materials')}
          </div>
        ) : (
          filteredInspirations.slice(0, 12).map((insp) => {
            const isMat = getInspirationKind(insp) === 'material';
            return (
              <button
                key={insp.id}
                type="button"
                onClick={() => {
                  onSelectInspiration(insp.id);
                  setQuery('');
                }}
                className="block w-full text-left px-2.5 py-1.5 rounded-lg text-xs hover:bg-[var(--bg-elevated)] cursor-pointer transition"
              >
                <div className="flex items-center gap-1.5 font-medium truncate">
                  <span
                    className="text-[10px] px-1.5 py-0.2 rounded shrink-0"
                    style={{
                      background: isMat
                        ? 'var(--accent-sage-soft)'
                        : 'var(--accent-amber-soft)',
                      color: isMat ? 'var(--accent-sage)' : 'var(--accent-amber)',
                    }}
                  >
                    {isMat ? tr('素材', 'Material') : tr('灵感', 'Idea')}
                  </span>
                  <span className="truncate">
                    {insp.title || insp.content.slice(0, 24)}
                  </span>
                </div>
                {insp.content && (
                  <div
                    className="text-[11px] truncate mt-0.5"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {insp.content}
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
