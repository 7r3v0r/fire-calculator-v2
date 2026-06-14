/**
 * FIRE App — local persistence + API-caching server.
 *
 * Dependency-free Node (built-in http / fs / fetch). Runs identically on
 * Windows, macOS and Linux. Launched by launch.bat / launch.sh.
 *
 * Responsibilities:
 *   1. Static server for fire-app/** (replaces the old PowerShell static servers)
 *   2. State API  — GET/PUT /api/state  (all persisted localStorage keys)
 *   3. Key store  — POST /api/config/keys, GET /api/config/keys/status
 *   4. Caching proxy — /api/finnhub/* and /api/ynab/* with per-entry TTLs
 *
 * Data lives in ./server-data (inside the OneDrive-synced project folder) as
 * plain JSON, written atomically (temp file + rename) with a .bak copy so it
 * survives OneDrive syncing mid-write.
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

// Fixed port so the browser origin (and therefore your saved data) never moves.
// NOTE: 8000 is unusable on many Windows machines — it sits in a reserved/
// excluded TCP range (HTTP.sys/Hyper-V) and a normal socket bind fails with
// EACCES. 8137 avoids the common reserved ranges and the usual dev ports
// (3000/5173/8080). If it ever conflicts, change it here and relaunch.
const PORT = 8137;
const ROOT = __dirname;
const STATIC_DIR = path.join(ROOT, 'fire-app');
const DATA_DIR = path.join(ROOT, 'server-data');
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const CACHE_FILE = path.join(DATA_DIR, 'api-cache.json');
const SECRETS_FILE = path.join(DATA_DIR, 'secrets.json');

const FINNHUB_BASE = 'https://finnhub.io/api/v1';
const YNAB_BASE = 'https://api.youneedabudget.com/v1';

// Cache TTLs (ms)
const TTL = {
  finnhubQuote: 5 * 60 * 1000,      // 5 min
  finnhubCandle: 12 * 60 * 60 * 1000, // 12 h (daily candles)
  ynabBudgets: 60 * 60 * 1000,      // 1 h
  ynabTransactions: 30 * 60 * 1000  // 30 min
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.md': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

// ─────────────────────────────────────────────────────────────────────────────
// In-memory store, hydrated once at boot, persisted (debounced + atomic) on change.
// ─────────────────────────────────────────────────────────────────────────────

function readJsonSafe(file, fallback) {
  for (const f of [file, file + '.bak']) {
    try {
      return JSON.parse(fs.readFileSync(f, 'utf8'));
    } catch (e) { /* try next */ }
  }
  return fallback;
}

let state = readJsonSafe(STATE_FILE, {});      // { localStorageKey: rawString }
let cache = readJsonSafe(CACHE_FILE, {});      // { cacheKey: { fetchedAt, ttlMs, status, data } }
let secrets = readJsonSafe(SECRETS_FILE, {});  // { finnhub, ynab }

let stateDirty = false, cacheDirty = false, secretsDirty = false;
let persistTimer = null;

function schedulePersist() {
  if (persistTimer) return;
  persistTimer = setTimeout(persistNow, 500);
}

// Serialize writes per-file so two flushes never interleave.
const writeChains = {};
function atomicWrite(file, obj) {
  const prev = writeChains[file] || Promise.resolve();
  const next = prev.then(() => new Promise((resolve) => {
    const tmp = file + '.tmp';
    let data;
    try { data = JSON.stringify(obj, null, 2); }
    catch (e) { console.error('[persist] stringify failed for', file, e.message); return resolve(); }
    fs.writeFile(tmp, data, 'utf8', (err) => {
      if (err) { console.error('[persist] write failed for', file, err.message); return resolve(); }
      // Best-effort backup of the previous good file, then atomic rename.
      fs.copyFile(file, file + '.bak', () => {
        fs.rename(tmp, file, (err2) => {
          if (err2) console.error('[persist] rename failed for', file, err2.message);
          resolve();
        });
      });
    });
  }));
  writeChains[file] = next.catch(() => {});
  return next;
}

function persistNow() {
  persistTimer = null;
  if (stateDirty) { stateDirty = false; atomicWrite(STATE_FILE, state); }
  if (cacheDirty) { cacheDirty = false; atomicWrite(CACHE_FILE, cache); }
  if (secretsDirty) { secretsDirty = false; atomicWrite(SECRETS_FILE, secrets); }
}

// Synchronous flush for process exit (Ctrl+C / window close).
function persistSync() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (stateDirty) fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
    if (cacheDirty) fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2));
    if (secretsDirty) fs.writeFileSync(SECRETS_FILE, JSON.stringify(secrets, null, 2));
  } catch (e) { /* exiting anyway */ }
}

