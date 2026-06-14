# Expenses Page: Charts-First Restructure + Data-Flow Fix

- **Date:** 2026-06-14
- **Status:** Design approved
- **Module:** `fire-app/` Expenses page

## Context / Problem

The user built D3 charts for the Expenses page and reported they disappeared. Investigation found two issues:

1. **(Already fixed)** `expenses-report.js` referenced `d3` at the top level of its IIFE (`var COLORS = d3.schemeTableau10;`). When d3 (CDN-only) failed to load, the IIFE threw before registering `window.FireExpensesReport`, so the loader silently skipped chart init. Fixed by vendoring d3 locally (`fire-app/vendor/d3.v7.min.js`) and moving the `d3` reference off the top level plus a `typeof d3` guard.

2. **(This spec)** Even with d3 loading, the charts don't reflect imported data. `expenses-report.js`'s `init()` runs **once** (cached in `app.js` `loadedModules`), early-returns when storage has no expense data, and never re-checks. There is no notification from `ynab-import.js` when data is saved. Result: you can import 2206 transactions on the Expenses page and the dashboard still shows "No expense data yet."

The user also wants a cleaner structure: the charts should be the **default** view of the Expenses tab, with the upload/import UI moved into its own sub-page.

## Goals

- The charts dashboard is the **default** view when opening the Expenses tab.
- The YNAB upload/import UI **and** the "Categorize Expense Types" grid move into a separate **Import Data** sub-page within Expenses.
- The charts **reliably reflect the latest saved transactions** without a full page reload (fix the decoupling bug).

## Non-Goals

- No change to the global left-sidebar navigation.
- No change to other CDN libraries or unrelated modules.
- The local-d3 fix is already done and is not re-litigated here.

## Current State (relevant)

- Loaded via `app.js` `MODULE_CONFIG.expenses` → `modules/expenses-report.html` + `scripts/ynab-import.js` + `scripts/expenses-report.js`. `config.init()` calls `FireYnabImport.init()` then `FireExpensesReport.init()`, **once** per page load.
- `expenses-report.html`: upload UI inside a `<details>` at top; YNAB API form; "Categorize Expense Types" grid; next-steps banner; then `#empty-state` and `#dashboard` (the charts) as siblings near the bottom.
- `expenses-report.js` `init()` (line ~34): d3 guard → `COLORS = d3.schemeTableau10` → `loadTransactions()` → **early-return** showing `#empty-state` if no data (so `setupEventListeners()` at line ~88 never runs) → else build colorMap, restore filters, set month picker, wire events, `render()`.
- Shared storage key `'ynab-import-transactions'`. `ynab-import.js` saves objects `{date:"MM/DD/YYYY", account, vendor, expenseType, expenseGroup, amount:"$x", amountNum:number}`. `expenses-report.js` `loadTransactions()` reads and filters them (`amountNum > 0`, has `date`, category not Income/Asset Purchase/Debt Payment, group not "inflow").
- Reusable CSS exists: `.chart-type-bar` / `.chart-type-btn` (with `.active`) — a segmented-button pattern to mirror for the sub-tabs.
- **Persistence (post-server-refactor):** the app now runs behind a local Node server (`server.js`, port **8137**). `scripts/storage-sync.js` loads first, hydrates `localStorage` from `GET /api/state` before `app.js` boots (boot gated on `window.StorageSync.hydrate()`), and mirrors `localStorage` writes to the server. The Expenses scripts still read/write `localStorage` directly — it's a write-through cache, fully hydrated before any module loads — so this design (reading `localStorage` in `refresh()`) is unaffected. The pipeline to "track" is therefore: import → `localStorage` → charts (chart path), with the server as the durable backing store behind `localStorage`.

## Design

### 1. Sub-tab navigation (within the Expenses page)

- Add a segmented bar at the top of `expenses-report.html` with two buttons: **Charts** (default active) and **Import Data**. Use dedicated `.ex-subtab` / `.ex-subtab-btn` classes styled to match the existing `.chart-type-bar`/`.chart-type-btn` look — kept separate so they don't clash with the chart-type buttons that live inside the dashboard.
- Two view wrappers:
  - `#ex-view-charts` — contains `#empty-state` and `#dashboard`.
  - `#ex-view-import` — contains the upload section (promoted out of `<details>` into a normal block), the "Categorize Expense Types" grid, the YNAB API form, and the next-steps banner.
