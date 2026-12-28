import React, { useRef, useState } from 'react';
import {
  Activity,
  ImagePlus,
  MapPin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { getCharacterStateTimeline } from '../lib/storyAnalytics';
import { useNovel } from '../store/NovelContext';
import { isExternalImageUrl } from '../types/inspiration';
import { MentionTextarea } from './MentionField';
import { SmartImage } from './SmartImage';

export const InspectorDrawer: React.FC = () => {
  const {
    repo,
    inspector,
    setInspector,
    updateCharacter,
    deleteCharacter,
    updateWorldEntry,
    deleteWorldEntry,
    uploadAsset,
    resolveAssetUrl,
  } = useNovel();

  const [newAttrKey, setNewAttrKey] = useState('');
  const [newAttrVal, setNewAttrVal] = useState('');

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const charImgInputRef = useRef<HTMLInputElement | null>(null);
  const worldImgInputRef = useRef<HTMLInputElement | null>(null);
  const worldMapInputRef = useRef<HTMLInputElement | null>(null);

  const data = repo?.data;

  if (!repo || !data || !inspector) return null;

  // 场景由宽敞双栏的「场景工作台」(SceneWorkbenchModal) 承载
  if (inspector.kind === 'plot') return null;

  const inputStyle: React.CSSProperties = {
    background: 'var(--bg-input)',
    border: '1px solid var(--border-input)',
    boxShadow: 'var(--shadow-input)',
    color: 'var(--text-ink)',
  };

  if (inspector.kind === 'character') {
    const ch = data.characters.find((c) => c.id === inspector.id);
    if (!ch) return null;

    const stateHistory = getCharacterStateTimeline(ch.id, data);
    const avatarUrl = resolveAssetUrl(ch.avatar);

    return (
      <aside
        className="w-[410px] shrink-0 h-full border-l flex flex-col overflow-hidden z-20"
        style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-elevated)' }}
      >
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between"
          style={{ borderColor: 'var(--border-ink)' }}
        >
          <div className="flex items-center gap-2.5">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={ch.name}
                className="w-9 h-9 rounded-full object-cover border"
                style={{ borderColor: ch.color }}
              />
            ) : (
              <div
                className="w-9 h-9 rounded-full flex items-center justify-center text-white font-serif-editorial font-bold text-sm"
                style={{ background: ch.color }}
              >
                {ch.name.slice(0, 1)}
              </div>
            )}
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--accent-indigo)' }}>
                角色档案
              </span>
              <h3 className="font-serif-editorial font-semibold text-sm">{ch.name}</h3>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => deleteCharacter(ch.id)}
              className="p-1.5 rounded-md hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
              title="删除角色"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              onClick={() => setInspector(null)}
              className="p-1.5 rounded-md hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3.5 text-xs">
          {/* Avatar Upload */}
          <div className="flex items-center justify-between p-2.5 rounded-xl border" style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}>
            <div className="flex items-center gap-2.5">
              {avatarUrl ? (
                <SmartImage
                  src={avatarUrl}
                  alt={ch.name}
                  compact
                  className="w-10 h-10 rounded-full object-cover"
                />
              ) : (
                <div
                  className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold"
                  style={{ background: ch.color }}
                >
                  {ch.name.slice(0, 1)}
                </div>
              )}
              <div>
                <div className="font-medium">角色头像 / 立绘</div>
                <div className="text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
                  保存在本地作品库 assets/ 目录
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  void uploadAsset(file).then((ref) => {
                    if (ref) updateCharacter(ch.id, { avatar: ref });
                  });
                }}
              />
              <button
                onClick={() => avatarInputRef.current?.click()}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                style={{ background: 'var(--bg-subtle)', color: 'var(--accent-indigo)' }}
              >
                <ImagePlus className="w-3.5 h-3.5" /> 上传
              </button>
              {ch.avatar && (
                <button
                  onClick={() => updateCharacter(ch.id, { avatar: '' })}
                  className="p-1.5 rounded-lg hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
                  title="移除头像"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Character Reference Gallery */}
          <div
            className="p-2.5 rounded-xl space-y-2 border"
            style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
          >
            <div className="flex items-center justify-between">
              <span className="font-medium flex items-center gap-1.5">
                <ImagePlus className="w-3.5 h-3.5" /> 角色参考图 / 设定图 ({(ch.images ?? []).length})
              </span>
              <input
                ref={charImgInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = e.target.files ? Array.from(e.target.files) : [];
                  e.target.value = '';
                  if (files.length === 0) return;
                  void Promise.all(files.map((f) => uploadAsset(f))).then((refs) => {
                    const added = refs.filter((r): r is string => Boolean(r));
                    if (added.length > 0) {
                      updateCharacter(ch.id, { images: [...(ch.images ?? []), ...added] });
                    }
                  });
                }}
              />
              <button
                type="button"
                onClick={() => charImgInputRef.current?.click()}
                className="px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                style={{ background: 'var(--bg-subtle)', color: 'var(--accent-indigo)' }}
              >
                + 添加参考图
              </button>
            </div>
            {(ch.images ?? []).length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                {(ch.images ?? []).map((imgRef, idx) => (
                  <div
                    key={`${imgRef}-${idx}`}
                    className="relative group rounded-lg overflow-hidden border"
                    style={{ borderColor: 'var(--border-ink)' }}
                  >
                    <SmartImage
                      src={resolveAssetUrl(imgRef)}
                      alt={`角色参考图 ${idx + 1}`}
                      compact
                      className="w-full h-24 object-cover"
                    />
                    {isExternalImageUrl(imgRef) && (
                      <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded text-[9px] font-medium bg-black/60 text-white">
                        外链
                      </span>
                    )}
                    <div className="absolute top-1 right-1 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition">
                      <button
                        type="button"
                        onClick={() => updateCharacter(ch.id, { avatar: imgRef })}
                        className="px-1.5 py-0.5 rounded text-[9.5px] bg-black/65 text-white cursor-pointer"
                        title="设为角色头像"
                      >
                        设头像
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateCharacter(ch.id, {
                            images: (ch.images ?? []).filter((_, i) => i !== idx),
                          })
                        }
                        className="p-0.5 rounded bg-black/65 text-white cursor-pointer"
                        title="移除图片"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="col-span-2">
              <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
                姓名
              </label>
              <input
                value={ch.name}
                onChange={(e) => updateCharacter(ch.id, { name: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg font-serif-editorial font-semibold text-sm outline-none"
                style={inputStyle}
              />
            </div>
            <div>
              <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
                代表色
              </label>
              <input
                type="color"
                value={ch.color}
                onChange={(e) => updateCharacter(ch.id, { color: e.target.value })}
                className="w-full h-9 rounded-lg cursor-pointer p-0.5"
                style={inputStyle}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
                称号 / 身份
              </label>
              <input
                value={ch.alias}
                onChange={(e) => updateCharacter(ch.id, { alias: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg outline-none"
                style={inputStyle}
              />
            </div>
            <div>
              <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
                角色定位 / 分组（自定义）
              </label>
              <input
                list="custom-role-list"
                value={ch.role}
                onChange={(e) => updateCharacter(ch.id, { role: e.target.value })}
                placeholder="自由填写，如：主角、幕后人…"
                className="w-full px-2.5 py-1.5 rounded-lg outline-none"
                style={inputStyle}
              />
              <datalist id="custom-role-list">
                {Array.from(new Set(data.characters.map((c) => c.role.trim()).filter(Boolean))).map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
                所属阵营
              </label>
              <input
                value={ch.faction}
                onChange={(e) => updateCharacter(ch.id, { faction: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg outline-none"
                style={inputStyle}
              />
            </div>
            <div>
              <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
                年龄 / 外貌特征
              </label>
              <input
                value={ch.age}
                onChange={(e) => updateCharacter(ch.id, { age: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg outline-none"
                style={inputStyle}
              />
            </div>
          </div>

          <div
            className="p-3 rounded-lg"
            style={{ background: 'var(--accent-vermilion-soft)', border: '1px solid var(--border-ink)' }}
          >
            <label className="block mb-1 font-semibold" style={{ color: 'var(--accent-vermilion)' }}>
              本剧情分支命运结局（跨分支对比核心字段）
            </label>
            <textarea
              rows={2}
              value={ch.fateInBranch}
              onChange={(e) => updateCharacter(ch.id, { fateInBranch: e.target.value })}
              placeholder="记录该角色在当前分支的最终命运或关键转变…"
              className="w-full px-2.5 py-1.5 rounded-lg outline-none resize-y"
              style={inputStyle}
            />
          </div>

          {/* Character State Evolution Timeline */}
          <div
            className="p-3 rounded-xl space-y-2 border"
            style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--accent-indigo)' }}>
                <Activity className="w-3.5 h-3.5" /> 随剧情状态演变轨迹
              </span>
              <span className="text-[10px]" style={{ color: 'var(--text-faint)' }}>
                {stateHistory.length} 条记录
              </span>
            </div>
            {stateHistory.length === 0 ? (
              <p className="text-[11px]" style={{ color: 'var(--text-faint)' }}>
                尚未记录状态变动。打开任意场景卡，可在「本场人物状态变动」中随时记下境界、持有物或已知秘密变化。
              </p>
            ) : (
              <div className="space-y-2 pl-2 border-l-2" style={{ borderColor: ch.color }}>
                {stateHistory.map((item) => (
                  <button
                    key={item.change.id}
                    onClick={() => setInspector({ kind: 'plot', id: item.scene.id })}
                    className="w-full text-left p-2 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition block"
                    style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
                  >
                    <div className="flex items-center justify-between gap-1 text-[10.5px]">
                      <span className="font-semibold truncate">{item.scene.title}</span>
                      <span className="shrink-0" style={{ color: 'var(--text-faint)' }}>
                        {item.actName}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px]">
                      <span
                        className="px-1.5 py-0.5 rounded text-[10px] mr-1.5 font-medium"
                        style={{ background: 'var(--accent-indigo-soft)', color: 'var(--accent-indigo)' }}
                      >
                        {item.change.category}
                      </span>
                      <span>{item.change.detail}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
              人物简介与性格
            </label>
            <MentionTextarea
              rows={3}
              value={ch.summary}
              onChange={(v) => updateCharacter(ch.id, { summary: v })}
              placeholder="人物背景、性格特点、说话风格…"
              className="w-full px-2.5 py-1.5 rounded-lg outline-none resize-y leading-relaxed"
              style={inputStyle}
            />
          </div>

          <div>
            <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
              备注
            </label>
            <MentionTextarea
              rows={4}
              value={ch.notes}
              onChange={(v) => updateCharacter(ch.id, { notes: v })}
              placeholder="随手记下对这个角色的想法、灵感、纠结的地方或后续安排…"
              className="w-full px-2.5 py-2 rounded-lg outline-none resize-y leading-relaxed"
              style={inputStyle}
            />
          </div>
        </div>
      </aside>
    );
  }

  // World entry inspector
  const entry = data.worldEntries.find((w) => w.id === inspector.id);
  if (!entry) return null;

  const mapUrl = resolveAssetUrl(entry.mapImage);

  return (
    <aside
      className="w-[410px] shrink-0 h-full border-l flex flex-col overflow-hidden z-20"
      style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-elevated)' }}
    >
      <div
        className="px-5 py-3.5 border-b flex items-center justify-between"
        style={{ borderColor: 'var(--border-ink)' }}
      >
        <div>
          <span className="text-[10.5px] font-semibold uppercase tracking-wider" style={{ color: 'var(--accent-indigo)' }}>
            世界观设定编辑
          </span>
          <h3 className="font-serif-editorial font-semibold text-sm">{entry.title}</h3>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => deleteWorldEntry(entry.id)}
            className="p-1.5 rounded-md hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
            title="删除设定"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            onClick={() => setInspector(null)}
            className="p-1.5 rounded-md hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
        <div>
          <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
            词条名称
          </label>
          <input
            value={entry.title}
            onChange={(e) => updateWorldEntry(entry.id, { title: e.target.value })}
            className="w-full px-3 py-2 rounded-lg text-sm font-serif-editorial font-semibold outline-none"
            style={inputStyle}
          />
        </div>

        <div>
          <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
            设定分类（自定义）
          </label>
          <input
            list="custom-world-cat-list"
            value={entry.category}
            onChange={(e) => updateWorldEntry(entry.id, { category: e.target.value })}
            placeholder="任意输入分类名，如：宗门、星系、旧日律法…"
            className="w-full px-2.5 py-1.5 rounded-lg outline-none"
            style={inputStyle}
          />
          <datalist id="custom-world-cat-list">
            {Array.from(new Set(data.worldEntries.map((w) => w.category.trim()).filter(Boolean))).map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>

        <div>
          <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
            一句话核心摘要
          </label>
          <textarea
            rows={2}
            value={entry.summary}
            onChange={(e) => updateWorldEntry(entry.id, { summary: e.target.value })}
            className="w-full px-3 py-2 rounded-lg outline-none resize-y"
            style={inputStyle}
          />
        </div>

        <div>
          <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
            详细规则与历史背景（支持 @ / [[ 引用）
          </label>
          <MentionTextarea
            rows={5}
            value={entry.details}
            onChange={(v) => updateWorldEntry(entry.id, { details: v })}
            className="w-full px-3 py-2 rounded-lg outline-none resize-y leading-relaxed"
            style={inputStyle}
          />
        </div>

        {/* Interactive Map Image */}
        <div
          className="p-3 rounded-xl space-y-2 border"
          style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--accent-indigo)' }}>
              <MapPin className="w-3.5 h-3.5" /> 交互地图底图（可在设定页钉点）
            </span>
            <input
              ref={worldMapInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                void uploadAsset(file).then((ref) => {
                  if (ref) updateWorldEntry(entry.id, { mapImage: ref });
                });
              }}
            />
            <button
              onClick={() => worldMapInputRef.current?.click()}
              className="px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
              style={{ background: 'var(--bg-subtle)', color: 'var(--accent-indigo)' }}
            >
              {entry.mapImage ? '更换地图' : '上传地图'}
            </button>
          </div>
          {mapUrl && (
            <div className="relative rounded-lg overflow-hidden border" style={{ borderColor: 'var(--border-ink)' }}>
              <img src={mapUrl} alt="地图底图" className="w-full max-h-36 object-cover" />
              <button
                onClick={() => updateWorldEntry(entry.id, { mapImage: '' })}
                className="absolute top-1.5 right-1.5 p-1 rounded-md bg-black/60 text-white cursor-pointer"
                title="移除地图底图"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        {/* Reference Images */}
        <div
          className="p-3 rounded-xl space-y-2 border"
          style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold flex items-center gap-1.5">
              <ImagePlus className="w-3.5 h-3.5" /> 本地参考图集
            </span>
            <input
              ref={worldImgInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                void uploadAsset(file).then((ref) => {
                  if (ref) {
                    updateWorldEntry(entry.id, { images: [...(entry.images ?? []), ref] });
                  }
                });
              }}
            />
            <button
              onClick={() => worldImgInputRef.current?.click()}
              className="px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
              style={{ background: 'var(--bg-subtle)', color: 'var(--accent-indigo)' }}
            >
              + 添加图片
            </button>
          </div>
          {(entry.images ?? []).length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {(entry.images ?? []).map((imgRef, idx) => (
                <div
                  key={`${imgRef}-${idx}`}
                  className="relative rounded-lg overflow-hidden border"
                  style={{ borderColor: 'var(--border-ink)' }}
                >
                  <SmartImage
                    src={resolveAssetUrl(imgRef)}
                    alt={`参考图 ${idx + 1}`}
                    compact
                    className="w-full h-24 object-cover"
                  />
                  {isExternalImageUrl(imgRef) && (
                    <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded text-[9px] font-medium bg-black/60 text-white">
                      外链
                    </span>
                  )}
                  <button
                    onClick={() =>
                      updateWorldEntry(entry.id, {
                        images: (entry.images ?? []).filter((_, i) => i !== idx),
                      })
                    }
                    className="absolute top-1 right-1 p-0.5 rounded bg-black/60 text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Custom Key-Value Attributes */}
        <div>
          <label className="block mb-1.5 font-medium" style={{ color: 'var(--text-muted)' }}>
            结构化设定属性（如代价、所在地、持有者）
          </label>
          <div className="space-y-1.5 mb-2">
            {entry.attributes.map((attr, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <input
                  value={attr.key}
                  onChange={(e) => {
                    const next = [...entry.attributes];
                    next[idx] = { ...next[idx], key: e.target.value };
                    updateWorldEntry(entry.id, { attributes: next });
                  }}
                  className="w-24 px-2 py-1 rounded-md outline-none font-medium"
                  style={inputStyle}
                />
                <input
                  value={attr.value}
                  onChange={(e) => {
                    const next = [...entry.attributes];
                    next[idx] = { ...next[idx], value: e.target.value };
                    updateWorldEntry(entry.id, { attributes: next });
                  }}
                  className="flex-1 px-2 py-1 rounded-md outline-none"
                  style={inputStyle}
                />
                <button
                  onClick={() =>
                    updateWorldEntry(entry.id, {
                      attributes: entry.attributes.filter((_, i) => i !== idx),
                    })
                  }
                  className="p-1 text-[var(--text-faint)] hover:text-[var(--accent-vermilion)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex gap-1.5">
            <input
              value={newAttrKey}
              onChange={(e) => setNewAttrKey(e.target.value)}
              placeholder="属性名"
              className="w-24 px-2 py-1.5 rounded-md outline-none"
              style={inputStyle}
            />
            <input
              value={newAttrVal}
              onChange={(e) => setNewAttrVal(e.target.value)}
              placeholder="属性值"
              className="flex-1 px-2 py-1.5 rounded-md outline-none"
              style={inputStyle}
            />
            <button
              onClick={() => {
                if (!newAttrKey.trim()) return;
                updateWorldEntry(entry.id, {
                  attributes: [...entry.attributes, { key: newAttrKey.trim(), value: newAttrVal.trim() }],
                });
                setNewAttrKey('');
                setNewAttrVal('');
              }}
              className="px-2.5 py-1.5 rounded-md cursor-pointer"
              style={{ background: 'var(--bg-subtle)' }}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