// ─────────────────────────────────────────────────────────────────────────────
// HTTP helpers
// ─────────────────────────────────────────────────────────────────────────────

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let buf = '';
    req.on('data', (c) => {
      buf += c;
      if (buf.length > 50 * 1024 * 1024) { reject(new Error('body too large')); req.destroy(); }
    });
    req.on('end', () => resolve(buf));
    req.on('error', reject);
  });
}

async function readJsonBody(req) {
  const raw = await readBody(req);
  if (!raw) return {};
  return JSON.parse(raw);
}

// ─────────────────────────────────────────────────────────────────────────────
// Caching proxy
// ─────────────────────────────────────────────────────────────────────────────

async function cachedFetch(cacheKey, ttlMs, doFetch) {
  const now = Date.now();
  const hit = cache[cacheKey];
  if (hit && (now - hit.fetchedAt) < hit.ttlMs) {
    console.log('[cache HIT ]', cacheKey);
    return { status: hit.status, data: hit.data, cached: true };
  }
  console.log('[cache MISS]', cacheKey, '-> upstream');
  const result = await doFetch(); // { status, data }
  if (result.status >= 200 && result.status < 300) {
    cache[cacheKey] = { fetchedAt: now, ttlMs, status: result.status, data: result.data };
    cacheDirty = true;
    schedulePersist();
  }
  return { status: result.status, data: result.data, cached: false };
}

async function finnhubGet(apiPath, params) {
  const key = secrets.finnhub;
  if (!key) return { status: 400, data: { error: 'no_finnhub_key' } };
  const qs = new URLSearchParams(Object.assign({}, params, { token: key }));
  const r = await fetch(`${FINNHUB_BASE}${apiPath}?${qs.toString()}`);
  let data;
  try { data = await r.json(); } catch (e) { data = {}; }
  return { status: r.status, data };
}

async function ynabGet(apiPath) {
  const token = secrets.ynab;
  if (!token) return { status: 400, data: { error: 'no_ynab_token' } };
  const r = await fetch(`${YNAB_BASE}${apiPath}`, {
    headers: { Authorization: 'Bearer ' + token }
  });
  let data;
  try { data = await r.json(); } catch (e) { data = {}; }
  return { status: r.status, data };
}

// ─────────────────────────────────────────────────────────────────────────────
// API router
// ─────────────────────────────────────────────────────────────────────────────

async function handleApi(req, res, parsed, pathname) {
  const method = req.method;
  const q = parsed.searchParams;

  // Health
  if (pathname === '/api/health' && method === 'GET') {
    return sendJson(res, 200, { ok: true });
  }

  // State: get everything
  if (pathname === '/api/state' && method === 'GET') {
    return sendJson(res, 200, state);
  }

  // State: merge/upsert. Accept PUT (normal) and POST (navigator.sendBeacon).
  if (pathname === '/api/state' && (method === 'PUT' || method === 'POST')) {
    let body;
    try { body = await readJsonBody(req); }
    catch (e) { return sendJson(res, 400, { error: 'bad_json' }); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return sendJson(res, 400, { error: 'expected_object' });
    }
    let changed = 0;
    for (const k of Object.keys(body)) {
      const v = body[k];
      if (v === null) { if (k in state) { delete state[k]; changed++; } }
      else { state[k] = typeof v === 'string' ? v : JSON.stringify(v); changed++; }
    }
    if (changed) { stateDirty = true; schedulePersist(); }
    return sendJson(res, 200, { ok: true, changed });
  }

  // Config: store secrets (never returned to the client).
  if (pathname === '/api/config/keys' && method === 'POST') {
    let body;
    try { body = await readJsonBody(req); }
    catch (e) { return sendJson(res, 400, { error: 'bad_json' }); }
    let changed = false;
    if ('finnhub' in body) {
      const v = body.finnhub;
      if (v === null || v === '') delete secrets.finnhub; else secrets.finnhub = String(v);
      changed = true;
    }
    if ('ynab' in body) {
      const v = body.ynab;
      if (v === null || v === '') delete secrets.ynab; else secrets.ynab = String(v);
      changed = true;
    }
    if (changed) { secretsDirty = true; schedulePersist(); }
    return sendJson(res, 200, { ok: true, finnhub: !!secrets.finnhub, ynab: !!secrets.ynab });
  }

  // Config: which keys are set (booleans only).
  if (pathname === '/api/config/keys/status' && method === 'GET') {
    return sendJson(res, 200, { finnhub: !!secrets.finnhub, ynab: !!secrets.ynab });
  }

  // Finnhub: quote
  if (pathname === '/api/finnhub/quote' && method === 'GET') {
    const symbol = (q.get('symbol') || '').toUpperCase();
    if (!symbol) return sendJson(res, 400, { error: 'missing_symbol' });
    const out = await cachedFetch('finnhub:quote:' + symbol, TTL.finnhubQuote,
      () => finnhubGet('/quote', { symbol }));
    return sendJson(res, out.status, out.data);
  }

  // Finnhub: daily candles. Cache by symbol+resolution (range changes slowly).
  if (pathname === '/api/finnhub/candle' && method === 'GET') {
    const symbol = (q.get('symbol') || '').toUpperCase();
    if (!symbol) return sendJson(res, 400, { error: 'missing_symbol' });
    const resolution = q.get('resolution') || 'D';
    const from = q.get('from');
    const to = q.get('to');
    const params = { symbol, resolution };
    if (from) params.from = from;
    if (to) params.to = to;
    const out = await cachedFetch('finnhub:candle:' + symbol + ':' + resolution, TTL.finnhubCandle,
      () => finnhubGet('/stock/candle', params));
    return sendJson(res, out.status, out.data);
  }

  // YNAB: budgets
  if (pathname === '/api/ynab/budgets' && method === 'GET') {
    const out = await cachedFetch('ynab:budgets', TTL.ynabBudgets,
      () => ynabGet('/budgets'));
    return sendJson(res, out.status, out.data);
  }

  // YNAB: transactions for a budget
  if (pathname === '/api/ynab/transactions' && method === 'GET') {
    const budgetId = q.get('budgetId');
    if (!budgetId) return sendJson(res, 400, { error: 'missing_budgetId' });
    const since = q.get('since') || '';
    let apiPath = '/budgets/' + encodeURIComponent(budgetId) + '/transactions';
    if (since) apiPath += '?since_date=' + encodeURIComponent(since);
    const out = await cachedFetch('ynab:txns:' + budgetId + ':' + (since || 'all'), TTL.ynabTransactions,
      () => ynabGet(apiPath));
    return sendJson(res, out.status, out.data);
  }

  return sendJson(res, 404, { error: 'unknown_endpoint', path: pathname });
}

