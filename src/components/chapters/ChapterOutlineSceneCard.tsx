import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  CornerDownRight,
  Flag,
  GitCompare,
  Layers,
  MessageSquarePlus,
  Plus,
  X,
} from 'lucide-react';
import {
  FORESHADOWING_KIND_MAP,
  getForeshadowingKindLabel,
} from '../../lib/storyConstants';
import { useI18n } from '../../store/SettingsContext';
import type {
  ChapterSceneDirective,
  ForeshadowingMilestone,
  ForeshadowingThread,
  PlotCard,
} from '../../types/novel';
import { MentionTextarea } from '../MentionField';

export interface ChapterOutlineSceneCardProps {
  chapterId: string;
  displayIndex: number;
  scene: PlotCard;
  trackColor?: string;
  linkedChaptersCount: number;
  linkedChapterTitles: string[];
  variantMembersCount: number;
  foreshadowingItems: { thread: ForeshadowingThread; milestone: ForeshadowingMilestone }[];
  directive?: ChapterSceneDirective;
  showTransitionConnector: boolean;
  onEditScene: (patch: Partial<PlotCard>) => void;
  onUpdateDirective: (patch: Partial<ChapterSceneDirective>) => void;
  onOpenVariantCompare: () => void;
  onOpenWorkbench: () => void;
}

