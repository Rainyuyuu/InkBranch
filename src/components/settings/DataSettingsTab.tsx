import React, { useRef } from 'react';
import { Download, ExternalLink, Upload } from 'lucide-react';
import { repoClient } from '../../lib/repoClient';
import { useInspirations } from '../../store/InspirationContext';
import { useNovel } from '../../store/NovelContext';
import { useI18n } from '../../store/SettingsContext';
import type { NovelData } from '../../types/novel';
import { useConfirm } from '../ConfirmDialog';

export const DataSettingsTab: React.FC = () => {
  const confirm = useConfirm();
  const { tr } = useI18n();
  const {
    repo,
    updateNovel,
    exportCurrentMarkdown,
    revealVaultFolder,
    notify,
  } = useNovel();
  const {
    storageDir: inspStorageDir,
    items: inspItems,
    revealFolder: revealInspFolder,
  } = useInspirations();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!repo) return null;

  const { data } = repo;

  const handleExportJson = () => {
    const safeName = (data.meta.title || 'inkbranch-novel').replace(/[\\/:*?"<>|]/g, '_');
    const fileName = `${safeName}-${repo.currentBranch.replace(/\//g, '-')}.json`;
    void repoClient
      .exportTextFile(repo.projectPath, JSON.stringify(data, null, 2), fileName)
      .then((savedPath) => {
        notify(
          savedPath
            ? tr(
                `已导出当前分支 JSON 备份：${savedPath}`,
                `Exported JSON backup for current branch: ${savedPath}`
              )
            : tr('已导出当前分支 JSON 备份文件', 'Exported JSON backup for current branch'),
          'success'
        );
      })
      .catch((err: unknown) => {
        notify(
          tr(
            `导出失败：${err instanceof Error ? err.message : String(err)}`,
            `Export failed: ${err instanceof Error ? err.message : String(err)}`
          ),
          'error'
        );
      });
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rawText = typeof reader.result === 'string' ? reader.result : '';
        const parsed = JSON.parse(rawText) as NovelData;
        if (!parsed || !parsed.meta || !Array.isArray(parsed.plotCards)) {
          throw new Error(
            tr('文件格式不是有效的墨枝大纲 JSON', 'File is not a valid InkBranch outline JSON')
          );
        }
        void confirm({
          title: tr('导入覆盖当前分支大纲', 'Overwrite current branch outline'),
          message: tr(
            `确定用「${file.name}」覆盖当前分支的工作区大纲内容吗？（可通过 Git 还原）`,
            `Overwrite the current branch workspace with "${file.name}"? You can restore previous snapshots via version history.`
          ),
          confirmText: tr('覆盖导入', 'Overwrite & import'),
          danger: true,
        }).then((ok) => {
          if (!ok) return;
          updateNovel(() => ({
            ...parsed,
            schemaVersion: 1,
            chapters: parsed.chapters ?? [],
          }));
          notify(
            tr(
              '已导入 JSON 大纲数据（记得提交一次快照保存到 Git）',
              'Imported JSON outline data (remember to commit a snapshot)'
            ),
            'success'
          );
        });
      } catch (err) {
        notify(
          tr(
            `导入失败：${err instanceof Error ? err.message : String(err)}`,
            `Import failed: ${err instanceof Error ? err.message : String(err)}`
          ),
          'error'
        );
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  return (
    <div className="space-y-5">
      <div
        className="rounded-xl p-4 space-y-2"
        style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
      >
        <div className="flex items-center justify-between">
          <span className="font-semibold text-sm">{tr('当前作品库目录', 'Current novel folder')}</span>
          {repo.projectPath && repo.hasHostBackend && (
            <button
              type="button"
              onClick={() => {
                void revealVaultFolder(repo.projectPath!);
              }}
              className="flex items-center gap-1 text-xs hover:underline cursor-pointer"
              style={{ color: 'var(--accent-indigo)' }}
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {tr('在资源管理器中打开', 'Reveal in explorer')}
            </button>
          )}
        </div>
        <div className="font-mono-code text-[11.5px] break-all" style={{ color: 'var(--text-muted)' }}>
          {repo.projectPath || tr('浏览器本地缓存模式', 'Browser local storage mode')}
        </div>
      </div>

      <div
        className="rounded-xl p-4 space-y-2"
        style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
      >
        <div className="flex items-center justify-between">
          <span className="font-semibold text-sm">
            {tr(
              `全局灵感库目录（跨所有项目与分支共享 · ${inspItems.length} 条）`,
              `Global inspirations folder (shared across all novels · ${inspItems.length} items)`
            )}
          </span>
          {inspStorageDir && (
            <button
              type="button"
              onClick={() => {
                void revealInspFolder();
              }}
              className="flex items-center gap-1 text-xs hover:underline cursor-pointer"
              style={{ color: 'var(--accent-indigo)' }}
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {tr('打开目录', 'Open folder')}
            </button>
          )}
        </div>
        <div className="font-mono-code text-[11.5px] break-all" style={{ color: 'var(--text-muted)' }}>
          {inspStorageDir || tr('浏览器本地缓存模式', 'Browser local storage mode')}
        </div>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-3 sm:grid-cols-7 gap-2">
        {[
          { label: tr('分支', 'Branches'), val: repo.branches.length },
          { label: tr('快照', 'Snapshots'), val: repo.commits.length },
          { label: tr('场景', 'Scenes'), val: data.plotCards.length },
          { label: tr('章节', 'Chapters'), val: (data.chapters ?? []).length },
          { label: tr('伏笔', 'Threads'), val: (data.foreshadowings ?? []).length },
          { label: tr('角色', 'Characters'), val: data.characters.length },
          { label: tr('设定', 'World'), val: data.worldEntries.length },
        ].map((s) => (
          <div
            key={s.label}
            className="rounded-xl p-3 text-center"
            style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
          >
            <div className="text-lg font-mono-code font-bold" style={{ color: 'var(--accent-indigo)' }}>
              {s.val}
            </div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {s.label}
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-2.5">
        <div className="font-semibold text-sm">{tr('导入与导出', 'Import & export')}</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => {
              void exportCurrentMarkdown();
            }}
            className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-medium cursor-pointer transition hover:bg-[var(--bg-hover)]"
            style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
          >
            <Download className="w-4 h-4" style={{ color: 'var(--accent-indigo)' }} />
            {tr('导出 Markdown 大纲', 'Export Markdown outline')}
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-medium cursor-pointer transition hover:bg-[var(--bg-hover)]"
            style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
          >
            <Download className="w-4 h-4" style={{ color: 'var(--accent-sage)' }} />
            {tr('导出 JSON 备份', 'Export JSON backup')}
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-medium cursor-pointer transition hover:bg-[var(--bg-hover)]"
            style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
          >
            <Upload className="w-4 h-4" style={{ color: 'var(--accent-amber)' }} />
            {tr('导入 JSON 覆盖', 'Import JSON overwrite')}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJson}
            className="hidden"
          />
        </div>
      </div>
    </div>
  );
};
