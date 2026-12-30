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
  part?: 'notes' | 'tags' | 'both';
}

export const SceneNotesAndTagsSection: React.FC<SceneNotesAndTagsSectionProps> = ({
  notes,
  tags,
  inputStyle,
  onChangeNotes,
  onChangeTags,
  onMentionEntity,
  part = 'both',
}) => {
  const { tr } = useI18n();
  const [newTag, setNewTag] = useState('');

  const showNotes = part === 'both' || part === 'notes';
  const showTags = part === 'both' || part === 'tags';

  return (
    <section className={part === 'tags' ? 'pt-1' : 'space-y-1.5'}>
      {showNotes && (
        <>
          <label className="block text-xs font-semibold">
            {tr('备注', 'Notes')}
          </label>
          <MentionTextarea
            rows={2}
            value={notes}
            onChange={onChangeNotes}
            onMentionEntity={onMentionEntity}
            placeholder={tr(
              '随手记下这段剧情的情绪基调、想埋的台词或避坑提醒…',
              'Jot down emotional tone, key lines, or drafting reminders...'
            )}
            className="w-full px-3.5 py-2 rounded-xl text-xs leading-relaxed outline-none"
            style={inputStyle}
          />
        </>
      )}

      {showTags && (
        <div className="flex flex-wrap items-center gap-1.5">
          <Tag className="w-3 h-3 shrink-0" style={{ color: 'var(--text-faint)' }} />
          {tags.map((tg) => (
            <span
              key={tg}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px]"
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
                <X className="w-2.5 h-2.5" />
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
            placeholder={tr('+ 标签回车', '+ Tag')}
            className="px-2 py-0.5 rounded-lg text-[11px] outline-none w-24 bg-transparent border border-transparent focus:border-[var(--border-input)] focus:bg-[var(--bg-input)]"
            style={{ color: 'var(--text-muted)' }}
          />
        </div>
      )}
    </section>
  );
};
