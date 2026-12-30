import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  CopyPlus,
  FilePenLine,
  GitFork,
  Link2,
  MoreHorizontal,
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
  allCards: PlotCard[];
  siblingIds: ReadonlySet<string>;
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
  onCreateVariant: (variantLabel?: string) => void;
  onLinkVariant: (otherSceneId: string) => void;
  onRequestDelete: () => void;
  onClose: () => void;
}

export const SceneHeaderBar: React.FC<SceneHeaderBarProps> = ({
  card,
  allCards,
  siblingIds,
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
  onCreateVariant,
  onLinkVariant,
  onRequestDelete,
  onClose,
}) => {
  const { tr } = useI18n();
  const hasObsidianHost = Boolean(getObsidianHost());
  const isOffscreen = isOffscreenPlotCard(card);
  const showWriteButton = !isOffscreen || Boolean(primaryChapter);

  const [moreOpen, setMoreOpen] = useState(false);
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMoreOpen(false);
    setLinkPickerOpen(false);
  }, [card.id]);

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
        setLinkPickerOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMoreOpen(false);
        setLinkPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [moreOpen]);

  const linkableCards = allCards.filter(
    (c) => c.id !== card.id && !siblingIds.has(c.id)
  );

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
          {unassigned ? tr('自由节点', 'Free node') : tr('情节工作台', 'Plot workbench')}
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
          placeholder={tr('情节标题…', 'Plot title...')}
          className="font-serif-editorial text-base font-bold bg-transparent outline-none flex-1 min-w-0 px-1.5 py-0.5 rounded-lg focus:bg-[var(--bg-input)]"
          style={{ color: 'var(--text-ink)' }}
        />
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        {/* Prev / Next plot navigation */}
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
                ? tr(`上一情节：${prevScene.title}`, `Previous plot: ${prevScene.title}`)
                : tr('已是第一个情节', 'Already at the first plot')
            }
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden md:inline max-w-[90px] truncate">
              {prevScene ? prevScene.title : tr('上一情节', 'Previous')}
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
                ? tr(`下一情节：${nextScene.title}`, `Next plot: ${nextScene.title}`)
                : tr('已是最后一个情节', 'Already at the last plot')
            }
          >
            <span className="hidden md:inline max-w-[90px] truncate">
              {nextScene ? nextScene.title : tr('下一情节', 'Next')}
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
                    '该情节尚未编入章节，请先在「章节」中编排后再写正文',
                    'This plot is not in a chapter yet. Arrange it in Chapters before writing prose.'
                  )
            }
          >
            <PenLine className="w-3.5 h-3.5" />
            {primaryChapter?.linkedNotePath
              ? tr('打开正文', 'Open prose')
              : tr('去写正文', 'Write prose')}
          </button>
        )}

        {/* Secondary CTA: Copy Clean Brief */}
        <button
          type="button"
          onClick={onCopyOutline}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition"
          style={{
            background: copied ? 'var(--accent-sage-soft)' : 'var(--accent-indigo-soft)',
            color: copied ? 'var(--accent-sage)' : 'var(--accent-indigo)',
          }}
          title={tr(
            '复制本情节细纲、关键桥段、出场人物状态与伏笔提醒',
            'Copy full plot brief, key beats, character states, and clues'
          )}
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? tr('已复制细纲', 'Brief copied') : tr('复制细纲', 'Copy brief')}
        </button>

        {/* Consolidated More Menu */}
        <div ref={moreRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setMoreOpen((v) => !v);
              setLinkPickerOpen(false);
            }}
            aria-expanded={moreOpen}
            aria-haspopup="menu"
            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
            style={
              moreOpen
                ? {
                    background: 'var(--bg-elevated)',
                    color: 'var(--text-ink)',
                    border: '1px solid var(--border-ink)',
                  }
                : { color: 'var(--text-muted)', border: '1px solid transparent' }
            }
            title={tr('更多操作', 'More actions')}
            aria-label={tr('更多操作', 'More actions')}
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {moreOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full mt-1.5 w-56 rounded-xl border p-1.5 z-50 space-y-0.5 text-xs"
              style={{
                background: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                boxShadow: 'var(--shadow-float)',
              }}
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  onCreateVariant();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg cursor-pointer hover:bg-[var(--bg-hover)] text-left"
                style={{ color: 'var(--text-ink)' }}
              >
                <CopyPlus className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
                <span>{tr('派生平行版（复用变体）', 'Fork parallel version')}</span>
              </button>

              {linkableCards.length > 0 && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setLinkPickerOpen((v) => !v)}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg cursor-pointer hover:bg-[var(--bg-hover)] text-left"
                    style={{ color: 'var(--text-ink)' }}
                  >
                    <Link2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                    <span>{tr('关联已有平行情节…', 'Link existing parallel plot…')}</span>
                  </button>
                  {linkPickerOpen && (
                    <div className="px-1.5 pb-1">
                      <select
                        value=""
                        onChange={(e) => {
                          if (e.target.value) {
                            onLinkVariant(e.target.value);
                            setMoreOpen(false);
                            setLinkPickerOpen(false);
                          }
                        }}
                        className="w-full px-2 py-1 rounded-lg text-xs outline-none cursor-pointer"
                        style={{
                          background: 'var(--bg-input)',
                          border: '1px solid var(--border-input)',
                          color: 'var(--text-ink)',
                        }}
                        autoFocus
                      >
                        <option value="">{tr('选择要关联的情节…', 'Pick a plot to link…')}</option>
                        {linkableCards.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </>
              )}

              <div className="my-1 border-t" style={{ borderColor: 'var(--border-ink)' }} />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  onQuickCapture();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg cursor-pointer hover:bg-[var(--bg-hover)] text-left"
                style={{ color: 'var(--text-ink)' }}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-amber)' }} />
                <span>{tr('抽存到灵感素材库', 'Save to inspiration library')}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  onForkWhatIf();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg cursor-pointer hover:bg-[var(--bg-hover)] text-left"
                style={{ color: 'var(--text-ink)' }}
              >
                <GitFork className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-vermilion)' }} />
                <span>{tr('从此处分叉全书剧情线', 'Fork book branch from here')}</span>
              </button>

              {hasObsidianHost && card.linkedNotePath && onOpenLegacyObsidianNote && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    onOpenLegacyObsidianNote();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg cursor-pointer hover:bg-[var(--bg-hover)] text-left"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <FilePenLine className="w-3.5 h-3.5 shrink-0" />
                  <span>{tr('打开历史关联笔记', 'Open legacy linked note')}</span>
                </button>
              )}

              <div className="my-1 border-t" style={{ borderColor: 'var(--border-ink)' }} />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  onRequestDelete();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg cursor-pointer hover:bg-[var(--accent-vermilion-soft)] text-left"
                style={{ color: 'var(--accent-vermilion)' }}
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>{tr('删除此情节', 'Delete plot')}</span>
              </button>
            </div>
          )}
        </div>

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
