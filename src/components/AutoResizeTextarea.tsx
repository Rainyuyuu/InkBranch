import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useSettings } from '../store/SettingsContext';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function parsePx(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function findScrollableAncestor(el: HTMLElement): HTMLElement | null {
  let parent = el.parentElement;
  while (parent) {
    const { overflowY } = window.getComputedStyle(parent);
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      parent.scrollHeight > parent.clientHeight
    ) {
      return parent;
    }
    parent = parent.parentElement;
  }
  return null;
}

export interface UseAutoResizeTextareaOptions {
  value?: React.TextareaHTMLAttributes<HTMLTextAreaElement>['value'];
  minRows?: number;
  maxHeight?: number;
}

/**
 * Synchronously measures and resizes a <textarea> to fit its full content without
 * internal scrollbar truncation, visual flicker, or outer scroll jumps.
 */
export function useAutoResizeTextarea(
  ref: React.RefObject<HTMLTextAreaElement | null>,
  { value, minRows = 2, maxHeight }: UseAutoResizeTextareaOptions = {}
): () => void {
  const { settings } = useSettings();
  const lastWidthRef = useRef<number>(0);

  const effectiveMinRows = Math.max(1, minRows);

  const recalculate = useCallback(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined') return;

    // Guard against hidden tabs / collapsed panels where clientWidth is 0
    const width = el.clientWidth;
    if (width === 0) return;
    lastWidthRef.current = width;

    const cs = window.getComputedStyle(el);
    const fontSize = parsePx(cs.fontSize) || 14;
    const parsedLineHeight =
      cs.lineHeight === 'normal' ? Number.NaN : Number.parseFloat(cs.lineHeight);
    const lineHeight =
      Number.isFinite(parsedLineHeight) && parsedLineHeight > 0
        ? parsedLineHeight
        : fontSize * 1.625;
    const paddingY = parsePx(cs.paddingTop) + parsePx(cs.paddingBottom);
    const borderY = parsePx(cs.borderTopWidth) + parsePx(cs.borderBottomWidth);

    const minH = Math.ceil(lineHeight * effectiveMinRows + paddingY + borderY);

    // Lock nearest scrollable ancestor (and self scrollTop when maxHeight is active)
    const scrollParent = findScrollableAncestor(el);
    const savedParentScrollTop = scrollParent ? scrollParent.scrollTop : 0;
    const savedSelfScrollTop = el.scrollTop;

    el.classList.add('inkbranch-autoresize', 'inkbranch-autoresize-measuring');
    el.classList.remove('inkbranch-autoresize-scroll');

    const contentH = Math.ceil(el.scrollHeight + borderY);
    const targetH = Math.max(minH, contentH);

    el.classList.remove('inkbranch-autoresize-measuring');
    if (typeof maxHeight === 'number' && maxHeight > 0 && targetH > maxHeight) {
      el.style.setProperty('--inkbranch-autoresize-height', `${maxHeight}px`);
      el.classList.add('inkbranch-autoresize-scroll');
      el.scrollTop = savedSelfScrollTop;
    } else {
      el.style.setProperty('--inkbranch-autoresize-height', `${targetH}px`);
      el.classList.remove('inkbranch-autoresize-scroll');
    }

    if (scrollParent) {
      scrollParent.scrollTop = savedParentScrollTop;
    }
  }, [ref, effectiveMinRows, maxHeight]);

  // Synchronous pre-paint measurement on value, bounds, or typography/theme changes
  useIsomorphicLayoutEffect(() => {
    recalculate();
  }, [
    recalculate,
    value,
    settings.fontSize,
    settings.fontStyle,
    settings.themePreset,
    settings.editorFontSize,
    settings.editorLineHeight,
  ]);

  // Width-deduplicated ResizeObserver (handles Obsidian split panes, window resize, hidden->visible tabs)
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const ro = new ResizeObserver(() => {
      const currentEl = ref.current;
      if (!currentEl) return;
      const width = currentEl.clientWidth;
      if (width === 0) {
        // Reset so becoming visible again at the same width still triggers recalculation
        lastWidthRef.current = 0;
        return;
      }
      if (Math.abs(width - lastWidthRef.current) > 0.5) {
        lastWidthRef.current = width;
        recalculate();
      }
    });

    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, recalculate]);

  // Recalculate once custom webfonts finish loading, if supported
  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts) return;
    let cancelled = false;
    void document.fonts.ready.then(() => {
      if (!cancelled) recalculate();
    });
    return () => {
      cancelled = true;
    };
  }, [recalculate]);

  return recalculate;
}

export interface AutoResizeTextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  minRows?: number;
  maxHeight?: number;
}

export const AutoResizeTextarea = React.forwardRef<
  HTMLTextAreaElement,
  AutoResizeTextareaProps
>(({ minRows, maxHeight, rows, className = '', onInput, value, ...rest }, forwardedRef) => {
  const innerRef = useRef<HTMLTextAreaElement | null>(null);
  const effectiveMinRows = minRows ?? rows ?? 2;

  const setRefs = useCallback(
    (node: HTMLTextAreaElement | null) => {
      innerRef.current = node;
      if (typeof forwardedRef === 'function') {
        forwardedRef(node);
      } else if (forwardedRef) {
        forwardedRef.current = node;
      }
    },
    [forwardedRef]
  );

  const recalculate = useAutoResizeTextarea(innerRef, {
    value,
    minRows: effectiveMinRows,
    maxHeight,
  });

  const trimmedClass = className.trim();
  const hasLeading = /\bleading-/.test(trimmedClass);
  const hasResizeNone = /\bresize-none\b/.test(trimmedClass);
  const mergedClassName = [
    trimmedClass,
    hasResizeNone ? '' : 'resize-none',
    hasLeading ? '' : 'leading-relaxed',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <textarea
      ref={setRefs}
      rows={effectiveMinRows}
      value={value}
      onInput={(e) => {
        recalculate();
        onInput?.(e);
      }}
      className={mergedClassName}
      {...rest}
    />
  );
});

AutoResizeTextarea.displayName = 'AutoResizeTextarea';
