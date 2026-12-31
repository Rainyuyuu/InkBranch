import assert from 'node:assert/strict';
import test from 'node:test';
import { VaultInspirations } from '../obsidian/vaultInspirations';
import { VaultMiniGit, type VaultAdapterLike } from '../obsidian/vaultMiniGit';
import {
  CARD_LAYOUT_H,
  CARD_W,
  computeAutoLayout,
} from '../src/components/canvas/canvasGeometry';
import { DEMO_BASE_NOVEL, createBlankNovel } from '../src/data/demoNovel';
import { createBrowserManuscriptBridge } from '../src/lib/browserManuscriptBridge';
import {
  computePinchTransform,
  createPinchAnchor,
  findCardAtWorldPoint,
} from '../src/lib/canvasTouch';
import { layoutDag } from '../src/lib/dagLayout';
import { computeSemanticDiff } from '../src/lib/diffEngine';
import { parseObsidianDropPayload } from '../src/lib/dropParser';
import {
  migrateLegacyVirtualRepoToAdapter,
  virtualGit,
} from '../src/lib/fallbackGit';
import {
  analyzeBodyWords,
  buildInitialChapterFrontmatter,
  countBodyWords,
  joinFrontmatter,
  splitFrontmatter,
} from '../src/lib/frontmatter';
import {
  clearHostBridges,
  flushRegisteredHostHandlers,
  getHostAPI,
  registerBeforeUnloadFlush,
  setHostBridges,
} from '../src/lib/hostBridge';
import { resolveLocale } from '../src/lib/i18n';
import { makeId } from '../src/lib/id';
import {
  applyManuscriptMentionSelection,
  detectManuscriptMentionTrigger,
  rankManuscriptMentionCandidates,
} from '../src/lib/manuscriptMention';
import { scanManuscriptEntities } from '../src/lib/manuscriptScanner';
import {
  computeForeshadowingStats,
  generatePreWritingChecklistMarkdown,
  generateStoryBibleMarkdown,
} from '../src/lib/markdownExport';
import { ManuscriptMiniGit } from '../src/lib/manuscriptMiniGit';
import { MemoryVaultAdapter } from '../src/lib/memoryVaultAdapter';
import {
  NOVEL_DATA_TOP_LEVEL_KEYS,
  validateAndNormalizeNovelData,
} from '../src/lib/novelSchema';
import { semanticMergeNovelData } from '../src/lib/semanticMerge';
import { removeVaultStorage } from '../src/lib/storage';
import {
  analyzeForeshadowing,
  analyzeManuscriptWords,
  countManuscriptWords,
  formatChapterOutlineForWriting,
  formatSceneOutlineForWriting,
  isSceneUnassigned,
  stripMarkdownForWordCount,
} from '../src/lib/storyAnalytics';
import {
  assembleMergedParagraphs,
  buildVariantGroupMap,
  computeInlineTextDiff,
  computeParagraphAwareTextDiff,
  getVariantGroupMembers,
  threeWayMergeParagraphs,
} from '../src/lib/textDiff';
import {
  VaultTrashStore,
  createInspirationTrashRecord,
  extractChapterForTrash,
  extractCharacterForTrash,
  extractPlotCardForTrash,
  extractWorldEntryForTrash,
  previewRestoreBookRecord,
  restoreBookRecord,
} from '../src/lib/vaultTrash';
import {
  findAllMatches,
  formatForWebNovelCopy,
  replaceAllMatches,
} from '../src/lib/webnovelFormat';
import {
  ACTIVE_TYPING_GRACE_MS,
  IDLE_PAUSE_MS,
  MIN_SPEED_WINDOW_MS,
  PASTE_SPIKE_THRESHOLD,
  TODAY_WRITING_STORAGE_KEY,
  WARMUP_ACTIVE_MS,
  computeSpeedSnapshot,
  createEmptyTodayProgress,
  createTypingSpeedTracker,
  getLocalDateKey,
  loadTodayWritingProgress,
  recordTypingProgress,
  resetTrackerChapter,
  saveTodayWritingProgress,
} from '../src/lib/writingMetrics';
import {
  DAG_LANE_COLORS,
  formatBranchDisplayName,
  getForeshadowingKindLabel,
  getForeshadowingStatusLabel,
  getPlotStatusLabel,
  suggestWhatIfBranchName,
} from '../src/lib/storyConstants';
import {
  createCanvasFrameEntity,
  createChapterEntity,
  createCharacterEntity,
  createForeshadowingEntity,
  createPlotCardEntity,
  mutateAddAct,
  mutateAddCanvasFrame,
  mutateAddChapter,
  mutateAddCharacter,
  mutateAddForeshadowing,
  mutateAddForeshadowingMilestone,
  mutateAddPlotCard,
  mutateAddPlotEdge,
  mutateAddRelation,
  mutateAddSceneStateChange,
  mutateAddSceneToChapter,
  mutateAddSceneWorldStateChange,
  mutateAddTrack,
  mutateAssignSceneToChapter,
  mutateCreateSceneVariant,
  mutateDeleteAct,
  mutateDeleteCanvasFrame,
  mutateDeleteCharacter,
  mutateDeletePlotCard,
  mutateDeleteSceneWorldStateChange,
  mutateDeleteTrack,
  mutateDeleteWorldEntry,
  mutateForkAndUpdateSceneInChapter,
  mutateLinkSceneAsVariant,
  mutateMoveAct,
  mutateMoveSceneBetweenChapters,
  mutateMoveTrack,
  mutateRemoveSceneFromChapter,
  mutateReorderChapterToIndex,
  mutateReorderSceneInChapter,
  mutateUnlinkSceneVariant,
  mutateUpdateCanvasFrame,
  mutateUpdateSceneWorldStateChange,
} from '../src/store/novelMutations';
import {
  HISTORY_COALESCE_MS,
  HISTORY_MAX_ENTRIES,
  computeAdaptiveHistoryLimit,
  createEmptyHistory,
  popRedoSnapshot,
  popUndoSnapshot,
  pushHistorySnapshot,
} from '../src/store/useNovelHistory';
import type { GitCommit, NovelData } from '../src/types/novel';

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function createSampleNovel(title: string): NovelData {
  const n = createBlankNovel(title);
  n.axisLabels = { columnLabel: '卷 / 篇章', rowLabel: '线索 / 视角' };
  n.plotCards.push({
    id: 'plot-initial-1',
    title: '开篇场景',
    summary: '初始剧情',
    beats: ['开场'],
    notes: '',
    actId: n.acts[0].id,
    trackId: n.tracks[0].id,
    order: 0,
    timeLabel: '初夜',
    status: 'draft',
    characterIds: [],
    worldIds: [],
    tags: [],
    position: { x: 100, y: 100 },
  });
  return n;
}

test('semanticMergeNovelData preserves ALL NovelData keys including foreshadowings, canvasFrames, and axisLabels', () => {
  const base = createSampleNovel('测试长篇');
  const ours = clone(base);
  const theirs = clone(base);

  ours.foreshadowings = [
    {
      id: 'fore-1',
      title: '青铜怀表暗纹',
      summary: '开篇埋下的身世线索',
      status: 'open',
      color: '#B84333',
      authorNote: '第三卷揭晓',
      milestones: [],
    },
  ];
  ours.axisLabels = { columnLabel: '大副本', rowLabel: '线索 / 视角' };

  theirs.canvasFrames = [
    {
      id: 'frame-1',
      title: '第一卷主事件组',
      x: 50,
      y: 50,
      width: 500,
      height: 400,
      color: '#2B4C7E',
    },
  ];
  theirs.axisLabels = { columnLabel: '卷 / 篇章', rowLabel: 'POV视角' };
  theirs.plotCards.push({
    id: 'plot-theirs-1',
    title: '暴雨拍卖会',
    summary: '主角借规则漏洞反杀',
    beats: ['入场', '竞价反转'],
    notes: '节奏要快',
    actId: '',
    trackId: '',
    order: 0,
    timeLabel: '雨夜',
    status: 'draft',
    characterIds: [],
    worldIds: [],
    tags: ['爽点'],
    position: { x: 100, y: 500 },
  });

  const { merged, conflicts } = semanticMergeNovelData(base, ours, theirs);

  assert.equal(conflicts.length, 0);
  assert.deepEqual(
    Object.keys(merged).sort(),
    [...NOVEL_DATA_TOP_LEVEL_KEYS].sort(),
    'Merged object keys must match NovelData top-level keys'
  );
  assert.equal(merged.foreshadowings?.length, 1);
  assert.equal(merged.foreshadowings?.[0].title, '青铜怀表暗纹');
  assert.equal(merged.canvasFrames?.length, 1);
  assert.equal(merged.canvasFrames?.[0].title, '第一卷主事件组');
  assert.equal(merged.axisLabels?.columnLabel, '大副本');
  assert.equal(merged.axisLabels?.rowLabel, 'POV视角');
  assert.ok(merged.plotCards.some((p) => p.id === 'plot-theirs-1'));
});

test('semanticMergeNovelData detects simultaneous edits on the same scene instead of silently overwriting', () => {
  const base = createSampleNovel('冲突测试');
  const targetId = base.plotCards[0].id;
  const ours = clone(base);
  const theirs = clone(base);

  ours.plotCards[0].title = '主线：主角选择隐忍';
  theirs.plotCards[0].title = '暗线：主角当场掀桌';

  const { merged, conflicts } = semanticMergeNovelData(base, ours, theirs);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].id, targetId);
  assert.equal(merged.plotCards[0].title, '主线：主角选择隐忍');
});

test('validateAndNormalizeNovelData rejects broken objects and dedupes IDs', () => {
  assert.throws(() => validateAndNormalizeNovelData(null));
  assert.throws(() => validateAndNormalizeNovelData({ meta: {} }));

  const valid = createSampleNovel('校验测试');
  const dup = clone(valid);
  dup.plotCards.push(clone(dup.plotCards[0]));
  delete (dup as Partial<NovelData>).foreshadowings;
  delete (dup as Partial<NovelData>).canvasFrames;

  const normalized = validateAndNormalizeNovelData(dup);
  assert.equal(normalized.plotCards.length, valid.plotCards.length);
  assert.deepEqual(normalized.foreshadowings, []);
  assert.deepEqual(normalized.canvasFrames, []);
  assert.ok(normalized.axisLabels?.columnLabel);
});

test('storyAnalytics & diffEngine utilities work accurately', () => {
  const data = createSampleNovel('分析测试');
  const unassignedScene = {
    ...clone(data.plotCards[0]),
    id: makeId('plot'),
    title: '待安排名场面',
    actId: '',
    trackId: '',
    beats: ['铺垫', '爆发'],
  };
  data.plotCards.push(unassignedScene);

  assert.equal(isSceneUnassigned(unassignedScene, data), true);
  assert.equal(isSceneUnassigned(data.plotCards[0], data), false);

  const brief = formatSceneOutlineForWriting(unassignedScene, data);
  assert.ok(brief.includes('【场景】待安排名场面'));
  assert.ok(brief.includes('1. 铺垫'));

  const foreHealth = analyzeForeshadowing(
    {
      id: 'f-1',
      title: '未回收伏笔',
      summary: '',
      status: 'open',
      color: '#B84333',
      authorNote: '',
      milestones: [
        { id: 'm-1', sceneId: unassignedScene.id, kind: 'plant', note: '埋坑' },
        { id: 'm-2', sceneId: data.plotCards[0].id, kind: 'payoff', note: '提前回收' },
      ],
    },
    data
  );
  assert.equal(foreHealth.hasPayoffBeforePlant, true);

  const right = clone(data);
  right.plotCards[0].title = '修改后的首场';
  const diff = computeSemanticDiff(data, right);
  assert.ok(diff.totalChanges >= 1);
});

