import React, { useState } from 'react';
import { CopyPlus, GitCompare, Link2, Unlink } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import type { Chapter, PlotCard } from '../../types/novel';

export interface SceneVariantsBarProps {
  card: PlotCard;
  allCards: PlotCard[];
  siblings: PlotCard[];
  chapters: Chapter[];
  inputStyle: React.CSSProperties;
  onSelectScene: (sceneId: string) => void;
  onUpdateVariantLabel: (label: string) => void;
  onCreateVariant: (variantLabel?: string) => void;
  onLinkVariant: (otherSceneId: string) => void;
  onUnlinkVariant: () => void;
  onOpenCompare: () => void;
}

export const SceneVariantsBar: React.FC<SceneVariantsBarProps> = ({
  card,
  allCards,
  siblings,
  chapters,
  inputStyle,
  onSelectScene,
  onUpdateVariantLabel,
  onCreateVariant,
  onLinkVariant,
  onUnlinkVariant,
  onOpenCompare,
}) => {
  const { tr } = useI18n();
  const [showLinkPicker, setShowLinkPicker] = useState(false);
  const [customLabel, setCustomLabel] = useState('');
  const [showCreateInput, setShowCreateInput] = useState(false);

  const hasGroup = siblings.length >= 2;
  const siblingIds = new Set(siblings.map((s) => s.id));
  const linkableCards = allCards.filter(
    (c) => c.id !== card.id && !siblingIds.has(c.id)
  );

  const chaptersFor = (sceneId: string): string => {
    const names = chapters
      .filter((ch) => ch.sceneIds.includes(sceneId))
      .map((ch) => ch.title);
    return names.join('、');
  };

  if (!hasGroup) {
    return (
      <div
        className="px-3.5 py-2.5 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs"
        style={{
          background: 'var(--bg-surface)',
          border: '1px dashed var(--border-strong)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <GitCompare className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
          <span className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
            {tr(
              '平行场景：同一事件想试写不同平行版本（如二次循环、他视角、记忆偏差）？若要推演整条剧情走向改写，建议点顶部「What-If 分叉」。',
              'Parallel scenes: write alternate parallel versions of this same scene (loop, alternate POV, memory shift). To fork the entire storyline, use "What-If" above.'
            )}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          {showCreateInput ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onCreateVariant(customLabel.trim() || undefined);
                setCustomLabel('');
                setShowCreateInput(false);
              }}
              className="flex items-center gap-1"
            >
              <input
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder={tr('差异标签（如：二次循环）', 'Label (e.g. 2nd loop)')}
                className="px-2 py-1 rounded-md text-[11px] outline-none w-36"
                style={inputStyle}
                autoFocus
              />
              <button
                type="submit"
                className="px-2 py-1 rounded-md text-[11px] font-medium text-white cursor-pointer"
                style={{ background: 'var(--accent-indigo)' }}
              >
                {tr('派生', 'Create')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCreateInput(false);
                  setCustomLabel('');
                }}
                className="px-1.5 py-1 rounded-md text-[11px] cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                {tr('取消', 'Cancel')}
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setShowCreateInput(true)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 cursor-pointer transition"
              style={{
                background: 'var(--accent-indigo-soft)',
                color: 'var(--accent-indigo)',
              }}
            >
              <CopyPlus className="w-3 h-3" />
              {tr('派生平行版', 'Fork parallel version')}
            </button>
          )}

          {linkableCards.length > 0 &&
            (showLinkPicker ? (
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) {
                    onLinkVariant(e.target.value);
                    setShowLinkPicker(false);
                  }
                }}
                onBlur={() => setShowLinkPicker(false)}
                className="px-2 py-1 rounded-lg text-[11px] outline-none cursor-pointer max-w-[180px]"
                style={inputStyle}
                autoFocus
              >
                <option value="">{tr('选择要关联的场景…', 'Pick a scene to link…')}</option>
                {linkableCards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            ) : (
              <button
                type="button"
                onClick={() => setShowLinkPicker(true)}
                className="px-2 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 cursor-pointer hover:bg-[var(--bg-hover)] transition"
                style={{ color: 'var(--text-muted)' }}
              >
                <Link2 className="w-3 h-3" />
                {tr('关联为平行版本', 'Link parallel version')}
              </button>
            ))}
        </div>
      </div>
    );
  }

  return (
    <div
      className="p-3.5 rounded-xl space-y-2.5"
      style={{
        background: 'var(--accent-indigo-soft)',
        border: '1px solid var(--accent-indigo)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <GitCompare className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
          <span
            className="text-xs font-semibold"
            style={{ color: 'var(--accent-indigo)' }}
          >
            {tr(
              `平行场景（共 ${siblings.length} 个平行版本）`,
              `Parallel scenes (${siblings.length} versions)`
            )}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={onOpenCompare}
            className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-white flex items-center gap-1 cursor-pointer shadow-xs"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <GitCompare className="w-3 h-3" />
            {tr('平行对比', 'Compare parallel versions')}
          </button>

          <button
            type="button"
            onClick={() => onCreateVariant()}
            className="px-2 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 cursor-pointer"
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-ink)',
              color: 'var(--text-ink)',
            }}
          >
            <CopyPlus className="w-3 h-3" />
            {tr('派生平行版', 'Fork parallel version')}
          </button>

          {linkableCards.length > 0 &&
            (showLinkPicker ? (
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) {
                    onLinkVariant(e.target.value);
                    setShowLinkPicker(false);
                  }
                }}
                onBlur={() => setShowLinkPicker(false)}
                className="px-2 py-1 rounded-lg text-[11px] outline-none cursor-pointer max-w-[160px]"
                style={inputStyle}
                autoFocus
              >
                <option value="">{tr('关联其他场景…', 'Link scene…')}</option>
                {linkableCards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            ) : (
              <button
                type="button"
                onClick={() => setShowLinkPicker(true)}
                className="px-2 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--text-muted)',
                }}
                title={tr('把另一个已有场景关联为平行版本', 'Link another existing scene as a parallel version')}
              >
                <Link2 className="w-3 h-3" />
                {tr('关联为平行版本', 'Link parallel')}
              </button>
            ))}

          <button
            type="button"
            onClick={onUnlinkVariant}
            className="p-1 rounded-lg hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
            title={tr('取消平行关联（不删除场景）', 'Unlink parallel version (keeps scene)')}
          >
            <Unlink className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Sibling Switcher Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {siblings.map((sib) => {
          const isCurrent = sib.id === card.id;
          const chapText = chaptersFor(sib.id);
          return (
            <button
              key={sib.id}
              type="button"
              onClick={() => {
                if (!isCurrent) onSelectScene(sib.id);
              }}
              className="px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1.5 cursor-pointer transition"
              style={{
                background: isCurrent ? 'var(--bg-surface)' : 'rgba(255,255,255,0.45)',
                color: isCurrent ? 'var(--accent-indigo)' : 'var(--text-ink)',
                border: isCurrent
                  ? '1.5px solid var(--accent-indigo)'
                  : '1px solid var(--border-ink)',
                fontWeight: isCurrent ? 600 : 450,
              }}
              title={
                chapText
                  ? tr(`所属章节：${chapText}`, `Chapters: ${chapText}`)
                  : tr('尚未编入章节', 'Not assigned to any chapter')
              }
            >
              <span>{sib.variantLabel || sib.title}</span>
              {sib.variantLabel && (
                <span className="opacity-60 truncate max-w-[120px]">· {sib.title}</span>
              )}
              {chapText && (
                <span
                  className="text-[10px] px-1 rounded"
                  style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                >
                  {chapText}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Inline Variant Label Editor */}
      <div className="flex items-center gap-2 text-xs">
        <span className="text-[11px] shrink-0" style={{ color: 'var(--text-muted)' }}>
          {tr('平行版本标注：', 'Parallel version label:')}
        </span>
        <input
          value={card.variantLabel ?? ''}
          onChange={(e) => onUpdateVariantLabel(e.target.value)}
          placeholder={tr(
            '例如：初次经历 / 二周目循环 / 沈砚视角 / 记忆失真版…',
            'e.g., First occurrence / 2nd loop / POV B / Distorted memory…'
          )}
          className="flex-1 px-2.5 py-1 rounded-lg text-xs outline-none"
          style={inputStyle}
        />
      </div>
    </div>
  );
};
