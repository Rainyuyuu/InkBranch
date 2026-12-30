import assert from 'node:assert/strict';
import test from 'node:test';
import { formatForWebNovelCopy } from '../src/lib/webnovelFormat';
import {
  applySensitiveWordReplacements,
  detectUnmatchedQuotes,
  normalizeChinesePunctuation,
  parseSensitiveWordBank,
  scanSensitiveWords,
} from '../src/lib/webnovelProofread';

test('normalizeChinesePunctuation fixes CJK ASCII punctuation while protecting numbers, time, URLs, and English', () => {
  const input =
    '林深说:"真的吗?我不信!"现在是12:30,股价涨了3.14倍,详情见 https://example.com/a?b=1 和 Mr. Smith (主角的老师)...对吧;';
  const res = normalizeChinesePunctuation(input);

  assert.ok(res.text.includes('林深说：“真的吗？我不信！”'));
  assert.ok(res.text.includes('12:30'));
  assert.ok(res.text.includes('3.14'));
  assert.ok(res.text.includes('https://example.com/a?b=1'));
  assert.ok(res.text.includes('Mr. Smith'));
  assert.ok(res.text.includes('（主角的老师）'));
  assert.ok(res.text.includes('……对吧；'));
  assert.ok(res.changeCount > 0);
});

test('normalizeChinesePunctuation preserves YAML frontmatter untouched', () => {
  const input = '---\ntitle: "Test: 1, 2"\n---\n正文,测试.';
  const res = normalizeChinesePunctuation(input);
  assert.ok(res.text.startsWith('---\ntitle: "Test: 1, 2"\n---\n'));
  assert.ok(res.text.endsWith('正文，测试。'));
});

test('detectUnmatchedQuotes reports exact paragraph and character offsets', () => {
  const body = '第一段：“完整引号”。\n\n第二段：“忘记闭合\n第三段：多出右引号”在这里\n第四段："奇数直引号\n第五段：「也未闭合';
  const issues = detectUnmatchedQuotes(body);

  assert.equal(issues.length, 4);
  assert.equal(issues[0].paragraphIndex, 2);
  assert.equal(issues[0].reason, 'unclosed');
  assert.equal(body.slice(issues[0].start, issues[0].end), '“');

  assert.equal(issues[1].paragraphIndex, 3);
  assert.equal(issues[1].reason, 'extra-closing');
  assert.equal(body.slice(issues[1].start, issues[1].end), '”');

  assert.equal(issues[2].paragraphIndex, 4);
  assert.equal(issues[2].reason, 'odd-straight');
  assert.equal(body.slice(issues[2].start, issues[2].end), '"');

  assert.equal(issues[3].paragraphIndex, 5);
  assert.equal(issues[3].reason, 'unclosed');
  assert.equal(body.slice(issues[3].start, issues[3].end), '「');
});

test('parseSensitiveWordBank supports frontmatter, headings, list prefixes, and replacements', () => {
  const raw = `---
tags: [words]
---
# 平台违禁词
- 某个违禁词
* 敏感甲 敏*甲
1. 旧称呼 => 新称呼
长敏感词词组 长*词组
// 注释行忽略
`;
  const entries = parseSensitiveWordBank(raw);
  assert.equal(entries.length, 4);
  // Longest first
  assert.equal(entries[0].term, '长敏感词词组');
  assert.equal(entries[0].replacement, '长*词组');

  const arrow = entries.find((e) => e.term === '旧称呼');
  assert.equal(arrow?.replacement, '新称呼');

  const warnOnly = entries.find((e) => e.term === '某个违禁词');
  assert.equal(warnOnly?.replacement, undefined);
});

test('scanSensitiveWords and applySensitiveWordReplacements work longest-first without regex $& issues', () => {
  const entries = parseSensitiveWordBank('某词 替代$&\n某词长版 安全长版\n纯告警');
  const body = '第一段包含某词长版和纯告警。\n第二段只有某词。';

  const hits = scanSensitiveWords(body, entries);
  assert.equal(hits.length, 3);
  assert.equal(hits[0].term, '某词长版');
  assert.equal(hits[0].paragraphIndex, 1);
  assert.equal(body.slice(hits[0].start, hits[0].end), '某词长版');
  assert.equal(hits[1].term, '纯告警');
  assert.equal(hits[2].term, '某词');
  assert.equal(hits[2].paragraphIndex, 2);

  const masked = applySensitiveWordReplacements(body, entries);
  assert.equal(masked.replacedCount, 2);
  assert.equal(masked.text, '第一段包含安全长版和纯告警。\n第二段只有替代$&。');
});

test('formatForWebNovelCopy integrates punctuation normalization and optional sensitive masking', () => {
  const entries = parseSensitiveWordBank('违禁词 违*词');
  const draft = '林深说:"这是违禁词,对吧?"\n\n价格是9.9元.';

  const res = formatForWebNovelCopy(draft, {
    style: 'indent-tight',
    normalizePunctuation: true,
    sensitiveEntries: entries,
    replaceSensitiveWords: true,
  });

  assert.equal(res.paragraphCount, 2);
  assert.equal(res.text, '　　林深说：“这是违*词，对吧？”\n　　价格是9.9元。');
  assert.ok((res.punctuationChanges ?? 0) >= 5);
  assert.equal(res.sensitiveReplacedCount, 1);
});
