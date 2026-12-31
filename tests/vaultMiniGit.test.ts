import assert from 'node:assert/strict';
import test from 'node:test';
import { VaultInspirations } from '../obsidian/vaultInspirations';
import {
  EXTERNAL_SYNC_CONFLICT_CODE,
  ExternalSyncConflictError,
  VaultMiniGit,
  isExternalSyncConflictError,
  type VaultAdapterLike,
  type VaultAdapterStat,
} from '../src/lib/vaultMiniGit';
import { createBlankNovel } from '../src/data/demoNovel';
import type { InspirationItem } from '../src/types/inspiration';
import type { NovelData } from '../src/types/novel';

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function createSampleNovel(title: string): NovelData {
  const n = createBlankNovel(title);
  n.plotCards.push({
    id: 'plot-1',
    title: '第一章开场',
    summary: '初始剧情摘要',
    beats: ['铺垫'],
    notes: '',
    actId: n.acts[0].id,
    trackId: n.tracks[0].id,
    order: 0,
    timeLabel: '第一日',
    status: 'draft',
    characterIds: [],
    worldIds: [],
    tags: [],
    position: { x: 100, y: 100 },
  });
  return n;
}

interface MockAdapterControls {
  adapter: VaultAdapterLike;
  files: Map<string, string | Uint8Array>;
  mtimes: Map<string, number>;
  readCounts: Map<string, number>;
  setExternalWrite: (path: string, content: string, nextMtime?: number) => void;
  touchMtime: (path: string, nextMtime: number) => void;
}

