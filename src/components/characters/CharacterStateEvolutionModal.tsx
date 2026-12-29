import React, { useEffect, useMemo } from 'react';
import { Activity, ArrowRight, X } from 'lucide-react';
import { getCharacterStateTimeline } from '../../lib/storyAnalytics';
import { useI18n } from '../../store/SettingsContext';
import type { Character, NovelData } from '../../types/novel';

export interface CharacterStateEvolutionModalProps {
  character: Character | null;
  data: NovelData;
  resolveAssetUrl: (path?: string) => string;
  onClose: () => void;
  onInspectScene: (sceneId: string) => void;
  onInspectCharacter: (characterId: string) => void;
}

export const CharacterStateEvolutionModal: React.FC<CharacterStateEvolutionModalProps> = ({
  character,
  data,
  resolveAssetUrl,
  onClose,
  onInspectScene,
  onInspectCharacter,
}) => {
  const { tr } = useI18n();

  useEffect(() => {
    if (!character) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [character, onClose]);

  const timeline = useMemo(
    () => (character ? getCharacterStateTimeline(character.id, data) : []),
    [character, data]
  );

  if (!character) return null;

  const avatarUrl = resolveAssetUrl(character.avatar);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="paper-elevated rounded-xl w-full max-w-lg max-h-[82vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-ink)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={character.name}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-full object-cover shrink-0 border-2"
                style={{ borderColor: character.color }}
              />
            ) : (
              <div
                className="w-10 h-10 rounded-full flex items-center justify-center text-white font-serif-editorial text-base font-bold shrink-0"
                style={{ background: character.color }}
              >
                {character.name.slice(0, 1)}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-serif-editorial text-base font-semibold truncate">
                  {tr(`${character.name} · 状态演变`, `${character.name} · State evolution`)}
                </h3>
              </div>
              <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                {tr(
                  `按故事时间线记录共 ${timeline.length} 条状态变化`,
                  `${timeline.length} state change${timeline.length === 1 ? '' : 's'} in story order`
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
            title={tr('关闭', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {timeline.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <Activity
                className="w-7 h-7 mx-auto opacity-40"
                style={{ color: 'var(--text-muted)' }}
              />
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {tr(
                  '尚未在任何场景中记录该角色的状态变化',
                  'No state changes recorded for this character in any scene yet.'
                )}
              </p>
              <p className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                {tr(
                  '可在场景右侧检查器中添加「人物状态变化」（如伤势、立场、秘密、道具）',
                  'Add character state changes inside any scene inspector (e.g. injury, allegiance, secrets, items).'
                )}
              </p>
            </div>
          ) : (
            <div className="relative pl-5 space-y-3">
              <div
                className="absolute left-1.5 top-2 bottom-2 w-0.5 rounded-full"
                style={{ background: 'var(--border-ink)' }}
              />
              {timeline.map((item) => (
                <div
                  key={`${item.scene.id}-${item.change.id}`}
                  onClick={() => {
                    onInspectScene(item.scene.id);
                    onClose();
                  }}
                  className="relative p-3 rounded-lg cursor-pointer transition hover:border-[var(--accent-indigo)]"
                  style={{
                    background: 'var(--bg-canvas)',
                    border: '1px solid var(--border-ink)',
                  }}
                >
                  <span
                    className="absolute -left-[18px] top-4 w-2.5 h-2.5 rounded-full border-2"
                    style={{
                      background: character.color,
                      borderColor: 'var(--bg-elevated)',
                    }}
                  />
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                      {item.actName || tr('未分卷', 'Unassigned')} · {item.scene.title}
                      {item.scene.timeLabel ? ` (${item.scene.timeLabel})` : ''}
                    </span>
                    <span
                      className="px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0"
                      style={{
                        background: 'var(--accent-indigo-soft)',
                        color: 'var(--accent-indigo)',
                      }}
                    >
                      {item.change.category || tr('状态', 'State')}
                    </span>
                  </div>
                  <p className="text-xs mt-1.5 leading-relaxed" style={{ color: 'var(--text-ink)' }}>
                    {item.change.detail}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="px-5 py-3 border-t flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
        >
          <button
            type="button"
            onClick={() => {
              onInspectCharacter(character.id);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer hover:underline"
            style={{ color: 'var(--accent-indigo)' }}
          >
            {tr('打开完整角色档案', 'Open full character profile')}
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg text-xs cursor-pointer"
            style={{ background: 'var(--bg-subtle)' }}
          >
            {tr('关闭', 'Close')}
          </button>
        </div>
      </div>
    </div>
  );
};
