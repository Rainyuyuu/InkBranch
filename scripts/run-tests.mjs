import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = process.cwd();
const tmpDir = path.join(root, '.tmp-test-run');
fs.mkdirSync(tmpDir, { recursive: true });
const outFile = path.join(tmpDir, 'core.test.cjs');

try {
  await build({
    entryPoints: [path.join(root, 'tests/core.test.ts')],
    outfile: outFile,
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
  });
  execFileSync(process.execPath, ['--test', outFile], {
    stdio: 'inherit',
    cwd: root,
  });
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
