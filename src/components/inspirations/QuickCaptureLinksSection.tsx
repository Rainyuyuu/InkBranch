import React from 'react';
import { ExternalLink, Trash2 } from 'lucide-react';
import { useI18n } from '../../store/SettingsContext';
import type { InspirationLink } from '../../types/inspiration';
import { formatLinkPlatform, type PendingLinkDraft } from './types';

interface QuickCaptureLinksListProps {
  links: InspirationLink[];
  onOpenExternalLink: (url: string) => void;
  onRemoveLink: (id: string) => void;
}

export const QuickCaptureLinksList: React.FC<QuickCaptureLinksListProps> = ({
  links,
  onOpenExternalLink,
  onRemoveLink,
}) => {
  const { tr, isEn } = useI18n();

  if (links.length === 0) return null;

  return (
    <div className="space-y-1.5">
      {links.map((lk) => (
        <div
          key={lk.id}
          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs"
          style={{
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-ink)',
          }}
        >
          <button
            type="button"
            onClick={() => onOpenExternalLink(lk.url)}
            className="flex items-center gap-2 min-w-0 text-left cursor-pointer hover:underline"
            style={{ color: 'var(--accent-indigo)' }}
            title={tr(`点击在浏览器打开：${lk.url}`, `Open in browser: ${lk.url}`)}
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            <span className="font-medium truncate">{lk.title || lk.url}</span>
            <span
              className="text-[10px] px-1.5 py-0.5 rounded shrink-0"
              style={{
                background: 'var(--bg-elevated)',
                color: 'var(--text-muted)',
              }}
            >
              {formatLinkPlatform(lk.url, isEn)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onRemoveLink(lk.id)}
            className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
            style={{ color: 'var(--text-faint)' }}
            title={tr('移除链接', 'Remove link')}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};

interface QuickCaptureLinkFormProps {
  draft: PendingLinkDraft;
  onDraftChange: (patch: Partial<PendingLinkDraft>) => void;
  onAddLink: () => void;
  onCancel: () => void;
  inputStyle: React.CSSProperties;
}

export const QuickCaptureLinkForm: React.FC<QuickCaptureLinkFormProps> = ({
  draft,
  onDraftChange,
  onAddLink,
  onCancel,
  inputStyle,
}) => {
  const { tr } = useI18n();

  return (
    <div
      className="p-3 rounded-xl space-y-2"
      style={{
        background: 'var(--bg-subtle)',
        border: '1px solid var(--border-ink)',
      }}
    >
      <input
        value={draft.url}
        onChange={(e) => onDraftChange({ url: e.target.value })}
        placeholder={tr(
          '粘贴视频或网页链接（如 https://www.bilibili.com/video/...）',
          'Paste video or web URL (e.g. https://...)'
        )}
        className="w-full px-2.5 py-1.5 rounded-lg text-xs outline-none"
        style={inputStyle}
        autoFocus
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input
          value={draft.title}
          onChange={(e) => onDraftChange({ title: e.target.value })}
          placeholder={tr(
            '显示名称（选填，如：雨夜长镜头打戏）',
            'Display title (optional, e.g. Rainy rooftop fight)'
          )}
          className="px-2.5 py-1.5 rounded-lg text-xs outline-none"
          style={inputStyle}
        />
        <input
          value={draft.note}
          onChange={(e) => onDraftChange({ note: e.target.value })}
          placeholder={tr(
            '看点备注（选填，如：01:20 处转场）',
            'Note (optional, e.g. 01:20 camera cut)'
          )}
          className="px-2.5 py-1.5 rounded-lg text-xs outline-none"
          style={inputStyle}
        />
      </div>
      <div className="flex justify-end gap-1.5">
        <button
          type="button"
          onClick={onCancel}
          className="px-2.5 py-1 rounded-lg text-xs cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
        >
          {tr('取消', 'Cancel')}
        </button>
        <button
          type="button"
          onClick={onAddLink}
          className="px-3 py-1 rounded-lg text-xs text-white cursor-pointer"
          style={{ background: 'var(--accent-indigo)' }}
        >
          {tr('加入链接', 'Add link')}
        </button>
      </div>
    </div>
  );
};
