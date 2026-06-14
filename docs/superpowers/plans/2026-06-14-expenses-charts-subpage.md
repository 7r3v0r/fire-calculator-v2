# Expenses Charts-First Restructure + Data-Flow Fix — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the charts dashboard the default view of the Expenses tab, move the YNAB upload/categorize UI into an "Import Data" sub-page, and fix the decoupling so charts always reflect the latest saved transactions.

**Architecture:** Add two sub-tabs (Charts | Import Data) inside the existing Expenses module. Split `expenses-report.js`'s one-time `init()` into one-time *wiring* plus an idempotent `refresh()` that re-reads `localStorage` and renders. `refresh()` runs on load and every time the Charts sub-tab is activated, so importing on the Import tab and switching back shows fresh data without a page reload.

**Tech Stack:** Vanilla JS (IIFE modules, globals on `window`), vanilla CSS, D3 v7 (vendored locally). No build step, no framework, **no automated test harness** — verification is `node --check` for syntax plus manual checks in the browser via `fire-app/launch.ps1` (consistent with the project's "test in console" convention).

> **Testing note:** This codebase has no unit-test runner. Where a normal plan would write a failing test, this plan substitutes (a) `node --check` syntax verification and (b) explicit browser observations with expected results. Do not add a test framework — it's out of scope and against the project's conventions.

## Architecture context (server + storage-sync) — read before executing

The app recently gained a backend (see `fire-app/CLAUDE.md`), and this plan accounts for it:

- A dependency-free Node server (`server.js` at the **project root**) serves `fire-app/**` and a JSON API on **port 8137** (port 8000 is dead — `EACCES` on Windows). Launch with `fire-app/launch.ps1`, `fire-app/launch.bat`, or `node server.js`.
- `fire-app/scripts/storage-sync.js` loads **first** in `index.html`, wraps `localStorage.setItem/removeItem` to mirror writes to the server (`PUT /api/state`, debounced), and **hydrates `localStorage` from `GET /api/state` before `app.js` boots** (`app.js` boot is gated on `window.StorageSync.hydrate()`).
- **Implication for this work:** `expenses-report.js` and `ynab-import.js` still read/write `localStorage` directly — it's a write-through cache that is fully hydrated before any module loads. So the chart code's `localStorage` reads remain correct and the `init`/`refresh` design is unchanged. `refresh()` reading `localStorage` after a save is safe (`setItem` updates `localStorage` synchronously; the server mirror is async and irrelevant to the local read).

> **Working-tree note (commit hygiene):** the working tree currently contains the user's in-progress server refactor (`server.js`, `storage-sync.js`, `migrate-bridge.html`, modified `index.html`, launch scripts, `CLAUDE.md`, `.claude/*`). **Do not stage or commit any of those.** This plan only ever stages the four module files it edits (`expenses-report.css`, `expenses-report.html`, `expenses-report.js`, `ynab-import.js`) plus `fire-app/vendor/d3.v7.min.js`. Never run `git add -A` / `git add .` while this refactor is uncommitted — stage explicit paths only.

---

## File Structure

| File | Responsibility | Change |
|---|---|---|
| `fire-app/styles/modules/expenses-report.css` | Sub-tab bar styling | Add `.ex-subtab-bar` / `.ex-subtab-btn` rules + empty-state button spacing |
| `fire-app/modules/expenses-report.html` | Page markup | Add sub-tab bar + two view wrappers; move upload/categorize/API/next-steps into the Import view; add Import button to empty state |
| `fire-app/scripts/expenses-report.js` | Charts logic | Split `init()`→`init()`+`refresh()`; add `showView()`/`wireSubTabs()`; fix vendor-search to read live data; export `refresh` |
| `fire-app/scripts/ynab-import.js` | Import logic | (Optional) call `FireExpensesReport.refresh()` after save when charts view is visible |

---

## Task 0: Commit the vendored d3 asset

The working tree already contains the earlier d3 fix. The only piece that needs version-controlling on its own is the vendored library file. `index.html`'s d3 reference belongs to the user's in-progress server refactor and must **not** be staged here; `expenses-report.js`'s d3 guard rides along with the Task 3 commit.

- [ ] **Step 1: Confirm the working tree**

Run: `git status --short`
Expected: `fire-app/vendor/d3.v7.min.js` is untracked. Many other files (`server.js`, `scripts/storage-sync.js`, `index.html`, `CLAUDE.md`, launch scripts, `.claude/*`) are modified/untracked — **leave all of those alone**.

- [ ] **Step 2: Stage and commit ONLY the vendored asset**

```bash
git add fire-app/vendor/d3.v7.min.js
git commit -m "chore(expenses): vendor d3 v7 locally for offline charts"
```

Expected: a commit containing exactly one new file. Do not stage anything else.

---

## Task 1: Sub-tab bar styles

**Files:**
- Modify: `fire-app/styles/modules/expenses-report.css` (add after the `.chart-type-btn.active:hover { ... }` block, ~line 138)

- [ ] **Step 1: Add the CSS**

Append these rules immediately after the `.chart-type-btn.active:hover` rule:

```css
/* Expenses sub-tab navigation (Charts | Import Data) */
.ex-subtab-bar {
  display: flex;
  gap: 8px;
  margin-bottom: 20px;
}

.ex-subtab-btn {
  padding: 9px 20px;
  border: 1.5px solid var(--border);
  border-radius: 20px;
  background: var(--bg-secondary);
  color: var(--text-secondary);
  font-size: 0.9rem;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
  transition: all 0.2s ease;
}

.ex-subtab-btn:hover {
  border-color: var(--accent-amber);
  color: var(--text-primary);
  background: rgba(245, 158, 11, 0.05);
}

.ex-subtab-btn.active {
  background: var(--accent-amber);
  color: #fff;
  border-color: var(--accent-amber);
  box-shadow: 0 2px 6px rgba(245, 158, 11, 0.3);
}

#empty-import-btn {
  margin-top: 16px;
}
```

- [ ] **Step 2: Commit**

```bash
git add fire-app/styles/modules/expenses-report.css
git commit -m "feat(expenses): add sub-tab bar styles"
```

---

## Task 2: Restructure `expenses-report.html` into Charts / Import views

**Files:**
- Modify: `fire-app/modules/expenses-report.html`

The current top-level order is: page-header → `<details class="ynab-upload-section">` (upload + `#categorize-card`) → API `<div class="card">` (`#ynab-api-details`) → `#budget-by-group` → `#ynab-next-steps` → `#delete-modal` → `#msg-modal` → `#toast` → `#empty-state` → `#dashboard` → `#tooltip`.

Target order: page-header → **sub-tab bar** → **`#ex-view-charts`** { `#empty-state`, `#dashboard` } → **`#ex-view-import`** { upload block, API card, `#budget-by-group`, `#ynab-next-steps` } → `#delete-modal` → `#msg-modal` → `#toast` → `#tooltip`.

> Move existing blocks **verbatim** (do not edit their inner markup) except where a step says otherwise.

- [ ] **Step 1: Insert the sub-tab bar after the page-header**

Immediately after the closing `</div>` of `<div class="page-header">` (line ~7), insert:

```html
<!-- Sub-tab navigation: Charts (default) | Import Data -->
<div class="ex-subtab-bar" id="ex-subtab-bar">
  <button class="ex-subtab-btn active" data-view="charts">📊 Charts</button>
  <button class="ex-subtab-btn" data-view="import">📥 Import Data</button>
</div>
```

- [ ] **Step 2: Add the Import button to the empty state**

Replace the existing `#empty-state` block:

```html
<!-- Empty state (shown when no data) -->
<div class="card" id="empty-state" hidden>
  <div class="empty-state">
    <div class="empty-state-icon">📊</div>
    <h2>No expense data yet</h2>
    <p>Upload your transactions to see spending insights and trends.</p>
  </div>
</div>
```

with:

```html
<!-- Empty state (shown when no data) -->
<div class="card" id="empty-state" hidden>
  <div class="empty-state">
    <div class="empty-state-icon">📊</div>
    <h2>No expense data yet</h2>
    <p>Upload your transactions to see spending insights and trends.</p>
    <button class="btn-primary" id="empty-import-btn">Import transactions</button>
  </div>
</div>
```

- [ ] **Step 3: Wrap the Charts view**

Place an opening wrapper immediately before `#empty-state` and a closing `</div>` immediately after the end of `#dashboard` (the `</div>` that closes `<div id="dashboard">`, line ~302), so both blocks sit inside it:

```html
<!-- ===== CHARTS VIEW (default) ===== -->
<div id="ex-view-charts">
  <!-- #empty-state ... and ... #dashboard go here (in that order) -->
</div>
```

- [ ] **Step 4: Convert the upload `<details>` into a plain block**

Replace the opening of the upload section:

```html
<!-- YNAB Upload Section (collapsible) -->
<details class="ynab-upload-section">
  <summary>Upload YNAB Data</summary>
  <div class="upload-content">
```

with:

```html
<!-- YNAB Upload Section -->
<div class="ynab-upload-section">
  <h2>Upload YNAB Data</h2>
  <div class="upload-content">
```

and change its matching closing `</details>` (the one that closes this section, line ~57) to `</div>`.

- [ ] **Step 5: Wrap the Import view**

Wrap the upload block (from Step 4), the API card (`<div class="card">` containing `#ynab-api-details`), `#budget-by-group`, and `#ynab-next-steps` — in source order — inside:

```html
<!-- ===== IMPORT DATA VIEW ===== -->
<div id="ex-view-import" hidden>
  <!-- upload block, API card, #budget-by-group, #ynab-next-steps go here (in that order) -->
</div>
```

The modals (`#delete-modal`, `#msg-modal`), `#toast`, and `#tooltip` remain **outside** both view wrappers (they are overlays). Final bottom-of-file order: `#ex-view-import` … then `#delete-modal`, `#msg-modal`, `#toast`, `#tooltip`.

- [ ] **Step 6: Sanity-check structure**

Run: `grep -nE 'id="ex-view-charts"|id="ex-view-import"|id="empty-import-btn"|class="ex-subtab-btn"|id="dashboard"|id="empty-state"' fire-app/modules/expenses-report.html`
Expected: `ex-subtab-btn` ×2, `ex-view-charts` ×1 (before `empty-state` and `dashboard`), `empty-import-btn` ×1, `ex-view-import` ×1.

Run: `grep -c '<details' fire-app/modules/expenses-report.html`
Expected: `1` (only the YNAB API `<details>` remains; the upload `<details>` is gone).

- [ ] **Step 7: Commit**

```bash
git add fire-app/modules/expenses-report.html
git commit -m "feat(expenses): split page into Charts and Import Data views"
```

---

## Task 3: Split `init()`/`refresh()` and wire sub-tabs in `expenses-report.js`

**Files:**
- Modify: `fire-app/scripts/expenses-report.js` (replace `init()` at lines ~33–95; edit vendor-search in `setupEventListeners()`; change the export at the end)

- [ ] **Step 1: Replace the `init()` function**

Replace the entire current `init()` (from the `// ---- Init ----` comment through its closing `}` and the trailing blank line, lines ~33–95) with this `init()` + `refresh()` + sub-tab helpers:

```javascript
  // ---- Init (one-time wiring) ----
  function init() {
    wireSubTabs();
    var importBtn = document.getElementById('empty-import-btn');
    if (importBtn) importBtn.addEventListener('click', function() { showView('import'); });

    // Charts are drawn with d3. If it failed to load, show a message in the charts
    // view but keep the sub-tabs working so the Import view stays reachable.
    if (typeof d3 === 'undefined') {
      console.error('[ExpensesReport] d3 is not loaded — charts cannot render.');
      var es = document.getElementById('empty-state');
      if (es) {
        es.hidden = false;
        es.innerHTML = '<div class="empty-state">' +
          '<div class="empty-state-icon">⚠️</div>' +
          '<h2>Charts unavailable</h2>' +
          '<p>The charting library (d3) failed to load, so spending charts can\'t be drawn. ' +
          'If you\'re offline or using a content blocker, that can prevent it from loading.</p>' +
          '</div>';
      }
      var dash = document.getElementById('dashboard');
      if (dash) dash.hidden = true;
      return;
    }
    COLORS = d3.schemeTableau10;

    setupEventListeners();
    window.addEventListener('resize', debounce(function() {
      if (allTransactions.length) render();
    }, 250));

    refresh();
  }

  // ---- Refresh (idempotent; re-reads storage and renders) ----
  function refresh() {
    if (typeof d3 === 'undefined') return;
    allTransactions = loadTransactions();
    if (allTransactions.length === 0) {
      document.getElementById('empty-state').hidden = false;
      document.getElementById('dashboard').hidden = true;
      return;
    }
    document.getElementById('empty-state').hidden = true;
    document.getElementById('dashboard').hidden = false;

    // Load category classifications from ynab-import
    try { categoryMap = JSON.parse(localStorage.getItem(CATEGORIES_KEY)) || {}; } catch (e) { categoryMap = {}; }

    // Rebuild color map for expense groups (reset first to avoid stale entries)
    colorMap = {};
    var groups = uniqueValues(allTransactions, 'expenseGroup');
    groups.forEach(function(g, i) { colorMap[g] = COLORS[i % COLORS.length]; });

    // Reset filter sets to "all", then restore any cached filters
    selectedCats = new Set(CATEGORY_OPTIONS);
    selectedAccounts = new Set(uniqueValues(allTransactions, 'account'));
    selectedTypes = new Set(uniqueValues(allTransactions, 'expenseType'));
    selectedGroups = new Set(uniqueValues(allTransactions, 'expenseGroup'));
    selectedVendors = new Set();
    loadFilters();

    // Set month picker range from data
    var monthInput = document.getElementById('start-month');
    var dates = allTransactions.map(function(t) { return t.dateObj; }).filter(function(d) { return d; });
    if (dates.length > 0) {
      var minDate = new Date(Math.min.apply(null, dates));
      var maxDate = new Date(Math.max.apply(null, dates));
      monthInput.min = minDate.getFullYear() + '-' + String(minDate.getMonth() + 1).padStart(2, '0');
      monthInput.max = maxDate.getFullYear() + '-' + String(maxDate.getMonth() + 1).padStart(2, '0');
    }

    renderFilterCheckboxes();
    renderVendorTags();
    applyFilterUI();
    render();
  }

  // ---- Sub-tab navigation ----
  function showView(name) {
    document.querySelectorAll('.ex-subtab-btn').forEach(function(b) {
      b.classList.toggle('active', b.getAttribute('data-view') === name);
    });
    var chartsView = document.getElementById('ex-view-charts');
    var importView = document.getElementById('ex-view-import');
    if (chartsView) chartsView.hidden = (name !== 'charts');
    if (importView) importView.hidden = (name !== 'import');
    if (name === 'charts') refresh();
  }

  function wireSubTabs() {
    document.querySelectorAll('.ex-subtab-btn').forEach(function(btn) {
      btn.addEventListener('click', function() { showView(btn.getAttribute('data-view')); });
    });
  }
```

- [ ] **Step 2: Make vendor search read live data**

`setupEventListeners()` now runs once before data is loaded, so the vendor list must be computed at event time, not captured once. In `setupEventListeners()` find and **delete** this line (~1552):

```javascript
    var allVendors = uniqueValues(allTransactions, 'vendor');
```

Then, inside the `vendorInput.addEventListener('input', ...)` handler, add the computation as the new first line of the handler body (immediately after `var q = vendorInput.value.toLowerCase().trim();`):

```javascript
      var allVendors = uniqueValues(allTransactions, 'vendor');
```

- [ ] **Step 3: Export `refresh`**

Replace the export line (~1674):

```javascript
  window.FireExpensesReport = { init: init };
```

with:

```javascript
  window.FireExpensesReport = { init: init, refresh: refresh };
```

- [ ] **Step 4: Syntax-check**

Run: `node --check fire-app/scripts/expenses-report.js`
Expected: no output, exit 0 (syntax OK).

- [ ] **Step 5: Commit**

```bash
git add fire-app/scripts/expenses-report.js
git commit -m "feat(expenses): split init/refresh, wire sub-tabs, refresh on Charts activation"
```

---

## Task 4 (optional): Refresh charts after save in `ynab-import.js`

Belt-and-suspenders so the charts update even if they're already visible during a save. The primary mechanism (refresh on Charts-tab activation) already covers the normal import→switch flow, so this is optional.

**Files:**
- Modify: `fire-app/scripts/ynab-import.js` (`saveToStorage`, ~line 263)

- [ ] **Step 1: Add the guarded refresh call**

Replace:

```javascript
  function saveToStorage() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(mappedData)); } catch (e) {}
  }
```

with:

```javascript
  function saveToStorage() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(mappedData)); } catch (e) {}
    // Keep the charts view in sync if it's currently visible.
    var cv = document.getElementById('ex-view-charts');
    if (cv && !cv.hidden && window.FireExpensesReport && window.FireExpensesReport.refresh) {
      try { window.FireExpensesReport.refresh(); } catch (e) {}
    }
  }
```

- [ ] **Step 2: Syntax-check**

Run: `node --check fire-app/scripts/ynab-import.js`
Expected: no output, exit 0.

- [ ] **Step 3: Commit**

```bash
git add fire-app/scripts/ynab-import.js
git commit -m "feat(expenses): refresh charts after save when charts view is visible"
```

---

## Task 5: End-to-end verification (browser)

**Files:** none (manual verification)

- [ ] **Step 1: Launch the app**

Run: `fire-app/launch.ps1` (starts the Node server and opens the browser at **http://localhost:8137**). Open DevTools Console (F12). Confirm in the console there are no storage-sync hydration errors and that `GET /api/health` succeeded (Network tab) — i.e. the server is up and `localStorage` was hydrated before boot.

- [ ] **Step 2: Default view + existing data**

Click the **Expenses** left-nav button.
Expected: lands on the **Charts** sub-tab (active). If transactions are already saved, KPI cards + a chart render. Console shows no errors (no "d3 is not defined").

- [ ] **Step 3: Confirm the save→read pipeline**

In the Console, run:

```js
(() => {
  const raw = localStorage.getItem('ynab-import-transactions');
  if (!raw) return 'NO DATA stored';
  const t = JSON.parse(raw);
  const cats = JSON.parse(localStorage.getItem('ynab-expense-categories')||'{}');
  const EX = {Income:1,'Asset Purchase':1,'Debt Payment':1};
  const kept = t.filter(x => x.amountNum>0 && x.date && !EX[cats[x.expenseType]||'Expense'] && (x.expenseGroup||'').toLowerCase()!=='inflow');
  return {stored: t.length, keptAfterFilter: kept.length, sample: t[0]};
})()
```

Expected: `stored` > 0 and `keptAfterFilter` > 0 (≈ matches the import's transaction count minus income/excluded rows), and `sample` shows numeric `amountNum` and an `MM/DD/YYYY` `date`.
**Contingency:** if `stored` is 0 → either the data isn't persisting or it didn't hydrate from the server. Check both layers: (a) `localStorage` quota errors swallowed by `ynab-import.js` `saveToStorage`'s `try/catch`; and (b) the server layer — confirm the key exists server-side with `grep -c 'ynab-import-transactions' server-data/state.json` and that `storage-sync.js` hydration ran without error (Console / `GET /api/state`). If the server has the data but `localStorage` is empty after boot, the bug is in hydration, not in the chart code. If `stored` > 0 but `keptAfterFilter` is 0 → the filter/category mapping is wrong; fix `loadTransactions()` (`expenses-report.js`) and/or the saved category map.

- [ ] **Step 4: Import → switch refreshes charts**

Click the **Import Data** sub-tab → upload UI + Categorize grid appear. Upload a YNAB/template CSV (or click Save). Click **Charts**.
Expected: the charts now reflect the imported data — no full page reload needed.

- [ ] **Step 5: Empty-state guidance (fresh data)**

In Console run `localStorage.removeItem('ynab-import-transactions')`, then reload and click **Expenses**.
Expected: Charts view shows "No expense data yet" + an **Import transactions** button. Clicking it switches to the Import Data tab.

- [ ] **Step 6: Regression check**

Visit **My DTFO** and **Retirement** pages.
Expected: their charts still render. Re-import data on Expenses and confirm filter selections persist across a switch away and back to Charts.

- [ ] **Step 7: Final commit (if any verification fixes were made)**

Stage only the module files this plan owns — **never** `git add -A`/`git add .` (the user's server refactor is uncommitted in the working tree):

```bash
git add fire-app/scripts/expenses-report.js fire-app/scripts/ynab-import.js fire-app/modules/expenses-report.html fire-app/styles/modules/expenses-report.css
git commit -m "fix(expenses): pipeline/verification fixes from manual testing"
```

(Skip if Steps 3–6 required no code changes.)

---

## Self-Review (completed by plan author)

- **Spec coverage:** sub-tab nav → Tasks 1–3; charts default → Task 2 (default markup) + Task 3 (`showView`); empty-state + import button → Tasks 1–3; init/refresh split + refresh-on-activate → Task 3; optional save hook → Task 4; pipeline verification → Task 5 Step 3. All spec sections covered.
- **Placeholders:** none — every code step shows exact code; verification steps show exact commands and expected output.
- **Type/name consistency:** `refresh`, `showView`, `wireSubTabs`, `.ex-subtab-btn`, `data-view`, `#ex-view-charts`, `#ex-view-import`, `#empty-import-btn` are used consistently across HTML, CSS, and JS tasks.
