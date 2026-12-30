import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Dices,
  FileText,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { getObsidianHost } from '../../lib/hostBridge';
import {
  NAME_GENRES,
  createDefaultBookNamePrefs,
  generateCharacterNames,
  loadBookNamePrefs,
  loadSavedNamePool,
  parseCustomNameBankText,
  saveBookNamePrefs,
  saveSavedNamePool,
  type BookNameGeneratorPrefs,
  type CustomBankMode,
  type FixedGivenPos,
  type GeneratedNameCandidate,
  type NameEra,
  type NameFusionMode,
  type NameGender,
  type NameGenreId,
  type NameLengthMode,
  type NameMood,
  type ParsedCustomNameBank,
} from '../../lib/nameGenerator';
import { useI18n } from '../../store/SettingsContext';
import type { Character } from '../../types/novel';

export interface CharacterNameGeneratorModalProps {
  open: boolean;
  mode: 'pick' | 'create';
  bookId: string;
  existingCharacters: Character[];
  /** 当前正在编辑的角色（mode='pick' 时显示目标提示，mode='create' + 派生同族时带入阵营与锁姓） */
  targetCharacterName?: string;
  initialFaction?: string;
  initialFixedSurname?: string;
  initialIncludeAlias?: boolean;
  onClose: () => void;
  /** mode='pick'：选中一个名字填入当前角色 */
  onPickName?: (candidate: { name: string; alias?: string; applyAlias: boolean }) => void;
  /** mode='create'：新建单个或批量新建多个角色 */
  onCreateCharacters?: (
    items: Array<{ name: string; alias?: string; faction?: string; applyAlias: boolean }>
  ) => void;
}

const BATCH_SIZE = 8;
const MAX_HISTORY = 12;

const GENDER_OPTIONS: Array<{ id: NameGender; zh: string; en: string }> = [
  { id: 'any', zh: '不限', en: 'Any' },
  { id: 'male', zh: '男', en: 'Male' },
  { id: 'female', zh: '女', en: 'Female' },
  { id: 'neutral', zh: '中性', en: 'Neutral' },
];

const MOOD_OPTIONS: Array<{ id: NameMood; zh: string; en: string }> = [
  { id: 'any', zh: '不限', en: 'Any' },
  { id: 'everyday', zh: '烟火日常', en: 'Everyday' },
  { id: 'scholar', zh: '书卷温润', en: 'Scholarly' },
  { id: 'aloof', zh: '清冷孤傲', en: 'Aloof' },
  { id: 'sharp', zh: '锋锐凌厉', en: 'Sharp' },
  { id: 'eerie', zh: '诡谲暗黑', en: 'Eerie' },
];

const ERA_OPTIONS: Array<{ id: NameEra; zh: string; en: string }> = [
  { id: 'any', zh: '不限', en: 'Any' },
  { id: 'youth', zh: '青年', en: 'Youth' },
  { id: 'adult', zh: '中年', en: 'Adult' },
  { id: 'elder', zh: '长辈', en: 'Elder' },
];

const LENGTH_OPTIONS: Array<{ id: NameLengthMode; zh: string; en: string }> = [
  { id: 'auto', zh: '自动', en: 'Auto' },
  { id: 'short', zh: '短名', en: 'Short' },
  { id: 'full', zh: '全名', en: 'Full' },
  { id: 'compound', zh: '复姓优先', en: 'Compound' },
];

const FIXED_POS_OPTIONS: Array<{ id: FixedGivenPos; zh: string; en: string }> = [
  { id: 'any', zh: '任意', en: 'Any' },
  { id: 'first', zh: '中间', en: 'Middle' },
  { id: 'last', zh: '尾字', en: 'Last' },
];

function getObscurityLabel(val: number, tr: (zh: string, en: string) => string): string {
  if (val < 34) return tr('寻常自然', 'Common');
  if (val <= 67) return tr('平衡耐看', 'Balanced');
  return tr('雅致小众', 'Literary');
}

function countCustomBankTokens(bank: ParsedCustomNameBank | undefined): number {
  if (!bank) return 0;
  return (
    bank.surnames.length +
    bank.givenAny.length +
    bank.givenMale.length +
    bank.givenFemale.length +
    bank.aliases.length +
    bank.fullNames.length
  );
}

interface PillSwitchProps {
  checked: boolean;
  onToggle: (next: boolean) => void;
  label: string;
  compact?: boolean;
}

const PillSwitch: React.FC<PillSwitchProps> = ({ checked, onToggle, label, compact }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onToggle(!checked)}
    className={`inline-flex items-center gap-2 cursor-pointer whitespace-nowrap rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-indigo)] ${
      compact ? 'py-0.5 px-1' : 'py-1 px-1'
    }`}
    style={{ color: 'var(--text-ink)' }}
  >
    <span
      aria-hidden="true"
      className={`relative inline-flex items-center shrink-0 rounded-full transition-colors duration-200 ${
        compact ? 'w-7 h-4' : 'w-8 h-[18px]'
      }`}
      style={{
        background: checked ? 'var(--accent-indigo)' : 'var(--border-strong)',
      }}
    >
      <span
        className={`block rounded-full bg-white shadow-sm transition-transform duration-200 ease-out ${
          compact ? 'w-3 h-3' : 'w-3.5 h-3.5'
        }`}
        style={{
          transform: checked ? `translateX(${compact ? 14 : 16}px)` : 'translateX(2px)',
        }}
      />
    </span>
    <span className={compact ? 'text-[11px] font-medium' : 'text-[11.5px] font-medium'}>
      {label}
    </span>
  </button>
);

interface RaritySliderProps {
  value: number;
  ariaLabel: string;
  valueText: string;
  onChange: (value: number) => void;
  onCommit?: (value: number) => void;
}

