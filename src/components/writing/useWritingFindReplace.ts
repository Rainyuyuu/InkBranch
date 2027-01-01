import { useCallback, useEffect, useMemo, useState } from 'react';
import { findAllMatches, replaceAllMatches } from '../../lib/webnovelFormat';
import type { ManuscriptChangeMeta, ManuscriptEditorHandle } from './ManuscriptEditorSurface';

export interface UseWritingFindReplaceParams {
  body: string;
  bodyRef: React.MutableRefObject<string>;
  editorRef: React.MutableRefObject<ManuscriptEditorHandle | null>;
  handleChangeSurfaceMode: (mode: 'edit' | 'preview') => void;
  handleBodyChange: (nextBody: string, meta?: ManuscriptChangeMeta) => void;
  setCopyMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setAaMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setSpeedDashboardOpen: React.Dispatch<React.SetStateAction<boolean>>;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  tr: (zh: string, en: string) => string;
}

export function useWritingFindReplace({
  body,
  bodyRef,
  editorRef,
  handleChangeSurfaceMode,
  handleBodyChange,
  setCopyMenuOpen,
  setAaMenuOpen,
  setSpeedDashboardOpen,
  notify,
  tr,
}: UseWritingFindReplaceParams) {
  const [findOpen, setFindOpen] = useState(false);
  const [findShowReplace, setFindShowReplace] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [findCaseSensitive, setFindCaseSensitive] = useState(false);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [findFocusTrigger, setFindFocusTrigger] = useState(0);

  const findMatches = useMemo(
    () =>
      findOpen && findQuery
        ? findAllMatches(body, findQuery, findCaseSensitive)
        : [],
    [body, findCaseSensitive, findOpen, findQuery]
  );

  const safeActiveMatchIdx =
    findMatches.length > 0 ? Math.min(activeMatchIdx, findMatches.length - 1) : -1;

  useEffect(() => {
    if (!findOpen || !findQuery) {
      setActiveMatchIdx(0);
      return;
    }
    setActiveMatchIdx(0);
    const matches = findAllMatches(bodyRef.current, findQuery, findCaseSensitive);
    if (matches.length > 0) {
      const first = matches[0];
      window.requestAnimationFrame(() => {
        editorRef.current?.selectRangeAndScroll(first.start, first.end);
      });
    }
  }, [findOpen, findQuery, findCaseSensitive, bodyRef, editorRef]);

  const handleToggleFindBar = useCallback(() => {
    if (findOpen) {
      setFindOpen(false);
    } else {
      handleChangeSurfaceMode('edit');
      setCopyMenuOpen(false);
      setAaMenuOpen(false);
      setSpeedDashboardOpen(false);
      setFindOpen(true);
      setFindFocusTrigger((n) => n + 1);
    }
  }, [findOpen, handleChangeSurfaceMode, setCopyMenuOpen, setAaMenuOpen, setSpeedDashboardOpen]);

  const handleFindNext = useCallback(() => {
    if (findMatches.length === 0) return;
    const nextIdx =
      safeActiveMatchIdx >= 0 ? (safeActiveMatchIdx + 1) % findMatches.length : 0;
    const match = findMatches[nextIdx];
    setActiveMatchIdx(nextIdx);
    editorRef.current?.selectRangeAndScroll(match.start, match.end);
  }, [findMatches, safeActiveMatchIdx, editorRef]);

  const handleFindPrev = useCallback(() => {
    if (findMatches.length === 0) return;
    const prevIdx =
      safeActiveMatchIdx >= 0
        ? (safeActiveMatchIdx - 1 + findMatches.length) % findMatches.length
        : findMatches.length - 1;
    const match = findMatches[prevIdx];
    setActiveMatchIdx(prevIdx);
    editorRef.current?.selectRangeAndScroll(match.start, match.end);
  }, [findMatches, safeActiveMatchIdx, editorRef]);

  const handleReplaceCurrent = useCallback(() => {
    if (findMatches.length === 0 || safeActiveMatchIdx < 0) return;
    const current = findMatches[safeActiveMatchIdx];
    const nextPreview =
      body.slice(0, current.start) + replaceText + body.slice(current.end);
    const nextMatches = findAllMatches(nextPreview, findQuery, findCaseSensitive);
    const searchFrom = current.start + replaceText.length;
    let nextIdx = nextMatches.findIndex((m) => m.start >= searchFrom);
    if (nextIdx === -1) nextIdx = 0;

    editorRef.current?.replaceRange(current.start, current.end, replaceText);
    setActiveMatchIdx(nextIdx);
    if (nextMatches[nextIdx]) {
      const targetMatch = nextMatches[nextIdx];
      window.requestAnimationFrame(() => {
        editorRef.current?.selectRangeAndScroll(targetMatch.start, targetMatch.end);
      });
    }
  }, [body, findCaseSensitive, findMatches, findQuery, replaceText, safeActiveMatchIdx, editorRef]);

  const handleReplaceAll = useCallback(() => {
    if (!findQuery) return;
    const { nextText, count } = replaceAllMatches(
      body,
      findQuery,
      replaceText,
      findCaseSensitive
    );
    if (count === 0) return;
    handleBodyChange(nextText, { source: 'programmatic' });
    setActiveMatchIdx(0);
    notify(tr(`已替换 ${count} 处`, `Replaced ${count} matches`), 'success');
  }, [body, findCaseSensitive, findQuery, handleBodyChange, notify, replaceText, tr]);

  const handleCloseFindBar = useCallback(() => {
    setFindOpen(false);
  }, []);

  const handleToggleFindReplaceRow = useCallback(() => {
    setFindShowReplace((v) => !v);
  }, []);

  const handleToggleFindCaseSensitive = useCallback(() => {
    setFindCaseSensitive((v) => !v);
  }, []);

  return {
    findOpen,
    setFindOpen,
    findShowReplace,
    setFindShowReplace,
    findQuery,
    setFindQuery,
    replaceText,
    setReplaceText,
    findCaseSensitive,
    findMatches,
    safeActiveMatchIdx,
    findFocusTrigger,
    setFindFocusTrigger,
    handleToggleFindBar,
    handleFindNext,
    handleFindPrev,
    handleReplaceCurrent,
    handleReplaceAll,
    handleCloseFindBar,
    handleToggleFindReplaceRow,
    handleToggleFindCaseSensitive,
  };
}
