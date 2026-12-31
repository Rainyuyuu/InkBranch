import React from 'react';
import { Activity, Crosshair, Link2, Sparkles, Trash2 } from 'lucide-react';
import type { NodeSize } from '../../lib/characterGraphLayout';
import { useI18n } from '../../store/SettingsContext';
import type { Character, NovelData, Point2D } from '../../types/novel';
import { useConfirm } from '../ConfirmDialog';
import { useContextMenu } from '../ContextMenu';
import { CharacterHoverPreviewTrigger } from './CharacterHoverPreviewCard';

const PORT_DOT_CLS =
  'absolute w-3 h-3 rounded-full border-2 border-white transition-transform cursor-crosshair z-20 hover:scale-125';

export interface CharacterGraphNodeCardProps {
  character: Character;
  data: NovelData;
  currentBranch: string;
  avatarUrl?: string;
  nodePos: Point2D;
  nodeSize: NodeSize;
  appearanceCount: number;
  isSelected: boolean;
  isFocusCenter: boolean;
  notYetAppeared: boolean;
  factionShiftedNow: boolean;
  isDimmed: boolean;
  isConnectSrc: boolean;
  isConnectHover: boolean;
  previewDisabled: boolean;
  registerNodeEl: (id: string, el: HTMLDivElement | null) => void;
  onInspectCharacter: (charId: string) => void;
  onOpenStateEvolution: (character: Character) => void;
  onOpenRelationModal: (sourceId: string, targetId?: string) => void;
  onDeleteCharacter: (charId: string) => void;
  onToggleFocusCharacter: (charId: string) => void;
  onStartNodeDrag: (e: React.PointerEvent, ch: Character) => void;
  onStartPortDrag: (e: React.PointerEvent, ch: Character, portX: number, portY: number) => void;
  onNodeMouseEnter: (charId: string) => void;
  onNodeMouseLeave: (charId: string) => void;
}

