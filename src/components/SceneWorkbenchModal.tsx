import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  FilePenLine,
  Flag,
  GitFork,
  ImagePlus,
  Link2,
  Sparkles,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { getObsidianHost } from '../lib/hostBridge';
import {
  formatSceneOutlineForWriting,
  getCharacterStateTimeline,
  getChronologicalScenes,
  isSceneUnassigned,
} from '../lib/storyAnalytics';
import { useInspirations } from '../store/InspirationContext';
import { useNovel } from '../store/NovelContext';
import {
  detectLinkPlatform,
  getInspirationKind,
  isExternalImageUrl,
  normalizeUrl,
} from '../types/inspiration';
import type { ForeshadowingKind, PlotStatus } from '../types/novel';
import { useConfirm } from './ConfirmDialog';
import { MentionTextarea } from './MentionField';
import { SmartImage } from './SmartImage';

const STATUS_OPTIONS: { id: PlotStatus; label: string }[] = [
  { id: 'idea', label: '待构思' },
  { id: 'draft', label: '细纲' },
  { id: 'locked', label: '已写完' },
  { id: 'cut', label: '弃稿' },
];

const FORE_KIND_LABEL: Record<ForeshadowingKind, { text: string; color: string }> = {
  plant: { text: '埋坑', color: '#B84333' },
  hint: { text: '推进', color: '#A87124' },
  payoff: { text: '回收', color: '#436E5A' },
};

