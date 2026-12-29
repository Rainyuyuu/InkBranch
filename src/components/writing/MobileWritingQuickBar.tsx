import React, { useMemo } from 'react';
import { useI18n } from '../../store/SettingsContext';
import type { Character } from '../../types/novel';

export interface MobileWritingQuickBarProps {
  priorityCharacters: Character[]; // 本章出场 + 正文提及的角色（建议最多展示 10 个）
  onInsertPair: (before: string, after?: string) => void;
  onInsertName: (name: string) => void;
}

interface PunctuationAction {
  id: string;
  label: string;
  before: string;
  after?: string;
  zhAria: string;
  enAria: string;
}

const MAX_VISIBLE_CHARACTERS = 10;

const PUNCTUATION_ACTIONS: readonly PunctuationAction[] = [
  {
    id: 'double-quote',
    label: '“”',
    before: '“',
    after: '”',
    zhAria: '插入双引号并将光标置于中间',
    enAria: 'Insert double quotes with cursor inside',
  },
  {
    id: 'corner-bracket',
    label: '「」',
    before: '「',
    after: '」',
    zhAria: '插入直角引号并将光标置于中间',
    enAria: 'Insert corner brackets with cursor inside',
  },
  {
    id: 'ellipsis',
    label: '……',
    before: '……',
    zhAria: '插入中文省略号',
    enAria: 'Insert ellipsis',
  },
  {
    id: 'em-dash',
    label: '——',
    before: '——',
    zhAria: '插入破折号',
    enAria: 'Insert em dash',
  },
  {
    id: 'comma',
    label: '，',
    before: '，',
    zhAria: '插入中文逗号',
    enAria: 'Insert Chinese comma',
  },
  {
    id: 'period',
    label: '。',
    before: '。',
    zhAria: '插入中文句号',
    enAria: 'Insert Chinese period',
  },
  {
    id: 'exclamation',
    label: '！',
    before: '！',
    zhAria: '插入感叹号',
    enAria: 'Insert exclamation mark',
  },
  {
    id: 'question',
    label: '？',
    before: '？',
    zhAria: '插入问号',
    enAria: 'Insert question mark',
  },
];

const preventFocusLoss = (e: React.MouseEvent<HTMLButtonElement>) => {
  e.preventDefault();
};

const MobileWritingQuickBarBase: React.FC<MobileWritingQuickBarProps> = ({
  priorityCharacters,
  onInsertPair,
  onInsertName,
}) => {
  const { tr } = useI18n();

  const visibleCharacters = useMemo(() => {
    const result: Character[] = [];
    const seen = new Set<string>();
    for (const ch of priorityCharacters) {
      const name = ch.name.trim();
      if (!name || seen.has(ch.id)) continue;
      seen.add(ch.id);
      result.push(ch);
      if (result.length >= MAX_VISIBLE_CHARACTERS) break;
    }
    return result;
  }, [priorityCharacters]);

  const hasCharacters = visibleCharacters.length > 0;

  return (
    <div
      role="toolbar"
      aria-label={tr('快捷标点与出场人物输入条', 'Quick punctuation and characters bar')}
      className="w-full shrink-0 border-t px-2.5 pt-1.5 flex items-center gap-2 select-none"
      style={{
        background: 'var(--bg-elevated)',
        borderColor: 'var(--border-ink)',
        paddingBottom: 'max(6px, env(safe-area-inset-bottom, 0px))',
      }}
    >
      {/* 左侧高频中文标点按钮组 */}
      <div
        className={
          hasCharacters
            ? 'flex items-center gap-1 overflow-x-auto no-scrollbar max-w-[58%] sm:max-w-none shrink-0 py-0.5'
            : 'flex items-center gap-1 overflow-x-auto no-scrollbar flex-1 min-w-0 py-0.5'
        }
      >
        {PUNCTUATION_ACTIONS.map((item) => {
          const ariaLabel = tr(item.zhAria, item.enAria);
          return (
            <button
              key={item.id}
              type="button"
              aria-label={ariaLabel}
              title={ariaLabel}
              onMouseDown={preventFocusLoss}
              onClick={() => onInsertPair(item.before, item.after)}
              className="h-8 min-w-[34px] px-2 rounded-lg text-sm font-medium inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors active:scale-95 bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[var(--text-ink)] border border-[var(--border-ink)] hover:border-[var(--border-strong)]"
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* 右侧本章出场人物一键上屏胶囊 */}
      {hasCharacters && (
        <>
          <div
            aria-hidden="true"
            className="h-5 w-px shrink-0"
            style={{ background: 'var(--border-strong)' }}
          />
          <div
            className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
            aria-label={tr('本章出场人物快捷插入', 'Chapter character quick insert')}
          >
            {visibleCharacters.map((ch) => {
              const name = ch.name.trim();
              const titleText = tr(`插入角色名「${name}」`, `Insert "${name}"`);
              return (
                <button
                  key={ch.id}
                  type="button"
                  title={titleText}
                  aria-label={titleText}
                  onMouseDown={preventFocusLoss}
                  onClick={() => onInsertName(name)}
                  className="h-8 px-2.5 rounded-full text-[13px] font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors active:scale-95 bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-ink)] border border-[var(--border-ink)] hover:border-[var(--border-strong)]"
                >
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: ch.color || 'var(--accent-indigo)' }}
                  />
                  <span className="max-w-[96px] truncate">{name}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};

MobileWritingQuickBarBase.displayName = 'MobileWritingQuickBar';

export const MobileWritingQuickBar = React.memo(MobileWritingQuickBarBase);
