import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NAME_GENRES,
  createDefaultBookNamePrefs,
  extractSurnameForSibling,
  generateCharacterNames,
  isFamousFullName,
  loadBookNamePrefs,
  loadSavedNamePool,
  parseCustomNameBankText,
  saveBookNamePrefs,
  saveSavedNamePool,
  type NameGenreId,
  type NameGeneratorOptions,
} from '../src/lib/nameGenerator';
import { getNameGeneratorCorpus } from '../src/lib/nameGeneratorData';

const {
  BLACKLIST_EXACT_PINYIN,
  BLACKLIST_SUBSTRINGS,
  CHINESE_CHAR_POOL,
  CTHULHU_GIVEN,
  CTHULHU_SURNAMES,
  FAMOUS_FULL_NAME_BLACKLIST,
  JAPANESE_GIVEN,
  JAPANESE_SURNAMES,
  SURNAME_MAP,
  SURNAMES,
  WESTERN_GIVEN,
  WESTERN_SURNAMES,
} = getNameGeneratorCorpus();

function baseOptions(overrides: Partial<NameGeneratorOptions> = {}): NameGeneratorOptions {
  return {
    genres: ['modern'],
    fusionMode: 'mix',
    gender: 'any',
    mood: 'any',
    era: 'any',
    obscurity: 45,
    lengthMode: 'auto',
    includeAlias: false,
    fixedSurname: '',
    fixedGivenChar: '',
    fixedGivenPos: 'any',
    count: 8,
    ...overrides,
  };
}

test('姓氏总量 >= 800 且重点多音姓读音精确、剔除不雅姓', () => {
  const uniqueSurnames = new Set(SURNAMES.map((s) => s.text));
  assert.equal(uniqueSurnames.size, SURNAMES.length, '姓氏列表存在重复项');
  assert.ok(SURNAMES.length >= 800, `期望姓氏总数 >= 800，实际为 ${SURNAMES.length}`);

  const compoundCount = SURNAMES.filter((s) => s.compound).length;
  assert.ok(compoundCount >= 75, `期望复姓总数 >= 75，实际为 ${compoundCount}`);

  const expectedPolyphonic: Record<string, string> = {
    单: 'shan4',
    解: 'xie4',
    区: 'ou1',
    查: 'zha1',
    仇: 'qiu2',
    朴: 'piao2',
    任: 'ren2',
    盖: 'ge3',
    曾: 'zeng1',
    纪: 'ji3',
    乐: 'yue4',
    华: 'hua4',
    燕: 'yan1',
    柏: 'bai3',
    种: 'chong2',
    尉迟: 'yu4chi2',
    澹台: 'tan2tai2',
    单于: 'chan2yu2',
    万俟: 'mo4qi2',
    令狐: 'ling2hu2',
    长孙: 'zhang3sun1',
    乐正: 'yue4zheng4',
    陆: 'lu4',
    缪: 'miao4',
    冼: 'xian3',
    阚: 'kan4',
    那: 'na1',
    郗: 'chi1',
  };

  for (const [surname, expectedPy] of Object.entries(expectedPolyphonic)) {
    const entry = SURNAME_MAP.get(surname);
    assert.ok(entry, `缺少重点多音姓：${surname}`);
    assert.equal(entry.pinyin.join(''), expectedPy, `姓氏 ${surname} 读音错误`);
  }

  for (const bad of ['苟', '操', '乜', '丑', '尿', '屎', '死', '鬼']) {
    assert.ok(!SURNAME_MAP.has(bad), `不应包含不雅姓氏：${bad}`);
  }
});

test('中文字池去重 >= 1600 且其余题材语料规模达标', () => {
  const uniqueChars = new Set(CHINESE_CHAR_POOL.map((c) => c.char));
  assert.equal(uniqueChars.size, CHINESE_CHAR_POOL.length, '中文字池存在重复项');
  assert.ok(
    CHINESE_CHAR_POOL.length >= 1600,
    `期望中文字池 >= 1600，实际为 ${CHINESE_CHAR_POOL.length}`
  );
  assert.ok(WESTERN_SURNAMES.length >= 220, `西幻姓氏不足：${WESTERN_SURNAMES.length}`);
  assert.ok(WESTERN_GIVEN.length >= 320, `西幻名不足：${WESTERN_GIVEN.length}`);
  assert.ok(CTHULHU_SURNAMES.length >= 180, `克苏鲁姓氏不足：${CTHULHU_SURNAMES.length}`);
  assert.ok(CTHULHU_GIVEN.length >= 220, `克苏鲁名不足：${CTHULHU_GIVEN.length}`);
  assert.ok(JAPANESE_SURNAMES.length >= 260, `日系姓氏不足：${JAPANESE_SURNAMES.length}`);
  assert.ok(JAPANESE_GIVEN.length >= 280, `日系名不足：${JAPANESE_GIVEN.length}`);

  const aiFlagged = CHINESE_CHAR_POOL.filter((c) => c.aiCliche).map((c) => c.char);
  for (const ch of '砚衍渊凛烬朔曜澜漓晚星欢月深川墨璃棠绯湮'.split('')) {
    assert.ok(aiFlagged.includes(ch), `缺少 aiCliche 标记：${ch}`);
  }
});

