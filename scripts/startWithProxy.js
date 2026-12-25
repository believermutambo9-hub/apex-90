import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import net from 'node:net';

const connectionName = String(process.env.CLOUD_SQL_CONNECTION_NAME || '').trim();
const appCommand = [process.execPath, ['server.ts']];

let proxyProcess;
let appProcess;
let shuttingDown = false;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function canConnect(host, port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const finish = (result) => {
      socket.destroy();
      resolve(result);
    };
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.setTimeout(750, () => finish(false));
  });
}

async function waitForProxy(host, port, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proxyProcess?.exitCode !== null && proxyProcess?.exitCode !== undefined) {
      throw new Error(`Cloud SQL Auth Proxy exited before becoming ready (code ${proxyProcess.exitCode}).`);
    }
    if (await canConnect(host, port)) return;
    await delay(250);
  }
  throw new Error('Cloud SQL Auth Proxy did not open its local listener within 30 seconds.');
}

function stopChildren(signal = 'SIGTERM') {
  if (shuttingDown) return;
  shuttingDown = true;
  if (appProcess && appProcess.exitCode === null) appProcess.kill(signal);
  if (proxyProcess && proxyProcess.exitCode === null) proxyProcess.kill(signal);
}

process.once('SIGINT', () => stopChildren('SIGINT'));
process.once('SIGTERM', () => stopChildren('SIGTERM'));

function startApplication() {
  appProcess = spawn(appCommand[0], appCommand[1], {
    stdio: 'inherit',
    env: process.env,
  });

  appProcess.once('error', (error) => {
    console.error('Failed to start Apex-90:', error.message);
    process.exitCode = 1;
    stopChildren();
  });

  appProcess.once('exit', (code, signal) => {
    shuttingDown = true;
    if (proxyProcess && proxyProcess.exitCode === null) proxyProcess.kill('SIGTERM');
    process.exitCode = code ?? (signal ? 1 : 0);
  });
}

async function main() {
  if (!connectionName) {
    startApplication();
    return;
  }

  const credentialsPath = String(process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim();
  if (!credentialsPath || !existsSync(credentialsPath)) {
    throw new Error(
      'CLOUD_SQL_CONNECTION_NAME is set, but GOOGLE_APPLICATION_CREDENTIALS does not point to a readable Render Secret File.',
    );
  }

  const port = Number(process.env.SQL_PORT || 5432);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SQL_PORT must be a valid TCP port when the Cloud SQL Auth Proxy is enabled.');
  }

  process.env.SQL_HOST = '127.0.0.1';
  process.env.SQL_PORT = String(port);
  process.env.SQL_SSL = 'disable';

  proxyProcess = spawn(
    '/usr/local/bin/cloud-sql-proxy',
    [
      '--address',
      '127.0.0.1',
      '--port',
      String(port),
      '--credentials-file',
      credentialsPath,
      '--structured-logs',
      connectionName,
    ],
    { stdio: 'inherit', env: process.env },
  );

  proxyProcess.once('error', (error) => {
    console.error('Failed to start Cloud SQL Auth Proxy:', error.message);
    process.exitCode = 1;
    stopChildren();
  });

  proxyProcess.once('exit', (code, signal) => {
    if (!shuttingDown) {
      console.error(`Cloud SQL Auth Proxy stopped unexpectedly (code ${code}, signal ${signal || 'none'}).`);
      process.exitCode = code ?? 1;
      if (appProcess && appProcess.exitCode === null) appProcess.kill('SIGTERM');
    }
  });

  await waitForProxy('127.0.0.1', port);
  console.log('Cloud SQL Auth Proxy local listener is ready.');
  startApplication();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  stopChildren();
  process.exitCode = 1;
});
