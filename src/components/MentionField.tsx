import React, { useMemo, useRef, useState } from 'react';
import { BookOpen, Sparkles, User } from 'lucide-react';
import { getCharacterStateTimeline } from '../lib/storyAnalytics';
import { useNovel } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import type { Character, NovelData, WorldEntry } from '../types/novel';

interface MentionCandidate {
  kind: 'character' | 'world';
  id: string;
  label: string;
  sub: string;
  color?: string;
}

function buildCandidates(
  data: NovelData,
  charFallback: string,
  worldFallback: string
): MentionCandidate[] {
  const list: MentionCandidate[] = [];
  for (const c of data.characters) {
    if (c.name.trim()) {
      list.push({
        kind: 'character',
        id: c.id,
        label: c.name.trim(),
        sub: [c.role, c.faction].filter(Boolean).join(' · ') || charFallback,
        color: c.color,
      });
    }
  }
  for (const w of data.worldEntries) {
    if (w.title.trim()) {
      list.push({
        kind: 'world',
        id: w.id,
        label: w.title.trim(),
        sub: w.category || worldFallback,
      });
    }
  }
  return list;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface HoverCardProps {
  kind: 'character' | 'world';
  entity: Character | WorldEntry;
  data: NovelData;
  onJump: () => void;
}

const EntityHoverCard: React.FC<HoverCardProps> = ({ kind, entity, data, onJump }) => {
  const { tr } = useI18n();
  const { resolveAssetUrl } = useNovel();

  if (kind === 'character') {
    const ch = entity as Character;
    const states = getCharacterStateTimeline(ch.id, data);
    const latestStates = states.slice(-3);
    const avatarUrl = resolveAssetUrl(ch.avatar);

    return (
      <div
        className="w-72 paper-elevated rounded-xl p-3 space-y-2 text-left shadow-xl pointer-events-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={ch.name}
              className="w-9 h-9 rounded-full object-cover shrink-0 border"
              style={{ borderColor: ch.color }}
            />
          ) : (
            <div
              className="w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
              style={{ background: ch.color }}
            >
              {ch.name.slice(0, 1)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="font-serif-editorial font-semibold text-xs truncate">{ch.name}</span>
              {ch.role && (
                <span
                  className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0"
                  style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                >
                  {ch.role}
                </span>
              )}
            </div>
            {(ch.alias || ch.faction) && (
              <div className="text-[10.5px] truncate" style={{ color: 'var(--text-faint)' }}>
                {[ch.alias, ch.faction].filter(Boolean).join(' · ')}
              </div>
            )}
          </div>
        </div>
        {ch.summary && (
          <p className="text-[11px] leading-relaxed line-clamp-3" style={{ color: 'var(--text-muted)' }}>
            {ch.summary}
          </p>
        )}
        {latestStates.length > 0 && (
          <div className="pt-1.5 border-t space-y-1" style={{ borderColor: 'var(--border-ink)' }}>
            <div className="text-[10px] font-semibold" style={{ color: 'var(--text-faint)' }}>
              {tr('近期状态变动', 'Recent state changes')}
            </div>
            {latestStates.map((st) => (
              <div key={st.change.id} className="text-[10.5px] leading-snug">
                <span
                  className="px-1 py-0.2 rounded mr-1 text-[9.5px]"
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
          className="w-full text-center text-[10.5px] py-1 rounded-lg font-medium cursor-pointer transition hover:opacity-90"
          style={{ background: 'var(--bg-subtle)', color: 'var(--accent-indigo)' }}
        >
          {tr('打开角色完整档案 →', 'Open character profile →')}
        </button>
      </div>
    );
  }

  const w = entity as WorldEntry;
  return (
    <div
      className="w-72 paper-elevated rounded-xl p-3 space-y-2 text-left shadow-xl pointer-events-auto"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-serif-editorial font-semibold text-xs truncate">{w.title}</span>
        {w.category && (
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0"
            style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
          >
            {w.category}
          </span>
        )}
      </div>
      {w.summary && (
        <p className="text-[11px] leading-relaxed line-clamp-3" style={{ color: 'var(--text-muted)' }}>
          {w.summary}
        </p>
      )}
      {w.attributes.length > 0 && (
        <div className="pt-1.5 border-t space-y-0.5" style={{ borderColor: 'var(--border-ink)' }}>
          {w.attributes.slice(0, 3).map((attr, idx) => (
            <div key={idx} className="text-[10.5px] flex gap-1.5">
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
        className="w-full text-center text-[10.5px] py-1 rounded-lg font-medium cursor-pointer transition hover:opacity-90"
        style={{ background: 'var(--bg-subtle)', color: 'var(--accent-indigo)' }}
      >
        {tr('打开设定词条详情 →', 'Open world entry →')}
      </button>
    </div>
  );
};

interface MentionChipProps {
  label: string;
  candidate: MentionCandidate;
  data: NovelData;
  onJump: () => void;
}

const MentionChip: React.FC<MentionChipProps> = ({ label, candidate, data, onJump }) => {
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<number | null>(null);

  const entity =
    candidate.kind === 'character'
      ? data.characters.find((c) => c.id === candidate.id)
      : data.worldEntries.find((w) => w.id === candidate.id);

  if (!entity) return <>{label}</>;

  const handleEnter = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    setOpen(true);
  };
  const handleLeave = () => {
    closeTimer.current = window.setTimeout(() => setOpen(false), 180);
  };

  return (
    <span
      className="relative inline-block"
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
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
      {open && (
        <span className="absolute left-0 top-full mt-1.5 z-50 block">
          <EntityHoverCard kind={candidate.kind} entity={entity} data={data} onJump={onJump} />
        </span>
      )}
    </span>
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
}> = ({ text, className = '', style }) => {
  const { tr } = useI18n();
  const { repo, setInspector } = useNovel();
  const data = repo?.data;
  const charFallback = tr('角色', 'Character');
  const worldFallback = tr('设定词条', 'World entry');

  const nodes = useMemo(() => {
    if (!data || !text) return [text];
    const candidates = buildCandidates(data, charFallback, worldFallback).filter(
      (c) => c.label.length >= 2
    );
    if (candidates.length === 0) return [text];

    // Sort by descending length so longer terms match before substrings
    const sorted = [...candidates].sort((a, b) => b.label.length - a.label.length);
    const byLabel = new Map<string, MentionCandidate>();
    for (const c of sorted) {
      if (!byLabel.has(c.label)) byLabel.set(c.label, c);
    }

    const termPattern = sorted.map((c) => escapeRegExp(c.label)).join('|');
    const regex = new RegExp(`(\\[\\[[^\\]]+\\]\\]|${termPattern})`, 'g');

    const result: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let keyIdx = 0;

    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        result.push(text.slice(lastIndex, match.index));
      }
      const raw = match[0];
      const stripped = raw.startsWith('[[') && raw.endsWith(']]') ? raw.slice(2, -2).trim() : raw;
      const cand = byLabel.get(stripped);
      if (cand) {
        result.push(
          <MentionChip
            key={`m-${keyIdx++}`}
            label={stripped}
            candidate={cand}
            data={data}
            onJump={() => setInspector({ kind: cand.kind, id: cand.id })}
          />
        );
      } else {
        result.push(raw);
      }
      lastIndex = match.index + raw.length;
    }
    if (lastIndex < text.length) {
      result.push(text.slice(lastIndex));
    }
    return result;
  }, [charFallback, data, setInspector, text, worldFallback]);

  return (
    <span className={className} style={style}>
      {nodes}
    </span>
  );
};

interface MentionTextareaProps {
  value: string;
  onChange: (next: string) => void;
  onMentionEntity?: (kind: 'character' | 'world', id: string) => void;
  placeholder?: string;
  rows?: number;
  className?: string;
  style?: React.CSSProperties;
  showDetectedBar?: boolean;
}

/**
 * 增强版文本域：支持输入 @ 或 [[ 弹出角色/设定联想补全，插入 [[名称]] 并自动回调绑定；
 * 下方可展示已识别的词条速查芯片（鼠标悬停预览，点击直达详情）。
 */
export const MentionTextarea: React.FC<MentionTextareaProps> = ({
  value,
  onChange,
  onMentionEntity,
  placeholder,
  rows = 4,
  className = '',
  style,
  showDetectedBar = true,
}) => {
  const { tr } = useI18n();
  const { repo, setInspector } = useNovel();
  const data = repo?.data;
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const charFallback = tr('角色', 'Character');
  const worldFallback = tr('设定词条', 'World entry');

  const [trigger, setTrigger] = useState<{
    start: number;
    query: string;
    token: '@' | '[[';
  } | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);

  const candidates = useMemo(
    () => (data ? buildCandidates(data, charFallback, worldFallback) : []),
    [charFallback, data, worldFallback]
  );

  const filtered = useMemo(() => {
    if (!trigger) return [];
    const q = trigger.query.trim().toLowerCase();
    return candidates
      .filter((c) => !q || c.label.toLowerCase().includes(q) || c.sub.toLowerCase().includes(q))
      .slice(0, 8);
  }, [candidates, trigger]);

  const detectedRefs = useMemo(() => {
    if (!showDetectedBar || !value || candidates.length === 0) return [];
    const found: MentionCandidate[] = [];
    const seen = new Set<string>();
    for (const c of candidates) {
      if (c.label.length < 2) continue;
      if (value.includes(c.label) && !seen.has(`${c.kind}:${c.id}`)) {
        seen.add(`${c.kind}:${c.id}`);
        found.push(c);
      }
    }
    return found;
  }, [candidates, showDetectedBar, value]);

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
    const inserted = `[[${cand.label}]]`;
    const nextVal = value.slice(0, trigger.start) + inserted + value.slice(caret);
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
      <textarea
        ref={textareaRef}
        value={value}
        rows={rows}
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
                {cand.sub}
              </span>
            </button>
          ))}
        </div>
      )}

      {showDetectedBar && detectedRefs.length > 0 && data && (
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
                data={data}
                onJump={() => setInspector({ kind: cand.kind, id: cand.id })}
              />
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