test('9 大题材均能稳定生成 8 个不重复名字，且支持联动别名', () => {
  const genres: NameGenreId[] = NAME_GENRES.map((g) => g.id);
  assert.equal(genres.length, 9);

  for (const g of genres) {
    const res = generateCharacterNames(
      baseOptions({ genres: [g], includeAlias: true, count: 8 })
    );
    assert.equal(res.length, 8, `题材 ${g} 未能生成 8 个名字`);
    const uniqueNames = new Set(res.map((r) => r.name));
    assert.equal(uniqueNames.size, 8, `题材 ${g} 出现重复名字`);
    assert.ok(res.every((r) => Boolean(r.alias && r.alias.trim())), `题材 ${g} 未生成别名`);
  }
});

test('双题材 mix 与 splice 跨界拼接均正常工作', () => {
  const mixed = generateCharacterNames(
    baseOptions({
      genres: ['republic', 'cthulhu'],
      fusionMode: 'mix',
      includeAlias: true,
      count: 8,
    })
  );
  assert.equal(mixed.length, 8);
  assert.ok(mixed.some((r) => r.genre === 'republic'), 'mix 应包含主题材');
  assert.ok(mixed.some((r) => r.genre === 'cthulhu'), 'mix 应包含副题材');

  const spliced = generateCharacterNames(
    baseOptions({
      genres: ['modern', 'pseudo_east'],
      fusionMode: 'splice',
      count: 8,
    })
  );
  assert.equal(spliced.length, 8);
  assert.ok(spliced.every((r) => r.secondaryGenre === 'pseudo_east'));

  const splicedCross = generateCharacterNames(
    baseOptions({
      genres: ['republic', 'western'],
      fusionMode: 'splice',
      includeAlias: true,
      count: 8,
    })
  );
  assert.equal(splicedCross.length, 8);
  assert.ok(splicedCross.every((r) => r.name.includes('·')));
});

test('obscurity=10 vs obscurity=90 姓氏层级分布差异显著', () => {
  const sampleLow = generateCharacterNames(
    baseOptions({ genres: ['wuxia'], obscurity: 10, count: 40 })
  );
  const sampleHigh = generateCharacterNames(
    baseOptions({ genres: ['wuxia'], obscurity: 90, count: 40 })
  );

  // 用多批次统计降低随机波动
  let lowCommon = 0;
  let lowTotal = 0;
  let highCommon = 0;
  let highTotal = 0;

  for (const batch of [sampleLow, ...Array.from({ length: 4 }, () => generateCharacterNames(baseOptions({ genres: ['wuxia'], obscurity: 10, count: 40 })))]) {
    for (const item of batch) {
      const sn = extractSurnameForSibling(item.name);
      const meta = SURNAME_MAP.get(sn);
      if (meta?.tier === 0) lowCommon += 1;
      lowTotal += 1;
    }
  }
  for (const batch of [sampleHigh, ...Array.from({ length: 4 }, () => generateCharacterNames(baseOptions({ genres: ['wuxia'], obscurity: 90, count: 40 })))]) {
    for (const item of batch) {
      const sn = extractSurnameForSibling(item.name);
      const meta = SURNAME_MAP.get(sn);
      if (meta?.tier === 0) highCommon += 1;
      highTotal += 1;
    }
  }

  const lowRatio = lowCommon / lowTotal;
  const highRatio = highCommon / highTotal;
  assert.ok(
    lowRatio > highRatio + 0.25,
    `common 姓占比差异不够显著：low=${lowRatio.toFixed(2)}, high=${highRatio.toFixed(2)}`
  );
});

test('连抽 200 个古风/现代名字，0 个双 aiCliche 字叠加', () => {
  const aiSet = new Set('砚衍渊凛烬朔曜澜漓晚星欢月深川墨璃棠绯湮'.split(''));
  const trendySet = new Set('梓轩萱涵怡欣皓宇昊沐宸汐沫语诺熙悦琪彤馨'.split(''));

  for (const genre of ['modern', 'wuxia'] as const) {
    const all = Array.from({ length: 5 }, () =>
      generateCharacterNames(baseOptions({ genres: [genre], obscurity: 75, count: 40 }))
    ).flat();
    assert.ok(all.length >= 180, `题材 ${genre} 批量生成不足`);

    for (const item of all) {
      const sn = extractSurnameForSibling(item.name);
      const given = Array.from(item.name.slice(sn.length));
      const aiCount = given.filter((ch) => aiSet.has(ch)).length;
      const trendyCount = given.filter((ch) => trendySet.has(ch)).length;
      assert.ok(aiCount < 2, `发现双 aiCliche 叠加：${item.name}`);
      assert.ok(trendyCount < 2, `发现双 trendy 叠加：${item.name}`);
    }
  }
});

