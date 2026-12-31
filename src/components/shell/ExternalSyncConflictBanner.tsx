import React from 'react';
import {
  AlertTriangle,
  CloudDownload,
  GitMerge,
  HardDriveDownload,
  Loader2,
} from 'lucide-react';
import { useNovelSaveSync } from '../../store/NovelContext';
import { useI18n } from '../../store/SettingsContext';

export const ExternalSyncConflictBanner: React.FC = () => {
  const { tr } = useI18n();
  const { externalSyncConflict, resolveExternalSyncConflict } = useNovelSaveSync();

  if (!externalSyncConflict) return null;

  const busy = Boolean(externalSyncConflict.resolving);

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="shrink-0 z-20 px-3 py-2.5 border-b flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between"
      style={{
        background: 'var(--accent-vermilion-soft)',
        borderColor: 'var(--accent-vermilion)',
        color: 'var(--text-ink)',
      }}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <AlertTriangle
          className="w-4 h-4 shrink-0 mt-0.5"
          style={{ color: 'var(--accent-vermilion)' }}
        />
        <div className="min-w-0 space-y-0.5">
          <p className="text-xs font-semibold leading-snug">
            {tr(
              '检测到外部同步冲突（working.json 已被其他设备修改），已暂停自动保存以防覆写',
              'External sync conflict detected (working.json modified elsewhere) — auto-save paused'
            )}
          </p>
          <p className="text-[11px] leading-relaxed break-all" style={{ color: 'var(--text-muted)' }}>
            {tr(
              `你的本地改动已安全备份至：${externalSyncConflict.backupPath}`,
              `Your local changes have been safely backed up to: ${externalSyncConflict.backupPath}`
            )}
          </p>
          {externalSyncConflict.lastMergeConflictLabels &&
            externalSyncConflict.lastMergeConflictLabels.length > 0 && (
              <p
                className="text-[11px] leading-relaxed"
                style={{ color: 'var(--accent-vermilion)' }}
              >
                {tr(
                  `自动合并遇到同条目冲突（${externalSyncConflict.lastMergeConflictLabels.join('、')}），已保留本地与云端双份备份，请改选下方任一版本。`,
                  `Auto-merge hit item conflicts (${externalSyncConflict.lastMergeConflictLabels.join(', ')}). Both backups are preserved; choose a side below.`
                )}
              </p>
            )}
          {externalSyncConflict.lastError &&
            (!externalSyncConflict.lastMergeConflictLabels ||
              externalSyncConflict.lastMergeConflictLabels.length === 0) && (
              <p
                className="text-[11px] leading-relaxed"
                style={{ color: 'var(--accent-vermilion)' }}
              >
                {externalSyncConflict.lastError}
              </p>
            )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 shrink-0 pl-6 lg:pl-0">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            void resolveExternalSyncConflict('load-external');
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium cursor-pointer transition hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-ink)',
            color: 'var(--text-ink)',
          }}
        >
          {busy ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <CloudDownload className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
          )}
          <span>{tr('加载云端最新', 'Load Cloud Latest')}</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => {
            void resolveExternalSyncConflict('keep-local');
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium text-white cursor-pointer transition hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
          style={{ background: 'var(--accent-vermilion)' }}
        >
          {busy ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <HardDriveDownload className="w-3.5 h-3.5" />
          )}
          <span>{tr('保留本地（自动备份云端）', 'Keep Local (Backup Cloud)')}</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => {
            void resolveExternalSyncConflict('auto-merge');
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium text-white cursor-pointer transition hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
          style={{ background: 'var(--accent-indigo)' }}
        >
          {busy ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <GitMerge className="w-3.5 h-3.5" />
          )}
          <span>{tr('尝试自动合并', 'Try Auto-Merge')}</span>
        </button>
      </div>
    </div>
  );
};
