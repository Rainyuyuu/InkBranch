import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Trash2,
} from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import type { TimelineTrack } from '../../types/novel';
import type { DensityMode } from './types';

export interface TimelineRowHeaderProps {
  track: TimelineTrack;
  rowIdx: number;
  totalRows: number;
  rowLabel: string;
  sceneCount: number;
  density: DensityMode;
  isCollapsed: boolean;
  isEditing: boolean;
  onToggleCollapse: (trackId: string) => void;
  onStartEdit: (trackId: string) => void;
  onStopEdit: () => void;
  onUpdateTrack: (trackId: string, patch: Partial<TimelineTrack>) => void;
  onMoveTrack: (trackId: string, dir: -1 | 1) => void;
  onDeleteTrack: (trackId: string) => void;
}

const TimelineRowHeaderInner: React.FC<TimelineRowHeaderProps> = ({
  track,
  rowIdx,
  totalRows,
  rowLabel,
  sceneCount,
  density,
  isCollapsed,
  isEditing,
  onToggleCollapse,
  onStartEdit,
  onStopEdit,
  onUpdateTrack,
  onMoveTrack,
  onDeleteTrack,
}) => {
  const { tr } = useI18n();

  return (
    <div
      className={`border-b border-r sticky left-0 z-10 group flex flex-col justify-between ${
        isCollapsed ? 'px-3 py-2' : 'p-3'
      }`}
      style={{
        borderColor: 'var(--border-ink)',
        background: 'var(--bg-surface)',
      }}
    >
      {isEditing ? (
        <div className="space-y-2">
          <input
            value={track.name}
            onChange={(e) => onUpdateTrack(track.id, { name: e.target.value })}
            placeholder={tr(`${rowLabel}名称`, `${rowLabel} name`)}
            className="w-full px-2 py-1 text-xs font-semibold rounded outline-none"
            style={{
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-strong)',
              color: 'var(--text-ink)',
            }}
            autoFocus
          />
          <input
            value={track.description}
            onChange={(e) => onUpdateTrack(track.id, { description: e.target.value })}
            placeholder={tr('说明（可选）', 'Description (optional)')}
            className="w-full px-2 py-1 text-xs rounded outline-none"
            style={{
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-ink)',
              color: 'var(--text-ink)',
            }}
          />
          <div className="flex items-center justify-between">
            <input
              type="color"
              value={track.color}
              onChange={(e) => onUpdateTrack(track.id, { color: e.target.value })}
              className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
            />
            <button
              type="button"
              onClick={onStopEdit}
              className="px-2 py-0.5 rounded text-xs text-white cursor-pointer"
              style={{ background: 'var(--accent-indigo)' }}
            >
              {tr('完成', 'Done')}
            </button>
          </div>
        </div>
      ) : (
        <div>
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => onToggleCollapse(track.id)}
                className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                title={isCollapsed ? tr('展开此行', 'Expand row') : tr('折叠此行', 'Collapse row')}
              >
                {isCollapsed ? (
                  <ChevronRight className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                )}
              </button>
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ background: track.color }}
              />
              <span
                className="font-semibold text-sm hover:underline truncate cursor-pointer"
                onClick={() => onStartEdit(track.id)}
                title={tr('点击编辑名称与颜色', 'Click to edit name and color')}
              >
                {track.name}
              </span>
            </div>
            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition shrink-0">
              {rowIdx > 0 && (
                <button
                  type="button"
                  onClick={() => onMoveTrack(track.id, -1)}
                  className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                  title={tr('向上移动', 'Move up')}
                >
                  <ArrowUp className="w-3 h-3" />
                </button>
              )}
              {rowIdx < totalRows - 1 && (
                <button
                  type="button"
                  onClick={() => onMoveTrack(track.id, 1)}
                  className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                  title={tr('向下移动', 'Move down')}
                >
                  <ArrowDown className="w-3 h-3" />
                </button>
              )}
              {totalRows > 1 && (
                <button
                  type="button"
                  onClick={() => onDeleteTrack(track.id)}
                  className="p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
                  title={tr(`删除此${rowLabel}`, `Delete ${rowLabel}`)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
          {!isCollapsed && density === 'full' && track.description && (
            <p
              className="text-[11px] mt-1.5 leading-relaxed"
              style={{ color: 'var(--text-muted)' }}
            >
              {track.description}
            </p>
          )}
        </div>
      )}

      {!isCollapsed && (
        <div
          className="text-[11px] mt-2 pt-1.5 border-t"
          style={{ borderColor: 'var(--border-ink)', color: 'var(--text-faint)' }}
        >
          {tr(`${sceneCount} 个场景`, `${sceneCount} scenes`)}
        </div>
      )}
    </div>
  );
};

export const TimelineRowHeader = React.memo(TimelineRowHeaderInner);
