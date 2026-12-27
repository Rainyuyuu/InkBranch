import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  BookOpen,
  Check,
  ExternalLink,
  Flag,
  FolderOpen,
  Layers,
  Link2,
  Pencil,
  Pin,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useInspirations } from '../store/InspirationContext';
import { useNovel } from '../store/NovelContext';
import { detectLinkPlatform, type InspirationItem } from '../types/inspiration';
import { useConfirm } from './ConfirmDialog';
import { useContextMenu } from './ContextMenu';
import { QuickInspirationModal } from './QuickInspirationModal';

type ScopeFilter = 'active' | 'general' | 'current-book' | 'archived' | 'all';

export const InspirationsView: React.FC = () => {
  const confirm = useConfirm();
  const {
    items,
    storageDir,
    openQuickCapture,
    deleteInspiration,
    togglePin,
    toggleArchive,
    recordAdoption,
    resolveMediaUrl,
    openExternalLink,
    revealFolder,
  } = useInspirations();

  const {
    repo,
    addPlotCard,
    updatePlotCard,
    addCharacter,
    addWorldEntry,
    addForeshadowing,
    setViewMode,
    openScenesView,
    setInspector,
    notify,
  } = useNovel();

  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<ScopeFilter>('active');
  const [activeTag, setActiveTag] = useState<string>('all');
  const [editingItem, setEditingItem] = useState<InspirationItem | null>(null);
  const [adoptMenuId, setAdoptMenuId] = useState<string | null>(null);
  const [appendTargetItem, setAppendTargetItem] = useState<InspirationItem | null>(null);
  const [appendSceneSearch, setAppendSceneSearch] = useState('');
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const { openContextMenu } = useContextMenu();

  const currentBookTitle = repo?.data.meta.title || '当前作品';

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const it of items) {
      if (scope !== 'archived' && scope !== 'all' && it.archived) continue;
      for (const tg of it.tags) {
        counts.set(tg, (counts.get(tg) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [items, scope]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((it) => {
        if (scope === 'active' && it.archived) return false;
        if (scope === 'archived' && !it.archived) return false;
        if (scope === 'general' && (it.archived || Boolean(it.bookScope))) return false;
        if (
          scope === 'current-book' &&
          (it.archived || it.bookScope !== currentBookTitle)
        ) {
          return false;
        }
        if (activeTag !== 'all' && !it.tags.includes(activeTag)) return false;
        if (q) {
          const hay = [
            it.title,
            it.content,
            it.bookScope,
            ...it.tags,
            ...it.links.map((l) => `${l.title} ${l.url} ${l.note || ''}`),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [items, scope, activeTag, search, currentBookTitle]);

  const activeCount = items.filter((i) => !i.archived).length;
  const archivedCount = items.filter((i) => i.archived).length;

  const adoptAsNewScene = (item: InspirationItem) => {
    const firstLine = item.content.split(/\r?\n/).find((l) => l.trim()) || '新场景';
    const title = item.title || firstLine.slice(0, 20);
    const created = addPlotCard({
      title,
      summary: item.content,
      actId: '',
      trackId: '',
      tags: [...item.tags],
      links: item.links.map((l) => ({ ...l })),
    });
    if (created) {
      recordAdoption(item.id, {
        projectName: currentBookTitle,
        projectPath: repo?.projectPath,
        targetKind: 'scene',
        targetId: created.id,
        targetTitle: created.title,
      });
      setAdoptMenuId(null);
      openScenesView('list');
      notify(`已转为待安排场景「${created.title}」并打开工作台`, 'success');
    }
  };

  const adoptAppendToScene = (item: InspirationItem, sceneId: string) => {
    const scene = repo?.data.plotCards.find((p) => p.id === sceneId);
    if (!scene) return;
    const block = [
      item.title ? `【灵感：${item.title}】` : '【引入灵感】',
      item.content,
    ]
      .filter(Boolean)
      .join('\n');
    const nextNotes = scene.notes.trim() ? `${scene.notes.trim()}\n\n${block}` : block;
    const existingLinks = scene.links ?? [];
    const mergedLinks = [
      ...existingLinks,
      ...item.links.filter((l) => !existingLinks.some((ex) => ex.url === l.url)),
    ];
    updatePlotCard(scene.id, {
      notes: nextNotes,
      links: mergedLinks,
    });
    recordAdoption(item.id, {
      projectName: currentBookTitle,
      projectPath: repo?.projectPath,
      targetKind: 'scene-append',
      targetId: scene.id,
      targetTitle: scene.title,
    });
    setAppendTargetItem(null);
    setAppendSceneSearch('');
    setInspector({ kind: 'plot', id: scene.id });
    notify(`已追加至场景「${scene.title}」的备注与参考链接`, 'success');
  };

  const adoptAsWorld = (item: InspirationItem) => {
    const title = item.title || item.content.slice(0, 16) || '新设定';
    const created = addWorldEntry({
      title,
      summary: item.content.slice(0, 140),
      details: item.content,
      tags: [...item.tags],
    });
    if (created) {
      recordAdoption(item.id, {
        projectName: currentBookTitle,
        projectPath: repo?.projectPath,
        targetKind: 'world',
        targetId: created.id,
        targetTitle: created.title,
      });
      setAdoptMenuId(null);
      setViewMode('world');
      notify(`已转为设定词条「${created.title}」`, 'success');
    }
  };

  const adoptAsCharacter = (item: InspirationItem) => {
    const name = item.title || '新角色';
    const created = addCharacter({
      name,
      summary: item.content.slice(0, 160),
      notes: item.content,
      tags: [...item.tags],
    });
    if (created) {
      recordAdoption(item.id, {
        projectName: currentBookTitle,
        projectPath: repo?.projectPath,
        targetKind: 'character',
        targetId: created.id,
        targetTitle: created.name,
      });
      setAdoptMenuId(null);
      setViewMode('characters');
      notify(`已转为新角色「${created.name}」`, 'success');
    }
  };

  const adoptAsForeshadowing = (item: InspirationItem) => {
    const title = item.title || item.content.slice(0, 18) || '新伏笔';
    const created = addForeshadowing({
      title,
      summary: item.content,
    });
    if (created) {
      recordAdoption(item.id, {
        projectName: currentBookTitle,
        projectPath: repo?.projectPath,
        targetKind: 'foreshadowing',
        targetId: created.id,
        targetTitle: created.title,
      });
      setAdoptMenuId(null);
      setViewMode('foreshadowing');
      notify(`已转为伏笔坑位「${created.title}」`, 'success');
    }
  };

  const candidateScenes = useMemo(() => {
    const list = repo?.data.plotCards ?? [];
    const q = appendSceneSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) => s.title.toLowerCase().includes(q) || s.summary.toLowerCase().includes(q)
    );
  }, [repo?.data.plotCards, appendSceneSearch]);

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
      {/* Sleek Single-Row 48px Header */}
      <header
        className="h-12 px-5 border-b flex items-center justify-between gap-3 shrink-0"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <h2 className="font-serif-editorial text-[15px] font-semibold tracking-tight shrink-0">
            全局灵感库
          </h2>
          <span
            className="text-[11px] px-2 py-0.5 rounded-full font-medium shrink-0"
            style={{
              background: 'var(--accent-amber-soft)',
              color: 'var(--accent-amber)',
            }}
          >
            跨项目共享
          </span>
          <span className="text-xs hidden lg:inline truncate" style={{ color: 'var(--text-faint)' }}>
            文字碎片、截图与网上视频/参考链接 · 一键转为《{currentBookTitle}》的场景
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {storageDir && (
            <button
              onClick={() => void revealFolder()}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition hover:bg-[var(--bg-hover)]"
              style={{
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-ink)',
                color: 'var(--text-muted)',
              }}
              title={`存储目录：${storageDir}`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">本地目录</span>
            </button>
          )}
          <button
            onClick={() => openQuickCapture()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer shadow-xs transition hover:opacity-95"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            记灵感
            <kbd className="ml-0.5 text-[10px] opacity-80 font-mono-code hidden md:inline">
              Ctrl+Shift+N
            </kbd>
          </button>
        </div>
      </header>

      {/* Clean Minimal Filter & Search Bar */}
      <div
        className="px-5 py-2 border-b flex flex-wrap items-center gap-2 shrink-0"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div
          className="flex items-center gap-2 px-2.5 py-1 rounded-lg flex-1 min-w-[180px] max-w-xs"
          style={{
            background: 'var(--bg-subtle)',
            border: '1px solid transparent',
          }}
        >
          <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索灵感正文、标题、标签或链接…"
            className="w-full bg-transparent text-xs outline-none border-0 !shadow-none"
            style={{ color: 'var(--text-ink)' }}
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="cursor-pointer opacity-60 hover:opacity-100"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Scope tabs */}
        <div className="flex items-center gap-1 text-xs">
          {(
            [
              { id: 'active', label: `全部可用 ${activeCount}` },
              { id: 'general', label: '全作品通用' },
              { id: 'current-book', label: '标给本书' },
              { id: 'archived', label: `已归档 ${archivedCount}` },
            ] as const
          ).map((tab) => {
            const active = scope === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setScope(tab.id)}
                className="px-2.5 py-1 rounded-lg text-xs cursor-pointer transition whitespace-nowrap"
                style={{
                  background: active ? 'var(--bg-subtle)' : 'transparent',
                  color: active ? 'var(--text-ink)' : 'var(--text-muted)',
                  fontWeight: active ? 600 : 400,
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tag Strip */}
        {allTags.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap w-full pt-0.5">
            <Tag className="w-3 h-3 shrink-0" style={{ color: 'var(--text-faint)' }} />
            <button
              onClick={() => setActiveTag('all')}
              className="px-2 py-0.5 rounded-full text-[11px] cursor-pointer transition"
              style={{
                background: activeTag === 'all' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
                color: activeTag === 'all' ? '#fff' : 'var(--text-muted)',
              }}
            >
              全部标签
            </button>
            {allTags.map(([tg, count]) => (
              <button
                key={tg}
                onClick={() => setActiveTag(activeTag === tg ? 'all' : tg)}
                className="px-2 py-0.5 rounded-full text-[11px] cursor-pointer transition"
                style={{
                  background: activeTag === tg ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
                  color: activeTag === tg ? '#fff' : 'var(--text-muted)',
                }}
              >
                #{tg} <span className="opacity-70">{count}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Cards Area */}
      <div className="flex-1 overflow-y-auto p-6">
        {filtered.length === 0 ? (
          <div className="max-w-md mx-auto mt-14 text-center space-y-3">
            <div
              className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
              style={{
                background: 'var(--accent-amber-soft)',
                color: 'var(--accent-amber)',
              }}
            >
              <Sparkles className="w-6 h-6" />
            </div>
            <h3 className="font-serif-editorial text-base font-semibold">
              {items.length === 0 ? '灵感库还是空的' : '没有匹配的灵感'}
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              随时按 <kbd className="font-mono-code px-1.5 py-0.5 rounded bg-[var(--bg-subtle)]">Ctrl+Shift+N</kbd> 记下一句台词、一个反转点子、一张截图或网上视频链接，所有作品共用。
            </p>
            <button
              onClick={() => openQuickCapture()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium text-white cursor-pointer"
              style={{ background: 'var(--accent-indigo)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              记下第一条灵感
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
            {filtered.map((item) => {
              const menuOpen = adoptMenuId === item.id;
              return (
                <article
                  key={item.id}
                  onContextMenu={(e) =>
                    openContextMenu(
                      e,
                      [
                        {
                          label: '编辑灵感',
                          icon: <Pencil className="w-3.5 h-3.5" />,
                          onClick: () => setEditingItem(item),
                        },
                        {
                          label: item.pinned ? '取消置顶' : '置顶灵感',
                          icon: <Pin className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
                          onClick: () => togglePin(item.id),
                        },
                        { type: 'divider' },
                        {
                          label: `转为《${currentBookTitle}》的新场景`,
                          icon: <Layers className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
                          onClick: () => adoptAsNewScene(item),
                        },
                        {
                          label: '塞进已有场景…',
                          icon: <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-sage)' }} />,
                          onClick: () => setAppendTargetItem(item),
                        },
                        {
                          label: '转为伏笔坑位',
                          icon: <Flag className="w-3.5 h-3.5" style={{ color: 'var(--accent-vermilion)' }} />,
                          onClick: () => adoptAsForeshadowing(item),
                        },
                        {
                          label: '转为设定词条',
                          icon: <BookOpen className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />,
                          onClick: () => adoptAsWorld(item),
                        },
                        {
                          label: '转为新角色',
                          icon: <Users className="w-3.5 h-3.5" />,
                          onClick: () => adoptAsCharacter(item),
                        },
                        { type: 'divider' },
                        {
                          label: item.archived ? '移回可用灵感' : '归档灵感',
                          icon: item.archived ? (
                            <ArchiveRestore className="w-3.5 h-3.5" />
                          ) : (
                            <Archive className="w-3.5 h-3.5" />
                          ),
                          onClick: () => toggleArchive(item.id),
                        },
                        {
                          label: '删除灵感',
                          danger: true,
                          icon: <Trash2 className="w-3.5 h-3.5" />,
                          onClick: () => {
                            void confirm({
                              title: '删除灵感',
                              message: '确定删除这条灵感吗？',
                              confirmText: '删除',
                              danger: true,
                            }).then((ok) => {
                              if (ok) deleteInspiration(item.id);
                            });
                          },
                        },
                      ],
                      item.title ? `灵感：${item.title}` : '全局灵感'
                    )
                  }
                  className="paper-card rounded-2xl p-4 flex flex-col gap-3 relative"
                  style={{
                    borderColor: item.pinned ? 'var(--accent-amber)' : 'var(--border-ink)',
                  }}
                >
                  {/* Card Top Meta */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      {item.title && (
                        <h3 className="font-serif-editorial font-semibold text-sm leading-snug">
                          {item.title}
                        </h3>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span
                          className="text-[10.5px] px-1.5 py-0.5 rounded-md"
                          style={{
                            background: item.bookScope
                              ? 'var(--accent-indigo-soft)'
                              : 'var(--bg-subtle)',
                            color: item.bookScope
                              ? 'var(--accent-indigo)'
                              : 'var(--text-faint)',
                          }}
                        >
                          {item.bookScope ? `《${item.bookScope}》` : '全作品通用'}
                        </span>
                        <span className="text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
                          {new Date(item.updatedAt).toLocaleDateString('zh-CN')}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        onClick={() => togglePin(item.id)}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
                        style={{
                          color: item.pinned ? 'var(--accent-amber)' : 'var(--text-faint)',
                        }}
                        title={item.pinned ? '取消置顶' : '置顶'}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setEditingItem(item)}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
                        style={{ color: 'var(--text-faint)' }}
                        title="编辑"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Text Content */}
                  {item.content && (
                    <div
                      className="text-xs leading-relaxed whitespace-pre-wrap break-words"
                      style={{ color: 'var(--text-ink)' }}
                    >
                      {item.content}
                    </div>
                  )}

                  {/* Images */}
                  {item.images.length > 0 && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {item.images.map((img, idx) => {
                        const url = resolveMediaUrl(img);
                        return (
                          <button
                            key={`${img}-${idx}`}
                            type="button"
                            onClick={() => setLightboxSrc(url)}
                            className="aspect-square rounded-xl overflow-hidden border cursor-pointer hover:opacity-90 transition"
                            style={{ borderColor: 'var(--border-ink)' }}
                          >
                            <img src={url} alt="灵感配图" className="w-full h-full object-cover" />
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Clickable Web / Video Links */}
                  {item.links.length > 0 && (
                    <div className="space-y-1.5">
                      {item.links.map((lk) => (
                        <button
                          key={lk.id}
                          type="button"
                          onClick={() => void openExternalLink(lk.url)}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left text-xs cursor-pointer transition hover:border-[var(--accent-indigo)]"
                          style={{
                            background: 'var(--bg-subtle)',
                            border: '1px solid var(--border-ink)',
                          }}
                          title={`点击在浏览器打开：${lk.url}`}
                        >
                          <div className="min-w-0 flex-1">
                            <div
                              className="flex items-center gap-1.5 font-medium truncate"
                              style={{ color: 'var(--accent-indigo)' }}
                            >
                              <Link2 className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{lk.title || lk.url}</span>
                            </div>
                            {lk.note && (
                              <div
                                className="text-[11px] truncate mt-0.5"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {lk.note}
                              </div>
                            )}
                          </div>
                          <span
                            className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded shrink-0"
                            style={{
                              background: 'var(--bg-elevated)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {detectLinkPlatform(lk.url)}
                            <ExternalLink className="w-2.5 h-2.5" />
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Custom Tags */}
                  {item.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {item.tags.map((tg) => (
                        <button
                          key={tg}
                          onClick={() => setActiveTag(tg)}
                          className="text-[11px] px-2 py-0.5 rounded-full cursor-pointer transition hover:opacity-80"
                          style={{
                            background: 'var(--bg-subtle)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          #{tg}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Adoption History */}
                  {(item.adoptions ?? []).length > 0 && (
                    <div
                      className="pt-2 border-t space-y-1"
                      style={{ borderColor: 'var(--border-ink)' }}
                    >
                      {item.adoptions.slice(0, 2).map((ad) => (
                        <div
                          key={ad.id}
                          className="flex items-center gap-1.5 text-[11px]"
                          style={{ color: 'var(--accent-sage)' }}
                        >
                          <Check className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            已用于《{ad.projectName}》· {ad.targetTitle}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Card Footer: Adopt into Current Novel + Archive/Delete */}
                  <div
                    className="pt-2.5 border-t flex items-center justify-between gap-2 relative"
                    style={{ borderColor: 'var(--border-ink)' }}
                  >
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setAdoptMenuId(menuOpen ? null : item.id)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition"
                        style={{
                          background: 'var(--accent-indigo-soft)',
                          color: 'var(--accent-indigo)',
                        }}
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        用到当前作品
                      </button>

                      {menuOpen && (
                        <div
                          className="absolute left-0 bottom-9 w-56 paper-elevated rounded-xl p-1.5 z-30 space-y-0.5"
                          onMouseLeave={() => setAdoptMenuId(null)}
                        >
                          <div
                            className="px-2.5 py-1 text-[10.5px] font-medium"
                            style={{ color: 'var(--text-faint)' }}
                          >
                            转化为《{currentBookTitle}》的内容
                          </div>
                          <button
                            type="button"
                            onClick={() => adoptAsNewScene(item)}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                          >
                            <Layers className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
                            转为新场景（进待安排池）
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAdoptMenuId(null);
                              setAppendTargetItem(item);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-sage)' }} />
                            塞进已有场景…
                          </button>
                          <button
                            type="button"
                            onClick={() => adoptAsForeshadowing(item)}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                          >
                            <Flag className="w-3.5 h-3.5" style={{ color: 'var(--accent-vermilion)' }} />
                            转为伏笔坑位
                          </button>
                          <button
                            type="button"
                            onClick={() => adoptAsWorld(item)}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                          >
                            <BookOpen className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />
                            转为设定词条
                          </button>
                          <button
                            type="button"
                            onClick={() => adoptAsCharacter(item)}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                          >
                            <Users className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
                            转为新角色
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleArchive(item.id)}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
                        style={{ color: 'var(--text-faint)' }}
                        title={item.archived ? '移回可用灵感' : '归档灵感'}
                      >
                        {item.archived ? (
                          <ArchiveRestore className="w-3.5 h-3.5" />
                        ) : (
                          <Archive className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void confirm({
                            title: '删除灵感',
                            message: '确定删除这条灵感吗？',
                            confirmText: '删除',
                            danger: true,
                          }).then((ok) => {
                            if (ok) deleteInspiration(item.id);
                          });
                        }}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
                        style={{ color: 'var(--text-faint)' }}
                        title="删除灵感"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit Modal */}
      {editingItem && (
        <QuickInspirationModal
          editingItem={editingItem}
          onCloseEdit={() => setEditingItem(null)}
        />
      )}

      {/* Append to Existing Scene Picker */}
      {appendTargetItem && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={() => setAppendTargetItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="paper-elevated rounded-2xl w-full max-w-md max-h-[75vh] flex flex-col overflow-hidden"
          >
            <div
              className="px-4 py-3 border-b flex items-center justify-between"
              style={{ borderColor: 'var(--border-ink)' }}
            >
              <h3 className="font-serif-editorial font-semibold text-sm">
                选择要塞入的场景（《{currentBookTitle}》）
              </h3>
              <button
                onClick={() => setAppendTargetItem(null)}
                className="p-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 border-b" style={{ borderColor: 'var(--border-ink)' }}>
              <input
                value={appendSceneSearch}
                onChange={(e) => setAppendSceneSearch(e.target.value)}
                placeholder="搜索场景标题或内容…"
                className="w-full px-3 py-1.5 rounded-xl text-xs outline-none"
                style={{
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-input)',
                  color: 'var(--text-ink)',
                }}
                autoFocus
              />
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {candidateScenes.length === 0 ? (
                <div className="py-8 text-center text-xs" style={{ color: 'var(--text-faint)' }}>
                  暂无匹配场景
                </div>
              ) : (
                candidateScenes.map((sc) => (
                  <button
                    key={sc.id}
                    onClick={() => adoptAppendToScene(appendTargetItem, sc.id)}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--bg-hover)] cursor-pointer transition"
                  >
                    <div className="text-xs font-medium">{sc.title}</div>
                    {sc.summary && (
                      <div
                        className="text-[11px] truncate mt-0.5"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {sc.summary}
                      </div>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Image Lightbox */}
      {lightboxSrc && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-6 backdrop-blur-xs cursor-pointer"
          onClick={() => setLightboxSrc(null)}
        >
          <img
            src={lightboxSrc}
            alt="灵感大图预览"
            className="max-w-full max-h-full rounded-2xl shadow-2xl object-contain"
          />
        </div>
      )}
    </div>
  );
};
