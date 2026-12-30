import assert from 'node:assert/strict';
import test from 'node:test';
import { createBlankNovel } from '../src/data/demoNovel';
import {
  computeChapterManuscriptMeta,
  computeSemanticDiff,
} from '../src/lib/diffEngine';
import { splitFrontmatter } from '../src/lib/frontmatter';
import { computeParagraphAwareTextDiff } from '../src/lib/textDiff';
import type { Chapter, NovelData, PlotCard } from '../src/types/novel';

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function makeScene(id: string, title: string, actId: string, trackId: string, order: number): PlotCard {
  return {
    id,
    title,
    summary: `${title}概要`,
    beats: [],
    notes: '',
    actId,
    trackId,
    order,
    timeLabel: '',
    status: 'draft',
    characterIds: [],
    worldIds: [],
    tags: [],
    position: { x: order * 120, y: 100 },
  };
}

function createNovelWithChapters(): NovelData {
  const novel = createBlankNovel('分支正文差异测试');
  const act1 = novel.acts[0].id;
  const act2 = novel.acts[1].id;
  const track1 = novel.tracks[0].id;

  novel.acts[0].name = '第一卷·起雾';
  novel.acts[1].name = '第二卷·破局';

  novel.plotCards = [
    makeScene('s-1', '港口夜遇', act1, track1, 0),
    makeScene('s-2', '钟楼失窃', act1, track1, 1),
    makeScene('s-3', '地窖对峙', act2, track1, 2),
    makeScene('s-4', '雾散黎明', act2, track1, 3),
  ];

  const baseChapter: Chapter = {
    id: 'ch-1',
    title: '第一章 雨夜钟声',
    order: 0,
    actId: act1,
    sceneIds: ['s-1', 's-2'],
    status: 'draft',
    notes: '开篇建立悬疑氛围',
    linkedNotePath: 'Drafts/ch-1.md',
    targetWords: 3000,
  };
  novel.chapters = [baseChapter];
  return novel;
}

test('computeSemanticDiff identifies shared manuscript relation when both branches point to the same linkedNotePath', () => {
  const base = createNovelWithChapters();
  const identical = clone(base);

  const noDiff = computeSemanticDiff(base, identical, 'zh');
  assert.equal(noDiff.chapters.modified.length, 0);
  assert.equal(noDiff.totalChanges, 0);

  const compare = clone(base);
  compare.chapters![0].notes = '强化主角心理描写';

  const diff = computeSemanticDiff(base, compare, 'zh');
  assert.equal(diff.chapters.modified.length, 1);
  const mod = diff.chapters.modified[0];
  assert.equal(mod.id, 'ch-1');
  assert.equal(mod.chapterManuscriptMeta.relation, 'shared');
  assert.equal(mod.chapterManuscriptMeta.fromPath, 'Drafts/ch-1.md');
  assert.equal(mod.chapterManuscriptMeta.toPath, 'Drafts/ch-1.md');
  assert.equal(mod.chapterManuscriptMeta.fromGitId, 'ch-1');
  assert.equal(mod.chapterManuscriptMeta.toGitId, 'ch-1');
  assert.equal(diff.chapters.manuscriptMetaById['ch-1'].relation, 'shared');
  assert.ok(!mod.changes.some((c) => c.field === 'linkedNotePath'));
});

test('computeSemanticDiff detects diverged manuscript even when title and notes are unchanged', () => {
  const base = createNovelWithChapters();
  const compare = clone(base);

  // Only fork linkedNotePath and manuscriptGitId without touching title/notes/scenes
  compare.chapters![0].linkedNotePath = 'Drafts/ch-1-dark-branch.md';
  compare.chapters![0].manuscriptGitId = 'ch-1-git-dark';

  const diff = computeSemanticDiff(base, compare, 'zh');
  assert.equal(diff.totalChanges, 1);
  assert.equal(diff.chapters.modified.length, 1);

  const mod = diff.chapters.modified[0];
  assert.equal(mod.chapterManuscriptMeta.relation, 'diverged');
  assert.equal(mod.chapterManuscriptMeta.fromPath, 'Drafts/ch-1.md');
  assert.equal(mod.chapterManuscriptMeta.toPath, 'Drafts/ch-1-dark-branch.md');
  assert.equal(mod.chapterManuscriptMeta.fromGitId, 'ch-1');
  assert.equal(mod.chapterManuscriptMeta.toGitId, 'ch-1-git-dark');

  const pathChange = mod.changes.find((c) => c.field === 'linkedNotePath');
  assert.ok(pathChange, 'linkedNotePath diff must be reported');
  assert.equal(pathChange.before, 'Drafts/ch-1.md');
  assert.equal(pathChange.after, 'Drafts/ch-1-dark-branch.md');

  const gitChange = mod.changes.find((c) => c.field === 'manuscriptGitId');
  assert.ok(gitChange, 'manuscriptGitId diff must be reported');
  assert.ok(gitChange.before.includes('ch-1'));
  assert.equal(gitChange.after, 'ch-1-git-dark');

  // Even if ONLY manuscriptGitId changes while linkedNotePath stays the same, it must still be detected
  const gitOnly = clone(base);
  gitOnly.chapters![0].manuscriptGitId = 'ch-1-alt-repo';
  const gitOnlyDiff = computeSemanticDiff(base, gitOnly, 'zh');
  assert.equal(gitOnlyDiff.chapters.modified.length, 1);
  assert.equal(gitOnlyDiff.chapters.modified[0].chapterManuscriptMeta.relation, 'shared');
  assert.ok(gitOnlyDiff.chapters.modified[0].changes.some((c) => c.field === 'manuscriptGitId'));
});

