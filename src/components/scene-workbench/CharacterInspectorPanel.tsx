import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Dices,
  ImagePlus,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { makeId } from '../../lib/id';
import { extractSurnameForSibling } from '../../lib/nameGenerator';
import { getCharacterStateTimeline } from '../../lib/storyAnalytics';
import { useI18n } from '../../store/SettingsContext';
import { isExternalImageUrl } from '../../types/inspiration';
import type { Character, NovelData } from '../../types/novel';
import { AutoResizeTextarea } from '../AutoResizeTextarea';
import { CharacterNameGeneratorModal } from '../characters/CharacterNameGeneratorModal';
import { useConfirm } from '../ConfirmDialog';
import { MentionTextarea } from '../MentionField';
import { SmartImage } from '../SmartImage';

export interface CharacterInspectorPanelProps {
  character: Character;
  data: NovelData;
  bookId?: string;
  inputStyle: React.CSSProperties;
  returnSceneTitle?: string;
  onReturnToScene?: () => void;
  resolveAssetUrl: (ref: string | undefined) => string;
  uploadAsset: (file: File) => Promise<string | null>;
  onUpdateCharacter: (id: string, patch: Partial<Character>) => void;
  onDeleteCharacter: (id: string) => void;
  onAddCharacter?: (partial?: Partial<Character>) => Character | null;
  onCreateCharacters?: (items: Array<Partial<Character>>) => void;
  onInspectScene: (sceneId: string) => void;
  onClose: () => void;
  inModal?: boolean;
}

