import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { performance } from 'node:perf_hooks';
import { build } from 'esbuild';

const ROOT = process.cwd();

async function benchBundleAndStartup() {
  console.log('\n=== 1. OBSIDIAN BUNDLE & STARTUP ===');
  const mainPath = path.join(ROOT, 'release', 'obsidian-inkbranch', 'main.js');
  const cssPath = path.join(ROOT, 'release', 'obsidian-inkbranch', 'styles.css');
  if (fs.existsSync(mainPath)) {
    const code = fs.readFileSync(mainPath, 'utf8');
    const mainKb = (Buffer.byteLength(code, 'utf8') / 1024).toFixed(1);
    const cssKb = fs.existsSync(cssPath)
      ? (fs.statSync(cssPath).size / 1024).toFixed(1)
      : 'N/A';
    const t0 = performance.now();
    const script = new vm.Script(code, { filename: 'main.js' });
    const t1 = performance.now();
    const fakeObsidian = {
      ItemView: class {},
      Plugin: class {},
      PluginSettingTab: class {},
      Setting: class {},
      TFile: class {},
      Notice: class {},
      normalizePath: (s) => s,
    };
    const mod = { exports: {} };
    const ctx = vm.createContext({
      module: mod,
      exports: mod.exports,
      require: (id) => {
        if (id === 'obsidian') return fakeObsidian;
        throw new Error(`unexpected require ${id}`);
      },
      window: { addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout, innerWidth: 1440 },
      document: { body: { classList: { contains: () => false } }, documentElement: { dataset: {}, style: { setProperty() {} } } },
      navigator: { language: 'zh-CN', userAgent: '' },
      localStorage: { getItem: () => null, setItem() {}, removeItem(){} },
      console, setTimeout, clearTimeout, performance, URL, Blob, TextEncoder, TextDecoder, Intl,
      Map, Set, WeakMap, Promise, Object, Array, String, Number, Boolean, RegExp, Date, Math, JSON,
      Error, TypeError, Symbol, Uint8Array, ArrayBuffer, atob, btoa,
    });
    script.runInContext(ctx);
    const t2 = performance.now();
    console.log(`main.js size:                 ${mainKb} KB`);
    console.log(`styles.css size:              ${cssKb} KB`);
    console.log(`V8 parse + compile:           ${(t1 - t0).toFixed(2)} ms`);
    console.log(`Top-level eval:               ${(t2 - t1).toFixed(2)} ms`);
    console.log(`Total sync require():         ${(t2 - t0).toFixed(2)} ms`);
  } else {
    console.log('release/obsidian-inkbranch/main.js not found — run npm run build:obsidian first');
  }

  console.log('\n=== 2. NAME GENERATOR LAZY EVAL ===');
  for (const [label, entry, initExpr] of [
    ['nameGeneratorData.ts', 'src/lib/nameGeneratorData.ts', 'mod.exports.getNameGeneratorCorpus()'],
    ['nameGenerator.ts', 'src/lib/nameGenerator.ts', 'mod.exports.generateCharacterNames({ genres: ["modern"], count: 5 })'],
  ]) {
    const r = await build({
      entryPoints: [path.join(ROOT, entry)],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      write: false,
    });
    const mod = { exports: {} };
    const t0 = performance.now();
    new Function('exports', 'require', 'module', r.outputFiles[0].text)(mod.exports, () => ({}), mod);
    const t1 = performance.now();
    let initMs = 0;
    try {
      const ti0 = performance.now();
      new Function('mod', `return ${initExpr};`)(mod);
      initMs = performance.now() - ti0;
    } catch {
      initMs = -1;
    }
    console.log(
      `${label.padEnd(26)} top-level=${(t1 - t0).toFixed(2).padStart(6)} ms  first-call=${initMs >= 0 ? initMs.toFixed(2).padStart(6) + ' ms' : '   n/a'}`
    );
  }
}