test('computeSemanticDiff classifies added-only, removed-only, and unbound manuscript relations accurately', () => {
  const base = createNovelWithChapters();
  base.chapters!.push(
    {
      id: 'ch-removed',
      title: '第二章 仅基准线保留',
      order: 1,
      sceneIds: ['s-3'],
      status: 'draft',
      notes: '',
      linkedNotePath: 'Drafts/ch-removed.md',
      manuscriptGitId: 'git-removed',
    },
    {
      id: 'ch-bind-added',
      title: '第三章 后绑定正文',
      order: 2,
      sceneIds: [],
      status: 'idea',
      notes: '',
    },
    {
      id: 'ch-bind-removed',
      title: '第四章 解绑正文',
      order: 3,
      sceneIds: [],
      status: 'draft',
      notes: '',
      linkedNotePath: 'Drafts/ch-unbind.md',
    },
    {
      id: 'ch-unbound',
      title: '第五章 纯大纲章节',
      order: 4,
      sceneIds: [],
      status: 'idea',
      notes: '旧备注',
    }
  );

  const compare = clone(base);
  // Remove ch-removed
  compare.chapters = compare.chapters!.filter((c) => c.id !== 'ch-removed');
  // Add brand new chapter with linkedNotePath
  compare.chapters.push({
    id: 'ch-added',
    title: '第六章 支线新增章',
    order: 5,
    sceneIds: ['s-4'],
    status: 'draft',
    notes: '',
    linkedNotePath: 'Drafts/ch-added.md',
  });
  // Bind path on ch-bind-added
  compare.chapters.find((c) => c.id === 'ch-bind-added')!.linkedNotePath =
    'Drafts/ch-bind-added.md';
  // Unbind path on ch-bind-removed
  delete compare.chapters.find((c) => c.id === 'ch-bind-removed')!.linkedNotePath;
  // Modify notes on ch-unbound while keeping both sides unbound
  compare.chapters.find((c) => c.id === 'ch-unbound')!.notes = '新备注';

  const diff = computeSemanticDiff(base, compare, 'zh');

  assert.equal(diff.chapters.added.length, 1);
  assert.equal(diff.chapters.added[0].id, 'ch-added');
  assert.equal(diff.chapters.manuscriptMetaById['ch-added'].relation, 'added-only');
  assert.equal(diff.chapters.manuscriptMetaById['ch-added'].toPath, 'Drafts/ch-added.md');
  assert.equal(diff.chapters.manuscriptMetaById['ch-added'].toGitId, 'ch-added');

  assert.equal(diff.chapters.removed.length, 1);
  assert.equal(diff.chapters.removed[0].id, 'ch-removed');
  assert.equal(diff.chapters.manuscriptMetaById['ch-removed'].relation, 'removed-only');
  assert.equal(diff.chapters.manuscriptMetaById['ch-removed'].fromPath, 'Drafts/ch-removed.md');
  assert.equal(diff.chapters.manuscriptMetaById['ch-removed'].fromGitId, 'git-removed');

  const bindAddedMod = diff.chapters.modified.find((m) => m.id === 'ch-bind-added');
  assert.ok(bindAddedMod);
  assert.equal(bindAddedMod.chapterManuscriptMeta.relation, 'added-only');
  assert.equal(bindAddedMod.chapterManuscriptMeta.toPath, 'Drafts/ch-bind-added.md');

  const bindRemovedMod = diff.chapters.modified.find((m) => m.id === 'ch-bind-removed');
  assert.ok(bindRemovedMod);
  assert.equal(bindRemovedMod.chapterManuscriptMeta.relation, 'removed-only');
  assert.equal(bindRemovedMod.chapterManuscriptMeta.fromPath, 'Drafts/ch-unbind.md');

  const unboundMod = diff.chapters.modified.find((m) => m.id === 'ch-unbound');
  assert.ok(unboundMod);
  assert.equal(unboundMod.chapterManuscriptMeta.relation, 'unbound');

  // Verify backslash normalization doesn't falsely mark shared path as diverged
  const normMeta = computeChapterManuscriptMeta(
    { ...base.chapters![0], linkedNotePath: 'Drafts\\ch-1.md' },
    { ...base.chapters![0], linkedNotePath: 'Drafts/ch-1.md' }
  );
  assert.equal(normMeta.relation, 'shared');
});

