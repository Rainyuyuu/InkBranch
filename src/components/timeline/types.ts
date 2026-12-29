import type { PlotStatus } from '../../types/novel';

export type DensityMode = 'full' | 'compact' | 'line';

export type ChapterFilterState = 'all' | 'assigned' | 'unassigned';

export interface TimelineFilterState {
  charId: string;
  worldId: string;
  status: 'all' | PlotStatus;
  tag: string;
  chapState: ChapterFilterState;
  foreOnly: boolean;
}

export const INITIAL_TIMELINE_FILTERS: TimelineFilterState = {
  charId: 'all',
  worldId: 'all',
  status: 'all',
  tag: 'all',
  chapState: 'all',
  foreOnly: false,
};

export interface SceneForeInfo {
  total: number;
  open: number;
}

export const TIMELINE_STATUS_BADGE_CLASS: Record<PlotStatus, string> = {
  idea: 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]',
  draft: 'bg-[var(--accent-indigo-soft)] text-[var(--accent-indigo)]',
  locked: 'bg-[var(--accent-sage-soft)] text-[var(--accent-sage)]',
  cut: 'bg-[var(--bg-subtle)] text-[var(--text-faint)] line-through',
};
