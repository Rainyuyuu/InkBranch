import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = process.cwd();
const testsDir = path.join(root, 'tests');
const testFiles = fs
  .readdirSync(testsDir)
  .filter((name) => name.endsWith('.test.ts'))
  .sort()
  .map((name) => path.join(testsDir, name));

const tmpDir = path.join(root, '.tmp-test-run');
fs.mkdirSync(tmpDir, { recursive: true });

try {
  await build({
    entryPoints: testFiles,
    outdir: tmpDir,
    outExtension: { '.js': '.cjs' },
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
  });
  const outFiles = testFiles.map((file) =>
    path.join(tmpDir, `${path.basename(file, '.ts')}.cjs`)
  );
  execFileSync(process.execPath, ['--test', ...outFiles], {
    stdio: 'inherit',
    cwd: root,
  });
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
