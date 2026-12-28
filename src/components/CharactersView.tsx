import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  LayoutGrid,
  Link2,
  Network,
  Plus,
  Search,
  Trash2,
  Sparkles,
} from 'lucide-react';
import { getCharacterStateTimeline, getEntityPresenceByAct } from '../lib/storyAnalytics';
import { useNovel } from '../store/NovelContext';
import { useConfirm } from './ConfirmDialog';
import { useContextMenu } from './ContextMenu';

export const CharactersView: React.FC = () => {
  const confirm = useConfirm();
  const {
    repo,
    inspector,
    setInspector,
    addCharacter,
    updateCharacter,
    deleteCharacter,
    addRelation,
    updateRelation,
    deleteRelation,
    resolveAssetUrl,
    notify,
  } = useNovel();
  const { openContextMenu } = useContextMenu();

  const [mode, setMode] = useState<'graph' | 'cards'>('graph');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');

  const [dragNode, setDragNode] = useState<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    x: number;
    y: number;
  } | null>(null);

  const [relModalOpen, setRelModalOpen] = useState(false);
  const [relSource, setRelSource] = useState('');
  const [relTarget, setRelTarget] = useState('');
  const [relLabel, setRelLabel] = useState('');
  const [relColor, setRelColor] = useState('#2B4C7E');
  const [relDashed, setRelDashed] = useState(false);
  const [relDesc, setRelDesc] = useState('');
  const [selectedRelId, setSelectedRelId] = useState<string | null>(null);

  const data = repo?.data;

  const charMap = useMemo(
    () => new Map((data?.characters ?? []).map((c) => [c.id, c])),
    [data?.characters]
  );

  // Dynamically collect all custom roles defined by the author
  const uniqueRoles = useMemo(() => {
    if (!data) return [];
    const set = new Set<string>();
    for (const c of data.characters) {
      if (c.role.trim()) set.add(c.role.trim());
    }
    return Array.from(set);
  }, [data]);

  const filteredChars = useMemo(() => {
    if (!data) return [];
    return data.characters.filter((c) => {
      if (roleFilter !== 'all' && c.role.trim() !== roleFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          c.name.toLowerCase().includes(q) ||
          c.alias.toLowerCase().includes(q) ||
          c.role.toLowerCase().includes(q) ||
          c.faction.toLowerCase().includes(q) ||
          c.summary.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data, roleFilter, search]);

  if (!data) return null;

  const selectedRel = data.relations.find((r) => r.id === selectedRelId) ?? null;

  const handleCreateRelation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!relSource || !relTarget || relSource === relTarget) {
      notify('请选择两个不同的角色建立关系', 'error');
      return;
    }
    addRelation(relSource, relTarget, relLabel.trim() || '关系', relColor, relDashed, relDesc.trim());
    setRelLabel('');
    setRelDesc('');
    setRelDashed(false);
    setRelModalOpen(false);
    notify('已添加角色关系', 'success');
  };

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
      {/* Sleek Single-Row 48px Header */}
      <header
        className="h-12 px-5 border-b flex items-center justify-between gap-3 shrink-0"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="flex rounded-xl p-0.5 text-xs"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
          >
            <button
              onClick={() => setMode('graph')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition"
              style={{
                background: mode === 'graph' ? 'var(--bg-elevated)' : 'transparent',
                color: mode === 'graph' ? 'var(--text-ink)' : 'var(--text-muted)',
                boxShadow: mode === 'graph' ? 'var(--shadow-card)' : 'none',
              }}
            >
              <Network
                className="w-3.5 h-3.5"
                style={{ color: mode === 'graph' ? 'var(--accent-indigo)' : 'var(--text-faint)' }}
              />
              关系网
            </button>
            <button
              onClick={() => setMode('cards')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition"
              style={{
                background: mode === 'cards' ? 'var(--bg-elevated)' : 'transparent',
                color: mode === 'cards' ? 'var(--text-ink)' : 'var(--text-muted)',
                boxShadow: mode === 'cards' ? 'var(--shadow-card)' : 'none',
              }}
            >
              <LayoutGrid
                className="w-3.5 h-3.5"
                style={{ color: mode === 'cards' ? 'var(--accent-indigo)' : 'var(--text-faint)' }}
              />
              角色档案
            </button>
          </div>
          <span className="text-xs hidden lg:inline truncate" style={{ color: 'var(--text-faint)' }}>
            拖拽编排关系 · 双击人物打开档案 · 点击连线改名与配色
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => {
              if (data.characters.length >= 2) {
                setRelSource(data.characters[0].id);
                setRelTarget(data.characters[1].id);
              }
              setRelModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition hover:bg-[var(--bg-hover)]"
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-ink)',
            }}
          >
            <Link2 className="w-3.5 h-3.5" />
            新增关系
          </button>

          <button
            onClick={() => addCharacter()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer shadow-xs"
            style={{ background: 'var(--accent-indigo)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            新建角色
          </button>
        </div>
      </header>

      {/* Content */}
      {mode === 'graph' ? (
        <div className="flex-1 flex overflow-hidden">
          {/* Interactive Relationship Canvas */}
          <div
            className="flex-1 relative overflow-auto canvas-dot-grid select-none"
            onMouseMove={(e) => {
              if (!dragNode) return;
              const dx = e.clientX - dragNode.startX;
              const dy = e.clientY - dragNode.startY;
              setDragNode((cur) =>
                cur
                  ? {
                      ...cur,
                      x: Math.max(40, Math.round(cur.origX + dx)),
                      y: Math.max(40, Math.round(cur.origY + dy)),
                    }
                  : cur
              );
            }}
            onMouseUp={() => {
              if (dragNode && (dragNode.x !== dragNode.origX || dragNode.y !== dragNode.origY)) {
                updateCharacter(dragNode.id, { position: { x: dragNode.x, y: dragNode.y } });
              }
              setDragNode(null);
            }}
            onMouseLeave={() => {
              if (dragNode && (dragNode.x !== dragNode.origX || dragNode.y !== dragNode.origY)) {
                updateCharacter(dragNode.id, { position: { x: dragNode.x, y: dragNode.y } });
              }
              setDragNode(null);
            }}
            onClick={() => setSelectedRelId(null)}
          >
            {/* Floating relation quick editor when a relation line is clicked */}
            {selectedRel && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="sticky bottom-4 left-4 z-30 inline-flex flex-wrap items-center gap-2.5 paper-elevated rounded-xl px-3.5 py-2 text-xs ml-4 mt-4"
              >
                <span className="font-medium" style={{ color: 'var(--text-muted)' }}>
                  {charMap.get(selectedRel.sourceId)?.name} — {charMap.get(selectedRel.targetId)?.name}
                </span>
                <input
                  value={selectedRel.label}
                  onChange={(e) => updateRelation(selectedRel.id, { label: e.target.value })}
                  placeholder="关系文字"
                  className="w-28 px-2 py-1 rounded-md text-xs outline-none"
                  style={{
                    background: 'var(--bg-canvas)',
                    border: '1px solid var(--border-ink)',
                    color: 'var(--text-ink)',
                  }}
                />
                <input
                  type="color"
                  value={selectedRel.color || '#2B4C7E'}
                  onChange={(e) => updateRelation(selectedRel.id, { color: e.target.value })}
                  className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
                  title="自定义连线颜色"
                />
                <button
                  onClick={() => updateRelation(selectedRel.id, { dashed: !selectedRel.dashed })}
                  className="px-2 py-1 rounded-md text-[11px] cursor-pointer"
                  style={{
                    background: selectedRel.dashed ? 'var(--accent-indigo-soft)' : 'var(--bg-subtle)',
                    color: selectedRel.dashed ? 'var(--accent-indigo)' : 'var(--text-muted)',
                  }}
                >
                  {selectedRel.dashed ? '虚线' : '实线'}
                </button>
                <button
                  onClick={() => {
                    deleteRelation(selectedRel.id);
                    setSelectedRelId(null);
                  }}
                  className="p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
                  title="删除此关系"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="relative min-w-[680px] min-h-[600px] w-full h-full">
              {/* SVG relations */}
              <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible">
                {data.relations.map((rel) => {
                  const src = charMap.get(rel.sourceId);
                  const dst = charMap.get(rel.targetId);
                  if (!src || !dst) return null;
                  const lineColor = rel.color || '#2B4C7E';
                  const srcPos = dragNode?.id === src.id ? { x: dragNode.x, y: dragNode.y } : src.position;
                  const dstPos = dragNode?.id === dst.id ? { x: dragNode.x, y: dragNode.y } : dst.position;
                  const x1 = srcPos.x + 76;
                  const y1 = srcPos.y + 42;
                  const x2 = dstPos.x + 76;
                  const y2 = dstPos.y + 42;
                  const midX = (x1 + x2) / 2;
                  const midY = (y1 + y2) / 2;
                  const isSel = selectedRelId === rel.id;

                  return (
                    <g
                      key={rel.id}
                      className="pointer-events-auto cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedRelId(rel.id);
                      }}
                    >
                      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={14} />
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={lineColor}
                        strokeWidth={isSel ? 3.2 : 2}
                        strokeDasharray={rel.dashed ? '6 4' : undefined}
                        opacity={isSel ? 1 : 0.85}
                      />
                      {rel.label && (
                        <g transform={`translate(${midX}, ${midY})`}>
                          <rect
                            x={-(rel.label.length * 6 + 12)}
                            y={-11}
                            width={rel.label.length * 12 + 24}
                            height={22}
                            rx={11}
                            fill="var(--bg-elevated)"
                            stroke={isSel ? lineColor : 'var(--border-ink)'}
                            strokeWidth={isSel ? 1.8 : 1}
                          />
                          <text textAnchor="middle" dy="4" fontSize="11" fill="var(--text-ink)" fontWeight="500">
                            {rel.label}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}
              </svg>

              {/* Draggable Character Nodes */}
              {data.characters.map((ch) => {
                const isSelected = inspector?.kind === 'character' && inspector.id === ch.id;
                const appearanceCount = data.plotCards.filter((p) => p.characterIds.includes(ch.id)).length;
                const nodePos = dragNode?.id === ch.id ? { x: dragNode.x, y: dragNode.y } : ch.position;
                return (
                  <div
                    key={ch.id}
                    onMouseDown={(e) => {
                      if (e.button !== 0) return;
                      e.stopPropagation();
                      setDragNode({
                        id: ch.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: ch.position.x,
                        origY: ch.position.y,
                        x: ch.position.x,
                        y: ch.position.y,
                      });
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setInspector({ kind: 'character', id: ch.id });
                    }}
                    onContextMenu={(e) =>
                      openContextMenu(
                        e,
                        [
                          {
                            label: '打开角色档案',
                            icon: <Activity className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />,
                            onClick: () => setInspector({ kind: 'character', id: ch.id }),
                          },
                          {
                            label: '从此角色新建关系连线',
                            icon: <Link2 className="w-3.5 h-3.5" />,
                            onClick: () => {
                              setRelSource(ch.id);
                              setRelModalOpen(true);
                            },
                          },
                          { type: 'divider' },
                          {
                            label: '删除角色',
                            danger: true,
                            icon: <Trash2 className="w-3.5 h-3.5" />,
                            onClick: () => {
                              void confirm({
                                title: '删除角色',
                                message: `确定删除角色「${ch.name}」吗？`,
                                confirmText: '删除',
                                danger: true,
                              }).then((ok) => {
                                if (ok) deleteCharacter(ch.id);
                              });
                            },
                          },
                        ],
                        `角色：${ch.name}`
                      )
                    }
                    title="拖拽调整位置 · 双击打开人物档案"
                    className="absolute w-[156px] rounded-xl p-3 cursor-move transition-shadow"
                    style={{
                      left: nodePos.x,
                      top: nodePos.y,
                      background: 'var(--bg-elevated)',
                      border: isSelected ? `2px solid ${ch.color}` : '1px solid var(--border-ink)',
                      boxShadow: isSelected ? 'var(--shadow-float)' : 'var(--shadow-card)',
                    }}
                  >
                    <div className="flex items-center gap-2.5">
                      {ch.avatar ? (
                        <img
                          src={resolveAssetUrl(ch.avatar)}
                          alt={ch.name}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-full object-cover shrink-0 border"
                          style={{ borderColor: ch.color }}
                        />
                      ) : (
                        <div
                          className="w-9 h-9 rounded-full flex items-center justify-center text-white font-serif-editorial font-bold text-sm shrink-0"
                          style={{ background: ch.color }}
                        >
                          {ch.name.slice(0, 1)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-serif-editorial font-semibold text-sm truncate">{ch.name}</div>
                        <div className="text-[10.5px] truncate" style={{ color: 'var(--text-muted)' }}>
                          {ch.alias || ch.role || '角色'}
                        </div>
                      </div>
                    </div>
                    <div
                      className="mt-2 pt-2 border-t flex items-center justify-between text-[10.5px]"
                      style={{ borderColor: 'var(--border-ink)', color: 'var(--text-muted)' }}
                    >
                      {ch.role ? (
                        <span
                          className="px-1.5 py-0.5 rounded text-[10px] truncate max-w-[78px]"
                          style={{ background: 'var(--bg-subtle)', color: 'var(--text-ink)' }}
                        >
                          {ch.role}
                        </span>
                      ) : (
                        <span />
                      )}
                      <span>出场 {appearanceCount} 次</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right compact relations & branch-fate sidebar */}
          <div
            className="w-[310px] shrink-0 border-l overflow-y-auto p-4 space-y-4"
            style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
          >
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-vermilion)' }} />
                当前分支人物命运速览
              </div>
              <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                分支 <span className="font-mono-code font-semibold">{repo?.currentBranch}</span>
              </p>
              <div className="mt-2.5 space-y-2">
                {data.characters.map((ch) => (
                  <div
                    key={ch.id}
                    onClick={() => setInspector({ kind: 'character', id: ch.id })}
                    className="p-2.5 rounded-lg cursor-pointer transition hover:bg-[var(--bg-hover)]"
                    style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full" style={{ background: ch.color }} />
                      <span className="text-xs font-semibold">{ch.name}</span>
                      <span className="text-[10.5px] ml-auto" style={{ color: 'var(--text-faint)' }}>
                        {ch.faction}
                      </span>
                    </div>
                    <p className="text-[11.5px] mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {ch.fateInBranch || '尚未记录本线命运…'}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t" style={{ borderColor: 'var(--border-ink)' }}>
              <div className="text-xs font-semibold mb-2">关系列表（{data.relations.length}）</div>
              <div className="space-y-2">
                {data.relations.map((rel) => {
                  const s = charMap.get(rel.sourceId);
                  const t = charMap.get(rel.targetId);
                  const lineColor = rel.color || '#2B4C7E';
                  return (
                    <div
                      key={rel.id}
                      onClick={() => setSelectedRelId(rel.id)}
                      className="p-2.5 rounded-lg text-xs cursor-pointer transition"
                      style={{
                        background:
                          selectedRelId === rel.id ? 'var(--accent-indigo-soft)' : 'var(--bg-canvas)',
                        border: '1px solid var(--border-ink)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">
                          {s?.name ?? '?'} — {t?.name ?? '?'}
                        </span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteRelation(rel.id);
                          }}
                          className="p-0.5 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
                          title="删除此关系"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="mt-1 flex items-center gap-1.5">
                        <span
                          className="px-1.5 py-0.5 rounded text-[10px] text-white"
                          style={{ background: lineColor }}
                        >
                          {rel.label || '未命名关系'}
                        </span>
                      </div>
                      {rel.description && (
                        <p className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                          {rel.description}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Character Cards Grid */
        <div className="flex-1 overflow-y-auto p-6">
          <div className="flex flex-wrap items-center gap-3 mb-5">
            <div className="relative flex-1 min-w-[220px] max-w-[360px]">
              <Search
                className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2"
                style={{ color: 'var(--text-faint)' }}
              />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索角色姓名、称号、定位或阵营…"
                className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs outline-none"
                style={{
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--text-ink)',
                }}
              />
            </div>
            {uniqueRoles.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  onClick={() => setRoleFilter('all')}
                  className="px-2.5 py-1 rounded-md text-xs cursor-pointer transition"
                  style={{
                    background: roleFilter === 'all' ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
                    color: roleFilter === 'all' ? '#fff' : 'var(--text-muted)',
                  }}
                >
                  全部
                </button>
                {uniqueRoles.map((r) => (
                  <button
                    key={r}
                    onClick={() => setRoleFilter(r)}
                    className="px-2.5 py-1 rounded-md text-xs cursor-pointer transition"
                    style={{
                      background: roleFilter === r ? 'var(--accent-indigo)' : 'var(--bg-subtle)',
                      color: roleFilter === r ? '#fff' : 'var(--text-muted)',
                    }}
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredChars.map((ch) => {
              const appearances = data.plotCards.filter((p) => p.characterIds.includes(ch.id));
              const presence = getEntityPresenceByAct('character', ch.id, data);
              const maxActCount = Math.max(1, ...presence.perAct.map((x) => x.count));
              const stateCount = getCharacterStateTimeline(ch.id, data).length;
              const avatarUrl = resolveAssetUrl(ch.avatar);

              return (
                <div
                  key={ch.id}
                  onClick={() => setInspector({ kind: 'character', id: ch.id })}
                  className="paper-surface rounded-xl p-4 cursor-pointer hover:border-[var(--accent-indigo)] transition flex flex-col gap-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {avatarUrl ? (
                        <img
                          src={avatarUrl}
                          alt={ch.name}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-full object-cover shrink-0 border-2"
                          style={{ borderColor: ch.color }}
                        />
                      ) : (
                        <div
                          className="w-11 h-11 rounded-full flex items-center justify-center text-white font-serif-editorial text-lg font-bold shrink-0"
                          style={{ background: ch.color }}
                        >
                          {ch.name.slice(0, 1)}
                        </div>
                      )}
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-serif-editorial font-semibold text-base">{ch.name}</h3>
                          {ch.role && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px]"
                              style={{ background: 'var(--bg-subtle)', color: 'var(--text-ink)' }}
                            >
                              {ch.role}
                            </span>
                          )}
                        </div>
                        <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {[ch.alias, ch.age, ch.faction].filter(Boolean).join(' · ') || '点击编辑详细信息'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {ch.summary && (
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-ink)' }}>
                      {ch.summary}
                    </p>
                  )}

                  {/* Cross-Act Appearance Heatmap + Long Missing Alert */}
                  {presence.perAct.length > 0 && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span style={{ color: 'var(--text-faint)' }}>跨卷出场分布</span>
                        {presence.isMissingLong ? (
                          <span
                            className="flex items-center gap-1 font-medium"
                            style={{ color: 'var(--accent-ochre)' }}
                          >
                            <AlertCircle className="w-3 h-3" /> 已连续 {presence.trailingGapActs} 卷未出场
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-faint)' }}>
                            共出场 {presence.totalAppearances} 场
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        {presence.perAct.map((a) => (
                          <div
                            key={a.actId}
                            className="flex-1 h-2 rounded-sm transition"
                            style={{
                              background: a.count > 0 ? ch.color : 'var(--bg-subtle)',
                              opacity: a.count > 0 ? 0.35 + (a.count / maxActCount) * 0.65 : 1,
                            }}
                            title={`${a.actName}：出场 ${a.count} 场`}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {ch.notes && (
                    <div className="p-2.5 rounded-lg text-[11.5px]" style={{ background: 'var(--bg-canvas)' }}>
                      <div className="text-[10px] font-semibold mb-0.5" style={{ color: 'var(--text-faint)' }}>
                        备注
                      </div>
                      <div className="line-clamp-2 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        {ch.notes}
                      </div>
                    </div>
                  )}

                  <div
                    className="p-2.5 rounded-lg text-xs"
                    style={{
                      background: 'var(--accent-vermilion-soft)',
                      border: '1px solid var(--border-ink)',
                    }}
                  >
                    <span className="text-[10.5px] font-semibold" style={{ color: 'var(--accent-vermilion)' }}>
                      本分支命运：
                    </span>
                    <span style={{ color: 'var(--text-ink)' }}>{ch.fateInBranch || '待定'}</span>
                  </div>

                  <div
                    className="mt-auto pt-2 border-t flex items-center justify-between text-[11px]"
                    style={{ borderColor: 'var(--border-ink)', color: 'var(--text-muted)' }}
                  >
                    <span className="flex items-center gap-2">
                      <span>出场 {appearances.length} 场</span>
                      {stateCount > 0 && (
                        <span
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px]"
                          style={{ background: 'var(--accent-indigo-soft)', color: 'var(--accent-indigo)' }}
                        >
                          <Activity className="w-2.5 h-2.5" /> {stateCount} 条状态演变
                        </span>
                      )}
                    </span>
                    <span>点击查看档案 →</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Add Relation Modal — fully custom */}
      {relModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setRelModalOpen(false)}
        >
          <form
            onSubmit={handleCreateRelation}
            onClick={(e) => e.stopPropagation()}
            className="paper-elevated rounded-xl w-full max-w-md p-5 space-y-4"
          >
            <h3 className="font-serif-editorial text-base font-semibold">自定义角色关系</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs block mb-1" style={{ color: 'var(--text-muted)' }}>
                  角色 A
                </label>
                <select
                  value={relSource}
                  onChange={(e) => setRelSource(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg text-xs outline-none"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)', color: 'var(--text-ink)' }}
                >
                  {data.characters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs block mb-1" style={{ color: 'var(--text-muted)' }}>
                  角色 B
                </label>
                <select
                  value={relTarget}
                  onChange={(e) => setRelTarget(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg text-xs outline-none"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)', color: 'var(--text-ink)' }}
                >
                  {data.characters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-12 gap-2.5 items-end">
              <div className="col-span-7">
                <label className="text-xs block mb-1" style={{ color: 'var(--text-muted)' }}>
                  关系称谓（自由填写）
                </label>
                <input
                  value={relLabel}
                  onChange={(e) => setRelLabel(e.target.value)}
                  placeholder="任意输入，如：发小、债主、死对头…"
                  className="w-full px-2.5 py-2 rounded-lg text-xs outline-none"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)', color: 'var(--text-ink)' }}
                  autoFocus
                />
              </div>
              <div className="col-span-2">
                <label className="text-xs block mb-1" style={{ color: 'var(--text-muted)' }}>
                  颜色
                </label>
                <input
                  type="color"
                  value={relColor}
                  onChange={(e) => setRelColor(e.target.value)}
                  className="w-full h-9 rounded-lg cursor-pointer p-0.5"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                />
              </div>
              <div className="col-span-3">
                <label className="text-xs block mb-1" style={{ color: 'var(--text-muted)' }}>
                  线型
                </label>
                <button
                  type="button"
                  onClick={() => setRelDashed((v) => !v)}
                  className="w-full h-9 rounded-lg text-xs cursor-pointer"
                  style={{
                    background: relDashed ? 'var(--accent-indigo-soft)' : 'var(--bg-canvas)',
                    border: '1px solid var(--border-ink)',
                    color: 'var(--text-ink)',
                  }}
                >
                  {relDashed ? '虚线' : '实线'}
                </button>
              </div>
            </div>

            <div>
              <label className="text-xs block mb-1" style={{ color: 'var(--text-muted)' }}>
                关系补充说明（可选）
              </label>
              <textarea
                rows={2}
                value={relDesc}
                onChange={(e) => setRelDesc(e.target.value)}
                placeholder="写下两人关系的来龙去脉…"
                className="w-full px-2.5 py-2 rounded-lg text-xs outline-none resize-none"
                style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)', color: 'var(--text-ink)' }}
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRelModalOpen(false)}
                className="px-3.5 py-1.5 rounded-lg text-xs cursor-pointer"
                style={{ background: 'var(--bg-subtle)' }}
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg text-xs text-white font-medium cursor-pointer"
                style={{ background: 'var(--accent-indigo)' }}
              >
                确认连接
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