test('computeSemanticDiff lists added, removed, and reordered scene titles in chapter sceneIds diff', () => {
  const base = createNovelWithChapters();

  // 1. Pure reorder (same scene count, different order)
  const reordered = clone(base);
  reordered.chapters![0].sceneIds = ['s-2', 's-1'];
  const reorderDiff = computeSemanticDiff(base, reordered, 'zh');
  assert.equal(reorderDiff.chapters.modified.length, 1);
  const reorderField = reorderDiff.chapters.modified[0].changes.find((c) => c.field === 'sceneIds');
  assert.ok(reorderField, 'Pure scene reorder must be detected');
  assert.ok(reorderField.before.includes('港口夜遇 → 钟楼失窃'));
  assert.ok(reorderField.after.includes('钟楼失窃 → 港口夜遇'));
  assert.ok(reorderField.after.includes('重排'));

  // 2. Add + remove + reorder simultaneously
  const mixed = clone(base);
  mixed.chapters![0].sceneIds = ['s-2', 's-3', 's-4']; // removed s-1, added s-3 & s-4
  const mixedDiff = computeSemanticDiff(base, mixed, 'zh');
  const mixedField = mixedDiff.chapters.modified[0].changes.find((c) => c.field === 'sceneIds');
  assert.ok(mixedField);
  assert.ok(mixedField.before.includes('移除：港口夜遇'));
  assert.ok(mixedField.after.includes('新增：地窖对峙、雾散黎明'));

  // 3. English locale output
  const mixedEnDiff = computeSemanticDiff(base, mixed, 'en');
  const mixedEnField = mixedEnDiff.chapters.modified[0].changes.find((c) => c.field === 'sceneIds');
  assert.ok(mixedEnField);
  assert.ok(mixedEnField.before.includes('Removed: 港口夜遇'));
  assert.ok(mixedEnField.after.includes('Added: 地窖对峙, 雾散黎明'));
});

test('computeSemanticDiff detects chapter targetWords and actId changes with readable act names', () => {
  const base = createNovelWithChapters();
  const compare = clone(base);

  compare.chapters![0].targetWords = 4500;
  compare.chapters![0].actId = compare.acts[1].id;

  const diff = computeSemanticDiff(base, compare, 'zh');
  assert.equal(diff.chapters.modified.length, 1);
  const changes = diff.chapters.modified[0].changes;

  const targetChange = changes.find((c) => c.field === 'targetWords');
  assert.ok(targetChange, 'targetWords change must be detected');
  assert.equal(targetChange.before, '3,000 字');
  assert.equal(targetChange.after, '4,500 字');

  const actChange = changes.find((c) => c.field === 'actId');
  assert.ok(actChange, 'actId change must be detected');
  assert.equal(actChange.before, '第一卷·起雾');
  assert.equal(actChange.after, '第二卷·破局');
});

test('L3 manuscript diff helper strips YAML frontmatter before computing paragraph diff', () => {
  const rawLeft = [
    '---',
    'inkbranch_chapter: "ch-1"',
    'branch: "main"',
    '---',
    '',
    '雨点敲打在钟楼青铜檐角。',
    '沈砚推开铁门，看见桌上留着半张船票。',
    '旧版结尾段落。',
  ].join('\n');

  const rawRight = [
    '---',
    'inkbranch_chapter: "ch-1"',
    'branch: "dark-route"',
    '---',
    '',
    '雨点敲打在钟楼青铜檐角。',
    '沈砚推开铁门，看见桌上留着一把染血钥匙。',
    '暗线新增的伏笔段落。',
  ].join('\n');

  const leftBody = splitFrontmatter(rawLeft).body;
  const rightBody = splitFrontmatter(rawRight).body;

  assert.ok(!leftBody.includes('inkbranch_chapter'));
  assert.ok(!rightBody.includes('dark-route'));

  const diffRes = computeParagraphAwareTextDiff(leftBody, rightBody);
  assert.equal(diffRes.identical, false);
  assert.equal(diffRes.equalBlocks, 1);
  assert.ok(diffRes.changedBlocks >= 1);
});
