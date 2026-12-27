/**
 * 生成全局唯一 ID（优先使用 Web / Node 标准 crypto.randomUUID，避免毫秒级连续创建撞 ID）
 */
export function makeId(prefix: string): string {
  const g = typeof globalThis !== 'undefined' ? (globalThis as { crypto?: Crypto }) : {};
  if (g.crypto && typeof g.crypto.randomUUID === 'function') {
    return `${prefix}-${g.crypto.randomUUID().slice(0, 12)}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}