export const SceneWorkbenchModal: React.FC = () => {
  const confirm = useConfirm();
  const {
    repo,
    inspector,
    setInspector,
    updatePlotCard,
    deletePlotCard,
    assignSceneToChapter,
    addForeshadowing,
    addForeshadowingMilestone,
    deleteForeshadowingMilestone,
    addSceneStateChange,
    deleteSceneStateChange,
    uploadAsset,
    resolveAssetUrl,
    openWhatIfModal,
    notify,
  } = useNovel();

  const {
    items: inspirations,
    openExternalLink,
    openQuickCapture,
    recordAdoption,
  } = useInspirations();

  const [copied, setCopied] = useState(false);
  const [newBeat, setNewBeat] = useState('');
  const [newTag, setNewTag] = useState('');
  const [stateCharId, setStateCharId] = useState('');
  const [stateCat, setStateCat] = useState('');
  const [stateDetail, setStateDetail] = useState('');
  const [foreThreadId, setForeThreadId] = useState('');
  const [foreKind, setForeKind] = useState<ForeshadowingKind>('plant');
  const [foreNote, setForeNote] = useState('');
  const [newForeTitle, setNewForeTitle] = useState('');
  const [showLinkAdder, setShowLinkAdder] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkNote, setLinkNote] = useState('');
  const [inspPickerOpen, setInspPickerOpen] = useState(false);
  const [inspQuery, setInspQuery] = useState('');
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const imgInputRef = useRef<HTMLInputElement | null>(null);

  const data = repo?.data;
  const card = useMemo(() => {
    if (!data || !inspector || inspector.kind !== 'plot') return null;
    return data.plotCards.find((p) => p.id === inspector.id) ?? null;
  }, [data, inspector]);

  const chronoScenes = useMemo(() => (data ? getChronologicalScenes(data) : []), [data]);
  const curChronoIdx = useMemo(() => {
    if (!card) return -1;
    return chronoScenes.findIndex((s) => s.id === card.id);
  }, [card, chronoScenes]);

  const existingStateCategories = useMemo(() => {
    const set = new Set<string>(['持有物', '已知秘密', '立场', '伤势', '状态']);
    for (const p of data?.plotCards ?? []) {
      for (const sc of p.stateChanges ?? []) {
        if (sc.category.trim()) set.add(sc.category.trim());
      }
    }
    return Array.from(set);
  }, [data?.plotCards]);

  if (!repo || !data || !card) return null;

  const prevScene = curChronoIdx > 0 ? chronoScenes[curChronoIdx - 1] : null;
  const nextScene =
    curChronoIdx >= 0 && curChronoIdx < chronoScenes.length - 1
      ? chronoScenes[curChronoIdx + 1]
      : null;

  const colLabel = data.axisLabels?.columnLabel || '卷 / 篇章';
  const rowLabel = data.axisLabels?.rowLabel || '线索 / 视角';
  const unassigned = isSceneUnassigned(card, data);
  const assignedChapter = (data.chapters ?? []).find((ch) => ch.sceneIds.includes(card.id)) ?? null;

  const inputStyle: React.CSSProperties = {
    background: 'var(--bg-input)',
    border: '1px solid var(--border-input)',
    boxShadow: 'var(--shadow-input)',
    color: 'var(--text-ink)',
  };

  const handleCopyOutline = async () => {
    const text = formatSceneOutlineForWriting(card, data);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      notify('已复制场景细纲单，可直接粘贴到写作软件中参考', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      notify('复制失败，请检查剪贴板权限', 'error');
    }
  };

  const toggleChar = (cid: string) => {
    const exists = card.characterIds.includes(cid);
    updatePlotCard(card.id, {
      characterIds: exists
        ? card.characterIds.filter((x) => x !== cid)
        : [...card.characterIds, cid],
    });
  };

  const toggleWorld = (wid: string) => {
    const exists = card.worldIds.includes(wid);
    updatePlotCard(card.id, {
      worldIds: exists
        ? card.worldIds.filter((x) => x !== wid)
        : [...card.worldIds, wid],
    });
  };

  const handleAutoLinkMention = (kind: 'character' | 'world', id: string) => {
    if (kind === 'character' && !card.characterIds.includes(id)) {
      updatePlotCard(card.id, { characterIds: [...card.characterIds, id] });
    } else if (kind === 'world' && !card.worldIds.includes(id)) {
      updatePlotCard(card.id, { worldIds: [...card.worldIds, id] });
    }
  };

  const moveBeat = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= card.beats.length) return;
    const next = [...card.beats];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    updatePlotCard(card.id, { beats: next });
  };

  const addLink = () => {
    const url = normalizeUrl(linkUrl);
    if (!url) return;
    const nextLinks = [
      ...(card.links ?? []),
      {
        id: `slnk-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        url,
        title: linkTitle.trim() || detectLinkPlatform(url),
        note: linkNote.trim() || undefined,
      },
    ];
    updatePlotCard(card.id, { links: nextLinks });
    setLinkUrl('');
    setLinkTitle('');
    setLinkNote('');
    setShowLinkAdder(false);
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
      updatePlotCard(card.id, { images: [...(card.images ?? []), ...added] });
    }
  };

  const pullInspirationIntoScene = (inspId: string) => {
    const insp = inspirations.find((i) => i.id === inspId);
    if (!insp) return;
    const isMat = getInspirationKind(insp) === 'material';
    const label = isMat ? '素材' : '灵感';
    const block = [
      insp.title ? `【${label}：${insp.title}】` : `【引入${label}】`,
      insp.content,
      ...(insp.vaultNotes ?? []).map((n) => `参考笔记：[[${n.path}]]`),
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
    updatePlotCard(card.id, {
      notes: nextNotes,
      links: mergedLinks,
      images: mergedImages,
    });
    recordAdoption(insp.id, {
      projectName: data.meta.title || '当前作品',
      projectPath: repo.projectPath,
      targetKind: 'scene-append',
      targetId: card.id,
      targetTitle: card.title,
    });
    setInspPickerOpen(false);
    setInspQuery('');
    const addedImgCount = mergedImages.length - existingImages.length;
    const imgTip = addedImgCount > 0 ? `（含 ${addedImgCount} 张图片）` : '';
    notify(`已引入${label}「${insp.title || insp.content.slice(0, 12)}」${imgTip}`, 'success');
  };

  // Linked foreshadowings for this scene
  const linkedMilestones = (data.foreshadowings ?? []).flatMap((t) =>
    t.milestones
      .filter((m) => m.sceneId === card.id)
      .map((m) => ({ thread: t, milestone: m }))
  );

  // Connected edges on canvas
  const incomingEdges = data.plotEdges
    .filter((e) => e.targetId === card.id)
    .map((e) => ({ edge: e, scene: data.plotCards.find((p) => p.id === e.sourceId) }))
    .filter((x) => Boolean(x.scene));
  const outgoingEdges = data.plotEdges
    .filter((e) => e.sourceId === card.id)
    .map((e) => ({ edge: e, scene: data.plotCards.find((p) => p.id === e.targetId) }))
    .filter((x) => Boolean(x.scene));

  const filteredInspirations = inspirations.filter((it) => {
    if (it.archived) return false;
    const q = inspQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      it.title.toLowerCase().includes(q) ||
      it.content.toLowerCase().includes(q) ||
      it.tags.some((t) => t.toLowerCase().includes(q)) ||
      (it.vaultNotes ?? []).some(
        (n) => n.title.toLowerCase().includes(q) || n.path.toLowerCase().includes(q)
      )
    );
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-5 backdrop-blur-[2px]"
      onClick={() => setInspector(null)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="paper-elevated rounded-2xl w-full max-w-6xl h-[90vh] flex flex-col overflow-hidden"
      >
        {/* Top Workbench Header */}
        <div
          className="px-5 py-3 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
        >
          <div className="flex items-center gap-2.5 flex-1 min-w-[240px]">
            <span
              className="text-[11px] font-semibold px-2 py-0.5 rounded-md shrink-0"
              style={{
                background: unassigned ? 'var(--accent-amber-soft)' : 'var(--accent-indigo-soft)',
                color: unassigned ? 'var(--accent-amber)' : 'var(--accent-indigo)',
              }}
            >
              {unassigned ? '待安排场景' : '场景工作台'}
            </span>
            <input
              value={card.title}
              onChange={(e) => updatePlotCard(card.id, { title: e.target.value })}
              placeholder="场景标题…"
              className="font-serif-editorial text-base font-bold bg-transparent outline-none flex-1 min-w-0 px-1.5 py-0.5 rounded-lg focus:bg-[var(--bg-input)]"
              style={{ color: 'var(--text-ink)' }}
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {/* Prev / Next scene navigation */}
            <div
              className="flex items-center rounded-lg p-0.5"
              style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
            >
              <button
                type="button"
                disabled={!prevScene}
                onClick={() => prevScene && setInspector({ kind: 'plot', id: prevScene.id })}
                className="flex items-center gap-1 px-2 py-1 rounded-md text-xs cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed hover:bg-[var(--bg-elevated)]"
                title={prevScene ? `上一场：${prevScene.title}` : '已是第一场'}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden md:inline max-w-[90px] truncate">
                  {prevScene ? prevScene.title : '上一场'}
                </span>
              </button>
              <button
                type="button"
                disabled={!nextScene}
                onClick={() => nextScene && setInspector({ kind: 'plot', id: nextScene.id })}
                className="flex items-center gap-1 px-2 py-1 rounded-md text-xs cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed hover:bg-[var(--bg-elevated)]"
                title={nextScene ? `下一场：${nextScene.title}` : '已是最后一场'}
              >
                <span className="hidden md:inline max-w-[90px] truncate">
                  {nextScene ? nextScene.title : '下一场'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Obsidian Split-Pane Prose Writing Link */}
            {getObsidianHost() && (
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    try {
                      const obsHost = getObsidianHost();
                      if (!obsHost) return;
                      const brief = formatSceneOutlineForWriting(card, data);
                      const path = await obsHost.openOrCreateDraftNote({
                        bookTitle: data.meta.title || repo.projectName,
                        title: card.title || '未命名场景',
                        existingPath: card.linkedNotePath,
                        initialContent: `---\ninkbranch_scene: "${card.id}"\nbook: "${data.meta.title}"\n---\n\n# ${card.title}\n\n> [!abstract] 场景细纲速览（由墨枝生成）\n${brief
                          .split('\n')
                          .map((line) => `> ${line}`)
                          .join('\n')}\n\n`,
                      });
                      if (path && path !== card.linkedNotePath) {
                        updatePlotCard(card.id, { linkedNotePath: path });
                      }
                    } catch (err) {
                      notify(
                        `打开正文笔记失败：${err instanceof Error ? err.message : String(err)}`,
                        'error'
                      );
                    }
                  })();
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition"
                style={{
                  background: 'var(--accent-sage-soft)',
                  color: 'var(--accent-sage)',
                  border: '1px solid color-mix(in srgb, var(--accent-sage) 32%, transparent)',
                }}
                title={
                  card.linkedNotePath
                    ? `在 Obsidian 右侧分屏打开：${card.linkedNotePath}`
                    : '在 Obsidian 右侧分屏创建并打开对应正文 Markdown 笔记'
                }
              >
                <FilePenLine className="w-3.5 h-3.5" />
                {card.linkedNotePath ? '分屏打开正文' : '分屏写正文'}
              </button>
            )}

            {/* Primary CTA: Copy Clean Scene Brief for Writing App */}
            <button
              type="button"
              onClick={() => void handleCopyOutline()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer shadow-sm transition"
              style={{ background: copied ? 'var(--accent-sage)' : 'var(--accent-indigo)' }}
              title="复制整场细纲、关键桥段、出场人物当前状态与伏笔提醒，方便粘贴到外部写作软件对照码字"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? '已复制细纲' : '复制细纲去写作'}
            </button>

            <button
              type="button"
              onClick={() =>
                openQuickCapture({
                  title: card.title,
                  content: [card.summary, card.notes].filter(Boolean).join('\n\n'),
                  tags: [...card.tags],
                  bookScope: data.meta.title,
                })
              }
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
              style={{ color: 'var(--accent-amber)' }}
              title="将本场素材抽存一条到跨项目灵感库"
            >
              <Sparkles className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() =>
                openWhatIfModal(card.title, `alt/${card.title.slice(0, 10) || 'branch'}`)
              }
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
              style={{ color: 'var(--accent-vermilion)' }}
              title="从这个场景分叉平行剧情线（Git Branch）"
            >
              <GitFork className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                void confirm({
                  title: '删除场景',
                  message: `确定删除场景「${card.title}」吗？`,
                  confirmText: '删除',
                  danger: true,
                }).then((ok) => {
                  if (ok) deletePlotCard(card.id);
                });
              }}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
              style={{ color: 'var(--text-faint)' }}
              title="删除此场景"
            >
              <Trash2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setInspector(null)}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition"
              title="关闭工作台 (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Two-Column Body (side-by-side at >=768px so 150% DPI laptops stay 2-column!) */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
          {/* LEFT COLUMN: Scene Blueprint Editor (~60%) */}
          <div className="md:col-span-7 xl:col-span-8 overflow-y-auto p-5 space-y-5">
            {/* Compact Placement & Status Row */}
            <div
              className="p-3.5 rounded-xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5"
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-ink)',
              }}
            >
              <div>
                <label className="block text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
                  {colLabel}
                </label>
                <select
                  value={card.actId}
                  onChange={(e) => updatePlotCard(card.id, { actId: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
                  style={inputStyle}
                >
                  <option value="">待安排（游离池）</option>
                  {data.acts
                    .slice()
                    .sort((a, b) => a.order - b.order)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
                  {rowLabel}
                </label>
                <select
                  value={card.trackId}
                  onChange={(e) => updatePlotCard(card.id, { trackId: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
                  style={inputStyle}
                >
                  <option value="">待安排（游离池）</option>
                  {data.tracks
                    .slice()
                    .sort((a, b) => a.order - b.order)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
                  所属章节
                </label>
                <select
                  value={assignedChapter?.id ?? ''}
                  onChange={(e) => assignSceneToChapter(card.id, e.target.value || null)}
                  className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
                  style={inputStyle}
                >
                  <option value="">暂未编入章节</option>
                  {(data.chapters ?? [])
                    .slice()
                    .sort((a, b) => a.order - b.order)
                    .map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.title}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
                  场景状态
                </label>
                <select
                  value={card.status}
                  onChange={(e) =>
                    updatePlotCard(card.id, { status: e.target.value as PlotStatus })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
                  style={inputStyle}
                >
                  {STATUS_OPTIONS.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2 xl:col-span-4">
                <input
                  value={card.timeLabel}
                  onChange={(e) => updatePlotCard(card.id, { timeLabel: e.target.value })}
                  placeholder="时间 / 地点标注（例如：霜月朔夜 · 锈锚广场，选填）"
                  className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
                  style={inputStyle}
                />
              </div>
            </div>

            {/* Scene Summary / Outline */}
            <section className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold">场景细纲 / 发生了什么</label>
                <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                  输入 @ 或 [[ 快速关联人物与设定
                </span>
              </div>
              <MentionTextarea
                rows={4}
                value={card.summary}
                onChange={(v) => updatePlotCard(card.id, { summary: v })}
                onMentionEntity={handleAutoLinkMention}
                placeholder="写清这场戏的核心事件、人物目的、碰撞与收尾钩子…"
                className="w-full px-3.5 py-2.5 rounded-xl text-xs leading-relaxed outline-none"
                style={inputStyle}
              />
            </section>

            {/* Key Beats / Segments (Reorderable) */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold">
                  关键桥段（按顺序推进，写正文时逐条照着写）
                </label>
                <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                  共 {card.beats.length} 条
                </span>
              </div>
              <div className="space-y-1.5">
                {card.beats.map((beat, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-1.5 p-1.5 rounded-xl"
                    style={{
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border-ink)',
                    }}
                  >
                    <span
                      className="w-5 h-5 rounded-md flex items-center justify-center text-[11px] font-mono-code shrink-0"
                      style={{
                        background: 'var(--bg-subtle)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {idx + 1}
                    </span>
                    <input
                      value={beat}
                      onChange={(e) => {
                        const next = [...card.beats];
                        next[idx] = e.target.value;
                        updatePlotCard(card.id, { beats: next });
                      }}
                      className="flex-1 bg-transparent text-xs outline-none px-1"
                      style={{ color: 'var(--text-ink)' }}
                    />
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveBeat(idx, -1)}
                      className="p-1 rounded hover:bg-[var(--bg-hover)] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === card.beats.length - 1}
                      onClick={() => moveBeat(idx, 1)}
                      className="p-1 rounded hover:bg-[var(--bg-hover)] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updatePlotCard(card.id, {
                          beats: card.beats.filter((_, i) => i !== idx),
                        })
                      }
                      className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{ color: 'var(--text-faint)' }}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <div className="flex items-center gap-2">
                  <input
                    value={newBeat}
                    onChange={(e) => setNewBeat(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newBeat.trim()) {
                        e.preventDefault();
                        updatePlotCard(card.id, { beats: [...card.beats, newBeat.trim()] });
                        setNewBeat('');
                      }
                    }}
                    placeholder="添加一条关键桥段 / 转折 / 结尾钩子，回车确认…"
                    className="flex-1 px-3 py-1.5 rounded-xl text-xs outline-none"
                    style={inputStyle}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newBeat.trim()) return;
                      updatePlotCard(card.id, { beats: [...card.beats, newBeat.trim()] });
                      setNewBeat('');
                    }}
                    className="px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                    style={{
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-ink)',
                    }}
                  >
                    + 添加
                  </button>
                </div>
              </div>
            </section>

            {/* Scene Character State Changes */}
            <section
              className="p-3.5 rounded-xl space-y-2.5"
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-ink)',
              }}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <Activity className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
                <span>本场人物状态变动（自动同步至后续所有场景与角色档案）</span>
              </div>
              {(card.stateChanges ?? []).length > 0 && (
                <div className="space-y-1.5">
                  {(card.stateChanges ?? []).map((sc) => {
                    const ch = data.characters.find((c) => c.id === sc.characterId);
                    return (
                      <div
                        key={sc.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs"
                        style={{ background: 'var(--bg-subtle)' }}
                      >
                        <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold">{ch?.name || '未知角色'}</span>
                          <span
                            className="text-[10.5px] px-1.5 py-0.5 rounded"
                            style={{
                              background: 'var(--accent-indigo-soft)',
                              color: 'var(--accent-indigo)',
                            }}
                          >
                            {sc.category}
                          </span>
                          <span style={{ color: 'var(--text-ink)' }}>{sc.detail}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteSceneStateChange(card.id, sc.id)}
                          className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                          style={{ color: 'var(--text-faint)' }}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5">
                <select
                  value={stateCharId}
                  onChange={(e) => setStateCharId(e.target.value)}
                  className="sm:col-span-3 px-2 py-1.5 rounded-lg text-xs outline-none"
                  style={inputStyle}
                >
                  <option value="">选择角色</option>
                  {data.characters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  list="wb-state-cats"
                  value={stateCat}
                  onChange={(e) => setStateCat(e.target.value)}
                  placeholder="类别（自定义，如境界/持有物）"
                  className="sm:col-span-3 px-2 py-1.5 rounded-lg text-xs outline-none"
                  style={inputStyle}
                />
                <datalist id="wb-state-cats">
                  {existingStateCategories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                <input
                  value={stateDetail}
                  onChange={(e) => setStateDetail(e.target.value)}
                  placeholder="具体变化内容…"
                  className="sm:col-span-4 px-2 py-1.5 rounded-lg text-xs outline-none"
                  style={inputStyle}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!stateCharId || !stateDetail.trim()) return;
                    addSceneStateChange(
                      card.id,
                      stateCharId,
                      stateCat.trim() || '状态',
                      stateDetail.trim()
                    );
                    if (!card.characterIds.includes(stateCharId)) {
                      updatePlotCard(card.id, {
                        characterIds: [...card.characterIds, stateCharId],
                      });
                    }
                    setStateDetail('');
                  }}
                  className="sm:col-span-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer"
                  style={{ background: 'var(--accent-indigo)' }}
                >
                  记录
                </button>
              </div>
            </section>

            {/* Scene Foreshadowings */}
            <section
              className="p-3.5 rounded-xl space-y-2.5"
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-ink)',
              }}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <Flag className="w-3.5 h-3.5" style={{ color: 'var(--accent-vermilion)' }} />
                <span>本场关联伏笔（埋坑 / 推进 / 回收）</span>
              </div>

              {linkedMilestones.length > 0 && (
                <div className="space-y-1.5">
                  {linkedMilestones.map(({ thread, milestone }) => {
                    const meta = FORE_KIND_LABEL[milestone.kind];
                    return (
                      <div
                        key={milestone.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs"
                        style={{ background: 'var(--bg-subtle)' }}
                      >
                        <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                          <span
                            className="text-[10.5px] px-1.5 py-0.5 rounded text-white font-medium"
                            style={{ background: meta.color }}
                          >
                            {meta.text}
                          </span>
                          <span className="font-semibold">{thread.title}</span>
                          {milestone.note && (
                            <span style={{ color: 'var(--text-muted)' }}>· {milestone.note}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteForeshadowingMilestone(thread.id, milestone.id)}
                          className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                          style={{ color: 'var(--text-faint)' }}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5">
                <select
                  value={foreThreadId}
                  onChange={(e) => setForeThreadId(e.target.value)}
                  className="sm:col-span-4 px-2 py-1.5 rounded-lg text-xs outline-none"
                  style={inputStyle}
                >
                  <option value="">选择已有伏笔，或右侧直接新建…</option>
                  {(data.foreshadowings ?? []).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.title}
                    </option>
                  ))}
                </select>
                {!foreThreadId && (
                  <input
                    value={newForeTitle}
                    onChange={(e) => setNewForeTitle(e.target.value)}
                    placeholder="或填新伏笔标题"
                    className="sm:col-span-3 px-2 py-1.5 rounded-lg text-xs outline-none"
                    style={inputStyle}
                  />
                )}
                <select
                  value={foreKind}
                  onChange={(e) => setForeKind(e.target.value as ForeshadowingKind)}
                  className="sm:col-span-2 px-2 py-1.5 rounded-lg text-xs outline-none"
                  style={inputStyle}
                >
                  <option value="plant">埋坑</option>
                  <option value="hint">推进</option>
                  <option value="payoff">回收</option>
                </select>
                <input
                  value={foreNote}
                  onChange={(e) => setForeNote(e.target.value)}
                  placeholder="本场表现备注…"
                  className={`${foreThreadId ? 'sm:col-span-4' : 'sm:col-span-2'} px-2 py-1.5 rounded-lg text-xs outline-none`}
                  style={inputStyle}
                />
                <button
                  type="button"
                  onClick={() => {
                    let targetThreadId = foreThreadId;
                    if (!targetThreadId && newForeTitle.trim()) {
                      const created = addForeshadowing({ title: newForeTitle.trim() });
                      if (created) targetThreadId = created.id;
                    }
                    if (!targetThreadId) return;
                    addForeshadowingMilestone(targetThreadId, card.id, foreKind, foreNote.trim());
                    setForeNote('');
                    setNewForeTitle('');
                  }}
                  className="sm:col-span-1 px-2 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer"
                  style={{ background: 'var(--accent-vermilion)' }}
                >
                  挂入
                </button>
              </div>
            </section>

            {/* Reference Links, Images & Pull from Global Inspirations */}
            <section className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold">参考素材（配图、视频/网页链接或引入灵感）</label>
                <div className="flex items-center gap-1.5">
                  <input
                    ref={imgInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      void handleUploadSceneImg(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => imgInputRef.current?.click()}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] cursor-pointer hover:bg-[var(--bg-hover)]"
                    style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
                  >
                    <ImagePlus className="w-3 h-3" />
                    配图
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLinkAdder((v) => !v)}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] cursor-pointer hover:bg-[var(--bg-hover)]"
                    style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
                  >
                    <Link2 className="w-3 h-3" />
                    加链接
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspPickerOpen((v) => !v)}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] cursor-pointer"
                    style={{
                      background: 'var(--accent-amber-soft)',
                      color: 'var(--accent-amber)',
                    }}
                  >
                    <Sparkles className="w-3 h-3" />
                    从灵感素材库引入
                  </button>
                </div>
              </div>

              {showLinkAdder && (
                <div
                  className="p-3 rounded-xl space-y-2"
                  style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
                >
                  <input
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="粘贴参考视频或网页 URL…"
                    className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
                    style={inputStyle}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      value={linkTitle}
                      onChange={(e) => setLinkTitle(e.target.value)}
                      placeholder="链接名称（选填）"
                      className="px-2.5 py-1.5 rounded-lg text-xs outline-none"
                      style={inputStyle}
                    />
                    <input
                      value={linkNote}
                      onChange={(e) => setLinkNote(e.target.value)}
                      placeholder="备注（选填）"
                      className="px-2.5 py-1.5 rounded-lg text-xs outline-none"
                      style={inputStyle}
                    />
                  </div>
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowLinkAdder(false)}
                      className="px-2.5 py-1 rounded-lg text-xs cursor-pointer"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={addLink}
                      className="px-3 py-1 rounded-lg text-xs text-white cursor-pointer"
                      style={{ background: 'var(--accent-indigo)' }}
                    >
                      保存链接
                    </button>
                  </div>
                </div>
              )}

              {inspPickerOpen && (
                <div
                  className="p-3 rounded-xl space-y-2"
                  style={{ background: 'var(--bg-subtle)', border: '1px solid var(--accent-amber)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium">选择一条灵感或参考素材引入到本场景</span>
                    <button
                      type="button"
                      onClick={() => setInspPickerOpen(false)}
                      className="cursor-pointer opacity-60 hover:opacity-100"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    value={inspQuery}
                    onChange={(e) => setInspQuery(e.target.value)}
                    placeholder="搜索灵感、素材或关联笔记关键词…"
                    className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
                    style={inputStyle}
                  />
                  <div className="max-h-40 overflow-y-auto space-y-1">
                    {filteredInspirations.length === 0 ? (
                      <div className="text-xs py-3 text-center" style={{ color: 'var(--text-faint)' }}>
                        暂无可用灵感或素材
                      </div>
                    ) : (
                      filteredInspirations.slice(0, 12).map((insp) => {
                        const isMat = getInspirationKind(insp) === 'material';
                        return (
                          <button
                            key={insp.id}
                            type="button"
                            onClick={() => pullInspirationIntoScene(insp.id)}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs hover:bg-[var(--bg-elevated)] cursor-pointer transition"
                          >
                            <div className="flex items-center gap-1.5 font-medium truncate">
                              <span
                                className="text-[10px] px-1.5 py-0.2 rounded shrink-0"
                                style={{
                                  background: isMat
                                    ? 'var(--accent-sage-soft)'
                                    : 'var(--accent-amber-soft)',
                                  color: isMat ? 'var(--accent-sage)' : 'var(--accent-amber)',
                                }}
                              >
                                {isMat ? '素材' : '灵感'}
                              </span>
                              <span className="truncate">
                                {insp.title || insp.content.slice(0, 24)}
                              </span>
                            </div>
                            {insp.content && (
                              <div
                                className="text-[11px] truncate mt-0.5"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {insp.content}
                              </div>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {(card.images ?? []).length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {(card.images ?? []).map((img, idx) => {
                    const url = resolveAssetUrl(img);
                    const external = isExternalImageUrl(img);
                    return (
                      <div
                        key={`${img}-${idx}`}
                        className="relative group w-24 h-20 rounded-xl overflow-hidden border"
                        style={{ borderColor: 'var(--border-ink)' }}
                      >
                        <SmartImage
                          src={url}
                          alt="场景参考图"
                          compact
                          onClick={() => setLightboxUrl(url)}
                          className="w-full h-full object-cover cursor-pointer"
                        />
                        {external && (
                          <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded text-[9px] font-medium bg-black/60 text-white">
                            外链
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            updatePlotCard(card.id, {
                              images: (card.images ?? []).filter((_, i) => i !== idx),
                            })
                          }
                          className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/65 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {(card.links ?? []).length > 0 && (
                <div className="space-y-1.5">
                  {(card.links ?? []).map((lk) => (
                    <div
                      key={lk.id}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-xs"
                      style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
                    >
                      <button
                        type="button"
                        onClick={() => void openExternalLink(lk.url)}
                        className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer hover:underline"
                        style={{ color: 'var(--accent-indigo)' }}
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        <span className="font-medium truncate">{lk.title || lk.url}</span>
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded shrink-0"
                          style={{ background: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
                        >
                          {detectLinkPlatform(lk.url)}
                        </span>
                        {lk.note && (
                          <span
                            className="text-[11px] truncate"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            · {lk.note}
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updatePlotCard(card.id, {
                            links: (card.links ?? []).filter((x) => x.id !== lk.id),
                          })
                        }
                        className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                        style={{ color: 'var(--text-faint)' }}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Author Notes & Tags */}
            <section className="space-y-2">
              <label className="block text-xs font-semibold">备注（节奏、氛围、写法备忘）</label>
              <MentionTextarea
                rows={3}
                value={card.notes}
                onChange={(v) => updatePlotCard(card.id, { notes: v })}
                onMentionEntity={handleAutoLinkMention}
                placeholder="记下这场戏的情绪基调、想埋的台词或避坑提醒…"
                className="w-full px-3.5 py-2.5 rounded-xl text-xs leading-relaxed outline-none"
                style={inputStyle}
              />

              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <Tag className="w-3.5 h-3.5" style={{ color: 'var(--text-faint)' }} />
                {card.tags.map((tg) => (
                  <span
                    key={tg}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs"
                    style={{
                      background: 'var(--bg-subtle)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    #{tg}
                    <button
                      type="button"
                      onClick={() =>
                        updatePlotCard(card.id, { tags: card.tags.filter((x) => x !== tg) })
                      }
                      className="cursor-pointer hover:opacity-75"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
                <input
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newTag.trim()) {
                      e.preventDefault();
                      const clean = newTag.replace(/^#/, '').trim();
                      if (clean && !card.tags.includes(clean)) {
                        updatePlotCard(card.id, { tags: [...card.tags, clean] });
                      }
                      setNewTag('');
                    }
                  }}
                  placeholder="+ 标签回车"
                  className="px-2 py-0.5 rounded-lg text-xs outline-none w-28"
                  style={inputStyle}
                />
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN: Pre-Writing Context Reference Pane (~40%) */}
          <aside
            className="md:col-span-5 xl:col-span-4 border-t md:border-t-0 md:border-l overflow-y-auto p-5 space-y-5"
            style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-canvas)' }}
          >
            {/* Characters & Pre-Scene Cumulative State */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <Users className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
                  <span>出场人物 &amp; 本场前状态速览</span>
                </div>
                <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                  已选 {card.characterIds.length} 人
                </span>
              </div>

              {/* Restrained Linear Dot-Chip Character Picker */}
              <div className="flex flex-wrap gap-1.5">
                {data.characters.map((ch) => {
                  const selected = card.characterIds.includes(ch.id);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => toggleChar(ch.id)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs cursor-pointer transition"
                      style={{
                        background: selected ? 'var(--bg-elevated)' : 'var(--bg-subtle)',
                        color: selected ? 'var(--text-ink)' : 'var(--text-muted)',
                        border: selected
                          ? `1px solid ${ch.color}`
                          : '1px solid transparent',
                        boxShadow: selected ? 'var(--shadow-card)' : 'none',
                        fontWeight: selected ? 600 : 400,
                      }}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ background: ch.color, opacity: selected ? 1 : 0.45 }}
                      />
                      {ch.name}
                    </button>
                  );
                })}
              </div>

              {/* Cumulative State Cards for Active Characters */}
              {card.characterIds.length > 0 && (
                <div className="space-y-2 pt-1">
                  {card.characterIds.map((cid) => {
                    const ch = data.characters.find((c) => c.id === cid);
                    if (!ch) return null;
                    const priorStates = getCharacterStateTimeline(cid, data).filter(
                      (item) => curChronoIdx < 0 || item.chronoIndex < curChronoIdx
                    );
                    const latestByCat = new Map<string, string>();
                    for (const st of priorStates) {
                      latestByCat.set(st.change.category, st.change.detail);
                    }
                    return (
                      <div
                        key={cid}
                        className="p-3 rounded-xl space-y-1.5"
                        style={{
                          background: 'var(--bg-elevated)',
                          border: '1px solid var(--border-ink)',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {ch.avatar ? (
                              <img
                                src={resolveAssetUrl(ch.avatar)}
                                alt={ch.name}
                                className="w-6 h-6 rounded-full object-cover shrink-0"
                              />
                            ) : (
                              <span
                                className="w-6 h-6 rounded-full text-[11px] font-bold text-white flex items-center justify-center shrink-0"
                                style={{ background: ch.color }}
                              >
                                {ch.name.slice(0, 1)}
                              </span>
                            )}
                            <span className="text-xs font-semibold truncate">{ch.name}</span>
                            {ch.role && (
                              <span
                                className="text-[10px] px-1.5 py-0.5 rounded shrink-0"
                                style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                              >
                                {ch.role}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setInspector({ kind: 'character', id: ch.id })}
                            className="text-[11px] hover:underline cursor-pointer shrink-0"
                            style={{ color: 'var(--accent-indigo)' }}
                          >
                            档案
                          </button>
                        </div>

                        {latestByCat.size > 0 ? (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {Array.from(latestByCat.entries()).map(([k, v]) => (
                              <span
                                key={k}
                                className="text-[11px] px-2 py-0.5 rounded-md"
                                style={{
                                  background: 'var(--accent-indigo-soft)',
                                  color: 'var(--text-ink)',
                                }}
                              >
                                <strong style={{ color: 'var(--accent-indigo)' }}>{k}：</strong>
                                {v}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <div className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                            走到本场前暂无状态变动记录
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Linked World Entries */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <BookOpen className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />
                  <span>关联设定速览</span>
                </div>
                <span className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                  已选 {card.worldIds.length} 条
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {data.worldEntries.map((w) => {
                  const selected = card.worldIds.includes(w.id);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => toggleWorld(w.id)}
                      className="px-2.5 py-1 rounded-full text-xs cursor-pointer transition"
                      style={{
                        background: selected ? 'var(--accent-amber-soft)' : 'var(--bg-subtle)',
                        color: selected ? 'var(--accent-amber)' : 'var(--text-muted)',
                        border: `1px solid ${selected ? 'var(--accent-amber)' : 'transparent'}`,
                      }}
                    >
                      {w.title}
                    </button>
                  );
                })}
              </div>

              {card.worldIds.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {card.worldIds.map((wid) => {
                    const w = data.worldEntries.find((e) => e.id === wid);
                    if (!w) return null;
                    return (
                      <div
                        key={wid}
                        className="p-2.5 rounded-xl space-y-1"
                        style={{
                          background: 'var(--bg-elevated)',
                          border: '1px solid var(--border-ink)',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold">{w.title}</span>
                          <button
                            type="button"
                            onClick={() => setInspector({ kind: 'world', id: w.id })}
                            className="text-[11px] hover:underline cursor-pointer"
                            style={{ color: 'var(--accent-indigo)' }}
                          >
                            详情
                          </button>
                        </div>
                        {w.summary && (
                          <p
                            className="text-[11px] leading-relaxed"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {w.summary}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Causal Connections from Plot Canvas */}
            {(incomingEdges.length > 0 || outgoingEdges.length > 0) && (
              <section className="space-y-2">
                <div className="text-xs font-semibold">画布因果衔接</div>
                <div className="space-y-1.5">
                  {incomingEdges.map(({ edge, scene }) => (
                    <button
                      key={edge.id}
                      type="button"
                      onClick={() => scene && setInspector({ kind: 'plot', id: scene.id })}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs cursor-pointer hover:border-[var(--accent-indigo)]"
                      style={{
                        background: 'var(--bg-elevated)',
                        border: '1px solid var(--border-ink)',
                      }}
                    >
                      <span className="truncate">
                        <span style={{ color: 'var(--text-faint)' }}>前置 ← </span>
                        <span className="font-medium">{scene?.title}</span>
                      </span>
                      {edge.label && (
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded shrink-0"
                          style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                        >
                          {edge.label}
                        </span>
                      )}
                    </button>
                  ))}
                  {outgoingEdges.map(({ edge, scene }) => (
                    <button
                      key={edge.id}
                      type="button"
                      onClick={() => scene && setInspector({ kind: 'plot', id: scene.id })}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs cursor-pointer hover:border-[var(--accent-indigo)]"
                      style={{
                        background: 'var(--bg-elevated)',
                        border: '1px solid var(--border-ink)',
                      }}
                    >
                      <span className="truncate">
                        <span style={{ color: 'var(--text-faint)' }}>引出 → </span>
                        <span className="font-medium">{scene?.title}</span>
                      </span>
                      {edge.label && (
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded shrink-0"
                          style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                        >
                          {edge.label}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </section>
            )}
          </aside>
        </div>
      </div>

      {/* Image Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-3 bg-black/80 p-6 cursor-pointer"
          onClick={() => setLightboxUrl(null)}
        >
          <div
            className="max-w-full max-h-[85vh] flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <SmartImage
              src={lightboxUrl}
              alt="参考图大图"
              className="max-w-full max-h-[85vh] rounded-2xl shadow-2xl object-contain min-w-[200px] min-h-[140px]"
              onOpenExternal={(ext) => {
                void openExternalLink(ext);
              }}
            />
          </div>
          {isExternalImageUrl(lightboxUrl) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void openExternalLink(lightboxUrl);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs bg-white/15 text-white hover:bg-white/25 cursor-pointer transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              在浏览器打开原图
            </button>
          )}
        </div>
      )}
    </div>
  );
};