- Switching: clicking a sub-tab shows its view, hides the other, and moves the `.active` class. Wired in `expenses-report.js` (the module is injected dynamically, so it cannot rely on `app.js`'s global tab wiring).
- Default: the Charts view is visible on module load.

### 2. Guided empty state

- When the Charts view is active and there is no data, show `#empty-state` ("No expense data yet") plus a new **Import transactions** button that activates the Import Data sub-tab.

### 3. Data-flow fix — `init()` / `refresh()` split (Approach A)

- Refactor `expenses-report.js`:
  - **`init()`** (one-time, called once by `app.js`): wire the sub-tabs; wire the static dashboard controls that exist regardless of data (chart-type buttons, chart-mode toggle, time-window pills, filter-panel toggle, vendor search, drilldown close, sortable headers, select/clear-all buttons); wire the empty-state Import button; attach the `resize` listener once; then call `refresh()`.
  - **`refresh()`** (idempotent, re-reads storage): `allTransactions = loadTransactions()`; if empty → show `#empty-state`, hide `#dashboard`; else → hide `#empty-state`, show `#dashboard`, rebuild `colorMap`, (re)initialize/restore filter sets, set month-picker range, `renderFilterCheckboxes()`, `render()`.
  - Call `refresh()` on: (a) `init`, and (b) **Charts sub-tab activation**.
- **Avoid double-wiring:** static listeners are attached exactly once in `init()`. Per-data UI (filter checkboxes, vendor tags) continues to be re-created inside the render path on each `refresh()`. The `resize` listener moves out of the data-gated path so it is attached once.
- **Belt-and-suspenders (optional):** after `saveToStorage()` in `ynab-import.js`, call `window.FireExpensesReport.refresh()` (guarded by a `typeof` check). Cheap, keeps charts current even without a tab switch.
- Export `window.FireExpensesReport = { init: init, refresh: refresh }`.

### 4. Verify the pipeline end-to-end

- Confirm the objects `ynab-import.js` persists have `amountNum` (number > 0) and `date` in `MM/DD/YYYY`, exactly as `loadTransactions()` expects, and that the existing 2206 transactions actually render after switching to Charts.
- If a genuine mismatch exists (data not persisting, or the filter dropping all rows), fix it at the source rather than assuming the re-read alone is sufficient. This resolves the earlier "`loadTransactions()` returned `[]`" symptom whether the cause was the timing/decoupling bug or a data-shape issue.

## Files Touched

- `fire-app/modules/expenses-report.html` — sub-tab bar; two view wrappers; move upload + categorize + API form + next-steps into the Import view; add empty-state Import button.
- `fire-app/scripts/expenses-report.js` — sub-tab wiring; `init()`/`refresh()` split; refresh-on-activate; empty-state button handler; export `refresh`.
- `fire-app/styles/modules/expenses-report.css` — sub-tab styles; view show/hide.
- `fire-app/scripts/ynab-import.js` — (optional) `refresh()` call after `saveToStorage()`.

## Risks / Edge Cases

- Double-wiring static listeners on repeated `refresh()` → mitigated by one-time wiring in `init()`.
- Persisted filter state (`FILTERS_KEY` = `'expense-report-filters'`) must still restore correctly after `refresh()`.
- The d3 guard remains the first check in `init()`.
- The API form, categorize grid, and next-steps banner must move with the upload UI into the Import sub-page (don't leave orphaned IDs the JS expects).

## Verification

1. Run the app (`fire-app/launch.ps1`), open **Expenses** → lands on the **Charts** view; with existing data, all five charts render.
2. **Import Data** tab shows the upload UI + Categorize grid. Upload/save, switch to **Charts** → charts reflect the new data with no page reload.
3. Fresh browser (no data): Charts view shows the empty state + **Import transactions** button → button switches to the Import tab.
4. Regression: My DTFO and Retirement charts still render; filter state still persists across refreshes.
