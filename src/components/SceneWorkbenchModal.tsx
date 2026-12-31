import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, ChevronRight, Layers, Plus } from 'lucide-react';
import { getObsidianHost } from '../lib/hostBridge';
import { getPlotTreeIndex, wouldCreatePlotCycle } from '../lib/plotTree';
import {
  formatSceneOutlineForWriting,
  getChronologicalScenes,
  isSceneUnassigned,
} from '../lib/storyAnalytics';
import { PLOT_STATUS_MAP, suggestWhatIfBranchName } from '../lib/storyConstants';
import { getVariantGroupMembers } from '../lib/textDiff';
import { useInspirations } from '../store/InspirationContext';
import { useNovelCore } from '../store/NovelContext';
import { mutateAddChildPlotCard, mutateReparentPlotCard } from '../store/novelMutations';
import { useI18n } from '../store/SettingsContext';
import { useWorkbenchUI } from '../store/WorkbenchUIContext';
import { getInspirationKind } from '../types/inspiration';
import type { ForeshadowingKind, PlotCard, SceneReferenceLink } from '../types/novel';
import { useConfirm } from './ConfirmDialog';
import { SceneBeatsSection } from './scene-workbench/SceneBeatsSection';
import { SceneContextSidebar, type SceneEdgeLink } from './scene-workbench/SceneContextSidebar';
import {
  SceneForeshadowingSection,
  type LinkedForeshadowingItem,
} from './scene-workbench/SceneForeshadowingSection';
import { SceneHeaderBar } from './scene-workbench/SceneHeaderBar';
import { SceneImageLightbox } from './scene-workbench/SceneImageLightbox';
import { SceneMediaAndLinksSection } from './scene-workbench/SceneMediaAndLinksSection';
import { SceneNotesAndTagsSection } from './scene-workbench/SceneNotesAndTagsSection';
import { ScenePlacementRow } from './scene-workbench/ScenePlacementRow';
import { SceneStateChangesSection } from './scene-workbench/SceneStateChangesSection';
import { SceneVariantsBar } from './scene-workbench/SceneVariantsBar';

const DEFAULT_STATE_CATEGORIES_ZH = ['持有物', '已知秘密', '立场', '伤势', '状态'] as const;
const DEFAULT_STATE_CATEGORIES_EN = ['Possessions', 'Secrets', 'Stance', 'Injuries', 'Status'] as const;

