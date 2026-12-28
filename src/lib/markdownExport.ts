import type { NovelData } from '../types/novel';
import {
  analyzeForeshadowing,
  getCharacterStateTimeline,
  getEntityPresenceByAct,
  getSortedActs,
  isSceneUnassigned,
} from './storyAnalytics';

const STATUS_LABEL: Record<string, string> = {
  idea: '待构思',
  draft: '细纲',
  locked: '已写完',
  cut: '弃稿',
};

export function generateOutlineMarkdown(data: NovelData, branchName = 'main'): string {
  const lines: string[] = [];
  lines.push(`# ${data.meta.title}${data.meta.subtitle ? `：${data.meta.subtitle}` : ''}`);
  lines.push('');
  lines.push(`> **剧情分支**：\`${branchName}\`  |  **题材**：${data.meta.genre || '未设定'}  |  **作者**：${data.meta.author || '未署名'}`);
  if (data.meta.logline) {
    lines.push(`> **一句话梗概**：${data.meta.logline}`);
  }
  lines.push('');

  const sortedChapters = [...(data.chapters ?? [])].sort((a, b) => a.order - b.order);
  const sceneMap = new Map(data.plotCards.map((p) => [p.id, p]));

  if (sortedChapters.length > 0) {
    lines.push('---');
    lines.push('## 〇、章节编排（由场景组成）');
    lines.push('');
    for (const ch of sortedChapters) {
      lines.push(`### ${ch.title}（${STATUS_LABEL[ch.status] ?? ch.status}）`);
      if (ch.notes) lines.push(`> 备注：${ch.notes}`);
      if (ch.sceneIds.length === 0) {
        lines.push('- _尚未编入场景_');
      } else {
        ch.sceneIds.forEach((sid, idx) => {
          const sc = sceneMap.get(sid);
          if (sc) {
            lines.push(`${idx + 1}. **${sc.title}**${sc.timeLabel ? `（${sc.timeLabel}）` : ''}：${sc.summary || '—'}`);
          }
        });
      }
      if (ch.draft && ch.draft.trim()) {
        lines.push('');
        lines.push('#### 章节草稿 / 细纲');
        lines.push('');
        lines.push(ch.draft.trim());
      }
      lines.push('');
    }
  }

  lines.push('---');
  lines.push('## 一、场景大纲');
  lines.push('');

  const rowLabel = data.axisLabels?.rowLabel || '线索';
  const sortedActs = [...data.acts].sort((a, b) => a.order - b.order);
  const trackMap = new Map(data.tracks.map((t) => [t.id, t]));
  const charMap = new Map(data.characters.map((c) => [c.id, c]));
  const worldMap = new Map(data.worldEntries.map((w) => [w.id, w]));

  for (const act of sortedActs) {
    lines.push(`### ${act.name}${act.timeframe ? `（${act.timeframe}）` : ''}`);
    if (act.description) {
      lines.push(act.description);
      lines.push('');
    }
    const cards = data.plotCards
      .filter((c) => c.actId === act.id)
      .sort((a, b) => {
        const ta = trackMap.get(a.trackId)?.order ?? 0;
        const tb = trackMap.get(b.trackId)?.order ?? 0;
        return a.order - b.order || ta - tb;
      });

    if (cards.length === 0) {
      lines.push('_本段暂无情节卡_');
      lines.push('');
      continue;
    }

    for (const card of cards) {
      const trackName = trackMap.get(card.trackId)?.name ?? '未分组';
      const chars = card.characterIds.map((id) => charMap.get(id)?.name).filter(Boolean).join('、');
      const worlds = card.worldIds.map((id) => worldMap.get(id)?.title).filter(Boolean).join('、');
      lines.push(`#### ${card.timeLabel ? `[${card.timeLabel}] ` : ''}${card.title}`);
      lines.push(
        `- **${rowLabel}**：${trackName} | **状态**：${STATUS_LABEL[card.status] ?? card.status}`
      );
      if (chars) lines.push(`- **出场角色**：${chars}`);
      if (worlds) lines.push(`- **关联设定**：${worlds}`);
      if (card.summary) lines.push(`- **概要**：${card.summary}`);
      if (card.beats.length > 0) {
        lines.push('- **关键桥段**：');
        for (const beat of card.beats) {
          lines.push(`  - ${beat}`);
        }
      }
      if (card.stateChanges && card.stateChanges.length > 0) {
        lines.push('- **人物状态变动**：');
        for (const st of card.stateChanges) {
          const cname = charMap.get(st.characterId)?.name ?? st.characterId;
          lines.push(`  - **${cname}** [${st.category}]：${st.detail}`);
        }
      }
      if (card.notes) {
        lines.push(`- **备注**：${card.notes}`);
      }
      lines.push('');
    }
  }

  lines.push('---');
  lines.push('## 二、角色档案与关系');
  lines.push('');
  for (const ch of data.characters) {
    lines.push(`### ${ch.name}${ch.alias ? `（${ch.alias}）` : ''}${ch.role ? ` · ${ch.role}` : ''}`);
    if (ch.archetype || ch.faction) {
      lines.push(`- **定位 / 阵营**：${[ch.archetype, ch.faction].filter(Boolean).join(' / ')}`);
    }
    if (ch.summary) lines.push(`- **人物简述**：${ch.summary}`);
    if (ch.fateInBranch) lines.push(`- **本分支去向 / 结局**：${ch.fateInBranch}`);
    if (ch.notes) lines.push(`- **备注**：${ch.notes}`);
    lines.push('');
  }

  if (data.relations.length > 0) {
    lines.push('### 角色关系表');
    for (const rel of data.relations) {
      const src = charMap.get(rel.sourceId)?.name ?? rel.sourceId;
      const dst = charMap.get(rel.targetId)?.name ?? rel.targetId;
      lines.push(`- **${src} → ${dst}**（${rel.label}）：${rel.description || '—'}`);
    }
    lines.push('');
  }

  lines.push('---');
  lines.push('## 三、世界观与设定百科');
  lines.push('');
  for (const w of data.worldEntries) {
    lines.push(`### ${w.category ? `[${w.category}] ` : ''}${w.title}`);
    if (w.summary) lines.push(`> ${w.summary}`);
    if (w.attributes.length > 0) {
      for (const attr of w.attributes) {
        lines.push(`- **${attr.key}**：${attr.value}`);
      }
    }
    if (w.details) {
      lines.push('');
      lines.push(w.details);
    }
    lines.push('');
  }

  const foreshadowings = data.foreshadowings ?? [];
  if (foreshadowings.length > 0) {
    const FORE_STATUS: Record<string, string> = {
      open: '待回收',
      resolved: '已回收',
      dropped: '已废弃',
    };
    const KIND_CN: Record<string, string> = {
      plant: '埋坑',
      hint: '推进',
      payoff: '回收',
    };
    lines.push('---');
    lines.push('## 四、伏笔与坑位追踪');
    lines.push('');
    for (const f of foreshadowings) {
      lines.push(`### ${f.title}（${FORE_STATUS[f.status] ?? f.status}）`);
      if (f.summary) lines.push(`> ${f.summary}`);
      if (f.authorNote) lines.push(`- **备注**：${f.authorNote}`);
      for (const m of f.milestones) {
        const sc = sceneMap.get(m.sceneId);
        lines.push(`- [${KIND_CN[m.kind] ?? m.kind}] **${sc?.title ?? '（场景已删除）'}**：${m.note || '—'}`);
      }
      lines.push('');
    }
  }

  return lines.join('\n');
}

