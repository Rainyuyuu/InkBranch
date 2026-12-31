import React from 'react';
import { Activity, BookOpen, Users } from 'lucide-react';
import type { Chapter, NovelData } from '../../types/novel';
import type { StateCaptureDraft } from './writingViewShared';

export interface WritingStateCaptureModalProps {
  draft: StateCaptureDraft | null;
  activeChapter: Chapter;
  data: NovelData;
  priorityWorldIds: Set<string>;
  priorityCharacterIds: Set<string>;
  locale: string;
  tr: (zh: string, en: string) => string;
  onChangeDraft: React.Dispatch<React.SetStateAction<StateCaptureDraft | null>>;
  onClose: () => void;
  onCommit: (createSceneIfMissing?: boolean) => void;
}

export const WritingStateCaptureModal: React.FC<WritingStateCaptureModalProps> = ({
  draft,
  activeChapter,
  data,
  priorityWorldIds,
  priorityCharacterIds,
  locale,
  tr,
  onChangeDraft,
  onClose,
  onCommit,
}) => {
  if (!draft) return null;

  const chapterScenes = activeChapter.sceneIds
    .map((sid) => data.plotCards.find((p) => p.id === sid))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));
  const quickCats =
    draft.targetKind === 'world'
      ? locale === 'en'
        ? ['Status', 'Owner', 'Ability', 'Faction', 'Rule', 'Damaged']
        : ['状态', '归属', '能力', '势力格局', '规则揭露', '损毁']
      : locale === 'en'
        ? ['Realm', 'Item', 'Injury', 'Bond', 'Secret']
        : ['境界', '持有物', '伤势', '关系', '秘密'];

  const orderedWorlds = [
    ...data.worldEntries.filter((w) => priorityWorldIds.has(w.id)),
    ...data.worldEntries.filter((w) => !priorityWorldIds.has(w.id)),
  ];
  const orderedChars = [
    ...data.characters.filter((c) => priorityCharacterIds.has(c.id)),
    ...data.characters.filter((c) => !priorityCharacterIds.has(c.id)),
  ];

  const hasScene = Boolean(draft.sceneId);
  const canSubmit = Boolean(draft.detail.trim()) && Boolean(draft.entityId);

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/30 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tr('快速记入状态变动', 'Quick log state change')}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }
        }}
        className="paper-elevated w-full max-w-md rounded-2xl border overflow-hidden"
        style={{ borderColor: 'var(--border-strong)' }}
      >
        <div
          className="px-4 py-2.5 border-b flex items-center justify-between gap-2"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <Activity className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
            <span>{tr('1 秒记状态变动', 'Quick state change')}</span>
          </div>
          <div
            className="inline-flex rounded-lg p-0.5 text-[11px]"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
          >
            <button
              type="button"
              onClick={() => {
                const nextEntity = orderedWorlds[0]?.id ?? '';
                onChangeDraft((prev) =>
                  prev ? { ...prev, targetKind: 'world', entityId: nextEntity } : null
                );
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium cursor-pointer transition"
              style={
                draft.targetKind === 'world'
                  ? {
                      background: 'var(--bg-elevated)',
                      color: 'var(--accent-amber)',
                      boxShadow: 'var(--shadow-card)',
                    }
                  : { color: 'var(--text-muted)' }
              }
            >
              <BookOpen className="w-3 h-3" />
              {tr('设定词条', 'Lore')}
            </button>
            <button
              type="button"
              onClick={() => {
                const nextEntity = orderedChars[0]?.id ?? '';
                onChangeDraft((prev) =>
                  prev ? { ...prev, targetKind: 'character', entityId: nextEntity } : null
                );
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium cursor-pointer transition"
              style={
                draft.targetKind === 'character'
                  ? {
                      background: 'var(--bg-elevated)',
                      color: 'var(--accent-indigo)',
                      boxShadow: 'var(--shadow-card)',
                    }
                  : { color: 'var(--text-muted)' }
              }
            >
              <Users className="w-3 h-3" />
              {tr('人物', 'Cast')}
            </button>
          </div>
        </div>

        <div className="p-4 space-y-2.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <select
              value={draft.entityId}
              onChange={(e) =>
                onChangeDraft((prev) => (prev ? { ...prev, entityId: e.target.value } : null))
              }
              className="sm:col-span-7 px-2.5 py-1.5 rounded-lg outline-none"
              style={{
                background: 'var(--bg-input)',
                border: '1px solid var(--border-input)',
                color: 'var(--text-ink)',
              }}
            >
              {draft.targetKind === 'world' ? (
                orderedWorlds.length === 0 ? (
                  <option value="">{tr('暂无设定词条', 'No lore entries')}</option>
                ) : (
                  orderedWorlds.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.category ? `${w.title}（${w.category}）` : w.title}
                    </option>
                  ))
                )
              ) : orderedChars.length === 0 ? (
                <option value="">{tr('暂无人物', 'No characters')}</option>
              ) : (
                orderedChars.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))
              )}
            </select>
            <input
              value={draft.category}
              onChange={(e) =>
                onChangeDraft((prev) => (prev ? { ...prev, category: e.target.value } : null))
              }
              placeholder={tr('类别（如 状态）', 'Category')}
              className="sm:col-span-5 px-2.5 py-1.5 rounded-lg outline-none"
              style={{
                background: 'var(--bg-input)',
                border: '1px solid var(--border-input)',
                color: 'var(--text-ink)',
              }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {quickCats.map((cat) => {
              const active = draft.category === cat;
              const isWorld = draft.targetKind === 'world';
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() =>
                    onChangeDraft((prev) => (prev ? { ...prev, category: cat } : null))
                  }
                  className="px-2 py-0.5 rounded-md text-[10.5px] cursor-pointer transition"
                  style={
                    active
                      ? {
                          background: isWorld
                            ? 'var(--accent-amber-soft)'
                            : 'var(--accent-indigo-soft)',
                          color: isWorld ? 'var(--accent-amber)' : 'var(--accent-indigo)',
                          fontWeight: 600,
                        }
                      : {
                          background: 'var(--bg-subtle)',
                          color: 'var(--text-muted)',
                        }
                  }
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <input
            autoFocus
            value={draft.detail}
            onChange={(e) =>
              onChangeDraft((prev) => (prev ? { ...prev, detail: e.target.value } : null))
            }
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter' && canSubmit) {
                e.preventDefault();
                onCommit(!hasScene);
              }
            }}
            placeholder={tr('简述这一刻发生了什么变化…', 'Describe what changed…')}
            className="w-full px-3 py-2 rounded-lg outline-none"
            style={{
              background: 'var(--bg-input)',
              border: '1px solid var(--border-input)',
              color: 'var(--text-ink)',
            }}
          />

          {chapterScenes.length > 1 && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] shrink-0" style={{ color: 'var(--text-muted)' }}>
                {tr('挂入情节：', 'Plot:')}
              </span>
              <select
                value={draft.sceneId}
                onChange={(e) =>
                  onChangeDraft((prev) => (prev ? { ...prev, sceneId: e.target.value } : null))
                }
                className="flex-1 min-w-0 px-2 py-1 rounded-lg text-[11px] outline-none"
                style={{
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-input)',
                  color: 'var(--text-ink)',
                }}
              >
                {chapterScenes.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!hasScene && (
            <p className="text-[11px]" style={{ color: 'var(--accent-amber)' }}>
              {tr(
                '本章暂无挂入情节，确认后将自动为本章新建情节并记录此变动。',
                'This chapter has no plot yet — confirming will create one and attach this change.'
              )}
            </p>
          )}
        </div>

        <div
          className="px-4 py-2.5 border-t flex items-center justify-end gap-2"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg text-xs cursor-pointer hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
          >
            {tr('取消', 'Cancel')}
          </button>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => onCommit(!hasScene)}
            className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer disabled:opacity-40 transition hover:opacity-90"
            style={{
              background:
                draft.targetKind === 'world' ? 'var(--accent-amber)' : 'var(--accent-indigo)',
            }}
          >
            {hasScene
              ? tr('记入变动', 'Save change')
              : tr('新建情节并记入', 'Create plot & save')}
          </button>
        </div>
      </div>
    </div>
  );
};
