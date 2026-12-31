import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileText,
  Flag,
  GitBranch,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Lock,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { getObsidianHost } from '../lib/hostBridge';
import {
  formatBranchDisplayName,
  getForeshadowingKindLabel,
  getForeshadowingStatusLabel,
  getPlotStatusLabel,
} from '../lib/storyConstants';
import { previewRestoreBookRecord } from '../lib/vaultTrash';
import { useInspirations } from '../store/InspirationContext';
import {
  useNovelCore,
  useNovelTrash,
  useWorkbenchUI,
} from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';
import { getInspirationKind } from '../types/inspiration';
import type {
  AnyTrashRecord,
  ChapterExternalAssetRefs,
  ChapterTrashRecord,
  CharacterTrashRecord,
  ForeshadowingTrashRecord,
  InspirationTrashRecord,
  PlotTrashRecord,
  RestoreConflictStrategy,
  TrashKind,
  WorldTrashRecord,
} from '../types/trash';
import { useConfirm } from './ConfirmDialog';

type TrashFilterKind = 'all' | TrashKind;

interface FilterTabDef {
  id: TrashFilterKind;
  zh: string;
  en: string;
  icon: React.FC<{ className?: string }>;
}

const FILTER_TABS: readonly FilterTabDef[] = [
  { id: 'all', zh: '全部', en: 'All', icon: Trash2 },
  { id: 'plot', zh: '情节', en: 'Plots', icon: Layers },
  { id: 'chapter', zh: '章节', en: 'Chapters', icon: BookMarked },
  { id: 'character', zh: '角色', en: 'Characters', icon: Users },
  { id: 'world', zh: '设定', en: 'World', icon: BookOpen },
  { id: 'foreshadowing', zh: '伏笔', en: 'Foreshadowing', icon: Flag },
  { id: 'inspiration', zh: '灵感素材', en: 'Sparks', icon: Sparkles },
];

function getKindMeta(
  kind: TrashKind,
  locale: 'zh' | 'en'
): {
  label: string;
  icon: React.FC<{ className?: string }>;
  color: string;
  bg: string;
} {
  const isEn = locale === 'en';
  switch (kind) {
    case 'plot':
      return {
        label: isEn ? 'Plot' : '情节',
        icon: Layers,
        color: 'var(--accent-indigo)',
        bg: 'var(--accent-indigo-soft)',
      };
    case 'chapter':
      return {
        label: isEn ? 'Chapter' : '章节',
        icon: BookMarked,
        color: 'var(--accent-sage)',
        bg: 'var(--accent-sage-soft)',
      };
    case 'character':
      return {
        label: isEn ? 'Character' : '角色',
        icon: Users,
        color: 'var(--accent-vermilion)',
        bg: 'var(--accent-vermilion-soft)',
      };
    case 'world':
      return {
        label: isEn ? 'World' : '设定',
        icon: BookOpen,
        color: 'var(--accent-indigo)',
        bg: 'var(--accent-indigo-soft)',
      };
    case 'foreshadowing':
      return {
        label: isEn ? 'Foreshadowing' : '伏笔',
        icon: Flag,
        color: 'var(--accent-amber)',
        bg: 'var(--accent-amber-soft)',
      };
    case 'inspiration':
      return {
        label: isEn ? 'Spark' : '灵感素材',
        icon: Sparkles,
        color: 'var(--accent-amber)',
        bg: 'var(--accent-amber-soft)',
      };
  }
}

