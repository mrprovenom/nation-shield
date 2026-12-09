import { spawnSync } from 'node:child_process';
import { cp, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const build = spawnSync(process.execPath, [vite, 'build'], { cwd: root, stdio: 'inherit', windowsHide: true });
if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status || 1);

if (process.env.VERCEL) {
  const output = path.join(root, 'dist');
  const publicDir = path.join(root, 'public');
  await cp(path.join(output, 'index.html'), path.join(publicDir, 'index.html'));
  await mkdir(path.join(publicDir, 'assets'), { recursive: true });
  await cp(path.join(output, 'assets'), path.join(publicDir, 'assets'), { recursive: true, force: true });
}
