import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Sparkles, User } from 'lucide-react';
import { getCharacterStateTimeline } from '../lib/storyAnalytics';
import { useNovelCore } from '../store/NovelContext';
import { useWorkbenchUIActions } from '../store/WorkbenchUIContext';
import { useI18n } from '../store/SettingsContext';
import type { Character, WorldEntry } from '../types/novel';
import { AutoResizeTextarea } from './AutoResizeTextarea';

interface MentionCandidate {
  kind: 'character' | 'world';
  id: string;
  label: string;
  sub: string;
  color?: string;
}

interface CompiledMentionIndex {
  regex: RegExp;
  byLabel: Map<string, MentionCandidate>;
  byLabelLower: Map<string, MentionCandidate>;
  charMap: Map<string, Character>;
  worldMap: Map<string, WorldEntry>;
  candidates: MentionCandidate[];
}

const ALIAS_SPLIT_RE = /[,，、/／]+/;
const EXPLICIT_BRACKET_RE = /\[\[([^\]]+)\]\]/g;

const compiledMentionCache = new WeakMap<
  Character[],
  WeakMap<WorldEntry[], CompiledMentionIndex>
>();

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getCompiledMentionIndex(
  characters: Character[],
  worldEntries: WorldEntry[]
): CompiledMentionIndex {
  let byWorld = compiledMentionCache.get(characters);
  if (byWorld) {
    const cached = byWorld.get(worldEntries);
    if (cached) return cached;
  } else {
    byWorld = new WeakMap<WorldEntry[], CompiledMentionIndex>();
    compiledMentionCache.set(characters, byWorld);
  }

  const candidates: MentionCandidate[] = [];
  const charMap = new Map<string, Character>();
  const worldMap = new Map<string, WorldEntry>();
  const aliasBindings: { alias: string; candidate: MentionCandidate }[] = [];

  for (const c of characters) {
    charMap.set(c.id, c);
    const label = c.name.trim();
    if (label) {
      const candidate: MentionCandidate = {
        kind: 'character',
        id: c.id,
        label,
        sub: [c.role, c.faction].filter(Boolean).join(' · '),
        color: c.color,
      };
      candidates.push(candidate);
      if (c.alias) {
        const parts = c.alias
          .split(ALIAS_SPLIT_RE)
          .map((part) => part.trim())
          .filter(Boolean);
        for (const alias of parts) {
          aliasBindings.push({ alias, candidate });
        }
      }
    }
  }

  for (const w of worldEntries) {
    worldMap.set(w.id, w);
    const label = w.title.trim();
    if (label) {
      candidates.push({
        kind: 'world',
        id: w.id,
        label,
        sub: w.category || '',
      });
    }
  }

  const byLabel = new Map<string, MentionCandidate>();
  const byLabelLower = new Map<string, MentionCandidate>();

  // 显式 [[...]] 查找表：主名称（含单字实体）优先注册，其次注册角色别名
  for (const c of candidates) {
    if (!byLabel.has(c.label)) {
      byLabel.set(c.label, c);
    }
    const lower = c.label.toLowerCase();
    if (!byLabelLower.has(lower)) {
      byLabelLower.set(lower, c);
    }
  }
  for (const { alias, candidate } of aliasBindings) {
    if (!byLabel.has(alias)) {
      byLabel.set(alias, candidate);
    }
    const lower = alias.toLowerCase();
    if (!byLabelLower.has(lower)) {
      byLabelLower.set(lower, candidate);
    }
  }

  // 纯文本自动匹配保留 label.length >= 2，避免单字误伤正文
  const matchable = candidates.filter((c) => c.label.length >= 2);
  matchable.sort((a, b) => b.label.length - a.label.length);

  const uniqueLabels: string[] = [];
  const seenPlainLabels = new Set<string>();
  for (const c of matchable) {
    if (!seenPlainLabels.has(c.label)) {
      seenPlainLabels.add(c.label);
      uniqueLabels.push(c.label);
    }
  }

  // 即使当前没有 >= 2 字的实体，也始终编译显式 [[...]] 解析正则，不返回 null
  const regex =
    uniqueLabels.length > 0
      ? new RegExp(`(\\[\\[[^\\]]+\\]\\]|${uniqueLabels.map(escapeRegExp).join('|')})`, 'g')
      : /(\[\[[^\]]+\]\])/g;

  const compiled: CompiledMentionIndex = {
    regex,
    byLabel,
    byLabelLower,
    charMap,
    worldMap,
    candidates,
  };
  byWorld.set(worldEntries, compiled);
  return compiled;
}