const RaritySlider: React.FC<RaritySliderProps> = ({
  value,
  ariaLabel,
  valueText,
  onChange,
  onCommit,
}) => {
  const clamped = Math.min(100, Math.max(0, value));
  const ratio = clamped / 100;
  const thumbCenter = `calc(8px + (100% - 16px) * ${ratio})`;

  return (
    <div className="relative flex-1 h-7 flex items-center min-w-[96px]">
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={clamped}
        aria-label={ariaLabel}
        aria-valuetext={valueText}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={(e) => onCommit?.(Number(e.currentTarget.value))}
        onKeyUp={(e) => {
          if (
            e.key === 'ArrowLeft' ||
            e.key === 'ArrowRight' ||
            e.key === 'ArrowUp' ||
            e.key === 'ArrowDown' ||
            e.key === 'Home' ||
            e.key === 'End'
          ) {
            onCommit?.(Number(e.currentTarget.value));
          }
        }}
        className="peer absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 m-0 p-0"
        style={{
          WebkitAppearance: 'none',
          appearance: 'none',
          margin: 0,
          padding: 0,
        }}
      />
      {/* Explicit rounded rail + filled progress (always visible under Obsidian themes) */}
      <div
        aria-hidden="true"
        className="relative w-full h-1.5 rounded-full overflow-hidden pointer-events-none"
        style={{
          background: 'var(--bg-subtle)',
          border: '1px solid var(--border-ink)',
          boxShadow: 'inset 0 1px 1.5px rgba(0, 0, 0, 0.08)',
        }}
      >
        <div
          className="absolute inset-y-0 left-0 rounded-full"
          style={{
            width: thumbCenter,
            background: 'var(--accent-indigo)',
          }}
        />
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-white border-2 shadow-sm transition-transform duration-150 peer-hover:scale-110 peer-active:scale-110 peer-focus-visible:scale-110 peer-focus-visible:ring-4 peer-focus-visible:ring-[var(--accent-indigo-soft)]"
        style={{
          left: thumbCenter,
          borderColor: 'var(--accent-indigo)',
          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.22)',
        }}
      />
    </div>
  );
};

