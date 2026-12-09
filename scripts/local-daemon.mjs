import { spawn, execFileSync } from 'node:child_process';
import { createConnection } from 'node:net';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const appDir = join(root, 'apps', 'local');
const entry = join(appDir, 'dist', 'server.js');
const port = Number(process.env.SCIMEM_PORT || 4318);
const home = process.env.SCIMEM_HOME || join(homedir(), '.scimem');
const pidFile = join(home, 'local-daemon.pid');

function pidAlive(pid) {
  try { process.kill(pid, 0); return true; }
  catch (error) { return error?.code === 'EPERM'; }
}

function commandForPid(pid) {
  try {
    if (process.platform === 'linux') {
      return readFileSync(join('/proc', String(pid), 'cmdline'), 'utf8').replaceAll('\0', ' ');
    }
    if (process.platform === 'win32') {
      return execFileSync('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-Command',
        `(Get-CimInstance Win32_Process -Filter "ProcessId = ${pid}").CommandLine`,
      ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    }
    return execFileSync('ps', ['-p', String(pid), '-o', 'command='], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch { return ''; }
}

function portIsOpen(targetPort) {
  return new Promise(resolvePort => {
    const socket = createConnection({ host: '127.0.0.1', port: targetPort });
    let settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolvePort(value);
    };
    socket.setTimeout(350);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

async function isScimemHealthy() {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/v1/health`, {
      signal: AbortSignal.timeout(500),
    });
    if (!response.ok) return false;
    const data = await response.json();
    return data?.ok === true && data?.mode === 'local';
  } catch { return false; }
}

function readManagedPid() {
  if (!existsSync(pidFile)) return null;
  const value = Number(readFileSync(pidFile, 'utf8').trim());
  return Number.isInteger(value) && value > 1 ? value : null;
}

function clearPidFile(pid) {
  try {
    if (readManagedPid() === pid) unlinkSync(pidFile);
  } catch {}
}

async function stop() {
  const pid = readManagedPid();
  if (!pid) {
    if (await isScimemHealthy()) {
      console.error('SCIMEM is running but is not managed by this source-build helper (it may have been started by the installed MCP package). Refusing to stop an unverified process.');
      return false;
    }
    console.log('No managed SCIMEM local server is running.');
    return true;
  }
  if (!pidAlive(pid)) {
    clearPidFile(pid);
    console.log('Removed stale SCIMEM PID file; no server process was running.');
    return true;
  }
  const command = commandForPid(pid);
  if (!command.includes('dist/server.js') || !(command.includes('apps/local') || command.includes('apps'+String.fromCharCode(92)+'local') || command.includes('scimem-local-mcp'))) {
    console.error(`PID ${pid} does not match a verifiable SCIMEM server command. Refusing to terminate it.`);
    return false;
  }
  try { process.kill(pid, 'SIGTERM'); }
  catch (error) {
    if (error?.code !== 'ESRCH') throw error;
  }
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    if (!pidAlive(pid) && !(await portIsOpen(port))) {
      clearPidFile(pid);
      console.log(`Stopped SCIMEM local server on port ${port}.`);
      return true;
    }
    await new Promise(resolveWait => setTimeout(resolveWait, 100));
  }
  if (pidAlive(pid) && commandForPid(pid).includes('dist/server.js')) {
    console.warn(`SCIMEM PID ${pid} did not stop gracefully; sending SIGKILL.`);
    try { process.kill(pid, 'SIGKILL'); } catch (error) {
      if (error?.code !== 'ESRCH') throw error;
    }
  }
  await new Promise(resolveWait => setTimeout(resolveWait, 200));
  clearPidFile(pid);
  if (await portIsOpen(port)) {
    console.error(`Port ${port} remains occupied. Inspect it before restarting.`);
    return false;
  }
  console.log(`Stopped SCIMEM local server on port ${port}.`);
  return true;
}

function start() {
  if (!existsSync(entry)) {
    console.error('Local server build not found. Run: pnpm local:build');
    process.exitCode = 1;
    return;
  }
  const existingPid=readManagedPid();
  if (existsSync(pidFile) && (!existingPid || !pidAlive(existingPid))) {
    try { unlinkSync(pidFile); } catch {}
  }
  void (async () => {
    if (await portIsOpen(port)) {
      if (await isScimemHealthy()) {
        console.error(`SCIMEM is already running at http://127.0.0.1:${port}/.`);
      } else {
        console.error(`Port ${port} is occupied by another application. Refusing to terminate it.`);
      }
      process.exitCode = 1;
      return;
    }
    mkdirSync(home, { recursive: true, mode: 0o700 });
    const child = spawn(process.execPath, [entry], {
      cwd: appDir, env: process.env, stdio: 'inherit',
    });
    if (!child.pid) {
      console.error('Could not start the SCIMEM local server.');
      process.exitCode = 1;
      return;
    }
    writeFileSync(pidFile, String(child.pid) + '\n', { mode: 0o600 });
    let stopping = false;
    const forward = signal => {
      if (stopping) return;
      stopping = true;
      if (child.exitCode === null) child.kill(signal);
    };
    const onInt = () => forward('SIGINT');
    const onTerm = () => forward('SIGTERM');
    process.once('SIGINT', onInt);
    process.once('SIGTERM', onTerm);
    child.once('error', error => {
      console.error('Could not start SCIMEM local server:', error.message);
      clearPidFile(child.pid);
      process.exitCode = 1;
    });
    child.once('exit', (code, signal) => {
      process.removeListener('SIGINT', onInt);
      process.removeListener('SIGTERM', onTerm);
      clearPidFile(child.pid);
      if (signal && !stopping) console.error('Local server exited after', signal);
      process.exitCode = code ?? (signal ? 1 : 0);
    });
  })().catch(error => {
    console.error(error?.message || error);
    process.exitCode = 1;
  });
}

async function main() {
  const action = process.argv[2] || 'start';
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    console.error('SCIMEM_PORT must be 1024–65535.');
    process.exitCode = 1;
    return;
  }
  if (action === 'stop') {
    if (!await stop()) process.exitCode = 1;
    return;
  }
  if (action === 'restart') {
    if (!await stop()) {
      process.exitCode = 1;
      return;
    }
    start();
    return;
  }
  if (action === 'start') {
    start();
    return;
  }
  console.error('Usage: node scripts/local-daemon.mjs [start|stop|restart]');
  process.exitCode = 2;
}

main().catch(error => {
  console.error(error?.message || error);
  process.exitCode = 1;
});