function formatRelativeTime(iso: string, locale: 'zh' | 'en'): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso || '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  const isEn = locale === 'en';
  if (diffSec < 60) return isEn ? 'Just now' : '刚刚';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return isEn ? `${diffMin}m ago` : `${diffMin} 分钟前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return isEn ? `${diffHr}h ago` : `${diffHr} 小时前`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return isEn ? `${diffDay}d ago` : `${diffDay} 天前`;
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatExactDateTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso || '';
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

function extractRecordTags(record: AnyTrashRecord): string[] {
  switch (record.entityKind) {
    case 'plot':
    case 'character':
    case 'world':
    case 'inspiration':
      return record.entity.tags ?? [];
    case 'chapter':
    case 'foreshadowing':
      return [];
  }
}

function buildAssetBadges(record: AnyTrashRecord, locale: 'zh' | 'en'): string[] {
  const isEn = locale === 'en';
  const badges: string[] = [];

  if (record.entityKind === 'plot') {
    if (record.detached.chapterPlacements.length > 0) {
      badges.push(
        isEn
          ? `${record.detached.chapterPlacements.length} ch.`
          : `${record.detached.chapterPlacements.length} 处章节`
      );
    }
    if (record.detached.edges.length > 0) {
      badges.push(
        isEn
          ? `${record.detached.edges.length} edge(s)`
          : `${record.detached.edges.length} 条连线`
      );
    }
    if (record.mediaRefs.length > 0) {
      badges.push(
        isEn ? `${record.mediaRefs.length} img` : `${record.mediaRefs.length} 张图`
      );
    }
  } else if (record.entityKind === 'chapter') {
    if (record.entity.linkedNotePath) {
      badges.push(isEn ? 'Keeps .md' : '保留正文 .md');
    }
    if (record.entity.sceneIds.length > 0) {
      badges.push(
        isEn
          ? `${record.entity.sceneIds.length} plot(s)`
          : `${record.entity.sceneIds.length} 个情节`
      );
    }
  } else if (record.entityKind === 'character') {
    if (record.detached.relations.length > 0) {
      badges.push(
        isEn
          ? `${record.detached.relations.length} rel.`
          : `${record.detached.relations.length} 条关系`
      );
    }
    if (record.detached.stateChanges.length > 0) {
      badges.push(
        isEn
          ? `${record.detached.stateChanges.length} state(s)`
          : `${record.detached.stateChanges.length} 条演变`
      );
    }
    if (record.mediaRefs.length > 0) {
      badges.push(
        isEn ? `${record.mediaRefs.length} img` : `${record.mediaRefs.length} 张图`
      );
    }
  } else if (record.entityKind === 'world') {
    if (record.detached.sceneIds.length > 0) {
      badges.push(
        isEn
          ? `${record.detached.sceneIds.length} scene ref`
          : `${record.detached.sceneIds.length} 处引用`
      );
    }
    if (record.mediaRefs.length > 0) {
      badges.push(
        isEn ? `${record.mediaRefs.length} img` : `${record.mediaRefs.length} 张图`
      );
    }
  } else if (record.entityKind === 'foreshadowing') {
    if (record.entity.milestones.length > 0) {
      badges.push(
        isEn
          ? `${record.entity.milestones.length} milestone(s)`
          : `${record.entity.milestones.length} 个节点`
      );
    }
  } else if (record.entityKind === 'inspiration') {
    if (record.entity.images.length > 0) {
      badges.push(
        isEn
          ? `${record.entity.images.length} img`
          : `${record.entity.images.length} 张图`
      );
    }
    if (record.entity.links.length > 0) {
      badges.push(
        isEn
          ? `${record.entity.links.length} link(s)`
          : `${record.entity.links.length} 条外链`
      );
    }
  }

  return badges;
}

function matchesSearch(record: AnyTrashRecord, q: string, locale: 'zh' | 'en'): boolean {
  if (!q) return true;
  const haystacks: string[] = [
    record.title,
    record.previewText,
    record.sourceBranch,
    record.entityKind === 'inspiration'
      ? locale === 'en'
        ? 'global sparks inspirations'
        : '全局灵感库 灵感 素材'
      : formatBranchDisplayName(record.sourceBranch, locale),
    ...extractRecordTags(record),
  ];

  if (record.entityKind === 'plot') {
    haystacks.push(record.entity.summary, record.entity.notes, ...(record.entity.beats ?? []));
  } else if (record.entityKind === 'chapter') {
    haystacks.push(
      record.entity.notes,
      record.entity.hook ?? '',
      record.entity.linkedNotePath ?? '',
      ...Object.values(record.detached.sceneTitlesSnapshot ?? {})
    );
  } else if (record.entityKind === 'character') {
    haystacks.push(
      record.entity.alias,
      record.entity.role,
      record.entity.faction,
      record.entity.summary,
      record.entity.motivation,
      record.entity.fateInBranch
    );
  } else if (record.entityKind === 'world') {
    haystacks.push(record.entity.category, record.entity.summary, record.entity.details);
  } else if (record.entityKind === 'foreshadowing') {
    haystacks.push(record.entity.summary, record.entity.authorNote);
  } else if (record.entityKind === 'inspiration') {
    haystacks.push(record.entity.content, record.entity.bookScope);
  }

  return haystacks.some((s) => typeof s === 'string' && s.toLowerCase().includes(q));
}

export const TrashWorkbenchModal: React.FC = () => {
  const confirm = useConfirm();
  const { locale, isEn, tr } = useI18n();
  const { repo, resolveAssetUrl } = useNovelCore();
  const {
    bookTrashRecords,
    restoreBookTrashRecord,
    permanentlyDeleteBookTrashRecord,
    clearBookTrash,
    checkChapterTrashRefs,
  } = useNovelTrash();
  const {
    inspirationTrashRecords,
    restoreInspirationTrashRecord,
    permanentlyDeleteInspirationTrashRecord,
    clearInspirationTrash,
    resolveMediaUrl,
    openExternalLink,
  } = useInspirations();
  const { trashModalOpen, setTrashModalOpen, notify } = useWorkbenchUI();

  const [activeFilter, setActiveFilter] = useState<TrashFilterKind>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTrashId, setSelectedTrashId] = useState<string | null>(null);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [conflictStrategy, setConflictStrategy] = useState<RestoreConflictStrategy>('duplicate');
  const [busy, setBusy] = useState(false);

  // Chapter permanent-delete inline panel state
  const [chapterDeletePanelOpen, setChapterDeletePanelOpen] = useState(false);
  const [chapterRefsLoading, setChapterRefsLoading] = useState(false);
  const [chapterRefs, setChapterRefs] = useState<ChapterExternalAssetRefs | null>(null);
  const [trashManuscriptFile, setTrashManuscriptFile] = useState(false);
  const [removeChapterGit, setRemoveChapterGit] = useState(false);

  const allRecords = useMemo<AnyTrashRecord[]>(() => {
    const merged: AnyTrashRecord[] = [...bookTrashRecords, ...inspirationTrashRecords];
    merged.sort((a, b) => {
      const ta = Date.parse(a.deletedAt) || 0;
      const tb = Date.parse(b.deletedAt) || 0;
      return tb - ta;
    });
    return merged;
  }, [bookTrashRecords, inspirationTrashRecords]);

  const countsByKind = useMemo<Record<TrashFilterKind, number>>(() => {
    const counts: Record<TrashFilterKind, number> = {
      all: allRecords.length,
      plot: 0,
      chapter: 0,
      character: 0,
      world: 0,
      foreshadowing: 0,
      inspiration: 0,
    };
    for (const r of allRecords) {
      counts[r.entityKind] += 1;
    }
    return counts;
  }, [allRecords]);

  const q = searchQuery.trim().toLowerCase();

  const filteredRecords = useMemo<AnyTrashRecord[]>(() => {
    return allRecords.filter((r) => {
      if (activeFilter !== 'all' && r.entityKind !== activeFilter) return false;
      return matchesSearch(r, q, locale);
    });
  }, [activeFilter, allRecords, locale, q]);

  const selectedRecord = useMemo<AnyTrashRecord | null>(() => {
    if (filteredRecords.length === 0) return null;
    if (selectedTrashId) {
      const hit = filteredRecords.find((r) => r.trashId === selectedTrashId);
      if (hit) return hit;
    }
    return filteredRecords[0];
  }, [filteredRecords, selectedTrashId]);

  useEffect(() => {
    if (!trashModalOpen) {
      setSearchQuery('');
      setMobileShowDetail(false);
      setChapterDeletePanelOpen(false);
      setChapterRefs(null);
      setTrashManuscriptFile(false);
      setRemoveChapterGit(false);
      setConflictStrategy('duplicate');
    }
  }, [trashModalOpen]);

  useEffect(() => {
    setConflictStrategy('duplicate');
    setChapterDeletePanelOpen(false);
    setChapterRefs(null);
    setChapterRefsLoading(false);
    setTrashManuscriptFile(false);
    setRemoveChapterGit(false);
  }, [selectedRecord?.trashId]);

  const restorePreview = useMemo(() => {
    if (!repo || !selectedRecord || selectedRecord.entityKind === 'inspiration') return null;
    return previewRestoreBookRecord(repo.data, selectedRecord, locale);
  }, [locale, repo, selectedRecord]);

  if (!trashModalOpen || !repo) return null;

  const totalCount = allRecords.length;
  const currentBranchLabel = formatBranchDisplayName(repo.currentBranch, locale);
  const obsidianHost = getObsidianHost();

  const canClearTarget =
    activeFilter === 'inspiration' ? inspirationTrashRecords.length > 0 : totalCount > 0;

  const handleEmptyTrash = async () => {
    if (!canClearTarget || busy) return;
    if (activeFilter === 'inspiration') {
      const ok = await confirm({
        title: tr('清空灵感废稿箱', 'Clear Inspiration Trash'),
        message: tr(
          `确定永久清空灵感废稿箱中的全部 ${inspirationTrashRecords.length} 条记录？此操作不可撤销，绝不会删除磁盘上的章节正文 .md 文件。`,
          `Permanently clear all ${inspirationTrashRecords.length} item(s) in Inspiration Trash? This cannot be undone and will never delete chapter .md manuscript files on disk.`
        ),
        confirmText: tr('确认清空', 'Clear Trash'),
        danger: true,
      });
      if (!ok) return;
      setBusy(true);
      try {
        await clearInspirationTrash();
      } finally {
        setBusy(false);
      }
      return;
    }

    const scopeDescZh =
      bookTrashRecords.length > 0 && inspirationTrashRecords.length > 0
        ? `当前作品（${bookTrashRecords.length} 条）与全局灵感库（${inspirationTrashRecords.length} 条）共 ${totalCount} 条废稿记录`
        : bookTrashRecords.length > 0
          ? `当前作品废稿箱中的 ${bookTrashRecords.length} 条记录`
          : `灵感废稿箱中的 ${inspirationTrashRecords.length} 条记录`;
    const scopeDescEn =
      bookTrashRecords.length > 0 && inspirationTrashRecords.length > 0
        ? `all ${totalCount} trash records (${bookTrashRecords.length} in this book and ${inspirationTrashRecords.length} in global sparks)`
        : bookTrashRecords.length > 0
          ? `all ${bookTrashRecords.length} trash record(s) in this book`
          : `all ${inspirationTrashRecords.length} record(s) in global sparks trash`;

    const ok = await confirm({
      title: tr('清空废稿箱', 'Empty Trash'),
      message: tr(
        `将永久清空${scopeDescZh}，此操作不可撤销。\n\n请放心：清空废稿箱绝不会删除磁盘上的章节正文 .md 文件或单章版本历史。`,
        `This will permanently clear ${scopeDescEn}. This action cannot be undone.\n\nChapter .md manuscript files and chapter version histories on disk will never be deleted.`
      ),
      confirmText: tr('永久清空', 'Empty Trash'),
      danger: true,
    });
    if (!ok) return;

    setBusy(true);
    try {
      if (bookTrashRecords.length > 0) {
        await clearBookTrash();
      }
      if (inspirationTrashRecords.length > 0) {
        await clearInspirationTrash();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async () => {
    if (!selectedRecord || busy) return;
    setBusy(true);
    try {
      if (selectedRecord.entityKind === 'inspiration') {
        await restoreInspirationTrashRecord(selectedRecord.trashId);
      } else {
        await restoreBookTrashRecord(selectedRecord.trashId, conflictStrategy);
      }
      setMobileShowDetail(false);
    } finally {
      setBusy(false);
    }
  };

  const handleRequestPermanentDelete = async () => {
    if (!selectedRecord || busy) return;

    if (selectedRecord.entityKind === 'chapter') {
      setChapterDeletePanelOpen(true);
      setTrashManuscriptFile(false);
      setRemoveChapterGit(false);
      setChapterRefs(null);
      setChapterRefsLoading(true);
      try {
        const refs = await checkChapterTrashRefs(selectedRecord);
        setChapterRefs(refs);
      } catch (err) {
        console.error('Failed to check chapter trash refs:', err);
        setChapterRefs({
          linkedNotePath: selectedRecord.entity.linkedNotePath,
          noteExists: false,
          noteReferencedByBranches: [],
          manuscriptGitId: selectedRecord.entity.manuscriptGitId || selectedRecord.entity.id,
          gitDirExists: false,
          gitReferencedByBranches: [],
        });
      } finally {
        setChapterRefsLoading(false);
      }
      return;
    }

    const ok = await confirm({
      title: tr('彻底删除废稿', 'Delete Permanently'),
      message: tr(
        `确定彻底删除「${selectedRecord.title}」？彻底删除后将无法从废稿箱还原。`,
        `Permanently delete "${selectedRecord.title}"? This record cannot be restored afterward.`
      ),
      confirmText: tr('彻底删除', 'Delete Permanently'),
      danger: true,
    });
    if (!ok) return;

    setBusy(true);
    try {
      if (selectedRecord.entityKind === 'inspiration') {
        await permanentlyDeleteInspirationTrashRecord(selectedRecord.trashId);
      } else {
        await permanentlyDeleteBookTrashRecord(selectedRecord.trashId);
      }
      setMobileShowDetail(false);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmChapterPermanentDelete = async () => {
    if (!selectedRecord || selectedRecord.entityKind !== 'chapter' || busy) return;
    setBusy(true);
    try {
      await permanentlyDeleteBookTrashRecord(selectedRecord.trashId, {
        trashManuscriptFile,
        removeChapterGit,
      });
      setChapterDeletePanelOpen(false);
      setMobileShowDetail(false);
    } finally {
      setBusy(false);
    }
  };

  const handleOpenManuscriptNote = async (notePath: string) => {
    if (!obsidianHost?.openVaultNote) return;
    const opened = await obsidianHost.openVaultNote(notePath);
    if (!opened) {
      notify(
        tr(`未能找到笔记：${notePath}`, `Could not find note: ${notePath}`),
        'error'
      );
    }
  };

  const renderEntityPreview = (record: AnyTrashRecord) => {
    if (record.entityKind === 'plot') {
      return (
        <PlotDetailPreview
          record={record}
          resolveAssetUrl={resolveAssetUrl}
          locale={locale}
          tr={tr}
        />
      );
    }
    if (record.entityKind === 'chapter') {
      return (
        <ChapterDetailPreview
          record={record}
          plotCards={repo.data.plotCards}
          canOpenVaultNote={Boolean(obsidianHost?.openVaultNote)}
          onOpenVaultNote={handleOpenManuscriptNote}
          locale={locale}
          tr={tr}
        />
      );
    }
    if (record.entityKind === 'character') {
      return (
        <CharacterDetailPreview
          record={record}
          liveCharacters={repo.data.characters}
          resolveAssetUrl={resolveAssetUrl}
          tr={tr}
        />
      );
    }
    if (record.entityKind === 'world') {
      return (
        <WorldDetailPreview
          record={record}
          resolveAssetUrl={resolveAssetUrl}
          tr={tr}
        />
      );
    }
    if (record.entityKind === 'foreshadowing') {
      return (
        <ForeshadowingDetailPreview
          record={record}
          plotCards={repo.data.plotCards}
          locale={locale}
          tr={tr}
        />
      );
    }
    return (
      <InspirationDetailPreview
        record={record}
        resolveMediaUrl={resolveMediaUrl}
        onOpenExternalLink={openExternalLink}
        canOpenVaultNote={Boolean(obsidianHost?.openVaultNote)}
        onOpenVaultNote={handleOpenManuscriptNote}
        tr={tr}
      />
    );
  };

  const formatBranchList = (branches: string[]) =>
    branches
      .map((b) => formatBranchDisplayName(b, locale))
      .join(isEn ? ', ' : '、');

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-3 sm:p-5 backdrop-blur-[2px]"
      onClick={() => setTrashModalOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label={tr('废稿箱', 'Trash & Scraps')}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-[94vw] max-w-5xl h-[82vh] rounded-2xl overflow-hidden flex flex-col border"
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-ink)',
          boxShadow: 'var(--shadow-float)',
          color: 'var(--text-ink)',
        }}
      >
        {/* Top Bar */}
        <header
          className="px-4 sm:px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-ink)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{
                background: 'var(--accent-amber-soft)',
                color: 'var(--accent-amber)',
              }}
            >
              <Trash2 className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-serif-editorial font-bold text-base tracking-wide truncate">
                  {tr('废稿箱', 'Trash & Scraps')}
                </h2>
                <span
                  className="text-xs font-mono-code px-2 py-0.5 rounded-full shrink-0"
                  style={{
                    background: 'var(--bg-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  {totalCount}
                </span>
              </div>
              <p className="text-xs truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {tr(
                  '全书跨分支共享 · 永不自动静默清空',
                  'Shared across all branches · Never auto-purged'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end min-w-[220px]">
            {/* Search input */}
            <div
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl border flex-1 sm:w-64 max-w-xs"
              style={{
                background: 'var(--bg-input)',
                borderColor: 'var(--border-input)',
              }}
            >
              <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-faint)' }} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={tr('搜索标题、摘要、分支、标签…', 'Search title, branch, tags…')}
                className="flex-1 min-w-0 bg-transparent text-[13px] outline-none border-0 shadow-none"
                style={{ color: 'var(--text-ink)' }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: 'var(--text-faint)' }}
                  aria-label={tr('清空搜索', 'Clear search')}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                void handleEmptyTrash();
              }}
              disabled={!canClearTarget || busy}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-90 shrink-0"
              style={{
                background: canClearTarget ? 'var(--accent-vermilion-soft)' : 'var(--bg-subtle)',
                color: canClearTarget ? 'var(--accent-vermilion)' : 'var(--text-faint)',
              }}
              title={tr(
                '永久清空废稿箱记录（不会删除磁盘正文 .md）',
                'Permanently empty trash records (disk .md files stay safe)'
              )}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {activeFilter === 'inspiration'
                  ? tr('清空灵感废稿', 'Clear Sparks')
                  : tr('清空废稿箱', 'Empty Trash')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTrashModalOpen(false)}
              className="p-1.5 rounded-xl hover:bg-[var(--bg-hover)] cursor-pointer transition shrink-0"
              style={{ color: 'var(--text-muted)' }}
              title={tr('关闭废稿箱 (Esc)', 'Close Trash (Esc)')}
              aria-label={tr('关闭废稿箱', 'Close Trash')}
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </header>

        {/* Gentle cleanup suggestion when > 200 items */}
        {totalCount > 200 && (
          <div
            className="px-4 sm:px-5 py-2 border-b flex items-center gap-2 text-xs shrink-0"
            style={{
              background: 'var(--accent-amber-soft)',
              borderColor: 'var(--border-ink)',
              color: 'var(--accent-amber)',
            }}
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {tr(
                `废稿箱已累积 ${totalCount} 条记录。墨枝绝不会自动清理你的草稿，你可按需挑选彻底删除以保持列表清爽。`,
                `Trash currently holds ${totalCount} items. InkBranch never auto-purges drafts—feel free to tidy up entries you no longer need.`
              )}
            </span>
          </div>
        )}

        {/* Category Filter Strip */}
        <div
          className="px-4 sm:px-5 py-2.5 border-b flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0"
          style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
        >
          {FILTER_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeFilter === tab.id;
            const count = countsByKind[tab.id];
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveFilter(tab.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition whitespace-nowrap shrink-0 border"
                style={{
                  background: active ? 'var(--bg-surface)' : 'transparent',
                  borderColor: active ? 'var(--border-strong)' : 'transparent',
                  color: active ? 'var(--accent-text)' : 'var(--text-muted)',
                  boxShadow: active ? 'var(--shadow-card)' : 'none',
                }}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{isEn ? tab.en : tab.zh}</span>
                <span
                  className="font-mono-code text-xs px-1.5 py-0 rounded-md"
                  style={{
                    background: active ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
                    color: active ? 'var(--accent-text)' : 'var(--text-faint)',
                  }}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Master-Detail Split Body */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Column: List */}
          <aside
            className={`${
              mobileShowDetail ? 'hidden md:flex' : 'flex'
            } w-full md:w-[330px] lg:w-[365px] shrink-0 flex-col border-r overflow-hidden`}
            style={{
              background: 'var(--bg-canvas)',
              borderColor: 'var(--border-ink)',
            }}
          >
            {filteredRecords.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center"
                  style={{ background: 'var(--bg-subtle)', color: 'var(--text-faint)' }}
                >
                  <Trash2 className="w-5 h-5" />
                </div>
                <div className="space-y-1 max-w-[260px]">
                  <p className="text-sm font-semibold" style={{ color: 'var(--text-ink)' }}>
                    {totalCount === 0
                      ? tr('废稿箱空空如也', 'Trash is empty')
                      : tr('没有找到匹配的废稿', 'No matching items')}
                  </p>
                  <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    {totalCount === 0
                      ? tr(
                          '你在任何剧情线删除的情节、章节、角色、设定、伏笔或灵感，都会安全暂存于此，随时可跨分支找回。',
                          'Deleted plots, chapters, characters, world entries, clues, and sparks stay safely here and can be restored into any branch.'
                        )
                      : tr(
                          '试试切换上方分类筛选，或清空搜索关键词查看全部废稿。',
                          'Try switching category filters or clearing the search query.'
                        )}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
                {filteredRecords.map((record) => {
                  const isSelected = selectedRecord?.trashId === record.trashId;
                  const meta = getKindMeta(record.entityKind, locale);
                  const Icon = meta.icon;
                  const badges = buildAssetBadges(record, locale);
                  const sourceLabel =
                    record.entityKind === 'inspiration'
                      ? tr('全局灵感库', 'Global Sparks')
                      : tr(
                          `来自：${formatBranchDisplayName(record.sourceBranch, locale)}`,
                          `From: ${formatBranchDisplayName(record.sourceBranch, locale)}`
                        );

                  return (
                    <button
                      key={record.trashId}
                      type="button"
                      onClick={() => {
                        setSelectedTrashId(record.trashId);
                        setMobileShowDetail(true);
                      }}
                      className="w-full text-left p-3 rounded-xl border transition cursor-pointer space-y-2"
                      style={{
                        background: isSelected ? 'var(--bg-surface)' : 'var(--bg-elevated)',
                        borderColor: isSelected ? 'var(--accent-indigo)' : 'var(--border-ink)',
                        boxShadow: isSelected ? 'var(--shadow-card)' : 'none',
                      }}
                    >
                      <div className="flex items-start gap-2.5">
                        <div
                          className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
                          style={{ background: meta.bg, color: meta.color }}
                        >
                          <Icon className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13.5px] font-semibold truncate">
                              {record.title}
                            </span>
                            <span
                              className="text-xs shrink-0"
                              style={{ color: 'var(--text-faint)' }}
                            >
                              {formatRelativeTime(record.deletedAt, locale)}
                            </span>
                          </div>
                          {record.previewText && (
                            <p
                              className="text-[12.5px] leading-snug line-clamp-2 mt-1"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {record.previewText}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full"
                          style={{
                            background: 'var(--bg-subtle)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          {record.entityKind === 'inspiration' ? (
                            <Sparkles className="w-3 h-3 shrink-0" />
                          ) : (
                            <GitBranch className="w-3 h-3 shrink-0" />
                          )}
                          <span className="truncate max-w-[160px]">{sourceLabel}</span>
                        </span>

                        {badges.map((b) => (
                          <span
                            key={b}
                            className="text-xs px-2 py-0.5 rounded-full"
                            style={{
                              background: 'var(--accent-indigo-soft)',
                              color: 'var(--accent-text)',
                            }}
                          >
                            {b}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </aside>

          {/* Right Column: Detail Preview + Preflight + Actions */}
          <section
            className={`${
              mobileShowDetail ? 'flex' : 'hidden md:flex'
            } flex-1 min-w-0 flex-col overflow-hidden`}
            style={{ background: 'var(--bg-surface)' }}
          >
            {!selectedRecord ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-2">
                <p className="text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
                  {tr('选择左侧废稿条目以预览详情与还原方案', 'Select an item on the left to inspect and restore')}
                </p>
              </div>
            ) : (
              <>
                {/* Detail Scroll Area */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
                  {/* Mobile back button */}
                  <button
                    type="button"
                    onClick={() => setMobileShowDetail(false)}
                    className="md:hidden inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{tr('返回废稿列表', 'Back to list')}</span>
                  </button>

                  {/* Selected Record Header */}
                  {(() => {
                    const meta = getKindMeta(selectedRecord.entityKind, locale);
                    const Icon = meta.icon;
                    const sourceBranchText =
                      selectedRecord.entityKind === 'inspiration'
                        ? tr('全局灵感库（跨作品）', 'Global Sparks Library')
                        : tr(
                            `来源剧情线：${formatBranchDisplayName(selectedRecord.sourceBranch, locale)}`,
                            `Source branch: ${formatBranchDisplayName(selectedRecord.sourceBranch, locale)}`
                          );
                    return (
                      <div
                        className="pb-4 border-b space-y-2.5"
                        style={{ borderColor: 'var(--border-ink)' }}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-lg"
                            style={{ background: meta.bg, color: meta.color }}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{meta.label}</span>
                          </span>
                          <span
                            className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg"
                            style={{
                              background: 'var(--bg-subtle)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {selectedRecord.entityKind === 'inspiration' ? (
                              <Sparkles className="w-3.5 h-3.5" />
                            ) : (
                              <GitBranch className="w-3.5 h-3.5" />
                            )}
                            <span>{sourceBranchText}</span>
                          </span>
                          <span className="text-xs ml-auto" style={{ color: 'var(--text-faint)' }}>
                            {tr('删除于 ', 'Deleted ')}
                            {formatExactDateTime(selectedRecord.deletedAt)}
                          </span>
                        </div>
                        <h3 className="font-serif-editorial font-bold text-lg leading-snug">
                          {selectedRecord.title}
                        </h3>
                      </div>
                    );
                  })()}

                  {/* Entity Read-Only Content Preview */}
                  {renderEntityPreview(selectedRecord)}

                  {/* Restore Preflight Card */}
                  <div
                    className="rounded-xl border p-4 space-y-3"
                    style={{
                      background: 'var(--bg-canvas)',
                      borderColor: 'var(--border-ink)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ShieldCheck
                          className="w-4 h-4 shrink-0"
                          style={{ color: 'var(--accent-sage)' }}
                        />
                        <h4 className="text-[13.5px] font-semibold">
                          {tr('还原预检', 'Restore Preflight')}
                        </h4>
                      </div>
                      <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        {selectedRecord.entityKind === 'inspiration'
                          ? tr('目标：灵感素材库', 'Target: Sparks & Materials')
                          : tr(`目标：${currentBranchLabel}`, `Target: ${currentBranchLabel}`)}
                      </span>
                    </div>

                    {selectedRecord.entityKind === 'inspiration' ? (
                      <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        {tr(
                          '条目正文、标签、外链与未清理的配图引用将完整恢复至全局灵感素材库；若当前库中已存在同 ID 条目，将自动生成新副本避免覆盖。',
                          'Content, tags, links, and preserved image references will be restored to your Global Sparks library. If an entry with the same ID exists, a new copy will be created automatically.'
                        )}
                      </p>
                    ) : (
                      restorePreview && (
                        <div className="space-y-3">
                          {restorePreview.restorableItems.length > 0 && (
                            <div
                              className="rounded-xl p-3 space-y-1.5"
                              style={{ background: 'var(--accent-sage-soft)' }}
                            >
                              <div
                                className="flex items-center gap-1.5 text-xs font-semibold"
                                style={{ color: 'var(--accent-sage)' }}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {tr('将自动接回以下关联项', 'Will automatically re-attach')}
                                </span>
                              </div>
                              <ul className="space-y-1 pl-5 list-disc text-[13px]" style={{ color: 'var(--text-ink)' }}>
                                {restorePreview.restorableItems.map((item) => (
                                  <li key={item}>{item}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {restorePreview.skippedItems.length > 0 && (
                            <div
                              className="rounded-xl p-3 space-y-1.5"
                              style={{ background: 'var(--bg-subtle)' }}
                            >
                              <div
                                className="text-xs font-semibold"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {tr(
                                  '当前剧情线不存在，以下项将被安全跳过',
                                  'Missing in current branch — will be safely skipped'
                                )}
                              </div>
                              <ul
                                className="space-y-1 pl-5 list-disc text-[13px]"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {restorePreview.skippedItems.map((item) => (
                                  <li key={item}>{item}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {restorePreview.restorableItems.length === 0 &&
                            restorePreview.skippedItems.length === 0 && (
                              <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
                                {tr(
                                  '该条目无额外外部引用，将直接还原到当前剧情线。',
                                  'No extra external references to reconcile—will restore directly into the current branch.'
                                )}
                              </p>
                            )}

                          {/* ID Conflict Resolution Selector */}
                          {restorePreview.hasIdConflict && (
                            <div
                              className="rounded-xl border p-3.5 space-y-2.5"
                              style={{
                                background: 'var(--accent-amber-soft)',
                                borderColor: 'var(--accent-amber)',
                              }}
                            >
                              <div
                                className="flex items-start gap-2 text-[13px] font-semibold"
                                style={{ color: 'var(--accent-amber)' }}
                              >
                                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                                <span>
                                  {tr(
                                    `当前剧情线已存在同 ID 条目「${restorePreview.existingTitle || selectedRecord.title}」，请选择还原方式：`,
                                    `Current branch already contains an item with the same ID ("${restorePreview.existingTitle || selectedRecord.title}"). Choose how to restore:`
                                  )}
                                </span>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  onClick={() => setConflictStrategy('duplicate')}
                                  className="text-left p-2.5 rounded-xl border cursor-pointer transition"
                                  style={{
                                    background:
                                      conflictStrategy === 'duplicate'
                                        ? 'var(--bg-surface)'
                                        : 'transparent',
                                    borderColor:
                                      conflictStrategy === 'duplicate'
                                        ? 'var(--accent-indigo)'
                                        : 'var(--border-ink)',
                                  }}
                                >
                                  <div className="flex items-center gap-2 text-[13px] font-semibold">
                                    <span
                                      className="w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center shrink-0"
                                      style={{
                                        borderColor:
                                          conflictStrategy === 'duplicate'
                                            ? 'var(--accent-indigo)'
                                            : 'var(--border-strong)',
                                      }}
                                    >
                                      {conflictStrategy === 'duplicate' && (
                                        <span
                                          className="w-1.5 h-1.5 rounded-full"
                                          style={{ background: 'var(--accent-indigo)' }}
                                        />
                                      )}
                                    </span>
                                    <span>{tr('作为新副本还原（推荐）', 'Restore as new copy (Recommended)')}</span>
                                  </div>
                                  <p className="text-xs mt-1 pl-5.5" style={{ color: 'var(--text-muted)' }}>
                                    {tr(
                                      '保留当前分支现有条目，为废稿分配新 ID 并行恢复。',
                                      'Keep the existing entry and restore this item with a new ID.'
                                    )}
                                  </p>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setConflictStrategy('replace')}
                                  className="text-left p-2.5 rounded-xl border cursor-pointer transition"
                                  style={{
                                    background:
                                      conflictStrategy === 'replace'
                                        ? 'var(--bg-surface)'
                                        : 'transparent',
                                    borderColor:
                                      conflictStrategy === 'replace'
                                        ? 'var(--accent-vermilion)'
                                        : 'var(--border-ink)',
                                  }}
                                >
                                  <div className="flex items-center gap-2 text-[13px] font-semibold">
                                    <span
                                      className="w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center shrink-0"
                                      style={{
                                        borderColor:
                                          conflictStrategy === 'replace'
                                            ? 'var(--accent-vermilion)'
                                            : 'var(--border-strong)',
                                      }}
                                    >
                                      {conflictStrategy === 'replace' && (
                                        <span
                                          className="w-1.5 h-1.5 rounded-full"
                                          style={{ background: 'var(--accent-vermilion)' }}
                                        />
                                      )}
                                    </span>
                                    <span>{tr('覆盖当前分支同名条目', 'Overwrite existing entry')}</span>
                                  </div>
                                  <p className="text-xs mt-1 pl-5.5" style={{ color: 'var(--text-muted)' }}>
                                    {tr(
                                      '用这份废稿内容替换当前剧情线中同 ID 的条目。',
                                      'Replace the existing entry in this branch with the trashed version.'
                                    )}
                                  </p>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    )}
                  </div>

                  {/* Inline Chapter Permanent Delete Sub-Panel */}
                  {selectedRecord.entityKind === 'chapter' && chapterDeletePanelOpen && (
                    <div
                      className="rounded-xl border p-4 space-y-3"
                      style={{
                        background: 'var(--accent-vermilion-soft)',
                        borderColor: 'var(--accent-vermilion)',
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2">
                          <AlertTriangle
                            className="w-4.5 h-4.5 shrink-0 mt-0.5"
                            style={{ color: 'var(--accent-vermilion)' }}
                          />
                          <div>
                            <h4
                              className="text-sm font-semibold"
                              style={{ color: 'var(--accent-vermilion)' }}
                            >
                              {tr('确认彻底删除章节废稿', 'Confirm Permanent Chapter Deletion')}
                            </h4>
                            <p
                              className="text-[13px] mt-0.5 leading-relaxed"
                              style={{ color: 'var(--text-ink)' }}
                            >
                              {tr(
                                '默认仅移除大纲废稿记录，不会触碰磁盘上的正文文件或单章版本库。如需一并清理，请核对跨分支引用后手动勾选：',
                                'By default, only the outline trash record is removed. Disk manuscript files and chapter version history remain untouched unless checked below:'
                              )}
                            </p>
                          </div>
                        </div>
                      </div>

                      {chapterRefsLoading ? (
                        <div
                          className="flex items-center gap-2 py-2 text-[13px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>
                            {tr(
                              '正在核验所有平行剧情线对该章正文与版本库的引用…',
                              'Checking cross-branch references for manuscript and chapter history…'
                            )}
                          </span>
                        </div>
                      ) : (
                        chapterRefs && (
                          <div
                            className="rounded-xl p-3 space-y-2.5 border"
                            style={{
                              background: 'var(--bg-surface)',
                              borderColor: 'var(--border-ink)',
                            }}
                          >
                            {/* Manuscript .md check */}
                            {chapterRefs.noteExists &&
                            chapterRefs.noteReferencedByBranches.length === 0 ? (
                              <label className="flex items-start gap-2.5 text-[13px] cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={trashManuscriptFile}
                                  onChange={(e) => setTrashManuscriptFile(e.target.checked)}
                                  className="mt-1 shrink-0 cursor-pointer"
                                />
                                <span className="leading-relaxed">
                                  {tr(
                                    `同时将关联正文移入系统回收站（${chapterRefs.linkedNotePath || ''}）`,
                                    `Also move linked manuscript to system trash (${chapterRefs.linkedNotePath || ''})`
                                  )}
                                </span>
                              </label>
                            ) : chapterRefs.noteExists &&
                              chapterRefs.noteReferencedByBranches.length > 0 ? (
                              <div
                                className="flex items-start gap-2.5 text-[13px] p-2.5 rounded-lg"
                                style={{
                                  background: 'var(--accent-amber-soft)',
                                  color: 'var(--accent-amber)',
                                }}
                              >
                                <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                                <span className="leading-relaxed font-medium">
                                  {tr(
                                    `其他剧情线（${formatBranchList(chapterRefs.noteReferencedByBranches)}）仍关联此正文（${chapterRefs.linkedNotePath || ''}），已自动保护`,
                                    `Other branch(es) (${formatBranchList(chapterRefs.noteReferencedByBranches)}) still reference this manuscript (${chapterRefs.linkedNotePath || ''}) — automatically protected`
                                  )}
                                </span>
                              </div>
                            ) : (
                              <div
                                className="flex items-center gap-2 text-xs"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                <FileText className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {chapterRefs.linkedNotePath
                                    ? tr(
                                        `关联正文（${chapterRefs.linkedNotePath}）未在磁盘检测到，仅删除大纲废稿记录`,
                                        `Linked manuscript (${chapterRefs.linkedNotePath}) not found on disk — outline record only`
                                      )
                                    : tr(
                                        '本章未绑定磁盘正文 .md 文件',
                                        'No linked disk .md manuscript file for this chapter'
                                      )}
                                </span>
                              </div>
                            )}

                            {/* Chapter mini-Git check */}
                            {chapterRefs.gitDirExists &&
                            chapterRefs.gitReferencedByBranches.length === 0 ? (
                              <label className="flex items-start gap-2.5 text-[13px] cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={removeChapterGit}
                                  onChange={(e) => setRemoveChapterGit(e.target.checked)}
                                  className="mt-1 shrink-0 cursor-pointer"
                                />
                                <span className="leading-relaxed">
                                  {tr(
                                    '同时清理本章独立版本库（manuscript-git）',
                                    'Also remove chapter version repository (manuscript-git)'
                                  )}
                                </span>
                              </label>
                            ) : chapterRefs.gitDirExists &&
                              chapterRefs.gitReferencedByBranches.length > 0 ? (
                              <div
                                className="flex items-start gap-2.5 text-[13px] p-2.5 rounded-lg"
                                style={{
                                  background: 'var(--accent-amber-soft)',
                                  color: 'var(--accent-amber)',
                                }}
                              >
                                <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                                <span className="leading-relaxed font-medium">
                                  {tr(
                                    `其他剧情线（${formatBranchList(chapterRefs.gitReferencedByBranches)}）仍共享此版本库，已自动保护`,
                                    `Other branch(es) (${formatBranchList(chapterRefs.gitReferencedByBranches)}) still share this chapter history — automatically protected`
                                  )}
                                </span>
                              </div>
                            ) : null}
                          </div>
                        )
                      )}

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setChapterDeletePanelOpen(false)}
                          disabled={busy}
                          className="px-3.5 py-2 rounded-xl text-[13px] font-medium cursor-pointer transition hover:bg-[var(--bg-hover)]"
                          style={{ background: 'var(--bg-surface)', color: 'var(--text-ink)' }}
                        >
                          {tr('取消', 'Cancel')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void handleConfirmChapterPermanentDelete();
                          }}
                          disabled={busy || chapterRefsLoading}
                          className="px-4 py-2 rounded-xl text-[13px] font-medium text-white cursor-pointer transition hover:opacity-90 disabled:opacity-50"
                          style={{ background: 'var(--accent-vermilion)' }}
                        >
                          {tr('确认彻底删除', 'Confirm Delete')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Bottom Action Bar */}
                <footer
                  className="px-4 sm:px-6 py-3.5 border-t flex flex-wrap items-center justify-between gap-3 shrink-0"
                  style={{
                    background: 'var(--bg-surface)',
                    borderColor: 'var(--border-ink)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      void handleRequestPermanentDelete();
                    }}
                    disabled={busy}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[13px] font-medium cursor-pointer transition hover:opacity-90 disabled:opacity-40"
                    style={{
                      background: 'var(--accent-vermilion-soft)',
                      color: 'var(--accent-vermilion)',
                    }}
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span>{tr('彻底删除', 'Delete Permanently')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      void handleRestore();
                    }}
                    disabled={busy}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl text-[13.5px] font-semibold text-white cursor-pointer transition hover:opacity-95 disabled:opacity-50 shadow-sm"
                    style={{ background: 'var(--accent-indigo)' }}
                  >
                    <RotateCcw className="w-4 h-4 shrink-0" />
                    <span>
                      {selectedRecord.entityKind === 'inspiration'
                        ? tr('还原到灵感素材库', 'Restore to Sparks Library')
                        : tr(
                            `还原到当前剧情线（${currentBranchLabel}）`,
                            `Restore to "${currentBranchLabel}"`
                          )}
                    </span>
                  </button>
                </footer>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// Entity Detail Preview Subcomponents (Read-Only)
// ============================================================================

const SectionLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="text-xs font-semibold mb-1.5" style={{ color: 'var(--text-muted)' }}>
    {children}
  </div>
);

const PlotDetailPreview: React.FC<{
  record: PlotTrashRecord;
  resolveAssetUrl: (ref?: string) => string;
  locale: 'zh' | 'en';
  tr: (zh: string, en: string) => string;
}> = ({ record, resolveAssetUrl, locale, tr }) => {
  const { entity, detached } = record;
  return (
    <div className="space-y-4 text-[13.5px]">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="text-xs px-2.5 py-0.5 rounded-full font-medium"
          style={{ background: 'var(--bg-subtle)', color: 'var(--text-ink)' }}
        >
          {getPlotStatusLabel(entity.status, locale)}
        </span>
        {entity.timeLabel && (
          <span
            className="text-xs px-2.5 py-0.5 rounded-full"
            style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
          >
            {entity.timeLabel}
          </span>
        )}
        {detached.actNameSnapshot && (
          <span
            className="text-xs px-2.5 py-0.5 rounded-full"
            style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
          >
            {tr('原横轴：', 'Column: ')}
            {detached.actNameSnapshot}
          </span>
        )}
        {detached.trackNameSnapshot && (
          <span
            className="text-xs px-2.5 py-0.5 rounded-full"
            style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
          >
            {tr('原纵轴：', 'Track: ')}
            {detached.trackNameSnapshot}
          </span>
        )}
        {typeof entity.tension === 'number' && (
          <span
            className="text-xs px-2.5 py-0.5 rounded-full"
            style={{ background: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}
          >
            {tr(`张力 ${entity.tension}`, `Tension ${entity.tension}`)}
          </span>
        )}
      </div>

      {entity.summary && (
        <div>
          <SectionLabel>{tr('情节细纲', 'Summary')}</SectionLabel>
          <p className="leading-relaxed whitespace-pre-wrap">{entity.summary}</p>
        </div>
      )}

      {entity.beats && entity.beats.length > 0 && (
        <div>
          <SectionLabel>{tr(`细纲桥段（${entity.beats.length}）`, `Beats (${entity.beats.length})`)}</SectionLabel>
          <ol className="space-y-1.5 list-decimal pl-5">
            {entity.beats.map((beat, idx) => (
              <li key={idx} className="leading-relaxed">
                {beat}
              </li>
            ))}
          </ol>
        </div>
      )}

      {entity.notes && (
        <div>
          <SectionLabel>{tr('作者备注', 'Notes')}</SectionLabel>
          <p
            className="leading-relaxed whitespace-pre-wrap p-3 rounded-xl"
            style={{ background: 'var(--bg-canvas)', color: 'var(--text-muted)' }}
          >
            {entity.notes}
          </p>
        </div>
      )}

      {entity.tags && entity.tags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <Tag className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
          {entity.tags.map((t) => (
            <span
              key={t}
              className="text-xs px-2 py-0.5 rounded-full"
              style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
            >
              #{t}
            </span>
          ))}
        </div>
      )}

      {(detached.chapterPlacements.length > 0 || detached.edges.length > 0) && (
        <div
          className="rounded-xl p-3.5 space-y-2 border"
          style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
        >
          <SectionLabel>{tr('随删剥离的章节与连线', 'Detached Chapters & Edges')}</SectionLabel>
          {detached.chapterPlacements.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {detached.chapterPlacements.map((pl) => (
                <span
                  key={pl.chapterId}
                  className="text-xs px-2.5 py-1 rounded-lg"
                  style={{ background: 'var(--bg-surface)', color: 'var(--text-ink)' }}
                >
                  {tr('章节：', 'Chapter: ')}
                  {pl.chapterTitle}
                </span>
              ))}
            </div>
          )}
          {detached.edges.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {detached.edges.map((edge) => (
                <span
                  key={edge.id}
                  className="text-xs px-2.5 py-1 rounded-lg"
                  style={{ background: 'var(--bg-surface)', color: 'var(--text-muted)' }}
                >
                  {tr('连线', 'Edge')}
                  {edge.label ? ` · ${edge.label}` : ''}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {entity.images && entity.images.length > 0 && (
        <div>
          <SectionLabel>{tr(`参考图（${entity.images.length}）`, `Images (${entity.images.length})`)}</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {entity.images.map((ref) => {
              const url = resolveAssetUrl(ref);
              return url ? (
                <img
                  key={ref}
                  src={url}
                  alt=""
                  className="w-20 h-20 object-cover rounded-xl border"
                  style={{ borderColor: 'var(--border-ink)' }}
                />
              ) : (
                <span
                  key={ref}
                  className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg"
                  style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{ref}</span>
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

const ChapterDetailPreview: React.FC<{
  record: ChapterTrashRecord;
  plotCards: { id: string; title: string }[];
  canOpenVaultNote: boolean;
  onOpenVaultNote: (notePath: string) => Promise<void>;
  locale: 'zh' | 'en';
  tr: (zh: string, en: string) => string;
}> = ({ record, plotCards, canOpenVaultNote, onOpenVaultNote, locale, tr }) => {
  const { entity, detached } = record;
  const livePlotTitleMap = useMemo(
    () => new Map(plotCards.map((c) => [c.id, c.title])),
    [plotCards]
  );

  return (
    <div className="space-y-4 text-[13.5px]">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="text-xs px-2.5 py-0.5 rounded-full font-medium"
          style={{ background: 'var(--bg-subtle)', color: 'var(--text-ink)' }}
        >
          {getPlotStatusLabel(entity.status, locale)}
        </span>
        {typeof entity.targetWords === 'number' && entity.targetWords > 0 && (
          <span
            className="text-xs px-2.5 py-0.5 rounded-full"
            style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
          >
            {tr(`目标 ${entity.targetWords} 字`, `Target ${entity.targetWords} words`)}
          </span>
        )}
      </div>

      {entity.hook && (
        <div>
          <SectionLabel>{tr('章末钩子 / 断章点', 'Chapter Hook')}</SectionLabel>
          <p className="leading-relaxed whitespace-pre-wrap">{entity.hook}</p>
        </div>
      )}

      {entity.notes && (
        <div>
          <SectionLabel>{tr('章节备注', 'Chapter Notes')}</SectionLabel>
          <p
            className="leading-relaxed whitespace-pre-wrap p-3 rounded-xl"
            style={{ background: 'var(--bg-canvas)', color: 'var(--text-muted)' }}
          >
            {entity.notes}
          </p>
        </div>
      )}

      <div>
        <SectionLabel>
          {tr(`原包含情节（${entity.sceneIds.length}）`, `Original Plots (${entity.sceneIds.length})`)}
        </SectionLabel>
        {entity.sceneIds.length === 0 ? (
          <p className="text-[13px]" style={{ color: 'var(--text-faint)' }}>
            {tr('本章未编排情节', 'No plots assigned to this chapter')}
          </p>
        ) : (
          <ol className="space-y-1.5 list-decimal pl-5">
            {entity.sceneIds.map((sid, idx) => {
              const title =
                livePlotTitleMap.get(sid) ||
                detached.sceneTitlesSnapshot?.[sid] ||
                sid;
              const alive = livePlotTitleMap.has(sid);
              return (
                <li key={`${sid}-${idx}`} className="leading-relaxed">
                  <span>{title}</span>
                  {!alive && (
                    <span className="text-xs ml-2" style={{ color: 'var(--text-faint)' }}>
                      {tr('（当前分支已不存在）', '(missing in current branch)')}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {entity.linkedNotePath && (
        <div
          className="rounded-xl border p-3.5 space-y-2"
          style={{
            background: 'var(--accent-sage-soft)',
            borderColor: 'var(--border-ink)',
          }}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div
              className="flex items-center gap-1.5 text-xs font-semibold"
              style={{ color: 'var(--accent-sage)' }}
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>{tr('关联正文笔记（已安全保留）', 'Linked Manuscript Note (Preserved)')}</span>
            </div>
            {canOpenVaultNote && (
              <button
                type="button"
                onClick={() => {
                  void onOpenVaultNote(entity.linkedNotePath!);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-lg cursor-pointer transition hover:opacity-90"
                style={{
                  background: 'var(--bg-surface)',
                  color: 'var(--accent-text)',
                }}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{tr('查看原正文笔记', 'Open Manuscript Note')}</span>
              </button>
            )}
          </div>
          <p className="font-mono-code text-xs break-all" style={{ color: 'var(--text-ink)' }}>
            {entity.linkedNotePath}
          </p>
        </div>
      )}
    </div>
  );
};

const CharacterDetailPreview: React.FC<{
  record: CharacterTrashRecord;
  liveCharacters: { id: string; name: string }[];
  resolveAssetUrl: (ref?: string) => string;
  tr: (zh: string, en: string) => string;
}> = ({ record, liveCharacters, resolveAssetUrl, tr }) => {
  const { entity, detached } = record;
  const liveCharMap = useMemo(
    () => new Map(liveCharacters.map((c) => [c.id, c.name])),
    [liveCharacters]
  );
  const avatarUrl = entity.avatar ? resolveAssetUrl(entity.avatar) : '';

  return (
    <div className="space-y-4 text-[13.5px]">
      <div className="flex items-start gap-3">
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={entity.name}
            className="w-14 h-14 rounded-xl object-cover border shrink-0"
            style={{ borderColor: 'var(--border-ink)' }}
          />
        ) : (
          <div
            className="w-12 h-12 rounded-xl flex items-center justify-center text-white font-serif-editorial font-bold text-base shrink-0"
            style={{ background: entity.color || 'var(--accent-indigo)' }}
          >
            {(entity.name || '?').slice(0, 1)}
          </div>
        )}
        <div className="flex flex-wrap gap-1.5 min-w-0">
          {entity.alias && (
            <span
              className="text-xs px-2.5 py-0.5 rounded-full"
              style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
            >
              {tr('别名：', 'Alias: ')}
              {entity.alias}
            </span>
          )}
          {entity.role && (
            <span
              className="text-xs px-2.5 py-0.5 rounded-full font-medium"
              style={{ background: 'var(--accent-indigo-soft)', color: 'var(--accent-text)' }}
            >
              {entity.role}
            </span>
          )}
          {entity.faction && (
            <span
              className="text-xs px-2.5 py-0.5 rounded-full"
              style={{ background: 'var(--bg-subtle)', color: 'var(--text-ink)' }}
            >
              {tr('阵营：', 'Faction: ')}
              {entity.faction}
            </span>
          )}
          {entity.archetype && (
            <span
              className="text-xs px-2.5 py-0.5 rounded-full"
              style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
            >
              {entity.archetype}
            </span>
          )}
          {entity.age && (
            <span
              className="text-xs px-2.5 py-0.5 rounded-full"
              style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
            >
              {entity.age}
            </span>
          )}
        </div>
      </div>

      {entity.fateInBranch && (
        <div
          className="rounded-xl p-3 border"
          style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
        >
          <SectionLabel>{tr('此分支命运 / 结局', 'Fate in Branch')}</SectionLabel>
          <p className="leading-relaxed whitespace-pre-wrap">{entity.fateInBranch}</p>
        </div>
      )}

      {entity.summary && (
        <div>
          <SectionLabel>{tr('角色简介', 'Summary')}</SectionLabel>
          <p className="leading-relaxed whitespace-pre-wrap">{entity.summary}</p>
        </div>
      )}

      {entity.motivation && (
        <div>
          <SectionLabel>{tr('核心动机', 'Motivation')}</SectionLabel>
          <p className="leading-relaxed whitespace-pre-wrap">{entity.motivation}</p>
        </div>
      )}

      {entity.notes && (
        <div>
          <SectionLabel>{tr('备注', 'Notes')}</SectionLabel>
          <p
            className="leading-relaxed whitespace-pre-wrap p-3 rounded-xl"
            style={{ background: 'var(--bg-canvas)', color: 'var(--text-muted)' }}
          >
            {entity.notes}
          </p>
        </div>
      )}

      {(detached.relations.length > 0 || detached.stateChanges.length > 0) && (
        <div
          className="rounded-xl p-3.5 space-y-2.5 border"
          style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
        >
          {detached.relations.length > 0 && (
            <div>
              <SectionLabel>
                {tr(
                  `随删剥离的人物关系（${detached.relations.length}）`,
                  `Detached Relations (${detached.relations.length})`
                )}
              </SectionLabel>
              <div className="flex flex-wrap gap-1.5">
                {detached.relations.map((rel) => {
                  const otherId = rel.sourceId === entity.id ? rel.targetId : rel.sourceId;
                  const otherName = liveCharMap.get(otherId) || otherId;
                  return (
                    <span
                      key={rel.id}
                      className="text-xs px-2.5 py-1 rounded-lg"
                      style={{ background: 'var(--bg-surface)', color: 'var(--text-ink)' }}
                    >
                      {rel.label || tr('关联', 'Link')} ↔ {otherName}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {detached.stateChanges.length > 0 && (
            <div>
              <SectionLabel>
                {tr(
                  `随删剥离的状态变动（${detached.stateChanges.length}）`,
                  `Detached State Changes (${detached.stateChanges.length})`
                )}
              </SectionLabel>
              <ul className="space-y-1 text-[13px]">
                {detached.stateChanges.map((sc) => (
                  <li key={`${sc.sceneId}-${sc.stateChange.id}`} className="leading-relaxed">
                    <span className="font-medium">[{sc.sceneTitle}]</span>{' '}
                    <span style={{ color: 'var(--accent-text)' }}>{sc.stateChange.category}</span>：
                    {sc.stateChange.detail}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const WorldDetailPreview: React.FC<{
  record: WorldTrashRecord;
  resolveAssetUrl: (ref?: string) => string;
  tr: (zh: string, en: string) => string;
}> = ({ record, resolveAssetUrl, tr }) => {
  const { entity } = record;
  return (
    <div className="space-y-4 text-[13.5px]">
      {entity.category && (
        <div>
          <span
            className="text-xs px-2.5 py-1 rounded-full font-medium"
            style={{ background: 'var(--accent-indigo-soft)', color: 'var(--accent-text)' }}
          >
            {entity.category}
          </span>
        </div>
      )}

      {entity.summary && (
        <div>
          <SectionLabel>{tr('设定摘要', 'Summary')}</SectionLabel>
          <p className="leading-relaxed whitespace-pre-wrap">{entity.summary}</p>
        </div>
      )}

      {entity.details && (
        <div>
          <SectionLabel>{tr('详细说明', 'Details')}</SectionLabel>
          <p
            className="leading-relaxed whitespace-pre-wrap p-3.5 rounded-xl"
            style={{ background: 'var(--bg-canvas)' }}
          >
            {entity.details}
          </p>
        </div>
      )}

      {entity.attributes && entity.attributes.length > 0 && (
        <div>
          <SectionLabel>{tr('设定属性', 'Attributes')}</SectionLabel>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {entity.attributes.map((attr, idx) => (
              <div
                key={`${attr.key}-${idx}`}
                className="px-3 py-2 rounded-xl border text-[13px]"
                style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
              >
                <div className="text-xs" style={{ color: 'var(--text-faint)' }}>
                  {attr.key}
                </div>
                <div className="font-medium mt-0.5">{attr.value}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {record.mediaRefs.length > 0 && (
        <div>
          <SectionLabel>{tr(`地图与参考图（${record.mediaRefs.length}）`, `Maps & Images (${record.mediaRefs.length})`)}</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {record.mediaRefs.map((ref) => {
              const url = resolveAssetUrl(ref);
              return url ? (
                <img
                  key={ref}
                  src={url}
                  alt=""
                  className="w-24 h-20 object-cover rounded-xl border"
                  style={{ borderColor: 'var(--border-ink)' }}
                />
              ) : (
                <span
                  key={ref}
                  className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg"
                  style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{ref}</span>
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

const ForeshadowingDetailPreview: React.FC<{
  record: ForeshadowingTrashRecord;
  plotCards: { id: string; title: string }[];
  locale: 'zh' | 'en';
  tr: (zh: string, en: string) => string;
}> = ({ record, plotCards, locale, tr }) => {
  const { entity, detached } = record;
  const livePlotMap = useMemo(
    () => new Map(plotCards.map((c) => [c.id, c.title])),
    [plotCards]
  );

  return (
    <div className="space-y-4 text-[13.5px]">
      <div>
        <span
          className="text-xs px-2.5 py-1 rounded-full font-medium"
          style={{ background: 'var(--bg-subtle)', color: 'var(--text-ink)' }}
        >
          {getForeshadowingStatusLabel(entity.status, locale)}
        </span>
      </div>

      {entity.summary && (
        <div>
          <SectionLabel>{tr('伏笔简介', 'Summary')}</SectionLabel>
          <p className="leading-relaxed whitespace-pre-wrap">{entity.summary}</p>
        </div>
      )}

      {entity.authorNote && (
        <div>
          <SectionLabel>{tr('作者备注', 'Author Note')}</SectionLabel>
          <p
            className="leading-relaxed whitespace-pre-wrap p-3 rounded-xl"
            style={{ background: 'var(--bg-canvas)', color: 'var(--text-muted)' }}
          >
            {entity.authorNote}
          </p>
        </div>
      )}

      <div>
        <SectionLabel>
          {tr(
            `埋设 / 推进 / 回收里程碑（${entity.milestones.length}）`,
            `Milestones (${entity.milestones.length})`
          )}
        </SectionLabel>
        {entity.milestones.length === 0 ? (
          <p className="text-[13px]" style={{ color: 'var(--text-faint)' }}>
            {tr('暂无节点记录', 'No milestones recorded')}
          </p>
        ) : (
          <div className="space-y-2">
            {entity.milestones.map((ms) => {
              const sceneTitle =
                livePlotMap.get(ms.sceneId) ||
                detached.sceneTitlesSnapshot?.[ms.sceneId] ||
                ms.sceneId;
              const alive = livePlotMap.has(ms.sceneId);
              return (
                <div
                  key={ms.id}
                  className="p-3 rounded-xl border space-y-1"
                  style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className="px-2 py-0.5 rounded-full font-semibold"
                      style={{
                        background: 'var(--accent-indigo-soft)',
                        color: 'var(--accent-text)',
                      }}
                    >
                      {getForeshadowingKindLabel(ms.kind, locale)}
                    </span>
                    <span className="font-semibold" style={{ color: 'var(--text-ink)' }}>
                      {sceneTitle}
                    </span>
                    {!alive && (
                      <span style={{ color: 'var(--text-faint)' }}>
                        {tr('（当前分支已不存在）', '(missing in current branch)')}
                      </span>
                    )}
                  </div>
                  {ms.note && (
                    <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {ms.note}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

const InspirationDetailPreview: React.FC<{
  record: InspirationTrashRecord;
  resolveMediaUrl: (ref?: string) => string;
  onOpenExternalLink: (url: string) => Promise<void>;
  canOpenVaultNote: boolean;
  onOpenVaultNote: (notePath: string) => Promise<void>;
  tr: (zh: string, en: string) => string;
}> = ({
  record,
  resolveMediaUrl,
  onOpenExternalLink,
  canOpenVaultNote,
  onOpenVaultNote,
  tr,
}) => {
  const { entity } = record;
  const kind = getInspirationKind(entity);

  return (
    <div className="space-y-4 text-[13.5px]">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="text-xs px-2.5 py-0.5 rounded-full font-medium"
          style={{ background: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}
        >
          {kind === 'material' ? tr('资料素材', 'Material') : tr('闪念灵感', 'Spark')}
        </span>
        {entity.bookScope && (
          <span
            className="text-xs px-2.5 py-0.5 rounded-full"
            style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
          >
            {tr('适用作品：', 'Book scope: ')}
            {entity.bookScope}
          </span>
        )}
      </div>

      {entity.content && (
        <div>
          <SectionLabel>{tr('正文内容', 'Content')}</SectionLabel>
          <p
            className="leading-relaxed whitespace-pre-wrap p-3.5 rounded-xl"
            style={{ background: 'var(--bg-canvas)' }}
          >
            {entity.content}
          </p>
        </div>
      )}

      {entity.tags && entity.tags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <Tag className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
          {entity.tags.map((t) => (
            <span
              key={t}
              className="text-xs px-2 py-0.5 rounded-full"
              style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
            >
              #{t}
            </span>
          ))}
        </div>
      )}

      {entity.links && entity.links.length > 0 && (
        <div>
          <SectionLabel>{tr(`参考外链（${entity.links.length}）`, `Links (${entity.links.length})`)}</SectionLabel>
          <div className="space-y-1.5">
            {entity.links.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => {
                  void onOpenExternalLink(link.url);
                }}
                className="w-full text-left flex items-center justify-between gap-2 px-3 py-2 rounded-xl border hover:bg-[var(--bg-hover)] cursor-pointer transition"
                style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Link2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
                  <span className="truncate text-[13px] font-medium">
                    {link.title || link.url}
                  </span>
                </span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
              </button>
            ))}
          </div>
        </div>
      )}

      {entity.vaultNotes && entity.vaultNotes.length > 0 && (
        <div>
          <SectionLabel>{tr(`关联库内笔记（${entity.vaultNotes.length}）`, `Linked Notes (${entity.vaultNotes.length})`)}</SectionLabel>
          <div className="space-y-1.5">
            {entity.vaultNotes.map((vn) => (
              <div
                key={vn.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-[13px]"
                style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
              >
                <span className="truncate">{vn.title || vn.path}</span>
                {canOpenVaultNote && (
                  <button
                    type="button"
                    onClick={() => {
                      void onOpenVaultNote(vn.path);
                    }}
                    className="text-xs px-2 py-0.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    {tr('打开', 'Open')}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {entity.images && entity.images.length > 0 && (
        <div>
          <SectionLabel>{tr(`参考图（${entity.images.length} 张已受保护）`, `Reference Images (${entity.images.length} preserved)`)}</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {entity.images.map((ref) => {
              const url = resolveMediaUrl(ref);
              return url ? (
                <img
                  key={ref}
                  src={url}
                  alt=""
                  className="w-20 h-20 object-cover rounded-xl border"
                  style={{ borderColor: 'var(--border-ink)' }}
                />
              ) : (
                <span
                  key={ref}
                  className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg"
                  style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{ref}</span>
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
