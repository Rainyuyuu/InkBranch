import React from 'react';
import {
  AlertTriangle,
  ExternalLink,
  GitFork,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { formatBranchDisplayName } from '../../lib/storyConstants';
import type { ConflictInfo } from './writingViewShared';

export interface WritingBannersProps {
  zenMode: boolean;
  sharedBranches: string[];
  showSharedBranchInline: boolean;
  forkingBranchDraft: boolean;
  onForkBranchManuscript: () => void;
  isPersistentVault: boolean;
  webNoticeDismissed: boolean;
  onDismissWebNotice: () => void;
  conflictState: ConflictInfo | null;
  resolvingConflict: boolean;
  onConflictKeepLocal: () => void;
  onConflictUseExternal: () => void;
  canOpenInNativePane: boolean;
  onOpenExternalFile: () => void;
  deletedExternally: boolean;
  onResaveDeletedFile: () => void;
  showDraftImportBanner: boolean;
  draftExcerptWords: number;
  onImportDraftExcerpt: () => void;
  onDismissDraftImport: () => void;
  locale: 'zh' | 'en';
  tr: (zh: string, en: string) => string;
}

export const WritingBanners: React.FC<WritingBannersProps> = ({
  zenMode,
  sharedBranches,
  showSharedBranchInline,
  forkingBranchDraft,
  onForkBranchManuscript,
  isPersistentVault,
  webNoticeDismissed,
  onDismissWebNotice,
  conflictState,
  resolvingConflict,
  onConflictKeepLocal,
  onConflictUseExternal,
  canOpenInNativePane,
  onOpenExternalFile,
  deletedExternally,
  onResaveDeletedFile,
  showDraftImportBanner,
  draftExcerptWords,
  onImportDraftExcerpt,
  onDismissDraftImport,
  locale,
  tr,
}) => {
  return (
    <>
      {/* Dedicated Multi-branch Shared Banner (shown whenever pane < 1120px so header never crowds) */}
      {!zenMode && sharedBranches.length > 0 && !showSharedBranchInline && (
        <div
          className="px-3 py-1.5 border-b flex items-center justify-between gap-2 text-[11px] shrink-0"
          style={{
            background: 'var(--accent-amber-soft)',
            borderColor: 'color-mix(in srgb, var(--accent-amber) 30%, transparent)',
            color: 'var(--accent-amber)',
          }}
        >
          <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
            <GitFork className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {tr(
                `共享正文（${sharedBranches
                  .map((b) => formatBranchDisplayName(b, locale))
                  .join('、')}）`,
                `Shared (${sharedBranches
                  .map((b) => formatBranchDisplayName(b, locale))
                  .join(', ')})`
              )}
            </span>
          </span>
          <button
            type="button"
            disabled={forkingBranchDraft}
            onClick={onForkBranchManuscript}
            className="px-2 py-0.5 rounded-md text-[10.5px] font-semibold shrink-0 cursor-pointer whitespace-nowrap"
            style={{ background: 'var(--accent-amber)', color: '#ffffff' }}
          >
            {forkingBranchDraft
              ? tr('派生中…', 'Forking…')
              : tr('派生独立稿', 'Fork draft')}
          </button>
        </div>
      )}

      {/* Web Preview Mode Dismissible Notice */}
      {!zenMode && !isPersistentVault && !webNoticeDismissed && (
        <div
          className="px-4 py-1.5 border-b flex items-center justify-between gap-2 text-[11px] shrink-0"
          style={{
            background: 'var(--bg-canvas)',
            borderColor: 'var(--border-ink)',
            color: 'var(--text-muted)',
          }}
        >
          <span className="truncate">
            {tr(
              '当前为浏览器预览模式，正文保存在本地 IndexedDB；建议随时点击「下载 .md」备份，在 Obsidian 中使用时将直接读写 Vault 文件。',
              'Browser preview mode: manuscripts are stored in IndexedDB. Download .md anytime; Obsidian saves directly to your Vault.'
            )}
          </span>
          <button
            type="button"
            onClick={onDismissWebNotice}
            className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
            aria-label={tr('关闭提示', 'Dismiss notice')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* CAS External Conflict Protection Banner */}
      {conflictState && (
        <div
          role="alert"
          className="px-4 py-3 border-b space-y-2 shrink-0"
          style={{
            background: 'var(--accent-vermilion-soft)',
            borderColor: 'color-mix(in srgb, var(--accent-vermilion) 32%, transparent)',
          }}
        >
          <div className="flex items-start gap-2 text-xs">
            <AlertTriangle
              className="w-4 h-4 shrink-0 mt-0.5"
              style={{ color: 'var(--accent-vermilion)' }}
            />
            <div className="space-y-0.5 min-w-0">
              <div
                className="font-semibold"
                style={{ color: 'var(--accent-vermilion)' }}
              >
                {tr(
                  '检测到正文文件在外部被修改，已暂停自动保存以防静默覆盖',
                  'External file modification detected — auto-save paused to prevent data loss'
                )}
              </div>
              <p
                className="text-[11px] leading-relaxed"
                style={{ color: 'var(--text-ink)' }}
              >
                {tr(
                  '以下任意选择都会先为您完整留存另一版本副本，绝不丢失任何字句：',
                  'Both resolution actions automatically save a backup copy of the other version so nothing is lost:'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pl-6">
            <button
              type="button"
              disabled={resolvingConflict}
              onClick={onConflictKeepLocal}
              className="px-3 py-1.5 rounded-lg text-[11.5px] font-medium text-white cursor-pointer transition hover:opacity-90 disabled:opacity-50"
              style={{ background: 'var(--accent-indigo)' }}
            >
              {tr(
                '保留当前稿（外部版另存冲突副本）',
                'Keep local draft (save external copy)'
              )}
            </button>

            <button
              type="button"
              disabled={resolvingConflict}
              onClick={onConflictUseExternal}
              className="px-3 py-1.5 rounded-lg text-[11.5px] font-medium cursor-pointer transition border hover:bg-[var(--bg-hover)] disabled:opacity-50"
              style={{
                background: 'var(--bg-surface)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-ink)',
              }}
            >
              {tr(
                '采用外部最新版（当前稿另存备份）',
                'Use external version (backup local draft)'
              )}
            </button>

            {canOpenInNativePane && (
              <button
                type="button"
                onClick={onOpenExternalFile}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11.5px] font-medium cursor-pointer transition border hover:bg-[var(--bg-hover)]"
                style={{
                  background: 'var(--bg-surface)',
                  borderColor: 'var(--border-ink)',
                  color: 'var(--text-muted)',
                }}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {tr('在 Obsidian 原生分屏打开外部文件', 'Open external file in Obsidian')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* External File Deleted Protection Banner */}
      {deletedExternally && !conflictState && (
        <div
          role="alert"
          className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs shrink-0"
          style={{
            background: 'var(--accent-amber-soft)',
            borderColor: 'color-mix(in srgb, var(--accent-amber) 32%, transparent)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Trash2
              className="w-4 h-4 shrink-0"
              style={{ color: 'var(--accent-amber)' }}
            />
            <span className="leading-relaxed" style={{ color: 'var(--text-ink)' }}>
              {tr(
                '该章节的正文文件已在外部被删除，编辑器已完整保留当前全部文字。',
                'The manuscript file was deleted externally. All your text is preserved in memory.'
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={onResaveDeletedFile}
            className="px-3 py-1.5 rounded-lg text-[11.5px] font-medium text-white cursor-pointer transition hover:opacity-90 shrink-0"
            style={{ background: 'var(--accent-indigo)' }}
          >
            {tr('重新保存到 Vault', 'Re-save to Vault')}
          </button>
        </div>
      )}

      {/* Legacy Chapter.draft One-Click Import Banner */}
      {showDraftImportBanner && !conflictState && !deletedExternally && (
        <div
          className="px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-xs shrink-0"
          style={{
            background: 'var(--accent-indigo-soft)',
            borderColor: 'color-mix(in srgb, var(--accent-indigo) 22%, transparent)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: 'var(--accent-indigo)' }}
            />
            <span className="truncate" style={{ color: 'var(--text-ink)' }}>
              {tr(
                `本章细纲台已有摘录片段（${draftExcerptWords.toLocaleString()} 字），可一键导入为正文初稿`,
                `This chapter has outline excerpts (${draftExcerptWords.toLocaleString()} chars) ready to import as your draft`
              )}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onImportDraftExcerpt}
              className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-white cursor-pointer transition hover:opacity-90"
              style={{ background: 'var(--accent-indigo)' }}
            >
              {tr('导入为初稿', 'Import as draft')}
            </button>
            <button
              type="button"
              onClick={onDismissDraftImport}
              className="p-1 rounded-md hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
              aria-label={tr('暂不导入', 'Dismiss')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
};