export const CharacterInspectorPanel: React.FC<CharacterInspectorPanelProps> = ({
  character: ch,
  data,
  bookId,
  inputStyle,
  returnSceneTitle,
  onReturnToScene,
  resolveAssetUrl,
  uploadAsset,
  onUpdateCharacter,
  onDeleteCharacter,
  onAddCharacter,
  onCreateCharacters,
  onInspectScene,
  onClose,
  inModal = false,
}) => {
  const { tr } = useI18n();
  const confirm = useConfirm();
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const charImgInputRef = useRef<HTMLInputElement | null>(null);
  const [nameModalMode, setNameModalMode] = useState<'pick' | 'create' | null>(null);
  const [showExtra, setShowExtra] = useState(false);
  const [showFactionHistory, setShowFactionHistory] = useState(false);
  const [fhActId, setFhActId] = useState('');
  const [fhFaction, setFhFaction] = useState('');
  const [fhNote, setFhNote] = useState('');

  useEffect(() => {
    setShowExtra(false);
    setShowFactionHistory(false);
    setFhFaction('');
    setFhNote('');
  }, [ch.id]);

  const stateHistory = useMemo(() => getCharacterStateTimeline(ch.id, data), [ch.id, data]);
  const existingRoles = useMemo(
    () => Array.from(new Set(data.characters.map((c) => c.role.trim()).filter(Boolean))),
    [data.characters]
  );
  const avatarUrl = resolveAssetUrl(ch.avatar);
  const extraSummary = [
    ch.faction.trim(),
    ch.age.trim(),
    ch.avatar ? tr('头像', 'Avatar') : '',
    (ch.images ?? []).length > 0
      ? tr(`${(ch.images ?? []).length}图`, `${(ch.images ?? []).length} img`)
      : '',
    ch.fateInBranch.trim() ? tr('分支命运', 'Fate') : '',
  ]
    .filter(Boolean)
    .join(' · ');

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
        <div className="flex items-center gap-2.5 min-w-0">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={ch.name}
              className="w-9 h-9 rounded-full object-cover border shrink-0"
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
            <span
              className="text-[10px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--accent-indigo)' }}
            >
              {tr('角色档案', 'Character profile')}
            </span>
            <h3 className="font-serif-editorial font-semibold text-sm truncate">{ch.name}</h3>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              void confirm({
                title: tr('删除角色', 'Delete character'),
                message: tr(
                  `确定删除角色「${ch.name}」吗？`,
                  `Delete character "${ch.name}"?`
                ),
                confirmText: tr('删除', 'Delete'),
                cancelText: tr('取消', 'Cancel'),
                danger: true,
              }).then((ok) => {
                if (ok) onDeleteCharacter(ch.id);
              });
            }}
            className="p-1.5 rounded-md hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
            title={tr('删除角色', 'Delete character')}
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

      <div className="flex-1 overflow-y-auto p-5 space-y-3.5 text-xs">
        {/* Core fields */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="col-span-2">
            <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
              {tr('姓名', 'Name')}
            </label>
            <div className="flex items-center gap-1.5">
              <input
                value={ch.name}
                onChange={(e) => onUpdateCharacter(ch.id, { name: e.target.value })}
                className="flex-1 min-w-0 px-3 py-1.5 rounded-lg font-serif-editorial font-semibold text-sm outline-none"
                style={inputStyle}
              />
              <button
                type="button"
                onClick={() => setNameModalMode('pick')}
                title={tr('随机取名', 'Random name')}
                aria-label={tr('随机取名', 'Random name')}
                className="h-9 w-9 rounded-lg flex items-center justify-center shrink-0 cursor-pointer transition hover:bg-[var(--bg-hover)]"
                style={{
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--accent-indigo)',
                }}
              >
                <Dices className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div>
            <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
              {tr('代表色', 'Color')}
            </label>
            <input
              type="color"
              value={ch.color}
              onChange={(e) => onUpdateCharacter(ch.id, { color: e.target.value })}
              className="w-full h-9 rounded-lg cursor-pointer p-0.5"
              style={inputStyle}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
              {tr('称号 / 身份', 'Alias / title')}
            </label>
            <input
              value={ch.alias}
              onChange={(e) => onUpdateCharacter(ch.id, { alias: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg outline-none"
              style={inputStyle}
            />
          </div>
          <div>
            <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
              {tr('角色定位 / 分组（自定义）', 'Role / group (custom)')}
            </label>
            <input
              list="custom-role-list"
              value={ch.role}
              onChange={(e) => onUpdateCharacter(ch.id, { role: e.target.value })}
              placeholder={tr('自由填写，如：主角、幕后人…', 'e.g., Protagonist, Antagonist...')}
              className="w-full px-2.5 py-1.5 rounded-lg outline-none"
              style={inputStyle}
            />
            <datalist id="custom-role-list">
              {existingRoles.map((r) => (
                <option key={r} value={r} />
              ))}
            </datalist>
          </div>
        </div>

        <div>
          <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
            {tr('人物简介与性格', 'Bio & personality')}
          </label>
          <MentionTextarea
            rows={3}
            value={ch.summary}
            onChange={(v) => onUpdateCharacter(ch.id, { summary: v })}
            placeholder={tr(
              '人物背景、性格特点、说话风格…',
              'Background, personality traits, voice...'
            )}
            className="w-full px-2.5 py-1.5 rounded-lg outline-none leading-relaxed"
            style={inputStyle}
          />
        </div>

        <div>
          <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
            {tr('备注', 'Notes')}
          </label>
          <MentionTextarea
            rows={4}
            value={ch.notes}
            onChange={(v) => onUpdateCharacter(ch.id, { notes: v })}
            placeholder={tr(
              '随手记下对这个角色的想法、灵感、纠结的地方或后续安排…',
              'Jot down character ideas, open questions, or future plans...'
            )}
            className="w-full px-2.5 py-2 rounded-lg outline-none leading-relaxed"
            style={inputStyle}
          />
        </div>

        {/* Show state evolution timeline up front only when populated */}
        {stateHistory.length > 0 && (
          <div
            className="p-3 rounded-xl space-y-2 border"
            style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-ink)' }}
          >
            <div className="flex items-center justify-between">
              <span
                className="font-semibold flex items-center gap-1.5"
                style={{ color: 'var(--accent-indigo)' }}
              >
                <Activity className="w-3.5 h-3.5" /> {tr('随剧情状态演变轨迹', 'State evolution timeline')}
              </span>
              <span className="text-[10px]" style={{ color: 'var(--text-faint)' }}>
                {tr(`${stateHistory.length} 条记录`, `${stateHistory.length} entries`)}
              </span>
            </div>
            <div className="space-y-2 pl-2 border-l-2" style={{ borderColor: ch.color }}>
              {stateHistory.map((item) => (
                <button
                  key={item.change.id}
                  type="button"
                  onClick={() => onInspectScene(item.scene.id)}
                  className="w-full text-left p-2 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer transition block"
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-ink)',
                  }}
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
                      style={{
                        background: 'var(--accent-indigo-soft)',
                        color: 'var(--accent-indigo)',
                      }}
                    >
                      {item.change.category}
                    </span>
                    <span>{item.change.detail}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Collapsible secondary fields */}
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
              <span>{tr('更多档案与图片', 'More details & images')}</span>
            </span>
            <span className="text-[10.5px] truncate" style={{ color: 'var(--text-faint)' }}>
              {extraSummary || tr('头像 · 阵营 · 外貌 · 分支命运', 'Avatar · Faction · Age · Fate')}
            </span>
          </button>

          {showExtra && (
            <div
              className="p-3 pt-2.5 border-t space-y-3"
              style={{ borderColor: 'var(--border-ink)' }}
            >
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="font-medium" style={{ color: 'var(--text-muted)' }}>
                      {tr('所属阵营', 'Faction')}
                    </label>
                    {(onCreateCharacters || onAddCharacter) && ch.name.trim() && (
                      <button
                        type="button"
                        onClick={() => setNameModalMode('create')}
                        title={tr('锁定当前姓氏快速创建同族/同门角色', 'Create kin or sect member with locked surname')}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer transition hover:opacity-85 whitespace-nowrap"
                        style={{
                          background: 'var(--accent-indigo-soft)',
                          color: 'var(--accent-indigo)',
                        }}
                      >
                        <UserPlus className="w-3 h-3" />
                        <span>{tr('生成同族', 'Add kin')}</span>
                      </button>
                    )}
                  </div>
                  <input
                    value={ch.faction}
                    onChange={(e) => onUpdateCharacter(ch.id, { faction: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg outline-none"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
                    {tr('年龄 / 外貌特征', 'Age / appearance')}
                  </label>
                  <input
                    value={ch.age}
                    onChange={(e) => onUpdateCharacter(ch.id, { age: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg outline-none"
                    style={inputStyle}
                  />
                </div>
              </div>

              {/* Compact collapsible faction shift history */}
              {(ch.factionHistory?.length ?? 0) === 0 && !showFactionHistory ? (
                <button
                  type="button"
                  onClick={() => setShowFactionHistory(true)}
                  className="w-full px-2.5 py-1.5 rounded-lg text-[11px] flex items-center gap-1 cursor-pointer hover:bg-[var(--bg-hover)] text-left"
                  style={{
                    border: '1px dashed var(--border-ink)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <span>+ {tr('记录阵营变动（随进度在关系网切换势力框）', 'Log faction shift (updates graph across acts)')}</span>
                </button>
              ) : (
                <div
                  className="p-2.5 rounded-xl border space-y-2"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-ink)' }}
                >
                  <div className="flex items-center justify-between text-[11px] font-semibold">
                    <span style={{ color: 'var(--text-muted)' }}>
                      {tr('阵营变动历史', 'Faction shift history')} ({ch.factionHistory?.length ?? 0})
                    </span>
                  </div>
                  {(ch.factionHistory ?? []).map((item) => {
                    const actName = item.actId
                      ? data.acts.find((a) => a.id === item.actId)?.name
                      : '';
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg text-[11px]"
                        style={{ background: 'var(--bg-canvas)' }}
                      >
                        <div className="min-w-0 truncate">
                          {actName && (
                            <span className="mr-1.5" style={{ color: 'var(--text-faint)' }}>
                              {actName}
                            </span>
                          )}
                          <span className="font-semibold">→ {item.faction}</span>
                          {item.note && (
                            <span className="ml-1" style={{ color: 'var(--text-muted)' }}>
                              ({item.note})
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateCharacter(ch.id, {
                              factionHistory: (ch.factionHistory ?? []).filter(
                                (x) => x.id !== item.id
                              ),
                            })
                          }
                          className="p-0.5 text-[var(--text-faint)] hover:text-[var(--accent-vermilion)] cursor-pointer shrink-0"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                  <div className="flex flex-wrap gap-1.5">
                    <select
                      value={fhActId}
                      onChange={(e) => setFhActId(e.target.value)}
                      className="px-2 py-1 rounded-md text-[11px] outline-none"
                      style={inputStyle}
                    >
                      <option value="">{tr('选卷', 'Act')}</option>
                      {[...data.acts]
                        .sort((a, b) => a.order - b.order)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                    </select>
                    <input
                      value={fhFaction}
                      onChange={(e) => setFhFaction(e.target.value)}
                      placeholder={tr('新阵营名…', 'New faction…')}
                      className="flex-1 min-w-[90px] px-2 py-1 rounded-md text-[11px] outline-none"
                      style={inputStyle}
                    />
                    <input
                      value={fhNote}
                      onChange={(e) => setFhNote(e.target.value)}
                      placeholder={tr('原因', 'Note')}
                      className="w-20 px-2 py-1 rounded-md text-[11px] outline-none"
                      style={inputStyle}
                    />
                    <button
                      type="button"
                      disabled={!fhFaction.trim()}
                      onClick={() => {
                        if (!fhFaction.trim()) return;
                        onUpdateCharacter(ch.id, {
                          factionHistory: [
                            ...(ch.factionHistory ?? []),
                            {
                              id: makeId('cfh'),
                              ...(fhActId ? { actId: fhActId } : {}),
                              faction: fhFaction.trim(),
                              ...(fhNote.trim() ? { note: fhNote.trim() } : {}),
                            },
                          ],
                        });
                        setFhFaction('');
                        setFhNote('');
                      }}
                      className="px-2 py-1 rounded-md text-[11px] font-medium text-white cursor-pointer disabled:opacity-40"
                      style={{ background: 'var(--accent-indigo)' }}
                    >
                      {tr('添加', 'Add')}
                    </button>
                  </div>
                </div>
              )}

              {/* Avatar Upload */}
              <div
                className="flex items-center justify-between p-2.5 rounded-xl border"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-ink)' }}
              >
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
                    <div className="font-medium">{tr('角色头像 / 立绘', 'Character avatar / portrait')}</div>
                    <div className="text-[10.5px]" style={{ color: 'var(--text-faint)' }}>
                      {tr('保存在本地作品库 assets/ 目录', 'Saved in local project assets/ folder')}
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
                        if (ref) onUpdateCharacter(ch.id, { avatar: ref });
                      });
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                    style={{ background: 'var(--bg-subtle)', color: 'var(--accent-indigo)' }}
                  >
                    <ImagePlus className="w-3.5 h-3.5" /> {tr('上传', 'Upload')}
                  </button>
                  {ch.avatar && (
                    <button
                      type="button"
                      onClick={() => onUpdateCharacter(ch.id, { avatar: '' })}
                      className="p-1.5 rounded-lg hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer"
                      title={tr('移除头像', 'Remove avatar')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Character Reference Gallery */}
              <div
                className="p-2.5 rounded-xl space-y-2 border"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-ink)' }}
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium flex items-center gap-1.5">
                    <ImagePlus className="w-3.5 h-3.5" />{' '}
                    {tr('角色参考图 / 设定图', 'Reference images')} ({(ch.images ?? []).length})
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
                          onUpdateCharacter(ch.id, { images: [...(ch.images ?? []), ...added] });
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
                    {tr('+ 添加参考图', '+ Add images')}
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
                          alt={tr(`角色参考图 ${idx + 1}`, `Character reference ${idx + 1}`)}
                          compact
                          className="w-full h-24 object-cover"
                        />
                        {isExternalImageUrl(imgRef) && (
                          <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded text-[9px] font-medium bg-black/60 text-white">
                            {tr('外链', 'External')}
                          </span>
                        )}
                        <div className="absolute top-1 right-1 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition">
                          <button
                            type="button"
                            onClick={() => onUpdateCharacter(ch.id, { avatar: imgRef })}
                            className="px-1.5 py-0.5 rounded text-[9.5px] bg-black/65 text-white cursor-pointer"
                            title={tr('设为角色头像', 'Set as avatar')}
                          >
                            {tr('设头像', 'Set avatar')}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateCharacter(ch.id, {
                                images: (ch.images ?? []).filter((_, i) => i !== idx),
                              })
                            }
                            className="p-0.5 rounded bg-black/65 text-white cursor-pointer"
                            title={tr('移除图片', 'Remove image')}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Fate in Branch */}
              <div
                className="p-3 rounded-lg"
                style={{
                  background: 'var(--accent-vermilion-soft)',
                  border: '1px solid var(--border-ink)',
                }}
              >
                <label
                  className="block mb-1 font-semibold"
                  style={{ color: 'var(--accent-vermilion)' }}
                >
                  {tr(
                    '本剧情分支命运结局（跨分支对比核心字段）',
                    'Fate in this branch (for cross-branch comparison)'
                  )}
                </label>
                <AutoResizeTextarea
                  minRows={2}
                  value={ch.fateInBranch}
                  onChange={(e) => onUpdateCharacter(ch.id, { fateInBranch: e.target.value })}
                  placeholder={tr(
                    '记录该角色在当前分支的最终命运或关键转变…',
                    'Record this character’s ending or turning point in the current branch...'
                  )}
                  className="w-full px-2.5 py-1.5 rounded-lg outline-none leading-relaxed"
                  style={inputStyle}
                />
              </div>

              {stateHistory.length === 0 && (
                <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-faint)' }}>
                  {tr(
                    '随剧情状态演变轨迹：尚未记录。打开任意场景卡，可在「本场人物状态变动」中随时记下境界、持有物或已知秘密变化。',
                    'State evolution timeline: none yet. Open any scene card to record items, injuries, secrets, or status shifts.'
                  )}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      <CharacterNameGeneratorModal
        open={nameModalMode !== null}
        mode={nameModalMode ?? 'pick'}
        bookId={bookId ?? data.meta.id}
        existingCharacters={data.characters}
        targetCharacterName={nameModalMode === 'pick' ? ch.name : undefined}
        initialFaction={nameModalMode === 'create' ? ch.faction : undefined}
        initialFixedSurname={
          nameModalMode === 'create' ? extractSurnameForSibling(ch.name) : undefined
        }
        onClose={() => setNameModalMode(null)}
        onPickName={({ name, alias, applyAlias }) => {
          onUpdateCharacter(ch.id, {
            name,
            ...(applyAlias && alias ? { alias } : {}),
          });
        }}
        onCreateCharacters={(items) => {
          const partials = items.map((item) => ({
            name: item.name,
            ...(item.applyAlias && item.alias ? { alias: item.alias } : {}),
            ...(item.faction ? { faction: item.faction } : {}),
          }));
          if (onCreateCharacters) {
            onCreateCharacters(partials);
          } else if (onAddCharacter) {
            for (const p of partials) {
              onAddCharacter(p);
            }
          }
        }}
      />
    </aside>
  );
};
