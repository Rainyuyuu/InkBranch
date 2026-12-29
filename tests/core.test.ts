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
  clearHostBridges,
  flushRegisteredHostHandlers,
  getHostAPI,
  registerBeforeUnloadFlush,
  setHostBridges,
} from '../src/lib/hostBridge';
import { resolveLocale } from '../src/lib/i18n';
import { makeId } from '../src/lib/id';
import {
  computeForeshadowingStats,
  generatePreWritingChecklistMarkdown,
  generateStoryBibleMarkdown,
} from '../src/lib/markdownExport';
import { MemoryVaultAdapter } from '../src/lib/memoryVaultAdapter';
import {
  NOVEL_DATA_TOP_LEVEL_KEYS,
  validateAndNormalizeNovelData,
} from '../src/lib/novelSchema';
import { semanticMergeNovelData } from '../src/lib/semanticMerge';
import { removeVaultStorage } from '../src/lib/storage';
import {
  analyzeForeshadowing,
  formatSceneOutlineForWriting,
  isSceneUnassigned,
} from '../src/lib/storyAnalytics';
import {
  buildVariantGroupMap,
  computeInlineTextDiff,
  getVariantGroupMembers,
} from '../src/lib/textDiff';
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
  mutateAddTrack,
  mutateAssignSceneToChapter,
  mutateCreateSceneVariant,
  mutateDeleteAct,
  mutateDeleteCanvasFrame,
  mutateDeleteCharacter,
  mutateDeletePlotCard,
  mutateDeleteTrack,
  mutateLinkSceneAsVariant,
  mutateMoveAct,
  mutateMoveSceneBetweenChapters,
  mutateMoveTrack,
  mutateRemoveSceneFromChapter,
  mutateReorderChapterToIndex,
  mutateReorderSceneInChapter,
  mutateUnlinkSceneVariant,
  mutateUpdateCanvasFrame,
} from '../src/store/novelMutations';
import {
  HISTORY_COALESCE_MS,
  HISTORY_MAX_ENTRIES,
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
      (c) => c.field === 'sceneIds' && c.label === 'Scene count' && c.after === '1 scene(s)'
    )
  );
  assert.ok(
    enChapChanges.some(
      (c) => c.field === 'draft' && c.label === 'Outline / draft' && c.after === '6 chars'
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
    zhChapChanges.some((c) => c.field === 'sceneIds' && c.label === '包含场景数' && c.after === '1 场')
  );
  assert.ok(
    zhChapChanges.some((c) => c.field === 'draft' && c.label === '细纲/正文草稿' && c.after === '6 字')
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