export const CharacterNameGeneratorModal: React.FC<CharacterNameGeneratorModalProps> = ({
  open,
  mode,
  bookId,
  existingCharacters,
  targetCharacterName,
  initialFaction,
  initialFixedSurname,
  initialIncludeAlias,
  onClose,
  onPickName,
  onCreateCharacters,
}) => {
  const { tr, isEn } = useI18n();
  const obsHost = useMemo(() => (open ? getObsidianHost() : undefined), [open]);

  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const [prefs, setPrefs] = useState<BookNameGeneratorPrefs>(() => createDefaultBookNamePrefs());
  const [fusionEnabled, setFusionEnabled] = useState(false);
  const [fixedSurname, setFixedSurname] = useState('');
  const [fixedGivenChar, setFixedGivenChar] = useState('');
  const [fixedGivenPos, setFixedGivenPos] = useState<FixedGivenPos>('any');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showCustomText, setShowCustomText] = useState(false);
  const [showPool, setShowPool] = useState(false);
  const [applyAlias, setApplyAlias] = useState(false);

  const [candidates, setCandidates] = useState<GeneratedNameCandidate[]>([]);
  const [history, setHistory] = useState<GeneratedNameCandidate[][]>([]);
  const [savedPool, setSavedPool] = useState<GeneratedNameCandidate[]>([]);

  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [factionPresetApplied, setFactionPresetApplied] = useState(false);

  const [vaultNotes, setVaultNotes] = useState<Array<{ path: string; basename: string }>>([]);
  const [noteLoadError, setNoteLoadError] = useState('');
  const [noteLoading, setNoteLoading] = useState(false);

  const existingCharsRef = useRef(existingCharacters);
  existingCharsRef.current = existingCharacters;
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const candidatesRef = useRef(candidates);
  candidatesRef.current = candidates;

  const coreGenres = useMemo(() => NAME_GENRES.filter((g) => g.group === 'core'), []);
  const specialtyGenres = useMemo(() => NAME_GENRES.filter((g) => g.group === 'specialty'), []);
  const primaryGenreId = prefs.genres[0] ?? 'modern';
  const secondaryGenreId = prefs.genres[1];
  const primaryMeta = useMemo(
    () => NAME_GENRES.find((g) => g.id === primaryGenreId) ?? NAME_GENRES[0],
    [primaryGenreId]
  );

  const parsedCustomBank = useMemo<ParsedCustomNameBank | undefined>(() => {
    const raw = prefs.customBankText ?? '';
    if (!raw.trim()) return undefined;
    return parseCustomNameBankText(raw);
  }, [prefs.customBankText]);

  const customTokenCount = useMemo(
    () => countCustomBankTokens(parsedCustomBank),
    [parsedCustomBank]
  );

  const savedNameSet = useMemo(
    () => new Set(savedPool.map((item) => item.name)),
    [savedPool]
  );

  const hasAdvancedActive = useMemo(() => {
    return (
      prefs.mood !== 'any' ||
      (prefs.genres.includes('modern') && prefs.era !== 'any') ||
      prefs.lengthMode !== 'auto' ||
      prefs.includeAlias ||
      Boolean(fixedSurname.trim()) ||
      Boolean(fixedGivenChar.trim()) ||
      customTokenCount > 0
    );
  }, [prefs, fixedSurname, fixedGivenChar, customTokenCount]);

  // Helper to generate names from explicit settings
  const runGenerate = useCallback(
    (
      nextPrefs: BookNameGeneratorPrefs,
      surname: string,
      givenChar: string,
      givenPos: FixedGivenPos,
      bankOverride?: ParsedCustomNameBank
    ) => {
      const bank =
        bankOverride !== undefined
          ? bankOverride
          : nextPrefs.customBankText?.trim()
            ? parseCustomNameBankText(nextPrefs.customBankText)
            : undefined;
      return generateCharacterNames(
        {
          genres: nextPrefs.genres,
          fusionMode: nextPrefs.fusionMode,
          gender: nextPrefs.gender,
          mood: nextPrefs.mood,
          era: nextPrefs.era,
          obscurity: nextPrefs.obscurity,
          lengthMode: nextPrefs.lengthMode,
          includeAlias: nextPrefs.includeAlias,
          fixedSurname: surname,
          fixedGivenChar: givenChar,
          fixedGivenPos: givenPos,
          customBank: bank,
          customBankMode: nextPrefs.customBankMode,
          count: BATCH_SIZE,
        },
        existingCharsRef.current
      );
    },
    []
  );

  // Persist helper (also updates faction preset when initialFaction is set)
  const persistPrefs = useCallback(
    (next: BookNameGeneratorPrefs, surnameForPreset?: string) => {
      let toSave = next;
      const factionKey = initialFaction?.trim();
      if (factionKey) {
        const prevPresets = next.factionPresets ?? {};
        const prevEntry = prevPresets[factionKey] ?? {};
        toSave = {
          ...next,
          factionPresets: {
            ...prevPresets,
            [factionKey]: {
              ...prevEntry,
              genres: next.genres,
              fusionMode: next.fusionMode,
              mood: next.mood,
              obscurity: next.obscurity,
              ...(surnameForPreset !== undefined ? { fixedSurname: surnameForPreset } : {}),
            },
          },
        };
      }
      saveBookNamePrefs(bookId, toSave);
      return toSave;
    },
    [bookId, initialFaction]
  );

  // Mount portal target and hydrate on open
  useEffect(() => {
    if (!open) return;
    const container =
      (document.querySelector('.inkbranch-obsidian-root') as HTMLElement | null) ?? document.body;
    setPortalTarget(container);

    const loaded = loadBookNamePrefs(bookId);
    const factionKey = initialFaction?.trim();
    const factionPreset = factionKey ? loaded.factionPresets?.[factionKey] : undefined;

    const merged: BookNameGeneratorPrefs = {
      ...loaded,
      ...(factionPreset?.genres?.length ? { genres: factionPreset.genres.slice(0, 2) } : {}),
      ...(factionPreset?.fusionMode ? { fusionMode: factionPreset.fusionMode } : {}),
      ...(factionPreset?.mood ? { mood: factionPreset.mood } : {}),
      ...(typeof factionPreset?.obscurity === 'number'
        ? { obscurity: factionPreset.obscurity }
        : {}),
      ...(initialIncludeAlias !== undefined ? { includeAlias: initialIncludeAlias } : {}),
    };

    const resolvedSurname =
      initialFixedSurname !== undefined
        ? initialFixedSurname
        : factionPreset?.fixedSurname ?? '';

    setPrefs(merged);
    setFusionEnabled(merged.genres.length > 1);
    setFixedSurname(resolvedSurname);
    setFixedGivenChar('');
    setFixedGivenPos('any');
    setApplyAlias(merged.includeAlias);
    setShowPool(false);
    setShowAdvanced(Boolean(resolvedSurname.trim()));
    setShowCustomText(Boolean(merged.customBankText?.trim()));
    setBatchMode(false);
    setSelectedIds(new Set());
    setHistory([]);
    setFactionPresetApplied(Boolean(factionPreset));
    setNoteLoadError('');

    setSavedPool(loadSavedNamePool(bookId));
    setCandidates(runGenerate(merged, resolvedSurname, '', 'any'));

    const host = getObsidianHost();
    if (host) {
      try {
        setVaultNotes(host.listMarkdownNotes());
      } catch {
        setVaultNotes([]);
      }
    } else {
      setVaultNotes([]);
    }
  }, [open, bookId, initialFaction, initialFixedSurname, initialIncludeAlias, runGenerate]);

  // Escape to close
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const pushHistoryAndGenerate = useCallback(
    (
      nextPrefs: BookNameGeneratorPrefs,
      surname: string,
      givenChar: string,
      givenPos: FixedGivenPos,
      bankOverride?: ParsedCustomNameBank
    ) => {
      const curr = candidatesRef.current;
      if (curr.length > 0) {
        setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), curr]);
      }
      const nextBatch = runGenerate(nextPrefs, surname, givenChar, givenPos, bankOverride);
      candidatesRef.current = nextBatch;
      setCandidates(nextBatch);
      setSelectedIds(new Set());
    },
    [runGenerate]
  );

  const updatePrefsAndRefresh = useCallback(
    (patch: Partial<BookNameGeneratorPrefs>, shouldRefresh = true) => {
      const nextBase: BookNameGeneratorPrefs = { ...prefsRef.current, ...patch };
      const saved = persistPrefs(nextBase);
      prefsRef.current = saved;
      setPrefs(saved);
      if (patch.includeAlias !== undefined) {
        setApplyAlias(patch.includeAlias);
      }
      if (shouldRefresh) {
        pushHistoryAndGenerate(saved, fixedSurname, fixedGivenChar, fixedGivenPos);
      }
    },
    [persistPrefs, pushHistoryAndGenerate, fixedSurname, fixedGivenChar, fixedGivenPos]
  );

  const handleReroll = useCallback(() => {
    pushHistoryAndGenerate(prefsRef.current, fixedSurname, fixedGivenChar, fixedGivenPos);
  }, [pushHistoryAndGenerate, fixedSurname, fixedGivenChar, fixedGivenPos]);

  const handlePrevBatch = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const prevBatch = h[h.length - 1];
      candidatesRef.current = prevBatch;
      setCandidates(prevBatch);
      setSelectedIds(new Set());
      return h.slice(0, -1);
    });
  }, []);

  const handleSelectGenre = (id: NameGenreId) => {
    if (!fusionEnabled) {
      if (prefs.genres.length === 1 && prefs.genres[0] === id) return;
      updatePrefsAndRefresh({ genres: [id] });
      return;
    }

    // Fusion enabled: primary stays first, clicking another sets/removes secondary
    if (id === primaryGenreId) return;
    if (secondaryGenreId === id) {
      updatePrefsAndRefresh({ genres: [primaryGenreId] });
      return;
    }
    updatePrefsAndRefresh({ genres: [primaryGenreId, id] });
  };

  const handleToggleFusion = () => {
    setFusionEnabled((prev) => {
      const next = !prev;
      if (!next && prefs.genres.length > 1) {
        updatePrefsAndRefresh({ genres: [prefs.genres[0]] });
      }
      return next;
    });
  };

  const handleFixedSurnameChange = (val: string) => {
    setFixedSurname(val);
    persistPrefs(prefsRef.current, val);
    pushHistoryAndGenerate(prefsRef.current, val, fixedGivenChar, fixedGivenPos);
  };

  const handleFixedGivenChange = (val: string) => {
    const trimmed = Array.from(val).slice(0, 1).join('');
    setFixedGivenChar(trimmed);
    pushHistoryAndGenerate(prefsRef.current, fixedSurname, trimmed, fixedGivenPos);
  };

  const handleFixedGivenPosChange = (pos: FixedGivenPos) => {
    setFixedGivenPos(pos);
    if (!fixedGivenChar.trim()) return;
    pushHistoryAndGenerate(prefsRef.current, fixedSurname, fixedGivenChar, pos);
  };

  const handleSelectVaultNote = async (notePath: string) => {
    setNoteLoadError('');
    if (!notePath) {
      updatePrefsAndRefresh({ customBankNotePath: '' }, false);
      return;
    }
    const host = getObsidianHost();
    if (!host?.readVaultNote) {
      setNoteLoadError(tr('当前宿主不支持读取 Vault 笔记', 'Reading Vault notes is unavailable here.'));
      return;
    }
    setNoteLoading(true);
    try {
      const content = await host.readVaultNote(notePath);
      if (content === null) {
        setNoteLoadError(tr('未能读取该笔记内容', 'Could not read that note.'));
        return;
      }
      setShowCustomText(true);
      const bank = parseCustomNameBankText(content);
      const next: BookNameGeneratorPrefs = {
        ...prefsRef.current,
        customBankNotePath: notePath,
        customBankText: content,
      };
      const saved = persistPrefs(next);
      prefsRef.current = saved;
      setPrefs(saved);
      pushHistoryAndGenerate(saved, fixedSurname, fixedGivenChar, fixedGivenPos, bank);
    } catch {
      setNoteLoadError(tr('读取笔记时出错', 'Failed to read note.'));
    } finally {
      setNoteLoading(false);
    }
  };

  const handleToggleStar = (cand: GeneratedNameCandidate) => {
    setSavedPool((prev) => {
      const exists = prev.some((item) => item.name === cand.name);
      const next = exists ? prev.filter((item) => item.name !== cand.name) : [cand, ...prev];
      saveSavedNamePool(bookId, next);
      return next;
    });
  };

  const handleClearPool = () => {
    setSavedPool([]);
    saveSavedNamePool(bookId, []);
  };

  const handleUseCandidate = (cand: GeneratedNameCandidate) => {
    const shouldApplyAlias = applyAlias && Boolean(cand.alias);
    if (mode === 'pick') {
      onPickName?.({
        name: cand.name,
        alias: cand.alias,
        applyAlias: shouldApplyAlias,
      });
      onClose();
      return;
    }

    if (batchMode) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(cand.id)) {
          next.delete(cand.id);
        } else {
          next.add(cand.id);
        }
        return next;
      });
      return;
    }

    onCreateCharacters?.([
      {
        name: cand.name,
        alias: cand.alias,
        faction: initialFaction?.trim() || undefined,
        applyAlias: shouldApplyAlias,
      },
    ]);
    onClose();
  };

  const handleConfirmBatch = () => {
    if (selectedIds.size === 0) return;
    const allItems = [...candidates, ...savedPool];
    const seen = new Set<string>();
    const chosen: GeneratedNameCandidate[] = [];
    for (const item of allItems) {
      if (selectedIds.has(item.id) && !seen.has(item.name)) {
        seen.add(item.name);
        chosen.push(item);
      }
    }
    if (chosen.length === 0) return;
    onCreateCharacters?.(
      chosen.map((cand) => ({
        name: cand.name,
        alias: cand.alias,
        faction: initialFaction?.trim() || undefined,
        applyAlias: applyAlias && Boolean(cand.alias),
      }))
    );
    onClose();
  };

  if (!open || !portalTarget) return null;

  const modalTitle =
    mode === 'pick'
      ? targetCharacterName?.trim()
        ? tr(`为「${targetCharacterName.trim()}」随机取名`, `Name "${targetCharacterName.trim()}"`)
        : tr('随机取名', 'Random Name')
      : initialFixedSurname?.trim()
        ? tr('生成同族 / 同门角色', 'Generate Kin / Sect Member')
        : tr('随机起名', 'Name Generator');

  const rarityLabel = getObscurityLabel(prefs.obscurity, tr);
  const aliasLabel = isEn ? primaryMeta.aliasLabelEn : primaryMeta.aliasLabelZh;

  const renderGenrePill = (genre: (typeof NAME_GENRES)[number]) => {
    const isPrimary = primaryGenreId === genre.id;
    const isSecondary = secondaryGenreId === genre.id;
    const active = isPrimary || isSecondary;
    return (
      <button
        key={genre.id}
        type="button"
        onClick={() => handleSelectGenre(genre.id)}
        title={isEn ? genre.descEn : genre.descZh}
        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] whitespace-nowrap cursor-pointer transition border ${
          active ? 'font-semibold' : 'font-medium hover:bg-[var(--bg-hover)]'
        }`}
        style={
          isPrimary
            ? {
                background: 'var(--accent-indigo)',
                borderColor: 'var(--accent-indigo)',
                color: 'var(--text-on-accent, #ffffff)',
                boxShadow: '0 2px 6px color-mix(in srgb, var(--accent-indigo) 28%, transparent)',
              }
            : isSecondary
              ? {
                  background: 'var(--accent-indigo-soft)',
                  borderColor: 'var(--accent-indigo)',
                  color: 'var(--accent-indigo)',
                }
              : {
                  background: 'var(--bg-subtle)',
                  borderColor: 'var(--border-ink)',
                  color: 'var(--text-muted)',
                }
        }
      >
        <span>{isEn ? genre.en : genre.zh}</span>
        {fusionEnabled && isPrimary && (
          <span className="text-[9.5px] opacity-90 px-1 rounded bg-white/20 leading-tight">
            {tr('主', '1st')}
          </span>
        )}
        {fusionEnabled && isSecondary && (
          <span
            className="text-[9.5px] px-1 rounded leading-tight"
            style={{
              background: 'color-mix(in srgb, var(--accent-indigo) 16%, transparent)',
              color: 'var(--accent-indigo)',
            }}
          >
            {tr('副', '2nd')}
          </span>
        )}
      </button>
    );
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={modalTitle}
        onClick={(e) => e.stopPropagation()}
        className="ink-shell-fixed-font max-w-[760px] w-[calc(100vw-24px)] max-h-[88vh] flex flex-col rounded-2xl border overflow-hidden"
        style={{
          background: 'var(--bg-elevated)',
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--shadow-float)',
          color: 'var(--text-ink)',
        }}
      >
        {/* Header */}
        <header
          className="px-5 py-3.5 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: 'var(--accent-indigo-soft)', color: 'var(--accent-indigo)' }}
            >
              <Dices className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-serif-editorial font-bold text-[15px] leading-tight truncate">
                  {modalTitle}
                </h2>
                {initialFaction?.trim() && mode === 'create' && (
                  <span
                    className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium whitespace-nowrap"
                    style={{
                      background: 'var(--accent-indigo-soft)',
                      color: 'var(--accent-indigo)',
                    }}
                  >
                    {tr(`归入「${initialFaction.trim()}」`, `Faction: ${initialFaction.trim()}`)}
                  </span>
                )}
              </div>
              <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-faint)' }}>
                {mode === 'pick'
                  ? tr('点击任意候选名即可填入当前角色', 'Click any name card to apply it')
                  : batchMode
                    ? tr('勾选多个候选名，一键批量创建角色', 'Select multiple names to batch create')
                    : tr('点击候选名立即创建并打开档案', 'Click a name to create & open profile')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowPool((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium border cursor-pointer transition whitespace-nowrap"
              style={
                showPool
                  ? {
                      background: 'var(--accent-indigo-soft)',
                      borderColor: 'var(--accent-indigo)',
                      color: 'var(--accent-indigo)',
                    }
                  : {
                      background: 'var(--bg-subtle)',
                      borderColor: 'var(--border-ink)',
                      color: 'var(--text-muted)',
                    }
              }
            >
              <Star className={`w-3.5 h-3.5 ${savedPool.length > 0 ? 'fill-current' : ''}`} />
              <span>{tr(`暂存池 (${savedPool.length})`, `Saved (${savedPool.length})`)}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('关闭取名器', 'Close name generator')}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
              style={{ color: 'var(--text-faint)' }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Core Controls */}
          <section className="space-y-3">
            {/* Genre pills grouped */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                  {tr('题材风格', 'Genre style')}
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={handleToggleFusion}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium border cursor-pointer transition whitespace-nowrap"
                    style={
                      fusionEnabled
                        ? {
                            background: 'var(--accent-indigo-soft)',
                            borderColor: 'var(--accent-indigo)',
                            color: 'var(--accent-indigo)',
                          }
                        : {
                            background: 'transparent',
                            borderColor: 'var(--border-ink)',
                            color: 'var(--text-muted)',
                          }
                    }
                  >
                    <Plus className={`w-3 h-3 transition-transform ${fusionEnabled ? 'rotate-45' : ''}`} />
                    <span>{tr('融合', 'Fusion')}</span>
                  </button>
                  {fusionEnabled && secondaryGenreId && (
                    <div
                      role="radiogroup"
                      aria-label={tr('融合方式', 'Fusion mode')}
                      className="inline-flex items-center p-0.5 rounded-full border text-[10.5px]"
                      style={{ background: 'var(--bg-subtle)', borderColor: 'var(--border-ink)' }}
                    >
                      {([
                        { id: 'mix', zh: '混抽', en: 'Mix' },
                        { id: 'splice', zh: '跨界拼接', en: 'Splice' },
                      ] as Array<{ id: NameFusionMode; zh: string; en: string }>).map((opt) => {
                        const active = prefs.fusionMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => updatePrefsAndRefresh({ fusionMode: opt.id })}
                            className={`px-2 py-0.5 rounded-full cursor-pointer transition whitespace-nowrap ${
                              active ? 'font-semibold' : 'font-medium'
                            }`}
                            style={
                              active
                                ? {
                                    background: 'var(--accent-indigo)',
                                    color: 'var(--text-on-accent, #ffffff)',
                                  }
                                : { color: 'var(--text-muted)' }
                            }
                          >
                            {tr(opt.zh, opt.en)}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-start gap-2">
                  <span
                    className="text-[10px] font-medium pt-1.5 w-8 shrink-0"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {tr('常用', 'Core')}
                  </span>
                  <div className="flex flex-wrap gap-1.5 flex-1">{coreGenres.map(renderGenrePill)}</div>
                </div>
                <div className="flex items-start gap-2">
                  <span
                    className="text-[10px] font-medium pt-1.5 w-8 shrink-0"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    {tr('特色', 'More')}
                  </span>
                  <div className="flex flex-wrap gap-1.5 flex-1">
                    {specialtyGenres.map(renderGenrePill)}
                  </div>
                </div>
              </div>
              {fusionEnabled && !secondaryGenreId && (
                <p className="text-[10.5px] pl-10" style={{ color: 'var(--text-faint)' }}>
                  {tr('再点选一个不同风格即可开启双风格融合', 'Pick a second style to blend')}
                </p>
              )}
            </div>

            {/* Gender + Rarity slider + More Options toggle */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <div
                role="radiogroup"
                aria-label={tr('性别倾向', 'Gender')}
                className="inline-flex items-center p-0.5 rounded-xl border shrink-0"
                style={{ background: 'var(--bg-subtle)', borderColor: 'var(--border-ink)' }}
              >
                {GENDER_OPTIONS.map((opt) => {
                  const active = prefs.gender === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => updatePrefsAndRefresh({ gender: opt.id })}
                      className={`px-2.5 py-1 rounded-lg text-[11.5px] whitespace-nowrap cursor-pointer transition ${
                        active ? 'font-semibold' : 'font-medium hover:text-[var(--text-ink)]'
                      }`}
                      style={
                        active
                          ? {
                              background: 'var(--bg-elevated)',
                              color: 'var(--accent-indigo)',
                              boxShadow: 'var(--shadow-card)',
                            }
                          : { color: 'var(--text-muted)' }
                      }
                    >
                      {tr(opt.zh, opt.en)}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 flex-1 min-w-[210px]">
                <span className="text-[11px] whitespace-nowrap" style={{ color: 'var(--text-faint)' }}>
                  {tr('寻常', 'Common')}
                </span>
                <RaritySlider
                  value={prefs.obscurity}
                  ariaLabel={tr('寻常到雅致常见度', 'Common to literary rarity')}
                  valueText={`${rarityLabel} (${prefs.obscurity})`}
                  onChange={(next) => {
                    const rounded = Math.round(next);
                    setPrefs((prev) => ({ ...prev, obscurity: rounded }));
                  }}
                  onCommit={(next) => {
                    updatePrefsAndRefresh({ obscurity: Math.round(next) });
                  }}
                />
                <span className="text-[11px] whitespace-nowrap" style={{ color: 'var(--text-faint)' }}>
                  {tr('雅致', 'Literary')}
                </span>
                <span
                  className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap shrink-0"
                  style={{
                    background: 'var(--accent-indigo-soft)',
                    color: 'var(--accent-indigo)',
                  }}
                >
                  {rarityLabel}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11.5px] font-medium cursor-pointer transition whitespace-nowrap shrink-0 hover:bg-[var(--bg-hover)]"
                style={
                  showAdvanced
                    ? {
                        background: 'var(--accent-indigo-soft)',
                        borderColor: 'color-mix(in srgb, var(--accent-indigo) 38%, transparent)',
                        color: 'var(--accent-indigo)',
                      }
                    : {
                        background: 'var(--bg-subtle)',
                        borderColor: 'var(--border-ink)',
                        color: 'var(--text-muted)',
                      }
                }
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{tr('更多选项', 'More')}</span>
                {hasAdvancedActive && !showAdvanced && (
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ background: 'var(--accent-indigo)' }}
                  />
                )}
                {showAdvanced ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </section>

          {/* Advanced Options Collapsible */}
          {showAdvanced && (
            <section
              className="rounded-xl border p-3.5 space-y-3 text-[11.5px]"
              style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
            >
              {/* Mood filter */}
              <div className="flex items-start gap-2.5 flex-wrap">
                <span className="font-medium pt-1 w-14 shrink-0" style={{ color: 'var(--text-muted)' }}>
                  {tr('气质滤镜', 'Mood')}
                </span>
                <div className="flex flex-wrap gap-1.5 flex-1">
                  {MOOD_OPTIONS.map((opt) => {
                    const active = prefs.mood === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updatePrefsAndRefresh({ mood: opt.id })}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer transition whitespace-nowrap ${
                          active ? 'font-semibold' : 'font-medium hover:bg-[var(--bg-hover)]'
                        }`}
                        style={
                          active
                            ? {
                                background: 'var(--accent-indigo-soft)',
                                borderColor: 'var(--accent-indigo)',
                                color: 'var(--accent-indigo)',
                              }
                            : {
                                background: 'var(--bg-surface)',
                                borderColor: 'var(--border-ink)',
                                color: 'var(--text-muted)',
                              }
                        }
                      >
                        {tr(opt.zh, opt.en)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Era filter (modern only) */}
              {prefs.genres.includes('modern') && (
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="font-medium w-14 shrink-0" style={{ color: 'var(--text-muted)' }}>
                    {tr('年代感', 'Era')}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {ERA_OPTIONS.map((opt) => {
                      const active = prefs.era === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updatePrefsAndRefresh({ era: opt.id })}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer transition whitespace-nowrap ${
                            active ? 'font-semibold' : 'font-medium hover:bg-[var(--bg-hover)]'
                          }`}
                          style={
                            active
                              ? {
                                  background: 'var(--accent-indigo-soft)',
                                  borderColor: 'var(--accent-indigo)',
                                  color: 'var(--accent-indigo)',
                                }
                              : {
                                  background: 'var(--bg-surface)',
                                  borderColor: 'var(--border-ink)',
                                  color: 'var(--text-muted)',
                                }
                          }
                        >
                          {tr(opt.zh, opt.en)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Length / structure + alias toggle */}
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="font-medium w-14 shrink-0" style={{ color: 'var(--text-muted)' }}>
                    {tr('长度结构', 'Length')}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {LENGTH_OPTIONS.map((opt) => {
                      const active = prefs.lengthMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updatePrefsAndRefresh({ lengthMode: opt.id })}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer transition whitespace-nowrap ${
                            active ? 'font-semibold' : 'font-medium hover:bg-[var(--bg-hover)]'
                          }`}
                          style={
                            active
                              ? {
                                  background: 'var(--accent-indigo-soft)',
                                  borderColor: 'var(--accent-indigo)',
                                  color: 'var(--accent-indigo)',
                                }
                              : {
                                  background: 'var(--bg-surface)',
                                  borderColor: 'var(--border-ink)',
                                  color: 'var(--text-muted)',
                                }
                          }
                        >
                          {tr(opt.zh, opt.en)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <PillSwitch
                  checked={prefs.includeAlias}
                  onToggle={(next) => updatePrefsAndRefresh({ includeAlias: next })}
                  label={tr(`联动生成${aliasLabel}`, `Include ${aliasLabel}`)}
                  compact
                />
              </div>

              {/* Semi-fixed locks */}
              <div
                className="pt-2.5 border-t grid grid-cols-1 sm:grid-cols-2 gap-3"
                style={{ borderColor: 'var(--border-ink)' }}
              >
                <div className="flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
                  <span className="font-medium whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                    {tr('固定姓氏', 'Surname')}
                  </span>
                  <input
                    value={fixedSurname}
                    onChange={(e) => handleFixedSurnameChange(e.target.value)}
                    placeholder={tr('如：顾 / 慕容', 'e.g. Gu')}
                    className="flex-1 min-w-0 px-2.5 py-1 rounded-lg text-[11.5px] outline-none"
                    style={{
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-input)',
                      color: 'var(--text-ink)',
                    }}
                  />
                  {fixedSurname.trim() && (
                    <button
                      type="button"
                      onClick={() => handleFixedSurnameChange('')}
                      className="px-1.5 py-1 rounded-md text-[10.5px] cursor-pointer hover:bg-[var(--bg-hover)] whitespace-nowrap"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {tr('清除', 'Clear')}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                  <span className="font-medium whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                    {tr('锁名中字', 'Fix char')}
                  </span>
                  <input
                    value={fixedGivenChar}
                    onChange={(e) => handleFixedGivenChange(e.target.value)}
                    placeholder={tr('单字', 'Char')}
                    maxLength={2}
                    className="w-14 px-2 py-1 rounded-lg text-[11.5px] text-center outline-none shrink-0"
                    style={{
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-input)',
                      color: 'var(--text-ink)',
                    }}
                  />
                  <div
                    role="radiogroup"
                    aria-label={tr('固定字位置', 'Fixed char position')}
                    className="inline-flex items-center p-0.5 rounded-lg border shrink-0"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-ink)' }}
                  >
                    {FIXED_POS_OPTIONS.map((opt) => {
                      const active = fixedGivenPos === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => handleFixedGivenPosChange(opt.id)}
                          className={`px-2 py-0.5 rounded-md text-[10.5px] cursor-pointer whitespace-nowrap transition ${
                            active ? 'font-semibold' : 'font-medium'
                          }`}
                          style={
                            active
                              ? {
                                  background: 'var(--accent-indigo-soft)',
                                  color: 'var(--accent-indigo)',
                                }
                              : { color: 'var(--text-muted)' }
                          }
                        >
                          {tr(opt.zh, opt.en)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Custom name bank */}
              <div
                className="pt-2.5 border-t space-y-2"
                style={{ borderColor: 'var(--border-ink)' }}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <FileText className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
                    <span className="font-medium" style={{ color: 'var(--text-muted)' }}>
                      {tr('自定义词库', 'Custom bank')}
                    </span>
                    {customTokenCount > 0 && parsedCustomBank && (
                      <span
                        className="text-[10.5px] px-1.5 py-0.5 rounded-full"
                        style={{
                          background: 'var(--accent-indigo-soft)',
                          color: 'var(--accent-indigo)',
                        }}
                      >
                        {tr(
                          `姓 ${parsedCustomBank.surnames.length} · 名 ${parsedCustomBank.givenAny.length + parsedCustomBank.givenMale.length + parsedCustomBank.givenFemale.length} · 全名 ${parsedCustomBank.fullNames.length} · 别名 ${parsedCustomBank.aliases.length}`,
                          `${customTokenCount} entries`
                        )}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <div
                      role="radiogroup"
                      aria-label={tr('词库混合方式', 'Custom bank mode')}
                      className="inline-flex items-center p-0.5 rounded-lg border text-[10.5px]"
                      style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-ink)' }}
                    >
                      {([
                        { id: 'mix', zh: '混入内置词库', en: 'Mix built-in' },
                        { id: 'only', zh: '仅使用自定义', en: 'Custom only' },
                      ] as Array<{ id: CustomBankMode; zh: string; en: string }>).map((opt) => {
                        const active = prefs.customBankMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => updatePrefsAndRefresh({ customBankMode: opt.id })}
                            className={`px-2 py-0.5 rounded-md cursor-pointer whitespace-nowrap transition ${
                              active ? 'font-semibold' : 'font-medium'
                            }`}
                            style={
                              active
                                ? {
                                    background: 'var(--accent-indigo-soft)',
                                    color: 'var(--accent-indigo)',
                                  }
                                : { color: 'var(--text-muted)' }
                            }
                          >
                            {tr(opt.zh, opt.en)}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowCustomText((v) => !v)}
                      className="px-2 py-0.5 rounded-lg border text-[10.5px] font-medium cursor-pointer hover:bg-[var(--bg-hover)] whitespace-nowrap"
                      style={{
                        background: 'var(--bg-surface)',
                        borderColor: 'var(--border-ink)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {showCustomText
                        ? tr('收起文本框', 'Hide text')
                        : tr('粘贴/编辑词表', 'Edit list')}
                    </button>
                  </div>
                </div>

                {obsHost && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <select
                      value={prefs.customBankNotePath ?? ''}
                      onChange={(e) => {
                        void handleSelectVaultNote(e.target.value);
                      }}
                      disabled={noteLoading}
                      className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg text-[11px] outline-none"
                      style={{
                        background: 'var(--bg-input)',
                        border: '1px solid var(--border-input)',
                        color: 'var(--text-ink)',
                      }}
                    >
                      <option value="">
                        {tr('从 Vault 选择 Markdown 词库笔记…', 'Pick a Vault Markdown note...')}
                      </option>
                      {vaultNotes.map((note) => (
                        <option key={note.path} value={note.path}>
                          {note.path}
                        </option>
                      ))}
                    </select>
                    {prefs.customBankNotePath && (
                      <button
                        type="button"
                        onClick={() => {
                          void handleSelectVaultNote(prefs.customBankNotePath ?? '');
                        }}
                        className="px-2 py-1 rounded-lg border text-[10.5px] cursor-pointer hover:bg-[var(--bg-hover)] whitespace-nowrap"
                        style={{
                          background: 'var(--bg-surface)',
                          borderColor: 'var(--border-ink)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {tr('重新读取', 'Reload')}
                      </button>
                    )}
                    {noteLoadError && (
                      <span className="text-[10.5px]" style={{ color: 'var(--accent-vermilion)' }}>
                        {noteLoadError}
                      </span>
                    )}
                  </div>
                )}

                {showCustomText && (
                  <textarea
                    rows={4}
                    value={prefs.customBankText ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPrefs((prev) => {
                        const next = { ...prev, customBankText: val };
                        return persistPrefs(next);
                      });
                    }}
                    placeholder={tr(
                      '支持 Markdown 分区标题，例如：\n# 姓氏\n顾, 沈, 谢\n# 名\n明夷, 望舒, 知微\n# 别名\n青灯客, 渡鸦',
                      'Supports headings like # Surnames, # Given, # Full names, # Aliases'
                    )}
                    className="w-full px-2.5 py-2 rounded-lg text-[11px] font-mono-code outline-none leading-relaxed resize-y"
                    style={{
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-input)',
                      color: 'var(--text-ink)',
                    }}
                  />
                )}
              </div>
            </section>
          )}

          {/* Saved Pool Panel */}
          {showPool && (
            <section
              className="rounded-xl border p-3.5 space-y-2.5"
              style={{
                background: 'var(--bg-surface)',
                borderColor: 'color-mix(in srgb, var(--accent-indigo) 32%, var(--border-ink))',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Star className="w-3.5 h-3.5 fill-current" style={{ color: 'var(--accent-indigo)' }} />
                  <span className="text-xs font-semibold">
                    {tr('暂存灵感池', 'Saved name pool')} ({savedPool.length})
                  </span>
                </div>
                {savedPool.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearPool}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10.5px] font-medium cursor-pointer hover:bg-[var(--accent-vermilion-soft)] whitespace-nowrap"
                    style={{ color: 'var(--accent-vermilion)' }}
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>{tr('清空', 'Clear all')}</span>
                  </button>
                )}
              </div>
              {savedPool.length === 0 ? (
                <p className="text-[11px] py-2 text-center" style={{ color: 'var(--text-faint)' }}>
                  {tr(
                    '点击候选卡片右上角的星标，将心仪的备选名存入本书暂存池。',
                    'Click the star icon on any candidate card to keep it here.'
                  )}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-0.5">
                  {savedPool.map((item) => {
                    const selected = batchMode && selectedIds.has(item.id);
                    return (
                      <div
                        key={item.id}
                        className="relative flex items-center rounded-xl border transition"
                        style={{
                          background: selected ? 'var(--accent-indigo-soft)' : 'var(--bg-elevated)',
                          borderColor: selected ? 'var(--accent-indigo)' : 'var(--border-ink)',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => handleUseCandidate(item)}
                          className="flex-1 min-w-0 h-auto flex flex-col items-start text-left whitespace-normal px-3 py-2 cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-serif-editorial font-bold text-sm leading-snug">
                              {item.name}
                            </span>
                            {item.alias && (
                              <span
                                className="text-[10px] px-1.5 py-0.5 rounded"
                                style={{
                                  background: 'var(--bg-subtle)',
                                  color: 'var(--text-muted)',
                                }}
                              >
                                {item.alias}
                              </span>
                            )}
                          </div>
                          {item.note && (
                            <span className="text-[10px] mt-0.5" style={{ color: 'var(--text-faint)' }}>
                              {item.note}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleStar(item)}
                          title={tr('移出暂存池', 'Remove from saved pool')}
                          className="p-2 mr-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                          style={{ color: 'var(--text-faint)' }}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Candidate Grid Header */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold" style={{ color: 'var(--text-ink)' }}>
                  {tr('候选姓名', 'Candidates')}
                </span>
                {factionPresetApplied && initialFaction?.trim() && (
                  <span className="text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
                    {tr('已套用该阵营上次风格', 'Applied faction preset')}
                  </span>
                )}
              </div>

              {mode === 'create' && (
                <button
                  type="button"
                  onClick={() => {
                    setBatchMode((prev) => !prev);
                    setSelectedIds(new Set());
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition whitespace-nowrap"
                  style={
                    batchMode
                      ? {
                          background: 'var(--accent-indigo-soft)',
                          borderColor: 'var(--accent-indigo)',
                          color: 'var(--accent-indigo)',
                        }
                      : {
                          background: 'var(--bg-subtle)',
                          borderColor: 'var(--border-ink)',
                          color: 'var(--text-muted)',
                        }
                  }
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>{tr('批量多选模式', 'Batch select')}</span>
                </button>
              )}
            </div>

            {candidates.length === 0 ? (
              <div
                className="rounded-xl border py-10 px-4 text-center text-xs space-y-2"
                style={{
                  background: 'var(--bg-canvas)',
                  borderColor: 'var(--border-ink)',
                  color: 'var(--text-muted)',
                }}
              >
                <p>
                  {tr(
                    '当前筛选条件过窄，暂时未能生成不重名候选。',
                    'No unique candidates matched these filters.'
                  )}
                </p>
                <p className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                  {tr(
                    '试试放宽锁字/气质/年代，或切换回「混入内置词库」。',
                    'Try loosening locked characters, mood, era, or switching custom bank mode.'
                  )}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                {candidates.map((cand) => {
                  const starred = savedNameSet.has(cand.name);
                  const selected = batchMode && selectedIds.has(cand.id);
                  const genderLabel =
                    cand.gender === 'male'
                      ? tr('男', 'M')
                      : cand.gender === 'female'
                        ? tr('女', 'F')
                        : tr('中', 'N');
                  return (
                    <div
                      key={cand.id}
                      className="relative group rounded-xl border transition-all"
                      style={{
                        background: selected ? 'var(--accent-indigo-soft)' : 'var(--bg-surface)',
                        borderColor: selected ? 'var(--accent-indigo)' : 'var(--border-ink)',
                        boxShadow: selected
                          ? '0 0 0 1px var(--accent-indigo)'
                          : 'var(--shadow-card)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => handleUseCandidate(cand)}
                        title={cand.pinyin || undefined}
                        className="w-full h-auto min-h-[82px] flex flex-col justify-between items-start text-left whitespace-normal p-3 pr-8 cursor-pointer rounded-xl transition hover:bg-[var(--bg-hover)]"
                      >
                        <div className="w-full space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className="font-serif-editorial font-bold text-base leading-snug tracking-wide"
                              style={{ color: 'var(--text-ink)' }}
                            >
                              {cand.name}
                            </span>
                            {selected && (
                              <span
                                className="inline-flex items-center justify-center w-4 h-4 rounded-full text-white shrink-0"
                                style={{ background: 'var(--accent-indigo)' }}
                              >
                                <Check className="w-2.5 h-2.5" />
                              </span>
                            )}
                          </div>
                          {cand.alias && (
                            <span
                              className="inline-block text-[10.5px] leading-tight px-1.5 py-0.5 rounded max-w-full truncate"
                              style={{
                                background: 'var(--bg-subtle)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              {cand.alias}
                            </span>
                          )}
                        </div>

                        <div className="w-full flex items-center gap-1.5 mt-2 flex-wrap">
                          <span
                            className="text-[10px] leading-none px-1.5 py-0.5 rounded"
                            style={{
                              background: 'var(--bg-subtle)',
                              color: 'var(--text-faint)',
                            }}
                          >
                            {genderLabel}
                          </span>
                          {cand.note && (
                            <span
                              className="text-[10px] leading-none px-1.5 py-0.5 rounded font-medium"
                              style={{
                                background: 'var(--accent-indigo-soft)',
                                color: 'var(--accent-indigo)',
                              }}
                            >
                              {cand.note}
                            </span>
                          )}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleStar(cand);
                        }}
                        aria-label={
                          starred
                            ? tr('取消暂存', 'Remove from saved pool')
                            : tr('暂存备选', 'Save to pool')
                        }
                        title={
                          starred
                            ? tr('已暂存（点击取消）', 'Saved (click to remove)')
                            : tr('暂存备选', 'Save to pool')
                        }
                        className="absolute top-2 right-2 p-1 rounded-md cursor-pointer transition hover:bg-[var(--bg-hover)]"
                        style={{
                          color: starred ? 'var(--accent-indigo)' : 'var(--text-faint)',
                        }}
                      >
                        <Star className={`w-3.5 h-3.5 ${starred ? 'fill-current' : ''}`} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Footer Action Bar */}
        <footer
          className="px-5 py-3 border-t flex items-center justify-between gap-3 flex-wrap shrink-0"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
        >
          <div className="flex items-center gap-3 min-w-0 flex-wrap">
            <button
              type="button"
              disabled={history.length === 0}
              onClick={handlePrevBatch}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11.5px] font-medium cursor-pointer transition whitespace-nowrap hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
              style={{
                background: 'var(--bg-subtle)',
                borderColor: 'var(--border-ink)',
                color: 'var(--text-ink)',
              }}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{tr('上一批', 'Previous')}</span>
            </button>
            <span className="text-[11px] truncate" style={{ color: 'var(--text-faint)' }}>
              {tr(
                `已自动避开本书 ${existingCharacters.length} 位角色及同音名`,
                `Avoids ${existingCharacters.length} existing characters & homophones`
              )}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            {prefs.includeAlias && (
              <PillSwitch
                checked={applyAlias}
                onToggle={setApplyAlias}
                label={tr('填入时同步写入别名', 'Apply alias')}
                compact
              />
            )}

            {mode === 'create' && batchMode && (
              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={handleConfirmBatch}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer transition whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
                style={{ background: 'var(--accent-indigo)' }}
              >
                <Check className="w-3.5 h-3.5" />
                <span>
                  {tr(
                    `一键新建所选 ${selectedIds.size} 个角色`,
                    `Create ${selectedIds.size} selected`
                  )}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handleReroll}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition whitespace-nowrap ${
                mode === 'create' && batchMode
                  ? 'border hover:bg-[var(--bg-hover)]'
                  : 'text-white shadow-xs'
              }`}
              style={
                mode === 'create' && batchMode
                  ? {
                      background: 'var(--bg-subtle)',
                      borderColor: 'var(--border-ink)',
                      color: 'var(--text-ink)',
                    }
                  : { background: 'var(--accent-indigo)' }
              }
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{tr('换一批', 'Reroll')}</span>
            </button>
          </div>
        </footer>
      </div>
    </div>,
    portalTarget
  );
};