test('锁姓与锁名中字（first / last）均严格生效', () => {
  const sameSurname = generateCharacterNames(
    baseOptions({ genres: ['wuxia'], fixedSurname: '顾', count: 8 })
  );
  assert.equal(sameSurname.length, 8);
  assert.ok(sameSurname.every((r) => r.name.startsWith('顾')));

  const lockedFirst = generateCharacterNames(
    baseOptions({
      genres: ['wuxia'],
      fixedSurname: '沈',
      fixedGivenChar: '霜',
      fixedGivenPos: 'first',
      lengthMode: 'full',
      count: 8,
    })
  );
  assert.equal(lockedFirst.length, 8);
  assert.ok(lockedFirst.every((r) => r.name.startsWith('沈霜') && r.name.length === 3));

  const lockedLast = generateCharacterNames(
    baseOptions({
      genres: ['modern'],
      fixedSurname: '林',
      fixedGivenChar: '霜',
      fixedGivenPos: 'last',
      lengthMode: 'full',
      count: 8,
    })
  );
  assert.equal(lockedLast.length, 8);
  assert.ok(lockedLast.every((r) => r.name.startsWith('林') && r.name.endsWith('霜') && r.name.length === 3));
});

test('全书防重名、防拼音全同音、防撞别名', () => {
  const existing = [
    { name: '林深', alias: '阿深 / LinShen' },
    { name: '顾清和', alias: '清和子' },
  ];

  // 即使锁姓 '林' 且指定短名，也绝不产出 '林深' 或同音的 '林森'/'林申'
  const results = generateCharacterNames(
    baseOptions({
      genres: ['modern'],
      fixedSurname: '林',
      lengthMode: 'short',
      count: 30,
    }),
    existing
  );
  for (const r of results) {
    assert.notEqual(r.name, '林深');
    assert.notEqual(r.name, '林申');
    const plain = (r.pinyin ?? '').replace(/[1-4\s]/g, '');
    assert.notEqual(plain, 'linshen', `出现与林深全同音的名字：${r.name} (${r.pinyin})`);
    assert.notEqual(r.name, '清和子');
  }
});

test('parseCustomNameBankText 正确解析 frontmatter、注释、Markdown 标题分区及无分区文本', () => {
  const md = `---
title: 自定义词库
tags: [names]
---

<!-- 这是一段注释 -->
// 单行注释

## 姓氏
- 萧、慕容、陆
苏, 顾

## 男名
云、衡、景 # 行内注释

## 女名
芷、芸、昭

## 别名 / 代号
白鸦；灰灯

## 全名
林听雨，沈长风
`;

  const parsed = parseCustomNameBankText(md);
  assert.deepEqual(parsed.surnames, ['萧', '慕容', '陆', '苏', '顾']);
  assert.deepEqual(parsed.givenMale, ['云', '衡', '景']);
  assert.deepEqual(parsed.givenFemale, ['芷', '芸', '昭']);
  assert.deepEqual(parsed.aliases, ['白鸦', '灰灯']);
  assert.deepEqual(parsed.fullNames, ['林听雨', '沈长风']);

  const plain = parseCustomNameBankText('陆离, 沈清和、顾知白\n霜 岚');
  assert.deepEqual(plain.fullNames, ['陆离', '沈清和', '顾知白']);
  assert.deepEqual(plain.givenAny, ['霜', '岚']);

  const customOnly = generateCharacterNames(
    baseOptions({
      customBank: parsed,
      customBankMode: 'only',
      includeAlias: true,
      count: 6,
    })
  );
  assert.ok(customOnly.length > 0);
  assert.ok(customOnly.every((r) => r.note === '自定义'));
});

