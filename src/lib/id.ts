/**
 * 生成全局唯一 ID（优先使用 Web 标准 window.crypto.randomUUID，避免毫秒级连续创建撞 ID）
 */
export function makeId(prefix: string): string {
  const winCrypto = typeof window !== 'undefined' ? window.crypto : undefined;
  if (winCrypto && typeof winCrypto.randomUUID === 'function') {
    return `${prefix}-${winCrypto.randomUUID().slice(0, 12)}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}