export interface ForeshadowingStats {
  total: number;
  open: number;
  resolved: number;
  dropped: number;
  warningCount: number;
  recoveryRate: number; // 0..100，分母为 total - dropped
}

export function computeForeshadowingStats(data: NovelData): ForeshadowingStats {
  const threads = data.foreshadowings ?? [];
  const total = threads.length;
  const open = threads.filter((t) => t.status === 'open').length;
  const resolved = threads.filter((t) => t.status === 'resolved').length;
  const dropped = threads.filter((t) => t.status === 'dropped').length;
  const activeTotal = total - dropped;
  const recoveryRate = activeTotal > 0 ? Math.round((resolved / activeTotal) * 100) : 0;
  const warningCount = threads.filter(
    (t) => analyzeForeshadowing(t, data).warnings.length > 0
  ).length;
  return { total, open, resolved, dropped, warningCount, recoveryRate };
}

/**
 * 写前速览 / 未填坑清单（紧凑文本，一键复制给外部写作软件或开新卷前快速复盘）
 */
export function generatePreWritingChecklistMarkdown(
  data: NovelData,
  branchName = 'main',
  locale: 'zh' | 'en' = 'zh'
): string {
  const en = locale === 'en';
  const stats = computeForeshadowingStats(data);
  const threads = data.foreshadowings ?? [];
  const openThreads = threads.filter((t) => t.status === 'open');
  const warningThreads = threads
    .map((t) => ({ thread: t, health: analyzeForeshadowing(t, data) }))
    .filter((x) => x.health.warnings.length > 0);

  const missingChars = data.characters
    .map((ch) => ({ ch, presence: getEntityPresenceByAct('character', ch.id, data) }))
    .filter((x) => x.presence.isMissingLong);

  const lines: string[] = [];
  lines.push(
    en
      ? `# ${data.meta.title} — Pre-Writing Checklist & Unresolved Threads`
      : `# ${data.meta.title} · 写前速览与未填坑清单`
  );
  lines.push('');
  lines.push(
    en
      ? `> Branch: \`${branchName}\` | Recovery Rate: **${stats.recoveryRate}%** (${stats.resolved}/${stats.total - stats.dropped} active) | Open: ${stats.open} | Warnings: ${stats.warningCount}`
      : `> 剧情分支：\`${branchName}\` | 伏笔回收率：**${stats.recoveryRate}%**（已回收 ${stats.resolved} / 有效 ${stats.total - stats.dropped}）| 待回收：${stats.open} | 异常预警：${stats.warningCount}`
  );
  lines.push('');

  lines.push(en ? '## 1. Open Foreshadowing Threads' : '## 一、待回收伏笔清单');
  if (openThreads.length === 0) {
    lines.push(en ? '- _No open threads right now._' : '- _当前没有待回收的伏笔坑位。_');
  } else {
    for (const t of openThreads) {
      const h = analyzeForeshadowing(t, data);
      const latest = h.sortedMilestones[h.sortedMilestones.length - 1];
      const latestLoc = latest?.scene
        ? `${latest.actName ? `${latest.actName} / ` : ''}${latest.scene.title}`
        : en
          ? 'Unlinked'
          : '尚未绑定场景';
      lines.push(
        `- [ ] **${t.title}**${t.summary ? ` — ${t.summary}` : ''} （${en ? 'Latest' : '最近节点'}：${latestLoc}）`
      );
      if (t.authorNote.trim()) {
        lines.push(`  - ${en ? 'Note' : '备注'}：${t.authorNote.trim()}`);
      }
    }
  }
  lines.push('');

  if (warningThreads.length > 0) {
    lines.push(en ? '## 2. Timeline & Structural Warnings' : '## 二、伏笔异常预警');
    for (const { thread, health } of warningThreads) {
      lines.push(`- **${thread.title}**：${health.warnings.join('；')}`);
    }
    lines.push('');
  }

  lines.push(en ? '## 3. Character Absence Reminders' : '## 三、人物出场防掉线提醒');
  if (missingChars.length === 0) {
    lines.push(
      en
        ? '- _All active characters have appeared within recent arcs._'
        : '- _所有已出场角色近期均有露面，暂无连续多卷掉线角色。_'
    );
  } else {
    for (const { ch, presence } of missingChars) {
      lines.push(
        en
          ? `- **${ch.name}** (${presence.totalAppearances} scenes total) — absent for the last **${presence.trailingGapActs}** column(s)`
          : `- **${ch.name}**（累计出场 ${presence.totalAppearances} 场）— 已连续 **${presence.trailingGapActs}** 卷/段未出场`
      );
    }
  }

  return lines.join('\n');
}

