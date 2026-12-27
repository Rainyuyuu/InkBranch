import type { NovelData } from '../types/novel';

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