export const ChapterOutlineSceneCard: React.FC<ChapterOutlineSceneCardProps> = ({
  chapterId,
  displayIndex,
  scene,
  trackColor,
  linkedChaptersCount,
  linkedChapterTitles,
  variantMembersCount,
  foreshadowingItems,
  directive,
  showTransitionConnector,
  onEditScene,
  onUpdateDirective,
  onOpenVariantCompare,
  onOpenWorkbench,
}) => {
  const { locale, tr } = useI18n();
  const [newBeatText, setNewBeatText] = useState('');
  const [noteOpen, setNoteOpen] = useState(Boolean(directive?.note));
  const [transitionOpen, setTransitionOpen] = useState(Boolean(directive?.transitionOut));

  const newBeatInputRef = useRef<HTMLInputElement | null>(null);
  const noteInputRef = useRef<HTMLInputElement | null>(null);
  const transitionInputRef = useRef<HTMLInputElement | null>(null);

  const isShared = linkedChaptersCount >= 2;

  useEffect(() => {
    setNewBeatText('');
    setNoteOpen(Boolean(directive?.note));
    setTransitionOpen(Boolean(directive?.transitionOut));
    // Reset local expansion UI only when switching chapter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterId]);

  useEffect(() => {
    if (directive?.note) setNoteOpen(true);
  }, [directive?.note]);

  useEffect(() => {
    if (directive?.transitionOut) setTransitionOpen(true);
  }, [directive?.transitionOut]);

  const handleUpdateBeat = (idx: number, val: string) => {
    const next = [...scene.beats];
    next[idx] = val;
    onEditScene({ beats: next });
  };

  const handleMoveBeat = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= scene.beats.length) return;
    const next = [...scene.beats];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    onEditScene({ beats: next });
  };

  const handleRemoveBeat = (idx: number) => {
    const next = scene.beats.filter((_, i) => i !== idx);
    onEditScene({ beats: next });
  };

  const handleAddBeat = () => {
    const trimmed = newBeatText.trim();
    if (!trimmed) return;
    onEditScene({ beats: [...scene.beats, trimmed] });
    setNewBeatText('');
    window.requestAnimationFrame(() => {
      newBeatInputRef.current?.focus();
    });
  };

  const indexLabel = `${String(displayIndex).padStart(2, '0')}.`;
  const hasNoteField = noteOpen || Boolean(directive?.note);
  const hasTransitionField = transitionOpen || Boolean(directive?.transitionOut);

  return (
    <div className="flex flex-col">
      <article
        className="paper-surface rounded-2xl p-4 sm:p-5 space-y-3 transition-shadow"
        style={{
          border: '1px solid var(--border-ink)',
          borderLeft: `3.5px solid ${trackColor || 'var(--accent-indigo)'}`,
        }}
      >
        {/* Header Row */}
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="font-mono-code text-xs font-semibold shrink-0 select-none"
            style={{ color: 'var(--accent-indigo)' }}
          >
            {indexLabel}
          </span>

          <input
            value={scene.title}
            onChange={(e) => onEditScene({ title: e.target.value })}
            placeholder={tr('场景标题…', 'Scene title…')}
            className="font-serif-editorial font-semibold text-[15px] bg-transparent outline-none flex-1 min-w-[140px] border-b border-transparent focus:border-[var(--border-strong)] pb-0.5"
            style={{ color: 'var(--text-ink)' }}
          />

          {scene.timeLabel && (
            <span
              className="px-2 py-0.5 rounded-md text-[11px] shrink-0"
              style={{
                background: 'var(--bg-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              {scene.timeLabel}
            </span>
          )}

          {isShared && (
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium shrink-0"
              style={{
                background: 'var(--accent-amber-soft)',
                color: 'var(--accent-amber)',
              }}
              title={tr(
                `共同出现在：${linkedChapterTitles.join('、')} · 在此处修改将自动为本章派生平行版本，其他章节不受影响`,
                `Shared in: ${linkedChapterTitles.join(', ')} · Editing here auto-forks a parallel version for this chapter`
              )}
            >
              <Layers className="w-3 h-3 shrink-0" />
              {tr(
                `共享于 ${linkedChaptersCount} 章 · 编辑将自动派生平行版`,
                `Shared in ${linkedChaptersCount} ch. · Auto-forks on edit`
              )}
            </span>
          )}

          {variantMembersCount >= 2 && scene.variantGroupId && (
            <button
              type="button"
              onClick={onOpenVariantCompare}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer hover:opacity-85 transition shrink-0"
              style={{
                background: 'var(--accent-indigo-soft)',
                color: 'var(--accent-indigo)',
              }}
              title={tr(
                `并排对比此场景的 ${variantMembersCount} 个平行版本`,
                `Compare ${variantMembersCount} parallel versions side-by-side`
              )}
            >
              <GitCompare className="w-3 h-3" />
              {tr('平行对比', 'Compare parallel')}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenWorkbench}
            className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer hover:bg-[var(--bg-hover)] transition shrink-0"
            style={{
              color: 'var(--text-muted)',
              border: '1px solid var(--border-ink)',
            }}
            title={tr('打开场景工作台编辑人物、设定、图片与完整元数据', 'Open Scene Workbench for cast, lore, images, and full metadata')}
          >
            {tr('工作台', 'Workbench')}
            <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>

        {/* Foreshadowing Lightweight Badges */}
        {foreshadowingItems.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {foreshadowingItems.map(({ thread, milestone }) => {
              const kindMeta = FORESHADOWING_KIND_MAP[milestone.kind];
              return (
                <span
                  key={milestone.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px]"
                  style={{
                    background: 'var(--bg-subtle)',
                    color: 'var(--text-muted)',
                    border: '1px solid var(--border-ink)',
                  }}
                  title={milestone.note || thread.summary || thread.title}
                >
                  <Flag
                    className="w-2.5 h-2.5 shrink-0"
                    style={{ color: kindMeta?.color ?? 'var(--accent-vermilion)' }}
                  />
                  <span
                    className="font-semibold"
                    style={{ color: kindMeta?.color ?? 'var(--accent-vermilion)' }}
                  >
                    {getForeshadowingKindLabel(milestone.kind, locale)}
                  </span>
                  <span className="truncate max-w-[180px]" style={{ color: 'var(--text-ink)' }}>
                    {thread.title}
                  </span>
                </span>
              );
            })}
          </div>
        )}

        {/* Inline Summary (MentionTextarea, compact 2~3 rows) */}
        <MentionTextarea
          value={scene.summary}
          onChange={(v) => onEditScene({ summary: v })}
          onMentionEntity={
            !isShared
              ? (kind, id) => {
                  if (kind === 'character' && !scene.characterIds.includes(id)) {
                    onEditScene({ characterIds: [...scene.characterIds, id] });
                  } else if (kind === 'world' && !scene.worldIds.includes(id)) {
                    onEditScene({ worldIds: [...scene.worldIds, id] });
                  }
                }
              : undefined
          }
          rows={2}
          showDetectedBar={false}
          placeholder={tr(
            '场景核心概要（输入 @ 或 [[ 随时引用角色与设定）…',
            'Scene summary (type @ or [[ to mention characters & lore)…'
          )}
          className="w-full px-3.5 py-2.5 rounded-xl text-[13.5px] leading-relaxed outline-none min-h-[68px]"
          style={{
            background: 'var(--bg-input)',
            border: '1px solid var(--border-input)',
            color: 'var(--text-ink)',
          }}
        />

        {/* Inline Beats List */}
        <div className="space-y-1.5">
          {scene.beats.map((beat, bIdx) => (
            <div
              key={bIdx}
              className="group/beat flex items-center gap-1.5 rounded-lg px-2 py-1 transition focus-within:bg-[var(--bg-subtle)]"
            >
              <span
                className="font-mono-code text-[11px] w-4 text-right shrink-0 select-none"
                style={{ color: 'var(--text-faint)' }}
              >
                {bIdx + 1}.
              </span>
              <input
                value={beat}
                onChange={(e) => handleUpdateBeat(bIdx, e.target.value)}
                placeholder={tr('输入桥段节拍…', 'Beat detail…')}
                className="flex-1 min-w-0 bg-transparent text-xs outline-none py-0.5"
                style={{ color: 'var(--text-ink)' }}
              />
              <div className="flex items-center gap-0.5 opacity-0 group-hover/beat:opacity-100 focus-within:opacity-100 transition shrink-0">
                {bIdx > 0 && (
                  <button
                    type="button"
                    onClick={() => handleMoveBeat(bIdx, -1)}
                    className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                    title={tr('上移桥段', 'Move beat up')}
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                )}
                {bIdx < scene.beats.length - 1 && (
                  <button
                    type="button"
                    onClick={() => handleMoveBeat(bIdx, 1)}
                    className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                    title={tr('下移桥段', 'Move beat down')}
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleRemoveBeat(bIdx)}
                  className="p-0.5 rounded hover:bg-[var(--accent-vermilion-soft)] cursor-pointer"
                  style={{ color: 'var(--accent-vermilion)' }}
                  title={tr('删除此桥段', 'Remove beat')}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}

          {/* Quick Add Beat Row (Enter to continuously append) */}
          <div className="flex items-center gap-1.5 px-2 py-1">
            <Plus className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
            <input
              ref={newBeatInputRef}
              value={newBeatText}
              onChange={(e) => setNewBeatText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  handleAddBeat();
                }
              }}
              placeholder={tr('添加桥段，回车快速继续添加…', 'Add beat, press Enter to keep adding…')}
              className="flex-1 min-w-0 bg-transparent text-xs outline-none py-0.5"
              style={{ color: 'var(--text-ink)' }}
            />
            {newBeatText.trim() && (
              <button
                type="button"
                onClick={handleAddBeat}
                className="px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer shrink-0"
                style={{
                  background: 'var(--accent-indigo-soft)',
                  color: 'var(--accent-indigo)',
                }}
              >
                {tr('添加', 'Add')}
              </button>
            )}
          </div>
        </div>

        {/* Chapter-Specific Directive Note (NEVER triggers CoW fork) */}
        <div
          className="pt-2 border-t flex items-center gap-2"
          style={{ borderColor: 'var(--border-ink)' }}
        >
          {hasNoteField ? (
            <div className="flex items-center gap-2 w-full">
              <span
                className="text-[11px] font-medium shrink-0 select-none"
                style={{ color: 'var(--text-faint)' }}
              >
                {tr('备注', 'Note')}
              </span>
              <input
                ref={noteInputRef}
                value={directive?.note ?? ''}
                onChange={(e) => onUpdateDirective({ note: e.target.value })}
                onBlur={() => {
                  if (!directive?.note?.trim()) {
                    setNoteOpen(false);
                  }
                }}
                placeholder={tr(
                  '仅在本章生效的场景备注（切入角度、镜头提示等，不影响共享原场景）…',
                  'Chapter-only note for this scene (angle, framing, etc. — does not affect shared scene)…'
                )}
                className="flex-1 min-w-0 px-2.5 py-1 rounded-lg text-xs outline-none"
                style={{
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--text-ink)',
                }}
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setNoteOpen(true);
                window.requestAnimationFrame(() => noteInputRef.current?.focus());
              }}
              className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md hover:bg-[var(--bg-hover)] cursor-pointer transition"
              style={{ color: 'var(--text-faint)' }}
            >
              <MessageSquarePlus className="w-3 h-3" />
              {tr('+ 备注', '+ Note')}
            </button>
          )}
        </div>
      </article>

      {/* Inter-Scene Transition Connector (between scene i and scene i+1, NEVER triggers CoW fork) */}
      {showTransitionConnector && (
        <div className="relative flex items-center justify-center py-2.5 px-4">
          <div
            className="absolute left-8 top-0 bottom-0 w-px pointer-events-none"
            style={{ background: 'var(--border-strong)' }}
          />
          {hasTransitionField ? (
            <div
              className="relative z-10 w-full ml-8 flex items-center gap-2 px-3 py-1.5 rounded-xl"
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-ink)',
              }}
            >
              <CornerDownRight
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: 'var(--accent-indigo)' }}
              />
              <span
                className="text-[11px] font-medium shrink-0 select-none"
                style={{ color: 'var(--text-faint)' }}
              >
                {tr('场间转场', 'Transition')}
              </span>
              <input
                ref={transitionInputRef}
                value={directive?.transitionOut ?? ''}
                onChange={(e) => onUpdateDirective({ transitionOut: e.target.value })}
                onBlur={() => {
                  if (!directive?.transitionOut?.trim()) {
                    setTransitionOpen(false);
                  }
                }}
                placeholder={tr(
                  '如何自然衔接下一场？（如：钟声切入、视角切换、时间跳至次日…）',
                  'How does this scene bridge into the next? (sound cut, POV shift, time jump…)'
                )}
                className="flex-1 min-w-0 bg-transparent text-xs outline-none"
                style={{ color: 'var(--text-ink)' }}
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setTransitionOpen(true);
                window.requestAnimationFrame(() => transitionInputRef.current?.focus());
              }}
              className="relative z-10 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] cursor-pointer hover:border-[var(--accent-indigo)] hover:text-[var(--accent-indigo)] transition"
              style={{
                background: 'var(--bg-canvas)',
                border: '1px dashed var(--border-strong)',
                color: 'var(--text-faint)',
              }}
            >
              <CornerDownRight className="w-3 h-3" />
              {tr('+ 添加场间转场', '+ Add transition')}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
