import React, {
  forwardRef,
  useCallback,
  useDeferredValue,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Activity, BookOpen, Flag, Lightbulb, Scissors, Search, UserPlus } from 'lucide-react';
import {
  compileEntityUnderlineMatcher,
  segmentManuscriptForUnderlines,
} from '../../lib/manuscriptHighlight';
import {
  applyManuscriptMentionSelection,
  detectManuscriptMentionTrigger,
  rankManuscriptMentionCandidates,
  type ManuscriptMentionCandidate,
  type ManuscriptMentionTrigger,
} from '../../lib/manuscriptMention';
import { extractContextSentence } from '../../lib/priorMentionSearch';
import type { WritingChangeSource } from '../../lib/writingMetrics';
import { useI18n } from '../../store/SettingsContext';
import type { Character, WorldEntry } from '../../types/novel';

export interface ManuscriptChangeMeta {
  source?: WritingChangeSource;
}

export interface ManuscriptEditorHandle {
  insertAtCursor: (text: string) => void;
  insertSnippetWithCursor: (before: string, after?: string) => void;
  selectRangeAndScroll: (start: number, end: number) => void;
  replaceRange: (start: number, end: number, replacement: string) => void;
  focus: () => void;
  getScrollTop: () => number;
  setScrollTop: (top: number) => void;
}

export interface ManuscriptEditorSurfaceProps {
  value: string;
  onChange: (nextValue: string, meta?: ManuscriptChangeMeta) => void;
  placeholder?: string;
  readOnly?: boolean;
  maxWidth?: number; // 如 680 | 760 | 860，默认 760
  typewriterMode?: boolean;
  autoIndent?: boolean; // 回车自动插入两个全角空格 \u3000\u3000
  onBlur?: () => void;
  onSaveShortcut?: () => void;
  mentionCharacters?: Character[];
  mentionWorldEntries?: WorldEntry[];
  priorityCharacterIds?: ReadonlySet<string>;
  priorityWorldIds?: ReadonlySet<string>;
  onSaveSelectionToInspiration?: (selectedText: string) => void;
  onCutSelectionToInspiration?: (selectedText: string) => void;
  onInspectMatchedEntity?: (target: { kind: 'character' | 'world'; id: string }) => void;
  onQuickCaptureCharacter?: (selectedText: string, contextSentence: string) => void;
  onQuickCaptureWorld?: (selectedText: string, contextSentence: string) => void;
  onQuickCaptureForeshadowing?: (selectedText: string, contextSentence: string) => void;
  onQuickCaptureStateChange?: (selectedText: string, contextSentence: string) => void;
  onSearchPriorMentions?: (selectedText: string) => void;
  highlightEntities?: boolean;
}

export interface CaretCoords {
  top: number;
  left: number;
  lineHeight: number;
}

interface MentionPopupPosition {
  left: number;
  width: number;
  maxHeight: number;
  placement: 'below' | 'above';
  top?: number;
  bottom?: number;
}

interface SelectionBarPosition {
  left: number;
  maxWidth: number;
  placement: 'above' | 'below';
  top?: number;
  bottom?: number;
  caretViewportX: number;
  visibleLeft: number;
  visibleRight: number;
  originLeft: number;
}

interface SelectionBarState {
  start: number;
  end: number;
  text: string;
  position: SelectionBarPosition;
  container: Element;
}

interface MatchedEntityInfo {
  kind: 'character' | 'world';
  id: string;
  label: string;
}

const EMPTY_CHARACTERS: Character[] = [];
const EMPTY_WORLD_ENTRIES: WorldEntry[] = [];

const MENTION_VIEWPORT_MARGIN = 12;
const MENTION_POPUP_GAP = 6;
const MENTION_POPUP_TARGET_WIDTH = 304;
const MENTION_POPUP_MIN_BELOW_SPACE = 220;
const MENTION_POPUP_MAX_HEIGHT = 316;

const SELECTION_BAR_MIN_ABOVE_SPACE = 48;
const SELECTION_BAR_GAP = 8;
const SELECTION_BAR_ESTIMATED_WIDTH = 280;
const SELECTION_BAR_ESTIMATED_HEIGHT = 38;

