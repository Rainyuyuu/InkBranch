import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { TRACK_COLORS } from '../../lib/storyConstants';
import { useNovel } from '../../store/NovelContext';
import { useI18n } from '../../store/SettingsContext';

export interface TrackManagerPopoverProps {
  mode: 'canvas' | 'manage';
  hiddenTrackIds?: Set<string>;
  onToggleTrackDim?: (trackId: string, solo?: boolean) => void;
  onRestoreAllTracks?: () => void;
  className?: string;
}

export const TrackManagerPopover: React.FC<TrackManagerPopoverProps> = ({
  mode,
  hiddenTrackIds,
  onToggleTrackDim,
  onRestoreAllTracks,
  className = '',
}) => {
  const { tr } = useI18n();
  const { repo, addTrack, updateTrack, moveTrack, deleteTrack } = useNovel();

  const [newTrackDraft, setNewTrackDraft] = useState('');
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [editNameDraft, setEditNameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const data = repo?.data;

  const sortedTracks = useMemo(
    () => [...(data?.tracks ?? [])].sort((a, b) => a.order - b.order),
    [data?.tracks]
  );

  const plotCountByTrack = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of data?.plotCards ?? []) {
      if (c.trackId) {
        map.set(c.trackId, (map.get(c.trackId) ?? 0) + 1);
      }
    }
    return map;
  }, [data?.plotCards]);

  if (!data) return null;

  const dimmedTrackCount =
    mode === 'canvas' && hiddenTrackIds
      ? sortedTracks.reduce((acc, t) => acc + (hiddenTrackIds.has(t.id) ? 1 : 0), 0)
      : 0;

  const startEdit = (trackId: string, currentName: string) => {
    setConfirmDeleteId(null);
    setEditingTrackId(trackId);
    setEditNameDraft(currentName);
  };

  const commitEdit = (trackId: string) => {
    const trimmed = editNameDraft.trim();
    if (trimmed) {
      updateTrack(trackId, { name: trimmed });
    }
    setEditingTrackId(null);
  };

  const cancelEdit = () => {
    setEditingTrackId(null);
    setConfirmDeleteId(null);
  };

  const handleCreateTrackInline = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTrackDraft.trim();
    if (!trimmed) return;
    addTrack(trimmed);
    setNewTrackDraft('');
  };

  const handleConfirmDelete = (trackId: string) => {
    deleteTrack(trackId);
    setConfirmDeleteId(null);
    if (editingTrackId === trackId) {
      setEditingTrackId(null);
    }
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
        {sortedTracks.map((track, idx) => {
          const isEditing = editingTrackId === track.id;
          const isConfirmingDelete = confirmDeleteId === track.id;
          const isDimmed = mode === 'canvas' && (hiddenTrackIds?.has(track.id) ?? false);
          const isSoloed =
            mode === 'canvas' &&
            !isDimmed &&
            sortedTracks.length > 1 &&
            dimmedTrackCount === sortedTracks.length - 1;
          const plotCount = plotCountByTrack.get(track.id) ?? 0;
          const fallbackTrack = sortedTracks.find((t) => t.id !== track.id) ?? null;

          if (isConfirmingDelete && fallbackTrack) {
            return (
              <div
                key={track.id}
                className="rounded-lg p-2 space-y-2 border text-xs"
                style={{
                  background: 'var(--accent-vermilion-soft)',
                  borderColor: 'color-mix(in srgb, var(--accent-vermilion) 35%, transparent)',
                  color: 'var(--text-ink)',
                }}
              >
                <p className="leading-relaxed text-[11px]">
                  {plotCount > 0
                    ? tr(
                        `删除「${track.name}」？其下 ${plotCount} 个情节将归入「${fallbackTrack.name}」（不会删除情节）`,
                        `Delete "${track.name}"? ${plotCount} plot(s) will move to "${fallbackTrack.name}" (no plots deleted).`
                      )
                    : tr(
                        `确认删除线索「${track.name}」？`,
                        `Delete track "${track.name}"?`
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
                    onClick={() => handleConfirmDelete(track.id)}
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
                key={track.id}
                className="rounded-lg p-2 space-y-2 border"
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
                      commitEdit(track.id);
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      cancelEdit();
                    }
                  }}
                  placeholder={tr('线索名称', 'Track name')}
                  className="w-full px-2 py-1 rounded-md text-xs font-medium outline-none"
                  style={{
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-ink)',
                  }}
                  autoFocus
                />

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {TRACK_COLORS.map((swatch) => {
                      const active = track.color.toLowerCase() === swatch.toLowerCase();
                      return (
                        <button
                          key={swatch}
                          type="button"
                          onClick={() => updateTrack(track.id, { color: swatch })}
                          className="w-4 h-4 rounded-full cursor-pointer transition hover:scale-110"
                          style={{
                            background: swatch,
                            boxShadow: active
                              ? '0 0 0 2px var(--bg-subtle), 0 0 0 3.5px var(--text-ink)'
                              : 'none',
                          }}
                          title={swatch}
                          aria-label={swatch}
                        />
                      );
                    })}
                    <input
                      type="color"
                      value={track.color}
                      onChange={(e) => updateTrack(track.id, { color: e.target.value })}
                      className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                      title={tr('自定义颜色', 'Custom color')}
                      aria-label={tr('自定义颜色', 'Custom color')}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1 pt-1 border-t" style={{ borderColor: 'var(--border-ink)' }}>
                  <div className="flex items-center gap-0.5">
                    {sortedTracks.length > 1 && (
                      <>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveTrack(track.id, -1)}
                          className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-30 disabled:cursor-default"
                          style={{ color: 'var(--text-muted)' }}
                          title={tr('上移', 'Move up')}
                          aria-label={tr('上移', 'Move up')}
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === sortedTracks.length - 1}
                          onClick={() => moveTrack(track.id, 1)}
                          className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-30 disabled:cursor-default"
                          style={{ color: 'var(--text-muted)' }}
                          title={tr('下移', 'Move down')}
                          aria-label={tr('下移', 'Move down')}
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(track.id)}
                          className="p-1 rounded hover:bg-[var(--accent-vermilion-soft)] cursor-pointer"
                          style={{ color: 'var(--accent-vermilion)' }}
                          title={tr('删除此线索', 'Delete track')}
                          aria-label={tr('删除此线索', 'Delete track')}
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
                      aria-label={tr('取消', 'Cancel')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => commitEdit(track.id)}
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
              key={track.id}
              className="group flex items-center justify-between gap-1 px-1.5 py-1 rounded-lg hover:bg-[var(--bg-hover)]"
            >
              {mode === 'canvas' ? (
                <button
                  type="button"
                  onClick={() => onToggleTrackDim?.(track.id, false)}
                  className="flex items-center gap-1.5 min-w-0 flex-1 text-left text-xs cursor-pointer"
                  style={{ color: isDimmed ? 'var(--text-faint)' : 'var(--text-ink)' }}
                  title={track.name}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ background: track.color, opacity: isDimmed ? 0.35 : 1 }}
                  />
                  <span className="truncate">{track.name}</span>
                  {isDimmed ? (
                    <EyeOff className="w-3 h-3 shrink-0 opacity-70" />
                  ) : (
                    <Eye className="w-3 h-3 shrink-0 opacity-40" />
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => startEdit(track.id, track.name)}
                  className="flex items-center gap-1.5 min-w-0 flex-1 text-left text-xs cursor-pointer"
                  style={{ color: 'var(--text-ink)' }}
                  title={tr('点击编辑名称与颜色', 'Click to edit name & color')}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ background: track.color }}
                  />
                  <span className="truncate font-medium">{track.name}</span>
                  <span
                    className="text-[10px] font-mono-code shrink-0"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {tr(`${plotCount} 情节`, `${plotCount}`)}
                  </span>
                </button>
              )}

              <div className="flex items-center gap-0.5 shrink-0">
                {mode === 'canvas' && sortedTracks.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onToggleTrackDim?.(track.id, true)}
                    className="px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer shrink-0 transition"
                    style={
                      isSoloed
                        ? {
                            background: 'var(--text-ink)',
                            color: 'var(--bg-elevated)',
                          }
                        : {
                            background: 'var(--bg-subtle)',
                            color: 'var(--text-muted)',
                          }
                    }
                    title={tr('仅高亮此线', 'Solo this track')}
                  >
                    {isSoloed ? tr('已仅看', 'Solo') : tr('仅看', 'Solo')}
                  </button>
                )}

                {mode === 'manage' && sortedTracks.length > 1 && (
                  <>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveTrack(track.id, -1)}
                      className="p-1 rounded opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-20 disabled:cursor-default transition"
                      style={{ color: 'var(--text-muted)' }}
                      title={tr('上移', 'Move up')}
                      aria-label={tr('上移', 'Move up')}
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === sortedTracks.length - 1}
                      onClick={() => moveTrack(track.id, 1)}
                      className="p-1 rounded opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-20 disabled:cursor-default transition"
                      style={{ color: 'var(--text-muted)' }}
                      title={tr('下移', 'Move down')}
                      aria-label={tr('下移', 'Move down')}
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => startEdit(track.id, track.name)}
                  className={`p-1 rounded hover:bg-[var(--bg-subtle)] cursor-pointer transition ${
                    mode === 'canvas' ? 'opacity-55 group-hover:opacity-100' : 'opacity-65 group-hover:opacity-100'
                  }`}
                  style={{ color: 'var(--text-muted)' }}
                  title={tr('编辑名称、颜色或删除', 'Edit name, color, or delete')}
                  aria-label={tr('编辑线索', 'Edit track')}
                >
                  <Pencil className="w-3 h-3" />
                </button>

                {mode === 'manage' && sortedTracks.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(track.id)}
                    className="p-1 rounded opacity-0 group-hover:opacity-100 hover:bg-[var(--accent-vermilion-soft)] cursor-pointer transition"
                    style={{ color: 'var(--accent-vermilion)' }}
                    title={tr('删除此线索', 'Delete track')}
                    aria-label={tr('删除此线索', 'Delete track')}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {sortedTracks.length === 0 && (
          <div className="px-2 py-2.5 text-center text-[11px]" style={{ color: 'var(--text-faint)' }}>
            {tr('暂无线索，可在下方直接新建', 'No tracks yet — create one below')}
          </div>
        )}
      </div>

      {mode === 'canvas' && dimmedTrackCount > 0 && onRestoreAllTracks && (
        <button
          type="button"
          onClick={onRestoreAllTracks}
          className="w-full px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer hover:bg-[var(--bg-hover)] text-center"
          style={{ color: 'var(--text-ink)' }}
        >
          {tr('全部高亮', 'Highlight all')}
        </button>
      )}

      <form
        onSubmit={handleCreateTrackInline}
        className="pt-1.5 mt-1 border-t flex items-center gap-1"
        style={{ borderColor: 'var(--border-ink)' }}
      >
        <input
          value={newTrackDraft}
          onChange={(e) => setNewTrackDraft(e.target.value)}
          placeholder={tr('新线索，如：支线 · 黑市…', 'New track, e.g. Sub-plot…')}
          className="flex-1 min-w-0 px-2 py-1 rounded-lg text-xs outline-none"
          style={{
            background: 'var(--bg-input)',
            border: '1px solid var(--border-input)',
            color: 'var(--text-ink)',
          }}
        />
        <button
          type="submit"
          disabled={!newTrackDraft.trim()}
          className="p-1.5 rounded-lg text-white cursor-pointer disabled:opacity-40 shrink-0"
          style={{ background: 'var(--accent-indigo)' }}
          title={tr('新建线索', 'Create track')}
          aria-label={tr('新建线索', 'Create track')}
        >
          <Plus className="w-3 h-3" />
        </button>
      </form>
    </div>
  );
};
