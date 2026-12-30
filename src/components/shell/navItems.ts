import type React from 'react';
import {
  BookMarked,
  BookOpen,
  Flag,
  GitBranch,
  Layers,
  PenLine,
  Sparkles,
  Users,
} from 'lucide-react';
import type { RepoSnapshot, ViewMode } from '../../types/novel';

export type NavSectionId = 'create' | 'world' | 'git';

export interface NavItemDef {
  id: ViewMode;
  label: string;
  enLabel: string;
  shortZh: string;
  shortEn: string;
  desc: string;
  enDesc: string;
  shortcut: string;
  section: NavSectionId;
  icon: React.FC<{ className?: string; style?: React.CSSProperties }>;
}

export interface NavSectionDef {
  id: NavSectionId;
  label: string;
  enLabel: string;
}

export interface NavBadge {
  text: string;
  tone?: 'amber' | 'vermilion' | 'muted';
}

export interface NavBadgeCounts {
  activeInspCount: number;
  plotCardCount: number;
  chapterCount: number;
  linkedWriteChapterCount: number;
  characterCount: number;
  worldEntryCount: number;
  openForeCount: number;
  branchCount: number;
}

export const NAV_ITEMS: NavItemDef[] = [
  {
    id: 'inspirations',
    label: '灵感素材库',
    enLabel: 'Inspirations & materials',
    shortZh: '灵感素材',
    shortEn: 'Materials',
    desc: '跨项目灵感碎片、考据素材、库内笔记与情绪板',
    enDesc: 'Global sparks, reference materials, vault notes & moodboard',
    shortcut: 'Ctrl+1',
    section: 'create',
    icon: Sparkles,
  },
  {
    id: 'scenes',
    label: '剧情',
    enLabel: 'Plot',
    shortZh: '剧情',
    shortEn: 'Plot',
    desc: '画布发散、高密度清单、进程图与伏笔管理',
    enDesc: 'Canvas, compact list, Gantt progress & foreshadowing',
    shortcut: 'Ctrl+2',
    section: 'create',
    icon: Layers,
  },
  {
    id: 'chapters',
    label: '章节编排',
    enLabel: 'Chapters',
    shortZh: '章节',
    shortEn: 'Chapters',
    desc: '把场景拼成章并复制细纲',
    enDesc: 'Assemble scenes into chapters and copy writing briefs',
    shortcut: 'Ctrl+3',
    section: 'create',
    icon: BookMarked,
  },
  {
    id: 'write',
    label: '写作',
    enLabel: 'Write',
    shortZh: '写作',
    shortEn: 'Write',
    desc: '排章节、对照简报与沉浸写正文',
    enDesc: 'Assemble chapters, handoff briefs & manuscript studio',
    shortcut: 'Ctrl+4',
    section: 'create',
    icon: PenLine,
  },
  {
    id: 'characters',
    label: '角色关系',
    enLabel: 'Characters',
    shortZh: '角色',
    shortEn: 'Characters',
    desc: '档案与随剧情状态演变',
    enDesc: 'Character profiles, relationship graph & state evolution',
    shortcut: 'Ctrl+5',
    section: 'world',
    icon: Users,
  },
  {
    id: 'world',
    label: '设定与角色',
    enLabel: 'Codex & Cast',
    shortZh: '设定',
    shortEn: 'Codex',
    desc: '角色档案、世界词条、关系网与交互地图',
    enDesc: 'Characters, worldbuilding codex, relationship graph & maps',
    shortcut: 'Ctrl+6',
    section: 'world',
    icon: BookOpen,
  },
  {
    id: 'foreshadowing',
    label: '伏笔坑位',
    enLabel: 'Foreshadowing',
    shortZh: '伏笔',
    shortEn: 'Threads',
    desc: '埋坑、推进与回收追踪',
    enDesc: 'Track plants, hints, payoffs & recovery rate',
    shortcut: 'Ctrl+7',
    section: 'world',
    icon: Flag,
  },
  {
    id: 'branches',
    label: '剧情分支',
    enLabel: 'Branches',
    shortZh: '分支',
    shortEn: 'Branches',
    desc: 'Git 分支与挑拣合并',
    enDesc: 'Multi-branch story DAG, semantic diff & selective merge',
    shortcut: 'Ctrl+8',
    section: 'git',
    icon: GitBranch,
  },
];

export const NAV_SECTIONS: NavSectionDef[] = [
  { id: 'create', label: '创作空间', enLabel: 'Workspace' },
  { id: 'world', label: '世界与脉络', enLabel: 'Story codex' },
  { id: 'git', label: '平行演化', enLabel: 'Branching' },
];

export function computeNavBadgeCounts(
  repo: RepoSnapshot,
  activeInspCount: number
): NavBadgeCounts {
  const { data } = repo;
  const chapters = data.chapters ?? [];
  return {
    activeInspCount,
    plotCardCount: data.plotCards.length,
    chapterCount: chapters.length,
    linkedWriteChapterCount: chapters.filter((c) => Boolean(c.linkedNotePath?.trim())).length,
    characterCount: data.characters.length,
    worldEntryCount: data.worldEntries.length,
    openForeCount: (data.foreshadowings ?? []).filter((f) => f.status === 'open').length,
    branchCount: repo.branches.length,
  };
}

export function getNavBadgeCount(id: ViewMode, counts: NavBadgeCounts): NavBadge | null {
  switch (id) {
    case 'inspirations':
      return counts.activeInspCount > 0
        ? { text: String(counts.activeInspCount), tone: 'amber' }
        : null;
    case 'scenes':
      return { text: String(counts.plotCardCount), tone: 'muted' };
    case 'chapters':
      return counts.chapterCount > 0
        ? { text: String(counts.chapterCount), tone: 'muted' }
        : null;
    case 'write':
      return counts.linkedWriteChapterCount > 0
        ? { text: String(counts.linkedWriteChapterCount), tone: 'muted' }
        : null;
    case 'characters':
      return counts.characterCount > 0
        ? { text: String(counts.characterCount), tone: 'muted' }
        : null;
    case 'world': {
      const total = counts.characterCount + counts.worldEntryCount;
      return total > 0 ? { text: String(total), tone: 'muted' } : null;
    }
    case 'foreshadowing':
      return counts.openForeCount > 0
        ? { text: String(counts.openForeCount), tone: 'vermilion' }
        : null;
    case 'branches':
      return { text: String(counts.branchCount), tone: 'muted' };
    default:
      return null;
  }
}