test('不雅谐音黑名单覆盖且生成结果零命中', () => {
  for (const word of ['shizhenxiang', 'duziteng', 'fanjin', 'yangwei', 'baita', 'siwang', 'shabi', 'goushi']) {
    assert.ok(
      BLACKLIST_EXACT_PINYIN.has(word) || BLACKLIST_SUBSTRINGS.includes(word),
      `黑名单遗漏：${word}`
    );
  }

  // 即使锁姓“史”，也不应出现尴尬谐音组合
  const shiBatch = generateCharacterNames(
    baseOptions({
      genres: ['modern', 'wuxia'],
      fixedSurname: '史',
      count: 40,
    })
  );
  for (const r of shiBatch) {
    const plain = (r.pinyin ?? '').replace(/[1-4\s]/g, '');
    assert.ok(!/^shi(zhen|xiang|gou|zhu|tiao|guan|keng|pen)/.test(plain), `尴尬史姓组合：${r.name}`);
  }
});

test('extractSurnameForSibling 与 Vault 偏好/灵感池持久化', () => {
  assert.equal(extractSurnameForSibling('顾清和'), '顾');
  assert.equal(extractSurnameForSibling('欧阳长风'), '欧阳');
  assert.equal(extractSurnameForSibling('亚瑟·布莱克伍德'), '布莱克伍德');
  assert.equal(extractSurnameForSibling('高桥翔太'), '高桥');

  const prefs = {
    ...createDefaultBookNamePrefs(),
    genres: ['wuxia', 'republic'] as NameGenreId[],
    obscurity: 72,
    includeAlias: true,
  };
  saveBookNamePrefs('test-book-1', prefs);
  const loaded = loadBookNamePrefs('test-book-1');
  assert.deepEqual(loaded.genres, ['wuxia', 'republic']);
  assert.equal(loaded.obscurity, 72);
  assert.equal(loaded.includeAlias, true);

  const pool = generateCharacterNames(baseOptions({ count: 3 }));
  saveSavedNamePool('test-book-1', pool);
  assert.deepEqual(loadSavedNamePool('test-book-1'), pool);
});

test('历史名人/公众人物全名黑名单生效且零命中', () => {
  for (const famous of ['刘邦', '蔡明', '李白', '曹操', '诸葛亮', '周杰伦', '林黛玉']) {
    assert.ok(FAMOUS_FULL_NAME_BLACKLIST.has(famous), `黑名单遗漏名人：${famous}`);
    assert.equal(isFamousFullName(famous), true);
  }
  assert.equal(isFamousFullName('顾清和'), false);

  const samples = [
    ...generateCharacterNames(baseOptions({ genres: ['modern'], era: 'elder', obscurity: 25, count: 60 })),
    ...generateCharacterNames(baseOptions({ genres: ['republic'], obscurity: 45, count: 60 })),
    ...generateCharacterNames(baseOptions({ genres: ['wuxia'], obscurity: 50, count: 60 })),
  ];
  for (const r of samples) {
    assert.equal(isFamousFullName(r.name), false, `不应生成黑名单名人全名：${r.name}`);
  }
});

test('怪字与杂物字拦截生效（现代青年 & 古风各 100 个）', () => {
  const bannedCommon = '窗米梨册藓矗娜'.split('');
  const modernYouth = generateCharacterNames(
    baseOptions({ genres: ['modern'], era: 'youth', obscurity: 50, count: 100 })
  );
  const wuxia = generateCharacterNames(
    baseOptions({ genres: ['wuxia'], obscurity: 55, count: 100 })
  );
  for (const r of [...modernYouth, ...wuxia]) {
    const surnameEntry =
      SURNAME_MAP.get(r.name.slice(0, 2)) ?? SURNAME_MAP.get(r.name.slice(0, 1));
    const given = surnameEntry ? r.name.slice(surnameEntry.text.length) : r.name;
    for (const ch of bannedCommon) {
      assert.ok(!given.includes(ch), `名字部分不应包含已剔除怪字 "${ch}"：${r.name}`);
    }
  }
  const weirdSurnames = ['丝', '纹', '槐', '冕', '佴', '皋', '徽', '约', '列', '皇', '归', '漆', '宾'];
  for (const bad of weirdSurnames) {
    assert.ok(!SURNAME_MAP.has(bad), `不应包含出戏单姓：${bad}`);
  }
});

test('modern @ obscurity=20 时 Top100 大姓（tier 0）占比 >= 70%', () => {
  let tier0Count = 0;
  const totalBatches = 25;
  const perBatch = 8;
  for (let i = 0; i < totalBatches; i++) {
    const batch = generateCharacterNames(
      baseOptions({ genres: ['modern'], era: 'youth', obscurity: 20, count: perBatch })
    );
    for (const r of batch) {
      const first = r.name.slice(0, 1);
      const entry = SURNAME_MAP.get(first);
      if (entry && entry.tier === 0) tier0Count++;
    }
  }
  const ratio = tier0Count / (totalBatches * perBatch);
  assert.ok(ratio >= 0.7, `期望 modern@20 的 tier 0 大姓占比 >= 70%，实际为 ${(ratio * 100).toFixed(1)}%`);
});
