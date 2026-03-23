/**
 * FireParser - YNAB CSV import + generic document upload
 */
(function() {
  var ynabData = [];
  var sortCol = 'date';
  var sortAsc = false;

  function init() {
    // Generic drop zone (Retirement Builder page)
    bindDropZone('drop-zone', 'file-input', handleGenericFile);
    // YNAB drop zone (Income & Expenses page)
    bindDropZone('ynab-drop-zone', 'ynab-file-input', handleYNABFile);

    // Sort headers
    var table = document.getElementById('ynab-table');
    if (table) {
      table.querySelectorAll('th[data-sort]').forEach(function(th) {
        th.addEventListener('click', function() {
          var col = th.getAttribute('data-sort');
          if (sortCol === col) {
            sortAsc = !sortAsc;
          } else {
            sortCol = col;
            sortAsc = true;
          }
          renderYNABTable();
        });
      });
    }

    // Clear button
    var clearBtn = document.getElementById('ynab-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', function() {
        ynabData = [];
        toggle('ynab-summary', false);
        toggle('ynab-table-wrap', false);
        var tbody = document.getElementById('ynab-table-body');
        if (tbody) tbody.innerHTML = '';
        var stats = document.getElementById('ynab-summary-stats');
        if (stats) stats.innerHTML = '';
      });
    }
  }

  function bindDropZone(zoneId, inputId, handler) {
    var zone = document.getElementById(zoneId);
    var input = document.getElementById(inputId);
    if (!zone || !input) return;

    zone.addEventListener('click', function() { input.click(); });
    zone.addEventListener('dragover', function(e) {
      e.preventDefault();
      zone.classList.add('active');
    });
    zone.addEventListener('dragleave', function() {
      zone.classList.remove('active');
    });
    zone.addEventListener('drop', function(e) {
      e.preventDefault();
      zone.classList.remove('active');
      if (e.dataTransfer.files.length > 0) handler(e.dataTransfer.files[0]);
    });
    input.addEventListener('change', function() {
      if (input.files.length > 0) handler(input.files[0]);
      input.value = '';
    });
  }

  // ---------- YNAB CSV ----------

  function handleYNABFile(file) {
    if (!file) return;
    var ext = file.name.split('.').pop().toLowerCase();
    if (ext !== 'csv') {
      toast('Please upload a .csv file exported from YNAB.', 'warning');
      return;
    }
    var reader = new FileReader();
    reader.onload = function(e) {
      try {
        var rows = parseCSVText(e.target.result);
        if (rows.length < 2) { toast('CSV appears empty.', 'warning'); return; }

        var headers = rows[0].map(function(h) { return h.trim(); });
        ynabData = [];
        for (var i = 1; i < rows.length; i++) {
          var r = rows[i];
          if (r.length < headers.length) continue;
          var obj = {};
          headers.forEach(function(h, idx) { obj[h] = (r[idx] || '').trim(); });
          // Normalize to a standard shape
          ynabData.push({
            account: obj['Account'] || '',
            date: obj['Date'] || '',
            payee: obj['Payee'] || '',
            categoryGroup: obj['Category Group'] || '',
            category: obj['Category'] || '',
            memo: obj['Memo'] || '',
            outflow: parseDollar(obj['Outflow']),
            inflow: parseDollar(obj['Inflow']),
            cleared: obj['Cleared'] || ''
          });
        }

        renderYNABSummary();
        renderYNABTable();
        toggle('ynab-summary', true);
        toggle('ynab-table-wrap', true);
        toast('Imported ' + ynabData.length + ' transactions from YNAB.', 'success');

        if (window.FireGamification) {
          window.FireGamification.awardXP(40, 'YNAB import', 'ynab_import');
        }
      } catch (err) {
        toast('Error parsing CSV: ' + err.message, 'error');
      }
    };
    reader.readAsText(file);
  }

  function renderYNABSummary() {
    var stats = document.getElementById('ynab-summary-stats');
    if (!stats) return;

    var totalOut = 0, totalIn = 0, count = ynabData.length;
    var groups = {};
    ynabData.forEach(function(t) {
      totalOut += t.outflow;
      totalIn += t.inflow;
      if (t.categoryGroup) {
        groups[t.categoryGroup] = (groups[t.categoryGroup] || 0) + t.outflow;
      }
    });

    stats.innerHTML =
      '<div class="stat"><span class="stat-label">Transactions</span><span class="stat-value">' + count + '</span></div>' +
      '<div class="stat"><span class="stat-label">Total Outflow</span><span class="stat-value outflow">$' + fmt(totalOut) + '</span></div>' +
      '<div class="stat"><span class="stat-label">Total Inflow</span><span class="stat-value inflow">$' + fmt(totalIn) + '</span></div>' +
      '<div class="stat"><span class="stat-label">Groups</span><span class="stat-value">' + Object.keys(groups).length + '</span></div>';
  }

  function renderYNABTable() {
    var tbody = document.getElementById('ynab-table-body');
    if (!tbody) return;

    var sorted = ynabData.slice().sort(function(a, b) {
      var va = a[sortCol], vb = b[sortCol];
      if (sortCol === 'outflow' || sortCol === 'inflow') {
        return sortAsc ? va - vb : vb - va;
      }
      if (sortCol === 'date') {
        var da = parseDate(va), db = parseDate(vb);
        return sortAsc ? da - db : db - da;
      }
      va = (va || '').toLowerCase();
      vb = (vb || '').toLowerCase();
      if (va < vb) return sortAsc ? -1 : 1;
      if (va > vb) return sortAsc ? 1 : -1;
      return 0;
    });

    var html = '';
    sorted.forEach(function(t) {
      html += '<tr>' +
        '<td>' + escHtml(t.date) + '</td>' +
        '<td title="' + escHtml(t.payee) + '">' + escHtml(t.payee) + '</td>' +
        '<td>' + escHtml(t.categoryGroup) + '</td>' +
        '<td>' + escHtml(t.category) + '</td>' +
        '<td class="text-right' + (t.outflow > 0 ? ' amount-out' : '') + '">' + (t.outflow > 0 ? '$' + fmt(t.outflow) : '') + '</td>' +
        '<td class="text-right' + (t.inflow > 0 ? ' amount-in' : '') + '">' + (t.inflow > 0 ? '$' + fmt(t.inflow) : '') + '</td>' +
        '<td title="' + escHtml(t.account) + '">' + escHtml(t.account) + '</td>' +
        '</tr>';
    });
    tbody.innerHTML = html;
  }

  // ---------- Generic file handler (Retirement Builder page) ----------

  function handleGenericFile(file) {
    if (!file) return;
    var ext = file.name.split('.').pop().toLowerCase();
    var historyEl = document.getElementById('upload-history');

    if (ext === 'csv') {
      handleYNABFile(file);
    } else if (ext === 'pdf') {
      toast('PDF parsing requires PDF.js library. CSV files are fully supported.', 'warning');
    } else {
      toast('Unsupported file type. Please upload a PDF or CSV.', 'error');
      return;
    }

    if (historyEl) {
      var item = document.createElement('div');
      item.className = 'upload-item';
      item.innerHTML =
        '<span class="upload-item-name">' + escHtml(file.name) + '</span>' +
        '<span class="upload-item-date">' + new Date().toLocaleDateString() + '</span>';
      historyEl.appendChild(item);
    }

    if (window.FireGamification) {
      window.FireGamification.awardXP(40, 'Document upload', 'first_upload');
    }
  }

  // ---------- CSV parser (handles quoted fields) ----------

  function parseCSVText(text) {
    var rows = [];
    var row = [];
    var field = '';
    var inQuotes = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (inQuotes) {
        if (c === '"') {
          if (i + 1 < text.length && text[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += c;
        }
      } else {
        if (c === '"') {
          inQuotes = true;
        } else if (c === ',') {
          row.push(field);
          field = '';
        } else if (c === '\n' || c === '\r') {
          if (c === '\r' && i + 1 < text.length && text[i + 1] === '\n') i++;
          row.push(field);
          field = '';
          if (row.length > 1 || row[0] !== '') rows.push(row);
          row = [];
        } else {
          field += c;
        }
      }
    }
    // last field/row
    row.push(field);
    if (row.length > 1 || row[0] !== '') rows.push(row);
    return rows;
  }

  // ---------- Helpers ----------

  function parseDollar(str) {
    if (!str) return 0;
    var n = parseFloat(str.replace(/[$,]/g, ''));
    return isNaN(n) ? 0 : n;
  }

  function parseDate(str) {
    if (!str) return 0;
    var parts = str.split('/');
    if (parts.length === 3) return new Date(parts[2], parts[0] - 1, parts[1]).getTime();
    return new Date(str).getTime() || 0;
  }

  function fmt(n) {
    return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function escHtml(s) {
    if (!s) return '';
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function toggle(id, show) {
    var el = document.getElementById(id);
    if (el) el.hidden = !show;
  }

  function toast(msg, type) {
    if (window.FireGamification && window.FireGamification.showToast) {
      window.FireGamification.showToast(msg, type);
    }
  }

  window.FireParser = {
    init: init,
    parseFile: handleGenericFile,
    getYNABData: function() { return ynabData; }
  };
})();
