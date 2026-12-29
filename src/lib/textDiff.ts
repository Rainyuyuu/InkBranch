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
 * 专为「同分异构场景」高亮细微差异设计，自带复杂度上限兜底避免长文本卡顿。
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
 * 构建同分异构场景组索引（仅包含至少 2 个场景的有效同构组）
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
 * 获取某场景所在同分异构组的全部成员（包含自身；若未成组则返回空数组）
 */
export function getVariantGroupMembers(cards: PlotCard[], card: PlotCard): PlotCard[] {
  const gid = card.variantGroupId?.trim();
  if (!gid) return [];
  const members = cards.filter((c) => c.variantGroupId === gid);
  return members.length >= 2 ? members : [];
}
