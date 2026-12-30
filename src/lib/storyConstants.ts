import type { Locale } from './i18n';
import type {
  ForeshadowingKind,
  ForeshadowingStatus,
  PlotCard,
  PlotStatus,
} from '../types/novel';

export const TRACK_COLORS = [
  '#2B4C7E',
  '#C04A3A',
  '#4E7A65',
  '#B57B2C',
  '#735D78',
  '#3B6E8C',
] as const;

export const CHAR_COLORS = [
  '#2B4C7E',
  '#4E7A65',
  '#9E3A2F',
  '#B57B2C',
  '#735D78',
  '#2E6F7E',
] as const;

export const DAG_LANE_COLORS = [
  '#2B4C7E',
  '#B84333',
  '#436E5A',
  '#A87124',
  '#735D78',
  '#2E6F7E',
] as const;

export interface PlotStatusMeta {
  id: PlotStatus;
  zh: string;
  en: string;
  badgeClass: string;
  dotColor: string;
}

export const PLOT_STATUS_LIST: readonly PlotStatusMeta[] = [
  {
    id: 'idea',
    zh: '待构思',
    en: 'Idea',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    dotColor: '#B46914',
  },
  {
    id: 'draft',
    zh: '细纲',
    en: 'Outline',
    badgeClass: 'bg-blue-500/15 text-blue-700 dark:text-blue-300',
    dotColor: '#2B4C7E',
  },
  {
    id: 'locked',
    zh: '已写完',
    en: 'Written',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    dotColor: '#1D7A59',
  },
  {
    id: 'cut',
    zh: '暂弃',
    en: 'Cut',
    badgeClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
    dotColor: '#C94035',
  },
] as const;

export const PLOT_STATUS_MAP: Record<PlotStatus, PlotStatusMeta> = {
  idea: PLOT_STATUS_LIST[0],
  draft: PLOT_STATUS_LIST[1],
  locked: PLOT_STATUS_LIST[2],
  cut: PLOT_STATUS_LIST[3],
};

export function getPlotStatusLabel(status: PlotStatus | string, locale: Locale = 'zh'): string {
  const meta = PLOT_STATUS_MAP[status as PlotStatus];
  if (!meta) return String(status);
  return locale === 'en' ? meta.en : meta.zh;
}

export const OFFSCREEN_NODE_STYLE = {
  color: '#735D78',
  softBg: 'rgba(115, 93, 120, 0.14)',
} as const;

export function isOffscreenPlotCard(card: Pick<PlotCard, 'isOffscreen'>): boolean {
  return Boolean(card.isOffscreen);
}

export interface ForeshadowingStatusMeta {
  id: ForeshadowingStatus;
  zh: string;
  en: string;
  color: string;
  bg: string;
}

export const FORESHADOWING_STATUS_MAP: Record<ForeshadowingStatus, ForeshadowingStatusMeta> = {
  open: {
    id: 'open',
    zh: '待回收',
    en: 'Open',
    color: 'var(--accent-vermilion)',
    bg: 'var(--accent-vermilion-soft)',
  },
  resolved: {
    id: 'resolved',
    zh: '已回收',
    en: 'Resolved',
    color: 'var(--accent-sage)',
    bg: 'var(--accent-sage-soft)',
  },
  dropped: {
    id: 'dropped',
    zh: '已废弃',
    en: 'Dropped',
    color: 'var(--text-faint)',
    bg: 'var(--bg-subtle)',
  },
};

export function getForeshadowingStatusLabel(
  status: ForeshadowingStatus | string,
  locale: Locale = 'zh'
): string {
  const meta = FORESHADOWING_STATUS_MAP[status as ForeshadowingStatus];
  if (!meta) return String(status);
  return locale === 'en' ? meta.en : meta.zh;
}

export interface ForeshadowingKindMeta {
  id: ForeshadowingKind;
  zh: string;
  en: string;
  color: string;
}

export const FORESHADOWING_KIND_MAP: Record<ForeshadowingKind, ForeshadowingKindMeta> = {
  plant: { id: 'plant', zh: '埋坑', en: 'Plant', color: '#B84333' },
  hint: { id: 'hint', zh: '推进', en: 'Hint', color: '#A87124' },
  payoff: { id: 'payoff', zh: '回收', en: 'Payoff', color: '#436E5A' },
};

export function getForeshadowingKindLabel(
  kind: ForeshadowingKind | string,
  locale: Locale = 'zh'
): string {
  const meta = FORESHADOWING_KIND_MAP[kind as ForeshadowingKind];
  if (!meta) return String(kind);
  return locale === 'en' ? meta.en : meta.zh;
}

const KNOWN_BRANCH_LABELS: Record<string, { zh: string; en: string }> = {
  main: { zh: '主线', en: 'Main' },
  'alt/dark-clockwork': { zh: '暗黑宿命线', en: 'Dark Clockwork' },
  'alt/rebellion': { zh: '群像反叛线', en: 'Rebellion' },
};

/**
 * 将底层分支标识（如 main、alt/dark-clockwork、what-if/xxx）转为创作者友好的显示名，
 * 保留底层 key 完全向后兼容旧作品目录。
 */
export function formatBranchDisplayName(name: string, locale: Locale = 'zh'): string {
  const trimmed = (name || '').trim();
  if (!trimmed) return locale === 'en' ? 'Main' : '主线';
  const preset = KNOWN_BRANCH_LABELS[trimmed];
  if (preset) return locale === 'en' ? preset.en : preset.zh;
  if (/^alt\//i.test(trimmed)) {
    const rest = trimmed.slice(4).trim();
    if (!rest) return locale === 'en' ? 'Branch' : '平行线';
    return locale === 'en' ? `Branch · ${rest}` : `支线 · ${rest}`;
  }
  if (/^what-if\//i.test(trimmed)) {
    const rest = trimmed.slice(8).trim();
    if (!rest) return locale === 'en' ? 'What-If' : '设想线';
    return locale === 'en' ? `What-If · ${rest}` : `设想 · ${rest}`;
  }
  return trimmed;
}

export function suggestWhatIfBranchName(sceneTitle: string, locale: Locale = 'zh'): string {
  const clean = sceneTitle
    .trim()
    .replace(/[\s/\\:?*[\]@{~^]+/g, '')
    .slice(0, 10);
  if (locale === 'en') {
    return clean ? `${clean}-alternate` : 'alternate-arc';
  }
  return clean ? `${clean}-另一走向` : '另一走向';
}
