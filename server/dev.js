import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const backend = spawn(process.execPath, [path.join(__dirname, 'index.js')], {
  cwd: rootDir,
  stdio: 'inherit',
  env: { ...process.env, PORT: process.env.PORT || '3001' },
});

const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
const frontend = spawn(process.execPath, [viteBin], {
  cwd: rootDir,
  stdio: 'inherit',
});

function stopAll(code = 0) {
  backend.kill();
  frontend.kill();
  process.exit(code);
}

backend.on('exit', (code) => {
  if (code && code !== 0) stopAll(code);
});
frontend.on('exit', (code) => {
  stopAll(code ?? 0);
});

process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));
