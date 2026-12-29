import type { PlotCard } from '../types/novel';

export interface TextDiffSegment {
  kind: 'equal' | 'removed' | 'added';
  text: string;
}

const TOKEN_RE = /[\u4e00-\u9fff]|[^\s\u4e00-\u9fff]+|\s+/g;

function tokenizeForDiff(text: string): string[] {
  if (!text) return [];
  return text.match(TOKEN_RE) ?? [text];
}

function mergeSegments(segments: TextDiffSegment[]): TextDiffSegment[] {
  const out: TextDiffSegment[] = [];
  for (const seg of segments) {
    if (!seg.text) continue;
    const prev = out[out.length - 1];
    if (prev && prev.kind === seg.kind) {
      prev.text += seg.text;
    } else {
      out.push({ kind: seg.kind, text: seg.text });
    }
  }
  return out;
}

/**
 * 纯 JS 细粒度文本差异计算（中文按字、英文按词、保留空白与标点）：
 * 专为「平行场景」高亮细微差异设计，自带复杂度上限兜底避免长文本卡顿。
 */
export function computeInlineTextDiff(before: string, after: string): TextDiffSegment[] {
  if (before === after) {
    return before ? [{ kind: 'equal', text: before }] : [];
  }
  if (!before) return [{ kind: 'added', text: after }];
  if (!after) return [{ kind: 'removed', text: before }];

  const a = tokenizeForDiff(before);
  const b = tokenizeForDiff(after);

  // Strip common prefix and suffix to keep DP matrix tiny even for long passages
  let prefix = 0;
  const minLen = Math.min(a.length, b.length);
  while (prefix < minLen && a[prefix] === b[prefix]) {
    prefix += 1;
  }

  let suffix = 0;
  while (
    suffix < minLen - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const aMid = a.slice(prefix, a.length - suffix);
  const bMid = b.slice(prefix, b.length - suffix);

  const prefixText = a.slice(0, prefix).join('');
  const suffixText = suffix > 0 ? a.slice(a.length - suffix).join('') : '';

  const result: TextDiffSegment[] = [];
  if (prefixText) result.push({ kind: 'equal', text: prefixText });

  const MAX_CELLS = 160_000;
  if (aMid.length === 0) {
    if (bMid.length > 0) result.push({ kind: 'added', text: bMid.join('') });
  } else if (bMid.length === 0) {
    result.push({ kind: 'removed', text: aMid.join('') });
  } else if (aMid.length * bMid.length > MAX_CELLS) {
    // Fallback for huge texts: line-level comparison
    result.push({ kind: 'removed', text: aMid.join('') });
    result.push({ kind: 'added', text: bMid.join('') });
  } else {
    const m = aMid.length;
    const n = bMid.length;
    const dp = new Uint16Array((m + 1) * (n + 1));
    const stride = n + 1;

    for (let i = m - 1; i >= 0; i -= 1) {
      const rowOffset = i * stride;
      const nextRowOffset = (i + 1) * stride;
      for (let j = n - 1; j >= 0; j -= 1) {
        if (aMid[i] === bMid[j]) {
          dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
        } else {
          const down = dp[nextRowOffset + j];
          const right = dp[rowOffset + j + 1];
          dp[rowOffset + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (aMid[i] === bMid[j]) {
        result.push({ kind: 'equal', text: aMid[i] });
        i += 1;
        j += 1;
      } else if (dp[(i + 1) * stride + j] >= dp[i * stride + j + 1]) {
        result.push({ kind: 'removed', text: aMid[i] });
        i += 1;
      } else {
        result.push({ kind: 'added', text: bMid[j] });
        j += 1;
      }
    }
    while (i < m) {
      result.push({ kind: 'removed', text: aMid[i] });
      i += 1;
    }
    while (j < n) {
      result.push({ kind: 'added', text: bMid[j] });
      j += 1;
    }
  }

  if (suffixText) result.push({ kind: 'equal', text: suffixText });
  return mergeSegments(result);
}

/**
 * 构建平行场景组索引（仅包含至少 2 个场景的有效平行组）
 */
export function buildVariantGroupMap(cards: PlotCard[]): Map<string, PlotCard[]> {
  const raw = new Map<string, PlotCard[]>();
  for (const card of cards) {
    const gid = card.variantGroupId?.trim();
    if (!gid) continue;
    const list = raw.get(gid);
    if (list) list.push(card);
    else raw.set(gid, [card]);
  }
  const valid = new Map<string, PlotCard[]>();
  for (const [gid, list] of raw.entries()) {
    if (list.length >= 2) {
      valid.set(gid, list);
    }
  }
  return valid;
}

/**
 * 获取某场景所在平行场景组的全部成员（包含自身；若未成组则返回空数组）
 */
export function getVariantGroupMembers(cards: PlotCard[], card: PlotCard): PlotCard[] {
  const gid = card.variantGroupId?.trim();
  if (!gid) return [];
  const members = cards.filter((c) => c.variantGroupId === gid);
  return members.length >= 2 ? members : [];
}

export type InlineDiffSegment = TextDiffSegment;

export interface ParagraphDiffBlock {
  id: string;
  kind: 'equal' | 'modified' | 'added' | 'removed';
  leftText: string;
  rightText: string;
  /** 仅在 kind === 'modified' 时计算段内字符/词级细微 diff */
  inlineSegments?: InlineDiffSegment[];
  leftLineIndex?: number;
  rightLineIndex?: number;
}

export interface ParagraphDiffResult {
  blocks: ParagraphDiffBlock[];
  changedBlocks: number;
  equalBlocks: number;
  addedChars: number;
  removedChars: number;
  identical: boolean;
}

export interface MergeParagraphHunk {
  id: string;
  kind: 'unchanged' | 'ours' | 'theirs' | 'both_same' | 'conflict';
  baseText: string;
  oursText: string;
  theirsText: string;
  /** 无冲突时的自动合并结果；冲突时默认回退为 oursText，供 UI 做逐段挑拣 */
  resolvedText: string;
  baseLines: string[];
  oursLines: string[];
  theirsLines: string[];
  resolvedLines: string[];
}

export interface ThreeWayParagraphMergeResult {
  merged: string;
  hasConflicts: boolean;
  conflictCount: number;
  hunks: MergeParagraphHunk[];
}

export type MergeHunkChoice = 'ours' | 'theirs' | 'both' | 'base' | { custom: string };

const MAX_LINE_DP_CELLS = 250_000;
const MAX_HUNK_PAIR_CELLS = 2_500;
const MIN_PARAGRAPH_PAIR_SIMILARITY = 0.18;

function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function splitParagraphLines(text: string): string[] {
  if (!text) return [];
  return normalizeLineEndings(text).split('\n');
}

function stringArraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * 最长递增子序列（用于大文本 Patience 唯一行锚点对齐），O(k log k)
 */
function longestIncreasingPairs(pairs: Array<[number, number]>): Array<[number, number]> {
  if (pairs.length <= 1) return pairs;
  const tails: number[] = [];
  const prev = new Int32Array(pairs.length).fill(-1);

  for (let i = 0; i < pairs.length; i += 1) {
    const val = pairs[i][1];
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (pairs[tails[mid]][1] < val) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) prev[i] = tails[lo - 1];
    tails[lo] = i;
  }

  const out: Array<[number, number]> = [];
  let idx = tails[tails.length - 1];
  while (idx !== -1) {
    out.push(pairs[idx]);
    idx = prev[idx];
  }
  out.reverse();
  return out;
}

/**
 * 段落/行级 LCS 匹配对计算：
 * - 先剥离首尾公共段；
 * - 常规长章（<= 500×500 变动段）走 Uint32Array 精确 LCS DP（仅需数毫秒）；
 * - 超大规模文本自动切到 Patience 唯一行锚点递归 + 哈希贪心兜底，绝不击穿退化。
 */
function computeLineMatchPairsRange(
  a: string[],
  aStart: number,
  aEnd: number,
  b: string[],
  bStart: number,
  bEnd: number,
  out: Array<[number, number]>
): void {
  let left = aStart;
  let right = bStart;
  let aStop = aEnd;
  let bStop = bEnd;

  while (left < aStop && right < bStop && a[left] === b[right]) {
    out.push([left, right]);
    left += 1;
    right += 1;
  }

  const suffixPairs: Array<[number, number]> = [];
  while (left < aStop && right < bStop && a[aStop - 1] === b[bStop - 1]) {
    aStop -= 1;
    bStop -= 1;
    suffixPairs.push([aStop, bStop]);
  }

  const m = aStop - left;
  const n = bStop - right;

  if (m > 0 && n > 0) {
    if (m * n <= MAX_LINE_DP_CELLS) {
      const stride = n + 1;
      const dp = new Uint32Array((m + 1) * stride);
      for (let i = m - 1; i >= 0; i -= 1) {
        const rowOffset = i * stride;
        const nextRowOffset = (i + 1) * stride;
        const lineA = a[left + i];
        for (let j = n - 1; j >= 0; j -= 1) {
          if (lineA === b[right + j]) {
            dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
          } else {
            const down = dp[nextRowOffset + j];
            const across = dp[rowOffset + j + 1];
            dp[rowOffset + j] = down >= across ? down : across;
          }
        }
      }

      let i = 0;
      let j = 0;
      while (i < m && j < n) {
        if (a[left + i] === b[right + j]) {
          out.push([left + i, right + j]);
          i += 1;
          j += 1;
        } else if (dp[(i + 1) * stride + j] >= dp[i * stride + j + 1]) {
          i += 1;
        } else {
          j += 1;
        }
      }
    } else {
      // Patience 唯一行锚点分治
      const countA = new Map<string, number>();
      const idxA = new Map<string, number>();
      for (let i = left; i < aStop; i += 1) {
        const s = a[i];
        countA.set(s, (countA.get(s) ?? 0) + 1);
        idxA.set(s, i);
      }
      const countB = new Map<string, number>();
      const idxB = new Map<string, number>();
      for (let j = right; j < bStop; j += 1) {
        const s = b[j];
        countB.set(s, (countB.get(s) ?? 0) + 1);
        idxB.set(s, j);
      }

      const uniquePairs: Array<[number, number]> = [];
      for (let i = left; i < aStop; i += 1) {
        const s = a[i];
        if (countA.get(s) === 1 && countB.get(s) === 1) {
          uniquePairs.push([idxA.get(s)!, idxB.get(s)!]);
        }
      }

      const anchors = longestIncreasingPairs(uniquePairs);
      if (anchors.length > 0) {
        let curA = left;
        let curB = right;
        for (const [ai, bi] of anchors) {
          computeLineMatchPairsRange(a, curA, ai, b, curB, bi, out);
          out.push([ai, bi]);
          curA = ai + 1;
          curB = bi + 1;
        }
        computeLineMatchPairsRange(a, curA, aStop, b, curB, bStop, out);
      } else {
        // 极端大量重复行兜底：单调哈希前向匹配 O(m + n)
        const positionsB = new Map<string, number[]>();
        for (let j = right; j < bStop; j += 1) {
          const s = b[j];
          const list = positionsB.get(s);
          if (list) list.push(j);
          else positionsB.set(s, [j]);
        }
        const cursorMap = new Map<string, number>();
        let minB = right;
        for (let i = left; i < aStop; i += 1) {
          const s = a[i];
          const list = positionsB.get(s);
          if (!list) continue;
          let k = cursorMap.get(s) ?? 0;
          while (k < list.length && list[k] < minB) k += 1;
          cursorMap.set(s, k);
          if (k < list.length) {
            const matchedJ = list[k];
            out.push([i, matchedJ]);
            minB = matchedJ + 1;
            cursorMap.set(s, k + 1);
          }
        }
      }
    }
  }

  for (let k = suffixPairs.length - 1; k >= 0; k -= 1) {
    out.push(suffixPairs[k]);
  }
}

function computeLineMatchPairs(a: string[], b: string[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  computeLineMatchPairsRange(a, 0, a.length, b, 0, b.length, out);
  return out;
}

/**
 * 计算两段文字的字符二元组 Dice 相似度（0..1），用于同一变更区块内的智能段落配对
 */
function computeParagraphSimilarity(a: string, b: string): number {
  const ta = a.trim();
  const tb = b.trim();
  if (!ta || !tb) return 0;
  if (ta === tb) return 1;
  if (ta.length === 1 || tb.length === 1) {
    return ta.includes(tb) || tb.includes(ta) ? 0.5 : 0;
  }

  const gramsA = new Map<string, number>();
  const totalA = ta.length - 1;
  for (let i = 0; i < totalA; i += 1) {
    const g = ta.slice(i, i + 2);
    gramsA.set(g, (gramsA.get(g) ?? 0) + 1);
  }

  const totalB = tb.length - 1;
  let overlap = 0;
  for (let j = 0; j < totalB; j += 1) {
    const g = tb.slice(j, j + 2);
    const cnt = gramsA.get(g) ?? 0;
    if (cnt > 0) {
      overlap += 1;
      gramsA.set(g, cnt - 1);
    }
  }
  return (2 * overlap) / (totalA + totalB);
}

interface IndexedLine {
  index: number;
  text: string;
}

function emitPairedChangeHunk(
  removed: IndexedLine[],
  added: IndexedLine[],
  blocks: ParagraphDiffBlock[]
): void {
  const pushBlock = (block: Omit<ParagraphDiffBlock, 'id'>) => {
    blocks.push({ id: `pdiff-${blocks.length}`, ...block });
  };

  if (removed.length === 0) {
    for (const a of added) {
      pushBlock({
        kind: 'added',
        leftText: '',
        rightText: a.text,
        rightLineIndex: a.index,
      });
    }
    return;
  }

  if (added.length === 0) {
    for (const r of removed) {
      pushBlock({
        kind: 'removed',
        leftText: r.text,
        rightText: '',
        leftLineIndex: r.index,
      });
    }
    return;
  }

  // 单段对单段：两侧均为非空段时直接配对为 modified 并做段内字词级 diff
  if (removed.length === 1 && added.length === 1) {
    const r = removed[0];
    const a = added[0];
    if (r.text.trim() !== '' && a.text.trim() !== '') {
      pushBlock({
        kind: 'modified',
        leftText: r.text,
        rightText: a.text,
        inlineSegments: computeInlineTextDiff(r.text, a.text),
        leftLineIndex: r.index,
        rightLineIndex: a.index,
      });
    } else {
      pushBlock({
        kind: 'removed',
        leftText: r.text,
        rightText: '',
        leftLineIndex: r.index,
      });
      pushBlock({
        kind: 'added',
        leftText: '',
        rightText: a.text,
        rightLineIndex: a.index,
      });
    }
    return;
  }

  const rLen = removed.length;
  const aLen = added.length;

  if (rLen * aLen <= MAX_HUNK_PAIR_CELLS) {
    // 单调最大相似度配对 DP，防止插段导致后续微调段落错位配对
    const sim = new Float32Array(rLen * aLen);
    for (let i = 0; i < rLen; i += 1) {
      for (let j = 0; j < aLen; j += 1) {
        sim[i * aLen + j] = computeParagraphSimilarity(removed[i].text, added[j].text);
      }
    }

    const stride = aLen + 1;
    const dp = new Float32Array((rLen + 1) * stride);
    for (let i = rLen - 1; i >= 0; i -= 1) {
      for (let j = aLen - 1; j >= 0; j -= 1) {
        let best = Math.max(dp[(i + 1) * stride + j], dp[i * stride + j + 1]);
        const s = sim[i * aLen + j];
        if (s >= MIN_PARAGRAPH_PAIR_SIMILARITY) {
          const paired = s + 0.001 + dp[(i + 1) * stride + j + 1];
          if (paired > best) best = paired;
        }
        dp[i * stride + j] = best;
      }
    }

    const pairs: Array<[number, number]> = [];
    let i = 0;
    let j = 0;
    while (i < rLen && j < aLen) {
      const s = sim[i * aLen + j];
      const diag =
        s >= MIN_PARAGRAPH_PAIR_SIMILARITY
          ? s + 0.001 + dp[(i + 1) * stride + j + 1]
          : -1;
      const down = dp[(i + 1) * stride + j];
      const right = dp[i * stride + j + 1];
      if (diag >= down && diag >= right && diag > 0) {
        pairs.push([i, j]);
        i += 1;
        j += 1;
      } else if (down >= right) {
        i += 1;
      } else {
        j += 1;
      }
    }

    let rCur = 0;
    let aCur = 0;
    for (const [ri, aj] of pairs) {
      while (rCur < ri) {
        pushBlock({
          kind: 'removed',
          leftText: removed[rCur].text,
          rightText: '',
          leftLineIndex: removed[rCur].index,
        });
        rCur += 1;
      }
      while (aCur < aj) {
        pushBlock({
          kind: 'added',
          leftText: '',
          rightText: added[aCur].text,
          rightLineIndex: added[aCur].index,
        });
        aCur += 1;
      }
      const r = removed[ri];
      const a = added[aj];
      pushBlock({
        kind: 'modified',
        leftText: r.text,
        rightText: a.text,
        inlineSegments: computeInlineTextDiff(r.text, a.text),
        leftLineIndex: r.index,
        rightLineIndex: a.index,
      });
      rCur = ri + 1;
      aCur = aj + 1;
    }

    while (rCur < rLen) {
      pushBlock({
        kind: 'removed',
        leftText: removed[rCur].text,
        rightText: '',
        leftLineIndex: removed[rCur].index,
      });
      rCur += 1;
    }
    while (aCur < aLen) {
      pushBlock({
        kind: 'added',
        leftText: '',
        rightText: added[aCur].text,
        rightLineIndex: added[aCur].index,
      });
      aCur += 1;
    }
    return;
  }

  for (const r of removed) {
    pushBlock({
      kind: 'removed',
      leftText: r.text,
      rightText: '',
      leftLineIndex: r.index,
    });
  }
  for (const a of added) {
    pushBlock({
      kind: 'added',
      leftText: '',
      rightText: a.text,
      rightLineIndex: a.index,
    });
  }
}

/**
 * 段落感知长文 Diff（面向 3,000~10,000+ 字小说正文设计）：
 * 1. 先按段落/行做 LCS 对齐（100~300 段耗时仅数毫秒）；
 * 2. 对相邻变更块按相似度智能配对为 modified，并在段内做中文按字、英文按词的精细 diff；
 * 3. 精准统计变更段数、增删字数，绝不退化成整章红蓝覆盖。
 */
export function computeParagraphAwareTextDiff(
  leftText: string,
  rightText: string
): ParagraphDiffResult {
  const leftLines = splitParagraphLines(leftText);
  const rightLines = splitParagraphLines(rightText);

  if (leftLines.length === 0 && rightLines.length === 0) {
    return {
      blocks: [],
      changedBlocks: 0,
      equalBlocks: 0,
      addedChars: 0,
      removedChars: 0,
      identical: true,
    };
  }

  const matches = computeLineMatchPairs(leftLines, rightLines);
  const blocks: ParagraphDiffBlock[] = [];

  let lCur = 0;
  let rCur = 0;
  for (const [li, ri] of matches) {
    if (li > lCur || ri > rCur) {
      const removed: IndexedLine[] = [];
      for (let k = lCur; k < li; k += 1) removed.push({ index: k, text: leftLines[k] });
      const added: IndexedLine[] = [];
      for (let k = rCur; k < ri; k += 1) added.push({ index: k, text: rightLines[k] });
      emitPairedChangeHunk(removed, added, blocks);
    }
    blocks.push({
      id: `pdiff-${blocks.length}`,
      kind: 'equal',
      leftText: leftLines[li],
      rightText: rightLines[ri],
      leftLineIndex: li,
      rightLineIndex: ri,
    });
    lCur = li + 1;
    rCur = ri + 1;
  }

  if (lCur < leftLines.length || rCur < rightLines.length) {
    const removed: IndexedLine[] = [];
    for (let k = lCur; k < leftLines.length; k += 1) {
      removed.push({ index: k, text: leftLines[k] });
    }
    const added: IndexedLine[] = [];
    for (let k = rCur; k < rightLines.length; k += 1) {
      added.push({ index: k, text: rightLines[k] });
    }
    emitPairedChangeHunk(removed, added, blocks);
  }

  let changedBlocks = 0;
  let equalBlocks = 0;
  let addedChars = 0;
  let removedChars = 0;

  for (const block of blocks) {
    if (block.kind === 'equal') {
      equalBlocks += 1;
    } else {
      changedBlocks += 1;
      if (block.kind === 'added') {
        addedChars += block.rightText.length;
      } else if (block.kind === 'removed') {
        removedChars += block.leftText.length;
      } else if (block.inlineSegments) {
        for (const seg of block.inlineSegments) {
          if (seg.kind === 'added') addedChars += seg.text.length;
          else if (seg.kind === 'removed') removedChars += seg.text.length;
        }
      } else {
        addedChars += block.rightText.length;
        removedChars += block.leftText.length;
      }
    }
  }

  return {
    blocks,
    changedBlocks,
    equalBlocks,
    addedChars,
    removedChars,
    identical: changedBlocks === 0,
  };
}

interface LineEdit {
  bStart: number;
  bEnd: number;
  lines: string[];
}

function extractLineEdits(base: string[], target: string[]): LineEdit[] {
  const matches = computeLineMatchPairs(base, target);
  const edits: LineEdit[] = [];
  let bCur = 0;
  let tCur = 0;

  for (const [bi, ti] of matches) {
    if (bi > bCur || ti > tCur) {
      edits.push({
        bStart: bCur,
        bEnd: bi,
        lines: target.slice(tCur, ti),
      });
    }
    bCur = bi + 1;
    tCur = ti + 1;
  }

  if (bCur < base.length || tCur < target.length) {
    edits.push({
      bStart: bCur,
      bEnd: base.length,
      lines: target.slice(tCur),
    });
  }

  return edits;
}

function editsOverlap(a: LineEdit, b: LineEdit): boolean {
  const aEmpty = a.bStart === a.bEnd;
  const bEmpty = b.bStart === b.bEnd;
  if (aEmpty && bEmpty) return a.bStart === b.bStart;
  if (aEmpty) return b.bStart < a.bStart && a.bStart < b.bEnd;
  if (bEmpty) return a.bStart < b.bStart && b.bStart < a.bEnd;
  return a.bStart < b.bEnd && b.bStart < a.bEnd;
}

function applyEditCluster(
  base: string[],
  spanStart: number,
  spanEnd: number,
  cluster: LineEdit[]
): string[] {
  const out: string[] = [];
  let cur = spanStart;
  for (const edit of cluster) {
    if (edit.bStart > cur) {
      for (let k = cur; k < edit.bStart; k += 1) out.push(base[k]);
    }
    for (const line of edit.lines) out.push(line);
    cur = edit.bEnd;
  }
  if (cur < spanEnd) {
    for (let k = cur; k < spanEnd; k += 1) out.push(base[k]);
  }
  return out;
}

/**
 * 段落级三方合并（基于区间聚类 Diff3）：
 * - 单侧改动自动无冲突采纳；
 * - 双方做出完全相同改动时自动归并为 both_same；
 * - 仅双方对同一段落区域做出不同改动时标记 conflict，供 UI 逐段挑拣合并。
 */
export function threeWayMergeParagraphs(
  base: string,
  ours: string,
  theirs: string
): ThreeWayParagraphMergeResult {
  const baseLines = splitParagraphLines(base);
  const oursLines = splitParagraphLines(ours);
  const theirsLines = splitParagraphLines(theirs);

  const oursEdits = extractLineEdits(baseLines, oursLines);
  const theirsEdits = extractLineEdits(baseLines, theirsLines);

  const hunks: MergeParagraphHunk[] = [];
  const mergedLines: string[] = [];
  let conflictCount = 0;

  const pushHunk = (
    kind: MergeParagraphHunk['kind'],
    bSlice: string[],
    oSlice: string[],
    tSlice: string[],
    resolved: string[]
  ) => {
    if (kind === 'conflict') conflictCount += 1;
    hunks.push({
      id: `mhunk-${hunks.length}`,
      kind,
      baseText: bSlice.join('\n'),
      oursText: oSlice.join('\n'),
      theirsText: tSlice.join('\n'),
      resolvedText: resolved.join('\n'),
      baseLines: bSlice,
      oursLines: oSlice,
      theirsLines: tSlice,
      resolvedLines: resolved,
    });
    for (const line of resolved) mergedLines.push(line);
  };

  let oi = 0;
  let ti = 0;
  let bCur = 0;

  while (oi < oursEdits.length || ti < theirsEdits.length) {
    const oEdit = oi < oursEdits.length ? oursEdits[oi] : null;
    const tEdit = ti < theirsEdits.length ? theirsEdits[ti] : null;

    if (oEdit && (!tEdit || (!editsOverlap(oEdit, tEdit) && oEdit.bEnd <= tEdit.bStart))) {
      if (oEdit.bStart > bCur) {
        const unchanged = baseLines.slice(bCur, oEdit.bStart);
        pushHunk('unchanged', unchanged, unchanged, unchanged, unchanged);
      }
      const bSlice = baseLines.slice(oEdit.bStart, oEdit.bEnd);
      pushHunk('ours', bSlice, oEdit.lines, bSlice, oEdit.lines);
      bCur = oEdit.bEnd;
      oi += 1;
    } else if (tEdit && (!oEdit || (!editsOverlap(oEdit, tEdit) && tEdit.bEnd <= oEdit.bStart))) {
      if (tEdit.bStart > bCur) {
        const unchanged = baseLines.slice(bCur, tEdit.bStart);
        pushHunk('unchanged', unchanged, unchanged, unchanged, unchanged);
      }
      const bSlice = baseLines.slice(tEdit.bStart, tEdit.bEnd);
      pushHunk('theirs', bSlice, bSlice, tEdit.lines, tEdit.lines);
      bCur = tEdit.bEnd;
      ti += 1;
    } else if (oEdit && tEdit) {
      let spanStart = Math.min(oEdit.bStart, tEdit.bStart);
      let spanEnd = Math.max(oEdit.bEnd, tEdit.bEnd);
      const oCluster: LineEdit[] = [oursEdits[oi++]];
      const tCluster: LineEdit[] = [theirsEdits[ti++]];

      let extended = true;
      while (extended) {
        extended = false;
        const span = { bStart: spanStart, bEnd: spanEnd, lines: [] as string[] };
        if (oi < oursEdits.length && editsOverlap(span, oursEdits[oi])) {
          const next = oursEdits[oi++];
          oCluster.push(next);
          spanStart = Math.min(spanStart, next.bStart);
          spanEnd = Math.max(spanEnd, next.bEnd);
          extended = true;
        }
        const span2 = { bStart: spanStart, bEnd: spanEnd, lines: [] as string[] };
        if (ti < theirsEdits.length && editsOverlap(span2, theirsEdits[ti])) {
          const next = theirsEdits[ti++];
          tCluster.push(next);
          spanStart = Math.min(spanStart, next.bStart);
          spanEnd = Math.max(spanEnd, next.bEnd);
          extended = true;
        }
      }

      if (spanStart > bCur) {
        const unchanged = baseLines.slice(bCur, spanStart);
        pushHunk('unchanged', unchanged, unchanged, unchanged, unchanged);
      }

      const bSlice = baseLines.slice(spanStart, spanEnd);
      const oSlice = applyEditCluster(baseLines, spanStart, spanEnd, oCluster);
      const tSlice = applyEditCluster(baseLines, spanStart, spanEnd, tCluster);

      if (stringArraysEqual(oSlice, tSlice)) {
        const kind = stringArraysEqual(oSlice, bSlice) ? 'unchanged' : 'both_same';
        pushHunk(kind, bSlice, oSlice, tSlice, oSlice);
      } else if (stringArraysEqual(oSlice, bSlice)) {
        pushHunk('theirs', bSlice, oSlice, tSlice, tSlice);
      } else if (stringArraysEqual(tSlice, bSlice)) {
        pushHunk('ours', bSlice, oSlice, tSlice, oSlice);
      } else {
        pushHunk('conflict', bSlice, oSlice, tSlice, oSlice);
      }
      bCur = spanEnd;
    }
  }

  if (bCur < baseLines.length) {
    const tail = baseLines.slice(bCur);
    pushHunk('unchanged', tail, tail, tail, tail);
  }

  return {
    merged: mergedLines.join('\n'),
    hasConflicts: conflictCount > 0,
    conflictCount,
    hunks,
  };
}

/**
 * 按用户对各冲突/变更 hunk 的逐段挑拣决定，无损拼装最终合并正文（正确处理整段删除不留多余空行）。
 */
export function assembleMergedParagraphs(
  hunks: MergeParagraphHunk[],
  choices: Record<string, MergeHunkChoice>
): string {
  const out: string[] = [];
  for (const hunk of hunks) {
    const choice = choices[hunk.id];
    let lines: string[];
    if (!choice) {
      lines = hunk.resolvedLines;
    } else if (choice === 'ours') {
      lines = hunk.oursLines;
    } else if (choice === 'theirs') {
      lines = hunk.theirsLines;
    } else if (choice === 'base') {
      lines = hunk.baseLines;
    } else if (choice === 'both') {
      lines = [...hunk.oursLines, ...hunk.theirsLines];
    } else {
      lines = splitParagraphLines(choice.custom);
    }
    for (const line of lines) out.push(line);
  }
  return out.join('\n');
}
