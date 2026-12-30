import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  FilePenLine,
  GitFork,
  PenLine,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { getObsidianHost } from '../../lib/hostBridge';
import { isOffscreenPlotCard, OFFSCREEN_NODE_STYLE } from '../../lib/storyConstants';
import { useI18n } from '../../store/SettingsContext';
import type { Chapter, PlotCard } from '../../types/novel';

export interface SceneHeaderBarProps {
  card: PlotCard;
  unassigned: boolean;
  primaryChapter: Chapter | null;
  prevScene: PlotCard | null;
  nextScene: PlotCard | null;
  copied: boolean;
  onChangeTitle: (title: string) => void;
  onSelectScene: (sceneId: string) => void;
  onOpenInWriter: () => void;
  onOpenLegacyObsidianNote?: () => void;
  onCopyOutline: () => void;
  onQuickCapture: () => void;
  onForkWhatIf: () => void;
  onRequestDelete: () => void;
  onClose: () => void;
}

export const SceneHeaderBar: React.FC<SceneHeaderBarProps> = ({
  card,
  unassigned,
  primaryChapter,
  prevScene,
  nextScene,
  copied,
  onChangeTitle,
  onSelectScene,
  onOpenInWriter,
  onOpenLegacyObsidianNote,
  onCopyOutline,
  onQuickCapture,
  onForkWhatIf,
  onRequestDelete,
  onClose,
}) => {
  const { tr } = useI18n();
  const hasObsidianHost = Boolean(getObsidianHost());
  const isOffscreen = isOffscreenPlotCard(card);
  const showWriteButton = !isOffscreen || Boolean(primaryChapter);

  return (
    <div
      className="px-5 py-3 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
      style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
    >
      <div className="flex items-center gap-2.5 flex-1 min-w-[240px]">
        <span
          className="text-[11px] font-semibold px-2 py-0.5 rounded-md shrink-0 whitespace-nowrap"
          style={{
            background: unassigned ? 'var(--bg-subtle)' : 'var(--accent-indigo-soft)',
            color: unassigned ? 'var(--text-muted)' : 'var(--accent-indigo)',
          }}
        >
          {unassigned ? tr('自由节点', 'Free node') : tr('场景工作台', 'Scene workbench')}
        </span>
        {isOffscreen && (
          <span
            className="text-[11px] font-semibold px-2 py-0.5 rounded-md shrink-0 whitespace-nowrap"
            style={{
              background: OFFSCREEN_NODE_STYLE.softBg,
              color: OFFSCREEN_NODE_STYLE.color,
            }}
            title={tr(
              '幕后发生、不直接写进正文，仍参与时间线、因果连线、伏笔与人物状态追踪',
              'Happens offscreen; still tracked on timeline, edges, clues, and states'
            )}
          >
            {tr('幕后暗线', 'Offscreen')}
          </span>
        )}
        <input
          value={card.title}
          onChange={(e) => onChangeTitle(e.target.value)}
          placeholder={tr('场景标题…', 'Scene title...')}
          className="font-serif-editorial text-base font-bold bg-transparent outline-none flex-1 min-w-0 px-1.5 py-0.5 rounded-lg focus:bg-[var(--bg-input)]"
          style={{ color: 'var(--text-ink)' }}
        />
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        {/* Prev / Next scene navigation */}
        <div
          className="flex items-center rounded-lg p-0.5"
          style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
        >
          <button
            type="button"
            disabled={!prevScene}
            onClick={() => {
              if (prevScene) onSelectScene(prevScene.id);
            }}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-xs cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed hover:bg-[var(--bg-elevated)]"
            title={
              prevScene
                ? tr(`上一场：${prevScene.title}`, `Previous scene: ${prevScene.title}`)
                : tr('已是第一场', 'Already at the first scene')
            }
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden md:inline max-w-[90px] truncate">
              {prevScene ? prevScene.title : tr('上一场', 'Previous')}
            </span>
          </button>
          <button
            type="button"
            disabled={!nextScene}
            onClick={() => {
              if (nextScene) onSelectScene(nextScene.id);
            }}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-xs cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed hover:bg-[var(--bg-elevated)]"
            title={
              nextScene
                ? tr(`下一场：${nextScene.title}`, `Next scene: ${nextScene.title}`)
                : tr('已是最后一场', 'Already at the last scene')
            }
          >
            <span className="hidden md:inline max-w-[90px] truncate">
              {nextScene ? nextScene.title : tr('下一场', 'Next')}
            </span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Primary CTA: Open chapter in built-in Manuscript studio (hidden for unchaptered offscreen nodes) */}
        {showWriteButton && (
          <button
            type="button"
            onClick={onOpenInWriter}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer shadow-sm transition hover:opacity-90"
            style={{ background: 'var(--accent-indigo)' }}
            title={
              primaryChapter
                ? tr(
                    `在插件内置写作工作台打开所属章节「${primaryChapter.title}」写正文`,
                    `Open chapter "${primaryChapter.title}" in the built-in Manuscript studio`
                  )
                : tr(
                    '该场景尚未编入章节，请先在「章节」中编排后再写正文',
                    'This scene is not in a chapter yet. Arrange it in Chapters before writing prose.'
                  )
            }
          >
            <PenLine className="w-3.5 h-3.5" />
            {primaryChapter?.linkedNotePath
              ? tr('打开正文', 'Open prose')
              : tr('去写正文', 'Write prose')}
          </button>
        )}

        {/* Secondary CTA: Copy Clean Scene Brief for Writing App */}
        <button
          type="button"
          onClick={onCopyOutline}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition"
          style={{
            background: copied ? 'var(--accent-sage-soft)' : 'var(--accent-indigo-soft)',
            color: copied ? 'var(--accent-sage)' : 'var(--accent-indigo)',
          }}
          title={tr(
            '复制整场细纲、关键桥段、出场人物当前状态与伏笔提醒，方便粘贴到外部写作软件对照码字',
            'Copy full scene brief, key beats, character states, and foreshadowing reminders for drafting'
          )}
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? tr('已复制细纲', 'Brief copied') : tr('复制细纲', 'Copy brief')}
        </button>

        {hasObsidianHost && card.linkedNotePath && onOpenLegacyObsidianNote && (
          <button
            type="button"
            onClick={onOpenLegacyObsidianNote}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
            style={{ color: 'var(--text-faint)' }}
            title={tr(
              `打开历史关联的 Obsidian 场景笔记：${card.linkedNotePath}`,
              `Open legacy linked Obsidian scene note: ${card.linkedNotePath}`
            )}
          >
            <FilePenLine className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onQuickCapture}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
          style={{ color: 'var(--accent-amber)' }}
          title={tr(
            '将本场素材抽存一条到跨项目灵感库',
            'Save an excerpt from this scene to the global inspiration library'
          )}
        >
          <Sparkles className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onForkWhatIf}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
          style={{ color: 'var(--accent-vermilion)' }}
          title={tr(
            '从这个场景分叉平行剧情线（Git Branch）',
            'Fork a parallel plotline from this scene (Git branch)'
          )}
        >
          <GitFork className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onRequestDelete}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
          style={{ color: 'var(--text-faint)' }}
          title={tr('删除此场景', 'Delete scene')}
        >
          <Trash2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
          title={tr('关闭工作台 (Esc)', 'Close workbench (Esc)')}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
