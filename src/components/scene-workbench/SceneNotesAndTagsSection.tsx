import React, { useState } from 'react';
import { Tag, X } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import { MentionTextarea } from '../MentionField';

export interface SceneNotesAndTagsSectionProps {
  notes: string;
  tags: string[];
  inputStyle: React.CSSProperties;
  onChangeNotes: (notes: string) => void;
  onChangeTags: (tags: string[]) => void;
  onMentionEntity: (kind: 'character' | 'world', id: string) => void;
}

export const SceneNotesAndTagsSection: React.FC<SceneNotesAndTagsSectionProps> = ({
  notes,
  tags,
  inputStyle,
  onChangeNotes,
  onChangeTags,
  onMentionEntity,
}) => {
  const { tr } = useI18n();
  const [newTag, setNewTag] = useState('');

  return (
    <section className="space-y-2">
      <label className="block text-xs font-semibold">
        {tr('备注（节奏、氛围、写法备忘）', 'Notes (pacing, atmosphere, drafting reminders)')}
      </label>
      <MentionTextarea
        rows={3}
        value={notes}
        onChange={onChangeNotes}
        onMentionEntity={onMentionEntity}
        placeholder={tr(
          '记下这场戏的情绪基调、想埋的台词或避坑提醒…',
          'Jot down emotional tone, key lines, or drafting reminders...'
        )}
        className="w-full px-3.5 py-2.5 rounded-xl text-xs leading-relaxed outline-none"
        style={inputStyle}
      />

      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        <Tag className="w-3.5 h-3.5" style={{ color: 'var(--text-faint)' }} />
        {tags.map((tg) => (
          <span
            key={tg}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs"
            style={{
              background: 'var(--bg-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            #{tg}
            <button
              type="button"
              onClick={() => onChangeTags(tags.filter((x) => x !== tg))}
              className="cursor-pointer hover:opacity-75"
              title={tr('移除标签', 'Remove tag')}
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
        <input
          value={newTag}
          onChange={(e) => setNewTag(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && newTag.trim()) {
              e.preventDefault();
              const clean = newTag.replace(/^#/, '').trim();
              if (clean && !tags.includes(clean)) {
                onChangeTags([...tags, clean]);
              }
              setNewTag('');
            }
          }}
          placeholder={tr('+ 标签回车', '+ Tag, press Enter')}
          className="px-2 py-0.5 rounded-lg text-xs outline-none w-32"
          style={inputStyle}
        />
      </div>
    </section>
  );
};
