import React, { useMemo, useState } from 'react';
import { FileText, Search, Trash2 } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import type { VaultNoteRef } from '../../types/inspiration';
import type { VaultNoteCandidate } from './types';

interface QuickCaptureVaultNotesListProps {
  vaultNotes: VaultNoteRef[];
  onOpenVaultNote: (path: string) => void;
  onRemoveVaultNote: (id: string) => void;
}

export const QuickCaptureVaultNotesList: React.FC<QuickCaptureVaultNotesListProps> = ({
  vaultNotes,
  onOpenVaultNote,
  onRemoveVaultNote,
}) => {
  const { tr } = useI18n();

  if (vaultNotes.length === 0) return null;

  return (
    <div className="space-y-1.5">
      {vaultNotes.map((vn) => (
        <div
          key={vn.id}
          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs"
          style={{
            background: 'var(--accent-sage-soft)',
            border: '1px solid var(--border-ink)',
          }}
        >
          <button
            type="button"
            onClick={() => onOpenVaultNote(vn.path)}
            className="flex items-center gap-2 min-w-0 text-left cursor-pointer hover:underline"
            style={{ color: 'var(--accent-sage)' }}
            title={tr(`点击分屏打开：${vn.path}`, `Open in split pane: ${vn.path}`)}
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span className="font-medium truncate">{vn.title}</span>
            <span
              className="text-[10.5px] font-mono-code truncate opacity-75"
              style={{ color: 'var(--text-muted)' }}
            >
              {vn.path}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onRemoveVaultNote(vn.id)}
            className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
            style={{ color: 'var(--text-faint)' }}
            title={tr('移除笔记关联', 'Remove note link')}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};

interface QuickCaptureVaultNotePickerProps {
  candidates: VaultNoteCandidate[];
  attachedNotes: VaultNoteRef[];
  onAttachNote: (candidate: VaultNoteCandidate) => void;
  inputStyle: React.CSSProperties;
}

export const QuickCaptureVaultNotePicker: React.FC<QuickCaptureVaultNotePickerProps> = ({
  candidates,
  attachedNotes,
  onAttachNote,
  inputStyle,
}) => {
  const { tr } = useI18n();
  const [noteQuery, setNoteQuery] = useState('');

  const filteredVaultNotes = useMemo(() => {
    const q = noteQuery.trim().toLowerCase();
    const attached = new Set(attachedNotes.map((n) => n.path));
    return candidates
      .filter((n) => !attached.has(n.path))
      .filter((n) => !q || n.basename.toLowerCase().includes(q) || n.path.toLowerCase().includes(q))
      .slice(0, 30);
  }, [candidates, noteQuery, attachedNotes]);

  const handleSelect = (cand: VaultNoteCandidate) => {
    onAttachNote(cand);
    setNoteQuery('');
  };

  return (
    <div
      className="p-3 rounded-xl space-y-2"
      style={{
        background: 'var(--bg-subtle)',
        border: '1px solid var(--border-ink)',
      }}
    >
      <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg" style={inputStyle}>
        <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
        <input
          value={noteQuery}
          onChange={(e) => setNoteQuery(e.target.value)}
          placeholder={tr(
            '搜索当前库里的 Markdown 笔记（按名称或路径）…',
            'Search Markdown notes in this Vault by name or path…'
          )}
          className="flex-1 bg-transparent text-xs outline-none border-0"
          style={{ color: 'var(--text-ink)' }}
          autoFocus
        />
      </div>
      <div className="max-h-40 overflow-y-auto space-y-1">
        {filteredVaultNotes.length === 0 ? (
          <div className="py-4 text-center text-xs" style={{ color: 'var(--text-faint)' }}>
            {tr('未找到匹配的 Markdown 笔记', 'No matching Markdown notes found')}
          </div>
        ) : (
          filteredVaultNotes.map((cand) => (
            <button
              key={cand.path}
              type="button"
              onClick={() => handleSelect(cand)}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs hover:bg-[var(--bg-hover)] cursor-pointer transition"
            >
              <span className="flex items-center gap-1.5 min-w-0 font-medium truncate">
                <FileText className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-sage)' }} />
                <span className="truncate">{cand.basename}</span>
              </span>
              <span
                className="text-[10.5px] font-mono-code truncate max-w-[50%]"
                style={{ color: 'var(--text-faint)' }}
              >
                {cand.path}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
};
