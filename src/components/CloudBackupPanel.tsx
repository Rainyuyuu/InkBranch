import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudUpload,
  Eye,
  EyeOff,
  FolderPlus,
  HelpCircle,
  History,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  backupClient,
  type RemoteBackupItem,
  type WebDavConfigPublic,
} from '../lib/backupClient';
import { useNovel } from '../store/NovelContext';

const PROVIDERS: {
  id: 'jianguoyun' | 'alist' | 'custom';
  label: string;
  desc: string;
  defaultUrl: string;
  defaultFolder: string;
}[] = [
  {
    id: 'jianguoyun',
    label: '坚果云（推荐）',
    desc: '国内直连高速稳定，免费版自带 WebDAV',
    defaultUrl: 'https://dav.jianguoyun.com/dav/',
    defaultFolder: '/InkBranch',
  },
  {
    id: 'alist',
    label: 'Alist / 网盘挂载',
    desc: '本地或自建 Alist WebDAV 入口',
    defaultUrl: 'http://127.0.0.1:5244/dav/',
    defaultFolder: '/InkBranch',
  },
  {
    id: 'custom',
    label: '自建 WebDAV / NAS',
    desc: '群晖、威联通、Nextcloud 等标准 WebDAV',
    defaultUrl: 'https://',
    defaultFolder: '/InkBranch',
  },
];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(isoOrRfc?: string): string {
  if (!isoOrRfc) return '—';
  const t = Date.parse(isoOrRfc);
  if (Number.isNaN(t)) return isoOrRfc;
  return new Date(t).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const CloudBackupPanel: React.FC = () => {
  const {
    repo,
    cloudBackupStatus,
    cloudBackupConfig,
    refreshCloudBackupConfig,
    triggerCloudBackup,
    applyRestoredSnapshot,
    notify,
  } = useNovel();

  const [providerPreset, setProviderPreset] = useState<'jianguoyun' | 'alist' | 'custom'>(
    'jianguoyun'
  );
  const [enabled, setEnabled] = useState(false);
  const [serverUrl, setServerUrl] = useState('https://dav.jianguoyun.com/dav/');
  const [username, setUsername] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remoteFolder, setRemoteFolder] = useState('/InkBranch');
  const [encryptArchive, setEncryptArchive] = useState(false);
  const [archivePasswordInput, setArchivePasswordInput] = useState('');
  const [showArchivePwd, setShowArchivePwd] = useState(false);
  const [includeInspirations, setIncludeInspirations] = useState(true);
  const [autoBackupOnCommit, setAutoBackupOnCommit] = useState(true);
  const [autoBackupIntervalMinutes, setAutoBackupIntervalMinutes] = useState(0);
  const [keepCount, setKeepCount] = useState(20);

  const [guideOpen, setGuideOpen] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const [remoteList, setRemoteList] = useState<RemoteBackupItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  // Restore modal state
  const [restoreTarget, setRestoreTarget] = useState<RemoteBackupItem | null>(null);
  const [restoreMode, setRestoreMode] = useState<'new-folder' | 'overwrite'>('new-folder');
  const [restoreInspirations, setRestoreInspirations] = useState(false);
  const [restorePassword, setRestorePassword] = useState('');
  const [restoring, setRestoring] = useState(false);

  const syncFormFromConfig = useCallback((cfg: WebDavConfigPublic) => {
    setProviderPreset(cfg.providerPreset);
    setEnabled(cfg.enabled);
    setServerUrl(cfg.serverUrl || 'https://dav.jianguoyun.com/dav/');
    setUsername(cfg.username || '');
    setRemoteFolder(cfg.remoteFolder || '/InkBranch');
    setEncryptArchive(cfg.encryptArchive);
    setIncludeInspirations(cfg.includeInspirations);
    setAutoBackupOnCommit(cfg.autoBackupOnCommit);
    setAutoBackupIntervalMinutes(cfg.autoBackupIntervalMinutes || 0);
    setKeepCount(cfg.keepCount ?? 20);
  }, []);

  useEffect(() => {
    if (cloudBackupConfig) {
      syncFormFromConfig(cloudBackupConfig);
    } else {
      void refreshCloudBackupConfig();
    }
  }, [cloudBackupConfig, refreshCloudBackupConfig, syncFormFromConfig]);

  const loadRemoteBackups = useCallback(async () => {
    if (!repo?.projectPath) return;
    setLoadingList(true);
    setListError(null);
    try {
      const items = await backupClient.listBackups(repo.projectPath);
      setRemoteList(items);
    } catch (err) {
      setListError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingList(false);
    }
  }, [repo?.projectPath]);

  useEffect(() => {
    if (cloudBackupConfig?.enabled && cloudBackupConfig.hasPassword && repo?.projectPath) {
      void loadRemoteBackups();
    }
  }, [cloudBackupConfig?.enabled, cloudBackupConfig?.hasPassword, repo?.projectPath, loadRemoteBackups]);

  if (!repo) return null;

  const isLocalDesktop = Boolean(repo.projectPath && repo.isElectron);

  const inputStyle: React.CSSProperties = {
    background: 'var(--bg-input)',
    border: '1px solid var(--border-input)',
    boxShadow: 'var(--shadow-input)',
    color: 'var(--text-ink)',
  };

  const buildPayload = (forceEnable?: boolean) => ({
    enabled: forceEnable !== undefined ? forceEnable : enabled,
    providerPreset,
    serverUrl: serverUrl.trim(),
    username: username.trim(),
    password: passwordInput.trim() || undefined,
    remoteFolder: remoteFolder.trim() || '/InkBranch',
    encryptArchive,
    archivePassword: archivePasswordInput.trim() || undefined,
    includeInspirations,
    autoBackupOnCommit,
    autoBackupIntervalMinutes,
    keepCount,
  });

  const handleSave = async (forceEnable?: boolean): Promise<boolean> => {
    setSavingConfig(true);
    try {
      await backupClient.saveConfig(buildPayload(forceEnable));
      setPasswordInput('');
      setArchivePasswordInput('');
      await refreshCloudBackupConfig();
      notify('WebDAV 云端备份配置已保存', 'success');
      return true;
    } catch (err) {
      notify(`保存配置失败：${err instanceof Error ? err.message : String(err)}`, 'error');
      return false;
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    setTestResult(null);
    try {
      const res = await backupClient.testConnection(buildPayload());
      setTestResult(res);
      notify(res.message, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setTestResult({ ok: false, message: msg });
      notify(msg, 'error');
    } finally {
      setTestingConn(false);
    }
  };

  const handleBackupNow = async () => {
    // 若用户修改了表单或尚未开启，先静默保存配置并启用
    const hasUnsavedInput =
      Boolean(passwordInput.trim()) ||
      Boolean(archivePasswordInput.trim()) ||
      !cloudBackupConfig?.enabled ||
      cloudBackupConfig.serverUrl !== serverUrl.trim() ||
      cloudBackupConfig.username !== username.trim() ||
      cloudBackupConfig.remoteFolder !== (remoteFolder.trim() || '/InkBranch') ||
      cloudBackupConfig.encryptArchive !== encryptArchive ||
      cloudBackupConfig.includeInspirations !== includeInspirations ||
      cloudBackupConfig.autoBackupOnCommit !== autoBackupOnCommit ||
      cloudBackupConfig.autoBackupIntervalMinutes !== autoBackupIntervalMinutes ||
      cloudBackupConfig.keepCount !== keepCount;

    if (hasUnsavedInput) {
      setEnabled(true);
      const saved = await handleSave(true);
      if (!saved) return;
    }

    const ok = await triggerCloudBackup(false);
    if (ok) {
      await loadRemoteBackups();
    }
  };

  const handleDeleteRemote = async (item: RemoteBackupItem) => {
    if (!repo.projectPath) return;
    if (!window.confirm(`确定从云端删除备份文件「${item.fileName}」？此操作不可撤销。`)) {
      return;
    }
    try {
      await backupClient.deleteBackup(repo.projectPath, item.fileName);
      setRemoteList((prev) => prev.filter((x) => x.fileName !== item.fileName));
      notify('已从云端删除该备份快照', 'info');
    } catch (err) {
      notify(`删除失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreTarget || !repo.projectPath) return;
    setRestoring(true);
    try {
      const res = await backupClient.restoreBackup({
        dirPath: repo.projectPath,
        fileName: restoreTarget.fileName,
        mode: restoreMode,
        archivePassword: restorePassword.trim() || undefined,
        restoreInspirations,
      });
      await applyRestoredSnapshot(res.snapshot, res.restoredInspirations);
      setRestoreTarget(null);
      setRestorePassword('');
      notify(
        restoreMode === 'new-folder'
          ? `已从云端还原为独立作品库并切换打开：${res.restoredProjectDir}`
          : res.safetyCopyDir
            ? `已覆盖还原当前作品库（还原前副本已留存于同级目录）`
            : '已成功还原云端备份',
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'BACKUP_PASSWORD_REQUIRED') {
        notify('该备份包已启用 AES-256 加密，请输入备份密码后再还原', 'error');
      } else {
        notify(`还原失败：${msg}`, 'error');
      }
    } finally {
      setRestoring(false);
    }
  };

  if (!isLocalDesktop) {
    return (
      <div className="space-y-4">
        <div>
          <h3 className="font-serif-editorial font-bold text-base">WebDAV 云端备份</h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            仅在桌面版 InkBranch（带本地服务）中可用，当前纯浏览器预览模式无本地文件系统权限。
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header + Master Toggle */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-serif-editorial font-bold text-base flex items-center gap-2">
            <Cloud className="w-4 h-4" style={{ color: 'var(--accent-indigo)' }} />
            WebDAV 云端备份（坚果云 / NAS）
          </h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            将作品全部分支历史（.git）、本地图片与全局灵感库打包为单文件 <span className="font-mono-code">.inkbak</span> 原子上传，绝不损坏 Git 仓库
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs font-medium cursor-pointer shrink-0 pt-0.5">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="w-4 h-4 accent-[var(--accent-indigo)] cursor-pointer"
          />
          <span>启用云备份</span>
        </label>
      </div>

      {/* Last Backup Status Banner */}
      {cloudBackupConfig?.lastBackupAt && (
        <div
          className="px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-2 text-xs"
          style={{
            background:
              cloudBackupConfig.lastBackupStatus === 'error'
                ? 'var(--accent-vermilion-soft)'
                : 'var(--accent-sage-soft)',
            border: `1px solid ${
              cloudBackupConfig.lastBackupStatus === 'error'
                ? 'var(--accent-vermilion)'
                : 'var(--accent-sage)'
            }`,
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            {cloudBackupConfig.lastBackupStatus === 'error' ? (
              <AlertCircle
                className="w-4 h-4 shrink-0"
                style={{ color: 'var(--accent-vermilion)' }}
              />
            ) : (
              <CheckCircle2
                className="w-4 h-4 shrink-0"
                style={{ color: 'var(--accent-sage)' }}
              />
            )}
            <div className="min-w-0">
              <div className="font-medium truncate">
                {cloudBackupConfig.lastBackupStatus === 'error'
                  ? `上次备份失败：${cloudBackupConfig.lastBackupMessage || '请检查网络'}`
                  : `最近一次备份：${formatDateTime(cloudBackupConfig.lastBackupAt)}`}
              </div>
              {cloudBackupConfig.lastBackupStatus !== 'error' &&
                cloudBackupConfig.lastBackupMessage && (
                  <div className="text-[11px] opacity-85 truncate">
                    {cloudBackupConfig.lastBackupMessage}
                  </div>
                )}
            </div>
          </div>
        </div>
      )}

      {/* Provider Presets */}
      <div className="space-y-2">
        <div className="text-xs font-semibold">选择云端服务</div>
        <div className="grid grid-cols-3 gap-2">
          {PROVIDERS.map((p) => {
            const active = providerPreset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setProviderPreset(p.id);
                  setServerUrl(p.defaultUrl);
                  if (!remoteFolder) setRemoteFolder(p.defaultFolder);
                }}
                className="p-2.5 rounded-xl text-left cursor-pointer transition"
                style={{
                  background: active ? 'var(--accent-indigo-soft)' : 'var(--bg-surface)',
                  border: active
                    ? '1.5px solid var(--accent-indigo)'
                    : '1px solid var(--border-ink)',
                }}
              >
                <div className="text-xs font-semibold flex items-center justify-between">
                  <span>{p.label}</span>
                  {active && <Check className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />}
                </div>
                <div className="text-[10.5px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>
                  {p.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Jianguoyun 3-Step Guide */}
      {providerPreset === 'jianguoyun' && (
        <div
          className="rounded-xl overflow-hidden"
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-ink)',
          }}
        >
          <button
            type="button"
            onClick={() => setGuideOpen((v) => !v)}
            className="w-full px-3.5 py-2 flex items-center justify-between text-xs font-medium cursor-pointer hover:bg-[var(--bg-hover)] transition"
            style={{ color: 'var(--accent-text)' }}
          >
            <span className="flex items-center gap-1.5">
              <HelpCircle className="w-3.5 h-3.5" />
              如何获取坚果云 WebDAV 应用密码？（注意：不是坚果云登录密码）
            </span>
            {guideOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          {guideOpen && (
            <ol
              className="px-4 pb-3 pt-1 text-[11.5px] space-y-1.5 list-decimal list-inside leading-relaxed"
              style={{ color: 'var(--text-muted)' }}
            >
              <li>
                打开浏览器登录 <span className="font-mono-code">jianguoyun.com</span>，点击右上角头像进入「账户信息」→「安全选项」。
              </li>
              <li>
                找到「第三方应用管理」区域，点击「添加应用」，名称填写 <span className="font-mono-code">InkBranch</span> 并点击生成密码。
              </li>
              <li>
                将生成的 16 位专属应用密码粘贴到下方「应用密码」栏，账号填你的坚果云登录邮箱，点「测试连接」即可。
              </li>
            </ol>
          )}
        </div>
      )}

      {/* Credentials Form */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
            WebDAV 服务器地址
          </label>
          <input
            value={serverUrl}
            onChange={(e) => setServerUrl(e.target.value)}
            placeholder="https://dav.jianguoyun.com/dav/"
            className="w-full px-3 py-2 rounded-xl text-xs font-mono-code outline-none"
            style={inputStyle}
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
            账号邮箱 / 用户名
          </label>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="your-email@example.com"
            className="w-full px-3 py-2 rounded-xl text-xs outline-none"
            style={inputStyle}
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
            应用密码
            {cloudBackupConfig?.hasPassword && !passwordInput && (
              <span className="ml-1.5 text-[10px]" style={{ color: 'var(--accent-sage)' }}>
                （已安全保存）
              </span>
            )}
          </label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder={
                cloudBackupConfig?.hasPassword ? '已保存，留空则保持不变' : '粘贴坚果云生成的第三方应用密码'
              }
              className="w-full pl-3 pr-8 py-2 rounded-xl text-xs font-mono-code outline-none"
              style={inputStyle}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded cursor-pointer opacity-60 hover:opacity-100"
              title={showPassword ? '隐藏密码' : '显示密码'}
            >
              {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
            云端备份根目录
          </label>
          <input
            value={remoteFolder}
            onChange={(e) => setRemoteFolder(e.target.value)}
            placeholder="/InkBranch"
            className="w-full px-3 py-2 rounded-xl text-xs font-mono-code outline-none"
            style={inputStyle}
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
            每部作品云端保留份数
          </label>
          <select
            value={keepCount}
            onChange={(e) => setKeepCount(Number(e.target.value))}
            className="w-full px-3 py-2 rounded-xl text-xs outline-none cursor-pointer"
            style={inputStyle}
          >
            <option value={10}>保留最近 10 份</option>
            <option value={20}>保留最近 20 份（推荐）</option>
            <option value={50}>保留最近 50 份</option>
            <option value={0}>全部保留（不自动清理）</option>
          </select>
        </div>
      </div>

      {/* Scope, Automation & Optional AES-256 Encryption */}
      <div
        className="p-3.5 rounded-xl space-y-3"
        style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium">同时备份全局灵感库（含图片素材）</div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              把跨项目共享的灵感卡片与配图一起打进备份包
            </div>
          </div>
          <input
            type="checkbox"
            checked={includeInspirations}
            onChange={(e) => setIncludeInspirations(e.target.checked)}
            className="w-4 h-4 accent-[var(--accent-indigo)] cursor-pointer"
          />
        </div>

        <div
          className="pt-2.5 border-t flex items-center justify-between gap-3"
          style={{ borderColor: 'var(--border-ink)' }}
        >
          <div>
            <div className="text-xs font-medium">每次「提交快照」后自动静默云备份</div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              提交 Git 快照后在后台自动上传坚果云，不卡顿写作
            </div>
          </div>
          <input
            type="checkbox"
            checked={autoBackupOnCommit}
            onChange={(e) => setAutoBackupOnCommit(e.target.checked)}
            className="w-4 h-4 accent-[var(--accent-indigo)] cursor-pointer"
          />
        </div>

        <div
          className="pt-2.5 border-t flex items-center justify-between gap-3"
          style={{ borderColor: 'var(--border-ink)' }}
        >
          <div>
            <div className="text-xs font-medium">定时自动云备份</div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              开启软件期间按设定间隔自动推送一份快照
            </div>
          </div>
          <select
            value={autoBackupIntervalMinutes}
            onChange={(e) => setAutoBackupIntervalMinutes(Number(e.target.value))}
            className="px-2.5 py-1.5 rounded-lg text-xs outline-none cursor-pointer"
            style={inputStyle}
          >
            <option value={0}>关闭定时</option>
            <option value={30}>每 30 分钟</option>
            <option value={60}>每 1 小时</option>
            <option value={120}>每 2 小时</option>
          </select>
        </div>

        <div
          className="pt-2.5 border-t space-y-2"
          style={{ borderColor: 'var(--border-ink)' }}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" style={{ color: 'var(--accent-sage)' }} />
                本地 AES-256 加密后再上传（可选）
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                保护小说未发表设定与大纲，连网盘服务商也无法读取内容（请务必牢记密码）
              </div>
            </div>
            <input
              type="checkbox"
              checked={encryptArchive}
              onChange={(e) => setEncryptArchive(e.target.checked)}
              className="w-4 h-4 accent-[var(--accent-indigo)] cursor-pointer"
            />
          </div>

          {encryptArchive && (
            <div className="relative pt-0.5">
              <input
                type={showArchivePwd ? 'text' : 'password'}
                value={archivePasswordInput}
                onChange={(e) => setArchivePasswordInput(e.target.value)}
                placeholder={
                  cloudBackupConfig?.hasArchivePassword
                    ? '加密密码已保存，留空保持不变'
                    : '输入你的备份加密口令（还原时需要）'
                }
                className="w-full pl-3 pr-8 py-2 rounded-xl text-xs outline-none"
                style={inputStyle}
              />
              <button
                type="button"
                onClick={() => setShowArchivePwd((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded cursor-pointer opacity-60 hover:opacity-100"
              >
                {showArchivePwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleTestConnection}
          disabled={testingConn}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-50"
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-ink)',
            color: 'var(--text-ink)',
          }}
        >
          {testingConn ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          测试连接
        </button>

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={savingConfig}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-50"
          style={{
            background: 'var(--bg-subtle)',
            color: 'var(--text-ink)',
          }}
        >
          {savingConfig && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          保存配置
        </button>

        <button
          type="button"
          onClick={handleBackupNow}
          disabled={cloudBackupStatus === 'syncing' || savingConfig}
          className="ml-auto flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium text-white cursor-pointer shadow-xs disabled:opacity-50"
          style={{ background: 'var(--accent-indigo)' }}
        >
          {cloudBackupStatus === 'syncing' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <CloudUpload className="w-3.5 h-3.5" />
          )}
          {cloudBackupStatus === 'syncing' ? '正在打包上传…' : '立即备份到云端'}
        </button>
      </div>

      {/* Test Connection Inline Feedback */}
      {testResult && (
        <div
          className="px-3 py-2 rounded-xl text-xs flex items-center gap-2"
          style={{
            background: testResult.ok ? 'var(--accent-sage-soft)' : 'var(--accent-vermilion-soft)',
            color: testResult.ok ? 'var(--accent-sage)' : 'var(--accent-vermilion)',
          }}
        >
          {testResult.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{testResult.message}</span>
        </div>
      )}

      {/* Cloud Backup History */}
      <div
        className="rounded-xl p-3.5 space-y-2.5"
        style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-ink)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-semibold flex items-center gap-1.5">
            <History className="w-3.5 h-3.5" style={{ color: 'var(--accent-indigo)' }} />
            云端历史快照（当前作品：{repo.projectName}）
          </div>
          <button
            type="button"
            onClick={() => void loadRemoteBackups()}
            disabled={loadingList}
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
            style={{ color: 'var(--text-muted)' }}
          >
            <RefreshCw className={`w-3 h-3 ${loadingList ? 'animate-spin' : ''}`} />
            刷新列表
          </button>
        </div>

        {listError && (
          <div className="text-[11.5px] px-2.5 py-2 rounded-lg" style={{ background: 'var(--accent-vermilion-soft)', color: 'var(--accent-vermilion)' }}>
            {listError}
          </div>
        )}

        {!listError && remoteList.length === 0 && (
          <div className="text-xs py-5 text-center" style={{ color: 'var(--text-faint)' }}>
            {loadingList
              ? '正在读取云端备份列表…'
              : '云端暂无该作品的备份记录，配好坚果云后点击「立即备份到云端」即可生成第一份快照'}
          </div>
        )}

        {remoteList.length > 0 && (
          <div className="space-y-1.5 max-h-[200px] overflow-y-auto pr-1">
            {remoteList.map((item) => (
              <div
                key={item.fileName}
                className="px-3 py-2 rounded-lg flex items-center justify-between gap-2 text-xs"
                style={{
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-ink)',
                }}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono-code font-medium text-[11.5px] truncate">
                      {item.createdAtHint || formatDateTime(item.lastModified)}
                    </span>
                    {item.branchHint && (
                      <span
                        className="px-1.5 py-0.2 rounded text-[10px] font-mono-code"
                        style={{
                          background: 'var(--accent-indigo-soft)',
                          color: 'var(--accent-text)',
                        }}
                      >
                        {item.branchHint}
                      </span>
                    )}
                    {item.encrypted && (
                      <span
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px]"
                        style={{
                          background: 'var(--accent-sage-soft)',
                          color: 'var(--accent-sage)',
                        }}
                        title="AES-256 加密快照"
                      >
                        <Lock className="w-2.5 h-2.5" /> 加密
                      </span>
                    )}
                    <span className="text-[10.5px] font-mono-code" style={{ color: 'var(--text-faint)' }}>
                      {formatBytes(item.size)}
                    </span>
                  </div>
                  <div className="text-[10.5px] font-mono-code truncate mt-0.5" style={{ color: 'var(--text-faint)' }}>
                    {item.fileName}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setRestoreTarget(item);
                      setRestoreMode('new-folder');
                      setRestoreInspirations(false);
                      setRestorePassword('');
                    }}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer hover:opacity-90"
                    style={{
                      background: 'var(--accent-indigo-soft)',
                      color: 'var(--accent-text)',
                    }}
                  >
                    <RotateCcw className="w-3 h-3" />
                    还原
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteRemote(item)}
                    className="p-1.5 rounded-lg hover:bg-[var(--accent-vermilion-soft)] cursor-pointer"
                    style={{ color: 'var(--accent-vermilion)' }}
                    title="删除此云端备份"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Safe Restore Modal */}
      {restoreTarget && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
          onClick={() => !restoring && setRestoreTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="paper-elevated rounded-2xl w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h4 className="font-serif-editorial font-bold text-sm flex items-center gap-1.5">
                <RotateCcw className="w-4 h-4" style={{ color: 'var(--accent-indigo)' }} />
                从云端快照还原
              </h4>
              <button
                type="button"
                onClick={() => !restoring && setRestoreTarget(null)}
                className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              className="px-3 py-2 rounded-xl text-[11.5px] font-mono-code break-all"
              style={{ background: 'var(--bg-surface)', color: 'var(--text-muted)' }}
            >
              {restoreTarget.fileName}
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold">选择还原方式</div>
              <button
                type="button"
                onClick={() => setRestoreMode('new-folder')}
                className="w-full p-3 rounded-xl text-left cursor-pointer transition flex items-start gap-2.5"
                style={{
                  background:
                    restoreMode === 'new-folder' ? 'var(--accent-indigo-soft)' : 'var(--bg-surface)',
                  border:
                    restoreMode === 'new-folder'
                      ? '1.5px solid var(--accent-indigo)'
                      : '1px solid var(--border-ink)',
                }}
              >
                <FolderPlus className="w-4 h-4 mt-0.5 shrink-0" style={{ color: 'var(--accent-indigo)' }} />
                <div>
                  <div className="text-xs font-semibold">还原为独立新作品库（最安全，推荐）</div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    在同级目录新建文件夹解包并切换打开，当前本地作品分毫不动
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setRestoreMode('overwrite')}
                className="w-full p-3 rounded-xl text-left cursor-pointer transition flex items-start gap-2.5"
                style={{
                  background:
                    restoreMode === 'overwrite'
                      ? 'var(--accent-vermilion-soft)'
                      : 'var(--bg-surface)',
                  border:
                    restoreMode === 'overwrite'
                      ? '1.5px solid var(--accent-vermilion)'
                      : '1px solid var(--border-ink)',
                }}
              >
                <RotateCcw className="w-4 h-4 mt-0.5 shrink-0" style={{ color: 'var(--accent-vermilion)' }} />
                <div>
                  <div className="text-xs font-semibold">覆盖还原当前作品库</div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    覆盖前会自动在同级目录保留一份「还原前完整副本」兜底
                  </div>
                </div>
              </button>
            </div>

            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={restoreInspirations}
                onChange={(e) => setRestoreInspirations(e.target.checked)}
                className="w-4 h-4 accent-[var(--accent-indigo)] cursor-pointer"
              />
              <span>同时覆盖还原「全局灵感库」（若备份包中包含）</span>
            </label>

            {restoreTarget.encrypted && (
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                  备份解密口令（若本机已保存同一密码可留空）
                </label>
                <input
                  type="password"
                  value={restorePassword}
                  onChange={(e) => setRestorePassword(e.target.value)}
                  placeholder="输入加密此备份时使用的口令…"
                  className="w-full px-3 py-2 rounded-xl text-xs outline-none"
                  style={inputStyle}
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={restoring}
                onClick={() => setRestoreTarget(null)}
                className="px-3.5 py-1.5 rounded-xl text-xs cursor-pointer"
                style={{ background: 'var(--bg-subtle)' }}
              >
                取消
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={() => void handleConfirmRestore()}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-medium text-white cursor-pointer disabled:opacity-50"
                style={{
                  background:
                    restoreMode === 'overwrite'
                      ? 'var(--accent-vermilion)'
                      : 'var(--accent-indigo)',
                }}
              >
                {restoring && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {restoring ? '正在下载还原…' : '确认还原'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
