import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Minimize2,
  Trash2,
} from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import type { TimelineAct } from '../../types/novel';
import type { DensityMode } from './types';

export interface TimelineColumnHeaderProps {
  act: TimelineAct;
  colIdx: number;
  totalCols: number;
  colLabel: string;
  sceneCount: number;
  density: DensityMode;
  isCollapsed: boolean;
  isEditing: boolean;
  onToggleCollapse: (actId: string) => void;
  onStartEdit: (actId: string) => void;
  onStopEdit: () => void;
  onUpdateAct: (actId: string, patch: Partial<TimelineAct>) => void;
  onMoveAct: (actId: string, dir: -1 | 1) => void;
  onDeleteAct: (actId: string) => void;
}

const TimelineColumnHeaderInner: React.FC<TimelineColumnHeaderProps> = ({
  act,
  colIdx,
  totalCols,
  colLabel,
  sceneCount,
  density,
  isCollapsed,
  isEditing,
  onToggleCollapse,
  onStartEdit,
  onStopEdit,
  onUpdateAct,
  onMoveAct,
  onDeleteAct,
}) => {
  const { tr } = useI18n();

  if (isCollapsed) {
    return (
      <div
        onClick={() => onToggleCollapse(act.id)}
        className="p-2 border-b border-r flex flex-col items-center justify-center gap-1.5 cursor-pointer hover:bg-[var(--bg-hover)] transition"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-subtle)' }}
        title={tr(
          `展开「${act.name}」（含 ${sceneCount} 个场景）`,
          `Expand "${act.name}" (${sceneCount} scenes)`
        )}
      >
        <ChevronRight className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
        <span
          className="font-serif-editorial text-xs font-semibold"
          style={{ writingMode: 'vertical-rl' }}
        >
          {act.name}
        </span>
        <span className="font-mono-code text-[10px]" style={{ color: 'var(--text-faint)' }}>
          {sceneCount}
        </span>
      </div>
    );
  }

  return (
    <div
      className="p-3 border-b border-r group relative"
      style={{
        borderColor: 'var(--border-ink)',
        background: 'var(--bg-subtle)',
      }}
    >
      {isEditing ? (
        <div className="space-y-1.5">
          <input
            value={act.name}
            onChange={(e) => onUpdateAct(act.id, { name: e.target.value })}
            placeholder={tr(`${colLabel}名称`, `${colLabel} name`)}
            className="w-full px-2 py-1 text-sm font-semibold rounded outline-none"
            style={{
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-strong)',
              color: 'var(--text-ink)',
            }}
            autoFocus
          />
          <input
            value={act.timeframe}
            onChange={(e) => onUpdateAct(act.id, { timeframe: e.target.value })}
            placeholder={tr('时间段 / 备注（可选）', 'Timeframe / note (optional)')}
            className="w-full px-2 py-1 text-xs rounded outline-none"
            style={{
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-ink)',
              color: 'var(--text-ink)',
            }}
          />
          <div className="flex items-center gap-1.5">
            <input
              value={act.description}
              onChange={(e) => onUpdateAct(act.id, { description: e.target.value })}
              placeholder={tr('简介（可选）', 'Description (optional)')}
              className="flex-1 px-2 py-1 text-xs rounded outline-none"
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-ink)',
              }}
            />
            <button
              type="button"
              onClick={onStopEdit}
              className="p-1.5 rounded text-white cursor-pointer"
              style={{ background: 'var(--accent-indigo)' }}
              title={tr('完成编辑', 'Done editing')}
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <div onDoubleClick={() => onStartEdit(act.id)}>
          <div className="flex items-start justify-between gap-1.5">
            <div className="min-w-0">
              <div
                className="font-serif-editorial font-semibold text-sm cursor-pointer hover:underline truncate"
                onClick={() => onStartEdit(act.id)}
                title={tr('点击编辑名称与时间段', 'Click to edit name and timeframe')}
              >
                {act.name}
              </div>
              <div
                className="text-[11px] mt-0.5 flex items-center gap-2"
                style={{ color: 'var(--text-muted)' }}
              >
                {act.timeframe && <span>{act.timeframe}</span>}
                <span className="font-mono-code" style={{ color: 'var(--text-faint)' }}>
                  {tr(`${sceneCount} 场景`, `${sceneCount} scenes`)}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition shrink-0">
              <button
                type="button"
                onClick={() => onToggleCollapse(act.id)}
                className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                title={tr('折叠此列', 'Collapse column')}
              >
                <Minimize2 className="w-3 h-3" />
              </button>
              {colIdx > 0 && (
                <button
                  type="button"
                  onClick={() => onMoveAct(act.id, -1)}
                  className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                  title={tr('向左移动', 'Move left')}
                >
                  <ArrowLeft className="w-3 h-3" />
                </button>
              )}
              {colIdx < totalCols - 1 && (
                <button
                  type="button"
                  onClick={() => onMoveAct(act.id, 1)}
                  className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                  title={tr('向右移动', 'Move right')}
                >
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
              {totalCols > 1 && (
                <button
                  type="button"
                  onClick={() => onDeleteAct(act.id)}
                  className="p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
                  title={tr(`删除此${colLabel}`, `Delete ${colLabel}`)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
          {density === 'full' && act.description && (
            <p
              className="text-[11px] mt-1.5 line-clamp-2"
              style={{ color: 'var(--text-muted)' }}
            >
              {act.description}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export const TimelineColumnHeader = React.memo(TimelineColumnHeaderInner);
