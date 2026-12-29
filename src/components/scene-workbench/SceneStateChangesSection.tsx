import React, { useState } from 'react';
import { Activity, X } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import type { Character, CharacterStateChange } from '../../types/novel';

export interface SceneStateChangesSectionProps {
  stateChanges: CharacterStateChange[];
  characters: Character[];
  existingCategories: string[];
  inputStyle: React.CSSProperties;
  onAddStateChange: (characterId: string, category: string, detail: string) => void;
  onDeleteStateChange: (changeId: string) => void;
}

export const SceneStateChangesSection: React.FC<SceneStateChangesSectionProps> = ({
  stateChanges,
  characters,
  existingCategories,
  inputStyle,
  onAddStateChange,
  onDeleteStateChange,
}) => {
  const { tr } = useI18n();
  const [stateCharId, setStateCharId] = useState('');
  const [stateCat, setStateCat] = useState('');
  const [stateDetail, setStateDetail] = useState('');

  const handleRecord = () => {
    if (!stateCharId || !stateDetail.trim()) return;
    onAddStateChange(
      stateCharId,
      stateCat.trim() || tr('状态', 'Status'),
      stateDetail.trim()
    );
    setStateDetail('');
  };

  return (
    <section
      className="p-3.5 rounded-xl space-y-2.5"
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border-ink)',
      }}
    >
      <div className="flex items-center gap-1.5 text-xs font-semibold">
        <Activity className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
        <span>
          {tr(
            '本场人物状态变动（自动同步至后续所有场景与角色档案）',
            'Character state changes (syncs to later scenes and character profiles)'
          )}
        </span>
      </div>

      {stateChanges.length > 0 && (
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
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5">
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
        <input
          list="wb-state-cats"
          value={stateCat}
          onChange={(e) => setStateCat(e.target.value)}
          placeholder={tr('类别（自定义，如境界/持有物）', 'Category (e.g., item, injury)')}
          className="sm:col-span-3 px-2 py-1.5 rounded-lg text-xs outline-none"
          style={inputStyle}
        />
        <datalist id="wb-state-cats">
          {existingCategories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <input
          value={stateDetail}
          onChange={(e) => setStateDetail(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && stateCharId && stateDetail.trim()) {
              e.preventDefault();
              handleRecord();
            }
          }}
          placeholder={tr('具体变化内容…', 'Describe the change...')}
          className="sm:col-span-4 px-2 py-1.5 rounded-lg text-xs outline-none"
          style={inputStyle}
        />
        <button
          type="button"
          onClick={handleRecord}
          className="sm:col-span-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer"
          style={{ background: 'var(--accent-indigo)' }}
        >
          {tr('记录', 'Record')}
        </button>
      </div>
    </section>
  );
};
