import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  ExternalLink,
  Feather,
  FolderOpen,
  FolderPlus,
  Pencil,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { getObsidianHost, isRunningInObsidian } from '../lib/hostBridge';
import { useNovel } from '../store/NovelContext';
import { useI18n } from '../store/SettingsContext';

export const VaultSwitcherModal: React.FC = () => {
  const { tr } = useI18n();
  const {
    repo,
    vaults,
    vaultModalOpen,
    setVaultModalOpen,
    switchVault,
    renameVault,
    openLocalProject,
    createVaultInParent,
    createNewProject,
    selectFolder,
    openDemoVault,
    removeVaultFromList,
    revealVaultFolder,
  } = useNovel();

  const [filter, setFilter] = useState('');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [parentDir, setParentDir] = useState('');
  const [busy, setBusy] = useState(false);
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const filteredVaults = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return vaults;
    return vaults.filter(
      (v) => v.name.toLowerCase().includes(q) || v.path.toLowerCase().includes(q)
    );
  }, [vaults, filter]);

  if (!vaultModalOpen || !repo) return null;

  const currentPathLower = (repo.projectPath ?? '').toLowerCase();

  const handleSelectVault = async (dirPath: string) => {
    if (renamingPath) return;
    if (dirPath.toLowerCase() === currentPathLower) {
      setVaultModalOpen(false);
      return;
    }
    setBusy(true);
    const ok = await switchVault(dirPath);
    setBusy(false);
    if (ok) setVaultModalOpen(false);
  };

  const startRename = (e: React.MouseEvent, dirPath: string, currentName: string) => {
    e.stopPropagation();
    setRenamingPath(dirPath);
    setRenameDraft(currentName);
  };

  const commitRename = async (dirPath: string, originalName: string) => {
    const next = renameDraft.trim();
    if (!next || next === originalName) {
      setRenamingPath(null);
      return;
    }
    setBusy(true);
    const ok = await renameVault(dirPath, next);
    setBusy(false);
    if (ok) {
      setRenamingPath(null);
    }
  };

  const handleOpenFolder = async () => {
    setBusy(true);
    const ok = await openLocalProject();
    setBusy(false);
    if (ok) setVaultModalOpen(false);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newName.trim();
    if (!title) return;

    setBusy(true);
    const obsHost = getObsidianHost();
    if (obsHost) {
      const rootFolder = obsHost.getRootFolder() || 'InkBranch';
      const ok = await createVaultInParent(rootFolder, title);
      setBusy(false);
      if (ok) {
        setNewName('');
        setParentDir('');
        setCreating(false);
        setVaultModalOpen(false);
      }
      return;
    }
    if (repo.hasHostBackend) {
      let targetParent = parentDir;
      if (!targetParent) {
        const picked = await selectFolder('create');
        if (!picked) {
          setBusy(false);
          return;
        }
        targetParent = picked;
        setParentDir(picked);
      }
      const ok = await createVaultInParent(targetParent, title);
      setBusy(false);
      if (ok) {
        setNewName('');
        setParentDir('');
        setCreating(false);
        setVaultModalOpen(false);
      }
    } else {
      await createNewProject(title);
      setBusy(false);
      setNewName('');
      setCreating(false);
      setVaultModalOpen(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onClick={() => setVaultModalOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label={tr('我的书架', 'My books')}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="paper-elevated rounded-2xl w-full max-w-[780px] h-[520px] max-h-[90vh] overflow-hidden flex flex-col sm:flex-row"
      >
        {/* LEFT PANE: Recent / Known Books */}
        <div
          className="w-full sm:w-[295px] shrink-0 border-b sm:border-b-0 sm:border-r flex flex-col overflow-hidden"
          style={{ borderColor: 'var(--border-ink)', background: 'var(--bg-surface)' }}
        >
          <div className="p-3.5 border-b space-y-2.5" style={{ borderColor: 'var(--border-ink)' }}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wide">
                {tr('我的书架（作品列表）', 'My books')}
              </span>
              <span className="text-[11px] font-mono-code" style={{ color: 'var(--text-faint)' }}>
                {vaults.length}
              </span>
            </div>
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
                style={{ color: 'var(--text-faint)' }}
              />
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder={tr('筛选书名或目录…', 'Filter books or paths…')}
                className="w-full pl-8 pr-2.5 py-1.5 rounded-lg text-xs outline-none"
                style={{
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-ink)',
                  color: 'var(--text-ink)',
                }}
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {filteredVaults.length === 0 ? (
              <div className="py-12 px-4 text-center text-xs" style={{ color: 'var(--text-faint)' }}>
                {vaults.length === 0
                  ? tr(
                      '暂无已记录的作品，可在右侧新建或打开作品文件夹。',
                      'No books recorded yet. Create a new book or open a folder on the right.'
                    )
                  : tr('未找到匹配的作品', 'No matching books found')}
              </div>
            ) : (
              filteredVaults.map((v) => {
                const isCurrent = v.path.toLowerCase() === currentPathLower;
                const isRenaming = renamingPath === v.path;
                return (
                  <div
                    key={v.path}
                    onClick={() => {
                      if (!isRenaming) void handleSelectVault(v.path);
                    }}
                    className="group rounded-xl px-3 py-2.5 cursor-pointer transition relative"
                    style={{
                      background: isCurrent ? 'var(--accent-indigo-soft)' : 'transparent',
                      border: isCurrent
                        ? '1px solid var(--accent-indigo)'
                        : '1px solid transparent',
                    }}
                  >
                    {isRenaming ? (
                      <form
                        onClick={(e) => e.stopPropagation()}
                        onSubmit={(e) => {
                          e.preventDefault();
                          void commitRename(v.path, v.name);
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <input
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.stopPropagation();
                              setRenamingPath(null);
                            }
                          }}
                          placeholder={tr('输入新作品名称…', 'New novel title…')}
                          className="flex-1 min-w-0 px-2 py-1 rounded-lg text-xs font-serif-editorial font-semibold outline-none"
                          style={{
                            background: 'var(--bg-elevated)',
                            border: '1px solid var(--accent-indigo)',
                            color: 'var(--text-ink)',
                          }}
                          autoFocus
                        />
                        <button
                          type="submit"
                          disabled={busy || !renameDraft.trim()}
                          className="p-1.5 rounded-lg text-white cursor-pointer disabled:opacity-45 shrink-0"
                          style={{ background: 'var(--accent-indigo)' }}
                          title={tr('确认重命名', 'Confirm rename')}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingPath(null)}
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                          style={{ color: 'var(--text-muted)' }}
                          title={tr('取消', 'Cancel')}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{
                              background: isCurrent ? 'var(--accent-indigo)' : 'var(--border-strong)',
                            }}
                          />
                          <span className="font-serif-editorial font-semibold text-sm truncate">
                            {v.name}
                          </span>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          {isCurrent && (
                            <span
                              className="text-[10px] px-1.5 py-0.5 rounded font-medium"
                              style={{ background: 'var(--accent-indigo)', color: '#fff' }}
                            >
                              {tr('当前', 'Active')}
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={(e) => startRename(e, v.path, v.name)}
                            className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer transition"
                            title={tr('重命名作品（同步修改目录名与书名）', 'Rename novel & folder')}
                          >
                            <Pencil className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                          </button>
                          {repo.hasHostBackend && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void revealVaultFolder(v.path);
                              }}
                              className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer transition"
                              title={tr('在资源管理器中打开目录', 'Reveal folder')}
                            >
                              <ExternalLink className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                            </button>
                          )}
                          {!isCurrent && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                removeVaultFromList(v.path);
                              }}
                              className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--accent-vermilion-soft)] text-[var(--accent-vermilion)] cursor-pointer transition"
                              title={tr('仅从列表移除（不会删除本地文件）', 'Remove from list only')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    <div
                      className="text-[10.5px] font-mono-code truncate mt-1 pl-4"
                      style={{ color: 'var(--text-faint)' }}
                      title={v.path}
                    >
                      {v.path}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT PANE: Obsidian-style Actions Panel */}
        <div className="flex-1 flex flex-col overflow-hidden" style={{ background: 'var(--bg-elevated)' }}>
          <div className="px-6 pt-5 pb-4 flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center text-white shadow-sm"
                style={{ background: 'var(--accent-indigo)' }}
              >
                <Feather className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-serif-editorial text-lg font-bold tracking-wide">
                  {tr('墨枝 InkBranch', 'InkBranch')}
                </h2>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {tr(
                    '每部长篇小说独立对应一个文件夹，拥有专属剧情线与历史里程碑',
                    'Each novel lives in its own folder with independent story branches and milestones'
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setVaultModalOpen(false)}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
              title={tr('关闭', 'Close')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 pb-6 space-y-3">
            {creating ? (
              /* Create New Vault inline step (Obsidian style) */
              <form
                onSubmit={(e) => {
                  void handleCreateSubmit(e);
                }}
                className="rounded-xl p-4 space-y-4"
                style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
              >
                <div className="flex items-center justify-between">
                  <span className="font-serif-editorial font-semibold text-sm">
                    {tr('新建作品', 'Create new book')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCreating(false)}
                    className="text-xs hover:underline cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {tr('← 返回', '← Back')}
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">
                    {tr('作品名称', 'Novel title')}
                  </label>
                  <input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder={tr(
                      '例如：长安雪夜录（将以此创建独立文件夹）',
                      'e.g. Chronicles of Mistport (creates a dedicated folder)'
                    )}
                    className="w-full px-3 py-2 rounded-lg text-sm font-serif-editorial outline-none"
                    style={{
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-ink)',
                      color: 'var(--text-ink)',
                    }}
                    autoFocus
                  />
                </div>

                {repo.hasHostBackend && !isRunningInObsidian() && (
                  <div>
                    <label className="block text-xs font-medium mb-1">
                      {tr('存放位置', 'Location')}
                    </label>
                    <div className="flex gap-2">
                      <div
                        className="flex-1 px-3 py-2 rounded-lg text-xs font-mono-code truncate"
                        style={{
                          background: 'var(--bg-elevated)',
                          border: '1px solid var(--border-ink)',
                          color: parentDir ? 'var(--text-ink)' : 'var(--text-faint)',
                        }}
                      >
                        {parentDir || tr('请选择父文件夹…', 'Select parent folder…')}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void (async () => {
                            const picked = await selectFolder('create');
                            if (picked) setParentDir(picked);
                          })();
                        }}
                        className="px-3 py-2 rounded-lg text-xs font-medium cursor-pointer shrink-0"
                        style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-ink)' }}
                      >
                        {tr('浏览…', 'Browse…')}
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setCreating(false)}
                    className="px-3.5 py-1.5 rounded-lg text-xs cursor-pointer"
                    style={{ background: 'var(--bg-subtle)' }}
                  >
                    {tr('取消', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={busy || !newName.trim()}
                    className="px-4 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer disabled:opacity-45"
                    style={{ background: 'var(--accent-indigo)' }}
                  >
                    {busy ? tr('正在创建…', 'Creating…') : tr('创建并打开', 'Create & open')}
                  </button>
                </div>
              </form>
            ) : (
              <>
                {/* Row 1: Create new vault */}
                <div
                  className="rounded-xl p-4 flex items-center justify-between gap-4"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                >
                  <div className="flex items-start gap-3">
                    <FolderPlus className="w-5 h-5 mt-0.5 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
                    <div>
                      <div className="text-sm font-semibold">{tr('新建作品', 'Create new book')}</div>
                      <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        {tr(
                          '创建独立作品文件夹，自动开启多剧情线与历史里程碑记录。',
                          'Create a dedicated novel folder with automatic branch & milestone tracking.'
                        )}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCreating(true)}
                    disabled={busy}
                    className="px-4 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer shrink-0"
                    style={{ background: 'var(--accent-indigo)' }}
                  >
                    {tr('创建', 'Create')}
                  </button>
                </div>

                {/* Row 2: Open local folder as vault (desktop standalone only) */}
                {!isRunningInObsidian() && (
                  <div
                    className="rounded-xl p-4 flex items-center justify-between gap-4"
                    style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                  >
                    <div className="flex items-start gap-3">
                      <FolderOpen className="w-5 h-5 mt-0.5 shrink-0" style={{ color: 'var(--accent-sage)' }} />
                      <div>
                        <div className="text-sm font-semibold">
                          {tr('打开已有作品文件夹', 'Open existing book folder')}
                        </div>
                        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {tr(
                            '选择已有的墨枝作品目录，或把任意本地空文件夹初始化为一部新作品。',
                            'Open an existing InkBranch folder or initialize any empty folder as a new book.'
                          )}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void handleOpenFolder();
                      }}
                      disabled={busy || !repo.hasHostBackend}
                      className="px-4 py-1.5 rounded-lg text-xs font-medium cursor-pointer shrink-0 disabled:opacity-45"
                      style={{
                        background: 'var(--bg-elevated)',
                        border: '1px solid var(--border-strong)',
                      }}
                    >
                      {tr('打开', 'Open')}
                    </button>
                  </div>
                )}

                {/* Row 3: Open Demo Vault */}
                <div
                  className="rounded-xl p-4 flex items-center justify-between gap-4"
                  style={{ background: 'var(--bg-canvas)', border: '1px solid var(--border-ink)' }}
                >
                  <div className="flex items-start gap-3">
                    <Sparkles className="w-5 h-5 mt-0.5 shrink-0" style={{ color: 'var(--accent-amber)' }} />
                    <div>
                      <div className="text-sm font-semibold">
                        {tr('打开内置演示作品', 'Open built-in demo book')}
                      </div>
                      <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        {tr(
                          '切换回《潮汐钟表匠》多分支示例作品，随时参考用法。',
                          'Switch to the sample multi-branch novel to explore features and workflows.'
                        )}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void (async () => {
                        setBusy(true);
                        const ok = await openDemoVault();
                        setBusy(false);
                        if (ok) setVaultModalOpen(false);
                      })();
                    }}
                    disabled={busy}
                    className="px-4 py-1.5 rounded-lg text-xs font-medium cursor-pointer shrink-0"
                    style={{
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-strong)',
                    }}
                  >
                    {tr('切换', 'Switch')}
                  </button>
                </div>

                {/* Current vault path footer */}
                {repo.projectPath && (
                  <div
                    className="mt-4 pt-3 border-t flex items-center justify-between gap-3 text-xs"
                    style={{ borderColor: 'var(--border-ink)', color: 'var(--text-muted)' }}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <BookOpen className="w-3.5 h-3.5 shrink-0" />
                      <span className="font-mono-code text-[11px] truncate" title={repo.projectPath}>
                        {tr(`当前目录：${repo.projectPath}`, `Current folder: ${repo.projectPath}`)}
                      </span>
                    </div>
                    {repo.hasHostBackend && (
                      <button
                        type="button"
                        onClick={() => {
                          void revealVaultFolder(repo.projectPath!);
                        }}
                        className="shrink-0 text-[11px] hover:underline cursor-pointer flex items-center gap-1"
                        style={{ color: 'var(--accent-indigo)' }}
                      >
                        <ExternalLink className="w-3 h-3" />
                        {tr('定位目录', 'Reveal folder')}
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
