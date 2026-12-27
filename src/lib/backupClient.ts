import type { RepoSnapshot } from '../types/novel';

export interface WebDavConfigPublic {
  enabled: boolean;
  providerPreset: 'jianguoyun' | 'alist' | 'custom';
  serverUrl: string;
  username: string;
  hasPassword: boolean;
  remoteFolder: string;
  encryptArchive: boolean;
  hasArchivePassword: boolean;
  includeInspirations: boolean;
  autoBackupOnCommit: boolean;
  autoBackupIntervalMinutes: number;
  keepCount: number;
  lastBackupAt?: string;
  lastBackupFile?: string;
  lastBackupStatus?: 'ok' | 'error';
  lastBackupMessage?: string;
}

export interface WebDavConfigUpdateInput {
  enabled?: boolean;
  providerPreset?: 'jianguoyun' | 'alist' | 'custom';
  serverUrl?: string;
  username?: string;
  password?: string;
  clearPassword?: boolean;
  remoteFolder?: string;
  encryptArchive?: boolean;
  archivePassword?: string;
  clearArchivePassword?: boolean;
  includeInspirations?: boolean;
  autoBackupOnCommit?: boolean;
  autoBackupIntervalMinutes?: number;
  keepCount?: number;
}

export interface RemoteBackupItem {
  fileName: string;
  remotePath: string;
  size: number;
  lastModified: string;
  encrypted: boolean;
  branchHint: string;
  createdAtHint: string;
}

export interface BackupRunResponse {
  item: RemoteBackupItem;
  prunedCount: number;
  config: WebDavConfigPublic;
}

export interface BackupRestoreResponse {
  restoredProjectDir: string;
  safetyCopyDir: string | null;
  restoredInspirations: boolean;
  snapshot: RepoSnapshot;
}

function getApiToken(): string {
  return (window as unknown as { __INKBRANCH_TOKEN__?: string }).__INKBRANCH_TOKEN__ || '';
}

async function apiPost<T>(endpoint: string, body: Record<string, unknown> = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getApiToken();
  if (token) headers['X-InkBranch-Token'] = token;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((json as { error?: string })?.error || `HTTP ${res.status}`);
  }
  return json as T;
}

export const backupClient = {
  getConfig(): Promise<WebDavConfigPublic> {
    return apiPost<WebDavConfigPublic>('/api/backup/getConfig', {});
  },

  saveConfig(config: WebDavConfigUpdateInput): Promise<WebDavConfigPublic> {
    return apiPost<WebDavConfigPublic>('/api/backup/saveConfig', { config });
  },

  testConnection(config?: Partial<WebDavConfigUpdateInput>): Promise<{ ok: boolean; message: string }> {
    return apiPost<{ ok: boolean; message: string }>('/api/backup/test', { config });
  },

  listBackups(dirPath: string): Promise<RemoteBackupItem[]> {
    return apiPost<{ items: RemoteBackupItem[] }>('/api/backup/list', { dirPath }).then(
      (r) => r.items
    );
  },

  runBackup(params: {
    dirPath: string;
    currentBranch?: string;
    branchCount?: number;
  }): Promise<BackupRunResponse> {
    return apiPost<BackupRunResponse>('/api/backup/run', params);
  },

  deleteBackup(dirPath: string, fileName: string): Promise<void> {
    return apiPost('/api/backup/delete', { dirPath, fileName }).then(() => undefined);
  },

  restoreBackup(params: {
    dirPath: string;
    fileName: string;
    mode: 'overwrite' | 'new-folder';
    archivePassword?: string;
    restoreInspirations?: boolean;
  }): Promise<BackupRestoreResponse> {
    return apiPost<BackupRestoreResponse>('/api/backup/restore', params);
  },
};
