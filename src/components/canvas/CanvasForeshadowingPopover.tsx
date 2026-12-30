import React, { useEffect, useRef, useState } from 'react';
import { Flag, X } from 'lucide-react';
import {
  FORESHADOWING_KIND_MAP,
  getForeshadowingKindLabel,
} from '../../lib/storyConstants';
import { useI18n } from '../../store/SettingsContext';
import type {
  ForeshadowingKind,
  ForeshadowingMilestone,
  ForeshadowingThread,
  PlotCard,
} from '../../types/novel';

export interface CanvasForeshadowingPopoverProps {
  card: PlotCard;
  threads: ForeshadowingThread[];
  onClose: () => void;
  onAttach: (params: {
    threadId: string;
    newThreadTitle: string;
    kind: ForeshadowingKind;
    note: string;
  }) => void;
  onDeleteMilestone: (threadId: string, milestoneId: string) => void;
  onJumpToThread?: (threadId: string) => void;
}

const KIND_ORDER: readonly ForeshadowingKind[] = ['plant', 'hint', 'payoff'];

export const CanvasForeshadowingPopover: React.FC<CanvasForeshadowingPopoverProps> = ({
  card,
  threads,
  onClose,
  onAttach,
  onDeleteMilestone,
  onJumpToThread,
}) => {
  const { locale, tr } = useI18n();
  const [threadId, setThreadId] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [kind, setKind] = useState<ForeshadowingKind>('plant');
  const [note, setNote] = useState('');
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [onClose]);

  const linked: Array<{ thread: ForeshadowingThread; milestone: ForeshadowingMilestone }> = [];
  for (const t of threads) {
    for (const m of t.milestones) {
      if (m.sceneId === card.id) {
        linked.push({ thread: t, milestone: m });
      }
    }
  }

  const canSubmit = Boolean(threadId || newTitle.trim());

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onAttach({
      threadId,
      newThreadTitle: newTitle.trim(),
      kind,
      note: note.trim(),
    });
    setNewTitle('');
    setNote('');
  };

  return (
    <div
      ref={panelRef}
      data-canvas-dock="1"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      className="absolute top-3 right-3 z-40 w-[300px] max-w-[calc(100%-24px)] rounded-2xl border p-3.5 space-y-3 text-xs shadow-xl select-text"
      style={{
        background: 'var(--bg-elevated)',
        borderColor: 'var(--border-strong)',
        boxShadow: 'var(--shadow-float)',
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--text-ink)' }}>
            <Flag className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-vermilion)' }} />
            <span>{tr('挂伏笔', 'Attach foreshadowing')}</span>
          </div>
          <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-faint)' }}>
            {card.title}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-md hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
          style={{ color: 'var(--text-muted)' }}
          aria-label={tr('关闭', 'Close')}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {linked.length > 0 && (
        <div className="space-y-1 max-h-32 overflow-y-auto">
          {linked.map(({ thread, milestone }) => {
            const meta = FORESHADOWING_KIND_MAP[milestone.kind];
            return (
              <div
                key={milestone.id}
                className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg"
                style={{ background: 'var(--bg-subtle)' }}
              >
                <button
                  type="button"
                  onClick={() => onJumpToThread?.(thread.id)}
                  className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer hover:underline"
                  title={milestone.note || thread.title}
                >
                  <span
                    className="text-[10px] px-1.5 py-0.5 rounded text-white font-medium shrink-0"
                    style={{ background: meta.color }}
                  >
                    {getForeshadowingKindLabel(milestone.kind, locale)}
                  </span>
                  <span className="truncate font-medium" style={{ color: 'var(--text-ink)' }}>
                    {thread.title}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteMilestone(thread.id, milestone.id)}
                  className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                  style={{ color: 'var(--text-faint)' }}
                  title={tr('移除关联', 'Unlink')}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-2">
        <select
          value={threadId}
          onChange={(e) => {
            const nextId = e.target.value;
            setThreadId(nextId);
            if (!nextId) {
              setKind('plant');
              return;
            }
            const target = threads.find((t) => t.id === nextId);
            setKind(target && target.milestones.some((m) => m.kind === 'plant') ? 'hint' : 'plant');
          }}
          className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none cursor-pointer"
          style={{
            background: 'var(--bg-input)',
            border: '1px solid var(--border-input)',
            color: 'var(--text-ink)',
          }}
        >
          <option value="">{tr('新建一条伏笔…', 'Create new thread…')}</option>
          {threads.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>

        {!threadId && (
          <input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder={tr('输入新伏笔标题…', 'New foreshadowing title…')}
            className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
            style={{
              background: 'var(--bg-input)',
              border: '1px solid var(--border-input)',
              color: 'var(--text-ink)',
            }}
            autoFocus
          />
        )}

        <div
          className="grid grid-cols-3 gap-1 p-0.5 rounded-lg"
          style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
          role="group"
          aria-label={tr('节点类型', 'Milestone kind')}
        >
          {KIND_ORDER.map((k) => {
            const active = kind === k;
            const meta = FORESHADOWING_KIND_MAP[k];
            return (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className="py-1 rounded-md text-[11px] font-medium cursor-pointer transition"
                style={
                  active
                    ? {
                        background: 'var(--bg-elevated)',
                        color: meta.color,
                        border: '1px solid var(--border-ink)',
                        fontWeight: 600,
                      }
                    : {
                        background: 'transparent',
                        color: 'var(--text-muted)',
                        border: '1px solid transparent',
                      }
                }
              >
                {getForeshadowingKindLabel(k, locale)}
              </button>
            );
          })}
        </div>

        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={tr('本节点表现备注（选填）', 'Short note (optional)')}
          className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
          style={{
            background: 'var(--bg-input)',
            border: '1px solid var(--border-input)',
            color: 'var(--text-ink)',
          }}
        />

        <div className="flex justify-end gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-lg text-[11px] cursor-pointer hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            {tr('取消', 'Cancel')}
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="px-3 py-1 rounded-lg text-[11px] font-medium text-white cursor-pointer disabled:opacity-40"
            style={{ background: 'var(--accent-vermilion)' }}
          >
            {tr('挂入', 'Attach')}
          </button>
        </div>
      </form>
    </div>
  );
};
