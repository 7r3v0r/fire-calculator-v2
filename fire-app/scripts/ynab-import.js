(function() {
  // ---- Our standard field definitions ----
  var FIELDS = [
    { key: 'date',         label: 'Transaction Date' },
    { key: 'account',      label: 'Account' },
    { key: 'vendor',       label: 'Vendor' },
    { key: 'expenseType',  label: 'Expense Type' },
    { key: 'expenseGroup', label: 'Expense Group', note: 'Rollup of Expense Type' },
    { key: 'amount',       label: '$ Amount' }
  ];

  // Auto-mapping: CSV header -> our field key
  var AUTO_MAP = {
    'outflow':        'amount',
    'amount':         'amount',
    '$ amount':       'amount',
    'total':          'amount',
    'date':           'date',
    'transaction date': 'date',
    'payee':          'vendor',
    'vendor':         'vendor',
    'merchant':       'vendor',
    'account':        'account',
    'bank or credit account': 'account',
    'category':       'expenseType',
    'expense type':   'expenseType',
    'type':           'expenseType',
    'category group': 'expenseGroup',
    'expense group':  'expenseGroup',
    'group':          'expenseGroup',
    'inflow':         '_inflow'
  };

  var STORAGE_KEY = 'ynab-import-transactions';
  var CATEGORIES_KEY = 'ynab-expense-categories';
  var BUDGETS_KEY = 'ynab-category-budgets';
  var GROUP_BUDGETS_KEY = 'ynab-group-budgets';
  var CATEGORY_OPTIONS = ['Expense', 'Income', 'Debt Payment', 'Asset Purchase'];
  var rawRows = [];       // parsed CSV rows (array of arrays), row 0 = headers
  var csvHeaders = [];     // trimmed header strings
  var columnMap = {};      // our field key -> csv header index
  var mappedData = [];     // final mapped objects (the merged master list)
  var sortCol = 'date';
  var sortAsc = false;
  var toastTimer = null;

  // ---- YNAB API constants ----
  // YNAB calls now go through the local server's caching proxy, which holds the
  // Personal Access Token server-side and limits redundant pulls. Only the
  // selected budget id is kept client-side (it is not a secret).
  var YNAB_BUDGET_KEY = 'ynab-api-budget-id';

  // ---- Toast notification ----
  function showToast(message, type) {
    type = type || 'success';
    var toast = document.getElementById('toast');
    toast.textContent = message;
    toast.className = 'toast ' + type;
    // Force reflow then show
    void toast.offsetWidth;
    toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function() { toast.classList.remove('show'); }, 3000);
  }

  // ---- Message modal (replaces browser alert) ----
  var msgResolve = null;

  function showMessage(title, body) {
    document.getElementById('msg-modal-title').textContent = title;
    document.getElementById('msg-modal-body').textContent = body;
    document.getElementById('msg-modal').hidden = false;
  }

  function init() {
    var msgModal = document.getElementById('msg-modal');
    document.getElementById('msg-modal-ok').addEventListener('click', function() {
      msgModal.hidden = true;
    });
    msgModal.addEventListener('click', function(e) {
      if (e.target === msgModal) msgModal.hidden = true;
    });

    // ---- Drop zone ----
    var zone = document.getElementById('ynab-drop-zone');
    var input = document.getElementById('ynab-file-input');

    zone.addEventListener('click', function() { input.click(); });
    zone.addEventListener('dragover', function(e) { e.preventDefault(); zone.classList.add('active'); });
    zone.addEventListener('dragleave', function() { zone.classList.remove('active'); });
    zone.addEventListener('drop', function(e) {
      e.preventDefault();
      zone.classList.remove('active');
      if (e.dataTransfer.files.length > 0) handleFile(e.dataTransfer.files[0]);
    });
    input.addEventListener('change', function() {
      if (input.files.length > 0) handleFile(input.files[0]);
      input.value = '';
    });

    // ---- Save ----
    document.getElementById('btn-save').addEventListener('click', function() {
      saveToStorage();
      var online = window.StorageSync && window.StorageSync.isServerAvailable && window.StorageSync.isServerAvailable();
      var where = online ? 'your local server (backed up to OneDrive)' : 'this browser (server offline)';
      showToast('Saved ' + mappedData.length + ' transactions to ' + where + '.', 'success');
      var nextSteps = document.getElementById('ynab-next-steps');
      if (nextSteps) nextSteps.hidden = false;
    });

    // ---- Delete modal ----
    var deleteModal = document.getElementById('delete-modal');
    document.getElementById('btn-delete').addEventListener('click', function() {
      // Pre-fill date range from data
      var dates = getDateRange();
      if (dates) {
        document.getElementById('delete-from').value = dates.min;
        document.getElementById('delete-to').value = dates.max;
      }
      deleteModal.hidden = false;
    });

    document.getElementById('delete-cancel').addEventListener('click', function() {
      deleteModal.hidden = true;
    });

    document.getElementById('delete-all').addEventListener('click', function() {
      var dates = getDateRange();
      if (dates) {
        document.getElementById('delete-from').value = dates.min;
        document.getElementById('delete-to').value = dates.max;
      }
    });

    document.getElementById('delete-confirm').addEventListener('click', function() {
      var from = document.getElementById('delete-from').value;
      var to = document.getElementById('delete-to').value;
      if (!from || !to) { showMessage('Missing Dates', 'Please select both a From and To date.'); return; }
      var fromTime = new Date(from).getTime();
      var toTime = new Date(to).getTime();
      if (fromTime > toTime) { showMessage('Invalid Range', 'The From date must be before the To date.'); return; }

      var before = mappedData.length;
      mappedData = mappedData.filter(function(r) {
        var t = parseDate(r.date);
        return t < fromTime || t > toTime + 86400000; // add 1 day to include the To date fully
      });
      var removed = before - mappedData.length;
      saveToStorage();
      deleteModal.hidden = true;

      if (mappedData.length === 0) {
        clearDisplay();
      } else {
        renderSummary();
        renderTable();
      }
      showToast('Deleted ' + removed + ' transaction' + (removed !== 1 ? 's' : '') + '.', 'success');
    });

    // Close modal on overlay click
    deleteModal.addEventListener('click', function(e) {
      if (e.target === deleteModal) deleteModal.hidden = true;
    });

    // ---- Download template ----
    document.getElementById('btn-download-template').addEventListener('click', function() {
      var headers = ['Transaction Date','Account','Vendor','Expense Type','Expense Group','$ Amount'];
      var sampleRows = [
        ['02/28/2026','Chase Sapphire','MTA NYCT','Transportation','Frequent','$3.00'],
        ['02/27/2026','Capital One Venture','AMC Theatres','Entertainment','Quality of Life','$29.84'],
        ['02/25/2026','Chase Sapphire','Whole Foods','Groceries','Frequent','$87.50']
      ];
      var csv = headers.join(',') + '\n';
      sampleRows.forEach(function(r) { csv += r.join(',') + '\n'; });
      downloadCSV(csv, 'expense-import-template.csv');
    });

    // ---- YNAB API connect handler ----
    var connectBtn = document.getElementById('ynab-api-connect');
    if (connectBtn) {
      connectBtn.addEventListener('click', function() {
        var token = document.getElementById('ynab-api-token').value.trim();
        if (!token) { setApiStatus('Please enter your Personal Access Token.', 'err'); return; }
        setApiStatus('Connecting...');
        fetch('/api/config/keys', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ynab: token })
        })
          .then(function(r) { if (!r.ok) throw new Error('Could not save token'); return loadBudgets(); })
          .then(function() {
            // Token is now stored server-side; clear it from the input field.
            var tokenInput = document.getElementById('ynab-api-token');
            if (tokenInput) tokenInput.value = '';
          })
          .catch(function(err) { setApiStatus('Connection failed: ' + err.message, 'err'); });
      });
    }

    // ---- YNAB API import handler ----
    var importBtn = document.getElementById('ynab-api-import');
    if (importBtn) {
      importBtn.addEventListener('click', function() {
        var budgetId = document.getElementById('ynab-api-budget').value;
        if (!budgetId) { setApiStatus('Please connect first.', 'err'); return; }
        var since = document.getElementById('ynab-api-since').value;
        localStorage.setItem(YNAB_BUDGET_KEY, budgetId);
        var url = '/api/ynab/transactions?budgetId=' + encodeURIComponent(budgetId);
        if (since) url += '&since=' + encodeURIComponent(since);
        setApiStatus('Importing...');
        fetch(url)
          .then(function(r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
          .then(function(json) {
            var txns = json.data.transactions;
            var newRows = txns
              .filter(function(t) { return t.amount < 0; })
              .map(function(t) {
                var amt = Math.abs(t.amount) / 1000;
                return {
                  date: t.date,
                  account: t.account_name || '',
                  vendor: t.payee_name || '',
                  expenseType: t.category_name || '',
                  expenseGroup: t.category_group_name || '',
                  amount: '$' + amt.toFixed(2),
                  amountNum: amt
                };
              });
            mergeData(newRows);
            renderTableHead();
            renderSummary();
            renderTable();
            document.getElementById('ynab-summary').hidden = false;
            document.getElementById('ynab-table-wrap').hidden = false;
            saveToStorage();
            var nextSteps = document.getElementById('ynab-next-steps');
            if (nextSteps) nextSteps.hidden = false;
            renderCategorization();
            renderBudgetByGroup();
            setApiStatus('Imported ' + newRows.length + ' transactions.', 'ok');
            showToast('Imported ' + newRows.length + ' transactions from YNAB API.', 'success');
          })
          .catch(function(err) { setApiStatus('Import failed: ' + err.message, 'err'); });
      });
    }

    // ---- If a YNAB token is already saved server-side, auto-load budgets ----
    fetch('/api/config/keys/status')
      .then(function(r) { return r.ok ? r.json() : {}; })
      .then(function(s) { if (s && s.ynab) loadBudgets().catch(function() {}); })
      .catch(function() {});

    // ---- Load saved data on page init ----
    loadFromStorage();
    renderCategorization();
    renderBudgetByGroup();
  }

  // ---- localStorage helpers ----
  function saveToStorage() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(mappedData)); } catch (e) {}
    // Keep the charts view in sync if it's currently visible.
    var cv = document.getElementById('ex-view-charts');
    if (cv && !cv.hidden && window.FireExpensesReport && window.FireExpensesReport.refresh) {
      try { window.FireExpensesReport.refresh(); } catch (e) {}
    }
  }

  function loadFromStorage() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        mappedData = JSON.parse(raw);
        if (mappedData.length > 0) {
          renderTableHead();
          renderSummary();
          renderTable();
          document.getElementById('ynab-summary').hidden = false;
          document.getElementById('ynab-table-wrap').hidden = false;
        }
      }
    } catch (e) { mappedData = []; }
  }

  // ---- Handle uploaded file ----
  function handleFile(file) {
    if (!file || !file.name.toLowerCase().endsWith('.csv')) {
      showMessage('Invalid File', 'Please upload a .csv file.');
      return;
    }
    var reader = new FileReader();
    reader.onload = function(e) {
      try {
        rawRows = parseCSV(e.target.result);
        if (rawRows.length < 2) { showMessage('Empty File', 'The CSV file appears to be empty.'); return; }
        csvHeaders = rawRows[0].map(function(h) { return h.trim(); });
        autoMapColumns();
        var newRows = mapRows();
        mergeData(newRows);
        renderTableHead();
        renderSummary();
        renderTable();
        document.getElementById('ynab-summary').hidden = false;
        document.getElementById('ynab-table-wrap').hidden = false;
        renderCategorization();
        renderBudgetByGroup();
      } catch (err) {
        showMessage('Parse Error', 'Error parsing CSV: ' + err.message);
      }
    };
    reader.readAsText(file);
  }

  // ---- Auto-map CSV headers to our fields ----
  function autoMapColumns() {
    columnMap = {};
    csvHeaders.forEach(function(h, idx) {
      var lower = h.toLowerCase();
      if (AUTO_MAP[lower] && !columnMap.hasOwnProperty(AUTO_MAP[lower])) {
        columnMap[AUTO_MAP[lower]] = idx;
      }
    });
  }

  // ---- Map raw CSV rows to our field format ----
  function mapRows() {
    var inflowIdx = columnMap['_inflow'];
    var rows = [];
    for (var i = 1; i < rawRows.length; i++) {
      var r = rawRows[i];
      if (!r || r.length < 2) continue;
      var row = {};
      FIELDS.forEach(function(f) {
        var idx = columnMap[f.key];
        var val = (idx !== undefined && r[idx] !== undefined) ? r[idx].trim() : '';
        row[f.key] = val;
      });
      // Combine outflow (positive) and inflow (negative) into single amount
      var outflow = parseDollar(row.amount);
      var inflow = (inflowIdx !== undefined && r[inflowIdx] !== undefined) ? parseDollar(r[inflowIdx].trim()) : 0;
      if (inflow > 0 && outflow === 0) {
        row.amountNum = -inflow;
        row.amount = '-$' + fmt(inflow);
      } else {
        row.amountNum = outflow;
      }
      rows.push(row);
    }
    return rows;
  }

  // ---- Merge new rows into existing data (overwrite by date) ----
  function mergeData(newRows) {
    // Get all unique dates from the new upload
    var newDates = {};
    newRows.forEach(function(r) { if (r.date) newDates[r.date] = true; });

    // Remove old transactions that share any date with the new upload
    mappedData = mappedData.filter(function(r) {
      return !newDates[r.date];
    });

    // Append all new rows
    mappedData = mappedData.concat(newRows);
  }

  // ---- Table header (dynamic based on mapped columns) ----
  function renderTableHead() {
    var thead = document.getElementById('ynab-table-head');
    var tr = document.createElement('tr');
    FIELDS.forEach(function(f) {
      var th = document.createElement('th');
      th.setAttribute('data-sort', f.key);
      th.textContent = f.label + ' \u21C5';
      if (f.key === 'amount') th.className = 'text-right';
      th.addEventListener('click', function() {
        if (sortCol === f.key) { sortAsc = !sortAsc; } else { sortCol = f.key; sortAsc = true; }
        renderTable();
      });
      tr.appendChild(th);
    });
    thead.innerHTML = '';
    thead.appendChild(tr);
  }

  // ---- Summary ----
  function renderSummary() {
    var el = document.getElementById('ynab-summary-stats');
    var totalOut = 0, totalIn = 0, groups = {};
    mappedData.forEach(function(t) {
      if (t.amountNum > 0) totalOut += t.amountNum;
      else if (t.amountNum < 0) totalIn += Math.abs(t.amountNum);
      if (t.expenseGroup) groups[t.expenseGroup] = (groups[t.expenseGroup] || 0) + t.amountNum;
    });
    el.innerHTML =
      '<div class="stat"><span class="stat-label">Transactions</span><span class="stat-value">' + mappedData.length + '</span></div>' +
      '<div class="stat"><span class="stat-label">Total Spending</span><span class="stat-value outflow">$' + fmt(totalOut) + '</span></div>' +
      '<div class="stat"><span class="stat-label">Expense Groups</span><span class="stat-value">' + Object.keys(groups).length + '</span></div>' +
      '<div class="stat"><span class="stat-label">Expense Types</span><span class="stat-value">' + countUnique(mappedData, 'expenseType') + '</span></div>';
  }

  // ---- Table body ----
  function renderTable() {
    var tbody = document.getElementById('ynab-table-body');
    var sorted = mappedData.slice().sort(function(a, b) {
      var va, vb;
      if (sortCol === 'amount') {
        return sortAsc ? a.amountNum - b.amountNum : b.amountNum - a.amountNum;
      }
      if (sortCol === 'date') {
        return sortAsc ? parseDate(a.date) - parseDate(b.date) : parseDate(b.date) - parseDate(a.date);
      }
      va = (a[sortCol] || '').toLowerCase();
      vb = (b[sortCol] || '').toLowerCase();
      if (va < vb) return sortAsc ? -1 : 1;
      if (va > vb) return sortAsc ? 1 : -1;
      return 0;
    });

    var html = '';
    sorted.forEach(function(t) {
      html += '<tr>';
      FIELDS.forEach(function(f) {
        if (f.key === 'amount') {
          var cls = t.amountNum > 0 ? ' amount-out' : (t.amountNum < 0 ? ' amount-in' : '');
          var amtStr = t.amountNum !== 0 ? (t.amountNum < 0 ? '-$' + fmt(Math.abs(t.amountNum)) : '$' + fmt(t.amountNum)) : '';
          html += '<td class="text-right' + cls + '">' + amtStr + '</td>';
        } else {
          html += '<td title="' + esc(t[f.key]) + '">' + esc(t[f.key]) + '</td>';
        }
      });
      html += '</tr>';
    });
    tbody.innerHTML = html;
  }

  // ---- Clear display (no storage change) ----
  function clearDisplay() {
    rawRows = []; csvHeaders = []; columnMap = {}; mappedData = [];
    document.getElementById('ynab-summary').hidden = true;
    document.getElementById('ynab-table-wrap').hidden = true;
    document.getElementById('ynab-table-body').innerHTML = '';
    document.getElementById('ynab-table-head').innerHTML = '';
    document.getElementById('ynab-summary-stats').innerHTML = '';
  }

  // ---- Get min/max dates from data as YYYY-MM-DD for date inputs ----
  function getDateRange() {
    if (mappedData.length === 0) return null;
    var min = Infinity, max = -Infinity;
    mappedData.forEach(function(r) {
      var t = parseDate(r.date);
      if (t && t < min) min = t;
      if (t && t > max) max = t;
    });
    if (min === Infinity) return null;
    return {
      min: new Date(min).toISOString().split('T')[0],
      max: new Date(max).toISOString().split('T')[0]
    };
  }

  // ---- CSV parser (handles quoted fields) ----
  function parseCSV(text) {
    var rows = [], row = [], field = '', inQ = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (inQ) {
        if (c === '"') {
          if (i + 1 < text.length && text[i + 1] === '"') { field += '"'; i++; }
          else { inQ = false; }
        } else { field += c; }
      } else {
        if (c === '"') { inQ = true; }
        else if (c === ',') { row.push(field); field = ''; }
        else if (c === '\n' || c === '\r') {
          if (c === '\r' && i + 1 < text.length && text[i + 1] === '\n') i++;
          row.push(field); field = '';
          if (row.length > 1 || row[0] !== '') rows.push(row);
          row = [];
        } else { field += c; }
      }
    }
    row.push(field);
    if (row.length > 1 || row[0] !== '') rows.push(row);
    return rows;
  }

  // ---- Download helper ----
  function downloadCSV(csvText, filename) {
    var blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    var link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  // ---- Helpers ----
  function parseDollar(s) { if (!s) return 0; var n = parseFloat(s.replace(/[$,]/g, '')); return isNaN(n) ? 0 : n; }
  function parseDate(s) { if (!s) return 0; var p = s.split('/'); if (p.length === 3) return new Date(p[2], p[0] - 1, p[1]).getTime(); return new Date(s).getTime() || 0; }
  function fmt(n) { return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function esc(s) { return s ? s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;') : ''; }
  function countUnique(arr, key) { var s = {}; arr.forEach(function(r) { if (r[key]) s[r[key]] = 1; }); return Object.keys(s).length; }

  // ---- Expense type categorization ----
  function loadCategories() {
    try {
      var raw = localStorage.getItem(CATEGORIES_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return {}; }
  }

  function saveCategories(cats) {
    try { localStorage.setItem(CATEGORIES_KEY, JSON.stringify(cats)); } catch (e) {}
  }

  // ---- Category budget functions ----
  function loadBudgets() {
    try { var r = localStorage.getItem(BUDGETS_KEY); return r ? JSON.parse(r) : {}; } catch(e) { return {}; }
  }
  function saveBudget(type, amount) {
    var b = loadBudgets(); b[type] = amount;
    try { localStorage.setItem(BUDGETS_KEY, JSON.stringify(b)); } catch(e) {}
  }

  // ---- Group budget functions ----
  function loadGroupBudgets() {
    try { var r = localStorage.getItem(GROUP_BUDGETS_KEY); return r ? JSON.parse(r) : {}; } catch(e) { return {}; }
  }
  function saveGroupBudget(group, amount) {
    var b = loadGroupBudgets(); b[group] = amount;
    try { localStorage.setItem(GROUP_BUDGETS_KEY, JSON.stringify(b)); } catch(e) {}
  }

  function renderBudgetByGroup() {
    var card = document.getElementById('budget-card');
    var grid = document.getElementById('budget-grid');
    if (!card || !grid) return;

    // Collect unique non-excluded expenseGroups from loaded transactions
    var cats = loadCategories();
    var groups = {};
    mappedData.forEach(function(t) {
      if (!t.expenseGroup || !t.amountNum || t.amountNum <= 0) return;
      var cat = cats[t.expenseType] || 'Expense';
      if (cat === 'Income' || cat === 'Asset Purchase' || cat === 'Debt Payment') return;
      if ((t.expenseGroup || '').toLowerCase() === 'inflow') return;
      groups[t.expenseGroup] = true;
    });

    var groupList = Object.keys(groups).sort();
    if (!groupList.length) { card.hidden = true; return; }

    card.hidden = false;
    var budgets = loadGroupBudgets();
    grid.innerHTML = '';

    groupList.forEach(function(group) {
      var row = document.createElement('div');
      row.className = 'categorize-row';

      var name = document.createElement('span');
      name.className = 'categorize-name';
      name.textContent = group;

      var wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;align-items:center;gap:4px;';
      var prefix = document.createElement('span');
      prefix.textContent = '$';
      prefix.style.cssText = 'font-size:0.8rem;color:#78716c;';
      var inp = document.createElement('input');
      inp.type = 'number';
      inp.min = '0';
      inp.placeholder = 'Budget/mo';
      inp.value = budgets[group] || '';
      inp.style.cssText = 'width:100px;padding:4px 6px;border:1px solid #e7e5e4;border-radius:5px;font-size:0.78rem;font-family:inherit;color:#1c1917;background:#fff;';
      inp.addEventListener('change', function() {
        saveGroupBudget(group, parseFloat(inp.value) || 0);
        showToast('Budget saved for ' + group, 'success');
      });
      wrap.appendChild(prefix);
      wrap.appendChild(inp);

      row.appendChild(name);
      row.appendChild(wrap);
      grid.appendChild(row);
    });
  }

  // ---- YNAB API helpers ----
  function loadBudgets() {
    return fetch('/api/ynab/budgets')
      .then(function(r) { if (!r.ok) throw new Error('HTTP ' + r.status + ' -- check your token.'); return r.json(); })
      .then(function(json) {
        var budgets = (json.data && json.data.budgets) || [];
        var sel = document.getElementById('ynab-api-budget');
        if (sel) {
          sel.innerHTML = budgets.map(function(b) {
            return '<option value="' + b.id + '">' + b.name + '</option>';
          }).join('');
          var savedId = localStorage.getItem(YNAB_BUDGET_KEY);
          if (savedId) sel.value = savedId;
        }
        var importRow = document.getElementById('ynab-api-import-row');
        if (importRow) importRow.hidden = false;
        setApiStatus('Connected -- ' + budgets.length + ' budget' + (budgets.length !== 1 ? 's' : '') + ' found.', 'ok');
      });
  }

  function setApiStatus(msg, cls) {
    var el = document.getElementById('ynab-api-status');
    if (!el) return;
    el.textContent = msg;
    el.className = 'api-status' + (cls ? ' ' + cls : '');
  }

  function renderCategorization() {
    var card = document.getElementById('categorize-card');
    var grid = document.getElementById('categorize-grid');
    if (mappedData.length === 0) { card.hidden = true; return; }

    // Get unique expense types from current data
    var types = {};
    mappedData.forEach(function(r) { if (r.expenseType) types[r.expenseType] = 1; });
    var typeList = Object.keys(types).sort();
    if (typeList.length === 0) { card.hidden = true; return; }

    card.hidden = false;
    var cats = loadCategories();
    grid.innerHTML = '';

    var budgets = loadBudgets();
    typeList.forEach(function(type) {
      var row = document.createElement('div');
      row.className = 'categorize-row';

      var name = document.createElement('span');
      name.className = 'categorize-name';
      name.textContent = type;
      name.title = type;

      var sel = document.createElement('select');
      sel.className = 'categorize-select';
      CATEGORY_OPTIONS.forEach(function(opt) {
        var o = document.createElement('option');
        o.value = opt;
        o.textContent = opt;
        if ((cats[type] || 'Expense') === opt) o.selected = true;
        sel.appendChild(o);
      });

      // Apply color class
      applyCatClass(sel, cats[type] || 'Expense');

      // Budget input -- only relevant for Expense rows
      var budgetWrap = document.createElement('div');
      budgetWrap.style.cssText = 'display:flex;align-items:center;gap:3px;';
      budgetWrap.style.display = ((cats[type] || 'Expense') === 'Expense') ? 'flex' : 'none';
      var budgetPrefix = document.createElement('span');
      budgetPrefix.textContent = '$';
      budgetPrefix.style.cssText = 'font-size:0.8rem;color:#78716c;';
      var budgetInput = document.createElement('input');
      budgetInput.type = 'number';
      budgetInput.min = '0';
      budgetInput.placeholder = 'Budget/mo';
      budgetInput.value = budgets[type] || '';
      budgetInput.style.cssText = 'width:82px;padding:4px 6px;border:1px solid #e7e5e4;border-radius:5px;font-size:0.78rem;font-family:inherit;color:#1c1917;background:#fff;';
      budgetInput.addEventListener('change', function() {
        saveBudget(type, parseFloat(budgetInput.value) || 0);
      });
      budgetWrap.appendChild(budgetPrefix);
      budgetWrap.appendChild(budgetInput);

      sel.addEventListener('change', function() {
        var updated = loadCategories();
        updated[type] = sel.value;
        saveCategories(updated);
        applyCatClass(sel, sel.value);
        // Hide/show budget input based on whether it's an expense
        budgetWrap.style.display = (sel.value === 'Expense') ? '' : 'none';
        showToast('Categorized "' + type + '" as ' + sel.value, 'success');
      });

      row.appendChild(name);
      row.appendChild(sel);
      row.appendChild(budgetWrap);
      grid.appendChild(row);
    });
  }

  function applyCatClass(sel, value) {
    sel.classList.remove('cat-expense', 'cat-debt', 'cat-asset');
    if (value === 'Expense') sel.classList.add('cat-expense');
    else if (value === 'Debt Payment') sel.classList.add('cat-debt');
    else if (value === 'Asset Purchase') sel.classList.add('cat-asset');
  }

  window.FireYnabImport = {
    init: init,
    loadCategories: loadCategories,
    saveCategories: saveCategories,
    loadBudgets: loadBudgets,
    saveBudget: saveBudget,
    loadGroupBudgets: loadGroupBudgets,
    saveGroupBudget: saveGroupBudget,
    renderBudgetByGroup: renderBudgetByGroup,
    renderCategorization: renderCategorization
  };
})();