interface HoverCardProps {
  kind: 'character' | 'world';
  entity: Character | WorldEntry;
  onJump: () => void;
}

const EntityHoverCard: React.FC<HoverCardProps> = ({ kind, entity, onJump }) => {
  const { tr } = useI18n();
  const { repo, resolveAssetUrl } = useNovelCore();
  const data = repo?.data;

  if (kind === 'character') {
    const ch = entity as Character;
    const states = data ? getCharacterStateTimeline(ch.id, data) : [];
    const latestStates = states.slice(-3);
    const avatarUrl = resolveAssetUrl(ch.avatar);

    return (
      <div className="w-full p-4 space-y-3 text-left">
        <div className="flex items-center gap-3">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={ch.name}
              className="w-11 h-11 rounded-full object-cover shrink-0 border"
              style={{ borderColor: ch.color }}
            />
          ) : (
            <div
              className="w-11 h-11 rounded-full flex items-center justify-center text-white text-base font-bold shrink-0"
              style={{ background: ch.color }}
            >
              {ch.name.slice(0, 1)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="font-serif-editorial font-bold text-base truncate">{ch.name}</span>
              {ch.role && (
                <span
                  className="text-xs px-2 py-0.5 rounded-full shrink-0"
                  style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                >
                  {ch.role}
                </span>
              )}
            </div>
            {(ch.alias || ch.faction) && (
              <div className="text-[13px] truncate mt-0.5" style={{ color: 'var(--text-faint)' }}>
                {[ch.alias, ch.faction].filter(Boolean).join(' · ')}
              </div>
            )}
          </div>
        </div>
        {ch.summary && (
          <p className="text-[13.5px] leading-relaxed line-clamp-3" style={{ color: 'var(--text-muted)' }}>
            {ch.summary}
          </p>
        )}
        {latestStates.length > 0 && (
          <div className="pt-2.5 border-t space-y-1.5" style={{ borderColor: 'var(--border-ink)' }}>
            <div className="text-[12.5px] font-semibold" style={{ color: 'var(--text-faint)' }}>
              {tr('近期状态变动', 'Recent state changes')}
            </div>
            {latestStates.map((st) => (
              <div key={st.change.id} className="text-[13px] leading-relaxed">
                <span
                  className="px-1.5 py-0.5 rounded mr-1.5 text-xs"
                  style={{ background: 'var(--accent-indigo-soft)', color: 'var(--accent-indigo)' }}
                >
                  {st.change.category}
                </span>
                <span style={{ color: 'var(--text-ink)' }}>{st.change.detail}</span>
              </div>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={onJump}
          className="w-full text-center text-[13px] py-2 rounded-lg font-medium cursor-pointer transition hover:opacity-90"
          style={{ background: 'var(--bg-subtle)', color: 'var(--accent-indigo)' }}
        >
          {tr('打开角色完整档案 →', 'Open character profile →')}
        </button>
      </div>
    );
  }

  const w = entity as WorldEntry;
  return (
    <div className="w-full p-4 space-y-3 text-left">
      <div className="flex items-center justify-between gap-2">
        <span className="font-serif-editorial font-bold text-base truncate">{w.title}</span>
        {w.category && (
          <span
            className="text-xs px-2 py-0.5 rounded-full shrink-0"
            style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
          >
            {w.category}
          </span>
        )}
      </div>
      {w.summary && (
        <p className="text-[13.5px] leading-relaxed line-clamp-3" style={{ color: 'var(--text-muted)' }}>
          {w.summary}
        </p>
      )}
      {w.attributes.length > 0 && (
        <div className="pt-2.5 border-t space-y-1.5" style={{ borderColor: 'var(--border-ink)' }}>
          <div className="text-[12.5px] font-semibold" style={{ color: 'var(--text-faint)' }}>
            {tr('核心属性', 'Key attributes')}
          </div>
          {w.attributes.slice(0, 3).map((attr, idx) => (
            <div key={idx} className="text-[13px] leading-relaxed flex gap-1.5">
              <span className="shrink-0 font-medium" style={{ color: 'var(--text-faint)' }}>
                {attr.key}:
              </span>
              <span className="truncate" style={{ color: 'var(--text-ink)' }}>
                {attr.value}
              </span>
            </div>
          ))}
        </div>
      )}
      <button
        type="button"
        onClick={onJump}
        className="w-full text-center text-[13px] py-2 rounded-lg font-medium cursor-pointer transition hover:opacity-90"
        style={{ background: 'var(--bg-subtle)', color: 'var(--accent-indigo)' }}
      >
        {tr('打开设定词条详情 →', 'Open world entry →')}
      </button>
    </div>
  );
};

const HOVER_VIEWPORT_MARGIN = 12;
const HOVER_CARD_GAP = 8;
const HOVER_CARD_TARGET_WIDTH = 372;
const HOVER_CARD_MIN_BELOW_SPACE = 240;
const HOVER_CARD_MAX_HEIGHT = 440;
const HOVER_CLOSE_DELAY_MS = 120;

interface HoverCardPosition {
  left: number;
  width: number;
  maxHeight: number;
  placement: 'below' | 'above';
  top?: number;
  bottom?: number;
}

function computeHoverCardPosition(rect: DOMRect, portalTarget: Element): HoverCardPosition {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isBodyTarget = portalTarget === document.body;
  const containerRect = isBodyTarget ? null : portalTarget.getBoundingClientRect();

  // Compute safe visible bounds in viewport coordinates so the card stays inside
  // both the browser viewport and `.inkbranch-obsidian-root` (`overflow: hidden`).
  const visibleLeft = containerRect ? Math.max(0, containerRect.left) : 0;
  const visibleTop = containerRect ? Math.max(0, containerRect.top) : 0;
  const visibleRight = containerRect ? Math.min(vw, containerRect.right) : vw;
  const visibleBottom = containerRect ? Math.min(vh, containerRect.bottom) : vh;

  const visibleWidth = Math.max(0, visibleRight - visibleLeft);
  const width = Math.max(0, Math.min(HOVER_CARD_TARGET_WIDTH, visibleWidth - HOVER_VIEWPORT_MARGIN * 2));
  const minViewportLeft = visibleLeft + HOVER_VIEWPORT_MARGIN;
  const maxViewportLeft = Math.max(minViewportLeft, visibleRight - width - HOVER_VIEWPORT_MARGIN);
  const viewportLeft = Math.min(Math.max(rect.left, minViewportLeft), maxViewportLeft);

  const spaceBelow = Math.max(0, visibleBottom - rect.bottom - HOVER_CARD_GAP - HOVER_VIEWPORT_MARGIN);
  const spaceAbove = Math.max(0, rect.top - visibleTop - HOVER_CARD_GAP - HOVER_VIEWPORT_MARGIN);
  const placeAbove = spaceBelow < HOVER_CARD_MIN_BELOW_SPACE && spaceAbove > spaceBelow;

  // `.inkbranch-obsidian-root` uses `transform: translateZ(0)` and `contain: layout style`,
  // which establishes the containing block for `position: fixed` descendants.
  const originLeft = containerRect ? containerRect.left : 0;
  const originTop = containerRect ? containerRect.top : 0;
  const originBottom = containerRect ? containerRect.bottom : vh;
  const left = viewportLeft - originLeft;

  if (placeAbove) {
    const viewportBottom = Math.min(visibleBottom - HOVER_VIEWPORT_MARGIN, rect.top - HOVER_CARD_GAP);
    const availableAbove = Math.max(0, viewportBottom - (visibleTop + HOVER_VIEWPORT_MARGIN));
    return {
      left,
      width,
      placement: 'above',
      bottom: originBottom - viewportBottom,
      maxHeight: Math.min(HOVER_CARD_MAX_HEIGHT, availableAbove),
    };
  }

  const viewportTop = Math.max(visibleTop + HOVER_VIEWPORT_MARGIN, rect.bottom + HOVER_CARD_GAP);
  const availableBelow = Math.max(0, visibleBottom - HOVER_VIEWPORT_MARGIN - viewportTop);
  return {
    left,
    width,
    placement: 'below',
    top: viewportTop - originTop,
    maxHeight: Math.min(HOVER_CARD_MAX_HEIGHT, availableBelow),
  };
}

interface MentionChipProps {
  label: string;
  candidate: MentionCandidate;
  charMap: Map<string, Character>;
  worldMap: Map<string, WorldEntry>;
  onJump: () => void;
}

const MentionChip: React.FC<MentionChipProps> = ({
  label,
  candidate,
  charMap,
  worldMap,
  onJump,
}) => {
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const closeTimer = useRef<number | null>(null);
  const [cardState, setCardState] = useState<{
    position: HoverCardPosition;
    container: Element;
  } | null>(null);

  const clearCloseTimer = useCallback(() => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);

  const closeImmediately = useCallback(() => {
    clearCloseTimer();
    setCardState(null);
  }, [clearCloseTimer]);

  const scheduleClose = useCallback(() => {
    clearCloseTimer();
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      setCardState(null);
    }, HOVER_CLOSE_DELAY_MS);
  }, [clearCloseTimer]);

  const handleTriggerEnter = useCallback(() => {
    clearCloseTimer();
    const triggerEl = triggerRef.current;
    if (!triggerEl) return;
    const container = triggerEl.closest('.inkbranch-obsidian-root') ?? document.body;
    const position = computeHoverCardPosition(triggerEl.getBoundingClientRect(), container);
    setCardState({ position, container });
  }, [clearCloseTimer]);

  useEffect(() => {
    return () => {
      if (closeTimer.current !== null) {
        window.clearTimeout(closeTimer.current);
        closeTimer.current = null;
      }
    };
  }, []);

  const isOpen = cardState !== null;

  useEffect(() => {
    if (!isOpen) return;

    const handleScroll = (event: Event) => {
      if (cardRef.current && event.target instanceof Node && cardRef.current.contains(event.target)) {
        return;
      }
      closeImmediately();
    };

    const handleResize = () => {
      closeImmediately();
    };

    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [isOpen, closeImmediately]);

  const entity =
    candidate.kind === 'character'
      ? charMap.get(candidate.id)
      : worldMap.get(candidate.id);

  if (!entity) return <>{label}</>;

  return (
    <>
      <span
        ref={triggerRef}
        className="inline-block"
        onMouseEnter={handleTriggerEnter}
        onMouseLeave={scheduleClose}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            closeImmediately();
            onJump();
          }}
          className="inline px-0.5 rounded cursor-pointer transition hover:opacity-80"
          style={{
            color:
              candidate.kind === 'character' && candidate.color
                ? `color-mix(in srgb, ${candidate.color} 55%, var(--text-ink))`
                : 'var(--accent-text)',
            borderBottom: '1px dashed currentColor',
            fontWeight: 500,
          }}
        >
          {label}
        </button>
      </span>
      {cardState &&
        createPortal(
          <div
            ref={cardRef}
            className="fixed z-[120] paper-elevated rounded-xl shadow-xl pointer-events-auto overflow-y-auto"
            style={{
              left: cardState.position.left,
              ...(cardState.position.placement === 'above'
                ? { bottom: cardState.position.bottom }
                : { top: cardState.position.top }),
              width: cardState.position.width,
              maxHeight: cardState.position.maxHeight,
              color: 'var(--text-ink)',
            }}
            onMouseEnter={clearCloseTimer}
            onMouseLeave={scheduleClose}
            onClick={(e) => e.stopPropagation()}
          >
            <EntityHoverCard
              kind={candidate.kind}
              entity={entity}
              onJump={() => {
                closeImmediately();
                onJump();
              }}
            />
          </div>,
          cardState.container
        )}
    </>
  );
};

/**
 * 富文本展示组件：自动识别 [[词条]] 以及正文自然出现的角色名/设定词条名，
 * 渲染下划线高亮、悬停弹出词条预览卡片、点击直达 Inspector。
 */
export const MentionRichText: React.FC<{
  text: string;
  className?: string;
  style?: React.CSSProperties;
}> = React.memo(({ text, className = '', style }) => {
  const { repo } = useNovelCore();
  const { setInspector } = useWorkbenchUIActions();
  const characters = repo?.data.characters;
  const worldEntries = repo?.data.worldEntries;

  const nodes = useMemo(() => {
    if (!characters || !worldEntries || !text) return [text];
    const { regex, byLabel, byLabelLower, charMap, worldMap } = getCompiledMentionIndex(
      characters,
      worldEntries
    );

    const result: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let keyIdx = 0;

    regex.lastIndex = 0;
    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        result.push(text.slice(lastIndex, match.index));
      }
      const raw = match[0];
      const isExplicitBracket = raw.startsWith('[[') && raw.endsWith(']]');

      let targetLabel = raw;
      let displayLabel = raw;
      if (isExplicitBracket) {
        const inner = raw.slice(2, -2);
        const pipeIdx = inner.indexOf('|');
        if (pipeIdx >= 0) {
          targetLabel = inner.slice(0, pipeIdx).trim();
          displayLabel = inner.slice(pipeIdx + 1).trim() || targetLabel;
        } else {
          targetLabel = inner.trim();
          displayLabel = targetLabel;
        }
      }

      const cand = targetLabel
        ? byLabel.get(targetLabel) ??
          (isExplicitBracket ? byLabelLower.get(targetLabel.toLowerCase()) : undefined)
        : undefined;

      if (cand) {
        result.push(
          <MentionChip
            key={`m-${keyIdx++}`}
            label={displayLabel}
            candidate={cand}
            charMap={charMap}
            worldMap={worldMap}
            onJump={() => setInspector({ kind: cand.kind, id: cand.id })}
          />
        );
      } else {
        result.push(raw);
      }
      lastIndex = match.index + raw.length;
    }
    regex.lastIndex = 0;

    if (lastIndex < text.length) {
      result.push(text.slice(lastIndex));
    }
    return result;
  }, [characters, worldEntries, setInspector, text]);

  return (
    <span className={className} style={style}>
      {nodes}
    </span>
  );
});

interface MentionTextareaProps {
  value: string;
  onChange: (next: string) => void;
  onMentionEntity?: (kind: 'character' | 'world', id: string) => void;
  placeholder?: string;
  rows?: number;
  maxHeight?: number;
  className?: string;
  style?: React.CSSProperties;
  showDetectedBar?: boolean;
}

/**
 * 增强版文本域：支持输入 @ 或 [[ 弹出角色/设定联想补全，插入干净纯文本名称并自动回调绑定；
 * 下方可展示已识别的词条速查芯片（鼠标悬停预览，点击直达详情），并兼容旧数据中的 [[名称]]。
 */
export const MentionTextarea: React.FC<MentionTextareaProps> = ({
  value,
  onChange,
  onMentionEntity,
  placeholder,
  rows = 4,
  maxHeight,
  className = '',
  style,
  showDetectedBar = true,
}) => {
  const { tr } = useI18n();
  const { repo } = useNovelCore();
  const { setInspector } = useWorkbenchUIActions();
  const characters = repo?.data.characters;
  const worldEntries = repo?.data.worldEntries;
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const charFallback = tr('角色', 'Character');
  const worldFallback = tr('设定词条', 'World entry');

  const [trigger, setTrigger] = useState<{
    start: number;
    query: string;
    token: '@' | '[[';
  } | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);

  const compiled = useMemo(
    () => (characters && worldEntries ? getCompiledMentionIndex(characters, worldEntries) : null),
    [characters, worldEntries]
  );
  const candidates = compiled?.candidates ?? [];

  const filtered = useMemo(() => {
    if (!trigger) return [];
    const q = trigger.query.trim().toLowerCase();
    return candidates
      .filter((c) => {
        if (!q) return true;
        const subText = c.sub || (c.kind === 'character' ? charFallback : worldFallback);
        return c.label.toLowerCase().includes(q) || subText.toLowerCase().includes(q);
      })
      .slice(0, 8);
  }, [candidates, charFallback, trigger, worldFallback]);

  const detectedRefs = useMemo(() => {
    if (!showDetectedBar || !value || !compiled || candidates.length === 0) return [];
    const found: MentionCandidate[] = [];
    const seen = new Set<string>();

    EXPLICIT_BRACKET_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = EXPLICIT_BRACKET_RE.exec(value)) !== null) {
      const inner = match[1];
      const pipeIdx = inner.indexOf('|');
      const targetLabel = (pipeIdx >= 0 ? inner.slice(0, pipeIdx) : inner).trim();
      if (!targetLabel) continue;
      const cand =
        compiled.byLabel.get(targetLabel) ??
        compiled.byLabelLower.get(targetLabel.toLowerCase());
      if (cand && !seen.has(`${cand.kind}:${cand.id}`)) {
        seen.add(`${cand.kind}:${cand.id}`);
        found.push(cand);
      }
    }
    EXPLICIT_BRACKET_RE.lastIndex = 0;

    for (const c of candidates) {
      if (c.label.length < 2) continue;
      if (value.includes(c.label) && !seen.has(`${c.kind}:${c.id}`)) {
        seen.add(`${c.kind}:${c.id}`);
        found.push(c);
      }
    }
    return found;
  }, [candidates, compiled, showDetectedBar, value]);

  const checkTrigger = (text: string, caret: number) => {
    const before = text.slice(0, caret);
    const bracketMatch = before.match(/\[\[([^\]\n]{0,24})$/);
    if (bracketMatch) {
      setTrigger({ start: caret - bracketMatch[0].length, query: bracketMatch[1], token: '[[' });
      setActiveIdx(0);
      return;
    }
    const atMatch = before.match(/@([^\s@\n]{0,20})$/);
    if (atMatch) {
      setTrigger({ start: caret - atMatch[0].length, query: atMatch[1], token: '@' });
      setActiveIdx(0);
      return;
    }
    setTrigger(null);
  };

  const applyCandidate = (cand: MentionCandidate) => {
    const el = textareaRef.current;
    if (!trigger || !el) return;
    const caret = el.selectionStart ?? value.length;
    const inserted = cand.label;
    const after = value.slice(caret);
    const cleanAfter =
      trigger.token === '[[' && after.startsWith(']]') ? after.slice(2) : after;
    const nextVal = value.slice(0, trigger.start) + inserted + cleanAfter;
    onChange(nextVal);
    onMentionEntity?.(cand.kind, cand.id);
    setTrigger(null);
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = trigger.start + inserted.length;
      el.setSelectionRange(pos, pos);
    });
  };

  return (
    <div className="relative space-y-1.5">
      <AutoResizeTextarea
        ref={textareaRef}
        value={value}
        minRows={rows}
        maxHeight={maxHeight}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value);
          checkTrigger(e.target.value, e.target.selectionStart ?? e.target.value.length);
        }}
        onClick={(e) => {
          const el = e.currentTarget;
          checkTrigger(el.value, el.selectionStart ?? el.value.length);
        }}
        onKeyDown={(e) => {
          if (!trigger || filtered.length === 0) return;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActiveIdx((i) => (i + 1) % filtered.length);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActiveIdx((i) => (i - 1 + filtered.length) % filtered.length);
          } else if (e.key === 'Enter' || e.key === 'Tab') {
            e.preventDefault();
            applyCandidate(filtered[activeIdx] || filtered[0]);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            e.nativeEvent.stopImmediatePropagation();
            setTrigger(null);
          }
        }}
        onBlur={() => {
          window.setTimeout(() => setTrigger(null), 160);
        }}
        className={className}
        style={style}
      />

      {trigger && filtered.length > 0 && (
        <div
          className="absolute left-0 top-full mt-1 w-64 paper-elevated rounded-xl p-1.5 z-50 shadow-xl space-y-0.5"
        >
          <div className="px-2 py-1 text-[10px] flex items-center justify-between" style={{ color: 'var(--text-faint)' }}>
            <span className="flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> {tr('插入角色 / 设定引用', 'Insert character / world mention')}
            </span>
            <span>{tr('Enter 确认', 'Enter')}</span>
          </div>
          {filtered.map((cand, idx) => (
            <button
              key={`${cand.kind}-${cand.id}`}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                applyCandidate(cand);
              }}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition text-left"
              style={{
                background: idx === activeIdx ? 'var(--accent-indigo-soft)' : 'transparent',
                color: idx === activeIdx ? 'var(--accent-indigo)' : 'var(--text-ink)',
              }}
            >
              <span className="flex items-center gap-1.5 truncate font-medium">
                {cand.kind === 'character' ? (
                  <User className="w-3 h-3 shrink-0" style={{ color: cand.color }} />
                ) : (
                  <BookOpen className="w-3 h-3 shrink-0" />
                )}
                <span className="truncate">{cand.label}</span>
              </span>
              <span className="text-[10px] shrink-0 truncate max-w-[90px]" style={{ color: 'var(--text-faint)' }}>
                {cand.sub || (cand.kind === 'character' ? charFallback : worldFallback)}
              </span>
            </button>
          ))}
        </div>
      )}

      {showDetectedBar && detectedRefs.length > 0 && compiled && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[10px]" style={{ color: 'var(--text-faint)' }}>
            {tr('提及速查：', 'Mentions:')}
          </span>
          {detectedRefs.map((cand) => (
            <span
              key={`ref-${cand.kind}-${cand.id}`}
              className="text-[10.5px] px-1.5 py-0.5 rounded-md"
              style={{ background: 'var(--bg-subtle)' }}
            >
              <MentionChip
                label={cand.label}
                candidate={cand}
                charMap={compiled.charMap}
                worldMap={compiled.worldMap}
                onJump={() => setInspector({ kind: cand.kind, id: cand.id })}
              />
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