export const SceneWorkbenchModal: React.FC = () => {
  const confirm = useConfirm();
  const { locale, isEn, tr } = useI18n();
  const {
    repo,
    updatePlotCard,
    updateNovel,
    deletePlotCard,
    createSceneVariant,
    linkSceneAsVariant,
    unlinkSceneVariant,
    addSceneToChapter,
    removeSceneFromChapter,
    addForeshadowing,
    addForeshadowingMilestone,
    deleteForeshadowingMilestone,
    addSceneStateChange,
    deleteSceneStateChange,
    addSceneWorldStateChange,
    deleteSceneWorldStateChange,
    uploadAsset,
    resolveAssetUrl,
  } = useNovelCore();

  const {
    inspector,
    setInspector,
    jumpToEntityFromScene,
    openWhatIfModal,
    openVariantCompare,
    notify,
    openChapterInWriter,
    openPlotCanvasAt,
    setViewMode,
  } = useWorkbenchUI();

  const {
    items: inspirations,
    openExternalLink,
    openQuickCapture,
    recordAdoption,
  } = useInspirations();

  const [copied, setCopied] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [childSectionExpanded, setChildSectionExpanded] = useState(false);
  const [newChildTitle, setNewChildTitle] = useState('');

  const data = repo?.data;
  const card = useMemo(() => {
    if (!data || !inspector || inspector.kind !== 'plot') return null;
    return data.plotCards.find((p) => p.id === inspector.id) ?? null;
  }, [data, inspector]);

  useEffect(() => {
    setChildSectionExpanded(false);
    setNewChildTitle('');
  }, [card?.id]);

  const treeIndex = useMemo(() => (data ? getPlotTreeIndex(data) : null), [data]);
  const ancestors = useMemo(
    () => (card && treeIndex ? (treeIndex.ancestorsById.get(card.id) ?? []) : []),
    [card, treeIndex]
  );
  const childCards = useMemo(
    () => (card && treeIndex ? (treeIndex.childrenByParent.get(card.id) ?? []) : []),
    [card, treeIndex]
  );
  const selfProgress = card && treeIndex ? treeIndex.progressById.get(card.id) : undefined;
  const parentCandidates = useMemo(() => {
    if (!data || !card) return [];
    return data.plotCards.filter(
      (c) => c.id !== card.id && !wouldCreatePlotCycle(data, card.id, c.id)
    );
  }, [card, data]);

  const chronoScenes = useMemo(() => (data ? getChronologicalScenes(data) : []), [data]);
  const curChronoIdx = useMemo(() => {
    if (!card) return -1;
    return chronoScenes.findIndex((s) => s.id === card.id);
  }, [card, chronoScenes]);

  const existingStateCategories = useMemo(() => {
    const defaults = isEn ? DEFAULT_STATE_CATEGORIES_EN : DEFAULT_STATE_CATEGORIES_ZH;
    const set = new Set<string>(defaults);
    for (const p of data?.plotCards ?? []) {
      for (const sc of p.stateChanges ?? []) {
        if (sc.category.trim()) set.add(sc.category.trim());
      }
    }
    return Array.from(set);
  }, [data?.plotCards, isEn]);

  const existingWorldStateCategories = useMemo(() => {
    const defaults = isEn
      ? ['Status', 'Owner', 'Ability', 'Faction', 'Rule', 'Damaged']
      : ['状态', '归属', '能力', '势力格局', '规则揭露', '损毁'];
    const set = new Set<string>(defaults);
    for (const p of data?.plotCards ?? []) {
      for (const wsc of p.worldStateChanges ?? []) {
        if (wsc.category.trim()) set.add(wsc.category.trim());
      }
    }
    return Array.from(set);
  }, [data?.plotCards, isEn]);

  const linkedMilestones = useMemo<LinkedForeshadowingItem[]>(() => {
    if (!data || !card) return [];
    return (data.foreshadowings ?? []).flatMap((t) =>
      t.milestones
        .filter((m) => m.sceneId === card.id)
        .map((m) => ({ thread: t, milestone: m }))
    );
  }, [data, card]);

  const { incomingEdges, outgoingEdges } = useMemo(() => {
    if (!data || !card) {
      return { incomingEdges: [] as SceneEdgeLink[], outgoingEdges: [] as SceneEdgeLink[] };
    }
    const cardById = new Map(data.plotCards.map((p) => [p.id, p]));
    const incoming: SceneEdgeLink[] = [];
    const outgoing: SceneEdgeLink[] = [];
    for (const edge of data.plotEdges) {
      if (edge.targetId === card.id) {
        const scene = cardById.get(edge.sourceId);
        if (scene) incoming.push({ edge, scene });
      }
      if (edge.sourceId === card.id) {
        const scene = cardById.get(edge.targetId);
        if (scene) outgoing.push({ edge, scene });
      }
    }
    return { incomingEdges: incoming, outgoingEdges: outgoing };
  }, [data, card]);

  if (!repo || !data || !card) return null;

  const prevScene = curChronoIdx > 0 ? chronoScenes[curChronoIdx - 1] : null;
  const nextScene =
    curChronoIdx >= 0 && curChronoIdx < chronoScenes.length - 1
      ? chronoScenes[curChronoIdx + 1]
      : null;

  const colLabel = data.axisLabels?.columnLabel || tr('卷 / 篇章', 'Act / Volume');
  const rowLabel = data.axisLabels?.rowLabel || tr('线索 / 视角', 'Track / POV');
  const unassigned = isSceneUnassigned(card, data);
  const variantSiblings = getVariantGroupMembers(data.plotCards, card);
  const assignedChapters = [...(data.chapters ?? [])]
    .sort((a, b) => a.order - b.order)
    .filter((ch) => ch.sceneIds.includes(card.id));
  const primaryChapter = assignedChapters[0] ?? null;
  const assignedChapterIds = assignedChapters.map((ch) => ch.id);

  const inputStyle: React.CSSProperties = {
    background: 'var(--bg-input)',
    border: '1px solid var(--border-input)',
    boxShadow: 'var(--shadow-input)',
    color: 'var(--text-ink)',
  };

  const patchCard = (patch: Partial<PlotCard>) => {
    updatePlotCard(card.id, patch);
  };

  const handleCopyOutline = async () => {
    const text = formatSceneOutlineForWriting(card, data);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      notify(
        tr(
          '已复制场景细纲单，可直接粘贴到写作软件中参考',
          'Scene brief copied to clipboard for drafting reference'
        ),
        'success'
      );
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      notify(
        tr('复制失败，请检查剪贴板权限', 'Copy failed. Please check clipboard permissions'),
        'error'
      );
    }
  };

  const handleOpenInWriter = () => {
    if (primaryChapter) {
      setInspector(null);
      openChapterInWriter(primaryChapter.id);
      return;
    }
    notify(
      tr(
        '该场景尚未编入章节，请先在「章节」中编排后再写正文',
        'This scene is not assigned to any chapter yet. Arrange it in "Chapters" before writing prose.'
      ),
      'info',
      {
        label: tr('前往章节编排', 'Go to Chapters'),
        onClick: () => {
          setInspector(null);
          setViewMode('chapters');
        },
      }
    );
  };

  const handleOpenLegacyObsidianNote = async () => {
    if (!card.linkedNotePath) return;
    try {
      const obsHost = getObsidianHost();
      if (!obsHost) return;
      const path = await obsHost.openOrCreateDraftNote({
        bookTitle: data.meta.title || repo.projectName,
        title: card.title || tr('未命名场景', 'Untitled scene'),
        existingPath: card.linkedNotePath,
      });
      if (path && path !== card.linkedNotePath) {
        updatePlotCard(card.id, { linkedNotePath: path });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      notify(
        tr(`打开历史笔记失败：${msg}`, `Failed to open legacy note: ${msg}`),
        'error'
      );
    }
  };

  const handleRequestDelete = () => {
    void confirm({
      title: tr('删除情节', 'Delete plot'),
      message: tr(`确定删除情节「${card.title}」吗？`, `Delete plot "${card.title}"?`),
      confirmText: tr('删除', 'Delete'),
      cancelText: tr('取消', 'Cancel'),
      danger: true,
    }).then((ok) => {
      if (ok) deletePlotCard(card.id);
    });
  };

  const toggleChar = (cid: string) => {
    const exists = card.characterIds.includes(cid);
    patchCard({
      characterIds: exists
        ? card.characterIds.filter((x) => x !== cid)
        : [...card.characterIds, cid],
    });
  };

  const toggleWorld = (wid: string) => {
    const exists = card.worldIds.includes(wid);
    patchCard({
      worldIds: exists
        ? card.worldIds.filter((x) => x !== wid)
        : [...card.worldIds, wid],
    });
  };

  const handleAutoLinkMention = (kind: 'character' | 'world', id: string) => {
    if (kind === 'character' && !card.characterIds.includes(id)) {
      patchCard({ characterIds: [...card.characterIds, id] });
    } else if (kind === 'world' && !card.worldIds.includes(id)) {
      patchCard({ worldIds: [...card.worldIds, id] });
    }
  };

  const handleAddStateChange = (characterId: string, category: string, detail: string) => {
    addSceneStateChange(card.id, characterId, category, detail);
    if (!card.characterIds.includes(characterId)) {
      patchCard({ characterIds: [...card.characterIds, characterId] });
    }
  };

  const handleAttachForeshadowing = (params: {
    threadId: string;
    newThreadTitle: string;
    kind: ForeshadowingKind;
    note: string;
  }) => {
    let targetThreadId = params.threadId;
    if (!targetThreadId && params.newThreadTitle) {
      const created = addForeshadowing({ title: params.newThreadTitle });
      if (created) targetThreadId = created.id;
    }
    if (!targetThreadId) return;
    addForeshadowingMilestone(targetThreadId, card.id, params.kind, params.note);
  };

  const handleUploadSceneImg = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const added: string[] = [];
    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/')) continue;
      const ref = await uploadAsset(file);
      if (ref) added.push(ref);
    }
    if (added.length > 0) {
      patchCard({ images: [...(card.images ?? []), ...added] });
    }
  };

  const handleAddLink = (link: SceneReferenceLink) => {
    patchCard({ links: [...(card.links ?? []), link] });
  };

  const pullInspirationIntoScene = (inspId: string) => {
    const insp = inspirations.find((i) => i.id === inspId);
    if (!insp) return;
    const isMat = getInspirationKind(insp) === 'material';
    const labelZh = isMat ? '素材' : '灵感';
    const labelEn = isMat ? 'Material' : 'Idea';
    const label = tr(labelZh, labelEn);
    const block = [
      insp.title
        ? tr(`【${labelZh}：${insp.title}】`, `[${labelEn}: ${insp.title}]`)
        : tr(`【引入${labelZh}】`, `[Inserted ${labelEn}]`),
      insp.content,
      ...(insp.vaultNotes ?? []).map((n) =>
        tr(`参考笔记：[[${n.path}]]`, `Reference note: [[${n.path}]]`)
      ),
    ]
      .filter(Boolean)
      .join('\n');
    const nextNotes = card.notes.trim() ? `${card.notes.trim()}\n\n${block}` : block;
    const existingLinks = card.links ?? [];
    const mergedLinks = [
      ...existingLinks,
      ...insp.links.filter((l) => !existingLinks.some((ex) => ex.url === l.url)),
    ];
    const existingImages = card.images ?? [];
    const mergedImages = [
      ...existingImages,
      ...insp.images.filter((img) => !existingImages.includes(img)),
    ];
    patchCard({
      notes: nextNotes,
      links: mergedLinks,
      images: mergedImages,
    });
    recordAdoption(insp.id, {
      projectName: data.meta.title || tr('当前作品', 'Current project'),
      projectPath: repo.projectPath,
      targetKind: 'scene-append',
      targetId: card.id,
      targetTitle: card.title,
    });
    const addedImgCount = mergedImages.length - existingImages.length;
    const preview = insp.title || insp.content.slice(0, 12);
    notify(
      addedImgCount > 0
        ? tr(
            `已引入${label}「${preview}」（含 ${addedImgCount} 张图片）`,
            `Inserted ${label.toLowerCase()} "${preview}" (${addedImgCount} images)`
          )
        : tr(
            `已引入${label}「${preview}」`,
            `Inserted ${label.toLowerCase()} "${preview}"`
          ),
      'success'
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-5 backdrop-blur-[2px]"
      onClick={() => setInspector(null)}
      role="dialog"
      aria-modal="true"
      aria-label={tr(`情节工作台：${card.title}`, `Plot workbench: ${card.title}`)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="paper-elevated rounded-2xl w-full max-w-6xl h-[90vh] flex flex-col overflow-hidden"
      >
        {/* Top Workbench Header */}
        <SceneHeaderBar
          card={card}
          allCards={data.plotCards}
          siblingIds={new Set(variantSiblings.map((s) => s.id))}
          unassigned={unassigned}
          primaryChapter={primaryChapter}
          prevScene={prevScene}
          nextScene={nextScene}
          copied={copied}
          onChangeTitle={(title) => patchCard({ title })}
          onSelectScene={(sceneId) => setInspector({ kind: 'plot', id: sceneId })}
          onOpenInWriter={handleOpenInWriter}
          onOpenLegacyObsidianNote={
            card.linkedNotePath
              ? () => {
                  void handleOpenLegacyObsidianNote();
                }
              : undefined
          }
          onCopyOutline={() => {
            void handleCopyOutline();
          }}
          onQuickCapture={() =>
            openQuickCapture({
              title: card.title,
              content: [card.summary, card.notes].filter(Boolean).join('\n\n'),
              tags: [...card.tags],
              bookScope: data.meta.title,
            })
          }
          onForkWhatIf={() =>
            openWhatIfModal(card.title, suggestWhatIfBranchName(card.title, locale))
          }
          onCreateVariant={(variantLabel) => {
            createSceneVariant(card.id, { variantLabel });
          }}
          onLinkVariant={(otherId) => linkSceneAsVariant(card.id, otherId)}
          onRequestDelete={handleRequestDelete}
          onClose={() => setInspector(null)}
        />

        {/* Ancestor breadcrumb strip when nested */}
        {ancestors.length > 0 && (
          <div
            className="px-5 py-1.5 border-b flex items-center gap-1 text-[11.5px] shrink-0 overflow-x-auto no-scrollbar"
            style={{
              borderColor: 'var(--border-ink)',
              background: 'var(--bg-canvas)',
            }}
          >
            <button
              type="button"
              onClick={() => openPlotCanvasAt(null)}
              className="px-1 py-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
              style={{ color: 'var(--text-faint)' }}
            >
              {tr('全部剧情', 'All plots')}
            </button>
            {ancestors.map((anc) => (
              <React.Fragment key={anc.id}>
                <ChevronRight className="w-3 h-3 shrink-0" style={{ color: 'var(--text-faint)' }} />
                <button
                  type="button"
                  onClick={() => setInspector({ kind: 'plot', id: anc.id })}
                  className="px-1 py-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer truncate max-w-[180px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {anc.title}
                </button>
              </React.Fragment>
            ))}
            <ChevronRight className="w-3 h-3 shrink-0" style={{ color: 'var(--text-faint)' }} />
            <span className="font-medium truncate" style={{ color: 'var(--text-ink)' }}>
              {card.title}
            </span>
          </div>
        )}

        {/* Two-Column Body (side-by-side at >=768px so 150% DPI laptops stay 2-column) */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
          {/* LEFT COLUMN: Plot Blueprint Editor (~60%) */}
          <div className="md:col-span-7 xl:col-span-8 overflow-y-auto p-5 space-y-4">
            <SceneVariantsBar
              card={card}
              allCards={data.plotCards}
              siblings={variantSiblings}
              chapters={data.chapters ?? []}
              inputStyle={inputStyle}
              onSelectScene={(sceneId) => setInspector({ kind: 'plot', id: sceneId })}
              onUpdateVariantLabel={(variantLabel) => patchCard({ variantLabel })}
              onCreateVariant={(variantLabel) => {
                createSceneVariant(card.id, { variantLabel });
              }}
              onLinkVariant={(otherId) => linkSceneAsVariant(card.id, otherId)}
              onUnlinkVariant={() => unlinkSceneVariant(card.id)}
              onOpenCompare={() => {
                if (card.variantGroupId) {
                  openVariantCompare(card.variantGroupId, card.id);
                }
              }}
            />

            <ScenePlacementRow
              card={card}
              acts={data.acts}
              tracks={data.tracks}
              chapters={data.chapters ?? []}
              assignedChapterIds={assignedChapterIds}
              parentCandidates={parentCandidates}
              onReparentCard={(parentId) =>
                updateNovel((d) => mutateReparentPlotCard(d, card.id, parentId))
              }
              colLabel={colLabel}
              rowLabel={rowLabel}
              inputStyle={inputStyle}
              onUpdateCard={patchCard}
              onAddToChapter={(chapterId) => addSceneToChapter(card.id, chapterId)}
              onRemoveFromChapter={(chapterId) => removeSceneFromChapter(card.id, chapterId)}
              onMentionEntity={handleAutoLinkMention}
            />

            {/* Notes directly beneath outline */}
            <SceneNotesAndTagsSection
              part="notes"
              notes={card.notes}
              tags={card.tags}
              inputStyle={inputStyle}
              onChangeNotes={(notes) => patchCard({ notes })}
              onChangeTags={(tags) => patchCard({ tags })}
              onMentionEntity={handleAutoLinkMention}
            />

            {/* Child Plots Breakdown (collapse-when-empty) */}
            {childCards.length === 0 && !childSectionExpanded ? (
              <button
                type="button"
                onClick={() => setChildSectionExpanded(true)}
                className="w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-xs cursor-pointer transition hover:bg-[var(--bg-hover)] text-left"
                style={{
                  background: 'transparent',
                  border: '1px dashed var(--border-ink)',
                  color: 'var(--text-muted)',
                }}
              >
                <span className="flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>{tr('拆解为子情节（钻进细化）', 'Break down into sub-plots')}</span>
                </span>
                <span className="text-[10.5px] shrink-0 hidden sm:inline" style={{ color: 'var(--text-faint)' }}>
                  {tr('不限层级', 'Unlimited depth')}
                </span>
              </button>
            ) : (
              <section
                className="p-3.5 rounded-xl space-y-2.5"
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-ink)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <Layers className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
                    <span>{tr('子情节拆解', 'Sub-plots')}</span>
                    {selfProgress?.hasChildren && (
                      <span
                        className="text-[10.5px] font-mono-code px-1.5 py-0.5 rounded inline-flex items-center gap-0.5"
                        style={
                          selfProgress.isComplete
                            ? {
                                background: 'var(--accent-sage-soft)',
                                color: 'var(--accent-sage)',
                              }
                            : {
                                background: 'var(--bg-subtle)',
                                color: 'var(--text-muted)',
                              }
                        }
                      >
                        {selfProgress.isComplete && <Check className="w-2.5 h-2.5" />}
                        {selfProgress.done}/{selfProgress.total}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => openPlotCanvasAt(card.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer hover:bg-[var(--bg-hover)]"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    <span>{tr('在画布中拆细', 'Open sub-canvas')}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>

                {childCards.length > 0 && (
                  <div className="space-y-1">
                    {childCards.map((child) => {
                      const cp = treeIndex?.progressById.get(child.id);
                      const statusMeta = PLOT_STATUS_MAP[child.status];
                      const dotColor =
                        child.status === 'locked'
                          ? 'var(--accent-sage)'
                          : child.status === 'draft'
                            ? 'var(--accent-indigo)'
                            : child.status === 'cut'
                              ? 'var(--text-faint)'
                              : 'var(--accent-amber)';
                      return (
                        <button
                          key={child.id}
                          type="button"
                          onClick={() => setInspector({ kind: 'plot', id: child.id })}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition hover:bg-[var(--bg-hover)] text-left"
                          style={{ background: 'var(--bg-subtle)' }}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ background: dotColor }}
                            />
                            <span className="font-medium truncate">{child.title}</span>
                          </span>
                          <span className="flex items-center gap-2 shrink-0 text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
                            {cp?.hasChildren && (
                              <span className="font-mono-code">
                                {cp.done}/{cp.total}
                              </span>
                            )}
                            <span>{isEn ? statusMeta.en : statusMeta.zh}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = newChildTitle.trim();
                    if (!trimmed) return;
                    updateNovel(
                      (d) =>
                        mutateAddChildPlotCard(d, card.id, { title: trimmed }).data
                    );
                    setNewChildTitle('');
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    value={newChildTitle}
                    onChange={(e) => setNewChildTitle(e.target.value)}
                    placeholder={tr('输入子情节标题，回车添加…', 'Sub-plot title, press Enter…')}
                    className="flex-1 px-2.5 py-1.5 rounded-lg text-xs outline-none"
                    style={inputStyle}
                    autoFocus={childCards.length === 0}
                  />
                  <button
                    type="submit"
                    disabled={!newChildTitle.trim()}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer disabled:opacity-40"
                    style={{ background: 'var(--accent-indigo)' }}
                  >
                    {tr('+ 添加', '+ Add')}
                  </button>
                </form>
              </section>
            )}

            <SceneBeatsSection
              cardId={card.id}
              beats={card.beats}
              inputStyle={inputStyle}
              onChangeBeats={(beats) => patchCard({ beats })}
            />

            <SceneStateChangesSection
              cardId={card.id}
              stateChanges={card.stateChanges ?? []}
              worldStateChanges={card.worldStateChanges ?? []}
              characters={data.characters}
              worldEntries={data.worldEntries}
              existingCategories={existingStateCategories}
              existingWorldCategories={existingWorldStateCategories}
              inputStyle={inputStyle}
              onAddStateChange={handleAddStateChange}
              onDeleteStateChange={(changeId) => deleteSceneStateChange(card.id, changeId)}
              onAddWorldStateChange={(worldId, category, detail) =>
                addSceneWorldStateChange(card.id, worldId, category, detail)
              }
              onDeleteWorldStateChange={(changeId) =>
                deleteSceneWorldStateChange(card.id, changeId)
              }
            />

            <SceneForeshadowingSection
              cardId={card.id}
              linkedMilestones={linkedMilestones}
              allForeshadowings={data.foreshadowings ?? []}
              inputStyle={inputStyle}
              onAttachMilestone={handleAttachForeshadowing}
              onDeleteMilestone={deleteForeshadowingMilestone}
            />

            <SceneMediaAndLinksSection
              images={card.images ?? []}
              links={card.links ?? []}
              inspirations={inspirations}
              inputStyle={inputStyle}
              resolveAssetUrl={resolveAssetUrl}
              onUploadImages={handleUploadSceneImg}
              onRemoveImage={(idx) =>
                patchCard({ images: (card.images ?? []).filter((_, i) => i !== idx) })
              }
              onAddLink={handleAddLink}
              onRemoveLink={(linkId) =>
                patchCard({ links: (card.links ?? []).filter((x) => x.id !== linkId) })
              }
              onOpenExternalLink={openExternalLink}
              onPullInspiration={pullInspirationIntoScene}
              onOpenLightbox={setLightboxUrl}
            />

            {/* Quiet tags row at the very bottom */}
            <SceneNotesAndTagsSection
              part="tags"
              notes={card.notes}
              tags={card.tags}
              inputStyle={inputStyle}
              onChangeNotes={(notes) => patchCard({ notes })}
              onChangeTags={(tags) => patchCard({ tags })}
              onMentionEntity={handleAutoLinkMention}
            />
          </div>

          {/* RIGHT COLUMN: Pre-Writing Context Reference Pane (~40%) */}
          <SceneContextSidebar
            card={card}
            data={data}
            curChronoIdx={curChronoIdx}
            incomingEdges={incomingEdges}
            outgoingEdges={outgoingEdges}
            resolveAssetUrl={resolveAssetUrl}
            onToggleCharacter={toggleChar}
            onToggleWorldEntry={toggleWorld}
            onInspectCharacter={(id) => jumpToEntityFromScene({ kind: 'character', id }, card.id)}
            onInspectWorldEntry={(id) => jumpToEntityFromScene({ kind: 'world', id }, card.id)}
            onInspectScene={(id) => setInspector({ kind: 'plot', id })}
          />
        </div>
      </div>

      <SceneImageLightbox
        url={lightboxUrl}
        onClose={() => setLightboxUrl(null)}
        onOpenExternal={openExternalLink}
      />
    </div>
  );
};
