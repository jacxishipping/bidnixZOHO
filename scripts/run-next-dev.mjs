import { cp, rm, stat, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const appPath = path.join(repoRoot, 'app');
const sourceAppPath = path.join(repoRoot, 'components', 'app');
const generatedAppMarkerPath = path.join(appPath, '.jx-generated-app');

async function pathExists(targetPath) {
  try {
    await stat(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function ensureDevApp() {
  if (await pathExists(appPath)) {
    if (await pathExists(generatedAppMarkerPath)) {
      await rm(appPath, { recursive: true, force: true });
    } else {
      return false;
    }
  }

  if (await pathExists(appPath)) {
    return false;
  }

  if (!(await pathExists(sourceAppPath))) {
    throw new Error(`Missing Next app source at ${sourceAppPath}`);
  }

  await cp(sourceAppPath, appPath, { recursive: true });
  await writeFile(generatedAppMarkerPath, 'Generated from components/app. Do not edit.\n');
  return true;
}

function runNextDev() {
  const nextBinary = path.join(
    repoRoot,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'next.cmd' : 'next',
  );

  const child =
    process.platform === 'win32'
      ? spawn(`"${nextBinary}" dev --webpack`, {
          cwd: repoRoot,
          stdio: 'inherit',
          env: process.env,
          shell: true,
        })
      : spawn(nextBinary, ['dev', '--webpack'], {
          cwd: repoRoot,
          stdio: 'inherit',
          env: process.env,
        });

  return child;
}

const generatedApp = await ensureDevApp();
const child = runNextDev();

let cleanupStarted = false;

async function cleanup() {
  if (cleanupStarted || !generatedApp) {
    return;
  }

  cleanupStarted = true;
  await rm(appPath, { recursive: true, force: true });
}

function forwardSignal(signal) {
  child.kill(signal);
}

process.on('SIGINT', () => forwardSignal('SIGINT'));
process.on('SIGTERM', () => forwardSignal('SIGTERM'));

child.on('exit', async (code, signal) => {
  await cleanup();

  if (signal) {
    process.kill(process.pid, signal);
    return;
  }

  process.exit(code ?? 1);
});

child.on('error', async (error) => {
  await cleanup();
  throw error;
});