function createMockVaultAdapter(options?: {
  supportStat?: boolean;
  writeDelayFn?: (path: string, content: string) => number;
}): MockAdapterControls {
  const files = new Map<string, string | Uint8Array>();
  const dirs = new Set<string>(['']);
  const mtimes = new Map<string, number>();
  const readCounts = new Map<string, number>();
  let clock = 1_700_000_000_000;

  const nextClock = () => {
    clock += 100;
    return clock;
  };

  const adapter: VaultAdapterLike = {
    async exists(p) {
      return files.has(p) || dirs.has(p);
    },
    async read(p) {
      readCounts.set(p, (readCounts.get(p) ?? 0) + 1);
      const v = files.get(p);
      if (v === undefined) throw new Error(`ENOENT: ${p}`);
      return typeof v === 'string' ? v : Buffer.from(v).toString('utf8');
    },
    async write(p, data) {
      const delay = options?.writeDelayFn?.(p, data) ?? 0;
      if (delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
      files.set(p, data);
      mtimes.set(p, nextClock());
    },
    async writeBinary(p, data) {
      files.set(p, new Uint8Array(data));
      mtimes.set(p, nextClock());
    },
    async mkdir(p) {
      dirs.add(p);
    },
    async list(p) {
      const prefix = p ? `${p}/` : '';
      const outFiles: string[] = [];
      const outFolders = new Set<string>();
      for (const k of files.keys()) {
        if (k.startsWith(prefix)) {
          const rest = k.slice(prefix.length);
          if (!rest.includes('/')) outFiles.push(k);
          else outFolders.add(prefix + rest.split('/')[0]);
        }
      }
      for (const d of dirs) {
        if (d.startsWith(prefix) && d !== p) {
          const rest = d.slice(prefix.length);
          if (!rest.includes('/')) outFolders.add(d);
        }
      }
      return { files: outFiles, folders: Array.from(outFolders) };
    },
    async remove(p) {
      files.delete(p);
      mtimes.delete(p);
    },
    getResourcePath(p) {
      return `app://local/${p}`;
    },
  };

  if (options?.supportStat) {
    adapter.stat = async (p): Promise<VaultAdapterStat | null> => {
      const v = files.get(p);
      if (v === undefined) return null;
      const size = typeof v === 'string' ? v.length : v.byteLength;
      return {
        mtime: mtimes.get(p) ?? clock,
        size,
      };
    };
  }

  return {
    adapter,
    files,
    mtimes,
    readCounts,
    setExternalWrite(p, content, nextMtime) {
      files.set(p, content);
      mtimes.set(p, nextMtime ?? nextClock());
    },
    touchMtime(p, nextMtime) {
      mtimes.set(p, nextMtime);
    },
  };
}

test('VaultMiniGit: consecutive saves never false-positive and stat fast-path skips redundant reads', async () => {
  const mock = createMockVaultAdapter({ supportStat: true });
  const miniGit = new VaultMiniGit(mock.adapter, 'InkBranch');
  const bookDir = 'InkBranch/正常连写测试';
  const workingPath = `${bookDir}/working.json`;

  const base = createSampleNovel('正常连写测试');
  await miniGit.createProject(bookDir, base);
  const readsAfterCreate = mock.readCounts.get(workingPath) ?? 0;

  const edit1 = clone(base);
  edit1.plotCards[0].title = '连续修改 1';
  const res1 = await miniGit.saveWorkingData(bookDir, edit1);
  assert.equal(res1.isDirty, true);

  const edit2 = clone(edit1);
  edit2.plotCards[0].title = '连续修改 2';
  const res2 = await miniGit.saveWorkingData(bookDir, edit2);
  assert.equal(res2.isDirty, true);

  const edit3 = clone(edit2);
  edit3.meta.subtitle = '连续修改 3';
  const res3 = await miniGit.saveWorkingData(bookDir, edit3);
  assert.equal(res3.isDirty, true);

  // With stat fast-path, consecutive writes should not have to re-read working.json
  assert.equal(mock.readCounts.get(workingPath) ?? 0, readsAfterCreate);

  // Cloud sync touching mtime without changing content must NOT trigger conflict
  mock.touchMtime(workingPath, (mock.mtimes.get(workingPath) ?? 0) + 5000);
  const edit4 = clone(edit3);
  edit4.meta.subtitle = '仅 mtime 变动后继续保存';
  const res4 = await miniGit.saveWorkingData(bookDir, edit4);
  assert.equal(res4.isDirty, true);

  // Commit + branch switch + save must stay in sync without false conflict
  await miniGit.commit(bookDir, '里程碑 1', edit4);
  await miniGit.createBranch(bookDir, 'alt/side');
  const sideEdit = clone(edit4);
  sideEdit.plotCards[0].summary = '支线修改';
  const res5 = await miniGit.saveWorkingData(bookDir, sideEdit);
  assert.equal(res5.isDirty, true);
});

test('VaultMiniGit: detects external sync conflict without overwriting disk and creates local backup (without stat)', async () => {
  const mock = createMockVaultAdapter({ supportStat: false });
  const miniGit = new VaultMiniGit(mock.adapter, 'InkBranch');
  const bookDir = 'InkBranch/多端冲突测试';
  const workingPath = `${bookDir}/working.json`;

  const base = createSampleNovel('多端冲突测试');
  await miniGit.createProject(bookDir, base);

  // Simulate another device modifying working.json on disk
  const externalData = clone(base);
  externalData.plotCards[0].title = '另一台设备同步过来的标题';
  const externalJson = JSON.stringify(externalData);
  mock.setExternalWrite(workingPath, externalJson);

  // Local device attempts to save its own edits
  const localData = clone(base);
  localData.plotCards[0].title = '本机未同步的本地改动';

  let caught: unknown = null;
  try {
    await miniGit.saveWorkingData(bookDir, localData);
  } catch (err) {
    caught = err;
  }

  assert.ok(isExternalSyncConflictError(caught), 'Expected ExternalSyncConflictError');
  assert.ok(caught instanceof ExternalSyncConflictError);
  assert.equal(caught.code, EXTERNAL_SYNC_CONFLICT_CODE);
  assert.equal(caught.externalData?.plotCards[0].title, '另一台设备同步过来的标题');
  assert.ok(
    caught.backupPath.startsWith(`${bookDir}/working.local-backup-`) &&
      caught.backupPath.endsWith('.json'),
    `Unexpected backupPath: ${caught.backupPath}`
  );

  // Disk working.json must NOT be overwritten
  const diskWorking = JSON.parse(await mock.adapter.read(workingPath)) as NovelData;
  assert.equal(diskWorking.plotCards[0].title, '另一台设备同步过来的标题');

  // Local backup must contain our unsaved local changes
  assert.equal(await mock.adapter.exists(caught.backupPath), true);
  const backupData = JSON.parse(await mock.adapter.read(caught.backupPath)) as NovelData;
  assert.equal(backupData.plotCards[0].title, '本机未同步的本地改动');
});

test('VaultMiniGit: force save backs up external working.json before overwriting and resumes normal saves', async () => {
  const mock = createMockVaultAdapter({ supportStat: true });
  const miniGit = new VaultMiniGit(mock.adapter, 'InkBranch');
  const bookDir = 'InkBranch/强制覆盖测试';
  const workingPath = `${bookDir}/working.json`;

  const base = createSampleNovel('强制覆盖测试');
  await miniGit.createProject(bookDir, base);

  const externalData = clone(base);
  externalData.plotCards[0].title = '云端版本标题';
  mock.setExternalWrite(workingPath, JSON.stringify(externalData));

  const localData = clone(base);
  localData.plotCards[0].title = '本地保留版本标题';

  const forceRes = await miniGit.saveWorkingData(bookDir, localData, { force: true });
  assert.equal(forceRes.isDirty, true);
  assert.ok(
    forceRes.externalBackupPath &&
      forceRes.externalBackupPath.startsWith(`${bookDir}/working.external-backup-`) &&
      forceRes.externalBackupPath.endsWith('.json'),
    `Expected externalBackupPath, got: ${forceRes.externalBackupPath}`
  );

  // External version was preserved in backup
  const extBackup = JSON.parse(
    await mock.adapter.read(forceRes.externalBackupPath!)
  ) as NovelData;
  assert.equal(extBackup.plotCards[0].title, '云端版本标题');

  // Working file now holds local version
  const diskWorking = JSON.parse(await mock.adapter.read(workingPath)) as NovelData;
  assert.equal(diskWorking.plotCards[0].title, '本地保留版本标题');

  // Subsequent normal save succeeds without error
  const followUp = clone(localData);
  followUp.plotCards[0].summary = '恢复后的正常编辑';
  const followRes = await miniGit.saveWorkingData(bookDir, followUp);
  assert.equal(followRes.isDirty, true);
});

test('VaultMiniGit: resolveExternalSyncConflict handles load-external, keep-local, and 3-way auto-merge', async () => {
  const mock = createMockVaultAdapter({ supportStat: true });
  const miniGit = new VaultMiniGit(mock.adapter, 'InkBranch');
  const bookDir = 'InkBranch/冲突解决三策略';
  const workingPath = `${bookDir}/working.json`;

  const base = createSampleNovel('冲突解决三策略');
  await miniGit.createProject(bookDir, base);

  // 1. Clean 3-way auto-merge: local adds scene A, external adds character B
  const externalClean = clone(base);
  externalClean.characters.push({
    id: 'char-ext-1',
    name: '云端新增角色',
    alias: '',
    role: '配角',
    color: '#2B4C7E',
    archetype: '',
    age: '',
    faction: '',
    summary: '来自手机端',
    motivation: '',
    flaw: '',
    arc: '',
    fateInBranch: '',
    notes: '',
    tags: [],
    position: { x: 0, y: 0 },
  });
  mock.setExternalWrite(workingPath, JSON.stringify(externalClean));

  const localClean = clone(base);
  localClean.plotCards.push({
    ...clone(base.plotCards[0]),
    id: 'plot-local-2',
    title: '本机新增场景',
  });

  const mergeOk = await miniGit.resolveExternalSyncConflict(bookDir, 'auto-merge', localClean);
  assert.equal(mergeOk.ok, true);
  assert.ok(mergeOk.externalBackupPath);
  assert.ok(mergeOk.snapshot.data.plotCards.some((p) => p.id === 'plot-local-2'));
  assert.ok(mergeOk.snapshot.data.characters.some((c) => c.id === 'char-ext-1'));

  // Commit merged baseline for next scenario
  await miniGit.commit(bookDir, '提交合并后基线', mergeOk.snapshot.data);

  // 2. Conflicting 3-way auto-merge: both edit plot-1 title differently
  const base2 = mergeOk.snapshot.data;
  const externalConflict = clone(base2);
  externalConflict.plotCards[0].title = '云端改了开场标题';
  mock.setExternalWrite(workingPath, JSON.stringify(externalConflict));

  const localConflict = clone(base2);
  localConflict.plotCards[0].title = '本机也改了开场标题';

  const mergeBlocked = await miniGit.resolveExternalSyncConflict(
    bookDir,
    'auto-merge',
    localConflict
  );
  assert.equal(mergeBlocked.ok, false);
  assert.ok((mergeBlocked.conflictLabels?.length ?? 0) >= 1);
  assert.ok(mergeBlocked.externalBackupPath);
  // Disk working.json must still remain untouched (external version)
  const diskStillExt = JSON.parse(await mock.adapter.read(workingPath)) as NovelData;
  assert.equal(diskStillExt.plotCards[0].title, '云端改了开场标题');

  // 3. load-external loads cloud latest and updates fingerprint so next save works
  const loadExt = await miniGit.resolveExternalSyncConflict(
    bookDir,
    'load-external',
    localConflict
  );
  assert.equal(loadExt.ok, true);
  assert.equal(loadExt.snapshot.data.plotCards[0].title, '云端改了开场标题');

  const afterLoadEdit = clone(loadExt.snapshot.data);
  afterLoadEdit.plotCards[0].summary = '基于云端最新继续写';
  const afterLoadSave = await miniGit.saveWorkingData(bookDir, afterLoadEdit);
  assert.equal(afterLoadSave.isDirty, true);

  // 4. keep-local backs up external and writes local
  const externalAgain = clone(afterLoadEdit);
  externalAgain.plotCards[0].title = '云端再次改动';
  mock.setExternalWrite(workingPath, JSON.stringify(externalAgain));

  const localKeep = clone(afterLoadEdit);
  localKeep.plotCards[0].title = '决定保留本机版';
  const keepRes = await miniGit.resolveExternalSyncConflict(bookDir, 'keep-local', localKeep);
  assert.equal(keepRes.ok, true);
  assert.ok(keepRes.externalBackupPath);
  assert.equal(keepRes.snapshot.data.plotCards[0].title, '决定保留本机版');
  const diskNowLocal = JSON.parse(await mock.adapter.read(workingPath)) as NovelData;
  assert.equal(diskNowLocal.plotCards[0].title, '决定保留本机版');
});

test('VaultInspirations: serializes concurrent saves and backs up externally modified inspirations.json', async () => {
  const makeItem = (id: string, title: string): InspirationItem => ({
    id,
    kind: 'inspiration',
    title,
    content: title,
    tags: [],
    images: [],
    links: [],
    vaultNotes: [],
    bookScope: '',
    pinned: false,
    archived: false,
    adoptions: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  });

  // 1. Concurrent save serialization: first write is slower than second write, final disk must have second write!
  const mock = createMockVaultAdapter({
    writeDelayFn: (_p, content) => (content.includes('慢速旧写入') ? 40 : 5),
  });
  const insp = new VaultInspirations(mock.adapter, 'InkBranch', 'InkBranch/materials');
  await insp.load();

  const p1 = insp.save([makeItem('i-1', '慢速旧写入')]);
  const p2 = insp.save([makeItem('i-1', '慢速旧写入'), makeItem('i-2', '快速新写入')]);
  await Promise.all([p1, p2]);

  const afterSerial = await insp.load();
  assert.equal(afterSerial.items.length, 2);
  assert.equal(afterSerial.items[1].title, '快速新写入');

  // 2. External modification triggers inspirations.external-backup-<stamp>.json before write
  const filePath = 'InkBranch/inspirations/inspirations.json';
  const externalPayload = JSON.stringify(
    {
      schemaVersion: 1,
      updatedAt: '2026-01-02T00:00:00.000Z',
      items: [makeItem('i-ext', '手机端新增灵感')],
    },
    null,
    2
  );
  mock.setExternalWrite(filePath, externalPayload);

  await insp.save([makeItem('i-local', '本机新灵感')]);

  const listed = await mock.adapter.list('InkBranch/inspirations');
  const extBackups = listed.files.filter((f) =>
    f.startsWith('InkBranch/inspirations/inspirations.external-backup-')
  );
  assert.equal(extBackups.length, 1, `Expected 1 external backup, got ${extBackups.join(', ')}`);
  const backedUpRaw = await mock.adapter.read(extBackups[0]);
  assert.ok(backedUpRaw.includes('手机端新增灵感'));
});

test('VaultMiniGit: metaCache skips redundant meta.json reads when stat matches and invalidates on external change', async () => {
  const mock = createMockVaultAdapter({ supportStat: true });
  const miniGit = new VaultMiniGit(mock.adapter, 'InkBranch');
  const bookDir = 'InkBranch/元数据缓存测试';
  const metaPath = `${bookDir}/meta.json`;

  const base = createSampleNovel('元数据缓存测试');
  await miniGit.createProject(bookDir, base);

  mock.readCounts.clear();

  // First save hits cached meta populated by createProject -> writeMeta (0 meta.json reads!)
  const d1 = clone(base);
  d1.plotCards[0].summary = '修改 1';
  await miniGit.saveWorkingData(bookDir, d1);
  assert.equal(mock.readCounts.get(metaPath) ?? 0, 0, 'Consecutive save should reuse cached meta.json');

  // Second save also skips reading meta.json
  const d2 = clone(d1);
  d2.plotCards[0].summary = '修改 2';
  await miniGit.saveWorkingData(bookDir, d2);
  assert.equal(mock.readCounts.get(metaPath) ?? 0, 0, 'Second save should still reuse cached meta.json');

  // External change modifies meta.json mtime/size -> must re-read from disk
  const rawMeta = JSON.parse(await mock.adapter.read(metaPath));
  rawMeta.evaluations = { main: { branchName: 'main', tagline: '外部更新', authorNote: '', updatedAt: new Date().toISOString() } };
  mock.setExternalWrite(metaPath, JSON.stringify(rawMeta, null, 2));

  mock.readCounts.clear();
  const snap = await miniGit.getRepoState(bookDir);
  assert.equal(mock.readCounts.get(metaPath) ?? 0, 1, 'External meta.json change must invalidate metaCache');
  assert.equal(snap.evaluations.main?.tagline, '外部更新');
});
