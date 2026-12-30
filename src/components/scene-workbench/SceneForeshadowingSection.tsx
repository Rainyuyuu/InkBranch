import React, { useEffect, useState } from 'react';
import { Flag, Plus, X } from 'lucide-react';
import {
  FORESHADOWING_KIND_MAP,
  getForeshadowingKindLabel,
} from '../../lib/storyConstants';
import { useI18n } from '../../store/SettingsContext';
import type {
  ForeshadowingKind,
  ForeshadowingMilestone,
  ForeshadowingThread,
} from '../../types/novel';

export interface LinkedForeshadowingItem {
  thread: ForeshadowingThread;
  milestone: ForeshadowingMilestone;
}

export interface SceneForeshadowingSectionProps {
  cardId?: string;
  linkedMilestones: LinkedForeshadowingItem[];
  allForeshadowings: ForeshadowingThread[];
  inputStyle: React.CSSProperties;
  onAttachMilestone: (params: {
    threadId: string;
    newThreadTitle: string;
    kind: ForeshadowingKind;
    note: string;
  }) => void;
  onDeleteMilestone: (threadId: string, milestoneId: string) => void;
}

const KIND_ORDER: readonly ForeshadowingKind[] = ['plant', 'hint', 'payoff'];

export const SceneForeshadowingSection: React.FC<SceneForeshadowingSectionProps> = ({
  cardId,
  linkedMilestones,
  allForeshadowings,
  inputStyle,
  onAttachMilestone,
  onDeleteMilestone,
}) => {
  const { locale, tr } = useI18n();
  const [foreThreadId, setForeThreadId] = useState('');
  const [foreKind, setForeKind] = useState<ForeshadowingKind>('plant');
  const [foreNote, setForeNote] = useState('');
  const [newForeTitle, setNewForeTitle] = useState('');
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setExpanded(false);
    setForeNote('');
    setNewForeTitle('');
  }, [cardId]);

  const handleAttach = () => {
    if (!foreThreadId && !newForeTitle.trim()) return;
    onAttachMilestone({
      threadId: foreThreadId,
      newThreadTitle: newForeTitle.trim(),
      kind: foreKind,
      note: foreNote.trim(),
    });
    setForeNote('');
    setNewForeTitle('');
  };

  if (linkedMilestones.length === 0 && !expanded) {
    return (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        className="w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-xs cursor-pointer transition hover:bg-[var(--bg-hover)] text-left"
        style={{
          background: 'transparent',
          border: '1px dashed var(--border-ink)',
          color: 'var(--text-muted)',
        }}
      >
        <span className="flex items-center gap-1.5">
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span>{tr('挂伏笔（埋坑 / 推进 / 回收）', 'Attach foreshadowing (plant / hint / payoff)')}</span>
        </span>
        <span className="text-[10.5px] shrink-0 hidden sm:inline" style={{ color: 'var(--text-faint)' }}>
          {tr('也可在画布卡片上直接挂', 'Also available on canvas cards')}
        </span>
      </button>
    );
  }

  return (
    <section
      className="p-3.5 rounded-xl space-y-2.5"
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border-ink)',
      }}
    >
      <div className="flex items-center gap-1.5 text-xs font-semibold">
        <Flag className="w-3.5 h-3.5" style={{ color: 'var(--accent-vermilion)' }} />
        <span>
          {tr(
            '关联伏笔（埋坑 / 推进 / 回收）',
            'Linked foreshadowing (plant / hint / payoff)'
          )}
        </span>
      </div>

      {linkedMilestones.length > 0 && (
        <div className="space-y-1.5">
          {linkedMilestones.map(({ thread, milestone }) => {
            const meta = FORESHADOWING_KIND_MAP[milestone.kind];
            return (
              <div
                key={milestone.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs"
                style={{ background: 'var(--bg-subtle)' }}
              >
                <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                  <span
                    className="text-[10.5px] px-1.5 py-0.5 rounded text-white font-medium"
                    style={{ background: meta.color }}
                  >
                    {getForeshadowingKindLabel(milestone.kind, locale)}
                  </span>
                  <span className="font-semibold">{thread.title}</span>
                  {milestone.note && (
                    <span style={{ color: 'var(--text-muted)' }}>· {milestone.note}</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteMilestone(thread.id, milestone.id)}
                  className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                  style={{ color: 'var(--text-faint)' }}
                  title={tr('移除伏笔关联', 'Remove foreshadowing link')}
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
          value={foreThreadId}
          onChange={(e) => {
            const nextId = e.target.value;
            setForeThreadId(nextId);
            if (!nextId) {
              setForeKind('plant');
              return;
            }
            const target = allForeshadowings.find((f) => f.id === nextId);
            setForeKind(
              target && target.milestones.some((m) => m.kind === 'plant') ? 'hint' : 'plant'
            );
          }}
          className="sm:col-span-4 px-2 py-1.5 rounded-lg text-xs outline-none"
          style={inputStyle}
        >
          <option value="">
            {tr('选择已有伏笔，或右侧新建…', 'Select thread or create new...')}
          </option>
          {allForeshadowings.map((f) => (
            <option key={f.id} value={f.id}>
              {f.title}
            </option>
          ))}
        </select>
        {!foreThreadId && (
          <input
            value={newForeTitle}
            onChange={(e) => setNewForeTitle(e.target.value)}
            placeholder={tr('新伏笔标题', 'New thread title')}
            className="sm:col-span-3 px-2 py-1.5 rounded-lg text-xs outline-none"
            style={inputStyle}
          />
        )}
        <select
          value={foreKind}
          onChange={(e) => setForeKind(e.target.value as ForeshadowingKind)}
          className="sm:col-span-2 px-2 py-1.5 rounded-lg text-xs outline-none"
          style={inputStyle}
        >
          {KIND_ORDER.map((k) => (
            <option key={k} value={k}>
              {getForeshadowingKindLabel(k, locale)}
            </option>
          ))}
        </select>
        <input
          value={foreNote}
          onChange={(e) => setForeNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (foreThreadId || newForeTitle.trim())) {
              e.preventDefault();
              handleAttach();
            }
          }}
          placeholder={tr('本节点备注…', 'How it appears...')}
          className={
            foreThreadId
              ? 'sm:col-span-4 px-2 py-1.5 rounded-lg text-xs outline-none'
              : 'sm:col-span-1 px-2 py-1.5 rounded-lg text-xs outline-none'
          }
          style={inputStyle}
        />
        <button
          type="button"
          onClick={handleAttach}
          className="sm:col-span-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer"
          style={{ background: 'var(--accent-vermilion)' }}
        >
          {tr('挂入', 'Attach')}
        </button>
      </div>
    </section>
  );
};