test('Obsidian VaultMiniGit & VaultInspirations: pure-JS immutable commits, LCA merge, conflict guard, mobile-safe', async () => {
  const files = new Map<string, string | Uint8Array>();
  const dirs = new Set<string>(['']);

  const adapter: VaultAdapterLike = {
    async exists(p) {
      return files.has(p) || dirs.has(p);
    },
    async read(p) {
      const v = files.get(p);
      if (v === undefined) throw new Error(`ENOENT: ${p}`);
      return typeof v === 'string' ? v : Buffer.from(v).toString('utf8');
    },
    async write(p, data) {
      files.set(p, data);
    },
    async writeBinary(p, data) {
      files.set(p, new Uint8Array(data));
    },
    async mkdir(p) {
      dirs.add(p);
    },
    async list(p) {
      const prefix = p ? `${p}/` : '';
      const outFiles: string[] = [];
      const outFolders = new Set<string>();
      for (const k of files.keys()) {
        if (k.startsWith(prefix)) {
          const rest = k.slice(prefix.length);
          if (!rest.includes('/')) outFiles.push(k);
          else outFolders.add(prefix + rest.split('/')[0]);
        }
      }
      for (const d of dirs) {
        if (d.startsWith(prefix) && d !== p) {
          const rest = d.slice(prefix.length);
          if (!rest.includes('/')) outFolders.add(d);
        }
      }
      return { files: outFiles, folders: Array.from(outFolders) };
    },
    async remove(p) {
      files.delete(p);
    },
    async rename(oldP, newP) {
      const oldPrefix = `${oldP}/`;
      const newPrefix = `${newP}/`;
      for (const [k, v] of Array.from(files.entries())) {
        if (k === oldP) {
          files.delete(k);
          files.set(newP, v);
        } else if (k.startsWith(oldPrefix)) {
          files.delete(k);
          files.set(newPrefix + k.slice(oldPrefix.length), v);
        }
      }
      for (const d of Array.from(dirs)) {
        if (d === oldP) {
          dirs.delete(d);
          dirs.add(newP);
        } else if (d.startsWith(oldPrefix)) {
          dirs.delete(d);
          dirs.add(newPrefix + d.slice(oldPrefix.length));
        }
      }
    },
    getResourcePath(p) {
      return `app://local/${p}`;
    },
  };

  const miniGit = new VaultMiniGit(adapter, 'InkBranch');
  const bookDir = 'InkBranch/云端长篇';
  const base = createSampleNovel('云端长篇');

  const snap0 = await miniGit.createProject(bookDir, base);
  assert.equal(snap0.currentBranch, 'main');
  assert.equal(snap0.isDirty, false);
  assert.ok(files.has(`${bookDir}/OUTLINE.md`));
  assert.ok(files.has(`${bookDir}/commits/${snap0.headHash}.json`));

  await miniGit.createBranch(bookDir, 'alt/shadow');
  const shadowData = clone(base);
  shadowData.foreshadowings = [
    {
      id: 'fore-mini-1',
      title: '镜中倒影',
      summary: '纯JS引擎伏笔测试',
      status: 'open',
      color: '#B84333',
      authorNote: '',
      milestones: [],
    },
  ];
  shadowData.canvasFrames = [
    { id: 'frame-mini-1', title: '暗线分组', x: 10, y: 10, width: 280, height: 220, color: '#2B4C7E' },
  ];
  const snapShadow = await miniGit.commit(bookDir, '暗线新增伏笔和分组框', shadowData);
  assert.equal(snapShadow.currentBranch, 'alt/shadow');

  const snapMainBack = await miniGit.checkoutBranch(bookDir, 'main', false);
  assert.equal(snapMainBack.currentBranch, 'main');
  assert.equal(snapMainBack.data.foreshadowings?.length ?? 0, 0);

  const mainData = clone(base);
  mainData.plotCards.push({
    ...clone(base.plotCards[0]),
    id: 'plot-mini-main',
    title: '主线新场景',
  });
  await miniGit.commit(bookDir, '主线新增场景', mainData);

  const dirty = clone(mainData);
  dirty.meta.subtitle = '未提交改动';
  const dirtySave = await miniGit.saveWorkingData(bookDir, dirty);
  assert.equal(dirtySave.isDirty, true);
  const blocked = await miniGit.mergeBranch(bookDir, 'alt/shadow');
  assert.equal(blocked.result.ok, false);

  await miniGit.discardChanges(bookDir);
  const merged = await miniGit.mergeBranch(bookDir, 'alt/shadow');
  assert.equal(merged.result.ok, true);
  assert.equal(merged.snapshot.data.foreshadowings?.length, 1);
  assert.equal(merged.snapshot.data.canvasFrames?.length, 1);
  assert.ok(merged.snapshot.data.plotCards.some((p) => p.id === 'plot-mini-main'));
  assert.equal(merged.snapshot.commits[0].parents.length, 2);

  await miniGit.createBranch(bookDir, 'alt/conflict');
  const c1 = clone(merged.snapshot.data);
  c1.plotCards[0].title = '分支版标题';
  await miniGit.commit(bookDir, '分支改首场', c1);

  await miniGit.checkoutBranch(bookDir, 'main', false);
  const m1 = clone(merged.snapshot.data);
  m1.plotCards[0].title = '主线版标题';
  await miniGit.commit(bookDir, '主线改首场', m1);

  const conflict = await miniGit.mergeBranch(bookDir, 'alt/conflict');
  assert.equal(conflict.result.ok, false);
  assert.equal(conflict.result.needsSelectiveMerge, true);
  assert.equal(conflict.snapshot.data.plotCards[0].title, '主线版标题');

  const assetRel = await miniGit.saveAsset(bookDir, 'cover.png', 'data:image/png;base64,iVBORw0KGgo=');
  assert.ok(assetRel.startsWith('assets/'));
  assert.ok(miniGit.resolveAssetUrl(bookDir, assetRel).startsWith('app://local/InkBranch/云端长篇/assets/'));

  const books = await miniGit.listBooks();
  assert.equal(books.length, 1);
  assert.equal(books[0].name, '云端长篇');

  const vaultInsp = new VaultInspirations(adapter, 'InkBranch', 'InkBranch/materials');
  const matRef = await vaultInsp.saveMedia(
    'ref-harbor.png',
    'data:image/png;base64,iVBORw0KGgo=',
    'material'
  );
  assert.ok(matRef.startsWith('vault:InkBranch/materials/'));
  assert.ok(vaultInsp.resolveMediaUrl(matRef).startsWith('app://local/InkBranch/materials/'));
  assert.ok(miniGit.resolveAssetUrl(bookDir, matRef).startsWith('app://local/InkBranch/materials/'));

  const inspRef = await vaultInsp.saveMedia(
    'clip-note.png',
    'data:image/png;base64,iVBORw0KGgo=',
    'inspiration'
  );
  assert.ok(inspRef.startsWith('media/'));
  assert.ok(
    miniGit.resolveAssetUrl(bookDir, inspRef).startsWith('app://local/InkBranch/inspirations/media/')
  );

  const extUrl = 'https://example.com/moodboard/rainy-port.jpg';
  assert.equal(vaultInsp.resolveMediaUrl(extUrl), extUrl);
  assert.equal(miniGit.resolveAssetUrl(bookDir, extUrl), extUrl);

  const orphanRef = await vaultInsp.saveMedia(
    'unused-temp.png',
    'data:image/png;base64,iVBORw0KGgo=',
    'material'
  );
  // Put a non-image note in materials folder to ensure orphan scan never touches notes
  await adapter.write('InkBranch/materials/notes.md', '# 资料索引');

  const initialItems = [
    {
      id: 'i-obs-1',
      kind: 'inspiration' as const,
      title: '手机灵感',
      content: '地铁上想到的一句台词',
      tags: ['台词'],
      images: [inspRef],
      links: [],
      vaultNotes: [],
      bookScope: '',
      pinned: false,
      archived: false,
      adoptions: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'm-obs-2',
      kind: 'material' as const,
      title: '明代官制考据',
      content: '六部与锦衣卫职权速查',
      tags: ['考据'],
      images: [matRef, extUrl],
      links: [],
      vaultNotes: [{ id: 'vn-1', path: '资料/明代官制.md', title: '明代官制' }],
      bookScope: '云端长篇',
      pinned: true,
      archived: false,
      adoptions: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];
  await vaultInsp.save(initialItems);
  const loadedInsp = await vaultInsp.load();
  assert.equal(loadedInsp.items.length, 2);
  assert.equal(loadedInsp.materialsDir, 'InkBranch/materials');
  assert.equal(loadedInsp.items[0].title, '手机灵感');
  assert.equal(loadedInsp.items[1].kind, 'material');
  assert.equal(loadedInsp.items[1].vaultNotes?.[0]?.path, '资料/明代官制.md');

  // Adopt matRef into the novel's first scene, character, and world entry
  const snapForAdopt = await miniGit.getRepoState(bookDir);
  const adoptedNovel = clone(snapForAdopt.data);
  adoptedNovel.plotCards[0].images = [matRef, extUrl];
  adoptedNovel.characters.push({
    id: 'char-mat-1',
    name: '测试角色',
    alias: '',
    role: '',
    color: '#2B4C7E',
    avatar: matRef,
    images: [extUrl],
    archetype: '',
    age: '',
    faction: '',
    summary: '',
    motivation: '',
    flaw: '',
    arc: '',
    fateInBranch: '',
    notes: '',
    tags: [],
    position: { x: 0, y: 0 },
  });
  await miniGit.saveWorkingData(bookDir, adoptedNovel);

  const bookRefs = await miniGit.collectAllBookMediaRefs();
  assert.ok(bookRefs.includes(matRef));

  // Scan orphans: only unused-temp.png should be flagged (not notes.md, not inspRef, not matRef)
  const orphans = await vaultInsp.scanOrphanMedia(initialItems, bookRefs);
  assert.equal(orphans.length, 1);
  assert.equal(orphans[0].path, orphanRef.slice('vault:'.length));

  // Even if material item is deleted from inspirations, matRef is STILL protected because a book uses it
  const remainingAfterDelete = [initialItems[0]];
  const deletedOnRemove = await vaultInsp.cleanupUnusedRefs([matRef, orphanRef], remainingAfterDelete, bookRefs);
  assert.equal(deletedOnRemove.length, 1);
  assert.equal(deletedOnRemove[0], orphanRef.slice('vault:'.length));
  assert.equal(await adapter.exists(matRef.slice('vault:'.length)), true);
  assert.equal(await adapter.exists(orphanRef.slice('vault:'.length)), false);
  assert.equal(await adapter.exists('InkBranch/materials/notes.md'), true);

  // Rename book project & folder
  const renamed = await miniGit.renameProject(bookDir, '潮汐新篇');
  assert.equal(renamed.newPath, 'InkBranch/潮汐新篇');
  assert.equal(renamed.snapshot.projectName, '潮汐新篇');
  assert.equal(renamed.snapshot.data.meta.title, '潮汐新篇');
  assert.equal(await adapter.exists('InkBranch/潮汐新篇/meta.json'), true);
  assert.equal(await adapter.exists(`${bookDir}/meta.json`), false);
});

test('canvasTouch pinch-zoom anchoring and touch port-drag hit-testing work accurately', () => {
  const anchor = createPinchAnchor(
    { x: 100, y: 100 },
    { x: 200, y: 100 },
    { x: 50, y: 20 },
    1.0
  );
  // 初始双指中点 (150, 100)，在 pan=(50,20), zoom=1 下对应世界坐标 (100, 80)
  assert.deepEqual(anchor.worldMid, { x: 100, y: 80 });

  // 双指张开到 1.5 倍且整体右移 30px（新中点 180, 100）
  const next = computePinchTransform(anchor, { x: 105, y: 100 }, { x: 255, y: 100 }, 0.45, 1.6);
  assert.equal(next.zoom, 1.5);
  // 验证世界锚点 (100, 80) 依然精准落在当前中点 (180, 100) 下：180 - 100*1.5 = 30, 100 - 80*1.5 = -20
  assert.equal(Math.round(next.pan.x), 30);
  assert.equal(Math.round(next.pan.y), -20);

  // 验证缩放上下限夹紧
  const clampedMax = computePinchTransform(anchor, { x: 0, y: 100 }, { x: 600, y: 100 }, 0.45, 1.6);
  assert.equal(clampedMax.zoom, 1.6);
  const clampedMin = computePinchTransform(anchor, { x: 145, y: 100 }, { x: 155, y: 100 }, 0.45, 1.6);
  assert.equal(clampedMin.zoom, 0.45);

  // 触控拖线命中测试：排除起点卡片，重叠时优先命中上层卡片
  const cards = [
    { id: 'c1', pos: { x: 0, y: 0 } },
    { id: 'c2', pos: { x: 100, y: 50 } },
    { id: 'c3', pos: { x: 120, y: 60 } },
  ];
  assert.equal(
    findCardAtWorldPoint({ x: 150, y: 100 }, cards, (c) => c.pos, 264, 148, 'c1'),
    'c3'
  );
  assert.equal(
    findCardAtWorldPoint({ x: 20, y: 20 }, cards, (c) => c.pos, 264, 148, 'c1'),
    null
  );
});

test('dropParser, Story Bible export, and i18n locale resolution work accurately', () => {
  // 1. Obsidian drag-and-drop payload parsing
  const dropped = parseObsidianDropPayload(
    [
      'obsidian://open?vault=MyNovel&file=%E8%B5%84%E6%96%99%2F%E6%98%8E%E4%BB%A3%E5%AE%98%E5%88%B6',
      'obsidian://open?vault=MyNovel&file=assets%2Fharbor.png',
      '![[refs/clocktower.webp]]',
      '[[世界观/雾港法则|雾港法则]]',
      'https://cdn.example.com/art/scene01.jpg',
      'https://www.bilibili.com/video/BV1xx411c7mD',
    ].join('\n')
  );
  assert.equal(dropped.length, 6);
  assert.deepEqual(dropped[0], { kind: 'vault-note', path: '资料/明代官制.md', title: '明代官制' });
  assert.deepEqual(dropped[1], { kind: 'vault-image', path: 'assets/harbor.png', title: 'harbor' });
  assert.deepEqual(dropped[2], { kind: 'vault-image', path: 'refs/clocktower.webp', title: 'clocktower' });
  assert.deepEqual(dropped[3], { kind: 'vault-note', path: '世界观/雾港法则.md', title: '雾港法则' });
  assert.equal(dropped[4].kind, 'ext-image');
  assert.equal(dropped[5].kind, 'web-link');

  // 2. Foreshadowing recovery stats & Story Bible export (zh + en)
  const novel = createSampleNovel('长夜行');
  novel.acts.push(
    { id: 'act-2', name: '第二卷', timeframe: '', order: 1, description: '' },
    { id: 'act-3', name: '第三卷', timeframe: '', order: 2, description: '' }
  );
  novel.characters.push({
    id: 'ch-1',
    name: '林深',
    alias: '修表人',
    role: '主角',
    color: '#2B4C7E',
    archetype: '',
    age: '',
    faction: '钟楼',
    summary: '主角简述',
    motivation: '',
    flaw: '',
    arc: '',
    fateInBranch: '终局留守主钟',
    notes: '',
    tags: [],
    position: { x: 0, y: 0 },
  });
  novel.plotCards[0].characterIds = ['ch-1'];
  novel.foreshadowings = [
    {
      id: 'f-1',
      title: '停摆三秒的秘密',
      summary: '主钟为何停摆',
      status: 'open',
      color: '#B84333',
      authorNote: '第三卷回收',
      milestones: [{ id: 'm-1', sceneId: novel.plotCards[0].id, kind: 'plant', note: '初次停摆' }],
    },
    {
      id: 'f-2',
      title: '怀表暗格',
      summary: '夹层图纸',
      status: 'resolved',
      color: '#436E5A',
      authorNote: '',
      milestones: [
        { id: 'm-2', sceneId: novel.plotCards[0].id, kind: 'plant', note: '发现暗格' },
        { id: 'm-3', sceneId: novel.plotCards[0].id, kind: 'payoff', note: '解开图纸' },
      ],
    },
  ];
  const stats = computeForeshadowingStats(novel);
  assert.equal(stats.recoveryRate, 50);
  assert.equal(stats.open, 1);
  assert.equal(stats.resolved, 1);

  const zhChecklist = generatePreWritingChecklistMarkdown(novel, 'main', 'zh');
  assert.ok(zhChecklist.includes('回收率：**50%**'));
  assert.ok(zhChecklist.includes('停摆三秒的秘密'));
  assert.ok(zhChecklist.includes('林深'));

  const enBible = generateStoryBibleMarkdown(novel, 'main', 'en');
  assert.ok(enBible.includes('Story Bible & Rhythm Review'));
  assert.ok(enBible.includes('Character Appearance Rhythm'));
  assert.ok(enBible.includes('50% (1/2)'));

  // 3. i18n locale detection
  assert.equal(resolveLocale('auto', 'zh-CN'), 'zh');
  assert.equal(resolveLocale('auto', 'zh-TW'), 'zh');
  assert.equal(resolveLocale('auto', 'en-US'), 'en');
  assert.equal(resolveLocale('auto', 'ja-JP'), 'en');
  assert.equal(resolveLocale('zh', 'en-US'), 'zh');
  assert.equal(resolveLocale('en', 'zh-CN'), 'en');
});

test('novelMutations pure domain updaters handle CRUD, ordering, protection, and cascading deletes', () => {
  let d = createSampleNovel('纯函数变更测试');
  const initialActId = d.acts[0].id;
  const secondActId = d.acts[1].id;
  const initialTrackId = d.tracks[0].id;
  const secondTrackId = d.tracks[1].id;
  const firstSceneId = d.plotCards[0].id;

  // 1. Acts: add, move, delete (fallback reassignment + last-act protection)
  d = mutateAddAct(d, '第三卷');
  assert.equal(d.acts.length, 3);
  const thirdActId = d.acts[2].id;

  d = mutateMoveAct(d, thirdActId, -1);
  assert.deepEqual(
    d.acts.map((a) => a.id),
    [initialActId, thirdActId, secondActId]
  );
  assert.deepEqual(
    d.acts.map((a) => a.order),
    [0, 1, 2]
  );

  // Deleting initialActId must reassign plot-initial-1 to fallback (remaining[0] === thirdActId)
  d = mutateDeleteAct(d, initialActId);
  assert.equal(d.acts.length, 2);
  assert.equal(d.plotCards[0].actId, thirdActId);

  d = mutateDeleteAct(d, secondActId);
  assert.equal(d.acts.length, 1);
  // Last-act protection: cannot delete the final remaining act
  const afterBlockedActDelete = mutateDeleteAct(d, thirdActId);
  assert.equal(afterBlockedActDelete, d);
  assert.equal(afterBlockedActDelete.acts.length, 1);

  // 2. Tracks: add, move, delete (fallback reassignment + last-track protection)
  d = mutateAddTrack(d, '悬疑支线');
  assert.equal(d.tracks.length, 3);
  const thirdTrackId = d.tracks[2].id;

  d = mutateMoveTrack(d, thirdTrackId, -1);
  assert.deepEqual(
    d.tracks.map((t) => t.id),
    [initialTrackId, thirdTrackId, secondTrackId]
  );
  assert.deepEqual(
    d.tracks.map((t) => t.order),
    [0, 1, 2]
  );

  d = mutateDeleteTrack(d, initialTrackId);
  assert.equal(d.tracks.length, 2);
  assert.equal(d.plotCards[0].trackId, thirdTrackId);

  d = mutateDeleteTrack(d, secondTrackId);
  assert.equal(d.tracks.length, 1);
  const afterBlockedTrackDelete = mutateDeleteTrack(d, thirdTrackId);
  assert.equal(afterBlockedTrackDelete, d);
  assert.equal(afterBlockedTrackDelete.tracks.length, 1);

  // 3. PlotCards, PlotEdges, Chapters & cascading plotCard deletion
  const secondCard = createPlotCardEntity(d, { title: '雨夜伏击' });
  d = mutateAddPlotCard(d, secondCard);
  assert.equal(d.plotCards.length, 2);

  d = mutateAddPlotEdge(d, firstSceneId, secondCard.id, '触发');
  assert.equal(d.plotEdges.length, 1);
  // Self-edge and duplicate edge are ignored
  assert.equal(mutateAddPlotEdge(d, firstSceneId, firstSceneId), d);
  assert.equal(mutateAddPlotEdge(d, firstSceneId, secondCard.id, '重复'), d);

  const ch1 = createChapterEntity(d, '第一章 · 起风');
  d = mutateAddChapter(d, ch1);
  const ch2 = createChapterEntity(d, '第二章 · 入夜');
  d = mutateAddChapter(d, ch2);
  assert.equal(d.chapters?.length, 2);

  d = mutateAssignSceneToChapter(d, firstSceneId, ch1.id);
  d = mutateAssignSceneToChapter(d, secondCard.id, ch1.id);
  assert.deepEqual(d.chapters?.[0].sceneIds, [firstSceneId, secondCard.id]);

  d = mutateReorderSceneInChapter(d, ch1.id, secondCard.id, -1);
  assert.deepEqual(d.chapters?.[0].sceneIds, [secondCard.id, firstSceneId]);

  // Moving scene to another chapter removes it from the previous chapter
  d = mutateAssignSceneToChapter(d, secondCard.id, ch2.id);
  assert.deepEqual(d.chapters?.[0].sceneIds, [firstSceneId]);
  assert.deepEqual(d.chapters?.[1].sceneIds, [secondCard.id]);

  // Deleting firstSceneId cascades into plotEdges and chapters[].sceneIds
  d = mutateDeletePlotCard(d, firstSceneId);
  assert.equal(d.plotCards.length, 1);
  assert.equal(d.plotEdges.length, 0);
  assert.deepEqual(d.chapters?.[0].sceneIds, []);
  assert.deepEqual(d.chapters?.[1].sceneIds, [secondCard.id]);

  // 4. Characters, Relations & cascading character deletion
  const charA = createCharacterEntity(d, { name: '林深' });
  d = mutateAddCharacter(d, charA);
  const charB = createCharacterEntity(d, { name: '沈砚' });
  d = mutateAddCharacter(d, charB);
  assert.equal(d.characters.length, 2);

  d = {
    ...d,
    plotCards: d.plotCards.map((p) =>
      p.id === secondCard.id ? { ...p, characterIds: [charA.id] } : p
    ),
  };
  d = mutateAddRelation(d, charA.id, charB.id, '搭档');
  assert.equal(d.relations.length, 1);
  assert.equal(mutateAddRelation(d, charA.id, charA.id, '自环'), d);

  // 5. Scene state changes auto-add missing character to scene's characterIds
  d = mutateAddSceneStateChange(d, secondCard.id, charB.id, '情报', '获得旧港账本');
  const updatedScene = d.plotCards.find((p) => p.id === secondCard.id);
  assert.ok(updatedScene);
  assert.deepEqual(updatedScene.characterIds, [charA.id, charB.id]);
  assert.equal(updatedScene.stateChanges?.length, 1);
  assert.equal(updatedScene.stateChanges?.[0].detail, '获得旧港账本');

  // Second state change for same character must not duplicate characterIds
  d = mutateAddSceneStateChange(d, secondCard.id, charB.id, '状态', '轻微擦伤');
  const sceneAfterSecondChange = d.plotCards.find((p) => p.id === secondCard.id);
  assert.deepEqual(sceneAfterSecondChange?.characterIds, [charA.id, charB.id]);
  assert.equal(sceneAfterSecondChange?.stateChanges?.length, 2);

  // Deleting charA cascades into relations and plotCards[].characterIds
  d = mutateDeleteCharacter(d, charA.id);
  assert.equal(d.characters.length, 1);
  assert.equal(d.relations.length, 0);
  assert.deepEqual(
    d.plotCards.find((p) => p.id === secondCard.id)?.characterIds,
    [charB.id]
  );

  // 6. Foreshadowing: payoff milestone auto-transitions open -> resolved
  const fore = createForeshadowingEntity(d, { title: '失窃的铜钥匙' });
  assert.equal(fore.status, 'open');
  d = mutateAddForeshadowing(d, fore);
  d = mutateAddForeshadowingMilestone(d, fore.id, secondCard.id, 'plant', '雨夜发现锁孔刮痕');
  assert.equal(d.foreshadowings?.[0].status, 'open');
  assert.equal(d.foreshadowings?.[0].milestones.length, 1);

  d = mutateAddForeshadowingMilestone(d, fore.id, secondCard.id, 'payoff', '在档案室找到钥匙');
  assert.equal(d.foreshadowings?.[0].status, 'resolved');
  assert.equal(d.foreshadowings?.[0].milestones.length, 2);

  // 7. Canvas frames CRUD
  const frame = createCanvasFrameEntity(d, { title: '高潮群戏区', x: 120, y: 80 });
  d = mutateAddCanvasFrame(d, frame);
  assert.equal(d.canvasFrames?.length, 1);
  d = mutateUpdateCanvasFrame(d, frame.id, { title: '终局群戏区', width: 520 });
  assert.equal(d.canvasFrames?.[0].title, '终局群戏区');
  assert.equal(d.canvasFrames?.[0].width, 520);
  d = mutateDeleteCanvasFrame(d, frame.id);
  assert.equal(d.canvasFrames?.length, 0);
});

test('useNovelHistory pure history stack coalesces edits, enforces max cap, and round-trips undo/redo', () => {
  let state = createEmptyHistory<string>();

  // Empty stack no-ops
  assert.deepEqual(popUndoSnapshot(state, 'cur'), { nextState: state, restored: null });
  assert.deepEqual(popRedoSnapshot(state, 'cur'), { nextState: state, restored: null });

  // Coalescing within HISTORY_COALESCE_MS (650ms) vs pushing new entry after > 650ms
  assert.equal(HISTORY_COALESCE_MS, 650);
  assert.equal(HISTORY_MAX_ENTRIES, 60);

  state = pushHistorySnapshot(state, 'v0', 1000);
  assert.deepEqual(state.past, ['v0']);
  assert.equal(state.lastPushAt, 1000);

  // Within coalesce window (delta === 650, not > 650): keeps ['v0'] and refreshes timestamp
  state = pushHistorySnapshot(state, 'v1-coalesced', 1000 + HISTORY_COALESCE_MS);
  assert.deepEqual(state.past, ['v0']);
  assert.equal(state.lastPushAt, 1650);

  // Beyond coalesce window (delta === 651 > 650): pushes a new entry
  state = pushHistorySnapshot(state, 'v2', 1650 + HISTORY_COALESCE_MS + 1);
  assert.deepEqual(state.past, ['v0', 'v2']);

  // Undo & redo round-trips
  const u1 = popUndoSnapshot(state, 'v3');
  assert.equal(u1.restored, 'v2');
  assert.deepEqual(u1.nextState.past, ['v0']);
  assert.deepEqual(u1.nextState.future, ['v3']);

  const u2 = popUndoSnapshot(u1.nextState, 'v2');
  assert.equal(u2.restored, 'v0');
  assert.deepEqual(u2.nextState.past, []);
  assert.deepEqual(u2.nextState.future, ['v2', 'v3']);

  const uEmpty = popUndoSnapshot(u2.nextState, 'v0');
  assert.equal(uEmpty.restored, null);

  const r1 = popRedoSnapshot(u2.nextState, 'v0');
  assert.equal(r1.restored, 'v2');
  assert.deepEqual(r1.nextState.past, ['v0']);
  assert.deepEqual(r1.nextState.future, ['v3']);

  // New edit clears future stack
  const afterNewEdit = pushHistorySnapshot(r1.nextState, 'v2', 5000);
  assert.deepEqual(afterNewEdit.past, ['v0', 'v2']);
  assert.deepEqual(afterNewEdit.future, []);
  assert.equal(popRedoSnapshot(afterNewEdit, 'v4').restored, null);

  // Cap enforcement at HISTORY_MAX_ENTRIES (60)
  let capped = createEmptyHistory<string>();
  for (let i = 0; i < HISTORY_MAX_ENTRIES + 5; i++) {
    capped = pushHistorySnapshot(capped, `snap-${i}`, (i + 1) * (HISTORY_COALESCE_MS + 100));
  }
  assert.equal(capped.past.length, HISTORY_MAX_ENTRIES);
  assert.equal(capped.past[0], 'snap-5');
  assert.equal(capped.past[HISTORY_MAX_ENTRIES - 1], `snap-${HISTORY_MAX_ENTRIES + 4}`);

  // Adaptive history cap for large novels + custom maxEntries override
  assert.equal(computeAdaptiveHistoryLimit(120_000), 60);
  assert.equal(computeAdaptiveHistoryLimit(500_000), 35);
  assert.equal(computeAdaptiveHistoryLimit(1_200_000), 20);
  let customCapped = createEmptyHistory<string>();
  for (let i = 0; i < 25; i++) {
    customCapped = pushHistorySnapshot(
      customCapped,
      `s-${i}`,
      (i + 1) * (HISTORY_COALESCE_MS + 100),
      HISTORY_COALESCE_MS,
      20
    );
  }
  assert.equal(customCapped.past.length, 20);
  assert.equal(customCapped.past[0], 's-5');
});

test('MemoryVaultAdapter and virtualGit unified engine work end-to-end', async () => {
  const testStorageKey = 'inkbranch_test_memory_vault_adapter';
  removeVaultStorage(testStorageKey);

  try {
    const adapter = new MemoryVaultAdapter(testStorageKey);
    await adapter.mkdir('books/drafts');
    await adapter.write('books/note.md', '# 第一章');
    assert.equal(await adapter.exists('books/note.md'), true);
    assert.equal(await adapter.read('books/note.md'), '# 第一章');
    await assert.rejects(() => adapter.read('books/missing.md'), /ENOENT/);

    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    await adapter.writeBinary('books/assets/cover.png', pngBytes.buffer);
    assert.equal(await adapter.exists('books/assets/cover.png'), true);
    const dataUrl = adapter.getResourcePath('books/assets/cover.png');
    assert.ok(dataUrl.startsWith('data:image/png;base64,'));
    assert.equal(adapter.getResourcePath('books/note.md'), 'memory://books/note.md');

    const listed = await adapter.list('books');
    assert.deepEqual(listed.files, ['books/note.md']);
    assert.deepEqual(listed.folders, ['books/assets', 'books/drafts']);

    // Rename single file & entire folder
    await adapter.rename('books/note.md', 'books/chapter1.md');
    assert.equal(await adapter.exists('books/note.md'), false);
    assert.equal(await adapter.read('books/chapter1.md'), '# 第一章');

    await adapter.rename('books', 'archive');
    assert.equal(await adapter.exists('books'), false);
    assert.equal(await adapter.read('archive/chapter1.md'), '# 第一章');
    assert.equal(await adapter.exists('archive/assets/cover.png'), true);

    // Persistence round-trip via a fresh MemoryVaultAdapter instance with the same storageKey
    const hydrated = new MemoryVaultAdapter(testStorageKey);
    assert.equal(await hydrated.read('archive/chapter1.md'), '# 第一章');
    assert.equal(hydrated.getResourcePath('archive/assets/cover.png'), dataUrl);
    const hydratedList = await hydrated.list('archive');
    assert.deepEqual(hydratedList.files, ['archive/chapter1.md']);
    assert.deepEqual(hydratedList.folders, ['archive/assets', 'archive/drafts']);

    // Recursive remove
    await hydrated.remove('archive/assets');
    assert.equal(await hydrated.exists('archive/assets'), false);
    assert.equal(await hydrated.exists('archive/assets/cover.png'), false);
    await hydrated.remove('archive/chapter1.md');
    assert.equal(await hydrated.exists('archive/chapter1.md'), false);
  } finally {
    removeVaultStorage(testStorageKey);
  }

  // Unified virtualGit engine
  const demoSnap = await virtualGit.resetToDemo();
  assert.equal(demoSnap.hasHostBackend, false);
  assert.equal(demoSnap.projectPath, null);
  assert.equal(demoSnap.currentBranch, 'main');
  assert.equal(demoSnap.isDirty, false);
  assert.deepEqual(
    demoSnap.branches.map((b) => b.name).sort(),
    ['alt/dark-clockwork', 'alt/rebellion', 'main']
  );

  // Dirty check & discard
  const dirtyData = clone(demoSnap.data);
  dirtyData.meta.subtitle = '未提交草稿副标题';
  const dirtyRes = await virtualGit.saveWorkingData(dirtyData);
  assert.equal(dirtyRes.isDirty, true);
  assert.equal((await virtualGit.getState()).isDirty, true);

  const discarded = await virtualGit.discardChanges();
  assert.equal(discarded.isDirty, false);
  assert.equal(discarded.data.meta.subtitle, demoSnap.data.meta.subtitle);

  // Branch, commit, checkout, readRefData, deleteBranch
  const branched = await virtualGit.createBranch('alt/test-ending');
  assert.equal(branched.currentBranch, 'alt/test-ending');
  assert.equal(branched.branches.length, 4);

  const branchData = clone(branched.data);
  branchData.meta.subtitle = '测试支线结局';
  const committed = await virtualGit.commit('新增测试支线结局', branchData);
  assert.equal(committed.isDirty, false);
  assert.equal(committed.commits[0].message, '新增测试支线结局');

  const backMain = await virtualGit.checkoutBranch('main', false);
  assert.equal(backMain.currentBranch, 'main');
  assert.equal(backMain.data.meta.subtitle, demoSnap.data.meta.subtitle);

  const refData = await virtualGit.readRefData('alt/test-ending');
  assert.equal(refData.meta.subtitle, '测试支线结局');
  const darkRefData = await virtualGit.readRefData('alt/dark-clockwork');
  assert.ok(darkRefData.plotCards.length > 0);

  const afterDelete = await virtualGit.deleteBranch('alt/test-ending');
  assert.equal(afterDelete.branches.length, 3);
});

test('layoutDag, storyConstants, and bilingual computeSemanticDiff work accurately', () => {
  // 1. DAG layout with branching + 2-parent merge commit
  const emptyDag = layoutDag([]);
  assert.equal(emptyDag.nodes.length, 0);
  assert.equal(emptyDag.maxLane, 0);
  assert.equal(emptyDag.nodeMap.size, 0);

  const commits: GitCommit[] = [
    {
      hash: 'c-merge',
      shortHash: 'c-merge',
      parents: ['c-main-2', 'c-alt-1'],
      date: '2026-12-28T12:00:00.000Z',
      message: 'Merge alt into main',
      branches: ['main'],
      isHead: true,
    },
    {
      hash: 'c-alt-1',
      shortHash: 'c-alt-1',
      parents: ['c-root'],
      date: '2026-12-28T11:00:00.000Z',
      message: 'Alt branch commit',
      branches: ['alt/ending'],
      isHead: false,
    },
    {
      hash: 'c-main-2',
      shortHash: 'c-main-2',
      parents: ['c-root'],
      date: '2026-12-28T10:00:00.000Z',
      message: 'Main progress commit',
      branches: [],
      isHead: false,
    },
    {
      hash: 'c-root',
      shortHash: 'c-root',
      parents: [],
      date: '2026-12-28T09:00:00.000Z',
      message: 'Initial commit',
      branches: [],
      isHead: false,
    },
  ];

  const dag = layoutDag(commits);
  assert.equal(dag.nodes.length, 4);
  assert.equal(dag.nodeMap.size, 4);
  assert.ok(dag.maxLane >= 1);

  const mergeNode = dag.nodeMap.get('c-merge');
  const main2Node = dag.nodeMap.get('c-main-2');
  const alt1Node = dag.nodeMap.get('c-alt-1');
  const rootNode = dag.nodeMap.get('c-root');
  assert.ok(mergeNode && main2Node && alt1Node && rootNode);
  assert.equal(mergeNode.row, 0);
  assert.equal(alt1Node.row, 1);
  assert.equal(main2Node.row, 2);
  assert.equal(rootNode.row, 3);
  assert.notEqual(
    main2Node.lane,
    alt1Node.lane,
    'Parallel branches before merge must occupy distinct lanes'
  );
  for (const node of dag.nodes) {
    assert.equal(node.color, DAG_LANE_COLORS[node.lane % DAG_LANE_COLORS.length]);
    assert.ok((DAG_LANE_COLORS as readonly string[]).includes(node.color));
  }

  // 2. storyConstants bilingual helpers
  assert.equal(getPlotStatusLabel('draft', 'en'), 'Outline');
  assert.equal(getPlotStatusLabel('locked', 'en'), 'Written');
  assert.equal(getPlotStatusLabel('draft', 'zh'), '细纲');
  assert.equal(getPlotStatusLabel('locked', 'zh'), '已写完');
  assert.equal(getForeshadowingStatusLabel('open', 'en'), 'Open');
  assert.equal(getForeshadowingStatusLabel('resolved', 'en'), 'Resolved');
  assert.equal(getForeshadowingStatusLabel('open', 'zh'), '待回收');
  assert.equal(getForeshadowingStatusLabel('resolved', 'zh'), '已回收');
  assert.equal(getForeshadowingKindLabel('payoff', 'en'), 'Payoff');
  assert.equal(getForeshadowingKindLabel('payoff', 'zh'), '回收');

  // 3. Bilingual computeSemanticDiff ('en' vs default 'zh')
  const base = createSampleNovel('双语差异测试');
  base.chapters = [
    {
      id: 'chap-1',
      title: '第一章',
      order: 0,
      sceneIds: [],
      status: 'idea',
      notes: '',
      draft: '',
    },
  ];
  base.characters = [
    {
      id: 'char-1',
      name: '林深',
      alias: '',
      role: '主角',
      color: '#2B4C7E',
      archetype: '',
      age: '',
      faction: '下城',
      summary: '',
      motivation: '',
      flaw: '',
      arc: '',
      fateInBranch: '留守雾港',
      notes: '',
      tags: [],
      position: { x: 0, y: 0 },
    },
  ];
  base.foreshadowings = [
    {
      id: 'fore-1',
      title: '青铜怀表',
      summary: '停摆三秒的线索',
      status: 'open',
      color: '#B84333',
      authorNote: '',
      milestones: [],
    },
  ];

  const compare = clone(base);
  compare.plotCards[0].title = '改写后的开篇';
  compare.plotCards[0].status = 'locked';
  compare.chapters![0].title = '第一章 · 潮起';
  compare.chapters![0].status = 'draft';
  compare.chapters![0].sceneIds = [compare.plotCards[0].id];
  compare.chapters![0].draft = '海雾弥漫港口';
  compare.characters[0].fateInBranch = '出海远行';
  compare.foreshadowings![0].status = 'resolved';
  compare.foreshadowings![0].milestones = [
    { id: 'fm-1', sceneId: compare.plotCards[0].id, kind: 'payoff', note: '揭晓秘密' },
  ];

  const enDiff = computeSemanticDiff(base, compare, 'en');
  assert.equal(enDiff.totalChanges, 4);

  const enPlotChanges = enDiff.plotCards.modified[0].changes;
  assert.ok(enPlotChanges.some((c) => c.label === 'Scene title'));
  const enPlotStatus = enPlotChanges.find((c) => c.field === 'status');
  assert.deepEqual(enPlotStatus, {
    field: 'status',
    label: 'Status',
    before: 'Outline',
    after: 'Written',
  });

  const enChapChanges = enDiff.chapters.modified[0].changes;
  assert.ok(
    enChapChanges.some((c) => c.field === 'title' && c.label === 'Chapter title')
  );
  assert.ok(
    enChapChanges.some(
      (c) => c.field === 'status' && c.before === 'Idea' && c.after === 'Outline'
    )
  );
  assert.ok(
    enChapChanges.some(
      (c) =>
        c.field === 'sceneIds' &&
        c.label === 'Chapter scenes' &&
        c.before === '0 scenes (Empty)' &&
        c.after.includes('1 scene(s)') &&
        c.after.includes('改写后的开篇') &&
        c.after.includes('Added: 改写后的开篇')
    )
  );
  assert.ok(
    enChapChanges.some(
      (c) =>
        c.field === 'draft' &&
        c.label === 'Key lines / excerpts' &&
        c.after.includes('海雾弥漫港口') &&
        c.after.includes('6 chars')
    )
  );

  const enCharChanges = enDiff.characters.modified[0].changes;
  assert.ok(
    enCharChanges.some((c) => c.field === 'fateInBranch' && c.label === 'Branch fate / ending')
  );

  const enForeChanges = enDiff.foreshadowings.modified[0].changes;
  assert.ok(
    enForeChanges.some(
      (c) => c.field === 'status' && c.label === 'Status' && c.before === 'Open' && c.after === 'Resolved'
    )
  );
  assert.ok(
    enForeChanges.some(
      (c) => c.field === 'milestones' && c.label === 'Milestones' && c.after === '1 milestone(s)'
    )
  );

  // Default locale ('zh')
  const zhDiff = computeSemanticDiff(base, compare);
  assert.equal(zhDiff.totalChanges, 4);

  const zhPlotStatus = zhDiff.plotCards.modified[0].changes.find((c) => c.field === 'status');
  assert.deepEqual(zhPlotStatus, {
    field: 'status',
    label: '状态',
    before: '细纲',
    after: '已写完',
  });

  const zhChapChanges = zhDiff.chapters.modified[0].changes;
  assert.ok(
    zhChapChanges.some(
      (c) =>
        c.field === 'sceneIds' &&
        c.label === '包含场景编排' &&
        c.before === '0 场（空）' &&
        c.after.includes('1 场') &&
        c.after.includes('改写后的开篇') &&
        c.after.includes('新增：改写后的开篇')
    )
  );
  assert.ok(
    zhChapChanges.some(
      (c) =>
        c.field === 'draft' &&
        c.label === '关键台词 / 片段摘录' &&
        c.after.includes('海雾弥漫港口') &&
        c.after.includes('6 字')
    )
  );

  const zhForeChanges = zhDiff.foreshadowings.modified[0].changes;
  assert.ok(
    zhForeChanges.some(
      (c) => c.field === 'status' && c.label === '回收状态' && c.before === '待回收' && c.after === '已回收'
    )
  );
  assert.ok(
    zhForeChanges.some(
      (c) => c.field === 'milestones' && c.label === '节点数' && c.after === '1 个节点'
    )
  );
});

test('multi-chapter scene membership and direct drag-reorder mutations work accurately', () => {
  let d = createSampleNovel('多章复用测试');
  const s1 = d.plotCards[0].id;
  const s2 = createPlotCardEntity(d, { title: '场景二' });
  const s3 = createPlotCardEntity(d, { title: '场景三' });
  d = mutateAddPlotCard(d, s2);
  d = mutateAddPlotCard(d, s3);

  const ch1 = createChapterEntity(d, '第一章');
  d = mutateAddChapter(d, ch1);
  const ch2 = createChapterEntity(d, '第二章');
  d = mutateAddChapter(d, ch2);
  const ch3 = createChapterEntity(d, '第三章');
  d = mutateAddChapter(d, ch3);

  // Adding same scene to multiple chapters preserves previous memberships
  d = mutateAddSceneToChapter(d, s1, ch1.id);
  d = mutateAddSceneToChapter(d, s2.id, ch1.id);
  d = mutateAddSceneToChapter(d, s3.id, ch1.id);
  d = mutateAddSceneToChapter(d, s1, ch2.id);
  d = mutateAddSceneToChapter(d, s1, ch3.id);

  assert.deepEqual(d.chapters?.find((c) => c.id === ch1.id)?.sceneIds, [s1, s2.id, s3.id]);
  assert.deepEqual(d.chapters?.find((c) => c.id === ch2.id)?.sceneIds, [s1]);
  assert.deepEqual(d.chapters?.find((c) => c.id === ch3.id)?.sceneIds, [s1]);

  // Duplicate add without targetIndex is a no-op
  assert.equal(mutateAddSceneToChapter(d, s1, ch1.id), d);

  // Direct drag reorder within same chapter (downward and upward)
  d = mutateMoveSceneBetweenChapters(d, s1, ch1.id, ch1.id, 3);
  assert.deepEqual(d.chapters?.find((c) => c.id === ch1.id)?.sceneIds, [s2.id, s3.id, s1]);
  d = mutateMoveSceneBetweenChapters(d, s3.id, ch1.id, ch1.id, 0);
  assert.deepEqual(d.chapters?.find((c) => c.id === ch1.id)?.sceneIds, [s3.id, s2.id, s1]);

  // Cross-chapter move only removes from source chapter, preserving 3rd chapter
  d = mutateMoveSceneBetweenChapters(d, s1, ch1.id, ch2.id, 0);
  assert.deepEqual(d.chapters?.find((c) => c.id === ch1.id)?.sceneIds, [s3.id, s2.id]);
  assert.deepEqual(d.chapters?.find((c) => c.id === ch2.id)?.sceneIds, [s1]);
  assert.deepEqual(d.chapters?.find((c) => c.id === ch3.id)?.sceneIds, [s1]);

  // Insert at exact index in another chapter while keeping original chapter
  d = mutateAddSceneToChapter(d, s2.id, ch2.id, 0);
  assert.deepEqual(d.chapters?.find((c) => c.id === ch1.id)?.sceneIds, [s3.id, s2.id]);
  assert.deepEqual(d.chapters?.find((c) => c.id === ch2.id)?.sceneIds, [s2.id, s1]);

  // Removing from ch2 only does not remove from ch1 or ch3
  d = mutateRemoveSceneFromChapter(d, s1, ch2.id);
  assert.deepEqual(d.chapters?.find((c) => c.id === ch2.id)?.sceneIds, [s2.id]);
  assert.deepEqual(d.chapters?.find((c) => c.id === ch3.id)?.sceneIds, [s1]);

  // Direct chapter drag reorder (move ch3 to top, then ch3 to bottom)
  d = mutateReorderChapterToIndex(d, ch3.id, 0);
  assert.deepEqual(
    d.chapters?.slice().sort((a, b) => a.order - b.order).map((c) => c.id),
    [ch3.id, ch1.id, ch2.id]
  );
  d = mutateReorderChapterToIndex(d, ch3.id, 3);
  assert.deepEqual(
    d.chapters?.slice().sort((a, b) => a.order - b.order).map((c) => c.id),
    [ch1.id, ch2.id, ch3.id]
  );
});

test('scene isomer variants and inline subtle-diff engine work accurately', () => {
  let d = createSampleNovel('同分异构场景测试');
  const s1Id = d.plotCards[0].id;
  d.plotCards[0].summary = '林深推开钟塔铁门，看见怀表指针逆向跳动三秒。';
  d.plotCards[0].beats = ['推开铁门', '怀表逆跳'];

  const ch1 = createChapterEntity(d, '第一章');
  d = mutateAddChapter(d, ch1);
  const ch3 = createChapterEntity(d, '第三章');
  d = mutateAddChapter(d, ch3);
  d = mutateAddSceneToChapter(d, s1Id, ch1.id);

  // Fork an isomer variant into ch3
  const res = mutateCreateSceneVariant(d, s1Id, {
    variantLabel: '二次循环',
    targetChapterId: ch3.id,
  });
  assert.ok(res.variant);
  d = res.data;
  const v2 = res.variant;

  const updatedS1 = d.plotCards.find((c) => c.id === s1Id)!;
  assert.ok(updatedS1.variantGroupId);
  assert.equal(v2.variantGroupId, updatedS1.variantGroupId);
  assert.equal(updatedS1.variantLabel, '原版');
  assert.equal(v2.variantLabel, '二次循环');
  assert.deepEqual(d.chapters?.find((c) => c.id === ch3.id)?.sceneIds, [v2.id]);

  // Variant group map & sibling lookup
  const groupMap = buildVariantGroupMap(d.plotCards);
  assert.equal(groupMap.size, 1);
  assert.equal(getVariantGroupMembers(d.plotCards, v2).length, 2);

  // Link a 3rd existing standalone scene into the same isomer group
  const s3 = createPlotCardEntity(d, { title: '梦境失真版' });
  d = mutateAddPlotCard(d, s3);
  d = mutateLinkSceneAsVariant(d, s1Id, s3.id);
  const linkedS3 = d.plotCards.find((c) => c.id === s3.id)!;
  assert.equal(getVariantGroupMembers(d.plotCards, linkedS3).length, 3);

  // Unlink s3 leaves 2 members intact
  d = mutateUnlinkSceneVariant(d, s3.id);
  assert.equal(d.plotCards.find((c) => c.id === s3.id)?.variantGroupId, undefined);
  assert.equal(getVariantGroupMembers(d.plotCards, updatedS1).length, 2);

  // Deleting v2 leaves only 1 member, automatically clearing orphan variantGroupId
  d = mutateDeletePlotCard(d, v2.id);
  assert.equal(d.plotCards.find((c) => c.id === s1Id)?.variantGroupId, undefined);
  assert.equal(buildVariantGroupMap(d.plotCards).size, 0);

  // Inline text diff highlights only the subtle difference in Chinese prose
  const segs = computeInlineTextDiff(
    '林深推开钟塔铁门，看见怀表指针逆向跳动三秒。',
    '林深推开钟塔木门，看见怀表指针静止不动三秒。'
  );
  assert.equal(
    segs.filter((s) => s.kind !== 'added').map((s) => s.text).join(''),
    '林深推开钟塔铁门，看见怀表指针逆向跳动三秒。'
  );
  assert.equal(
    segs.filter((s) => s.kind !== 'removed').map((s) => s.text).join(''),
    '林深推开钟塔木门，看见怀表指针静止不动三秒。'
  );
  assert.ok(segs.some((s) => s.kind === 'removed' && s.text === '铁'));
  assert.ok(segs.some((s) => s.kind === 'added' && s.text === '木'));
  assert.ok(segs.some((s) => s.kind === 'equal' && s.text.includes('看见怀表指针')));
});

test('canvas computeAutoLayout prevents card overlap and refits grouping frames cleanly', () => {
  const { positions, frames } = computeAutoLayout(
    DEMO_BASE_NOVEL.acts,
    DEMO_BASE_NOVEL.tracks,
    DEMO_BASE_NOVEL.plotCards,
    DEMO_BASE_NOVEL.canvasFrames ?? []
  );

  // Every card has a valid position and no two cards overlap
  const placed = DEMO_BASE_NOVEL.plotCards.map((c) => ({
    id: c.id,
    pos: positions.get(c.id)!,
  }));
  for (let i = 0; i < placed.length; i += 1) {
    assert.ok(placed[i].pos);
    for (let j = i + 1; j < placed.length; j += 1) {
      const a = placed[i].pos;
      const b = placed[j].pos;
      const overlapX = Math.max(0, Math.min(a.x + CARD_W, b.x + CARD_W) - Math.max(a.x, b.x));
      const overlapY = Math.max(
        0,
        Math.min(a.y + CARD_LAYOUT_H, b.y + CARD_LAYOUT_H) - Math.max(a.y, b.y)
      );
      assert.equal(overlapX * overlapY, 0, `Cards ${placed[i].id} and ${placed[j].id} overlap`);
    }
  }

  // Frame 1 (enclosing plot-1 & plot-2) and Frame 2 (enclosing plot-3 & plot-4) refit cleanly around their cards
  const f1 = frames.find((f) => f.id === 'frame-1')!;
  const p1 = positions.get('plot-1')!;
  const p2 = positions.get('plot-2')!;
  assert.ok(f1.x < p1.x && f1.x + f1.width > p1.x + CARD_W);
  assert.ok(f1.y <= Math.min(p1.y, p2.y) - 48, 'Frame 1 header has clear vertical padding');
  assert.ok(
    f1.y + f1.height >= Math.max(p1.y, p2.y) + CARD_LAYOUT_H,
    'Frame 1 bottom fully encloses member cards'
  );

  const f2 = frames.find((f) => f.id === 'frame-2')!;
  const p3 = positions.get('plot-3')!;
  const p4 = positions.get('plot-4')!;
  assert.ok(f2.x < p3.x && f2.x + f2.width > p3.x + CARD_W);
  assert.ok(f2.y <= Math.min(p3.y, p4.y) - 48, 'Frame 2 header has clear vertical padding');
  assert.ok(
    f2.y + f2.height >= Math.max(p3.y, p4.y) + CARD_LAYOUT_H,
    'Frame 2 bottom fully encloses member cards'
  );
  // Frame 1 and Frame 2 do not collide horizontally
  assert.ok(f1.x + f1.width < f2.x);
});

test('VaultMiniGit per-branch auto-drafts preserve edits across checkouts without data loss', async () => {
  const adapter = new MemoryVaultAdapter();
  const miniGit = new VaultMiniGit(adapter, 'InkBranch');
  const bookDir = 'InkBranch/草稿保留测试';
  const base = createSampleNovel('草稿保留测试');

  const initSnap = await miniGit.createProject(bookDir, base);
  await miniGit.createBranch(bookDir, 'alt/twist');
  const twistCommitted = clone(base);
  twistCommitted.meta.subtitle = '反转线初始里程碑';
  const twistCommitSnap = await miniGit.commit(bookDir, '反转线定稿', twistCommitted);

  // Switch back to main and make uncommitted draft edits (including a draft-only image ref)
  await miniGit.checkoutBranch(bookDir, 'main', false);
  const mainDraft = clone(base);
  mainDraft.meta.subtitle = '主线未存里程碑的珍贵草稿';
  mainDraft.plotCards[0].images = ['vault:InkBranch/materials/draft-only.png'];
  const savedMain = await miniGit.saveWorkingData(bookDir, mainDraft);
  assert.equal(savedMain.isDirty, true);

  // Checkout alt/twist WITHOUT committing or discarding -> main draft must be auto-stashed
  const onTwist = await miniGit.checkoutBranch(bookDir, 'alt/twist', false);
  assert.equal(onTwist.currentBranch, 'alt/twist');
  assert.equal(onTwist.isDirty, false);
  assert.equal(onTwist.data.meta.subtitle, '反转线初始里程碑');
  assert.equal(onTwist.branches.find((b) => b.name === 'main')?.hasDraft, true);

  // Also edit draft on alt/twist
  const twistDraft = clone(onTwist.data);
  twistDraft.meta.subtitle = '反转线未存里程碑的草稿';
  await miniGit.saveWorkingData(bookDir, twistDraft);

  // Media collector must protect images referenced inside stashed drafts
  const mediaRefs = await miniGit.collectAllBookMediaRefs();
  assert.ok(mediaRefs.includes('vault:InkBranch/materials/draft-only.png'));

  // Switch back to main -> main draft is seamlessly restored and alt/twist keeps hasDraft=true
  const backToMain = await miniGit.checkoutBranch(bookDir, 'main', false);
  assert.equal(backToMain.currentBranch, 'main');
  assert.equal(backToMain.isDirty, true);
  assert.equal(backToMain.data.meta.subtitle, '主线未存里程碑的珍贵草稿');
  assert.equal(backToMain.branches.find((b) => b.name === 'alt/twist')?.hasDraft, true);

  // Historical milestone snapshot can still be read directly by commit hash for read-only preview/compare
  const historicalTwist = await miniGit.readRefData(bookDir, twistCommitSnap.headHash);
  assert.equal(historicalTwist.meta.subtitle, '反转线初始里程碑');
  const historicalInit = await miniGit.readRefData(bookDir, initSnap.headHash);
  assert.equal(historicalInit.meta.subtitle, base.meta.subtitle);

  // Committing on main clears main draft; deleting alt/twist clears its stashed draft cleanly
  const committedMain = await miniGit.commit(bookDir, '保存主线里程碑', backToMain.data);
  assert.equal(committedMain.isDirty, false);
  assert.equal(committedMain.branches.find((b) => b.name === 'main')?.hasDraft, false);

  const afterDelete = await miniGit.deleteBranch(bookDir, 'alt/twist');
  assert.equal(afterDelete.branches.some((b) => b.name === 'alt/twist'), false);

  // Writer-friendly branch display names preserve compatibility with legacy main / alt/* keys
  assert.equal(formatBranchDisplayName('main', 'zh'), '主线');
  assert.equal(formatBranchDisplayName('main', 'en'), 'Main');
  assert.equal(formatBranchDisplayName('alt/dark-clockwork', 'zh'), '暗黑宿命线');
  assert.equal(formatBranchDisplayName('alt/rebellion', 'zh'), '群像反叛线');
  assert.equal(formatBranchDisplayName('alt/happy-end', 'zh'), '支线 · happy-end');
  assert.equal(formatBranchDisplayName('大团圆结局', 'zh'), '大团圆结局');
  assert.equal(suggestWhatIfBranchName('钟楼对峙', 'zh'), '钟楼对峙-另一走向');
});

test('VaultMiniGit refuses to overwrite existing books and self-heals corrupt working/meta files', async () => {
  const adapter = new MemoryVaultAdapter();
  const miniGit = new VaultMiniGit(adapter, 'InkBranch');
  const bookDir = 'InkBranch/防丢稿长篇';
  const base = createSampleNovel('防丢稿长篇');
  await miniGit.createProject(bookDir, base);

  // Edit and auto-save working data so working.bak.json is created on subsequent edits
  const edited1 = clone(base);
  edited1.plotCards[0].summary = '第一版珍贵细纲';
  await miniGit.saveWorkingData(bookDir, edited1);

  const edited2 = clone(edited1);
  edited2.plotCards[0].summary = '第二版更新细纲';
  await miniGit.commit(bookDir, '保存第二版里程碑', edited2);

  const edited3 = clone(edited2);
  edited3.plotCards[0].summary = '第三版未存里程碑草稿';
  await miniGit.saveWorkingData(bookDir, edited3);

  // 1. Creating a new project at the same path / same title MUST refuse to overwrite
  await assert.rejects(
    () => miniGit.createProject(bookDir, createBlankNovel('防丢稿长篇')),
    /已存在数据/
  );
  await assert.rejects(
    () => miniGit.createProjectInParent('InkBranch', '防丢稿长篇', createBlankNovel('防丢稿长篇')),
    /已存在数据/
  );

  // Existing content remains completely untouched
  const intact = await miniGit.openOrSeedProject(bookDir);
  assert.equal(intact.data.plotCards[0].summary, '第三版未存里程碑草稿');

  // 2. Corrupt working.json auto-recovers from working.bak.json and preserves corrupt snapshot
  await adapter.write(`${bookDir}/working.json`, '{ truncated json');
  const recoveredWorking = await miniGit.openOrSeedProject(bookDir);
  assert.equal(recoveredWorking.data.plotCards[0].summary, '第二版更新细纲');
  const dirListing = await adapter.list(bookDir);
  assert.ok(
    dirListing.files.some((f) => f.includes('working.corrupt-')),
    'Corrupt working.json content should be preserved for forensic inspection'
  );

  // 3. Even if BOTH working.json and working.bak.json are missing, recovers from commits/<headHash>.json
  await adapter.remove(`${bookDir}/working.json`);
  await adapter.remove(`${bookDir}/working.bak.json`);
  const recoveredFromCommit = await miniGit.openOrSeedProject(bookDir);
  assert.equal(recoveredFromCommit.data.plotCards[0].summary, '第二版更新细纲');

  // 4. Corrupt meta.json auto-recovers from meta.bak.json
  await adapter.write(`${bookDir}/meta.json`, 'NOT_JSON');
  const recoveredMeta = await miniGit.openOrSeedProject(bookDir);
  assert.equal(recoveredMeta.commits.length, 2);
  assert.equal(recoveredMeta.data.plotCards[0].summary, '第二版更新细纲');

  // 5. Even if BOTH meta.json and meta.bak.json are lost, reconstructs from working.json without wiping content
  const edited4 = clone(recoveredMeta.data);
  edited4.plotCards[0].summary = '仅存在工作区里的最新大纲';
  await miniGit.saveWorkingData(bookDir, edited4);
  await adapter.remove(`${bookDir}/meta.json`);
  await adapter.remove(`${bookDir}/meta.bak.json`);
  const reconstructed = await miniGit.openOrSeedProject(bookDir);
  assert.equal(reconstructed.data.plotCards[0].summary, '仅存在工作区里的最新大纲');
  assert.equal(reconstructed.currentBranch, 'main');
});

test('VaultInspirations backs up before overwrite, recovers from backup, and refuses empty fallback on corrupt file', async () => {
  const adapter = new MemoryVaultAdapter();
  const insp = new VaultInspirations(adapter, 'InkBranch', 'InkBranch/materials');
  const now = new Date().toISOString();
  const seedItems = [
    {
      id: 'insp-safe-1',
      kind: 'inspiration' as const,
      title: '第一条灵感',
      content: '不能丢失的灵感内容',
      tags: ['关键'],
      images: [],
      links: [],
      vaultNotes: [],
      bookScope: '',
      pinned: false,
      archived: false,
      adoptions: [],
      createdAt: now,
      updatedAt: now,
    },
  ];
  await insp.save(seedItems);
  await insp.save([
    ...seedItems,
    { ...seedItems[0], id: 'insp-safe-2', title: '第二条灵感', content: '补充内容' },
  ]);

  // Corrupt primary file -> auto-recovers from inspirations.bak.json
  await adapter.write('InkBranch/inspirations/inspirations.json', '{ broken');
  const recovered = await insp.load();
  assert.equal(recovered.items.length, 1);
  assert.equal(recovered.items[0].title, '第一条灵感');

  // Corrupt BOTH primary and backup -> throws instead of silently returning [] (preventing overwrite wipe)
  await adapter.write('InkBranch/inspirations/inspirations.json', '{ broken');
  await adapter.write('InkBranch/inspirations/inspirations.bak.json', '{ also broken');
  await assert.rejects(() => insp.load(), /灵感库文件读取或解析失败/);
});

test('hostBridge isolates plugin owner lifecycles and flushes handlers before clearing bridges', async () => {
  const ownerOld = Symbol('old-plugin');
  const ownerNew = Symbol('new-plugin');
  const events: string[] = [];

  const mockOldApi = { hasHostBackend: true } as unknown as Parameters<typeof setHostBridges>[0]['api'];
  const mockNewApi = { hasHostBackend: true } as unknown as Parameters<typeof setHostBridges>[0]['api'];

  setHostBridges({ api: mockOldApi }, ownerOld);
  const unregister = registerBeforeUnloadFlush(async () => {
    assert.equal(getHostAPI(), mockOldApi, 'Host bridge must still be available during unload flush');
    events.push('flushed');
  });

  await flushRegisteredHostHandlers();
  assert.deepEqual(events, ['flushed']);

  // Simulate new plugin version loading before old plugin's deferred cleanup finishes
  setHostBridges({ api: mockNewApi }, ownerNew);
  clearHostBridges(ownerOld);
  assert.equal(
    getHostAPI(),
    mockNewApi,
    'Old plugin unload cleanup must not clear bridges owned by newly loaded plugin'
  );

  unregister();
  clearHostBridges(ownerNew);
  assert.equal(getHostAPI(), undefined);
});

test('fallbackGit migrates legacy v1.2.1 VirtualRepoState without wiping user content', async () => {
  const adapter = new MemoryVaultAdapter();
  const base = createSampleNovel('旧版浏览器缓存作品');
  const committed = clone(base);
  committed.plotCards[0].summary = '旧版已提交剧情';
  const working = clone(committed);
  working.plotCards[0].summary = '旧版未提交草稿';

  const legacyPayload = JSON.stringify({
    projectName: '旧版浏览器缓存作品',
    currentBranch: 'main',
    branches: { main: 'abc1234567890def' },
    commits: {
      abc1234567890def: {
        hash: 'abc1234567890def',
        parents: [],
        message: '旧版快照',
        date: new Date().toISOString(),
        data: committed,
      },
    },
    commitOrder: ['abc1234567890def'],
    workingData: working,
    evaluations: {},
  });

  const migrated = await migrateLegacyVirtualRepoToAdapter(
    adapter,
    'InkBranch/潮汐钟表匠',
    legacyPayload
  );
  assert.equal(migrated, true);

  const miniGit = new VaultMiniGit(adapter, 'InkBranch');
  const snap = await miniGit.getRepoState('InkBranch/潮汐钟表匠');
  assert.equal(snap.data.meta.title, '旧版浏览器缓存作品');
  assert.equal(snap.data.plotCards[0].summary, '旧版未提交草稿');
  assert.equal(snap.headData.plotCards[0].summary, '旧版已提交剧情');
  assert.equal(snap.isDirty, true);
});

test('validateAndNormalizeNovelData and semanticMergeNovelData preserve Chapter.hook and clean Chapter.sceneDirectives', () => {
  const base = createSampleNovel('细纲台字段测试');
  const sceneId = base.plotCards[0].id;
  base.chapters = [
    {
      id: 'chap-hook-1',
      title: '第一章 · 停摆三秒',
      order: 0,
      sceneIds: [sceneId],
      status: 'draft',
      notes: '先扬后抑，铺垫悬念',
      hook: '钟楼指针突然倒转了三格',
      sceneDirectives: {
        [sceneId]: {
          note: '从雨声与秒针声切入',
          transitionOut: '钟声未落，镜头切向旧港码头',
        },
        'scene-empty-1': {},
        'scene-empty-2': { note: '   ', transitionOut: '' },
      },
      draft: '“你听见了吗？表停了。”',
    },
  ];

  const normalized = validateAndNormalizeNovelData(base);
  const normChap = normalized.chapters?.[0];
  assert.ok(normChap);
  assert.equal(normChap.hook, '钟楼指针突然倒转了三格');
  assert.deepEqual(normChap.sceneDirectives, {
    [sceneId]: {
      note: '从雨声与秒针声切入',
      transitionOut: '钟声未落，镜头切向旧港码头',
    },
  });

  // Verify semantic 3-way merge preserves hook & sceneDirectives without field loss
  const ours = clone(normalized);
  const theirs = clone(normalized);
  theirs.chapters![0].hook = '暗线钩子：黑衣人摘下怀表';
  theirs.chapters![0].sceneDirectives = {
    [sceneId]: {
      note: '暗线切入：冷色调慢镜头',
      transitionOut: '转场至地下齿轮室',
    },
  };
  const { merged, conflicts } = semanticMergeNovelData(normalized, ours, theirs);
  assert.equal(conflicts.length, 0);
  assert.equal(merged.chapters?.[0].hook, '暗线钩子：黑衣人摘下怀表');
  assert.equal(merged.chapters?.[0].sceneDirectives?.[sceneId]?.note, '暗线切入：冷色调慢镜头');
  assert.equal(merged.chapters?.[0].sceneDirectives?.[sceneId]?.transitionOut, '转场至地下齿轮室');
});

test('mutateForkAndUpdateSceneInChapter forks parallel version atomically, preserves original for other chapters, and migrates sceneDirectives', () => {
  let d = createSampleNovel('共享场景自动派生测试');
  const sharedSceneId = d.plotCards[0].id;
  const ch1 = createChapterEntity(d, '第一章 · 初次相遇');
  const ch2 = createChapterEntity(d, '第五章 · 记忆回溯');
  d = mutateAddChapter(d, ch1);
  d = mutateAddChapter(d, ch2);
  d = mutateAddSceneToChapter(d, sharedSceneId, ch1.id);
  d = mutateAddSceneToChapter(d, sharedSceneId, ch2.id);

  // Attach chapter-specific directive to ch2 for sharedSceneId
  d = {
    ...d,
    chapters: (d.chapters ?? []).map((ch) =>
      ch.id === ch2.id
        ? {
            ...ch,
            sceneDirectives: {
              [sharedSceneId]: {
                note: '第五章回溯视角：补全被掩盖的细节',
                transitionOut: '切回现实审讯室',
              },
            },
          }
        : ch
    ),
  };

  const { data: afterFork, forked } = mutateForkAndUpdateSceneInChapter(
    d,
    ch2.id,
    0,
    sharedSceneId,
    { summary: '回溯版本：她其实早已看见桌下的怀表', beats: ['回闪', '真相浮现'] },
    ch2.title
  );

  assert.ok(forked);
  assert.notEqual(forked.id, sharedSceneId);
  assert.equal(forked.summary, '回溯版本：她其实早已看见桌下的怀表');
  assert.deepEqual(forked.beats, ['回闪', '真相浮现']);
  assert.equal(forked.variantLabel, '第五章 · 记忆回溯');
  assert.ok(forked.variantGroupId);

  // Original scene remains untouched in ch1 and shares the same variantGroupId
  const originalAfter = afterFork.plotCards.find((p) => p.id === sharedSceneId);
  assert.ok(originalAfter);
  assert.equal(originalAfter.summary, '初始剧情');
  assert.equal(originalAfter.variantGroupId, forked.variantGroupId);
  assert.equal(afterFork.chapters?.find((c) => c.id === ch1.id)?.sceneIds[0], sharedSceneId);

  // Target chapter swapped slot 0 to forked.id and migrated sceneDirectives losslessly
  const updatedCh2 = afterFork.chapters?.find((c) => c.id === ch2.id);
  assert.ok(updatedCh2);
  assert.deepEqual(updatedCh2.sceneIds, [forked.id]);
  assert.equal(updatedCh2.sceneDirectives?.[sharedSceneId], undefined);
  assert.deepEqual(updatedCh2.sceneDirectives?.[forked.id], {
    note: '第五章回溯视角：补全被掩盖的细节',
    transitionOut: '切回现实审讯室',
  });
});

test('formatChapterOutlineForWriting outputs hook, sceneDirectives (note & transitionOut), and draft excerpts', () => {
  const d = createSampleNovel('细纲单导出测试');
  const s1 = d.plotCards[0];
  const s2 = createPlotCardEntity(d, {
    title: '旧港接头',
    summary: '码头雾中递交密信',
    beats: ['暗语对答', '发现尾随'],
  });
  d.plotCards.push(s2);

  const chap = {
    id: 'chap-brief-1',
    title: '第一章 · 雾港',
    order: 0,
    sceneIds: [s1.id, s2.id],
    status: 'draft' as const,
    notes: '前半冷静克制，后半急转直下',
    hook: '信封里只有一张空白车票',
    sceneDirectives: {
      [s1.id]: {
        note: '压缩寒暄，直接抛异常',
        transitionOut: '汽笛长鸣切入旧港码头',
      },
    },
    draft: '“雾里最容易丢的，不是方向，是名字。”',
  };

  const text = formatChapterOutlineForWriting(chap, d);
  assert.ok(text.includes('本章备注：前半冷静克制，后半急转直下'));
  assert.ok(text.includes('补充备注：信封里只有一张空白车票'));
  assert.ok(text.includes('【本章备注】'));
  assert.ok(text.includes('压缩寒暄，直接抛异常'));
  assert.ok(text.includes('【场间转场】'));
  assert.ok(text.includes('汽笛长鸣切入旧港码头'));
  assert.ok(text.includes('【关键台词 / 片段摘录】'));
  assert.ok(text.includes('“雾里最容易丢的，不是方向，是名字。”'));
});

test('computeSemanticDiff detects Chapter.hook, sceneDirectives, and draft content changes', () => {
  const base = createSampleNovel('章节 Diff 测试');
  const s1Id = base.plotCards[0].id;
  base.chapters = [
    {
      id: 'chap-diff-1',
      title: '第一章',
      order: 0,
      sceneIds: [s1Id],
      status: 'draft',
      notes: '',
      hook: '原钩子：停电三秒',
      sceneDirectives: {
        [s1Id]: { note: '旧批注', transitionOut: '旧转场' },
      },
      draft: '台词甲：今晚别走',
    },
  ];

  const compare = clone(base);
  compare.chapters![0].hook = '新钩子：钟声敲了十三下';
  compare.chapters![0].sceneDirectives = {
    [s1Id]: { note: '新批注', transitionOut: '新转场' },
  };
  // Same character length as before ("台词甲：今晚别走" -> 8 chars vs "台词乙：天亮再走" -> 8 chars)
  compare.chapters![0].draft = '台词乙：天亮再走';

  const diff = computeSemanticDiff(base, compare);
  assert.equal(diff.chapters.modified.length, 1);
  const changedFields = diff.chapters.modified[0].changes.map((c) => c.field);
  assert.ok(changedFields.includes('hook'));
  assert.ok(changedFields.includes('sceneDirectives'));
  assert.ok(changedFields.includes('draft'));

  const hookChange = diff.chapters.modified[0].changes.find((c) => c.field === 'hook');
  assert.equal(hookChange?.label, '补充备注');
  const dirChange = diff.chapters.modified[0].changes.find((c) => c.field === 'sceneDirectives');
  assert.equal(dirChange?.label, '场景备注与转场');
  assert.ok(dirChange?.before.includes('备注「旧批注」'));
  assert.ok(dirChange?.after.includes('备注「新批注」'));

  const enDiff = computeSemanticDiff(base, compare, 'en');
  const enHookChange = enDiff.chapters.modified[0].changes.find((c) => c.field === 'hook');
  assert.equal(enHookChange?.label, 'Additional notes');
  const enDirChange = enDiff.chapters.modified[0].changes.find((c) => c.field === 'sceneDirectives');
  assert.equal(enDirChange?.label, 'Scene notes & transitions');
  assert.ok(enDirChange?.before.includes('Note "旧批注"'));
  assert.ok(enDirChange?.after.includes('Note "新批注"'));

  const draftChange = diff.chapters.modified[0].changes.find((c) => c.field === 'draft');
  assert.ok(draftChange);
  assert.ok(draftChange.before.includes('台词甲：今晚别走'));
  assert.ok(draftChange.after.includes('台词乙：天亮再走'));
});

test('frontmatter: splitFrontmatter / joinFrontmatter lossless round-trip and countBodyWords excludes YAML header', () => {
  // 1. LF frontmatter with blank line separator and horizontal rule `---` inside body
  const lfDoc = [
    '---',
    'title: "第一章 · 雾港"',
    'tags:',
    '  - 悬疑',
    '  - 开篇',
    '---',
    '',
    '雨落在石阶上。',
    '',
    '---',
    '',
    '钟楼响了三声。',
  ].join('\n');

  const lfSplit = splitFrontmatter(lfDoc);
  assert.equal(
    lfSplit.frontmatter,
    '---\ntitle: "第一章 · 雾港"\ntags:\n  - 悬疑\n  - 开篇\n---\n\n'
  );
  assert.equal(lfSplit.body, '雨落在石阶上。\n\n---\n\n钟楼响了三声。');
  assert.equal(joinFrontmatter(lfSplit.frontmatter, lfSplit.body), lfDoc);

  // 2. CRLF frontmatter lossless round-trip
  const crlfDoc =
    '---\r\ninkbranch_chapter: "chap-1"\r\nbook: "雾港长夜"\r\n---\r\n\r\n第一段。\r\n---\r\n第二段。';
  const crlfSplit = splitFrontmatter(crlfDoc);
  assert.equal(
    crlfSplit.frontmatter,
    '---\r\ninkbranch_chapter: "chap-1"\r\nbook: "雾港长夜"\r\n---\r\n\r\n'
  );
  assert.equal(crlfSplit.body, '第一段。\r\n---\r\n第二段。');
  assert.equal(joinFrontmatter(crlfSplit.frontmatter, crlfSplit.body), crlfDoc);

  // 3. Plain markdown without frontmatter (including leading prose + later `---` divider)
  const noFmDoc = '没有元数据头。\n\n---\n\n后续正文。';
  const noFmSplit = splitFrontmatter(noFmDoc);
  assert.equal(noFmSplit.frontmatter, '');
  assert.equal(noFmSplit.body, noFmDoc);
  assert.equal(joinFrontmatter(noFmSplit.frontmatter, noFmSplit.body), noFmDoc);

  // 4. buildInitialChapterFrontmatter + countBodyWords excludes frontmatter tokens
  const generatedFm = buildInitialChapterFrontmatter({
    chapterId: 'chap-01',
    bookTitle: '雾港"钟声"',
    branchName: 'alt/dark',
  });
  const combined = joinFrontmatter(generatedFm, '林深推开铁门。\n\n雾气涌入。');
  assert.equal(countBodyWords(combined), '林深推开铁门。雾气涌入。'.length);
  assert.equal(countBodyWords(generatedFm), 0);
});

test('manuscriptScanner: identifies character names, multi-aliases (filtering single-char aliases), and world entries sorted by hits desc', () => {
  const novel = createSampleNovel('实体雷达测试');
  novel.characters.push(
    {
      id: 'char-lin',
      name: '林深',
      alias: '修表人、阿林/深',
      role: '主角',
      color: '#2B4C7E',
      archetype: '',
      age: '',
      faction: '',
      summary: '',
      motivation: '',
      flaw: '',
      arc: '',
      fateInBranch: '',
      notes: '',
      tags: [],
      position: { x: 0, y: 0 },
    },
    {
      id: 'char-shen',
      name: '沈砚',
      alias: '老沈，砚',
      role: '搭档',
      color: '#4E7A65',
      archetype: '',
      age: '',
      faction: '',
      summary: '',
      motivation: '',
      flaw: '',
      arc: '',
      fateInBranch: '',
      notes: '',
      tags: [],
      position: { x: 0, y: 0 },
    },
    {
      id: 'char-ghost',
      name: '白无常',
      alias: '白',
      role: '反派',
      color: '#9E3A2F',
      archetype: '',
      age: '',
      faction: '',
      summary: '',
      motivation: '',
      flaw: '',
      arc: '',
      fateInBranch: '',
      notes: '',
      tags: [],
      position: { x: 0, y: 0 },
    }
  );
  novel.worldEntries.push(
    {
      id: 'world-clock',
      title: '主钟楼',
      category: '地点',
      summary: '',
      details: '',
      attributes: [],
      tags: [],
    },
    {
      id: 'world-fog',
      title: '雾港潮汐',
      category: '法则',
      summary: '',
      details: '',
      attributes: [],
      tags: [],
    },
    {
      id: 'world-short',
      title: '雾',
      category: '单字过滤',
      summary: '',
      details: '',
      attributes: [],
      tags: [],
    }
  );

  // Prose mentions:
  // - char-shen: "沈砚"(2) + "老沈"(2) = 4 hits ("砚" single-char alias must NOT double-count)
  // - char-lin: "林深"(1) + "修表人"(1) + "阿林"(1) = 3 hits ("深" in "深夜" must NOT match)
  // - char-ghost: "白" appears in "白雾" & "空白", but single-char alias "白" must be filtered -> 0 hits
  // - world-fog: "雾港潮汐"(3)
  // - world-clock: "主钟楼"(1)
  // - world-short: single-char title "雾" ignored -> 0 hits
  const prose = [
    '深夜白雾弥漫，空白的信纸放在桌上。',
    '沈砚看向老沈留下的笔记，沈砚皱眉：“老沈早说过雾港潮汐不对劲。”',
    '林深没有回答。作为修表人，阿林比谁都清楚主钟楼的齿轮何时停摆。',
    '雾港潮汐再次上涨，雾港潮汐吞没了旧码头。',
  ].join('\n');

  const result = scanManuscriptEntities(prose, novel);
  assert.deepEqual(result.characterIds, ['char-shen', 'char-lin']);
  assert.equal(result.characterHits['char-shen'], 4);
  assert.equal(result.characterHits['char-lin'], 3);
  assert.equal(result.characterHits['char-ghost'], undefined);

  assert.deepEqual(result.worldIds, ['world-fog', 'world-clock']);
  assert.equal(result.worldHits['world-fog'], 3);
  assert.equal(result.worldHits['world-clock'], 1);
  assert.equal(result.worldHits['world-short'], undefined);
});

test('browserManuscriptBridge: persistence, CAS conflict guard, forceOverwrite, copyManuscript deduplication, and statManuscripts', async () => {
  const bridge = createBrowserManuscriptBridge({ forceMemoryOnly: true });
  assert.equal(bridge.isPersistentVault, false);

  const chapterPath = bridge.resolveDefaultChapterPath({
    bookTitle: '雾港长夜',
    chapterTitle: '第一章 · 停摆',
  });
  assert.equal(chapterPath, '小说正文/雾港长夜/第一章 · 停摆.md');

  // Initial read of non-existent file does not create it
  const initialSnap = await bridge.readManuscript(chapterPath);
  assert.equal(initialSnap.exists, false);
  assert.equal(initialSnap.content, '');

  // First write persists content
  const fm = buildInitialChapterFrontmatter({ chapterId: 'ch-1', bookTitle: '雾港长夜' });
  const v1 = joinFrontmatter(fm, '雾港钟楼在子夜停摆了三秒。');
  const w1 = await bridge.writeManuscript({ path: chapterPath, content: v1 });
  assert.equal(w1.conflict, undefined);
  assert.ok(w1.mtime > 0);

  const r1 = await bridge.readManuscript(chapterPath);
  assert.equal(r1.exists, true);
  assert.equal(r1.content, v1);
  assert.equal(r1.mtime, w1.mtime);

  // External edit updates disk content & mtime
  const externalV2 = joinFrontmatter(fm, '外部编辑器修改后的版本内容。');
  const wExt = await bridge.writeManuscript({
    path: chapterPath,
    content: externalV2,
    expectedMtime: w1.mtime,
    expectedContent: v1,
  });
  assert.equal(wExt.conflict, undefined);
  assert.ok(wExt.mtime > w1.mtime);

  // Stale writer attempts to write with old expectedMtime & expectedContent -> CAS conflict, disk NOT overwritten
  const localV3 = joinFrontmatter(fm, '本地未同步的新增段落。');
  const wConflict = await bridge.writeManuscript({
    path: chapterPath,
    content: localV3,
    expectedMtime: w1.mtime,
    expectedContent: v1,
  });
  assert.ok(wConflict.conflict);
  assert.equal(wConflict.conflict.diskContent, externalV2);
  assert.equal(wConflict.conflict.diskMtime, wExt.mtime);
  const afterConflictRead = await bridge.readManuscript(chapterPath);
  assert.equal(afterConflictRead.content, externalV2);

  // forceOverwrite bypasses conflict guard explicitly
  const wForced = await bridge.writeManuscript({
    path: chapterPath,
    content: localV3,
    expectedMtime: w1.mtime,
    expectedContent: v1,
    forceOverwrite: true,
  });
  assert.equal(wForced.conflict, undefined);
  const afterForcedRead = await bridge.readManuscript(chapterPath);
  assert.equal(afterForcedRead.content, localV3);

  // copyManuscript auto-disambiguates duplicate target filenames with (2), (3)
  const forkTarget = bridge.resolveDefaultChapterPath({
    bookTitle: '雾港长夜',
    chapterTitle: '第一章 · 停摆',
    branchSuffix: 'alt/dark',
  });
  const copy1 = await bridge.copyManuscript(chapterPath, forkTarget);
  const copy2 = await bridge.copyManuscript(chapterPath, forkTarget);
  const copy3 = await bridge.copyManuscript(chapterPath, forkTarget);
  assert.equal(copy1, forkTarget);
  assert.ok(copy2.endsWith(' (2).md'));
  assert.ok(copy3.endsWith(' (3).md'));
  assert.equal((await bridge.readManuscript(copy2)).content, localV3);

  // statManuscripts returns existence and body word count (excluding frontmatter)
  const missingPath = '小说正文/雾港长夜/不存在.md';
  const stats = await bridge.statManuscripts([chapterPath, copy1, missingPath]);
  assert.equal(stats[chapterPath].exists, true);
  assert.equal(stats[chapterPath].wordCount, '本地未同步的新增段落。'.length);
  assert.equal(stats[copy1].exists, true);
  assert.equal(stats[copy1].wordCount, '本地未同步的新增段落。'.length);
  assert.equal(stats[missingPath].exists, false);
  assert.equal(stats[missingPath].wordCount, 0);
});

test('Chapter.checkedBeatKeys: schema normalization, conflict-free 3-way merge, and semantic diff exclusion', () => {
  // 1. validateAndNormalizeNovelData trims, dedupes, and drops empty checkedBeatKeys
  const raw = createSampleNovel('桥段打勾测试');
  const sceneId = raw.plotCards[0].id;
  raw.chapters = [
    {
      id: 'chap-beat-1',
      title: '第一章',
      order: 0,
      sceneIds: [sceneId],
      status: 'draft',
      notes: '',
      checkedBeatKeys: [
        ` ${sceneId}::0 `,
        '',
        '   ',
        `${sceneId}::0`,
        `${sceneId}::1`,
      ],
    },
    {
      id: 'chap-beat-empty',
      title: '第二章',
      order: 1,
      sceneIds: [],
      status: 'draft',
      notes: '',
      checkedBeatKeys: ['', '  '],
    },
  ];
  const normalized = validateAndNormalizeNovelData(raw);
  assert.deepEqual(normalized.chapters?.[0].checkedBeatKeys, [
    `${sceneId}::0`,
    `${sceneId}::1`,
  ]);
  assert.equal(normalized.chapters?.[1].checkedBeatKeys, undefined);

  // 2. semanticMergeNovelData merges checkedBeatKeys across branches with ZERO false conflicts
  const base = createSampleNovel('桥段合并测试');
  const s1 = base.plotCards[0].id;
  base.chapters = [
    {
      id: 'chap-merge-1',
      title: '第一章 · 雾港',
      order: 0,
      sceneIds: [s1],
      status: 'draft',
      notes: '基础备注',
      checkedBeatKeys: [`${s1}::0`],
    },
  ];
  const ours = clone(base);
  const theirs = clone(base);
  ours.chapters![0].checkedBeatKeys = [`${s1}::0`, `${s1}::1`];
  theirs.chapters![0].checkedBeatKeys = [`${s1}::0`, `${s1}::2`];

  const { merged, conflicts } = semanticMergeNovelData(base, ours, theirs);
  assert.equal(conflicts.length, 0);
  assert.deepEqual(merged.chapters?.[0].checkedBeatKeys, [
    `${s1}::0`,
    `${s1}::1`,
    `${s1}::2`,
  ]);

  // Also verify unchecking a base beat on one side while adding a new beat on the other side
  const oursUncheck = clone(base);
  const theirsAdd = clone(base);
  oursUncheck.chapters![0].checkedBeatKeys = [];
  theirsAdd.chapters![0].checkedBeatKeys = [`${s1}::0`, `${s1}::3`];
  const mergedUncheck = semanticMergeNovelData(base, oursUncheck, theirsAdd);
  assert.equal(mergedUncheck.conflicts.length, 0);
  assert.deepEqual(mergedUncheck.merged.chapters?.[0].checkedBeatKeys, [`${s1}::3`]);

  // 3. computeSemanticDiff ignores checkedBeatKeys changes
  const diff = computeSemanticDiff(ours, theirs);
  assert.equal(diff.chapters.modified.length, 0);
  assert.equal(diff.totalChanges, 0);
});

test('manuscript word count aligns with webnovel standard, strips Markdown/Obsidian syntax, and handles Unicode code points', () => {
  // 1. CJK + punctuation basics
  assert.equal(countManuscriptWords('“林深”'), 4);
  assert.equal(countManuscriptWords('“林深”', 'no-punctuation'), 2);
  assert.equal(countManuscriptWords('……'), 2);
  assert.equal(countManuscriptWords('——'), 2);
  assert.equal(countManuscriptWords('……', 'no-punctuation'), 0);
  assert.equal(countManuscriptWords('——', 'no-punctuation'), 0);

  // 2. Number groups (including decimals, thousands, fullwidth digits) & English words
  assert.equal(countManuscriptWords('2026'), 1);
  assert.equal(countManuscriptWords('3.14'), 1);
  assert.equal(countManuscriptWords('1,000'), 1);
  assert.equal(countManuscriptWords('２０２６'), 1);
  assert.equal(countManuscriptWords('Hello'), 1);
  assert.equal(countManuscriptWords("don't"), 1);
  assert.equal(countManuscriptWords('S-rank'), 1);

  const mixed = analyzeManuscriptWords("林深说：“Hello, don't wait until 2026!”");
  // CJK: 林深说 (3)
  // English: Hello, don't, wait, until (4)
  // Numbers: 2026 (1)
  // Punctuation: ： “ , ! ” (5)
  assert.equal(mixed.cjk, 3);
  assert.equal(mixed.englishWords, 4);
  assert.equal(mixed.numberGroups, 1);
  assert.equal(mixed.punctuation, 5);
  assert.equal(mixed.withoutPunctuation, 8);
  assert.equal(mixed.total, 13);
  assert.equal(countManuscriptWords("林深说：“Hello, don't wait until 2026!”"), 13);
  assert.equal(
    countManuscriptWords("林深说：“Hello, don't wait until 2026!”", 'no-punctuation'),
    8
  );

  // 3. Fullwidth spaces & zero-width control chars count as 0
  assert.equal(countManuscriptWords('\u3000\u3000'), 0);
  assert.equal(countManuscriptWords('\u200B\uFEFF'), 0);
  assert.equal(countManuscriptWords('\u200B\u200C\u200D\u2060\uFEFF\u00AD'), 0);
  assert.equal(countManuscriptWords('\u3000\u3000林\u200B深\uFEFF'), 2);

  // 4. Non-BMP CJK Extension B rare ideograph counts as 1 (not 2 UTF-16 code units)
  const extB = '𠀀';
  assert.equal(extB.length, 2);
  const extBStats = analyzeManuscriptWords(extB);
  assert.equal(extBStats.cjk, 1);
  assert.equal(extBStats.total, 1);
  assert.equal(extBStats.withoutPunctuation, 1);
  assert.equal(extBStats.nonWhitespaceChars, 1);

  // 5. Markdown & Obsidian syntax stripping (preserving Chinese em-dash ——)
  const mdSample = [
    '## 第一章',
    '',
    '<!-- HTML 注释应被剔除 -->',
    '%% Obsidian 私有批注 %%',
    '![[map.png]]',
    '![封面](https://example.com/cover.png)',
    '> **林深**在*雨夜*里看见[[角色/林深|阿深]]和[[雾港]]，点击[链接](https://example.com)。',
    '- [x] `代码`、~~删除~~、==高亮==、__强调__',
    '```ts',
    'const x = 1;',
    '```',
    '---',
    '***',
    '___',
    '——破折号保留。',
  ].join('\n');

  const stripped = stripMarkdownForWordCount(mdSample);
  assert.ok(!stripped.includes('##'));
  assert.ok(!stripped.includes('HTML 注释'));
  assert.ok(!stripped.includes('私有批注'));
  assert.ok(!stripped.includes('map.png'));
  assert.ok(!stripped.includes('cover.png'));
  assert.ok(!stripped.includes('https://example.com'));
  assert.ok(!stripped.includes('---'));
  assert.ok(!stripped.includes('***'));
  assert.ok(!stripped.includes('___'));
  assert.ok(!stripped.includes('```'));
  assert.ok(stripped.includes('阿深'));
  assert.ok(!stripped.includes('角色/林深'));
  assert.ok(stripped.includes('雾港'));
  assert.ok(stripped.includes('链接'));
  assert.ok(stripped.includes('——破折号保留。'));

  assert.equal(countManuscriptWords('## 第一章'), 3);
  assert.equal(countManuscriptWords('**加粗**与*斜体*'), 5);
  assert.equal(countManuscriptWords('---'), 0);
  assert.equal(countManuscriptWords('[[角色/林深|阿深]]'), 2);
  assert.equal(countManuscriptWords('![[map.png]]'), 0);
  assert.equal(countManuscriptWords('[链接](https://example.com/path)'), 2);
  assert.equal(countManuscriptWords('正文%%私有批注%%结尾'), 4);

  // 6. analyzeBodyWords strips YAML frontmatter before analyzing
  const fm = buildInitialChapterFrontmatter({
    chapterId: 'chap-wc',
    bookTitle: '雾港长夜',
  });
  const withFm = joinFrontmatter(fm, '## 序幕\n\n“林深”望向2026年的雾港——');
  const bodyStats = analyzeBodyWords(withFm);
  // 序幕(2) + “(1) + 林深(2) + ”(1) + 望向(2) + 2026(1) + 年的雾港(4) + ——(2)
  assert.equal(bodyStats.cjk, 10);
  assert.equal(bodyStats.numberGroups, 1);
  assert.equal(bodyStats.englishWords, 0);
  assert.equal(bodyStats.punctuation, 4);
  assert.equal(bodyStats.withoutPunctuation, 11);
  assert.equal(bodyStats.total, 15);
  assert.equal(countBodyWords(withFm), 15);
});

test('computeParagraphAwareTextDiff: multi-paragraph pairing, inline highlights, and 5,000+ char long-chapter accuracy & speed', () => {
  // 1. Identical text short-circuit
  const identical = computeParagraphAwareTextDiff('第一段\n\n第二段', '第一段\n\n第二段');
  assert.equal(identical.identical, true);
  assert.equal(identical.changedBlocks, 0);
  assert.equal(identical.equalBlocks, 3);
  assert.equal(identical.addedChars, 0);
  assert.equal(identical.removedChars, 0);

  // 2. Mixed multi-paragraph edits: equal + modified (with inline diff) + removed + added
  const left = [
    '雨夜的钟楼一片寂静，只有齿轮咬合的轻响。',
    '林深站在露台边缘，看着雾港熄灭了最后三盏航标灯。',
    '这段旧描写将被完整删去。',
    '沈砚低声说道：“Clock Tower No.3 is failing.”',
    '远处传来一声沉闷的汽笛，宣告午夜降临。',
  ].join('\n');

  const right = [
    '雨夜的钟楼一片寂静，只有齿轮咬合的轻响。',
    '林深靠在露台栏杆旁，看着雾港熄灭了最后五盏航标灯。',
    '这是新插入的一整段环境铺垫，海风裹挟着咸涩的潮气。',
    '沈砚冷声说道：“Clock Tower No.4 is collapsing.”',
    '远处传来一声沉闷的汽笛，宣告午夜降临。',
  ].join('\n');

  const diff = computeParagraphAwareTextDiff(left, right);
  assert.equal(diff.identical, false);
  assert.equal(diff.equalBlocks, 2);

  const modifiedBlocks = diff.blocks.filter((b) => b.kind === 'modified');
  const addedBlocks = diff.blocks.filter((b) => b.kind === 'added');
  const removedBlocks = diff.blocks.filter((b) => b.kind === 'removed');
  assert.equal(modifiedBlocks.length, 2);
  assert.equal(addedBlocks.length, 1);
  assert.equal(removedBlocks.length, 1);

  // Inline segments must faithfully reconstruct both left and right paragraphs
  for (const mod of modifiedBlocks) {
    assert.ok(mod.inlineSegments && mod.inlineSegments.length > 0);
    const rebuiltLeft = mod.inlineSegments
      .filter((s) => s.kind !== 'added')
      .map((s) => s.text)
      .join('');
    const rebuiltRight = mod.inlineSegments
      .filter((s) => s.kind !== 'removed')
      .map((s) => s.text)
      .join('');
    assert.equal(rebuiltLeft, mod.leftText);
    assert.equal(rebuiltRight, mod.rightText);
    assert.ok(mod.inlineSegments.some((s) => s.kind === 'equal'));
    assert.ok(mod.inlineSegments.some((s) => s.kind === 'removed'));
    assert.ok(mod.inlineSegments.some((s) => s.kind === 'added'));
  }

  assert.ok(diff.addedChars > 0);
  assert.ok(diff.removedChars > 0);

  // 3. 5,000+ char long chapter performance & non-degradation check
  const paraCount = 110;
  const longLeftParas: string[] = [];
  for (let i = 0; i < paraCount; i += 1) {
    longLeftParas.push(
      `第${String(i + 1).padStart(3, '0')}段：雾港的潮声拍打着黑曜石防波堤，林深把怀表贴近耳畔，细听那枚发条在潮湿空气里发出的微弱震颤，心中盘算着天亮前的退路。`
    );
  }
  const longLeft = longLeftParas.join('\n');
  assert.ok(longLeft.length >= 6000, `Expected >= 6000 chars, got ${longLeft.length}`);

  const longRightParas = [...longLeftParas];
  // 3 scattered paragraph edits
  longRightParas[10] = longRightParas[10].replace('黑曜石防波堤', '花岗岩码头');
  longRightParas[55] = longRightParas[55].replace('微弱震颤', '急促咔哒声');
  longRightParas[95] = longRightParas[95].replace('天亮前的退路', '午夜之后的反击');
  // 1 deletion
  longRightParas.splice(70, 1);
  // 2 insertions
  longRightParas.splice(25, 0, '【新增插段甲】远方灯塔骤然亮起一道猩红光束，刺破浓雾。');
  longRightParas.splice(82, 0, '【新增插段乙】甲板上传来铁链拖曳的声响，有人正在靠岸。');

  const longRight = longRightParas.join('\n');

  const t0 = performance.now();
  const longDiff = computeParagraphAwareTextDiff(longLeft, longRight);
  const elapsedMs = performance.now() - t0;

  assert.ok(elapsedMs < 500, `Long chapter diff took too long: ${elapsedMs.toFixed(1)}ms`);
  assert.equal(longDiff.identical, false);
  assert.equal(longDiff.equalBlocks, paraCount - 4); // 3 modified + 1 removed
  assert.equal(longDiff.changedBlocks, 6); // 3 modified + 1 removed + 2 added
  assert.equal(longDiff.blocks.filter((b) => b.kind === 'modified').length, 3);
  assert.equal(longDiff.blocks.filter((b) => b.kind === 'removed').length, 1);
  assert.equal(longDiff.blocks.filter((b) => b.kind === 'added').length, 2);

  // Full lossless round-trip verification
  const reconstructedLeft = longDiff.blocks
    .filter((b) => b.kind !== 'added')
    .map((b) => b.leftText)
    .join('\n');
  const reconstructedRight = longDiff.blocks
    .filter((b) => b.kind !== 'removed')
    .map((b) => b.rightText)
    .join('\n');
  assert.equal(reconstructedLeft, longLeft);
  assert.equal(reconstructedRight, longRight);
});

test('threeWayMergeParagraphs & assembleMergedParagraphs: auto-merge, both_same, conflict detection, and selective assembly', () => {
  // 1. Non-overlapping auto-merge + identical edits coalesced as both_same
  const base = [
    '第一段：钟楼指针指向十一点。',
    '过渡段：楼梯间回荡着脚步声。',
    '第二段：大厅里空无一人。',
    '第三段：案卷摊开在长桌上。',
    '第四段：窗外下着细雨。',
    '第五段：将被对方删除的尾注。',
  ].join('\n');

  const ours = [
    '第一段：钟楼指针停在了十一点半。',
    '过渡段：楼梯间回荡着脚步声。',
    '第二段：大厅里烛火摇曳。', // same edit as theirs
    '第三段：案卷摊开在长桌上。',
    '第三段附：林深翻出了夹在里面的旧船票。',
    '第四段：窗外下着细雨。',
    '第五段：将被对方删除的尾注。',
  ].join('\n');

  const theirs = [
    '第一段：钟楼指针指向十一点。',
    '过渡段：楼梯间回荡着脚步声。',
    '第二段：大厅里烛火摇曳。', // same edit as ours
    '第三段：案卷摊开在长桌上。',
    '第四段：窗外暴雨倾盆。',
  ].join('\n');

  const autoRes = threeWayMergeParagraphs(base, ours, theirs);
  assert.equal(autoRes.hasConflicts, false);
  assert.equal(autoRes.conflictCount, 0);
  assert.ok(autoRes.hunks.some((h) => h.kind === 'ours'));
  assert.ok(autoRes.hunks.some((h) => h.kind === 'theirs'));
  assert.ok(autoRes.hunks.some((h) => h.kind === 'both_same'));
  assert.equal(
    autoRes.merged,
    [
      '第一段：钟楼指针停在了十一点半。',
      '过渡段：楼梯间回荡着脚步声。',
      '第二段：大厅里烛火摇曳。',
      '第三段：案卷摊开在长桌上。',
      '第三段附：林深翻出了夹在里面的旧船票。',
      '第四段：窗外暴雨倾盆。',
    ].join('\n')
  );

  // 2. Conflicting edits + per-hunk picking: ours / theirs / both / custom
  const cBase = [
    '序段：不变的开场。',
    '冲突一原稿：林深保持沉默。',
    '中段甲：不变的过渡。',
    '冲突二原稿：沈砚收起匕首。',
    '中段乙：不变的停顿。',
    '冲突三原稿：雾气笼罩码头。',
    '中段丙：不变的伏笔。',
    '冲突四原稿：钟声敲响三下。',
    '尾段：不变的结尾。',
  ].join('\n');

  const cOurs = [
    '序段：不变的开场。',
    '冲突一主稿：林深冷笑一声，揭穿谎言。',
    '中段甲：不变的过渡。',
    '冲突二主稿：沈砚将匕首拍在桌上。',
    '中段乙：不变的停顿。',
    '冲突三主稿：浓雾彻底吞没了三号码头。',
    '中段丙：不变的伏笔。',
    '冲突四主稿：钟声沉重地敲响五下。',
    '尾段：不变的结尾。',
  ].join('\n');

  const cTheirs = [
    '序段：不变的开场。',
    '冲突一支线：林深转身离去，不发一言。',
    '中段甲：不变的过渡。',
    '冲突二支线：沈砚把匕首藏进袖口。',
    '中段乙：不变的停顿。',
    '冲突三支线：海风吹散了码头上的薄雾。',
    '中段丙：不变的伏笔。',
    '冲突四支线：主钟彻底停摆，鸦雀无声。',
    '尾段：不变的结尾。',
  ].join('\n');

  const conflictRes = threeWayMergeParagraphs(cBase, cOurs, cTheirs);
  assert.equal(conflictRes.hasConflicts, true);
  assert.equal(conflictRes.conflictCount, 4);

  const conflictHunks = conflictRes.hunks.filter((h) => h.kind === 'conflict');
  assert.equal(conflictHunks.length, 4);
  // Default fallback for conflict hunk is ours
  assert.equal(conflictHunks[0].resolvedText, '冲突一主稿：林深冷笑一声，揭穿谎言。');

  const assembled = assembleMergedParagraphs(conflictRes.hunks, {
    [conflictHunks[0].id]: 'ours',
    [conflictHunks[1].id]: 'theirs',
    [conflictHunks[2].id]: 'both',
    [conflictHunks[3].id]: { custom: '冲突四融合稿：钟声敲响两下后骤然停摆。' },
  });

  assert.equal(
    assembled,
    [
      '序段：不变的开场。',
      '冲突一主稿：林深冷笑一声，揭穿谎言。',
      '中段甲：不变的过渡。',
      '冲突二支线：沈砚把匕首藏进袖口。',
      '中段乙：不变的停顿。',
      '冲突三主稿：浓雾彻底吞没了三号码头。',
      '冲突三支线：海风吹散了码头上的薄雾。',
      '中段丙：不变的伏笔。',
      '冲突四融合稿：钟声敲响两下后骤然停摆。',
      '尾段：不变的结尾。',
    ].join('\n')
  );
});

test('ManuscriptMiniGit full lifecycle: lazy init, dedup commits, branching, per-branch drafts, auto-backup restore, LCA merge, self-heal, and zero .md files', async () => {
  const createMemoryVaultAdapter = () => new MemoryVaultAdapter();
  const adapter = createMemoryVaultAdapter();
  const git = new ManuscriptMiniGit(adapter);
  const gitRoot = 'InkBranch/雾港长夜/manuscript-git';
  const repoDir = `${gitRoot}/chap-01`;

  const collectAllFiles = async (dir: string): Promise<string[]> => {
    if (!(await adapter.exists(dir))) return [];
    const { files, folders } = await adapter.list(dir);
    const out = [...files];
    for (const sub of folders) {
      out.push(...(await collectAllFiles(sub)));
    }
    return out;
  };

  // 1. Uninitialized chapter produces ZERO disk writes
  const uninit = await git.getRepoSnapshot(repoDir, '尚未入库的初稿');
  assert.equal(uninit.initialized, false);
  assert.equal(uninit.commits.length, 0);
  assert.equal(uninit.branches.length, 0);
  assert.equal(uninit.workingContent, '尚未入库的初稿');
  assert.equal(await adapter.exists(repoDir), false);
  assert.equal(await adapter.exists(gitRoot), false);

  // 2. First commit initializes main; identical commit returns skipped=true
  const v1 = [
    '第一段：潮水漫过石阶。',
    '第二段：林深推开钟楼铁门。',
    '第三段：远处钟声回荡。',
  ].join('\n');
  const c1 = await git.commit(repoDir, '初稿定型', v1);
  assert.equal(c1.skipped, false);
  assert.equal(c1.snapshot.initialized, true);
  assert.equal(c1.snapshot.currentBranch, 'main');
  assert.equal(c1.snapshot.isDirty, false);
  assert.equal(c1.snapshot.commits.length, 1);

  const dup = await git.commit(repoDir, '重复无改动提交', v1);
  assert.equal(dup.skipped, true);
  assert.equal(dup.commitHash, c1.commitHash);
  assert.equal(dup.snapshot.commits.length, 1);

  const v2 = [
    '第一段：潮水漫过青石台阶。',
    '第二段：林深推开钟楼铁门。',
    '第三段：远处钟声回荡。',
  ].join('\n');
  const c2 = await git.commit(repoDir, '润色首段', v2);
  assert.equal(c2.skipped, false);
  assert.equal(c2.snapshot.commits.length, 2);
  assert.deepEqual(c2.snapshot.commits[0].parents, [c1.commitHash]);

  // 3. createBranch from current (with auto-commit) & from historical commit c1
  const v2Dirty = `${v2}\n第四段：门后传来低语。`;
  const darkBranchSnap = await git.createBranch(repoDir, 'alt/dark', undefined, v2Dirty, {
    commitCurrentFirstMessage: '开暗线前存档',
  });
  assert.equal(darkBranchSnap.currentBranch, 'alt/dark');
  assert.equal(darkBranchSnap.isDirty, false);
  assert.equal(darkBranchSnap.commits.length, 3);
  const c3Hash = darkBranchSnap.headHash;

  // Uncommitted edit on alt/dark, then fork from historical commit c1
  const darkDraft = `${v2Dirty}\n第五段：暗线未提交草稿。`;
  const fromHistorySnap = await git.createBranch(repoDir, 'alt/from-v1', c1.commitHash, darkDraft);
  assert.equal(fromHistorySnap.currentBranch, 'alt/from-v1');
  assert.equal(fromHistorySnap.headHash, c1.commitHash);
  assert.equal(fromHistorySnap.workingContent, v1);
  assert.equal(fromHistorySnap.isDirty, false);
  assert.equal(
    fromHistorySnap.branches.find((b) => b.name === 'alt/dark')?.hasDraft,
    true
  );

  // 4. Per-branch auto-draft checkoutBranch round-trip without losing a single character
  const fromV1Draft = `${v1}\n新增：历史分支未提交试写。`;
  const backToDark = await git.checkoutBranch(repoDir, 'alt/dark', fromV1Draft);
  assert.equal(backToDark.currentBranch, 'alt/dark');
  assert.equal(backToDark.workingContent, darkDraft);
  assert.equal(backToDark.isDirty, true);
  assert.equal(
    backToDark.branches.find((b) => b.name === 'alt/from-v1')?.hasDraft,
    true
  );

  const backToFromV1 = await git.checkoutBranch(repoDir, 'alt/from-v1', darkDraft);
  assert.equal(backToFromV1.currentBranch, 'alt/from-v1');
  assert.equal(backToFromV1.workingContent, fromV1Draft);
  assert.equal(backToFromV1.isDirty, true);

  // 5. renameBranch migrates draft; deleteBranch protects main and current branch
  await git.checkoutBranch(repoDir, 'main', fromV1Draft);
  const afterRename = await git.renameBranch(repoDir, 'alt/from-v1', 'alt/v1-renamed', v2Dirty);
  assert.ok(afterRename.branches.some((b) => b.name === 'alt/v1-renamed' && b.hasDraft));
  assert.ok(!afterRename.branches.some((b) => b.name === 'alt/from-v1'));

  // Checkout renamed branch to verify stashed draft survived rename
  const checkedRenamed = await git.checkoutBranch(repoDir, 'alt/v1-renamed', v2Dirty);
  assert.equal(checkedRenamed.workingContent, fromV1Draft);

  await assert.rejects(() => git.renameBranch(repoDir, 'main', 'master'));
  await assert.rejects(() => git.deleteBranch(repoDir, 'main'));
  await assert.rejects(() => git.deleteBranch(repoDir, 'alt/v1-renamed')); // current branch

  await git.checkoutBranch(repoDir, 'main', fromV1Draft);
  const afterDelete = await git.deleteBranch(repoDir, 'alt/v1-renamed', v2Dirty);
  assert.ok(!afterDelete.branches.some((b) => b.name === 'alt/v1-renamed'));

  // 6. restoreCommitToWorking auto-backs up uncommitted edits before restoring
  const unsavedMain = `${v2Dirty}\n临恢复前的未提交灵感。`;
  const restoreRes = await git.restoreCommitToWorking(repoDir, c1.commitHash, unsavedMain);
  assert.equal(restoreRes.autoBackedUp, true);
  assert.ok(restoreRes.backupCommitHash);
  assert.equal(restoreRes.snapshot.workingContent, v1);
  assert.equal(restoreRes.snapshot.isDirty, true);
  assert.equal(await git.readRefContent(repoDir, restoreRes.backupCommitHash!), unsavedMain);

  // Clean restore does not create redundant backup commit
  const cleanRestore = await git.restoreCommitToWorking(repoDir, c2.commitHash, unsavedMain);
  assert.equal(cleanRestore.autoBackedUp, false);
  assert.equal(cleanRestore.snapshot.workingContent, v2);

  // 7. LCA prepareMerge + completeMerge dual-parent commit
  // Create diverging commits on main and alt/merge-test from common ancestor c3Hash
  await git.checkoutBranch(repoDir, 'alt/dark', unsavedMain);
  const darkCommitted = [
    '第一段：潮水漫过青石台阶。',
    '第二段：林深推开钟楼铁门，火把骤亮。', // conflicts with main
    '第三段：远处钟声回荡。',
    '第四段：门后传来低语。',
    '第五段：暗线独有的尾声。', // non-overlapping addition
  ].join('\n');
  const darkCommit = await git.commit(repoDir, '暗线改写中段与尾声', darkCommitted);

  await git.checkoutBranch(repoDir, 'main', darkCommitted);
  const mainForMerge = [
    '第一段：潮水漫过青石台阶。',
    '第二段：林深悄然潜入钟楼侧门。', // conflicts with alt/dark
    '第三段：远处钟声回荡。',
    '第四段：门后传来低语。',
  ].join('\n');
  const mainCommit = await git.commit(repoDir, '主稿改写潜入方式', mainForMerge);

  const mergePrep = await git.prepareMerge(repoDir, 'alt/dark', mainForMerge);
  assert.equal(mergePrep.baseHash, c3Hash);
  assert.equal(mergePrep.sourceHash, darkCommit.commitHash);
  assert.equal(mergePrep.headHash, mainCommit.commitHash);
  assert.equal(mergePrep.mergeResult.hasConflicts, true);
  assert.equal(mergePrep.mergeResult.conflictCount, 1);

  const conflictHunk = mergePrep.mergeResult.hunks.find((h) => h.kind === 'conflict')!;
  const resolvedBody = assembleMergedParagraphs(mergePrep.mergeResult.hunks, {
    [conflictHunk.id]: { custom: '第二段：林深推开侧门，手提风灯照亮石廊。' },
  });
  assert.ok(resolvedBody.includes('第五段：暗线独有的尾声。'));

  const mergedSnap = await git.completeMerge(
    repoDir,
    'alt/dark',
    resolvedBody,
    undefined,
    '合并暗线到主稿'
  );
  assert.equal(mergedSnap.isDirty, false);
  assert.equal(mergedSnap.workingContent, resolvedBody);
  assert.deepEqual(mergedSnap.commits[0].parents, [mainCommit.commitHash, darkCommit.commitHash]);
  const dag = layoutDag(mergedSnap.commits);
  assert.equal(dag.nodes.length, mergedSnap.commits.length);

  // 8. meta.json corruption self-heals from meta.bak.json
  await adapter.write(`${repoDir}/meta.json`, '{corrupted-json');
  const healed = await git.getRepoSnapshot(repoDir, resolvedBody);
  assert.equal(healed.initialized, true);
  assert.equal(healed.currentBranch, 'main');
  assert.equal(healed.headHash, mergedSnap.headHash);
  assert.equal(healed.commits.length, mergedSnap.commits.length);
  const allFilesAfterHeal = await collectAllFiles(gitRoot);
  assert.ok(allFilesAfterHeal.some((f) => f.includes('meta.corrupt-')));

  // 9. Strict guarantee: NEVER creates any .md file under manuscript-git
  assert.ok(allFilesAfterHeal.length > 0);
  const mdFiles = allFilesAfterHeal.filter((f) => f.toLowerCase().endsWith('.md'));
  assert.deepEqual(mdFiles, [], `manuscript-git must never create .md files, found: ${mdFiles.join(', ')}`);
});

test('Chapter.manuscriptGitId: schema normalization, 3-way semantic merge preservation, and branch diff tracking', () => {
  const base = createSampleNovel('独立稿小Git挂载测试');
  base.chapters = [
    {
      id: 'chap-1',
      title: '第一章 · 雾港',
      order: 0,
      sceneIds: ['plot-initial-1'],
      status: 'draft',
      notes: '',
      linkedNotePath: 'InkBranch/drafts/雾港.md',
    },
    {
      id: 'chap-2',
      title: '第二章 · 暗潮',
      order: 1,
      sceneIds: [],
      status: 'idea',
      notes: '',
      manuscriptGitId: '   ',
    },
    {
      id: 'chap-3',
      title: '第三章 · 钟声',
      order: 2,
      sceneIds: [],
      status: 'idea',
      notes: '',
      manuscriptGitId: '  chap-3-mgit-custom01  ',
    },
  ];

  // 1. validateAndNormalizeNovelData trims valid manuscriptGitId and strips blank/non-string values
  const rawForNormalize = clone(base);
  (rawForNormalize.chapters![0] as unknown as Record<string, unknown>).manuscriptGitId = 12345;
  const normalized = validateAndNormalizeNovelData(rawForNormalize);
  assert.equal(normalized.chapters?.[0].manuscriptGitId, undefined);
  assert.equal('manuscriptGitId' in (normalized.chapters?.[0] ?? {}), false);
  assert.equal(normalized.chapters?.[1].manuscriptGitId, undefined);
  assert.equal('manuscriptGitId' in (normalized.chapters?.[1] ?? {}), false);
  assert.equal(normalized.chapters?.[2].manuscriptGitId, 'chap-3-mgit-custom01');

  // 2. semanticMergeNovelData cleanly propagates forked manuscriptGitId + linkedNotePath when only one side forks
  const oursNoFork = clone(base);
  oursNoFork.chapters![0].checkedBeatKeys = ['plot-initial-1::0'];
  const theirsForked = clone(base);
  theirsForked.chapters![0].linkedNotePath = 'InkBranch/drafts/雾港-alt-dark.md';
  theirsForked.chapters![0].manuscriptGitId = 'chap-1-mgit-dark01';
  theirsForked.chapters![0].checkedBeatKeys = ['plot-initial-1::1'];

  const oneSideMerge = semanticMergeNovelData(base, oursNoFork, theirsForked);
  assert.equal(oneSideMerge.conflicts.length, 0);
  assert.equal(oneSideMerge.merged.chapters?.[0].linkedNotePath, 'InkBranch/drafts/雾港-alt-dark.md');
  assert.equal(oneSideMerge.merged.chapters?.[0].manuscriptGitId, 'chap-1-mgit-dark01');
  assert.deepEqual(oneSideMerge.merged.chapters?.[0].checkedBeatKeys, [
    'plot-initial-1::0',
    'plot-initial-1::1',
  ]);

  // 3. Both sides independently fork the same chapter -> reports conflict and keeps paired (linkedNotePath, manuscriptGitId)
  const oursForked = clone(base);
  oursForked.chapters![0].linkedNotePath = 'InkBranch/drafts/雾港-main.md';
  oursForked.chapters![0].manuscriptGitId = 'chap-1-mgit-main01';

  const bothForkedKeepOurs = semanticMergeNovelData(base, oursForked, theirsForked);
  assert.equal(bothForkedKeepOurs.conflicts.length, 1);
  assert.equal(bothForkedKeepOurs.conflicts[0].id, 'chap-1');
  assert.equal(bothForkedKeepOurs.merged.chapters?.[0].linkedNotePath, 'InkBranch/drafts/雾港-main.md');
  assert.equal(bothForkedKeepOurs.merged.chapters?.[0].manuscriptGitId, 'chap-1-mgit-main01');

  const bothForkedPreferTheirs = semanticMergeNovelData(base, oursForked, theirsForked, {
    preferTheirsOnConflict: true,
  });
  assert.equal(bothForkedPreferTheirs.conflicts.length, 1);
  assert.equal(
    bothForkedPreferTheirs.merged.chapters?.[0].linkedNotePath,
    'InkBranch/drafts/雾港-alt-dark.md'
  );
  assert.equal(bothForkedPreferTheirs.merged.chapters?.[0].manuscriptGitId, 'chap-1-mgit-dark01');

  // 4. computeSemanticDiff tracks manuscriptGitId & linkedNotePath changes with chapterManuscriptMeta
  const onlyGitIdChanged = clone(base);
  onlyGitIdChanged.chapters![0].manuscriptGitId = 'chap-1-mgit-isolated99';
  const gitIdDiff = computeSemanticDiff(base, onlyGitIdChanged);
  assert.equal(gitIdDiff.chapters.modified.length, 1);
  assert.equal(gitIdDiff.totalChanges, 1);
  assert.deepEqual(gitIdDiff.chapters.modified[0].changes, [
    {
      field: 'manuscriptGitId',
      label: '单章版本库',
      before: '默认（chap-1）',
      after: 'chap-1-mgit-isolated99',
    },
  ]);
  assert.deepEqual(gitIdDiff.chapters.modified[0].chapterManuscriptMeta, {
    relation: 'shared',
    fromPath: 'InkBranch/drafts/雾港.md',
    toPath: 'InkBranch/drafts/雾港.md',
    fromGitId: 'chap-1',
    toGitId: 'chap-1-mgit-isolated99',
  });
  assert.deepEqual(
    gitIdDiff.chapters.manuscriptMetaById['chap-1'],
    gitIdDiff.chapters.modified[0].chapterManuscriptMeta
  );

  const titleAndGitIdChanged = clone(onlyGitIdChanged);
  titleAndGitIdChanged.chapters![0].title = '第一章 · 雾港重逢';
  const meaningfulDiff = computeSemanticDiff(base, titleAndGitIdChanged);
  assert.equal(meaningfulDiff.chapters.modified.length, 1);
  assert.deepEqual(
    meaningfulDiff.chapters.modified[0].changes.map((c) => c.field),
    ['title', 'manuscriptGitId']
  );

  const forkedDiff = computeSemanticDiff(base, theirsForked);
  assert.equal(forkedDiff.chapters.modified.length, 1);
  assert.deepEqual(
    forkedDiff.chapters.modified[0].changes.map((c) => c.field),
    ['linkedNotePath', 'manuscriptGitId']
  );
  assert.deepEqual(forkedDiff.chapters.modified[0].chapterManuscriptMeta, {
    relation: 'diverged',
    fromPath: 'InkBranch/drafts/雾港.md',
    toPath: 'InkBranch/drafts/雾港-alt-dark.md',
    fromGitId: 'chap-1',
    toGitId: 'chap-1-mgit-dark01',
  });
});

test('Trash plot card extract, orphan cleanup, full relationship restore, and duplicate/replace conflict strategies', () => {
  const data = createSampleNovel('场景软删除与关系还原测试');
  const actId = data.acts[0].id;
  const trackId = data.tracks[0].id;

  const scenePrev = {
    ...createPlotCardEntity(data, {
      title: '前情铺垫',
      actId,
      trackId,
      order: 0,
    }),
    id: 'plot-prev',
  };
  const sceneTarget = {
    ...createPlotCardEntity(data, {
      title: '钟楼对峙',
      summary: '主角在暴雨中揭露真相',
      beats: ['登楼', '交锋', '揭秘'],
      actId,
      trackId,
      order: 1,
      images: ['assets/tower-rain.png', 'vault:InkBranch/materials/clock.png', 'assets/tower-rain.png'],
    }),
    id: 'plot-target',
    variantGroupId: 'vg-confront',
    variantLabel: '主线版本',
  };
  const sceneSibling = {
    ...createPlotCardEntity(data, {
      title: '钟楼对峙（暗线平行）',
      actId,
      trackId,
      order: 2,
    }),
    id: 'plot-sibling',
    variantGroupId: 'vg-confront',
    variantLabel: '暗线版本',
  };
  const sceneNext = {
    ...createPlotCardEntity(data, {
      title: '暴雨收尾',
      actId,
      trackId,
      order: 3,
    }),
    id: 'plot-next',
  };

  data.plotCards = [scenePrev, sceneTarget, sceneSibling, sceneNext];
  data.plotEdges = [
    { id: 'edge-in', sourceId: 'plot-prev', targetId: 'plot-target', label: '触发', color: '#2B4C7E' },
    { id: 'edge-out', sourceId: 'plot-target', targetId: 'plot-next', label: '后果', color: '#B84333' },
    { id: 'edge-unrelated', sourceId: 'plot-prev', targetId: 'plot-next', label: '旁线', color: '#436E5A' },
  ];
  data.chapters = [
    {
      id: 'chap-1',
      title: '第一章 · 暴雨钟楼',
      order: 0,
      sceneIds: ['plot-prev', 'plot-target', 'plot-next'],
      sceneDirectives: {
        'plot-prev': { note: '林深视角铺垫氛围', transitionOut: '钟声骤响转入钟楼' },
        'plot-target': { note: '沈砚视角高潮爆发', transitionOut: '暴雨倾盆切入收尾' },
      },
      checkedBeatKeys: ['plot-prev::0', 'plot-target::0', 'plot-target::2'],
      status: 'draft',
      notes: '',
    },
  ];
  data.foreshadowings = [
    {
      id: 'fore-clock',
      title: '停摆三秒的钟摆',
      summary: '核心伏笔',
      status: 'open',
      color: '#B84333',
      authorNote: '',
      milestones: [
        { id: 'fm-1', sceneId: 'plot-prev', kind: 'plant', note: '初次埋坑' },
        { id: 'fm-2', sceneId: 'plot-target', kind: 'payoff', note: '钟楼揭晓' },
      ],
    },
  ];
  data.worldEntries = [
    {
      id: 'world-map',
      title: '雾港城全图',
      category: '地点',
      summary: '主城地图',
      details: '',
      attributes: [],
      tags: [],
      mapImage: 'assets/fog-port.png',
      mapPins: [
        {
          id: 'pin-target',
          x: 32,
          y: 48,
          label: '钟楼顶层',
          color: '#B84333',
          targetKind: 'plot',
          targetId: 'plot-target',
        },
        {
          id: 'pin-other',
          x: 68,
          y: 74,
          label: '旧码头',
          color: '#2B4C7E',
          targetKind: 'plot',
          targetId: 'plot-prev',
        },
      ],
    },
  ];

  // 1. Extract plot card -> verify all 6 relationship sites are cleanly detached (zero orphans)
  const extracted = extractPlotCardForTrash(data, 'plot-target', 'main', 'commit-abc');
  assert.ok(extracted);
  const { nextData, record } = extracted;

  assert.equal(record.entityKind, 'plot');
  assert.equal(record.entityId, 'plot-target');
  assert.equal(record.sourceBranch, 'main');
  assert.equal(record.sourceBranchCommitHash, 'commit-abc');
  assert.deepEqual(record.mediaRefs, ['assets/tower-rain.png', 'vault:InkBranch/materials/clock.png']);

  assert.equal(nextData.plotCards.some((c) => c.id === 'plot-target'), false);
  // Edges detached cleanly
  assert.deepEqual(nextData.plotEdges.map((e) => e.id), ['edge-unrelated']);
  assert.deepEqual(record.detached.edges.map((e) => e.id).sort(), ['edge-in', 'edge-out']);

  // Chapter sceneIds + sceneDirectives + checkedBeatKeys detached cleanly
  const chapAfter = nextData.chapters![0];
  assert.deepEqual(chapAfter.sceneIds, ['plot-prev', 'plot-next']);
  assert.equal(chapAfter.sceneDirectives?.['plot-target'], undefined);
  assert.equal(chapAfter.sceneDirectives?.['plot-prev']?.note, '林深视角铺垫氛围');
  assert.deepEqual(chapAfter.checkedBeatKeys, ['plot-prev::0']);
  assert.equal(record.detached.chapterPlacements.length, 1);
  assert.deepEqual(record.detached.chapterPlacements[0].indices, [1]);
  assert.equal(record.detached.chapterPlacements[0].directive?.note, '沈砚视角高潮爆发');
  assert.equal(record.detached.chapterPlacements[0].directive?.transitionOut, '暴雨倾盆切入收尾');
  assert.deepEqual(record.detached.chapterPlacements[0].checkedBeatKeys, [
    'plot-target::0',
    'plot-target::2',
  ]);

  // Foreshadowing milestone detached cleanly
  assert.deepEqual(nextData.foreshadowings![0].milestones.map((m) => m.id), ['fm-1']);
  assert.equal(record.detached.foreshadowingMilestones.length, 1);
  assert.equal(record.detached.foreshadowingMilestones[0].threadId, 'fore-clock');
  assert.equal(record.detached.foreshadowingMilestones[0].milestone.id, 'fm-2');

  // Map pin target cleared while preserving pin itself
  const pinAfter = nextData.worldEntries[0].mapPins!.find((p) => p.id === 'pin-target')!;
  assert.equal(pinAfter.label, '钟楼顶层');
  assert.equal(pinAfter.targetKind, undefined);
  assert.equal(pinAfter.targetId, undefined);
  assert.equal(
    nextData.worldEntries[0].mapPins!.find((p) => p.id === 'pin-other')?.targetId,
    'plot-prev'
  );
  assert.equal(record.detached.mapPinLinks.length, 1);
  assert.equal(record.detached.mapPinLinks[0].pinId, 'pin-target');

  // Singleton sibling variant group cleaned and captured
  const siblingAfter = nextData.plotCards.find((c) => c.id === 'plot-sibling')!;
  assert.equal(siblingAfter.variantGroupId, undefined);
  assert.equal(siblingAfter.variantLabel, undefined);
  assert.equal(record.detached.variantInfo?.variantGroupId, 'vg-confront');
  assert.equal(record.detached.variantInfo?.variantLabel, '主线版本');
  assert.deepEqual(record.detached.variantInfo?.siblingIds, ['plot-sibling']);
  assert.deepEqual(record.detached.variantInfo?.clearedSingletonSibling, {
    id: 'plot-sibling',
    variantLabel: '暗线版本',
  });

  // 2. Preview & restore -> every surviving relationship is reattached accurately
  const preview = previewRestoreBookRecord(nextData, record, 'zh');
  assert.equal(preview.hasIdConflict, false);
  assert.equal(preview.skippedItems.length, 0);
  assert.ok(preview.restorableItems.some((s) => s.includes('2 条场景连线')));
  assert.ok(preview.restorableItems.some((s) => s.includes('1 处章节编排与批注')));
  assert.ok(preview.restorableItems.some((s) => s.includes('1 个伏笔节点')));
  assert.ok(preview.restorableItems.some((s) => s.includes('1 个地图钉点指向')));
  assert.ok(preview.restorableItems.some((s) => s.includes('平行场景组')));

  const restored = restoreBookRecord(nextData, record);
  assert.equal(restored.restoredId, 'plot-target');
  const dRestored = restored.nextData;

  assert.ok(dRestored.plotCards.some((c) => c.id === 'plot-target' && c.title === '钟楼对峙'));
  assert.deepEqual(
    dRestored.plotEdges.map((e) => `${e.sourceId}->${e.targetId}`).sort(),
    ['plot-prev->plot-next', 'plot-prev->plot-target', 'plot-target->plot-next']
  );
  assert.deepEqual(dRestored.chapters![0].sceneIds, ['plot-prev', 'plot-target', 'plot-next']);
  assert.equal(dRestored.chapters![0].sceneDirectives?.['plot-target']?.note, '沈砚视角高潮爆发');
  assert.equal(
    dRestored.chapters![0].sceneDirectives?.['plot-target']?.transitionOut,
    '暴雨倾盆切入收尾'
  );
  assert.deepEqual(dRestored.chapters![0].checkedBeatKeys, [
    'plot-prev::0',
    'plot-target::0',
    'plot-target::2',
  ]);
  assert.deepEqual(dRestored.foreshadowings![0].milestones.map((m) => m.id), ['fm-1', 'fm-2']);
  const restoredPin = dRestored.worldEntries[0].mapPins!.find((p) => p.id === 'pin-target')!;
  assert.equal(restoredPin.targetKind, 'plot');
  assert.equal(restoredPin.targetId, 'plot-target');

  const restoredTarget = dRestored.plotCards.find((c) => c.id === 'plot-target')!;
  const restoredSibling = dRestored.plotCards.find((c) => c.id === 'plot-sibling')!;
  assert.equal(restoredTarget.variantGroupId, 'vg-confront');
  assert.equal(restoredTarget.variantLabel, '主线版本');
  assert.equal(restoredSibling.variantGroupId, 'vg-confront');
  assert.equal(restoredSibling.variantLabel, '暗线版本');

  // 3. Conflict resolution: same ID already exists -> 'duplicate' vs 'replace'
  const conflictBase = clone(dRestored);
  conflictBase.plotCards = conflictBase.plotCards.map((c) =>
    c.id === 'plot-target' ? { ...c, title: '当前分支重写版钟楼', summary: '已重写摘要' } : c
  );
  const conflictPreview = previewRestoreBookRecord(conflictBase, record, 'zh');
  assert.equal(conflictPreview.hasIdConflict, true);
  assert.equal(conflictPreview.existingTitle, '当前分支重写版钟楼');

  // 3a. duplicate: assigns new ID, preserves existing card untouched, remaps edges & chapter beats
  const dupRes = restoreBookRecord(conflictBase, record, 'duplicate');
  assert.notEqual(dupRes.restoredId, 'plot-target');
  assert.equal(dupRes.nextData.plotCards.length, conflictBase.plotCards.length + 1);
  assert.equal(
    dupRes.nextData.plotCards.find((c) => c.id === 'plot-target')?.title,
    '当前分支重写版钟楼'
  );
  assert.equal(
    dupRes.nextData.plotCards.find((c) => c.id === dupRes.restoredId)?.title,
    '钟楼对峙'
  );
  assert.ok(
    dupRes.nextData.plotEdges.some(
      (e) => e.sourceId === 'plot-prev' && e.targetId === dupRes.restoredId
    )
  );
  assert.ok(dupRes.nextData.chapters![0].sceneIds.includes(dupRes.restoredId));
  assert.ok(
    dupRes.nextData.chapters![0].checkedBeatKeys?.includes(`${dupRes.restoredId}::0`)
  );
  assert.ok(
    dupRes.nextData.foreshadowings![0].milestones.some((m) => m.sceneId === dupRes.restoredId)
  );

  // 3b. replace: overwrites existing card in-place without duplicating card/edges/chapter/milestones
  const replaceRes = restoreBookRecord(conflictBase, record, 'replace');
  assert.equal(replaceRes.restoredId, 'plot-target');
  assert.equal(replaceRes.nextData.plotCards.length, conflictBase.plotCards.length);
  assert.equal(
    replaceRes.nextData.plotCards.find((c) => c.id === 'plot-target')?.title,
    '钟楼对峙'
  );
  assert.equal(
    replaceRes.nextData.plotCards.find((c) => c.id === 'plot-target')?.summary,
    '主角在暴雨中揭露真相'
  );
  assert.equal(replaceRes.nextData.plotEdges.length, conflictBase.plotEdges.length);
  assert.equal(
    replaceRes.nextData.chapters![0].sceneIds.filter((sid) => sid === 'plot-target').length,
    1
  );
  assert.equal(
    replaceRes.nextData.foreshadowings![0].milestones.filter((m) => m.sceneId === 'plot-target')
      .length,
    1
  );
});

test('Trash character & world entry extract and restore preserve all cross-references and mediaRefs', () => {
  const data = createSampleNovel('角色与设定软删除测试');
  const sceneId = data.plotCards[0].id;

  const charA = {
    ...createCharacterEntity(data, {
      name: '林深',
      role: '主角',
      avatar: 'assets/avatar-lin.png',
      images: ['assets/lin-sheet.png', 'assets/avatar-lin.png'],
    }),
    id: 'char-a',
  };
  const charB = {
    ...createCharacterEntity(data, {
      name: '沈砚',
      role: '对手',
    }),
    id: 'char-b',
  };
  data.characters = [charA, charB];
  data.relations = [
    {
      id: 'rel-1',
      sourceId: 'char-a',
      targetId: 'char-b',
      label: '宿敌',
      color: '#B84333',
      description: '旧案对立',
    },
  ];

  const worldMap = {
    id: 'world-map',
    title: '主城地图',
    category: '地点',
    summary: '城邦格局',
    details: '',
    attributes: [],
    tags: [],
    mapImage: 'assets/city-map.png',
    mapPins: [
      {
        id: 'pin-char',
        x: 25,
        y: 30,
        label: '林深居所',
        color: '#2B4C7E',
        targetKind: 'character' as const,
        targetId: 'char-a',
      },
      {
        id: 'pin-world',
        x: 70,
        y: 60,
        label: '钟楼圣所',
        color: '#436E5A',
        targetKind: 'world' as const,
        targetId: 'world-target',
      },
    ],
  };
  const worldTarget = {
    id: 'world-target',
    title: '潮汐钟楼',
    category: '建筑',
    summary: '掌控城邦潮汐的巨钟',
    details: '内部布满齿轮',
    attributes: [{ key: '高度', value: '百米' }],
    tags: ['地标'],
    mapImage: 'assets/clock-blueprint.png',
    images: ['assets/clock-inside.png', 'assets/clock-blueprint.png'],
  };
  data.worldEntries = [worldMap, worldTarget];

  data.plotCards[0].characterIds = ['char-a', 'char-b'];
  data.plotCards[0].worldIds = ['world-target'];
  data.plotCards[0].stateChanges = [
    { id: 'sc-a', characterId: 'char-a', category: '伤势', detail: '左臂受伤' },
    { id: 'sc-b', characterId: 'char-b', category: '已知秘密', detail: '得知暗门位置' },
  ];

  // 1. Character extract & restore
  const charExtracted = extractCharacterForTrash(data, 'char-a', 'main');
  assert.ok(charExtracted);
  assert.equal(charExtracted.record.entityKind, 'character');
  assert.deepEqual(charExtracted.record.mediaRefs, [
    'assets/avatar-lin.png',
    'assets/lin-sheet.png',
  ]);
  assert.equal(charExtracted.nextData.characters.some((c) => c.id === 'char-a'), false);
  assert.equal(charExtracted.nextData.relations.length, 0);
  assert.deepEqual(charExtracted.nextData.plotCards[0].characterIds, ['char-b']);
  assert.deepEqual(
    charExtracted.nextData.plotCards[0].stateChanges?.map((sc) => sc.id),
    ['sc-b']
  );
  const charPinCleared = charExtracted.nextData.worldEntries[0].mapPins!.find(
    (p) => p.id === 'pin-char'
  )!;
  assert.equal(charPinCleared.targetKind, undefined);
  assert.equal(charPinCleared.targetId, undefined);
  assert.equal(charExtracted.record.detached.relations.length, 1);
  assert.deepEqual(charExtracted.record.detached.sceneIds, [sceneId]);
  assert.equal(charExtracted.record.detached.stateChanges.length, 1);
  assert.equal(charExtracted.record.detached.mapPinLinks.length, 1);

  const charPreview = previewRestoreBookRecord(charExtracted.nextData, charExtracted.record, 'zh');
  assert.equal(charPreview.hasIdConflict, false);
  assert.equal(charPreview.skippedItems.length, 0);

  const charRestored = restoreBookRecord(charExtracted.nextData, charExtracted.record);
  assert.equal(charRestored.restoredId, 'char-a');
  assert.ok(charRestored.nextData.characters.some((c) => c.id === 'char-a' && c.name === '林深'));
  assert.equal(charRestored.nextData.relations.length, 1);
  assert.equal(charRestored.nextData.relations[0].sourceId, 'char-a');
  assert.ok(charRestored.nextData.plotCards[0].characterIds.includes('char-a'));
  assert.ok(
    charRestored.nextData.plotCards[0].stateChanges?.some(
      (sc) => sc.id === 'sc-a' && sc.characterId === 'char-a' && sc.detail === '左臂受伤'
    )
  );
  const charPinRestored = charRestored.nextData.worldEntries[0].mapPins!.find(
    (p) => p.id === 'pin-char'
  )!;
  assert.equal(charPinRestored.targetKind, 'character');
  assert.equal(charPinRestored.targetId, 'char-a');

  // 2. World entry extract & restore
  const worldExtracted = extractWorldEntryForTrash(charRestored.nextData, 'world-target', 'main');
  assert.ok(worldExtracted);
  assert.equal(worldExtracted.record.entityKind, 'world');
  assert.deepEqual(worldExtracted.record.mediaRefs, [
    'assets/clock-blueprint.png',
    'assets/clock-inside.png',
  ]);
  assert.equal(
    worldExtracted.nextData.worldEntries.some((w) => w.id === 'world-target'),
    false
  );
  assert.deepEqual(worldExtracted.nextData.plotCards[0].worldIds, []);
  const worldPinCleared = worldExtracted.nextData.worldEntries[0].mapPins!.find(
    (p) => p.id === 'pin-world'
  )!;
  assert.equal(worldPinCleared.targetKind, undefined);
  assert.equal(worldPinCleared.targetId, undefined);
  assert.deepEqual(worldExtracted.record.detached.sceneIds, [sceneId]);
  assert.equal(worldExtracted.record.detached.mapPinLinks.length, 1);

  const worldRestored = restoreBookRecord(worldExtracted.nextData, worldExtracted.record);
  assert.equal(worldRestored.restoredId, 'world-target');
  assert.ok(
    worldRestored.nextData.worldEntries.some(
      (w) => w.id === 'world-target' && w.mapImage === 'assets/clock-blueprint.png'
    )
  );
  assert.deepEqual(worldRestored.nextData.plotCards[0].worldIds, ['world-target']);
  const worldPinRestored = worldRestored.nextData.worldEntries
    .find((w) => w.id === 'world-map')!
    .mapPins!.find((p) => p.id === 'pin-world')!;
  assert.equal(worldPinRestored.targetKind, 'world');
  assert.equal(worldPinRestored.targetId, 'world-target');
});

test('Trash chapter extract preserves scenes & external pointers, and filters deleted scenes on restore', () => {
  const data = createSampleNovel('章节软删除与失效场景过滤测试');
  const sceneA = data.plotCards[0];
  const sceneB = {
    ...createPlotCardEntity(data, { title: '存活场景' }),
    id: 'plot-keep',
  };
  data.plotCards.push(sceneB);

  data.chapters = [
    {
      id: 'chap-1',
      title: '第一章 · 启程',
      order: 0,
      sceneIds: [],
      status: 'locked',
      notes: '',
    },
    {
      id: 'chap-2',
      title: '第二章 · 雾中交易',
      order: 1,
      sceneIds: [sceneA.id, sceneB.id],
      sceneDirectives: {
        [sceneA.id]: { note: '即将被删的场景批注' },
        [sceneB.id]: { note: '保留的场景批注', transitionOut: '转入下章' },
      },
      checkedBeatKeys: [`${sceneA.id}::0`, `${sceneB.id}::0`],
      linkedNotePath: 'InkBranch/稿件/第二章-雾中交易.md',
      manuscriptGitId: 'chap-2-mgit-custom01',
      status: 'draft',
      notes: '保留外部正文指针',
    },
    {
      id: 'chap-3',
      title: '第三章 · 终局',
      order: 2,
      sceneIds: [],
      status: 'idea',
      notes: '',
    },
  ];

  // 1. Extract chapter -> must NOT delete any scene and MUST preserve linkedNotePath + manuscriptGitId
  const extracted = extractChapterForTrash(data, 'chap-2', 'main');
  assert.ok(extracted);
  assert.equal(extracted.nextData.plotCards.length, 2);
  assert.deepEqual(
    extracted.nextData.chapters!.map((ch) => ch.id),
    ['chap-1', 'chap-3']
  );
  assert.equal(extracted.record.entity.linkedNotePath, 'InkBranch/稿件/第二章-雾中交易.md');
  assert.equal(extracted.record.entity.manuscriptGitId, 'chap-2-mgit-custom01');
  assert.equal(extracted.record.detached.originalOrder, 1);

  // 2. Delete sceneA in current branch, then restore chap-2
  const branchAfterDeleteSceneA: NovelData = {
    ...extracted.nextData,
    plotCards: extracted.nextData.plotCards.filter((c) => c.id !== sceneA.id),
  };

  const preview = previewRestoreBookRecord(branchAfterDeleteSceneA, extracted.record, 'zh');
  assert.equal(preview.hasIdConflict, false);
  assert.ok(preview.restorableItems.some((s) => s.includes('1 个场景编排')));
  assert.ok(preview.restorableItems.some((s) => s.includes('第二章-雾中交易.md')));
  assert.ok(preview.skippedItems.some((s) => s.includes('1 个已不存在的场景')));

  const restored = restoreBookRecord(branchAfterDeleteSceneA, extracted.record);
  assert.equal(restored.restoredId, 'chap-2');
  assert.deepEqual(
    restored.nextData.chapters!.map((ch) => ch.id),
    ['chap-1', 'chap-2', 'chap-3']
  );
  assert.deepEqual(
    restored.nextData.chapters!.map((ch) => ch.order),
    [0, 1, 2]
  );

  const restoredChap = restored.nextData.chapters![1];
  assert.deepEqual(restoredChap.sceneIds, [sceneB.id]);
  assert.equal(restoredChap.sceneDirectives?.[sceneA.id], undefined);
  assert.equal(restoredChap.sceneDirectives?.[sceneB.id]?.note, '保留的场景批注');
  assert.equal(restoredChap.sceneDirectives?.[sceneB.id]?.transitionOut, '转入下章');
  assert.deepEqual(restoredChap.checkedBeatKeys, [`${sceneB.id}::0`]);
  assert.equal(restoredChap.linkedNotePath, 'InkBranch/稿件/第二章-雾中交易.md');
  assert.equal(restoredChap.manuscriptGitId, 'chap-2-mgit-custom01');
});

test('VaultTrashStore compact persistence, trash.bak.json corruption self-heal, and zero .md files', async () => {
  const createMemoryVaultAdapter = () => new MemoryVaultAdapter();
  const adapter = createMemoryVaultAdapter();
  const store = new VaultTrashStore(adapter);
  const bookDir = 'InkBranch/废稿存储测试';

  const collectAllFiles = async (dir: string): Promise<string[]> => {
    if (!(await adapter.exists(dir))) return [];
    const { files, folders } = await adapter.list(dir);
    const out = [...files];
    for (const sub of folders) {
      out.push(...(await collectAllFiles(sub)));
    }
    return out;
  };

  // Empty dir returns []
  assert.deepEqual(await store.loadRecords(bookDir), []);

  const rec1 = createInspirationTrashRecord({
    id: 'insp-1',
    kind: 'inspiration',
    title: '第一条废稿',
    content: '雨夜钟声',
    tags: ['氛围'],
    images: ['media/rain.png'],
    links: [],
    vaultNotes: [],
    bookScope: '',
    pinned: false,
    archived: false,
    adoptions: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  });
  const rec2 = createInspirationTrashRecord({
    id: 'insp-2',
    kind: 'material',
    title: '第二条废稿',
    content: '古船结构图',
    tags: ['考据'],
    images: ['vault:InkBranch/materials/ship.png'],
    links: [],
    vaultNotes: [],
    bookScope: '',
    pinned: false,
    archived: false,
    adoptions: [],
    createdAt: '2026-01-02T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  });

  // First save: compact single-line JSON round-trip
  await store.saveRecords(bookDir, [rec1]);
  const raw1 = await adapter.read(`${bookDir}/trash.json`);
  assert.equal(raw1.includes('\n'), false, 'trash.json must be compact JSON');
  const loaded1 = await store.loadRecords(bookDir);
  assert.equal(loaded1.length, 1);
  assert.equal(loaded1[0].trashId, rec1.trashId);

  // Second save: trash.bak.json captures pre-write healthy snapshot [rec1] while trash.json has [rec1, rec2]
  await store.saveRecords(bookDir, [rec1, rec2]);
  assert.equal(await adapter.exists(`${bookDir}/trash.bak.json`), true);
  const loaded2 = await store.loadRecords(bookDir);
  assert.deepEqual(
    loaded2.map((r) => r.entityId),
    ['insp-1', 'insp-2']
  );

  // Third save so trash.bak.json holds [rec1, rec2] before we corrupt trash.json
  const rec3 = createInspirationTrashRecord({
    id: 'insp-3',
    kind: 'inspiration',
    title: '第三条废稿',
    content: '临时台词',
    tags: [],
    images: [],
    links: [],
    vaultNotes: [],
    bookScope: '',
    pinned: false,
    archived: false,
    adoptions: [],
    createdAt: '2026-01-03T00:00:00.000Z',
    updatedAt: '2026-01-03T00:00:00.000Z',
  });
  await store.saveRecords(bookDir, [rec1, rec2, rec3]);

  // Corrupt trash.json -> loadRecords must auto-heal from trash.bak.json ([rec1, rec2])
  await adapter.write(`${bookDir}/trash.json`, '{corrupted-trash-json');
  const healed = await store.loadRecords(bookDir);
  assert.deepEqual(
    healed.map((r) => r.entityId),
    ['insp-1', 'insp-2']
  );
  // Primary trash.json itself is healed back to valid JSON
  const repairedPrimaryRaw = await adapter.read(`${bookDir}/trash.json`);
  const repairedParsed = JSON.parse(repairedPrimaryRaw) as { schemaVersion: number; records: unknown[] };
  assert.equal(repairedParsed.schemaVersion, 1);
  assert.equal(repairedParsed.records.length, 2);

  // Strict guarantee: NEVER creates any .md file
  const allFiles = await collectAllFiles(bookDir);
  assert.ok(allFiles.length >= 2);
  assert.deepEqual(
    allFiles.filter((f) => f.toLowerCase().endsWith('.md')),
    []
  );
});

test('Orphan media protection for book & inspiration trash plus cross-branch chapter external asset ref check', async () => {
  const createMemoryVaultAdapter = () => new MemoryVaultAdapter();
  const adapter = createMemoryVaultAdapter();
  const miniGit = new VaultMiniGit(adapter, 'InkBranch');
  const vaultInsp = new VaultInspirations(adapter, 'InkBranch', 'InkBranch/materials');
  const trashStore = new VaultTrashStore(adapter);
  const msGit = new ManuscriptMiniGit(adapter);

  const bookDir = 'InkBranch/废稿护图与跨分支测试';
  const base = createSampleNovel('废稿护图与跨分支测试');

  // Prepare media files: one only in book trash, one only in inspiration trash, one true orphan
  const bookTrashImgRef = await vaultInsp.saveMedia(
    'book-trash-only.png',
    'data:image/png;base64,iVBORw0KGgo=',
    'material'
  );
  const inspTrashImgRef = await vaultInsp.saveMedia(
    'insp-trash-only.png',
    'data:image/png;base64,iVBORw0KGgo=',
    'inspiration'
  );
  const trueOrphanRef = await vaultInsp.saveMedia(
    'really-unused.png',
    'data:image/png;base64,iVBORw0KGgo=',
    'material'
  );

  // Put bookTrashImgRef on a scene, then soft-delete it into <Book>/trash.json and commit clean working tree
  const trashScene = {
    ...createPlotCardEntity(base, {
      title: '被移入废稿箱的场景',
      images: [bookTrashImgRef],
    }),
    id: 'plot-to-trash',
  };
  base.plotCards.push(trashScene);

  // Also add a chapter linked to an external manuscript & chapter mini-Git
  const sharedNotePath = 'InkBranch/稿件/第一章-共享.md';
  base.chapters = [
    {
      id: 'chap-shared',
      title: '第一章 · 共享正文',
      order: 0,
      sceneIds: [base.plotCards[0].id],
      linkedNotePath: sharedNotePath,
      status: 'draft',
      notes: '',
    },
  ];
  await adapter.write(sharedNotePath, '# 第一章\n主线共享正文。');
  await msGit.commit(`${bookDir}/manuscript-git/chap-shared`, '初稿入库', '主线共享正文。');

  const extractedScene = extractPlotCardForTrash(base, 'plot-to-trash', 'main');
  assert.ok(extractedScene);

  // Initialize book with the scene ALREADY removed so active working/commits do NOT reference bookTrashImgRef
  await miniGit.createProject(bookDir, extractedScene.nextData);
  await trashStore.saveRecords(bookDir, [extractedScene.record]);

  // 1. VaultMiniGit.collectAllBookMediaRefs() must still include media referenced ONLY in <Book>/trash.json
  const allBookMediaRefs = await miniGit.collectAllBookMediaRefs();
  assert.ok(
    allBookMediaRefs.includes(bookTrashImgRef),
    'collectAllBookMediaRefs must protect images referenced in book trash.json'
  );

  // 2. VaultInspirations trash protection: inspTrashImgRef only lives in inspirations/trash.json
  const inspTrashRec = createInspirationTrashRecord({
    id: 'insp-trashed-1',
    kind: 'inspiration',
    title: '废稿箱灵感图',
    content: '只存在于灵感废稿箱',
    tags: [],
    images: [inspTrashImgRef],
    links: [],
    vaultNotes: [],
    bookScope: '',
    pinned: false,
    archived: false,
    adoptions: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  });
  await vaultInsp.save([]);
  await vaultInsp.saveTrash([inspTrashRec]);
  const loadedInspTrash = await vaultInsp.loadTrash();
  assert.equal(loadedInspTrash.length, 1);
  assert.equal(loadedInspTrash[0].entityId, 'insp-trashed-1');

  // scanOrphanMedia must ONLY flag trueOrphanRef, protecting both bookTrashImgRef & inspTrashImgRef
  const orphans = await vaultInsp.scanOrphanMedia([], allBookMediaRefs);
  assert.deepEqual(
    orphans.map((o) => o.path),
    [trueOrphanRef.slice('vault:'.length)]
  );

  // cleanupUnusedRefs must delete ONLY trueOrphanRef and NEVER delete trashed images
  const cleaned = await vaultInsp.cleanupUnusedRefs(
    [bookTrashImgRef, inspTrashImgRef, trueOrphanRef],
    [],
    allBookMediaRefs
  );
  assert.deepEqual(cleaned, [trueOrphanRef.slice('vault:'.length)]);
  assert.equal(await adapter.exists(bookTrashImgRef.slice('vault:'.length)), true);
  assert.equal(
    await adapter.exists(vaultInsp.resolveRefToVaultPath(inspTrashImgRef)!),
    true
  );
  assert.equal(await adapter.exists(trueOrphanRef.slice('vault:'.length)), false);

  // 3. Cross-branch chapter external asset reference verification
  await miniGit.createBranch(bookDir, 'alt/dark');
  const sharedRefs = await miniGit.checkChapterExternalAssetRefs(
    bookDir,
    'chap-shared',
    sharedNotePath
  );
  assert.equal(sharedRefs.noteExists, true);
  assert.equal(sharedRefs.gitDirExists, true);
  assert.equal(sharedRefs.manuscriptGitId, 'chap-shared');
  assert.deepEqual([...sharedRefs.noteReferencedByBranches].sort(), ['alt/dark', 'main']);
  assert.deepEqual([...sharedRefs.gitReferencedByBranches].sort(), ['alt/dark', 'main']);

  // Fork an isolated manuscript & chapter mini-Git on alt/dark
  const darkNotePath = 'InkBranch/稿件/第一章-暗线独立稿.md';
  const darkGitId = 'chap-shared-mgit-dark01';
  await adapter.write(darkNotePath, '# 第一章（暗线）\n独立派生正文。');
  await msGit.commit(`${bookDir}/manuscript-git/${darkGitId}`, '暗线独立稿入库', '独立派生正文。');

  const darkState = await miniGit.getRepoState(bookDir);
  const darkForkedNovel = clone(darkState.data);
  darkForkedNovel.chapters![0].linkedNotePath = darkNotePath;
  darkForkedNovel.chapters![0].manuscriptGitId = darkGitId;
  await miniGit.commit(bookDir, '暗线分支派生独立正文与独立小Git', darkForkedNovel);

  // Original shared note & git are now referenced ONLY by main
  const mainOnlyRefs = await miniGit.checkChapterExternalAssetRefs(
    bookDir,
    'chap-shared',
    sharedNotePath
  );
  assert.equal(mainOnlyRefs.noteExists, true);
  assert.equal(mainOnlyRefs.gitDirExists, true);
  assert.deepEqual(mainOnlyRefs.noteReferencedByBranches, ['main']);
  assert.deepEqual(mainOnlyRefs.gitReferencedByBranches, ['main']);

  // Forked dark note & git are referenced ONLY by alt/dark
  const darkOnlyRefs = await miniGit.checkChapterExternalAssetRefs(
    bookDir,
    'chap-shared',
    darkNotePath,
    darkGitId
  );
  assert.equal(darkOnlyRefs.noteExists, true);
  assert.equal(darkOnlyRefs.gitDirExists, true);
  assert.equal(darkOnlyRefs.manuscriptGitId, darkGitId);
  assert.deepEqual(darkOnlyRefs.noteReferencedByBranches, ['alt/dark']);
  assert.deepEqual(darkOnlyRefs.gitReferencedByBranches, ['alt/dark']);
});

test('manuscriptMention: detectManuscriptMentionTrigger handles CJK tight @, line-start @, email exclusion, [[, and line breaks', () => {
  // Chinese prose tight '@' without preceding space
  assert.deepEqual(detectManuscriptMentionTrigger('他看向@林', 5), {
    kind: '@',
    startOffset: 3,
    endOffset: 5,
    query: '林',
  });
  assert.deepEqual(detectManuscriptMentionTrigger('门开了，@', 5), {
    kind: '@',
    startOffset: 4,
    endOffset: 5,
    query: '',
  });

  // Start of text and start of a new line
  assert.deepEqual(detectManuscriptMentionTrigger('@沈砚', 3), {
    kind: '@',
    startOffset: 0,
    endOffset: 3,
    query: '沈砚',
  });
  assert.deepEqual(detectManuscriptMentionTrigger('第一行\n@林', 6), {
    kind: '@',
    startOffset: 4,
    endOffset: 6,
    query: '林',
  });

  // Email-like contexts must NOT trigger
  assert.equal(detectManuscriptMentionTrigger('foo@bar.com', 11), null);
  assert.equal(detectManuscriptMentionTrigger('user.name@test', 14), null);
  assert.equal(detectManuscriptMentionTrigger('a_b-1@x', 7), null);
  assert.equal(detectManuscriptMentionTrigger('联系 mail99@', 10), null);

  // '[[' wikilink trigger (prioritized over '@' and ignores closed brackets)
  assert.deepEqual(detectManuscriptMentionTrigger('走进[[钟楼', 6), {
    kind: '[[',
    startOffset: 2,
    endOffset: 6,
    query: '钟楼',
  });
  assert.deepEqual(detectManuscriptMentionTrigger('[[', 2), {
    kind: '[[',
    startOffset: 0,
    endOffset: 2,
    query: '',
  });
  assert.equal(detectManuscriptMentionTrigger('走进[[钟楼]]大门', 8), null);

  // Newline breaks and spaces must stop trigger lookup
  assert.equal(detectManuscriptMentionTrigger('他看向@林\n深', 7), null);
  assert.equal(detectManuscriptMentionTrigger('他看向@林\r\n深', 8), null);
  assert.equal(detectManuscriptMentionTrigger('走进[[钟楼\n秘闻', 9), null);
  assert.equal(detectManuscriptMentionTrigger('他看向@林 深', 7), null);
});

test('manuscriptMention: rankManuscriptMentionCandidates weighs exact > prefix > alias/substring and prioritizes inChapter', () => {
  const novel = createSampleNovel('补全排序测试');
  const makeChar = (
    id: string,
    name: string,
    alias = '',
    role = '',
    faction = ''
  ) => ({
    ...createCharacterEntity(novel, { name, alias, role, faction }),
    id,
  });

  const characters = [
    makeChar('c-1', '林深', '修表人、老林/守钟者', '主角', '主钟楼'),
    makeChar('c-2', '林深之', '少主', '反派', '雾港商会'),
    makeChar('c-3', '沈砚', '小林，阿砚', '侦探', '巡夜司'),
    makeChar('c-4', '陈默', '修表匠', '配角', '钟表行'),
  ];
  const worldEntries = [
    {
      id: 'w-1',
      title: '钟楼法则',
      category: '规则',
      summary: '',
      details: '',
      attributes: [],
      tags: ['时间', '禁忌'],
    },
    {
      id: 'w-2',
      title: '林间雾港',
      category: '地点',
      summary: '',
      details: '',
      attributes: [],
      tags: ['港口'],
    },
  ];

  const priorityChars = new Set(['c-2', 'c-3']);
  const priorityWorlds = new Set(['w-2']);

  // Exact match beats prefix match even if prefix match is inChapter
  const exactRes = rankManuscriptMentionCandidates(
    '林深',
    characters,
    worldEntries,
    priorityChars,
    priorityWorlds
  );
  assert.deepEqual(
    exactRes.map((c) => c.id),
    ['c-1', 'c-2']
  );

  // Prefix match beats alias/substring; within prefix match, inChapter is pinned first
  const prefixRes = rankManuscriptMentionCandidates(
    '林',
    characters,
    worldEntries,
    priorityChars,
    priorityWorlds
  );
  assert.deepEqual(
    prefixRes.map((c) => c.id),
    ['c-2', 'w-2', 'c-1', 'c-3']
  );
  assert.equal(prefixRes[0].inChapter, true);
  assert.equal(prefixRes[1].inChapter, true);
  assert.equal(prefixRes[2].inChapter, false);

  // Alias splitting (、 / ，) matches correctly and prioritizes inChapter
  const aliasRes = rankManuscriptMentionCandidates(
    '阿砚',
    characters,
    worldEntries,
    priorityChars,
    priorityWorlds
  );
  assert.deepEqual(
    aliasRes.map((c) => c.id),
    ['c-3']
  );

  const slashAliasRes = rankManuscriptMentionCandidates(
    '守钟者',
    characters,
    worldEntries,
    priorityChars,
    priorityWorlds
  );
  assert.deepEqual(
    slashAliasRes.map((c) => c.id),
    ['c-1']
  );

  // World entry category & tags matching
  const tagRes = rankManuscriptMentionCandidates(
    '禁忌',
    characters,
    worldEntries,
    priorityChars,
    priorityWorlds
  );
  assert.deepEqual(
    tagRes.map((c) => c.id),
    ['w-1']
  );

  // Empty query lists inChapter entities first, then backfills remaining up to limit
  const emptyRes = rankManuscriptMentionCandidates(
    '',
    characters,
    worldEntries,
    priorityChars,
    priorityWorlds,
    4
  );
  assert.deepEqual(
    emptyRes.map((c) => c.id),
    ['c-2', 'c-3', 'w-2', 'c-1']
  );
});

test('manuscriptMention: applyManuscriptMentionSelection inserts plain text for @ and merges trailing ]] for [[', () => {
  const candidate = {
    kind: 'character' as const,
    id: 'c-1',
    label: '林深',
    subLabel: '修表人 · 主角',
    color: '#2B4C7E',
    inChapter: true,
  };

  // '@' inserts clean plain text without brackets
  const atText = '他看向@林，微微点头。';
  const atTrigger = detectManuscriptMentionTrigger(atText, 5);
  assert.ok(atTrigger);
  const atApplied = applyManuscriptMentionSelection(atText, atTrigger, candidate);
  assert.equal(atApplied.nextText, '他看向林深，微微点头。');
  assert.equal(atApplied.nextCaretOffset, 5);

  // '[[' inserts wikilink [[label]]
  const brText = '他看向[[林，微微点头。';
  const brTrigger = detectManuscriptMentionTrigger(brText, 6);
  assert.ok(brTrigger);
  const brApplied = applyManuscriptMentionSelection(brText, brTrigger, candidate);
  assert.equal(brApplied.nextText, '他看向[[林深]]，微微点头。');
  assert.equal(brApplied.nextCaretOffset, 9);

  // '[[' consumes existing trailing ']]' to avoid ']]]]'
  const autoClosedText = '他看向[[林]]，微微点头。';
  const autoClosedTrigger = detectManuscriptMentionTrigger(autoClosedText, 6);
  assert.ok(autoClosedTrigger);
  const mergedApplied = applyManuscriptMentionSelection(
    autoClosedText,
    autoClosedTrigger,
    candidate
  );
  assert.equal(mergedApplied.nextText, '他看向[[林深]]，微微点头。');
  assert.equal(mergedApplied.nextCaretOffset, 9);
});

test('webnovelFormat: formatForWebNovelCopy strips frontmatter & markdown, preserves em-dash, normalizes typography, and supports all 3 styles', () => {
  const sampleRaw = [
    '---',
    'title: 第一章 雨夜钟楼',
    'chapterId: chap-1',
    '---',
    '## 第一节 初遇',
    '',
    '  　**林深**推开*厚重*木门，听见[[钟楼秘闻|古老钟声]]——沉闷而悠长。',
    '![[cover-sketch.png]]',
    '![插图](assets/rain.jpg)',
    '%% 作者私密备注：这里以后补伏笔 %%',
    '<!-- HTML 注释应被清除 -->',
    '---',
    '> "你终于来了..."他说，"比我想的晚了三分钟。"\u200B\uFEFF',
    '- [x] 检查==关键线索==与`暗格`',
  ].join('\n');

  const indentTight = formatForWebNovelCopy(sampleRaw, {
    style: 'indent-tight',
    normalizeQuotes: true,
  });
  const expectedParagraphs = [
    '第一节 初遇',
    '林深推开厚重木门，听见古老钟声——沉闷而悠长。',
    '“你终于来了……”他说，“比我想的晚了三分钟。”',
    '检查关键线索与暗格',
  ];

  assert.equal(indentTight.paragraphCount, expectedParagraphs.length);
  assert.equal(
    indentTight.text,
    expectedParagraphs.map((p) => `\u3000\u3000${p}`).join('\n')
  );
  assert.equal(indentTight.wordCount, countManuscriptWords(indentTight.text));
  // Verify em-dash preserved and Markdown/Obsidian artifacts stripped
  assert.ok(indentTight.text.includes('——'));
  assert.ok(!indentTight.text.includes('frontmatter'));
  assert.ok(!indentTight.text.includes('chapterId'));
  assert.ok(!indentTight.text.includes('cover-sketch.png'));
  assert.ok(!indentTight.text.includes('作者私密备注'));
  assert.ok(!indentTight.text.includes('HTML 注释'));
  assert.ok(!indentTight.text.includes('**'));
  assert.ok(!indentTight.text.includes('[['));
  assert.ok(!indentTight.text.includes('\u200B'));
  assert.ok(!indentTight.text.includes('\uFEFF'));

  const blankLine = formatForWebNovelCopy(sampleRaw, {
    style: 'blank-line',
    normalizeQuotes: false,
  });
  assert.equal(blankLine.paragraphCount, expectedParagraphs.length);
  assert.equal(
    blankLine.text,
    [
      '第一节 初遇',
      '林深推开厚重木门，听见古老钟声——沉闷而悠长。',
      '"你终于来了..."他说，"比我想的晚了三分钟。"',
      '检查关键线索与暗格',
    ].join('\n\n')
  );
  assert.equal(blankLine.wordCount, countManuscriptWords(blankLine.text));

  const indentBlank = formatForWebNovelCopy(sampleRaw, {
    style: 'indent-blank',
    normalizeQuotes: true,
  });
  assert.equal(indentBlank.paragraphCount, expectedParagraphs.length);
  assert.equal(
    indentBlank.text,
    expectedParagraphs.map((p) => `\u3000\u3000${p}`).join('\n\n')
  );
  assert.equal(indentBlank.wordCount, countManuscriptWords(indentBlank.text));

  // Empty & whitespace-only input safety
  assert.deepEqual(formatForWebNovelCopy('', { style: 'indent-tight' }), {
    text: '',
    wordCount: 0,
    paragraphCount: 0,
  });
  assert.deepEqual(
    formatForWebNovelCopy('---\ntitle: 空章\n---\n\n   ', { style: 'blank-line' }),
    {
      text: '',
      wordCount: 0,
      paragraphCount: 0,
    }
  );
});

test('webnovelFormat: findAllMatches & replaceAllMatches handle case sensitivity, non-overlapping spans, $-tokens, and empty query safely', () => {
  // Case-insensitive vs case-sensitive
  const text = 'Alpha alpha ALPHA aLpHa';
  assert.deepEqual(findAllMatches(text, 'alpha', false), [
    { start: 0, end: 5 },
    { start: 6, end: 11 },
    { start: 12, end: 17 },
    { start: 18, end: 23 },
  ]);
  assert.deepEqual(findAllMatches(text, 'alpha', true), [{ start: 6, end: 11 }]);

  // Non-overlapping matches ('aaaa' with 'aa' => 2 matches, not 3)
  assert.deepEqual(findAllMatches('aaaaa', 'aa', false), [
    { start: 0, end: 2 },
    { start: 2, end: 4 },
  ]);

  // Special regex characters in query are treated literally (no regex injection)
  assert.deepEqual(findAllMatches('价格 [100].* 元与 [100].* 元', '[100].*', false), [
    { start: 3, end: 10 },
    { start: 14, end: 21 },
  ]);

  // Replacement string with $&, $1, $$, $` must be inserted verbatim without String.replace expansion
  const replacedDollar = replaceAllMatches(
    '旧名出现一次，旧名又出现一次。',
    '旧名',
    '$&-$1-$$-新名',
    false
  );
  assert.deepEqual(replacedDollar, {
    nextText: '$&-$1-$$-新名出现一次，$&-$1-$$-新名又出现一次。',
    count: 2,
  });

  // Case-sensitive replacement count & output
  const replacedCase = replaceAllMatches('Lin LIN lin', 'LIN', '林深', true);
  assert.deepEqual(replacedCase, {
    nextText: 'Lin 林深 lin',
    count: 1,
  });

  // Empty query & no-match safe returns
  assert.deepEqual(findAllMatches('正文内容', '', false), []);
  assert.deepEqual(findAllMatches('', '正文', false), []);
  assert.deepEqual(replaceAllMatches('正文内容', '', '替换', false), {
    nextText: '正文内容',
    count: 0,
  });
  assert.deepEqual(replaceAllMatches('正文内容', '不存在', '替换', false), {
    nextText: '正文内容',
    count: 0,
  });
});

test('writingMetrics: sliding-window typing speed, 15s warmup smoothing, paste filtering, 60s idle pause, chapter reset, non-negative deletion, and midnight rollover persistence', () => {
  try {
    removeVaultStorage(TODAY_WRITING_STORAGE_KEY);

    // 1. Normal continuous typing with 15s minimum window smoothing against startup spikes
    const t0 = new Date(2026, 4, 10, 10, 0, 0, 0).getTime();
    let tracker = createTypingSpeedTracker('proj::chap-1', 100, 0);
    let today = createEmptyTodayProgress(t0);

    // First 5 chars after 1s: activeMs = WARMUP_ACTIVE_MS (1500ms), denominator clamped to MIN_SPEED_WINDOW_MS (15000ms)
    const step1 = recordTypingProgress(tracker, today, 'proj::chap-1', 105, t0 + 1_000);
    tracker = step1.tracker;
    today = step1.today;
    assert.equal(step1.changed, true);
    assert.equal(step1.delta, 5);
    assert.equal(step1.isPasteOrImport, false);
    assert.equal(today.netWords, 5);
    assert.equal(today.activeMs, WARMUP_ACTIVE_MS);
    assert.equal(step1.snapshot.isActivelyTyping, true);
    assert.equal(
      step1.snapshot.speedPerHour,
      Math.round((5 / MIN_SPEED_WINDOW_MS) * 3_600_000)
    );
    // Window chars (5) < MIN_PEAK_WINDOW_CHARS (10), so peak remains 0
    assert.equal(step1.snapshot.peakSpeedPerHour, 0);

    // Continue typing across > 15s so sliding window tracks true speed and updates peak
    const step2 = recordTypingProgress(tracker, today, 'proj::chap-1', 115, t0 + 6_000);
    tracker = step2.tracker;
    today = step2.today;
    assert.equal(today.netWords, 15);
    assert.equal(step2.snapshot.speedPerHour, Math.round((15 / MIN_SPEED_WINDOW_MS) * 3_600_000));
    assert.equal(step2.snapshot.peakSpeedPerHour, step2.snapshot.speedPerHour);

    const step3 = recordTypingProgress(tracker, today, 'proj::chap-1', 125, t0 + 16_000);
    tracker = step3.tracker;
    today = step3.today;
    const expectedActiveAfterStep3 = WARMUP_ACTIVE_MS + 5_000 + 10_000; // 16_500ms > 15_000ms
    const expectedSpeedStep3 = Math.round((25 / expectedActiveAfterStep3) * 3_600_000);
    assert.equal(today.activeMs, expectedActiveAfterStep3);
    assert.equal(step3.snapshot.speedPerHour, expectedSpeedStep3);
    assert.equal(step3.snapshot.peakSpeedPerHour, expectedSpeedStep3);

    const step4 = recordTypingProgress(tracker, today, 'proj::chap-1', 145, t0 + 36_000);
    tracker = step4.tracker;
    today = step4.today;
    const expectedActiveAfterStep4 = expectedActiveAfterStep3 + 20_000; // 36_500ms
    assert.equal(today.netWords, 45);
    assert.equal(
      step4.snapshot.speedPerHour,
      Math.round((45 / expectedActiveAfterStep4) * 3_600_000)
    );
    assert.equal(step4.snapshot.peakSpeedPerHour, expectedSpeedStep3);
    assert.equal(step4.snapshot.activeSeconds, Math.floor(expectedActiveAfterStep4 / 1000));

    // 2. Paste / import spike (> 80 chars) & bulk delete (< -80 chars) are filtered without polluting speed, peak, or today netWords
    const pasteJump = PASTE_SPIKE_THRESHOLD + 120;
    const pasteStep = recordTypingProgress(
      tracker,
      today,
      'proj::chap-1',
      145 + pasteJump,
      t0 + 40_000
    );
    tracker = pasteStep.tracker;
    today = pasteStep.today;
    assert.equal(pasteStep.isPasteOrImport, true);
    assert.equal(pasteStep.changed, false);
    assert.equal(tracker.lastWordCount, 145 + pasteJump);
    assert.equal(today.netWords, 45);
    assert.equal(tracker.peakSpeedPerHour, expectedSpeedStep3);

    const bulkDeleteStep = recordTypingProgress(
      tracker,
      today,
      'proj::chap-1',
      145,
      t0 + 42_000
    );
    tracker = bulkDeleteStep.tracker;
    today = bulkDeleteStep.today;
    assert.equal(bulkDeleteStep.isBulkDelete, true);
    assert.equal(bulkDeleteStep.changed, false);
    assert.equal(tracker.lastWordCount, 145);
    assert.equal(today.netWords, 45);

    // 3. Idle > 15s exits active typing; idle > 60s pauses active timer and drops live speed to 0
    const lastAct = tracker.lastActivityMs; // t0 + 36_000
    const graceExpiredSnap = computeSpeedSnapshot(
      tracker,
      today,
      lastAct + ACTIVE_TYPING_GRACE_MS + 5_000
    );
    assert.equal(graceExpiredSnap.isActivelyTyping, false);
    assert.ok(graceExpiredSnap.speedPerHour > 0);
    assert.ok(graceExpiredSnap.speedPerHour < step4.snapshot.speedPerHour);

    const idlePausedSnap = computeSpeedSnapshot(
      tracker,
      today,
      lastAct + IDLE_PAUSE_MS + 5_000
    );
    assert.equal(idlePausedSnap.isActivelyTyping, false);
    assert.equal(idlePausedSnap.speedPerHour, 0);

    // Resuming after a 2-minute idle break only adds WARMUP_ACTIVE_MS, never the 120s idle gap
    const activeBeforeResume = today.activeMs;
    const resumeStep = recordTypingProgress(
      tracker,
      today,
      'proj::chap-1',
      150,
      lastAct + 120_000
    );
    tracker = resumeStep.tracker;
    today = resumeStep.today;
    assert.equal(today.activeMs, activeBeforeResume + WARMUP_ACTIVE_MS);
    assert.equal(today.netWords, 50);
    assert.equal(resumeStep.snapshot.isActivelyTyping, true);

    // 4. resetTrackerChapter switching chapters produces zero fake word delta or speed
    const prevNetWords = today.netWords;
    const prevPeak = tracker.peakSpeedPerHour;
    const prevActive = today.activeMs;
    tracker = resetTrackerChapter(tracker, 'proj::chap-2', 2500, lastAct + 121_000);
    assert.equal(tracker.lastChapterKey, 'proj::chap-2');
    assert.equal(tracker.lastWordCount, 2500);
    const afterResetNoop = recordTypingProgress(
      tracker,
      today,
      'proj::chap-2',
      2500,
      lastAct + 122_000
    );
    assert.equal(afterResetNoop.changed, false);
    assert.equal(afterResetNoop.delta, 0);
    assert.equal(afterResetNoop.today.netWords, prevNetWords);
    assert.equal(afterResetNoop.today.activeMs, prevActive);
    assert.equal(afterResetNoop.tracker.peakSpeedPerHour, prevPeak);

    // Direct implicit chapter switch inside recordTypingProgress also resets cleanly without counting jump
    const implicitSwitch = recordTypingProgress(
      tracker,
      today,
      'proj::chap-3',
      4200,
      lastAct + 123_000
    );
    assert.equal(implicitSwitch.isChapterReset, true);
    assert.equal(implicitSwitch.changed, false);
    assert.equal(implicitSwitch.today.netWords, prevNetWords);
    assert.equal(implicitSwitch.tracker.lastWordCount, 4200);

    // 5. Backspace / revision never pushes today.netWords below 0
    let editTracker = createTypingSpeedTracker('proj::chap-edit', 500, 0);
    let editToday = createEmptyTodayProgress(t0);
    const del1 = recordTypingProgress(editTracker, editToday, 'proj::chap-edit', 490, t0 + 1_000);
    editTracker = del1.tracker;
    editToday = del1.today;
    assert.equal(del1.delta, -10);
    assert.equal(editToday.netWords, 0);

    const add1 = recordTypingProgress(editTracker, editToday, 'proj::chap-edit', 496, t0 + 4_000);
    editTracker = add1.tracker;
    editToday = add1.today;
    assert.equal(editToday.netWords, 6);

    const del2 = recordTypingProgress(editTracker, editToday, 'proj::chap-edit', 476, t0 + 8_000);
    editTracker = del2.tracker;
    editToday = del2.today;
    assert.equal(editToday.netWords, 0);

    // 6. Midnight rollover auto-reset & Vault storage load/save round-trip persistence
    const day1 = new Date(2026, 4, 10, 23, 55, 0, 0).getTime();
    const day2 = new Date(2026, 4, 11, 0, 2, 0, 0).getTime();
    const day1Key = getLocalDateKey(day1);
    const day2Key = getLocalDateKey(day2);
    assert.equal(day1Key, '2026-05-10');
    assert.equal(day2Key, '2026-05-11');

    const savedDay1 = {
      date: day1Key,
      netWords: 1850,
      activeMs: 1_800_000,
      peakSpeedPerHour: 3200,
    };
    saveTodayWritingProgress(savedDay1);
    assert.deepEqual(loadTodayWritingProgress(day1), savedDay1);

    // Loading on next day auto-resets cleanly
    assert.deepEqual(loadTodayWritingProgress(day2), {
      date: day2Key,
      netWords: 0,
      activeMs: 0,
      peakSpeedPerHour: 0,
    });

    // Computing snapshot & typing across midnight resets prior day's stats and tracks new day fresh
    const day1Tracker = createTypingSpeedTracker('proj::chap-night', 1000, 3200);
    const midnightSnap = computeSpeedSnapshot(day1Tracker, savedDay1, day2);
    assert.equal(midnightSnap.speedPerHour, 0);
    assert.equal(midnightSnap.avgSpeedPerHour, 0);
    assert.equal(midnightSnap.peakSpeedPerHour, 0);
    assert.equal(midnightSnap.activeSeconds, 0);

    const newDayStep = recordTypingProgress(
      day1Tracker,
      savedDay1,
      'proj::chap-night',
      1012,
      day2
    );
    assert.equal(newDayStep.today.date, day2Key);
    assert.equal(newDayStep.today.netWords, 12);
    assert.equal(newDayStep.today.activeMs, WARMUP_ACTIVE_MS);
    assert.equal(newDayStep.snapshot.isActivelyTyping, true);
  } finally {
    removeVaultStorage(TODAY_WRITING_STORAGE_KEY);
  }
});

test('worldStateChanges mutations, schema normalization, cascade delete, and trash restore work end-to-end', () => {
  const base = createBlankNovel();
  base.acts = [{ id: 'a1', name: '第一卷', timeframe: '', order: 0, description: '' }];
  base.tracks = [{ id: 't1', name: '主线', color: '#2B4C7E', order: 0, description: '' }];
  base.worldEntries = [
    {
      id: 'w1',
      title: '青铜怀表',
      category: '物品',
      summary: '神秘怀表',
      details: '',
      attributes: [],
      tags: [],
    },
    {
      id: 'w2',
      title: '静音钟室',
      category: '地点',
      summary: '真空密室',
      details: '',
      attributes: [],
      tags: [],
    },
  ];
  const scene = createPlotCardEntity(base, { id: 'p1', title: '开篇', actId: 'a1', trackId: 't1' });
  const sceneId = scene.id;
  let d = mutateAddPlotCard(base, scene);

  // Add auto-links worldId
  d = mutateAddSceneWorldStateChange(d, sceneId, 'w1', '能力', '倒转激活');
  assert.deepEqual(d.plotCards[0].worldIds, ['w1']);
  assert.equal(d.plotCards[0].worldStateChanges?.length, 1);
  const wscId = d.plotCards[0].worldStateChanges![0].id;

  // Update
  d = mutateUpdateSceneWorldStateChange(d, sceneId, wscId, { detail: '倒转并显现[[静音钟室]]图纸' });
  assert.equal(d.plotCards[0].worldStateChanges![0].detail, '倒转并显现[[静音钟室]]图纸');

  // Schema normalization strips legacy [[...]] and drops invalid items
  const normalized = validateAndNormalizeNovelData({
    ...d,
    plotCards: [
      {
        ...d.plotCards[0],
        worldStateChanges: [
          ...d.plotCards[0].worldStateChanges!,
          { id: 'bad', worldId: '', detail: 'invalid' },
        ],
      },
    ],
  });
  assert.equal(normalized.plotCards[0].worldStateChanges?.length, 1);
  assert.equal(normalized.plotCards[0].worldStateChanges![0].detail, '倒转并显现静音钟室图纸');

  // Trash extract & restore reattaches worldStateChanges
  const extracted = extractWorldEntryForTrash(normalized, 'w1', 'main');
  assert.ok(extracted);
  assert.deepEqual(extracted.nextData.plotCards[0].worldIds, []);
  assert.deepEqual(extracted.nextData.plotCards[0].worldStateChanges, []);
  assert.equal(extracted.record.detached.worldStateChanges?.length, 1);

  const restored = restoreBookRecord(extracted.nextData, extracted.record);
  assert.ok(restored.nextData.plotCards[0].worldIds.includes('w1'));
  assert.equal(restored.nextData.plotCards[0].worldStateChanges?.length, 1);
  assert.equal(restored.nextData.plotCards[0].worldStateChanges![0].worldId, 'w1');

  // Cascade delete & single-item delete
  let afterDel = mutateAddSceneWorldStateChange(restored.nextData, sceneId, 'w2', '状态', '开启');
  assert.equal(afterDel.plotCards[0].worldStateChanges?.length, 2);
  afterDel = mutateDeleteWorldEntry(afterDel, 'w1');
  assert.equal(afterDel.plotCards[0].worldStateChanges?.length, 1);
  assert.equal(afterDel.plotCards[0].worldStateChanges![0].worldId, 'w2');
  const w2ChangeId = afterDel.plotCards[0].worldStateChanges![0].id;
  afterDel = mutateDeleteSceneWorldStateChange(afterDel, sceneId, w2ChangeId);
  assert.deepEqual(afterDel.plotCards[0].worldStateChanges, []);
});
