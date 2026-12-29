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

let registered: RegisteredHostBridges = {};

/**
 * 在 Obsidian 插件等宿主环境中注册桥接实例，避免向全局 `window` 对象挂载自定义属性。
 */
export function setHostBridges(bridges: RegisteredHostBridges): void {
  registered = { ...bridges };
}

export function clearHostBridges(): void {
  registered = {};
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