async function benchMillionWordEngines() {
  console.log('\n=== 3. MILLION-WORD NOVEL ENGINE BENCHMARKS ===');
  const harness = `
import { validateAndNormalizeNovelData } from './src/lib/novelSchema';
import { getStoryAnalyticsIndex, analyzeChapterContinuity } from './src/lib/storyAnalytics';
import { computeStoryTimelineSnapshot } from './src/lib/storyTimelineSnapshot';
import { computeRoutedEdges, CARD_W, CARD_LAYOUT_H } from './src/components/canvas/canvasGeometry';
import { computeObstacleAwareEdgeGeometry, CHAR_NODE_W, CHAR_NODE_H } from './src/lib/characterGraphLayout';
import { semanticMergeNovelData } from './src/lib/semanticMerge';
import { compileEntityUnderlineMatcher, segmentManuscriptForUnderlines } from './src/lib/manuscriptHighlight';
import { scanManuscriptEntities } from './src/lib/manuscriptScanner';

function makeMillionWordNovel() {
  const acts = Array.from({ length: 10 }, (_, i) => ({
    id: 'act_' + i, name: '第' + (i + 1) + '卷', timeframe: '第' + (i + 1) + '年', order: i, description: '卷简介'.repeat(10),
  }));
  const tracks = Array.from({ length: 8 }, (_, i) => ({
    id: 'trk_' + i, name: '线索' + (i + 1), color: '#2B4C7E', order: i, description: '',
  }));
  const characters = Array.from({ length: 180 }, (_, i) => ({
    id: 'char_' + i,
    name: '角色名' + i + '号',
    alias: '外号' + i + ', 小' + i,
    role: i < 10 ? '主角' : '配角',
    color: '#2B4C7E',
    archetype: '孤勇者',
    age: '25',
    faction: '势力' + (i % 12),
    summary: '人物小传背景描述'.repeat(15),
    motivation: '核心动机描述'.repeat(5),
    flaw: '缺陷'.repeat(4),
    arc: '人物弧光'.repeat(8),
    fateInBranch: '主线结局',
    notes: '作者备注'.repeat(10),
    tags: ['标签A', '标签B'],
    position: { x: (i % 15) * 260, y: Math.floor(i / 15) * 180 },
  }));
  const worldEntries = Array.from({ length: 150 }, (_, i) => ({
    id: 'world_' + i,
    title: '世界词条' + i + '号',
    category: ['地理', '功法', '势力', '器物', '历史'][i % 5],
    summary: '词条概要'.repeat(12),
    details: '详细设定说明'.repeat(25),
    attributes: [{ key: '等级', value: 'S' }],
    tags: ['设定'],
  }));
  const plotCards = Array.from({ length: 800 }, (_, i) => ({
    id: 'plot_' + i,
    title: '场景卡标题第' + (i + 1) + '幕',
    summary: '这是一段长篇小说场景的详细剧情梗概与冲突描述。'.repeat(6),
    beats: ['开场铺垫桥段描述', '冲突升级交锋描写', '反转与钩子收尾'],
    notes: '场景写作备注'.repeat(5),
    actId: 'act_' + Math.floor(i / 80),
    trackId: 'trk_' + (i % 8),
    order: i % 80,
    timeLabel: '第' + (i + 1) + '日',
    status: i < 500 ? 'locked' : 'draft',
    tension: (i % 5) + 1,
    characterIds: ['char_' + (i % 180), 'char_' + ((i + 1) % 180), 'char_' + ((i + 7) % 180)],
    worldIds: ['world_' + (i % 150), 'world_' + ((i + 3) % 150)],
    tags: ['主线', '冲突'],
    stateChanges: i % 2 === 0 ? [{ id: 'sc_' + i, characterId: 'char_' + (i % 180), category: '境界', detail: '突破第' + i + '重' }] : [],
    worldStateChanges: i % 3 === 0 ? [{ id: 'wsc_' + i, worldId: 'world_' + (i % 150), category: '状态', detail: '异变第' + i }] : [],
    position: { x: (i % 25) * 320, y: Math.floor(i / 25) * 240 },
  }));
  const plotEdges = Array.from({ length: 600 }, (_, i) => ({
    id: 'edge_' + i,
    sourceId: 'plot_' + i,
    targetId: 'plot_' + (i + 1 + (i % 3)),
    label: i % 3 === 0 ? '因果推动' : '',
    color: '#2B4C7E',
  }));
  const chapters = Array.from({ length: 400 }, (_, i) => ({
    id: 'ch_' + i,
    title: '第' + (i + 1) + '章 风起云涌',
    order: i,
    actId: 'act_' + Math.floor(i / 40),
    sceneIds: ['plot_' + (i * 2), 'plot_' + (i * 2 + 1)],
    status: i < 300 ? 'locked' : 'draft',
    notes: '本章写作要点'.repeat(4),
    hook: '章末留白悬念钩子',
    linkedNotePath: '小说正文/百万字测试/第' + (i + 1) + '章.md',
    targetWords: 3000,
  }));
  const relations = Array.from({ length: 250 }, (_, i) => ({
    id: 'rel_' + i,
    sourceId: 'char_' + (i % 180),
    targetId: 'char_' + ((i * 7 + 3) % 180),
    label: '师徒/宿敌',
    color: '#B84333',
    description: '关系说明',
  }));
  const foreshadowings = Array.from({ length: 80 }, (_, i) => ({
    id: 'fore_' + i,
    title: '伏笔线索' + i,
    summary: '伏笔概要'.repeat(5),
    status: i < 50 ? 'resolved' : 'open',
    color: '#B84333',
    authorNote: '回收说明',
    milestones: [
      { id: 'fm_' + i + '_1', sceneId: 'plot_' + (i * 3), kind: 'plant', note: '埋下伏笔' },
      { id: 'fm_' + i + '_2', sceneId: 'plot_' + (i * 5 + 100), kind: 'hint', note: '中途暗示' },
      ...(i < 50 ? [{ id: 'fm_' + i + '_3', sceneId: 'plot_' + Math.min(799, i * 8 + 250), kind: 'payoff', note: '回收揭晓' }] : []),
    ],
  }));
  return {
    schemaVersion: 1,
    meta: { id: 'book_1m', title: '百万字长篇压力测试', subtitle: '', author: '测试', genre: '玄幻', logline: '测试', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
    acts, tracks, plotCards, plotEdges, chapters, foreshadowings, characters, relations, worldEntries, canvasFrames: [], factionRelations: [],
  };
}

function bench(name, fn) {
  const t0 = performance.now();
  const res = fn();
  const t1 = performance.now();
  console.log(name.padEnd(54) + (t1 - t0).toFixed(2).padStart(8) + ' ms');
  return res;
}

const novel = makeMillionWordNovel();
const json = JSON.stringify(novel);
console.log('working.json size:'.padEnd(54) + (json.length / 1024).toFixed(1).padStart(8) + ' KB');

const parsed = JSON.parse(json);
bench('validateAndNormalizeNovelData(800p/400ch/180c)', () => validateAndNormalizeNovelData(parsed));
bench('getStoryAnalyticsIndex(cold)', () => getStoryAnalyticsIndex(novel));
bench('analyzeChapterContinuity(ch_250)', () => analyzeChapterContinuity(novel, 'ch_250'));
bench('computeStoryTimelineSnapshot(latest)', () => computeStoryTimelineSnapshot(novel, { mode: 'plot', targetId: null }));

const rectMap = new Map(novel.plotCards.map((c) => [c.id, { id: c.id, x: c.position.x, y: c.position.y, width: CARD_W, height: CARD_LAYOUT_H }]));
const rectList = Array.from(rectMap.values());
bench('computeRoutedEdges FULL (800 cards, 600 edges)', () => computeRoutedEdges(novel.plotEdges, rectMap, rectList));
bench('computeRoutedEdges FAST (800 cards, 600 edges)', () => computeRoutedEdges(novel.plotEdges, rectMap, rectList, { fastMode: true }));

const charRects = novel.characters.map((c) => ({ id: c.id, x: c.position.x, y: c.position.y, width: CHAR_NODE_W, height: CHAR_NODE_H }));
bench('CharacterGraph 250 edges FULL (180 nodes)', () => {
  const placedLabels = [];
  for (let i = 0; i < novel.relations.length; i++) {
    const r = novel.relations[i];
    const a = charRects[Number(r.sourceId.slice(5))];
    const b = charRects[Number(r.targetId.slice(5))];
    if (!a || !b || a.id === b.id) continue;
    const pad = 380 + 84;
    const minX = Math.min(a.x, b.x) - pad;
    const maxX = Math.max(a.x, b.x) + pad;
    const minY = Math.min(a.y, b.y) - pad;
    const maxY = Math.max(a.y, b.y) + pad;
    const obs = [];
    for (let j = 0; j < charRects.length; j++) {
      const o = charRects[j];
      if (o.id === a.id || o.id === b.id) continue;
      if (o.x <= maxX && o.x + o.width >= minX && o.y <= maxY && o.y + o.height >= minY) obs.push(o);
    }
    const g = computeObstacleAwareEdgeGeometry(a.x + a.width / 2, a.y + a.height / 2, b.x + b.width / 2, b.y + b.height / 2, obs, {
      pairIndex: 0, pairCount: 1, labelWidth: 84, labelHeight: 22, placedLabels,
    });
    if (g.labelRect) placedLabels.push(g.labelRect);
  }
});
bench('CharacterGraph 250 edges FAST (180 nodes)', () => {
  for (let i = 0; i < novel.relations.length; i++) {
    const r = novel.relations[i];
    const a = charRects[Number(r.sourceId.slice(5))];
    const b = charRects[Number(r.targetId.slice(5))];
    if (!a || !b || a.id === b.id) continue;
    computeObstacleAwareEdgeGeometry(a.x + a.width / 2, a.y + a.height / 2, b.x + b.width / 2, b.y + b.height / 2, [], {
      pairIndex: 0, pairCount: 1, labelWidth: 84, labelHeight: 22, fastMode: true,
    });
  }
});

const novel2 = { ...novel, plotCards: novel.plotCards.map((c, i) => (i === 100 ? { ...c, summary: c.summary + '改' } : c)) };
bench('semanticMergeNovelData(base, n1, n2)', () => semanticMergeNovelData(novel, novel, novel2));

const chapterText = '角色名0号走在世界词条0号的石板路上，远远看见角色名1号和外号2正在低声议论世界词条3号的秘密。这是一段正常的小说正文描写。'.repeat(80);
const matcher = bench('compileEntityUnderlineMatcher(180c+150w)', () => compileEntityUnderlineMatcher(novel.characters, novel.worldEntries));
bench('segmentManuscriptForUnderlines(5.5k chars)', () => segmentManuscriptForUnderlines(chapterText, matcher));
bench('scanManuscriptEntities(5.5k chars, 180c+150w)', () => scanManuscriptEntities(chapterText, novel));
`;

  const res = await build({
    stdin: { contents: harness, resolveDir: ROOT, loader: 'ts' },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
  });
  new Function('require', 'console', 'performance', res.outputFiles[0].text)(
    () => { throw new Error('unexpected require in bench'); },
    console,
    performance
  );
}

(async () => {
  await benchBundleAndStartup();
  await benchMillionWordEngines();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
