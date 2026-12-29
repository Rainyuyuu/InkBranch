import React from 'react';
import { useNovel } from '../../store/NovelContext';
import { useI18n } from '../../store/SettingsContext';
import { AutoResizeTextarea } from '../AutoResizeTextarea';

const INPUT_STYLE: React.CSSProperties = {
  background: 'var(--bg-input)',
  border: '1px solid var(--border-input)',
  boxShadow: 'var(--shadow-input)',
  color: 'var(--text-ink)',
};

export const NovelMetaSettingsTab: React.FC = () => {
  const { tr } = useI18n();
  const { repo, updateNovel, updateAxisLabels } = useNovel();

  if (!repo) return null;

  const { data } = repo;
  const colLabel = data.axisLabels?.columnLabel || tr('卷 / 篇章', 'Act / Volume');
  const rowLabel = data.axisLabels?.rowLabel || tr('线索 / 视角', 'Track / POV');

  return (
    <div className="space-y-4">
      <p style={{ color: 'var(--text-muted)' }}>
        {tr('以下信息属于当前作品分支（', 'Metadata below belongs to branch (')}
        <span className="font-mono-code font-semibold">{repo.currentBranch}</span>
        {tr('），修改后会自动写入本地作品文件。', ') and saves automatically to your local novel file.')}
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <div>
          <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
            {tr('作品书名', 'Novel title')}
          </label>
          <input
            value={data.meta.title}
            onChange={(e) =>
              updateNovel((d) => ({ ...d, meta: { ...d.meta, title: e.target.value } }))
            }
            className="w-full px-3 py-2 rounded-lg text-sm font-serif-editorial font-semibold outline-none"
            style={INPUT_STYLE}
          />
        </div>
        <div>
          <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
            {tr('副标题（可选）', 'Subtitle (optional)')}
          </label>
          <input
            value={data.meta.subtitle}
            onChange={(e) =>
              updateNovel((d) => ({ ...d, meta: { ...d.meta, subtitle: e.target.value } }))
            }
            className="w-full px-3 py-2 rounded-lg outline-none"
            style={INPUT_STYLE}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <div>
          <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
            {tr('作者笔名', 'Author name')}
          </label>
          <input
            value={data.meta.author}
            onChange={(e) =>
              updateNovel((d) => ({ ...d, meta: { ...d.meta, author: e.target.value } }))
            }
            className="w-full px-3 py-2 rounded-lg outline-none"
            style={INPUT_STYLE}
          />
        </div>
        <div>
          <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
            {tr('题材 / 标签', 'Genre / tags')}
          </label>
          <input
            value={data.meta.genre}
            onChange={(e) =>
              updateNovel((d) => ({ ...d, meta: { ...d.meta, genre: e.target.value } }))
            }
            placeholder={tr('例如：奇幻悬疑 / 都市异能 / 仙侠连载', 'e.g. Fantasy mystery / Sci-fi serial')}
            className="w-full px-3 py-2 rounded-lg outline-none"
            style={INPUT_STYLE}
          />
        </div>
      </div>

      <div>
        <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
          {tr('一句话核心梗概', 'Core logline')}
        </label>
        <AutoResizeTextarea
          minRows={3}
          value={data.meta.logline}
          onChange={(e) =>
            updateNovel((d) => ({ ...d, meta: { ...d.meta, logline: e.target.value } }))
          }
          className="w-full px-3 py-2 rounded-lg outline-none leading-relaxed"
          style={INPUT_STYLE}
        />
      </div>

      <div
        className="pt-4 border-t grid grid-cols-1 md:grid-cols-2 gap-3.5"
        style={{ borderColor: 'var(--border-ink)' }}
      >
        <div>
          <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
            {tr('场景线横轴维度名称', 'Matrix column axis label')}
          </label>
          <input
            value={colLabel}
            onChange={(e) => updateAxisLabels({ columnLabel: e.target.value })}
            placeholder={tr('如：卷、大副本、年代', 'e.g. Volume, Arc, Era')}
            className="w-full px-3 py-2 rounded-lg outline-none"
            style={INPUT_STYLE}
          />
        </div>
        <div>
          <label className="block mb-1 font-medium" style={{ color: 'var(--text-muted)' }}>
            {tr('场景线纵轴维度名称', 'Matrix row axis label')}
          </label>
          <input
            value={rowLabel}
            onChange={(e) => updateAxisLabels({ rowLabel: e.target.value })}
            placeholder={tr('如：线索、POV人物、地点', 'e.g. Plotline, POV character, Location')}
            className="w-full px-3 py-2 rounded-lg outline-none"
            style={INPUT_STYLE}
          />
        </div>
      </div>
    </div>
  );
};