/**
 * 整书设定集 & 节奏复盘导出（Markdown）：
 * 包含总览指标、未填坑清单、人物出场节奏矩阵与最新状态、角色关系、世界设定集与全量伏笔归档。
 */
export function generateStoryBibleMarkdown(
  data: NovelData,
  branchName = 'main',
  locale: 'zh' | 'en' = 'zh'
): string {
  const en = locale === 'en';
  const stats = computeForeshadowingStats(data);
  const acts = getSortedActs(data);
  const sceneMap = new Map(data.plotCards.map((p) => [p.id, p]));
  const charMap = new Map(data.characters.map((c) => [c.id, c]));
  const unassignedCount = data.plotCards.filter((p) => isSceneUnassigned(p, data)).length;
  const doneScenes = data.plotCards.filter((p) => p.status === 'locked').length;
  const colLabel = data.axisLabels?.columnLabel || (en ? 'Volume / Arc' : '卷 / 篇章');

  const lines: string[] = [];
  lines.push(
    en
      ? `# ${data.meta.title} — Story Bible & Rhythm Review`
      : `# ${data.meta.title} · 整书设定集与写前复盘`
  );
  lines.push('');
  lines.push(
    en
      ? `> **Branch**: \`${branchName}\` | **Genre**: ${data.meta.genre || 'Unset'} | **Author**: ${data.meta.author || 'Anonymous'}`
      : `> **剧情分支**：\`${branchName}\` | **题材**：${data.meta.genre || '未设定'} | **作者**：${data.meta.author || '未署名'}`
  );
  if (data.meta.logline) {
    lines.push(`> **${en ? 'Logline' : '一句话梗概'}**：${data.meta.logline}`);
  }
  lines.push('');

  lines.push(en ? '## Overview Metrics' : '## 总览指标');
  lines.push('');
  lines.push(
    en
      ? `| Scenes | Completed | Unassigned | Characters | World Entries | Foreshadowing Recovery |`
      : `| 场景总数 | 已写完 | 待安排 | 角色数 | 设定词条 | 伏笔回收率 |`
  );
  lines.push('| :---: | :---: | :---: | :---: | :---: | :---: |');
  lines.push(
    `| ${data.plotCards.length} | ${doneScenes} | ${unassignedCount} | ${data.characters.length} | ${data.worldEntries.length} | ${stats.recoveryRate}% (${stats.resolved}/${stats.total - stats.dropped}) |`
  );
  lines.push('');

  // Pre-writing checklist section
  lines.push('---');
  lines.push('');
  lines.push(generatePreWritingChecklistMarkdown(data, branchName, locale).split('\n').slice(4).join('\n'));
  lines.push('');

  // Character Pacing Matrix
  lines.push('---');
  lines.push(en ? `## Character Appearance Rhythm (by ${colLabel})` : `## 人物出场节奏矩阵（按${colLabel}）`);
  lines.push('');
  if (data.characters.length === 0) {
    lines.push(en ? '_No characters yet._' : '_暂无角色数据。_');
  } else {
    const actHeaders = acts.map((a) => a.name.replace(/\|/g, '/'));
    const headerRow = [
      en ? 'Character' : '角色',
      en ? 'Total' : '总出场',
      ...actHeaders,
      en ? 'Latest State / Pacing' : '最新状态 / 节奏提醒',
    ];
    lines.push(`| ${headerRow.join(' | ')} |`);
    lines.push(`| ${headerRow.map((_, i) => (i === 0 || i === headerRow.length - 1 ? ':---' : ':---:')).join(' | ')} |`);

    for (const ch of data.characters) {
      const presence = getEntityPresenceByAct('character', ch.id, data);
      const states = getCharacterStateTimeline(ch.id, data);
      const latestMap = new Map<string, string>();
      for (const s of states) {
        latestMap.set(s.change.category, s.change.detail);
      }
      const stateParts = Array.from(latestMap.entries()).map(([k, v]) => `${k}:${v}`);
      if (presence.isMissingLong) {
        stateParts.unshift(
          en
            ? `Absent ${presence.trailingGapActs} arcs`
            : `连续 ${presence.trailingGapActs} 卷未出场`
        );
      }
      const counts = presence.perAct.map((p) => (p.count > 0 ? String(p.count) : '·'));
      const row = [
        `**${ch.name.replace(/\|/g, '/')}**`,
        String(presence.totalAppearances),
        ...counts,
        (stateParts.join('；') || '—').replace(/\|/g, '/'),
      ];
      lines.push(`| ${row.join(' | ')} |`);
    }
  }
  lines.push('');

  // Full Character Profiles & Relations
  lines.push('---');
  lines.push(en ? '## Character Codex & Relationships' : '## 角色档案与关系表');
  lines.push('');
  for (const ch of data.characters) {
    lines.push(`### ${ch.name}${ch.alias ? `（${ch.alias}）` : ''}${ch.role ? ` · ${ch.role}` : ''}`);
    if (ch.faction || ch.archetype || ch.age) {
      lines.push(
        `- **${en ? 'Profile' : '定位 / 阵营 / 年龄'}**：${[ch.archetype, ch.faction, ch.age].filter(Boolean).join(' / ')}`
      );
    }
    if (ch.summary) lines.push(`- **${en ? 'Summary' : '简述'}**：${ch.summary}`);
    if (ch.motivation) lines.push(`- **${en ? 'Motivation' : '动机'}**：${ch.motivation}`);
    if (ch.flaw) lines.push(`- **${en ? 'Flaw' : '弱点'}**：${ch.flaw}`);
    if (ch.arc) lines.push(`- **${en ? 'Arc' : '人物弧光'}**：${ch.arc}`);
    if (ch.fateInBranch) lines.push(`- **${en ? 'Branch Fate' : '本分支去向'}**：${ch.fateInBranch}`);
    if (ch.notes) lines.push(`- **${en ? 'Notes' : '备注'}**：${ch.notes}`);
    lines.push('');
  }
  if (data.relations.length > 0) {
    lines.push(en ? '### Relationships' : '### 角色关系');
    for (const rel of data.relations) {
      const src = charMap.get(rel.sourceId)?.name ?? rel.sourceId;
      const dst = charMap.get(rel.targetId)?.name ?? rel.targetId;
      lines.push(`- **${src} → ${dst}**（${rel.label}）：${rel.description || '—'}`);
    }
    lines.push('');
  }

  // Worldbuilding Codex grouped by custom category
  lines.push('---');
  lines.push(en ? '## Worldbuilding Codex' : '## 世界观设定集');
  lines.push('');
  if (data.worldEntries.length === 0) {
    lines.push(en ? '_No worldbuilding entries yet._' : '_暂无世界观设定词条。_');
  } else {
    const grouped = new Map<string, typeof data.worldEntries>();
    for (const w of data.worldEntries) {
      const cat = w.category.trim() || (en ? 'Uncategorized' : '未分类');
      const arr = grouped.get(cat) ?? [];
      arr.push(w);
      grouped.set(cat, arr);
    }
    for (const [cat, list] of grouped.entries()) {
      lines.push(`### ${cat}`);
      for (const w of list) {
        lines.push(`#### ${w.title}`);
        if (w.summary) lines.push(`> ${w.summary}`);
        for (const attr of w.attributes) {
          lines.push(`- **${attr.key}**：${attr.value}`);
        }
        if (w.details) {
          lines.push('');
          lines.push(w.details);
        }
        lines.push('');
      }
    }
  }

  // Full Foreshadowing Archive
  const threads = data.foreshadowings ?? [];
  if (threads.length > 0) {
    const FORE_STATUS: Record<string, string> = en
      ? { open: 'Open', resolved: 'Resolved', dropped: 'Dropped' }
      : { open: '待回收', resolved: '已回收', dropped: '已废弃' };
    const KIND_TXT: Record<string, string> = en
      ? { plant: 'Plant', hint: 'Hint', payoff: 'Payoff' }
      : { plant: '埋坑', hint: '推进', payoff: '回收' };
    lines.push('---');
    lines.push(en ? '## All Foreshadowing Threads' : '## 全部伏笔与坑位归档');
    lines.push('');
    for (const f of threads) {
      lines.push(`### ${f.title}（${FORE_STATUS[f.status] ?? f.status}）`);
      if (f.summary) lines.push(`> ${f.summary}`);
      if (f.authorNote) lines.push(`- **${en ? 'Notes' : '备注'}**：${f.authorNote}`);
      for (const m of f.milestones) {
        const sc = sceneMap.get(m.sceneId);
        lines.push(
          `- [${KIND_TXT[m.kind] ?? m.kind}] **${sc?.title ?? (en ? '(Deleted Scene)' : '（场景已删除）')}**：${m.note || '—'}`
        );
      }
      lines.push('');
    }
  }

  return lines.join('\n');
}
