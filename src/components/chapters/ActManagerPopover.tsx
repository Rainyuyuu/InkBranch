import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { resolveChapterActId } from '../../lib/storyAnalytics';
import { TRACK_COLORS } from '../../lib/storyConstants';
import { useNovel } from '../../store/NovelContext';
import { useI18n } from '../../store/SettingsContext';

export interface ActManagerPopoverProps {
  className?: string;
}

export const ActManagerPopover: React.FC<ActManagerPopoverProps> = ({ className = '' }) => {
  const { tr } = useI18n();
  const { repo, addAct, updateAct, moveAct, deleteAct } = useNovel();

  const [newActDraft, setNewActDraft] = useState('');
  const [editingActId, setEditingActId] = useState<string | null>(null);
  const [editNameDraft, setEditNameDraft] = useState('');
  const [editTimeframeDraft, setEditTimeframeDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const data = repo?.data;

  const sortedActs = useMemo(
    () => [...(data?.acts ?? [])].sort((a, b) => a.order - b.order),
    [data?.acts]
  );

  const { plotCountByAct, chapterCountByAct } = useMemo(() => {
    const plots = new Map<string, number>();
    const chaps = new Map<string, number>();
    if (!data) return { plotCountByAct: plots, chapterCountByAct: chaps };
    for (const p of data.plotCards) {
      if (p.actId) plots.set(p.actId, (plots.get(p.actId) ?? 0) + 1);
    }
    for (const ch of data.chapters ?? []) {
      const aid = resolveChapterActId(ch, data);
      if (aid) chaps.set(aid, (chaps.get(aid) ?? 0) + 1);
    }
    return { plotCountByAct: plots, chapterCountByAct: chaps };
  }, [data]);

  if (!data) return null;

  const startEdit = (actId: string, name: string, timeframe: string) => {
    setConfirmDeleteId(null);
    setEditingActId(actId);
    setEditNameDraft(name);
    setEditTimeframeDraft(timeframe);
  };

  const commitEdit = (actId: string) => {
    const trimmed = editNameDraft.trim();
    if (trimmed) {
      updateAct(actId, {
        name: trimmed,
        timeframe: editTimeframeDraft.trim(),
      });
    }
    setEditingActId(null);
  };

  const cancelEdit = () => {
    setEditingActId(null);
    setConfirmDeleteId(null);
  };

  const handleCreateAct = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newActDraft.trim();
    if (!trimmed) return;
    addAct(trimmed);
    setNewActDraft('');
  };

  const handleConfirmDelete = (actId: string) => {
    deleteAct(actId);
    setConfirmDeleteId(null);
    if (editingActId === actId) setEditingActId(null);
  };

  return (
    <div
      className={`w-72 rounded-xl border p-1.5 z-50 space-y-1 ${className}`}
      style={{
        background: 'var(--bg-elevated)',
        borderColor: 'var(--border-strong)',
        boxShadow: 'var(--shadow-float)',
      }}
    >
      <div className="max-h-72 overflow-y-auto space-y-0.5">
        {sortedActs.map((act, idx) => {
          const isEditing = editingActId === act.id;
          const isConfirming = confirmDeleteId === act.id;
          const plotCount = plotCountByAct.get(act.id) ?? 0;
          const chapCount = chapterCountByAct.get(act.id) ?? 0;
          const dotColor = TRACK_COLORS[idx % TRACK_COLORS.length];
          const fallbackAct = sortedActs.find((a) => a.id !== act.id) ?? null;

          if (isConfirming && fallbackAct) {
            return (
              <div
                key={act.id}
                className="rounded-lg p-2 space-y-2 border text-xs"
                style={{
                  background: 'var(--accent-vermilion-soft)',
                  borderColor: 'color-mix(in srgb, var(--accent-vermilion) 35%, transparent)',
                  color: 'var(--text-ink)',
                }}
              >
                <p className="leading-relaxed text-[11px]">
                  {tr(
                    `删除「${act.name}」？其下 ${plotCount} 个情节将归入「${fallbackAct.name}」（不会删除情节或章节）`,
                    `Delete "${act.name}"? ${plotCount} plot(s) will move to "${fallbackAct.name}" (no plots or chapters deleted).`
                  )}
                </p>
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="px-2 py-1 rounded-md text-[11px] cursor-pointer hover:opacity-85"
                    style={{
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-ink)',
                      color: 'var(--text-ink)',
                    }}
                  >
                    {tr('取消', 'Cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleConfirmDelete(act.id)}
                    className="px-2 py-1 rounded-md text-[11px] font-medium text-white cursor-pointer hover:opacity-90"
                    style={{ background: 'var(--accent-vermilion)' }}
                  >
                    {tr('确认删除', 'Delete')}
                  </button>
                </div>
              </div>
            );
          }

          if (isEditing) {
            return (
              <div
                key={act.id}
                className="rounded-lg p-2 space-y-1.5 border"
                style={{
                  background: 'var(--bg-subtle)',
                  borderColor: 'var(--border-ink)',
                }}
              >
                <input
                  value={editNameDraft}
                  onChange={(e) => setEditNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitEdit(act.id);
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      cancelEdit();
                    }
                  }}
                  placeholder={tr('卷名', 'Volume name')}
                  autoFocus
                  className="w-full px-2 py-1 rounded-md text-xs font-medium outline-none"
                  style={{
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-ink)',
                  }}
                />
                <input
                  value={editTimeframeDraft}
                  onChange={(e) => setEditTimeframeDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitEdit(act.id);
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      cancelEdit();
                    }
                  }}
                  placeholder={tr('时间跨度（选填，如：霜月初）', 'Timeframe (optional)')}
                  className="w-full px-2 py-1 rounded-md text-[11px] outline-none"
                  style={{
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-input)',
                    color: 'var(--text-ink)',
                  }}
                />
                <div
                  className="flex items-center justify-between gap-1 pt-1 border-t"
                  style={{ borderColor: 'var(--border-ink)' }}
                >
                  <div className="flex items-center gap-0.5">
                    {sortedActs.length > 1 && (
                      <>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveAct(act.id, -1)}
                          className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-30 disabled:cursor-default"
                          style={{ color: 'var(--text-muted)' }}
                          title={tr('上移', 'Move up')}
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === sortedActs.length - 1}
                          onClick={() => moveAct(act.id, 1)}
                          className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-30 disabled:cursor-default"
                          style={{ color: 'var(--text-muted)' }}
                          title={tr('下移', 'Move down')}
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(act.id)}
                          className="p-1 rounded hover:bg-[var(--accent-vermilion-soft)] cursor-pointer"
                          style={{ color: 'var(--accent-vermilion)' }}
                          title={tr('删除此卷', 'Delete volume')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={cancelEdit}
                      className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                      title={tr('取消', 'Cancel')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => commitEdit(act.id)}
                      className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md text-[11px] font-medium text-white cursor-pointer hover:opacity-90"
                      style={{ background: 'var(--accent-indigo)' }}
                    >
                      <Check className="w-3 h-3" />
                      <span>{tr('完成', 'Done')}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          return (
            <div
              key={act.id}
              className="group flex items-center justify-between gap-1 px-1.5 py-1 rounded-lg hover:bg-[var(--bg-hover)]"
            >
              <button
                type="button"
                onClick={() => startEdit(act.id, act.name, act.timeframe || '')}
                className="flex items-center gap-1.5 min-w-0 flex-1 text-left text-xs cursor-pointer"
                style={{ color: 'var(--text-ink)' }}
                title={tr('点击编辑卷名或时间跨度', 'Click to edit volume')}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: dotColor }}
                />
                <span className="truncate font-medium">{act.name}</span>
                <span
                  className="text-[10px] font-mono-code shrink-0"
                  style={{ color: 'var(--text-faint)' }}
                >
                  {tr(`${chapCount}章·${plotCount}情`, `${chapCount}c·${plotCount}p`)}
                </span>
              </button>

              <div className="flex items-center gap-0.5 shrink-0">
                {sortedActs.length > 1 && (
                  <>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveAct(act.id, -1)}
                      className="p-1 rounded opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-20 disabled:cursor-default transition"
                      style={{ color: 'var(--text-muted)' }}
                      title={tr('上移', 'Move up')}
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === sortedActs.length - 1}
                      onClick={() => moveAct(act.id, 1)}
                      className="p-1 rounded opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-20 disabled:cursor-default transition"
                      style={{ color: 'var(--text-muted)' }}
                      title={tr('下移', 'Move down')}
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => startEdit(act.id, act.name, act.timeframe || '')}
                  className="p-1 rounded opacity-65 group-hover:opacity-100 hover:bg-[var(--bg-subtle)] cursor-pointer transition"
                  style={{ color: 'var(--text-muted)' }}
                  title={tr('编辑此卷', 'Edit volume')}
                >
                  <Pencil className="w-3 h-3" />
                </button>
                {sortedActs.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(act.id)}
                    className="p-1 rounded opacity-0 group-hover:opacity-100 hover:bg-[var(--accent-vermilion-soft)] cursor-pointer transition"
                    style={{ color: 'var(--accent-vermilion)' }}
                    title={tr('删除此卷', 'Delete volume')}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {sortedActs.length === 0 && (
          <div className="px-2 py-2.5 text-center text-[11px]" style={{ color: 'var(--text-faint)' }}>
            {tr('暂无分卷，可在下方直接新建', 'No volumes yet — create one below')}
          </div>
        )}
      </div>

      <form
        onSubmit={handleCreateAct}
        className="pt-1.5 mt-1 border-t flex items-center gap-1"
        style={{ borderColor: 'var(--border-ink)' }}
      >
        <input
          value={newActDraft}
          onChange={(e) => setNewActDraft(e.target.value)}
          placeholder={tr('新卷名，如：第五卷 · 破晓…', 'New volume, e.g. Vol 5…')}
          className="flex-1 min-w-0 px-2 py-1 rounded-lg text-xs outline-none"
          style={{
            background: 'var(--bg-input)',
            border: '1px solid var(--border-input)',
            color: 'var(--text-ink)',
          }}
        />
        <button
          type="submit"
          disabled={!newActDraft.trim()}
          className="p-1.5 rounded-lg text-white cursor-pointer disabled:opacity-40 shrink-0"
          style={{ background: 'var(--accent-indigo)' }}
          title={tr('新建分卷', 'Create volume')}
          aria-label={tr('新建分卷', 'Create volume')}
        >
          <Plus className="w-3 h-3" />
        </button>
      </form>
    </div>
  );
};