export const CharacterGraphNodeCard: React.FC<CharacterGraphNodeCardProps> = React.memo(
  ({
    character: ch,
    data,
    currentBranch,
    avatarUrl,
    nodePos,
    nodeSize,
    appearanceCount,
    isSelected,
    isFocusCenter,
    notYetAppeared,
    factionShiftedNow,
    isDimmed,
    isConnectSrc,
    isConnectHover,
    previewDisabled,
    registerNodeEl,
    onInspectCharacter,
    onOpenStateEvolution,
    onOpenRelationModal,
    onDeleteCharacter,
    onToggleFocusCharacter,
    onStartNodeDrag,
    onStartPortDrag,
    onNodeMouseEnter,
    onNodeMouseLeave,
  }) => {
    const { tr } = useI18n();
    const confirm = useConfirm();
    const { openContextMenu } = useContextMenu();
    const portTitle = tr('按住拖到另一角色建立关系', 'Drag to another character to link');

    return (
      <CharacterHoverPreviewTrigger
        character={ch}
        data={data}
        currentBranch={currentBranch}
        avatarUrl={avatarUrl}
        disabled={previewDisabled}
        onOpenEdit={() => onInspectCharacter(ch.id)}
        onOpenStateEvolution={() => onOpenStateEvolution(ch)}
        className="absolute z-10"
        style={{ left: nodePos.x, top: nodePos.y }}
      >
        <div
          ref={(el) => registerNodeEl(ch.id, el)}
          onMouseEnter={() => onNodeMouseEnter(ch.id)}
          onMouseLeave={() => onNodeMouseLeave(ch.id)}
          onPointerDown={(e) => onStartNodeDrag(e, ch)}
          onClick={(e) => {
            e.stopPropagation();
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onInspectCharacter(ch.id);
          }}
          onContextMenu={(e) =>
            openContextMenu(
              e,
              [
                {
                  label: tr('打开角色档案', 'Open character profile'),
                  icon: (
                    <Activity className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
                  ),
                  onClick: () => onInspectCharacter(ch.id),
                },
                {
                  label: isFocusCenter
                    ? tr('取消聚焦此人', 'Clear character focus')
                    : tr('聚焦此人关系网', 'Focus neighborhood'),
                  icon: <Crosshair className="w-3.5 h-3.5" />,
                  onClick: () => onToggleFocusCharacter(ch.id),
                },
                {
                  label: tr('查看状态演变时间线', 'View state evolution timeline'),
                  icon: <Sparkles className="w-3.5 h-3.5" />,
                  onClick: () => onOpenStateEvolution(ch),
                },
                {
                  label: tr('从此角色新建关系连线', 'New relation from this character'),
                  icon: <Link2 className="w-3.5 h-3.5" />,
                  onClick: () => onOpenRelationModal(ch.id),
                },
                { type: 'divider' },
                {
                  label: tr('删除角色', 'Delete character'),
                  danger: true,
                  icon: <Trash2 className="w-3.5 h-3.5" />,
                  onClick: () => {
                    void confirm({
                      title: tr('删除角色', 'Delete character'),
                      message: tr(
                        `确定删除角色「${ch.name}」吗？`,
                        `Are you sure you want to delete "${ch.name}"?`
                      ),
                      confirmText: tr('删除', 'Delete'),
                      danger: true,
                    }).then((ok) => {
                      if (ok) onDeleteCharacter(ch.id);
                    });
                  },
                },
              ],
              tr(`角色：${ch.name}`, `Character: ${ch.name}`)
            )
          }
          className="relative w-[156px] rounded-xl p-3 cursor-move transition-[opacity,box-shadow] duration-200 group"
          style={{
            opacity: isDimmed ? (notYetAppeared ? 0.38 : 0.22) : 1,
            background: 'var(--bg-elevated)',
            border: isConnectHover
              ? '2.5px solid var(--accent-indigo)'
              : isConnectSrc
                ? '2px solid var(--accent-vermilion)'
                : factionShiftedNow
                  ? '2px solid var(--accent-amber)'
                  : isFocusCenter || isSelected
                    ? `2px solid ${ch.color}`
                    : '1px solid var(--border-ink)',
            boxShadow: isConnectHover
              ? '0 0 0 5px var(--accent-indigo-soft)'
              : factionShiftedNow
                ? '0 0 0 4px var(--accent-amber-soft), var(--shadow-float)'
                : isFocusCenter
                  ? `0 0 0 4px ${ch.color}28, var(--shadow-float)`
                  : isSelected
                    ? 'var(--shadow-float)'
                    : 'var(--shadow-card)',
          }}
        >
          {/* Right & Left quick-connect port dots */}
          <div
            data-char-port="1"
            onPointerDown={(e) =>
              onStartPortDrag(e, ch, nodePos.x + nodeSize.width, nodePos.y + nodeSize.height / 2)
            }
            className={`${PORT_DOT_CLS} -right-1.5 top-1/2 -translate-y-1/2 opacity-45 group-hover:opacity-100`}
            style={{ background: ch.color }}
            title={portTitle}
          />
          <div
            data-char-port="1"
            onPointerDown={(e) =>
              onStartPortDrag(e, ch, nodePos.x, nodePos.y + nodeSize.height / 2)
            }
            className={`${PORT_DOT_CLS} -left-1.5 top-1/2 -translate-y-1/2 opacity-45 group-hover:opacity-100`}
            style={{ background: ch.color }}
            title={portTitle}
          />

          <div className="flex items-center gap-2.5">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={ch.name}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover shrink-0 border"
                style={{ borderColor: ch.color }}
              />
            ) : (
              <div
                className="w-9 h-9 rounded-full flex items-center justify-center text-white font-serif-editorial font-bold text-sm shrink-0"
                style={{ background: ch.color }}
              >
                {ch.name.slice(0, 1)}
              </div>
            )}
            <div className="min-w-0">
              <div className="font-serif-editorial font-semibold text-sm truncate">
                {ch.name}
              </div>
              <div className="text-[10.5px] truncate" style={{ color: 'var(--text-muted)' }}>
                {ch.alias || ch.role || tr('角色', 'Character')}
              </div>
            </div>
          </div>

          <div
            className="mt-2 pt-2 border-t flex items-center justify-between text-[10.5px]"
            style={{ borderColor: 'var(--border-ink)', color: 'var(--text-muted)' }}
          >
            {ch.role ? (
              <span
                className="px-1.5 py-0.5 rounded text-[10px] truncate max-w-[78px]"
                style={{ background: 'var(--bg-subtle)', color: 'var(--text-ink)' }}
              >
                {ch.role}
              </span>
            ) : (
              <span />
            )}
            <span>
              {tr(
                `出场 ${appearanceCount} 次`,
                `${appearanceCount} scene${appearanceCount === 1 ? '' : 's'}`
              )}
            </span>
          </div>
        </div>
      </CharacterHoverPreviewTrigger>
    );
  }
);
