import type {
  InkBranchHostAPI,
  InkBranchInspirationBridge,
  ObsidianHostBridge,
} from '../types/novel';

interface RegisteredHostBridges {
  api?: InkBranchHostAPI;
  inspirations?: InkBranchInspirationBridge;
  obsidian?: ObsidianHostBridge;
}

type FlushHandler = () => Promise<void> | void;

let registered: RegisteredHostBridges = {};
let registeredOwner: symbol | null = null;
const flushHandlers = new Set<FlushHandler>();

/**
 * 在 Obsidian 插件等宿主环境中注册桥接实例，避免向全局 `window` 对象挂载自定义属性。
 * 可选传入 owner symbol，防止旧插件实例异步卸载时误清空新实例的桥接。
 */
export function setHostBridges(bridges: RegisteredHostBridges, owner?: symbol): void {
  registered = { ...bridges };
  registeredOwner = owner ?? null;
}

export function clearHostBridges(owner?: symbol): void {
  if (owner && registeredOwner && registeredOwner !== owner) {
    return;
  }
  registered = {};
  registeredOwner = null;
}

/**
 * 注册在插件卸载或视图关闭前执行的同步/异步落盘回调，返回注销函数。
 */
export function registerBeforeUnloadFlush(handler: FlushHandler): () => void {
  flushHandlers.add(handler);
  return () => {
    flushHandlers.delete(handler);
  };
}

/**
 * 在宿主桥接注销前，立即触发所有挂起的落盘任务并等待其落盘完成。
 */
export async function flushRegisteredHostHandlers(): Promise<void> {
  const snapshot = Array.from(flushHandlers);
  if (snapshot.length === 0) return;
  await Promise.allSettled(
    snapshot.map(async (fn) => {
      await fn();
    })
  );
}

export function getHostAPI(): InkBranchHostAPI | undefined {
  if (registered.api) return registered.api;
  if (typeof window !== 'undefined' && window.inkbranchAPI) {
    return window.inkbranchAPI;
  }
  return undefined;
}

export function getHostInspirations(): InkBranchInspirationBridge | undefined {
  if (registered.inspirations) return registered.inspirations;
  if (typeof window !== 'undefined' && window.inkbranchInspirations) {
    return window.inkbranchInspirations;
  }
  return undefined;
}

export function getObsidianHost(): ObsidianHostBridge | undefined {
  if (registered.obsidian) return registered.obsidian;
  if (typeof window !== 'undefined' && window.inkbranchObsidian) {
    return window.inkbranchObsidian;
  }
  return undefined;
}

export function isRunningInObsidian(): boolean {
  const api = getHostAPI();
  const obs = getObsidianHost();
  return Boolean(api?.isObsidian || obs?.isObsidian);
}

/**
 * In Obsidian, returns true only when InkBranch is the currently active view
 * (checked via the official `workspace.getActiveViewOfType`, never the deprecated `activeLeaf`).
 * Outside Obsidian, returns true.
 */
export function isObsidianViewActive(): boolean {
  const obs = getObsidianHost();
  if (!obs) return true;
  if (typeof obs.isActiveView === 'function') {
    return obs.isActiveView();
  }
  return true;
}
