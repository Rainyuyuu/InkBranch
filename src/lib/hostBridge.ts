import type {
  InkBranchElectronAPI,
  InkBranchInspirationBridge,
  ObsidianHostBridge,
} from '../types/novel';

interface RegisteredHostBridges {
  api?: InkBranchElectronAPI;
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

export function getHostAPI(): InkBranchElectronAPI | undefined {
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
