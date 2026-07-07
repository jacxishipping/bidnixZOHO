import { cp, rm, stat, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const appPath = path.join(repoRoot, 'app');
const sourceAppPath = path.join(repoRoot, 'components', 'app');
const nextDevPath = path.join(repoRoot, '.next', 'dev');
const generatedAppMarkerPath = path.join(appPath, '.jx-generated-app');

async function pathExists(targetPath) {
  try {
    await stat(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function ensureBuildApp() {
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

async function clearStaleNextDevArtifacts() {
  await rm(nextDevPath, { recursive: true, force: true });
}

function runNextBuild() {
  const nextBinary = path.join(
    repoRoot,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'next.cmd' : 'next',
  );

  return new Promise((resolve, reject) => {
    const child =
      process.platform === 'win32'
        ? spawn(`"${nextBinary}" build`, {
            cwd: repoRoot,
            stdio: 'inherit',
            env: process.env,
            shell: true,
          })
        : spawn(nextBinary, ['build'], {
            cwd: repoRoot,
            stdio: 'inherit',
            env: process.env,
          });

    child.on('error', reject);
    child.on('exit', (code, signal) => {
      if (signal) {
        reject(new Error(`next build terminated with signal ${signal}`));
        return;
      }

      resolve(code ?? 1);
    });
  });
}

let generatedApp = false;

try {
  generatedApp = await ensureBuildApp();
  await clearStaleNextDevArtifacts();
  const exitCode = await runNextBuild();
  process.exitCode = exitCode;
} finally {
  if (generatedApp) {
    await rm(appPath, { recursive: true, force: true });
  }
}
