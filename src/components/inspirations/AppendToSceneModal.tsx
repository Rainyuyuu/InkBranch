import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import type { InspirationItem } from '../../types/inspiration';
import type { PlotCard } from '../../types/novel';

interface AppendToSceneModalProps {
  targetItem: InspirationItem | null;
  currentBookTitle: string;
  scenes: PlotCard[];
  onClose: () => void;
  onSelectScene: (item: InspirationItem, sceneId: string) => void;
}

export const AppendToSceneModal: React.FC<AppendToSceneModalProps> = ({
  targetItem,
  currentBookTitle,
  scenes,
  onClose,
  onSelectScene,
}) => {
  const { tr } = useI18n();
  const [search, setSearch] = useState('');

  useEffect(() => {
    setSearch('');
  }, [targetItem?.id]);

  useEffect(() => {
    if (!targetItem) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [targetItem, onClose]);

  const candidateScenes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return scenes;
    return scenes.filter(
      (s) => s.title.toLowerCase().includes(q) || s.summary.toLowerCase().includes(q)
    );
  }, [scenes, search]);

  if (!targetItem) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="paper-elevated rounded-2xl w-full max-w-md max-h-[75vh] flex flex-col overflow-hidden"
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between"
          style={{ borderColor: 'var(--border-ink)' }}
        >
          <h3 className="font-serif-editorial font-semibold text-sm">
            {tr(
              `选择要塞入的场景（《${currentBookTitle}》）`,
              `Append to scene (${currentBookTitle})`
            )}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
            title={tr('关闭', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-3 border-b" style={{ borderColor: 'var(--border-ink)' }}>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr('搜索场景标题或内容…', 'Search scene title or summary…')}
            className="w-full px-3 py-1.5 rounded-xl text-xs outline-none"
            style={{
              background: 'var(--bg-input)',
              border: '1px solid var(--border-input)',
              color: 'var(--text-ink)',
            }}
            autoFocus
          />
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {candidateScenes.length === 0 ? (
            <div className="py-8 text-center text-xs" style={{ color: 'var(--text-faint)' }}>
              {tr('暂无匹配场景', 'No matching scenes')}
            </div>
          ) : (
            candidateScenes.map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => onSelectScene(targetItem, sc.id)}
                className="block w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] cursor-pointer transition"
              >
                <div className="text-xs font-medium">{sc.title}</div>
                {sc.summary && (
                  <div
                    className="text-[11px] truncate mt-0.5"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {sc.summary}
                  </div>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