// ─────────────────────────────────────────────────────────────────────────────
// Static files (served from fire-app/, with traversal protection)
// ─────────────────────────────────────────────────────────────────────────────

function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405); return res.end('Method Not Allowed');
  }
  let rel = pathname === '/' ? '/index.html' : pathname;
  const filePath = path.normalize(path.join(STATIC_DIR, rel));
  if (filePath !== STATIC_DIR && !filePath.startsWith(STATIC_DIR + path.sep)) {
    res.writeHead(403); return res.end('Forbidden');
  }
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('404 Not Found: ' + pathname);
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).pipe(res);
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Server
// ─────────────────────────────────────────────────────────────────────────────

const server = http.createServer((req, res) => {
  let parsed;
  try { parsed = new URL(req.url, `http://localhost:${PORT}`); }
  catch (e) { res.writeHead(400); return res.end('Bad Request'); }
  const pathname = decodeURIComponent(parsed.pathname);

  if (pathname.startsWith('/api/')) {
    handleApi(req, res, parsed, pathname).catch((err) => {
      console.error('[api error]', pathname, err && err.message);
      if (!res.headersSent) sendJson(res, 500, { error: 'server_error', message: String(err && err.message) });
    });
    return;
  }
  serveStatic(req, res, pathname);
});

fs.mkdirSync(DATA_DIR, { recursive: true });

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error('\n  ERROR: port ' + PORT + ' is already in use.');
    console.error('  Another program (or a second copy of this server) is using it.');
    console.error('  Close that program, or stop the other server, then try again.\n');
    console.error('  (The port is fixed on purpose so your browser data always lives');
    console.error('   at the same address and never appears to "disappear".)\n');
    process.exit(1);
  }
  if (err.code === 'EACCES') {
    console.error('\n  ERROR: Windows will not allow port ' + PORT + ' (it is in a reserved range).');
    console.error('  Open server.js, change the PORT value near the top to another free');
    console.error('  port (e.g. 8787 or 5179), then relaunch.\n');
    process.exit(1);
  }
  console.error('[server error]', err);
  process.exit(1);
});

function openBrowser(url) {
  if (process.env.NO_OPEN) return;
  try {
    const { spawn } = require('child_process');
    let cmd, args;
    if (process.platform === 'win32') { cmd = 'cmd'; args = ['/c', 'start', '', url]; }
    else if (process.platform === 'darwin') { cmd = 'open'; args = [url]; }
    else { cmd = 'xdg-open'; args = [url]; }
    spawn(cmd, args, { detached: true, stdio: 'ignore' }).unref();
  } catch (e) { /* the user can open the URL manually */ }
}

server.listen(PORT, () => {
  console.log('\n  FIRE App server running at  http://localhost:' + PORT);
  console.log('  Data saved in               ' + DATA_DIR);
  console.log('  Press Ctrl+C to stop.\n');
  openBrowser('http://localhost:' + PORT);
});

// Flush on exit.
let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  persistSync();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('exit', persistSync);
