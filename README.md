# FIRE App

A single-user FIRE (Financial Independence, Retire Early) planner — vanilla JS,
vanilla CSS, no framework, no build step. The ~19 feature modules (My DTFO,
Portfolio Tracker, YNAB Import, Expenses Report, Retirement Builder, etc.) run in
the browser and persist through a small, dependency-free Node server that also
caches external API calls and keeps your API keys server-side.

## Running it

`fire-app/launch.bat` (Windows), `launch.sh` (macOS/Linux), or `node server.js`
(Node 18+, no `npm install`). The server listens on a **fixed port (8137)** so the
browser origin — and therefore your saved data — never moves, and it auto-opens
the browser (`NO_OPEN=1` suppresses that). Durable data lives in `server-data/`
at the project root (gitignored; inside OneDrive, so it's cloud-backed).

## How data moves

There are **two distinct flows**: user state (localStorage ⇄ server file) and
external market/budget data (a cached proxy). `localStorage` is now just a
**write-through cache in front of the server**, not the source of truth.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  BROWSER  (SPA — index.html, served from localhost:8137)                      │
│                                                                               │
│   ┌──────────────────────────────────────────────────────────────────┐       │
│   │ 19 feature modules (loaded on-demand by app.js FireModuleLoader)  │       │
│   │  my-dtfo · portfolio · ynab-import · expenses-report · retirement │       │
│   │  income-expenses · debt · roth-ladder · theme · sound …           │       │
│   └───────┬───────────────────────────────────────────┬──────────────┘       │
│           │ read/write (synchronous)                   │ fetch()              │
│           ▼                                             │                      │
│   ┌───────────────────┐                                 │                      │
│   │   localStorage     │  shared keys:                  │                      │
│   │  (in-browser cache)│  fire-app-data,                │                      │
│   │                    │  fire-asset-tracker,           │                      │
│   │                    │  ynab-import-transactions,     │                      │
│   │                    │  retirement-builder-data,      │                      │
│   │                    │  fire-theme, fire-sound …      │                      │
│   └─────────▲──────────┘                                 │                      │
│             │ setItem/removeItem are WRAPPED by          │                      │
│             │ storage-sync.js (loaded 1st)               │                      │
│   ┌─────────┴──────────────────────────┐                │                      │
│   │  StorageSync  (write-through layer) │                │                      │
│   │  • boot: GET /api/state → seed LS   │                │                      │
│   │  • write: debounced PUT /api/state  │                │                      │
│   │  • unload: sendBeacon POST          │                │                      │
│   │  • offline banner if server is down │                │                      │
│   └─────────┬──────────────────────────┘                │                      │
└─────────────┼───────────────────────────────────────────┼──────────────────────┘
       state  │ GET / PUT / POST /api/state          finnhub / ynab / config keys
              ▼                                            ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│  NODE SERVER  server.js  (localhost:8137, zero dependencies)                  │
│                                                                               │
│   /api/state ──► in-memory `state` ──► server-data/state.json   (atomic+.bak) │
│   /api/config/keys ──► `secrets`   ──► server-data/secrets.json (never sent   │
│                                                                  back to client)│
│   /api/finnhub/* ┐                                                            │
│   /api/ynab/*    ┴► cachedFetch (TTL) ◄─► server-data/api-cache.json          │
│                         │ MISS → adds secret key server-side                  │
└─────────────────────────┼─────────────────────────────────────────────────────┘
                          ▼  (only the server makes outbound calls)
              ┌────────────────────────┐
              │  Finnhub API  (quotes,  │
              │  candles)               │
              │  YNAB API  (budgets,    │
              │  transactions)          │
              └────────────────────────┘
```

### 1. User state (persistence)

- All modules still call `localStorage` synchronously — they're unaware a server
  exists. `storage-sync.js` (loaded first in `index.html`) **wraps**
  `setItem`/`removeItem` and mirrors every write to the server via a debounced
  `PUT /api/state` (~600 ms). On unload, a `navigator.sendBeacon` flushes anything
  still pending.
- On boot, `app.js` waits for `StorageSync.hydrate()` → `GET /api/state` writes the
  server's values into `localStorage` **before** any module initializes, so the
  server is the source of truth.
- The server keeps state in memory and writes `server-data/state.json` atomically
  (temp file + rename, debounced ~500 ms, with a `.bak`) so an interrupted/synced
  write can't corrupt it. It also flushes synchronously on `SIGINT`/`SIGTERM`/exit.
- **First-run migration:** if the server starts empty it seeds from this browser's
  `localStorage`, or pulls from an old origin (`localhost:8000` / `:3777`) once via
  the hidden `migrate-bridge.html` iframe + `postMessage`.
- **Offline safety:** if the server is unreachable, `storage-sync.js` falls back to
  plain `localStorage` and shows a persistent **offline banner** ("changes are not
  being saved") with a Retry button — so you never edit in offline mode without
  knowing. Retry *pushes* the local snapshot up (local is freshest while offline),
  rather than pulling and clobbering your edits.

### 2. External data (Finnhub / YNAB)

- `portfolio.js` and `ynab-import.js` `fetch()` **only same-origin** `/api/finnhub/*`
  and `/api/ynab/*` — never the third parties directly.
- API keys are POSTed once to `/api/config/keys`, stored in
  `server-data/secrets.json`, and **never returned to the browser** (the client only
  sees a boolean "is it set?" status).
- The server injects the secret key, calls upstream on a cache miss, and caches the
  response in `server-data/api-cache.json` with per-endpoint TTLs: Finnhub quotes
  5 min, candles 12 h, YNAB budgets 1 h, transactions 30 min. YNAB transactions are
  then written into `localStorage` as `ynab-import-transactions`, which My DTFO /
  Expenses Report / Retirement read.

**Headline:** `localStorage` is now a local cache; `server-data/*.json` is the durable
store. The Node server is both the static host and a secret-keeping cache proxy, on a
fixed port so the saved data never appears to "disappear."

## Endpoints

| Method            | Path                       | Purpose                                  |
| ----------------- | -------------------------- | ---------------------------------------- |
| `GET`             | `/api/health`              | Liveness check                           |
| `GET`             | `/api/state`               | Full persisted state (all localStorage)  |
| `PUT` / `POST`    | `/api/state`               | Merge/upsert state (POST = sendBeacon)   |
| `POST`            | `/api/config/keys`         | Store Finnhub / YNAB secrets             |
| `GET`             | `/api/config/keys/status`  | Which keys are set (booleans only)       |
| `GET`             | `/api/finnhub/quote`       | Cached quote proxy                       |
| `GET`             | `/api/finnhub/candle`      | Cached daily-candle proxy                |
| `GET`             | `/api/ynab/budgets`        | Cached YNAB budgets proxy                |
| `GET`             | `/api/ynab/transactions`   | Cached YNAB transactions proxy           |
