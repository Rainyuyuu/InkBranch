import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ImagePlus,
  MapPin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { getWorldStateTimeline } from '../../lib/storyAnalytics';
import { useI18n } from '../../store/SettingsContext';
import { isExternalImageUrl } from '../../types/inspiration';
import type { NovelData, WorldEntry } from '../../types/novel';
import { AutoResizeTextarea } from '../AutoResizeTextarea';
import { useConfirm } from '../ConfirmDialog';
import { MentionRichText, MentionTextarea } from '../MentionField';
import { SmartImage } from '../SmartImage';

export interface WorldInspectorPanelProps {
  entry: WorldEntry;
  data: NovelData;
  inputStyle: React.CSSProperties;
  returnSceneTitle?: string;
  onReturnToScene?: () => void;
  resolveAssetUrl: (ref: string | undefined) => string;
  uploadAsset: (file: File) => Promise<string | null>;
  onUpdateWorldEntry: (id: string, patch: Partial<WorldEntry>) => void;
  onDeleteWorldEntry: (id: string) => void;
  onClose: () => void;
  inModal?: boolean;
}

export const WorldInspectorPanel: React.FC<WorldInspectorPanelProps> = ({
  entry,
  data,
  inputStyle,
  returnSceneTitle,
  onReturnToScene,
  resolveAssetUrl,
  uploadAsset,
  onUpdateWorldEntry,
  onDeleteWorldEntry,
  onClose,
  inModal = false,
}) => {
  const { tr } = useI18n();
  const confirm = useConfirm();
  const [newAttrKey, setNewAttrKey] = useState('');
  const [newAttrVal, setNewAttrVal] = useState('');
  const [showExtra, setShowExtra] = useState(false);
  const [showTimeline, setShowTimeline] = useState(false);

  useEffect(() => {
    setShowExtra(false);
    setShowTimeline(false);
  }, [entry.id]);

  const worldTimeline = useMemo(
    () => getWorldStateTimeline(entry.id, data),
    [data, entry.id]
  );

  const worldImgInputRef = useRef<HTMLInputElement | null>(null);
  const worldMapInputRef = useRef<HTMLInputElement | null>(null);

  const existingCategories = useMemo(
    () => Array.from(new Set(data.worldEntries.map((w) => w.category.trim()).filter(Boolean))),
    [data.worldEntries]
  );

  const mapUrl = resolveAssetUrl(entry.mapImage);
  const extraSummary = [
    entry.mapImage ? tr('地图', 'Map') : '',
    (entry.images ?? []).length > 0
      ? tr(`${(entry.images ?? []).length} 张参考图`, `${(entry.images ?? []).length} img`)
      : '',
    entry.attributes.length > 0
      ? tr(`${entry.attributes.length} 条属性`, `${entry.attributes.length} attrs`)
      : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const handleAddAttribute = () => {
    if (!newAttrKey.trim()) return;
    onUpdateWorldEntry(entry.id, {
      attributes: [
        ...entry.attributes,
        { key: newAttrKey.trim(), value: newAttrVal.trim() },
      ],
    });
    setNewAttrKey('');
    setNewAttrVal('');
  };

  return (
    <aside
      className={
        inModal
          ? 'w-full h-full flex flex-col overflow-hidden'
          : 'w-full sm:w-[410px] max-w-full shrink-0 h-full border-l flex flex-col overflow-hidden z-20'
      }
      style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-elevated)' }}
    >
      {returnSceneTitle && onReturnToScene && (
        <button
          type="button"
          onClick={onReturnToScene}
          className="px-4 py-2 border-b flex items-center gap-1.5 text-xs font-medium cursor-pointer transition hover:opacity-90 shrink-0 text-left"
          style={{
            background: 'var(--accent-indigo-soft)',
            borderColor: 'var(--border-ink)',
            color: 'var(--accent-text)',
          }}
        >
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {tr(`返回场景《${returnSceneTitle}》`, `Back to scene "${returnSceneTitle}"`)}
          </span>
        </button>
      )}
      <div
        className="px-5 py-3.5 border-b flex items-center justify-between"
        style={{ borderColor: 'var(--border-ink)' }}
      >
        <div className="min-w-0">
          <span
            className="text-[10.5px] font-semibold uppercase tracking-wider"
            style={{ color: 'var(--accent-indigo)' }}
          >
            {tr('世界观设定编辑', 'World entry')}
          </span>
          <h3 className="font-serif-editorial font-semibold text-sm truncate">{entry.title}</h3>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              void confirm({
                title: tr('删除设定', 'Delete world entry'),
                message: tr(
                  `确定删除设定「${entry.title}」吗？`,
                  `Delete world entry "${entry.title}"?`
                ),
                confirmText: tr('删除', 'Delete'),
                cancelText: tr('取消', 'Cancel'),
                danger: true,
              }).then((ok) => {
                if (ok) onDeleteWorldEntry(entry.id);
              });
            }}
            className="p-1.5 rounded-md hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
            title={tr('删除设定', 'Delete world entry')}
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md hover:bg-[var(--bg-hover)] cursor-pointer"
            title={tr('关闭面板', 'Close panel')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
        <div>
          <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
            {tr('词条名称', 'Entry title')}
          </label>
          <input
            value={entry.title}
            onChange={(e) => onUpdateWorldEntry(entry.id, { title: e.target.value })}
            className="w-full px-3 py-2 rounded-lg text-sm font-serif-editorial font-semibold outline-none"
            style={inputStyle}
          />
        </div>

        <div>
          <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
            {tr('设定分类（自定义）', 'Category (custom)')}
          </label>
          <input
            list="custom-world-cat-list"
            value={entry.category}
            onChange={(e) => onUpdateWorldEntry(entry.id, { category: e.target.value })}
            placeholder={tr(
              '任意输入分类名，如：宗门、星系、旧日律法…',
              'Enter any category, e.g., Faction, Planet, Magic law...'
            )}
            className="w-full px-2.5 py-1.5 rounded-lg outline-none"
            style={inputStyle}
          />
          <datalist id="custom-world-cat-list">
            {existingCategories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>

        <div>
          <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
            {tr('一句话核心摘要', 'One-line summary')}
          </label>
          <AutoResizeTextarea
            minRows={2}
            value={entry.summary}
            onChange={(e) => onUpdateWorldEntry(entry.id, { summary: e.target.value })}
            className="w-full px-3 py-2 rounded-lg outline-none leading-relaxed"
            style={inputStyle}
          />
        </div>

        <div>
          <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
            {tr(
              '详细规则与历史背景（支持 @ / [[ 引用）',
              'Details, rules & history (supports @ / [[ mentions)'
            )}
          </label>
          <MentionTextarea
            rows={5}
            value={entry.details}
            onChange={(v) => onUpdateWorldEntry(entry.id, { details: v })}
            className="w-full px-3 py-2 rounded-lg outline-none leading-relaxed"
            style={inputStyle}
          />
        </div>

        {/* Collapsible Plot Evolution Timeline */}
        {worldTimeline.length > 0 && (
          <div
            className="rounded-xl border overflow-hidden"
            style={{
              borderColor: 'color-mix(in srgb, var(--accent-amber) 32%, var(--border-ink))',
              background: 'var(--bg-canvas)',
            }}
          >
            <button
              type="button"
              onClick={() => setShowTimeline((v) => !v)}
              className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--bg-hover)] transition"
              aria-expanded={showTimeline}
            >
              <span
                className="flex items-center gap-1.5 font-medium shrink-0"
                style={{ color: 'var(--accent-amber)' }}
              >
                {showTimeline ? (
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                )}
                <Activity className="w-3.5 h-3.5 shrink-0" />
                <span>{tr('剧情演变轨迹', 'Plot evolution timeline')}</span>
              </span>
              <span
                className="text-[10.5px] font-mono-code px-1.5 py-0.2 rounded"
                style={{ background: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}
              >
                {worldTimeline.length}
              </span>
            </button>
            {showTimeline && (
              <div
                className="p-3 pt-2.5 border-t space-y-2"
                style={{ borderColor: 'var(--border-ink)' }}
              >
                {worldTimeline.map((item) => (
                  <div
                    key={item.change.id}
                    className="pl-2.5 border-l space-y-0.5"
                    style={{
                      borderColor: 'color-mix(in srgb, var(--accent-amber) 38%, var(--border-ink))',
                    }}
                  >
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className="px-1.5 py-0.2 rounded text-[10px] font-medium"
                        style={{
                          background: 'var(--accent-amber-soft)',
                          color: 'var(--accent-amber)',
                        }}
                      >
                        {item.change.category}
                      </span>
                      <span className="text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
                        {[item.actName, item.scene.title].filter(Boolean).join(' · ')}
                      </span>
                    </div>
                    <div className="leading-relaxed break-words" style={{ color: 'var(--text-ink)' }}>
                      <MentionRichText text={item.change.detail} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Collapsible secondary fields: map, gallery & structured attributes */}
        <div
          className="rounded-xl border overflow-hidden"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-canvas)' }}
        >
          <button
            type="button"
            onClick={() => setShowExtra((v) => !v)}
            className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--bg-hover)] transition"
            aria-expanded={showExtra}
          >
            <span className="flex items-center gap-1.5 font-medium shrink-0" style={{ color: 'var(--text-ink)' }}>
              {showExtra ? (
                <ChevronDown className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
              )}
              <span>{tr('地图、图集与结构化属性', 'Map, gallery & attributes')}</span>
            </span>
            <span className="text-[10.5px] truncate" style={{ color: 'var(--text-faint)' }}>
              {extraSummary || tr('可选扩展', 'Optional')}
            </span>
          </button>

          {showExtra && (
            <div
              className="p-3 pt-2.5 border-t space-y-3"
              style={{ borderColor: 'var(--border-ink)' }}
            >
              {/* Interactive Map Image */}
              <div
                className="p-3 rounded-xl space-y-2 border"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-ink)' }}
              >
                <div className="flex items-center justify-between">
                  <span
                    className="font-semibold flex items-center gap-1.5"
                    style={{ color: 'var(--accent-indigo)' }}
                  >
                    <MapPin className="w-3.5 h-3.5" />{' '}
                    {tr('交互地图底图（可在设定页钉点）', 'Interactive map base (pin in World view)')}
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
                        if (ref) onUpdateWorldEntry(entry.id, { mapImage: ref });
                      });
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => worldMapInputRef.current?.click()}
                    className="px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                    style={{ background: 'var(--bg-subtle)', color: 'var(--accent-indigo)' }}
                  >
                    {entry.mapImage ? tr('更换地图', 'Replace map') : tr('上传地图', 'Upload map')}
                  </button>
                </div>
                {mapUrl && (
                  <div
                    className="relative rounded-lg overflow-hidden border"
                    style={{ borderColor: 'var(--border-ink)' }}
                  >
                    <img
                      src={mapUrl}
                      alt={tr('地图底图', 'Map base image')}
                      className="w-full max-h-36 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => onUpdateWorldEntry(entry.id, { mapImage: '' })}
                      className="absolute top-1.5 right-1.5 p-1 rounded-md bg-black/60 text-white cursor-pointer"
                      title={tr('移除地图底图', 'Remove map image')}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>

              {/* Reference Images */}
              <div
                className="p-3 rounded-xl space-y-2 border"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-ink)' }}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold flex items-center gap-1.5">
                    <ImagePlus className="w-3.5 h-3.5" /> {tr('本地参考图集', 'Reference gallery')}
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
                          onUpdateWorldEntry(entry.id, {
                            images: [...(entry.images ?? []), ref],
                          });
                        }
                      });
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => worldImgInputRef.current?.click()}
                    className="px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                    style={{ background: 'var(--bg-subtle)', color: 'var(--accent-indigo)' }}
                  >
                    {tr('+ 添加图片', '+ Add image')}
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
                          alt={tr(`参考图 ${idx + 1}`, `Reference ${idx + 1}`)}
                          compact
                          className="w-full h-24 object-cover"
                        />
                        {isExternalImageUrl(imgRef) && (
                          <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded text-[9px] font-medium bg-black/60 text-white">
                            {tr('外链', 'External')}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateWorldEntry(entry.id, {
                              images: (entry.images ?? []).filter((_, i) => i !== idx),
                            })
                          }
                          className="absolute top-1 right-1 p-0.5 rounded bg-black/60 text-white cursor-pointer"
                          title={tr('移除图片', 'Remove image')}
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
                  {tr(
                    '结构化设定属性（如代价、所在地、持有者）',
                    'Structured attributes (e.g., cost, location, owner)'
                  )}
                </label>
                <div className="space-y-1.5 mb-2">
                  {entry.attributes.map((attr, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <input
                        value={attr.key}
                        onChange={(e) => {
                          const next = [...entry.attributes];
                          next[idx] = { ...next[idx], key: e.target.value };
                          onUpdateWorldEntry(entry.id, { attributes: next });
                        }}
                        className="w-24 px-2 py-1 rounded-md outline-none font-medium"
                        style={inputStyle}
                      />
                      <input
                        value={attr.value}
                        onChange={(e) => {
                          const next = [...entry.attributes];
                          next[idx] = { ...next[idx], value: e.target.value };
                          onUpdateWorldEntry(entry.id, { attributes: next });
                        }}
                        className="flex-1 px-2 py-1 rounded-md outline-none"
                        style={inputStyle}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateWorldEntry(entry.id, {
                            attributes: entry.attributes.filter((_, i) => i !== idx),
                          })
                        }
                        className="p-1 text-[var(--text-faint)] hover:text-[var(--accent-vermilion)] cursor-pointer"
                        title={tr('删除属性', 'Remove attribute')}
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
                    placeholder={tr('属性名', 'Key')}
                    className="w-24 px-2 py-1.5 rounded-md outline-none"
                    style={inputStyle}
                  />
                  <input
                    value={newAttrVal}
                    onChange={(e) => setNewAttrVal(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newAttrKey.trim()) {
                        e.preventDefault();
                        handleAddAttribute();
                      }
                    }}
                    placeholder={tr('属性值', 'Value')}
                    className="flex-1 px-2 py-1.5 rounded-md outline-none"
                    style={inputStyle}
                  />
                  <button
                    type="button"
                    onClick={handleAddAttribute}
                    className="px-2.5 py-1.5 rounded-md cursor-pointer"
                    style={{ background: 'var(--bg-subtle)' }}
                    title={tr('添加属性', 'Add attribute')}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
