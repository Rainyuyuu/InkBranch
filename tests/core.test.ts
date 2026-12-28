import assert from 'node:assert/strict';
import test from 'node:test';
import { VaultInspirations } from '../obsidian/vaultInspirations';
import { VaultMiniGit, type VaultAdapterLike } from '../obsidian/vaultMiniGit';
import { createBlankNovel } from '../src/data/demoNovel';
import {
  computePinchTransform,
  createPinchAnchor,
  findCardAtWorldPoint,
} from '../src/lib/canvasTouch';
import { computeSemanticDiff } from '../src/lib/diffEngine';
import { parseObsidianDropPayload } from '../src/lib/dropParser';
import { resolveLocale } from '../src/lib/i18n';
import { makeId } from '../src/lib/id';
import {
  computeForeshadowingStats,
  generatePreWritingChecklistMarkdown,
  generateStoryBibleMarkdown,
} from '../src/lib/markdownExport';
import {
  NOVEL_DATA_TOP_LEVEL_KEYS,
  validateAndNormalizeNovelData,
} from '../src/lib/novelSchema';
import { semanticMergeNovelData } from '../src/lib/semanticMerge';
import {
  analyzeForeshadowing,
  formatSceneOutlineForWriting,
  isSceneUnassigned,
} from '../src/lib/storyAnalytics';
import type { NovelData } from '../src/types/novel';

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
