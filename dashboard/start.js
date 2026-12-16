import { spawn } from 'node:child_process';
import { access, mkdtemp, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const local = port => `http://127.0.0.1:${port}`;
const children = [];
let dashboard;
let stopping = false;

function portFor(name, fallback) {
  const value = process.env[name] ?? String(fallback);
  const port = Number(value);
  if (!/^\d+$/.test(value) || port < 1 || port > 65535) throw new Error(`Invalid ${name}: ${value}`);
  return port;
}

function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  dashboard?.close();
  for (const child of children) child.kill();
}

function checkPort(name, port) {
  return new Promise((resolve, reject) => {
    const probe = createTcpServer();
    probe.once('error', error => reject(new Error(`${name}: cannot bind port ${port} (${error.code}). Choose a different port for ${name}.`)));
    probe.listen(port, '0.0.0.0', () => probe.close(resolve));
  });
}

function launch(name, command, args, env = {}) {
  const child = spawn(command, args, { cwd: root, env: { ...process.env, ...env }, stdio: 'inherit' });
  children.push(child);
  child.once('error', error => {
    console.error(`${name}: ${error.message}`);
    stop(1);
  });
  child.once('exit', (code, signal) => {
    if (stopping) return;
    console.error(`${name} stopped (${signal || code}).`);
    stop(1);
  });
}

async function waitForApp(name, port) {
  for (let attempt = 0; attempt < 60 && !stopping; attempt += 1) {
    try {
      const response = await fetch(local(port), { signal: AbortSignal.timeout(500) });
      await response.body?.cancel();
      if (response.ok) return;
    } catch {
      // The standalone server may still be starting.
    }
    await delay(250);
  }
  if (!stopping) throw new Error(`${name} did not respond on port ${port}.`);
}

function appUrl(host, dashboardPort, appPort) {
  const { CODESPACE_NAME: name, GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: domain } = process.env;
  if (name && domain && host === `${name}-${dashboardPort}.${domain}`) {
    return `https://${name}-${appPort}.${domain}/`;
  }
  return host === `localhost:${dashboardPort}` ? `http://localhost:${appPort}/` : `${local(appPort)}/`;
}

async function main() {
  const ports = {
    STOCKROOM_PORT: portFor('STOCKROOM_PORT', 3000),
    VENDWELL_PORT: portFor('VENDWELL_PORT', 3001),
    SCOUT_PORT: portFor('SCOUT_PORT', 3002),
    VENDCONNECT_PORT: portFor('VENDCONNECT_PORT', 3003),
    DASHBOARD_PORT: portFor('DASHBOARD_PORT', 3004),
  };
  if (new Set(Object.values(ports)).size !== Object.keys(ports).length) {
    throw new Error('Stockroom, Vendwell, Vending Scout, VendConnect, and the dashboard require distinct ports.');
  }
  await Promise.all(Object.entries(ports).map(([name, port]) => checkPort(name, port)));
  await access(join(root, 'dist/index.html')).catch(() => {
    throw new Error('Build Vendwell with npm run build before starting the dashboard.');
  });
  const [html, css] = await Promise.all(['index.html', 'style.css'].map(file => readFile(new URL(file, import.meta.url))));
  if (stopping) return;

  const demo = process.argv.includes('--demo');
  const demoDir = demo ? await mkdtemp(join(tmpdir(), 'team-dashboard-')) : null;
  if (demoDir) console.log(`Demo databases: ${demoDir}`);
  if (stopping) return;
  const { STOCKROOM_PORT, VENDWELL_PORT, SCOUT_PORT, VENDCONNECT_PORT, DASHBOARD_PORT } = ports;
  const stockroomArgs = ['app.py', '--port', String(STOCKROOM_PORT)];
  if (demoDir) stockroomArgs.push('--db', join(demoDir, 'inventory.sqlite3'));
  launch('Stockroom', 'python3', stockroomArgs);
  launch('Vendwell', process.execPath, ['--use-env-proxy', 'server/index.js'], {
    NODE_ENV: 'production', PORT: String(VENDWELL_PORT),
    ...(demoDir ? { DB_PATH: join(demoDir, 'vendwell.sqlite') } : {}),
  });
  launch('Vending Scout', process.execPath, ['--use-env-proxy', 'server.js'], { PORT: String(SCOUT_PORT) });
  launch('VendConnect', 'python3', ['-m', 'http.server', String(VENDCONNECT_PORT), '--directory', 'vendconnect']);

  const apps = new Map([
    ['/open/stockroom', STOCKROOM_PORT],
    ['/open/vendwell', VENDWELL_PORT],
    ['/open/scout', SCOUT_PORT],
    ['/open/vendconnect', VENDCONNECT_PORT],
  ]);
  await Promise.all([...apps].map(([name, port]) => waitForApp(name.split('/').at(-1), port)));
  if (stopping) return;

  dashboard = createServer((request, response) => {
    const path = request.url.split('?')[0];
    if (apps.has(path)) {
      response.writeHead(302, { Location: appUrl(request.headers.host, DASHBOARD_PORT, apps.get(path)), 'Cache-Control': 'no-store' });
      return response.end();
    }
    if (path === '/') {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return response.end(html);
    }
    if (path === '/style.css') {
      response.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
      return response.end(css);
    }
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Page not found');
  });
  dashboard.once('error', error => {
    console.error(`Dashboard: ${error.message}`);
    stop(1);
  });
  dashboard.listen(DASHBOARD_PORT, '0.0.0.0', () => {
    console.log(`\nTeam dashboard: ${local(DASHBOARD_PORT)}/`);
    for (const [path, port] of apps) console.log(`  ${path.split('/').at(-1)}: ${local(port)}/`);
  });
}

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop(0));
main().catch(error => {
  console.error(error.message);
  stop(1);
});
