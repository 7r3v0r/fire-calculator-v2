/* my-assets.js — Asset Tracker module (SPA-compatible)
   Exposes window.FireMyAssets = { init, addAsset, deleteAsset, editAsset, cancelEdit, saveEdit, syncToSandbox, toggleSection, handleCurrencyInput }
*/
(function() {
  var STORAGE_KEY = 'fire-asset-tracker';

  var TYPE_META = {
    '401k':        { label: '401k',               color: '#f59e0b', group: 'invested' },
    'roth_ira':    { label: 'Roth IRA',            color: '#f97316', group: 'invested' },
    'trad_ira':    { label: 'Traditional IRA',     color: '#ef4444', group: 'invested' },
    'hsa':         { label: 'HSA',                 color: '#22c55e', group: 'invested' },
    'taxable':     { label: 'Taxable Brokerage',   color: '#3b82f6', group: 'invested' },
    'savings':     { label: 'Savings / Cash',      color: '#14b8a6', group: 'cash'     },
    'real_estate': { label: 'Real Estate',         color: '#a855f7', group: 'realestate'},
    'crypto':      { label: 'Crypto',              color: '#ec4899', group: 'invested' },
    'other':       { label: 'Other',               color: '#78716c', group: 'other'    }
  };

  var assets = [];
  var editingId = null;

  function load() {
    try { assets = JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; } catch(e) { assets = []; }
  }

  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(assets));
  }

  function fmt(n) {
    if (!n) return '$0';
    var abs = Math.abs(n);
    if (abs >= 1000000) return '$' + (n/1000000).toFixed(2) + 'M';
    if (abs >= 1000)    return '$' + Math.round(n).toLocaleString();
    return '$' + n.toFixed(2);
  }

  function handleCurrencyInput(el) {
    var v = el.value.replace(/[^0-9.]/g, '');
    el.value = v;
  }

  function toggleSection(id) {
    document.getElementById(id).classList.toggle('collapsed');
  }

  function addAsset() {
    var name  = document.getElementById('add-name').value.trim();
    var type  = document.getElementById('add-type').value;
    var inst  = document.getElementById('add-institution').value.trim();
    var bal   = parseFloat(document.getElementById('add-balance').value.replace(/[^0-9.]/g,'')) || 0;
    var contrib = parseFloat(document.getElementById('add-contrib').value.replace(/[^0-9.]/g,'')) || 0;

    if (!name) { alert('Please enter an account name.'); return; }

    assets.push({ id: Date.now(), name: name, type: type, institution: inst, balance: bal, monthlyContrib: contrib });
    save();
    render();

    // Reset form
    document.getElementById('add-name').value = '';
    document.getElementById('add-institution').value = '';
    document.getElementById('add-balance').value = '';
    document.getElementById('add-contrib').value = '';
  }

  function deleteAsset(id) {
    assets = assets.filter(function(a) { return a.id !== id; });
    save();
    render();
  }

  function editAsset(id) {
    editingId = (editingId === id) ? null : id;
    render();
    if (editingId !== null) {
      var nameEl = document.getElementById('edit-name-' + id);
      if (nameEl) nameEl.focus();
    }
  }

  function cancelEdit() {
    editingId = null;
    render();
  }

  function saveEdit(id) {
    var a = assets.find(function(x){ return x.id === id; });
    if (!a) return;
    var name = document.getElementById('edit-name-' + id).value.trim();
    if (!name) { document.getElementById('edit-name-' + id).focus(); return; }
    a.name        = name;
    a.type        = document.getElementById('edit-type-' + id).value;
    a.institution = document.getElementById('edit-inst-' + id).value.trim();
    a.balance     = parseFloat(document.getElementById('edit-bal-' + id).value.replace(/[^0-9.]/g,'')) || 0;
    a.monthlyContrib = parseFloat(document.getElementById('edit-contrib-' + id).value.replace(/[^0-9.]/g,'')) || 0;
    editingId = null;
    save();
    render();
  }

  function render() {
    var listEl = document.getElementById('asset-list');

    if (!assets.length) {
      listEl.innerHTML = '<div class="asset-empty">No assets added yet. Use the form above to add your first account.</div>';
    } else {
      listEl.innerHTML = assets.map(function(a) {
        var meta = TYPE_META[a.type] || TYPE_META.other;
        var isEditing = (editingId === a.id);

        if (isEditing) {
          var typeOptions = Object.keys(TYPE_META).map(function(k) {
            return '<option value="' + k + '"' + (a.type === k ? ' selected' : '') + '>' + TYPE_META[k].label + '</option>';
          }).join('');
          return '<div class="asset-edit-row">' +
            '<div class="asset-edit-grid">' +
              '<div class="asset-edit-full">' +
                '<input class="asset-edit-input" id="edit-name-' + a.id + '" value="' + escHtml(a.name) + '" placeholder="Account name" onkeydown="if(event.key===\'Enter\')FireMyAssets.saveEdit(' + a.id + ');if(event.key===\'Escape\')FireMyAssets.cancelEdit();">' +
              '</div>' +
              '<select class="asset-edit-input" id="edit-type-' + a.id + '">' + typeOptions + '</select>' +
              '<input class="asset-edit-input" id="edit-inst-' + a.id + '" value="' + escHtml(a.institution || '') + '" placeholder="Institution">' +
              '<input class="asset-edit-input" id="edit-bal-' + a.id + '" value="' + (a.balance || '') + '" placeholder="Balance" oninput="FireMyAssets.handleCurrencyInput(this)">' +
              '<input class="asset-edit-input" id="edit-contrib-' + a.id + '" value="' + (a.monthlyContrib || '') + '" placeholder="Monthly contrib" oninput="FireMyAssets.handleCurrencyInput(this)">' +
            '</div>' +
            '<div class="asset-edit-actions">' +
              '<button class="edit-save-btn" onclick="FireMyAssets.saveEdit(' + a.id + ')">Save</button>' +
              '<button class="edit-cancel-btn" onclick="FireMyAssets.cancelEdit()">Cancel</button>' +
            '</div>' +
          '</div>';
        }

        var sub = [meta.label, a.institution].filter(Boolean).join(' \u00b7 ');
        if (a.monthlyContrib > 0) sub += ' \u00b7 +' + fmt(a.monthlyContrib) + '/mo';
        return '<div class="asset-item">' +
          '<div class="asset-type-dot" style="background:' + meta.color + ';"></div>' +
          '<div class="asset-info">' +
            '<div class="asset-name">' + escHtml(a.name) + '</div>' +
            '<div class="asset-meta">' + escHtml(sub) + '</div>' +
          '</div>' +
          '<div class="asset-balance">' + fmt(a.balance) + '</div>' +
          '<div class="asset-actions">' +
            '<button class="icon-btn edit" onclick="FireMyAssets.editAsset(' + a.id + ')" title="Edit">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>' +
            '</button>' +
            '<button class="icon-btn" onclick="FireMyAssets.deleteAsset(' + a.id + ')" title="Remove">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>' +
            '</button>' +
          '</div>' +
        '</div>';
      }).join('');
    }

    // Count hint
    document.getElementById('asset-count-hint').textContent = assets.length + ' account' + (assets.length !== 1 ? 's' : '');

    // Summary totals
    var total = 0, invested = 0, cash = 0, realestate = 0, contrib = 0;
    assets.forEach(function(a) {
      total += a.balance;
      contrib += a.monthlyContrib || 0;
      var g = (TYPE_META[a.type] || {}).group;
      if (g === 'invested') invested += a.balance;
      else if (g === 'cash') cash += a.balance;
      else if (g === 'realestate') realestate += a.balance;
    });

    document.getElementById('summary-total').textContent = fmt(total);
    document.getElementById('summary-invested').textContent = fmt(invested);
    document.getElementById('summary-cash').textContent = fmt(cash);
    document.getElementById('summary-realestate').textContent = fmt(realestate);
    document.getElementById('summary-contrib').textContent = fmt(contrib) + '/mo';

    // Breakdown by type
    var byType = {};
    assets.forEach(function(a) {
      byType[a.type] = (byType[a.type] || 0) + a.balance;
    });

    var sorted = Object.keys(byType).sort(function(a,b){ return byType[b]-byType[a]; });
    var barEl  = document.getElementById('breakdown-bar');
    var listBr = document.getElementById('breakdown-list');

    if (!sorted.length) {
      barEl.innerHTML = '';
      listBr.innerHTML = '<div style="font-size:0.8rem;color:var(--text-secondary);text-align:center;padding:8px 0;">Add assets to see breakdown</div>';
    } else {
      barEl.innerHTML = sorted.map(function(t) {
        var pct = total > 0 ? (byType[t] / total * 100).toFixed(1) : 0;
        var color = (TYPE_META[t] || TYPE_META.other).color;
        return '<div class="bar-segment" style="width:' + pct + '%;background:' + color + ';"></div>';
      }).join('');

      listBr.innerHTML = sorted.map(function(t) {
        var meta = TYPE_META[t] || TYPE_META.other;
        var pct = total > 0 ? Math.round(byType[t] / total * 100) : 0;
        return '<div class="breakdown-row">' +
          '<div class="breakdown-dot" style="background:' + meta.color + ';"></div>' +
          '<div class="breakdown-name">' + meta.label + '</div>' +
          '<div class="breakdown-amount">' + fmt(byType[t]) + '</div>' +
          '<div class="breakdown-pct">' + pct + '%</div>' +
        '</div>';
      }).join('');
    }
  }

  function escHtml(s) {
    return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  function syncToSandbox() {
    // Group by FIRE Sandbox localStorage keys
    var map = { traditional401k: 0, rothIRA: 0, traditionalIRA: 0, taxableBrokerage: 0, cashEmergencyFund: 0 };
    assets.forEach(function(a) {
      if (a.type === '401k')      map.traditional401k  += a.balance;
      if (a.type === 'roth_ira')  map.rothIRA           += a.balance;
      if (a.type === 'trad_ira')  map.traditionalIRA    += a.balance;
      if (a.type === 'taxable')   map.taxableBrokerage  += a.balance;
      if (a.type === 'savings')   map.cashEmergencyFund += a.balance;
      if (a.type === 'hsa')       map.balanceHSA        = (map.balanceHSA || 0) + a.balance;
    });

    // Also compute total monthly contributions
    var totalContrib = assets.reduce(function(s,a){ return s + (a.monthlyContrib||0); }, 0);

    try {
      var appData = JSON.parse(localStorage.getItem('fire-app-data') || '{}');
      Object.keys(map).forEach(function(k) { if (map[k] > 0) appData[k] = map[k]; });
      if (totalContrib > 0) appData.annual401kContribution = Math.round(totalContrib * 12);
      localStorage.setItem('fire-app-data', JSON.stringify(appData));

      var btn = document.querySelector('.sync-btn');
      btn.textContent = '\u2713 Synced!';
      setTimeout(function() { btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:14px;height:14px;"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg> Sync to Sandbox'; }, 2500);

      // Navigate to Sandbox page via SPA navigation
      var navBtn = document.querySelector('.nav-btn[data-page="sandbox"]');
      if (navBtn) navBtn.click();
    } catch(e) {
      alert('Error syncing. Please try again.');
    }
  }

  function init() {
    load();
    render();
  }

  // Expose namespaced global
  window.FireMyAssets = {
    init: init,
    addAsset: addAsset,
    deleteAsset: deleteAsset,
    editAsset: editAsset,
    cancelEdit: cancelEdit,
    saveEdit: saveEdit,
    syncToSandbox: syncToSandbox,
    toggleSection: toggleSection,
    handleCurrencyInput: handleCurrencyInput
  };
})();