const ALIAS_SPLIT_RE = /[,，、/／]+/;
const OUTER_WRAPPER_START_RE = /^(?:\[\[|[“”‘’「」『』"'\s])+/;
const OUTER_WRAPPER_END_RE = /(?:\]\]|[“”‘’「」『』"'\s])+$/;

function normalizeSelectedEntityTerm(raw: string): string {
  return raw
    .replace(OUTER_WRAPPER_START_RE, '')
    .replace(OUTER_WRAPPER_END_RE, '')
    .trim();
}

function findExactMatchedEntity(
  selectedText: string,
  characters: readonly Character[],
  worldEntries: readonly WorldEntry[],
  priorityCharacterIds?: ReadonlySet<string>,
  priorityWorldIds?: ReadonlySet<string>
): MatchedEntityInfo | null {
  const term = normalizeSelectedEntityTerm(selectedText);
  if (!term || term.length > 60 || /[\r\n]/.test(term)) return null;
  const termLower = term.toLowerCase();

  let bestCharName: MatchedEntityInfo | null = null;
  let bestCharAlias: MatchedEntityInfo | null = null;
  let bestCharAliasIsPriority = false;

  for (const ch of characters) {
    const name = ch.name.trim();
    if (!name) continue;
    const isPriority = Boolean(priorityCharacterIds?.has(ch.id));
    if (name.toLowerCase() === termLower) {
      const hit: MatchedEntityInfo = { kind: 'character', id: ch.id, label: name };
      if (isPriority) return hit;
      if (!bestCharName) bestCharName = hit;
      continue;
    }
    if (ch.alias) {
      const aliases = ch.alias
        .split(ALIAS_SPLIT_RE)
        .map((part) => part.trim())
        .filter(Boolean);
      if (aliases.some((alias) => alias.toLowerCase() === termLower)) {
        const hit: MatchedEntityInfo = { kind: 'character', id: ch.id, label: name };
        if (!bestCharAlias || (isPriority && !bestCharAliasIsPriority)) {
          bestCharAlias = hit;
          bestCharAliasIsPriority = isPriority;
        }
      }
    }
  }

  if (bestCharName) return bestCharName;
  if (bestCharAlias) return bestCharAlias;

  let bestWorld: MatchedEntityInfo | null = null;
  for (const w of worldEntries) {
    const title = w.title.trim();
    if (!title) continue;
    if (title.toLowerCase() === termLower) {
      const hit: MatchedEntityInfo = { kind: 'world', id: w.id, label: title };
      if (priorityWorldIds?.has(w.id)) return hit;
      if (!bestWorld) bestWorld = hit;
    }
  }

  return bestWorld;
}

/**
 * 计算选中文字悬浮动作条在 `.inkbranch-obsidian-root` 或 `document.body` Portal 中的安全位置。
 * 默认定位在选区起点正上方；若上方可用空间不足 48px，则自动翻到选区下方。
 */
function computeSelectionBarPosition(
  textarea: HTMLTextAreaElement,
  coords: CaretCoords,
  portalTarget: Element
): SelectionBarPosition {
  const taRect = textarea.getBoundingClientRect();
  const computed = window.getComputedStyle(textarea);
  const borderLeft = Number.parseFloat(computed.borderLeftWidth) || 0;
  const borderTop = Number.parseFloat(computed.borderTopWidth) || 0;

  const caretViewportX =
    taRect.left + borderLeft + coords.left - textarea.scrollLeft;
  const rawCaretTop =
    taRect.top + borderTop + coords.top - textarea.scrollTop;
  const caretViewportTop = Math.max(
    taRect.top,
    Math.min(taRect.bottom, rawCaretTop)
  );
  const caretViewportBottom = Math.max(
    taRect.top,
    Math.min(taRect.bottom, rawCaretTop + coords.lineHeight)
  );

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isBodyTarget = portalTarget === document.body;
  const containerRect = isBodyTarget ? null : portalTarget.getBoundingClientRect();

  const visibleLeft = containerRect ? Math.max(0, containerRect.left) : 0;
  const visibleTop = containerRect ? Math.max(0, containerRect.top) : 0;
  const visibleRight = containerRect ? Math.min(vw, containerRect.right) : vw;
  const visibleBottom = containerRect ? Math.min(vh, containerRect.bottom) : vh;

  const visibleWidth = Math.max(0, visibleRight - visibleLeft);
  const maxWidth = Math.max(0, visibleWidth - MENTION_VIEWPORT_MARGIN * 2);
  const estimatedWidth = Math.min(SELECTION_BAR_ESTIMATED_WIDTH, maxWidth);

  const minViewportLeft = visibleLeft + MENTION_VIEWPORT_MARGIN;
  const maxViewportLeft = Math.max(
    minViewportLeft,
    visibleRight - estimatedWidth - MENTION_VIEWPORT_MARGIN
  );
  const viewportLeft = Math.min(
    Math.max(caretViewportX, minViewportLeft),
    maxViewportLeft
  );

  const originLeft = containerRect ? containerRect.left : 0;
  const originTop = containerRect ? containerRect.top : 0;
  const originBottom = containerRect ? containerRect.bottom : vh;
  const left = viewportLeft - originLeft;

  const spaceAbove = caretViewportTop - visibleTop;
  const placeBelow = spaceAbove < SELECTION_BAR_MIN_ABOVE_SPACE;

  if (placeBelow) {
    const maxViewportTop = Math.max(
      visibleTop + MENTION_VIEWPORT_MARGIN,
      visibleBottom - MENTION_VIEWPORT_MARGIN - SELECTION_BAR_ESTIMATED_HEIGHT
    );
    const viewportTop = Math.min(
      maxViewportTop,
      Math.max(
        visibleTop + MENTION_VIEWPORT_MARGIN,
        caretViewportBottom + SELECTION_BAR_GAP
      )
    );
    return {
      left,
      maxWidth,
      placement: 'below',
      top: viewportTop - originTop,
      caretViewportX,
      visibleLeft,
      visibleRight,
      originLeft,
    };
  }

  const viewportBottom = Math.min(
    visibleBottom - MENTION_VIEWPORT_MARGIN,
    caretViewportTop - SELECTION_BAR_GAP
  );
  return {
    left,
    maxWidth,
    placement: 'above',
    bottom: originBottom - viewportBottom,
    caretViewportX,
    visibleLeft,
    visibleRight,
    originLeft,
  };
}

const IGNORED_KEYUP_KEYS = new Set([
  'Escape',
  'ArrowUp',
  'ArrowDown',
  'Enter',
  'Tab',
  'Shift',
  'Control',
  'Alt',
  'Meta',
]);

const MODIFIER_ONLY_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta']);
const INPUT_SOURCE_HINT_TTL_MS = 500;

function classifyInputType(inputType: string | undefined): WritingChangeSource | null {
  if (!inputType) return null;
  if (inputType === 'historyUndo') return 'undo';
  if (inputType === 'historyRedo') return 'redo';
  if (
    inputType === 'insertFromPaste' ||
    inputType === 'insertFromPasteAsQuotation' ||
    inputType === 'insertFromDrop' ||
    inputType === 'insertFromYank'
  ) {
    return 'paste';
  }
  return null;
}

/**
 * 零依赖、零 innerHTML 的离屏镜像光标坐标测量。
 * 严格仅使用 textContent / createTextNode / createElement('span')，满足 Obsidian 审核合规要求。
 */
export function measureCaretCoords(
  textarea: HTMLTextAreaElement,
  mirror: HTMLDivElement,
  offset?: number
): CaretCoords | null {
  if (textarea.clientWidth <= 0) return null;

  const computed = window.getComputedStyle(textarea);
  const ms = mirror.style;

  ms.boxSizing = 'border-box';
  ms.width = `${textarea.clientWidth}px`;
  ms.borderWidth = '0';
  ms.whiteSpace = 'pre-wrap';
  ms.direction = computed.direction;
  ms.fontFamily = computed.fontFamily;
  ms.fontSize = computed.fontSize;
  ms.fontStyle = computed.fontStyle;
  ms.fontVariant = computed.fontVariant;
  ms.fontWeight = computed.fontWeight;
  ms.letterSpacing = computed.letterSpacing;
  ms.lineHeight = computed.lineHeight;
  ms.overflowWrap = computed.overflowWrap || 'break-word';
  ms.paddingTop = computed.paddingTop;
  ms.paddingRight = computed.paddingRight;
  ms.paddingBottom = computed.paddingBottom;
  ms.paddingLeft = computed.paddingLeft;
  ms.tabSize = computed.tabSize;
  ms.textAlign = computed.textAlign;
  ms.textIndent = computed.textIndent;
  ms.textRendering = computed.textRendering;
  ms.textTransform = computed.textTransform;
  ms.wordBreak = computed.wordBreak;
  ms.wordSpacing = computed.wordSpacing;

  const rawOffset =
    typeof offset === 'number'
      ? offset
      : (textarea.selectionEnd ?? textarea.selectionStart ?? 0);
  const caretOffset = Math.max(0, Math.min(textarea.value.length, rawOffset));
  const textBeforeCaret = textarea.value.slice(0, caretOffset);

  const prefixEl = mirror.firstElementChild as HTMLSpanElement | null;
  const marker = mirror.lastElementChild as HTMLSpanElement | null;
  if (!prefixEl || !marker || prefixEl === marker) return null;

  prefixEl.textContent = textBeforeCaret;

  const top = marker.offsetTop;
  const left = marker.offsetLeft;
  const parsedLineHeight = Number.parseFloat(computed.lineHeight);
  const parsedFontSize = Number.parseFloat(computed.fontSize);
  const lineHeight =
    marker.offsetHeight > 0
      ? marker.offsetHeight
      : Number.isFinite(parsedLineHeight)
        ? parsedLineHeight
        : Number.isFinite(parsedFontSize)
          ? parsedFontSize * 1.85
          : 28;

  // 测量后立即清空镜像节点文本，避免大章节文本在 DOM 中常驻冗余副本
  prefixEl.textContent = '';

  return { top, left, lineHeight };
}

export function measureCaretTop(
  textarea: HTMLTextAreaElement,
  mirror: HTMLDivElement
): number | null {
  const result = measureCaretCoords(textarea, mirror);
  return result ? result.top : null;
}

/**
 * 计算补全浮窗在 `.inkbranch-obsidian-root` 或 `document.body` Portal 中的安全位置，
 * 复用与 MentionField 相同的 `transform: translateZ(0)` 包含块坐标修正与可见区防裁切策略。
 */
function computeMentionPopupPosition(
  textarea: HTMLTextAreaElement,
  coords: CaretCoords,
  portalTarget: Element
): MentionPopupPosition {
  const taRect = textarea.getBoundingClientRect();
  const computed = window.getComputedStyle(textarea);
  const borderLeft = Number.parseFloat(computed.borderLeftWidth) || 0;
  const borderTop = Number.parseFloat(computed.borderTopWidth) || 0;

  const caretViewportX =
    taRect.left + borderLeft + coords.left - textarea.scrollLeft;
  const rawCaretTop =
    taRect.top + borderTop + coords.top - textarea.scrollTop;
  const caretViewportTop = Math.max(
    taRect.top,
    Math.min(taRect.bottom, rawCaretTop)
  );
  const caretViewportBottom = Math.max(
    taRect.top,
    Math.min(taRect.bottom, rawCaretTop + coords.lineHeight)
  );

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isBodyTarget = portalTarget === document.body;
  const containerRect = isBodyTarget ? null : portalTarget.getBoundingClientRect();

  const visibleLeft = containerRect ? Math.max(0, containerRect.left) : 0;
  const visibleTop = containerRect ? Math.max(0, containerRect.top) : 0;
  const visibleRight = containerRect ? Math.min(vw, containerRect.right) : vw;
  const visibleBottom = containerRect ? Math.min(vh, containerRect.bottom) : vh;

  const visibleWidth = Math.max(0, visibleRight - visibleLeft);
  const width = Math.max(
    0,
    Math.min(
      MENTION_POPUP_TARGET_WIDTH,
      visibleWidth - MENTION_VIEWPORT_MARGIN * 2
    )
  );
  const minViewportLeft = visibleLeft + MENTION_VIEWPORT_MARGIN;
  const maxViewportLeft = Math.max(
    minViewportLeft,
    visibleRight - width - MENTION_VIEWPORT_MARGIN
  );
  const viewportLeft = Math.min(
    Math.max(caretViewportX, minViewportLeft),
    maxViewportLeft
  );

  const spaceBelow = Math.max(
    0,
    visibleBottom - caretViewportBottom - MENTION_POPUP_GAP - MENTION_VIEWPORT_MARGIN
  );
  const spaceAbove = Math.max(
    0,
    caretViewportTop - visibleTop - MENTION_POPUP_GAP - MENTION_VIEWPORT_MARGIN
  );
  const placeAbove =
    spaceBelow < MENTION_POPUP_MIN_BELOW_SPACE && spaceAbove > spaceBelow;

  // `.inkbranch-obsidian-root` 使用 `transform: translateZ(0)` 和 `contain: layout style`，
  // 为后代 `position: fixed` 元素建立独立包含块，因此需减去容器偏移量。
  const originLeft = containerRect ? containerRect.left : 0;
  const originTop = containerRect ? containerRect.top : 0;
  const originBottom = containerRect ? containerRect.bottom : vh;
  const left = viewportLeft - originLeft;

  if (placeAbove) {
    const viewportBottom = Math.min(
      visibleBottom - MENTION_VIEWPORT_MARGIN,
      caretViewportTop - MENTION_POPUP_GAP
    );
    const availableAbove = Math.max(
      0,
      viewportBottom - (visibleTop + MENTION_VIEWPORT_MARGIN)
    );
    return {
      left,
      width,
      placement: 'above',
      bottom: originBottom - viewportBottom,
      maxHeight: Math.min(MENTION_POPUP_MAX_HEIGHT, availableAbove),
    };
  }

  const viewportTop = Math.max(
    visibleTop + MENTION_VIEWPORT_MARGIN,
    caretViewportBottom + MENTION_POPUP_GAP
  );
  const availableBelow = Math.max(
    0,
    visibleBottom - MENTION_VIEWPORT_MARGIN - viewportTop
  );
  return {
    left,
    width,
    placement: 'below',
    top: viewportTop - originTop,
    maxHeight: Math.min(MENTION_POPUP_MAX_HEIGHT, availableBelow),
  };
}

const ManuscriptEditorSurfaceBase = forwardRef<
  ManuscriptEditorHandle,
  ManuscriptEditorSurfaceProps
>(
  (
    {
      value,
      onChange,
      placeholder,
      readOnly = false,
      maxWidth = 760,
      typewriterMode = false,
      autoIndent = false,
      onBlur,
      onSaveShortcut,
      mentionCharacters = EMPTY_CHARACTERS,
      mentionWorldEntries = EMPTY_WORLD_ENTRIES,
      priorityCharacterIds,
      priorityWorldIds,
      onSaveSelectionToInspiration,
      onCutSelectionToInspiration,
      onInspectMatchedEntity,
      onQuickCaptureCharacter,
      onQuickCaptureWorld,
      onQuickCaptureForeshadowing,
      onQuickCaptureStateChange,
      onSearchPriorMentions,
      highlightEntities = true,
    },
    ref
  ) => {
    const { tr } = useI18n();
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const mirrorRef = useRef<HTMLDivElement | null>(null);
    const backdropRef = useRef<HTMLDivElement | null>(null);
    const selectionBarRef = useRef<HTMLDivElement | null>(null);
    const composingRef = useRef(false);
    const isMouseDownRef = useRef(false);
    const suppressSelectionBarUntilRef = useRef(0);
    const pendingInputSourceRef = useRef<{
      source: WritingChangeSource;
      ts: number;
    } | null>(null);
    const rafScrollRef = useRef<number | null>(null);
    const mentionItemRefs = useRef<(HTMLButtonElement | null)[]>([]);

    const [mentionState, setMentionState] = useState<{
      trigger: ManuscriptMentionTrigger;
      position: MentionPopupPosition;
      container: Element;
    } | null>(null);
    const [activeMentionIdx, setActiveMentionIdx] = useState(0);
    const [selectionBarState, setSelectionBarState] =
      useState<SelectionBarState | null>(null);

    const valueRef = useRef(value);
    valueRef.current = value;

    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;

    const typewriterModeRef = useRef(typewriterMode);
    typewriterModeRef.current = typewriterMode;

    const readOnlyRef = useRef(readOnly);
    readOnlyRef.current = readOnly;

    const mentionStateRef = useRef(mentionState);
    mentionStateRef.current = mentionState;

    const selectionBarStateRef = useRef(selectionBarState);
    selectionBarStateRef.current = selectionBarState;

    const hasMentionSources =
      mentionCharacters.length > 0 || mentionWorldEntries.length > 0;
    const hasMentionSourcesRef = useRef(hasMentionSources);
    hasMentionSourcesRef.current = hasMentionSources;

    const resolvedMaxWidth =
      typeof maxWidth === 'number' && Number.isFinite(maxWidth) && maxWidth > 0
        ? maxWidth
        : 760;

    const mentionCandidates = useMemo<ManuscriptMentionCandidate[]>(() => {
      if (!mentionState || readOnly || !hasMentionSources) return [];
      return rankManuscriptMentionCandidates(
        mentionState.trigger.query,
        mentionCharacters,
        mentionWorldEntries,
        priorityCharacterIds,
        priorityWorldIds,
        8
      );
    }, [
      hasMentionSources,
      mentionCharacters,
      mentionState,
      mentionWorldEntries,
      priorityCharacterIds,
      priorityWorldIds,
      readOnly,
    ]);

    const mentionCandidatesRef = useRef(mentionCandidates);
    mentionCandidatesRef.current = mentionCandidates;

    const isMentionOpen = Boolean(
      mentionState && !readOnly && mentionCandidates.length > 0
    );
    const isMentionOpenRef = useRef(isMentionOpen);
    isMentionOpenRef.current = isMentionOpen;

    const safeActiveMentionIdx =
      mentionCandidates.length > 0
        ? Math.min(activeMentionIdx, mentionCandidates.length - 1)
        : 0;
    const safeActiveMentionIdxRef = useRef(safeActiveMentionIdx);
    safeActiveMentionIdxRef.current = safeActiveMentionIdx;

    const closeMention = useCallback(() => {
      setMentionState((prev) => (prev === null ? prev : null));
    }, []);

    const closeSelectionBar = useCallback(() => {
      setSelectionBarState((prev) => (prev === null ? prev : null));
    }, []);

    const syncSelectionBarFromTextarea = useCallback(
      (el: HTMLTextAreaElement) => {
        if (
          readOnlyRef.current ||
          composingRef.current ||
          mentionStateRef.current !== null ||
          isMouseDownRef.current ||
          document.activeElement !== el ||
          performance.now() < suppressSelectionBarUntilRef.current
        ) {
          closeSelectionBar();
          return;
        }

        const selStart = el.selectionStart;
        const selEnd = el.selectionEnd;
        if (selStart === null || selEnd === null || selEnd <= selStart) {
          closeSelectionBar();
          return;
        }

        const selectedText = el.value.slice(selStart, selEnd);
        if (selectedText.trim().length === 0) {
          closeSelectionBar();
          return;
        }

        const mirror = mirrorRef.current;
        if (!mirror) {
          closeSelectionBar();
          return;
        }

        const coords = measureCaretCoords(el, mirror, selStart);
        if (!coords) {
          closeSelectionBar();
          return;
        }

        const container =
          el.closest('.inkbranch-obsidian-root') ?? document.body;
        const position = computeSelectionBarPosition(el, coords, container);

        setSelectionBarState({
          start: selStart,
          end: selEnd,
          text: selectedText,
          position,
          container,
        });
      },
      [closeSelectionBar]
    );

    const matchedSelectionEntity = useMemo<MatchedEntityInfo | null>(() => {
      if (!selectionBarState || !onInspectMatchedEntity) return null;
      return findExactMatchedEntity(
        selectionBarState.text,
        mentionCharacters,
        mentionWorldEntries,
        priorityCharacterIds,
        priorityWorldIds
      );
    }, [
      mentionCharacters,
      mentionWorldEntries,
      onInspectMatchedEntity,
      priorityCharacterIds,
      priorityWorldIds,
      selectionBarState,
    ]);

    const syncMentionFromTextarea = useCallback(
      (el: HTMLTextAreaElement, textOverride?: string) => {
        if (
          readOnlyRef.current ||
          composingRef.current ||
          !hasMentionSourcesRef.current
        ) {
          closeMention();
          return;
        }

        const selStart = el.selectionStart;
        const selEnd = el.selectionEnd;
        if (selStart === null || selEnd === null || selStart !== selEnd) {
          closeMention();
          return;
        }

        const currentText = textOverride ?? el.value;
        const detected = detectManuscriptMentionTrigger(currentText, selStart);
        if (!detected) {
          closeMention();
          return;
        }

        const mirror = mirrorRef.current;
        if (!mirror) {
          closeMention();
          return;
        }

        const coords = measureCaretCoords(el, mirror, detected.endOffset);
        if (!coords) {
          closeMention();
          return;
        }

        const container =
          el.closest('.inkbranch-obsidian-root') ?? document.body;
        const position = computeMentionPopupPosition(el, coords, container);

        const prev = mentionStateRef.current;
        const triggerChanged =
          !prev ||
          prev.trigger.kind !== detected.kind ||
          prev.trigger.startOffset !== detected.startOffset ||
          prev.trigger.query !== detected.query;
        if (triggerChanged) {
          setActiveMentionIdx(0);
        }
        closeSelectionBar();
        setMentionState({
          trigger: detected,
          position,
          container,
        });
      },
      [closeMention, closeSelectionBar]
    );

    const deferredHighlightValue = useDeferredValue(value);

    const underlineMatcher = useMemo(
      () =>
        highlightEntities
          ? compileEntityUnderlineMatcher(mentionCharacters, mentionWorldEntries)
          : null,
      [highlightEntities, mentionCharacters, mentionWorldEntries]
    );

    const underlineSegments = useMemo(
      () =>
        underlineMatcher
          ? segmentManuscriptForUnderlines(deferredHighlightValue, underlineMatcher)
          : null,
      [underlineMatcher, deferredHighlightValue]
    );

    const underlineNodes = useMemo(() => {
      if (!underlineSegments) return null;
      return (
        <>
          {underlineSegments.map((seg, i) =>
            seg.kind === 'text' ? (
              <React.Fragment key={i}>{seg.text}</React.Fragment>
            ) : (
              <span
                key={i}
                style={{
                  color: 'transparent',
                  textDecorationLine: 'underline',
                  textDecorationStyle: 'wavy',
                  textDecorationColor:
                    seg.kind === 'character'
                      ? `color-mix(in srgb, ${seg.color} 72%, transparent)`
                      : 'color-mix(in srgb, var(--accent-amber) 75%, transparent)',
                  textDecorationThickness: '1.25px',
                  textUnderlineOffset: '3px',
                }}
              >
                {seg.text}
              </span>
            )
          )}
          {deferredHighlightValue.endsWith('\n') ? '\u200b' : null}
        </>
      );
    }, [underlineSegments, deferredHighlightValue]);

    const syncBackdrop = useCallback(() => {
      const el = textareaRef.current;
      const backdrop = backdropRef.current;
      if (!el || !backdrop) return;
      backdrop.style.setProperty('width', `${el.clientWidth}px`);
      backdrop.scrollTop = el.scrollTop;
      backdrop.scrollLeft = el.scrollLeft;
    }, []);

    useLayoutEffect(() => {
      if (!highlightEntities) return;
      syncBackdrop();
    }, [highlightEntities, deferredHighlightValue, resolvedMaxWidth, typewriterMode, syncBackdrop]);

    useEffect(() => {
      if (!highlightEntities) return;
      const el = textareaRef.current;
      if (!el || typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(() => {
        syncBackdrop();
      });
      ro.observe(el);
      return () => ro.disconnect();
    }, [highlightEntities, syncBackdrop]);

    const alignCaretTypewriter = useCallback((el: HTMLTextAreaElement) => {
      const mirror = mirrorRef.current;
      if (!mirror) return;
      const viewportH = el.clientHeight;
      if (viewportH <= 0) return;

      const caretTop = measureCaretTop(el, mirror);
      if (caretTop === null) return;

      const visualY = caretTop - el.scrollTop;
      const lowerBound = viewportH * 0.35;
      const upperBound = viewportH * 0.5;

      // 光标已在 35%~50% 舒适区时保持稳定，避免高频输入抖动
      if (visualY >= lowerBound && visualY <= upperBound) return;

      const maxScroll = Math.max(0, el.scrollHeight - viewportH);
      const targetScrollTop = Math.min(
        maxScroll,
        Math.max(0, caretTop - viewportH * 0.42)
      );

      if (Math.abs(targetScrollTop - el.scrollTop) < 2) return;

      if (typeof el.scrollTo === 'function') {
        el.scrollTo({ top: targetScrollTop, behavior: 'smooth' });
      } else {
        el.scrollTop = targetScrollTop;
        syncBackdrop();
      }
    }, [syncBackdrop]);

    const ensureCaretVisible = useCallback((el: HTMLTextAreaElement) => {
      const mirror = mirrorRef.current;
      if (!mirror) return;
      const viewportH = el.clientHeight;
      if (viewportH <= 0) return;

      const measured = measureCaretCoords(el, mirror);
      if (!measured) return;

      const margin = 32;
      const caretTop = measured.top;
      const caretBottom = measured.top + measured.lineHeight;

      if (caretBottom > el.scrollTop + viewportH - margin) {
        el.scrollTop = Math.max(0, caretBottom - viewportH + margin);
      } else if (caretTop < el.scrollTop + margin) {
        el.scrollTop = Math.max(0, caretTop - margin);
      }
      syncBackdrop();
    }, [syncBackdrop]);

    const scheduleTypewriterSync = useCallback(() => {
      if (!typewriterModeRef.current || composingRef.current) return;
      if (rafScrollRef.current !== null) {
        window.cancelAnimationFrame(rafScrollRef.current);
      }
      rafScrollRef.current = window.requestAnimationFrame(() => {
        rafScrollRef.current = null;
        const el = textareaRef.current;
        if (!el || !typewriterModeRef.current || composingRef.current) return;
        alignCaretTypewriter(el);
      });
    }, [alignCaretTypewriter]);

    const applyMentionCandidate = useCallback(
      (candidate: ManuscriptMentionCandidate) => {
        const el = textareaRef.current;
        const activeState = mentionStateRef.current;
        if (!el || !activeState || readOnlyRef.current) return;

        const currentValue = valueRef.current;
        const prevScrollTop = el.scrollTop;
        const { nextText, nextCaretOffset } = applyManuscriptMentionSelection(
          currentValue,
          activeState.trigger,
          candidate
        );

        closeMention();
        pendingInputSourceRef.current = null;
        onChangeRef.current(nextText, { source: 'programmatic' });

        window.requestAnimationFrame(() => {
          const target = textareaRef.current;
          if (!target) return;
          target.focus({ preventScroll: true });
          target.setSelectionRange(nextCaretOffset, nextCaretOffset);
          target.scrollTop = prevScrollTop;
          if (typewriterModeRef.current) {
            alignCaretTypewriter(target);
          } else {
            ensureCaretVisible(target);
          }
        });
      },
      [alignCaretTypewriter, closeMention, ensureCaretVisible]
    );

    const wrapSelection = useCallback(
      (before: string, after: string) => {
        if (readOnlyRef.current) return;
        const el = textareaRef.current;
        const activeBar = selectionBarStateRef.current;
        const currentValue = valueRef.current;
        const rawStart =
          el && el.selectionEnd > el.selectionStart
            ? el.selectionStart
            : activeBar?.start;
        const rawEnd =
          el && el.selectionEnd > el.selectionStart
            ? el.selectionEnd
            : activeBar?.end;
        if (
          typeof rawStart !== 'number' ||
          typeof rawEnd !== 'number' ||
          rawEnd <= rawStart
        ) {
          closeSelectionBar();
          return;
        }

        const start = Math.max(0, Math.min(currentValue.length, rawStart));
        const end = Math.max(start, Math.min(currentValue.length, rawEnd));
        if (end <= start) {
          closeSelectionBar();
          return;
        }

        const prevScrollTop = el ? el.scrollTop : 0;
        const selected = currentValue.slice(start, end);
        const wrapped = before + selected + after;
        const nextValue =
          currentValue.slice(0, start) + wrapped + currentValue.slice(end);
        const nextCaret = start + wrapped.length;

        closeMention();
        closeSelectionBar();
        pendingInputSourceRef.current = null;
        valueRef.current = nextValue;
        onChangeRef.current(nextValue, { source: 'programmatic' });

        window.requestAnimationFrame(() => {
          const target = textareaRef.current;
          if (!target) return;
          target.focus({ preventScroll: true });
          target.setSelectionRange(nextCaret, nextCaret);
          target.scrollTop = prevScrollTop;
          if (typewriterModeRef.current) {
            alignCaretTypewriter(target);
          } else {
            ensureCaretVisible(target);
          }
        });
      },
      [alignCaretTypewriter, closeMention, closeSelectionBar, ensureCaretVisible]
    );

    const handleSaveSelectionToInspiration = useCallback(() => {
      if (!onSaveSelectionToInspiration) return;
      const el = textareaRef.current;
      const activeBar = selectionBarStateRef.current;
      const selected =
        el && el.selectionEnd > el.selectionStart
          ? el.value.slice(el.selectionStart, el.selectionEnd)
          : activeBar?.text ?? '';
      closeSelectionBar();
      if (selected.trim().length > 0) {
        onSaveSelectionToInspiration(selected);
      }
    }, [closeSelectionBar, onSaveSelectionToInspiration]);

    const handleCutSelectionToInspiration = useCallback(() => {
      if (!onCutSelectionToInspiration || readOnlyRef.current) return;
      const el = textareaRef.current;
      const activeBar = selectionBarStateRef.current;
      const currentValue = valueRef.current;
      const rawStart =
        el && el.selectionEnd > el.selectionStart
          ? el.selectionStart
          : activeBar?.start;
      const rawEnd =
        el && el.selectionEnd > el.selectionStart
          ? el.selectionEnd
          : activeBar?.end;
      if (
        typeof rawStart !== 'number' ||
        typeof rawEnd !== 'number' ||
        rawEnd <= rawStart
      ) {
        closeSelectionBar();
        return;
      }

      const start = Math.max(0, Math.min(currentValue.length, rawStart));
      const end = Math.max(start, Math.min(currentValue.length, rawEnd));
      if (end <= start) {
        closeSelectionBar();
        return;
      }

      const selected = currentValue.slice(start, end);
      if (selected.trim().length === 0) {
        closeSelectionBar();
        return;
      }

      const prevScrollTop = el ? el.scrollTop : 0;
      closeMention();
      closeSelectionBar();

      onCutSelectionToInspiration(selected);

      const nextValue = currentValue.slice(0, start) + currentValue.slice(end);
      pendingInputSourceRef.current = null;
      valueRef.current = nextValue;
      onChangeRef.current(nextValue, { source: 'programmatic' });

      window.requestAnimationFrame(() => {
        const target = textareaRef.current;
        if (!target) return;
        target.focus({ preventScroll: true });
        target.setSelectionRange(start, start);
        target.scrollTop = prevScrollTop;
        if (typewriterModeRef.current) {
          alignCaretTypewriter(target);
        } else {
          ensureCaretVisible(target);
        }
      });
    }, [
      alignCaretTypewriter,
      closeMention,
      closeSelectionBar,
      ensureCaretVisible,
      onCutSelectionToInspiration,
    ]);

    const handleInspectMatchedEntity = useCallback(() => {
      if (!onInspectMatchedEntity || !matchedSelectionEntity) return;
      closeSelectionBar();
      onInspectMatchedEntity({
        kind: matchedSelectionEntity.kind,
        id: matchedSelectionEntity.id,
      });
    }, [closeSelectionBar, matchedSelectionEntity, onInspectMatchedEntity]);

    const readActiveSelection = useCallback((): {
      text: string;
      trimmed: string;
      sentence: string;
    } | null => {
      const el = textareaRef.current;
      const activeBar = selectionBarStateRef.current;
      const currentValue = valueRef.current;
      const rawStart =
        el && el.selectionEnd > el.selectionStart
          ? el.selectionStart
          : activeBar?.start;
      const rawEnd =
        el && el.selectionEnd > el.selectionStart
          ? el.selectionEnd
          : activeBar?.end;
      if (
        typeof rawStart !== 'number' ||
        typeof rawEnd !== 'number' ||
        rawEnd <= rawStart
      ) {
        return null;
      }
      const start = Math.max(0, Math.min(currentValue.length, rawStart));
      const end = Math.max(start, Math.min(currentValue.length, rawEnd));
      const text = currentValue.slice(start, end);
      const trimmed = text.trim();
      if (!trimmed) return null;
      return {
        text,
        trimmed,
        sentence: extractContextSentence(currentValue, start, end),
      };
    }, []);

    const handleQuickCaptureCharacterClick = useCallback(() => {
      if (!onQuickCaptureCharacter) return;
      const sel = readActiveSelection();
      closeSelectionBar();
      if (sel) onQuickCaptureCharacter(sel.trimmed, sel.sentence);
    }, [closeSelectionBar, onQuickCaptureCharacter, readActiveSelection]);

    const handleQuickCaptureWorldClick = useCallback(() => {
      if (!onQuickCaptureWorld) return;
      const sel = readActiveSelection();
      closeSelectionBar();
      if (sel) onQuickCaptureWorld(sel.trimmed, sel.sentence);
    }, [closeSelectionBar, onQuickCaptureWorld, readActiveSelection]);

    const handleQuickCaptureForeshadowingClick = useCallback(() => {
      if (!onQuickCaptureForeshadowing) return;
      const sel = readActiveSelection();
      closeSelectionBar();
      if (sel) onQuickCaptureForeshadowing(sel.trimmed, sel.sentence);
    }, [closeSelectionBar, onQuickCaptureForeshadowing, readActiveSelection]);

    const handleQuickCaptureStateChangeClick = useCallback(() => {
      if (!onQuickCaptureStateChange) return;
      const sel = readActiveSelection();
      closeSelectionBar();
      if (sel) onQuickCaptureStateChange(sel.trimmed, sel.sentence);
    }, [closeSelectionBar, onQuickCaptureStateChange, readActiveSelection]);

    const handleSearchPriorMentionsClick = useCallback(() => {
      if (!onSearchPriorMentions) return;
      const sel = readActiveSelection();
      closeSelectionBar();
      if (sel) onSearchPriorMentions(sel.trimmed);
    }, [closeSelectionBar, onSearchPriorMentions, readActiveSelection]);

    useEffect(() => {
      if (readOnly) {
        closeMention();
        closeSelectionBar();
      }
    }, [closeMention, closeSelectionBar, readOnly]);

    useEffect(() => {
      if (!isMentionOpen) return;
      const activeEl = mentionItemRefs.current[safeActiveMentionIdx];
      activeEl?.scrollIntoView({ block: 'nearest' });
    }, [isMentionOpen, safeActiveMentionIdx]);

    useEffect(() => {
      if (!mentionState && !selectionBarState) return;
      const handleResize = () => {
        closeMention();
        closeSelectionBar();
      };
      window.addEventListener('resize', handleResize);
      return () => window.removeEventListener('resize', handleResize);
    }, [closeMention, closeSelectionBar, mentionState, selectionBarState]);

    useLayoutEffect(() => {
      const barEl = selectionBarRef.current;
      if (!barEl || !selectionBarState) return;
      const actualWidth = barEl.offsetWidth;
      if (actualWidth <= 0) return;

      const { caretViewportX, visibleLeft, visibleRight, originLeft } =
        selectionBarState.position;
      const minViewportLeft = visibleLeft + MENTION_VIEWPORT_MARGIN;
      const maxViewportLeft = Math.max(
        minViewportLeft,
        visibleRight - actualWidth - MENTION_VIEWPORT_MARGIN
      );
      const clampedViewportLeft = Math.min(
        Math.max(caretViewportX, minViewportLeft),
        maxViewportLeft
      );
      const nextLeft = clampedViewportLeft - originLeft;

      if (Math.abs(nextLeft - selectionBarState.position.left) >= 1) {
        setSelectionBarState((prev) =>
          prev
            ? {
                ...prev,
                position: {
                  ...prev.position,
                  left: nextLeft,
                },
              }
            : prev
        );
      }
    }, [selectionBarState, matchedSelectionEntity]);

    useEffect(() => {
      if (
        typewriterMode &&
        textareaRef.current &&
        document.activeElement === textareaRef.current
      ) {
        scheduleTypewriterSync();
      }
    }, [typewriterMode, scheduleTypewriterSync]);

    useEffect(() => {
      return () => {
        if (rafScrollRef.current !== null) {
          window.cancelAnimationFrame(rafScrollRef.current);
          rafScrollRef.current = null;
        }
      };
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        insertAtCursor: (text: string) => {
          if (readOnlyRef.current) return;
          const el = textareaRef.current;
          const currentValue = valueRef.current;
          const start = el
            ? (el.selectionStart ?? currentValue.length)
            : currentValue.length;
          const end = el ? (el.selectionEnd ?? start) : start;
          const prevScrollTop = el ? el.scrollTop : 0;

          const nextValue =
            currentValue.slice(0, start) + text + currentValue.slice(end);
          const nextCaret = start + text.length;

          closeMention();
          closeSelectionBar();
          pendingInputSourceRef.current = null;
          valueRef.current = nextValue;
          onChangeRef.current(nextValue, { source: 'programmatic' });

          window.requestAnimationFrame(() => {
            const target = textareaRef.current;
            if (!target) return;
            target.focus({ preventScroll: true });
            target.setSelectionRange(nextCaret, nextCaret);
            target.scrollTop = prevScrollTop;
            if (typewriterModeRef.current) {
              alignCaretTypewriter(target);
            } else {
              ensureCaretVisible(target);
            }
          });
        },
        insertSnippetWithCursor: (before: string, after?: string) => {
          if (readOnlyRef.current) return;
          const el = textareaRef.current;
          const currentValue = valueRef.current;
          const rawStart = el
            ? (el.selectionStart ?? currentValue.length)
            : currentValue.length;
          const rawEnd = el ? (el.selectionEnd ?? rawStart) : rawStart;
          const start = Math.max(0, Math.min(currentValue.length, rawStart));
          const end = Math.max(start, Math.min(currentValue.length, rawEnd));
          const prevScrollTop = el ? el.scrollTop : 0;

          let nextValue: string;
          let nextCaret: number;

          if (after !== undefined) {
            if (end > start) {
              const selected = currentValue.slice(start, end);
              const wrapped = before + selected + after;
              nextValue =
                currentValue.slice(0, start) +
                wrapped +
                currentValue.slice(end);
              nextCaret = start + wrapped.length;
            } else {
              nextValue =
                currentValue.slice(0, start) +
                before +
                after +
                currentValue.slice(end);
              nextCaret = start + before.length;
            }
          } else {
            nextValue =
              currentValue.slice(0, start) + before + currentValue.slice(end);
            nextCaret = start + before.length;
          }

          closeMention();
          closeSelectionBar();
          pendingInputSourceRef.current = null;
          valueRef.current = nextValue;
          onChangeRef.current(nextValue, { source: 'programmatic' });

          window.requestAnimationFrame(() => {
            const target = textareaRef.current;
            if (!target) return;
            target.focus({ preventScroll: true });
            target.setSelectionRange(nextCaret, nextCaret);
            target.scrollTop = prevScrollTop;
            if (typewriterModeRef.current) {
              alignCaretTypewriter(target);
            } else {
              ensureCaretVisible(target);
            }
          });
        },
        selectRangeAndScroll: (start: number, end: number) => {
          const el = textareaRef.current;
          if (!el) return;
          const len = el.value.length;
          const safeStart = Math.max(0, Math.min(len, start));
          const safeEnd = Math.max(safeStart, Math.min(len, end));

          closeMention();
          closeSelectionBar();
          suppressSelectionBarUntilRef.current = performance.now() + 150;

          el.setSelectionRange(safeStart, safeEnd);

          const mirror = mirrorRef.current;
          if (!mirror || el.clientHeight <= 0) return;
          const coords = measureCaretCoords(el, mirror, safeStart);
          if (!coords) return;

          const viewportH = el.clientHeight;
          const maxScroll = Math.max(0, el.scrollHeight - viewportH);
          const targetScrollTop = Math.min(
            maxScroll,
            Math.max(0, coords.top - viewportH * 0.35)
          );

          if (Math.abs(targetScrollTop - el.scrollTop) >= 2) {
            if (typeof el.scrollTo === 'function') {
              el.scrollTo({ top: targetScrollTop, behavior: 'smooth' });
            } else {
              el.scrollTop = targetScrollTop;
            }
          }
        },
        replaceRange: (start: number, end: number, replacement: string) => {
          if (readOnlyRef.current) return;
          const el = textareaRef.current;
          const currentValue = valueRef.current;
          const safeStart = Math.max(0, Math.min(currentValue.length, start));
          const safeEnd = Math.max(safeStart, Math.min(currentValue.length, end));
          const prevScrollTop = el ? el.scrollTop : 0;

          const nextValue =
            currentValue.slice(0, safeStart) +
            replacement +
            currentValue.slice(safeEnd);
          const nextEnd = safeStart + replacement.length;

          closeMention();
          closeSelectionBar();
          suppressSelectionBarUntilRef.current = performance.now() + 150;
          pendingInputSourceRef.current = null;
          valueRef.current = nextValue;
          onChangeRef.current(nextValue, { source: 'programmatic' });

          window.requestAnimationFrame(() => {
            const target = textareaRef.current;
            if (!target) return;
            const clampedStart = Math.min(safeStart, target.value.length);
            const clampedEnd = Math.min(nextEnd, target.value.length);
            suppressSelectionBarUntilRef.current = performance.now() + 150;
            target.setSelectionRange(clampedStart, clampedEnd);
            target.scrollTop = prevScrollTop;
          });
        },
        focus: () => {
          textareaRef.current?.focus();
        },
        getScrollTop: () => textareaRef.current?.scrollTop ?? 0,
        setScrollTop: (top: number) => {
          if (textareaRef.current) {
            textareaRef.current.scrollTop = top;
            syncBackdrop();
          }
        },
      }),
      [alignCaretTypewriter, closeMention, closeSelectionBar, ensureCaretVisible]
    );

    const markPendingInputSource = useCallback((source: WritingChangeSource) => {
      pendingInputSourceRef.current = { source, ts: performance.now() };
    }, []);

    const handleBeforeInput = useCallback(
      (e: React.FormEvent<HTMLTextAreaElement>) => {
        const nativeEv = e.nativeEvent as InputEvent | undefined;
        const inputType = nativeEv?.inputType;
        const classified = classifyInputType(inputType);
        if (classified) {
          markPendingInputSource(classified);
        } else if (inputType) {
          // 明确的普通输入/删除事件，清除可能残留的无效快捷键标记（如空撤销栈上的 Ctrl+Z）
          pendingInputSourceRef.current = null;
        }
      },
      [markPendingInputSource]
    );

    const handlePaste = useCallback(() => {
      markPendingInputSource('paste');
    }, [markPendingInputSource]);

    const handleDrop = useCallback(() => {
      markPendingInputSource('paste');
    }, [markPendingInputSource]);

    const handleChange = useCallback(
      (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        const el = e.currentTarget;
        const nextVal = el.value;
        const nativeInputType = (e.nativeEvent as InputEvent | undefined)
          ?.inputType;
        const directSource = classifyInputType(nativeInputType);
        const pending = pendingInputSourceRef.current;
        pendingInputSourceRef.current = null;

        let resolvedSource: WritingChangeSource = 'typing';
        if (directSource) {
          resolvedSource = directSource;
        } else if (
          pending &&
          performance.now() - pending.ts <= INPUT_SOURCE_HINT_TTL_MS
        ) {
          resolvedSource = pending.source;
        }

        closeSelectionBar();
        onChange(nextVal, { source: resolvedSource });
        if (!composingRef.current) {
          syncMentionFromTextarea(el, nextVal);
        }
        scheduleTypewriterSync();
      },
      [closeSelectionBar, onChange, scheduleTypewriterSync, syncMentionFromTextarea]
    );

    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        const mod = e.ctrlKey || e.metaKey;
        const lowerKey = e.key.toLowerCase();

        if (mod && !e.shiftKey && !e.altKey && lowerKey === 's') {
          if (onSaveShortcut) {
            e.preventDefault();
            e.stopPropagation();
            onSaveShortcut();
          }
          return;
        }

        // 兜底识别撤销 / 重做 / 粘贴快捷键，防止部分 WebView 缺失 InputEvent.inputType
        if (mod && !e.altKey) {
          if (lowerKey === 'z') {
            markPendingInputSource(e.shiftKey ? 'redo' : 'undo');
          } else if (!e.shiftKey && lowerKey === 'y') {
            markPendingInputSource('redo');
          } else if (!e.shiftKey && lowerKey === 'v') {
            markPendingInputSource('paste');
          } else if (!MODIFIER_ONLY_KEYS.has(e.key)) {
            pendingInputSourceRef.current = null;
          }
        } else if (!MODIFIER_ONLY_KEYS.has(e.key)) {
          pendingInputSourceRef.current = null;
        }

        const isComposing =
          composingRef.current || e.nativeEvent.isComposing || e.key === 'Process';
        if (isComposing) return;

        if (isMentionOpenRef.current) {
          const candidates = mentionCandidatesRef.current;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            setActiveMentionIdx((idx) => (idx + 1) % candidates.length);
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopPropagation();
            setActiveMentionIdx(
              (idx) => (idx - 1 + candidates.length) % candidates.length
            );
            return;
          }
          if (
            (e.key === 'Enter' || e.key === 'Tab') &&
            !e.ctrlKey &&
            !e.metaKey &&
            !e.altKey
          ) {
            e.preventDefault();
            e.stopPropagation();
            const chosen =
              candidates[safeActiveMentionIdxRef.current] ?? candidates[0];
            if (chosen) {
              applyMentionCandidate(chosen);
            }
            return;
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            e.nativeEvent.stopImmediatePropagation();
            closeMention();
            return;
          }
        }

        if (selectionBarStateRef.current) {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            e.nativeEvent.stopImmediatePropagation();
            closeSelectionBar();
            return;
          }
          if (
            !e.ctrlKey &&
            !e.metaKey &&
            !e.altKey &&
            (e.key.length === 1 ||
              e.key === 'Backspace' ||
              e.key === 'Delete' ||
              e.key === 'Enter' ||
              e.key === 'Tab')
          ) {
            closeSelectionBar();
          }
        }

        if (
          autoIndent &&
          !readOnly &&
          e.key === 'Enter' &&
          !e.shiftKey &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey
        ) {
          e.preventDefault();
          const el = textareaRef.current;
          if (!el) return;

          const currentValue = valueRef.current;
          const start = el.selectionStart ?? currentValue.length;
          const end = el.selectionEnd ?? start;
          const prevScrollTop = el.scrollTop;
          const insertText = '\n\u3000\u3000';
          const nextValue =
            currentValue.slice(0, start) + insertText + currentValue.slice(end);
          const nextCaret = start + insertText.length;

          pendingInputSourceRef.current = null;
          onChangeRef.current(nextValue, { source: 'typing' });

          window.requestAnimationFrame(() => {
            const target = textareaRef.current;
            if (!target) return;
            target.setSelectionRange(nextCaret, nextCaret);
            target.scrollTop = prevScrollTop;
            if (typewriterModeRef.current) {
              alignCaretTypewriter(target);
            } else {
              ensureCaretVisible(target);
            }
          });
        }
      },
      [
        alignCaretTypewriter,
        applyMentionCandidate,
        autoIndent,
        closeMention,
        closeSelectionBar,
        ensureCaretVisible,
        markPendingInputSource,
        onSaveShortcut,
        readOnly,
      ]
    );

    const handleKeyUp = useCallback(
      (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        const isComposing =
          composingRef.current || e.nativeEvent.isComposing || e.key === 'Process';
        if (!isComposing) {
          if (!IGNORED_KEYUP_KEYS.has(e.key)) {
            syncMentionFromTextarea(e.currentTarget);
          }
          if (e.key !== 'Escape') {
            syncSelectionBarFromTextarea(e.currentTarget);
          }
        }
        scheduleTypewriterSync();
      },
      [scheduleTypewriterSync, syncMentionFromTextarea, syncSelectionBarFromTextarea]
    );

    const handleMouseDown = useCallback(() => {
      isMouseDownRef.current = true;
      pendingInputSourceRef.current = null;
      closeSelectionBar();
      const handleGlobalMouseUp = () => {
        if (!isMouseDownRef.current) return;
        isMouseDownRef.current = false;
        const el = textareaRef.current;
        if (el) {
          syncSelectionBarFromTextarea(el);
        }
      };
      window.addEventListener('mouseup', handleGlobalMouseUp, { once: true });
    }, [closeSelectionBar, syncSelectionBarFromTextarea]);

    const handleMouseUp = useCallback(
      (e: React.MouseEvent<HTMLTextAreaElement>) => {
        isMouseDownRef.current = false;
        if (!composingRef.current) {
          syncMentionFromTextarea(e.currentTarget);
          syncSelectionBarFromTextarea(e.currentTarget);
        }
      },
      [syncMentionFromTextarea, syncSelectionBarFromTextarea]
    );

    const handleSelect = useCallback(
      (e: React.SyntheticEvent<HTMLTextAreaElement>) => {
        if (!composingRef.current) {
          syncSelectionBarFromTextarea(e.currentTarget);
        }
      },
      [syncSelectionBarFromTextarea]
    );

    const handleClick = useCallback(
      (e: React.MouseEvent<HTMLTextAreaElement>) => {
        if (!composingRef.current) {
          syncMentionFromTextarea(e.currentTarget);
        }
        scheduleTypewriterSync();
      },
      [scheduleTypewriterSync, syncMentionFromTextarea]
    );

    const handleScroll = useCallback(() => {
      syncBackdrop();
      closeMention();
      closeSelectionBar();
    }, [closeMention, closeSelectionBar, syncBackdrop]);

    const handleBlur = useCallback(() => {
      isMouseDownRef.current = false;
      pendingInputSourceRef.current = null;
      closeMention();
      closeSelectionBar();
      onBlur?.();
    }, [closeMention, closeSelectionBar, onBlur]);

    const handleCompositionStart = useCallback(() => {
      composingRef.current = true;
      closeSelectionBar();
    }, [closeSelectionBar]);

    const handleCompositionEnd = useCallback(
      (e: React.CompositionEvent<HTMLTextAreaElement>) => {
        composingRef.current = false;
        syncMentionFromTextarea(e.currentTarget);
        scheduleTypewriterSync();
      },
      [scheduleTypewriterSync, syncMentionFromTextarea]
    );

    const selectedTrimmed = selectionBarState?.text.trim() ?? '';
    const showSearchPriorBtn = Boolean(
      onSearchPriorMentions && selectedTrimmed.length >= 1 && selectedTrimmed.length <= 24 && !selectedTrimmed.includes('\n')
    );
    const showQuickCharBtn = Boolean(
      onQuickCaptureCharacter && selectedTrimmed.length >= 1 && selectedTrimmed.length <= 16 && !selectedTrimmed.includes('\n')
    );
    const showQuickWorldBtn = Boolean(
      onQuickCaptureWorld && selectedTrimmed.length >= 1 && selectedTrimmed.length <= 20 && !selectedTrimmed.includes('\n')
    );
    const showQuickForeBtn = Boolean(
      onQuickCaptureForeshadowing && selectedTrimmed.length >= 2
    );
    const showQuickStateBtn = Boolean(
      onQuickCaptureStateChange && selectedTrimmed.length >= 2
    );

    const hasSecondarySelectionActions = Boolean(
      onSaveSelectionToInspiration ||
        onCutSelectionToInspiration ||
        (onInspectMatchedEntity && matchedSelectionEntity) ||
        showSearchPriorBtn ||
        showQuickCharBtn ||
        showQuickWorldBtn ||
        showQuickForeBtn ||
        showQuickStateBtn
    );

    return (
      <div
        className="flex-1 min-h-0 flex flex-col relative overflow-hidden"
        style={{ background: 'var(--bg-surface)' }}
      >
        {highlightEntities && underlineNodes && (
          <div
            ref={backdropRef}
            aria-hidden="true"
            className="pointer-events-none select-none absolute top-0 left-0 bottom-0 z-0 overflow-hidden font-serif-editorial whitespace-pre-wrap break-words"
            style={{
              paddingTop: '36px',
              paddingBottom: typewriterMode ? '45vh' : '25vh',
              paddingInline: `max(clamp(16px, 4.5%, 24px), calc((100% - ${resolvedMaxWidth}px) / 2))`,
              fontSize: 'var(--editor-font-size, 16px)',
              lineHeight: 'var(--editor-line-height, 1.85)',
              color: 'transparent',
              boxSizing: 'border-box',
            }}
          >
            {underlineNodes}
          </div>
        )}
        <textarea
          ref={textareaRef}
          value={value}
          onBeforeInput={handleBeforeInput}
          onPaste={handlePaste}
          onDrop={handleDrop}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onKeyUp={handleKeyUp}
          onMouseDown={handleMouseDown}
          onMouseUp={handleMouseUp}
          onSelect={handleSelect}
          onClick={handleClick}
          onScroll={handleScroll}
          onBlur={handleBlur}
          onCompositionStart={handleCompositionStart}
          onCompositionEnd={handleCompositionEnd}
          placeholder={placeholder}
          readOnly={readOnly}
          className="relative z-10 w-full h-full flex-1 min-h-0 resize-none border-0 outline-none overflow-y-auto bg-transparent font-serif-editorial placeholder:text-[var(--text-faint)]"
          style={{
            paddingTop: '36px',
            paddingBottom: typewriterMode ? '45vh' : '25vh',
            paddingInline: `max(clamp(16px, 4.5%, 24px), calc((100% - ${resolvedMaxWidth}px) / 2))`,
            fontSize: 'var(--editor-font-size, 16px)',
            lineHeight: 'var(--editor-line-height, 1.85)',
            color: 'var(--text-ink)',
            caretColor: 'var(--accent-indigo)',
          }}
        />
        <div
          ref={mirrorRef}
          aria-hidden="true"
          className="pointer-events-none select-none invisible absolute top-0 left-0 -z-10 overflow-hidden"
        >
          <span data-caret-prefix="" />
          <span data-caret-marker="">{'\u200b'}</span>
        </div>

        {selectionBarState &&
          !readOnly &&
          !mentionState &&
          createPortal(
            <div
              ref={selectionBarRef}
              role="toolbar"
              aria-label={tr('选中文字快捷操作', 'Selection quick actions')}
              onMouseDown={(e) => e.preventDefault()}
              className="fixed z-[124] inline-flex flex-wrap items-center gap-0.5 px-1.5 py-1 rounded-xl border pointer-events-auto select-none"
              style={{
                left: selectionBarState.position.left,
                ...(selectionBarState.position.placement === 'above'
                  ? { bottom: selectionBarState.position.bottom }
                  : { top: selectionBarState.position.top }),
                maxWidth: selectionBarState.position.maxWidth,
                background: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                boxShadow: 'var(--shadow-float)',
                color: 'var(--text-ink)',
              }}
            >
              <button
                type="button"
                title={tr('套中文弯引号 “ ”', 'Wrap with curly quotes “ ”')}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => wrapSelection('“', '”')}
                className="px-2 py-1 rounded-lg text-[12.5px] font-serif-editorial font-medium leading-none cursor-pointer transition hover:bg-[var(--bg-subtle)]"
                style={{ color: 'var(--text-ink)' }}
              >
                “ ”
              </button>
              <button
                type="button"
                title={tr('套直角引号 「 」', 'Wrap with corner brackets 「 」')}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => wrapSelection('「', '」')}
                className="px-2 py-1 rounded-lg text-[12.5px] font-serif-editorial font-medium leading-none cursor-pointer transition hover:bg-[var(--bg-subtle)]"
                style={{ color: 'var(--text-ink)' }}
              >
                「 」
              </button>
              <button
                type="button"
                title={tr('加粗 ** **', 'Bold ** **')}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => wrapSelection('**', '**')}
                className="px-2 py-1 rounded-lg text-[12.5px] font-bold leading-none cursor-pointer transition hover:bg-[var(--bg-subtle)]"
                style={{ color: 'var(--text-ink)' }}
              >
                B
              </button>

              {hasSecondarySelectionActions && (
                <span
                  aria-hidden="true"
                  className="w-px h-3.5 mx-1 shrink-0"
                  style={{ background: 'var(--border-ink)' }}
                />
              )}

              {onSaveSelectionToInspiration && (
                <button
                  type="button"
                  title={tr(
                    '将选中段落存入灵感库（正文不变）',
                    'Save selected text to inspiration (keep manuscript)'
                  )}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleSaveSelectionToInspiration}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-medium leading-none cursor-pointer transition hover:bg-[var(--bg-subtle)]"
                  style={{ color: 'var(--text-ink)' }}
                >
                  <Lightbulb
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: 'var(--accent-indigo)' }}
                  />
                  <span>{tr('存灵感', 'Save Idea')}</span>
                </button>
              )}

              {onCutSelectionToInspiration && (
                <button
                  type="button"
                  title={tr(
                    '存入灵感库并从正文删除',
                    'Save to inspiration and cut from manuscript'
                  )}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleCutSelectionToInspiration}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-medium leading-none cursor-pointer transition hover:bg-[var(--bg-subtle)]"
                  style={{ color: 'var(--text-ink)' }}
                >
                  <Scissors
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <span>{tr('剪进灵感', 'Cut to Idea')}</span>
                </button>
              )}

              {onInspectMatchedEntity && matchedSelectionEntity && (
                <button
                  type="button"
                  title={tr(
                    `查看档案：${matchedSelectionEntity.label}`,
                    `Inspect entry: ${matchedSelectionEntity.label}`
                  )}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleInspectMatchedEntity}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-medium leading-none cursor-pointer transition whitespace-nowrap"
                  style={{
                    background: 'var(--accent-indigo-soft)',
                    color: 'var(--accent-indigo)',
                  }}
                >
                  <Search className="w-3.5 h-3.5 shrink-0" />
                  <span>{tr('查词条', 'Inspect')}</span>
                </button>
              )}

              {showSearchPriorBtn && (
                <button
                  type="button"
                  title={tr(
                    `在前面章节检索「${selectedTrimmed}」`,
                    `Search prior chapters for "${selectedTrimmed}"`
                  )}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleSearchPriorMentionsClick}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-medium leading-none cursor-pointer transition hover:bg-[var(--bg-subtle)] whitespace-nowrap"
                  style={{ color: 'var(--text-ink)' }}
                >
                  <Search className="w-3 h-3 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
                  <span>{tr('查前文', 'History')}</span>
                </button>
              )}

              {(showQuickCharBtn || showQuickWorldBtn || showQuickForeBtn || showQuickStateBtn) && (
                <span
                  aria-hidden="true"
                  className="w-px h-3.5 mx-0.5 shrink-0"
                  style={{ background: 'var(--border-ink)' }}
                />
              )}

              {showQuickCharBtn && (
                <button
                  type="button"
                  title={tr(
                    '不打断写作，静默建角色草稿（带当前语境句）',
                    'Silently create draft character with context sentence'
                  )}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleQuickCaptureCharacterClick}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-medium leading-none cursor-pointer transition hover:bg-[var(--bg-subtle)] whitespace-nowrap"
                  style={{ color: 'var(--text-ink)' }}
                >
                  <UserPlus className="w-3 h-3 shrink-0" style={{ color: 'var(--accent-sage)' }} />
                  <span>{tr('人物', 'Cast')}</span>
                </button>
              )}

              {showQuickWorldBtn && (
                <button
                  type="button"
                  title={tr(
                    '不打断写作，静默存设定草稿（带当前语境句）',
                    'Silently create draft world entry with context sentence'
                  )}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleQuickCaptureWorldClick}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-medium leading-none cursor-pointer transition hover:bg-[var(--bg-subtle)] whitespace-nowrap"
                  style={{ color: 'var(--text-ink)' }}
                >
                  <BookOpen className="w-3 h-3 shrink-0" style={{ color: 'var(--accent-amber)' }} />
                  <span>{tr('设定', 'Lore')}</span>
                </button>
              )}

              {showQuickForeBtn && (
                <button
                  type="button"
                  title={tr(
                    '不打断写作，静默记为待回收伏笔（自动挂当前情节）',
                    'Silently create open foreshadowing linked to current plot'
                  )}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleQuickCaptureForeshadowingClick}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-medium leading-none cursor-pointer transition hover:bg-[var(--bg-subtle)] whitespace-nowrap"
                  style={{ color: 'var(--text-ink)' }}
                >
                  <Flag className="w-3 h-3 shrink-0" style={{ color: 'var(--accent-vermilion)' }} />
                  <span>{tr('伏笔', 'Clue')}</span>
                </button>
              )}

              {showQuickStateBtn && (
                <button
                  type="button"
                  title={tr(
                    '不打断写作，快速记入人物或设定词条的状态变动',
                    'Quickly log a character or world lore state change'
                  )}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleQuickCaptureStateChangeClick}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-medium leading-none cursor-pointer transition hover:bg-[var(--bg-subtle)] whitespace-nowrap"
                  style={{ color: 'var(--text-ink)' }}
                >
                  <Activity className="w-3 h-3 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
                  <span>{tr('变动', 'Delta')}</span>
                </button>
              )}
            </div>,
            selectionBarState.container
          )}

        {isMentionOpen &&
          mentionState &&
          createPortal(
            <div
              role="listbox"
              aria-label={tr(
                '人名与设定快捷补全',
                'Character & world autocomplete'
              )}
              className="fixed z-[130] rounded-xl border overflow-hidden flex flex-col pointer-events-auto"
              style={{
                left: mentionState.position.left,
                ...(mentionState.position.placement === 'above'
                  ? { bottom: mentionState.position.bottom }
                  : { top: mentionState.position.top }),
                width: mentionState.position.width,
                maxHeight: mentionState.position.maxHeight,
                background: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                boxShadow: 'var(--shadow-float)',
                color: 'var(--text-ink)',
              }}
            >
              <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-0.5">
                {mentionCandidates.map((cand, idx) => {
                  const isActive = idx === safeActiveMentionIdx;
                  return (
                    <button
                      key={`${cand.kind}-${cand.id}`}
                      ref={(node) => {
                        mentionItemRefs.current[idx] = node;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        applyMentionCandidate(cand);
                      }}
                      onMouseEnter={() => setActiveMentionIdx(idx)}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left cursor-pointer transition"
                      style={{
                        background: isActive
                          ? 'var(--accent-indigo-soft)'
                          : 'transparent',
                        color: isActive
                          ? 'var(--accent-indigo)'
                          : 'var(--text-ink)',
                      }}
                    >
                      <span className="min-w-0 flex-1 flex items-center gap-2">
                        {cand.kind === 'character' ? (
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ background: cand.color }}
                          />
                        ) : (
                          <BookOpen
                            className="w-3.5 h-3.5 shrink-0"
                            style={{
                              color: isActive
                                ? 'var(--accent-indigo)'
                                : 'var(--text-muted)',
                            }}
                          />
                        )}
                        <span
                          className={
                            cand.subLabel
                              ? 'font-serif-editorial font-medium text-[13.5px] leading-snug truncate shrink-0 max-w-[148px]'
                              : 'font-serif-editorial font-medium text-[13.5px] leading-snug truncate min-w-0 flex-1'
                          }
                        >
                          {cand.label}
                        </span>
                        {cand.subLabel && (
                          <span
                            className="text-[12px] leading-snug truncate min-w-0 flex-1"
                            style={{ color: 'var(--text-faint)' }}
                          >
                            {cand.subLabel}
                          </span>
                        )}
                      </span>
                      {cand.inChapter && (
                        <span
                          className="px-1.5 py-0.5 rounded-full text-[11px] font-medium leading-none shrink-0"
                          style={{
                            background: 'var(--accent-indigo-soft)',
                            color: 'var(--accent-indigo)',
                          }}
                        >
                          {tr('本章', 'Chapter')}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div
                className="px-2.5 py-1.5 border-t text-[11px] leading-snug shrink-0 select-none truncate"
                style={{
                  borderColor: 'var(--border-ink)',
                  background: 'var(--bg-canvas)',
                  color: 'var(--text-faint)',
                }}
              >
                {tr(
                  '@ 插入纯文本 · [[ 插入双链 · ↑↓ 选择 · Enter 确认',
                  '@ Plain text · [[ Wikilink · ↑↓ Select · Enter Confirm'
                )}
              </div>
            </div>,
            mentionState.container
          )}
      </div>
    );
  }
);

ManuscriptEditorSurfaceBase.displayName = 'ManuscriptEditorSurface';

export const ManuscriptEditorSurface = React.memo(ManuscriptEditorSurfaceBase);
